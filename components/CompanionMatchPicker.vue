<script setup lang="ts">
import { toMapVeto } from "@/utils/matchSheet";
import ActionButton from "./ActionButton.vue";
import InlineNotice from "./InlineNotice.vue";
import MatchSheetDetails from "./MatchSheetDetails.vue";

const { config, state, loading, busy, error, relevant, command } =
  useCompanion();
const selected = ref("");
const filling = ref(false);
const details = ref(false);
const status = ref("");
watch(relevant, (items) => {
  if (!items.some((item) => item.key === selected.value))
    selected.value = items.length === 1 ? (items[0]?.key ?? "") : "";
});
watch(selected, () => {
  status.value = "";
});
const item = computed(() =>
  relevant.value.find((item) => item.key === selected.value),
);
const veto = computed(() => (item.value ? toMapVeto(item.value.match) : null));
const unavailable = computed(
  () => config.value.selectedMatches.length - relevant.value.length,
);
const fetchedTime = (value: number | null | undefined) =>
  value ? new Date(value).toLocaleTimeString() : "Not fetched yet";
async function fill() {
  const current = item.value;
  const parsed = veto.value;
  if (!current || current.stale || !parsed?.ok || filling.value) return;
  filling.value = true;
  status.value = "Filling Barracks…";
  try {
    await fillBarracksMapVeto(parsed.value);
    status.value = `Filled ${current.label}. Review the form, then save manually.`;
  } catch (cause) {
    status.value = cause instanceof Error ? cause.message : String(cause);
  } finally {
    filling.value = false;
  }
}
</script>

<template>
  <section class="border-t border-[#2b3445] p-3" aria-label="Companion matches">
    <div class="flex flex-wrap items-center gap-2">
      <strong class="mr-auto">Companion matches</strong>
      <ActionButton size="compact" @click="browser.runtime.openOptionsPage()">
        Settings
      </ActionButton>
      <ActionButton
        v-if="config.endpoint"
        size="compact"
        :disabled="busy || state.refreshing || filling"
        @click="command({ type: 'refresh' })"
      >
        {{ state.refreshing ? "Refreshing…" : "Refresh" }}
      </ActionButton>
    </div>
    <InlineNotice v-if="loading">Loading Companion…</InlineNotice>
    <InlineNotice v-else-if="!config.endpoint">
      Connect Companion in Settings, enable sheets, and select relevant matches.
    </InlineNotice>
    <InlineNotice v-else-if="!relevant.length">
      No relevant matches available. Select matches from enabled sheets in
      Settings.
    </InlineNotice>
    <InlineNotice v-if="error || state.error" role="alert" tone="warning">
      {{ error || state.error }}
    </InlineNotice>
    <InlineNotice v-if="unavailable > 0" tone="warning">
      {{ unavailable }} selected
      {{ unavailable === 1 ? "match is" : "matches are" }} unavailable or
      ambiguous. Review Settings.
    </InlineNotice>
    <template v-if="relevant.length">
      <label class="mb-1 mt-2 block" for="companion-match">Match</label>
      <div class="flex flex-wrap items-center gap-2">
        <select
          id="companion-match"
          v-model="selected"
          :disabled="filling"
          class="max-w-full min-w-[180px] flex-1 rounded-[7px] border border-[#465166] bg-[#151e2b] p-2 text-[#eef2f7] disabled:opacity-50"
        >
          <option value="" disabled>Select a relevant match…</option>
          <option v-for="match in relevant" :key="match.key" :value="match.key">
            {{ match.label }} · {{ match.sheet.name }} ·
            {{ match.sheet.workbookTitle }}
          </option>
        </select>
        <ActionButton
          variant="primary"
          size="compact"
          :disabled="filling || !veto?.ok || item?.stale"
          @click="fill"
        >
          {{ filling ? "Filling…" : "Fill veto" }}
        </ActionButton>
      </div>
      <template v-if="item">
        <InlineNotice>
          {{ item.sheet.name }} · Last fetched
          {{ fetchedTime(state.caches[item.sheet.key]?.fetchedAt) }}
          · Refreshes every minute
        </InlineNotice>
        <InlineNotice v-if="item.stale" tone="warning">
          Companion data is stale. Refresh successfully before filling.
        </InlineNotice>
        <InlineNotice v-if="state.caches[item.sheet.key]?.error" tone="warning">
          {{ state.caches[item.sheet.key]?.error }}
        </InlineNotice>
        <p v-if="veto?.ok" class="my-2">
          {{ veto.value.format }} · {{ veto.value.team1 }} vs
          {{ veto.value.team2 }} ·
          {{ veto.value.maps.map((map) => map.map).join(" / ") }}
        </p>
        <ul
          v-else-if="veto && !veto.ok"
          class="my-2 list-disc pl-5 text-xs text-[#ffe09a]"
        >
          <li v-for="message in veto.errors" :key="message">{{ message }}</li>
        </ul>
        <label class="my-2 flex items-center gap-1.5 text-xs text-[#b8c0cc]">
          <input v-model="details" type="checkbox" class="accent-[#ff4655]" />
          Show match data and corrections
        </label>
        <MatchSheetDetails v-if="details" :match="item.match" />
      </template>
    </template>
    <InlineNotice v-if="status" role="status">{{ status }}</InlineNotice>
  </section>
</template>
