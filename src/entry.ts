import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** True when this module is the program node was started with (a bin), not an import. */
export function isEntry(moduleUrl: string): boolean {
  const started = process.argv[1];
  if (!started) return false;
  try {
    return realpathSync(started) === realpathSync(fileURLToPath(moduleUrl));
  } catch {
    return false;
  }
}
