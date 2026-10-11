<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { browser } from "wxt/browser";
import { useCompanion } from "@/composables/useCompanion";
import { toMapVeto } from "@/utils/matchSheet";
import { fillBarracksMapVeto } from "@/utils/barracksMapVeto";
import MatchSheetDetails from "./MatchSheetDetails.vue";

const { config, state, loading, busy, error, relevant, command } =
  useCompanion();
const selected = ref("");
const filling = ref(false);
const details = ref(false);
const status = ref("");
watch(relevant, (items) => {
  if (!items.some((item) => item.key === selected.value))
    selected.value = items.length === 1 ? items[0].key : "";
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
  <section class="companion" aria-label="Companion matches">
    <div class="row">
      <strong>Companion matches</strong
      ><button @click="browser.runtime.openOptionsPage()">Settings</button
      ><button
        v-if="config.endpoint"
        :disabled="busy || state.refreshing || filling"
        @click="command({ type: 'refresh' })"
      >
        {{ state.refreshing ? "Refreshing…" : "Refresh" }}
      </button>
    </div>
    <p v-if="loading" class="muted">Loading Companion…</p>
    <p v-else-if="!config.endpoint" class="muted">
      Connect Companion in Settings, enable sheets, and select relevant matches.
    </p>
    <p v-else-if="!relevant.length" class="muted">
      No relevant matches available. Select matches from enabled sheets in
      Settings.
    </p>
    <p v-if="error || state.error" role="alert" class="warning">
      {{ error || state.error }}
    </p>
    <p v-if="unavailable > 0" class="warning">
      {{ unavailable }} selected
      {{ unavailable === 1 ? "match is" : "matches are" }} unavailable or
      ambiguous. Review Settings.
    </p>
    <template v-if="relevant.length">
      <label for="companion-match">Match</label>
      <div class="row">
        <select id="companion-match" v-model="selected" :disabled="filling">
          <option value="" disabled>Select a relevant match…</option>
          <option v-for="match in relevant" :key="match.key" :value="match.key">
            {{ match.label }} · {{ match.sheet.name }} ·
            {{ match.sheet.workbookTitle }}
          </option></select
        ><button
          class="primary"
          :disabled="filling || !veto?.ok || item?.stale"
          @click="fill"
        >
          {{ filling ? "Filling…" : "Fill veto" }}
        </button>
      </div>
      <template v-if="item">
        <p class="muted">
          {{ item.sheet.name }} · Last fetched
          {{
            new Date(
              state.caches[item.sheet.key].fetchedAt!,
            ).toLocaleTimeString()
          }}
          · Refreshes every minute
        </p>
        <p v-if="item.stale" class="warning">
          Companion data is stale. Refresh successfully before filling.
        </p>
        <p v-if="state.caches[item.sheet.key]?.error" class="warning">
          {{ state.caches[item.sheet.key].error }}
        </p>
        <p v-if="veto?.ok">
          {{ veto.value.format }} · {{ veto.value.team1 }} vs
          {{ veto.value.team2 }} ·
          {{ veto.value.maps.map((map) => map.map).join(" / ") }}
        </p>
        <ul v-else-if="veto && !veto.ok" class="warning">
          <li v-for="message in veto.errors" :key="message">{{ message }}</li>
        </ul>
        <label class="details-toggle"
          ><input v-model="details" type="checkbox" /> Show match data and
          corrections</label
        >
        <MatchSheetDetails v-if="details" :match="item.match" />
      </template>
    </template>
    <p v-if="status" role="status">{{ status }}</p>
  </section>
</template>

<style scoped>
.companion {
  border-top: 1px solid #2b3445;
  padding: 12px;
}
.row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.row strong {
  margin-right: auto;
}
button {
  background: #273244;
  color: #e5eaf0;
  padding: 7px 10px;
  border: 0;
  border-radius: 7px;
  cursor: pointer;
  white-space: nowrap;
}
button:hover {
  background: #344258;
}
button.primary {
  background: #ff4655;
  font-weight: 650;
}
button:disabled {
  opacity: 0.45;
  cursor: default;
}
select {
  flex: 1;
  min-width: 180px;
  max-width: 100%;
  background: #151e2b;
  color: #eef2f7;
  padding: 8px;
  border: 1px solid #465166;
  border-radius: 7px;
}
p {
  margin: 7px 0 0;
}
.muted {
  color: #aeb8c6;
  font-size: 12px;
}
.warning {
  color: #ffe09a;
  font-size: 12px;
}
label {
  display: block;
  margin: 8px 0 4px;
}
.details-toggle {
  display: flex;
  gap: 6px;
  align-items: center;
  color: #b8c0cc;
  font-size: 12px;
}
input {
  accent-color: #ff4655;
}
</style>
