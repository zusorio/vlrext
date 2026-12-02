import { CompanionClient, normalizeEndpoint } from "./client";
import {
  TEAM_NAME_MAPPINGS_KEY,
  type TeamNameMapping,
} from "../autofill/teamNameMappings";
import { nameKey } from "../matchSheet/grid";
import { availableMatches } from "./matches";
import {
  CONFIG_KEY,
  STATE_KEY,
  emptyConfig,
  emptyState,
  type CompanionCommand,
  type CompanionConfig,
  type CompanionReply,
  type CompanionState,
} from "./types";

export interface CompanionStorage {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}
const message = (error: unknown) =>
  error instanceof Error ? error.message : "Companion refresh failed.";

/** A single background owner serializes changes and refreshes across all tabs. */
export class CompanionService {
  private queue: Promise<unknown> = Promise.resolve();
  private refreshPending: Promise<CompanionReply> | null = null;
  constructor(
    private storage: CompanionStorage,
    private client = new CompanionClient(),
    private permitted: (endpoint: string) => Promise<boolean> = async () =>
      true,
    private now = Date.now,
  ) {}

  handle(command: CompanionCommand): Promise<CompanionReply> {
    if (!command || typeof command.type !== "string")
      return Promise.resolve({
        ok: false,
        error: "Invalid Companion command.",
      });
    if (command.type === "refresh" && this.refreshPending)
      return this.refreshPending;
    const job = this.queue
      .then(() => this.execute(command))
      .then<CompanionReply>(() => ({ ok: true }))
      .catch((error): CompanionReply => ({ ok: false, error: message(error) }));
    this.queue = job;
    if (command.type === "refresh") {
      this.refreshPending = job;
      void job.finally(() => {
        if (this.refreshPending === job) this.refreshPending = null;
      });
    }
    return job;
  }
  private async execute(command: CompanionCommand) {
    if (command.type === "team-name-mapping") {
      const source =
        typeof command.source === "string" ? command.source.trim() : "";
      const replacement =
        typeof command.replacement === "string"
          ? command.replacement.trim()
          : "";
      const key = nameKey(source);
      const replacementKey = nameKey(replacement);
      if (!key || (command.replacement !== null && !replacementKey))
        throw new Error("Enter a source and replacement team name.");
      if (replacementKey === "decider")
        throw new Error("DECIDER is reserved for the map veto.");

      const stored = await this.storage.get([TEAM_NAME_MAPPINGS_KEY]);
      const mappings =
        (stored[TEAM_NAME_MAPPINGS_KEY] as TeamNameMapping[] | undefined) ?? [];
      const updated = mappings.filter(
        (mapping) => nameKey(mapping.source) !== key,
      );
      if (replacement) updated.push({ source, replacement });
      await this.storage.set({ [TEAM_NAME_MAPPINGS_KEY]: updated });
      return;
    }

    const stored = await this.storage.get([CONFIG_KEY, STATE_KEY]);
    let config =
      (stored[CONFIG_KEY] as CompanionConfig | undefined) ?? emptyConfig();
    let state =
      (stored[STATE_KEY] as CompanionState | undefined) ??
      emptyState(config.endpoint);
    if (state.endpoint !== config.endpoint) state = emptyState(config.endpoint);
    let discover = true;
    switch (command.type) {
      case "disconnect":
        await this.storage.set({
          [CONFIG_KEY]: emptyConfig(),
          [STATE_KEY]: emptyState(),
        });
        return;
      case "endpoint": {
        const endpoint = normalizeEndpoint(command.endpoint);
        if (!(await this.permitted(endpoint)))
          throw new Error(
            "Allow access to this Companion address in extension settings first.",
          );
        if (endpoint !== config.endpoint) {
          config = { ...emptyConfig(), endpoint };
          state = emptyState(endpoint);
        }
        await this.storage.set({ [CONFIG_KEY]: config, [STATE_KEY]: state });
        break;
      }
      case "sheet":
        if (
          typeof command.key !== "string" ||
          typeof command.enabled !== "boolean" ||
          !state.sheets.some((sheet) => sheet.key === command.key)
        )
          throw new Error(
            "This sheet is no longer in the Companion list. Refresh the list first.",
          );
        config.enabledSheets = config.enabledSheets.filter(
          (key) => key !== command.key,
        );
        if (command.enabled) config.enabledSheets.push(command.key);
        else {
          delete state.caches[command.key];
          config.selectedMatches = config.selectedMatches.filter((key) => {
            try {
              return JSON.parse(key)[0] !== command.key;
            } catch {
              return false;
            }
          });
        }
        await this.storage.set({ [CONFIG_KEY]: config, [STATE_KEY]: state });
        if (!command.enabled) return;
        discover = false;
        break;
      case "match":
        if (
          typeof command.key !== "string" ||
          typeof command.selected !== "boolean"
        )
          throw new Error("Invalid match selection.");
        if (
          command.selected &&
          !availableMatches(config, state, this.now()).some(
            (match) => match.key === command.key && !match.ambiguous,
          )
        )
          throw new Error(
            "This match is unavailable or has duplicate identities. Refresh and select it again.",
          );
        config.selectedMatches = config.selectedMatches.filter(
          (key) => key !== command.key,
        );
        if (command.selected) config.selectedMatches.push(command.key);
        await this.storage.set({ [CONFIG_KEY]: config });
        return;
      case "refresh":
        break;
      default:
        throw new Error("Unknown Companion command.");
    }
    if (!config.endpoint) return;
    if (!(await this.permitted(config.endpoint))) {
      state.error =
        "Access to the Companion address was removed. Reconnect in extension settings.";
      state.refreshing = false;
      await this.storage.set({ [STATE_KEY]: state });
      throw new Error(state.error);
    }
    state.refreshing = true;
    await this.storage.set({ [STATE_KEY]: state });
    try {
      if (discover) {
        try {
          state.sheets = await this.client.discover(config.endpoint);
          state.discoveredAt = this.now();
          state.error = null;
          const available = new Set(state.sheets.map((sheet) => sheet.key));
          for (const key of Object.keys(state.caches))
            if (!available.has(key)) delete state.caches[key];
        } catch (error) {
          state.error = message(error);
        }
      }
      const enabled = state.sheets.filter((sheet) =>
        config.enabledSheets.includes(sheet.key),
      );
      // Bound concurrency rather than issuing every request at once.
      for (let index = 0; index < enabled.length; index += 3) {
        await Promise.all(
          enabled.slice(index, index + 3).map(async (sheet) => {
            try {
              state.caches[sheet.key] = {
                rows: await this.client.read(config.endpoint, sheet),
                fetchedAt: this.now(),
                error: null,
              };
            } catch (error) {
              state.caches[sheet.key] = {
                ...state.caches[sheet.key],
                fetchedAt: state.caches[sheet.key]?.fetchedAt ?? null,
                error: message(error),
              };
            }
          }),
        );
      }
    } finally {
      state.refreshing = false;
      await this.storage.set({ [STATE_KEY]: state });
    }
    if (state.error) throw new Error(state.error);
  }
}
