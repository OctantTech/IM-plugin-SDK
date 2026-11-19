---
type: architecture-overview
title: 仓库总览与模块地图
description: IM-plugin-SDK 是以 @octanttech/plugin-runtime-sdk 发布的、带构建的纯 TypeScript ESM 包：src 下 manifest / dependencies / crypto / sm4 四个模块经 src/index.ts 统一出口，bun build 产出 dist/index.js、tsc 产出类型声明；本文给出模块职责、引用方向、外部运行时依赖的介入点与构建/发布形态。
tags: [architecture, plugin-sdk, module-map, manifest, dependency-resolution, crypto, build]
verified:
  - by: openwiki/0.5.2
    at: 2026-11-18T07:40:41.930Z
sources:
  - id: openwiki-source-6d4b4e707b8d60b6ccfa3425
    resource: repo://.github/workflows/openwiki-update.yml
  - id: openwiki-source-f2608d0d515da097485b6ec5
    resource: repo://.github/workflows/publish.yml
  - id: openwiki-source-ea70eb6c045047448e446296
    resource: repo://.gitignore
  - id: openwiki-source-8473ba528e7d34c0b946b44c
    resource: repo://examples/pro-example/plugin.json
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
  - id: openwiki-source-ee3512420182c721e479a06d
    resource: repo://src/manifest.ts
  - id: openwiki-source-c601fa2fe36d467123567e82
    resource: repo://src/sm-crypto.d.ts
  - id: openwiki-source-64ec8f980237b1cde002988e
    resource: repo://src/sm4.ts
  - id: openwiki-source-493ba14a90823e29eec8dfdf
    resource: repo://tsconfig.build.json
  - id: openwiki-source-98d5ddb014a0fd4d678f6f2a
    resource: repo://tsconfig.json
  - id: openwiki-source-fbadcd8591b65031efaaedce
    resource: repo://vitest.config.ts
generated: { by: "openwiki/0.5.2", at: "2026-11-18T07:40:41.930Z" }
---

# 仓库总览与模块地图

## 这是一个什么仓库

`@octanttech/plugin-runtime-sdk`（仓库名 `IM-plugin-SDK`）是 InteMatrix 插件体系的**纯 TypeScript 库**，以 npm 包形态分发，入口是构建产物而不是源码：

- `type: "module"`（纯 ESM），`main` / `types` / `exports["."]` 分别指向 `./dist/index.js` 与 `./dist/index.d.ts`；`files` 白名单为 `dist`、`examples`、`README.md`。`repo://package.json#L1-L20` `repo://package.json#L36-L44`
- 源码只有 `src/` 下的 `.ts`，`dist/` 由构建生成且被 `.gitignore` 忽略——因此「仓库里没有 dist」是正常的，不是「源码即产物」。`repo://.gitignore#L1-L5`
- `private: false`，`publishConfig.registry` 指向 GitHub Packages（`https://npm.pkg.github.com`）。`repo://package.json#L41-L43`

消费方按版本号从私有 registry 安装（README 给出的是 scoped 包名，不是 Git tag）：

```bash
bun add @octanttech/plugin-runtime-sdk@^1.0.0
```

`repo://README.md#L5-L12`

## 构建与分发形态

构建分两步，都写在 `build` 脚本里：

```bash
bun build src/index.ts --target=node --format=esm --outfile dist/index.js \
  --external semver --external sm-crypto --external zod \
  && tsc -p tsconfig.build.json
```

`repo://package.json#L14-L19`

| 步骤 | 配置 | 产出 |
| --- | --- | --- |
| 运行时打包 | `bun build`，`--target=node`、`--format=esm` | 单文件 `dist/index.js`，`semver` / `sm-crypto` / `zod` 标为 external，随包安装而非内联 |
| 类型声明 | `tsc -p tsconfig.build.json`：`noEmit: false`、`declaration`、`emitDeclarationOnly`、`outDir: dist` | `dist/*.d.ts`，`include` 为 `./src/**/*.ts` 且 `exclude` 掉 `./src/**/*.test.ts` |

`repo://tsconfig.build.json#L1-L11`

日常类型检查用的是另一份配置：`tsconfig.json` 打开 `noEmit`（`target: ES2022`、`moduleResolution: Bundler`、`strict: true`），`include` 只有 `./src/**/*.ts` 与 `./vitest.config.ts`，不覆盖 `examples/`。`repo://tsconfig.json#L1-L13`

发布由 `.github/workflows/publish.yml` 承担，触发条件是推送 `v*` tag：先 `bun install --frozen-lockfile`，再 `bun run check-types` 与 `bun run test`，然后校验 tag 去掉 `v` 后与 `package.json` 的 `version` 相等（不等则拒绝发布），最后 `npm publish` 到 GitHub Packages。`repo://.github/workflows/publish.yml#L1-L30`

> 注意：该 workflow 没有显式执行 `bun run build`，`package.json` 里也没有 `prepack` / `prepare` / `prepublishOnly` 钩子，而 `main` 指向 `dist/index.js`。也就是说「构建产物如何进入发布包」在当前流水线中缺一环，**待确认**（见[构建与发布](/openwiki/operations/build-release.md)）。

仓库内另一个 workflow 是 OpenWiki 文档刷新（cron + 手动触发），与构建无关。`repo://.github/workflows/openwiki-update.yml#L1-L13`

## 在 InteMatrix 插件生态中的位置

SDK 提供的是**契约与算法**，不提供运行时：它校验插件 `plugin.json`、把依赖声明解析成安装顺序与账单、并提供插件参数密文的国密原语。真正的安装执行、沙箱执行、扣费都在宿主侧（`InteMatrix-Background` / 插件平台），本仓库内没有这些代码。代码注释对这一分工的态度很明确：`agent 永不安装插件：入口只有用户点击（安装动作由 web 触发，与 manifest 无关）`；依赖解析也只**返回** `perInstallConsumption` 的消耗次数，「由调用方扣减」。`repo://src/manifest.ts#L1-L11` `repo://src/dependencies.ts#L1-L11`

据此可把 SDK 的消费面分为三类（宿主如何调用这些函数属于宿主仓库，本仓库无法证明，标「待确认」）：

| 消费面 | 用到的能力 |
| --- | --- |
| 插件开发者 | 用 schema 约束自己的 `plugin.json`、用 `examples/` 对照写法、本地跑 `check-types` / `test` |
| 宿主：打包/上架/安装 | `validatePluginManifest`、`validateUnifiedPluginManifest`、包扩展名校验 |
| 宿主：安装前解析 | `resolveDependencyGraph` 得到安装顺序、lock 与账单 |
| 宿主：参数读写 | `Sm2Keyring`（传输解密）、`ParamSecretBox`（落库信封加密）、`loadParamKekFromEnv` |
| 部署运维 | `bun run keys` 生成 SM2 密钥对与 KEK，写入服务端 env / KMS |

## 模块地图

`src/index.ts` 只有 4 行 `export *`，没有任何逻辑：公共 API 面完全由四个模块决定。展开细节见 [类型导出面与公共 API](/openwiki/architecture/public-api-surface.md)。`repo://src/index.ts#L1-L4`

```mermaid
flowchart TD
  idx["src/index.ts 出口层：4 行 export *"]
  manifest["src/manifest.ts：manifest v2 与 v4 的 zod 契约"]
  dependencies["src/dependencies.ts：依赖解析与计费拆解"]
  crypto["src/crypto.ts：参数密文协议"]
  sm4["src/sm4.ts：自实现 SM4 分组与 GCM"]

  idx --> manifest
  idx --> dependencies
  idx --> crypto
  idx --> sm4

  dependencies -. "type-only: PluginDependencyDeclaration" .-> manifest
  crypto -- "sm4GcmEncrypt / sm4GcmDecrypt" --> sm4

  manifest --> zod[("zod")]
  manifest --> semver1[("semver: validRange")]
  dependencies --> semver2[("semver: maxSatisfying / satisfies / validRange")]
  crypto --> smcrypto[("sm-crypto: sm2 / sm3")]
  crypto --> nodecrypto[("node:crypto: randomBytes")]
```

图：`src` 内部引用方向（实线为运行时依赖，虚线为 type-only）与外部运行时依赖的介入点。

### 各模块职责边界

| 模块 | 职责 | 不做什么 |
| --- | --- | --- |
| `src/manifest.ts` | 用 zod 定义并校验两代 manifest：v2（`kind: pro\|fast` + `.proplugin`/`.fastplugin`）与 v4 统一插件（无 `kind`、统一 `.plugin`、必须 `install.sh`、带 `capabilities`）；导出校验函数与包扩展名检查；把 zod issue 摊平成 `path: message` 字符串数组 | 不读取文件系统、不解析依赖版本、不碰密码学 |
| `src/dependencies.ts` | 把 `{id, version 范围}` 依赖声明解析为精确版本：BFS 选取版本、交集策略解冲突、深度/节点上限、环检测、拓扑排序，并输出 `order` / `lock` / `billing` | 不访问网络或目录（全部通过注入的 `CatalogLookup` 取数）、不扣费、不写 lock 文件 |
| `src/crypto.ts` | 参数密文协议的上层：SM2 传输层解密（`Sm2Keyring`、载荷结构与时间窗校验）与 SM4-GCM 落库信封（`ParamSecretBox`、KEK 读取与派生、AAD 绑定） | 不做 nonce 防重放（注释指明由 API 层用 Redis 校验）、不管理数据库字段 |
| `src/sm4.ts` | 自实现 SM4 分组加密与通用 GCM（GHASH/CTR/J0、tag 校验），并包装成 `sm4GcmEncrypt` / `sm4GcmDecrypt` | 不 import 任何内部或外部模块，是整棵引用树的叶子 |

`src/manifest.ts` 内的 v2 与 v4 是两套并列 schema：v2（`validatePluginManifest`、`.proplugin`/`.fastplugin`）作为 legacy 兼容保留，v4（`validateUnifiedPluginManifest`、`.plugin`）是新上架唯一接受的形态。两代都要走 secret 参数声明一致、法律文档必须落在 `legal/*.md`、不能依赖自己、依赖 id 唯一这些共性校验。`repo://src/manifest.ts#L155-L242` `repo://src/manifest.ts#L280-L289` `repo://src/manifest.ts#L432-L517`

`src/dependencies.ts` 的解析入口是 `resolveDependencyGraph(rootId, lookup, options)`，默认 `maxDepth = 8`、`maxNodes = 64`，失败以 `code` 区分 `not_found` / `invalid_range` / `no_matching_version` / `version_conflict` / `cycle` / `limit`；成功时 `order` 保证依赖在前、主插件在后，`lock` 是 `pluginId → 精确版本`，`billing` 汇总未拥有的付费项与 `install_pack` 的每次安装消耗。`repo://src/dependencies.ts#L61-L117` `repo://src/dependencies.ts#L263-L296`

### 引用方向的硬约束

- **无环、单向**：`crypto → sm4`；`dependencies` 对 `manifest` 只有 `import type`，因此运行时不依赖 manifest 模块，而 `manifest` 反过来谁也不依赖。`sm4` 不 import 任何东西。`repo://src/crypto.ts#L16-L20` `repo://src/dependencies.ts#L12-L13` `repo://src/sm4.ts#L1-L7`
- 新增公共符号必须同时改模块与 `src/index.ts`，否则对使用者不可见；`index.ts` 是唯一的出口层，不要在别处二次聚合。
- 外部依赖是**单点化**的，替换成本清晰：`sm-crypto` 只出现在 `crypto.ts`（`sm2`/`sm3`，SM4 用自实现而非 `sm-crypto` 的 `sm4`）；`zod` 只出现在 `manifest.ts`；`semver` 作为纯函数库同时出现在 `manifest.ts`（`validRange`）与 `dependencies.ts`（`maxSatisfying`/`satisfies`/`validRange`）。这三个包在 `build` 里被标为 `--external`，所以它们必须是 `dependencies`（而非 `devDependencies`），使用方安装 SDK 时会一并装上。`repo://package.json#L14-L24` `repo://src/sm-crypto.d.ts#L1-L20`
- `sm-crypto` 没有自带类型，仓库用本地 `src/sm-crypto.d.ts` 声明：`sm2` 的方法与 `sm3` 签名是手写的，`sm4` 被标成 `unknown`——这正好与「SM4 走自实现」一致，不要把 `sm-crypto` 的 `sm4` 当成可用 API。

## 两条主线：manifest 契约与密文协议

SDK 的价值几乎全部落在这两件事上，阅读顺序建议如下：

1. **插件契约**：`plugin.json` 的字段、v2/v4 差异、permissions/legal/install/scripts 的约束，见 [插件模型](/openwiki/concepts/plugin-model.md)；依赖声明如何变成安装顺序与账单，见 [依赖与计费模型](/openwiki/concepts/dependency-and-billing-model.md)。
2. **参数密文**：SM2 负责传输、SM4-GCM 负责落库的信封加密，AAD 把密文绑定到 `entitlementId` + `sourcePluginId` + `paramKey`，因此换授权/换插件/换参数名都解不开——这是防止密文被挪用的核心不变量，详见 [SM4-GCM 自实现](/openwiki/architecture/sm4-gcm-implementation.md)。

`crypto.ts` 的公开错误类型 `ParamCryptoError` 带 `code`（`invalid_key` / `decrypt_failed` / `envelope_invalid` / `tag_mismatch` / `stale_timestamp`），而 `ParamSecretBox.decrypt` 对 tag 不匹配与结构损坏一律返回 `null`，把「统一对外错误、不泄露细节」的决策留给调用方。`repo://src/crypto.ts#L25-L34` `repo://src/crypto.ts#L243-L269`

## 开发与验证入口

| 目的 | 命令 / 配置 | 证据 |
| --- | --- | --- |
| 构建（产出 `dist`） | `bun run build` | `repo://package.json#L14-L15` |
| 类型检查 | `bun run check-types` → `tsc --noEmit` | `repo://package.json#L16-L16` |
| 单元测试 | `bun run test` → `vitest run`；只收集 `src/**/*.test.ts`，`environment: 'node'` | `repo://package.json#L17-L17` `repo://vitest.config.ts#L1-L8` |
| 生成部署密钥 | `bun run keys` → `bun scripts/generate-keys.ts` | `repo://package.json#L18-L18` `repo://scripts/generate-keys.ts#L1-L24` |

`keys` 脚本不经过包入口，而是用 Bun 直接 `import { generateSm2KeyPair } from '../src/crypto'` 跑源码；因此它在本地开发环境可用，但脚本本身不在 `files` 白名单里，不会随包发布。`repo://scripts/generate-keys.ts#L12-L13` `repo://package.json#L36-L40`

测试与实现同目录成对出现（`manifest.test.ts`、`dependencies.test.ts`、`crypto.test.ts`、`sm4.test.ts`），断言的是行为而非内部结构：manifest 的合法/非法样例、解析的安装顺序与错误码、AAD 绑定失败、国标与 NIST 向量。`repo://src/crypto.test.ts#L72-L92` `repo://src/sm4.test.ts#L20-L72`

## 已知边界与待确认项

- README 仍宣称「工具/Provider/Runtime 定义」并演示 `import { definePlugin, defineTool }`，`package.json` 的 `description` 也提到「工具定义」；但 `src/` 中不存在这些符号（全仓无 `definePlugin`/`defineTool` 匹配），v4 的 tools/skills/hooks/runtime **仅以 zod schema 形式**存在于 `src/manifest.ts`。以 `src/index.ts` 的实际导出为准，差异记录在 [公共 API](/openwiki/architecture/public-api-surface.md) 与缺陷清单。`repo://README.md#L3-L16` `repo://package.json#L31-L31` `repo://src/manifest.ts#L328-L388`
- `src/dependencies.ts` 头部引用的 `docs/plugin-redesign.md` 在仓库中不存在，规则只能以代码为准。`repo://src/dependencies.ts#L1-L11`
- 示例仍是 v2 manifest（`examples/pro-example/plugin.json` 为 `schemaVersion: 2`），与「新上架只接受 v4」的现状存在版本漂移；`examples/` 会随包发布。`repo://examples/pro-example/plugin.json#L1-L9` `repo://package.json#L36-L40`
- 发布链路的构建缺口：`publish.yml` 只跑 `check-types` + `test` 后直接 `npm publish`，`package.json` 无 `prepack`/`prepare` 钩子，`dist` 又从 Git 中排除，因此首次发布前必须先补齐构建步骤，**待确认**实际发布时是否有手工构建。`repo://.github/workflows/publish.yml#L15-L29` `repo://package.json#L14-L19` `repo://.gitignore#L1-L2`
- 宿主侧如何调用这些函数、安装脚本与沙箱如何执行、`plugin_params` 表如何落地——本仓库无证据，**待确认**。
