---
type: integration-contract
title: 与宿主平台（IM-Plugin-Platform / InteMatrix-Background）的契约
description: 以 @octanttech/plugin-runtime-sdk（v1.0.0，仅 dist 入口的 ESM 私有包）为 SDK 承诺面，逐项拆开宿主实现面：包扩展名与 kind 的两道独立闸门、安装入口只能由用户点击、v4 hostApis 与 sandbox runtime 声明、依赖 lock 与扣费的分工、SM2 私钥/KEK 的托管边界，以及必须逐字对齐的跨端常量。
tags: [host-integration, plugin-contract, plugin-platform, sandbox-capabilities, key-custody, interoperability]
sources:
  - id: openwiki-source-b6a7ea66d1ecbf64ce4ded17
    resource: repo://examples/fast-example/PLUGIN.md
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
  - id: openwiki-source-64ec8f980237b1cde002988e
    resource: repo://src/sm4.ts
generated: { by: "openwiki/0.5.2", at: "2026-11-18T07:40:41.930Z" }
verified:
  - by: openwiki/0.5.2
    at: 2026-11-18T07:40:41.930Z
---

# 与宿主平台（IM-Plugin-Platform / InteMatrix-Background）的契约

`@octanttech/plugin-runtime-sdk`（v1.0.0，ESM，`exports` 只有 `.` 一个键并指向构建产物 `./dist/index.js` / `./dist/index.d.ts`，私有发布在 GitHub Packages）**不运行插件**：它只**校验声明、解析依赖、实现国密原语**。真正按下安装按钮、执行 `install.sh`、起沙箱跑工具、扣减安装次数、保管 SM2 私钥与 KEK 的，是宿主平台（`IM-Plugin-Platform` / `InteMatrix-Background`）。`repo://package.json#L2-L13` `repo://src/manifest.ts#L1-L11` `repo://src/dependencies.ts#L1-L11`

这层关系决定了契约的读法：宿主是**唯一调用方**，它 `import` 这个包并直接调用其中的函数；SDK 侧没有任何服务进程、版本协商或远程协议，因此**导出符号的改名、删除或签名变化会当场打断宿主代码**，而宿主唯一的自保手段是锁版本（`bun add @octanttech/plugin-runtime-sdk@^1.0.0`，并按 README 配置 `@octanttech:registry` 与 token）。`repo://README.md#L5-L16` `repo://src/index.ts#L1-L4` 导出面逐符号清单见 [类型导出面与公共 API](/openwiki/architecture/public-api-surface.md)，本页只讨论「哪一侧承诺什么」。

所以这份契约只能从两侧分别读：

- **SDK 承诺什么**：某个输入是否合法（manifest / 包名 / 依赖图），以及密码学常量的字面编码。这些有代码、有测试，可以逐字引用。
- **宿主必须实现什么**：安装时机与执行、沙箱调度、扣费、密钥持有、防重放。这些在本仓库**只有注释与示例文档的证据**，实现细节全部标「待确认」。

字段级规则与业务模型不在此重复：manifest 字段见 [manifest 字段与 capabilities 参考](/openwiki/concepts/manifest-and-capabilities.md)，Pro/Fast/统一插件的业务含义见 [插件业务模型](/openwiki/concepts/plugin-model.md)，密文协议的算法层与推导规则见 [参数密文协议](/openwiki/concepts/param-cipher-protocol.md)，跨端风险条目统一记录在 [当前已知缺陷](/openwiki/quality/defects.md)。

## 契约分界：声明面 vs 执行面

```mermaid
flowchart TD
  subgraph DECL["SDK 声明面 可校验 有测试"]
    M["manifest v2 或 v4 字段与 kind 边界"]
    P["包文件名与 kind 或 .plugin 后缀"]
    D["dependencies semver 范围"]
    C["params kind secret 与 permissions.secrets"]
    A["crypto 常量 SM2 模式 AAD 版本串"]
  end
  subgraph HOSTEXEC["宿主执行面 本仓库无实现 待确认"]
    CLICK["安装入口 只由用户点击触发"]
    INST["按 order 依次执行 install 与 verify"]
    SAND["沙箱执行 tools hooks runtime"]
    BILL["下单 扣减安装次数 返还失败次数"]
    KEY["SM2 私钥与 KEK 托管 公钥下发"]
    RP["nonce 防重放 与 pluginId 上下文比对"]
  end
  M --> CLICK
  P --> CLICK
  CLICK --> INST
  M --> SAND
  D --> BILL
  C --> KEY
  A --> KEY
  C --> RP
```

图：SDK 校验的五类声明如何落到宿主的六类执行责任上；右半侧在本仓库没有代码，只有注释与示例文档。

| 契约项 | SDK 侧（有代码/测试） | 宿主侧（必须实现，待确认） |
| --- | --- | --- |
| 包与 kind 的对应 | `validatePackageFileName` / `validateUnifiedPackageFileName` 只做后缀判断，需调用方主动调用 | 安装前同时调用 manifest 校验与包名校验，两道闸门都过才继续 |
| 安装时机 | 无任何安装入口函数 | 只响应用户点击，`agent` 不得触发安装 |
| 安装执行 | 只描述 `install.mode/script/bundle/verify/timeoutMs` | 按 `order` 依次执行脚本、跑 `verify`、守住 `timeoutMs`、按平台解包 bundle |
| 能力边界 | 校验 `permissions` / `capabilities` 的**声明** | 把声明落实为真实的 fs/net/exec 策略 |
| 依赖与计费 | `resolveDependencyGraph` 返回 `order`/`lock`/`billing` | 提供目录数据、写 lock、下单、扣减安装次数 |
| 密文密钥 | `Sm2Keyring`、`ParamSecretBox`、`loadParamKekFromEnv` | 持私钥与 KEK、下发公钥、做 nonce 与上下文校验 |

## 包扩展名与 kind：两道独立闸门

SDK 把「包文件名」和「manifest 里的 kind」当成**两个互不耦合的校验**，而不是一次原子操作。`PLUGIN_PACKAGE_EXTENSIONS` 固化 `pro → .proplugin`、`fast → .fastplugin`，`expectedPackageExtension(kind)` 暴露期望值，`validatePackageFileName(fileName, kind)` 做**大小写不敏感**的 `endsWith` 判断，注释写明用途是「防把 `.proplugin` 装进 Fast 槽」。它返回 `{ ok: false, issue }`，不抛异常。`repo://src/manifest.ts#L15-L21` `repo://src/manifest.ts#L264-L278`

关键在于 `validatePluginManifest` **不接收文件名**，`validatePackageFileName` **不接收 manifest**：没有任何函数把两者交叉校验。宿主安装流程必须两个都调，否则一个 `kind: 'fast'` 的 manifest 配一个 `demo.proplugin` 文件可以分别通过各自的检查。测试固定了四种组合（`.proplugin`+pro ✅、`.fastplugin`+fast ✅、`.fastplugin`+pro ❌、`.zip`+fast ❌）。`repo://src/manifest.ts#L252-L278` `repo://src/manifest.test.ts#L111-L116`

v4 把这层简化为「只接受 `.plugin`」：`UNIFIED_PLUGIN_PACKAGE_EXTENSION` 是常量，`validateUnifiedPackageFileName(fileName)` **没有 kind 参数**，`.proplugin` / `.fastplugin` 一律拒绝。`repo://src/manifest.ts#L289` `repo://src/manifest.ts#L506-L517` `repo://src/manifest.test.ts#L158-L162`

**没有 schemaVersion 路由函数**：`src/index.ts` 只是四条 `export *`，仓库里不存在「按 `schemaVersion` 自动选择 v2 或 v4 校验器」的入口。宿主必须自己读 `schemaVersion` 再决定调 `validatePluginManifest` 还是 `validateUnifiedPluginManifest`，并且要自己决定「v2 包是否仍允许上架」——代码只说明 v2 是 legacy 兼容、新上架只接受 v4 schema。`repo://src/index.ts#L1-L4` `repo://src/manifest.ts#L280-L289`

## 安装入口只能由用户点击触发

这条纪律的原话只出现在 `src/manifest.ts` 的文件头注释：

> `agent 永不安装插件：入口只有用户点击（安装动作由 web 触发，与 manifest 无关）。`

`repo://src/manifest.ts#L10`

它的证据强度必须说清楚：仓库里**没有任何安装入口函数**，也没有可供 agent 调用的安装 API，因此 SDK 既无法执行也无法拦截这条规则——它是纯粹的**宿主侧不变量**。宿主需要保证「web 用户点击」是唯一入口，并且 agent 侧工具集里不存在安装能力。Pro 示例文档从行为侧印证了这一点：「用户点击安装时异步执行 `install.sh`（离线包库，不访问公网）；失败会返还安装次数。」`repo://examples/pro-example/PLUGIN.md#L17-L19`

同时，manifest 的 `install` 字段只描述**怎么装**（脚本、bundle、verify、超时），不含「何时装、谁装、装几次」。宿主若把 `install` 当作可被任意调用方触发的接口描述，就违反了契约原意。SDK 是否被宿主真正按此调用，本仓库**无法证明，待确认**；对应的风险见 [当前已知缺陷](/openwiki/quality/defects.md)。

## 执行能力边界：SDK 拒绝什么，宿主必须保证什么

### v2：`kind` 是跨字段开关

`kind` 在 v2 里触发一整套拒绝规则：`kind: 'pro'` 没有 `install` 直接失败；`kind: 'fast'` 出现 `install`、出现 `permissions.exec: true`、或 `scripts` 里任何路径不以 `.py|.ts|.mts|.cts` 结尾，都失败。校验失败时返回 `{ ok: false, issues: string[] }`（形如 `path: message`），**不返回部分结果**。`repo://src/manifest.ts#L155-L181` `repo://src/manifest.ts#L248-L262` `repo://src/manifest.test.ts#L70-L83`

### `permissions` 是声明，不是策略

`pluginPermissionsSchema` 里 `exec` 是布尔、`net` 是主机名（`[:端口]`）数组且最多 50 条（正则明确要求「不要写协议」）、`secrets` 是参数 key 列表；SDK **不做任何执行或网络访问**，只校验声明形状。真正的「能连哪些主机、能不能 fork 进程、读哪个目录」是宿主的沙箱策略。`repo://src/manifest.ts#L64-L72` `repo://src/manifest.ts#L291-L298`

Fast 示例把宿主侧预期写得很具体：「安装到代码仓后由宿主用受限 runner 执行脚本（python/ts，默认无网络）」，且「脚本超时/异常只让该工具不可用，不影响整轮对话」。这两条都是宿主语义，SDK 无实现、无测试。`repo://examples/fast-example/PLUGIN.md#L16-L26`

### 安装超时、bundle 与失败语义

`install.timeoutMs` 被限制在 1000 ms 到 30 分钟之间，默认 15 分钟；v4 的 `install.script` **必须是 `.sh`**（`refine(value.endsWith('.sh'))`），即宿主安装器必须能执行 shell，`capabilities.runtime.install` / `verify` 则是可选的补充路径。SDK 只校验值与后缀，**不执行、不计超时**。`repo://src/manifest.ts#L93-L99` `repo://src/manifest.ts#L300-L326`

v2 的 `install.mode` 是 `script` / `bundle` / `script+bundle` 三选一，`superRefine` 交叉约束「非 bundle 模式必须有 script、非 script 模式必须有 bundle」；`bundle` 形状是 `{path, platforms[]}`（platforms 至少一项）——**按平台解包、解压、落到插件根的具体动作全在宿主**，SDK 只确认字段齐备。Pro 示例对应的宿主行为是「幂等安装/校验 JDK 与 Maven，离线环境可从自带 `toolchain/` 解包」。`repo://src/manifest.ts#L82-L111` `repo://examples/pro-example/PLUGIN.md#L7-L10`

失败语义同样落在宿主：Pro 工具链安装失败 → 该代码仓阶段 **fail-closed**、提示用户重试、不静默降级；安装失败 → **返还安装次数**。`repo://examples/pro-example/PLUGIN.md#L30-L32` `repo://examples/pro-example/PLUGIN.md#L17-L19`

## v4：`hostApis` 与 sandbox runtime 声明

v4 统一插件把「能做什么」从隐式约定变成了显式声明，其中两项直接指向宿主：

**`capabilities.hostApis`** 是 6 值枚举 `['files', 'exec', 'secrets', 'apiKeys', 'events', 'runtime']`，最多 20 项，默认 `[]`。SDK 只做枚举与数量校验，**不解释每个值的语义**——`files` 对应什么路径范围、`apiKeys` 与 `permissions.secrets` 有何区别，全部由宿主定义。`repo://src/manifest.ts#L376-L388`

注意 `hostApis` 与 `permissions` 是**两套并行声明，SDK 不做一致性校验**：声明 `hostApis: ['secrets']` 却在 `permissions.secrets` 里留空，仍然能通过 v4 校验（v4 的 `permissions` 只有 `exec` / `net` / `secrets`，`fs` 字段已被移除）。`repo://src/manifest.ts#L425` `repo://src/manifest.ts#L432-L486` `repo://src/manifest.test.ts#L147-L156`

**`capabilities.runtime`** 描述「自带运行时」：`{id, version, install?, verify?, testCommand?}`，注释把 `testCommand` 定义为「验收命令：安装后必须能执行（例如 `python3 --version`）」。也就是说**安装后的验收由宿主执行**，`runtime` 是单值字段（一个插件只能声明一个 runtime）。`repo://src/manifest.ts#L367-L374` `repo://src/manifest.ts#L381`

**`capabilities.tools`** 的 `entry` 是「插件内可执行入口（相对插件根），由 sandbox 执行」，`runtime` 用于指定 `node` / `bun` / `python` / `shell`，注释说「缺省按扩展名推断」——但 SDK 里**没有任何推断实现**，推断与调度都是宿主的活。`timeoutMs` 同样是单次执行超时上限，由 sandbox 落实。`repo://src/manifest.ts#L328-L345`

**`capabilities.hooks`** 声明 `event: 'install' | 'uninstall' | 'before_tool' | 'after_tool'` 与 `entry`/`runtime`/`timeoutMs`：宿主必须在四个时机调用对应脚本。**`capabilities.skills`** 的 `{name, description, path, requires[]}` 也只是声明——`requires` 里的字符串（测试用 `runtime:python`）没有解析器，宿主自己定义命名空间并据此校验依赖是否满足。**`capabilities.provider`** 是 `z.record(z.string(), z.unknown())`——SDK **完全不校验结构，也不定义任何 Provider 接口**，宿主自己解释。`repo://src/manifest.ts#L347-L365` `repo://src/manifest.ts#L376-L388` `repo://src/manifest.test.ts#L137-L143`

最后，`scope`（`project` / `user`，默认 `project`）与 `pricing`（`free` / `paid`，无金额）是**授权层的输入**，不是 SDK 的判定：真正的授权类型 `licenseType` 与金额 `priceCents` 只存在于目录侧 `CatalogPlugin`，由宿主提供。`repo://src/manifest.ts#L410-L418` `repo://src/dependencies.ts#L15-L28`

## 依赖 lock 与扣费：SDK 只算，宿主执行

`resolveDependencyGraph(rootId, lookup, options)` 是**纯函数**：目录数据通过注入的 `CatalogLookup` 传入，它不访问网络或磁盘、不写 lock 文件、不扣费。成功时返回 `{ order, lock, billing, warnings }`，失败时返回稳定错误码。`repo://src/dependencies.ts#L30` `repo://src/dependencies.ts#L90-L99`

| 输出 | 契约含义 | 谁消费 |
| --- | --- | --- |
| `order: ResolvedNode[]` | **被依赖的先装**（拓扑序），每项含 `version`、`licenseType`、`priceCents`、`depth` | 宿主按序执行安装；测试固定 `['java','vue3','fullstack']` 与 `['c','b','a']` 顺序 |
| `lock: Record<string, string>` | `pluginId → 精确版本`，用于复现安装；semver 范围在解析时就被解析成确定版本（`maxSatisfying`） | 宿主持久化 |
| `billing.principal` / `billing.dependencies` | 主插件与依赖逐行明细，带 `owned` 与 `isPrincipal` | 宿主下单页 |
| `billing.totalCents` | **只累计未拥有项**：主插件 + 未拥有的付费依赖 | 宿主计费 |
| `billing.perInstallConsumption` | `install_pack` 授权的插件各计 1 次；注释写明「全量返回，由调用方扣减」 | 宿主扣减 |
| `warnings` | 可选依赖缺失 / 无匹配版本时的降级提示 | 宿主展示 |

证据：`repo://src/dependencies.ts#L229-L296` `repo://src/dependencies.test.ts#L31-L52` `repo://src/dependencies.test.ts#L80-L97`

**所有权由宿主注入，SDK 不知道真实授权**：`ownedPluginIds` 是 `ResolveOptions` 的输入，`totalCents` 只是对 `owned` 为 false 的行求和。已拥有的依赖不重复收费这条业务规则，是靠宿主传对 `ownedPluginIds` 才成立的；传错就等于算错账。`repo://src/dependencies.ts#L83-L88` `repo://src/dependencies.ts#L265-L281` `repo://src/dependencies.test.ts#L54-L78`

**失败与限额也是宿主的策略点**：解析失败返回 `code` ∈ `not_found` / `invalid_range` / `no_matching_version` / `version_conflict` / `cycle` / `limit`（附 `message`、可选 `detail`），宿主负责映射成用户可见文案；`maxDepth` 默认 8、`maxNodes` 默认 64，是本仓库给的默认策略，宿主可覆盖。`repo://src/dependencies.ts#L61-L82` `repo://src/dependencies.ts#L95-L96` `repo://src/dependencies.ts#L191-L198` `repo://src/dependencies.test.ts#L110-L183`

lock 的形状很薄：只有 `id → version`，没有嵌套、哈希或完整性字段，因此「复现安装」的保证强度取决于宿主的包存储是否按 `pluginId@version` 可寻址——这一点**待确认**。

## 密文密钥由谁保管

```mermaid
flowchart LR
  FE["前端 只有 SM2 公钥"] -- "SM2 cipherMode 1 密文 hex + keyId" --> API["宿主 API 层"]
  API -- "decryptParamPayload" --> KR["Sm2Keyring 服务端私钥"]
  API -- "nonce 校验 与 pluginId 比对 待确认" --> RP["Redis 与请求上下文"]
  API -- "encrypt value 与 AAD 三元组" --> BOX["ParamSecretBox KEK"]
  BOX -- "valueCipher cipherIv dekWrapped cipherKeyId" --> DB[("plugin_params 文本列")]
  KEK["PLUGIN_PARAM_KEK 32 字节 env 或 KMS"] --> BOX
```

图：密钥材料三处分置——前端只有公钥、服务端只有私钥与 KEK、数据库只有信封。

| 材料 | 存放位置 | 宿主责任 | 证据 |
| --- | --- | --- | --- |
| SM2 私钥 | 服务端 env / KMS（`PLUGIN_SM2_PRIVATE_KEY`） | 组装 `Sm2Keyring`，按请求带来的 `keyId` 选私钥 | `repo://src/crypto.ts#L59-L99` `repo://scripts/generate-keys.ts#L1-L23` |
| SM2 公钥 | 前端（`PLUGIN_SM2_PUBLIC_KEY`） | 提供下发接口（`publicKeys()` 返回 `{alg, keyId, publicKey}`） | `repo://src/crypto.ts#L51-L82` |
| KEK | 服务端 env / KMS（`PLUGIN_PARAM_KEK`，32 字节） | 用 `loadParamKekFromEnv` 读入，构造 `ParamSecretBox` | `repo://src/crypto.ts#L190-L216` |
| DEK | 内存，随记录包裹后落库 | 每条记录新随机，无需持久化 | `repo://src/crypto.ts#L218-L241` |
| 数据库 | `plugin_params` 的 `cipher_*` 文本列 | 只存信封，不存明文与 KEK | `repo://src/crypto.ts#L1-L15` `repo://src/crypto.ts#L151-L164` |

`Sm2Keyring` 的构造参数是**密钥数组**，`keyFor` 默认取 `keys[0]`（而不是构造时传入的 `activeKeyId` 参数——该字段目前未被任何逻辑使用），未知 `keyId` 抛 `invalid_key`、没有回退。这意味着：轮换兼容的前提是宿主把前端回传的 `keyId` 原样透传进 `decryptParamPayload` 的 `options.keyId`，并且靠数组顺序表达「当前密钥在前」；漏传 `keyId` 会静默退化到第一把密钥。`repo://src/crypto.ts#L59-L99` `repo://src/crypto.test.ts#L22-L68`

SDK **明确不做、因此必须由宿主补上**的三件事：

1. **nonce 级防重放**——注释指明「nonce 由 API 层用 Redis 校验」；`assertFreshTimestamp` 只覆盖时间半部分，同一密文在 ±2 分钟内原样重发是通过的。`repo://src/crypto.ts#L101` `repo://src/crypto.ts#L140-L149`
2. **`pluginId` 与请求上下文一致性**——`decryptParamPayload` 只是把载荷里的 `pluginId` 原样返回，**是否属于本次请求的插件必须由调用方断言**。`repo://src/crypto.ts#L101-L124`
3. **错误归一化**——信封层 `decrypt` 对算法不符、结构损坏、解包失败、tag 不匹配一律返回 `null`，对外只应给统一错误、不泄露细节。`repo://src/crypto.ts#L243-L269`

还有一条容易被忽略的**授权键选择**：AAD 绑定的是 `entitlementId`（授权 id）而**不是** `installId`，注释理由是同一条授权下的代码仓新版本可以继承同一份密文。宿主如果传的是安装实例 id，升级后旧密文立刻解不开；反之如果把授权 id 传得过于粗糙（例如按用户而非按授权），密文就可能在授权之间被复用，而 AAD 拦不住。`repo://src/crypto.ts#L166-L184` `repo://src/crypto.test.ts#L73-L82`

## 宿主调用顺序（SDK 侧的确定性部分）

```mermaid
sequenceDiagram
    autonumber
    participant WEB as Web 安装页
    participant HOST as 宿主 InteMatrix-Background
    participant SDK as plugin-runtime-sdk
    participant BILL as 计费与次数
    participant SBX as 安装执行与沙箱

    WEB->>SDK: validatePluginManifest 或 validateUnifiedPluginManifest
    SDK-->>WEB: ok 与默认值填充后的 manifest 或 issues
    WEB->>SDK: validatePackageFileName kind 或 validateUnifiedPackageFileName
    SDK-->>WEB: ok 或 issue
    WEB->>HOST: 用户点击安装 携带包与 manifest
    HOST->>SDK: resolveDependencyGraph 注入 CatalogLookup 与 ownedPluginIds
    SDK-->>HOST: order lock billing warnings 或错误码
    HOST->>BILL: 按 totalCents 下单 并扣减 perInstallConsumption
    HOST->>SBX: 按 order 依次执行 install 与 verify 并守住 timeoutMs
    SBX-->>HOST: 成功 或 失败
    HOST->>BILL: 安装失败时返还安装次数
```

图：宿主侧可以验证的调用顺序；`HOST` 之后各步在本仓库没有实现，仅由注释与示例文档描述，标「待确认」。

两个前后置约束值得单列：`validatePluginManifest` / `validateUnifiedPluginManifest` 会**填充默认值并丢弃未知字段**（例如 v4 校验后 `'kind' in manifest === false`、`'fs' in permissions === false`），所以宿主必须使用**返回的规范化 manifest**去做后续决策，而不是继续用原始 JSON。`repo://src/manifest.test.ts#L146-L156` `repo://src/manifest.ts#L494-L504`

## 跨端互操作常量（改一个字符就换协议）

这些字面量是对端实现（前端、宿主、其它语言的加解密库）必须逐字对齐的部分，不是实现细节。**值的推导过程、信封结构与测试向量见 [参数密文协议](/openwiki/concepts/param-cipher-protocol.md)**，这里只留宿主联调时要核对的清单：

| 常量 | 值 |
| --- | --- |
| SM2 `cipherMode` | `1`（C1C3C2 排列） |
| SM2 明文载荷 | JSON `{pluginId, key, value, ts}`，`ts` 为毫秒 |
| SM2 密文编码 | hex 字符串 |
| 时间窗 | 默认 ±2 分钟，双向判定 |
| `cipherAlg` | 字面量 `'sm4-gcm'`（`PARAM_CIPHER_ALG`），解密时**严格相等比对** |
| `valueCipher` | `` `${ctHex}:${tagHex}` `` |
| `cipherIv` | 12 字节 IV 的 hex（24 字符） |
| `dekWrapped` | `` `${wrapIvHex}:${wrapCtHex}:${wrapTagHex}` `` |
| 值 AAD | `plugin:param:v1\|entitlement=<id>\|plugin=<pluginId>\|key=<paramKey>` |
| 包裹 AAD | `plugin:dek-wrap:v1\|key=<kekKeyId>` |
| KEK 派生 | `SM3(kek ∥ utf8("dek-wrap:<kekKeyId>"))` 取前 16 字节作 SM4 密钥 |
| KEK 长度 | 必须 32 字节；`PLUGIN_PARAM_KEK` 为 64 hex 或 base64 |
| IV 长度语义 | 12 字节走 `J0 = IV ∥ 0x00000001` 快路径；其它长度走 `J0 = GHASH(IV ∥ pad ∥ len)` |

`repo://src/crypto.ts#L22` `repo://src/crypto.ts#L92-L149` `repo://src/crypto.ts#L173-L241` `repo://src/sm4.ts#L191-L204` `repo://src/sm4.ts#L231-L241`

改协议只有一条安全路径：升 AAD 版本串（`plugin:param:v1` → `v2`）并保留旧读分支。`cipherAlg` 不符直接返回 `null`、没有其它算法分支，`valueCipher` / `dekWrapped` 的段数与分隔符不一致即判结构损坏，所以「对端先改、服务端后兼容」的部署顺序会直接丢数据。`repo://src/crypto.ts#L243-L269`

另外两个**同名但不同命名空间**的 `keyId` 必须分清：

- **SM2 `keyId`**（部署侧形如 `sm2-YYYY-MM-DD`）用于选私钥，**不落库**，因此事后无法审计「这条密文当初用哪把证书收的」。
- **`cipherKeyId`** 是 **KEK 的 id**（默认 `k1`），参与两处计算：派生 label `dek-wrap:${cipherKeyId}` 与包裹 AAD `plugin:dek-wrap:v1|key=${cipherKeyId}`，所以记录是自描述的。`ParamSecretBox` 单个实例只绑定一份 KEK 和一个 id，**没有 KEK 环**：换 `PLUGIN_PARAM_KEK` 或 `PLUGIN_PARAM_KEK_ID` 会让所有存量密文不可读，宿主必须自己做「旧盒解、新盒重加密」的迁移。`repo://src/crypto.ts#L151-L164` `repo://src/crypto.ts#L210-L217` `repo://src/crypto.test.ts#L84-L92`

两者的轮换能力不对称，这直接影响宿主的运维编排：SM2 侧可以在同一 `Sm2Keyring` 里带多把密钥做平滑窗口，KEK 侧只能单把生效、靠一次性重加密迁移。密钥生成与轮换的运维步骤见 [密钥管理](/openwiki/operations/key-management.md)；安装解析的端到端流程见 [插件安装与依赖解析](/openwiki/workflows/plugin-install-resolution.md)。

## 跨端互操作与宿主约定风险（集中索引）

以下是**跨端或纯宿主侧**才会暴露的风险，条目正文与严重级别统一记录在 [当前已知缺陷](/openwiki/quality/defects.md)，此处只做索引，便于宿主联调时对照：

1. **SM4-GCM 是自实现**（`src/sm4.ts` 不引入原生依赖），与宿主侧 Java/Go/OpenSSL 实现的互操作需要独立交叉验证，不能只依赖仓库内的国标与 NIST 向量自证。
2. **`cipherAlg` 严格字符串比对**：任何对端写入的历史记录若算法标识不同（大小写、别名），当前实现一律 `null`，没有向上兼容分支。
3. **KEK 无多版本读取**：`cipherKeyId` 具备自描述能力，但没有任何代码按它去挑 KEK，轮换只能停机迁移。
4. **SM2 `keyId` 不落库、`activeKeyId` 未生效**：审计与「按密钥批量重加密」缺少依据；`Sm2PublicKeyInfo.staleAfter` 声明了但从不填充，前端无法自动切密钥；默认密钥实际由密钥数组顺序决定，传错顺序即选错密钥。
5. **`hostApis` 与 `permissions` 无交叉校验**：宿主若直接信任 `hostApis` 授权，可能与 `permissions` 声明不一致。
6. **没有 schemaVersion 路由函数**：v2 与 v4 校验器并列存在，宿主选错入口会得到「看起来合法」的结果。
7. **SDK 没有导出任何宿主 API 类型或定义辅助函数**：README 第 3 行仍宣称提供「工具/Provider/Runtime 定义……与宿主 API 类型」，第 15 行示例导入 `definePlugin` / `defineTool`，`package.json` 的 `description` 也写着「工具定义」，但全仓无这些符号；`src/index.ts` 只是四条 `export *`。插件与宿主之间的能力契约只有 `capabilities.hostApis` 这串枚举字符串，**没有任何类型约束**。`repo://README.md#L3-L16` `repo://package.json#L31` `repo://src/index.ts#L1-L4`
8. **示例仍停在 v2**：两个 `examples/` 的 `plugin.json` 都是 `schemaVersion: 2`，仓库内没有 v4 示例，宿主一侧「v2 是否仍可安装」只能以代码注释为准，业务结论**待确认**。`repo://examples/pro-example/plugin.json#L1-L5` `repo://src/manifest.ts#L280-L289`
9. **包名迁移是一次真实断点**：当前 `name` 为 `@octanttech/plugin-runtime-sdk`，仓库内一些旧文案仍写 `@intematrix-background/plugin-sdk`；宿主若按旧包名与旧 lock 安装会直接解析失败，且包内只有 `dist`（无 `src`），无法靠读源码绕过。`repo://package.json#L1-L13`

## 宿主接入检查清单

1. 读 `schemaVersion`，选对校验器；**用返回的规范化 manifest** 做后续决策。
2. 再单独调包名校验（v2 传 `kind`，v4 只传文件名），两道闸门都过才继续。
3. 安装入口只挂在用户点击上；确认 agent 工具集中没有任何安装能力。
4. 执行安装前先 `resolveDependencyGraph`，把 `ownedPluginIds` 传对，按 `order` 装、按 `lock` 落库。
5. 按 `billing.perInstallConsumption` 扣次数、按 `totalCents` 下单；失败路径要能返还。
6. 把 `permissions` 与 `capabilities.hostApis` 一起翻译成沙箱策略，别只信其中一侧；`skills.requires` 与 `provider` 的语义由宿主自己定义。
7. v4 需实现 `runtime.testCommand` 验收、hooks 四事件调度，以及 `entry` 缺省 `runtime` 的扩展名推断；v2 的 `bundle.platforms` 需要按平台解包。
8. 参数密文：下发带 `keyId` 的公钥、**从请求透传 `keyId`** 选私钥、AAD 传 `entitlementId`、自己做 nonce 去重与 `pluginId` 比对、对外统一错误。
9. 与对端实现约定的常量（cipherMode、hex 拼接格式、AAD 版本串、IV 长度）纳入联调用例，改协议必须升 AAD 版本串并保留旧读分支。
10. 锁住 `@octanttech/plugin-runtime-sdk` 的版本并纳入升级回归：宿主是直接 import 方，SDK 的任何导出面变化都会成为宿主的破坏性变更。
11. 未在本仓库实现的部分（安装执行、沙箱、扣费、密钥托管）以宿主仓库代码为准；本页相关结论标「待确认」，不要反过来当成 SDK 的保证。
