import * as z from "zod";
import { MS_PER_DAY, WINDOW_DAYS } from "./activity.ts";
import { get, post, repositoryParts } from "./github.ts";
import type { CredentialKind } from "./config.ts";
import type { CommitWindows, Repo } from "./types.ts";

/** Whose commits count towards a repository's recency: those of the accounts derived from the owner, of the organisation's members, of the listed logins, or of anyone. */
export type AuthorSetting =
  | { readonly kind: "default" }
  | { readonly kind: "members" }
  | { readonly kind: "list"; readonly logins: readonly string[] }
  | { readonly kind: "everyone" };

/** Accounts per page of GitHub's REST listings, which is the most it allows. */
const MEMBERS_PER_PAGE = 100;

/** The most history counts asked for in one request: what a page of the repository query asks for, which GitHub answers without timing out. */
const COUNTS_PER_REQUEST = 100;

const Account = z.object({
  login: z.string(),
  type: z.string(),
  node_id: z.string(),
});

async function fetchAccount(
  token: string,
  login: string,
): Promise<z.infer<typeof Account>> {
  const found = await get(token, `/users/${encodeURIComponent(login)}`);
  if (found === undefined) {
    throw new Error(`No GitHub user named "${login}".`);
  }
  return Account.parse(found);
}

/** The ids in one of an organisation's member listings: `members`, which is everyone only to a credential that may read membership, or `public_members`, which is the same to every credential. */
async function memberIds(
  token: string,
  org: string,
  listing: "members" | "public_members",
): Promise<string[]> {
  const ids: string[] = [];
  for (let page = 1; ; page += 1) {
    const path = `/orgs/${encodeURIComponent(org)}/${listing}?per_page=${String(MEMBERS_PER_PAGE)}&page=${String(page)}`;
    const found = await get(token, path);
    if (found === undefined) {
      throw new Error(`Could not list the ${listing} of ${org}.`);
    }
    const members = z.array(z.object({ node_id: z.string() })).parse(found);
    ids.push(...members.map((m) => m.node_id));
    if (members.length < MEMBERS_PER_PAGE) return ids;
  }
}

/**
 * The GraphQL ids of the accounts whose commits count, or null when everyone's do. By default that is the owner when it is a user, and the organisation's public members when it is an organisation, since every credential reads the same list of those. Throws when a listed login does not exist or is an organisation, when an organisation has no public members to default to, and when its members are asked for with the workflow's own token or for an owner that is a user.
 */
export async function resolveAuthors(
  token: string,
  owner: string,
  setting: AuthorSetting,
  credential: CredentialKind,
): Promise<string[] | null> {
  if (setting.kind === "everyone") return null;
  if (setting.kind === "members" && credential === "default") {
    throw new Error(
      "authors: @members needs a credential with the organisation's Members read permission; the workflow's own token reads public members only.",
    );
  }
  if (setting.kind === "list") {
    const ids: string[] = [];
    for (const login of setting.logins) {
      const account = await fetchAccount(token, login);
      if (account.type === "Organization") {
        throw new Error(
          `authors: ${login} is an organisation, which authors no commits; list its users.`,
        );
      }
      ids.push(account.node_id);
    }
    return ids;
  }
  const account = await fetchAccount(token, owner);
  if (setting.kind === "members") {
    if (account.type !== "Organization") {
      throw new Error(
        `authors: @members needs an organisation owner, and ${owner} is not an organisation.`,
      );
    }
    return memberIds(token, owner, "members");
  }
  if (account.type !== "Organization") return [account.node_id];
  const members = await memberIds(token, owner, "public_members");
  if (members.length === 0) {
    throw new Error(
      `${owner} has no public members to take as authors; set authors to a list of logins, or "*" to count everyone.`,
    );
  }
  return members;
}

interface CountRequest {
  readonly repo: Repo;
  readonly author: string;
  readonly days: (typeof WINDOW_DAYS)[number];
}

const CountNode = z.object({
  defaultBranchRef: z.object({
    target: z.object({ history: z.object({ totalCount: z.number() }) }),
  }),
});

/** Commits on each requested repository's default branch by one author within one window, in the order asked. GitHub filters history by a single author, so each pair is its own count. */
async function countHistory(
  token: string,
  requests: readonly CountRequest[],
  now: Readonly<Date>,
): Promise<number[]> {
  const counts: number[] = [];
  for (let start = 0; start < requests.length; start += COUNTS_PER_REQUEST) {
    const batch = requests.slice(start, start + COUNTS_PER_REQUEST);
    const fields = batch.map(({ repo, author, days }, index) => {
      const { owner, name } = repositoryParts(repo.nameWithOwner);
      const since = new Date(now.getTime() - days * MS_PER_DAY).toISOString();
      return `c${String(index)}: repository(owner: "${owner}", name: "${name}") { defaultBranchRef { target { ... on Commit { history(author: { id: ${JSON.stringify(author)} }, since: "${since}") { totalCount } } } } }`;
    });
    const json = z
      .object({ data: z.record(z.string(), CountNode) })
      .parse(await post(token, { query: `query { ${fields.join(" ")} }` }));
    batch.forEach(({ repo }, index) => {
      const node = json.data[`c${String(index)}`];
      if (node === undefined) {
        throw new Error(`GitHub returned nothing for ${repo.nameWithOwner}.`);
      }
      counts.push(node.defaultBranchRef.target.history.totalCount);
    });
  }
  return counts;
}

/**
 * The same repositories with their commit windows counting only the given authors' commits. A repository with no commit by anyone in the longest window is not asked about, and the shorter windows are only counted for an author who has a commit in the longest.
 */
export async function countAuthorCommits(
  token: string,
  repos: readonly Repo[],
  authors: readonly string[],
  now: Readonly<Date>,
): Promise<Repo[]> {
  const [week, month, quarter, year] = WINDOW_DAYS;
  const yearly = repos
    .filter((repo) => repo.commits.last365 > 0)
    .flatMap((repo) => authors.map((author) => ({ repo, author, days: year })));
  const yearCounts = await countHistory(token, yearly, now);
  const active = yearly.filter((_, index) => (yearCounts[index] ?? 0) > 0);
  const shorter = active.flatMap(({ repo, author }) =>
    [week, month, quarter].map((days) => ({ repo, author, days })),
  );
  const shorterCounts = await countHistory(token, shorter, now);

  const totals = new Map<string, number>();
  const key = (repo: Repo, days: number): string =>
    `${repo.nameWithOwner} ${String(days)}`;
  const add = (
    requests: readonly CountRequest[],
    counts: readonly number[],
  ): void => {
    requests.forEach(({ repo, days }, index) => {
      totals.set(
        key(repo, days),
        (totals.get(key(repo, days)) ?? 0) + (counts[index] ?? 0),
      );
    });
  };
  add(yearly, yearCounts);
  add(shorter, shorterCounts);
  return repos.map((repo) => {
    const total = (days: number): number => totals.get(key(repo, days)) ?? 0;
    const commits: CommitWindows = {
      last7: total(week),
      last30: total(month),
      last90: total(quarter),
      last365: total(year),
    };
    return { ...repo, commits };
  });
}
