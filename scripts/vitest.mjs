// Starts Vitest from a working directory with an upper-case drive letter.
// On Windows, a lower-case one (common in VS Code terminals: "c:\...") makes
// Vitest load its runner twice, and every suite then fails with
// "Cannot read properties of undefined (reading 'config')".
import { spawnSync } from "node:child_process";
import path from "node:path";

const cwd = process.cwd().replace(/^[a-z]:/, (drive) => drive.toUpperCase());
const bin = path.join(cwd, "node_modules", "vitest", "vitest.mjs");
const result = spawnSync(process.execPath, [bin, ...process.argv.slice(2)], { cwd, stdio: "inherit" });
process.exit(result.status ?? 1);
