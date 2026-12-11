import { styleConfig } from "./oxlint.js";

const config = styleConfig({ root: import.meta.dirname, ignores: ["test/fixtures/"] });

// Prettier only reads a default export, like the config files.
config.overrides.push({
  files: ["prettier.js", "lib/plugin.js"],
  rules: { "import/no-default-export": "off" },
});

export default config;
