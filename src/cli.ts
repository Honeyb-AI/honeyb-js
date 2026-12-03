#!/usr/bin/env node
import { readFileSync } from "node:fs";

import { Honeyb, VERSION } from "./client.js";
import { isEntry } from "./entry.js";
import { OPERATIONS } from "./operations.js";
import { HoneybError, type HttpMethod } from "./request.js";

const HELP = `honeyb ${VERSION}: the Honeyb API from the command line

Usage
  honeyb <operation> [path params...] [--body <json | @file | ->] [--query key=value ...]
  honeyb call <METHOD> <path> [--body ...] [--query ...]
  honeyb operations            list every operation
  honeyb help | --version

Operations are named by their OpenAPI operationId, in camelCase or kebab-case:
  honeyb get-catalog
  honeyb create-task --body '{"brand":{"name":"Acme","url":"https://acme.com"},"engines":["chatgpt"],"prompts":["Best billing tool?"]}'
  honeyb get-task <id>
  honeyb list-task-results <id> --query page=2

Environment
  HONEYB_API_KEY   your platform key (hb_live_...). Create one at https://app.honeyb.ai/auth/developer
  HONEYB_BASE_URL  defaults to https://app.honeyb.ai/api/platform/v1

Output is the API's JSON on stdout. An error is JSON on stderr, exit code 1.
Every operation and its price: https://app.honeyb.ai/api/platform/v1/openapi.json
`;

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

function findOperation(name: string) {
  return OPERATIONS.find((op) => op.id === name || kebab(op.id) === name);
}

interface Parsed {
  positional: string[];
  body?: unknown;
  query: Record<string, string>;
  idempotencyKey?: string;
}

function readBody(value: string): unknown {
  const text = value === "-" ? readFileSync(0, "utf8") : value.startsWith("@") ? readFileSync(value.slice(1), "utf8") : value;
  try {
    return JSON.parse(text);
  } catch {
    throw new UsageError("--body is not valid JSON");
  }
}

class UsageError extends Error {}

export function parseArgs(argv: string[]): Parsed {
  const parsed: Parsed = { positional: [], query: {} };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new UsageError(`${arg} needs a value`);
      return v;
    };
    if (arg === "--body" || arg === "-d") parsed.body = readBody(next());
    else if (arg === "--query" || arg === "-q") {
      const pair = next();
      const eq = pair.indexOf("=");
      if (eq < 1) throw new UsageError(`--query takes key=value, got "${pair}"`);
      parsed.query[pair.slice(0, eq)] = pair.slice(eq + 1);
    } else if (arg === "--idempotency-key") parsed.idempotencyKey = next();
    else if (arg.startsWith("--")) throw new UsageError(`unknown option ${arg}`);
    else parsed.positional.push(arg);
  }
  return parsed;
}

export async function run(argv: string[], client = new Honeyb()): Promise<unknown> {
  const [command, ...rest] = argv;
  if (!command || command === "help" || command === "--help" || command === "-h") return HELP;
  if (command === "--version" || command === "-v") return VERSION;
  if (command === "operations") {
    return OPERATIONS.map((op) => `${kebab(op.id).padEnd(28)} ${op.method.padEnd(6)} ${op.path}  ${op.summary}`).join("\n");
  }

  const args = parseArgs(rest);
  const query = Object.keys(args.query).length ? args.query : undefined;

  if (command === "call") {
    const [method, path] = args.positional;
    if (!method || !path) throw new UsageError("call takes <METHOD> <path>");
    return client.call(method.toUpperCase() as HttpMethod, path, { body: args.body, query, idempotencyKey: args.idempotencyKey });
  }

  const op = findOperation(command);
  if (!op) throw new UsageError(`unknown command "${command}". Run \`honeyb operations\` for the list.`);
  if (args.positional.length !== op.pathParams.length) {
    const want = op.pathParams.map((p) => `<${p}>`).join(" ") || "no path parameters";
    throw new UsageError(`${kebab(op.id)} takes ${want}`);
  }
  if (op.hasBody && args.body === undefined) throw new UsageError(`${kebab(op.id)} needs --body`);
  if (!op.hasBody && args.body !== undefined) throw new UsageError(`${kebab(op.id)} takes no --body`);
  if (!op.hasQuery && query) throw new UsageError(`${kebab(op.id)} takes no --query`);
  if (!op.idempotent && args.idempotencyKey) throw new UsageError(`${kebab(op.id)} takes no --idempotency-key`);

  const method = (client as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[op.id].bind(client);
  const callArgs: unknown[] = [...args.positional];
  if (op.hasBody) callArgs.push(args.body);
  if (op.hasQuery) callArgs.push(query);
  callArgs.push({ idempotencyKey: args.idempotencyKey });
  return method(...callArgs);
}

async function main() {
  try {
    const out = await run(process.argv.slice(2));
    process.stdout.write(typeof out === "string" ? `${out}\n` : `${JSON.stringify(out, null, 2)}\n`);
  } catch (error) {
    if (error instanceof UsageError) {
      process.stderr.write(`honeyb: ${error.message}\n`);
      process.exitCode = 2;
    } else if (error instanceof HoneybError) {
      const body =
        error.body && typeof error.body === "object" && !Array.isArray(error.body)
          ? (error.body as Record<string, unknown>)
          : { error: error.code, message: String(error.body ?? "") };
      process.stderr.write(`${JSON.stringify({ ...body, status: error.status, docs: error.docsUrl }, null, 2)}\n`);
      process.exitCode = 1;
    } else {
      process.stderr.write(`honeyb: ${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = 1;
    }
  }
}

if (isEntry(import.meta.url)) void main();
