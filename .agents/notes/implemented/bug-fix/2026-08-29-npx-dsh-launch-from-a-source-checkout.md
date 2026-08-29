# Agent Note: npm exec boots the dsh CLI from a source checkout

Status: implemented

English | [中文](2026-08-29-npx-dsh-launch-from-a-source-checkout.zh.md)

## Problem

`npx @deepseek-ai/dsh <args>` run inside a repository checkout failed with the shell's command-not-found error for `dsh` (cmd.exe reports `'dsh' is not recognized as an internal or external command`). The failure was instant, did not depend on `node_modules`, reproduced on npm 11.12 and npm 12, and hit the README's first run command in the most likely place a contributor tries it. Outside a checkout the same command worked, because npm exec then installs the package into the npx cache with its bin links.

npm exec resolves a bare package spec against the local dependency tree first. The root manifest declares the npm-style `workspaces` field, so Arborist maps `apps/cli` into the tree as a node named `@deepseek-ai/dsh`; `missingFromTree` then reports the spec as already installed and skips the npx-cache install. The final `run` executes `dsh` through `@npmcli/run-script`, whose PATH gains `node_modules/.bin` directories from the current directory upward — and the workspace root's `.bin` carried no `dsh` shim, because pnpm links bin shims only for packages the root manifest depends on.

## Decision

The root manifest declares `"@deepseek-ai/dsh": "workspace:^"` in `devDependencies`. pnpm therefore links the CLI into the root `node_modules/.bin` (`dsh`, `dsh.CMD`, `dsh.ps1`), and the npm-exec local path resolves the bin through that shim: the same tree lookup that makes npm exec treat the spec as installed also finds a runnable bin. The shim targets `apps/cli/lib/bin.js`, so the launched CLI is the built artifact — the same object `pnpm run build` prepares and `release:pack` publishes.

`pnpm dsh` keeps running the source launcher (`node --import tsx/esm apps/cli/src/bin.ts`); the npm script and the bin shim coexist without overlap. knip gains an `ignoreDependencies` entry for the CLI, matching the existing registration for the bin-only `@yarnpkg/cli-dist` root dependency.

## Alternatives considered

**Document the failure and point contributors at `pnpm dsh`.** Rejected: the README's `npx` instruction stays broken in the most likely place a contributor runs it, and a docs note cannot repair a shell-level dead end.

**Drop the npm-style `workspaces` field from the root manifest so npm exec stops seeing the package locally.** Rejected: the field is read by tooling beyond pnpm, and removing it trades one tool's convenience for an unknown blast radius across gates and editors.

**Fix npm exec upstream to add the resolved node's bin directory to its PATH inputs.** The correct home for the resolution defect, but outside this repository; until an npm release carries it, checkouts keep failing for `npx` users.

## Consequences

- `npx @deepseek-ai/dsh` works from a checkout after `pnpm install` and `pnpm run build`; without a build it reports a module-resolution error for `apps/cli/lib/bin.js` instead of a missing-command error.
- Outside a checkout, `npx @deepseek-ai/dsh` installs into the npx cache and is unaffected; no published tarball changes.
- The root `package.json` and `pnpm-lock.yaml` gain one devDependency entry (`link:apps/cli`), and `knip.json` gains one `ignoreDependencies` entry; `pnpm run constraints` and `pnpm run knip` pass.
