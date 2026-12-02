import type { ParsedMatch } from "../matchSheet/types";
import type { TeamNameMapping } from "./teamNameMappings";

export interface AutofillReadiness {
  ready: boolean;
  summary: string;
  warnings: string[];
  errors: string[];
}

/**
 * A form adapter is the only layer that knows both the canonical match model
 * and a destination form. Source UIs can therefore offer the same match to any
 * current or future form without learning its markup or required fields.
 */
export interface AutofillTarget {
  id: string;
  label: string;
  actionLabel: string;
  /** Live-page targets use the page-wide match context instead of a local picker. */
  source?: "match" | "live";
  /** When present, the picker can assign several source matches to one form. */
  maxMatches?: number;
  /** Optional inline mount point for compact destination controls. */
  uiAnchor?: (root: Element) => Element;
  findRoots(scope: ParentNode): Element[];
  prepare(
    match: ParsedMatch,
    mappings?: readonly TeamNameMapping[],
  ): AutofillReadiness;
  fill(
    root: Element,
    match: ParsedMatch,
    mappings?: readonly TeamNameMapping[],
  ): Promise<void>;
  fillMany?(
    root: Element,
    matches: ParsedMatch[],
    mappings?: readonly TeamNameMapping[],
  ): Promise<void>;
}

export type AutofillPreparation<T> =
  | {
      ok: true;
      value: T;
      summary: string;
      warnings?: string[];
    }
  | { ok: false; errors: string[] };

export interface AutofillTargetDefinition<T> {
  id: string;
  label: string;
  actionLabel: string;
  source?: "match" | "live";
  maxMatches?: number;
  uiAnchor?: (root: Element) => Element;
  selector: string;
  prepare(
    match: ParsedMatch,
    mappings?: readonly TeamNameMapping[],
  ): AutofillPreparation<T>;
  apply(root: Element, value: T): Promise<void>;
  applyMany?(root: Element, values: T[]): Promise<void>;
}

/** Keeps a target's prepared payload private and exposes one uniform API. */
export function defineAutofillTarget<T>(
  definition: AutofillTargetDefinition<T>,
): AutofillTarget {
  return {
    id: definition.id,
    label: definition.label,
    actionLabel: definition.actionLabel,
    source: definition.source ?? "match",
    maxMatches: definition.maxMatches,
    uiAnchor: definition.uiAnchor,
    findRoots: (scope) =>
      Array.from(scope.querySelectorAll(definition.selector)),
    prepare(match, mappings) {
      const result = definition.prepare(match, mappings);
      return result.ok
        ? {
            ready: true,
            summary: result.summary,
            warnings: result.warnings ?? [],
            errors: [],
          }
        : {
            ready: false,
            summary: "Required match data is incomplete.",
            warnings: [],
            errors: result.errors,
          };
    },
    async fill(root, match, mappings) {
      const result = definition.prepare(match, mappings);
      if (!result.ok) throw new Error(result.errors.join(" "));
      await definition.apply(root, result.value);
    },
    ...(definition.maxMatches
      ? {
          async fillMany(
            root: Element,
            matches: ParsedMatch[],
            mappings?: readonly TeamNameMapping[],
          ) {
            if (matches.length > definition.maxMatches!)
              throw new Error(
                `${definition.label} supports at most ${definition.maxMatches} matches.`,
              );
            const prepared = matches.map((match) =>
              definition.prepare(match, mappings),
            );
            const errors = prepared.flatMap((result) =>
              result.ok ? [] : result.errors,
            );
            if (errors.length) throw new Error(errors.join(" "));
            const values = prepared.flatMap((result) =>
              result.ok ? [result.value] : [],
            );
            if (definition.applyMany) await definition.applyMany(root, values);
            else
              for (const value of values) await definition.apply(root, value);
          },
        }
      : {}),
  };
}
