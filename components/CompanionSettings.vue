<script setup lang="ts">
import {
  endpointPermission,
  normalizeEndpoint,
} from "@/utils/companion/client";
import { DEFAULT_ENDPOINT } from "@/utils/companion/types";
import { toMapVeto } from "@/utils/matchSheet";
import ActionButton from "./ActionButton.vue";
import InlineNotice from "./InlineNotice.vue";
import MatchSheetDetails from "./MatchSheetDetails.vue";
import PanelCard from "./PanelCard.vue";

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
  <main
    class="mx-auto max-w-[1040px] px-6 py-9 text-sm leading-6 max-[650px]:px-3 max-[650px]:py-[18px]"
  >
    <header class="mb-6">
      <span class="font-extrabold tracking-[0.08em] text-[#ff4655]"
        >VLREXT</span
      >
      <h1 class="my-1.5 text-[30px] leading-tight">Companion</h1>
      <p class="my-2">
        Choose the sheets and matches available to the extension.
      </p>
    </header>

    <PanelCard
      class="my-4 max-[650px]:p-[14px]"
      aria-label="Companion connection"
    >
      <h2 class="mb-3 text-lg">API endpoint</h2>
      <form @submit.prevent="connect">
        <label class="my-1.5 block" for="endpoint"
          >Google Sheets instance URL</label
        >
        <div class="flex flex-wrap items-center gap-2.5">
          <input
            id="endpoint"
            v-model="endpoint"
            type="url"
            required
            :placeholder="DEFAULT_ENDPOINT"
            :disabled="locked"
            class="w-full min-w-[180px] flex-1 rounded-md border border-[#465166] bg-[#101722] p-2.5 text-[#eef2f7] disabled:opacity-50"
          />
          <ActionButton variant="primary" type="submit" :disabled="locked">
            {{ connecting ? "Connecting…" : "Connect" }}
          </ActionButton>
        </div>
      </form>
      <InlineNotice>
        Use the instance URL or paste its /spreadsheets link. Enabled sheets
        refresh every minute while the browser is running.
      </InlineNotice>
      <InlineNotice v-if="config.endpoint">
        Connected address: {{ config.endpoint }}
      </InlineNotice>
      <div v-if="config.endpoint" class="flex flex-wrap items-center gap-2.5">
        <ActionButton :disabled="locked" @click="command({ type: 'refresh' })">
          {{ state.refreshing ? "Refreshing…" : "Refresh now" }}
        </ActionButton>
        <ActionButton
          :disabled="locked"
          @click="command({ type: 'disconnect' })"
        >
          Disconnect
        </ActionButton>
        <span class="text-xs text-[#aeb8c6]">
          Sheet list checked: {{ time(state.discoveredAt) }}
        </span>
      </div>
      <InlineNotice v-if="error || state.error" role="alert" tone="error">
        {{ error || state.error }}
      </InlineNotice>
      <InlineNotice v-if="loading">Loading settings…</InlineNotice>
    </PanelCard>

    <PanelCard
      v-if="config.endpoint"
      class="my-4 max-[650px]:p-[14px]"
      aria-label="Companion sheets"
    >
      <h2 class="mb-3 text-lg">Sheets</h2>
      <InlineNotice>
        Enable the tabs you want to use. Disabling a sheet also removes its
        relevant-match selections.
      </InlineNotice>
      <InlineNotice v-if="!state.sheets.length">
        {{
          state.refreshing
            ? "Discovering sheets…"
            : "No sheets found. Check the endpoint and refresh."
        }}
      </InlineNotice>
      <ul class="m-0 mt-3 list-none p-0">
        <li
          v-for="sheet in state.sheets"
          :key="sheet.key"
          class="border-t border-[#2b3445] py-2.5"
        >
          <label
            class="flex min-w-0 cursor-pointer items-center gap-3 max-[650px]:flex-wrap"
          >
            <input
              type="checkbox"
              class="h-[17px] w-[17px] shrink-0 accent-[#ff4655]"
              :checked="config.enabledSheets.includes(sheet.key)"
              :disabled="locked"
              @change="
                command({
                  type: 'sheet',
                  key: sheet.key,
                  enabled: ($event.target as HTMLInputElement).checked,
                })
              "
            />
            <span class="min-w-0">
              <strong>{{ sheet.name }}</strong>
              <small class="mt-0.5 block text-[#aeb8c6]">{{
                sheet.workbookTitle
              }}</small>
            </span>
            <span
              class="ml-auto whitespace-nowrap text-xs text-[#aeb8c6] max-[650px]:ml-[29px] max-[650px]:w-full"
            >
              {{
                config.enabledSheets.includes(sheet.key)
                  ? `${matches.filter((item) => item.sheet.key === sheet.key).length} matches · ${time(state.caches[sheet.key]?.fetchedAt)}`
                  : "Disabled"
              }}
            </span>
          </label>
          <InlineNotice v-if="state.caches[sheet.key]?.error" tone="error">
            {{ state.caches[sheet.key]?.error }} Last successful data is
            retained.
          </InlineNotice>
        </li>
      </ul>
    </PanelCard>

    <PanelCard
      v-if="config.enabledSheets.length"
      class="my-4 max-[650px]:p-[14px]"
      aria-label="Relevant matches"
    >
      <h2 class="mb-3 text-lg">
        Relevant matches
        <span class="ml-2 text-[13px] font-normal text-[#aeb8c6]"
          >{{ config.selectedMatches.length }} selected</span
        >
      </h2>
      <InlineNotice>
        Select the matches you want in Barracks. New sheet data updates their
        previews; filling a form stays a manual action.
      </InlineNotice>
      <label class="my-1.5 block" for="search"
        >Search teams, stages, or sheets</label
      >
      <input
        id="search"
        v-model="search"
        type="search"
        placeholder="Search matches…"
        class="w-full min-w-[180px] rounded-md border border-[#465166] bg-[#101722] p-2.5 text-[#eef2f7]"
      />
      <InlineNotice v-if="!filteredMatches.length">
        {{
          state.refreshing
            ? "Fetching enabled sheets…"
            : matches.length
              ? "No matches match your search."
              : "No match blocks found in the enabled sheets."
        }}
      </InlineNotice>
      <ul class="m-0 mt-3 max-h-[600px] list-none overflow-auto p-0">
        <li
          v-for="item in filteredMatches"
          :key="`${item.key}:${item.match.id}`"
          class="flex items-center gap-3 border-t border-[#2b3445] py-2.5"
        >
          <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              class="h-[17px] w-[17px] shrink-0 accent-[#ff4655]"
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
            />
            <span class="min-w-0">
              <strong>{{ item.label }}</strong>
              <small class="mt-0.5 block text-[#aeb8c6]">
                {{ item.sheet.name }} · {{ item.sheet.workbookTitle }} ·
                {{ ready(item.match) ? "Veto ready" : "Incomplete veto" }}
                <span v-if="item.stale"> · Stale data</span>
                <span v-if="item.ambiguous">
                  · Duplicate identity: selection unavailable</span
                >
              </small>
            </span>
          </label>
          <ActionButton
            size="compact"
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
          </ActionButton>
        </li>
      </ul>
      <div
        v-if="missingSelections.length"
        class="mt-3 rounded-lg bg-[#392d13] p-3 text-[#ffe09a]"
      >
        <p class="my-2">
          These selected matches are currently unavailable or ambiguous. They
          stay selected until they return or you remove them.
        </p>
        <div
          v-for="key in missingSelections"
          :key="key"
          class="flex flex-wrap items-center gap-2.5"
        >
          <span>{{ unavailableLabel(key) }}</span>
          <ActionButton
            size="compact"
            :disabled="locked"
            @click="command({ type: 'match', key, selected: false })"
          >
            Remove
          </ActionButton>
        </div>
      </div>
      <MatchSheetDetails v-if="previewMatch" :match="previewMatch.match" />
    </PanelCard>
  </main>
</template>
