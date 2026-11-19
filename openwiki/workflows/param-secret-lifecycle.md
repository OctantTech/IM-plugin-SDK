---
type: workflow-guide
title: 工作流：密文参数的全生命周期
description: 端到端串联参数密文：前端取公钥并 SM2 加密 → 服务端按 keyId 解密并校验载荷与时间窗（nonce 由 API 层负责）→ ParamSecretBox 信封加密落库 → 读取时解包 DEK 并解密，并标出各阶段失败分支与 AAD 绑定导致的迁移约束。
tags: [workflow, secret-params, sm2, sm4-gcm, envelope-encryption, key-rotation, replay-protection]
sources:
  - id: openwiki-source-b6a7ea66d1ecbf64ce4ded17
    resource: repo://examples/fast-example/PLUGIN.md
  - id: openwiki-source-5b54a58d1b51cd490b0e7162
    resource: repo://package.json
  - id: openwiki-source-f85f098659802a1426928b04
    resource: repo://scripts/generate-keys.ts
  - id: openwiki-source-eca1ad01332e235288c1dbb7
    resource: repo://src/crypto.test.ts
  - id: openwiki-source-e6509e1fe62e435df9208376
    resource: repo://src/crypto.ts
  - id: openwiki-source-ee3512420182c721e479a06d
    resource: repo://src/manifest.ts
generated: { by: "openwiki/0.5.2", at: "2026-11-18T07:40:41.930Z" }
verified:
  - by: openwiki/0.5.2
    at: 2026-11-18T07:40:41.930Z
---

# 工作流：密文参数的全生命周期

本页按**执行顺序**讲一件事：一个 App Secret 从「还没有密钥」到「被读回插件进程」，中间经过哪些阶段、每个阶段的产物是什么、失败时谁该负责。算法细节、AAD 逐字格式与存储字段编码见 [插件参数密文协议](/openwiki/concepts/param-cipher-protocol.md)；密钥的备份、编码判定与不可恢复边界见 [密钥管理](/openwiki/operations/key-management.md)。本页不复述这两处，只把它们的结论按流程串起来。

需要先说清一个边界：这条链路上 SDK 只提供**密码学原材料**——一个密钥生成脚本、一个密钥环、一个信封盒。**数据库读写、nonce 去重、`pluginId` 与请求上下文比对、错误对外映射、把明文注入插件运行环境**全部在宿主侧，仓库内没有对应实现。`repo://src/crypto.ts#L1-L15` `repo://src/crypto.ts#L101-L124`

## 六个阶段一览

```mermaid
flowchart TD
  S0["阶段0 密钥生成：bun run keys"] --> S1["阶段1 密钥环与公钥下发：publicKeys"]
  S1 --> S2["阶段2 前端 SM2 加密：cipherMode 1"]
  S2 --> S3["阶段3 服务端解密与防重放：decryptParamPayload 加 API 层 nonce"]
  S3 --> S4["阶段4 信封加密落库：ParamSecretBox.encrypt"]
  S4 --> S5["阶段5 读取解密：ParamSecretBox.decrypt 返回明文或 null"]
  S4 -.-> S6["阶段6 轮换：SM2 双钥窗口 或 KEK 全量重加密"]
  S5 -.-> S6
```

图：密文参数的六个阶段，虚线是只在密钥变更时才触发的运维路径。

| 阶段 | SDK 入口 | 关键产物 | 责任方 | 失败语义 |
| --- | --- | --- | --- | --- |
| 0 密钥生成 | `bun run keys` → `generateSm2KeyPair` + `randomBytes(32)` | 五个 `KEY=VALUE` 环境变量 | 部署 / 运维 | 无（脚本不校验、不落盘） |
| 1 密钥环与公钥下发 | `new Sm2Keyring(keys)`、`publicKeys()` | `Sm2PublicKeyInfo[]`，当前密钥在前 | 宿主服务端 | 空环构造即抛 `invalid_key` |
| 2 前端加密 | `encryptSm2Payload`（参考实现） | 密文 hex + 选定的 `keyId` | 前端 | 本地时钟漂移即全量失败 |
| 3 解密与防重放 | `decryptParamPayload` | `{pluginId, key, value, ts}` | SDK（时间窗）+ API 层（nonce、上下文） | 抛 `ParamCryptoError`，带 `code` |
| 4 信封加密落库 | `ParamSecretBox.encrypt` | 五个 `cipher_*` 字段 | 宿主服务端 | KEK 非 32 字节 → `invalid_key` |
| 5 读取解密 | `ParamSecretBox.decrypt` | 明文字符串或 `null` | SDK + 调用方错误映射 | **一律 `null`，永不抛异常** |
| 6 轮换 | 无专用入口 | 新 `keyId` 记录 / 新 `cipherKeyId` 记录 | 部署 + 自建迁移脚本 | 旧 `keyId` 移出 → `invalid_key`；旧 KEK 换掉 → `null` |

### 阶段的前置门禁：哪些参数该进这条链路

阶段的输入不是「所有参数」，而是 manifest 里 `kind: 'secret'` 的那部分。这条判定在 `validatePluginManifest` / `validateUnifiedPluginManifest` 阶段就固定了：`kind` 是必填枚举 `plain | secret`（无默认值，避免「以为存了密文其实存了明文」），`secret` 参数**不允许 `default`**，并且必须与 `permissions.secrets` 双向一致。`repo://src/manifest.ts#L45-L58` `repo://src/manifest.ts#L183-L210` 示例插件的 `apiToken` 就是这类参数。`repo://examples/fast-example/PLUGIN.md#L20-L22`

因此改 manifest 里的 `kind` 不会自动改变密码学行为——它只是改变宿主「该不该调用 `ParamSecretBox`」的判断依据，混淆两者的后果是明文落库而没有任何密码学代码报错。

## 阶段 0–2：从密钥到密文

### 阶段 0：一次性的密钥生成

`package.json` 的 `keys` 脚本执行 `bun scripts/generate-keys.ts`，脚本动作只有四步：生成一对 SM2 密钥、`randomBytes(32)` 生成 KEK、按 ISO 日期拼 `sm2-YYYY-MM-DD` 作为 SM2 `keyId`、逐行打印五个变量。KEK 的 id 是**硬编码的 `k1`**。`repo://package.json#L14-L19` `repo://scripts/generate-keys.ts#L12-L24`

两个必须带到流程里的结论：

- 脚本**只写 stdout**，不落文件、不调 KMS，私钥与 KEK 会经过终端与 CI 日志；「只放服务端 env / KMS」是注释里的操作要求，代码没有对应实现。
- **一次运行同时产出传输层与落库层的密钥**，无法只生成其中一种。因此为了轮换 SM2 而重跑脚本会顺手换掉 KEK，而 KEK 没有环、没有双读，结果是全部存量密文立刻返回 `null`。

还有一条容易被「包已发布」误导的流程事实：包的发行面与源码面是分开的。`main` / `types` / `exports` 全部指向 `./dist/index.js` 与 `./dist/index.d.ts`，`files` 白名单只有 `dist`、`examples`、`README.md`，且没有 `bin` 入口。所以 `bun run keys` **只在源码仓库内成立**——下游装到的是编译产物，`scripts/generate-keys.ts` 不在其中，阶段 0 必须回到仓库执行，或自行实现等价的生成动作。`repo://package.json#L6-L18` `repo://package.json#L36-L40`

### 阶段 1：组装密钥环并下发公钥

服务端用 `PLUGIN_SM2_KEY_ID` / `PLUGIN_SM2_PRIVATE_KEY` 组装 `Sm2Keyring`；构造时只校验数组非空，`publicKey` 缺省则用 `sm2.getPublicKeyFromPrivateKey` 现算——所以轮换期只需要保管私钥。`repo://src/crypto.ts#L59-L73`

下发给前端的只有 `publicKeys()` 的结果（`{alg: 'SM2', keyId, publicKey}`，整环、当前在前）。这里有三个流程事实：

- **默认私钥由数组顺序定义**：`keyFor(undefined)` 固定取 `keys[0]`，构造参数 `activeKeyId` 被保存但类内没有读取点，不参与选择。调整数组顺序等于更换默认密钥。`repo://src/crypto.ts#L63-L89`
- **环内密钥数量不受代码约束**：注释把语义描述为「当前 + 上一把」，实现不限制数量也不按时间淘汰；「两把」是部署纪律。`repo://src/crypto.ts#L59-L89`
- **`staleAfter` 声明了却从不填充**，前端拿不到公钥有效期，无法自动收敛轮换窗口，只能靠重新拉取列表。`repo://src/crypto.ts#L51-L57` `repo://src/crypto.ts#L75-L82`

### 阶段 2–4：写入路径的完整时序

```mermaid
sequenceDiagram
    autonumber
    participant KR as Sm2Keyring
    participant FE as 前端浏览器
    participant API as 宿主 API 层
    participant RDS as Redis 与请求上下文
    participant BOX as ParamSecretBox
    participant DB as plugin_params

    FE->>API: 拉取公钥列表
    API->>KR: publicKeys()
    KR-->>FE: alg SM2 与 keyId 与 publicKey
    Note over FE: 组装 JSON pluginId key value ts<br/>sm2.doEncrypt 使用 cipherMode 1
    FE->>API: POST 密文 hex 与 keyId
    API->>RDS: nonce 去重 与 pluginId 上下文比对
    API->>KR: decryptParamPayload(ciphertextHex, keyId, now, ttlMs)
    KR->>KR: keyFor(keyId) 选私钥，doDecrypt 得明文串
    KR->>KR: JSON.parse 后校验四字段类型
    KR->>KR: assertFreshTimestamp(ts)，默认窗口正负 2 分钟
    alt 解密与校验全部通过
        KR-->>API: pluginId 与 key 与 value 与 ts
        API->>BOX: encrypt(value, entitlementId, sourcePluginId, paramKey)
        BOX->>BOX: randomBytes(16) 生成 DEK 加密值<br/>KEK 派生密钥包裹 DEK
        BOX-->>API: valueCipher 与 cipherIv 与 dekWrapped 与 cipherKeyId 与 cipherAlg
        API->>DB: INSERT 五个 cipher_ 文本列
    else 任一校验失败
        KR-->>API: 抛 ParamCryptoError 并携带 code
        Note over API: invalid_key 未知 keyId<br/>decrypt_failed 解密失败或明文非 JSON<br/>envelope_invalid 载荷形状不符<br/>stale_timestamp 超出时间窗
        API-->>FE: 统一错误响应，不回显 code 细节
    end
```

图：写入路径——加密在前端完成，解密与信封加密在服务端完成，nonce 与上下文校验夹在两者之间。

**责任交接点是 `decryptParamPayload` 的返回值。** 它把「解密 + 结构校验 + 时间窗」三步合成一个调用，失败一律抛 `ParamCryptoError`，`code` 与触发条件一一对应：未知 `keyId` → `invalid_key`（消息含 `unknown SM2 keyId`）；`doDecrypt` 抛错 → `decrypt_failed`；明文非 JSON → `decrypt_failed`；四字段类型不符 → `envelope_invalid`；`ts` 非有限值或超出窗口 → `stale_timestamp`。`repo://src/crypto.ts#L101-L124` `repo://src/crypto.ts#L25-L34`

**防重放被故意拆成两半**，这是本流程最容易漏接的一段：

| 半部分 | 由谁实现 | 覆盖什么 | 缺口 |
| --- | --- | --- | --- |
| 时间窗 | SDK 的 `assertFreshTimestamp`，默认 ±2 分钟、**双向**判定 | 过期与「预签未来时间戳」的密文 | 同一密文在窗口内原样重发仍通过 |
| nonce 去重 | API 层（注释指明用 Redis） | 窗口内的重复提交 | 仓库内无实现、无测试；**宿主侧 / 待确认** |

`repo://src/crypto.ts#L101` `repo://src/crypto.ts#L140-L149`

**上下文比对同样在 API 层。** `decryptParamPayload` 只是把载荷里的 `pluginId` 原样返回，不校验它与本次请求的插件是否一致；漏掉这一步，同一个服务端密钥环签出的密文可以被挪到别的插件 id 上。这一条同样没有任何仓库内实现可对照。`repo://src/crypto.ts#L113-L124`

**AAD 三元组在这一阶段产生，且必须在这一阶段选对。** `ParamSecretBox.encrypt` 的第二个参数是 `{entitlementId, sourcePluginId, paramKey}`，类型注释明确要求绑定**授权 id 而不是 `installId`**——同一授权的代码仓新版本要能继承同一份密文。传成安装实例 id，升级后旧密文立刻 `null`。`repo://src/crypto.ts#L166-L184`

阶段 4 的产物是五个字段：`valueCipher`（`ct:tag`）、`cipherIv`（12 字节 IV hex）、`dekWrapped`（`wrapIv:wrapCt:wrapTag`）、`cipherAlg`（字面量 `sm4-gcm`）、`cipherKeyId`（**KEK 的 id**，不是 SM2 `keyId`）。落库动作本身不属 SDK，SDK 只保证这些字符串的形状。`repo://src/crypto.ts#L151-L164` `repo://src/crypto.ts#L218-L241`

## 阶段 5：读取路径与统一错误策略

```mermaid
sequenceDiagram
    autonumber
    participant API as 宿主 API 层
    participant DB as plugin_params
    participant BOX as ParamSecretBox

    API->>DB: 按授权 id 与插件 id 与参数 key 取行
    DB-->>API: cipherAlg 与 valueCipher 与 cipherIv 与 dekWrapped 与 cipherKeyId
    Note over API: 从行身份重建 AAD 三元组<br/>AAD 不落库，无法从密文推导
    API->>BOX: decrypt(record, context)
    BOX->>BOX: cipherAlg 严格等于 sm4-gcm
    BOX->>BOX: 拆 valueCipher 与 dekWrapped 共五段 hex
    BOX->>BOX: deriveSm4Key(cipherKeyId) 解包 DEK 并校验 wrap AAD
    BOX->>BOX: 用 DEK 解值并校验值 AAD
    alt 全部校验通过
        BOX-->>API: 明文字符串
        API->>API: 按 envKey 注入插件进程或回填表单
    else 任一步失败
        BOX-->>API: null
        API->>API: 统一对外错误，不区分密文坏还是密钥不对
    end
```

图：读取路径——从行身份重建 AAD，解密失败收敛为 `null` 而不是异常。

读取阶段有两条与写入不对称的性质，改动流程时必须先接受它们：

1. **AAD 不落库。** `entitlementId` / `sourcePluginId` / `paramKey` 加密后不进入任何存储字段，`decrypt` 要求调用方另行提供。所以任何重加密或迁移脚本都必须从**数据库行身份**重建 context，不能从密文推导。`repo://src/crypto.ts#L151-L188` `repo://src/crypto.ts#L243-L269`
2. **`decrypt` 的契约是永不抛出解码失败。** 算法不符、结构损坏、`fromHex` 报错、DEK 解包失败、tag 不匹配全部返回 `null`，整个主体包在 `try/catch` 里兜底；注释写明这是为了让调用方给统一错误、不泄露细节。副作用是 `ParamCryptoError` 声明的 `tag_mismatch` 在仓库内从未被抛出。`repo://src/crypto.ts#L25-L34` `repo://src/crypto.ts#L243-L269`

由此得到流程级的统一错误策略：

| 失败位置 | SDK 的表现 | 调用方该怎么处理 |
| --- | --- | --- |
| 阶段 3 解密/校验 | 抛 `ParamCryptoError`，可读 `code` | 按 `code` 分级：`invalid_key` 与 `stale_timestamp` 属请求侧，`decrypt_failed` / `envelope_invalid` 属攻击或客户端不兼容；对外统一文案 |
| 阶段 5 读取 | 返回 `null` | 一律按「不可读」处理：不要重试、不要回退明文、不要区分原因写日志给用户 |
| 算法标识不符 | `null` | 不做算法回退，不存在「试试别的算法」分支 |
| 配置错误（KEK 缺失/长度不对） | 构造期抛 `invalid_key` | 启动路径上先显式 `loadParamKekFromEnv` 验证，别等第一条写入 |

最后一条值得强调：`loadParamKekFromEnv` 的判定是「64 hex 或 base64 二选一」，base64 分支没有严格校验（`Buffer.from(x, 'base64')` 容忍非法字符），一个被截断却恰好解出 32 字节的值会被静默接受，表现是后续每条记录都 `null`——排障时极易误判为数据损坏。`repo://src/crypto.ts#L190-L207`

## 阶段 6：轮换时的并存窗口

轮换不是单个函数调用，而是两条代价完全不同的路径。**传输层有并行窗口，落库层没有。**

```mermaid
sequenceDiagram
    autonumber
    participant OPS as 运维
    participant KR as Sm2Keyring
    participant FE as 前端
    participant MIG as 自建重加密脚本
    participant OLD as 旧 KEK 盒
    participant NEW as 新 KEK 盒
    participant DB as plugin_params

    Note over OPS,FE: 传输层轮换，有并存窗口
    OPS->>KR: 新私钥置于 keys 首位，旧私钥保留在第二位
    FE->>KR: 重新拉取 publicKeys()
    KR-->>FE: 新旧两把公钥，当前在前
    FE->>KR: 携带新 keyId 提交密文
    Note over KR: 窗口下界等于时间窗 2 分钟<br/>旧私钥移出前必须覆盖在途密文
    OPS->>KR: 确认无旧 keyId 流量后移出旧私钥
    Note over MIG,DB: 落库层轮换，无环只能重加密
    MIG->>DB: 逐行读取五个 cipher_ 字段
    MIG->>OLD: 用旧 KEK 与旧 id 解出明文
    MIG->>NEW: 用新 KEK 与新 id 重新加密
    MIG->>DB: 写回四列并更新 cipherKeyId
    OPS->>NEW: 全部行迁移完成后才切换 PLUGIN_PARAM_KEK 与 PLUGIN_PARAM_KEK_ID
```

图：两条轮换路径——SM2 允许新旧密钥并存一段时间，KEK 必须先完成全量重加密才能切换环境变量。

### SM2 `keyId`：窗口是纪律，不是代码

- **下界可由协议推出**：`assertFreshTimestamp` 默认 ±2 分钟双向窗口，所以切换默认私钥后旧私钥至少要再保留 2 分钟，才能覆盖「已按旧 `ts` 加密、尚未到达服务端」的密文。`repo://src/crypto.ts#L140-L149`
- **上界没有代码依据**：前端缓存旧公钥多久、多久重拉 `publicKeys()`，仓库内没有 TTL、版本号或 `staleAfter` 支撑。**待确认**。
- **反向风险同时存在**：旧私钥留在环里越久，`publicKeys()` 就越会继续把它下发给新客户端；「保留以避免在途失败」与「移除以避免旧公钥扩散」在当前实现里无法同时满足。`repo://src/crypto.ts#L75-L82`

### KEK `cipherKeyId`：没有环，只能重加密

`ParamSecretBox` 的实例绑定**一份** KEK 和**一个** id。`decrypt` 会用记录里的 `cipherKeyId` 去算派生 label `dek-wrap:${cipherKeyId}` 与包裹 AAD `plugin:dek-wrap:v1|key=${cipherKeyId}`，但**不会**按它去挑另一把 KEK。`repo://src/crypto.ts#L210-L217` `repo://src/crypto.ts#L250-L256`

因此：

- 换 `PLUGIN_PARAM_KEK` 会解不开旧记录；**只换 `PLUGIN_PARAM_KEK_ID`（KEK 字节不变）同样解不开**，因为 id 参与派生与 AAD。测试用「换 id 的盒子」直接断言了 `null`。`repo://src/crypto.test.ts#L84-L92`
- 仓库内没有重加密迁移工具、没有按 `cipherKeyId` 分派 KEK 的代码，也没有相关测试。迁移必须自建，并自行维护 `id → KEK` 映射。
- `cipherKeyId`、`cipherIv`、`valueCipher`、`dekWrapped` 都逐字参与解析或密码学计算，迁移时任何列截断、`TRIM` 或大小写规范化都会让对应记录变成 `null`。

### 轮换期两套 `keyId` 不要混

| 名称 | 作用域 | 是否落库 | 轮换后果 |
| --- | --- | --- | --- |
| SM2 `keyId`（形如 `sm2-YYYY-MM-DD`） | 选私钥 | **不落库** | 移出环即让带该 id 的在途请求失败；事后无法审计「这条密文当初用哪把证书收的」 |
| `cipherKeyId`（默认 `k1`） | 选 KEK 派生与包裹 AAD | 落库 | 变更即让旧记录全部 `null`，必须重加密迁移 |

`repo://scripts/generate-keys.ts#L15-L24` `repo://src/crypto.ts#L151-L164`

## 不变量清单

流程任一阶段被改动时，下面这些必须仍然成立：

| 不变量 | 依据 |
| --- | --- |
| SM2 明文恰为 JSON `{pluginId, key, value, ts}`，`ts` 为毫秒数字 | `repo://src/crypto.ts#L113-L121` |
| 加解密两侧 `cipherMode` 同为 `1`（C1C3C2），密文为 hex 字符串 | `repo://src/crypto.ts#L92-L99` `repo://src/crypto.ts#L127-L133` |
| 时间窗双向，默认 ±2 分钟 | `repo://src/crypto.ts#L140-L149` |
| 默认私钥是 `keys[0]`；`activeKeyId` 不参与选择 | `repo://src/crypto.ts#L84-L89` |
| 每条记录一个新 DEK、两个 12 字节 IV | `repo://src/crypto.ts#L218-L241` |
| KEK 32 字节，派生的 SM4 密钥 16 字节 | `repo://src/crypto.ts#L173-L178` `repo://src/crypto.ts#L210-L216` |
| AAD 绑定 `entitlementId` / `sourcePluginId` / `paramKey`，任一不符 → `null` | `repo://src/crypto.ts#L180-L184` |
| 信封层所有失败都是 `null`，不抛异常 | `repo://src/crypto.ts#L243-L269` |

## 阶段对应的测试锚点

`src/crypto.test.ts` 只覆盖 SDK 侧的三段（阶段 2+3、阶段 4+5、KEK 读取），宿主侧行为没有任何用例。`repo://src/crypto.test.ts#L22-L105`

| 被钉住的行为 | 位置 |
| --- | --- |
| 公钥加密 / 私钥解密往返（含中文明文），`publicKeys()` 只暴露环内 `keyId` | `repo://src/crypto.test.ts#L23-L38` |
| 过期时间戳被拒；错误私钥解密失败；未知 `keyId` 报 `unknown SM2 keyId` | `repo://src/crypto.test.ts#L40-L69` |
| 信封往返；AAD 三元组任一项改变 → `null`；`valueCipher` 不含明文 | `repo://src/crypto.test.ts#L73-L82` |
| 篡改密文尾字节 → `null`；换 KEK id 的盒子 → `null` | `repo://src/crypto.test.ts#L84-L92` |
| `PLUGIN_PARAM_KEK` 的 hex / base64 两种编码、缺失、非法长度 | `repo://src/crypto.test.ts#L94-L105` |

没有用例覆盖、因而改动不会报错的流程分支：**未来时间戳超窗**（只测了过去）、**明文非 JSON**、**载荷形状不符**（`envelope_invalid`）、**环内两把私钥的轮换窗口**、**只改 `PLUGIN_PARAM_KEK_ID` 的后果**、**KEK 重加密迁移**，以及宿主侧的 **nonce 去重** 与 **`pluginId` 上下文比对**。这些缺口统一登记在 [当前已知缺陷](/openwiki/quality/defects.md)。

## 改动这条链路时的检查清单

1. **先确定改的是哪一层**：传输层（SM2，影响在途请求）还是落库层（KEK，影响存量数据）。两层的失败半径完全不同。
2. **AAD 与派生 label 是协议常量**：改 `plugin:param:v1|…`、`plugin:dek-wrap:v1|…` 或 `dek-wrap:<keyId>` 任何一个字符都会让全部存量密文解不开——升级就换版本号并保留旧读分支。
3. **`cipherMode` 不能只改一侧**：`encryptSm2Payload` 与 `Sm2Keyring.decrypt` 必须同步，且与前端 / 宿主实现逐字对齐。
4. **不要放宽时间窗的对称性**，也不要以为它有 nonce 能力：nonce 必须在 API 层补。
5. **不要把 `pluginId` 校验推给 SDK**：它原样返回载荷里的值，比对是调用方的义务。
6. **新增失败语义仍走 `ParamCryptoError.code`，但信封层保持返回 `null`**：`null` 是对外契约，异常只是兜底。
7. **轮换 SM2 时不要重跑 `bun run keys`**：它会连带换掉 KEK；取输出里的行，或把生成动作拆开。
8. **KEK 轮换前先准备好迁移**：当前实现没有任何双读能力。
9. **别把发行产物当成运维入口**：`keys` 脚本不随包发布，运行它始终意味着回到源码仓库，并复用 `src/crypto.ts` 而非 `dist`。
10. **日志纪律**：只写变量名与格式，不写私钥、KEK、明文参数值。

## 相关页面

- 协议规格（算法、AAD 逐字格式、存储字段编码）：[插件参数密文协议](/openwiki/concepts/param-cipher-protocol.md)
- 密钥生成、编码判定、不可恢复边界：[密钥管理](/openwiki/operations/key-management.md)
- 宿主侧责任划分与跨端互操作常量：[宿主平台集成](/openwiki/integrations/host-platform.md)
- 哪类参数算密钥（manifest `kind` 与 `permissions.secrets`）：[manifest 字段与 capabilities 参考](/openwiki/concepts/manifest-and-capabilities.md)
- 构建、类型检查与发布面：[构建、类型检查与发布](/openwiki/operations/build-release.md)
- 密文相关缺陷与未覆盖分支：[当前已知缺陷](/openwiki/quality/defects.md)
