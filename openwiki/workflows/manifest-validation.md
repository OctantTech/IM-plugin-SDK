---
type: "参考"
title: "工作流：manifest 校验与打包准入"
openwiki_generated: true
verified:
  - by: openwiki/0.5.2
    at: 2026-11-12T08:50:59.286Z
sources:
  - id: openwiki-source-578b99fe74582953f6faa2ba
    resource: repo://src/manifest.test.ts
  - id: openwiki-source-ee3512420182c721e479a06d
    resource: repo://src/manifest.ts
generated: { by: "openwiki/0.5.2", at: "2026-11-12T08:50:59.286Z" }
---


# 工作流：manifest 校验与打包准入

`src/manifest.ts` 对外只有四个校验入口，它们构成**两级独立的准入检查**：一级检查 `plugin.json` 的内容（`validatePluginManifest` / `validateUnifiedPluginManifest`），一级检查包文件名（`validatePackageFileName` / `validateUnifiedPackageFileName`）。两级之间没有任何函数把 manifest 和文件名接起来——manifest 校验不接收文件名，文件名校验也不接收 manifest，调用方必须自己把两级都跑一遍。`repo://src/manifest.ts#L248-L278` `repo://src/manifest.ts#L491-L517`

字段级语义（每个字段的取值范围、默认值、两代差异）不在本页重复，见 [manifest 字段与 capabilities 参考](../concepts/manifest-and-capabilities.md)；本页只讲「一次校验到底发生了什么、失败长什么样、调用方该怎么用」。`repo://src/manifest.ts#L113-L154` 的字段定义与 `repo://src/manifest.ts#L390-L431` 的 v4 字段定义是那页的主题。

## 全流程：四个阶段

```mermaid
flowchart TD
  raw["原始 plugin.json 对象（调用方已 JSON.parse）"] --> pick{"调用方自己读 schemaVersion 选入口"}
  pick -- "2" --> p2["pluginManifestSchema.safeParse"]
  pick -- "4" --> p4["unifiedPluginManifestSchema.safeParse"]
  p2 --> base["阶段1 结构解析：逐字段校验 + 填充默认值 + 剥离未知字段"]
  p4 --> base
  base -- "字段级失败" --> acc["阶段3 汇总 issues"]
  base -- "字段级通过" --> sub["阶段2a 子 schema superRefine：param 与 install"]
  sub --> top["阶段2b 顶层 superRefine：kind 能力、params 与 secrets、依赖、legal"]
  top -- "有交叉错误" --> acc
  top -- "无错误" --> ok["ok true：返回规范化 manifest"]
  acc --> fmt["阶段4 字符串化：path.join('.') 或 (root)，拼成 path 冒号空格 message"]
  fmt --> fail["ok false：issues 字符串数组"]
  ok --> gate{"阶段5 包文件名准入"}
  fail --> stop["拒绝上架 / 打包 / 安装"]
  gate -- "后缀不匹配" --> stop
  gate -- "后缀匹配" --> accept["准入通过"]
```

图：一次「上架/打包准入」的完整路径。阶段 1–4 在一个 `safeParse` 调用内完成，阶段 5 是一次完全独立的函数调用。

### 阶段 1：结构解析（`safeParse`）

校验器把 `raw: unknown` 直接交给 `schema.safeParse`，不做任何预处理。这一阶段的输出对下游有两个副作用，都是**静默**的：默认值被填满（`legal` 三份路径、`permissions` 整体默认对象、`install.timeoutMs` 默认 15 分钟等），未声明字段被剥离。`repo://src/manifest.ts#L252-L262` `repo://src/manifest.ts#L494-L504`

因为顶层是普通 `z.object`（非 `.strict()`），拼错的字段不会报错：`permissions` 写成 `permission` 时，`permissions` 吃默认值、原文里显式写下的权限被丢掉，结果仍然是 `ok: true`——这正是 [defects](../quality/defects.md) 里 DEF-010 记录的门禁缺口，也是本阶段最需要调用方警惕的行为。`repo://src/manifest.ts#L113-L154` `repo://src/manifest.ts#L143-L148`

### 阶段 2a：子 schema 的自带 `superRefine`

`params[]` 与 `install` 不是纯结构对象，它们各自带一条 `superRefine`，作为父级解析的一部分执行：

| 子 schema | 规则 | 最终 issue 路径 |
| --- | --- | --- |
| `pluginParamSchema` | `kind: 'secret'` 不允许 `default` | `params.<i>.default` |
| `pluginParamSchema` | `type: 'select'` 必须给 `options` | `params.<i>.options` |
| `pluginInstallSchema`（v2） | `mode !== 'bundle'` 必须给 `script` | `install.script` |
| `pluginInstallSchema`（v2） | `mode !== 'script'` 必须给 `bundle` | `install.bundle` |
| `unifiedPluginInstallSchema`（v4） | `script` 必须以 `.sh` 结尾（`.refine`） | `install.script` |
| `unifiedPluginInstallSchema`（v4） | `mode: 'script+bundle'` 必须给 `bundle` | `install.bundle` |

关键点是**路径被父级前缀化**：子 schema 里 `ctx.addIssue({ path: ['default'] })` 最终呈现为 `params.0.default`，`path: ['script']` 呈现为 `install.script`。`repo://src/manifest.ts#L37-L62` `repo://src/manifest.ts#L100-L111` `repo://src/manifest.ts#L300-L326` `repo://src/manifest.test.ts#L85-L95`

### 阶段 2b：顶层 `superRefine` 的交叉校验

顶层 `superRefine` 只在字段级解析全部通过之后追加错误，并按写死的顺序跑四组（v2）/三组（v4）检查。这个顺序决定了 `issues` 数组里错误出现的先后，对同一份输入是稳定的，但调用方不应把它当作逻辑契约。`repo://src/manifest.ts#L155-L242` `repo://src/manifest.ts#L432-L487`

| 组 | v2 | v4 | issue 路径 |
| --- | --- | --- | --- |
| kind 能力边界 | Pro 必须有 `install`；Fast 不允许 `install`、不允许 `permissions.exec`、`scripts.*` 只允许 `.py/.ts/.mts/.cts` | **无此组** | `install`、`permissions.exec`、`scripts.<name>` |
| 参数唯一 | `params[].key` 不得重复 | 同 v2 | `params.<i>` |
| secret 与 `permissions.secrets` 双向一致 | secret 参数必须登记；登记的条目必须有对应 secret 参数 | 同 v2 | `params.<i>` / `permissions.secrets` |
| 依赖 | 不能依赖自己；`id` 不得重复 | 同 v2 | `dependencies.<i>` |
| legal 路径 | 三份文档都必须以 `legal/` 开头、`.md` 结尾 | 同 v2 | `legal.privacy` / `legal.terms` / `legal.thirdParty` |

两条值得单独记的语义：

- **v4 没有 kind 分支**，因此 v2 那套「Pro 必须装、Fast 不许装/不许 exec/脚本只能 py 与 ts」的能力边界规则在 v4 中**没有任何等价物**；v4 把「必须有安装」变成了字段级必填（`install` 不可省略、`script` 必须是 `.sh`），把执行能力转移到了 `capabilities` 与 `permissions.exec`。`repo://src/manifest.ts#L150-L181` `repo://src/manifest.ts#L297-L320` `repo://src/manifest.ts#L427-L431`
- **secret 一致性的两个方向落在不同路径上**：manifest 声明了 secret 参数却没登记时，错误指向 `params.<i>`；`permissions.secrets` 里有条目却没有对应 secret 参数时，错误指向 `permissions.secrets`（不带下标）。做错误高亮/定位时不能只按一个字段处理。`repo://src/manifest.ts#L183-L210` `repo://src/manifest.ts#L432-L459`

### 阶段 3–4：issue 字符串化

`parsed.error.issues` 被直接映射成字符串数组，格式**固定**为 `` `${path}: ${message}` ``：

- `path` 是 zod issue 的 `path` 数组用 `.` 连接（`params.0`、`permissions.secrets`、`scripts.build`、`legal.privacy`）；
- `path` 为空数组时（例如整个输入不是对象、`schemaVersion` 之类的根级断言没有可指字段）用 `(root)` 占位；
- `message` 是 schema 里写死的中文文案，部分带插值（`参数 key 重复：${param.key}`、`secret 参数 ${param.key} 必须声明在 permissions.secrets`）。`repo://src/manifest.ts#L255-L262` `repo://src/manifest.ts#L497-L504`

因此 issue 列表里**没有错误码、没有字段类型、没有 severity**：唯一的机器可读前缀是 `(root)` 或点分路径，其余全是给人看的自然语言。`repo://src/manifest.ts#L248-L249` `repo://src/manifest.ts#L491-L492`

### 阶段 5：包文件名准入（独立调用）

```ts
const ext = expectedPackageExtension(kind);            // .proplugin / .fastplugin
if (!fileName.toLowerCase().endsWith(expected)) return { ok: false, issue: `包文件名必须以 ${expected} 结尾（当前：${fileName}）` };
```

`repo://src/manifest.ts#L264-L278` `repo://src/manifest.ts#L506-L517`

这一级的语义比 manifest 校验窄得多，也更需要调用方补位：

- 判据只有**大小写不敏感的后缀匹配**——`demo.PROPLUGIN` 通过，`demo.proplugin.zip` 也通过；不检查文件名与 `id` 是否一致，不检查包内是否真有一个 `plugin.json`。
- 返回值是**单个** `issue: string`（不是数组），且不带 `path:` 前缀，与本页前面的 issue 格式不同构。
- `validatePackageFileName(fileName, kind)` 通过 `PLUGIN_PACKAGE_EXTENSIONS[kind]` 查表；若在类型之外传入了未知 `kind`，映射为 `undefined`，得到的是「包文件名必须以 undefined 结尾」这种无意义文案，而不是参数错误。`repo://src/manifest.ts#L18-L21` `repo://src/manifest.ts#L264-L266`
- v4 版本没有 `kind` 参数，只认 `.plugin`；`.proplugin` / `.fastplugin` 在 v4 入口一律被拒（测试固定了这两种拒绝）。`repo://src/manifest.ts#L280-L289` `repo://src/manifest.test.ts#L158-L162`

## 调用方应如何消费

`validatePluginManifest` / `validateUnifiedPluginManifest` 都是纯函数：不做文件 IO、不读磁盘、不 `JSON.parse`、不检查 `PLUGIN.MD` 或 `legal/*.md` 是否真的存在，也不缓存任何状态。它们只回答「这个内存里的对象是否符合 schema」。这决定了宿主侧的接入清单：`repo://src/manifest.ts#L248-L262` `repo://src/manifest.ts#L1-L11`

| 步骤 | 调用方责任 | 原因 |
| --- | --- | --- |
| 1. 读文件并 `JSON.parse` | 自己 `try/catch` | SDK 只接收已经解析好的对象；JSON 语法错误根本进不到 `issues` 列表 |
| 2. 读 `schemaVersion` 选入口 | 自己分派 2 / 4，未知版本自己拒绝 | 仓库里没有按版本自动选校验器的函数，两代入口都不带 `@deprecated`，见 [defects](../quality/defects.md) DEF-002 |
| 3. 校验 manifest | 调对应入口，`ok: false` 时**整列表**展示 | 一次 `safeParse` 会尽量累积错误，逐条修复比重跑一次更快；但字段级失败会先于交叉校验暴露，修完后必须重跑 |
| 4. 用**返回的** manifest 做后续决策 | 不要继续用原始 JSON | 返回值已填默认值、剥离未知字段（v4 校验后 `'kind' in manifest === false`、`'fs' in permissions === false`），原始 JSON 与它的可选性语义不同 |
| 5. 单独跑文件名校验 | 两个门都要跑 | 没有函数把 manifest 与文件名交叉，`kind: 'fast'` 的 manifest 配 `demo.proplugin` 可以分别通过 |
| 6. 依赖范围只到声明层 | 解析/lock/计费另走 `resolveDependencyGraph` | 本阶段只验 `validRange`、自依赖、`id` 重复，不做版本求解，见 [依赖声明、版本解析与统一计费模型](../concepts/dependency-and-billing-model.md) |

关于第 3 步的 error 消费方式，可以落成三条具体建议：

- **整列展示**，不要 `issues[0]` 就返回——同一次校验里 `kind` 能力、secret 一致性、依赖重复、legal 路径可能各有错误。
- 需要机器分支时，只能从第一条 ASCII `": "` 之前提取路径前缀（文案里的中文冒号是 `：`，不会与分隔符混淆），或对固定文案做整串比较；没有 `code` 字段可用。
- `(root)` 出现时基本意味着输入不是对象（`null`、字符串、数组），属于调用方传参错误，而不是 manifest 内容错误。

## 改动这个工作流时

- 新增**单字段/单元素内部**的约束（如某种参数类型必须带 `placeholder`）：加到对应的子 schema `superRefine` 里，路径相对该元素书写，父级会自动前缀化。
- 新增**跨字段**约束（如某能力必须配某权限）：加到两代顶层 `superRefine`；两代 schema 的这份代码是**各自独立的副本**，一改就要改两处，否则 v2 legacy 与 v4 的准入规则会漂移。
- 新增错误必须遵守 `path` + `message` 的既有形状；改文案等于改对外字符串契约（宿主可能按整串展示或匹配），且目前没有任何用例锁住 issue 的**字符串格式**——`src/manifest.test.ts` 只断言 `ok` 的真假与规范化后的字段值。`repo://src/manifest.test.ts#L58-L117` `repo://src/manifest.test.ts#L146-L171`
- 想一次性消除「未知字段静默剥离」与「没有 schemaVersion 分发器」这两个缺口，改动点分别在顶层 schema 的 strict 化与本文件新增的分发函数上，方案与判定方法记录在 [defects](../quality/defects.md) 的 DEF-010 与 DEF-002。

## 被测试钉住的契约

`src/manifest.test.ts` 的 8 个用例是这个工作流的可执行说明，覆盖：合法 Pro/Fast 通过且默认值已填、Pro 缺 `install`、Fast 带 `install`/`exec`/非 py-ts 脚本被拒、secret 未登记与 secret 带默认值被拒、legal 非 `legal/*.md` 被拒、自依赖与非 semver 范围被拒、扩展名与 `kind` 必须一致；v4 侧额外断言「通过后无 `kind`、无 `permissions.fs`」「只接受 `.plugin`」「secret 与 legal 规则与 v2 同」。`repo://src/manifest.test.ts#L58-L117` `repo://src/manifest.test.ts#L146-L171`

未被任何用例覆盖但本页描述过的分支（参数 key 重复、`permissions.secrets` 反向缺失、install 的 `script`/`bundle` 互斥、v4 `.sh` 与本 bundle 规则、issue 字符串格式本身）在 [测试现状与验证策略](../testing/test-strategy.md) 的覆盖矩阵里列为空白，改动这些路径时测试全绿不代表行为正确。
