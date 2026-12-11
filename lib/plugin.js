// The team's own lint rules, loaded by Oxlint as a JS plugin (`gb/...`): the ones Oxlint has no
// built-in for. typescript-eslint's naming-convention can't load under TypeScript 7, so the naming
// rules from STYLE.md are written out here, matching what 1.x's typescript-eslint config checked.
import { relative } from "node:path";
import { isTestFile, limits } from "./size.js";

/**
 * @typedef {{ type: string, [key: string]: any }} Node
 * @typedef {{ start: { line: number, column: number }, end: { line: number, column: number } }} Loc
 * @typedef {{ report(problem: { node?: Node, loc?: Loc, message: string }): void, filename: string,
 *   cwd: string, options: unknown[], sourceCode: { text: string, lines: string[],
 *   getAllComments(): { loc: Loc }[] } }} Context
 */

const strip = (/** @type {string} */ name) => (name.startsWith("_") ? name.slice(1) : name);

/** typescript-eslint's camelCase: the first character isn't uppercase, no underscores. One leading `_` is allowed. */
export const isCamelCase = (/** @type {string} */ name) => {
  const bare = strip(name);
  return bare === "" || (bare[0] === bare[0]?.toLowerCase() && !bare.includes("_"));
};

/** typescript-eslint's PascalCase: the first character isn't lowercase, no underscores. */
export const isPascalCase = (/** @type {string} */ name) =>
  name === "" || (name[0] === name[0]?.toUpperCase() && !name.includes("_"));

/** The name of a key or id: an identifier, a `#private` name or a string literal. */
function nameOf(/** @type {Node | null | undefined} */ node) {
  if (!node) return undefined;
  if (node.type === "Identifier" || node.type === "PrivateIdentifier") return node.name;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  return undefined;
}

const isFunction = (/** @type {Node | null | undefined} */ node) =>
  node?.type === "ArrowFunctionExpression" || node?.type === "FunctionExpression";

/**
 * The identifiers a binding pattern declares, each with whether typescript-eslint counts it as
 * "destructured": only a shorthand property (`{ x }`, `{ x = 1 }`). Renamed, array, nested and rest
 * names are checked like any variable.
 * @param {Node | null | undefined} node
 * @returns {{ id: Node, destructured: boolean }[]}
 */
function bindings(node, shorthand = false) {
  if (!node) return [];
  switch (node.type) {
    case "Identifier":
      return [{ id: node, destructured: shorthand }];
    case "AssignmentPattern":
      return bindings(node.left, shorthand);
    case "RestElement":
      return bindings(node.argument);
    case "TSParameterProperty":
      return bindings(node.parameter);
    case "ArrayPattern":
      return node.elements.flatMap((/** @type {Node} */ el) => bindings(el));
    case "ObjectPattern":
      return node.properties.flatMap((/** @type {Node} */ prop) =>
        prop.type === "RestElement"
          ? bindings(prop)
          : bindings(prop.value, Boolean(prop.shorthand)),
      );
    default:
      return [];
  }
}

/** STYLE.md (Naming): camelCase values, functions and methods; PascalCase types, classes, enum members and type parameters. */
const namingConvention = {
  meta: { type: "suggestion" },
  create(/** @type {Context} */ context) {
    /**
     * @param {Node | null | undefined} node the id or key
     * @param {"camelCase" | "PascalCase"} format
     */
    const check = (node, format) => {
      const name = nameOf(node);
      if (name === undefined || !node) return;
      const ok = format === "camelCase" ? isCamelCase(name) : isPascalCase(name);
      if (!ok)
        context.report({ node, message: `"${name}" should be ${format} (STYLE.md, Naming).` });
    };
    /** Parameters, including destructured ones (1.x only freed destructured variables). */
    const params = (/** @type {Node} */ fn) => {
      for (const param of fn.params ?? []) {
        for (const { id } of bindings(param)) check(id, "camelCase");
      }
    };
    /** A class or interface member we name: methods, accessors, and properties holding a function. */
    const member = (/** @type {Node} */ node) => {
      if (node.computed || node.kind === "constructor") return;
      check(node.key, "camelCase");
    };
    return {
      VariableDeclarator(/** @type {Node} */ node) {
        for (const { id, destructured } of bindings(node.id)) {
          if (!destructured) check(id, "camelCase");
        }
      },
      FunctionDeclaration: (/** @type {Node} */ node) => (
        check(node.id, "camelCase"),
        params(node)
      ),
      TSDeclareFunction: (/** @type {Node} */ node) => (check(node.id, "camelCase"), params(node)),
      FunctionExpression: (/** @type {Node} */ node) => (check(node.id, "camelCase"), params(node)),
      ArrowFunctionExpression: params,
      TSEmptyBodyFunctionExpression: params,
      ClassDeclaration: (/** @type {Node} */ node) => check(node.id, "PascalCase"),
      ClassExpression: (/** @type {Node} */ node) => check(node.id, "PascalCase"),
      MethodDefinition: member,
      TSAbstractMethodDefinition: member,
      AccessorProperty: member,
      TSAbstractAccessorProperty: member,
      // A class property is free (it follows its data) unless it holds a function: then it's a method.
      PropertyDefinition(/** @type {Node} */ node) {
        if (isFunction(node.value)) member(node);
      },
      // Object literal methods and properties are free; its getters and setters aren't.
      Property(/** @type {Node} */ node) {
        if (
          (node.kind === "get" || node.kind === "set") &&
          node.parent?.type === "ObjectExpression"
        ) {
          member(node);
        }
      },
      TSMethodSignature: member,
      TSPropertySignature(/** @type {Node} */ node) {
        if (node.typeAnnotation?.typeAnnotation?.type === "TSFunctionType") member(node);
      },
      TSTypeAliasDeclaration: (/** @type {Node} */ node) => check(node.id, "PascalCase"),
      TSInterfaceDeclaration: (/** @type {Node} */ node) => check(node.id, "PascalCase"),
      TSEnumDeclaration: (/** @type {Node} */ node) => check(node.id, "PascalCase"),
      TSEnumMember: (/** @type {Node} */ node) => check(node.id, "PascalCase"),
      TSTypeParameter: (/** @type {Node} */ node) => check(node.name, "PascalCase"),
    };
  },
};

/**
 * Lines that count toward the size limit, like ESLint's `max-lines` with `skipBlankLines` and
 * `skipComments`: not blank, and not made only of comments.
 * @param {Context["sourceCode"]} sourceCode
 */
export function codeLines(sourceCode) {
  const { lines } = sourceCode;
  const commentOnly = new Set();
  for (const { loc } of sourceCode.getAllComments()) {
    const before = (lines[loc.start.line - 1] ?? "").slice(0, loc.start.column);
    const after = (lines[loc.end.line - 1] ?? "").slice(loc.end.column);
    for (let line = loc.start.line; line <= loc.end.line; line++) {
      const open = line === loc.start.line && before.trim() !== "";
      const close = line === loc.end.line && after.trim() !== "";
      if (!open && !close) commentOnly.add(line);
    }
  }
  const counted = [];
  for (let i = 0; i < lines.length; i++) {
    if ((lines[i] ?? "").trim() !== "" && !commentOnly.has(i + 1)) counted.push(i + 1);
  }
  return counted;
}

/**
 * STYLE.md (File size): the warning at 400 lines (800 for tests). The failure at 600 is Oxlint's own
 * `max-lines`, which counts the same way. Option `root`: the repo root, so a clone inside a `test/`
 * folder doesn't make every file a test.
 */
const maxLines = {
  meta: {
    type: "suggestion",
    schema: [
      { type: "object", properties: { root: { type: "string" } }, additionalProperties: false },
    ],
  },
  create(/** @type {Context} */ context) {
    const options = /** @type {{ root?: string } | undefined} */ (context.options[0]);
    const path = relative(options?.root ?? context.cwd, context.filename).replaceAll("\\", "/");
    const limit = isTestFile(path) ? limits.test.warn : limits.code.warn;
    return {
      Program() {
        const counted = codeLines(context.sourceCode);
        const first = counted[limit];
        if (first === undefined) return;
        context.report({
          loc: { start: { line: first, column: 0 }, end: { line: first, column: 0 } },
          message: `${counted.length} lines, over the ${limit}-line warning (STYLE.md, File size). Split it.`,
        });
      },
    };
  },
};

export default {
  meta: { name: "gb" },
  rules: { "naming-convention": namingConvention, "max-lines": maxLines },
};
