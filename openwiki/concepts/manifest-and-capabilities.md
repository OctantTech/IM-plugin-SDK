---
type: concept
title: manifest 字段与 capabilities 参考
description: 按字段分组列出插件 plugin.json 两代 schema（v2 的 pro/fast 与 v4 统一插件）的完整字段、默认值、上限与取值范围，标注跨字段不变量、v2→v4 的字段增删（kind/fs 消失、install 必填、新增 capabilities/scope/pricing）以及校验函数的返回形态。
tags: [plugin-manifest, zod-schema, capabilities, plugin-permissions, validation, v2-v4-migration]
verified:
  - by: openwiki/0.5.2
    at: 2026-11-12T08:50:59.286Z
sources:
  - id: openwiki-source-3483be40aa2f70e9dbd3af2d
    resource: repo://examples/fast-example/plugin.json
  - id: openwiki-source-8473ba528e7d34c0b946b44c
    resource: repo://examples/pro-example/plugin.json
  - id: openwiki-source-baab5e3b3eb4afb62964097b
    resource: repo://src/dependencies.ts
  - id: openwiki-source-578b99fe74582953f6faa2ba
    resource: repo://src/manifest.test.ts
  - id: openwiki-source-ee3512420182c721e479a06d
    resource: repo://src/manifest.ts
generated: { by: "openwiki/0.5.2", at: "2026-11-12T08:50:59.286Z" }
---

# manifest 字段与 capabilities 参考

`plugin.json` 是整个 SDK 的唯一契约中心：打包、上架、安装三方都读它。它由 `src/manifest.ts` 里的两套 zod schema 描述——**v2**（`pluginManifestSchema`，按 `kind: pro|fast` 分叉）与 **v4**（`unifiedPluginManifestSchema`，sandbox 统一后的契约，不再有 `kind`）。两代 schema 共用 `pluginDependencyDeclaration`、`pluginParamSchema`、`pluginLegalSchema` 等子 schema，因此参数、法律文档、依赖的写法和语义在两代之间一致；差异集中在顶层能力声明上。`repo://src/manifest.ts#L1-L11`

| 维度 | v2 | v4 |
| --- | --- | --- |
| 入口函数 | `validatePluginManifest(raw)` | `validateUnifiedPluginManifest(raw)` |
| schema 常量 | `pluginManifestSchema` | `unifiedPluginManifestSchema` |
| `schemaVersion` | 字面量 `2` | 字面量 `4` |
| 包扩展名 | `.proplugin` / `.fastplugin`（与 `kind` 绑定） | `.plugin`（统一） |
| 校验函数 | 自动加载默认值 + `superRefine` 跨字段规则 | 同左，但规则集不同 |

两个校验函数都是**纯函数**：不做文件 IO、不读磁盘，只把原始 JSON 对象喂给 `safeParse`。因此「PLUGIN.MD 必须存在」「legal 三份文档必须存在」这类约束在 SDK 里只体现为**路径字符串**的合法性，实际存在性检查不在本仓库。`repo://src/manifest.ts#L248-L262` `repo://src/manifest.ts#L494-L504`

```mermaid
flowchart TD
  raw["原始 plugin.json 对象"] --> pick{"调用方按 schemaVersion 选入口"}
  pick -- 2 --> v2["pluginManifestSchema.safeParse"]
  pick -- 4 --> v4["unifiedPluginManifestSchema.safeParse"]
  v2 --> fill["填充默认值 + 丢弃未声明字段"]
  v4 --> fill
  fill --> refine{"superRefine 跨字段不变量"}
  refine -- 通过 --> good["ok true 返回规范化后的 manifest"]
  refine -- 失败 --> bad["ok false 返回 path 冒号 message 列表"]
```

图：一次 manifest 校验的控制流。注意「选哪一代」是调用方的责任，`schemaVersion` 只作为字面量断言存在，SDK 内部没有版本分发器。

## 通用字段（两代共有）

以下字段在两代 schema 中定义一致（`id`、`version`、`displayName`、`description`、`longDescription`、`icon`、`publisher`、`compat`、`pluginMd`、`dependencies`、`params`、`legal`、`scripts`）。`repo://src/manifest.ts#L113-L154` `repo://src/manifest.ts#L390-L431`

| 字段 | 约束 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `id` | 长度 3–120，匹配 `/^[a-z0-9][a-z0-9._-]*$/` | 必填 | 插件全局标识；也是依赖图里的节点名、`permissions.secrets` 报错文案里的引用键 |
| `version` | 匹配 `/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/` | 必填 | **精确**语义化版本（与依赖声明里的 semver **范围**不同） |
| `displayName` | 长度 1–80 | 必填 | 展示名，中文/特殊字符均可 |
| `description` | 长度 ≤ 500 | `''` | 一句话简介 |
| `longDescription` | 长度 ≤ 5000 | `''` | 详情长文 |
| `icon` | `{ light: 相对路径, dark?: 相对路径 }` | 可选 | `light` 必填，`dark` 可选 |
| `publisher` | `{ type: 'official' \| 'developer', name?: ≤120 }` | `{ type: 'developer' }` | 官方/开发者身份；`name` 只是展示名 |
| `compat` | `{ host?: ≤64, sandbox?: ≤64 }` | 可选 | 宿主/沙箱兼容标记，纯字符串不校验 semver |
| `pluginMd` | 相对路径 | `'PLUGIN.md'` | 插件说明文档路径 |
| `dependencies` | 数组，≤ 32 条 | `[]` | 子 schema 见下文 |
| `params` | 数组，≤ 64 条 | `[]` | 声明式参数，见下文 |
| `legal` | 对象 | **必填**，无默认对象 | 见下文 |
| `scripts` | `Record<key(1–40 字符), 相对路径>` | `{}` | 脚本入口名 → 路径 |

**「相对路径」的统一判据**是 `relativePathPattern`：`/^(?![./])(?!.*(?:^|\/)\.\.(?:\/|$))[A-Za-z0-9._/-]+$/`。它同时做到三件事——禁止以 `/` 或 `.` 开头（不能绝对路径、不能 `./x`）、禁止任何 `..` 段（不能逃出包根）、只允许 ASCII 字母数字与 `._/-`。`repo://src/manifest.ts#L26-L26`

### `dependencies[]`

| 字段 | 约束 | 默认值 |
| --- | --- | --- |
| `id` | 匹配 `/^[a-z0-9][a-z0-9._-]*$/` | 必填 |
| `version` | `validRange(value) !== null`，即 semver **范围**（`^2.1.0`、`>=1.2 <2`） | 必填 |
| `optional` | 布尔 | 可选（`undefined`） |

解析与 lock/计费语义见 [依赖声明、版本解析与统一计费模型](./dependency-and-billing-model.md)，本页只负责声明面。

### `params[]`

参数是「插件要用户填什么」的声明，也是 `kind: plain | secret` 这条安全分界的唯一来源。`repo://src/manifest.ts#L37-L62`

| 字段 | 约束 | 默认值 |
| --- | --- | --- |
| `key` | `/^[A-Za-z][A-Za-z0-9_]*$/`（字母开头，仅字母/数字/下划线） | 必填 |
| `label` | 长度 1–80 | 必填 |
| `description` | 长度 ≤ 500 | `''` |
| `type` | `text \| textarea \| url \| number \| boolean \| select \| json` | `'text'` |
| `kind` | `plain \| secret` | 必填（**无默认值**） |
| `required` | 布尔 | `false` |
| `default` | 字符串 ≤ 2000，**secret 类型禁止出现** | 可选 |
| `placeholder` | 字符串 ≤ 200 | 可选 |
| `options` | 字符串数组，每项 ≤ 200 字符，≤ 50 项；`type: 'select'` 时必须非空 | 可选 |
| `envKey` | `/^[A-Z][A-Z0-9_]*$/`（大写环境变量名） | 可选 |

`kind` 刻意不给默认值：不写 `kind` 的 manifest 直接失败，避免「以为存的是密文其实存了明文」。`secret` 参数的密文封装格式、密钥派生与 AAD 上下文见 [参数密文协议](./param-cipher-protocol.md)；本页只保证「声明一致性」。`envKey` 在 SDK 侧只有声明，没有消费代码，注入动作属宿主职责。

### `permissions`（两代字段集不同）

| 字段 | v2 | v4 |
| --- | --- | --- |
| `fs` | `'none' \| 'codeRepo'`，默认 `'none'` | **不存在**（v4 已移除） |
| `exec` | 布尔，默认 `false` | 布尔，默认 `false` |
| `net` | 主机名数组，≤ 50，默认 `[]` | 同 v2 |
| `secrets` | 字符串数组，≤ 50，默认 `[]` | 同 v2 |
| 整个对象默认 | `{ fs: 'none', exec: false, net: [], secrets: [] }` | `{ exec: false, net: [], secrets: [] }` |

<!-- openwiki: broken internal link [?:[a-z0-9.-]*[a-z0-9]] file "?:[a-z0-9.-]*[a-z0-9]" does not exist. Fix the href or restore the target, then delete this comment. -->
`net` 的每一项必须匹配 `hostnamePattern`：`/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d+)?$/i`，即**主机名可选端口，不允许写协议**（`https://x` 会被拒）。`repo://src/manifest.ts#L23-L26` `repo://src/manifest.ts#L64-L72` `repo://src/manifest.ts#L291-L298`

### `legal`（两代共用同一子 schema）

| 字段 | 约束 | 默认值 |
| --- | --- | --- |
| `privacy` | 相对路径 | `'legal/privacy.md'` |
| `terms` | 相对路径 | `'legal/terms.md'` |
| `thirdParty` | 相对路径 | `'legal/third-party.md'` |
| `collectsPersonalData` | 布尔 | `false` |
| `externalApis` | URL 数组，≤ 50 | `[]` |

`repo://src/manifest.ts#L74-L80`

### `install`

v2 与 v4 的 `install` 是**两个不同 schema**，这是两代之间最容易踩坑的差异之一。

| 字段 | v2 `pluginInstallSchema` | v4 `unifiedPluginInstallSchema` |
| --- | --- | --- |
| 必填性 | 可选（仅 Pro 必须给，由父级 `superRefine` 强制） | **必填**（不再有「无安装」插件） |
| `mode` | `'script' \| 'bundle' \| 'script+bundle'`，必填 | `'script' \| 'script+bundle'`，默认 `'script'` |
| `script` | 相对路径，可选 | 相对路径且**必须以 `.sh` 结尾**，必填 |
| `bundle` | `{ path: 相对路径, platforms: string[] (≥1) }`，可选 | 同 v2，可选 |
| `verify` | 相对路径，可选 | 同 v2 |
| `timeoutMs` | 整数 1000 – 1800000，默认 `900000`（15 分钟） | 同 v2 |
| 一致性规则 | `mode !== 'bundle'` ⇒ 必须有 `script`；`mode !== 'script'` ⇒ 必须有 `bundle` | `mode === 'script+bundle'` ⇒ 必须有 `bundle` |

`repo://src/manifest.ts#L82-L111` `repo://src/manifest.ts#L300-L326`

## v2 专有字段

| 字段 | 约束 | 说明 |
| --- | --- | --- |
| `schemaVersion` | 字面量 `2` | |
| `kind` | `'pro' \| 'fast'` | 决定包扩展名（`.proplugin` / `.fastplugin`）与能力边界 |

`kind` 不是标签，它触发一整套能力边界检查：`repo://src/manifest.ts#L155-L181`

- `kind: 'pro'` ⇒ **必须**声明 `install`；
- `kind: 'fast'` ⇒ **禁止** `install`、**禁止** `permissions.exec`、`scripts` 里的每个路径必须以 `.py` / `.ts` / `.mts` / `.cts` 结尾（正则 `/\.(py|ts|mts|cts)$/`），即 Fast 插件不允许 shell 脚本。

包文件名与 `kind` 的配对由独立函数完成，不在 manifest 内部：`expectedPackageExtension(kind)` 返回期望扩展名，`validatePackageFileName(fileName, kind)` 做大小写不敏感的 `endsWith` 判断。这道闸门的用途是防止「`.proplugin` 装进 Fast 槽」。`repo://src/manifest.ts#L18-L21` `repo://src/manifest.ts#L264-L278`

## v4 专有字段

| 字段 | 约束 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `schemaVersion` | 字面量 `4` | 必填 | |
| `pricing` | `{ model: 'free' \| 'paid', note: ≤500 }` | `{ model: 'free', note: '' }` | 只有授权层的**免费/付费标记**，无金额字段 |
| `scope` | `'project' \| 'user'` | `'project'` | 安装范围；provider 等用户级能力用 `user` |
| `capabilities` | 见下节 | `{ tools: [], skills: [], hooks: [], hostApis: [] }`（`runtime` / `provider` 缺省 `undefined`） | 执行能力声明 |
| `install` | 见上表 | **必填** | |

v4 **没有** `kind`、**没有** `permissions.fs`。执行能力改由 `capabilities` 声明、由同一个 sandbox 执行；免费/付费下沉到 `pricing` 与授权层，所以 `pricing` 里刻意没有任何价格字段——`licenseType` / `priceCents` 属于目录侧数据，插件作者无法自行定价。`repo://src/manifest.ts#L280-L289` `repo://src/manifest.ts#L410-L416`

## `capabilities`（v4）

`unifiedPluginCapabilitiesSchema` 是 v4 的核心增量：它把「插件能对宿主做什么」从 `kind` 的隐式约定改成显式数组。`repo://src/manifest.ts#L376-L388`

| 子字段 | 类型 | 上限 | 默认值 |
| --- | --- | --- | --- |
| `tools` | `unifiedPluginToolSchema[]` | 64 | `[]` |
| `skills` | `unifiedPluginSkillSchema[]` | 64 | `[]` |
| `hooks` | `unifiedPluginHookSchema[]` | 64 | `[]` |
| `runtime` | `unifiedPluginRuntimeSchema`（单对象） | — | 可选 |
| `provider` | `Record<string, unknown>` | — | 可选（SDK 不做结构校验，由宿主解释） |
| `hostApis` | 枚举数组 `files \| exec \| secrets \| apiKeys \| events \| runtime` | 20 | `[]` |

### `capabilities.tools[]` — 可被 agent 调用的工具

| 字段 | 约束 | 默认值 |
| --- | --- | --- |
| `name` | `/^[a-z][a-z0-9._-]*$/`（示例用 `doc.parse_pdf` 这种带点号命名） | 必填 |
| `displayName` | 长度 1–80 | 可选 |
| `description` | 长度 ≤ 2000 | `''` |
| `inputSchema` | `Record<string, unknown>` | 可选（透传给宿主做参数校验） |
| `aliases` | 字符串数组，每项 1–120，≤ 20 | `[]` |
| `entry` | 相对路径（插件根内可执行入口，由 sandbox 执行） | 可选 |
| `runtime` | `'node' \| 'bun' \| 'python' \| 'shell'` | 可选（缺省按扩展名推断） |
| `timeoutMs` | 整数 1000 – 1800000 | 可选（**无默认值**，与 `install.timeoutMs` 不同） |

`repo://src/manifest.ts#L328-L345`

### `capabilities.skills[]` — 插件携带的知识/技能文档

| 字段 | 约束 | 默认值 |
| --- | --- | --- |
| `name` | `/^[a-z][a-z0-9._-]*$/` | 必填 |
| `description` | 长度 ≤ 1000 | `''` |
| `path` | 相对路径 | 必填 |
| `requires` | 字符串数组，每项 1–160，≤ 20（示例值形如 `runtime:python`） | `[]` |

`repo://src/manifest.ts#L347-L352`

### `capabilities.hooks[]` — 生命周期钩子

| 字段 | 约束 | 默认值 |
| --- | --- | --- |
| `name` | `/^[a-z][a-z0-9._-]*$/` | 必填 |
| `event` | `'install' \| 'uninstall' \| 'before_tool' \| 'after_tool'` | 必填 |
| `entry` | 相对路径 | 必填 |
| `runtime` | `'node' \| 'bun' \| 'python' \| 'shell'` | 可选 |
| `timeoutMs` | 整数 1000 – 1800000 | 可选 |

`repo://src/manifest.ts#L354-L365`

### `capabilities.runtime` — 自带运行时

| 字段 | 约束 | 说明 |
| --- | --- | --- |
| `id` | `/^[a-z][a-z0-9._-]*$/` | 运行时标识（示例：`python`） |
| `version` | 长度 1–80 | 自由字符串，不校验 semver |
| `install` | 相对路径 | 可选，运行时安装脚本 |
| `verify` | 相对路径 | 可选 |
| `testCommand` | 长度 1–300 | 可选，验收命令（如 `python3 --version`） |

`repo://src/manifest.ts#L367-L374`

## 跨字段不变量

单字段规则之外，两代 schema 都用 `superRefine` 强制以下关系；违反任一条即整体失败，不返回部分结果。

| 不变量 | v2 | v4 | 证据 |
| --- | --- | --- | --- |
| `params[].key` 唯一 | ✅ | ✅ | `repo://src/manifest.ts#L183-L201` `repo://src/manifest.ts#L432-L450` |
| `kind: 'secret'` 的参数必须出现在 `permissions.secrets` | ✅ | ✅ | 同上 |
| `permissions.secrets` 里每一项都必须有对应的 `secret` 参数（反向校验） | ✅ | ✅ | `repo://src/manifest.ts#L202-L210` `repo://src/manifest.ts#L451-L459` |
| 依赖不得指向自己 | ✅ | ✅ | `repo://src/manifest.ts#L212-L226` |
| 依赖 `id` 不得重复 | ✅ | ✅ | 同上 |
| `legal.privacy` / `terms` / `thirdParty` 必须以 `legal/` 开头且以 `.md` 结尾 | ✅ | ✅ | `repo://src/manifest.ts#L228-L241` `repo://src/manifest.ts#L474-L486` |
| Pro 必须有 `install`；Fast 不得有 `install` / `exec` / 非 py-ts 脚本 | ✅ | —（无 `kind`） | `repo://src/manifest.ts#L155-L181` |

`permissions.secrets` 的双向校验值得单独强调：它同时禁止「声明了 secret 参数却漏登记权限」和「登记了权限却没有对应参数」两种漂移，因此 `secrets` 数组不是自由文本，而必须与 `params` 一一对应。`repo://src/manifest.test.ts#L85-L95` `repo://src/manifest.test.ts#L164-L171`

## 校验结果形态

两个校验函数返回判别联合：成功是 `{ ok: true, manifest }`，失败是 `{ ok: false, issues: string[] }`。每条 issue 被拍平成 `` `${path.join('.')}: ${message}` ``，根级错误用 `(root)` 占位（如 `schemaVersion` 字面量不匹配）。这意味着调用方拿不到结构化的字段路径，只能解析字符串或整串展示。`repo://src/manifest.ts#L248-L262` `repo://src/manifest.ts#L491-L504`

另一条对使用方至关重要的行为：**校验成功返回的是规范化后的对象，不等于输入**。zod 会填满所有 `.default()`（例如 `install.timeoutMs` 变成 `900000`、`legal.collectsPersonalData` 变成 `false`、v4 的 `scope` 变成 `'project'`），并按 zod 默认行为**丢弃 schema 未声明的字段**（两代 schema 都没有 `.strict()` 或 `.passthrough()`）。所以拼错字段名不会报错，只会静默消失。`repo://src/manifest.test.ts#L59-L68`

## v2 → v4 差异速查

| 变化 | v2 | v4 |
| --- | --- | --- |
| `kind` | `pro` / `fast`，决定能力边界 | **移除**，能力改由 `capabilities` 声明 |
| `permissions.fs` | `'none' \| 'codeRepo'` | **移除** |
| `install` | 仅 Pro 必填，可完全缺失 | **必填**，且 `script` 必须是 `.sh` |
| `capabilities` | 无 | 新增 `tools` / `skills` / `hooks` / `runtime` / `provider` / `hostApis` |
| `scope` | 无 | 新增，默认 `'project'` |
| `pricing` | 无 | 新增，`model: 'free' \| 'paid'`，无金额 |
| 包扩展名 | `.proplugin` / `.fastplugin` 与 kind 配对 | 统一 `.plugin` |
| 脚本扩展名限制 | Fast 仅 `py/ts/mts/cts` | 无 `kind`，不再限制 |
| 不变 | — | `params` / `legal` / `dependencies` / `scripts` / `permissions.exec|net|secrets` 语义完全一致 |

历史兼容策略是：v2 的 `validatePluginManifest`、`.proplugin`、`.fastplugin` 继续作为 legacy 兼容保留，**新上架只接受 v4 schema**。`repo://src/manifest.ts#L286-L289`

## 示例与测试锚点

- Fast 示例（`schemaVersion: 2` + `kind: 'fast'`）：一个 `secret` 参数 `apiToken`、`permissions.fs: 'none'`、`exec: false`、`scripts.hello → scripts/hello.py`。`repo://examples/fast-example/plugin.json#L1-L29`
- Pro 示例（`schemaVersion: 2` + `kind: 'pro'`）：`fs: 'codeRepo'` + `exec: true` + 两个 `net` 主机 + `install.mode: 'script'` 带 `verify` 与自定义 `timeoutMs: 900000`，`scripts` 用 `.sh`。`repo://examples/pro-example/plugin.json#L1-L51`
- 仓库目前**没有** v4 的示例 manifest；v4 的可用写法只由测试夹具 `baseUnified()` 固定（含 `capabilities.tools/skills/runtime/hostApis`、`scope: 'project'`、`install.script: 'install/install.sh'`）。`repo://src/manifest.test.ts#L119-L144`
- v2 测试固定了四组拒绝行为：Pro 缺 `install`、Fast 带 `install`、Fast 带 `exec`、Fast 用 `.sh` 脚本；以及 secret 默认值、未登记 secret、`legal/` 前缀、自依赖、非法 semver 范围、扩展名与 kind 错配。`repo://src/manifest.test.ts#L58-L117`
- v4 测试固定了三件事：通过后 `manifest` 里 `'kind' in manifest === false`、`'fs' in permissions === false`（默认值填充 + 未知字段丢弃的可见后果）；只接受 `.plugin`；secret 与 legal 规则仍然生效。`repo://src/manifest.test.ts#L146-L172`

## 相关页面

- [依赖声明、版本解析与统一计费模型](./dependency-and-billing-model.md) — `dependencies` 与 `pricing` 的下游语义
- [参数密文协议](./param-cipher-protocol.md) — `kind: 'secret'` 参数如何被加密存储
- [插件模型](./plugin-model.md) — pro/fast 到统一插件的模型演进
- [manifest 校验流程](../workflows/manifest-validation.md) — 打包/上架/安装侧的校验调用顺序
