#!/usr/bin/env node
/**
 * honeyb-mcp: Honeyb's remote MCP server (https://platform.honeyb.ai/mcp) as
 * a local stdio server, for MCP clients that only start local servers. It
 * forwards each JSON-RPC message from stdin to the remote server with your
 * key and writes each answer to stdout. No dependencies; logs go to stderr.
 *
 *   HONEYB_API_KEY=hb_live_... npx -y -p honeyb honeyb-mcp
 */
import { createInterface } from "node:readline";

import { VERSION } from "./client.js";
import { isEntry } from "./entry.js";

export const DEFAULT_MCP_URL = "https://platform.honeyb.ai/mcp";

type Message = { jsonrpc?: string; id?: string | number | null; method?: string; result?: unknown };
type Write = (message: unknown) => void;

/** The JSON-RPC messages in a Streamable HTTP answer: JSON, or server-sent events. */
export function parseAnswer(contentType: string, text: string): unknown[] {
  if (!text.trim()) return [];
  if (contentType.includes("text/event-stream")) {
    const out: unknown[] = [];
    for (const event of text.split(/\r?\n\r?\n/)) {
      const data = event
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).replace(/^ /, ""))
        .join("\n");
      if (data) out.push(JSON.parse(data));
    }
    return out;
  }
  const parsed = JSON.parse(text);
  return Array.isArray(parsed) ? parsed : [parsed];
}

export class Bridge {
  #session?: string;
  #protocolVersion?: string;

  constructor(
    private readonly url: string,
    private readonly apiKey: string | undefined,
    private readonly write: Write,
    private readonly fetchImpl: typeof fetch = globalThis.fetch,
  ) {}

  async forward(message: Message | Message[]): Promise<void> {
    const requests = (Array.isArray(message) ? message : [message]).filter((m) => m.method && m.id !== undefined);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "User-Agent": `honeyb-mcp/${VERSION}`,
    };
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;
    if (this.#session) headers["Mcp-Session-Id"] = this.#session;
    if (this.#protocolVersion) headers["MCP-Protocol-Version"] = this.#protocolVersion;

    let response: Response;
    try {
      response = await this.fetchImpl(this.url, { method: "POST", headers, body: JSON.stringify(message) });
    } catch (error) {
      this.#fail(requests, `Could not reach ${this.url}: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }
    const session = response.headers.get("mcp-session-id");
    if (session) this.#session = session;
    const text = await response.text();

    if (!response.ok) {
      const hint = response.status === 401 ? " Set HONEYB_API_KEY to a key from https://app.honeyb.ai/auth/developer." : "";
      this.#fail(requests, `Honeyb MCP answered ${response.status}: ${text.slice(0, 300)}${hint}`);
      return;
    }
    let answers: unknown[];
    try {
      answers = parseAnswer(response.headers.get("content-type") ?? "", text);
    } catch {
      this.#fail(requests, "Honeyb MCP sent an answer that is not JSON-RPC");
      return;
    }
    for (const answer of answers) {
      const result = (answer as Message).result as { protocolVersion?: string } | undefined;
      if (result?.protocolVersion) this.#protocolVersion = result.protocolVersion;
      this.write(answer);
    }
  }

  #fail(requests: Message[], text: string) {
    for (const req of requests) this.write({ jsonrpc: "2.0", id: req.id, error: { code: -32000, message: text } });
    if (!requests.length) process.stderr.write(`honeyb-mcp: ${text}\n`);
  }
}

function main() {
  const apiKey = process.env.HONEYB_API_KEY || undefined;
  if (!apiKey) process.stderr.write("honeyb-mcp: HONEYB_API_KEY is not set; every call will be refused.\n");
  const bridge = new Bridge(process.env.HONEYB_MCP_URL || DEFAULT_MCP_URL, apiKey, (m) => {
    process.stdout.write(`${JSON.stringify(m)}\n`);
  });
  const pending = new Set<Promise<void>>();
  const lines = createInterface({ input: process.stdin });
  lines.on("line", (line) => {
    if (!line.trim()) return;
    let message: Message | Message[];
    try {
      message = JSON.parse(line);
    } catch {
      process.stderr.write("honeyb-mcp: ignored a line that is not JSON\n");
      return;
    }
    if (Array.isArray(message)) {
      // Batches were removed from MCP in 2025-06-18: send each message alone.
      for (const m of message) lines.emit("line", JSON.stringify(m));
      return;
    }
    const p = bridge.forward(message).finally(() => pending.delete(p));
    pending.add(p);
  });
  lines.on("close", () => {
    // Exit once stdout has drained, not mid-write.
    void Promise.allSettled([...pending]).then(() => {
      process.exitCode = 0;
    });
  });
}

if (isEntry(import.meta.url)) main();
