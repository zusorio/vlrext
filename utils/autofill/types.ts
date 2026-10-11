import type { ParsedMatch } from "../matchSheet/types";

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
  findRoots(scope: ParentNode): Element[];
  prepare(match: ParsedMatch): AutofillReadiness;
  fill(root: Element, match: ParsedMatch): Promise<void>;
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
  selector: string;
  prepare(match: ParsedMatch): AutofillPreparation<T>;
  apply(root: Element, value: T): Promise<void>;
}

/** Keeps a target's prepared payload private and exposes one uniform API. */
export function defineAutofillTarget<T>(
  definition: AutofillTargetDefinition<T>,
): AutofillTarget {
  return {
    id: definition.id,
    label: definition.label,
    actionLabel: definition.actionLabel,
    findRoots: (scope) =>
      Array.from(scope.querySelectorAll(definition.selector)),
    prepare(match) {
      const result = definition.prepare(match);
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
    async fill(root, match) {
      const result = definition.prepare(match);
      if (!result.ok) throw new Error(result.errors.join(" "));
      await definition.apply(root, result.value);
    },
  };
}
