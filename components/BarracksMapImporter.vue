<script setup lang="ts">
import MatchSheetDetails from "./MatchSheetDetails.vue";
import CompanionMatchPicker from "./CompanionMatchPicker.vue";
import { useTeamNameMappings } from "@/composables/useTeamNameMappings";
import { parseClipboardMatches } from "@/utils/matchSheet";
import type { AutofillTarget } from "@/utils/autofill/types";
import IconButton from "./IconButton.vue";

const props = defineProps<{ target: AutofillTarget; targetRoot: Element }>();
const { mappings, error: mappingError } = useTeamNameMappings();
const clipboardText = ref("");
const clipboardPreview = ref(false);
const busyAction = ref<"read" | "fill" | null>(null);
const status = ref("");
const statusType = ref<"neutral" | "success" | "error">("neutral");
const clipboardMatch = computed(() => {
  try {
    const matches = parseClipboardMatches(clipboardText.value).matches;
    return matches.length === 1 ? matches[0] : null;
  } catch {
    return null;
  }
});
const readiness = computed(() =>
  clipboardMatch.value
    ? props.target.prepare(clipboardMatch.value, mappings.value ?? undefined)
    : null,
);

async function openSettings() {
  status.value = "";
  try {
    const reply = (await browser.runtime.sendMessage({
      channel: "vlrext:open-options",
    })) as { ok?: boolean; error?: string } | undefined;
    if (!reply?.ok)
      throw new Error(reply?.error ?? "The extension did not open Settings.");
  } catch (error) {
    status.value =
      error instanceof Error ? error.message : "Could not open Settings.";
    statusType.value = "error";
  }
}

async function readClipboard(fillForm: boolean) {
  if (busyAction.value || mappings.value === null) return;
  busyAction.value = fillForm ? "fill" : "read";
  status.value = "Reading clipboard…";
  statusType.value = "neutral";

  try {
    const text = await navigator.clipboard.readText();
    clipboardText.value = text;
    const sheet = parseClipboardMatches(text);
    if (sheet.matches.length !== 1) {
      status.value = sheet.matches.length
        ? "Clipboard contains multiple matches. Copy exactly one match."
        : "Clipboard does not contain recognizable match data.";
      statusType.value = "error";
      return;
    }
    const match = sheet.matches[0];
    if (!match) return;
    const currentMappings = mappings.value;
    const prepared = props.target.prepare(match, currentMappings);

    if (!prepared.ready) {
      status.value = prepared.errors.join(" ");
      statusType.value = "error";
      return;
    }

    if (!fillForm) {
      status.value = `${props.target.label} data is ready.`;
      statusType.value = "success";
      clipboardPreview.value = true;
      return;
    }

    status.value = "Filling Barracks…";
    await props.target.fill(props.targetRoot, match, currentMappings);
    status.value = "Form filled. Review it, then save manually when ready.";
    statusType.value = "success";
  } catch (error) {
    status.value =
      error instanceof Error
        ? error.message
        : "Could not read the clipboard or fill Barracks.";
    statusType.value = "error";
  } finally {
    busyAction.value = null;
  }
}
</script>

<template>
  <aside
    class="my-[18px] block box-border w-full rounded-lg border border-[#2b3445] bg-[#101722] text-[13px] leading-[1.4] text-[#eef2f7] shadow-[0_6px_18px_rgb(0_0_0_/_18%)] [font-family:Inter,ui-sans-serif,system-ui,sans-serif]"
    :aria-label="`VLREXT ${target.label} autofill`"
  >
    <CompanionMatchPicker
      :target="target"
      :target-root="targetRoot"
      :mappings="mappings"
    >
      <template #tools>
        <IconButton
          label="Preview clipboard match"
          icon="clipboard-preview"
          :disabled="Boolean(busyAction) || mappings === null"
          @click="readClipboard(false)"
        />
        <IconButton
          :label="`Fill ${target.label.toLocaleLowerCase()} from clipboard`"
          icon="clipboard-fill"
          :disabled="Boolean(busyAction) || mappings === null"
          @click="readClipboard(true)"
        />
        <IconButton
          label="Companion settings"
          icon="settings"
          @click="openSettings"
        />
      </template>
    </CompanionMatchPicker>

    <p
      v-if="mappingError"
      role="alert"
      class="m-0 border-t border-[#2b3445] px-3 py-[7px] text-[12px] text-[#ffadb5]"
    >
      Could not load team name mappings. {{ mappingError }}
    </p>

    <p
      v-if="status"
      class="m-0 border-t border-[#2b3445] px-3 py-[7px] text-[12px]"
      :class="{
        'text-[#b8c0cc]': statusType === 'neutral',
        'text-[#8ee6b4]': statusType === 'success',
        'text-[#ffadb5]': statusType === 'error',
      }"
    >
      {{ status }}
    </p>

    <div
      v-if="clipboardPreview && clipboardMatch"
      class="border-t border-[#2b3445] px-3 py-2"
    >
      <div class="flex items-center gap-2">
        <p class="my-0 min-w-0 flex-1 truncate text-xs text-[#b8c0cc]">
          Clipboard · {{ readiness?.summary }}
        </p>
        <button
          type="button"
          class="cursor-pointer border-0 bg-transparent p-0 text-xs text-[#9eabbc] hover:text-[#eef2f7]"
          @click="clipboardPreview = false"
        >
          Close
        </button>
      </div>
      <MatchSheetDetails :match="clipboardMatch" />
    </div>
  </aside>
</template>
