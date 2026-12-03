import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { parseArgs, run } from "../src/cli.js";
import { Honeyb } from "../src/index.js";

function client() {
  const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
    new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } }),
  );
  return { fetch, honeyb: new Honeyb({ apiKey: "k", fetch }) };
}

describe("honeyb CLI", () => {
  it("runs an operation by its kebab-case or camelCase name with its path parameter", async () => {
    const { fetch, honeyb } = client();
    await run(["get-task", "t1"], honeyb);
    await run(["getTask", "t2"], honeyb);

    expect(fetch.mock.calls.map((c) => c[0])).toEqual([
      "https://app.honeyb.ai/api/platform/v1/tasks/t1",
      "https://app.honeyb.ai/api/platform/v1/tasks/t2",
    ]);
  });

  it("sends --body as JSON, from text or @file, and --query as parameters", async () => {
    const { fetch, honeyb } = client();
    const dir = mkdtempSync(join(tmpdir(), "honeyb-cli-"));
    writeFileSync(join(dir, "body.json"), '{"keywords":["crm"]}');

    await run(["get-keyword-volume", "--body", `@${join(dir, "body.json")}`], honeyb);
    await run(["list-tasks", "--query", "page=3"], honeyb);

    expect(JSON.parse(fetch.mock.calls[0][1]?.body as string)).toEqual({ keywords: ["crm"] });
    expect(fetch.mock.calls[1][0]).toBe("https://app.honeyb.ai/api/platform/v1/tasks?page=3");
  });

  it("refuses a create without a body or with the wrong number of path parameters, before any call", async () => {
    const { fetch, honeyb } = client();

    await expect(run(["create-task"], honeyb)).rejects.toThrow("needs --body");
    await expect(run(["get-task"], honeyb)).rejects.toThrow("takes <id>");
    await expect(run(["nope"], honeyb)).rejects.toThrow("unknown command");
    await expect(run(["get-task", "t1", "--query", "a=1"], honeyb)).rejects.toThrow("takes no --query");
    await expect(run(["get-task", "t1", "--body", "{}"], honeyb)).rejects.toThrow("takes no --body");
    await expect(run(["get-task", "t1", "--idempotency-key", "k"], honeyb)).rejects.toThrow("takes no --idempotency-key");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("lists every operation and prints help", async () => {
    const list = (await run(["operations"])) as string;
    expect(list.split("\n")).toHaveLength(18);
    expect(list).toContain("create-task");
    expect(await run([])).toContain("HONEYB_API_KEY");
  });

  it("parses options and rejects malformed ones", () => {
    expect(parseArgs(["x", "-q", "a=b=c", "--idempotency-key", "k1"])).toEqual({
      positional: ["x"],
      query: { a: "b=c" },
      idempotencyKey: "k1",
    });
    expect(() => parseArgs(["--body", "{nope"])).toThrow("not valid JSON");
    expect(() => parseArgs(["--query", "novalue"])).toThrow("key=value");
    expect(() => parseArgs(["--wat"])).toThrow("unknown option");
  });
});
