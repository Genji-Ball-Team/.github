import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const oxlint = join(dirname(require.resolve("oxlint/package.json")), "bin", "oxlint");
// The temp folder has no node_modules, so Oxlint is told where the type-aware linter is.
const tsgolint = require.resolve(
  `@oxlint-tsgolint/${process.platform}-${process.arch}/tsgolint${process.platform === "win32" ? ".exe" : ""}`,
);

const filler = (/** @type {number} */ count) =>
  Array.from({ length: count }, (_, i) => `export const v${i} = ${i};`).join("\n");

/** Each file, and the rules it should break (as "rule:severity"). */
const files = {
  "src/clean.ts": {
    text: "/** Adds. */\nexport const add = (a: number, b: number) => a + b;\n",
    rules: [],
  },
  "src/default.ts": { text: "export default 1;\n", rules: ["import(no-default-export):error"] },
  "src/any.ts": {
    text: "export const a: any = 1;\n",
    rules: ["typescript(no-explicit-any):error"],
  },
  "src/bang.ts": {
    text: "export const f = (m: Map<string, number>) => m.get('a')!;\n",
    rules: ["typescript(no-non-null-assertion):error"],
  },
  "src/promise.ts": {
    text: "const go = () => Promise.resolve(1);\nexport const run = () => {\n  go();\n};\n",
    rules: ["typescript(no-floating-promises):error"],
  },
  "src/names.ts": {
    text: [
      "export const Bad_name = 1;",
      "export type lower = string;",
      "export const ok = { snake_case: 1 };",
      "export const { snake_case } = ok;",
      "export enum Colour { Red, dark_blue }",
      "export class Box { open_lid() {} }",
      "export const f = (Bad: number, _unused: number) => Bad;",
      "",
    ].join("\n"),
    rules: Array(5).fill("gb(naming-convention):error"),
  },
  "src/cycle-a.ts": {
    text: "import { b } from './cycle-b.js';\nexport const a = () => b;\n",
    rules: ["import(no-cycle):error"],
  },
  "src/cycle-b.ts": {
    text: "import { a } from './cycle-a.js';\nexport const b = () => a;\n",
    rules: ["import(no-cycle):error"],
  },
  "src/long.ts": { text: filler(450), rules: ["gb(max-lines):warning"] },
  "src/huge.ts": { text: filler(650), rules: ["gb(max-lines):warning", "eslint(max-lines):error"] },
  "src/listed.ts": { text: filler(650), rules: ["gb(max-lines):warning"] },
  "test/long.test.ts": { text: filler(650), rules: [] },
  "vite.config.ts": { text: "export default {};\n", rules: [] },
  "src/plain.js": { text: "export const f = () => 1;\nexport const Js_name = 2;\n", rules: [] },
};

const root = mkdtempSync(join(tmpdir(), "gb-oxlint-"));
after(() => rmSync(root, { recursive: true, force: true }));
writeFileSync(join(root, ".size-exceptions"), "src/listed.ts\n");
writeFileSync(
  join(root, "tsconfig.json"),
  JSON.stringify({
    compilerOptions: { strict: true, module: "nodenext", noEmit: true, allowJs: true },
    include: ["src", "test", "*.ts"],
  }),
);
const config = pathToFileURL(join(import.meta.dirname, "..", "oxlint.js")).href;
writeFileSync(
  join(root, "oxlint.config.mjs"),
  `import { styleConfig } from ${JSON.stringify(config)};\n` +
    "export default styleConfig({ root: import.meta.dirname });\n",
);
for (const [path, { text }] of Object.entries(files)) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

test("the config flags what STYLE.md bans, and only that", () => {
  const result = spawnSync(
    process.execPath,
    [oxlint, "-c", "oxlint.config.mjs", "--format", "json", ...Object.keys(files)],
    { cwd: root, encoding: "utf8", env: { ...process.env, OXLINT_TSGOLINT_PATH: tsgolint } },
  );
  /** @type {{ diagnostics: { code: string, severity: string, filename: string }[] }} */
  const report = JSON.parse(result.stdout);
  for (const [path, { rules }] of Object.entries(files)) {
    const found = report.diagnostics
      .filter((d) => d.filename.replaceAll("\\", "/") === path)
      .map((d) => `${d.code}:${d.severity}`)
      .sort();
    assert.deepEqual(found, [...rules].sort(), `${path}: ${result.stderr}`);
  }
});
