import { normalize, nameKey as optionKey } from "../../matchSheet/grid";

const delay = (document: Document, milliseconds: number) =>
  new Promise((resolve) =>
    (document.defaultView ?? window).setTimeout(resolve, milliseconds),
  );

function panelOptions(select: HTMLElement) {
  const selectId = select.id;
  if (!selectId) return [];
  const panel = select.ownerDocument.getElementById(`${selectId}-panel`);
  return panel
    ? Array.from(panel.querySelectorAll<HTMLElement>("[role='option']"))
    : [];
}

function waitForOptions(
  select: HTMLElement,
  timeoutMs: number,
): Promise<HTMLElement[] | null> {
  const started = Date.now();
  return new Promise((resolve) => {
    const check = () => {
      const options = panelOptions(select);
      if (options.length) return resolve(options);
      if (Date.now() - started >= timeoutMs) return resolve(null);
      (select.ownerDocument.defaultView ?? window).setTimeout(check, 25);
    };
    check();
  });
}

export const selectGroups = (root: Element, label: string) =>
  Array.from(root.querySelectorAll<HTMLElement>(".text-definition")).filter(
    (group) =>
      normalize(group.querySelector("p")?.textContent ?? "") ===
      normalize(label),
  );

export const labeledSelect = (root: Element, label: string, occurrence = 0) =>
  selectGroups(root, label)[occurrence]?.querySelector<HTMLElement>(
    "mat-select",
  ) ?? null;

export const labeledInput = (root: Element, label: string, occurrence = 0) =>
  selectGroups(root, label)[occurrence]?.querySelector<HTMLInputElement>(
    "input",
  ) ?? null;

export function requireSelect(
  root: Element,
  label: string,
  occurrence = 0,
): HTMLElement {
  const select = labeledSelect(root, label, occurrence);
  if (!select) throw new Error(`Barracks field “${label}” is unavailable.`);
  return select;
}

export function requireInput(
  root: Element,
  label: string,
  occurrence = 0,
): HTMLInputElement {
  const input = labeledInput(root, label, occurrence);
  if (!input) throw new Error(`Barracks field “${label}” is unavailable.`);
  return input;
}

/** Update Angular-backed text fields the same way as a user edit. */
export function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(input),
    "value",
  )?.set;
  if (setter) setter.call(input, value);
  else input.value = value;

  const EventConstructor = input.ownerDocument.defaultView?.Event ?? Event;
  input.dispatchEvent(new EventConstructor("input", { bubbles: true }));
  input.dispatchEvent(new EventConstructor("change", { bubbles: true }));
}

export async function closeOptions(document: Document) {
  document
    .querySelectorAll<HTMLElement>(".cdk-overlay-backdrop-showing")
    .forEach((backdrop) => backdrop.click());
  document.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      code: "Escape",
      keyCode: 27,
      bubbles: true,
    }),
  );
  await delay(document, 50);
}

async function openOptions(select: HTMLElement) {
  await closeOptions(select.ownerDocument);
  const trigger =
    select.querySelector<HTMLElement>(".mat-select-trigger") ?? select;
  trigger.click();
  let options = await waitForOptions(select, 600);

  if (!options) {
    select.focus();
    select.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        code: "Enter",
        keyCode: 13,
        bubbles: true,
        cancelable: true,
      }),
    );
    options = await waitForOptions(select, 1600);
  }

  if (!options)
    throw new Error(
      "Barracks did not open the selector. Refresh the page and try again.",
    );
  return options;
}

function selectedValue(select: HTMLElement) {
  return (
    select
      .querySelector<HTMLElement>(".mat-select-min-line")
      ?.textContent?.trim() ??
    select.textContent?.trim() ??
    ""
  );
}

async function waitForSelectedOption(
  select: HTMLElement,
  value: string,
  timeoutMs = 2000,
) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (optionKey(selectedValue(select)) === optionKey(value)) return;
    await delay(select.ownerDocument, 50);
  }
  throw new Error(`Barracks did not select “${value}”.`);
}

export async function availableOptions(select: HTMLElement) {
  const options = await openOptions(select);
  const values = options.map((option) => option.textContent?.trim() ?? "");
  await closeOptions(select.ownerDocument);
  return values;
}

export async function chooseOption(select: HTMLElement, value: string) {
  const current = selectedValue(select);
  if (optionKey(current) === optionKey(value)) return;

  const options = await openOptions(select);
  const exact = options.filter(
    (option) => optionKey(option.textContent ?? "") === optionKey(value),
  );
  if (exact.length !== 1) {
    await closeOptions(select.ownerDocument);
    throw new Error(
      exact.length
        ? `Barracks has more than one option matching “${value}”.`
        : `Barracks has no option matching “${value}”.`,
    );
  }
  const option = exact[0];
  if (!option) throw new Error(`Barracks has no option matching “${value}”.`);
  // Material attaches the selection handler to the mat-option host. Clicking
  // the host is more reliable while Angular is rebuilding dependent fields.
  option.click();
  await waitForSelectedOption(select, value);
}

export async function withSuppressedOverlays<T>(
  root: Element,
  action: () => Promise<T>,
) {
  const overlaySuppressor = root.ownerDocument.createElement("style");
  overlaySuppressor.textContent =
    ".cdk-overlay-container .cdk-overlay-pane { opacity: 0 !important; pointer-events: none !important; }";
  (root.ownerDocument.head ?? root.ownerDocument.documentElement).appendChild(
    overlaySuppressor,
  );
  try {
    return await action();
  } finally {
    await closeOptions(root.ownerDocument);
    overlaySuppressor.remove();
  }
}
