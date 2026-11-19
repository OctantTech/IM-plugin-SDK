---
type: workflow-guide
title: "工作流：从安装点击到依赖安装计划"
description: 端到端说明用户点击安装后宿主如何调用 resolveDependencyGraph：需要准备哪三类输入（rootId、CatalogLookup、ownedPluginIds）、解析循环的六个阶段各自何时失败于哪个错误码，以及 order/lock/billing/warnings 四个产物分别由谁消费。宿主侧扣费、写库、执行安装属于 InteMatrix-Background，本页标为待确认。
tags: [workflow, plugin-install, dependency-resolution, semver, billing, catalog-lookup, error-codes]
verified:
  - by: openwiki/0.5.2
    at: 2026-11-12T08:50:59.286Z
sources:
  - id: openwiki-source-8473ba528e7d34c0b946b44c
    resource: repo://examples/pro-example/plugin.json
  - id: openwiki-source-1fdced531905fc4fcbb77212
    resource: repo://src/dependencies.test.ts
  - id: openwiki-source-baab5e3b3eb4afb62964097b
    resource: repo://src/dependencies.ts
  - id: openwiki-source-d1fbef09192ffbab6eff0bc2
    resource: repo://src/index.ts
  - id: openwiki-source-ee3512420182c721e479a06d
    resource: repo://src/manifest.ts
generated: { by: "openwiki/0.5.2", at: "2026-11-12T08:50:59.286Z" }
---

# 工作流：从安装点击到依赖安装计划

一次「安装」在 SDK 这一侧只被切掉很小的一段。前面的 manifest 校验发生在**上架/打包**阶段（见 [工作流：manifest 校验与打包准入](./manifest-validation.md)）；用户真正点下安装按钮之后，SDK 唯一参与的环节是**算一份安装计划**：调一次 `resolveDependencyGraph(rootId, lookup, options?)`，拿到 `order` / `lock` / `billing` / `warnings`，或者一个带 `code` 的失败对象。`repo://src/dependencies.ts#L90-L99`

必须先划清的边界：**SDK 里没有安装编排，也没有任何代码把「点击」接到解析器上**。`src/manifest.ts` 顶部的纪律写得直接——「agent 永不安装插件：入口只有用户点击（安装动作由 web 触发，与 manifest 无关）」；SDK 的导出面（`src/index.ts`）也只有四个模块，没有 install / order / charge 之类函数。点击事件如何到达宿主、宿主在哪一步调 `resolveDependencyGraph`、订单如何落库、安装脚本如何串行执行并守住 `install.timeoutMs`，全部属于宿主 `InteMatrix-Background`，仓库内**没有实现**，本页相关结论一律标「待确认」。`repo://src/manifest.ts#L1-L11` `repo://src/index.ts#L1-L4` `repo://src/dependencies.ts#L1-L11`

## 责任划分

| 环节 | SDK 提供什么 | 谁必须补上 | 证据 |
| --- | --- | --- | --- |
| 触发安装 | 无（不监听事件、不读磁盘） | 用户点击 → 宿主接收（待确认） | `repo://src/manifest.ts#L10` |
| 目录数据 | `CatalogLookup` 类型，由调用方注入 | 宿主提供目录服务/快照（待确认） | `repo://src/dependencies.ts#L30` |
| 版本求解 | `resolveDependencyGraph` 完整实现 | — | `repo://src/dependencies.ts#L90-L296` |
| 安装计划 | `order`（拓扑序）+ `lock`（精确版本） | 宿主持久化 lock、按序执行 install/verify（待确认） | `repo://src/dependencies.ts#L283-L296` |
| 计费 | `billing` 明细与 `totalCents` | 宿主下单、扣减 `perInstallConsumption`、失败退款（待确认） | `repo://src/dependencies.ts#L275-L281` |

「纯函数」这一点决定了接入方式：解析器不读网络、不读文件、不写 lock、不扣费，同一份输入（含同一份目录数据）重复调用结果完全一致，因为每次调用都从空的 `chosen` / `constraints` 重新开始，没有任何缓存。`repo://src/dependencies.ts#L97-L100`

## 点击之后，调用方要准备什么

`resolveDependencyGraph` 的签名只有三个参数，`rootId` 与 `lookup` 必填，其余全在 `options` 里。每一步都会在结果上留下可观察的痕迹：

```ts
export interface ResolveOptions {
  rootVersionRange?: string;      // 缺省 '*'，即目录里满足通配的最高版本
  ownedPluginIds?: Iterable<string>; // 缺省空集，即全部视为未拥有
  maxDepth?: number;              // 缺省 8
  maxNodes?: number;              // 缺省 64
}
```

`repo://src/dependencies.ts#L83-L97`

### `rootId`：必须是目录可寻址的 id

根插件也是被 `lookup` 查出来的普通节点，初始入队项带 `requiredBy: '(root)'`、`depth: 0`。如果目录里没有这个 id，解析**不会**因为「它是用户点的那个插件」而特殊对待，直接返回 `not_found`，`detail` 形如 `{ pluginId, requiredBy: '(root)' }`。所以宿主在点击后先要有目录条目，再谈解析；只有包文件（`plugin.json`）而没有目录记录是解析不了的。`repo://src/dependencies.ts#L109-L141`

### `rootVersionRange`：决定了「装哪个版本」的**唯一**输入

`manifest.version` 不参与选版本——解析器拿不到 manifest。根插件的范围只来自 `options.rootVersionRange`，缺省是 `'*'`，随后一律走 `maxSatisfying(versions, range)` 取**最高**版本。`repo://src/dependencies.ts#L112-L113` `repo://src/dependencies.ts#L176-L188`

后果很实际：目录里 fullstack 有 `1.3.0`，用户点的是列表里的 `1.0.0`，如果宿主只传 `rootVersionRange: '^1.0.0'`，装上的会是 `1.3.0`；测试固定了这条行为（`range: '^1.0.0'` → `fullstack: '1.3.0'`）。要复现用户点选的那个版本，必须传**精确版本范围**（`'1.0.0'`）。省略参数则等于「目录里最新的那个」，与点击无关。`repo://src/dependencies.test.ts#L31-L49`

### `lookup`：目录数据的形状，以及它与 manifest 的关系

```ts
export interface CatalogPlugin {
  id: string; displayName?: string;
  licenseType: 'free' | 'perpetual' | 'install_pack' | 'subscription';
  priceCents?: number;
  versions: readonly { version: string; dependencies?: readonly PluginDependencyDeclaration[] }[];
}
```

`repo://src/dependencies.ts#L15-L30`

目录版本上的 `dependencies` 复用 manifest 的 `PluginDependencyDeclaration`（`z.infer`），也就是 `{ id, version(范围), optional? }` 三字段。但**类型相同不等于校验相同**：manifest 只校验插件自己声明的依赖，目录数据由宿主录入，不经过 `validatePluginManifest`。于是「范围非法」这件事在声明层被拦住，在目录层却可能漏到安装时才炸（见下文 `invalid_range`）。`repo://src/dependencies.ts#L12-L19` `repo://src/manifest.ts#L28-L35` `repo://src/manifest.ts#L244-L246`

仓库自带的示例可以直接当反例看：`examples/pro-example/plugin.json` 的 `description` 写着「演示依赖嵌套」，但 `dependencies` 是空数组，因此把它当 `rootId` 解析只会得到**单节点计划**（`order` 一项、`lock` 一个键），嵌套行为只能靠 `src/dependencies.test.ts` 的夹具观察。`repo://examples/pro-example/plugin.json#L1-L9`

### `ownedPluginIds`：所有权的唯一来源

SDK 不查询任何授权库，账单里的 `owned` 就是「这个 id 是否在你传进来的集合里」。不传 = 空集 = **全部按未拥有计费**，包括主插件。宿主如果漏传或传错，账单金额就直接错，没有任何一致性校验能兜住。`repo://src/dependencies.ts#L97-L98` `repo://src/dependencies.ts#L265-L277` `repo://src/dependencies.test.ts#L54-L78`

### 两个上限：默认策略，宿主可覆盖

`maxDepth`（默认 8）与 `maxNodes`（默认 64）是 SDK 给出的默认预算，宿主可以按自己的风险偏好覆盖。它们与 manifest 的「单插件最多 32 条依赖」不是同一套预算：32 是声明层单插件上限，64 是解析后**去重插件数**的上限，会跨插件累加。`repo://src/dependencies.ts#L95-L96` `repo://src/manifest.ts#L141` `repo://src/manifest.ts#L423`

## 解析循环：六个阶段

一次成功的解析按固定顺序经过六段，任何一段失败都直接返回错误对象：

```mermaid
flowchart TD
  click["用户点击安装：得到 rootId 与被点版本"] --> inputs["宿主组装输入：CatalogLookup 与 ownedPluginIds 与可选上限"]
  inputs --> init["S1 入队根项：range 取 rootVersionRange 或通配 星号"]
  init --> q{"队列非空"}
  q -- 是 --> depth{"项 depth 超过 maxDepth"}
  depth -- 是 --> eLimit1["返回失败 limit"]
  depth -- 否 --> look{"lookup 命中目录"}
  look -- 否 --> eNotFound["not_found 或 optional 降级为警告"]
  look -- 是 --> range{"S2 validRange 合法"}
  range -- 否 --> eRange["返回失败 invalid_range"]
  range -- 是 --> picked{"该 id 已有选中版本"}
  picked -- 否 --> best["S2 maxSatisfying 取满足范围的最高版本"]
  best --> bestOk{"有候选版本"}
  bestOk -- 否 --> eNoMatch["no_matching_version 或 optional 降级为警告"]
  bestOk -- 是 --> nodes{"S3 去重后节点数超过 maxNodes"}
  nodes -- 是 --> eLimit2["返回失败 limit"]
  nodes -- 否 --> expand["按该版本 dependencies 展开子项入队 depth 加一"]
  picked -- 是 --> sat{"已选版本满足新范围"}
  sat -- 是 --> q
  sat -- 否 --> retreat["S4 冲突回退：按累积范围取交集最高版本"]
  retreat --> retreatOk{"交集有候选"}
  retreatOk -- 否 --> eConflict["返回失败 version_conflict"]
  retreatOk -- 是 --> expand2["写回 chosen 并展开新版本子项"]
  expand --> q
  expand2 --> q
  eNotFound --> q
  q -- 否 --> topo["S5 拓扑排序：后序 DFS 压栈并检测环"]
  topo --> cycle{"发现环"}
  cycle -- 是 --> eCycle["返回失败 cycle"]
  cycle -- 否 --> depthFill["按根可达路径回填 depth"]
  depthFill --> bill["S6 计费：principal 与 dependencies 分行 未拥有求和 install_pack 清单"]
  bill --> ok["成功返回 order lock billing warnings"]
```

图：`resolveDependencyGraph` 的解析循环与六个阶段 S1–S6。所有失败支路都直接 `return`，成功路径必然走完拓扑排序与计费。

| 阶段 | 做什么 | 数据结构 | 失败码 | 证据 |
| --- | --- | --- | --- | --- |
| S1 入队/出队 | 从根开始 BFS，出队时查深度 | `queue`、`depth` | `limit`（深度） | `repo://src/dependencies.ts#L109-L128` |
| S2 选版本 | 目录查询 → 范围校验 → `maxSatisfying` 取最高 | `chosen`、`constraints` | `not_found` / `invalid_range` / `no_matching_version` | `repo://src/dependencies.ts#L129-L199` |
| S3 展开 | 按**被选中版本**的子依赖入队，`depth + 1`；写入后检查节点数 | `queue`、`chosen.size` | `limit`（节点数） | `repo://src/dependencies.ts#L191-L212` |
| S4 冲突回退 | 已选版本不满足新范围时，在全部版本里取同时满足所有累积范围的最高版本 | `constraints`、`chosen` | `version_conflict` | `repo://src/dependencies.ts#L151-L175` |
| S5 拓扑排序 | 在最终图上做后序 DFS（被依赖者先入 `order`），顺带环检测 | `nodes`、`state`、`order` | `cycle` | `repo://src/dependencies.ts#L215-L251` |
| S6 计费 | 拆 principal / dependencies，未拥有求和，收集 `install_pack` | `BillingBreakdown` | 不会失败 | `repo://src/dependencies.ts#L263-L294` |

`depth` 最终值不是 BFS 时记的那个，而是在 S5 之后从根重新做一次带剪枝的最短路径计算，用于 UI 展示层级。`repo://src/dependencies.ts#L252-L261`

## 失败码 → 出错的那一步

这是本页最需要记住的对应关系：错误码本身就是**阶段标记**，宿主可以直接据此决定提示文案与重试策略。

| `code` | 卡在哪一步 | `detail` 内容 | 通常意味着 | 能否被 `optional` 降级 |
| --- | --- | --- | --- | --- |
| `not_found` | S1 出队后目录查询 | `{ pluginId, requiredBy }` | 目录缺条目；`requiredBy: '(root)'` 指用户点的插件本身不可寻址 | 能（warning） |
| `invalid_range` | S2 首次范围校验 | 无 | 目录录入的依赖范围不是合法 semver（manifest 层已拦，说明数据绕过了校验） | **不能**，即使 `optional: true` 也整体失败 |
| `no_matching_version` | S2 选版本 | `{ pluginId, range, versions }` | 目录版本全都落在范围外（含目录版本号本身非法被 `maxSatisfying` 忽略的情形） | 能（warning） |
| `version_conflict` | S4 冲突回退 | `{ pluginId, ranges }` | 多条依赖路径的范围交集为空，需要改声明或发目录版本 | 不能 |
| `cycle` | S5 环检测 | `{ cycle }`，形如 `a → b → a` | 目录里的依赖关系成环，属上架数据缺陷 | 不能 |
| `limit` | S1（深度）或 S3（节点数） | `{ pluginId, depth }` 或 `{ rootId }` | 依赖图过深/过宽，或宿主把上限设得过小 | 不能 |

证据：`repo://src/dependencies.ts#L61-L81` `repo://src/dependencies.ts#L119-L148` `repo://src/dependencies.ts#L176-L198` `repo://src/dependencies.ts#L151-L175` `repo://src/dependencies.ts#L246-L251`；各码的用例断言见 `repo://src/dependencies.test.ts#L110-L165` 与 `repo://src/dependencies.test.ts#L167-L182`

三条读表时要留心的细节：

- **同一项多项不合规时，按检查顺序先命中先返回**：深度 → 目录存在 → 范围合法 → 冲突回退 → 选版本 → 节点数。因此一个既越界又缺失的依赖报 `limit` 而不是 `not_found`。
- **`version_conflict` 的 `detail.ranges` 会把当前这条范围重复一次**（先 `push` 再拼 `[...ranges, item.range]`），直接原样展示会看到「`^1.0.0 / ^2.0.0 / ^2.0.0`」这类重复项。这是记录在案的缺陷，不是业务语义。`repo://src/dependencies.ts#L151-L169`
- **`invalid_range` 不受 `optional` 保护**，与「可选依赖装不上只警告」的直觉不一致；写错范围的插件会让整单失败。详见 [已知缺陷](../quality/defects.md) 的 DEF-007。`repo://src/dependencies.ts#L142-L148`

失败时**没有任何部分结果**：`order` / `lock` / `billing` 都不存在，联合类型里没有「部分成功」的分支。这是刻意的——半装状态在宿主侧难以回滚。对流程的直接约束是：**扣费必须发生在 `ok: true` 之后**。`repo://src/dependencies.ts#L61-L81`

## 四个产物怎么被消费

```ts
const resolution = resolveDependencyGraph(clickedPluginId, lookup, {
  rootVersionRange: clickedVersion,                 // '1.0.0' 才能钉住用户点的版本
  ownedPluginIds: await entitlementsOf(userId)       // 宿主授权库，待确认
});
if (!resolution.ok) { /* 按 code 映射文案；不扣费、不写 lock */ }
```

代码依据：`repo://src/dependencies.ts#L83-L99`。示例中的 `await entitlementsOf(...)` 只是示意所有权来自宿主，本仓库没有任何授权查询实现。

| 产物 | 形状要点 | 语义 | 宿主该做什么 |
| --- | --- | --- | --- |
| `order: ResolvedNode[]` | 每项 `pluginId` / `displayName` / `version` / `licenseType` / `priceCents` / `dependencies`（子 id 列表）/ `depth` | 拓扑序，**被依赖者在前**，主插件在末尾；含主插件自身 | 按序执行 install/verify；已预装的主插件需要自行跳过（待确认） |
| `lock: Record<string, string>` | `pluginId → 精确版本`，由 `order` 直接映射，含主插件 | 复现安装的唯一稳定快照；不含哈希或完整性字段 | 与安装记录一起落库（待确认） |
| `billing.principal` | 单行 `BillingLine`，`isPrincipal: true` | 主插件一律参与计费判断 | 订单页展示 |
| `billing.dependencies` | 行数组，顺序同 `order`（去掉主插件） | 依赖逐行明细 | 订单页展示 |
| `billing.totalCents` | 数字，单位分 | 只对 `owned === false` 的行按 `priceCents` 求和；`currency` 硬编码 `'CNY'` | 生成订单（待确认） |
| `billing.perInstallConsumption` | `Record<string, 1>` | `order` 中所有 `licenseType === 'install_pack'` 节点，**含主插件、含已拥有项** | 扣减次数、校验余额、处理重复安装（待确认） |
| `warnings: string[]` | 中文文案数组 | 只覆盖「可选依赖不存在」与「可选依赖无匹配版本」 | 提示用户；不影响 `order` / `lock` / `billing` |

证据：`repo://src/dependencies.ts#L32-L59` `repo://src/dependencies.ts#L201-L212` `repo://src/dependencies.ts#L263-L294` `repo://src/dependencies.test.ts#L45-L52` `repo://src/dependencies.test.ts#L80-L97`

四条消费纪律：

1. **`order` 是计划，不是执行结果。** 它描述「先装谁、装哪个版本」，不含安装是否成功、耗时、脚本输出。安装失败时如何回滚已装依赖、`perInstallConsumption` 是否返还，SDK 完全不表达，属宿主行为（待确认）。
2. **`lock` 是范围漂移的唯一解药。** 解析结果随目录数据变化：目录给某个插件发布新版本后，同一输入会算出不同版本。要复现去年的那份安装，只能依赖当时写下的 `lock`，而写入动作在本仓库之外。`repo://src/dependencies.ts#L286`
3. **金额只看 `priceCents`，不看 `licenseType`。** `totalCents` 对该字段没有任何语义判断，免费插件若在目录里被填了非 0 价格就会被收费；这条记录在 [依赖声明、版本解析与统一计费模型](../concepts/dependency-and-billing-model.md) 的差异表与 DEF-008。`repo://src/dependencies.ts#L275-L277`
4. **`perInstallConsumption` 只是清单。** SDK 不扣减、不校验剩余次数、不处理并发或多端重复安装；它同样把**已拥有**的 `install_pack` 插件计入，因为「买断所有权」与「按次数授权」是两回事。`repo://src/dependencies.ts#L10` `repo://src/dependencies.ts#L278-L281`

`billing` 的逐字段业务语义（各 `licenseType` 的含义、为什么 `owned` 由调用方决定）不在本页复述，见 [依赖声明、版本解析与统一计费模型](../concepts/dependency-and-billing-model.md)；宿主与 SDK 的契约面、密文密钥与 sandbox 执行那一侧见 [宿主平台集成](../integrations/host-platform.md)。

## 被测试钉住的环节

`src/dependencies.test.ts` 的 7 个用例可以直接当作本工作流的验收清单——它们全部通过公开返回值断言，对应到上面的阶段：

| 用例 | 钉住的阶段与行为 | 证据 |
| --- | --- | --- |
| 全站工程师 → Java + Vue3 | S2 选最高版本、S3 展开、S5 拓扑序、`lock`、免费依赖不收费 | `repo://src/dependencies.test.ts#L31-L52` |
| 付费依赖统一计费 | S6 计费、`ownedPluginIds` 注入改变总额 | `repo://src/dependencies.test.ts#L54-L78` |
| 按安装次数授权 | S6 `install_pack` 清单覆盖主插件与依赖 | `repo://src/dependencies.test.ts#L80-L97` |
| 三层递归 | S3 递归展开与 S5 顺序（`c, b, a`） | `repo://src/dependencies.test.ts#L99-L108` |
| 环依赖 | S5 环检测 | `repo://src/dependencies.test.ts#L110-L118` |
| 冲突 / 无匹配 / 缺失 / 可选缺失 | S4 回退失败、S2 三类失败、可选降级为 warning | `repo://src/dependencies.test.ts#L120-L165` |
| 依赖层级上限 | S1 深度上限 | `repo://src/dependencies.test.ts#L167-L182` |

本工作流中**没有用例覆盖**的路径（改动这些路径时测试全绿不代表行为正确）：`invalid_range`、`maxNodes` 节点上限、S4 成功重选版本后图如何收敛、`rootVersionRange` 省略时的取值、`install_pack` 与 `ownedPluginIds` 叠加、以及「目录版本号本身非法」导致 `no_matching_version` 的情形。

## 改动与扩展点

- **想钉住用户点的版本**：传精确的 `rootVersionRange`，不要依赖目录排序，也不要指望 manifest 里的 `version`。
- **想在目录落库前挡住坏数据**：用 `pluginDependencySchema` 校验目录版本的 `dependencies`（同一个 schema 也校验 manifest），否则坏范围只会在安装时以 `invalid_range` 暴露。`repo://src/manifest.ts#L28-L35`
- **想新增一种失败原因**：`code` 是 6 值封闭联合，加成员属破坏性变更，消费方 `switch` 会漏分支。`repo://src/dependencies.ts#L70-L81`
- **想改默认上限**：`maxDepth` 8 / `maxNodes` 64 写在函数体内，改默认值会影响所有宿主的行为，优先让宿主显式传入。
- **想加计费维度**：改动点集中在 `toLine` 与 `totalCents` / `perInstallConsumption` 三处；`currency` 目前是字面量 `'CNY'`，多币种需要新增参数而不是改字面量。`repo://src/dependencies.ts#L265-L288`
- **想真正接线「点击 → 安装」**：这属于 `InteMatrix-Background`，需要在宿主里实现目录查询、调用时机、扣费与回滚，并按上文表消费四个产物；这些行为在本仓库内**待确认**。
