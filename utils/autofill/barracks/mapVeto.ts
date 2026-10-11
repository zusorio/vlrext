import { toMapVeto } from "../../matchSheet";
import type { MapVeto } from "../../matchSheet/types";
import { defineAutofillTarget } from "../types";
import { fillBarracksMapVeto } from "./mapVetoForm";

export const barracksMapVetoTarget = defineAutofillTarget<MapVeto>({
  id: "barracks-map-veto",
  label: "Map veto",
  actionLabel: "Fill map veto",
  selector: "app-val-map-select-multi-v2",
  prepare(match) {
    const result = toMapVeto(match);
    if (!result.ok) return result;
    return {
      ok: true,
      value: result.value,
      warnings: result.warnings,
      summary: `${result.value.format} · ${result.value.team1} vs ${result.value.team2} · ${result.value.maps.map((map) => map.map).join(" / ")}`,
    };
  },
  apply: fillBarracksMapVeto,
});
