import { expect, test, vi } from "vitest";
import { defineAutofillTarget } from "../utils/autofill/types";
import { barracksMapVetoTarget } from "../utils/autofill/barracks/mapVeto";
import { setInputValue } from "../utils/autofill/barracks/materialForm";
import { parseCompanionMatches, toMapVeto } from "../utils/matchSheet/index";
import { companion, fullMatch, vetoGrid } from "./matchSheetFixtures.mjs";

const parsed = (grid) => parseCompanionMatches(companion(grid)).matches[0];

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
