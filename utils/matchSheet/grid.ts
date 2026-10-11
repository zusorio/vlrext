export type Grid = string[][];

export const normalize = (value: string) =>
  value.trim().replace(/\s+/g, " ").toLocaleLowerCase();

export const nameKey = (value: string) =>
  normalize(value).replace(/[^\p{L}\p{N}]+/gu, "");

export const cell = (grid: Grid, row: number, column: number) =>
  grid[row]?.[column]?.trim() ?? "";

export function knownText(value: string): string | null {
  const text = value.trim();
  if (
    !text ||
    /^(?:tbd|tba|n\/?a|team\s*[xy](?:\s+win)?|player\s*\d+|agents?|coach)$/i.test(
      text,
    )
  )
    return null;
  return text;
}

/** Google Sheets clipboard TSV may quote cells containing tabs or newlines. */
export function gridFromClipboard(text: string): Grid {
  if (!text.trim()) return [];
  const rows: Grid = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  const input = text.replace(/\r\n?/g, "\n");
  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    if (character === '"') {
      if (quoted && input[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (quoted) {
        quoted = false;
      } else if (!value) {
        quoted = true;
      } else {
        value += character;
      }
    } else if (!quoted && (character === "\t" || character === "\n")) {
      row.push(value.trim());
      value = "";
      if (character === "\n") {
        rows.push(row);
        row = [];
      }
    } else {
      value += character;
    }
  }
  if (quoted)
    throw new Error("The pasted sheet contains an unterminated quoted cell.");
  row.push(value.trim());
  rows.push(row);
  return rows;
}

/** Preserve omitted cells/rows and columns beyond Z in Companion's JSON. */
export function gridFromCompanion(payload: unknown): Grid {
  if (!Array.isArray(payload))
    throw new Error("Companion must return an array of sheet rows.");
  let width = 0;
  const rows = payload.map((row: unknown, index) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      throw new Error(
        `Companion row ${index + 1} must be a column-keyed object.`,
      );
    }
    const values: string[] = [];
    for (const [key, value] of Object.entries(row)) {
      if (!/^[A-Z]+$/.test(key))
        throw new Error(`Invalid Companion column “${key}”.`);
      if (
        value !== null &&
        !["string", "number", "boolean"].includes(typeof value)
      ) {
        throw new Error(`Invalid value in Companion cell ${key}${index + 1}.`);
      }
      const column =
        [...key].reduce(
          (total, letter) => total * 26 + letter.charCodeAt(0) - 64,
          0,
        ) - 1;
      // A Google Sheet has at most 18,278 columns. Avoid unbounded sparse input.
      if (column >= 18278)
        throw new Error(`Companion column “${key}” is out of range.`);
      values[column] = value === null ? "" : String(value).trim();
      width = Math.max(width, column + 1);
    }
    return values;
  });
  return rows.map((row) =>
    Array.from({ length: width }, (_, column) => row[column] ?? ""),
  );
}
