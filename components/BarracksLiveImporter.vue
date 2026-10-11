<script setup lang="ts">
import { computed, watch } from "vue";
import type { AutofillTarget } from "@/utils/autofill/types";
import { liveMatchKey } from "@/utils/autofill/barracks/liveContext";
import { useCompanion } from "@/composables/useCompanion";

const props = defineProps<{ target: AutofillTarget; targetRoot: Element }>();
const { config, relevant } = useCompanion();
const filling = ref(false);
const done = ref(false);
const lastError = ref("");

const item = computed(() =>
  relevant.value.find((candidate) => candidate.key === liveMatchKey.value),
);
const readiness = computed(() =>
  item.value ? props.target.prepare(item.value.match) : null,
);
const canFill = computed(
  () =>
    Boolean(config.value.endpoint) &&
    Boolean(item.value) &&
    !item.value?.stale &&
    Boolean(readiness.value?.ready),
);
const tooltip = computed(() => {
  if (lastError.value) return `Could not autofill: ${lastError.value}`;
  if (filling.value) return `Filling ${props.target.label.toLowerCase()}…`;
  if (done.value && readiness.value?.ready)
    return `${props.target.label} autofilled: ${readiness.value.summary}`;
  if (!config.value.endpoint) return "Connect Companion in Settings first.";
  if (!item.value) return "Select a live match above first.";
  if (item.value.stale) return "Companion data is stale; wait for a refresh.";
  if (!readiness.value?.ready)
    return `Cannot autofill: ${readiness.value?.errors.join(" ") ?? "Match data is unavailable."}`;
  const warnings = readiness.value.warnings.length
    ? ` (${readiness.value.warnings.join(" ")})`
    : "";
  return `Fill ${props.target.label.toLowerCase()}: ${readiness.value.summary}${warnings}`;
});

watch(liveMatchKey, () => {
  done.value = false;
  lastError.value = "";
});

async function fill() {
  if (!canFill.value || filling.value || !item.value) return;
  filling.value = true;
  lastError.value = "";
  try {
    await props.target.fill(props.targetRoot, item.value.match);
    done.value = true;
  } catch (cause) {
    done.value = false;
    lastError.value = cause instanceof Error ? cause.message : String(cause);
  } finally {
    filling.value = false;
  }
}
</script>

<template>
  <button
    type="button"
    class="mr-1 inline-flex h-[22px] w-[22px] shrink-0 cursor-pointer items-center justify-center rounded border border-[#53617a] bg-[#151e2b] p-0 text-[13px] leading-none text-[#b8c0cc] hover:border-[#ff7480] hover:text-[#eef2f7] disabled:cursor-not-allowed disabled:opacity-35"
    :class="{ 'border-[#8ee6b4] text-[#8ee6b4]': done }"
    :disabled="!canFill || filling"
    :aria-label="tooltip"
    :title="tooltip"
    @click="fill"
  >
    {{ done ? "✓" : "↥" }}
  </button>
</template>
