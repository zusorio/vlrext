<script setup lang="ts">
import type { AutofillTarget } from "@/utils/autofill/types";
import ActionButton from "./ActionButton.vue";
import InlineNotice from "./InlineNotice.vue";
import MatchSheetDetails from "./MatchSheetDetails.vue";

const props = defineProps<{ target: AutofillTarget; targetRoot: Element }>();
const { config, state, loading, error, relevant } = useCompanion();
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
const readiness = computed(() =>
  item.value ? props.target.prepare(item.value.match) : null,
);
const unavailable = computed(
  () => config.value.selectedMatches.length - relevant.value.length,
);
async function fill() {
  const current = item.value;
  const prepared = readiness.value;
  if (!current || current.stale || !prepared?.ready || filling.value) return;
  filling.value = true;
  status.value = "Filling Barracks…";
  try {
    await props.target.fill(props.targetRoot, current.match);
    status.value = `Filled ${current.label}. Review the form, then save manually.`;
  } catch (cause) {
    status.value = cause instanceof Error ? cause.message : String(cause);
  } finally {
    filling.value = false;
  }
}
</script>

<template>
  <section class="p-3" :aria-label="`${target.label} match source`">
    <div class="mb-1 flex min-h-8 items-center gap-2">
      <label class="text-xs font-semibold text-[#b8c0cc]" for="companion-match">
        Match
      </label>
      <div class="ml-auto flex items-center gap-1" aria-label="More actions">
        <slot name="tools" />
      </div>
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
      <div class="flex flex-wrap items-center gap-2">
        <select
          id="companion-match"
          v-model="selected"
          :disabled="filling"
          class="h-9 max-w-full min-w-[180px] flex-1 rounded-md border border-[#465166] bg-[#151e2b] px-2.5 text-[#eef2f7] disabled:opacity-50"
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
          :disabled="filling || !readiness?.ready || item?.stale"
          @click="fill"
        >
          {{ filling ? "Filling…" : target.actionLabel }}
        </ActionButton>
      </div>
      <template v-if="item">
        <InlineNotice v-if="item.stale" tone="warning">
          Companion data is stale. Waiting for a successful refresh before
          filling.
        </InlineNotice>
        <InlineNotice v-if="state.caches[item.sheet.key]?.error" tone="warning">
          {{ state.caches[item.sheet.key]?.error }}
        </InlineNotice>
        <p v-if="readiness?.ready" class="my-2">{{ readiness.summary }}</p>
        <ul
          v-else-if="readiness && readiness.errors.length"
          class="my-2 list-disc pl-5 text-xs text-[#ffe09a]"
        >
          <li v-for="message in readiness.errors" :key="message">
            {{ message }}
          </li>
        </ul>
        <ul
          v-if="readiness?.warnings.length"
          class="my-2 list-disc pl-5 text-xs text-[#ffe09a]"
        >
          <li v-for="message in readiness.warnings" :key="message">
            {{ message }}
          </li>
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
