# Agent Note: npm exec 从源码检出台启动 dsh CLI

Status: implemented

[English](2026-08-29-npx-dsh-launch-from-a-source-checkout.md) | 中文

## Problem

在仓库检出目录内运行 `npx @deepseek-ai/dsh <args>` 会以 shell 的命令未找到错误失败（cmd.exe 报 `'dsh' is not recognized as an internal or external command`）。失败即时发生、与 `node_modules` 无关、在 npm 11.12 和 npm 12 上都能复现，并且命中的正是 README 的第一条运行命令——贡献者最可能在检出目录里尝试它。在检出目录之外，同样的命令可以工作，因为 npm exec 会把包安装进 npx 缓存并建立 bin 链接。

npm exec 解析裸包 spec 时优先查本地依赖树。根 manifest 声明了 npm 风格的 `workspaces` 字段，Arborist 会把 `apps/cli` 映射为树中名为 `@deepseek-ai/dsh` 的节点；`missingFromTree` 据此判定 spec 已安装并跳过 npx 缓存安装。最终的 `run` 通过 `@npmcli/run-script` 执行 `dsh`，其 PATH 会从当前目录向上逐层加入 `node_modules/.bin`——而工作区根的 `.bin` 中没有 `dsh` shim，因为 pnpm 只为根 manifest 依赖的包链接 bin shim。

## Decision

根 manifest 在 `devDependencies` 中声明 `"@deepseek-ai/dsh": "workspace:^"`。pnpm 由此把 CLI 链接进根 `node_modules/.bin`（`dsh`、`dsh.CMD`、`dsh.ps1`），npm exec 的本地路径经由该 shim 解析 bin：使 npm exec 判定 spec 已安装的那次树查找，同时也能找到一个可运行的 bin。shim 指向 `apps/cli/lib/bin.js`，因此启动的 CLI 是构建产物——与 `pnpm run build` 准备、`release:pack` 发布的是同一对象。

`pnpm dsh` 继续运行源码启动器（`node --import tsx/esm apps/cli/src/bin.ts`）；npm script 与 bin shim 并存且互不重叠。knip 为该 CLI 增加一条 `ignoreDependencies` 记录，与已有的纯 bin 型根依赖 `@yarnpkg/cli-dist` 的登记方式一致。

## Alternatives considered

**在文档中说明该失败并让贡献者改用 `pnpm dsh`。** 否决：README 的 `npx` 指令在贡献者最可能运行它的地方仍然失效，文档说明无法修复 shell 层面的死路。

**从根 manifest 移除 npm 风格的 `workspaces` 字段，让 npm exec 不再把该包视为本地存在。** 否决：该字段被 pnpm 之外的工具读取，移除它是用一个工具的便利换取横跨各门禁与编辑器的未知影响面。

**在上游修复 npm exec，把已解析节点的 bin 目录加入其 PATH 输入。** 这是解析缺陷的正确归属，但不在本仓库内；在 npm 发布修复之前，检出目录内的 `npx` 用户会持续失败。

## Consequences

- 在检出目录内，完成 `pnpm install` 和 `pnpm run build` 之后 `npx @deepseek-ai/dsh` 可以工作；未构建时报的是 `apps/cli/lib/bin.js` 的模块解析错误，而不是命令未找到错误。
- 在检出目录之外，`npx @deepseek-ai/dsh` 仍安装进 npx 缓存，不受影响；已发布的 tarball 无变化。
- 根 `package.json` 与 `pnpm-lock.yaml` 各增加一条 devDependency 记录（`link:apps/cli`），`knip.json` 增加一条 `ignoreDependencies` 记录；`pnpm run constraints` 与 `pnpm run knip` 通过。
