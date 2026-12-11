import { styleConfig } from "./oxlint.js";

const config = styleConfig({ root: import.meta.dirname, ignores: ["test/fixtures/"] });

// Prettier only reads a default export, and Oxlint only loads a plugin's default export.
config.overrides.push({
  files: ["prettier.js", "lib/plugin.js"],
  rules: { "import/no-default-export": "off" },
});

export default config;
