/**
 * `dsh plugin` forwards pnpm arguments intact. On Windows the forwarder runs
 * through cmd.exe because the pnpm shim is a .cmd, and a shell join splits
 * arguments at whitespace and hands metacharacters to cmd — anchored path
 * specs from directories such as `D:\My Projects\plugin` must still arrive as
 * one argument. The spec drives the REAL `runPlugin` against a fake pnpm shim
 * that records the argv a node process would receive, on every platform.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { runPlugin } from '../src/plugin.ts'

describe('runPlugin forwards pnpm arguments intact', () => {
  let home: string
  let probeOut: string
  let savedCwd: string
  let savedHome: string | undefined
  let savedProbeOut: string | undefined
  let savedPath: string | undefined

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'dsh-plugin-forward-'))
    // The real-world trigger: the invoking directory's name carries whitespace,
    // so anchored relative specs and absolute paths both carry spaces.
    const cwd = join(home, 'My Projects')
    mkdirSync(cwd)
    savedCwd = process.cwd()
    process.chdir(cwd)
    const shims = join(home, 'shims')
    mkdirSync(shims)
    probeOut = join(home, 'probe-argv.json')
    savedHome = process.env.DSH_HOME
    savedProbeOut = process.env.DSH_PROBE_OUT
    savedPath = process.env.PATH
    process.env.DSH_HOME = home
    process.env.DSH_PROBE_OUT = probeOut
    process.env.PATH = `${shims}${delimiter}${process.env.PATH ?? ''}`
    // The shim stands in for pnpm and records the argv the real pnpm entry
    // would receive after cmd and the shim's own forwarding.
    const recorder = 'console.log(JSON.stringify(process.argv.slice(1)))'
    if (process.platform === 'win32') {
      writeFileSync(join(shims, 'pnpm.cmd'), `@echo off\r\nnode -e "${recorder}" %* > "%DSH_PROBE_OUT%"\r\n`)
    } else {
      const shim = join(shims, 'pnpm')
      writeFileSync(shim, `#!/bin/sh\nnode -e "${recorder}" "$@" > "$DSH_PROBE_OUT"\n`)
      chmodSync(shim, 0o755)
    }
  })

  afterEach(() => {
    process.chdir(savedCwd)
    rmSync(home, { recursive: true, force: true })
    if (savedHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = savedHome
    if (savedProbeOut === undefined) delete process.env.DSH_PROBE_OUT
    else process.env.DSH_PROBE_OUT = savedProbeOut
    if (savedPath === undefined) delete process.env.PATH
    else process.env.PATH = savedPath
  })

  function recordedArgv(): unknown {
    return JSON.parse(readFileSync(probeOut, 'utf8'))
  }

  it('passes a whitespace-free argument through unchanged', () => {
    expect(runPlugin('probe', ['why', 'pnpm'])).toBe(0)
    expect(recordedArgv()).toEqual(['why', 'pnpm'])
  })

  it('keeps an absolute spec with spaces as one argument', () => {
    const pluginDir = join(home, 'My Plugin')
    expect(runPlugin('probe', ['add', pluginDir])).toBe(0)
    expect(recordedArgv()).toEqual(['add', pluginDir])
  })

  it('anchors a relative spec to the invoking directory without splitting it', () => {
    expect(runPlugin('probe', ['add', '.'])).toBe(0)
    expect(recordedArgv()).toEqual(['add', process.cwd()])
  })

  it('keeps a trailing backslash from escaping its closing quote on Windows', () => {
    // The spec is absolute and the child's argv must carry the trailing
    // separator; on POSIX the passthrough covers it, on win32 the quoting
    // doubles the backslashes so the closing quote survives the shim.
    const pluginDir = process.platform === 'win32' ? `${home}\\My Plugin\\` : `${home}/My Plugin/`
    expect(runPlugin('probe', ['add', pluginDir])).toBe(0)
    expect(recordedArgv()).toEqual(['add', pluginDir])
  })
})
