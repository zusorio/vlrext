<script setup lang="ts">
import MatchSheetDetails from "./MatchSheetDetails.vue";
import CompanionMatchPicker from "./CompanionMatchPicker.vue";
import { parseClipboardMatches } from "@/utils/matchSheet";
import {
  fillBarracksMapVeto,
  parseBarracksMapVeto,
} from "@/utils/barracksMapVeto";

const clipboardText = ref("");
const collapsed = ref(true);
const busyAction = ref<"read" | "fill" | null>(null);
const status = ref("");
const statusType = ref<"neutral" | "success" | "error">("neutral");
const parseResult = computed(() => parseBarracksMapVeto(clipboardText.value));
const parsedMatches = computed(() => {
  try {
    return parseClipboardMatches(clipboardText.value).matches;
  } catch {
    return [];
  }
});

async function readClipboard(fillForm: boolean) {
  if (busyAction.value) return;
  busyAction.value = fillForm ? "fill" : "read";
  status.value = "Reading clipboard…";
  statusType.value = "neutral";

  try {
    const text = await navigator.clipboard.readText();
    clipboardText.value = text;
    const parsed = parseBarracksMapVeto(text);

    if (!parsed.ok) {
      status.value = "Clipboard does not contain a valid map-veto box.";
      statusType.value = "error";
      collapsed.value = false;
      return;
    }

    if (!fillForm) {
      status.value = `${parsed.value.format} clipboard data is ready.`;
      statusType.value = "success";
      return;
    }

    status.value = "Filling Barracks…";
    await fillBarracksMapVeto(parsed.value);
    status.value = "Form filled. Review it, then save manually when ready.";
    statusType.value = "success";
  } catch (error) {
    status.value =
      error instanceof Error
        ? error.message
        : "Could not read the clipboard or fill Barracks.";
    statusType.value = "error";
    collapsed.value = false;
  } finally {
    busyAction.value = null;
  }
}
</script>

<template>
  <aside
    class="my-[18px] box-border w-full rounded-[10px] border border-[#2b3445] bg-[#101722] text-[13px] leading-[1.4] text-[#eef2f7] shadow-[0_10px_28px_rgb(0_0_0_/_28%)] [font-family:Inter,ui-sans-serif,system-ui,sans-serif]"
    aria-label="VLREXT map veto importer"
  >
    <header
      class="flex items-center justify-between gap-[14px] px-3 py-2.5 max-[760px]:flex-col max-[760px]:items-start"
    >
      <div class="flex items-baseline gap-[7px] whitespace-nowrap">
        <strong class="tracking-[0.06em] text-[#ff4655]">VLREXT</strong>
        <span class="text-[#aeb8c6]">Map veto</span>
      </div>

      <div
        class="flex items-center gap-[7px] max-[760px]:w-full max-[760px]:flex-wrap"
      >
        <button
          class="cursor-pointer whitespace-nowrap rounded-[7px] bg-[#273244] px-2.5 py-[7px] font-[650] text-[#e5eaf0] enabled:hover:bg-[#344258] disabled:cursor-not-allowed disabled:opacity-45 max-[760px]:flex-1"
          type="button"
          :disabled="Boolean(busyAction)"
          @click="readClipboard(false)"
        >
          {{ busyAction === "read" ? "Reading…" : "Read clipboard" }}
        </button>
        <button
          class="cursor-pointer whitespace-nowrap rounded-[7px] bg-[#ff4655] px-2.5 py-[7px] font-[650] text-white enabled:hover:bg-[#ff5b68] disabled:cursor-not-allowed disabled:opacity-45 max-[760px]:flex-1"
          type="button"
          :disabled="Boolean(busyAction)"
          @click="readClipboard(true)"
        >
          {{ busyAction === "fill" ? "Filling…" : "Read & fill" }}
        </button>
        <button
          class="min-w-[58px] cursor-pointer whitespace-nowrap rounded-[7px] bg-[#273244] px-2.5 py-[7px] font-[650] text-[#e5eaf0] hover:bg-[#344258] max-[760px]:flex-1"
          type="button"
          :aria-expanded="!collapsed"
          @click="collapsed = !collapsed"
        >
          {{ collapsed ? "Details" : "Hide" }}
        </button>
      </div>
    </header>

    <CompanionMatchPicker />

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

    <div v-if="!collapsed" class="border-t border-[#2b3445] p-3">
      <template v-if="clipboardText && parseResult.ok">
        <section
          class="relative rounded-lg border border-[#2b3445] bg-[#151e2b]"
        >
          <div
            class="absolute top-2 right-[9px] rounded-full bg-[#273244] px-[7px] py-0.5 text-[10px] font-bold text-[#cbd5e1]"
          >
            {{ parseResult.value.format }}
          </div>
          <div
            class="grid grid-cols-[1fr_auto_1fr] gap-2 px-2.5 pt-[30px] pb-2.5 text-center"
          >
            <strong class="text-right">
              Team A · {{ parseResult.value.team1 }}
            </strong>
            <span class="text-[#8792a2]">vs</span>
            <strong class="text-left">
              Team B · {{ parseResult.value.team2 }}
            </strong>
          </div>
          <div
            class="grid grid-cols-[auto_1fr] gap-x-2.5 gap-y-1 border-t border-[#2b3445] px-2.5 py-2 text-[#b8c0cc]"
          >
            <template v-if="parseResult.value.team1Bans.length">
              <span>{{ parseResult.value.team1 }} bans</span>
              <b class="font-semibold text-[#eef2f7]">
                {{ parseResult.value.team1Bans.join(", ") }}
              </b>
            </template>
            <template v-if="parseResult.value.team2Bans.length">
              <span>{{ parseResult.value.team2 }} bans</span>
              <b class="font-semibold text-[#eef2f7]">
                {{ parseResult.value.team2Bans.join(", ") }}
              </b>
            </template>
          </div>
          <ol
            class="m-0 list-none divide-y divide-[#2b3445] border-t border-[#2b3445] p-0"
          >
            <li
              v-for="(map, index) in parseResult.value.maps"
              :key="index"
              class="m-0 flex flex-col gap-0.5 px-2.5 py-2"
            >
              <b>Map {{ index + 1 }} · {{ map.map }}</b>
              <span class="text-[12px] text-[#9eabbc]">
                Selected by {{ map.selectedBy }} · Defense {{ map.defense }}
              </span>
            </li>
          </ol>
        </section>

        <ul
          v-if="parseResult.warnings.length"
          class="mt-2.5 list-disc rounded-lg bg-[#392d13] py-[9px] pr-2.5 pl-7 text-[#ffe09a]"
        >
          <li v-for="warning in parseResult.warnings" :key="warning">
            {{ warning }}
          </li>
        </ul>
      </template>

      <ul
        v-else-if="clipboardText && !parseResult.ok"
        class="m-0 list-disc rounded-lg bg-[#3a1419] py-[9px] pr-2.5 pl-7 text-[#ffb5bc]"
      >
        <li v-for="error in parseResult.errors" :key="error">{{ error }}</li>
      </ul>

      <p v-else class="m-0 text-center text-[#aeb8c6]">
        Copy one complete three-column map-veto box, then choose an action
        above.
      </p>
      <template v-for="match in parsedMatches" :key="match.id">
        <MatchSheetDetails
          v-if="
            match.blocks.maps.length ||
            match.blocks.scores.length ||
            match.blocks.identity.date?.value ||
            match.diagnostics.length
          "
          :match="match"
        />
      </template>
    </div>
  </aside>
</template>

<style>
:host {
  display: block;
  width: 100%;
}
</style>
