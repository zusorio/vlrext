import { nameKey as optionKey } from "../../matchSheet/grid";
import type { MapVeto } from "../../matchSheet/types";
import {
  availableOptions,
  chooseOption,
  labeledInput,
  labeledSelect,
  requireInput,
  requireSelect,
  selectGroups,
  setInputValue,
  withSuppressedOverlays,
} from "./materialForm";

function requiredBan(
  label: string,
  bans: string[],
  index: number,
): [string, string] {
  const value = bans[index];
  if (!value) throw new Error(`The match data is missing ${label}.`);
  return [`${label}:`, value];
}

export async function fillBarracksMapVeto(root: Element, veto: MapVeto) {
  if (!root.matches("app-val-map-select-multi-v2"))
    throw new Error("The Barracks map-veto editor is no longer available.");

  await withSuppressedOverlays(root, async () => {
    // Preflight every value against the current league before changing the form.
    const bestOf = requireSelect(root, "Type of match:");
    const formatOptions = await availableOptions(bestOf);
    const teamOptions = await availableOptions(requireSelect(root, "Team 1:"));
    const mapOptions = await availableOptions(
      requireSelect(root, "Team 1 Ban 1:"),
    );
    const deciderOptions = await availableOptions(
      requireSelect(root, "Selected By:"),
    );
    const requiredTeams = [
      veto.team1,
      veto.team2,
      ...veto.maps.flatMap((entry) => [
        entry.selectedBy,
        entry.defense,
        entry.winner,
      ]),
    ].filter(
      (value): value is string =>
        value !== null && optionKey(value) !== optionKey("DECIDER"),
    );
    const requiredMaps = [
      ...veto.team1Bans,
      ...veto.team2Bans,
      ...veto.maps.map((entry) => entry.map),
    ];
    const missingFormat = !formatOptions.some(
      (option) => optionKey(option) === optionKey(veto.format),
    );
    const missingTeams = Array.from(new Set(requiredTeams)).filter(
      (value) =>
        !teamOptions.some((option) => optionKey(option) === optionKey(value)),
    );
    const missingMaps = Array.from(new Set(requiredMaps)).filter(
      (value) =>
        !mapOptions.some((option) => optionKey(option) === optionKey(value)),
    );
    const missingDecider = !deciderOptions.some(
      (option) => optionKey(option) === optionKey("DECIDER"),
    );
    if (
      missingFormat ||
      missingTeams.length ||
      missingMaps.length ||
      missingDecider
    ) {
      const messages = [];
      if (missingFormat) messages.push(`format: ${veto.format}`);
      if (missingTeams.length)
        messages.push(`teams: ${missingTeams.join(", ")}`);
      if (missingMaps.length) messages.push(`maps: ${missingMaps.join(", ")}`);
      if (missingDecider) messages.push("the DECIDER option");
      throw new Error(
        `Not available in this Barracks league — ${messages.join("; ")}.`,
      );
    }

    await chooseOption(bestOf, veto.format);

    const banTargets: Array<[string, string]> =
      veto.format === "BO3"
        ? [
            requiredBan("Team 1 Ban 1", veto.team1Bans, 0),
            requiredBan("Team 1 Ban 2", veto.team1Bans, 1),
            requiredBan("Team 2 Ban 1", veto.team2Bans, 0),
            requiredBan("Team 2 Ban 2", veto.team2Bans, 1),
          ]
        : veto.format === "BO5"
          ? [
              requiredBan("Team 1 Ban 1", veto.team1Bans, 0),
              requiredBan("Team 2 Ban 1", veto.team2Bans, 0),
            ]
          : [
              requiredBan("Team 1 Ban 1", veto.team1Bans, 0),
              requiredBan("Team 1 Ban 2", veto.team1Bans, 1),
            ];

    const expectedLabels = [
      "Team 1:",
      "Team 2:",
      ...banTargets.map(([label]) => label),
      ...veto.maps.map((_, index) => `Map ${index + 1}:`),
    ];
    if (expectedLabels.some((label) => !labeledSelect(root, label))) {
      throw new Error(
        "Barracks changed its map editor markup; no values were filled.",
      );
    }
    if (
      selectGroups(root, "Selected By:").length < veto.maps.length ||
      selectGroups(root, "Defense:").length < veto.maps.length ||
      veto.maps.some(
        (map, index) =>
          map.winner !== null && !labeledSelect(root, "Winner:", index),
      )
    ) {
      throw new Error(
        "Barracks changed its map editor markup; no values were filled.",
      );
    }
    if (
      veto.maps.some(
        (map, index) =>
          map.score !== null && !labeledInput(root, "Score:", index),
      )
    ) {
      throw new Error(
        "Barracks changed its map editor markup; no values were filled.",
      );
    }

    await chooseOption(requireSelect(root, "Team 1:"), veto.team1);
    await chooseOption(requireSelect(root, "Team 2:"), veto.team2);
    for (const [label, value] of banTargets) {
      await chooseOption(requireSelect(root, label), value);
    }
    for (const [index, map] of veto.maps.entries()) {
      await chooseOption(requireSelect(root, `Map ${index + 1}:`), map.map);
      await chooseOption(
        requireSelect(root, "Selected By:", index),
        map.selectedBy,
      );
      await chooseOption(requireSelect(root, "Defense:", index), map.defense);
      if (map.winner !== null) {
        await chooseOption(requireSelect(root, "Winner:", index), map.winner);
      }
      if (map.score !== null) {
        setInputValue(
          requireInput(root, "Score:", index),
          `${map.score[0]}-${map.score[1]}`,
        );
      }
    }
  });
}
