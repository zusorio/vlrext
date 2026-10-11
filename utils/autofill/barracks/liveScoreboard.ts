import { nameKey } from "../../matchSheet/grid";
import type { MatchFormat, ParsedMatch } from "../../matchSheet/types";
import { defineAutofillTarget } from "../types";
import {
  availableOptions,
  chooseOption,
  setInputValue,
  withSuppressedOverlays,
} from "./materialForm";

export interface LiveScoreboard {
  format: MatchFormat | null;
  team1: string;
  team2: string;
  score1: number | null;
  score2: number | null;
}

function scoreFor(match: ParsedMatch, team: string) {
  return match.seriesScores.find(
    (score) => nameKey(score.team) === nameKey(team),
  )?.score;
}

export function toLiveScoreboard(match: ParsedMatch):
  | {
      ok: true;
      value: LiveScoreboard;
      summary: string;
      warnings: string[];
    }
  | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const team1 = match.teamA.value;
  const team2 = match.teamB.value;
  if (match.teamA.status !== "resolved" || !team1)
    errors.push("Team A is missing or conflicting.");
  if (match.teamB.status !== "resolved" || !team2)
    errors.push("Team B is missing or conflicting.");
  if (team1 && team2 && nameKey(team1) === nameKey(team2))
    errors.push("Team A and Team B must be different teams.");
  if (errors.length || !team1 || !team2)
    return { ok: false, errors: [...new Set(errors)] };

  const team1Score = scoreFor(match, team1);
  const team2Score = scoreFor(match, team2);
  for (const [label, score] of [
    ["Team A", team1Score],
    ["Team B", team2Score],
  ] as const) {
    if (score?.status === "conflict")
      errors.push(`${label} series score is conflicting.`);
  }
  if (errors.length) return { ok: false, errors: [...new Set(errors)] };

  if (!match.format)
    warnings.push(
      "The match format is unavailable; the current scoreboard format will be left unchanged.",
    );
  if (
    !team1Score ||
    team1Score.status !== "resolved" ||
    team1Score.value === null
  )
    warnings.push(
      "Team A has no resolved series score; its scoreboard value will be left unchanged.",
    );
  if (
    !team2Score ||
    team2Score.status !== "resolved" ||
    team2Score.value === null
  )
    warnings.push(
      "Team B has no resolved series score; its scoreboard value will be left unchanged.",
    );

  const score1 =
    team1Score?.status === "resolved" && team1Score.value !== null
      ? team1Score.value
      : null;
  const score2 =
    team2Score?.status === "resolved" && team2Score.value !== null
      ? team2Score.value
      : null;

  return {
    ok: true,
    value: {
      format: match.format,
      team1,
      team2,
      score1,
      score2,
    },
    summary: `${team1} vs ${team2} · ${
      score1 !== null && score2 !== null
        ? `${score1}-${score2}`
        : "score pending"
    }`,
    warnings,
  };
}

function scoreboardRow(root: Element) {
  const header = Array.from(
    root.querySelectorAll<HTMLElement>(".col-head"),
  ).find(
    (candidate) =>
      candidate
        .querySelector<HTMLElement>(".title-card")
        ?.textContent?.trim() === "Live Match Options",
  );
  const row = header?.querySelector<HTMLElement>(".matchop");
  const format = row?.querySelector<HTMLElement>("mat-select") ?? null;
  const scores = row
    ? Array.from(row.querySelectorAll<HTMLInputElement>('input[type="text"]'))
    : [];
  return { row, format, scores };
}

export function liveScoreboardUiAnchor(root: Element) {
  return (
    scoreboardRow(root).row?.querySelector<HTMLElement>(".icons button") ?? root
  );
}

export async function fillBarracksLiveScoreboard(
  root: Element,
  scoreboard: LiveScoreboard,
) {
  if (!root.matches("app-stream .black-card"))
    throw new Error("The Barracks live-match sidebar is no longer available.");

  await withSuppressedOverlays(root, async () => {
    const fields = scoreboardRow(root);
    if (!fields.row || !fields.format || fields.scores.length < 2)
      throw new Error(
        "Barracks changed its live scoreboard markup; no values were filled.",
      );

    const format = scoreboard.format;
    if (format !== null) {
      const options = await availableOptions(fields.format);
      if (!options.some((option) => nameKey(option) === nameKey(format)))
        throw new Error(
          `The live scoreboard has no option for format “${format}”.`,
        );
    }

    if (format !== null) await chooseOption(fields.format, format);
    if (scoreboard.score1 !== null)
      setInputValue(fields.scores[0]!, String(scoreboard.score1));
    if (scoreboard.score2 !== null)
      setInputValue(fields.scores[1]!, String(scoreboard.score2));
  });
}

export const barracksLiveScoreboardTarget =
  defineAutofillTarget<LiveScoreboard>({
    id: "barracks-live-scoreboard",
    label: "Live scoreboard",
    actionLabel: "Fill scoreboard",
    source: "live",
    selector: "app-stream .black-card:has(.title-card)",
    uiAnchor: liveScoreboardUiAnchor,
    prepare(match) {
      return toLiveScoreboard(match);
    },
    apply: fillBarracksLiveScoreboard,
  });
