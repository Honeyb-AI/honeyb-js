# Honeyb for JavaScript and TypeScript

The official client, command-line tool and MCP bridge for the [Honeyb API](https://www.honeyb.ai/platform/api).

Honeyb runs your prompts on 12 AI engines (ChatGPT, Gemini, Claude, Perplexity, Google AI Overviews, Google AI Mode, Grok, Copilot, DeepSeek and more) in real browser sessions and returns each answer with every source it cited, raw or enriched with the brands named, their rank and sentiment. The same key reads Google rank checks, keyword volume and difficulty, backlinks and Google result pages.

- **Client:** one typed method per API operation, generated from the [OpenAPI document](https://app.honeyb.ai/api/platform/v1/openapi.json). No runtime dependencies.
- **CLI:** `honeyb`, every operation from the terminal or a script.
- **MCP bridge:** `honeyb-mcp`, Honeyb's remote MCP server as a local stdio server.
- **Agent skill and plugin:** [`skills/honeyb-api/SKILL.md`](skills/honeyb-api/SKILL.md), [`plugin.json`](plugin.json) and [`mcp.json`](mcp.json).

## Get a key

Create a developer account and a platform key at [app.honeyb.ai/auth/developer](https://app.honeyb.ai/auth/developer). New accounts start with free answers, no card needed. The key starts with `hb_live_`; keep it in the `HONEYB_API_KEY` environment variable.

## Install

```bash
npm install honeyb
```

Node 18 or later.

## Client

```ts
import { Honeyb, HoneybError } from "honeyb";

const honeyb = new Honeyb(); // reads HONEYB_API_KEY

const task = await honeyb.createTask({
  brand: { name: "Acme Billing", url: "https://acmebilling.com" },
  engines: ["chatgpt", "gemini", "perplexity"],
  mode: "enriched",
  prompts: ["What is the best billing platform for SaaS?"],
});

// A task runs in the background: read it until it is done, then read its answers.
const status = await honeyb.getTask(task.id);
const results = await honeyb.listTaskResults(task.id);
const citations = await honeyb.listTaskCitations(task.id);
```

Every method is named by the operation's `operationId`; bodies and responses are typed from the OpenAPI document (`import type { Body, Success } from "honeyb"`). Run `npx honeyb operations` for the full list.

**Errors.** A non-2xx answer throws `HoneybError` with the HTTP `status`, the stable `code` (the API's `error` field), the parsed `body`, `retryAfter` on 429 and 503, and `docsUrl`, the page that says what the code means and what to do.

```ts
try {
  await honeyb.createTask(input);
} catch (error) {
  if (error instanceof HoneybError && error.code === "insufficient_credits") {
    // Top up in the console.
  }
}
```

**Retries and charges.** The operations that create something (tasks, rank checks, Google SERPs and AI Overviews) send an `Idempotency-Key`, a new one per call unless you pass `{ idempotencyKey }`. To retry a create safely, pass the same key again: the API returns the first result instead of charging twice. The client never retries on its own.

**Prices.** Every billable operation carries its price in `x-honeyb-price` in the OpenAPI document; `honeyb.getCatalog()` returns the price list. Failed captures are not charged.

## CLI

```bash
export HONEYB_API_KEY=hb_live_...

npx honeyb operations
npx honeyb get-catalog
npx honeyb create-task --body '{"brand":{"name":"Acme","url":"https://acme.com"},"engines":["chatgpt"],"prompts":["Best billing tool?"]}'
npx honeyb get-task <id>
npx honeyb list-task-results <id> --query page=2
npx honeyb get-keyword-volume --body @keywords.json
```

Operations are named in kebab-case or camelCase. `--body` takes JSON, `@file` or `-` for stdin; `--query key=value` repeats. The API's JSON goes to stdout; an error goes to stderr as JSON with exit code 1 (2 for a usage error).

## MCP

Honeyb's MCP server is remote: `https://platform.honeyb.ai/mcp`, with the same key as `Authorization: Bearer hb_live_...`. Use it directly when your client supports remote servers. For a client that only starts local servers, `honeyb-mcp` bridges stdio to it:

```json
{
  "mcpServers": {
    "honeyb": {
      "command": "npx",
      "args": ["-y", "-p", "honeyb", "honeyb-mcp"],
      "env": { "HONEYB_API_KEY": "hb_live_..." }
    }
  }
}
```

Set `HONEYB_API_KEY` in the server's `env` as above: many hosts start local servers with only a few environment variables, so a key exported in your shell may not reach it. The plugin's [`mcp.json`](mcp.json) runs the same command.

It is listed in the official MCP Registry as `ai.honeyb/honeyb`.

## Links

- Documentation: https://app.honeyb.ai/docs
- OpenAPI 3.1: https://app.honeyb.ai/api/platform/v1/openapi.json
- Price list: https://app.honeyb.ai/api/platform/v1/catalog
- Authentication for agents: https://www.honeyb.ai/auth.md
- Errors: https://app.honeyb.ai/docs/errors

## License

MIT
