<script setup lang="ts">
import type { AutofillTarget } from "@/utils/autofill/types";
import type { TeamNameMapping } from "@/utils/autofill/teamNameMappings";
import type { ParsedMatch } from "@/utils/matchSheet/types";
import ActionButton from "./ActionButton.vue";
import InlineNotice from "./InlineNotice.vue";
import MatchSheetDetails from "./MatchSheetDetails.vue";

const props = defineProps<{
  target: AutofillTarget;
  targetRoot: Element;
  mappings: readonly TeamNameMapping[] | null;
}>();
const { config, state, loading, error, relevant } = useCompanion();
const selected = ref("");
const selectedMany = ref<string[]>([]);
const filling = ref(false);
const details = ref(false);
const status = ref("");
const initializedMany = ref(false);
const multiple = computed(() => (props.target.maxMatches ?? 1) > 1);
const maxMatches = computed(() => props.target.maxMatches ?? 1);
const selectableKeys = computed(() =>
  relevant.value
    .filter((item) => {
      const readiness = prepare(item.match);
      return !item.stale && readiness.ready;
    })
    .map((item) => item.key),
);
function prepare(match: ParsedMatch) {
  return props.target.prepare(match, props.mappings ?? undefined);
}
function isSelectable(item: (typeof relevant.value)[number]) {
  return selectableKeys.value.includes(item.key);
}
function issueFor(item: (typeof relevant.value)[number]) {
  if (item.stale) return "Companion data is stale";
  return prepare(item.match).errors.join(" ");
}
watch([relevant, selectableKeys], ([items, eligible]) => {
  if (multiple.value) {
    const available = new Set(items.map((item) => item.key));
    const retained = selectedMany.value.filter(
      (key) => available.has(key) && eligible.includes(key),
    );
    selectedMany.value = initializedMany.value
      ? retained.slice(0, maxMatches.value)
      : eligible.slice(0, maxMatches.value);
    if (eligible.length) initializedMany.value = true;
  } else if (!items.some((item) => item.key === selected.value)) {
    selected.value = items.length === 1 ? (items[0]?.key ?? "") : "";
  }
});
watch(selected, () => {
  status.value = "";
});
const item = computed(() =>
  relevant.value.find((item) => item.key === selected.value),
);
const items = computed(() =>
  selectedMany.value
    .map((key) => relevant.value.find((item) => item.key === key))
    .filter((item): item is (typeof relevant.value)[number] => Boolean(item)),
);
const readiness = computed(() =>
  item.value ? prepare(item.value.match) : null,
);
const manyReadiness = computed(() =>
  items.value.map((item) => ({
    item,
    readiness: prepare(item.match),
  })),
);
const unavailable = computed(
  () => config.value.selectedMatches.length - relevant.value.length,
);
const manyReady = computed(
  () =>
    props.mappings !== null &&
    items.value.length > 0 &&
    items.value.length <= maxMatches.value &&
    manyReadiness.value.every(
      ({ item, readiness }) => readiness.ready && !item.stale,
    ),
);
async function fill() {
  const current = item.value;
  const prepared = readiness.value;
  if (
    !current ||
    current.stale ||
    !prepared?.ready ||
    filling.value ||
    props.mappings === null
  )
    return;
  filling.value = true;
  status.value = "Filling Barracks…";
  try {
    await props.target.fill(props.targetRoot, current.match, props.mappings);
    status.value = `Filled ${current.label}. Review the form, then save manually.`;
  } catch (cause) {
    status.value = cause instanceof Error ? cause.message : String(cause);
  } finally {
    filling.value = false;
  }
}
async function fillMany() {
  if (
    !manyReady.value ||
    filling.value ||
    !props.target.fillMany ||
    props.mappings === null
  )
    return;
  filling.value = true;
  status.value = `Filling ${items.value.length} Barracks matches…`;
  try {
    await props.target.fillMany(
      props.targetRoot,
      items.value.map((item) => item.match),
      props.mappings,
    );
    status.value = `Filled ${items.value.length} match scores. Review the form, then save manually.`;
  } catch (cause) {
    status.value = cause instanceof Error ? cause.message : String(cause);
  } finally {
    filling.value = false;
  }
}
function moveMany(key: string, direction: -1 | 1) {
  const index = selectedMany.value.indexOf(key);
  const nextIndex = index + direction;
  if (index < 0 || nextIndex < 0 || nextIndex >= selectedMany.value.length)
    return;
  const next = [...selectedMany.value];
  [next[index], next[nextIndex]] = [next[nextIndex]!, next[index]!];
  selectedMany.value = next;
  status.value = "";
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
    <template v-if="relevant.length && !multiple">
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
          :disabled="
            filling || mappings === null || !readiness?.ready || item?.stale
          "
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
    <template v-else-if="relevant.length && multiple">
      <p class="mb-2 text-xs text-[#b8c0cc]">
        Select up to {{ maxMatches }} matches. They fill the form in the order
        shown below, starting at Match 1.
      </p>
      <div
        class="max-h-52 overflow-y-auto rounded-md border border-[#2b3445] p-2"
      >
        <p
          v-if="items.length"
          class="m-0 px-1 pb-1 text-[11px] font-semibold text-[#b8c0cc]"
        >
          Assigned order
        </p>
        <TransitionGroup name="match-list" tag="div" class="space-y-1">
          <div
            v-for="(match, index) in items"
            :key="match.key"
            class="flex items-start gap-2 rounded px-1 py-1 text-xs hover:bg-[#151e2b]"
          >
            <input
              v-model="selectedMany"
              type="checkbox"
              :value="match.key"
              :disabled="filling"
              class="mt-0.5 accent-[#ff4655]"
            />
            <span class="min-w-4 text-[#b8c0cc]">{{ index + 1 }}.</span>
            <span class="min-w-0 flex-1"
              >{{ match.label }} · {{ match.sheet.name }} ·
              {{ match.sheet.workbookTitle }}</span
            >
            <button
              type="button"
              class="rounded border border-[#465166] px-1 text-[#b8c0cc] disabled:opacity-30"
              :disabled="filling || index === 0"
              :aria-label="`Move ${match.label} up`"
              @click="moveMany(match.key, -1)"
            >
              ↑
            </button>
            <button
              type="button"
              class="rounded border border-[#465166] px-1 text-[#b8c0cc] disabled:opacity-30"
              :disabled="filling || index === items.length - 1"
              :aria-label="`Move ${match.label} down`"
              @click="moveMany(match.key, 1)"
            >
              ↓
            </button>
          </div>
        </TransitionGroup>
        <p
          v-if="relevant.length > items.length"
          class="m-0 px-1 pt-1 text-[11px] font-semibold text-[#b8c0cc]"
        >
          Other relevant matches
        </p>
        <TransitionGroup name="match-list" tag="div" class="space-y-1">
          <label
            v-for="match in relevant.filter(
              (candidate) => !selectedMany.includes(candidate.key),
            )"
            :key="match.key"
            class="flex items-start gap-2 rounded px-1 py-1 text-xs hover:bg-[#151e2b]"
            :class="{ 'opacity-50': !isSelectable(match) }"
          >
            <input
              v-model="selectedMany"
              type="checkbox"
              :value="match.key"
              :disabled="
                filling ||
                !isSelectable(match) ||
                selectedMany.length >= maxMatches
              "
              class="mt-0.5 accent-[#ff4655]"
            />
            <span
              >{{ match.label }} · {{ match.sheet.name }} ·
              {{ match.sheet.workbookTitle
              }}<span v-if="!isSelectable(match)">
                — {{ issueFor(match) }}</span
              ></span
            >
          </label>
        </TransitionGroup>
      </div>
      <div class="mt-2 flex flex-wrap items-center gap-2">
        <ActionButton
          variant="primary"
          size="compact"
          :disabled="filling || !manyReady"
          @click="fillMany"
        >
          {{ filling ? "Filling…" : `${target.actionLabel} (${items.length})` }}
        </ActionButton>
        <span class="text-xs text-[#b8c0cc]">
          {{ items.length }}/{{ maxMatches }} selected
        </span>
      </div>
      <ul
        v-if="items.length && !manyReady"
        class="my-2 list-disc pl-5 text-xs text-[#ffe09a]"
      >
        <li v-for="entry in manyReadiness" :key="entry.item.key">
          <template v-if="entry.item.stale">
            {{ entry.item.label }}: Companion data is stale.
          </template>
          <template v-else-if="!entry.readiness.ready">
            {{ entry.item.label }}: {{ entry.readiness.errors.join(" ") }}
          </template>
        </li>
      </ul>
      <template v-if="details">
        <div v-for="entry in manyReadiness" :key="`${entry.item.key}-details`">
          <p class="mt-2 mb-1 text-xs text-[#b8c0cc]">{{ entry.item.label }}</p>
          <MatchSheetDetails :match="entry.item.match" />
        </div>
      </template>
      <label
        v-if="items.length"
        class="my-2 flex items-center gap-1.5 text-xs text-[#b8c0cc]"
      >
        <input v-model="details" type="checkbox" class="accent-[#ff4655]" />
        Show match data and corrections
      </label>
    </template>
    <InlineNotice v-if="status" role="status">{{ status }}</InlineNotice>
  </section>
</template>

<style scoped>
.match-list-move,
.match-list-enter-active,
.match-list-leave-active {
  transition: all 180ms ease;
}

.match-list-enter-from,
.match-list-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.match-list-leave-active {
  position: absolute;
}
</style>
