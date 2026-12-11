/**
 * The team's Prettier config (STYLE.md, Tools): the defaults plus a wider line. Use it with
 * `"prettier": "@genji-ball-team/style/prettier"` in package.json.
 *
 * `embeddedLanguageFormatting: "off"`: Prettier would reformat the markup and CSS inside tagged
 * templates (`html\`…\``, `css\`…\``), and those strings are what the page serves.
 */
// Prettier only reads a default export, like the config files.
export default { printWidth: 100, embeddedLanguageFormatting: "off" };
