---
type: protocol-spec
title: 插件参数密文协议（SM2 传输 + SM4-GCM 信封）
description: 插件参数密文协议的安全目标与编码常量：前端用带 keyId 的 SM2 公钥加密 {pluginId,key,value,ts}，服务端按 keyId 解密并校验结构与 ±2 分钟时间窗；落库用随机 DEK 的 SM4-GCM 信封加密值、KEK 包裹 DEK，AAD 绑定 entitlementId/sourcePluginId/paramKey，并给出存储字段格式、错误语义与 keyId 轮换边界。
tags: [crypto, sm2, sm4-gcm, envelope-encryption, key-rotation, protocol-spec]
verified:
  - by: openwiki/0.5.2
    at: 2026-11-18T07:40:41.930Z
sources:
  - id: openwiki-source-5b54a58d1b51cd490b0e7162
    resource: repo://package.json
  - id: openwiki-source-f85f098659802a1426928b04
    resource: repo://scripts/generate-keys.ts
  - id: openwiki-source-eca1ad01332e235288c1dbb7
    resource: repo://src/crypto.test.ts
  - id: openwiki-source-e6509e1fe62e435df9208376
    resource: repo://src/crypto.ts
generated: { by: "openwiki/0.5.2", at: "2026-11-18T07:40:41.930Z" }
---

# 插件参数密文协议（SM2 传输 + SM4-GCM 信封）

插件参数（App Secret、Webhook 签名密钥一类）既不能明文过网，也不能明文落库。`src/crypto.ts` 把这件事拆成**两个互不重叠的层**，两层用完全不同的密钥体系：

| 层 | 算法 | 密钥 | 保护的对象 | 代码入口 |
| --- | --- | --- | --- | --- |
| 传输层 | SM2 公钥加密 | 前端持公钥，服务端持私钥（按 `keyId` 选择） | 从浏览器到服务端这一段明文 | `Sm2Keyring`、`encryptSm2Payload` |
| 落库层 | SM4-GCM 信封加密 | 服务端持 KEK，每条记录一个新 DEK | 数据库里的密文列 | `ParamSecretBox` |

协议写在 `src/crypto.ts` 的文件头注释里（链路四步 + 三个存储字段格式），代码按这份注释实现，注释与实现大部分重合；但**注释并非处处权威**——见下节「注释漂移」。`repo://src/crypto.ts#L1-L15`

协议常量以导出符号或字面量形式固定在源码里：`PARAM_CIPHER_ALG = 'sm4-gcm'`、`SM2_ALG = 'SM2'`、两条 AAD 版本串 `plugin:param:v1|…` 与 `plugin:dek-wrap:v1|key=…`。这些字符串是跨端互操作契约的一部分，不是内部实现细节。`repo://src/crypto.ts#L22-L23` `repo://src/crypto.ts#L180-L188`

```mermaid
sequenceDiagram
    autonumber
    participant FE as 前端
    participant API as 服务端 API
    participant KR as Sm2Keyring
    participant BOX as ParamSecretBox
    participant DB as plugin_params 表

    FE->>API: 拉取公钥列表
    API->>KR: publicKeys()
    KR-->>FE: [{alg: SM2, keyId, publicKey}]
    Note over FE: 组装 JSON {pluginId, key, value, ts}<br/>SM2 doEncrypt，cipherMode 1
    FE->>API: POST 密文 hex + keyId
    API->>KR: decryptParamPayload(ciphertextHex, {keyId})
    KR->>KR: keyFor(keyId) 选私钥，doDecrypt 得明文
    KR->>KR: JSON.parse 与四字段形状校验
    KR->>KR: assertFreshTimestamp(ts)，窗口 ±2 分钟
    KR-->>API: {pluginId, key, value, ts}
    Note over API: API 层自行校验 nonce（Redis）<br/>并核对 pluginId 是否属于本次请求上下文
    API->>BOX: encrypt(value, {entitlementId, sourcePluginId, paramKey})
    BOX->>BOX: 随机 DEK 加密 value，KEK 派生密钥包裹 DEK
    BOX-->>API: valueCipher / cipherIv / dekWrapped / cipherKeyId
    API->>DB: INSERT 到 cipher_* 文本列
    Note over DB: 之后读取
    DB->>API: 读回字段（cipherAlg 已是任意 string）
    API->>BOX: decrypt(record, context)
    BOX-->>API: 明文字符串，或 null（统一失败）
```

图：一次写入的参数密文从加密到落库、再到读回解密的完整流转。

## 注释漂移：哪份文字才是规格

文件头注释第 4 步写「AAD 绑定 install / plugin / key」，`src/crypto.test.ts` 的用例标题也沿用了「AAD 绑定 install/plugin/key」的说法；而实现里的 `aadFor` 绑定的是 `entitlementId`，类型注释还专门说明「授权 id（不是 installId）」。**权威是实现**：`plugin:param:v1|entitlement=…` 里的第一个字段取 `context.entitlementId`，测试断言的也是 `entitlementId` 变化导致解密返回 `null`。`repo://src/crypto.ts#L9` `repo://src/crypto.ts#L166-L184` `repo://src/crypto.test.ts#L73-L81`

这条漂移只影响阅读，不影响行为，但它提醒：改协议前以 `aadFor` / `wrapAad` / `loadParamKekFromEnv` 的函数体为准，注释和用例标题都可能滞后。

## 信任边界：谁能解密什么

- **前端只拿到 SM2 公钥**，永远拿不到私钥，也拿不到 KEK 或 DEK。公钥通过 `Sm2Keyring.publicKeys()` 输出，元素形如 `{alg: SM2_ALG, keyId, publicKey}`。`repo://src/crypto.ts#L51-L82`
- **服务端持有 SM2 私钥**并负责选密钥环；私钥与私钥对应的 `keyId` 由部署脚本输出的 `PLUGIN_SM2_PRIVATE_KEY` / `PLUGIN_SM2_KEY_ID` 提供。`repo://scripts/generate-keys.ts#L6-L23`
- **服务端持有 KEK**，且 KEK 只用于包裹 DEK，不直接加密参数值。数据库被拖走时，攻击者拿到的是「DEK 包裹后的 DEK + DEK 加密的值」，缺 KEK 无法解。
- **SDK 不做**的两件事：nonce 级防重放（注释指明由 API 层用 Redis 校验）、以及 `pluginId` 与当前请求上下文的比对。`decryptParamPayload` 只是把载荷里的 `pluginId` 原样返回，**是否与本次写参数的插件一致必须由调用方断言**，否则同一个服务端密钥环签出的密文可以被挪到别的插件 id 上。`repo://src/crypto.ts#L101-L124`

## 传输层：SM2 载荷的格式与校验

### 载荷结构与 `cipherMode`

前端加密的明文**必须是这一段 JSON**：`{pluginId, key, value, ts}`，其中 `ts` 为毫秒时间戳（number）。加密与解密两侧都传 `cipherMode = 1`（C1C3C2 排列），这是跨语言互操作的硬约束——宿主侧或前端换用默认 C1C2C3 的实现会直接解不开。`repo://src/crypto.ts#L92-L99` `repo://src/crypto.ts#L127-L133`

```ts
export function encryptSm2Payload(
	publicKey: string,
	payload: { pluginId: string; key: string; value: string; ts?: number }
): string {
	return sm2.doEncrypt(JSON.stringify({ ...payload, ts: payload.ts ?? Date.now() }), publicKey, 1);
}
```

`repo://src/crypto.ts#L127-L133`

`encryptSm2Payload` 同时是测试与本地联调用的实现，所以「前端应该怎么拼载荷」在仓库内有一份可执行的参考实现，而不是只靠文档描述。

### 解密与三层校验

`Sm2Keyring` 是密钥环的持有者：构造时接收 `[{keyId, privateKey, publicKey?}]`，`publicKey` 缺省时用 `sm2.getPublicKeyFromPrivateKey` 现算；空数组直接抛 `invalid_key`。`repo://src/crypto.ts#L59-L73`

选密钥的逻辑在 `keyFor(keyId?)`：**不传 keyId 时取 `keys[0]`**，传了则按 `keyId` 精确匹配，匹配不到抛 `invalid_key`，错误消息为 ``unknown SM2 keyId: ${keyId}``。也就是说「默认私钥」是由数组顺序隐式定义的，而不是由构造参数里的 `activeKeyId` 决定——`activeKeyId` 被保存为私有字段但类内没有任何读取点，它不参与选密钥。`repo://src/crypto.ts#L63-L89`

`decryptParamPayload` 把「解密 + 结构校验 + 时间窗」串起来，失败一律抛 `ParamCryptoError`，`code` 与触发条件一一对应：`repo://src/crypto.ts#L101-L124`

| 触发条件 | 抛出的 `code` |
| --- | --- |
| 环里没有这个 `keyId` | `invalid_key`（消息含 `unknown SM2 keyId`） |
| `sm2.doDecrypt` 抛错（含私钥不匹配） | `decrypt_failed` |
| 解出的明文不是 JSON | `decrypt_failed`（消息 `SM2 payload is not JSON`） |
| 四字段任一类型不符（`pluginId`/`key`/`value` 非 string，`ts` 非 number） | `envelope_invalid` |
| `ts` 非有限值，或与当前时间相差超过窗口 | `stale_timestamp` |

时间窗由导出的 `assertFreshTimestamp(ts, now = Date.now(), ttlMs = 2 * 60 * 1000)` 判定，判据是 `Math.abs(now - ts) > ttlMs`——**双向**窗口，未来的 `ts` 超窗同样拒绝；`Number.isFinite(ts)` 不成立也拒绝。两个窗口参数都可注入，测试因此可以不依赖真实时钟。`repo://src/crypto.ts#L140-L149`

要注意这条校验只覆盖重放的「时间半部分」：同一份密文在 2 分钟内被原样重发是通过的，nonce 去重必须在 API 层做。`repo://src/crypto.ts#L101`

## 落库层：SM4-GCM 信封

### 密钥层次

```mermaid
flowchart TD
  KEK["KEK 32 字节，来自 PLUGIN_PARAM_KEK"] --> KDF["deriveSm4Key(kek, label) 取 SM3 摘要前 16 字节"]
  KDF --> WK["包裹用 SM4 密钥"]
  DEK["DEK，每条记录 randomBytes(16)"] --> VK["值加密用 SM4 密钥"]
  WK --> W["SM4-GCM 包裹 DEK，AAD 取 dek-wrap 版本串"]
  DEK --> W
  VK --> V["SM4-GCM 加密参数值，AAD 取 param 版本串"]
```

图：KEK 只用于派生「包裹 DEK 的密钥」，参数值由每条记录新生成的 DEK 加密。

`deriveSm4Key(kek, label)` 的构造是 `sm3([...kek, ...utf8(label)])` 取 hex 摘要的**前 32 个 hex 字符**，再按 hex 解析成 16 字节——即 SM3 输出的前 16 字节。它强制要求 `kek.length === 32`，否则抛 `invalid_key`。生产路径只用一个 label：`dek-wrap:${keyId}`（`keyId` 是 KEK 的 id，不是 SM2 的 keyId）。`repo://src/crypto.ts#L173-L178` `repo://src/crypto.ts#L227-L233`

### AAD 绑定：逐字比对

两处 AAD 都是模板字符串，改一个字符就等于换协议版本：

```ts
// 值密文的 AAD
`plugin:param:v1|entitlement=${context.entitlementId}|plugin=${context.sourcePluginId}|key=${context.paramKey}`

// DEK 包裹的 AAD
`plugin:dek-wrap:v1|key=${keyId}`
```

`repo://src/crypto.ts#L180-L188`

`SecretAadContext` 三元组的设计意图写在类型注释里：**绑定 `entitlementId` 而不是 `installId`**，因为「同一授权的代码仓新版本可以继承同一份密文」。这样插件升级、重新安装部署单元时不需要重新录入密钥，而密文又不能被搬到别的授权 / 别的插件 / 别的参数名上——这三条都被 `src/crypto.test.ts` 逐条验证为返回 `null`。`repo://src/crypto.ts#L166-L171` `repo://src/crypto.test.ts#L73-L82`

AAD 不包含参数值本身，也不包含时间或版本号：它只做「身份绑定」，不做完整性历史的记录。

### 加密流程与存储字段格式

`ParamSecretBox.encrypt(plaintext, context)` 每次调用生成三个随机量：16 字节 DEK、12 字节值 IV、12 字节包裹 IV（全部来自 `node:crypto` 的 `randomBytes`）。`repo://src/crypto.ts#L47-L49` `repo://src/crypto.ts#L218-L241`

| 存储字段 | 编码格式 | 内容 |
| --- | --- | --- |
| `valueCipher` | `` `${ctHex}:${tagHex}` `` | DEK 加密后的值密文与 16 字节 GCM tag，均为小写 hex |
| `cipherIv` | 24 个 hex 字符 | 值加密的 12 字节 IV |
| `dekWrapped` | `` `${wrapIvHex}:${wrapCtHex}:${wrapTagHex}` `` | 包裹 IV、包裹密文、包裹 tag 三段 hex |
| `cipherAlg` | 字面量 `'sm4-gcm'`（`PARAM_CIPHER_ALG`） | 算法标识，解密时用于比对 |
| `cipherKeyId` | 任意字符串（部署侧默认 `k1`） | **KEK 的 id**，不是 SM2 的 `keyId` |

`repo://src/crypto.ts#L22` `repo://src/crypto.ts#L151-L164` `repo://src/crypto.ts#L234-L240`

这三个拼接字段最终落到 `plugin_params` 表的 `cipher_*` 文本列；协议只约定字符串形状，不约定数据库类型。注意 `cipherKeyId` 存的是 KEK id：**SM2 `keyId` 不落库**，因此无法事后审计「这条记录当初用哪个 SM2 证书收的」。

从库里读回的记录用 `StoredSecretEnvelope` 描述，它故意把 `cipherAlg` 放宽为 `string`——text 列读回来不再是字面量类型，算法合法性交给 `decrypt()` 自己判断。`repo://src/crypto.ts#L160-L164`

### 解密流程与失败语义

```mermaid
flowchart TD
  A["decrypt(record, context)"] --> B{"record.cipherAlg === 'sm4-gcm' ?"}
  B -- "否" --> Z["返回 null"]
  B -- "是" --> C["按冒号拆分 valueCipher 与 dekWrapped"]
  C --> D{"五段 hex 都存在 ?"}
  D -- "否" --> Z
  D -- "是" --> E["deriveSm4Key(kek, dek-wrap:record.cipherKeyId)<br/>解包 DEK，AAD 用 wrapAad"]
  E --> F{"解包成功且 tag 匹配 ?"}
  F -- "否" --> Z
  F -- "是" --> G["用 DEK 解密值，AAD 用 context"]
  G --> H{"解值成功且 tag 匹配 ?"}
  H -- "否" --> Z
  H -- "是" --> P["TextDecoder 解出明文字符串"]
```

图：信封解密的每一步失败都收敛为 `null`，错误细节不外泄。

`decrypt` 的契约是**永不抛出解码失败**：算法不符、结构损坏、`fromHex` 报错、DEK 解包失败、tag 不匹配，全部返回 `null`；整个主体包在 `try/catch` 里兜底。这条设计让调用方可以对外只回一个统一错误，不区分「密文坏了」和「密钥不对」。代价是 `ParamCryptoError` 声明的 `tag_mismatch` 这个 `code` 在仓库内**从未被抛出**。`repo://src/crypto.ts#L25-L34` `repo://src/crypto.ts#L243-L269`

`src/crypto.test.ts` 钉住了三种失败：翻转 `valueCipher` 的最后一个 hex 字节、换 `cipherKeyId` 对应的 KEK（换盒子）、以及换 AAD 三元组中的任一项。`repo://src/crypto.test.ts#L84-L92`

## keyId 轮换语义

协议里有**两套独立的 keyId**，轮换代价完全不同：

### SM2 keyId（传输层）

- 代码允许密钥环里放任意多把私钥；注释把它描述为「当前 + 上一个 keyId」的轮换窗口，但**实现不限制数量**，也不按时间淘汰：只要在 `keys` 数组里，任何 `keyId` 都能解密。所谓「窗口」是用「部署时只保留两把」这条运维纪律实现的，不是代码约束。`repo://src/crypto.ts#L6-L7` `repo://src/crypto.ts#L59-L89`
- `publicKeys()` 返回整环（当前在前），前端拿到多把公钥后可以自选——但选中哪一把、发请求时带哪个 `keyId`，是前端行为，服务端只在解密时校验其存在性。`repo://src/crypto.ts#L75-L82`
- `Sm2PublicKeyInfo` 声明了可选 `staleAfter`，语义上应当是「该公钥何时过期」，但 `publicKeys()` **从不填充它**，因此前端拿不到公钥的有效期限，也就无法自动切换。轮换只能靠前端重新拉取列表。`repo://src/crypto.ts#L51-L57` `repo://src/crypto.ts#L76-L82`
- 部署脚本生成的 `keyId` 形如 `sm2-YYYY-MM-DD`（按生成日期），并连同私钥、公钥一起作为 `PLUGIN_SM2_KEY_ID` / `PLUGIN_SM2_PRIVATE_KEY` / `PLUGIN_SM2_PUBLIC_KEY` 输出。`repo://scripts/generate-keys.ts#L15-L23`

### KEK keyId（落库层）

- 每条记录的 `cipherKeyId` 参与两处计算：DEK 派生 label `dek-wrap:${cipherKeyId}` 与包裹 AAD `plugin:dek-wrap:v1|key=${cipherKeyId}`。所以记录是**自描述**的：知道哪个 KEK 对应哪个 id，就能解。`repo://src/crypto.ts#L250-L256`
- 但 `ParamSecretBox` 的实例只绑定**一**份 KEK 和一个 id，没有「KEK 环」。用新 KEK（或新 id）构造的盒子解不开旧记录，测试直接断言了这一点。**换 `PLUGIN_PARAM_KEK` 或 `PLUGIN_PARAM_KEK_ID` 会让所有存量密文不可读**——`cipherKeyId` 字段提供了未来做多 KEK 选择的条件，但当前没有任何代码按它去挑 KEK。`repo://src/crypto.ts#L210-L217` `repo://src/crypto.test.ts#L90-L91`
- 运维上的含义：KEK 轮换必须是一次「读旧写新」的数据迁移（用旧盒子解、新盒子重加密并更新 `cipherKeyId`），协议本身不提供过渡期双读。

## 配置与运维

只列变量名与格式，**不要在文档、日志或提交里记录真实值**：

| 环境变量 | 格式 | 谁读 | 说明 |
| --- | --- | --- | --- |
| `PLUGIN_SM2_KEY_ID` | 字符串，脚本默认 `sm2-YYYY-MM-DD` | 服务端组装 `Sm2Keyring` | 前端提交密文时携带 |
| `PLUGIN_SM2_PRIVATE_KEY` | hex | 服务端 | 只放服务端，绝不进前端 |
| `PLUGIN_SM2_PUBLIC_KEY` | hex | 前端 | 可公开 |
| `PLUGIN_PARAM_KEK` | 64 个 hex 字符，或等价的 base64（解码后必须 32 字节） | `loadParamKekFromEnv` | 只放服务端 / KMS |
| `PLUGIN_PARAM_KEK_ID` | 字符串，缺省 `k1` | `loadParamKekFromEnv` | 落库进 `cipherKeyId` |

`repo://scripts/generate-keys.ts#L1-L24` `repo://src/crypto.ts#L190-L207`

`loadParamKekFromEnv(env = process.env)` 的判定顺序是：先 trim，空则抛 `invalid_key`（消息 `PLUGIN_PARAM_KEK is not configured`）；然后若匹配 `^[0-9a-fA-F]{64}$` 按 hex 解析，**否则一律按 base64 解析**；最后校验长度必须为 32 字节。也就是说格式判定是「64 hex 或 base64 二选一」，非法值通常靠 32 字节长度检查兜住。函数接受注入的 env 对象，测试因此不需要真实环境变量。`repo://src/crypto.ts#L190-L207` `repo://src/crypto.test.ts#L94-L105`

生成脚本是一次性部署工具（`bun run keys`，`package.json` 的 `keys` script），逐行打印 `KEY=VALUE` 形式的五个变量，文件头注释明确要求「只写入服务端 env / KMS」。`repo://package.json#L18` `repo://scripts/generate-keys.ts#L1-L24`

它必须**在仓库检出里跑**，而不是对着安装好的 npm 包跑：脚本用相对路径 `import { generateSm2KeyPair } from '../src/crypto'`，而发布物只包含 `dist` / `examples` / `README.md`，`scripts/` 与 `src/` 都不在包内。换个角度说，部署期生成密钥用的实现与运行时一致（包名 `@octanttech/plugin-runtime-sdk`，`exports` 指向 `./dist/index.js`、`./dist/index.d.ts`），因为 dist 就是 `src/index.ts` 的构建产物。`repo://package.json#L2-L13` `repo://package.json#L36-L40` `repo://scripts/generate-keys.ts#L12-L17`

## 不变量与常见失败

| 不变量 | 依据 |
| --- | --- |
| 明文载荷恰为 `{pluginId, key, value, ts}` 四字段，`ts` 为毫秒数字 | `repo://src/crypto.ts#L113-L121` |
| SM2 加解密两侧 cipherMode 必须同为 `1` | `repo://src/crypto.ts#L95` `repo://src/crypto.ts#L132` |
| 时间窗默认 ±2 分钟，双向判定 | `repo://src/crypto.ts#L141-L149` |
| 每条记录一个新 DEK、每个 IV 新随机且 12 字节 | `repo://src/crypto.ts#L219-L227` |
| KEK 必须 32 字节；派生的 SM4 密钥必须 16 字节 | `repo://src/crypto.ts#L174-L178` `repo://src/crypto.ts#L210-L216` |
| AAD 绑定 `entitlementId` / `sourcePluginId` / `paramKey`，任一不符 → `null` | `repo://src/crypto.ts#L180-L184` |
| 信封层所有失败都是 `null`，不抛异常 | `repo://src/crypto.ts#L243-L269` |

失败模式按「谁该负责」归类：

- **前端负责**：时间戳新鲜度（本地时钟漂移超过 2 分钟即全量失败）、`cipherMode` 对齐、选择仍在密钥环里的 `keyId`。
- **API 层负责**：nonce 去重、`payload.pluginId` 与请求上下文一致性、把 `null` 与各类 `code` 映射成不泄露细节的对外错误。
- **部署 / 运维负责**：密钥环顺序（`keys[0]` 是默认私钥）、只保留两份 SM2 私钥以形成轮换窗口、KEK 变更时做存量数据迁移。

## 测试覆盖

`src/crypto.test.ts` 是本协议的回归基线，五条用例分两组：`repo://src/crypto.test.ts#L22-L105`

| 断言的行为 | 用例位置 |
| --- | --- |
| 公钥加密 / 私钥解密往返，含中文明文，`publicKeys()` 只暴露一个 `keyId` | `repo://src/crypto.test.ts#L23-L38` |
| 过期时间戳（10 分钟前）被拒；错误私钥对正确 `keyId` 解密失败；未知 `keyId` 消息匹配 `unknown SM2 keyId` | `repo://src/crypto.test.ts#L40-L69` |
| 信封往返；AAD 三元组任一项改变 → `null`；`valueCipher` 不含明文 | `repo://src/crypto.test.ts#L73-L82` |
| 篡改密文尾字节 → `null`；换 KEK id 的盒子 → `null` | `repo://src/crypto.test.ts#L84-L92` |
| `PLUGIN_PARAM_KEK` 的 hex / base64 两种编码、缺失与非法长度 | `repo://src/crypto.test.ts#L94-L105` |

没有被任何用例打到的分支，改动时不要指望测试报错：**未来时间戳超窗**（只测了过去）、**明文非 JSON**（`SM2 payload is not JSON`）、**载荷形状不符**（`envelope_invalid`）、**`deriveSm4Key` 的 label 参与哈希后仍解不开**这一类交叉验证，以及 `assertFreshTimestamp` 的 `ttlMs` 自定义值。`repo://src/crypto.ts#L106-L122` `repo://src/crypto.ts#L140-L149`

## 修改这份协议时的检查清单

1. **AAD 与 label 是协议常量，不是实现细节**：改 `plugin:param:v1|…` 或 `plugin:dek-wrap:v1|…` 里任何一个字符，都会让全部存量密文解不开——要升级就换版本号（`v2`）并保留对 `v1` 的读取分支。
2. **`cipherMode` 不能只改一侧**：`encryptSm2Payload` 与 `Sm2Keyring.decrypt` 必须同步，且要与宿主 / 前端实现对齐。
3. **不要放宽 `assertFreshTimestamp` 的对称性**：去掉未来的判定会让「预签时间戳的密文」长期有效。
4. **`keys[0]` 是事实上的默认私钥**：调整数组顺序等于更换默认密钥；若真要支持显式 active key，需要让 `activeKeyId` 真正参与 `keyFor`。
5. **KEK 轮换前先想清楚迁移**：当前没有多 KEK 查找逻辑，换 KEK 就是一次全量重加密。
6. **新增错误语义仍走 `ParamCryptoError.code`**，但信封层保持返回 `null`——`null` 是对外契约，异常只是兜底（见 [自实现 SM4 分组与 GCM 模式](/openwiki/architecture/sm4-gcm-implementation.md) 的同一约定）。
7. **以函数体为准校对注释**：文件头注释与用例标题在 `install` / `entitlement` 这点上已滞后，改协议时同步修文字，别让注释反过来成为错误的规格。

## 相关页面

- 协议在宿主侧的对接约束与互操作常量：[宿主平台契约](/openwiki/integrations/host-platform.md)
- 密钥生成、env 注入、轮换与迁移的操作步骤：[密钥管理](/openwiki/operations/key-management.md)
- 从录入到更新的端到端阶段划分：[参数密钥生命周期](/openwiki/workflows/param-secret-lifecycle.md)
- 本文涉及的风险项登记（协议/文档偏差、无多 KEK 支持等）：[当前已知缺陷](/openwiki/quality/defects.md)
- 算法层细节与测试向量覆盖：[自实现 SM4 分组与 GCM 模式](/openwiki/architecture/sm4-gcm-implementation.md)
- 符号级的公共契约表：[公共 API 面](/openwiki/architecture/public-api-surface.md)
- 模块职责与引用方向：[架构总览](/openwiki/architecture/overview.md)
