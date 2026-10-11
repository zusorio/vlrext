import { gridFromCompanion } from "../matchSheet/grid.js";
import type { CompanionSheet, SheetCache } from "./types.js";

/** Accept the instance base or a copied discovery URL. */
export function normalizeEndpoint(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new Error("Enter a valid Companion HTTP or HTTPS instance URL.");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw new Error(
      "Use an HTTP or HTTPS Companion URL without embedded credentials.",
    );
  url.pathname = url.pathname
    .replace(/\/+$/, "")
    .replace(/\/(?:spreadsheets|spreadsheet)$/, "");
  url.search = "";
  url.hash = "";
  return url.href.replace(/\/$/, "");
}

/** Host patterns have no port; requests themselves retain the configured port. */
export function endpointPermission(endpoint: string) {
  const url = new URL(normalizeEndpoint(endpoint));
  return `${url.protocol}//${url.hostname}/*`;
}

export function sheetUrl(endpoint: string, sheet: CompanionSheet) {
  const url = new URL(`${normalizeEndpoint(endpoint)}/spreadsheet`);
  url.searchParams.set("id", sheet.workbookId);
  url.searchParams.set("format", "json");
  url.searchParams.set("sheet", sheet.name);
  return url.href;
}

export function discoverSheets(
  payload: unknown,
  endpoint: string,
): CompanionSheet[] {
  if (!Array.isArray(payload))
    throw new Error("Companion's sheet list must be an array of workbooks.");
  const sheets = new Map<string, CompanionSheet>();
  for (const workbook of payload) {
    if (
      !workbook ||
      typeof workbook.id !== "string" ||
      !workbook.id ||
      typeof workbook.title !== "string" ||
      !Array.isArray(workbook.json)
    )
      throw new Error(
        "Companion returned an invalid workbook in its sheet list.",
      );
    for (const link of workbook.json) {
      if (typeof link !== "string")
        throw new Error("Companion returned an invalid sheet link.");
      let url: URL;
      try {
        url = new URL(link, `${endpoint}/`);
      } catch {
        throw new Error("Companion returned an invalid sheet URL.");
      }
      const name = url.searchParams.get("sheet");
      if (
        !name ||
        url.searchParams.get("id") !== workbook.id ||
        url.searchParams.get("format") !== "json"
      )
        throw new Error(
          "Companion returned a sheet link without a matching workbook, sheet name, or JSON format.",
        );
      const key = JSON.stringify([workbook.id, name]);
      sheets.set(key, {
        key,
        workbookId: workbook.id,
        workbookTitle: workbook.title,
        name,
      });
    }
  }
  // Advertised link hosts may be localhost on a remote Companion. Never follow
  // them: rebuild requests against the user's configured instance instead.
  return [...sheets.values()];
}

export class CompanionClient {
  constructor(
    private fetcher: typeof fetch = (input, init) =>
      globalThis.fetch(input, init),
    private timeoutMs = 15_000,
  ) {}
  private async json(url: string): Promise<unknown> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetcher(url, {
        signal: controller.signal,
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
      });
      if (!response.ok)
        throw new Error(`Companion returned HTTP ${response.status}.`);
      try {
        return await response.json();
      } catch {
        throw new Error("Companion returned invalid JSON.");
      }
    } catch (error) {
      if (controller.signal.aborted)
        throw new Error("Companion request timed out.");
      if (error instanceof TypeError)
        throw new Error(
          "Could not reach Companion. Check its address and API access.",
        );
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
  async discover(endpoint: string) {
    return discoverSheets(
      await this.json(`${normalizeEndpoint(endpoint)}/spreadsheets`),
      endpoint,
    );
  }
  async read(
    endpoint: string,
    sheet: CompanionSheet,
  ): Promise<NonNullable<SheetCache["rows"]>> {
    const rows = await this.json(sheetUrl(endpoint, sheet));
    gridFromCompanion(rows); // Validate before replacing any previous snapshot.
    return rows as NonNullable<SheetCache["rows"]>;
  }
}
