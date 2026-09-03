<script setup lang="ts">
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
  <aside class="barracks-importer" aria-label="VLREXT map veto importer">
    <header>
      <div class="brand">
        <strong>VLREXT</strong>
        <span>Map veto</span>
      </div>

      <div class="actions">
        <button
          class="secondary"
          type="button"
          :disabled="Boolean(busyAction)"
          @click="readClipboard(false)"
        >
          {{ busyAction === "read" ? "Reading…" : "Read clipboard" }}
        </button>
        <button
          class="primary"
          type="button"
          :disabled="Boolean(busyAction)"
          @click="readClipboard(true)"
        >
          {{ busyAction === "fill" ? "Filling…" : "Read & fill" }}
        </button>
        <button
          class="details-button"
          type="button"
          :aria-expanded="!collapsed"
          @click="collapsed = !collapsed"
        >
          {{ collapsed ? "Details" : "Hide" }}
        </button>
      </div>
    </header>

    <p v-if="status" class="compact-status" :class="statusType">
      {{ status }}
    </p>

    <div v-if="!collapsed" class="panel-body">
      <template v-if="clipboardText && parseResult.ok">
        <section class="preview">
          <div class="format-badge">{{ parseResult.value.format }}</div>
          <div class="matchup">
            <strong>Team A · {{ parseResult.value.team1 }}</strong>
            <span>vs</span>
            <strong>Team B · {{ parseResult.value.team2 }}</strong>
          </div>
          <div class="ban-grid">
            <template v-if="parseResult.value.team1Bans.length">
              <span>{{ parseResult.value.team1 }} bans</span>
              <b>{{ parseResult.value.team1Bans.join(", ") }}</b>
            </template>
            <template v-if="parseResult.value.team2Bans.length">
              <span>{{ parseResult.value.team2 }} bans</span>
              <b>{{ parseResult.value.team2Bans.join(", ") }}</b>
            </template>
          </div>
          <ol>
            <li v-for="(map, index) in parseResult.value.maps" :key="index">
              <b>Map {{ index + 1 }} · {{ map.map }}</b>
              <span>
                Selected by {{ map.selectedBy }} · Defense {{ map.defense }}
              </span>
            </li>
          </ol>
        </section>

        <ul v-if="parseResult.warnings.length" class="messages warning">
          <li v-for="warning in parseResult.warnings" :key="warning">
            {{ warning }}
          </li>
        </ul>
      </template>

      <ul v-else-if="clipboardText && !parseResult.ok" class="messages error">
        <li v-for="error in parseResult.errors" :key="error">{{ error }}</li>
      </ul>

      <p v-else class="empty-state">
        Copy one complete three-column match box, then choose an action above.
      </p>

      <p class="safety-note">Never saves, publishes, or opens the preview.</p>
    </div>
  </aside>
</template>

<style>
:host {
  display: block;
  width: 100%;
}
</style>

<style scoped>
.barracks-importer {
  box-sizing: border-box;
  width: 100%;
  margin: 18px 0;
  border: 1px solid #2b3445;
  border-radius: 10px;
  background: #101722;
  color: #eef2f7;
  box-shadow: 0 10px 28px rgb(0 0 0 / 28%);
  font-family: Inter, ui-sans-serif, system-ui, sans-serif;
  font-size: 13px;
  line-height: 1.4;
}

header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 10px 12px;
}

.brand {
  display: flex;
  align-items: baseline;
  gap: 7px;
  white-space: nowrap;
}

.brand strong {
  color: #ff4655;
  letter-spacing: 0.06em;
}

.brand span,
.empty-state,
.safety-note {
  color: #aeb8c6;
}

.actions {
  display: flex;
  align-items: center;
  gap: 7px;
}

button {
  border: 0;
  border-radius: 7px;
  cursor: pointer;
  padding: 7px 10px;
  font: inherit;
  font-weight: 650;
  white-space: nowrap;
}

button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.primary {
  background: #ff4655;
  color: #fff;
}

.primary:hover:not(:disabled) {
  background: #ff5b68;
}

.secondary,
.details-button {
  background: #273244;
  color: #e5eaf0;
}

.secondary:hover:not(:disabled),
.details-button:hover {
  background: #344258;
}

.details-button {
  min-width: 58px;
}

.compact-status {
  margin: 0;
  border-top: 1px solid #2b3445;
  padding: 7px 12px;
  color: #b8c0cc;
  font-size: 12px;
}

.compact-status.success {
  color: #8ee6b4;
}

.compact-status.error {
  color: #ffadb5;
}

.panel-body {
  border-top: 1px solid #2b3445;
  padding: 12px;
}

.preview {
  position: relative;
  border: 1px solid #2b3445;
  border-radius: 8px;
  background: #151e2b;
}

.format-badge {
  position: absolute;
  top: 8px;
  right: 9px;
  border-radius: 999px;
  background: #273244;
  color: #cbd5e1;
  padding: 2px 7px;
  font-size: 10px;
  font-weight: 700;
}

.matchup {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  gap: 8px;
  padding: 30px 10px 10px;
  text-align: center;
}

.matchup strong:first-child {
  text-align: right;
}

.matchup strong:last-child {
  text-align: left;
}

.matchup span {
  color: #8792a2;
}

.ban-grid {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 4px 10px;
  padding: 8px 10px;
  border-top: 1px solid #2b3445;
  color: #b8c0cc;
}

.ban-grid b {
  color: #eef2f7;
  font-weight: 600;
}

ol {
  margin: 0;
  padding: 0;
  border-top: 1px solid #2b3445;
  list-style: none;
}

li {
  margin: 0;
}

ol li {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
}

ol li + li {
  border-top: 1px solid #2b3445;
}

ol span {
  color: #9eabbc;
  font-size: 12px;
}

.messages {
  margin: 0;
  border-radius: 8px;
  padding: 9px 10px 9px 28px;
}

.messages.error {
  background: #3a1419;
  color: #ffb5bc;
}

.messages.warning {
  margin-top: 10px;
  background: #392d13;
  color: #ffe09a;
}

.empty-state {
  margin: 0;
  text-align: center;
}

.safety-note {
  margin: 9px 0 0;
  text-align: center;
  font-size: 11px;
}

@media (max-width: 760px) {
  header {
    align-items: flex-start;
    flex-direction: column;
  }

  .actions {
    width: 100%;
    flex-wrap: wrap;
  }

  .actions button {
    flex: 1;
  }
}
</style>
