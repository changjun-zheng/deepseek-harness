# Agent Note: dsh plugin 在 Windows 上完整转发带空格的 pnpm 参数

Status: implemented

[English](2026-08-30-dsh-plugin-forwards-space-arguments-on-windows.md) | 中文

## Problem

在 Windows 上，只要转发的参数携带空白，`dsh plugin --profile <name> add <spec>` 就会失败。`spawnSync('pnpm', args, { shell: true })` 只用空格拼接参数、不做转义 —— Node 以 DEP0190 标记了这一模式 —— 因此 pnpm shim 收到的 `C:\My Projects\pkg` 被拆成 `C:\My` 和 `Projects\pkg` 两个参数。触发条件在 Windows 上很常见：`anchorPathSpec` 会把 `add .` 这类相对 spec 解析到调用方目录，而 `D:\My Projects\plugin`、`C:\Users\Foo Bar\...` 这样的目录自带空格；未加引号的 `pkg&calc` 还会让 cmd 把 `&` 当作命令分隔符而不是包名的一部分。POSIX 不受影响：那里的转发不经 shell 直接 spawn。

## Decision

`quoteForCmd` 对包含空白、引号或 cmd 元字符（`& | < > ^ ( )`）的转发参数加双引号，内嵌引号翻倍，尾部反斜杠翻倍以避免其逃逸闭合引号。不含空白的参数逐字节原样通过，日常的 `add`、`remove` 和包名 token 不变。cmd 用 `/s` 剥掉最外层引号，shim 转发 `%*`，shim 中 node 调用所处的 CRT argv 解析器把整段重组为一个参数 —— 空格、尾反斜杠、元字符、内嵌引号四种情形均已对照"记录 node 收到 argv"的 shim 验证。`apps/cli/tests/plugin-forward.spec.ts` 通过记录 argv 的假 pnpm shim 驱动真实的 `runPlugin`，在所有平台上覆盖空白无关透传、绝对与锚定的空白 spec、以及尾反斜杠。

## Alternatives considered

**解析真实 pnpm 入口并绕过 shell 直接 spawn node。** 否决：需要解析 cmd-shim 脚本才能找到目标入口，这会让启动器耦合 shim 文件格式。

**直接 `cmd.exe /d /s /c` 加 `windowsVerbatimArguments`，顺带消除 DEP0190。** 暂缓否决：为一条运行时警告而复刻 Node 自身的 shell 装配，会扩大本次改动的爆炸半径；仅靠加引号这一步已经消除数据损坏与元字符暴露。

## Consequences

- Windows 上 `dsh plugin` 在名称带空格的目录中可用；绝对 spec、锚定的相对 spec、带尾部分隔符的 spec 都作为一个参数到达。
- 携带内嵌引号的参数到达时引号翻倍 —— 仍是一个参数，但不是逐字节相同的值；这类参数对 pnpm 本就病态，此前也已被损坏。
- DEP0190 运行时弃用警告仍然存在：转发器仍以 `args` 配合 `shell: true` 调用，只是加了引号。
