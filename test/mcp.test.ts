import { describe, expect, it, vi } from "vitest";

import { Bridge, parseAnswer } from "../src/mcp.js";

const URL_ = "https://platform.honeyb.ai/mcp";

describe("honeyb-mcp bridge", () => {
  it("reads JSON and server-sent-event answers", () => {
    expect(parseAnswer("application/json", '{"jsonrpc":"2.0","id":1,"result":{}}')).toEqual([
      { jsonrpc: "2.0", id: 1, result: {} },
    ]);
    const sse = 'event: message\ndata: {"jsonrpc":"2.0","method":"notifications/progress"}\n\nevent: message\ndata: {"jsonrpc":"2.0","id":2,"result":{"ok":true}}\n\n';
    expect(parseAnswer("text/event-stream", sse)).toEqual([
      { jsonrpc: "2.0", method: "notifications/progress" },
      { jsonrpc: "2.0", id: 2, result: { ok: true } },
    ]);
    expect(parseAnswer("application/json", "")).toEqual([]);
  });

  it("forwards with the key, keeps the session and protocol version, and writes each answer", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('{"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2025-06-18"}}', {
          headers: { "content-type": "application/json", "mcp-session-id": "s-1" },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 202 }))
      .mockResolvedValueOnce(new Response('{"jsonrpc":"2.0","id":2,"result":{"tools":[]}}', { headers: { "content-type": "application/json" } }));
    const written: unknown[] = [];
    const bridge = new Bridge(URL_, "hb_live_x", (m) => written.push(m), fetch);

    await bridge.forward({ jsonrpc: "2.0", id: 1, method: "initialize" });
    await bridge.forward({ jsonrpc: "2.0", method: "notifications/initialized" });
    await bridge.forward({ jsonrpc: "2.0", id: 2, method: "tools/list" });

    const first = fetch.mock.calls[0][1].headers as Record<string, string>;
    const third = fetch.mock.calls[2][1].headers as Record<string, string>;
    expect(first.Authorization).toBe("Bearer hb_live_x");
    expect(first.Accept).toBe("application/json, text/event-stream");
    expect(first["Mcp-Session-Id"]).toBeUndefined();
    expect(third["Mcp-Session-Id"]).toBe("s-1");
    expect(third["MCP-Protocol-Version"]).toBe("2025-06-18");
    expect(written).toEqual([
      { jsonrpc: "2.0", id: 1, result: { protocolVersion: "2025-06-18" } },
      { jsonrpc: "2.0", id: 2, result: { tools: [] } },
    ]);
  });

  it("answers a refused request with a JSON-RPC error that says how to get a key", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response('{"error":"unauthorized"}', { status: 401 }));
    const written: Array<{ id: number; error: { message: string } }> = [];
    await new Bridge(URL_, undefined, (m) => written.push(m as never), fetch).forward({ jsonrpc: "2.0", id: 5, method: "tools/list" });

    expect(written[0].id).toBe(5);
    expect(written[0].error.message).toContain("401");
    expect(written[0].error.message).toContain("HONEYB_API_KEY");
    expect((fetch.mock.calls[0][1].headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("answers with an error when the server cannot be reached", async () => {
    const fetch = vi.fn().mockRejectedValue(new Error("ENOTFOUND"));
    const written: Array<{ id: number; error: { message: string } }> = [];
    await new Bridge(URL_, "k", (m) => written.push(m as never), fetch).forward({ jsonrpc: "2.0", id: 9, method: "ping" });

    expect(written[0]).toMatchObject({ id: 9, error: { code: -32000 } });
    expect(written[0].error.message).toContain("ENOTFOUND");
  });
});
