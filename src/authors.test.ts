import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import * as z from "zod";
import { countAuthorCommits, resolveAuthors } from "./authors.ts";
import { repo } from "./fixtures.ts";
import type { CommitWindows } from "./types.ts";

const NOT_FOUND = 404;
const OK = 200;
/** Members per page of the REST listing. */
const PAGE = 100;
const realFetch = globalThis.fetch;
process.env.REPO_INDEX_RETRY_PAUSE_MS = "0";
afterEach(() => {
  globalThis.fetch = realFetch;
});

const account = (login: string, type = "User"): object => ({
  login,
  type,
  node_id: `id-${login}`,
});

/** Serves REST paths from a table, answering 404 for anything else. */
function rest(table: Readonly<Record<string, unknown>>): string[] {
  const seen: string[] = [];
  globalThis.fetch = async (input): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input);
    const path = `${url.pathname}${url.search}`;
    seen.push(path);
    const body = table[path];
    return Promise.resolve(
      body === undefined
        ? new Response("{}", { status: NOT_FOUND })
        : new Response(JSON.stringify(body), { status: OK }),
    );
  };
  return seen;
}

test("by default a user's index counts that user's commits", async () => {
  rest({ "/users/ada": account("ada") });
  assert.deepEqual(
    await resolveAuthors("t", "ada", { kind: "default" }, "default"),
    ["id-ada"],
  );
});

test("by default an organisation's index counts its public members, over every page", async () => {
  const first = Array.from({ length: PAGE }, (_, i) =>
    account(`m${String(i)}`),
  );
  rest({
    "/users/acme": account("acme", "Organization"),
    "/orgs/acme/public_members?per_page=100&page=1": first,
    "/orgs/acme/public_members?per_page=100&page=2": [account("last")],
  });
  const ids = await resolveAuthors("t", "acme", { kind: "default" }, "default");
  assert.deepEqual(ids, [
    ...first.map((_, i) => `id-m${String(i)}`),
    "id-last",
  ]);
});

test("an organisation with no public members needs authors to be given", async () => {
  rest({
    "/users/acme": account("acme", "Organization"),
    "/orgs/acme/public_members?per_page=100&page=1": [],
  });
  await assert.rejects(
    async () => resolveAuthors("t", "acme", { kind: "default" }, "default"),
    /set authors/,
  );
});

test("listed authors are looked up by login, including bots", async () => {
  rest({
    "/users/ada": account("ada"),
    "/users/helper%5Bbot%5D": account("helper[bot]", "Bot"),
  });
  assert.deepEqual(
    await resolveAuthors(
      "t",
      "acme",
      {
        kind: "list",
        logins: ["ada", "helper[bot]"],
      },
      "default",
    ),
    ["id-ada", "id-helper[bot]"],
  );
});

test("an unknown author fails the run", async () => {
  rest({});
  await assert.rejects(
    async () =>
      resolveAuthors(
        "t",
        "acme",
        { kind: "list", logins: ["nobody"] },
        "default",
      ),
    /nobody/,
  );
});

test("an organisation cannot be listed as an author", async () => {
  rest({ "/users/acme": account("acme", "Organization") });
  await assert.rejects(
    async () =>
      resolveAuthors(
        "t",
        "acme",
        { kind: "list", logins: ["acme"] },
        "default",
      ),
    /organisation/,
  );
});

test("everyone resolves to no filter without any request", async () => {
  const seen = rest({});
  assert.equal(
    await resolveAuthors("t", "acme", { kind: "everyone" }, "default"),
    null,
  );
  assert.equal(seen.length, 0);
});

const Query = z.object({ query: z.string() });

const FIELD =
  /(c\d+): repository\(owner: "acme", name: "([\w-]+)"\) \{ defaultBranchRef \{ target \{ \.\.\. on Commit \{ history\(author: \{ id: "([\w-]+)" \}, since: "([^"]+)"\)/g;

const NOW = new Date("2026-06-01T00:00:00Z");
const MS_PER_DAY = 86_400_000;

/** Answers history queries from `counts[repository][author id]`, keyed by window length in days. */
function history(
  counts: Readonly<Record<string, Record<string, Record<number, number>>>>,
): { fields: number[]; asked: Set<string> } {
  const fields: number[] = [];
  const asked = new Set<string>();
  globalThis.fetch = async (_input, init): Promise<Response> => {
    const { query } = Query.parse(await new Response(init?.body).json());
    const data: Record<string, unknown> = {};
    for (const [, alias = "", name = "", id = "", since = ""] of query.matchAll(
      FIELD,
    )) {
      const days = Math.round((NOW.getTime() - Date.parse(since)) / MS_PER_DAY);
      asked.add(name);
      data[alias] = {
        defaultBranchRef: {
          target: {
            history: { totalCount: counts[name]?.[id]?.[days] ?? 0 },
          },
        },
      };
    }
    fields.push(Object.keys(data).length);
    return Promise.resolve(
      new Response(JSON.stringify({ data }), { status: OK }),
    );
  };
  return { fields, asked };
}

const everyone: CommitWindows = {
  last7: 50,
  last30: 50,
  last90: 50,
  last365: 50,
};

test("commit windows are summed over the authors only", async () => {
  history({
    a: {
      "id-ada": { 7: 1, 30: 2, 90: 3, 365: 4 },
      "id-bo": { 365: 10 },
    },
  });
  const [out] = await countAuthorCommits(
    "t",
    [repo("a", { commits: everyone })],
    ["id-ada", "id-bo"],
    NOW,
  );
  assert.deepEqual(out?.commits, {
    last7: 1,
    last30: 2,
    last90: 3,
    last365: 14,
  });
});

test("a repository only others committed to counts nothing", async () => {
  history({});
  const [out] = await countAuthorCommits(
    "t",
    [repo("a", { commits: everyone })],
    ["id-ada"],
    NOW,
  );
  assert.deepEqual(out?.commits, {
    last7: 0,
    last30: 0,
    last90: 0,
    last365: 0,
  });
});

test("a repository with no commits at all in a year is not asked about", async () => {
  const seen = history({});
  await countAuthorCommits(
    "t",
    [repo("quiet"), repo("busy", { commits: everyone })],
    ["id-ada"],
    NOW,
  );
  assert.deepEqual([...seen.asked], ["busy"]);
});

const MANY = 40;
/** The windows shorter than a year. */
const SHORTER_WINDOWS = 3;
/** The most history counts one request may ask for: what one page of the repository query asks for. */
const MOST_FIELDS = 100;

test("history counts are batched so no request outgrows a repository page", async () => {
  const repos = Array.from({ length: MANY }, (_, i) =>
    repo(`r${String(i)}`, { commits: everyone }),
  );
  const authors = ["id-a", "id-b", "id-c", "id-d", "id-e"];
  const counts = Object.fromEntries(
    repos.map((r) => [r.name, { "id-a": { 7: 1, 30: 1, 90: 1, 365: 1 } }]),
  );
  const seen = history(counts);
  const out = await countAuthorCommits("t", repos, authors, NOW);
  assert.ok(seen.fields.every((n) => n <= MOST_FIELDS));
  // One count per repository and author for the year, then the three shorter windows only where there was a commit.
  assert.equal(
    seen.fields.reduce((sum, n) => sum + n, 0),
    MANY * authors.length + MANY * SHORTER_WINDOWS,
  );
  assert.ok(out.every((r) => r.commits.last7 === 1));
});

test("@members counts every member the credential can read, over every page", async () => {
  const first = Array.from({ length: PAGE }, (_, i) =>
    account(`m${String(i)}`),
  );
  rest({
    "/users/acme": account("acme", "Organization"),
    "/orgs/acme/members?per_page=100&page=1": first,
    "/orgs/acme/members?per_page=100&page=2": [account("last")],
  });
  const ids = await resolveAuthors("t", "acme", { kind: "members" }, "app");
  assert.equal(ids?.length, PAGE + 1);
});

test("@members is refused with the workflow's own token, which reads public members only", async () => {
  const seen = rest({});
  await assert.rejects(
    async () => resolveAuthors("t", "acme", { kind: "members" }, "default"),
    /Members/,
  );
  assert.equal(seen.length, 0);
});

test("@members needs an organisation owner", async () => {
  rest({ "/users/ada": account("ada") });
  await assert.rejects(
    async () => resolveAuthors("t", "ada", { kind: "members" }, "token"),
    /organisation/,
  );
});
