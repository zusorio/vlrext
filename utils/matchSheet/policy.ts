import { diagnose } from "./blocks";
import { nameKey } from "./grid";
import type {
  Diagnostic,
  Field,
  MatchBlocks,
  Observation,
  ResolvedMapPanel,
} from "./types";

export function reconcile<T>(observations: Observation<T>[]): Field<T> {
  const values = observations.filter(
    (observation) => observation.value !== null,
  );
  const key = (value: T | null) =>
    typeof value === "string" ? nameKey(value) : JSON.stringify(value);
  const unique = new Set(values.map((observation) => key(observation.value)));
  const status =
    unique.size > 1 ? "conflict" : unique.size ? "resolved" : "missing";
  return {
    status,
    value: status === "resolved" ? (values[0]?.value ?? null) : null,
    observations,
  };
}

/** Only a populated, internally consistent veto can override secondary evidence. */
export function preferVeto<T>(
  observations: Observation<T>[],
  label: string,
  diagnostics: Diagnostic[],
): Field<T> {
  const field = reconcile(observations);
  const veto = reconcile(
    observations.filter((observation) => observation.block === "veto"),
  );
  if (field.status !== "conflict" || veto.status !== "resolved") return field;
  const sources = veto.observations
    .filter((observation) => observation.value !== null)
    .map((observation) => observation.source);
  diagnose(
    diagnostics,
    "veto-preferred",
    `${label} uses the map-veto panel because the individual-map data disagrees.`,
    observations.map((observation) => observation.source),
  );
  return {
    ...field,
    status: "resolved",
    value: veto.value,
    resolution: { rule: "prefer-veto", sources },
  };
}

/** Bind the whole panel before merging any of its scores, server, or roster data. */
export function bindMapPanels(
  blocks: MatchBlocks,
  diagnostics: Diagnostic[],
): ResolvedMapPanel[] {
  const choices = new Map<number, Observation<string>[]>();
  for (const veto of blocks.vetoes)
    for (const action of veto.actions) {
      if (
        (action.kind === "pick" || action.kind === "decider") &&
        action.effectiveMapNumber !== null
      )
        choices.set(action.effectiveMapNumber, [
          ...(choices.get(action.effectiveMapNumber) ?? []),
          action.choice,
        ]);
    }
  const names = new Map<string, number[]>();
  for (const [number, observations] of choices) {
    const field = reconcile(observations);
    if (field.value)
      names.set(nameKey(field.value), [
        ...(names.get(nameKey(field.value)) ?? []),
        number,
      ]);
  }
  const ordered = [...blocks.maps].sort(
    (a, b) => a.source.row - b.source.row || a.source.column - b.source.column,
  );
  const count = choices.size;
  // This specific template typo is safe even when its third panel is blank.
  // Partial, arbitrary, or multiple layouts never get positional renumbering.
  const templateTypo =
    blocks.vetoes.length === 1 &&
    (count === 3 || count === 5) &&
    Array.from({ length: count }, (_, i) => i + 1).every((number) =>
      choices.has(number),
    ) &&
    ordered.length === count &&
    ordered.every((block, i) => block.number === (i === 2 ? 2 : i + 1));
  const panels: ResolvedMapPanel[] = ordered.map((block, index) => {
    const candidates = block.map.value
      ? (names.get(nameKey(block.map.value)) ?? [])
      : [];
    let number = block.number;
    let assignment: ResolvedMapPanel["assignment"] = "label";
    if (candidates.length === 1) {
      const candidate = candidates[0];
      if (candidate !== undefined) {
        number = candidate;
        assignment = "veto-map-name";
      }
    } else if (!block.map.value && templateTypo) {
      number = index + 1;
      assignment = "panel-order";
    }
    if (number !== block.number)
      diagnose(
        diagnostics,
        "map-number-corrected",
        `The panel labeled Map ${block.number} is Map ${number}, identified by ${assignment === "veto-map-name" ? "its veto map name" : "the standard panel order"}.`,
        [
          block.source,
          ...(choices.get(number) ?? []).map((choice) => choice.source),
        ],
      );
    return { block, number, assignment };
  });
  const groups = new Map<number, ResolvedMapPanel[]>();
  for (const panel of panels)
    if (panel.number !== null)
      groups.set(panel.number, [...(groups.get(panel.number) ?? []), panel]);
  for (const [number, group] of groups)
    if (group.length > 1) {
      diagnose(
        diagnostics,
        "duplicate-map-number",
        `Multiple individual panels could be Map ${number}; their data remains unassigned.`,
        group.map((panel) => panel.block.source),
        "error",
      );
      for (const panel of group) {
        panel.number = null;
        panel.assignment = "ambiguous";
      }
    }
  return panels;
}
