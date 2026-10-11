import { parseCompanionMatches } from "../matchSheet/index";
import { nameKey } from "../matchSheet/grid";
import type { ParsedMatch } from "../matchSheet/types";
import {
  STALE_AFTER_MS,
  type CompanionConfig,
  type CompanionMatch,
  type CompanionState,
} from "./types";

export function matchIdentity(sheetKey: string, match: ParsedMatch) {
  const identity = match.blocks.identity;
  const teams = [
    match.teamA.value ??
      identity.matchup?.left.value ??
      identity.highSeed?.value,
    match.teamB.value ??
      identity.matchup?.right.value ??
      identity.lowSeed?.value,
  ]
    .map((name) => nameKey(name ?? ""))
    .sort();
  return JSON.stringify([
    sheetKey,
    nameKey(match.stage ?? ""),
    match.matchNumber,
    teams,
    identity.date?.value ?? "",
    identity.time?.value ?? "",
  ]);
}
export function matchLabel(match: ParsedMatch) {
  const identity = match.blocks.identity;
  const a =
    match.teamA.value ??
    identity.matchup?.left.value ??
    identity.highSeed?.value ??
    "TBD";
  const b =
    match.teamB.value ??
    identity.matchup?.right.value ??
    identity.lowSeed?.value ??
    "TBD";
  return [
    match.stage,
    match.matchNumber === null
      ? "Unnumbered match"
      : `Match ${match.matchNumber}`,
    `${a} vs ${b}`,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function availableMatches(
  config: CompanionConfig,
  state: CompanionState,
  now = Date.now(),
): CompanionMatch[] {
  if (!config.endpoint || config.endpoint !== state.endpoint) return [];
  return state.sheets
    .filter((sheet) => config.enabledSheets.includes(sheet.key))
    .flatMap((sheet) => {
      const cache = state.caches[sheet.key];
      if (!cache?.rows) return [];
      const parsed = parseCompanionMatches(cache.rows).matches;
      const baseIdentities = parsed.map((match) =>
        matchIdentity(sheet.key, match),
      );
      const baseCounts = new Map<string, number>();
      baseIdentities.forEach((key) =>
        baseCounts.set(key, (baseCounts.get(key) ?? 0) + 1),
      );
      // Repeated headings sometimes contain separate three-/five-panel copies.
      // Distinguish their structure without tying a saved selection to row offsets
      // or mutable map names/scores. Identical copies remain ambiguous.
      const identities = parsed.map((match, index) => {
        const baseIdentity =
          baseIdentities[index] ?? matchIdentity(sheet.key, match);
        return baseCounts.get(baseIdentity)! > 1
          ? JSON.stringify([
              ...JSON.parse(baseIdentity),
              "layout",
              match.format,
              match.mapPanels.map((panel) => [
                panel.number,
                panel.block.source.column,
              ]),
              match.blocks.scores.map((block) =>
                block.maps.map((map) => map.mapNumber),
              ),
            ])
          : baseIdentity;
      });
      const counts = new Map<string, number>();
      identities.forEach((key) => counts.set(key, (counts.get(key) ?? 0) + 1));
      const stale =
        !!state.error ||
        !!cache.error ||
        !cache.fetchedAt ||
        now - cache.fetchedAt > STALE_AFTER_MS;
      return parsed.flatMap((match, index) => {
        const key = identities[index];
        if (!key) return [];
        const baseIdentity = baseIdentities[index] ?? key;
        return [
          {
            key,
            sheet,
            match,
            label: `${matchLabel(match)}${baseCounts.get(baseIdentity)! > 1 ? ` · Sheet row ${match.startRow}` : ""}`,
            ambiguous: (counts.get(key) ?? 0) > 1,
            stale,
          },
        ];
      });
    });
}
