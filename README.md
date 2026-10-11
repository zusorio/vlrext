# VLREXT

Browser helpers for Valorant production workflows.

- Copy VLR match statistics as spreadsheet-ready data.
- Alphabetize Barracks agent, map, team, and player lists in Firefox before
  Angular receives their API responses, using explicit endpoint sort keys.
- Select Companion matches and fill supported Barracks forms from one canonical
  match model. Destination-specific adapters keep each form's DOM and validation
  isolated so more forms can be added without changing Companion or the parser.
- Paste a complete match box to inspect its map scores, series result,
  starting sides, rosters, servers, timeouts, and tech-pause notes. Missing
  values and conflicting scores remain visible. Reconciliation prefers veto
  names/sides and corrects repeated map labels while retaining the original data.
- Connect a Companion Google Sheets instance, enable individual tabs, and select
  relevant matches for the Barracks match picker. Active sheets refresh every
  second while Companion is open.

The Barracks importer uses Companion as its primary source. Clipboard input remains
available through secondary icon actions. It never saves, publishes, or previews
a graphic. Companion JSON and pasted cells share the same [match parser](docs/match-sheet-parser.md). Open the extension
icon or Barracks' Companion Settings to configure the endpoint and active sheets.
See [Companion setup](docs/companion.md). Match selection and refresh update the
available data; filling any form remains an explicit action. See
[`utils/autofill/README.md`](utils/autofill/README.md) for the form-adapter contract.

Run `pnpm test` for the parser regression tests and `pnpm compile` for type checks.
