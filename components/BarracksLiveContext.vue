<script setup lang="ts">
import { computed } from "vue";
import { useCompanion } from "@/composables/useCompanion";
import {
  liveMatchKey,
  useLiveMatchContext,
} from "@/utils/autofill/barracks/liveContext";

const { config, state, loading, error, relevant } = useCompanion();
const selectedMatches = computed(() => config.value.selectedMatches);
const { selected, selectMatch } = useLiveMatchContext(
  relevant,
  selectedMatches,
);

const matchOptions = computed(() =>
  relevant.value.filter((item) => !item.stale),
);
</script>

<template>
  <aside
    class="my-3 block box-border w-full rounded-lg border border-[#2b3445] bg-[#101722] px-3 py-2.5 text-[13px] leading-[1.4] text-[#eef2f7] shadow-[0_6px_18px_rgb(0_0_0_/_18%)] [font-family:Inter,ui-sans-serif,system-ui,sans-serif]"
    aria-label="VLREXT live match context"
  >
    <div class="flex flex-wrap items-center gap-2">
      <span class="text-xs font-semibold text-[#b8c0cc]">Live context</span>
      <label class="sr-only" for="vlrext-live-match">Match</label>
      <select
        id="vlrext-live-match"
        :value="liveMatchKey"
        :disabled="loading || !matchOptions.length"
        class="h-8 min-w-[220px] max-w-full flex-1 rounded-md border border-[#465166] bg-[#151e2b] px-2 text-[#eef2f7] disabled:opacity-50"
        @change="selectMatch(($event.target as HTMLSelectElement).value)"
      >
        <option value="" disabled>Select a match…</option>
        <option v-for="item in matchOptions" :key="item.key" :value="item.key">
          {{ item.label }}
        </option>
      </select>
    </div>
    <p v-if="loading" class="m-0 mt-1.5 text-xs text-[#b8c0cc]">
      Loading Companion…
    </p>
    <p v-else-if="!config.endpoint" class="m-0 mt-1.5 text-xs text-[#b8c0cc]">
      Connect Companion in Settings, enable sheets, and select relevant matches.
    </p>
    <p
      v-else-if="!matchOptions.length"
      class="m-0 mt-1.5 text-xs text-[#b8c0cc]"
    >
      No fresh relevant matches are available. Review Companion Settings.
    </p>
    <p v-if="error || state.error" class="m-0 mt-1.5 text-xs text-[#ffadb5]">
      {{ error || state.error }}
    </p>
    <p v-if="selected" class="m-0 mt-1.5 text-xs text-[#b8c0cc]">
      {{ selected.match.teamA.value ?? "Team A" }} vs
      {{ selected.match.teamB.value ?? "Team B" }}
    </p>
  </aside>
</template>
