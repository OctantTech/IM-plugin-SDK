---
type: 缺陷记录
title: 当前已知缺陷（Open Defects）
description: 逐条登记 SDK 当前仍未修复的 26 条缺陷（DEF-001 ~ DEF-026），按七列格式覆盖现象、影响、行级证据、状态与建议动作，并给出发布门禁、上架校验、依赖结算、存量密文、示例照抄五条主线的分诊结论。
tags: [defects, quality, release, manifest-validation, dependency-resolution, param-crypto, sm4, examples]
sources:
  - id: openwiki-source-f2608d0d515da097485b6ec5
    resource: repo://.github/workflows/publish.yml
  - id: openwiki-source-ea70eb6c045047448e446296
    resource: repo://.gitignore
  - id: openwiki-source-3483be40aa2f70e9dbd3af2d
    resource: repo://examples/fast-example/plugin.json
  - id: openwiki-source-b6a7ea66d1ecbf64ce4ded17
    resource: repo://examples/fast-example/PLUGIN.md
  - id: openwiki-source-cd40a01775df09365921d0aa
    resource: repo://examples/pro-example/install/install.sh
  - id: openwiki-source-f18629f08755ffd0c4e4ad41
    resource: repo://examples/pro-example/install/verify.sh
  - id: openwiki-source-8473ba528e7d34c0b946b44c
    resource: repo://examples/pro-example/plugin.json
  - id: openwiki-source-1397a289aafd1a54c5bb8ff1
    resource: repo://examples/pro-example/PLUGIN.md
  - id: openwiki-source-5b54a58d1b51cd490b0e7162
    resource: repo://package.json
  - id: openwiki-source-23775c3de52f3ab95a13cb8b
    resource: repo://README.md
  - id: openwiki-source-f85f098659802a1426928b04
    resource: repo://scripts/generate-keys.ts
  - id: openwiki-source-eca1ad01332e235288c1dbb7
    resource: repo://src/crypto.test.ts
  - id: openwiki-source-e6509e1fe62e435df9208376
    resource: repo://src/crypto.ts
  - id: openwiki-source-1fdced531905fc4fcbb77212
    resource: repo://src/dependencies.test.ts
  - id: openwiki-source-baab5e3b3eb4afb62964097b
    resource: repo://src/dependencies.ts
  - id: openwiki-source-d1fbef09192ffbab6eff0bc2
    resource: repo://src/index.ts
  - id: openwiki-source-578b99fe74582953f6faa2ba
    resource: repo://src/manifest.test.ts
  - id: openwiki-source-ee3512420182c721e479a06d
    resource: repo://src/manifest.ts
  - id: openwiki-source-5e670a50335f45092917c66c
    resource: repo://src/sm4.test.ts
  - id: openwiki-source-64ec8f980237b1cde002988e
    resource: repo://src/sm4.ts
  - id: openwiki-source-493ba14a90823e29eec8dfdf
    resource: repo://tsconfig.build.json
  - id: openwiki-source-98d5ddb014a0fd4d678f6f2a
    resource: repo://tsconfig.json
  - id: openwiki-source-fbadcd8591b65031efaaedce
    resource: repo://vitest.config.ts
generated: { by: "openwiki/0.5.2", at: "2026-11-18T07:40:41.930Z" }
verified:
  - by: openwiki/0.5.2
    at: 2026-11-18T07:40:41.930Z
---

# 当前已知缺陷（Open Defects）

这张表登记**当前仍未修复**的问题。历史修复（含 `待确认` 候选）在 [历史 Bug 修复记录](/openwiki/quality/bug-history.md)，两页用 `DEF-xxx` / `BUG-xxx` 互相引用：条目一旦修复，本页把 `状态` 改成 `fixed` 并注明修复提交，同时在历史页追加一条 `BUG-xxx`，**不删除本页记录**。

## 摘要

| 项 | 值 |
| --- | --- |
| 当前开放缺陷 | **26 条**（`DEF-001` ~ `DEF-026`） |
| P0 | **0 条**（没有“已在生产损坏数据 / 可直接越权”的证据） |
| P1 | **7 条**（`DEF-001` `DEF-005` `DEF-010` `DEF-014` `DEF-015` `DEF-025` `DEF-026`） |
| P2 | **14 条**（`DEF-002` `DEF-007` `DEF-008` `DEF-009` `DEF-011` `DEF-012` `DEF-013` `DEF-016` `DEF-017` `DEF-018` `DEF-021` `DEF-022` `DEF-023` `DEF-024`） |
| P3 | **5 条**（`DEF-003` `DEF-004` `DEF-006` `DEF-019` `DEF-020`） |
| 已修复（本页内） | 0 条（历史页另有 `BUG-006` 一条有提交证据的修复，见下） |
| 最近核对时间 | 2026-11-18（基准 HEAD = `3a06486f`；上一轮记录于 2026-11-12，基准为 `38afc607`） |

**一句话结论**：SDK 的算法层与 schema 主干是自洽且有向量/用例锚定的（见 [SM4 与 GCM 实现](/openwiki/architecture/sm4-gcm-implementation.md)），真正的风险集中在**四处“契约边界”**——(1) **发布门禁只拦类型与用例、不拦产物**：`publish.yml` 不跑 `bun run build`、仓库也没有 lockfile，`dist` 又是 `main`/`types`/`exports` 的唯一指向（`DEF-025` `DEF-026`）；(2) 校验器对“像对了但没有效”的输入一律放行（未知字段、版本号、`hostApis`）；(3) 依赖解析的版本冲突回退路径会把不可达节点算进 `order` / `lock` / `billing`；(4) 密钥与重放防护把关键一半留在 SDK 之外（nonce、KEK 轮换）。另有 3 条文档/示例类缺陷，会让照抄 README 或 `examples/` 的开发者第一分钟就踩空。

## 严重级别判据

| 级别 | 本页的判定标准 | 例子 |
| --- | --- | --- |
| P0 | 已在正常路径上损坏数据、可直接越权或泄露明文；需要立刻停止发布 | 本页无 |
| P1 | 会让**发布/上架门禁判错**、**账单/安装结果错**、或**存量密文不可读**；对外承诺（README/示例）与代码不一致且第一眼就会失败 | `DEF-025`（发布不构建）、`DEF-026`（无 lockfile）、`DEF-005`（孤儿进 billing）、`DEF-010`（未知字段静默剥离）、`DEF-014`（重放窗口）、`DEF-015`（KEK 无环）、`DEF-001`（README 导不存在的符号） |
| P2 | 有明确触发条件、后果可解释但需要特定输入/配置；或安全相关的“另一半”由外部承担且没有补偿校验 | `DEF-011`（semver 判定不一致）、`DEF-012`（`hostApis` 无交叉校验）、`DEF-024`（示例 fail-open） |
| P3 | 只影响提示文案、错误语义、可读性或死代码；不改变正常路径行为 | `DEF-004`（双 `continue`）、`DEF-006`（消息里范围重复） |

## 缺陷清单

| ID | 严重级别 | 现象 | 影响范围 | 证据 | 状态 | 建议动作 |
| --- | --- | --- | --- | --- | --- | --- |
| DEF-001 | P1（README 是唯一的第一入口，照抄即编译失败；README 首段与 `package.json` 描述同时承诺了不存在的“工具/Provider/Runtime 定义与宿主 API 类型”，属于对外契约破坏） | README 第 15 行的用法示例写 `import { definePlugin, defineTool } from '@octanttech/plugin-runtime-sdk'`，第 3 行把 SDK 定位为“提供插件 manifest 校验、工具/Provider/Runtime 定义、脚本协议与宿主 API 类型”，`package.json` 的 `description` 也写“工具定义”；但 `src/index.ts` 只有 4 行 `export *`（crypto / dependencies / manifest / sm4），全仓 `definePlugin`、`defineTool` 零匹配（`defineProvider` / `defineRuntime` 同样为零）。消费方按 README 写第一行 import 就报 “no exported member”，而且没有任何宿主 API 类型可用来给插件签名。注意：包名已由 `BUG-006` 从 `@intematrix-background/plugin-sdk` 改为 `@octanttech/plugin-runtime-sdk`，导入路径本身现在有效，**缺的只是被导入的符号与类型** | 公共 API 面（[类型导出面与公共 API](/openwiki/architecture/public-api-surface.md)）；插件开发者入口文档；宿主侧“能力契约”没有任何类型约束，只能靠 `capabilities.hostApis` 这批枚举字符串 | `repo://README.md#L3-L16` `repo://package.json#L31-L31` `repo://src/index.ts#L1-L4` | open | 二选一并做出决定：要么实现 `definePlugin` / `defineTool`（薄 builder，返回已校验的 manifest / tool 描述），要么把 README 示例、首段定位与 `package.json` 描述改成真实导出（`validateUnifiedPluginManifest` 等）。判定方法：`bun run check-types` 加一个 `import { definePlugin } from '.'` 的编译用例，让它持续报错直到补齐 |
| DEF-002 | P2（两代 schema 并列但没有分派器，宿主选错入口会拿到“看起来合法”的结果，属于兼容性缺口） | v2 校验器 `validatePluginManifest` 与 v4 校验器 `validateUnifiedPluginManifest` 同时导出，谁都没有 `@deprecated`，仓库里**不存在**按 `schemaVersion` 自动选择校验器的函数；同一份 `plugin.json` 交给错误的入口，得到的是“另一代 schema 的必填项/字面量不匹配”一类报错（例如把 v4 manifest 交给 v2 入口，`schemaVersion: 4` 会撞上 `z.literal(2)`），调用方必须自己先读字段 | `src/manifest.ts` 全部校验路径；宿主上架/安装入口；[宿主平台契约](/openwiki/integrations/host-platform.md) 的接入检查清单第 1 条 | `repo://src/manifest.ts#L244-L262` `repo://src/manifest.ts#L489-L504` `repo://src/manifest.ts#L280-L289` | open | 增加 `validatePluginManifestAuto(raw)`：读 `schemaVersion` 分派到 v2 / v4，未知版本回 `unsupported_schema_version`；在 v2 符号上加 `@deprecated`。补一条用例覆盖 2 / 4 / 3（未知）三个取值 |
| DEF-003 | P3（只影响错误提示的准确性，不改变校验结果） | v2 的 `install` 约束里，`mode` 只允许 `script` / `bundle` / `script+bundle`，但 `bundle` 缺失时的报错文案是“install 模式需要 bundle/toolchain”。manifest 里**根本没有 `toolchain` 字段**（v2 与 v4 都没有），文案暗示的另一种写法不存在；作者会去找一个不存在的字段 | `pluginInstallSchema` 的 `superRefine`；Pro 插件作者的排障路径 | `repo://src/manifest.ts#L82-L111` | open | 把文案改成 “install 模式需要 bundle”，并同步 v4 的 `script+bundle` 分支；如果确实计划支持“自带工具链”声明，先在 schema 里加字段再改文案 |
| DEF-004 | P3（死代码，无运行时差异；但会误导维护者以为这里有两段不同逻辑） | `resolveDependencyGraph` 的“重新选版本后继续”分支末尾连着两条 `continue;`，第二条永远不可达 | `src/dependencies.ts` 冲突回退分支；代码可读性 | `repo://src/dependencies.ts#L170-L174` | open | 删除第二条 `continue;`。清理时与历史页 `BUG-005`（同一处、标 `待确认`）互相引用，记为“非修复性清理” |
| DEF-005 | P1（后果直接落到账单与落库 lock：多收钱、多记一个不该装的依赖；而这条路径在仓内**没有成功重选的用例**，回归不会被发现） | “已选版本不满足新范围 → 在所有版本里找同时满足所有约束的最高版本”这个成功分支只做两件事：`chosen.set(...)` 与 `syncChildren(stacked)`（把**新**版本的子依赖入队）。它**不清理**旧版本已经 `chosen` 的子节点，也不从队列里撤回旧子依赖；结束后 `nodes` 由 `chosen` 全量构建，拓扑排序遍历所有 `chosen` 条目，因此“旧版本带来、新版本不再需要”的节点仍然进入 `order` / `lock` / `billing.dependencies` 并参与 `totalCents`，只是 `depth` 回填阶段因为它们从主插件不可达而保持 0。触发条件：两个调用方对同一插件给出不同范围，且交集解不同于首次选择（例如先按 `^2.0.0` 选中 B@2.x，随后另一个依赖只要 `^1.0.0`，交集落在 B@1.x） | 依赖解析的全部输出：`order`（按序安装）、`lock`（复现安装）、`billing`（订单金额）；[依赖与计费模型](/openwiki/concepts/dependency-and-billing-model.md) 差异表第 3 条 | `repo://src/dependencies.ts#L151-L175` `repo://src/dependencies.ts#L201-L212` `repo://src/dependencies.ts#L216-L228` `repo://src/dependencies.ts#L252-L261` | open | 重选成功后按“最终 `chosen` 图”重建可达集：从 `rootId` 做一次 DFS，丢弃不可达的 `chosen` 条目与其 `constraints`，再算 `order` / `lock` / `billing`；或在重选时先移除该插件子节点的 `chosen` 记录再重新入队。补一条“成功重选 + 旧子依赖必须消失”的用例（当前 7 条用例只覆盖冲突失败分支）`repo://src/dependencies.test.ts#L120-L138` |
| DEF-006 | P3（只影响 `message` / `detail.ranges` 的可读性，判定结果正确） | 冲突分支先把 `item.range` 推进 `ranges`，随后构造候选与文案时又用 `[...ranges, item.range]` 拼一次，于是“谁要求了什么”里当前这条范围会重复出现（`^1.0.0 / ^1.0.0 / ...`）。候选过滤因为重复同一条范围而不受影响 | `version_conflict` 的 `message` 与 `detail.ranges`；宿主侧错误展示 | `repo://src/dependencies.ts#L151-L169` | open | 用 `ranges`（已含本条）替换 `[...ranges, item.range]` 两处；用例断言 `detail.ranges` 不含重复项 |
| DEF-007 | P2（注释承诺的“可选依赖装不上只警告”对一类最常见的手写错误不成立，会让“可选”变成整单失败） | 非法 semver 范围的检查排在 `optional` 降级判断**之前**：只要 `validRange(item.range)` 为 null 就直接返回 `{ ok:false, code:'invalid_range' }`，即使该依赖声明了 `optional: true`。而“不存在”“无匹配版本”两种失败会降级为 warning。因此同一个“可选依赖装不上”的说法在三种失败下行为不一致 | `resolveDependencyGraph` 失败语义（6 值封闭 union）；`plugin.json` 里写错范围的插件整体装不上 | `repo://src/dependencies.ts#L142-L148` `repo://src/dependencies.ts#L8-L8` `repo://src/dependencies.test.ts#L155-L164` | open | 二选一：把 `invalid_range` 也纳入 optional 降级，或把顶部注释改成“范围非法属声明错误，硬失败”。补一条 `optional + 非法范围` 的用例把选定语义钉住 |
| DEF-008 | P2（会让免费插件被收费或付费插件免费；测试之所以通过只是夹具默认 `priceCents: 0`） | `totalCents` 只对 `priceCents` 求和，`licenseType` 完全不参与。目录数据里 `licenseType: 'free'` 但 `priceCents > 0` 时仍会计费；反之 `perpetual` 填 0 就不收费。`CatalogPlugin` 的两个字段之间没有任何一致性校验 | 订单金额 `billing.totalCents`；`CatalogLookup` 的目录数据契约；计费模型差异表第 1 条 | `repo://src/dependencies.ts#L275-L277` `repo://src/dependencies.ts#L22-L28` `repo://src/dependencies.test.ts#L4-L23` | open | 在 `resolveDependencyGraph` 内对 `licenseType === 'free' && priceCents > 0` 报警告或直接拒绝（`invalid_catalog`）；或把 `totalCents` 改成按 `licenseType` 判定。补一条“free 但 priceCents 非 0”的用例 |
| DEF-009 | P2（`perInstallConsumption` 是扣减依据，已拥有的 `install_pack` 仍会被扣次数；注释未说明这与“已拥有不重复收费”是两回事） | `perInstallConsumption` 对所有 `licenseType === 'install_pack'` 的节点写 1，不做 `owned` 过滤（`owned` 只作用于 `totalCents`）。所以“已购买该按次数授权插件”的用户在重装时不会多付钱，但会被再扣一次安装次数；同时 SDK 不校验剩余次数是否够，也不处理并发 | `billing.perInstallConsumption`；宿主扣减逻辑；计费模型差异表第 6 条 | `repo://src/dependencies.ts#L278-L281` `repo://src/dependencies.ts#L97-L97` | open | 明确语义：若“已拥有仍需扣次数”是业务规则，就写进顶部注释与计费页；否则在生成 `perInstallConsumption` 时跳过 `owned.has(pluginId)`。补用例分别断言两种语义 |
| DEF-010 | P1（上架门禁对“拼错的字段”零反馈：校验通过、能力却被丢掉，问题只在用户装上插件后暴露，且没有 warning 通道可查） | 两代 manifest schema 都用默认的 `z.object`（非 `.strict()`、非 `.passthrough()`），因此**未知字段被静默剥离**，且没有任何 warning。典型触发：把 `permissions` 写成 `permission`、把 v4 的 `capabilities` 的 `tools` 写成 `tool`、或给 v2 manifest 加一个 v4 字段。第一种情况下 `permissions` 直接吃默认值（`exec:false`、`net:[]`、`secrets:[]`），`plugin.json` 原文里显式声明的权限被丢掉；最后一种情况下字段消失而 `ok: true` | `validatePluginManifest` / `validateUnifiedPluginManifest` 的所有调用方（打包、上架、安装三处共用）；v4 的 `capabilities` / `permissions` / `install` 三个“写错就等于没写”的字段 | `repo://src/manifest.ts#L113-L154` `repo://src/manifest.ts#L390-L431` `repo://src/manifest.ts#L252-L262` `repo://src/manifest.ts#L494-L504` | open | 给两代顶层 schema 加 `.strict()`（未知键直接报 `unrecognized_keys`），或至少在 `ManifestValidationResult` 里加 `warnings: string[]` 并回显被剥离的键名。补负向用例：`permission`（少 s）必须失败 |
| DEF-011 | P2（通过上架校验的版本号可能不是合法 semver，于是它永远解析不到，或作为依赖时被静默排除） | `version` 只用正则 `/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/` 校验，从不调用 `semver.valid()`；正则比 semver 宽松（允许前导零如 `01.0.0`、允许多点预发布标识如 `1.0.0-a..b`）。而 `dependencies.ts` 完全按 semver 语义工作（`validRange` 校验**范围**，`maxSatisfying` 在目录版本上选版本）。另一侧 `CatalogVersion.version` 与 `CatalogPlugin.versions` 完全没有校验，非法版本会被 `maxSatisfying` 直接忽略 → 表现为 `no_matching_version` | manifest 的 `version`（v2 / v4）；依赖解析的选版本；上架审核 | `repo://src/manifest.ts#L24-L24` `repo://src/manifest.ts#L118-L118` `repo://src/manifest.ts#L394-L394` `repo://src/dependencies.ts#L142-L148` `repo://src/dependencies.ts#L176-L188` | open | 把 `version` 的校验改成 `z.string().refine((v) => semver.valid(v) !== null)`（与 `pluginDependencySchema` 用 `validRange` 的做法统一）；在 `resolveDependencyGraph` 入口过滤/拒绝非法目录版本。补用例：`01.0.0` 必须被 manifest 拒绝；目录里放非法版本时给出可诊断的错误 |
| DEF-012 | P2（越权风险取决于宿主是否只信 `hostApis`；SDK 侧本可一次性堵住） | v4 的 `capabilities.hostApis` 是独立枚举（`files` / `exec` / `secrets` / `apiKeys` / `events` / `runtime`），与 `permissions` 之间**没有任何交叉校验**：`hostApis: ['exec']` 而 `permissions.exec: false`、`hostApis: ['secrets']` 而 `permissions.secrets: []` 都能通过校验。superRefine 只覆盖 secret 参数一致性、法律文档路径、自依赖与重复依赖 | `unifiedPluginManifestSchema` 与所有依赖它做沙箱策略翻译的宿主代码；[宿主平台契约](/openwiki/integrations/host-platform.md) “跨端互操作风险点”第 5 条 | `repo://src/manifest.ts#L376-L388` `repo://src/manifest.ts#L425-L425` `repo://src/manifest.ts#L432-L487` | open | 在 v4 superRefine 里加一致性规则：`hostApis` 含 `exec` 必须 `permissions.exec === true`；含 `secrets` 必须 `permissions.secrets.length > 0`；`hostApis` 出现 `files` 时要求声明文件访问范围（当前 v4 无 `fs` 字段，需要先补设计）。补对应负向用例 |
| DEF-013 | P2（同一个 `envKey` 被两个参数共用时，宿主注入环境变量会互相覆盖；secret 值可能落到另一个参数名下） | `pluginParamSchema` 允许可选 `envKey`，但没有跨参数的唯一性约束：`superRefine` 只检查 `key` 是否重复、secret 是否登记在 `permissions.secrets`。两份声明 `envKey: 'MAVEN_TOKEN'` 的参数都能通过，任何“按 `envKey` 注入”的宿主实现都会静默覆盖 | v2 / v4 共用的 `params` 校验；宿主环境变量注入路径 | `repo://src/manifest.ts#L50-L53` `repo://src/manifest.ts#L183-L201` `repo://src/manifest.ts#L432-L450` | open | 在 superRefine 里收集 `envKey` 并报重复；同时校验 `envKey` 不与其它已声明键冲突。补一条“两个参数同 `envKey`”的负向用例 |
| DEF-014 | P1（防重放只剩“时间窗口”一条腿，窗口内原样重放会被接受；这是密文协议的安全目标之一，不是可选项） | `decryptParamPayload` 只校验载荷结构（`pluginId` / `key` / `value` / `ts` 四字段类型）与时间窗（默认 ±2 分钟、双向），**没有任何 nonce 字段或去重逻辑**；注释直接写明“nonce 由 API 层用 Redis 校验”。因此同一份 SM2 密文在窗口内被原样重发是**通过**的，SDK 也不提供 nonce 生成、存储或比对 API。另有一层：payload 里的 `pluginId` 只是被解出来返回，SDK 没有“期望的 pluginId”入参，不会替调用方比对“这份密文是不是发给这个插件的” | `Sm2Keyring.decryptParamPayload` 的所有调用方（宿主 API 层）；参数密文协议的安全边界；[参数密文协议](/openwiki/concepts/param-cipher-protocol.md) 的“三层校验” | `repo://src/crypto.ts#L101-L124` `repo://src/crypto.ts#L140-L149` `repo://src/crypto.test.ts#L40-L69` | open | 在 SDK 内给出可用的半成品：`decryptParamPayload` 增加 `{ expectedPluginId?, nonceStore? }`，强制比对 `pluginId`，并把 `nonce` 纳入载荷形状（可选、兼容旧载荷）；同时补“同密文重复提交”的测试骨架（用内存 store 即可，不引入 Redis 依赖）。至少在 README / 协议页把“窗口内重放可通过”写成显式要求 |
| DEF-015 | P1（KEK 是落库密文的唯一根：轮换/误换就是存量全量不可读，而唯一的密钥生成脚本会顺手把 KEK 一起换掉） | 落库层与传输层不对称：SM2 有**密钥环**（多把私钥按 `keyId` 选），KEK **没有环**。`ParamSecretBox` 实例只绑定一份 KEK 与一个 id；`decrypt()` 虽然用记录里的 `cipherKeyId` 计算派生 label 与包裹 AAD，但**不会**按它去挑另一把 KEK。所以换 `PLUGIN_PARAM_KEK`、甚至只换 `PLUGIN_PARAM_KEK_ID`（KEK 不变），旧记录一律返回 `null`（不是报错，排障时极易误判成数据损坏）。仓库内没有重加密迁移工具、没有按 `cipherKeyId` 分派 KEK 的代码、也没有相关测试。`bun run keys` 一次同时产出 SM2 密钥对与 KEK，为了轮换 SM2 而重跑它就会把 KEK 一起换掉 | `ParamSecretBox.encrypt/decrypt`；`plugin_params` 全部 secret 值；宿主解密调用方与迁移脚本；[密钥管理](/openwiki/operations/key-management.md) 的“KEK 轮换：没有环，只能重加密” | `repo://src/crypto.ts#L209-L256` `repo://src/crypto.test.ts#L84-L92` `repo://scripts/generate-keys.ts#L15-L24` | open | 引入 `ParamSecretBoxRing`：`Map<keyId, Uint8Array>` + `activeKeyId`，`decrypt()` 按 `record.cipherKeyId` 选 KEK，`encrypt()` 用 active；密钥生成脚本拆成 `--sm2` / `--kek` 两个子命令，避免误换。补用例：两把 KEK、旧 id 记录仍可解、新写入用新 id |
| DEF-016 | P2（轮换窗口只有下界（≥2 分钟）没有上界；前端拿不到“该用哪把公钥”的权威信号） | `Sm2Keyring` 构造参数 `activeKeyId` 被保存为私有字段，但类内**没有任何读取点**：不传 `keyId` 时固定取 `keys[0]`，“当前私钥”由数组顺序隐式定义。环内密钥数量不设上限、不按时间淘汰（“只支持当前 + 上一把”只是注释里的部署纪律）。`publicKeys()` 返回整环且当前在前，`Sm2PublicKeyInfo.staleAfter` 声明了却**从不填充**，前端无法判断哪把仍有效、何时失效 | `Sm2Keyring` 全类；前端公钥拉取与缓存策略；跨端互操作风险点第 4 条 | `repo://src/crypto.ts#L59-L99` `repo://src/crypto.ts#L51-L57` | open | 让 `keyFor()` 尊重 `activeKeyId`（不传 keyId 时用它）；`publicKeys()` 只下发 active 与仍在窗口内的旧钥，并填 `staleAfter = 旧钥淘汰时间`；对环内数量做上限校验。补“两把私钥 + activeKeyId 指向第二把”的用例（当前无用例覆盖轮换窗口） |
| DEF-017 | P2（“加载成功但每行都解不开”的排障黑洞：配置错误在启动时不可见） | `loadParamKekFromEnv` 的判定顺序是“trim → 空则抛 → 匹配 `^[0-9a-fA-F]{64}$` 按 hex → 否则一律 `Buffer.from(raw,'base64')` → 长度必须 32”。两个后果：(1) `Buffer.from(x,'base64')` 会忽略非法字符、容忍错误填充，被截断或混入杂字符的 base64 只要恰好解出 32 字节就被**静默接受**；(2) 长度为 64 的所有 `[0-9a-f]` 字符会被当成 hex，即使它本来是 base64 字符串，此时派生出的 KEK 与部署方预期不同，表现为“配置没问题、解密全 null” | `loadParamKekFromEnv` 与所有依赖它的加解密；KF 部署/运维；[密钥管理](/openwiki/operations/key-management.md) 的编码判定表 | `repo://src/crypto.ts#L190-L207` `repo://src/crypto.test.ts#L94-L105` | open | base64 分支改用严格解码（`Buffer.from(raw,'base64')` 后 **重新编码**与输入比对，或用显式前缀 `hex:` / `base64:` 消除歧义）；启动时对 KEK 做一次自检（加密再解密一个固定串），把错误提前到进程启动而不是首条记录 |
| DEF-018 | P2（分支存在、两份重复实现，但从未被执行：一旦有人引入非 96 位 IV，第一个 bug 会在生产上出现） | GCM 的 J0 计算有两份完全相同的实现（`gcmEncrypt` 与 `gcmDecrypt` 各一份），`iv.length !== 12` 时走 `GHASH(IV ∥ pad ∥ len)` 分支。但 `src/sm4.test.ts` 的三个用例**全部**用 12 字节 IV（`new Uint8Array(12)` 与 `hex('000102…0b')`），非 96 位分支没有任何向量；生产路径也不可能打到它，因为 `ParamSecretBox` 的值 IV 与包裹 IV 都是 `randomBytes(12)`。同时 tag 长度不等、长度校验抛错两个分支也没有用例 | `src/sm4.ts` 的通用 GCM 层；任何把该模块当“通用 GCM”复用的下游；[SM4 与 GCM 实现](/openwiki/architecture/sm4-gcm-implementation.md) 的“当前无独立测试覆盖的分支” | `repo://src/sm4.ts#L191-L204` `repo://src/sm4.ts#L230-L241` `repo://src/sm4.test.ts#L39-L72` `repo://src/crypto.ts#L218-L233` | open | 抽出单一 `computeJ0(encryptBlock, iv)` 消除重复；补 NIST AES-GCM 的 8 字节 / 60 字节 IV 向量（现有 AES-128 交叉验证夹具可直接复用）；再补 tag 长度不符与 `SM4 key/block must be 16 bytes` 负向用例 |
| DEF-019 | P3（错误类型不一致，不影响结果；但调用方按 `ParamCryptoError.code` 分类时会在底层原语上拿到裸 `Error`） | `src/sm4.ts` 的长度校验抛的是裸 `Error('SM4 key must be 16 bytes')` / `Error('SM4 block must be 16 bytes')`，而 `src/crypto.ts` 的错误体系是带 `code` 的 `ParamCryptoError`。上层 `ParamSecretBox.decrypt` 用 `try/catch` 把它吞成 `null`，所以生产路径不暴露；但直接调用 `sm4EncryptBlock` / `sm4GcmEncrypt` 的下游会拿到无法分类的异常 | `src/sm4.ts` 全部导出原语；错误语义断层（[公共 API](/openwiki/architecture/public-api-surface.md) 已引用） | `repo://src/sm4.ts#L78-L79` `repo://src/sm4.ts#L94-L95` `repo://src/crypto.ts#L25-L34` | open | 让 `sm4.ts` 抛 `ParamCryptoError('...','invalid_key')`（或在 sm4 内定义自己的 `Sm4Error` 并在 crypto 层映射），保持“同一包里错误可按 `code` 分类”。补一条断言错误类型的用例 |
| DEF-020 | P3（不会出错，但会误导消费方写永远走不到的分支） | `ParamCryptoError` 声明了 5 个 `code`，其中 `tag_mismatch` 在仓库内**从未被抛出**（tag 不匹配走 `decrypt()` 返回 `null`）；另外 `fromHex` 对非法 hex 抛的是 `invalid_key`（消息 `invalid hex payload`），语义上更接近 `decrypt_failed` / `envelope_invalid`，日志里会把“密文格式坏了”误读成“密钥配错了” | `ParamCryptoError` 的所有消费者（宿主 API 层错误映射）；跨端排障 | `repo://src/crypto.ts#L25-L34` `repo://src/crypto.ts#L40-L45` `repo://src/crypto.ts#L243-L269` | open | 删除 `tag_mismatch` 或改成真的会抛（例如提供 `decryptOrThrow` 变体）；`fromHex` 改用 `envelope_invalid`。同步更新 [公共 API](/openwiki/architecture/public-api-surface.md) 的错误语义说明 |
| DEF-021 | P2（审计与“按密钥批量重加密”缺依据；`pluginId` 比对完全落在调用方，漏一次就是跨插件写入） | SM2 的 `keyId` 只用于选私钥，**不落库**：记录里只有 `cipherKeyId`（KEK 的 id），事后无法回答“这条密文当初用哪把 SM2 证书收的”，也无法按 SM2 密钥批量定位需要重收的密文。同时 `decryptParamPayload` 把载荷里的 `pluginId` 解出来就返回，不提供“期望插件 id”的比对入口，跨插件写入只能靠 API 层自觉 | 宿主参数写入路径（API 层）；审计与密钥轮换运维；跨端互操作风险点第 4 条 | `repo://src/crypto.ts#L92-L124` `repo://src/crypto.ts#L151-L171` | open | 在信封记录里增加 `transportKeyId`（SM2 keyId，仅审计用，不参与 AAD，避免破坏存量）；`decryptParamPayload` 增加 `expectedPluginId` 并在不匹配时抛 `envelope_invalid`。补用例覆盖不匹配场景 |
| DEF-022 | P2（照抄示例的作者会被引到一个不存在的规范文件和一个不存在的包，而真正生效的校验器就在 `src/manifest.ts`） | 两个示例的 `PLUGIN.md` “文档阅读来源”段把 `docs/plugin-redesign.md` 与 `packages/plugin-core/src/manifest.ts` 当作规则出处；仓库里**既没有 `docs/` 也没有 `packages/`**（`src/dependencies.ts` 的顶部注释同样引用 `docs/plugin-redesign.md`）。读者按图索骥找不到任何规则来源，唯一权威是 `src/manifest.ts` | `examples/fast-example/PLUGIN.md`、`examples/pro-example/PLUGIN.md`、`src/dependencies.ts` 头注释；插件开发者文档链路；这些示例随 `files` 一起发布到 npm/`bun add` | `repo://examples/fast-example/PLUGIN.md#L11-L14` `repo://examples/pro-example/PLUGIN.md#L12-L15` `repo://src/dependencies.ts#L1-L11` `repo://package.json#L36-L40` | open | 把引用改成真实可达目标（`src/manifest.ts`、本 wiki 的 [插件模型](/openwiki/concepts/plugin-model.md) 与 [manifest 字段与 capabilities 参考](/openwiki/concepts/manifest-and-capabilities.md)）；若确实需要 `docs/plugin-redesign.md`，就在本仓创建它，否则从示例与注释里删掉 |
| DEF-023 | P2（“新上架只接受 v4”是代码注释里的明确立场，但仓库里没有任何 v4 样例；照抄示例产出的都是 legacy manifest，且这类偏差不会被 CI 发现） | 两个示例的 `plugin.json` 都是 `schemaVersion: 2`（`kind: 'fast'` / `'pro'`），而 `manifest.ts` 的注释明确写 v4 统一插件是“新上架只接受”的形态、v2 仅作 legacy 兼容。仓库内唯一的 v4 样例是测试夹具 `baseUnified()`，`examples/` 下没有 v4 manifest。同时**没有任何测试或类型检查覆盖示例**：`tsconfig.json` 的 `include` 只有 `src/**/*.ts` 与 `vitest.config.ts`，`vitest` 的 `include` 只有 `src/**/*.test.ts`，`manifest.test.ts` 全用内联夹具 | `examples/` 全部内容；新插件作者的第一份模板；`files` 发布内容与 schema 的漂移风险 | `repo://examples/fast-example/plugin.json#L1-L2` `repo://examples/pro-example/plugin.json#L1-L2` `repo://src/manifest.ts#L280-L289` `repo://tsconfig.json#L11-L12` `repo://vitest.config.ts#L5-L6` `repo://src/manifest.test.ts#L119-L144` | open | 新增 `examples/unified-example/`（`.plugin` + `schemaVersion: 4` + `capabilities` + 参数/法律文档），并把两个 v2 示例标为“legacy 演示”；加一个 `src/examples.test.ts`：读取 `examples/*/plugin.json` 分别交给对应校验器，断言 `ok: true`（这条用例会顺带把 `docs/`、`packages/` 之类外部引用与示例漂移变红） |
| DEF-024 | P2（示例演示的失败语义无法被验证：安装脚本 fail-open，宿主会把“没装成”判成装成） | `examples/pro-example/install/install.sh` 头注释承诺“失败 exit 非 0”，但缺 JDK / Maven 时只往 stderr 打一行提示，**不 exit**，最后仍 `echo "[install] ok"` 并以 0 结束；`install/verify.sh` 只检查 `java`，而 `PLUGIN.md` 说健康检查是 `java -version` / `mvn -v` 两者。示例里的 `scripts/build.sh` / `test.sh` / `verify.sh` 只 `echo` 命令文本，也恒定成功 | `examples/pro-example` 的安装/门禁脚本；Pro 插件的安装生命周期与 fail-closed 承诺；[示例工程](/openwiki/integrations/example-plugins.md) 的脚本行为表 | `repo://examples/pro-example/install/install.sh#L1-L14` `repo://examples/pro-example/install/verify.sh#L1-L5` `repo://examples/pro-example/PLUGIN.md#L7-L10` `repo://examples/pro-example/PLUGIN.md#L30-L32` | open | 让 `install.sh` 在缺工具链时 `exit 1`（或显式支持 `--optional`），`verify.sh` 同时校验 `mvn`；`PLUGIN.md` 的“安装成功判据”与脚本对齐。若示例只想演示形状，就在 `PLUGIN.md` 顶部标“骨架脚本，不会真的失败”，避免被当成可用的门禁实现 |
| DEF-025 | P1（门禁只验类型与用例，不验产物：tag 检查会通过、`npm publish` 会成功，而发布的包首屏 `import` 必然失败；且版本号被消耗掉，只能靠升版本补救） | `publish.yml` 的步骤序列是 `bun install --frozen-lockfile` → `bun run check-types` → `bun run test` → 校验 `tag == package.json.version` → `npm publish`，**全程没有 `bun run build`**；`package.json` 也没有 `prepublishOnly` / `prepack` / `prepare` 生命周期钩子，所以 `npm publish` 自身也不会触发构建。而 `main` / `types` / `exports` 全部指向 `dist/index.js` / `dist/index.d.ts`，`files` 白名单只含 `dist` / `examples` / `README.md`，`dist` 又被 `.gitignore` 排除 —— `actions/checkout` 得到的工作区里根本没有 `dist`。npm 对白名单中缺失的目录是**静默跳过**，于是 tarball 里只有 `package.json`、`examples/` 与 `README.md`，也没有任何步骤断言 `dist` 存在或 `npm pack --dry-run` 的内容 | 整个 npm 分发面（`bun add @octanttech/plugin-runtime-sdk` 装上的包无法 import）；`package.json` 的 `main` / `types` / `exports` / `files` 契约；[构建、类型检查与发布](/openwiki/operations/build-release.md) 的“风险一（阻断级）” | `repo://.github/workflows/publish.yml#L11-L30` `repo://package.json#L5-L19` `repo://package.json#L36-L40` `repo://.gitignore#L1-L3` `repo://tsconfig.build.json#L1-L11` | open | 在 `check-types` 之前插入 `bun run build`，并加产物断言 `test -f dist/index.js && test -f dist/index.d.ts` 与 `npm pack --dry-run`（让 tarball 内容进入 CI 日志）；更彻底的做法是把 `build` 挂成 `prepublishOnly`，但 CI 里仍要显式一步（`prepublishOnly` 只对 `npm publish` 生效，`bun publish` 不走它）。`build` 脚本里同时补 `rm -rf dist`，避免旧 `.d.ts` 残留被打进包 |
| DEF-026 | P1（发布链路在工作流第一步就失败：tag 推上去、workflow 红了、包根本发不出来；属“门禁自身坏了”而非“代码有 bug”） | `publish.yml` 的第一步安装用 `bun install --frozen-lockfile`，该模式要求仓库里存在**已提交**的 lockfile；但仓库树里没有 `bun.lock` / `bun.lockb` / `package-lock.json`（全仓 `**/*.lock*` 零匹配），`.gitignore` 也不涉及 lockfile。因此该步骤预期以“找不到 lockfile”失败，且失败点位于 `check-types` / `test` 之前，CI 报错信息不会指向任何代码问题。即使改成 `bun install`，三个运行时依赖都是 caret 范围（`semver ^7.7.2`、`sm-crypto ^0.3.13`、`zod ^4.1.12`），没有 lockfile 时同一次发布在不同时间解析到不同次版本，`dist` 字节内容不可复现。**运行时行为待确认**：Bun 1.4.0 在无 lockfile 时对 `--frozen-lockfile` 的确切报错本轮未经执行验证 | 发布流水线（所有 `v*` tag 发布）；可复现构建；`dependencies` 三个包的版本漂移风险 | `repo://.github/workflows/publish.yml#L12-L17` `repo://package.json#L20-L24` | open | 二选一并落地：把 lockfile 提交进仓库并保持 `--frozen-lockfile`（推荐，顺带让 `dist` 可复现），或去掉 `--frozen-lockfile` 并接受版本漂移。判定方法：在干净检出上跑一次 `bun install --frozen-lockfile`，把实际输出贴进 PR |

## 发布门禁：两条阻断路径

`DEF-025` 与 `DEF-026` 不在同一层：一条让流水线跑不到发布，一条让发布出去的东西不可用。两者都发生在“代码本身没有问题”的情况下，因此不会被 `check-types` / `test` 捕获。

```mermaid
flowchart TD
  A["push tag v*"] --> B["bun install --frozen-lockfile"]
  B -->|仓库无 lockfile| X["DEF-026 安装步骤失败：包发不出去"]
  B --> C["bun run check-types"]
  C --> D["bun run test"]
  D --> E["校验 tag == package.json version"]
  E -->|一致| F["npm publish"]
  E -->|不一致| Y["exit 1"]
  F --> G["tarball 只有 package.json / examples / README"]
  G --> H["DEF-025 消费方 import dist/index.js 失败"]
  F -.->|缺 build 与产物断言| G
```

图：`publish.yml` 的两条失败路径；虚线表示“本应在发布前执行构建与产物断言”的缺口。

## 按主线的分诊结论

读完 26 条后，修复顺序建议按“后果落在谁身上”排，而不是按 ID 排。

| 主线 | 涉及的缺陷 | 为什么先做 / 后做 |
| --- | --- | --- |
| 发布门禁（`.github/workflows/publish.yml`） | `DEF-025` `DEF-026` | 这两条是**当前唯一能直接让对外分发失效**的条目，而且都不改业务代码：`DEF-025` 补一行 `bun run build` + 产物断言，`DEF-026` 提交 lockfile；建议在下一个 tag 之前完成，改动见 [构建、类型检查与发布](/openwiki/operations/build-release.md) |
| 上架门禁（打包、上架、安装三处共用校验器） | `DEF-010` `DEF-011` `DEF-012` `DEF-013` `DEF-002` `DEF-003` | `DEF-010` 是唯一让门禁“判过但字段丢了”的条目，且修复代价最小（`.strict()` + 负向用例）；`DEF-011` 与它同源（“像对了就放行”）。`DEF-002` 影响所有接入方的第一条代码路径 |
| 安装与结算 | `DEF-005` `DEF-008` `DEF-009` `DEF-007` `DEF-006` `DEF-004` | `DEF-005` 直接改 `order` / `lock` / `totalCents`，且**当前没有成功重选的用例**，属“改前先补测试”的典型；`DEF-008` 只在目录数据异常时显形，可排在 `DEF-005` 之后 |
| 存量密文与密钥运维 | `DEF-015` `DEF-014` `DEF-021` `DEF-016` `DEF-017` `DEF-020` | `DEF-015` 与 `DEF-014` 都是“SDK 只做了一半”的安全契约，修复形态是**加能力**（KEK 环、nonce/pluginId 比对），需要宿主配合，属于跨仓协作项；步骤见 [密钥管理](/openwiki/operations/key-management.md) |
| 算法层 | `DEF-018` `DEF-019` | 生产路径全部走 96 位 IV 快路径，这两条属“扩展点未受验证”，在引入新 IV 长度或截断 tag 前补齐即可 |
| 文档与示例 | `DEF-001` `DEF-022` `DEF-023` `DEF-024` | 成本最低、收益最直接：改 README 示例与示例里的引用路径，当天就能消掉“照抄即踩空”。`DEF-023` 建议以“新增 v4 示例 + 示例校验用例”的方式一次解决，顺带防止再次漂移 |

## 证据与核对方法

本页所有证据都用 `repo://path#Lx-Ly` 指向**当前工作区**的源码行，行号与当前文件一一对应；不带行号的结论只出现在“建议动作”里（属于提议，不是事实断言）。

- **本次核对的基准是当前工作区源码（HEAD 对应 `3a06486f`）**。上一轮核对（2026-11-12）基准为 `38afc607`，此后发生了 `build(release)` 改动：包名从 `@intematrix-background/plugin-sdk` 改为 `@octanttech/plugin-runtime-sdk`、`main` / `types` / `exports` 指向 `dist`、新增 `publish.yml`。该改动本身已在历史页登记为 `BUG-006`（`fixed`），因此本页 `DEF-001` 的证据行号与“包名错误”那一半已更新，**符号缺失与宿主 API 类型缺失的那一半仍然开放**。
- 仓库 git 历史只有快照式提交（`commit-map` 显示上游 1877 条提交被 `git filter-repo` 重写），`git log -S` 无法追溯“引入/回退”的中间版本（原因与证据盘点见 [历史 Bug 修复记录](/openwiki/quality/bug-history.md)），因此本页除 `BUG-006` 外**不引用提交哈希**，也不把任何条目写成 `fixed`。
- **没有执行任何代码、也没有跑过 CI**：所有“实际表现”都来自逐行读实现、读现有用例（`src/*.test.ts` 共 4 个文件）与读 workflow YAML，而不是运行结果。凡是需要运行时才能确定的（例如非 96 位 IV 分支是否真的不可达、`bun install --frozen-lockfile` 在无 lockfile 时的确切报错），条目里都写明了“生产路径不可达 / 未被用例覆盖 / 待确认”这类静态结论，并把验证方式放进“建议动作”。
- **未读取任何敏感值**：本页不记录 `PLUGIN_PARAM_KEK`、`PLUGIN_SM2_PRIVATE_KEY` 等密钥的实际取值，只描述变量名、格式与长度约束；`publish.yml` 只用 `secrets.GITHUB_TOKEN`，本页也不记录其取值。
- 未在本页记录的内容：`TODO` / `FIXME` / `HACK` / `XXX` / `@deprecated` 标注已全仓检索，`src/` 内**零匹配**；`.skip` / `.only` / 注释掉的测试同样为零匹配。也就是说本页的条目全部来自“代码与文档/注释/workflow 不一致”“边界校验缺失”“未被覆盖的分支”，没有一条来自标记式待办。

## 与其他页面的关系

- 缺陷的镜像面（已修复与 `待确认` 候选）：[历史 Bug 修复记录](/openwiki/quality/bug-history.md)
- `DEF-025` / `DEF-026` 的完整上下文与修复步骤：[构建、类型检查与发布](/openwiki/operations/build-release.md)
- 校验器与两代 schema 的字段级规则：[manifest 字段与 capabilities 参考](/openwiki/concepts/manifest-and-capabilities.md)、[插件业务模型](/openwiki/concepts/plugin-model.md)
- 依赖解析与计费的完整语义（本页只记差异项）：[依赖与计费模型](/openwiki/concepts/dependency-and-billing-model.md)
- 密文协议现状（AAD、KEK 派生、两层密钥轮换）：[参数密文协议](/openwiki/concepts/param-cipher-protocol.md)、[密钥管理](/openwiki/operations/key-management.md)
- 算法层实现与向量覆盖：[SM4 与 GCM 实现](/openwiki/architecture/sm4-gcm-implementation.md)
- 示例工程逐字段拆解（本页 `DEF-022` ~ `DEF-024` 的上下文）：[示例工程](/openwiki/integrations/example-plugins.md)
- 公共导出面与 README 的差异（`DEF-001` 的完整清单）：[类型导出面与公共 API](/openwiki/architecture/public-api-surface.md)
- 跨端互操作风险索引与宿主接入检查清单：[宿主平台契约](/openwiki/integrations/host-platform.md)
- 哪些路径有用例、哪些没有：[测试策略](/openwiki/testing/test-strategy.md)
