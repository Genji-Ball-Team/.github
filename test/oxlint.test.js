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
    // 5 names, and `_unused`: 1.x flagged unused `_` names too.
    rules: [...Array(5).fill("gb(naming-convention):error"), "eslint(no-unused-vars):error"],
  },
  // Names typescript-eslint checked with 1.x's options, one bad name per line.
  "src/names-more.ts": {
    text: [
      "declare const o: { a: number; b: number[]; c: { d: number }; e: number };",
      "export const { a: Renamed_x } = o;",
      "export const [Array_x] = o.b;",
      "export const { c: { d: Nested_x } } = o;",
      "export const { ...Rest_x } = o;",
      "export const fe = function Named_expr() {};",
      "export class K<lower_t> {",
      "  held?: lower_t;",
      "  arrow_prop = () => 1;",
      "  #private_method() {}",
      "  use() { this.#private_method(); }",
      "  'quoted_method'() {}",
      "  accessor auto_accessor = 1;",
      "  data_field = 1;",
      "}",
      "export abstract class A { abstract abstract_method(): void; }",
      "export const lit = { get snake_get() { return 1; }, snake_method() {} };",
      "export interface I { snake_fn_field: () => void; snake_data: number; m<bad_u>(): bad_u }",
      "export enum E { 'quoted-member' = 3 }",
      "export declare function Declared_fn(Declared_param: number): void;",
      "export const $dollar = 1, élan = 2;",
      "",
    ].join("\n"),
    // Not flagged: data_field, snake_method (object literal), snake_data, $dollar, élan.
    rules: Array(17).fill("gb(naming-convention):error"),
  },
  // 1.x turned no-redeclare off for TS (typescript-eslint's eslint-recommended).
  "src/value-and-type.ts": {
    text: "// oxlint-disable-next-line gb/naming-convention\nexport const Thing = 1;\nexport type Thing = number;\n",
    rules: [],
  },
  "src/undef.js": {
    text: "export const f = () => notDefinedAnywhere + 1;\n",
    rules: ["eslint(no-undef):error"],
  },
  // A template literal line that looks like a comment still counts.
  "src/template.ts": {
    text: `${filler(390)}\nexport const t = \`\n${Array(20).fill("// not a comment").join("\n")}\n\`;\n`,
    rules: ["gb(max-lines):warning"],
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
  // Listed without a folder: only the root file is exempt.
  "root-big.ts": { text: filler(650), rules: ["gb(max-lines):warning"] },
  "src/root-big.ts": {
    text: filler(650),
    rules: ["gb(max-lines):warning", "eslint(max-lines):error"],
  },
  "test/long.test.ts": { text: filler(650), rules: [] },
  // Plain JS has no types to read, test file or not.
  "test/plain.test.js": {
    text: "const go = () => Promise.resolve(1);\nexport const run = () => {\n  go();\n};\n",
    rules: [],
  },
  // A node:test call is awaited by the runner; a real floating promise in a test is still caught.
  "test/runner.test.ts": {
    text: 'import { test } from "node:test";\nconst go = () => Promise.resolve(1);\ntest("t", () => {\n  go();\n});\n',
    rules: ["typescript(no-floating-promises):error"],
  },
  "vite.config.ts": { text: "export default {};\n", rules: [] },
  "src/plain.js": { text: "export const f = () => 1;\nexport const Js_name = 2;\n", rules: [] },
};

const base = mkdtempSync(join(tmpdir(), "gb-oxlint-"));
after(() => rmSync(base, { recursive: true, force: true }));
// Inside a "tests" folder, so a check on the absolute path would take every file for a test.
const root = join(base, "tests", "repo");
mkdirSync(root, { recursive: true });
writeFileSync(join(root, "package.json"), JSON.stringify({ type: "module" }));
writeFileSync(join(root, ".size-exceptions"), "src/listed.ts\nroot-big.ts\n");
writeFileSync(
  join(root, "tsconfig.json"),
  JSON.stringify({
    compilerOptions: {
      strict: true,
      module: "nodenext",
      noEmit: true,
      allowJs: true,
      // The package's own Node types, so node:test resolves in the temp folder.
      typeRoots: [join(import.meta.dirname, "..", "node_modules", "@types")],
      types: ["node"],
    },
    include: ["src", "test", "*.ts"],
  }),
);
const config = pathToFileURL(join(import.meta.dirname, "..", "oxlint.js")).href;
writeFileSync(
  join(root, "oxlint.config.ts"),
  `import { styleConfig } from ${JSON.stringify(config)};\n` +
    "export default styleConfig({ root: import.meta.dirname });\n",
);
for (const [path, { text }] of Object.entries(files)) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

test("the config flags what STYLE.md bans, and only that", () => {
  const result = spawnSync(process.execPath, [oxlint, "--format", "json", ...Object.keys(files)], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, OXLINT_TSGOLINT_PATH: tsgolint },
  });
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
