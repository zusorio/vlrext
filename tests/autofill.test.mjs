import { expect, test, vi } from "vitest";
import { defineAutofillTarget } from "../utils/autofill/types";
import { barracksMapVetoTarget } from "../utils/autofill/barracks/mapVeto";
import { fillBarracksMapVeto } from "../utils/autofill/barracks/mapVetoForm";
import {
  barracksScheduleCountdownTarget,
  toScheduleCountdownMatch,
} from "../utils/autofill/barracks/scheduleCountdown";
import {
  barracksLiveScoreboardTarget,
  toLiveScoreboard,
} from "../utils/autofill/barracks/liveScoreboard";
import { setInputValue } from "../utils/autofill/barracks/materialForm";
import { parseCompanionMatches, toMapVeto } from "../utils/matchSheet/index";
import { companion, fullMatch, vetoGrid } from "./matchSheetFixtures.mjs";

const parsed = (grid) => parseCompanionMatches(companion(grid)).matches[0];

vi.mock("../utils/autofill/barracks/mapVetoForm", { spy: true });

test("Barracks mappings preserve scores and apply to every veto team field", async () => {
  const match = parsed(fullMatch());
  const mappings = [{ source: " AL-PHA ", replacement: "Alpha Esports" }];
  const original = toMapVeto(match).value;
  const form = {};
  vi.mocked(fillBarracksMapVeto).mockResolvedValueOnce(undefined);
  await barracksMapVetoTarget.fill(form, match, mappings);
  const rename = (name) => (name === "Alpha" ? "Alpha Esports" : name);
  expect(fillBarracksMapVeto).toHaveBeenLastCalledWith(form, {
    ...original,
    team1: "Alpha Esports",
    maps: original.maps.map((map) => ({
      ...map,
      selectedBy: rename(map.selectedBy),
      defense: rename(map.defense),
      winner: rename(map.winner),
    })),
  });
  expect(toScheduleCountdownMatch(match, mappings)).toMatchObject({
    ok: true,
    value: { team1: "Alpha Esports", team2: "Beta", score1: 2, score2: 0, winner: "Team 1" },
  });
  expect(match.teamA.value).toBe("Alpha");

  const collision = [{ source: "Alpha", replacement: "Beta" }];
  expect(barracksMapVetoTarget.prepare(match, collision).ready).toBe(false);
  expect(barracksScheduleCountdownTarget.prepare(match, collision).ready).toBe(false);
});

test("the map-veto target projects canonical match data without source knowledge", () => {
  const readiness = barracksMapVetoTarget.prepare(parsed(fullMatch()));
  expect(readiness.ready).toBe(true);
  expect(readiness.summary).toBe(
    "BO3 · Alpha vs Beta · Lotus / Pearl / Ascent",
  );
  expect(readiness.errors).toEqual([]);

  const incomplete = vetoGrid();
  incomplete[10][1] = "";
  expect(barracksMapVetoTarget.prepare(parsed(incomplete)).ready).toBe(false);
});

test("the Spotify 8-match target projects resolved series scores", () => {
  const match = parsed(fullMatch());
  const readiness = barracksScheduleCountdownTarget.prepare(match);
  expect(readiness.ready).toBe(true);
  expect(readiness.summary).toBe("Alpha vs Beta · 2-0");
  expect(toScheduleCountdownMatch(match)).toMatchObject({
    ok: true,
    value: {
      team1: "Alpha",
      team2: "Beta",
      score1: 2,
      score2: 0,
      winner: "Team 1",
    },
  });

  match.seriesScores = [];
  expect(toScheduleCountdownMatch(match)).toMatchObject({
    ok: true,
    value: {
      team1: "Alpha",
      team2: "Beta",
      score1: null,
      score2: null,
      winner: "None",
    },
  });

  match.seriesScores = [
    { team: "Alpha", score: { status: "missing", value: null } },
    { team: "Beta", score: { status: "missing", value: null } },
  ];
  expect(barracksScheduleCountdownTarget.prepare(match).ready).toBe(true);

  match.seriesScores = parsed(fullMatch()).seriesScores;
  match.seriesScores[0].score.status = "conflict";
  expect(barracksScheduleCountdownTarget.prepare(match).ready).toBe(false);
});

test("the live scoreboard target projects the selected match without requiring a map", () => {
  const match = parsed(fullMatch());
  const readiness = barracksLiveScoreboardTarget.prepare(match);
  expect(readiness.ready).toBe(true);
  expect(readiness.summary).toBe("Alpha vs Beta · 2-0");
  expect(toLiveScoreboard(match)).toMatchObject({
    ok: true,
    value: {
      format: "BO3",
      team1: "Alpha",
      team2: "Beta",
      score1: 2,
      score2: 0,
    },
  });

  match.format = null;
  match.seriesScores = [];
  const pending = toLiveScoreboard(match);
  expect(pending).toMatchObject({
    ok: true,
    value: { format: null, score1: null, score2: null },
  });
  expect(pending.warnings).toHaveLength(3);
});

test("the Spotify 8-match target accepts at most eight assigned matches", async () => {
  expect(barracksScheduleCountdownTarget.maxMatches).toBe(8);
  await expect(
    barracksScheduleCountdownTarget.fillMany?.(
      {},
      Array.from({ length: 9 }, () => parsed(fullMatch())),
    ),
  ).rejects.toThrow("at most 8");
});

test("the map-veto projection includes only complete, resolved map results", () => {
  const match = parsed(fullMatch());
  const result = toMapVeto(match);
  expect(result.ok).toBe(true);
  expect(result.value.maps.map((map) => map.score)).toEqual([
    [13, 8],
    [13, 2],
    null,
  ]);
  expect(result.value.maps.map((map) => map.winner)).toEqual([
    "Alpha",
    "Alpha",
    null,
  ]);

  match.maps[0].scores[1].score.status = "conflict";
  match.maps[0].scores[1].score.value = null;
  const conflict = toMapVeto(match);
  expect(conflict.ok).toBe(true);
  expect(conflict.value.maps[0].score).toBe(null);
  expect(conflict.value.maps[0].winner).toBe(null);
});

test("text autofill emits the Angular input events", () => {
  const events = [];
  class FormEvent {
    constructor(type, options) {
      this.type = type;
      this.bubbles = options.bubbles;
    }
  }
  const inputPrototype = {};
  Object.defineProperty(inputPrototype, "value", {
    set(value) {
      this.currentValue = value;
    },
  });
  const input = Object.assign(Object.create(inputPrototype), {
    ownerDocument: { defaultView: { Event: FormEvent } },
    dispatchEvent(event) {
      events.push([event.type, event.bubbles]);
    },
  });

  setInputValue(input, "13-8");

  expect(input.currentValue).toBe("13-8");
  expect(events).toEqual([
    ["input", true],
    ["change", true],
  ]);
});

test("target definitions discover roots and keep prepared payloads inside the adapter", async () => {
  const form = {};
  const apply = vi.fn();
  const target = defineAutofillTarget({
    id: "test",
    label: "Test form",
    actionLabel: "Fill test form",
    selector: ".test-form",
    prepare: (match) => ({
      ok: true,
      value: match.teamA.value,
      summary: "Ready",
    }),
    apply,
  });
  const scope = { querySelectorAll: vi.fn(() => [form]) };

  expect(target.findRoots(scope)).toEqual([form]);
  expect(scope.querySelectorAll).toHaveBeenCalledWith(".test-form");
  await target.fill(form, parsed(fullMatch()));
  expect(apply).toHaveBeenCalledWith(form, "Alpha");
});
