import type { OxlintConfig } from "oxlint";

/**
 * The team's Oxlint config (STYLE.md). Use it from the repo root's `oxlint.config.ts` (Oxlint only
 * finds a config file by itself when it's `.oxlintrc.json` or `oxlint.config.ts`):
 *
 *   import { styleConfig } from "@genji-ball-team/style/oxlint";
 *   export default styleConfig({ root: import.meta.dirname, ignores: ["dist/"] });
 */
export function styleConfig(options: {
  /** The repo root: holds the tsconfig and `.size-exceptions`. */
  root: string;
  /** Extra paths to skip, on top of node_modules, dist and coverage. */
  ignores?: string[];
}): OxlintConfig & { overrides: NonNullable<OxlintConfig["overrides"]> };
