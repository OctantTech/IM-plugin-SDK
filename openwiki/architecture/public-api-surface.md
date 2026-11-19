---
type: api-surface
title: 类型导出面与公共 API
description: 以 src/index.ts 的 4 行 export * 与 package.json 的 dist 入口映射为唯一依据，逐条列出 @octanttech/plugin-runtime-sdk 对外暴露的 40 个运行时符号与 20 个纯类型符号，说明 v2/v4 两代 manifest 契约并存的导出面，并记录 README 宣传但代码中不存在的 definePlugin / defineTool。
tags: [api-surface, exports, dist-entrypoint, manifest-schema, dependency-resolution, param-crypto, sm4]
sources:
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
generated: { by: "openwiki/0.5.2", at: "2026-11-18T07:40:41.930Z" }
verified:
  - by: openwiki/0.5.2
    at: 2026-11-18T07:40:41.930Z
---

# 类型导出面与公共 API

包名是 `@octanttech/plugin-runtime-sdk`（`package.json#L2`），不是早期文档里出现过的 `@intematrix-background/plugin-sdk`；下文所有「公共 API」都以 `package.json` 的入口映射 + `src/index.ts` 的实际导出为准。

## 出口机制：一个扁平命名空间，落在 dist 上

`package.json` 只声明一个入口：`exports` 里仅有 `"."` 一个键，且该键下只有 `types` 与 `import` 两个条件，分别指向 `./dist/index.d.ts` 与 `./dist/index.js`；`main` / `types` 也指向同一对文件。源码侧 `src/index.ts` 全文只有 4 行 `export *`（crypto / dependencies / manifest / sm4），没有任何逻辑、显式重命名或默认导出。`repo://package.json#L6-L13` `repo://src/index.ts#L1-L4`

这两处事实共同决定了几条读任何 API 之前都值得先记住的结论：

- **公共 API 是一个单一扁平命名空间**：60 个符号全部在同一层，消费者无法按模块圈定导入范围（例如「只导入 SM4 原语」），因为 `exports['.']` 之外没有可用路径。
- **只支持 ESM 导入**：包是 `"type": "module"`，入口条件里没有 `require`、也没有 `default`，因此 `require('@octanttech/plugin-runtime-sdk')` 解析不到文件，只有 `import` 能用。`repo://package.json#L5-L13`
- **没有 internal 边界**：`export *` 意味着某个模块里任何 `export` 都会成为公共 API，不需要经过 `src/index.ts` 的二次确认。因此「新增符号」不产生任何评审动作，「新增模块」才需要改 `index.ts`。这也让内部重构（重命名 `deriveSm4Key`、改 `gcmEncrypt` 签名）在法律上等价于破坏性变更。
- 因为四个模块之间目前没有同名导出，60 个符号在入口处无歧义；但对 ESM 的星号再导出而言，一旦两个模块出现同名符号，该名字会从入口失效，所以模块间新符号的命名实际上是全局约束。

### 发布产物如何对应源码

类型面与运行时面由两条独立的构建步骤生成，都锚定在 `src/index.ts` 上：

| 面 | 产物 | 生成方式 |
| --- | --- | --- |
| 运行时（ESM） | `dist/index.js` | `bun build src/index.ts --target=node --format=esm --outfile dist/index.js --external semver --external sm-crypto --external zod` |
| 类型 | `dist/index.d.ts` | `tsc -p tsconfig.build.json`，其中 `declaration: true` + `emitDeclarationOnly: true` + `outDir: dist`，并排除 `src/**/*.test.ts` |

`repo://package.json#L14-L19` `repo://tsconfig.build.json#L1-L11`

由此产生三条对使用方有实际影响的推论：

1. **`dist` 是唯一对外契约载体**。`files` 只包含 `dist`、`examples`、`README.md`，`src/` 不会进包；任何「读源码理解 API」的做法在安装后的包里都不成立，`d.ts` 才是宿主侧真正看到的类型面。
2. **`export *` 是发布的唯一开关**。`tsconfig.build.json` 的 `include: ["./src/**/*.ts"]` 会为每个源文件产出一个 `.d.ts`，但包只暴露 `"."`（`dist/index.d.ts`），没有被 `src/index.ts` 星号再导出的模块即使有声明文件也不可达——新增模块必须改 `index.ts`，否则等于没发布。
3. **三个外部依赖是运行时契约**：`semver`、`sm-crypto`、`zod` 被显式标记为 external，`dist/index.js` 保留裸模块导入，并由 `dependencies` 保证安装，所以它们出现在公共签名里（zod schema 类型、semver 范围字符串）是不可避免的对外耦合。

`src/sm-crypto.d.ts` 是 `declare module 'sm-crypto'` 的环境声明，只用于让 `smCrypto.sm2/sm3` 在编译期有类型，本身不导出任何公共符号，也不是包入口的一部分。`repo://src/sm-crypto.d.ts#L1-L20`

| 模块 | 运行时符号 | 纯类型符号 | 合计 | 消费方主要用途 |
| --- | --- | --- | --- | --- |
| `src/manifest.ts` | 22 | 7 | 29 | 插件打包 / 上架 / 安装前校验 `plugin.json` |
| `src/dependencies.ts` | 1 | 9 | 10 | 安装前解析安装顺序、lock 与账单 |
| `src/crypto.ts` | 10 | 4 | 14 | 参数密文的传输解密与落库信封 |
| `src/sm4.ts` | 7 | 0 | 7 | 国密原语（事实上的底层 API） |
| 合计 | **40** | **20** | **60** | |

纯类型符号全部来自 `z.infer` 与手写 `interface` / `type`，在运行时不存在；`emitDeclarationOnly` 保证它们只出现在 `dist/index.d.ts` 里。

## `src/manifest.ts`：两代 manifest 契约并列在同一入口

### v4 统一插件（当前上架契约）

| 符号 | 种类 | 契约要点 |
| --- | --- | --- |
| `unifiedPluginManifestSchema` | zod schema | `schemaVersion: 4`、无 `kind`，`install.script` 必须是 `.sh` 且 `install` 必填，`superRefine` 覆盖 secret 声明一致性、法律文档 `legal/*.md`、自依赖与重复依赖 |
| `validateUnifiedPluginManifest` | 函数 | 返回 `UnifiedManifestValidationResult`，`issues` 已摊平为 `path: message` 字符串 |
| `UNIFIED_PLUGIN_PACKAGE_EXTENSION` | 常量 `'.plugin'` | 统一包唯一扩展名 |
| `validateUnifiedPackageFileName` | 函数 | 仅校验后缀；不接收 `kind` 参数 |
| `UnifiedPluginManifest` | `z.infer` 类型 | 与 schema 同源，唯一真源 |
| `UnifiedManifestValidationResult` | 手写判别联合 | 与 v2 的 `ManifestValidationResult` 并列定义，非共享泛型 |

代码注释对定位说得很明确：v4 是「新上架只接受」的形态，v2 的 `validatePluginManifest` / `.proplugin` / `.fastplugin` 仅作为 legacy 兼容保留。`repo://src/manifest.ts#L280-L289` `repo://src/manifest.ts#L390-L504`

### v2 legacy（同批导出，无废弃标记）

| 符号 | 种类 | 契约要点 |
| --- | --- | --- |
| `PLUGIN_KINDS` / `PluginKind` | 常量元组 + 派生类型 | `['pro', 'fast']`，v4 已无 `kind` 概念 |
| `PLUGIN_PACKAGE_EXTENSIONS` | `Record<PluginKind, string>` | `.proplugin` / `.fastplugin` |
| `expectedPackageExtension(kind)` | 函数 | 上述映射的包装函数，与直接读常量两条路径并存 |
| `validatePackageFileName(fileName, kind)` | 函数 | 需要 `kind`，与 v4 的无参版本签名不对称 |
| `pluginManifestSchema` / `pluginPermissionsSchema` / `pluginInstallSchema` / `pluginLegalSchema` | zod schema | v2 独有的字段：`permissions.fs`、`install.mode: 'bundle'` / `'script+bundle'` 等 |
| `validatePluginManifest` | 函数 | 返回 `ManifestValidationResult` |
| `PluginManifest` / `ManifestValidationResult` | 类型 | 与 v4 的 `UnifiedPluginManifest` / `UnifiedManifestValidationResult` 并列定义 |

两代 schema 并列、无 `@deprecated`、也没有运行时分派入口：仓库内**不存在**一个「按 `schemaVersion` 自动选校验器」的函数，调用方必须自己判断该走 `validatePluginManifest`（`z.literal(2)`）还是 `validateUnifiedPluginManifest`（`z.literal(4)`）。`repo://src/manifest.ts#L113-L118` `repo://src/manifest.ts#L244-L278` `repo://src/manifest.ts#L489-L504`

### 可单独复用的子 schema（组合单元）

`pluginDependencySchema`、`pluginParamSchema`、`pluginPermissionsSchema`、`pluginLegalSchema`、`pluginInstallSchema` 与 v4 的 `unifiedPluginPermissionsSchema`、`unifiedPluginInstallSchema`、`unifiedPluginToolSchema`、`unifiedPluginSkillSchema`、`unifiedPluginHookSchema`、`unifiedPluginRuntimeSchema`、`unifiedPluginCapabilitiesSchema` 都直接导出。它们是父 schema 的组成单元，因此在宿主侧「只校验一段声明」（例如单独校验一个 tool 或一个 param）时是合法的次级契约；但它们的字段语义随父 schema 走，单独使用时不会触发父级的 `superRefine`（如 secret 必须出现在 `permissions.secrets`）。`repo://src/manifest.ts#L28-L111` `repo://src/manifest.ts#L328-L388`

`unifiedPluginCapabilitiesSchema` 是这一代唯一的「能力声明」入口：`tools` / `skills` / `hooks` / `runtime` / `hostApis` 都有结构，而 `provider` 是 `z.record(z.string(), z.unknown())` —— 即任意 JSON 对象，没有任何 provider 结构定义被导出。

### 校验结果的形状契约

两个 manifest 校验函数返回同一形状的判别联合：成功给填充过默认值的对象，失败给 `string[]`，每条由 zod issue 的 `path.join('.')` 与 `message` 拼成 `path: message`（根级错误用 `(root)`）。这两个 Result 类型是各自手写的，不是共享泛型，因此 v2/v4 的错误处理代码在类型上不能复用。`repo://src/manifest.ts#L248-L262` `repo://src/manifest.ts#L491-L504`

两个包文件名校验函数返回**内联匿名**联合（`{ ok: true } | { ok: false; issue: string }`），没有导出命名类型 —— 宿主侧无法为这个结果声明变量类型，只能内联推断。`repo://src/manifest.ts#L269-L278` `repo://src/manifest.ts#L507-L517`

还有一处与类型形状相关的细节：`PluginManifest` / `UnifiedPluginManifest` 都是 `z.infer` 的**输出**类型，即默认值已填充后的形状（`legal.collectsPersonalData` 一定是 `boolean`、`install.timeoutMs` 一定有值），它与 `plugin.json` 原文的宽松形状并不相同；把校验结果继续当作「原始 JSON」使用会误判可选性。`repo://src/manifest.test.ts#L58-L68`

## `src/dependencies.ts`：一个函数 + 九个类型

| 符号 | 种类 | 契约要点 |
| --- | --- | --- |
| `resolveDependencyGraph(rootId, lookup, options?)` | 函数 | 唯一的解析入口 |
| `DependencyResolution` | 判别联合 | 成功含 `order` / `lock` / `billing` / `warnings`；失败含 `code` + `message` + `detail` |
| `ResolvedNode` | interface | `pluginId` / `version` / `licenseType` / `priceCents` / `dependencies` / `depth`（depth 按主插件可达路径回填） |
| `BillingBreakdown` / `BillingLine` | interface | `currency: 'CNY'`、`principal`、`dependencies`、`totalCents`、`perInstallConsumption` |
| `CatalogPlugin` / `CatalogVersion` / `CatalogLookup` | interface / 函数类型 | 注入目录数据源的唯一形态：`(pluginId) => CatalogPlugin \| null \| undefined` |
| `ResolveOptions` | interface | `rootVersionRange` / `ownedPluginIds`（`Iterable`）/ `maxDepth`（默认 8）/ `maxNodes`（默认 64） |
| `PluginLicenseType` | 字符串联合 | `free` / `perpetual` / `install_pack` / `subscription` |

公共契约的几处硬边界：错误码是封闭的 6 值联合（`not_found` / `invalid_range` / `no_matching_version` / `version_conflict` / `cycle` / `limit`），新增失败原因属于破坏性扩展；函数不访问网络或文件系统，全部数据经 `CatalogLookup` 注入；计费只**计算**不扣减，`perInstallConsumption` 把 `install_pack` 授权插件的扣减动作留给调用方。`repo://src/dependencies.ts#L61-L99` `repo://src/dependencies.ts#L278-L295`

`PluginDependencyDeclaration` 是跨模块的唯一类型桥：`dependencies.ts` 以 `import type` 引入它，因此依赖解析在运行时不依赖 manifest 模块，但两份 manifest 的 `dependencies` 字段与 `CatalogVersion.dependencies` 共用同一结构。`repo://src/dependencies.ts#L12-L20`

## `src/crypto.ts`：传输层与落库信封两层

| 层次 | 符号 | 种类 | 契约要点 |
| --- | --- | --- | --- |
| 传输（SM2） | `Sm2Keyring` | class | 构造时传入密钥环，`activeKeyId` 默认取第一个；`publicKeys()` 供前端拉取；`decrypt()` / `decryptParamPayload()` 支持当前 + 上一把 keyId 轮换 |
| 传输（SM2） | `Sm2PublicKeyInfo` | interface | `alg` / `keyId` / `publicKey`，另有可选 `staleAfter`（`publicKeys()` 从不填充） |
| 传输（SM2） | `encryptSm2Payload(publicKey, payload)` | 函数 | 前端/测试侧加密，`ts` 缺省填当前时间 |
| 传输（SM2） | `SM2_ALG` | 常量 `'SM2'` | 作为字面量类型参与收窄 |
| 落库（SM4-GCM） | `ParamSecretBox` | class | `encrypt()` 产信封字段，`decrypt()` 失败一律返回 `null` |
| 落库（SM4-GCM） | `SecretEnvelopeRecord` / `StoredSecretEnvelope` | interface / 类型 | 存储字段契约；`StoredSecretEnvelope` 故意把 `cipherAlg` 放宽为 `string`（DB text 列读回来不再是字面量） |
| 落库（SM4-GCM） | `SecretAadContext` | interface | `entitlementId` + `sourcePluginId` + `paramKey`，AAD 绑定三元组 |
| 落库（SM4-GCM） | `PARAM_CIPHER_ALG` | 常量 `'sm4-gcm'` | 与 `StoredSecretEnvelope.cipherAlg` 比对 |
| 密钥与配置 | `loadParamKekFromEnv(env?)` | 函数 | 读 `PLUGIN_PARAM_KEK`（64 位 hex 或 base64 → 32 字节）与 `PLUGIN_PARAM_KEK_ID`（默认 `k1`）；`env` 可注入便于测试 |
| 密钥与配置 | `deriveSm4Key(kek, label)` | 函数 | KEK（32 字节）经 SM3 派生 16 字节 SM4 会话密钥；`label` 形如 `dek-wrap:<keyId>` |
| 密钥与配置 | `generateSm2KeyPair()` | 函数 | 部署脚本 `scripts/generate-keys.ts` 唯一使用的入口 |
| 边界工具 | `assertFreshTimestamp(ts, now?, ttlMs?)` | 函数 | 默认 ±2 分钟窗口，`decryptParamPayload` 内部调用 |
| 错误 | `ParamCryptoError` | class | 带 `code` 联合的错误类型 |

错误语义是这个模块最值得注意的公共契约：`ParamCryptoError.code` 声明了 5 个取值，但 `tag_mismatch` 在仓库内**从未被抛出** —— tag 不匹配走的是 `ParamSecretBox.decrypt()` 返回 `null` 的路径，注释说明这是为了「调用方给统一错误，不泄露细节」。因此按 code 分支处理 tag 失败的消费方永远拿不到该分支。`repo://src/crypto.ts#L25-L34` `repo://src/crypto.ts#L243-L269`

`decryptParamPayload()` 是唯一同时承担「解密 + 结构校验 + 时间窗」的公共函数：它要求明文 JSON 里 `pluginId` / `key` / `value` / `ts` 四字段齐备，形状不符抛 `envelope_invalid`，时间越界抛 `stale_timestamp`；nonce 层面的防重放不在 SDK 内（注释指明由 API 层用 Redis 校验）。`repo://src/crypto.ts#L101-L149`

## `src/sm4.ts`：被自动公开的底层原语

| 符号 | 层次 |
| --- | --- |
| `sm4KeySchedule(key)` | 轮密钥扩展（16 字节 key → 32 轮） |
| `sm4EncryptBlock(key, block)` / `sm4DecryptBlock(key, block)` | 单分组原语（16 字节块） |
| `gcmEncrypt(encryptBlock, iv, plaintext, aad?)` / `gcmDecrypt(...)` | 与分组算法无关的通用 GCM，分组运算以回调注入 |
| `sm4GcmEncrypt(key, iv, plaintext, aad?)` / `sm4GcmDecrypt(key, iv, ct, tag, aad?)` | SM4-GCM 便捷封装，解密失败返回 `null` |

`crypto.ts` 只用到 `sm4GcmEncrypt` / `sm4GcmDecrypt`；`gcmEncrypt` / `gcmDecrypt` 的通用回调形态与 `sm4DecryptBlock` 目前只出现在测试里（用 AES-128 交叉验证 GHASH/CTR）。这些符号之所以是公共 API，纯粹是 `export *` 的副作用。它们与上层还有一处错误语义不一致：`sm4KeySchedule` / `cryptBlock` 对长度错误抛的是裸 `Error`（`SM4 key must be 16 bytes`），而不是 `ParamCryptoError`。`repo://src/sm4.ts#L78-L113` `repo://src/sm4.ts#L264-L281` `repo://src/sm4.test.ts#L30-L72`

## 稳定契约与实现细节的划分

按「宿主/前端/部署脚本真的依赖它，还是它只是恰好被 `export` 出来」来判断：

| 判据 | 属于稳定契约 | 属于实现细节（事实公开） |
| --- | --- | --- |
| v4 manifest | `unifiedPluginManifestSchema`、`validateUnifiedPluginManifest`、`UnifiedPluginManifest`、`UNIFIED_PLUGIN_PACKAGE_EXTENSION`、`validateUnifiedPackageFileName` | — |
| v2 legacy | `validatePluginManifest`、`validatePackageFileName`、`expectedPackageExtension`、`PLUGIN_KINDS`、`PLUGIN_PACKAGE_EXTENSIONS`（仍在用就会被依赖） | 与 v4 重复语义的子 schema（`pluginPermissionsSchema` 等）单独复用价值低 |
| 依赖解析 | `resolveDependencyGraph` 与全部结果/注入类型（`CatalogLookup`、`ResolveOptions`、`DependencyResolution`、`BillingBreakdown`、`PluginLicenseType`） | — |
| 参数密文 | `Sm2Keyring`、`ParamSecretBox`、`ParamCryptoError`、`StoredSecretEnvelope`、`SecretAadContext`、`loadParamKekFromEnv`、`generateSm2KeyPair`、`encryptSm2Payload`、`PARAM_CIPHER_ALG`、`SM2_ALG` | `deriveSm4Key`（`dek-wrap:<keyId>` 标签格式是内部协议细节）、`assertFreshTimestamp` |
| SM4/GCM | `sm4GcmEncrypt` / `sm4GcmDecrypt`（若宿主需要自建同构密文） | `sm4KeySchedule`、`sm4EncryptBlock`、`sm4DecryptBlock`、`gcmEncrypt`、`gcmDecrypt` |

划分的实务含义：上表右列的符号一旦被下游引用，重命名就是 semver 破坏；而仓库里没有任何机制（`@internal`、子路径导出、命名前缀）阻止下游引用它们 —— 唯一的抑制手段是它们确实出现在 `dist/index.d.ts` 里，会被任何一个 `export *` 的读者看到。

## README 宣传但代码中不存在的 API

README 的示例与描述都按「有定义函数（builder）与宿主 API 类型」来写，但以 `src/index.ts` 的实际导出为准，这些符号不存在。事实如下，修复/取舍方向记录在 [已知缺陷](/openwiki/quality/defects.md)，本页不展开：

| README / package.json 的说法 | 位置 | 代码事实 |
| --- | --- | --- |
| `import { definePlugin, defineTool } from '@octanttech/plugin-runtime-sdk'` | `README.md#L15` | 全仓无 `definePlugin` / `defineTool`（亦无 `defineProvider` / `defineRuntime`）匹配；包名与导入路径本身有效，但被导入的符号不存在，照抄即编译失败 |
| 「工具/Provider/Runtime 定义」 | `README.md#L3`、`package.json#L31`（description 写「工具定义」） | 只有 `unifiedPluginToolSchema`、`unifiedPluginRuntimeSchema` 等 zod schema，没有定义函数；`provider` 无任何结构定义 |
| 「脚本协议」 | `README.md#L3` | 只有 `scripts: z.record(name → 相对路径)` 字段与 Fast 插件的脚本后缀限制，没有协议类型或执行接口 |
| 「宿主 API 类型」 | `README.md#L3` | 只有 `capabilities.hostApis` 的 6 个字面量（`files` / `exec` / `secrets` / `apiKeys` / `events` / `runtime`），没有对应接口或调用签名 |

`repo://README.md#L1-L16` `repo://package.json#L31-L31` `repo://src/manifest.ts#L376-L388`

## 修改这一层时的注意点

- **加模块要改 `src/index.ts`，加符号不用**：后者会自动出现在公共面（并进入 `dist/index.d.ts`），这是本仓库唯一「不需要评审就能扩面」的地方。`repo://src/index.ts#L1-L4` `repo://tsconfig.build.json#L9-L10`
- **入口聚合没有测试覆盖**：四个测试文件全部以相对路径直接 import 具体模块（`./manifest`、`./dependencies`、`./crypto`、`./sm4`），vitest 的 `include` 也只匹配 `src/**/*.test.ts`；没有任何测试从包入口、`./index` 或 `dist` 产物导入。因此漏把新模块加进 `index.ts`、或 `build` 忘记产出 `dist`，都不会被 `bun run test` 发现，只能被 `bun run build` + 下游 `check-types` 发现。`repo://src/manifest.test.ts#L1-L7` `repo://src/dependencies.test.ts#L1-L2` `repo://src/crypto.test.ts#L1-L10` `repo://vitest.config.ts#L1-L8`
- **契约靠测试钉住**：国标 SM4 向量与 NIST GCM 向量、AAD 三元绑定失败、KEK hex/base64 两种编码、manifest 的 Pro/Fast 能力边界与 v4 拒绝 `.proplugin`、依赖解析的 6 个错误码，都在测试里以公共函数为入口断言，可作为判断「是否破坏契约」的回归基准。`repo://src/sm4.test.ts#L20-L72` `repo://src/crypto.test.ts#L72-L105` `repo://src/manifest.test.ts#L111-L171` `repo://src/dependencies.test.ts#L30-L160`
- **部署面也是公共面**：`scripts/generate-keys.ts` 用 `generateSm2KeyPair()` 输出 `PLUGIN_SM2_*` / `PLUGIN_PARAM_KEK` 环境变量，与 `loadParamKekFromEnv` 读取的变量名构成一对必须同步的契约；改动其中一侧会让已有的落库密文解不开。`repo://scripts/generate-keys.ts#L1-L24` `repo://src/crypto.ts#L190-L207`
- 模块间引用方向与依赖边界见 [仓库总览与模块地图](/openwiki/architecture/overview.md)；`bun run build` 的产物形态与发布流程见 [构建与发布](/openwiki/operations/build-release.md)。
