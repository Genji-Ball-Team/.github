import { styleConfig } from "./oxlint.js";

const config = styleConfig({ root: import.meta.dirname, ignores: ["test/fixtures/"] });

// Prettier only reads a default export, and Oxlint only loads a plugin's default export.
config.overrides.push({
  files: ["prettier.js", "lib/plugin.js"],
  rules: { "import/no-default-export": "off" },
});

// This repo is JS checked by tsc (checkJs), which already catches undefined names.
config.overrides.push({ files: ["**/*.js"], rules: { "eslint/no-undef": "off" } });

export default config;
