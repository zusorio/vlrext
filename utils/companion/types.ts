import type { ParsedMatch } from "../matchSheet/types";

export const CONFIG_KEY = "companionConfig";
export const STATE_KEY = "companionState";
export const DEFAULT_ENDPOINT = "http://127.0.0.1:8000/instance/Google_Sheets";
export const REFRESH_INTERVAL_MS = 1_000;
export const BACKGROUND_REFRESH_MINUTES = 1;
export const STALE_AFTER_MS = 5_000;

export interface CompanionConfig {
  endpoint: string;
  enabledSheets: string[];
  selectedMatches: string[];
}
export interface CompanionSheet {
  key: string;
  workbookId: string;
  workbookTitle: string;
  name: string;
}
export interface SheetCache {
  rows?: Record<string, string | number | boolean | null>[];
  fetchedAt: number | null;
  error: string | null;
}
export interface CompanionState {
  endpoint: string;
  sheets: CompanionSheet[];
  caches: Record<string, SheetCache>;
  discoveredAt: number | null;
  error: string | null;
  refreshing: boolean;
}
export interface CompanionMatch {
  key: string;
  sheet: CompanionSheet;
  match: ParsedMatch;
  label: string;
  ambiguous: boolean;
  stale: boolean;
}
export type CompanionCommand =
  | { type: "refresh" }
  | { type: "endpoint"; endpoint: string }
  | { type: "sheet"; key: string; enabled: boolean }
  | { type: "match"; key: string; selected: boolean }
  | { type: "team-name-mapping"; source: string; replacement: string | null }
  | { type: "disconnect" };
export type CompanionReply = { ok: true } | { ok: false; error: string };
export const emptyConfig = (): CompanionConfig => ({
  endpoint: "",
  enabledSheets: [],
  selectedMatches: [],
});
export const emptyState = (endpoint = ""): CompanionState => ({
  endpoint,
  sheets: [],
  caches: {},
  discoveredAt: null,
  error: null,
  refreshing: false,
});
