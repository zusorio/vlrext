export type MatchFormat = "BO3" | "BO5" | "BO5 Advantage";
export type Side = "ATK" | "DEF";

/** Coordinates are one-based in the supplied sheet or pasted rectangle. */
export interface SourceCell {
  row: number;
  column: number;
}

export interface Observation<T> {
  value: T | null;
  raw: string;
  source: SourceCell;
  block: "identity" | "veto" | "map" | "scores";
}

/** A conflict retains all evidence and deliberately has no selected value. */
export interface Field<T> {
  status: "missing" | "resolved" | "conflict";
  value: T | null;
  observations: Observation<T>[];
  /** A trusted source resolved disagreement; all original evidence is retained. */
  resolution?: { rule: "prefer-veto"; sources: SourceCell[] };
}

export interface Diagnostic {
  severity: "warning" | "error";
  code: string;
  message: string;
  sources: SourceCell[];
}

export interface TeamPair {
  left: Observation<string>;
  right: Observation<string>;
}

export interface IdentityBlock {
  matchup: TeamPair | null;
  highSeed: Observation<string> | null;
  lowSeed: Observation<string> | null;
  date: Observation<string> | null;
  time: Observation<string> | null;
  record: Observation<string> | null;
  seedSelection: {
    team: Observation<string>;
    role: Observation<"A" | "B">;
  } | null;
}

export interface VetoAction {
  kind: "ban" | "pick" | "side" | "decider";
  label: string;
  teamRole: "A" | "B" | null;
  mapNumber: number | null;
  /** Includes a correction inferred from an immediately preceding pick. */
  effectiveMapNumber: number | null;
  choice: Observation<string>;
  team: Observation<string>;
}

export interface VetoBlock {
  source: SourceCell;
  teams: TeamPair | null;
  actions: VetoAction[];
}

export interface PlayerSlot {
  slot: number;
  player: Observation<string>;
  agent: Observation<string>;
}

export interface MapTeamBlock {
  team: Observation<string>;
  side: Observation<Side>;
  players: PlayerSlot[];
  coach: Observation<string> | null;
  timeouts: { number: number; round: Observation<string> }[];
  techPause: Observation<string> | null;
  pauseReason: Observation<string> | null;
  impactedPlayer: Observation<string> | null;
}

export interface MapBlock {
  source: SourceCell;
  number: number;
  map: Observation<string>;
  server: Observation<string> | null;
  teams: [MapTeamBlock, MapTeamBlock];
  scores: [Observation<number>, Observation<number>] | null;
  winnerText: Observation<string> | null;
}

export interface ScoreRow {
  mapNumber: number;
  scores: [Observation<number>, Observation<number>];
}

export interface ScoreBlock {
  source: SourceCell;
  teams: TeamPair | null;
  maps: ScoreRow[];
  series: Observation<[number, number]> | null;
  winnerText: Observation<string> | null;
}

export interface MatchBlocks {
  identity: IdentityBlock;
  vetoes: VetoBlock[];
  maps: MapBlock[];
  scores: ScoreBlock[];
}

export interface ResolvedTeamScore {
  team: string;
  score: Field<number>;
}

export interface ResolvedMap {
  number: number;
  map: Field<string>;
  selectedBy: Field<string>;
  defense: Field<string>;
  server: Field<string>;
  scores: ResolvedTeamScore[];
}

export interface ResolvedMapPanel {
  block: MapBlock;
  /** Null means the panel cannot safely be assigned to a match map. */
  number: number | null;
  assignment: "label" | "veto-map-name" | "panel-order" | "ambiguous";
}

export interface ParsedMatch {
  /** Identifies a source block, not a global match ID. Duplicate headings stay separate. */
  id: string;
  stage: string | null;
  matchNumber: number | null;
  startRow: number;
  endRow: number;
  blocks: MatchBlocks;
  teamA: Field<string>;
  teamB: Field<string>;
  format: MatchFormat | null;
  maps: ResolvedMap[];
  mapPanels: ResolvedMapPanel[];
  seriesScores: ResolvedTeamScore[];
  diagnostics: Diagnostic[];
}

export interface ParsedSheet {
  matches: ParsedMatch[];
  diagnostics: Diagnostic[];
}

export interface MapVeto {
  format: MatchFormat;
  team1: string;
  team2: string;
  team1Bans: string[];
  team2Bans: string[];
  maps: {
    map: string;
    selectedBy: string;
    defense: string;
    /** Team 1 then Team 2; null unless both scores resolve unambiguously. */
    score: [number, number] | null;
    /** Null unless a complete, resolved score has one clear winner. */
    winner: string | null;
  }[];
}

export type MapVetoResult =
  | { ok: true; value: MapVeto; warnings: string[] }
  | { ok: false; errors: string[] };
