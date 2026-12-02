import * as clientApi from "../utils/companion/client";
import * as matchesApi from "../utils/companion/matches";
import * as serviceApi from "../utils/companion/service";
import * as typesApi from "../utils/companion/types";
import { TEAM_NAME_MAPPINGS_KEY } from "../utils/autofill/teamNameMappings";
import { companion as rows, fullMatch } from "./matchSheetFixtures.mjs";

const api = { ...clientApi, ...matchesApi, ...serviceApi, ...typesApi };
const endpoint = "http://companion.test:8000/instance/Google_Sheets";
const sheet = (id = "book", name = "Matches") => ({
  key: JSON.stringify([id, name]),
  workbookId: id,
  workbookTitle: `Workbook ${id}`,
  name,
});
const index = (...sheets) =>
  sheets.map((item) => ({
    id: item.workbookId,
    title: item.workbookTitle,
    json: [api.sheetUrl(endpoint, item)],
  }));
const json = (value, status = 200) =>
  new Response(JSON.stringify(value), { status });
function harness() {
  const data = {};
  const calls = [];
  const sources = [sheet(), sheet("second")];
  let clock = 10_000;
  const storage = {
    async get(keys) {
      return structuredClone(
        Object.fromEntries(keys.map((key) => [key, data[key]])),
      );
    },
    async set(items) {
      Object.assign(data, structuredClone(items));
    },
  };
  const client = {
    async discover(url) {
      calls.push(["discover", url]);
      return structuredClone(sources);
    },
    async read(url, item) {
      calls.push(["read", url, item.key]);
      return rows(fullMatch());
    },
  };
  const service = new api.CompanionService(
    storage,
    client,
    async () => true,
    () => clock,
  );
  return {
    data,
    calls,
    sources,
    client,
    storage,
    service,
    config: () => data[api.CONFIG_KEY],
    state: () => data[api.STATE_KEY],
    matches: () =>
      api.availableMatches(data[api.CONFIG_KEY], data[api.STATE_KEY], clock),
    tick: (ms) => (clock += ms),
  };
}

test("team mappings can be saved, updated, and removed independently of the connection", async () => {
  const { service, storage } = harness();
  const update = (source, replacement) =>
    service.handle({ type: "team-name-mapping", source, replacement });
  const savedMappings = async () =>
    (await storage.get([TEAM_NAME_MAPPINGS_KEY]))[TEAM_NAME_MAPPINGS_KEY];

  expect(await Promise.all([update("Alpha", "Alpha Team"), update("Beta", "Beta Team")]))
    .toEqual([{ ok: true }, { ok: true }]);
  expect(await update(" AL-PHA ", " Alpha Esports ")).toEqual({ ok: true });
  expect(await update("Beta", " ")).toMatchObject({ ok: false });
  await service.handle({ type: "endpoint", endpoint });
  await service.handle({ type: "disconnect" });
  expect(await savedMappings()).toEqual([
    { source: "Beta", replacement: "Beta Team" },
    { source: "AL-PHA", replacement: "Alpha Esports" },
  ]);
  expect(await update("beta", null)).toEqual({ ok: true });
  expect(await savedMappings()).toEqual([{ source: "AL-PHA", replacement: "Alpha Esports" }]);
});

test("endpoint normalization accepts instance and copied sheet URLs without duplicating paths", () => {
  for (const path of [
    "",
    "/",
    "/spreadsheets",
    "/spreadsheet?id=book&sheet=Matches#anchor",
  ])
    expect(api.normalizeEndpoint(`${endpoint}${path}`)).toBe(endpoint);
  expect(api.endpointPermission(endpoint)).toBe("http://companion.test/*");
  for (const url of [
    "",
    "localhost:8000",
    "file:///tmp/data",
    "http://user:secret@companion.test",
  ])
    expect(() => api.normalizeEndpoint(url)).toThrow();
});

test("discovery includes every workbook tab, deduplicates links, and rebuilds requests on the chosen endpoint", () => {
  const payload = index(
    sheet("one", "Map & Scores"),
    sheet("two", "Other Tab"),
  );
  payload[0].json.push(payload[0].json[0]);
  payload[0].json[0] = payload[0].json[0].replace(
    "http://companion.test:8000",
    "http://127.0.0.1:8000",
  );
  const found = api.discoverSheets(payload, endpoint);
  expect(found.length).toBe(2);
  const url = new URL(api.sheetUrl(endpoint, found[0]));
  expect(url.origin).toBe("http://companion.test:8000");
  expect(url.searchParams.get("sheet")).toBe("Map & Scores");
  expect(found[0].key).not.toBe(found[1].key);
  expect(() => api.discoverSheets({ sheets: [] }, endpoint)).toThrow();
  expect(() =>
    api.discoverSheets(
      [
        {
          id: "one",
          title: "Book",
          json: [`${endpoint}/spreadsheet?id=wrong&format=json&sheet=X`],
        },
      ],
      endpoint,
    ),
  ).toThrow();
});

test("HTTP client uses read-only requests, checks HTTP/JSON/row schemas, and bounds request duration", async () => {
  const requests = [];
  const client = new api.CompanionClient(async (url, options) => {
    requests.push([url, options]);
    return json(
      url.endsWith("/spreadsheets") ? index(sheet()) : rows(fullMatch()),
    );
  });
  expect((await client.discover(endpoint)).length).toBe(1);
  expect((await client.read(endpoint, sheet())).length).toBe(23);
  expect(requests[0][1].credentials).toBe("omit");
  expect(requests[0][1].redirect).toBe("error");
  expect(requests[0][1].cache).toBe("no-store");
  await expect(
    new api.CompanionClient(async () => json({}, 503)).discover(endpoint),
  ).rejects.toThrow(/HTTP 503/);
  await expect(
    new api.CompanionClient(async () => new Response("invalid")).discover(
      endpoint,
    ),
  ).rejects.toThrow(/invalid JSON/);
  await expect(
    new api.CompanionClient(async () => json([{ A: {} }])).read(
      endpoint,
      sheet(),
    ),
  ).rejects.toThrow(/Invalid value/);
  const timeout = new api.CompanionClient(
    (_url, options) =>
      new Promise((_resolve, reject) =>
        options.signal.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        ),
      ),
    5,
  );
  await expect(timeout.read(endpoint, sheet())).rejects.toThrow(/timed out/);
});

test("the default fetch transport retains the browser global receiver", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = function () {
    expect(this).toBe(globalThis);
    return Promise.resolve(json(index(sheet())));
  };
  try {
    expect((await new api.CompanionClient().discover(endpoint)).length).toBe(1);
  } finally {
    globalThis.fetch = original;
  }
});

test("discovery starts with every sheet disabled; only enabled sheets are fetched", async () => {
  const h = harness();
  expect((await h.service.handle({ type: "endpoint", endpoint })).ok).toBe(
    true,
  );
  expect(h.state().sheets.length).toBe(2);
  expect(h.config().enabledSheets).toEqual([]);
  expect(h.calls.filter(([type]) => type === "read").length).toBe(0);
  await h.service.handle({ type: "sheet", key: sheet().key, enabled: true });
  expect(h.matches().length).toBe(1);
  await h.service.handle({ type: "refresh" });
  expect(
    h.calls
      .filter(([type]) => type === "read")
      .every(([, , key]) => key === sheet().key),
  ).toBeTruthy();
});

test("multiple match selections persist and disabling a sheet drops its cache and selections only", async () => {
  const h = harness();
  await h.service.handle({ type: "endpoint", endpoint });
  for (const item of h.sources)
    await h.service.handle({ type: "sheet", key: item.key, enabled: true });
  for (const item of h.matches())
    expect(
      (await h.service.handle({ type: "match", key: item.key, selected: true }))
        .ok,
    ).toBe(true);
  expect(h.config().selectedMatches.length).toBe(2);
  await h.service.handle({ type: "sheet", key: sheet().key, enabled: false });
  expect(h.config().selectedMatches.length).toBe(1);
  expect(h.state().caches[sheet().key]).toBe(undefined);
  expect(h.matches()[0].sheet.workbookId).toBe("second");
  h.calls.length = 0;
  await h.service.handle({ type: "refresh" });
  expect(h.calls.filter(([type]) => type === "read").length).toBe(1);
  expect(h.calls.find(([type]) => type === "read")[2]).toBe(
    sheet("second").key,
  );
});

test("selected identity survives inserted rows and refreshed scores", async () => {
  const h = harness();
  await h.service.handle({ type: "endpoint", endpoint });
  await h.service.handle({ type: "sheet", key: sheet().key, enabled: true });
  const original = h.matches()[0];
  await h.service.handle({ type: "match", key: original.key, selected: true });
  const grid = fullMatch();
  grid[10][6] = "12";
  grid[18][7] = "12";
  h.client.read = async () => rows([[], [], ...grid]);
  h.tick(60_000);
  await h.service.handle({ type: "refresh" });
  const updated = h.matches()[0];
  expect(updated.match.id).not.toBe(original.match.id);
  expect(updated.key).toBe(original.key);
  expect(h.config().selectedMatches.includes(updated.key)).toBeTruthy();
  expect(updated.match.maps[0].scores[0].score.value).toBe(12);
});

test("duplicate semantic identities are visible but cannot silently become a selected row", async () => {
  const h = harness();
  h.client.read = async () => rows([...fullMatch(), ...fullMatch()]);
  await h.service.handle({ type: "endpoint", endpoint });
  await h.service.handle({ type: "sheet", key: sheet().key, enabled: true });
  expect(h.matches().length).toBe(2);
  expect(h.matches().every((match) => match.ambiguous)).toBeTruthy();
  expect(
    (
      await h.service.handle({
        type: "match",
        key: h.matches()[0].key,
        selected: true,
      })
    ).ok,
  ).toBe(false);
});

test("duplicate headings with distinct panel layouts stay selectable across inserted rows", async () => {
  const h = harness();
  const expanded = fullMatch();
  expanded[0][15] = "";
  expanded[0][17] = "";
  const compact = expanded.map((row) => row.slice(0, 15));
  h.client.read = async () => rows([...compact, ...expanded]);
  await h.service.handle({ type: "endpoint", endpoint });
  await h.service.handle({ type: "sheet", key: sheet().key, enabled: true });
  const before = h.matches();
  expect(before.length).toBe(2);
  expect(before.every((match) => !match.ambiguous)).toBeTruthy();
  expect(before[0].key).not.toBe(before[1].key);
  expect(before[0].label).toMatch(/Sheet row/);
  await h.service.handle({ type: "match", key: before[1].key, selected: true });
  h.client.read = async () => rows([[], ...compact, [], ...expanded]);
  await h.service.handle({ type: "refresh" });
  expect(h.matches().map((match) => match.key)).toEqual(
    before.map((match) => match.key),
  );
  expect(h.config().selectedMatches.includes(h.matches()[1].key)).toBeTruthy();
});

test("failed sheet requests preserve last successful evidence and mark it stale independently", async () => {
  const h = harness();
  await h.service.handle({ type: "endpoint", endpoint });
  for (const item of h.sources)
    await h.service.handle({ type: "sheet", key: item.key, enabled: true });
  const before = structuredClone(h.state().caches[sheet().key]);
  h.client.read = async (_url, item) => {
    if (item.workbookId === "book") throw new Error("Offline");
    return rows(fullMatch());
  };
  h.tick(60_000);
  await h.service.handle({ type: "refresh" });
  const cache = h.state().caches[sheet().key];
  expect(cache.rows).toEqual(before.rows);
  expect(cache.fetchedAt).toBe(before.fetchedAt);
  expect(cache.error).toBe("Offline");
  expect(
    h.matches().find((match) => match.sheet.workbookId === "book").stale,
  ).toBe(true);
  expect(
    h.matches().find((match) => match.sheet.workbookId === "second").stale,
  ).toBe(false);
});

test("a disappeared sheet hides its matches without replacing a selection with another match", async () => {
  const h = harness();
  await h.service.handle({ type: "endpoint", endpoint });
  await h.service.handle({ type: "sheet", key: sheet().key, enabled: true });
  await h.service.handle({
    type: "match",
    key: h.matches()[0].key,
    selected: true,
  });
  h.sources.shift();
  await h.service.handle({ type: "refresh" });
  expect(h.matches().length).toBe(0);
  expect(h.config().selectedMatches.length).toBe(1);
  expect(h.state().caches[sheet().key]).toBe(undefined);
});

test("endpoint changes and disconnect clear data and selections from the previous connection", async () => {
  const h = harness();
  await h.service.handle({ type: "endpoint", endpoint });
  await h.service.handle({ type: "sheet", key: sheet().key, enabled: true });
  await h.service.handle({
    type: "match",
    key: h.matches()[0].key,
    selected: true,
  });
  await h.service.handle({
    type: "endpoint",
    endpoint: "http://other.test:8000/instance/Sheets",
  });
  expect(h.config().enabledSheets).toEqual([]);
  expect(h.config().selectedMatches).toEqual([]);
  expect(h.state().caches).toEqual({});
  await h.service.handle({ type: "disconnect" });
  expect(h.config()).toEqual(api.emptyConfig());
  expect(h.state()).toEqual(api.emptyState());
});

test("concurrent refresh requests coalesce and a queued endpoint change cannot retain old data", async () => {
  const h = harness();
  await h.service.handle({ type: "endpoint", endpoint });
  await h.service.handle({ type: "sheet", key: sheet().key, enabled: true });
  let release;
  const started = new Promise((resolve) => {
    h.client.read = async () => {
      resolve();
      return new Promise((done) => {
        release = () => done(rows(fullMatch()));
      });
    };
  });
  const first = h.service.handle({ type: "refresh" });
  const second = h.service.handle({ type: "refresh" });
  expect(first).toBe(second);
  await started;
  const change = h.service.handle({
    type: "endpoint",
    endpoint: "http://other.test/instance/Sheets",
  });
  release();
  await first;
  await change;
  expect(h.state().caches).toEqual({});
  expect(h.state().endpoint).toBe("http://other.test/instance/Sheets");
});

test("revoked host access prevents network requests and reports a reconnect error", async () => {
  const h = harness();
  await h.service.handle({ type: "endpoint", endpoint });
  const blocked = new api.CompanionService(
    h.storage,
    h.client,
    async () => false,
  );
  h.calls.length = 0;
  const reply = await blocked.handle({ type: "refresh" });
  expect(reply.ok).toBe(false);
  expect(reply.error).toMatch(/removed/);
  expect(h.calls.length).toBe(0);
  expect(h.state().refreshing).toBe(false);
});

test("snapshots age into stale state and mismatched endpoint snapshots never leak into match choices", async () => {
  const h = harness();
  await h.service.handle({ type: "endpoint", endpoint });
  await h.service.handle({ type: "sheet", key: sheet().key, enabled: true });
  h.tick(api.STALE_AFTER_MS + 1);
  expect(h.matches()[0].stale).toBe(true);
  h.state().endpoint = "http://different.test";
  expect(h.matches()).toEqual([]);
});
