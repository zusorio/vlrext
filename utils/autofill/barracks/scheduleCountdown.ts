import { nameKey } from "../../matchSheet/grid";
import type { ParsedMatch } from "../../matchSheet/types";
import { mapTeamName, type TeamNameMapping } from "../teamNameMappings";
import { defineAutofillTarget } from "../types";
import {
  availableOptions,
  chooseOption,
  labeledInput,
  labeledSelect,
  requireInput,
  requireSelect,
  setInputValue,
  withSuppressedOverlays,
} from "./materialForm";

export type ScheduleCountdownWinner = "Team 1" | "Team 2" | "None";

export interface ScheduleCountdownMatch {
  team1: string;
  team2: string;
  score1: number | null;
  score2: number | null;
  winner: ScheduleCountdownWinner;
}

function scoreFor(match: ParsedMatch, team: string) {
  return match.seriesScores.find(
    (score) => nameKey(score.team) === nameKey(team),
  )?.score;
}

export function toScheduleCountdownMatch(
  match: ParsedMatch,
  mappings?: readonly TeamNameMapping[],
):
  | {
      ok: true;
      value: ScheduleCountdownMatch;
      summary: string;
      warnings: string[];
    }
  | {
      ok: false;
      errors: string[];
    } {
  const errors: string[] = [];
  const team1 = match.teamA.value;
  const team2 = match.teamB.value;
  if (match.teamA.status !== "resolved" || !team1)
    errors.push("Team A is missing or conflicting.");
  if (match.teamB.status !== "resolved" || !team2)
    errors.push("Team B is missing or conflicting.");
  if (team1 && team2 && nameKey(team1) === nameKey(team2))
    errors.push("Team A and Team B must be different teams.");

  const team1Score = team1 ? scoreFor(match, team1) : undefined;
  const team2Score = team2 ? scoreFor(match, team2) : undefined;
  const noScoreYet =
    (!team1Score || team1Score.status === "missing") &&
    (!team2Score || team2Score.status === "missing");
  if (!noScoreYet) {
    if (team1Score?.status === "conflict" || team2Score?.status === "conflict")
      errors.push("The series score is conflicting.");
    else if (
      team1Score?.status !== "resolved" ||
      team2Score?.status !== "resolved" ||
      team1Score.value === null ||
      team2Score.value === null
    )
      errors.push("The series score is incomplete.");
  }

  if (
    errors.length ||
    !team1 ||
    !team2 ||
    (!noScoreYet &&
      (!team1Score ||
        !team2Score ||
        team1Score.value === null ||
        team2Score.value === null))
  )
    return { ok: false, errors: [...new Set(errors)] };

  const winner =
    noScoreYet || team1Score!.value! === team2Score!.value!
      ? "None"
      : team1Score!.value! > team2Score!.value!
        ? "Team 1"
        : "Team 2";

  const mappedTeam1 = mapTeamName(team1, mappings);
  const mappedTeam2 = mapTeamName(team2, mappings);
  if (nameKey(mappedTeam1) === nameKey(mappedTeam2))
    return { ok: false, errors: ["Both teams map to the same Barracks team."] };

  return {
    ok: true,
    value: {
      team1: mappedTeam1,
      team2: mappedTeam2,
      score1: noScoreYet ? null : team1Score!.value,
      score2: noScoreYet ? null : team2Score!.value,
      winner,
    },
    summary: `${mappedTeam1} vs ${mappedTeam2} · ${noScoreYet ? "score pending" : `${team1Score!.value}-${team2Score!.value}`}`,
    warnings: [],
  };
}

function requiredField(root: Element, label: string, occurrence: number) {
  if (!labeledSelect(root, label, occurrence))
    throw new Error(`Barracks field “${label}” is unavailable.`);
  return requireSelect(root, label, occurrence);
}

function requiredScore(root: Element, teamLabel: string, occurrence: number) {
  if (!labeledInput(root, teamLabel, occurrence))
    throw new Error("Barracks score fields are unavailable.");
  return requireInput(root, teamLabel, occurrence);
}

export async function fillBarracksScheduleCountdown(
  root: Element,
  matches: ScheduleCountdownMatch[],
) {
  if (!root.matches("app-val-schedule-cd-sp-eight-v4"))
    throw new Error(
      "The Barracks Spotify 8-match editor is no longer available.",
    );
  if (matches.length > 8)
    throw new Error("Schedule Countdown Spotify supports at most 8 matches.");

  await withSuppressedOverlays(root, async () => {
    const team1Fields = matches.map((_, index) =>
      requiredField(root, "Team 1:", index),
    );
    const team2Fields = matches.map((_, index) =>
      requiredField(root, "Team 2:", index),
    );
    const scoreFields = matches.map(
      (_, index) =>
        [
          requiredScore(root, "Team 1:", index),
          requiredScore(root, "Team 2:", index),
        ] as const,
    );
    const winnerFields = matches.map((_, index) =>
      requiredField(root, "Winner:", index),
    );

    if (!matches.length) return;
    const teamOptions = await availableOptions(team1Fields[0]!);
    const missingTeams = [
      ...new Set(matches.flatMap((match) => [match.team1, match.team2])),
    ].filter(
      (team) =>
        !teamOptions.some((option) => nameKey(option) === nameKey(team)),
    );
    if (missingTeams.length)
      throw new Error(
        `Not available in this Barracks league — teams: ${missingTeams.join(", ")}.`,
      );

    for (const [index, match] of matches.entries()) {
      await chooseOption(team1Fields[index]!, match.team1);
      await chooseOption(team2Fields[index]!, match.team2);
      if (match.score1 !== null)
        setInputValue(scoreFields[index]![0], String(match.score1));
      if (match.score2 !== null)
        setInputValue(scoreFields[index]![1], String(match.score2));
      await chooseOption(winnerFields[index]!, match.winner);
    }
  });
}

export const barracksScheduleCountdownTarget =
  defineAutofillTarget<ScheduleCountdownMatch>({
    id: "barracks-schedule-countdown-spotify-8",
    label: "Schedule Countdown Spotify (8 Match)",
    actionLabel: "Fill match scores",
    maxMatches: 8,
    selector: "app-val-schedule-cd-sp-eight-v4",
  prepare: toScheduleCountdownMatch,
    apply: async (root, value) => fillBarracksScheduleCountdown(root, [value]),
    applyMany: fillBarracksScheduleCountdown,
  });
