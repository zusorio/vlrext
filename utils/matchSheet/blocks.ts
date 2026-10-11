import { cell, knownText, nameKey, normalize, type Grid } from "./grid";
import type {
  Diagnostic,
  IdentityBlock,
  MapBlock,
  MapTeamBlock,
  MatchBlocks,
  Observation,
  ScoreBlock,
  Side,
  SourceCell,
  TeamPair,
  VetoAction,
  VetoBlock,
} from "./types";

export const source = (row: number, column: number): SourceCell => ({
  row: row + 1,
  column: column + 1,
});

export function observe<T>(
  grid: Grid,
  row: number,
  column: number,
  block: Observation<T>["block"],
  parse: (raw: string) => T | null,
): Observation<T> {
  const raw = cell(grid, row, column);
  return { value: parse(raw), raw, source: source(row, column), block };
}

const text = (
  grid: Grid,
  row: number,
  column: number,
  block: Observation<string>["block"],
) => observe(grid, row, column, block, knownText);

export function diagnose(
  diagnostics: Diagnostic[],
  code: string,
  message: string,
  sources: SourceCell[],
  severity: Diagnostic["severity"] = "warning",
) {
  diagnostics.push({ code, message, sources, severity });
}

function findCells(
  grid: Grid,
  start: number,
  end: number,
  test: (value: string) => boolean,
) {
  const found: { row: number; column: number }[] = [];
  for (let row = start; row < end; row += 1) {
    grid[row]?.forEach((value, column) => {
      if (test(value.trim())) found.push({ row, column });
    });
  }
  return found;
}

function parseIdentity(grid: Grid, start: number, end: number): IdentityBlock {
  const firstBlock =
    findCells(
      grid,
      start,
      end,
      (value) =>
        nameKey(value) === "mapvetoes" ||
        /^map \d+\s*:$|^map \d+ score$|^team a$/i.test(value),
    )[0]?.row ?? end;
  const vs = findCells(
    grid,
    start,
    firstBlock,
    (value) => normalize(value) === "vs",
  )[0];
  let matchup: TeamPair | null = null;
  if (vs) {
    const row = grid[vs.row] ?? [];
    let left = vs.column - 1;
    let right = vs.column + 1;
    while (left >= 0 && !cell(grid, vs.row, left)) left -= 1;
    while (right < row.length && !cell(grid, vs.row, right)) right += 1;
    if (left >= 0 && right < row.length) {
      matchup = {
        left: text(grid, vs.row, left, "identity"),
        right: text(grid, vs.row, right, "identity"),
      };
    }
  }
  const labeledText = (label: string) => {
    const found = findCells(
      grid,
      start,
      end,
      (value) => nameKey(value) === label,
    )[0];
    return found ? text(grid, found.row, found.column + 1, "identity") : null;
  };
  const metadata = (label: string) => {
    const pattern = new RegExp(`^${label}\\s*:`, "i");
    const found = findCells(grid, start, end, (value) =>
      pattern.test(value),
    )[0];
    if (!found) return null;
    const raw = cell(grid, found.row, found.column).replace(pattern, "").trim();
    return raw
      ? {
          value: knownText(raw),
          raw,
          source: source(found.row, found.column),
          block: "identity" as const,
        }
      : text(grid, found.row, found.column + 1, "identity");
  };
  const selection = findCells(
    grid,
    start,
    end,
    (value) => nameKey(value) === "teamselection",
  ).find(({ row, column }) => /^(?:A|B)$/i.test(cell(grid, row, column + 1)));
  return {
    matchup,
    highSeed: labeledText("highseed"),
    lowSeed: labeledText("lowseed"),
    date: metadata("date"),
    time: metadata("time"),
    record: labeledText("swissrecord"),
    seedSelection: selection
      ? {
          team: text(grid, selection.row, selection.column - 1, "identity"),
          role: observe(
            grid,
            selection.row,
            selection.column + 1,
            "identity",
            (raw) => {
              const role = raw.toUpperCase();
              return role === "A" || role === "B" ? role : null;
            },
          ),
        }
      : null,
  };
}

function parseVetoes(
  grid: Grid,
  start: number,
  end: number,
  diagnostics: Diagnostic[],
): VetoBlock[] {
  const headers = findCells(
    grid,
    start,
    end,
    (value) => nameKey(value) === "mapvetoes",
  );
  // A three-column paste can begin at the matchup or Team A/B row.
  if (!headers.length) {
    const assignment = findCells(
      grid,
      start,
      end,
      (value) => normalize(value) === "team a",
    ).find(
      ({ row, column }) => normalize(cell(grid, row, column + 2)) === "team b",
    );
    if (assignment) headers.push(assignment);
  }
  return headers.map((header, index) => {
    const limit = headers[index + 1]?.row ?? end;
    const assignment = findCells(
      grid,
      header.row,
      limit,
      (value) => normalize(value) === "team a",
    ).find(
      ({ row, column }) =>
        column === header.column &&
        normalize(cell(grid, row, column + 2)) === "team b",
    );
    let teams: TeamPair | null = null;
    if (assignment) {
      const rightColumn = cell(grid, assignment.row + 1, assignment.column + 2)
        ? assignment.column + 2
        : assignment.column + 1;
      teams = {
        left: text(grid, assignment.row + 1, assignment.column, "veto"),
        right: text(grid, assignment.row + 1, rightColumn, "veto"),
      };
    }
    const table = findCells(
      grid,
      header.row,
      limit,
      (value) => normalize(value) === "veto",
    ).find(({ column }) => column === header.column);
    const actions: VetoAction[] = [];
    if (table) {
      for (let row = table.row + 1; row < limit; row += 1) {
        const label = cell(grid, row, table.column);
        const normalized = normalize(label);
        const kind =
          normalized === "decider"
            ? "decider"
            : /^team [ab]\s+.*\bban\b/.test(normalized)
              ? "ban"
              : /^team [ab]\s+pick side map \d+$/.test(normalized)
                ? "side"
                : /^team [ab]\s+pick map \d+$/.test(normalized)
                  ? "pick"
                  : null;
        if (!kind) continue;
        const mapNumber =
          kind === "pick" || kind === "side"
            ? Number(normalized.match(/map (\d+)$/)?.[1])
            : null;
        const previous = actions.at(-1);
        let effectiveMapNumber = mapNumber;
        if (
          kind === "side" &&
          previous?.kind === "pick" &&
          previous.choice.source.row === row &&
          previous.mapNumber !== mapNumber
        ) {
          effectiveMapNumber = previous.mapNumber;
          diagnose(
            diagnostics,
            "side-label-mismatch",
            `The side label names Map ${mapNumber}, but immediately follows the Map ${previous.mapNumber} pick.`,
            [source(row, table.column), previous.choice.source],
          );
        }
        actions.push({
          kind,
          label,
          teamRole: normalized.startsWith("team a")
            ? "A"
            : normalized.startsWith("team b")
              ? "B"
              : null,
          mapNumber,
          effectiveMapNumber,
          choice: text(grid, row, table.column + 1, "veto"),
          team: text(grid, row, table.column + 2, "veto"),
        });
      }
    }
    const mapCount = actions.some((action) => (action.mapNumber ?? 0) >= 4)
      ? 5
      : 3;
    for (const action of actions)
      if (action.kind === "decider") action.effectiveMapNumber = mapCount;
    return { source: source(header.row, header.column), teams, actions };
  });
}

function score(
  grid: Grid,
  row: number,
  column: number,
  block: "map" | "scores",
  diagnostics: Diagnostic[],
) {
  const observation = observe(grid, row, column, block, (raw) =>
    /^\d+(?:\.0+)?$/.test(raw) && Number.isSafeInteger(Number(raw))
      ? Number(raw)
      : null,
  );
  if (observation.raw && observation.value === null) {
    diagnose(
      diagnostics,
      "invalid-score",
      `“${observation.raw}” is not a non-negative integer score.`,
      [observation.source],
      "error",
    );
  }
  return observation;
}

function side(grid: Grid, row: number, column: number): Observation<Side> {
  return observe(grid, row, column, "map", (raw) => {
    const value = raw
      .replace(/\s+side$/i, "")
      .trim()
      .toUpperCase();
    return value === "ATK" || value === "DEF" ? value : null;
  });
}

function parseMaps(
  grid: Grid,
  start: number,
  end: number,
  diagnostics: Diagnostic[],
): MapBlock[] {
  const headers = findCells(grid, start, end, (value) =>
    /^map \d+\s*:$/i.test(value),
  );
  return headers.map((header) => {
    const limit =
      headers.find(
        (next) => next.column === header.column && next.row > header.row,
      )?.row ?? end;
    const column = header.column;
    const findLabel = (label: string, labelColumn = column) => {
      for (let row = header.row + 2; row < limit; row += 1) {
        if (nameKey(cell(grid, row, labelColumn)) === label) return row;
      }
      return null;
    };
    const scoreRow = findLabel("score");
    const parseTeam = (offset: number): MapTeamBlock => {
      const labelColumn = column + offset;
      const coachRow = findLabel("coach", labelColumn);
      const rosterEnd = Math.min(
        coachRow ?? Infinity,
        scoreRow ?? Infinity,
        header.row + 7,
        limit,
      );
      const players = [];
      for (let row = header.row + 2; row < rosterEnd; row += 1) {
        players.push({
          slot: row - header.row - 1,
          player: text(grid, row, labelColumn, "map"),
          agent: text(grid, row, labelColumn + 1, "map"),
        });
      }
      const detail = (label: string) => {
        const row = findLabel(label, labelColumn);
        return row === null ? null : text(grid, row, labelColumn + 1, "map");
      };
      const timeouts: MapTeamBlock["timeouts"] = [];
      for (let row = header.row + 2; row < limit; row += 1) {
        const timeout = cell(grid, row, labelColumn).match(/^timeout (\d+)$/i);
        if (timeout)
          timeouts.push({
            number: Number(timeout[1]),
            round: text(grid, row, labelColumn + 1, "map"),
          });
      }
      return {
        team: text(grid, header.row + 1, labelColumn, "map"),
        side: side(grid, header.row + 1, labelColumn + 1),
        players,
        coach:
          coachRow === null
            ? null
            : text(grid, coachRow, labelColumn + 1, "map"),
        timeouts,
        techPause: detail("techpause"),
        pauseReason: detail("reason"),
        impactedPlayer: detail("impacted"),
      };
    };
    return {
      source: source(header.row, column),
      number: Number(cell(grid, header.row, column).match(/\d+/)?.[0]),
      map: text(grid, header.row, column + 1, "map"),
      server:
        nameKey(cell(grid, header.row, column + 2)) === "server"
          ? text(grid, header.row, column + 3, "map")
          : null,
      teams: [parseTeam(0), parseTeam(2)],
      scores:
        scoreRow === null
          ? null
          : [
              score(grid, scoreRow, column + 1, "map", diagnostics),
              score(grid, scoreRow, column + 2, "map", diagnostics),
            ],
      winnerText:
        scoreRow === null ? null : text(grid, scoreRow, column + 3, "map"),
    };
  });
}

function parseScores(
  grid: Grid,
  start: number,
  end: number,
  diagnostics: Diagnostic[],
): ScoreBlock[] {
  const blocks: ScoreBlock[] = [];
  const consumed = new Set<string>();
  const headers = findCells(
    grid,
    start,
    end,
    (value) =>
      /^map \d+ score$/i.test(value) || nameKey(value) === "finalscore",
  );
  for (const header of headers) {
    if (consumed.has(`${header.row}:${header.column}`)) continue;
    const column = header.column;
    const teams =
      header.row > start
        ? {
            left: text(grid, header.row - 1, column + 1, "scores"),
            right: text(grid, header.row - 1, column + 2, "scores"),
          }
        : null;
    const block: ScoreBlock = {
      source: source(header.row, column),
      teams,
      maps: [],
      series: null,
      winnerText: null,
    };
    for (let row = header.row; row < end; row += 1) {
      const label = cell(grid, row, column);
      const number = label.match(/^map (\d+) score$/i)?.[1];
      if (!number && nameKey(label) !== "finalscore") break;
      consumed.add(`${row}:${column}`);
      if (number) {
        block.maps.push({
          mapNumber: Number(number),
          scores: [
            score(grid, row, column + 1, "scores", diagnostics),
            score(grid, row, column + 2, "scores", diagnostics),
          ],
        });
      } else {
        block.series = observe(grid, row, column + 1, "scores", (raw) => {
          const values = raw.match(/^(\d+)\s*[-:]\s*(\d+)$/);
          return values &&
            values
              .slice(1)
              .every((value) => Number.isSafeInteger(Number(value)))
            ? [Number(values[1]), Number(values[2])]
            : null;
        });
        if (block.series.raw && !block.series.value)
          diagnose(
            diagnostics,
            "invalid-series-score",
            "The final score is not a pair of non-negative integers.",
            [block.series.source],
            "error",
          );
        block.winnerText = text(grid, row, column + 2, "scores");
      }
    }
    blocks.push(block);
  }
  return blocks;
}

/** Read each region independently. Cross-block interpretation belongs in resolve.ts. */
export function parseBlocks(
  grid: Grid,
  start: number,
  end: number,
  diagnostics: Diagnostic[],
): MatchBlocks {
  return {
    identity: parseIdentity(grid, start, end),
    vetoes: parseVetoes(grid, start, end, diagnostics),
    maps: parseMaps(grid, start, end, diagnostics),
    scores: parseScores(grid, start, end, diagnostics),
  };
}
