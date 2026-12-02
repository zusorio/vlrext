# Companion Google Sheets

Open VLREXT's extension icon, the browser's extension options, or **Settings**
under Companion matches in the Barracks map editor.

1. Enter the Google Sheets instance URL, such as
   `http://127.0.0.1:8000/instance/Google_Sheets`. A copied `/spreadsheets` or
   `/spreadsheet?...` URL is also accepted. For another computer, use its address.
2. Click **Connect** and grant the browser access to that Companion host. The
   workbook index lists all exposed tabs; each starts disabled.
3. Enable the sheets to fetch. Each row shows its workbook, parsed match count,
   stale status, and any error.
4. Search the matches and check those relevant to your workflow. **Preview** shows
   the parsed scores, map data, rosters, and reconciliation diagnostics.
5. In a supported Barracks form, choose one of those relevant matches and click
   its fill action. Review and save the resulting form manually. Clipboard import
   remains available through secondary icon actions when Companion cannot be used.

In **Team name mappings**, enter the name used in the sheet or clipboard and
the corresponding Barracks league team name, then click **Save mapping**.
The map veto and schedule forms use the saved names when autofilling. Mappings
are available even when Companion is disconnected.

Enabled sheets and the sheet index refresh every second while Companion Settings
or the Barracks match picker is open. A background browser alarm refreshes once a
minute when those views are closed; browser suspension can delay that fallback.
Companion may itself serve cached sheet data. This integration does not
authenticate with Google directly.

Selections persist in local extension storage. They use sheet, stage, match
number, team names, and scheduling information rather than row numbers. Repeated
headings with distinct panel layouts are disambiguated using that layout. Copies
with identical identities and layouts remain visible but cannot be selected
unambiguously. If identifying details change, or a selected match disappears,
it becomes unavailable and needs review rather than selecting a different match.

Disabling a sheet clears its cached data and match selections. Changing the
endpoint or disconnecting clears the connection's active sheets and selections.
Reconnect to the same endpoint to rediscover tabs while preserving selections.

Failed fetches retain the last successful rows, show the error, and mark their
matches stale. Data also becomes stale after five seconds without a successful
fetch. Stale data, or a match missing fields required by the current form, cannot
fill Barracks. Scores with genuine conflicts remain visible; reconciliation
follows the shared parser's veto priority.

## Implementation

`utils/companion/client.ts` validates discovery/row responses and rebuilds sheet
requests against the configured endpoint. It ignores advertised link hosts,
which may be localhost even when connecting to a remote Companion. Requests use
GET, omit cookies, reject redirects, and time out after 15 seconds.

`CompanionService` owns a serialized queue in the background page/service worker.
All extension pages and content scripts send commands to that owner; it coalesces
overlapping refresh requests and fetches at most three sheets concurrently. The
browser adapter registers message handlers, the background fallback alarm, and
the action that opens Settings. Optional HTTP/HTTPS host access is requested for
the chosen host when connecting, rather than granted for every host at install
time.

`companionConfig` stores endpoint, enabled sheet keys, and selected match keys.
`companionState` stores the sheet index and last successful column-keyed snapshots
with timestamps/errors. The UI parses snapshots with the same match parser used
by clipboard imports and subscribes to storage changes across tabs.

Autofill is destination-driven. Each adapter receives the complete `ParsedMatch`,
declares which fields its form requires, and scopes DOM changes to the detected
form root. Adding another form does not require changes to Companion storage,
refresh, match selection, or clipboard parsing. See `utils/autofill/README.md`.

`pnpm test` covers response validation, request timeouts, enable/disable behavior,
multiple selections, row insertion, duplicate identities/layouts, stale snapshots,
permission loss, disappearing sheets, and concurrent refresh/endpoint changes.
