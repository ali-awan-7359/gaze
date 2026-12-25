// Two outputs: dist/ for npm, and public/sdk/ for the <script> tag the app serves.
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const shared = { bundle: true, format: "esm", target: "es2022", logLevel: "warning", absWorkingDir: here };

rmSync(join(here, "dist"), { recursive: true, force: true });
await build({ ...shared, entryPoints: ["src/index.ts"], outdir: "dist", splitting: true, packages: "external" });
const tsc = createRequire(import.meta.url).resolve("typescript/bin/tsc");
execFileSync(process.execPath, [tsc, "-p", here, "--emitDeclarationOnly"], { stdio: "inherit" });
// TypeScript leaves the .ts endings in type files, and those sources aren't in the package.
for (const file of readdirSync(join(here, "dist")).filter((f) => f.endsWith(".d.ts"))) {
  const path = join(here, "dist", file);
  writeFileSync(path, readFileSync(path, "utf8").replace(/(from "\.\/[^"]+)\.ts"/g, '$1.js"'));
}

const root = join(here, "../..");
if (existsSync(join(root, "next.config.ts"))) {
  // Not in git, so on a fresh clone public/ doesn't exist until esbuild makes it.
  const app = join(root, "public");
  rmSync(join(app, "sdk"), { recursive: true, force: true });
  // Splitting keeps the script tag small: the vision code loads only after someone says yes.
  await build({ ...shared, entryPoints: { gaze: "src/auto.ts" }, outdir: join(app, "sdk"), splitting: true, minify: true });
}
