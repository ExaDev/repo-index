import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "yaml";
import * as z from "zod";
import { repo } from "./fixtures.ts";
import { assertSafeToName, run, select } from "./main.ts";
import { assertCredentialSeesPrivate, readSettings } from "./config.ts";
import type { Settings } from "./config.ts";

function settings(
  overrides: Partial<Settings["config"]> = {},
  rules: Settings["rules"] = [],
): Settings {
  return {
    config: {
      owner: "acme",
      visibility: "all",
      privateRepos: "exclude",
      includeArchived: false,
      includeForks: false,
      authors: { kind: "everyone" },
      cutoffDays: null,
      outputPaths: ["README.md"],
      marker: "repo-index",
      format: "table",
      columns: ["name"],
      sort: "name",
      activityHalfLife: 30,
      relations: ["depends-on", "fork-of", "template", "mentions"],
      relationsLimit: 6,
      leakPolicy: "fail",
      ungroupedLabel: "Ungrouped",
      groupBy: "topic",
      multiGroup: false,
      languageLimit: 5,
      minLanguageShare: 5,
      require: [],
      failOnMissing: false,
      dryRun: false,
      ...overrides,
    },
    rules,
    topicAliases: new Map(),
    ignoreTopics: new Set(),
    topicGroups: new Map(),
    topicPriority: [],
    languageAliases: new Map(),
    ignoredLanguages: new Set(),
    token: "t",
    credentialKind: "token",
  };
}

const repos = [
  repo("pub"),
  repo("priv", { isPrivate: true }),
  repo("old", { isArchived: true }),
  repo("fork", { isFork: true }),
];

test("archived repositories and forks are dropped by default; private ones are excluded", () => {
  assert.deepEqual(
    select(repos, settings()).included.map((r) => r.name),
    ["pub"],
  );
});

test("private-repos count names none and adds to the total", () => {
  const out = select(repos, settings({ privateRepos: "count" }));
  assert.deepEqual(
    out.included.map((r) => r.name),
    ["pub"],
  );
  assert.equal(out.countedPrivate, 1);
});

test("private-repos include names them", () => {
  assert.deepEqual(
    select(repos, settings({ privateRepos: "include" })).included.map(
      (r) => r.name,
    ),
    ["pub", "priv"],
  );
});

test("archived and forks can be included", () => {
  const out = select(
    repos,
    settings({ includeArchived: true, includeForks: true }),
  );
  assert.deepEqual(
    out.included.map((r) => r.name),
    ["pub", "old", "fork"],
  );
});

test("an explicit include rule overrides the private default", () => {
  const out = select(
    repos,
    settings({}, [{ match: "priv", action: "include" }]),
  );
  assert.deepEqual(
    out.included.map((r) => r.name),
    ["pub", "priv"],
  );
});

test("naming a private repository in a public repository is refused", () => {
  const included = select(
    repos,
    settings({ privateRepos: "include" }),
  ).included;
  assert.throws(() => {
    assertSafeToName(included, false);
  }, /private repositories would be named/);
  assert.doesNotThrow(() => {
    assertSafeToName(included, true);
  });
  assert.doesNotThrow(() => {
    assertSafeToName([repo("pub")], false);
  });
});

test("a rule cannot smuggle a private name into a public target", () => {
  const included = select(
    repos,
    settings({}, [{ match: "priv", action: "include" }]),
  ).included;
  assert.throws(() => {
    assertSafeToName(included, false);
  });
});

test("asking for private repositories with only the default token is refused", () => {
  assert.throws(() => {
    assertCredentialSeesPrivate("all", "default");
  }, /needs a credential/);
  assert.doesNotThrow(() => {
    assertCredentialSeesPrivate("all", "app");
  });
  assert.doesNotThrow(() => {
    assertCredentialSeesPrivate("all", "token");
  });
  assert.doesNotThrow(() => {
    assertCredentialSeesPrivate("public", "default");
  });
});

const YEAR_DAYS = 365;
const QUARTER_DAYS = 90;
const COMMITS = 3;
const active = { last7: 0, last30: 0, last90: 0, last365: 1 };
const quarter = { last7: 0, last30: 0, last90: 1, last365: 1 };

test("repositories with no commit inside the cut-off are left out and not counted", () => {
  const dated = [
    repo("recent", { commits: quarter }),
    repo("yearly", { commits: active }),
    repo("older"),
    repo("priv", { isPrivate: true, commits: active }),
    repo("priv-older", { isPrivate: true }),
  ];
  const year = select(
    dated,
    settings({ cutoffDays: YEAR_DAYS, privateRepos: "count" }),
  );
  assert.deepEqual(
    year.included.map((r) => r.name),
    ["recent", "yearly"],
  );
  assert.equal(year.countedPrivate, 1);
  assert.deepEqual(
    year.candidates.map((r) => r.name),
    ["recent", "yearly", "older"],
  );
  assert.deepEqual(
    select(dated, settings({ cutoffDays: QUARTER_DAYS })).included.map(
      (r) => r.name,
    ),
    ["recent"],
  );
  assert.deepEqual(
    select(dated, settings({ cutoffDays: null })).included.map((r) => r.name),
    ["recent", "yearly", "older"],
  );
});

function parsed(env: Readonly<Record<string, string>>): Settings["config"] {
  const all = {
    INPUT_OWNER: "acme",
    INPUT_OUTPUT_PATHS: "README.md",
    INPUT_GITHUB_TOKEN: "t",
    ...env,
  };
  const saved = process.env;
  process.env = { ...saved, ...all };
  try {
    return readSettings().config;
  } finally {
    process.env = saved;
  }
}

test("by default authors are derived from the owner and the cut-off is a year", () => {
  const config = parsed({});
  assert.deepEqual(config.authors, { kind: "default" });
  assert.equal(config.cutoffDays, YEAR_DAYS);
});

test("authors can be listed as text or YAML, or opened to everyone", () => {
  const expected = { kind: "list", logins: ["ada", "bo"] };
  assert.deepEqual(parsed({ INPUT_AUTHORS: "ada, bo" }).authors, expected);
  assert.deepEqual(parsed({ INPUT_AUTHORS: "- ada\n- bo" }).authors, expected);
  assert.deepEqual(parsed({ INPUT_AUTHORS: "*" }).authors, {
    kind: "everyone",
  });
});

test("@members asks for the organisation's members", () => {
  assert.deepEqual(parsed({ INPUT_AUTHORS: "@members" }).authors, {
    kind: "members",
  });
});

test("the App token asks to read members only when @members needs it", () => {
  const action = readFileSync(
    new URL("../action.yml", import.meta.url),
    "utf8",
  );
  assert.ok(
    action.includes(
      "permission-members: ${{ inputs.authors == '@members' && 'read' || '' }}",
    ),
  );
});

test("a malformed author list is refused", () => {
  assert.throws(() => parsed({ INPUT_AUTHORS: "ada bo" }), /ada bo/);
  assert.throws(() => parsed({ INPUT_AUTHORS: '"*", ada' }));
});

test("the cut-off is one of the commit windows, or none", () => {
  assert.equal(parsed({ INPUT_CUTOFF_DAYS: "90" }).cutoffDays, QUARTER_DAYS);
  assert.equal(parsed({ INPUT_CUTOFF_DAYS: "none" }).cutoffDays, null);
  assert.throws(() => parsed({ INPUT_CUTOFF_DAYS: "100" }), /cutoff-days/);
});

test("every input action.yml declares reaches the script", () => {
  const action = readFileSync(
    new URL("../action.yml", import.meta.url),
    "utf8",
  );
  const { inputs } = z
    .object({ inputs: z.record(z.string(), z.unknown()) })
    .parse(parse(action));
  for (const name of Object.keys(inputs)) {
    const variable = `INPUT_${name.toUpperCase().replaceAll("-", "_")}`;
    assert.ok(action.includes(`${variable}: \${{`), `${name} is not forwarded`);
  }
});

test("a run lists only repositories the owner committed to this year", async () => {
  const directory = mkdtempSync(join(tmpdir(), "repo-index-"));
  const readme = join(directory, "README.md");
  writeFileSync(readme, "<!-- repo-index:start -->\n<!-- repo-index:end -->\n");
  const names = ["mine", "bots-only", "quiet"];
  const node = (name: string): object => ({
    name,
    nameWithOwner: `ada/${name}`,
    url: `https://github.com/ada/${name}`,
    description: name,
    isPrivate: false,
    isArchived: false,
    isFork: false,
    stargazerCount: 0,
    pushedAt: null,
    owner: { login: "ada" },
    primaryLanguage: null,
    languages: { edges: [] },
    repositoryTopics: { nodes: [] },
    defaultBranchRef: {
      target: Object.fromEntries(
        ["last7", "last30", "last90", "last365"].map((window) => [
          window,
          { totalCount: name === "quiet" ? 0 : COMMITS },
        ]),
      ),
    },
  });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init): Promise<Response> => {
    const url = String(input instanceof Request ? input.url : input);
    const body = typeof init?.body === "string" ? init.body : "";
    const reply = (value: unknown): Response =>
      new Response(JSON.stringify(value), { status: 200 });
    if (url.endsWith("/users/ada")) {
      return Promise.resolve(
        reply({ login: "ada", type: "User", node_id: "id-ada" }),
      );
    }
    if (body.includes("repositoryOwner")) {
      return Promise.resolve(
        reply({
          data: {
            repositoryOwner: {
              repositories: {
                pageInfo: { hasNextPage: false, endCursor: null },
                nodes: names.map(node),
              },
            },
          },
        }),
      );
    }
    const data = Object.fromEntries(
      [
        ...body.matchAll(
          /(c\d+): repository\(owner: \\"ada\\", name: \\"([\w-]+)/g,
        ),
      ].map(([, alias = "", name = ""]) => [
        alias,
        {
          defaultBranchRef: {
            target: { history: { totalCount: name === "mine" ? 1 : 0 } },
          },
        },
      ]),
    );
    return Promise.resolve(reply({ data }));
  };
  const env = {
    INPUT_OWNER: "ada",
    INPUT_OUTPUT_PATHS: readme,
    INPUT_GITHUB_TOKEN: "t",
    INPUT_RELATIONS: "none",
  };
  const saved = process.env;
  process.env = {
    ...saved,
    ...env,
    GITHUB_REPOSITORY: undefined,
    GITHUB_OUTPUT: undefined,
    GITHUB_STEP_SUMMARY: undefined,
  };
  try {
    await run();
    const written = readFileSync(readme, "utf8");
    assert.match(written, /\[mine\]/);
    assert.doesNotMatch(written, /bots-only|quiet|### Older/);
    assert.match(written, /^1 repositories\./m);
  } finally {
    globalThis.fetch = realFetch;
    process.env = saved;
  }
});
