import { fileURLToPath } from "node:url";
import { readExceptions } from "./lib/repo.js";
import { limits, testGlobs } from "./lib/size.js";

/** Config files have to default-export, so they're the one place that may. */
const configFiles = ["**/*.config.{js,mjs,cjs,ts,mts,cts}"];
const jsFiles = ["**/*.{js,mjs,cjs}"];
const tsFiles = ["**/*.{ts,tsx,mts,cts}"];

/**
 * What typescript-eslint's `eslint-recommended` did for TS files in 1.x: rules tsc already covers go off
 * (`no-redeclare` would also flag a value and a type of the same name), four style rules go on.
 */
const tsOnly = {
  ...Object.fromEntries(
    [
      "constructor-super",
      "getter-return",
      "no-class-assign",
      "no-const-assign",
      "no-dupe-class-members",
      "no-dupe-keys",
      "no-func-assign",
      "no-import-assign",
      "no-new-native-nonconstructor",
      "no-obj-calls",
      "no-redeclare",
      "no-setter-return",
      "no-this-before-super",
      "no-undef",
      "no-unreachable",
      "no-unsafe-negation",
      "no-with",
    ].map((name) => [`eslint/${name}`, "off"]),
  ),
  ...Object.fromEntries(
    ["no-var", "prefer-const", "prefer-rest-params", "prefer-spread"].map((name) => [
      `eslint/${name}`,
      "error",
    ]),
  ),
};

/**
 * `.size-exceptions` paths are from the repo root. Oxlint reads a path without a folder as "this name
 * anywhere", so each gets a leading `./`.
 * @param {string} path
 */
const fromRoot = (path) => (path.startsWith("./") ? path : `./${path.replace(/^\/+/, "")}`);

/** @param {number} max */
const lineLimit = (max) => ({ max, skipBlankLines: true, skipComments: true });

/**
 * ESLint's recommended rules (what `@eslint/js` turned on in 1.x). Oxlint has all but `no-octal`,
 * and octal literals are a syntax error in modules anyway.
 */
const recommended = [
  "constructor-super",
  "for-direction",
  "getter-return",
  "no-async-promise-executor",
  "no-case-declarations",
  "no-class-assign",
  "no-compare-neg-zero",
  "no-cond-assign",
  "no-const-assign",
  "no-constant-binary-expression",
  "no-constant-condition",
  "no-control-regex",
  "no-debugger",
  "no-delete-var",
  "no-dupe-class-members",
  "no-dupe-else-if",
  "no-dupe-keys",
  "no-duplicate-case",
  "no-empty",
  "no-empty-character-class",
  "no-empty-pattern",
  "no-empty-static-block",
  "no-ex-assign",
  "no-extra-boolean-cast",
  "no-fallthrough",
  "no-func-assign",
  "no-global-assign",
  "no-import-assign",
  "no-invalid-regexp",
  "no-irregular-whitespace",
  "no-loss-of-precision",
  "no-misleading-character-class",
  "no-new-native-nonconstructor",
  "no-nonoctal-decimal-escape",
  "no-obj-calls",
  "no-prototype-builtins",
  "no-redeclare",
  "no-regex-spaces",
  "no-self-assign",
  "no-setter-return",
  "no-shadow-restricted-names",
  "no-sparse-arrays",
  "no-this-before-super",
  "no-unassigned-vars",
  "no-unexpected-multiline",
  "no-unreachable",
  "no-unsafe-finally",
  "no-unsafe-negation",
  "no-unsafe-optional-chaining",
  "no-unused-labels",
  "no-unused-private-class-members",
  "no-unused-vars",
  "no-useless-assignment",
  "no-useless-backreference",
  "no-useless-catch",
  "no-useless-escape",
  "no-with",
  "preserve-caught-error",
  "require-yield",
  "use-isnan",
  "valid-typeof",
  "no-array-constructor",
  "no-undef",
  "no-unused-expressions",
];

/** typescript-eslint's `recommended` rules that need no type information. */
const typescript = [
  "ban-ts-comment",
  "no-duplicate-enum-values",
  "no-empty-object-type",
  "no-explicit-any",
  "no-extra-non-null-assertion",
  "no-misused-new",
  "no-namespace",
  "no-non-null-asserted-optional-chain",
  "no-require-imports",
  "no-this-alias",
  "no-unnecessary-type-constraint",
  "no-unsafe-declaration-merging",
  "no-unsafe-function-type",
  "no-wrapper-object-types",
  "prefer-as-const",
  "prefer-namespace-keyword",
  "triple-slash-reference",
  "no-non-null-assertion",
];

/** typescript-eslint's `recommendedTypeChecked` rules that read types (STYLE.md, Tools). */
const typeAware = [
  "await-thenable",
  "no-array-delete",
  "no-base-to-string",
  "no-duplicate-type-constituents",
  "no-floating-promises",
  "no-for-in-array",
  "no-implied-eval",
  "no-misused-promises",
  "no-redundant-type-constituents",
  "no-unnecessary-type-assertion",
  "no-unsafe-argument",
  "no-unsafe-assignment",
  "no-unsafe-call",
  "no-unsafe-enum-comparison",
  "no-unsafe-member-access",
  "no-unsafe-return",
  "no-unsafe-unary-minus",
  "only-throw-error",
  "prefer-promise-reject-errors",
  "require-await",
  "restrict-plus-operands",
  "restrict-template-expressions",
  "unbound-method",
];

const on = (/** @type {string[]} */ names, /** @type {string} */ prefix) =>
  Object.fromEntries(names.map((name) => [`${prefix}${name}`, "error"]));
const off = (/** @type {Record<string, unknown>} */ rules) =>
  Object.fromEntries(Object.keys(rules).map((name) => [name, "off"]));

const typeAwareRules = on(typeAware, "typescript/");

/**
 * The team's Oxlint config (STYLE.md). Use it from the repo root's `oxlint.config.ts`:
 *
 *   import { styleConfig } from "@genji-ball-team/style/oxlint";
 *   export default styleConfig({ root: import.meta.dirname, ignores: ["dist/"] });
 *
 * @param {{ root: string, ignores?: string[] }} options `root` holds the tsconfig and `.size-exceptions`
 */
export function styleConfig({ root, ignores = [] }) {
  const exceptions = readExceptions(root);
  return {
    plugins: ["eslint", "typescript", "import"],
    jsPlugins: [fileURLToPath(new URL("lib/plugin.js", import.meta.url))],
    categories: { correctness: "off" },
    options: { typeAware: true },
    ignorePatterns: ["**/node_modules/", "**/dist/", "**/coverage/", ...ignores],
    rules: {
      ...on(recommended, "eslint/"),
      ...on(typescript, "typescript/"),
      ...typeAwareRules,
      // An object option drops Oxlint's default `^_` ignore patterns: 1.x flagged unused `_x` too.
      "eslint/no-unused-vars": ["error", {}],
      "eslint/max-lines": ["error", lineLimit(limits.code.fail)],
      "gb/max-lines": ["warn", { root }],
      "eslint/max-lines-per-function": ["warn", lineLimit(60)],
      "eslint/max-depth": ["warn", 3],
      "eslint/max-params": ["warn", 4],
      "import/no-default-export": "error",
      "import/no-cycle": "error",
      "gb/naming-convention": "error",
    },
    overrides: [
      { files: tsFiles, rules: tsOnly },
      {
        files: testGlobs,
        rules: {
          "eslint/max-lines": ["error", lineLimit(limits.test.fail)],
          "eslint/max-lines-per-function": "off",
          // node:test awaits its own `test()` / `describe()` promises, so top-level calls aren't floating.
          "typescript/no-floating-promises": [
            "error",
            {
              allowForKnownSafeCalls: [
                {
                  from: "package",
                  package: "node:test",
                  name: ["test", "it", "describe", "suite"],
                },
              ],
            },
          ],
        },
      },
      // After the test files: later overrides win, and these turn type-aware rules off again.
      // Plain JS has no types to read, and its names may follow Node or browser APIs.
      { files: jsFiles, rules: { ...off(typeAwareRules), "gb/naming-convention": "off" } },
      // Config files are tooling, often outside the project's tsconfig (Node types in a Workers repo):
      // reading their types adds nothing.
      {
        files: configFiles,
        rules: { ...off(typeAwareRules), "import/no-default-export": "off" },
      },
      ...(exceptions.length > 0
        ? [{ files: exceptions.map(fromRoot), rules: { "eslint/max-lines": "off" } }]
        : []),
    ],
  };
}
