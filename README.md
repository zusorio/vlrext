# VLREXT

Browser helpers for Valorant production workflows.

- Copy VLR match statistics as spreadsheet-ready data.
- Alphabetize Barracks agent, map, team, and player lists in Firefox before
  Angular receives their API responses, using explicit endpoint sort keys.
- Paste a three-column map-veto match box into the Barracks map editor, review
  the parsed teams/maps/sides, and fill the unsaved BO3, BO5, or BO5 Advantage
  form locally.

The Barracks importer never reads a workbook and never saves, publishes, or
previews a graphic. It only processes the copied cells that the user explicitly
asks it to read from the clipboard.
