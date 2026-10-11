import { expect, test, vi } from "vitest";
import { defineAutofillTarget } from "../utils/autofill/types";
import { barracksMapVetoTarget } from "../utils/autofill/barracks/mapVeto";
import { parseCompanionMatches } from "../utils/matchSheet/index";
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
