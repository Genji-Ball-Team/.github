// The team's own lint rules, loaded by Oxlint as a JS plugin (`gb/...`): the ones Oxlint has no
// built-in for. typescript-eslint's naming-convention can't load under TypeScript 7, so the naming
// rules from STYLE.md are written out here.
import { checkSize, extensionOf, isTestFile, limits } from "./size.js";

/**
 * @typedef {{ type: string, name?: string, [key: string]: any }} Node
 * @typedef {{ report(problem: { node: Node, message: string }): void, filename: string,
 *   sourceCode: { text: string }, options: unknown[] }} Context
 */

/** STYLE.md's camelCase: starts lowercase, no underscores. One leading `_` marks an unused name. */
export const isCamelCase = (/** @type {string} */ name) => {
  const bare = name.startsWith("_") ? name.slice(1) : name;
  return bare === "" || (/^[a-z]/.test(bare) && !bare.includes("_"));
};

/** PascalCase: starts uppercase, no underscores. */
export const isPascalCase = (/** @type {string} */ name) =>
  /^[A-Z]/.test(name) && !name.includes("_");

/**
 * The names a binding pattern declares. With `destructured`, the names that came out of an object
 * or array pattern are skipped: they follow their source (D1 columns, Discord payloads, env vars).
 * @param {Node | null | undefined} node
 * @param {boolean} skipDestructured
 * @returns {Node[]}
 */
function boundNames(node, skipDestructured, nested = false) {
  if (!node) return [];
  switch (node.type) {
    case "Identifier":
      return nested && skipDestructured ? [] : [node];
    case "AssignmentPattern":
      return boundNames(node.left, skipDestructured, nested);
    case "RestElement":
      return boundNames(node.argument, skipDestructured, nested);
    case "TSParameterProperty":
      return boundNames(node.parameter, skipDestructured, nested);
    case "ArrayPattern":
      return node.elements.flatMap((/** @type {Node} */ el) =>
        boundNames(el, skipDestructured, true),
      );
    case "ObjectPattern":
      return node.properties.flatMap((/** @type {Node} */ prop) =>
        boundNames(prop.type === "RestElement" ? prop : prop.value, skipDestructured, true),
      );
    default:
      return [];
  }
}

/** STYLE.md (Naming): camelCase values and functions, PascalCase types, classes and enum members. */
const namingConvention = {
  meta: { type: "suggestion" },
  create(/** @type {Context} */ context) {
    /**
     * @param {Node | null | undefined} node
     * @param {"camelCase" | "PascalCase"} format
     */
    const check = (node, format) => {
      if (node?.type !== "Identifier" || typeof node.name !== "string") return;
      const ok = format === "camelCase" ? isCamelCase(node.name) : isPascalCase(node.name);
      if (!ok)
        context.report({ node, message: `"${node.name}" should be ${format} (STYLE.md, Naming).` });
    };
    /** @param {Node} node */
    const params = (node) => {
      for (const param of node.params ?? []) {
        for (const name of boundNames(param, false)) check(name, "camelCase");
      }
    };
    /** @param {Node} node */
    const typeParams = (node) => {
      for (const param of node.typeParameters?.params ?? []) check(param.name, "PascalCase");
    };
    return {
      VariableDeclarator(/** @type {Node} */ node) {
        for (const name of boundNames(node.id, true)) check(name, "camelCase");
      },
      FunctionDeclaration(/** @type {Node} */ node) {
        check(node.id, "camelCase");
        params(node);
        typeParams(node);
      },
      FunctionExpression: (/** @type {Node} */ node) => (params(node), typeParams(node)),
      ArrowFunctionExpression: (/** @type {Node} */ node) => (params(node), typeParams(node)),
      ClassDeclaration: (/** @type {Node} */ node) => (
        check(node.id, "PascalCase"),
        typeParams(node)
      ),
      ClassExpression: (/** @type {Node} */ node) => check(node.id, "PascalCase"),
      // Class and interface methods are code we name; object literal methods and properties follow
      // their data, so they're free.
      MethodDefinition(/** @type {Node} */ node) {
        if (!node.computed && node.key.type === "Identifier" && node.kind !== "constructor") {
          check(node.key, "camelCase");
        }
      },
      TSMethodSignature(/** @type {Node} */ node) {
        if (!node.computed) check(node.key, "camelCase");
      },
      TSTypeAliasDeclaration: (/** @type {Node} */ node) => (
        check(node.id, "PascalCase"),
        typeParams(node)
      ),
      TSInterfaceDeclaration: (/** @type {Node} */ node) => (
        check(node.id, "PascalCase"),
        typeParams(node)
      ),
      TSEnumDeclaration: (/** @type {Node} */ node) => check(node.id, "PascalCase"),
      TSEnumMember: (/** @type {Node} */ node) => check(node.id, "PascalCase"),
    };
  },
};

/**
 * STYLE.md (File size): the warning at 400 lines (800 for tests). The failure at 600 is Oxlint's own
 * `max-lines`. Counts like `gb-size`, so both checks agree on a file's size.
 */
const maxLines = {
  meta: { type: "suggestion" },
  create(/** @type {Context} */ context) {
    return {
      Program(/** @type {Node} */ node) {
        const path = context.filename.replaceAll("\\", "/");
        const result = checkSize(path, context.sourceCode.text);
        const limit = isTestFile(path) ? limits.test.warn : limits.code.warn;
        if (result.level === "ok" || extensionOf(path) === "") return;
        context.report({
          node,
          message: `${result.lines} lines, over the ${limit}-line warning (STYLE.md, File size). Split it.`,
        });
      },
    };
  },
};

export default {
  meta: { name: "gb" },
  rules: { "naming-convention": namingConvention, "max-lines": maxLines },
};
