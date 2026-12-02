import { toMapVeto } from "../../matchSheet";
import { nameKey } from "../../matchSheet/grid";
import type { MapVeto } from "../../matchSheet/types";
import { mapTeamName, type TeamNameMapping } from "../teamNameMappings";
import { defineAutofillTarget } from "../types";
import { fillBarracksMapVeto } from "./mapVetoForm";

export const barracksMapVetoTarget = defineAutofillTarget<MapVeto>({
  id: "barracks-map-veto",
  label: "Map veto",
  actionLabel: "Fill map veto",
  selector: "app-val-map-select-multi-v2",
  prepare(match, mappings) {
    const result = toMapVeto(match);
    if (!result.ok) return result;
    const mapped = (name: string) => mapTeamName(name, mappings);
    const team1 = mapped(result.value.team1);
    const team2 = mapped(result.value.team2);
    if (nameKey(team1) === nameKey(team2))
      return {
        ok: false,
        errors: ["Both teams map to the same Barracks team."],
      };
    const value: MapVeto = {
      ...result.value,
      team1,
      team2,
      maps: result.value.maps.map((map, index, maps) => ({
        ...map,
        selectedBy:
          index === maps.length - 1 ? map.selectedBy : mapped(map.selectedBy),
        defense: mapped(map.defense),
        winner: map.winner === null ? null : mapped(map.winner),
      })),
    };
    return {
      ok: true,
      value,
      warnings: result.warnings,
      summary: `${value.format} · ${team1} vs ${team2} · ${value.maps.map((map) => map.map).join(" / ")}`,
    };
  },
  apply: fillBarracksMapVeto,
});
