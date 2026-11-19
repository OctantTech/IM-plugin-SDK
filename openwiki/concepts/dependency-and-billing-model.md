---
type: concept
title: 依赖声明、版本解析与统一计费模型
description: 解释插件依赖嵌套的业务语义：manifest 里的 semver 范围如何经 BFS 解析成精确版本 lock 与「依赖先装」的拓扑安装顺序，环/深度/节点上限与版本冲突取交集策略如何失败，可选依赖为何只告警，以及 licenseType（free/perpetual/install_pack/subscription）如何决定 totalCents 与 perInstallConsumption——并记录规则注释与测试行为不一致之处。
tags: [dependency-resolution, semver, billing, plugin-license, topological-sort, version-conflict]
verified:
  - by: openwiki/0.5.2
    at: 2026-11-12T08:50:59.286Z
sources:
  - id: openwiki-source-1fdced531905fc4fcbb77212
    resource: repo://src/dependencies.test.ts
  - id: openwiki-source-baab5e3b3eb4afb62964097b
    resource: repo://src/dependencies.ts
  - id: openwiki-source-ee3512420182c721e479a06d
    resource: repo://src/manifest.ts
generated: { by: "openwiki/0.5.2", at: "2026-11-12T08:50:59.286Z" }
---

# 依赖声明、版本解析与统一计费模型

插件可以嵌套依赖其他插件（规则注释举的例子是「全站工程师」依赖 Java + Vue3 插件）。这份业务语义只落在一个地方：`src/dependencies.ts` 的 `resolveDependencyGraph(rootId, lookup, options?)`。它把「声明出来的 semver 范围」变成三样宿主可以直接消费的东西——**安装顺序**（`order`）、**可复现的精确版本快照**（`lock`）、**一张账单**（`billing`）。`repo://src/dependencies.ts#L1-L11`

这一层刻意只做计算：不访问网络、不读文件系统、不写 lock 文件、不扣费。目录数据全部通过注入的 `CatalogLookup` 提供，`perInstallConsumption` 只是「本次安装要扣几次」的清单，扣减动作由调用方完成。`repo://src/dependencies.ts#L30-L30` `repo://src/dependencies.ts#L83-L99`

## 声明面：manifest 只描述「范围」，不描述「价格」

依赖声明的结构由 `src/manifest.ts` 的 `pluginDependencySchema` 定义，v2（`pluginManifestSchema`）与 v4（`unifiedPluginManifestSchema`）**共用同一个子 schema**，因此两代 manifest 的 `dependencies` 语义完全一致。`repo://src/manifest.ts#L28-L35` `repo://src/manifest.ts#L141-L141` `repo://src/manifest.ts#L423-L423`

| 字段 | 约束 | 含义 |
| --- | --- | --- |
| `id` | 匹配 `/^[a-z0-9][a-z0-9._-]*$/` | 被依赖插件的 id |
| `version` | `validRange(value) !== null` | **semver 范围**（`^2.1.0`、`>=1.2 <2`），不是精确版本 |
| `optional` | 可选布尔 | 装不上时只告警，不失败 |

父级 `superRefine` 再加两条业务禁令：**不能依赖自己**、**同一插件不能重复声明**（`depIds` 去重）。单插件最多 32 条依赖。`repo://src/manifest.ts#L212-L226` `repo://src/manifest.ts#L460-L473`

关键的所有权边界：**`licenseType` 与 `priceCents` 不在 manifest 里**。它是目录侧数据，只在 `CatalogPlugin` 上出现；v4 manifest 的 `pricing` 只声明 `model: 'free' | 'paid'` 与一句备注，没有任何金额字段。所以「免费/包月/按次/买断」这件事由平台目录决定，插件作者无法自行声明价格，也无法自行决定自己的授权类型。`repo://src/dependencies.ts#L15-L28` `repo://src/manifest.ts#L410-L416`

`dependencies.ts` 对 `manifest.ts` 只有 `import type { PluginDependencyDeclaration }`，因此解析器在运行时不依赖 manifest 模块，但两边共享同一个结构定义——这是全仓唯一的跨模块类型桥。`repo://src/dependencies.ts#L12-L13`

## 解析主流程

解析是「BFS 选版本 → 后置拓扑排序 → 后置计费」三段式，中间任何一步出错都**整体失败**，不返回部分结果。`repo://src/dependencies.ts#L90-L295`

<!-- openwiki: mermaid parse failed and this diagram was converted to a text fence so it does not break rendering. Fix the diagram source and restore the mermaid fence. Parser error: Heuristic: an unescaped angle bracket inside a label breaks rendering; rephrase the label. -->
```text
flowchart TD
  start["根插件入队：range = rootVersionRange 或 *，depth 0"] --> loop{"队列非空?"}
  loop -- 是 --> depth{"item.depth > maxDepth?"}
  depth -- 是 --> errLimit["返回 ok:false code:limit"]
  depth -- 否 --> lookup{"lookup id 命中目录?"}
  lookup -- 否 --> optMissing{"optional?"}
  optMissing -- 是 --> warn["warnings 追加一条，跳过"]
  optMissing -- 否 --> errNotFound["返回 ok:false code:not_found"]
  warn --> loop
  lookup -- 是 --> range{"validRange 合法?"}
  range -- 否 --> errRange["返回 ok:false code:invalid_range"]
  range -- 是 --> already{"该插件已选版本?"}
  already -- 否 --> pick["maxSatisfying 全部版本取最高"]
  pick --> pickOk{"有结果?"}
  pickOk -- 否 --> optNoMatch{"optional?"}
  optNoMatch -- 是 --> warn
  optNoMatch -- 否 --> errNoMatch["返回 ok:false code:no_matching_version"]
  pickOk -- 是 --> store["写入 chosen 与 constraints，检查 maxNodes"]
  already -- 是 --> addRange["追加约束；已选中版本满足则跳过"]
  addRange --> stack["否则在全部版本里取同时满足所有约束的最高版本"]
  stack --> stackOk{"有结果?"}
  stackOk -- 否 --> errConflict["返回 ok:false code:version_conflict"]
  stackOk -- 是 --> store
  store --> expand["按选中版本展开子依赖入队 depth+1"]
  expand --> loop
  loop -- 否 --> topo["DFS 后序拓扑排序 + 环检测"]
  topo --> cycle{"发现环?"}
  cycle -- 是 --> errCycle["返回 ok:false code:cycle"]
  cycle -- 否 --> depthFill["按主插件可达路径回填 depth"]
  depthFill --> bill["计费：未拥有项求和 + install_pack 消耗清单"]
  bill --> ok["返回 ok:true order / lock / billing / warnings"]
```

图：`resolveDependencyGraph` 的控制流。两条失败支路（`limit` / `cycle` / `version_conflict` 等）都从函数直接 `return`，因此成功结果永远是一份自洽的图。

### 版本选择：永远取「满足范围的最高版本」

首次遇到某个插件时，取 `plugin.versions` 里的**版本字符串数组**交给 `maxSatisfying(versions, item.range)`。注意 `semver` 的默认行为：预发布版本不会被 `*` 或普通范围选中，除非范围本身显式包含预发布标识。`repo://src/dependencies.ts#L149-L199`

测试用「全站工程师 1.3.0 → java ^2.1.0 / vue3 ^1.4.0」固定了这一点：目录里 java 有 `2.1.0` 与 `2.2.1`，最终选 `2.2.1`；vue3 选 `1.5.0`。`repo://src/dependencies.test.ts#L31-L49`

展开子依赖时用的是**被选中那个版本**的 `dependencies`（`catalogVersion?.dependencies`），所以不同版本的依赖图可以不同，这也意味着目录必须为每个版本单独提供依赖声明。`repo://src/dependencies.ts#L201-L212`

### 版本冲突：取交集，取不到就失败

同一个插件被多条依赖路径要求不同范围时，策略不是「就近优先」也不是「各装一份」，而是**单实例 + 交集**：`chosen` 里每个 `pluginId` 只有一个版本。`repo://src/dependencies.ts#L151-L175`

- 已选版本满足新范围 → 只把新范围记进 `constraints`，不再动图；
- 已选版本不满足 → 在目录全部版本里筛出**同时满足所有已记录范围 + 新范围**的候选，再对这些候选做 `maxSatisfying(candidates, '*')`；
- 候选为空 → `version_conflict`，`detail.ranges` 会把冲突的所有范围列出（便于前端提示「谁和谁打架」）。

测试给出的典型场景是 `a → b ^2.0.0` 与 `a → c → b ^1.0.0`：目录里 b 只有 `2.0.0`，交集为空，因此 `version_conflict`。`repo://src/dependencies.test.ts#L120-L138`

`constraints` 的累积是**就地修改 Map 里的数组**（`ranges.push(item.range)` 后 `constraints.set`），所以后续再冲突时最先记录的范围一定在列表里。

### 拓扑排序与环检测：在最终图上做，而不是在 BFS 过程中

BFS 只负责选版本，**环检测发生在确定所有版本之后**：先按 `chosen` 构造 `nodes` 图（每个节点的 `dependencies` 取其已选版本的子依赖 id 列表），再用 `visiting` / `done` 三色 DFS 做后序 push。后序保证**被依赖者先入 `order`**，测试固定为 `c → b → a` 与 `java, vue3, fullstack`。`repo://src/dependencies.ts#L216-L251` `repo://src/dependencies.test.ts#L99-L118`

发现环时返回 `cycle`，`message` / `detail.cycle` 是形如 `a → b → a` 的路径字符串。因为 DFS 会遍历所有节点（`for (const id of nodes.keys())`），所以即使环不可从主插件到达也会被发现。

`ResolvedNode.depth` 在拓扑排序之后**重新计算**：从主插件出发做「带剪枝的 BFS/DFS」（`best <= depth` 即停止），取每个插件到主插件的**最短路径长度**用于 UI 展示；不可达节点的 depth 保持构造时的 `0`。`repo://src/dependencies.ts#L252-L261`

### lock：范围 → 精确版本

`lock` 是 `{ pluginId: 精确版本 }`，由最终 `order` 直接映射而来，**包含主插件自身**。这就是「复现安装」的载体：同一份 lock 重放不会因为目录发布新版本而漂移。测试断言 `{ java: '2.2.1', vue3: '1.5.0', fullstack: '1.3.0' }`。`repo://src/dependencies.ts#L286-L286` `repo://src/dependencies.test.ts#L45-L49`

### 上限与可选依赖

| 机制 | 默认 | 触发点 | 结果 |
| --- | --- | --- | --- |
| 深度上限 `maxDepth` | 8 | 出队时 `item.depth > maxDepth`（根为 depth 0） | `limit`，detail 带 `pluginId` / `depth` |
| 节点上限 `maxNodes` | 64 | 新插件写入 `chosen` 后 `chosen.size > maxNodes` | `limit`，detail 带 `rootId` |
| 可选依赖缺失 | — | `lookup` 未命中 | `warnings` 一条，跳过 |
| 可选依赖无匹配版本 | — | `maxSatisfying` 返回 null | `warnings` 一条，跳过 |

节点上限统计的是**去重后的插件数**，可选依赖被跳过时不计数；深度上限统计的是发现路径的长度。测试用 `maxDepth: 3` 跑一条 `p0 → … → p9` 的链，断言 `limit`。`repo://src/dependencies.ts#L95-L96` `repo://src/dependencies.ts#L119-L128` `repo://src/dependencies.ts#L178-L198` `repo://src/dependencies.test.ts#L167-L182`

可选依赖之所以「只告警」，是因为业务上它是增强而非前提（缺了装其他插件仍然可用）。但**告警只覆盖「找不到」和「没有匹配版本」两种情形**——详见下文差异表。

## 统一计费模型

计费是解析结果的**最后一段**，输入是同一个 `order`，没有第二套遍历。`repo://src/dependencies.ts#L263-L294`

```mermaid
flowchart LR
  order["order 中的每个节点"] --> split["拆成 principal（主插件）与 dependencies（其余）"]
  split --> line["每行转成 BillingLine：pluginId / displayName / licenseType / priceCents / owned / isPrincipal"]
  line --> own["owned = ownedPluginIds 是否含该 id"]
  own --> sum["totalCents = 所有 !owned 行的 priceCents 求和"]
  sum --> pack["install_pack 节点写入 perInstallConsumption 计数 1"]
```

图：账单拆解。所有权只由调用方传入的 `ownedPluginIds` 决定，SDK 不查询授权库。

### totalCents：一行一条，已拥有的不重复收费

- **账单总额 = 主插件 + 未拥有的付费依赖**。主插件与依赖走完全相同的 `owned` 判断，所以「主插件已买过、只付依赖」与「只买主插件」都能表达；测试断言未拥有时 `9900 + 4900`，传入 `ownedPluginIds: ['java']` 后只剩 `9900`。`repo://src/dependencies.test.ts#L54-L78`
- `currency` 硬编码为 `'CNY'`，没有多币种参数。`repo://src/dependencies.ts#L287-L288`
- **金额只由 `priceCents` 决定，不看 `licenseType`**（见差异表第 1 条）；免费插件按约定 `priceCents` 为 0，因此「免费依赖不收费」的测试成立。`repo://src/dependencies.ts#L275-L277`

### perInstallConsumption：按安装次数授权的消耗清单

`licenseType: 'install_pack'` 的插件按「每次安装消耗 1 次」计费，SDK 只**返回**清单：`Record<pluginId, 1>`，覆盖 `order` 中所有 `install_pack` 节点（含主插件）。`repo://src/dependencies.ts#L278-L281` `repo://src/dependencies.test.ts#L80-L97`

三条必须由调用方承担的语义（SDK 明确不做）：**不扣减**授权次数、**不校验**剩余次数是否够、**不处理**并发或多端重复安装。规则注释写得直接：「perInstallConsumption 全量返回，由调用方扣减」。`repo://src/dependencies.ts#L10-L10`

`perpetual` / `subscription` / `free` 在计费逻辑里只影响「是否被算进 `totalCents`」（通过 `priceCents`），`licenseType` 本身唯一的运行时作用是筛出 `install_pack`。

## 失败语义：一个封闭的错误码联合

失败结果是 `{ ok: false, code, message, detail? }`，`code` 是 6 值封闭联合，**新增一种失败原因属于破坏性变更**（消费方的 `switch` 会漏分支）。`repo://src/dependencies.ts#L61-L81`

| code | 触发条件 | 是否受 `optional` 影响 |
| --- | --- | --- |
| `not_found` | `lookup(id)` 返回 null/undefined | 是 → 降级为 warning |
| `invalid_range` | 声明的范围 `validRange()` 为 null（目录数据绕过了 manifest 校验） | **否**，即使 optional 也硬失败 |
| `no_matching_version` | 该插件所有版本都不满足范围 | 是 → 降级为 warning |
| `version_conflict` | 多范围交集为空 | 否 |
| `cycle` | 最终图上存在环 | 否 |
| `limit` | 超过 `maxDepth` 或 `maxNodes` | 否 |

失败时**不返回任何部分结果**（没有 `order` / `lock` / `billing`），调用方无法「先装能装的」。这是刻意的设计选择：半装状态在宿主侧难以回滚。

## 规则注释 vs 测试行为：已证实的差异

页面编写约定要求：规则以 `dependencies.ts` 顶部注释 + 测试为准，冲突时以**测试行为**为准并记录差异。以下每条都能从代码与 `dependencies.test.ts` 读出。

| # | 规则注释 / 直觉 | 实际行为（以代码为准） | 证据 |
| --- | --- | --- | --- |
| 1 | 「付费依赖统一计费」暗示按 `licenseType` 判付费 | `totalCents` 只对 `priceCents` 求和，完全不看 `licenseType`；免费插件若目录里填了非 0 `priceCents` 会被收费。「免费不收费」的测试成立只因为测试 helper 的默认 `priceCents` 是 0 | `repo://src/dependencies.ts#L275-L277` `repo://src/dependencies.test.ts#L4-L23` |
| 2 | 「可选依赖装不上只警告」 | 只有「插件不存在」与「无匹配版本」降级为 warning；**非法 semver 范围仍然整体失败** `invalid_range`，因为范围校验排在 optional 判断之前 | `repo://src/dependencies.ts#L142-L148` `repo://src/dependencies.test.ts#L155-L164` |
| 3 | 交集重选应让图随之收敛 | 重选到更低版本后只**追加**新版本的子依赖，不清理旧版本已入队/已 `chosen` 的子节点，这些「孤儿」仍会进入 `order` / `lock` / `billing`（depth 回填阶段因其不可达而保持 0）。该路径在本仓无成功重选的测试覆盖 | `repo://src/dependencies.ts#L151-L175` `repo://src/dependencies.ts#L201-L212` `repo://src/dependencies.ts#L252-L261` |
| 4 | 冲突信息列出「谁要求了什么」 | `ranges` 已先 `push(item.range)`，随后又拼 `[...ranges, item.range]`，因此 `message` / `detail.ranges` 会把**当前这条范围重复一次** | `repo://src/dependencies.ts#L151-L169` |
| 5 | — | 重选分支末尾有两个连续 `continue;`，第二个不可达，属遗留代码 | `repo://src/dependencies.ts#L170-L174` |
| 6 | 「已拥有的不重复收费」 | 对 `install_pack` 不成立地一致：已拥有的 `install_pack` 插件**仍然**记入 `perInstallConsumption`（授权次数消耗与买断所有权是两回事，但注释未说明） | `repo://src/dependencies.ts#L278-L281` |

第 1、2、3 条会影响真实账单或安装结果，属于应修复项；第 4、5 条只影响提示文案与可读性。这些条目的状态跟踪在缺陷页 [已知缺陷](/openwiki/quality/defects.md)。

## 与其他契约的衔接

- **上游声明**：`plugin.json` 的 `dependencies` 与 secret 参数、permissions、legal、install 一起被校验，字段语义见 [插件模型](/openwiki/concepts/plugin-model.md)；解析器的输入类型 `PluginDependencyDeclaration` 就是那份 schema 的 `z.infer`。`repo://src/manifest.ts#L244-L246`
- **下游动作**：宿主拿到 `order` 后按序执行安装、用 `lock` 落库/复现、用 `billing.totalCents` 生成订单、用 `perInstallConsumption` 扣授权，这条端到端链路见 [插件安装与解析流程](/openwiki/workflows/plugin-install-resolution.md)。
- **目录数据契约**：`CatalogLookup` 是唯一的数据入口（`(pluginId) => CatalogPlugin | null | undefined`），因此同一份解析器可以被目录服务、离线快照或测试桩驱动；本仓库不含任何目录实现。`repo://src/dependencies.ts#L17-L30`

## 聚焦测试

`src/dependencies.test.ts` 共 7 个用例，全部通过公开返回值断言行为而非内部结构，可以当作这份业务规则的**可执行规格**：`repo://src/dependencies.test.ts#L30-L183`

| 用例意图 | 断言的可观察结果 |
| --- | --- |
| 嵌套 + 顺序 + lock + 免费 | `order = ['java','vue3','fullstack']`、`lock` 精确到 `2.2.1` / `1.5.0` / `1.3.0`、`totalCents = 0` |
| 与计费所有权 | 未拥有 `9900+4900`，传 `ownedPluginIds` 后 `9900` 且 `owned: true` |
| 按安装次数授权 | `perInstallConsumption = { 'pack-root': 1, 'pack-dep': 1 }` |
| 三层递归 | `order = ['c','b','a']` |
| 环 | `code = 'cycle'` |
| 冲突 / 无匹配 / 缺失 / 可选缺失 | 四个 code 依次为 `version_conflict` / `no_matching_version` / `not_found`，可选缺失得到 1 条 warning |
| 深度上限 | `maxDepth: 3` 时 `code = 'limit'` |

未覆盖的分支（可作为补充测试的入口）：**成功重选版本**（差异表第 3 条）、`maxNodes` 上限、`invalid_range`、`install_pack` 与所有权叠加、跨版本依赖差异（同一插件两个版本声明不同子依赖）。
