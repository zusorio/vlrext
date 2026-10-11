import { diagnose } from "./blocks";
import { nameKey, normalize } from "./grid";
import { bindMapPanels, preferVeto, reconcile } from "./policy";
export { reconcile } from "./policy";
import type {
  Diagnostic,
  Field,
  MapVeto,
  MapVetoResult,
  MatchBlocks,
  MatchFormat,
  Observation,
  ParsedMatch,
  ResolvedMap,
  ResolvedTeamScore,
  TeamPair,
  VetoAction,
  VetoBlock,
} from "./types";

function diagnoseField<T>(
  field: Field<T>,
  label: string,
  diagnostics: Diagnostic[],
) {
  if (field.status === "conflict")
    diagnose(
      diagnostics,
      "conflicting-evidence",
      `${label} has conflicting values.`,
      field.observations.map((observation) => observation.source),
      "error",
    );
  return field;
}

export function actionTeam(action: VetoAction, veto: VetoBlock) {
  if (action.team.value) return action.team;
  // The ban label explicitly assigns the actor even when its name cell is empty.
  if (action.kind === "ban" && veto.teams)
    return action.teamRole === "A"
      ? veto.teams.left
      : action.teamRole === "B"
        ? veto.teams.right
        : action.team;
  return action.team;
}

function vetoMapCount(veto: VetoBlock) {
  return veto.actions.some((action) => (action.effectiveMapNumber ?? 0) >= 4)
    ? 5
    : 3;
}

export function vetoFormat(veto: VetoBlock): MatchFormat | null {
  const teamA = veto.teams?.left.value;
  const teamB = veto.teams?.right.value;
  if (!teamA || !teamB || nameKey(teamA) === nameKey(teamB)) return null;
  const count = (team: string) =>
    veto.actions.filter(
      (action) =>
        action.kind === "ban" &&
        action.choice.value &&
        nameKey(actionTeam(action, veto).value ?? "") === nameKey(team),
    ).length;
  const a = count(teamA),
    b = count(teamB);
  if (vetoMapCount(veto) === 3 && a === 2 && b === 2) return "BO3";
  if (vetoMapCount(veto) === 5 && a === 1 && b === 1) return "BO5";
  if (vetoMapCount(veto) === 5 && a === 2 && b === 0) return "BO5 Advantage";
  return null;
}

function defenseObservation(
  action: VetoAction,
  veto: VetoBlock,
): Observation<string> {
  const team = actionTeam(action, veto).value;
  const a = veto.teams?.left.value;
  const b = veto.teams?.right.value;
  const side = normalize(action.choice.value ?? "");
  let value: string | null = null;
  if (
    team &&
    a &&
    b &&
    [a, b].some((candidate) => nameKey(candidate) === nameKey(team))
  ) {
    if (side === "def") value = team;
    if (side === "atk") value = nameKey(team) === nameKey(a) ? b : a;
  }
  return { ...action.choice, value };
}

function knownPair(pair: TeamPair | null): [string, string] | null {
  const left = pair?.left.value,
    right = pair?.right.value;
  return left && right && nameKey(left) !== nameKey(right)
    ? [left, right]
    : null;
}

/** Apply source policy after reading blocks, retaining every original observation. */
export function resolveMatch(
  blocks: MatchBlocks,
  context: Pick<
    ParsedMatch,
    "id" | "stage" | "matchNumber" | "startRow" | "endRow"
  >,
  diagnostics: Diagnostic[],
): ParsedMatch {
  const teamA = diagnoseField(
    reconcile(
      blocks.vetoes.flatMap((veto) => (veto.teams ? [veto.teams.left] : [])),
    ),
    "Team A",
    diagnostics,
  );
  const teamB = diagnoseField(
    reconcile(
      blocks.vetoes.flatMap((veto) => (veto.teams ? [veto.teams.right] : [])),
    ),
    "Team B",
    diagnostics,
  );
  const formats = new Set(
    blocks.vetoes.map(vetoFormat).filter((format) => format !== null),
  );
  const format =
    formats.size === 1 ? (formats.values().next().value ?? null) : null;
  const canonicalTeams =
    knownPair(blocks.vetoes[0]?.teams ?? null) ??
    knownPair(blocks.identity.matchup) ??
    (blocks.identity.highSeed?.value &&
    blocks.identity.lowSeed?.value &&
    nameKey(blocks.identity.highSeed.value) !==
      nameKey(blocks.identity.lowSeed.value)
      ? [blocks.identity.highSeed.value, blocks.identity.lowSeed.value]
      : null);
  const canonical = (team: string) =>
    canonicalTeams?.find((candidate) => nameKey(candidate) === nameKey(team)) ??
    team;
  const selection = blocks.identity.seedSelection;
  const assigned =
    selection?.role.value === "A"
      ? teamA
      : selection?.role.value === "B"
        ? teamB
        : null;
  if (
    selection?.team.value &&
    assigned?.value &&
    nameKey(selection.team.value) !== nameKey(assigned.value)
  )
    diagnose(
      diagnostics,
      "seed-selection-mismatch",
      "The seed's Team A/B selection disagrees with the veto assignment.",
      [
        selection.team.source,
        selection.role.source,
        ...assigned.observations.map((observation) => observation.source),
      ],
      "error",
    );
  const identityPairs = [
    blocks.identity.matchup,
    blocks.identity.highSeed && blocks.identity.lowSeed
      ? { left: blocks.identity.highSeed, right: blocks.identity.lowSeed }
      : null,
  ];
  for (const pair of identityPairs) {
    const teams = knownPair(pair);
    if (
      teams &&
      canonicalTeams &&
      !teams.every((team) =>
        canonicalTeams.some(
          (candidate) => nameKey(candidate) === nameKey(team),
        ),
      )
    ) {
      diagnose(
        diagnostics,
        "conflicting-match-teams",
        "The matchup, seed assignments, and veto team names do not agree.",
        [pair!.left.source, pair!.right.source],
        "warning",
      );
    }
  }
  if (
    teamA.value &&
    teamB.value &&
    nameKey(teamA.value) === nameKey(teamB.value)
  )
    diagnose(
      diagnostics,
      "duplicate-team",
      "Team A and Team B name the same team.",
      [...teamA.observations, ...teamB.observations].map(
        (observation) => observation.source,
      ),
      "error",
    );
  for (const veto of blocks.vetoes)
    for (const action of veto.actions) {
      const expected =
        action.teamRole === "A"
          ? veto.teams?.left
          : action.teamRole === "B"
            ? veto.teams?.right
            : null;
      if (
        expected?.value &&
        action.team.value &&
        nameKey(expected.value) !== nameKey(action.team.value)
      )
        diagnose(
          diagnostics,
          "veto-team-mismatch",
          `The team named beside “${action.label}” disagrees with its Team ${action.teamRole} label.`,
          [action.team.source, expected.source],
          "error",
        );
      if (
        action.mapNumber !== null &&
        (action.mapNumber < 1 || action.mapNumber > 5)
      )
        diagnose(
          diagnostics,
          "unsupported-map-number",
          `Map ${action.mapNumber} is outside the supported BO3/BO5 formats.`,
          [action.choice.source],
          "error",
        );
    }
  const mapPanels = bindMapPanels(blocks, diagnostics);
  const mapNumbers = new Set<number>();
  if (format)
    for (let number = 1; number <= (format === "BO3" ? 3 : 5); number += 1)
      mapNumbers.add(number);
  mapPanels.forEach((panel) => {
    if (panel.number !== null) mapNumbers.add(panel.number);
  });
  blocks.scores.forEach((block) =>
    block.maps.forEach((map) => mapNumbers.add(map.mapNumber)),
  );
  blocks.vetoes.forEach((veto) =>
    veto.actions.forEach((action) => {
      if (action.effectiveMapNumber !== null)
        mapNumbers.add(action.effectiveMapNumber);
    }),
  );
  const maps: ResolvedMap[] = [...mapNumbers]
    .sort((a, b) => a - b)
    .map((number) => {
      const names: Observation<string>[] = [];
      const picks: Observation<string>[] = [];
      const defenses: Observation<string>[] = [];
      const servers: Observation<string>[] = [];
      for (const veto of blocks.vetoes) {
        for (const action of veto.actions.filter(
          (action) => action.effectiveMapNumber === number,
        )) {
          if (action.kind === "pick" || action.kind === "decider") {
            names.push(action.choice);
            picks.push(
              action.kind === "decider"
                ? { ...action.choice, value: "DECIDER", raw: action.label }
                : actionTeam(action, veto),
            );
          }
          if (action.kind === "side")
            defenses.push(defenseObservation(action, veto));
        }
      }
      const mapBlocks = mapPanels
        .filter((panel) => panel.number === number)
        .map((panel) => panel.block);
      for (const map of mapBlocks) {
        names.push(map.map);
        if (map.server) servers.push(map.server);
        const teams = knownPair({
          left: map.teams[0].team,
          right: map.teams[1].team,
        });
        if (
          teams &&
          canonicalTeams &&
          !teams.every((team) =>
            canonicalTeams.some(
              (candidate) => nameKey(candidate) === nameKey(team),
            ),
          )
        )
          diagnose(
            diagnostics,
            "map-team-mismatch",
            `Map ${number} names teams outside this matchup.`,
            map.teams.map((team) => team.team.source),
            "error",
          );
        map.teams.forEach((team) => {
          if (team.side.raw && !team.side.value)
            diagnose(
              diagnostics,
              "invalid-side",
              `“${team.side.raw}” is not an ATK/DEF starting side.`,
              [team.side.source],
              "error",
            );
        });
        if (teams)
          map.teams.forEach((team, index) => {
            const value =
              team.side.value === "DEF"
                ? team.team.value
                : team.side.value === "ATK"
                  ? index === 0
                    ? teams[1]
                    : teams[0]
                  : null;
            defenses.push({ ...team.side, value });
          });
      }
      return {
        number,
        map: diagnoseField(
          preferVeto(names, `Map ${number} name`, diagnostics),
          `Map ${number} name`,
          diagnostics,
        ),
        selectedBy: diagnoseField(
          preferVeto(picks, `Map ${number} selecting team`, diagnostics),
          `Map ${number} selecting team`,
          diagnostics,
        ),
        defense: diagnoseField(
          preferVeto(defenses, `Map ${number} defense`, diagnostics),
          `Map ${number} defense`,
          diagnostics,
        ),
        server: diagnoseField(
          reconcile(servers),
          `Map ${number} server`,
          diagnostics,
        ),
        scores: [],
      };
    });

  const scoreEvidence = new Map<number, Map<string, Observation<number>[]>>();
  const seriesEvidence = new Map<string, Observation<number>[]>();
  const mappedTeams = (
    pair: TeamPair | null,
    hasScores: boolean,
  ): [string, string] | null => {
    const teams = knownPair(pair);
    if (
      !teams ||
      (canonicalTeams &&
        !teams.every((team) =>
          canonicalTeams.some(
            (candidate) => nameKey(candidate) === nameKey(team),
          ),
        ))
    ) {
      if (hasScores)
        diagnose(
          diagnostics,
          "unmapped-score-teams",
          "Scores are present, but their team headers are missing, ambiguous, or outside this matchup.",
          pair ? [pair.left.source, pair.right.source] : [],
          "error",
        );
      return null;
    }
    return [canonical(teams[0]), canonical(teams[1])];
  };
  const addScores = (
    number: number,
    teams: [string, string],
    observations: [Observation<number>, Observation<number>],
  ) => {
    const evidence =
      scoreEvidence.get(number) ?? new Map<string, Observation<number>[]>();
    observations.forEach((observation, index) => {
      const team = index === 0 ? teams[0] : teams[1];
      evidence.set(team, [...(evidence.get(team) ?? []), observation]);
    });
    scoreEvidence.set(number, evidence);
  };
  for (const panel of mapPanels) {
    if (panel.number === null) continue;
    const map = panel.block;
    if (!map.scores) continue;
    const teams = mappedTeams(
      { left: map.teams[0].team, right: map.teams[1].team },
      map.scores.some((score) => score.value !== null),
    );
    if (teams) addScores(panel.number, teams, map.scores);
  }
  for (const block of blocks.scores) {
    const teams = mappedTeams(
      block.teams,
      block.maps.some((map) =>
        map.scores.some((score) => score.value !== null),
      ) ||
        (block.series?.value !== null && block.series?.value !== undefined),
    );
    if (!teams) continue;
    for (const map of block.maps) addScores(map.mapNumber, teams, map.scores);
    if (block.series)
      teams.forEach((team, index) => {
        const observation = {
          ...block.series!,
          value: block.series!.value?.[index] ?? null,
        };
        seriesEvidence.set(team, [
          ...(seriesEvidence.get(team) ?? []),
          observation,
        ]);
      });
  }
  const resolvedScores = (
    evidence: Map<string, Observation<number>[]>,
    label: string,
  ): ResolvedTeamScore[] =>
    [...evidence].map(([team, observations]) => ({
      team,
      score: diagnoseField(
        reconcile(observations),
        `${label} score for ${team}`,
        diagnostics,
      ),
    }));
  for (const map of maps)
    map.scores = resolvedScores(
      scoreEvidence.get(map.number) ?? new Map(),
      `Map ${map.number}`,
    );
  return {
    ...context,
    blocks,
    teamA,
    teamB,
    format,
    maps,
    mapPanels,
    seriesScores: resolvedScores(seriesEvidence, "Series"),
    diagnostics,
  };
}

/** The form adapter is strict; incomplete matches remain useful to other consumers. */
export function toMapVeto(match: ParsedMatch): MapVetoResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (match.blocks.vetoes.length !== 1)
    return { ok: false, errors: ["Copy exactly one map-veto block."] };
  const veto = match.blocks.vetoes[0];
  if (!veto) return { ok: false, errors: ["Copy exactly one map-veto block."] };
  errors.push(
    ...match.diagnostics
      .filter((diagnostic) =>
        [
          "veto-team-mismatch",
          "unsupported-map-number",
          "seed-selection-mismatch",
        ].includes(diagnostic.code),
      )
      .map((diagnostic) => diagnostic.message),
  );
  const a = veto.teams?.left.value,
    b = veto.teams?.right.value;
  if (!veto.teams)
    return {
      ok: false,
      errors: ["Could not find the Team A / Team B assignment."],
    };
  if (!a || !b) errors.push("The Team A / Team B names are incomplete.");
  if (a && b && nameKey(a) === nameKey(b))
    errors.push("Team A and Team B must be different teams.");
  if (!veto.actions.length)
    errors.push("Could not find a populated veto table.");
  const bans = (team: string | null | undefined) =>
    veto.actions
      .filter(
        (action) =>
          action.kind === "ban" &&
          action.choice.value &&
          team &&
          nameKey(actionTeam(action, veto).value ?? "") === nameKey(team),
      )
      .map((action) => action.choice.value!);
  const team1Bans = bans(a),
    team2Bans = bans(b);
  const format = vetoFormat(veto);
  const count = vetoMapCount(veto);
  if (!format)
    errors.push(
      count === 3
        ? `BO3 requires two bans per team; found ${team1Bans.length} for ${a ?? "Team A"} and ${team2Bans.length} for ${b ?? "Team B"}.`
        : `Could not match these bans to BO5 or BO5 Advantage; found ${team1Bans.length} for ${a ?? "Team A"} and ${team2Bans.length} for ${b ?? "Team B"}.`,
    );
  for (const action of veto.actions) {
    const team = actionTeam(action, veto).value;
    if (
      action.kind !== "decider" &&
      action.choice.value &&
      team &&
      a &&
      b &&
      ![a, b].some((candidate) => nameKey(candidate) === nameKey(team))
    )
      errors.push(`The team for “${action.label}” is not Team A or Team B.`);
  }
  const maps: MapVeto["maps"] = [];
  for (let number = 1; number <= count; number += 1) {
    const candidates = veto.actions.filter(
      (action) => action.effectiveMapNumber === number,
    );
    const picks = candidates.filter(
      (action) => action.kind === "pick" || action.kind === "decider",
    );
    const sides = candidates.filter((action) => action.kind === "side");
    if (picks.length !== 1 || sides.length !== 1)
      errors.push(
        `Map ${number} requires exactly one pick/decider and one side selection.`,
      );
    const pick = picks[0],
      side = sides[0];
    if (pick && pick.kind !== (number === count ? "decider" : "pick"))
      errors.push(
        `Map ${number} requires ${number === count ? "a decider" : "a map pick"}.`,
      );
    const map = pick?.choice.value;
    const selectedBy = pick?.kind === "decider" ? "DECIDER" : pick?.team.value;
    const defense = side ? defenseObservation(side, veto).value : null;
    if (!map) errors.push(`Map ${number} is missing.`);
    if (!selectedBy)
      errors.push(`The selecting team for map ${number} is missing.`);
    else if (
      selectedBy !== "DECIDER" &&
      a &&
      b &&
      ![a, b].some((team) => nameKey(team) === nameKey(selectedBy))
    )
      errors.push(
        `The selecting team for map ${number} is not Team A or Team B.`,
      );
    if (!defense)
      errors.push(
        `The ATK/DEF selection for map ${number} is missing or invalid.`,
      );
    const resolved = match.maps.find(
      (candidate) => candidate.number === number,
    );
    if (
      resolved &&
      [resolved.map, resolved.selectedBy, resolved.defense].some(
        (field) => field.status === "conflict",
      )
    )
      errors.push(
        `Map ${number} has conflicting veto or individual-map data. Check the source before filling.`,
      );
    const scoreFor = (team: string | null | undefined) =>
      resolved?.scores.find(
        (candidate) => team && nameKey(candidate.team) === nameKey(team),
      )?.score;
    const team1Score = scoreFor(a);
    const team2Score = scoreFor(b);
    const score: [number, number] | null =
      team1Score?.status === "resolved" &&
      team1Score.value !== null &&
      team2Score?.status === "resolved" &&
      team2Score.value !== null
        ? [team1Score.value, team2Score.value]
        : null;
    const winner =
      score === null || score[0] === score[1]
        ? null
        : score[0] > score[1]
          ? (a ?? null)
          : (b ?? null);
    if (map && selectedBy && defense)
      maps.push({ map, selectedBy, defense, score, winner });
  }
  const allMaps = [...team1Bans, ...team2Bans, ...maps.map((map) => map.map)];
  const duplicates = allMaps.filter(
    (map, index) =>
      allMaps.findIndex((candidate) => nameKey(candidate) === nameKey(map)) !==
      index,
  );
  if (duplicates.length)
    warnings.push(
      `The source repeats ${[...new Set(duplicates)].join(", ")}. Check the sheet before saving.`,
    );
  warnings.push(
    ...match.diagnostics
      .filter((diagnostic) =>
        [
          "side-label-mismatch",
          "veto-preferred",
          "map-number-corrected",
          "conflicting-match-teams",
          "map-team-mismatch",
          "invalid-side",
          "duplicate-map-number",
        ].includes(diagnostic.code),
      )
      .map((diagnostic) => diagnostic.message),
  );
  if (errors.length || !format || !a || !b)
    return { ok: false, errors: [...new Set(errors)] };
  return {
    ok: true,
    warnings,
    value: { format, team1: a, team2: b, team1Bans, team2Bans, maps },
  };
}
