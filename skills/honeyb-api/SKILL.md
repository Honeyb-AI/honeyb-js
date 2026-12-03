---
name: honeyb-api
description: Use the Honeyb API to see what AI engines (ChatGPT, Gemini, Claude, Perplexity, Google AI Overviews and more) answer about a brand, with every cited source, plus Google rank checks, keyword data, backlinks and SERPs. Use when asked to check a brand's AI search visibility, track AI mentions or citations, or read Google rankings.
---

# Honeyb API

The Honeyb API runs prompts on 12 AI engines in real browser sessions and returns each answer with its cited sources, raw or enriched with the brands named, competitors and sentiment. The same key reads Google rank checks, keyword volume and difficulty, backlinks and Google result pages.

## Setup

1. Ask the person you work for to create a developer account and a platform key at https://app.honeyb.ai/auth/developer. New accounts get free credit, no card needed.
2. Store the key (it starts with `hb_live_`) in the `HONEYB_API_KEY` environment variable. Never print it.

Authentication details: https://www.honeyb.ai/auth.md

## Discover the API

- OpenAPI 3.1: https://app.honeyb.ai/api/platform/v1/openapi.json (no key needed)
- Price list as JSON: https://app.honeyb.ai/api/platform/v1/catalog (no key needed)
- Documentation: https://app.honeyb.ai/docs
- MCP server instead of HTTP calls: https://platform.honeyb.ai/mcp with the same bearer key
- From a shell, the CLI: `npx honeyb operations`, then for example `npx honeyb get-task <id>`
- From JavaScript or TypeScript: `npm install honeyb`, then `new Honeyb()` (reads `HONEYB_API_KEY`), one typed method per operation. Source: https://github.com/Honeyb-AI/honeyb-js

Read the OpenAPI document first: every operation carries its price in `x-honeyb-price`.

## Ask the AI engines about a brand

```bash
curl -X POST https://app.honeyb.ai/api/platform/v1/tasks \
  -H "Authorization: Bearer $HONEYB_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "brand": { "name": "Acme Billing", "url": "https://acmebilling.com" },
    "engines": ["chatgpt", "google_ai_overviews", "perplexity"],
    "prompts": ["What is the best billing platform for SaaS?"]
  }'
```

The response holds a task `id`. Poll `GET /tasks/{id}` until `status` is `completed` or `failed`, then read `GET /tasks/{id}/results` for the answers and `GET /tasks/{id}/citations` for the sources.

## Rules

- Reads are free and failed work is never charged; new tasks spend prepaid credit, so confirm large runs with the person first.
- 3,000 requests an hour per key. Errors are JSON with an `error` code; see https://app.honeyb.ai/docs/errors
