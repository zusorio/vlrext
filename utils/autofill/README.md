# Autofill adapters

Companion and clipboard input both become the same `ParsedMatch` model before
autofill begins. A destination adapter declares three things:

1. how to find instances of its form;
2. how to validate and project a `ParsedMatch` into its form-specific payload;
3. how to apply that payload to one explicit form root.

Use `defineAutofillTarget` from `types.ts`, keep destination DOM code beside the
adapter, and register it in the site's target list (for Barracks,
`barracks/index.ts`). The shared content script discovers every registered target
and mounts a Companion-first picker beside each form instance.

Preparation must be pure. It should reject missing or conflicting required data,
return user-facing errors, and preserve non-blocking corrections as warnings.
Application must be scoped to the supplied root, preflight destination options
before changing the page, and never save or publish automatically.

The map-veto adapter and its scoped DOM implementation live together under
`barracks/` as the reference implementation. Future match-details, roster, map,
score, timeout, or tech-pause forms can read the full canonical `ParsedMatch`;
no Companion or clipboard changes are required.

Live-match adapters set `source: "live"`. They use the shared live-page match
context mounted once on `app-stream`; the adapter remains responsible only for
its own form markup and data validation. The initial live adapter fills the
series scoreboard in the Live Match Options sidebar.
