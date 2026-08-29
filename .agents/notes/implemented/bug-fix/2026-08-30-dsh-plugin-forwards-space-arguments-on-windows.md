# Agent Note: dsh plugin forwards pnpm arguments with spaces intact on Windows

Status: implemented

English | [中文](2026-08-30-dsh-plugin-forwards-space-arguments-on-windows.zh.md)

## Problem

On Windows, `dsh plugin --profile <name> add <spec>` broke whenever a forwarded argument carried whitespace. `spawnSync('pnpm', args, { shell: true })` joins arguments with spaces and no escaping — Node documents the pattern as DEP0190 — so the pnpm shim received `C:\My Projects\pkg` as two arguments `C:\My` and `Projects\pkg`. The trigger is common on Windows because `anchorPathSpec` resolves a relative spec such as `add .` against the invoking directory, and directories like `D:\My Projects\plugin` or `C:\Users\Foo Bar\...` carry spaces; an unquoted `pkg&calc` additionally let cmd interpret `&` as a command separator instead of a package name. POSIX was unaffected: there the forwarder spawns without a shell.

## Decision

`quoteForCmd` wraps each forwarded argument in double quotes when it contains whitespace, a quote, or a cmd metacharacter (`& | < > ^ ( )`), doubles embedded quotes, and doubles trailing backslashes so they cannot escape the closing quote. Whitespace-free arguments pass through byte-identical, so the everyday `add`, `remove`, and package-name tokens are unchanged. cmd strips the outer quotes once (`/s`), the shim forwards `%*`, and the CRT argv parser the shim's node call runs under reassembles one argument — verified for the space, trailing-backslash, metacharacter, and embedded-quote cases against a shim that records the argv node receives. `apps/cli/tests/plugin-forward.spec.ts` drives the real `runPlugin` through a fake pnpm shim that records that argv, covering the whitespace-free passthrough, the absolute and anchored whitespace specs, and the trailing backslash on every platform.

## Alternatives considered

**Resolve the real pnpm entry and spawn node without a shell.** Rejected: it requires parsing the cmd-shim script to find the target entry, which couples the launcher to shim file formats.

**Spawn `cmd.exe /d /s /c` directly with `windowsVerbatimArguments` to also silence DEP0190.** Rejected for now: it duplicates Node's own shell plumbing for a runtime warning while widening the change's blast radius; the quoting fix removes the data corruption and the metacharacter exposure on its own.

## Consequences

- `dsh plugin` works from directories with spaces in their names on Windows; absolute specs, anchored relative specs, and specs with trailing separators arrive as one argument.
- An argument with embedded quotes arrives with the quotes doubled — one argument, but not a byte-identical value; such arguments are pathological for pnpm and were already mangled before.
- The DEP0190 runtime deprecation warning remains: the forwarder still uses `args` with `shell: true`, now with quoting applied.
