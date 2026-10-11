# Match sheet parser

The parser separates reading a spreadsheet from interpreting a match. It is pure
TypeScript and has no browser, Google, Companion, or Barracks dependencies. The
clipboard importer and [Companion integration](companion.md) both delegate to
this parser. Companion passes the JSON response from each enabled sheet endpoint
to the same parser.

## Public API

```ts
import {
  parseClipboardMatches,
  parseCompanionMatches,
  toMapVeto,
} from "@/utils/matchSheet";

const pasted = parseClipboardMatches(clipboardText);
const companion = parseCompanionMatches(sheetJson);

// Select a particular source block before requesting a form-ready veto.
const result = toMapVeto(companion.matches[0]);
if (result.ok) {
  // A destination adapter can apply result.value to its explicit form root.
}
```

`parseMatchGrid` also accepts a two-dimensional array of strings. Input adapters
preserve blank cells and rows. Clipboard TSV supports quoted tabs, newlines, and
escaped quotes. Companion JSON uses objects keyed by spreadsheet column letters,
including columns beyond Z. Invalid payload shapes and malformed quoted input
throw an error. The clipboard form compatibility API converts those errors into
its usual `{ ok: false, errors }` result.

## Read the sub-blocks first

Each match exposes the following independently parsed evidence under `blocks`:

- `identity`: matchup order, high/low seeds, seed Team A/B selection, date,
  time text, and Swiss record.
- `vetoes`: Team A/B assignment and ordered bans, map picks, side choices, and
  decider. Original labels and map numbers are retained.
- `maps`: each labeled map panel, with its map, server, named teams, starting
  sides, five player/agent slots, coaches, scores, winner text, timeouts, and
  tech-pause reason/impacted-player notes.
- `scores`: named score-column order, per-map score pairs, final series score,
  and winner text. The score table may appear in different columns for BO5.

An observation carries its parsed `value`, original trimmed `raw` cell text,
block type, and one-based source row/column. Coordinates refer to the supplied
sheet or clipboard rectangle; a cropped paste cannot reconstruct its original
workbook coordinates. Blank cells and known template placeholders such as TBD,
Player 1, Agents, and TEAM X WIN have `value: null` while retaining `raw`.

Numbered headings, stage headings, and unnumbered Map Vetoes headers establish
match boundaries. Duplicate stage/match headings remain separate and receive a
diagnostic. `id` identifies a source row, not a persistent/global match ID; it
must not be used to preserve a live selection across row insertions.

## Reconciliation and source priority

The reconciliation pass combines facts that agree by normalized named
teams. It does not assume the matchup, veto, score summary, and map panels all
share the same team order. Populated scores with missing or unrelated team
headers stay in their sub-block and receive a diagnostic instead of being
assigned to the matchup's left/right teams.

Normalized map fields and team-specific scores expose `status` as `resolved`,
`missing`, or `conflict`, plus all contributing observations. A conflicting field
has no chosen `value`. When a populated, internally consistent veto disagrees
with a map panel's name or defense, the veto wins. The resolved field retains
every observation, records `resolution.rule: "prefer-veto"` with its source
coordinates, and emits a `veto-preferred` warning. Missing veto values never
override useful panel data, and disagreement inside the veto remains a conflict.
Zero is a score; a blank is unknown. Partial matches are
still returned even when their veto cannot be filled.

`mapPanels` binds each original panel to an effective `number` before merging any
of its fields. A unique matching veto map name takes priority over its printed
number. A blank third panel in the complete standard `[1, 2, 2]` BO3 layout or
`[1, 2, 2, 4, 5]` BO5 layout is treated as Map 3. Each correction emits a
`map-number-corrected` warning; the raw number under `blocks.maps` never changes.
Scores, servers, rosters, and notes follow the same panel assignment. Consumers
should use `mapPanels`, rather than grouping raw panels by their printed number.

Partial layouts, repeated veto names, or colliding assignments do not establish a
unique correction. Colliding panels have `number: null` and
`assignment: "ambiguous"`; their original data remains available without merging
it into another map. Duplicate match headings also remain separate.

There is a compatibility rule for an existing veto typo:
a side row immediately below a pick with a different map number uses that pick's
number as `effectiveMapNumber`, preserves the original `mapNumber`, and warns.

This is a foundation for further reconciliation. It does not infer series
winners from intermediate scores, interpret winner abbreviations as aliases,
infer forfeits or map advantages from scores, or pick a preferred
score copy when sources disagree. Scores reconcile by named teams after panel
assignment, and genuine score conflicts remain unresolved. Dates and times retain the source's text and timezone
labels rather than inventing conversions.

## Barracks adapter

`toMapVeto` requires exactly one complete veto with distinct known teams, valid
team membership, a supported ban pattern, and one pick/decider and side choice
per map. It supports BO3, BO5, and BO5 Advantage. Team 1/2 follows the veto's
Team A/B assignment. An ATK choice selects the other team as Defense.
When both team scores for a map resolve without conflict, the Barracks adapter
also fills that map's score in Team 1-Team 2 order and selects the higher-scoring
team as its winner. Missing, tied, partial, or conflicting scores leave the
destination score and winner unchanged.

Contradictory or incomplete veto data prevents filling. Stale matchup headers,
invalid secondary sides, and corrected map panels warn without blocking a complete
veto. The seed's Team A/B selection must still agree with the veto assignment.
Score conflicts and unassigned panels remain reviewable without blocking an
otherwise consistent veto. Duplicate map choices keep the existing warning behavior.
`parseClipboardMapVeto` rejects multi-match pastes rather than selecting the
first match. Autofill targets under `utils/autofill` own preparation and form
application; both Companion and clipboard fallback pass them a `ParsedMatch`.

## Validation

`pnpm test` runs anonymized parser and Companion fixtures with Vitest. The tests
use local mocked clients and storage; they do not fetch Google or Companion,
require a browser, or store production sheet data in the repository.

The initial live validation found 64 match blocks, 196 map panels, and 64 score
tables. All 60 complete three-column vetoes matched the previous parser's output.
The other four vetoes were incomplete, including an unnumbered template block.
Validation of the current full snapshot resolves all 45 repeated panel labels
and makes all 60 complete vetoes form-ready. Two team-specific score fields
(one contradictory score pair) remain conflicts, and four vetoes remain incomplete.
