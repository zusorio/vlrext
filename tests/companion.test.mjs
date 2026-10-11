import assert from "node:assert/strict";
import { after, test } from "node:test";
import { loadMatchParser } from "./loadMatchParser.mjs";
import { companion as rows, fullMatch } from "./matchSheetFixtures.mjs";

const { companion: api, cleanup } = await loadMatchParser();
after(cleanup);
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

test("endpoint normalization accepts instance and copied sheet URLs without duplicating paths", () => {
  for (const path of [
    "",
    "/",
    "/spreadsheets",
    "/spreadsheet?id=book&sheet=Matches#anchor",
  ])
    assert.equal(api.normalizeEndpoint(`${endpoint}${path}`), endpoint);
  assert.equal(api.endpointPermission(endpoint), "http://companion.test/*");
  for (const url of [
    "",
    "localhost:8000",
    "file:///tmp/data",
    "http://user:secret@companion.test",
  ])
    assert.throws(() => api.normalizeEndpoint(url));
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
  assert.equal(found.length, 2);
  const url = new URL(api.sheetUrl(endpoint, found[0]));
  assert.equal(url.origin, "http://companion.test:8000");
  assert.equal(url.searchParams.get("sheet"), "Map & Scores");
  assert.notEqual(found[0].key, found[1].key);
  assert.throws(() => api.discoverSheets({ sheets: [] }, endpoint));
  assert.throws(() =>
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
  );
});

test("HTTP client uses read-only requests, checks HTTP/JSON/row schemas, and bounds request duration", async () => {
  const requests = [];
  const client = new api.CompanionClient(async (url, options) => {
    requests.push([url, options]);
    return json(
      url.endsWith("/spreadsheets") ? index(sheet()) : rows(fullMatch()),
    );
  });
  assert.equal((await client.discover(endpoint)).length, 1);
  assert.equal((await client.read(endpoint, sheet())).length, 23);
  assert.equal(requests[0][1].credentials, "omit");
  assert.equal(requests[0][1].redirect, "error");
  assert.equal(requests[0][1].cache, "no-store");
  await assert.rejects(
    new api.CompanionClient(async () => json({}, 503)).discover(endpoint),
    /HTTP 503/,
  );
  await assert.rejects(
    new api.CompanionClient(async () => new Response("invalid")).discover(
      endpoint,
    ),
    /invalid JSON/,
  );
  await assert.rejects(
    new api.CompanionClient(async () => json([{ A: {} }])).read(
      endpoint,
      sheet(),
    ),
    /Invalid value/,
  );
  const timeout = new api.CompanionClient(
    (_url, options) =>
      new Promise((_resolve, reject) =>
        options.signal.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        ),
      ),
    5,
  );
  await assert.rejects(timeout.read(endpoint, sheet()), /timed out/);
});

test("the default fetch transport retains the browser global receiver", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = function () {
    assert.equal(this, globalThis);
    return Promise.resolve(json(index(sheet())));
  };
  try {
    assert.equal(
      (await new api.CompanionClient().discover(endpoint)).length,
      1,
    );
  } finally {
    globalThis.fetch = original;
  }
});

test("discovery starts with every sheet disabled; only enabled sheets are fetched", async () => {
  const h = harness();
  assert.equal(
    (await h.service.handle({ type: "endpoint", endpoint })).ok,
    true,
  );
  assert.equal(h.state().sheets.length, 2);
  assert.deepEqual(h.config().enabledSheets, []);
  assert.equal(h.calls.filter(([type]) => type === "read").length, 0);
  await h.service.handle({ type: "sheet", key: sheet().key, enabled: true });
  assert.equal(h.matches().length, 1);
  await h.service.handle({ type: "refresh" });
  assert.ok(
    h.calls
      .filter(([type]) => type === "read")
      .every(([, , key]) => key === sheet().key),
  );
});

test("multiple match selections persist and disabling a sheet drops its cache and selections only", async () => {
  const h = harness();
  await h.service.handle({ type: "endpoint", endpoint });
  for (const item of h.sources)
    await h.service.handle({ type: "sheet", key: item.key, enabled: true });
  for (const item of h.matches())
    assert.equal(
      (await h.service.handle({ type: "match", key: item.key, selected: true }))
        .ok,
      true,
    );
  assert.equal(h.config().selectedMatches.length, 2);
  await h.service.handle({ type: "sheet", key: sheet().key, enabled: false });
  assert.equal(h.config().selectedMatches.length, 1);
  assert.equal(h.state().caches[sheet().key], undefined);
  assert.equal(h.matches()[0].sheet.workbookId, "second");
  h.calls.length = 0;
  await h.service.handle({ type: "refresh" });
  assert.equal(h.calls.filter(([type]) => type === "read").length, 1);
  assert.equal(
    h.calls.find(([type]) => type === "read")[2],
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
  assert.notEqual(updated.match.id, original.match.id);
  assert.equal(updated.key, original.key);
  assert.ok(h.config().selectedMatches.includes(updated.key));
  assert.equal(updated.match.maps[0].scores[0].score.value, 12);
});

test("duplicate semantic identities are visible but cannot silently become a selected row", async () => {
  const h = harness();
  h.client.read = async () => rows([...fullMatch(), ...fullMatch()]);
  await h.service.handle({ type: "endpoint", endpoint });
  await h.service.handle({ type: "sheet", key: sheet().key, enabled: true });
  assert.equal(h.matches().length, 2);
  assert.ok(h.matches().every((match) => match.ambiguous));
  assert.equal(
    (
      await h.service.handle({
        type: "match",
        key: h.matches()[0].key,
        selected: true,
      })
    ).ok,
    false,
  );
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
  assert.equal(before.length, 2);
  assert.ok(before.every((match) => !match.ambiguous));
  assert.notEqual(before[0].key, before[1].key);
  assert.match(before[0].label, /Sheet row/);
  await h.service.handle({ type: "match", key: before[1].key, selected: true });
  h.client.read = async () => rows([[], ...compact, [], ...expanded]);
  await h.service.handle({ type: "refresh" });
  assert.deepEqual(
    h.matches().map((match) => match.key),
    before.map((match) => match.key),
  );
  assert.ok(h.config().selectedMatches.includes(h.matches()[1].key));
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
  assert.deepEqual(cache.rows, before.rows);
  assert.equal(cache.fetchedAt, before.fetchedAt);
  assert.equal(cache.error, "Offline");
  assert.equal(
    h.matches().find((match) => match.sheet.workbookId === "book").stale,
    true,
  );
  assert.equal(
    h.matches().find((match) => match.sheet.workbookId === "second").stale,
    false,
  );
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
  assert.equal(h.matches().length, 0);
  assert.equal(h.config().selectedMatches.length, 1);
  assert.equal(h.state().caches[sheet().key], undefined);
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
  assert.deepEqual(h.config().enabledSheets, []);
  assert.deepEqual(h.config().selectedMatches, []);
  assert.deepEqual(h.state().caches, {});
  await h.service.handle({ type: "disconnect" });
  assert.deepEqual(h.config(), api.emptyConfig());
  assert.deepEqual(h.state(), api.emptyState());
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
  assert.equal(first, second);
  await started;
  const change = h.service.handle({
    type: "endpoint",
    endpoint: "http://other.test/instance/Sheets",
  });
  release();
  await first;
  await change;
  assert.deepEqual(h.state().caches, {});
  assert.equal(h.state().endpoint, "http://other.test/instance/Sheets");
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
  assert.equal(reply.ok, false);
  assert.match(reply.error, /removed/);
  assert.equal(h.calls.length, 0);
  assert.equal(h.state().refreshing, false);
});

test("snapshots age into stale state and mismatched endpoint snapshots never leak into match choices", async () => {
  const h = harness();
  await h.service.handle({ type: "endpoint", endpoint });
  await h.service.handle({ type: "sheet", key: sheet().key, enabled: true });
  h.tick(api.STALE_AFTER_MS + 1);
  assert.equal(h.matches()[0].stale, true);
  h.state().endpoint = "http://different.test";
  assert.deepEqual(h.matches(), []);
});
