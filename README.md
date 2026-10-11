# VLREXT

Browser helpers for Valorant production workflows.

- Copy VLR match statistics as spreadsheet-ready data.
- Alphabetize Barracks agent, map, team, and player lists in Firefox before
  Angular receives their API responses, using explicit endpoint sort keys.
- Paste a three-column map-veto match box into the Barracks map editor, review
  the parsed teams/maps/sides, and fill the unsaved BO3, BO5, or BO5 Advantage
  form locally.
- Paste a complete match box to inspect its map scores, series result,
  starting sides, rosters, servers, timeouts, and tech-pause notes. Missing
  values and conflicting scores remain visible. Reconciliation prefers veto
  names/sides and corrects repeated map labels while retaining the original data.
- Connect a Companion Google Sheets instance, enable individual tabs, and select
  relevant matches for the Barracks match picker. Active sheets refresh every
  second while Companion is open.

The Barracks importer reads the clipboard on request and fills only the map-veto
form. It never saves, publishes, or previews a graphic. Companion JSON and pasted
cells share the same [match parser](docs/match-sheet-parser.md). Open the extension
icon or Barracks' Companion Settings to configure the endpoint and active sheets.
See [Companion setup](docs/companion.md). Match selection and refresh update the
available data; filling the form remains an explicit action.

Run `pnpm test` for the parser regression tests and `pnpm compile` for type checks.
