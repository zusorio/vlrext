<script setup lang="ts">
import { useTeamNameMappings } from "@/composables/useTeamNameMappings";
import type { TeamNameMapping } from "@/utils/autofill/teamNameMappings";
import type { CompanionReply } from "@/utils/companion/types";
import ActionButton from "./ActionButton.vue";
import InlineNotice from "./InlineNotice.vue";
import PanelCard from "./PanelCard.vue";

const { mappings, error: loadError } = useTeamNameMappings();
const source = ref("");
const replacement = ref("");
const editing = ref(false);
const saving = ref(false);
const error = ref("");
const inputClass =
  "block w-full rounded-md border border-[#465166] bg-[#101722] p-2.5 text-[#eef2f7] disabled:opacity-50";

function edit(mapping: TeamNameMapping) {
  source.value = mapping.source;
  replacement.value = mapping.replacement;
  editing.value = true;
  error.value = "";
}

function resetForm() {
  source.value = "";
  replacement.value = "";
  editing.value = false;
  error.value = "";
}

async function update(name: string, value: string | null) {
  if (saving.value) return false;
  saving.value = true;
  error.value = "";
  try {
    const reply = (await browser.runtime.sendMessage({
      channel: "vlrext:companion",
      command: { type: "team-name-mapping", source: name, replacement: value },
    })) as CompanionReply | undefined;
    if (!reply?.ok)
      throw new Error(
        reply?.error ?? "The extension did not save the mapping.",
      );
    return true;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause);
    return false;
  } finally {
    saving.value = false;
  }
}

async function save() {
  if (await update(source.value, replacement.value)) resetForm();
}

async function remove(mapping: TeamNameMapping) {
  if (
    (await update(mapping.source, null)) &&
    editing.value &&
    source.value === mapping.source
  )
    resetForm();
}
</script>

<template>
  <PanelCard class="my-4 max-[650px]:p-[14px]" aria-label="Team name mappings">
    <h2 class="mb-3 text-lg">Team name mappings</h2>
    <p class="my-2 text-[#aeb8c6]">
      Use the Barracks team name when autofilling from Companion or the
      clipboard.
    </p>
    <form class="flex flex-wrap items-end gap-2.5" @submit.prevent="save">
      <label class="min-w-[180px] flex-1">
        Source team name
        <input
          v-model="source"
          :class="inputClass"
          :disabled="saving || !mappings"
          :readonly="editing"
          required
        />
      </label>
      <label class="min-w-[180px] flex-1">
        Barracks team name
        <input
          v-model="replacement"
          :class="inputClass"
          :disabled="saving || !mappings"
          required
        />
      </label>
      <ActionButton
        variant="primary"
        type="submit"
        :disabled="saving || !mappings"
      >
        Save mapping
      </ActionButton>
      <ActionButton
        v-if="editing"
        type="button"
        :disabled="saving"
        @click="resetForm"
      >
        Cancel
      </ActionButton>
    </form>
    <InlineNotice v-if="loadError || error" role="alert" tone="error">
      {{ loadError || error }}
    </InlineNotice>
    <ul v-if="mappings?.length" class="m-0 mt-3 list-none p-0">
      <li
        v-for="mapping in mappings"
        :key="mapping.source"
        class="flex flex-wrap items-center gap-2.5 border-t border-[#2b3445] py-2.5"
      >
        <span class="min-w-0 flex-1 break-words"
          >{{ mapping.source }} → {{ mapping.replacement }}</span
        >
        <ActionButton
          size="compact"
          :aria-label="`Edit mapping for ${mapping.source}`"
          :disabled="saving"
          @click="edit(mapping)"
        >
          Edit
        </ActionButton>
        <ActionButton
          size="compact"
          :aria-label="`Remove mapping for ${mapping.source}`"
          :disabled="saving"
          @click="remove(mapping)"
        >
          Remove
        </ActionButton>
      </li>
    </ul>
  </PanelCard>
</template>
