// The README's client example; `npm run typecheck` compiles it.
import { Honeyb, HoneybError } from "../src/index.js";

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
