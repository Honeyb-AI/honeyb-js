# AGENTS.md

Instructions for AI coding agents working in this repository or with the Honeyb API.

## Using the Honeyb API from your project

- Install `honeyb` and construct `new Honeyb()`; it reads the key from `HONEYB_API_KEY`. Never hard-code, print or commit the key.
- If the person has no key, send them to https://app.honeyb.ai/auth/developer to create one. Do not create accounts for them.
- Read https://app.honeyb.ai/api/platform/v1/openapi.json before calling an operation you have not used: it lists every operation, its body and its price (`x-honeyb-price`). `getCatalog()` returns the price list and needs no key.
- Billable operations spend the person's credit. Confirm the size of a task (prompts times engines) with them before you create a large one.
- Tasks, rank checks and SERPs run in the background: create, then read with the matching `get...` method until the status says it is done.
- To retry a create, pass the same `idempotencyKey`; a new key creates and charges a second time.
- Errors are `HoneybError` with a stable `code`; `docsUrl` says what to do. On `rate_limited` or `service_unavailable`, wait `retryAfter` seconds.
- Agent skill with the same guidance: [`skills/honeyb-api/SKILL.md`](skills/honeyb-api/SKILL.md).

## Working on this repository

- `src/operations.ts` and `src/openapi.d.ts` are generated from `openapi.json`. Never edit them by hand: run `npm run update-spec` (fetches the live document and regenerates) or `npm run generate`.
- The package has no runtime dependencies. Keep it that way; `honeyb-mcp` speaks MCP Streamable HTTP itself.
- `npm run typecheck` and `npm test` must pass before a commit. Tests use a fake `fetch`; they never call the live API.
- The CLI writes only the API's JSON to stdout and everything else to stderr, so scripts can pipe it.
- Plain language in user-facing text; no emojis.
