---
type: 测试策略
title: 测试现状与验证策略
description: 梳理 vitest 配置与四个测试文件的逐用例覆盖矩阵（manifest v2/v4、依赖解析与计费、SM2/SM4-GCM 密文协议、SM4/GCM 标准向量），说明 check-types 与 build 的分工、publish.yml 门禁顺序，并列出 vitest 完全覆盖不到的区域（dist 产物、无 lockfile、示例与 schema 一致性、跨端互操作）。
tags: [testing, vitest, coverage, manifest-validation, dependency-resolution, param-crypto, sm4, publish-gate]
sources:
  - id: openwiki-source-f2608d0d515da097485b6ec5
    resource: repo://.github/workflows/publish.yml
  - id: openwiki-source-ea70eb6c045047448e446296
    resource: repo://.gitignore
  - id: openwiki-source-3483be40aa2f70e9dbd3af2d
    resource: repo://examples/fast-example/plugin.json
  - id: openwiki-source-8473ba528e7d34c0b946b44c
    resource: repo://examples/pro-example/plugin.json
  - id: openwiki-source-5b54a58d1b51cd490b0e7162
    resource: repo://package.json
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

# 测试现状与验证策略

这个仓库的自动化验证面很小：**4 个测试文件、24 个 `it` 用例**，全部与实现文件同目录成对出现（`src/*.test.ts`），断言的是公共函数的行为而不是内部结构；没有任何一条用例从包入口 `src/index.ts` 导入，即**不存在跨模块集成用例**（`repo://src/index.ts#L1-L4`）。测试既是回归护栏，也是当前**唯一**被机器钉住的行为契约：`src/manifest.ts`、`src/dependencies.ts`、`src/crypto.ts`、`src/sm4.ts` 里存在大量从未被执行的合法分支，改动这些分支时"测试全绿"并不等于行为正确。

同一套验证还有第二个使用者：`publish.yml` 在推 `v*` tag 时跑 `bun run check-types` 与 `bun run test`（`repo://.github/workflows/publish.yml#L15-L17`）。因此"用例变红"确实会阻断发布——但**门禁本身只验类型与用例，不验产物**，这一点见下文"三道门禁各自的盲区"。

## 测试的边界：配置与命令

vitest 只收集 `src/**/*.test.ts`，运行环境固定为 `node`（测试里直接 `import { randomBytes } from 'node:crypto'`、`createCipheriv('aes-128-ecb', ...)`，见 `repo://src/sm4.test.ts#L30-L37`）。类型检查、声明产物与测试三者的输入集合并不相同：

| 配置项 | 实际取值 | 后果 |
| --- | --- | --- |
| vitest `include` | `src/**/*.test.ts` | `examples/`、`scripts/` 下的任何文件都不会被执行 |
| vitest `environment` | `node` | 用例可以直接用 `node:crypto` 做交叉验证与随机源 |
| tsconfig（check-types）`include` | `./src/**/*.ts`、`./vitest.config.ts` | `examples/*/plugin.json` 与示例脚本既无类型检查也无 schema 校验 |
| tsconfig.build.json `include`/`exclude` | `./src/**/*.ts`，排除 `./src/**/*.test.ts` | 只有实现文件进 `dist`，测试文件不会被编译成声明；反过来**构建产物也没有任何测试去加载** |

证据：`repo://vitest.config.ts#L3-L7`、`repo://tsconfig.json#L11-L12`、`repo://tsconfig.build.json#L1-L11`。

### 本地验证命令

| 命令 | 实际执行 | 能证明什么 | 不能证明什么 |
| --- | --- | --- | --- |
| `bun run check-types` | `tsc --noEmit` | `src/` 下全部实现与测试文件、`vitest.config.ts` 在 `strict` 下类型自洽 | 运行时行为；`examples/` 的类型与 schema 一致性 |
| `bun run test` | `vitest run` | 4 个文件、24 个用例全通过 | 见下方覆盖矩阵的"未覆盖点" |
| `bun run test -- src/sm4.test.ts` | `vitest run src/sm4.test.ts` | 单模块局部回归（改哪块先跑哪块） | 同上 |
| `bun run build` | `bun build src/index.ts --target=node --format=esm --outfile dist/index.js`（三个运行时依赖标 `--external`）+ `tsc -p tsconfig.build.json`（只出 `.d.ts`） | ESM 打包能完成、声明文件能从源码生成 | 产物能否被 `import`（没有任何用例加载 `dist/index.js`）、发布 tarball 是否含 `dist` |
| `bun run keys` | 打印 SM2 密钥对与 KEK | 不是验证命令；它会**同时**更换 SM2 密钥与 KEK（`repo://scripts/generate-keys.ts#L15-L24`），轮换风险见 [密钥管理](/openwiki/operations/key-management.md) | — |

上述命令的语义来自 `package.json` 的 scripts（`repo://package.json#L14-L19`）。本页没有在本环境执行这些命令，因此不对"当前是否全绿"作任何结论；可执行的判定只有一条：改动后相关命令都应零报错退出，且新增行为必须伴随新的用例，而不是靠"旧用例还绿"。

### 三道门禁各自的盲区

```mermaid
flowchart TD
    Tag["推送 v* tag"] --> Install["bun install --frozen-lockfile"]
    Install --> Types["bun run check-types"]
    Types --> Tests["bun run test"]
    Tests --> Ver["校验 tag 与 package.json 版本一致"]
    Ver --> Pub["npm publish"]
    Install -.->|"仓库无 lockfile"| Hole1["首步失败 DEF-026"]
    Pub -.->|"全程无 bun run build"| Hole2["tarball 缺 dist DEF-025"]
    Types -.->|"只含 src"| Hole3["examples 未校验 DEF-023"]
```

图：`publish.yml` 的发布链路与三个盲区——首步要求已提交 lockfile、整条链路没有构建步骤、类型检查不覆盖 `examples/`。

- **`bun install --frozen-lockfile`**：仓库树里没有 lockfile 时该步骤预期直接失败，报错点落在任何代码之前（`DEF-026`）。
- **`check-types` + `test`**：两者都只覆盖 `src/`，`examples/` 的 manifest 与脚本永远不会被加载（`DEF-023`）。
- **没有 `build`**：`main` / `types` / `exports` 全部指向 `dist/`，而 `package.json` 也没有 `prepublishOnly` 一类钩子，`dist` 又被 `.gitignore` 排除，因此"发布的包首屏 `import` 必然失败"这件事不会被任何一步发现（`DEF-025`）。

细节与修复建议见 [构建与发布](/openwiki/operations/build-release.md) 与 [缺陷记录](/openwiki/quality/defects.md)。

## 覆盖矩阵

四个测试文件对应四个实现模块，一一配对、没有跨模块集成用例：

| 模块 | 测试文件 | 覆盖点（被钉住的契约） | 未覆盖点 |
| --- | --- | --- | --- |
| manifest v2/v4 校验（`src/manifest.ts`） | `src/manifest.test.ts`（8 例） | 合法 Pro/Fast 通过并填充默认值；Pro 缺 `install`、Fast 带 `install`/带 `exec`/非 `py`、`ts` 脚本被拒；secret 参数未登记、secret 带默认值被拒；法律文档须 `legal/*.md`；自依赖与非 semver 范围被拒；扩展名与 `kind` 必须一致；v4 通过后无 `kind` 与 `permissions.fs`、只接受 `.plugin`、secret 与法律文档规则同 v2 | v4 `install.script` 必须以 `.sh` 结尾、`script+bundle` 缺 `bundle`；参数 `key` 重复与 `envKey` 重复；`permissions.secrets` 有条目却无对应 secret 参数；依赖 id 重复；未知字段被静默剥离；`version` 正则比 semver 宽松；两代校验器之间没有按 `schemaVersion` 分派 |
| 依赖解析与计费（`src/dependencies.ts`） | `src/dependencies.test.ts`（7 例） | 依赖先装的安装序、`lock` 固定精确版本、免费依赖不计费、`billing.dependencies` 不含主插件；付费主插件 + 未拥有依赖求和、已拥有不重复收费；`install_pack` 返回 `perInstallConsumption`；A→B→C 递归展开；环检测；`version_conflict` / `no_matching_version` / `not_found` / 可选依赖缺失转 warning；`maxDepth` 触发 `limit` | **六类失败码里 `invalid_range` 没有任何断言**；`maxNodes` 上限分支；"已选版本不满足新范围 → 重新选中更高交集版本"的成功回退路径整段未执行；`licenseType` 与 `priceCents` 的一致性；已拥有的 `install_pack` 是否扣次数；可选依赖"有插件但无匹配版本"的 warning 分支 |
| 密文协议（`src/crypto.ts`） | `src/crypto.test.ts`（5 例） | SM2 公钥加密 → 私钥解密往返，载荷 `pluginId`/`key`/`value` 原样返回，`publicKeys()` 顺序；过期时间戳、未知 `keyId`、错误私钥三种拒绝；SM4-GCM 信封加密往返，AAD 分别绑定 `entitlementId`/`sourcePluginId`/`paramKey`（三者任一改动即解不开）；密文篡改 → `null`；换 KEK → `null`；`PLUGIN_PARAM_KEK` 的 hex 与 base64 两种编码、非法长度与缺失报错 | 密钥环的 `activeKeyId` 轮换窗口；载荷非 JSON / 形状非法（`envelope_invalid`）的映射；`ParamCryptoError.code` 从不被断言（只断言类型或消息正则）；同一密文窗口内重放；`pluginId` 与期望插件比对；信封结构损坏（缺段、算法不符、非法 hex）的各条 `return null` 分支；`dekWrapped` 被篡改 |
| SM4 与 GCM（`src/sm4.ts`） | `src/sm4.test.ts`（4 例） | GB/T 32907 单分组标准向量（加密 + 解密回原文）；用注入的 AES-128-ECB 做分组原语、跑两条 NIST AES-GCM 向量（空明文的 tag、16 字节明文的 ciphertext + tag）；SM4-GCM 往返、翻转密文字节后返回 `null`、换 AAD 后返回 `null` | `iv.length !== 12` 的 J0 分支（`gcmEncrypt`/`gcmDecrypt` 各一份，从未被执行）；tag 长度不符；`SM4 key/block must be 16 bytes` 两条长度校验；多块明文 + 非空 AAD 的 GHASH 没有外部向量锚定 |

### 逐文件用例清单

**`src/manifest.test.ts`（8 例，两代 schema 各一组）**

- v2 组（5 例）：夹具 `basePro()` 带 `kind: 'pro'`、`install`、两条参数（一条 secret）与 `permissions`；`baseFast()` 带 `kind: 'fast'`、只有 `scripts`。合法路径断言两项默认值填充：`install.timeoutMs === 15 * 60 * 1000`、`legal.collectsPersonalData === false`（`repo://src/manifest.test.ts#L59-L68`）。非法路径是"少一个字段 / 多一个字段"的成对断言：删 `install` 的 Pro、加 `install` 的 Fast、`permissions.exec: true` 的 Fast、`scripts.hello = 'scripts/hello.sh'`（非 `py`/`ts`）的 Fast。
- secret 与法律文档：`permissions.secrets: []` 但存在 `kind: 'secret'` 参数 → 拒绝；secret 参数带 `default` → 拒绝（`repo://src/manifest.test.ts#L85-L95`）；`legal.privacy = 'privacy.md'`（不在 `legal/` 下）→ 拒绝。
- 依赖与文件名：自依赖（`id` 等于自身）、`version: 'not-a-range'` → 拒绝；`validatePackageFileName` 正例 `demo.proplugin`/`demo.fastplugin`，反例 `demo.fastplugin` 配 `pro`、`demo.zip` 配 `fast`（`repo://src/manifest.test.ts#L111-L116`）。
- v4 组（3 例）：`baseUnified()` 带 `schemaVersion: 4`、`publisher`、`scope`、`capabilities`（`tools`/`skills`/`runtime`/`hostApis`），通过后断言 `scope`、`tools[0].name`、`skills[0].requires`，以及 `'kind' in manifest === false`、`'fs' in manifest.permissions === false`；`validateUnifiedPackageFileName` 只接受 `x.plugin`；secret 未登记与 `legal/privacy` 不在 `legal/` 下同样被拒。

**`src/dependencies.test.ts`（7 例）**

- 成功形态：`fullstack → java, vue3` 断言 `order` 为被依赖在前、主插件在后，`lock` 为精确版本映射，免费依赖 `totalCents === 0` 且 `billing.dependencies` 只含依赖（`repo://src/dependencies.test.ts#L31-L52`）；付费场景断言 `totalCents === 9900 + 4900`、`principal.owned === false`，`ownedPluginIds: ['java']` 后降为 9900 且 `dependencies[0].owned === true`；`install_pack` 场景断言 `perInstallConsumption` 为 `{ 'pack-root': 1, 'pack-dep': 1 }`；A→B→C 断言 `['c','b','a']`。
- 失败形态：环 → `cycle`；同一插件被要求 `^2.0.0` 与 `^1.0.0` 而目录无交集 → `version_conflict`；根范围 `^9.0.0` → `no_matching_version`；依赖不存在 → `not_found`；`optional: true` 的缺失依赖 → `ok: true` 且 `warnings.length === 1`；10 层链配 `maxDepth: 3` → `limit`（`repo://src/dependencies.test.ts#L167-L182`）。

**`src/crypto.test.ts`（5 例）**

- SM2（2 例）：`generateSm2KeyPair()` + `Sm2Keyring` 加密解密往返，断言 `pluginId`/`key`/`value` 原样与 `publicKeys()` 的 keyId 顺序；三种拒绝——`ts = Date.now() - 10min` 抛 `ParamCryptoError`、用另一把私钥加密的密文抛 `ParamCryptoError`、`keyId: 'missing'` 抛 `/unknown SM2 keyId/`（`repo://src/crypto.test.ts#L40-L69`）。
- SM4 信封（3 例）：往返并在同一 `record` 上分别改 `entitlementId`/`sourcePluginId`/`paramKey`，三次都得到 `null`；改 `valueCipher` 的密文字节 → `null`；用另一把 KEK 的新 `ParamSecretBox` 解旧 `record` → `null`；`loadParamKekFromEnv` 接受 32 字节 hex 与 base64、回填 `keyId`（默认 `k1`、可被 `PLUGIN_PARAM_KEK_ID` 覆盖），`'short'` 与缺失分别抛错（`repo://src/crypto.test.ts#L94-L105`）。

**`src/sm4.test.ts`（4 例）**

- 国标分组层：key 与明文均为 `0123456789abcdeffedcba9876543210`，密文必须等于 `681edf34d206965e86b3e94f536e4246`，解密回原文。
- GCM 层：测试本地用 `createCipheriv('aes-128-ecb', key, null)` 注入 16 字节分组原语，因此可以拿 NIST AES-GCM 向量验证 `ghash`/CTR/J0 实现——全零 key/IV 空明文 tag `58e2fcce…455a`、16 字节明文 `0388dace…fe78` + tag `ab6e47d4…bddf`（并回解）。
- SM4-GCM：12 字节 IV、AAD `plugin:param:v1`、中文明文往返；翻转 `ciphertext[0]` → `null`；换 AAD → `null`（`repo://src/sm4.test.ts#L57-L72`）。

## 被钉住的契约：值得当作回归基准的部分

以下几条是"改坏了用例就会红"的硬约束，可以当作行为基线来读：

- **两代 manifest 的形态差异**：v2 以 `kind: 'pro' | 'fast'` 分流能力边界（Pro 必须有 `install`，Fast 不允许 `install`/`exec`/非 `py`/`ts` 脚本），v4 不再有 `kind`，执行能力改由 `capabilities` 声明，且 `permissions` 里没有 `fs`。用例直接断言 `'kind' in manifest === false`、`'fs' in manifest.permissions === false`（`repo://src/manifest.test.ts#L154-L155`），所以这是"统一插件契约"的可执行定义。
- **包扩展名与 kind 的一致性**：`.proplugin` ↔ pro、`.fastplugin` ↔ fast、v4 只接受 `.plugin`（`repo://src/manifest.test.ts#L111-L116`、`repo://src/manifest.test.ts#L158-L162`）。
- **依赖安装序与 lock**：`order` 是被依赖在前、主插件在后的拓扑序，`lock` 是"插件 id → 精确版本"，两者在嵌套与多依赖场景下都有断言（`repo://src/dependencies.test.ts#L31-L52`、`repo://src/dependencies.test.ts#L99-L108`）。
- **计费口径**：`totalCents` = 主体 + 依赖中**未拥有**项的价格之和，`principal.owned` 与每条依赖的 `owned` 标记分别断言；`perInstallConsumption` 按 `licenseType === 'install_pack'` 逐插件计 1（`repo://src/dependencies.test.ts#L54-L97`）。字段语义见 [依赖与计费模型](/openwiki/concepts/dependency-and-billing-model.md)。
- **AAD 三元绑定**：`entitlementId`、`sourcePluginId`、`paramKey` 三者分别改动都会让 `decrypt` 返回 `null`，这是"密文不能被挪用到别的授权/插件/参数名下"的唯一机器证据（`repo://src/crypto.test.ts#L72-L82`）。
- **算法正确性的双证据链**：SM4 分组层用国标向量、GCM 层用 NIST AES-GCM 向量（AES 只作为测试注入的分组原语，不进生产路径），两条独立链一起错的概率被压得很低。实现细节见 [SM4 与 GCM 实现](/openwiki/architecture/sm4-gcm-implementation.md)。

## 没有任何测试保护的行为

这一节是改动的真正风险清单。**这些不是"测试写得不够细"，而是"通过全部用例也证明不了"**：

1. **构建产物与发布形态**：vitest 的 `include` 只有 `src/**/*.test.ts`，`dist/` 不被任何用例加载，`bun run build` 也不在任何测试路径上。打包命令漏 `--external`、声明文件生成失败、`dist` 未产出、tarball 缺 `dist` 这四类问题，全部可以带着"测试全绿"发布出去（`DEF-025`，`repo://package.json#L15-L15`、`repo://package.json#L5-L13`）。构建与发布细节见 [构建与发布](/openwiki/operations/build-release.md)。
2. **与宿主侧的互操作（跨实现）**：所有密文用例都是"自己加密、自己解密"，没有任何宿主侧 `InteMatrix-Background` 产出的固定密文夹具。SM4-GCM 的 AAD 字符串格式（`plugin:param:v1|entitlement=…|plugin=…|key=…`、`plugin:dek-wrap:v1|key=…`）、信封字段拼接格式（`ct:tag`、`wrapIv:wrapCt:wrapTag`）一旦改动，本仓用例仍会全绿，但存量数据与对端会失败（`repo://src/crypto.ts#L181-L188`、`repo://src/crypto.ts#L234-L240`）。SM2 一侧同理：载荷字段名与 `ts` 语义由 `JSON.parse` 后的形状检查隐式定义，而形状检查本身没有负向用例。
3. **示例与 schema 的一致性**：`examples/fast-example/plugin.json` 与 `examples/pro-example/plugin.json` 都是 `schemaVersion: 2`，而代码注释明确"新上架只接受 v4"；用例全部使用内联夹具 `baseUnified()`，仓库内唯一的 v4 样例就是这份夹具，没有任何测试读取 `examples/`（`repo://examples/pro-example/plugin.json#L1-L6`、`repo://src/manifest.test.ts#L119-L144`；见 [示例工程](/openwiki/integrations/example-plugins.md)、`DEF-023`）。照抄示例产出的 manifest 不会被任何门禁发现偏差。
4. **非 96 位 IV 与 GCM 边界**：`gcmEncrypt`/`gcmDecrypt` 里 `iv.length !== 12` 的 `GHASH(IV ‖ pad ‖ len)` 分支有两份实现，但四个用例的 IV 全是 12 字节；`ParamSecretBox` 的值 IV 与包裹 IV 都是 `randomBytes(12)`，生产路径也打不到它。所以这段代码**从未被执行过**（`repo://src/sm4.ts#L193-L204`、`repo://src/sm4.ts#L231-L241`，对应 `DEF-018`）。同类的"存在但未被执行"还有：tag 长度不符（`repo://src/sm4.ts#L245-L248`）、key/block 长度校验抛错、以及"只差 1 个 tag 字节"没有专门用例。
5. **依赖解析的冲突回退成功路径**：用例只覆盖了"冲突 → `version_conflict` 失败"（`repo://src/dependencies.test.ts#L120-L138`），而"已有选择不满足新范围 → 在所有版本里找同时满足全部约束的最高版本 → 重新选中并继续"这条**成功**分支从未被跑过（`repo://src/dependencies.ts#L151-L175`）。它恰恰是最危险的一条：重选后旧版本带入的 `chosen` 子节点不会被清理，会继续进入 `order`/`lock`/`billing`（`DEF-005`）。配套也没覆盖：`maxNodes` 上限分支（`repo://src/dependencies.ts#L191-L198`）、`invalid_range` 失败码、`licenseType` 与 `priceCents` 不一致时的收费口径（用例夹具默认 `priceCents: 0`，`repo://src/dependencies.test.ts#L4-L23`）、已拥有的 `install_pack` 是否仍扣次数。
6. **manifest 的"写错等于没写"类输入**：两代 schema 都不是 `.strict()`，未知字段被静默剥离且没有 warning（`DEF-010`）；v4 的 `capabilities.hostApis` 与 `permissions` 之间没有交叉校验（`DEF-012`）；参数 `envKey` 允许重复（`DEF-013`）；`version` 只用正则校验、不调 `semver.valid()`（`DEF-011`）。这些全部是"校验通过但语义丢失"的路径，现有负向用例一条都没打中。字段与能力清单见 [manifest 校验流程](/openwiki/workflows/manifest-validation.md)。
7. **crypto 的密钥生命周期**：`Sm2Keyring` 的 `activeKeyId` 参数存了但从不读取，不传 `keyId` 时固定取 `keys[0]`（`repo://src/crypto.ts#L84-L89`，`DEF-016`）；`ParamSecretBox` 只绑定一份 KEK，换 `keyId` 或换 KEK 后旧记录一律 `null`（`DEF-015`）；`decryptParamPayload` 只校验时间窗、没有 nonce 与期望 `pluginId` 比对（`DEF-014`）。没有"两把私钥 + activeKeyId 指向第二把"、"旧 id 记录仍可解"、"同密文重复提交"这类用例。

## 最小验证建议：改哪类代码跑哪些验证

| 改动类型 | 最小验证集 | 为什么不能再少 |
| --- | --- | --- |
| 只改 `src/sm4.ts` 内部逻辑（不碰导出签名） | `bun run test -- src/sm4.test.ts` + `bun run test -- src/crypto.test.ts` | `crypto.test.ts` 是 SM4-GCM 的唯一上层调用者；非 96 位 IV 分支仍无用例 |
| 改 `src/sm4.ts` 的 IV/tag/长度校验 | 同上 + 先补 NIST 8/60 字节 IV 向量与 tag 长度用例 | 命中未执行分支，现有用例不会变红（`DEF-018`） |
| 改 `src/crypto.ts` 的 AAD 拼接、信封结构或 KEK 加载 | `bun run test -- src/crypto.test.ts`，并人工用一份对端存量信封跑 `decrypt` | AAD/字段格式无外部夹具锚定，改坏只在与宿主联调时暴露 |
| 改 `src/manifest.ts` 的任何 schema/`superRefine` | `bun run test -- src/manifest.test.ts` + `bun run check-types` | 未知字段剥离与 `hostApis` 交叉校验无用例，需人工确认新规则是否生效 |
| 改 `src/dependencies.ts` 的选版本/冲突分支 | `bun run test -- src/dependencies.test.ts`，并在命中重选路径时先补"成功重选 + 旧子依赖消失"用例 | 成功回退路径零覆盖，回归只能靠人工推理（`DEF-005`） |
| 改 `package.json` 的 `main`/`types`/`exports`/`files`、打包命令或 `tsconfig.build.json` | `bun run build` + 检查 `dist/index.js`、`dist/index.d.ts` 存在 + `npm pack --dry-run` | 三道门禁都不验产物（`DEF-025`） |
| 改 `examples/` 下任何 `plugin.json` | 手工把文件交给对应校验器（v2 → `validatePluginManifest`，v4 → `validateUnifiedPluginManifest`） | 没有任何测试或类型检查读取 `examples/`（`DEF-023`） |
| 改 `.github/workflows/publish.yml` | 在干净检出上本地复跑其中每条 `run:` | 门禁坏了不会以代码 bug 的形式出现（`DEF-026`） |

推荐的执行顺序：

1. **先 `bun run check-types`**：它覆盖 4 个实现文件与 4 个测试文件；`strict` 下类型错会先在这里暴露，比运行期断言更早。
2. **只跑相关文件**（`bun run test -- src/dependencies.test.ts` 等），再跑一次全量 `bun run test`。当前各测试文件独立构造夹具、没有共享可变状态，但仍以全量为准。
3. **对照上面的覆盖矩阵判断"这次改动是否落在未覆盖点"**。命中时，顺序应是：先按 `DEF-*` 建议补一条会失败的新用例，再改实现，最后确认新旧用例都绿。
4. **涉及分发面时补 `bun run build` + `npm pack --dry-run`**：这是唯一能看到 `dist` 缺失的本地手段。
5. **手工验证三件机器证明不了的事**：与宿主侧的密文互通（拿一条对端产出的存量信封跑 `ParamSecretBox.decrypt`）、`examples/` 里的 manifest 是否仍能通过对应校验器、以及任何涉及 IV 长度 / 密钥轮换的变更（这两处既无用例也无生产流量保护）。

```mermaid
flowchart TD
    Start["改动 src 下任一模块"] --> Pick{"改动落在哪个模块"}
    Pick -->|"manifest.ts"| T1["manifest.test.ts 8 例"]
    Pick -->|"dependencies.ts"| T2["dependencies.test.ts 7 例"]
    Pick -->|"crypto.ts"| T3["crypto.test.ts 5 例"]
    Pick -->|"sm4.ts"| T4["sm4.test.ts 4 例"]
    T1 --> Q{"是否落在未覆盖分支"}
    T2 --> Q
    T3 --> Q
    T4 --> Q
    Q -->|"否"| Pass["现有用例即为回归护栏"]
    Q -->|"是"| Manual["先补用例再改代码"]
    Manual --> G1["非 96 位 IV 与 GCM 边界"]
    Manual --> G2["版本重选成功回退"]
    Manual --> G3["示例一致性与跨端互操作"]
    Manual --> G4["manifest 未知字段与交叉校验"]
    Pass --> Dist{"是否触及包分发面"}
    Manual --> Dist
    Dist -->|"是"| B["bun run build + npm pack --dry-run"]
    Dist -->|"否"| Done["提交前跑一次全量 bun run test"]
```

图：改动落点 → 对应测试文件 → 是否命中未覆盖分支，以及触及分发面时额外需要的产物验证。

## 缺口与缺陷记录的对应关系

下面这些缺陷的共同点是"**没有用例会在回归时变红**"，因此修复它们的第一动作都是补测试（或补产物断言）而不是改代码：

| 缺口 | 涉及测试面 | 缺的那条用例 / 断言 |
| --- | --- | --- |
| `DEF-005` 重选版本后孤儿节点进 `order`/`lock`/`billing` | `dependencies.test.ts` | 两个范围交集解不同的成功重选，并断言旧子依赖消失 |
| `DEF-007` 可选依赖 + 非法范围仍硬失败 | `dependencies.test.ts` | `optional: true` 配 `not-a-range`，把选定语义钉住 |
| `DEF-008` `licenseType` 与 `priceCents` 无一致性 | `dependencies.test.ts` | `free` 但 `priceCents > 0` 的目录数据 |
| `DEF-009` 已拥有的 `install_pack` 仍被扣次数 | `dependencies.test.ts` | `ownedPluginIds` 含该插件时的 `perInstallConsumption` |
| `DEF-010` / `DEF-012` / `DEF-013` manifest 静默放行 | `manifest.test.ts` | `permission`（少 s）、`hostApis: ['exec']` 配 `exec: false`、两个参数同 `envKey` |
| `DEF-011` `version` 正则比 semver 宽松 | `manifest.test.ts` | `01.0.0` 必须被拒 |
| `DEF-014` 窗口内重放可通过 | `crypto.test.ts` | 同一份 SM2 密文重复提交（内存 store 即可） |
| `DEF-015` / `DEF-016` KEK 无环、密钥环不读 `activeKeyId` | `crypto.test.ts` | 两把 KEK / 两把私钥 + `activeKeyId` 指向第二把 |
| `DEF-017` base64 宽松解码静默接受 | `crypto.test.ts` | 截断或混入杂字符的 base64 KEK |
| `DEF-018` 非 96 位 IV 未执行 | `sm4.test.ts` | NIST AES-GCM 的 8 字节 / 60 字节 IV 向量（复用现有 AES 夹具） |
| `DEF-019` / `DEF-020` 错误语义断层 | `sm4.test.ts`、`crypto.test.ts` | 断言 `ParamCryptoError.code` 而不是只断言异常类型 |
| `DEF-023` 示例不受校验 | 尚无测试文件 | `src/examples.test.ts` 读取 `examples/*/plugin.json` 交给对应校验器 |
| `DEF-025` 发布不构建 | 尚无测试文件 | 构建后断言 `dist/index.js` 与 `dist/index.d.ts` 存在 + `npm pack --dry-run` 输出含 `dist` |
| `DEF-026` `--frozen-lockfile` 无 lockfile | 工作流本身 | 提交 lockfile，或在干净检出上复跑该步骤确认行为 |

修复进度与严重级别见 [缺陷记录](/openwiki/quality/defects.md)；构建与发布流程（含 `bun add github:…#tag` 的发布形态）见 [构建与发布](/openwiki/operations/build-release.md)；从零上手见 [快速开始](/openwiki/quickstart.md)。
