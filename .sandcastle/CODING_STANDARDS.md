# Coding Standards

This repo's root `CLAUDE.md` is the source of truth for coding conventions — it's already loaded
into every Claude Code session automatically, including this reviewer's. The points below are the
ones most likely to matter for a diff produced by the implement phase; check the diff against them,
and against `CLAUDE.md` directly for anything not covered here.

## Style

- Prettier config lives in `package.json` (`singleQuote`, `tabWidth: 2`, `trailingComma: "es5"`,
  `quoteProps: "consistent"`) — flag anything that doesn't match.
- ESLint via `@react-native/eslint-config` — `yarn lint` must be clean.
- Package manager is Yarn 4.11.0 (`packageManager` field, `.yarnrc.yml`) — reject any `npm`/`package-lock.json`
  artifacts in a diff.

## Comments

- No comments explaining *what* code does — identifiers should already make that clear.
- A comment is only justified when it captures a non-obvious *why* (hidden constraint, subtle
  invariant, workaround). Comments referencing "this fix"/"for issue #N"/"used by X" don't belong —
  they rot and belong in the commit message instead.

## Scope discipline

- No speculative abstractions, feature flags, or error handling for scenarios that can't occur —
  flag over-engineered diffs that go beyond what the issue asked for.
- No half-finished implementations.

## Testing

- There is no root `test` script yet (tracked as issue #19, "Add Jest test tooling to the package
  root") — don't flag a diff for lacking tests until that lands, but do flag missing test coverage
  once it does.

## Native code (`ios/`, `android/`, `cpp/`)

- This sandbox has no Xcode or Android SDK, so Swift/Kotlin/C++ changes were never build-verified by
  the implementer — read them more carefully than you would JS/TS, and don't assume "compiles" just
  because it looks right.
