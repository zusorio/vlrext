import { diagnose, parseBlocks, source } from "./blocks";
import {
  cell,
  gridFromClipboard,
  gridFromCompanion,
  nameKey,
  type Grid,
} from "./grid";
import { resolveMatch, toMapVeto } from "./resolve";
import type { Diagnostic, MapVetoResult, ParsedSheet } from "./types";

export * from "./types";
export { gridFromClipboard, gridFromCompanion } from "./grid";
export { toMapVeto } from "./resolve";

/** Split on match headings, stage changes, and otherwise unnumbered veto boxes. */
export function parseMatchGrid(grid: Grid): ParsedSheet {
  const diagnostics: Diagnostic[] = [];
  const spans: {
    start: number;
    end: number;
    stage: string | null;
    number: number | null;
  }[] = [];
  let stage: string | null = null;
  let active: (typeof spans)[number] | null = null;
  let hasVeto = false;
  const finish = (end: number) => {
    if (active) {
      active.end = end;
      spans.push(active);
    }
    active = null;
    hasVeto = false;
  };
  for (let row = 0; row < grid.length; row += 1) {
    const values = grid[row] ?? [];
    const first = values.findIndex((value) => value.trim());
    const stageLabel =
      values.filter((value) => value.trim()).length === 1 &&
      /\bmatchups\s*$/i.test(values[first] ?? "")
        ? values[first]
        : null;
    if (stageLabel) {
      finish(row);
      stage = stageLabel.trim().replace(/\s+matchups\s*$/i, "");
    }
    const numbered = (values[first] ?? "")
      .trim()
      .match(/^match\s*(\d+)\s*:\s*$/i);
    const vsColumn = values.findIndex((value) => /^vs$/i.test(value.trim()));
    const matchup =
      vsColumn > 0 &&
      values.slice(0, vsColumn).filter((value) => value.trim()).length === 1 &&
      values.slice(vsColumn + 1).some((value) => value.trim());
    const veto = values.some((value) => nameKey(value) === "mapvetoes");
    if (numbered || matchup) {
      finish(row);
      active = {
        start: row,
        end: grid.length,
        stage,
        number: numbered ? Number(numbered[1]) : null,
      };
    } else if (veto && hasVeto) {
      finish(row);
    }
    if (
      !active &&
      (veto ||
        values.some((value) =>
          /^map \d+\s*:$|^map \d+ score$|^final score$|^team a$/i.test(
            value.trim(),
          ),
        ))
    ) {
      const scoreColumn = values.findIndex((value) =>
        /^map \d+ score$|^final score$/i.test(value.trim()),
      );
      const includeTeamHeader =
        scoreColumn >= 0 &&
        row > 0 &&
        cell(grid, row - 1, scoreColumn + 1) &&
        cell(grid, row - 1, scoreColumn + 2);
      active = {
        start: includeTeamHeader ? row - 1 : row,
        end: grid.length,
        stage,
        number: null,
      };
    }
    if (veto) hasVeto = true;
  }
  finish(grid.length);
  const matches = spans.map((span) => {
    const matchDiagnostics: Diagnostic[] = [];
    const blocks = parseBlocks(grid, span.start, span.end, matchDiagnostics);
    return resolveMatch(
      blocks,
      {
        id: `row-${span.start + 1}`,
        stage: span.stage,
        matchNumber: span.number,
        startRow: span.start + 1,
        endRow: span.end,
      },
      matchDiagnostics,
    );
  });
  const headings = new Map<string, typeof matches>();
  for (const match of matches) {
    if (match.matchNumber === null) continue;
    const key = `${match.stage ?? ""}\u0000${match.matchNumber}`;
    headings.set(key, [...(headings.get(key) ?? []), match]);
  }
  for (const repeated of headings.values())
    if (repeated.length > 1) {
      const locations = repeated.map((match) =>
        source(
          match.startRow - 1,
          Math.max(
            0,
            (grid[match.startRow - 1] ?? []).findIndex((value) => value.trim()),
          ),
        ),
      );
      const first = repeated[0];
      if (!first) continue;
      const message = `The ${first.stage ?? "unlabeled stage"} / Match ${first.matchNumber} heading appears more than once. These blocks remain separate.`;
      diagnose(diagnostics, "duplicate-match-heading", message, locations);
      repeated.forEach((match) =>
        diagnose(
          match.diagnostics,
          "duplicate-match-heading",
          message,
          locations,
        ),
      );
    }
  if (
    !matches.length &&
    grid.some((row, index) =>
      row.some((_, column) => cell(grid, index, column)),
    )
  )
    diagnose(
      diagnostics,
      "unrecognized-sheet",
      "Could not find a matchup, map veto, individual map, or score block.",
      [],
      "error",
    );
  return { matches, diagnostics };
}

export const parseClipboardMatches = (text: string) =>
  parseMatchGrid(gridFromClipboard(text));
export const parseCompanionMatches = (payload: unknown) =>
  parseMatchGrid(gridFromCompanion(payload));

/** Clipboard compatibility API: never silently select one of several matches. */
export function parseClipboardMapVeto(text: string): MapVetoResult {
  if (!text.trim()) return { ok: false, errors: ["Paste a copied match box."] };
  let sheet: ParsedSheet;
  try {
    sheet = parseClipboardMatches(text);
  } catch (error) {
    return {
      ok: false,
      errors: [
        error instanceof Error
          ? error.message
          : "Could not read the pasted sheet.",
      ],
    };
  }
  if (sheet.matches.length > 1)
    return {
      ok: false,
      errors: [
        "The source contains multiple matches. Copy exactly one match or map-veto box.",
      ],
    };
  if (!sheet.matches.length)
    return {
      ok: false,
      errors: [
        "Could not find the matchup or Map Vetoes header. Copy the complete three-column map-veto box.",
      ],
    };
  const [match] = sheet.matches;
  return match
    ? toMapVeto(match)
    : { ok: false, errors: ["Could not find a match in the copied source."] };
}
