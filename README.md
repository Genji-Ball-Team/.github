# Genji-Ball-Team/.github

Team-wide files for every Genji-Ball-Team repo:

- [STYLE.md](STYLE.md): the coding style for TypeScript, Rust and OverPy.
- [CONTRIBUTING.md](CONTRIBUTING.md): shown as the contributing guide in every repo of the org.
- `@genji-ball-team/style`: the shared Oxlint and Prettier config, the file-size check and the pre-commit hook, published to npm from this repo.

## Using the package

```sh
npm install --save-dev @genji-ball-team/style oxlint oxlint-tsgolint prettier typescript@7
```

`package.json`:

```json
{
  "prettier": "@genji-ball-team/style/prettier",
  "scripts": {
    "prepare": "gb-hooks install",
    "lint": "prettier --check . && oxlint && gb-size"
  }
}
```

`oxlint.config.ts` at the repo root, next to the `tsconfig.json` (Oxlint only finds its config by itself under that name or `.oxlintrc.json`; an `oxlint.config.js` is silently skipped):

```ts
import { styleConfig } from "@genji-ball-team/style/oxlint";

export default styleConfig({ root: import.meta.dirname, ignores: ["dist/"] });
```

- **A Cloudflare Worker** default-exports its handlers: turn `import/no-default-export` off for the entry file in `overrides`. Config files skip the type-aware rules, so `import.meta.dirname` is fine without Node types; for `tsc`, check `oxlint.config.ts` with a tsconfig that has `@types/node`.
- **`gb-size`** checks the tracked Rust and OverPy files against the size limit (Oxlint `max-lines` covers TS and JS). In Rust, a file's `#[cfg(test)]` part counts against the test limit.
- **`.size-exceptions`** at the repo root lists the files already over the limit, one path per line, each with its split issue in a `#` comment. Both Oxlint and `gb-size` read it, and `gb-size` fails when a listed file is gone or under the limit, so the list only shrinks.
- **`gb-hooks install`** writes the pre-commit hook (it leaves an existing hook of someone else's alone, and does nothing in CI). The hook runs Prettier, Oxlint and `gb-size` on the staged files, each only if the repo has it. `git commit --no-verify` skips it once.
- **Line endings:** add a `.gitattributes` with `* text=auto eol=lf`. Prettier wants LF, and without it a Windows checkout (CRLF) fails `prettier --check`.
- **Rust:** copy [`rust/clippy.toml`](rust/clippy.toml) next to `Cargo.toml`, and paste [`rust/lints.toml`](rust/lints.toml) into it.
- **OverPy (CE):** only `gb-size` and the hook; leave out Oxlint, Prettier and TypeScript.

### From 1.x

2.0 moves to TypeScript 7 and Oxlint (typescript-eslint doesn't run on TypeScript 7). The rules are the same.

1. `npm uninstall @genji-ball-team/style eslint typescript-eslint @eslint/js typescript` first (installing 2.0 next to 1.x fails on the TypeScript peer range), then `npm install --save-dev @genji-ball-team/style@2 oxlint oxlint-tsgolint typescript@7`.
2. Replace `eslint.config.js` with `oxlint.config.ts` and import from `@genji-ball-team/style/oxlint`. Extra rules go in the returned object's `rules` or `overrides`, with Oxlint's names (`typescript/no-explicit-any`, `import/no-cycle`).
3. `eslint .` becomes `oxlint` in the `lint` script.
4. Disable comments: `// oxlint-disable-next-line typescript/no-explicit-any`. Oxlint also reads `eslint-disable` comments under the old names of rules it has built in (`@typescript-eslint/...`, `import-x/...` map over); `@typescript-eslint/naming-convention` is now `gb/naming-convention`, so rewrite those.

## Working on it

```sh
npm ci
npm run check   # typecheck (tsc on the JS), Prettier, Oxlint, size check, node --test
```

The package is plain JavaScript with JSDoc types, so Oxlint and Node load it without a build.

## Make a release

1. Bump `version` in `package.json` in its PR (a rule that fails more code is a major version).
2. After the merge, tag the merge commit and push the tag: `git tag v1.0.0 && git push origin v1.0.0`. The Release workflow checks and publishes it to npm.
3. Write the GitHub release notes by hand: `gh release create v1.0.0 --notes-file <notes>`. Say what changed and what repos must change.
