<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { browser } from "wxt/browser";
import { useCompanion } from "@/composables/useCompanion";
import {
  endpointPermission,
  normalizeEndpoint,
} from "@/utils/companion/client";
import { DEFAULT_ENDPOINT } from "@/utils/companion/types";
import { toMapVeto } from "@/utils/matchSheet";
import MatchSheetDetails from "./MatchSheetDetails.vue";

const { config, state, loading, busy, error, matches, command } =
  useCompanion();
const endpoint = ref(DEFAULT_ENDPOINT);
const connecting = ref(false);
const search = ref("");
const preview = ref("");
watch(
  () => config.value.endpoint,
  (value) => {
    endpoint.value = value || DEFAULT_ENDPOINT;
  },
);
const locked = computed(
  () =>
    loading.value || busy.value || connecting.value || state.value.refreshing,
);
const filteredMatches = computed(() =>
  matches.value.filter((item) =>
    `${item.label} ${item.sheet.name} ${item.sheet.workbookTitle}`
      .toLocaleLowerCase()
      .includes(search.value.toLocaleLowerCase()),
  ),
);
const missingSelections = computed(() =>
  config.value.selectedMatches.filter(
    (key) => !matches.value.some((item) => item.key === key && !item.ambiguous),
  ),
);
const previewMatch = computed(() =>
  matches.value.find(
    (item) => `${item.key}:${item.match.id}` === preview.value,
  ),
);
const ready = (match: Parameters<typeof toMapVeto>[0]) => toMapVeto(match).ok;
const time = (value: number | null | undefined) =>
  value ? new Date(value).toLocaleTimeString() : "Not fetched yet";
async function connect() {
  error.value = "";
  connecting.value = true;
  try {
    const normalized = normalizeEndpoint(endpoint.value);
    // Request directly in the click handler, before any awaited work, to retain
    // the browser's user gesture on both Chrome and Firefox.
    const granted = await browser.permissions.request({
      origins: [endpointPermission(normalized)],
    });
    if (!granted)
      throw new Error(
        "Companion access was not granted. Connect again to allow this address.",
      );
    await command({ type: "endpoint", endpoint: normalized });
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause);
  } finally {
    connecting.value = false;
  }
}
function unavailableLabel(key: string) {
  try {
    const [, stage, number, teams] = JSON.parse(key);
    return `${stage || "Unknown stage"} · Match ${number ?? "unnumbered"} · ${teams.join(" vs ")}`;
  } catch {
    return "Unavailable match";
  }
}
</script>

<template>
  <main class="settings">
    <header>
      <span class="brand">VLREXT</span>
      <h1>Companion</h1>
      <p>Choose the sheets and matches available to the extension.</p>
    </header>
    <section class="card" aria-label="Companion connection">
      <h2>API endpoint</h2>
      <form @submit.prevent="connect">
        <label for="endpoint">Google Sheets instance URL</label>
        <div class="row">
          <input
            id="endpoint"
            v-model="endpoint"
            type="url"
            required
            :placeholder="DEFAULT_ENDPOINT"
            :disabled="locked"
          /><button class="primary" type="submit" :disabled="locked">
            {{ connecting ? "Connecting…" : "Connect" }}
          </button>
        </div>
      </form>
      <p class="muted">
        Use the instance URL or paste its /spreadsheets link. Enabled sheets
        refresh every minute while the browser is running.
      </p>
      <p v-if="config.endpoint" class="muted">
        Connected address: {{ config.endpoint }}
      </p>
      <div v-if="config.endpoint" class="row">
        <button :disabled="locked" @click="command({ type: 'refresh' })">
          {{ state.refreshing ? "Refreshing…" : "Refresh now" }}</button
        ><button :disabled="locked" @click="command({ type: 'disconnect' })">
          Disconnect</button
        ><span class="muted"
          >Sheet list checked: {{ time(state.discoveredAt) }}</span
        >
      </div>
      <p v-if="error || state.error" role="alert" class="error">
        {{ error || state.error }}
      </p>
      <p v-if="loading" class="muted">Loading settings…</p>
    </section>
    <section v-if="config.endpoint" class="card" aria-label="Companion sheets">
      <h2>Sheets</h2>
      <p class="muted">
        Enable the tabs you want to use. Disabling a sheet also removes its
        relevant-match selections.
      </p>
      <p v-if="!state.sheets.length" class="muted">
        {{
          state.refreshing
            ? "Discovering sheets…"
            : "No sheets found. Check the endpoint and refresh."
        }}
      </p>
      <ul class="sheet-list">
        <li v-for="sheet in state.sheets" :key="sheet.key">
          <label class="sheet"
            ><input
              type="checkbox"
              :checked="config.enabledSheets.includes(sheet.key)"
              :disabled="locked"
              @change="
                command({
                  type: 'sheet',
                  key: sheet.key,
                  enabled: ($event.target as HTMLInputElement).checked,
                })
              "
            /><span
              ><strong>{{ sheet.name }}</strong
              ><small>{{ sheet.workbookTitle }}</small></span
            ><span class="muted sheet-status">{{
              config.enabledSheets.includes(sheet.key)
                ? `${matches.filter((item) => item.sheet.key === sheet.key).length} matches · ${time(state.caches[sheet.key]?.fetchedAt)}`
                : "Disabled"
            }}</span></label
          >
          <p v-if="state.caches[sheet.key]?.error" class="error">
            {{ state.caches[sheet.key].error }} Last successful data is
            retained.
          </p>
        </li>
      </ul>
    </section>
    <section
      v-if="config.enabledSheets.length"
      class="card"
      aria-label="Relevant matches"
    >
      <h2>
        Relevant matches
        <span class="count">{{ config.selectedMatches.length }} selected</span>
      </h2>
      <p class="muted">
        Select the matches you want in Barracks. New sheet data updates their
        previews; filling a form stays a manual action.
      </p>
      <label for="search">Search teams, stages, or sheets</label
      ><input
        id="search"
        v-model="search"
        type="search"
        placeholder="Search matches…"
      />
      <p v-if="!filteredMatches.length" class="muted">
        {{
          state.refreshing
            ? "Fetching enabled sheets…"
            : matches.length
              ? "No matches match your search."
              : "No match blocks found in the enabled sheets."
        }}
      </p>
      <ul class="match-list">
        <li
          v-for="item in filteredMatches"
          :key="`${item.key}:${item.match.id}`"
        >
          <label class="match"
            ><input
              type="checkbox"
              :checked="
                !item.ambiguous && config.selectedMatches.includes(item.key)
              "
              :disabled="locked || item.ambiguous"
              @change="
                command({
                  type: 'match',
                  key: item.key,
                  selected: ($event.target as HTMLInputElement).checked,
                })
              "
            /><span
              ><strong>{{ item.label }}</strong
              ><small
                >{{ item.sheet.name }} · {{ item.sheet.workbookTitle }} ·
                {{ ready(item.match) ? "Veto ready" : "Incomplete veto"
                }}<span v-if="item.stale"> · Stale data</span
                ><span v-if="item.ambiguous">
                  · Duplicate identity: selection unavailable</span
                ></small
              ></span
            ></label
          ><button
            @click="
              preview =
                preview === `${item.key}:${item.match.id}`
                  ? ''
                  : `${item.key}:${item.match.id}`
            "
          >
            {{
              preview === `${item.key}:${item.match.id}` ? "Hide" : "Preview"
            }}
          </button>
        </li>
      </ul>
      <div v-if="missingSelections.length" class="unavailable">
        <p>
          These selected matches are currently unavailable or ambiguous. They
          stay selected until they return or you remove them.
        </p>
        <div v-for="key in missingSelections" :key="key" class="row">
          <span>{{ unavailableLabel(key) }}</span
          ><button
            :disabled="locked"
            @click="command({ type: 'match', key, selected: false })"
          >
            Remove
          </button>
        </div>
      </div>
      <MatchSheetDetails v-if="previewMatch" :match="previewMatch.match" />
    </section>
  </main>
</template>

<style scoped>
.settings {
  max-width: 1040px;
  margin: 0 auto;
  padding: 36px 24px;
  font-size: 14px;
  line-height: 1.5;
}
.brand {
  color: #ff4655;
  font-weight: 800;
  letter-spacing: 0.08em;
}
h1 {
  font-size: 30px;
  margin: 6px 0;
}
h2 {
  font-size: 18px;
  margin: 0 0 12px;
}
header {
  margin-bottom: 24px;
}
p {
  margin: 8px 0;
}
.card {
  background: #151e2b;
  border: 1px solid #2b3445;
  border-radius: 12px;
  padding: 20px;
  margin: 16px 0;
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
label {
  display: block;
  margin: 6px 0;
}
input[type="url"],
input[type="search"] {
  background: #101722;
  color: #eef2f7;
  border: 1px solid #465166;
  border-radius: 6px;
  padding: 10px;
  flex: 1;
  min-width: 180px;
  width: 100%;
}
button {
  border: 0;
  border-radius: 6px;
  padding: 9px 14px;
  background: #273244;
  color: #eef2f7;
  cursor: pointer;
  white-space: nowrap;
}
button:hover {
  background: #344258;
}
button.primary {
  background: #ff4655;
  font-weight: 600;
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
input[type="checkbox"] {
  width: 17px;
  height: 17px;
  accent-color: #ff4655;
  flex-shrink: 0;
}
.muted,
small {
  color: #aeb8c6;
}
small {
  display: block;
  margin-top: 2px;
}
.error {
  color: #ffb5bc;
}
.count {
  font-size: 13px;
  color: #aeb8c6;
  font-weight: 400;
  margin-left: 8px;
}
ul {
  list-style: none;
  padding: 0;
  margin: 12px 0 0;
}
li {
  border-top: 1px solid #2b3445;
  padding: 10px 0;
}
.sheet,
.match {
  display: flex;
  gap: 12px;
  align-items: center;
  cursor: pointer;
  flex: 1;
  min-width: 0;
}
.sheet-status {
  margin-left: auto;
  white-space: nowrap;
  font-size: 12px;
}
.match-list {
  max-height: 600px;
  overflow: auto;
}
.match-list li {
  display: flex;
  align-items: center;
  gap: 12px;
}
.unavailable {
  margin-top: 16px;
  color: #ffe09a;
}
.unavailable .row {
  margin-top: 8px;
}
@media (max-width: 650px) {
  .settings {
    padding: 18px 12px;
  }
  .card {
    padding: 14px;
  }
  .sheet {
    flex-wrap: wrap;
  }
  .sheet-status {
    margin-left: 29px;
  }
}
</style>
