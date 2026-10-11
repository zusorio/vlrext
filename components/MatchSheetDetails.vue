<script setup lang="ts">
import { nameKey } from "@/utils/matchSheet/grid";
import type {
  Field,
  MapTeamBlock,
  ParsedMatch,
  ResolvedMapPanel,
} from "@/utils/matchSheet";

defineProps<{ match: ParsedMatch }>();

function display(field: Field<string> | Field<number>) {
  if (field.status === "conflict") {
    const values = [
      ...new Set(
        field.observations
          .map((observation) => observation.value)
          .filter((value) => value !== null),
      ),
    ];
    return `Conflicting: ${values.join(" / ")}`;
  }
  return field.value ?? "Unknown";
}

function startingSide(
  match: ParsedMatch,
  panel: ResolvedMapPanel,
  team: MapTeamBlock,
) {
  const defense = match.maps.find(
    (map) => map.number === panel.number,
  )?.defense;
  if (defense?.status === "conflict") return "Conflicting sides";
  const knownTeam = [match.teamA.value, match.teamB.value].some(
    (name) =>
      name && team.team.value && nameKey(name) === nameKey(team.team.value),
  );
  if (
    defense?.status === "resolved" &&
    defense.value &&
    team.team.value &&
    knownTeam
  )
    return nameKey(defense.value) === nameKey(team.team.value) ? "DEF" : "ATK";
  return team.side.value;
}
</script>

<template>
  <section
    class="mt-2.5 rounded-lg border border-[#2b3445] bg-[#151e2b] p-2.5"
    aria-label="Match sheet details"
  >
    <h3 class="m-0 text-[13px] font-semibold">Match data</h3>
    <p
      v-if="match.stage || match.matchNumber !== null"
      class="mt-1 mb-0 text-[#b8c0cc]"
    >
      {{ match.stage
      }}<span v-if="match.matchNumber !== null">
        · Match {{ match.matchNumber }}</span
      >
    </p>
    <p
      v-if="
        match.blocks.identity.date?.value || match.blocks.identity.time?.value
      "
      class="mt-1 mb-0 text-[#b8c0cc]"
    >
      {{ match.blocks.identity.date?.value }}
      {{ match.blocks.identity.time?.value }}
    </p>
    <p
      v-if="match.blocks.identity.record?.value"
      class="mt-1 mb-0 text-[#b8c0cc]"
    >
      Swiss record: {{ match.blocks.identity.record.value }}
    </p>
    <p v-if="match.seriesScores.length" class="mt-1 mb-0">
      Series:
      <span v-for="(score, index) in match.seriesScores" :key="score.team">
        {{ index ? " · " : "" }}{{ score.team }} {{ display(score.score) }}
      </span>
    </p>
    <ul class="mt-2 mb-0 list-none space-y-2 p-0">
      <li
        v-for="map in match.maps"
        :key="map.number"
        class="border-t border-[#2b3445] pt-2"
      >
        <strong>Map {{ map.number }}: {{ display(map.map) }}</strong>
        <p class="mt-0.5 mb-0 text-[12px] text-[#b8c0cc]">
          Defense: {{ display(map.defense)
          }}<span v-if="map.server.status !== 'missing'">
            · Server: {{ display(map.server) }}</span
          >
        </p>
        <p
          v-if="map.scores.some((score) => score.score.status !== 'missing')"
          class="mt-0.5 mb-0 text-[12px]"
        >
          <span v-for="(score, index) in map.scores" :key="score.team"
            >{{ index ? " · " : "" }}{{ score.team }}
            {{ display(score.score) }}</span
          >
        </p>
      </li>
    </ul>
    <details
      v-for="panel in match.mapPanels"
      :key="`${panel.block.source.row}:${panel.block.source.column}`"
      class="mt-2 border-t border-[#2b3445] pt-2 text-[12px]"
    >
      <summary class="cursor-pointer text-[#b8c0cc]">
        {{
          panel.number === null ? "Unassigned map panel" : `Map ${panel.number}`
        }}
        {{
          panel.number === null
            ? panel.block.map.value
            : display(
                match.maps.find((map) => map.number === panel.number)!.map,
              )
        }}
        <span v-if="panel.number !== panel.block.number"
          >(sheet label: Map {{ panel.block.number }})</span
        >
        — players and notes
      </summary>
      <div class="mt-2 grid grid-cols-2 gap-3">
        <div v-for="(team, index) in panel.block.teams" :key="index">
          <strong
            >{{ team.team.value ?? "Unknown team" }}
            {{ startingSide(match, panel, team) }}</strong
          >
          <ul class="my-1 list-none p-0">
            <li v-for="player in team.players" :key="player.slot">
              {{ player.player.value ?? `Player ${player.slot}` }} ·
              {{ player.agent.value ?? "Unknown agent" }}
            </li>
          </ul>
          <p v-if="team.coach?.value" class="my-1">
            Coach: {{ team.coach.value }}
          </p>
          <template
            v-for="timeout in team.timeouts"
            :key="timeout.round.source.row"
          >
            <p v-if="timeout.round.value" class="my-1">
              Timeout {{ timeout.number }}: {{ timeout.round.value }}
            </p>
          </template>
          <p v-if="team.techPause?.value" class="my-1">
            Tech pause: {{ team.techPause.value
            }}<span v-if="team.pauseReason?.value">
              · {{ team.pauseReason.value }}</span
            ><span v-if="team.impactedPlayer?.value">
              · {{ team.impactedPlayer.value }}</span
            >
          </p>
        </div>
      </div>
    </details>
    <ul
      v-if="match.diagnostics.length"
      class="mt-2 mb-0 list-disc space-y-1 pl-4 text-[12px] text-[#ffe09a]"
    >
      <li v-for="(diagnostic, index) in match.diagnostics" :key="index">
        {{ diagnostic.message }}
      </li>
    </ul>
  </section>
</template>
