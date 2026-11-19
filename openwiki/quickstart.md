---
type: guide
title: 快速开始与任务路由
description: 面向 coding agent 的入口页：说明包身份（@octanttech/plugin-runtime-sdk，GitHub Packages 分发，main/types 指向 dist）、四条最常用入口（校验 manifest v2/v4、解析依赖与计费、SM2+SM4-GCM 参数密文、build/test 验证），并用任务路由表直达各层级页面。
tags: [quickstart, plugin-runtime-sdk, manifest-validation, dependency-resolution, param-encryption, build]
verified:
  - by: openwiki/0.5.2
    at: 2026-11-18T07:40:41.930Z
sources:
  - id: openwiki-source-f2608d0d515da097485b6ec5
    resource: repo://.github/workflows/publish.yml
  - id: openwiki-source-3483be40aa2f70e9dbd3af2d
    resource: repo://examples/fast-example/plugin.json
  - id: openwiki-source-8473ba528e7d34c0b946b44c
    resource: repo://examples/pro-example/plugin.json
  - id: openwiki-source-5b54a58d1b51cd490b0e7162
    resource: repo://package.json
  - id: openwiki-source-23775c3de52f3ab95a13cb8b
    resource: repo://README.md
  - id: openwiki-source-e6509e1fe62e435df9208376
    resource: repo://src/crypto.ts
  - id: openwiki-source-baab5e3b3eb4afb62964097b
    resource: repo://src/dependencies.ts
  - id: openwiki-source-d1fbef09192ffbab6eff0bc2
    resource: repo://src/index.ts
  - id: openwiki-source-ee3512420182c721e479a06d
    resource: repo://src/manifest.ts
  - id: openwiki-source-493ba14a90823e29eec8dfdf
    resource: repo://tsconfig.build.json
generated: { by: "openwiki/0.5.2", at: "2026-11-18T07:40:41.930Z" }
---

# 快速开始与任务路由

`@octanttech/plugin-runtime-sdk` 是 InteMatrix 插件运行时 SDK：它不执行插件，只提供**纯 TypeScript 库**——插件 manifest（`plugin.json` v2 / v4）的 zod 校验、插件间依赖解析与统一计费，以及「SM2 传输 + SM4-GCM 落库」的插件参数密文协议。仓库名仍是 `IM-plugin-SDK`，但包名、导入路径与发布目标只认 `@octanttech/plugin-runtime-sdk`。

包以**编译产物**分发：`main` / `types` / `exports` 全部指向 `dist`（`./dist/index.js`、`./dist/index.d.ts`），`files` 白名单为 `dist`、`examples`、`README.md`，发布目标是 GitHub Packages（`https://npm.pkg.github.com`，`publishConfig.registry`）。

```bash
# ~/.npmrc（私有 registry，仅组织成员可读）
# @octanttech:registry=https://npm.pkg.github.com
# //npm.pkg.github.com/:_authToken=<GITHUB_TOKEN>
bun add @octanttech/plugin-runtime-sdk@^1.0.0
```

> **旧写法已失效**：`github:OctantTech/IM-plugin-SDK#v1.0.0` 的按 tag 安装源码，以及 `@intematrix-background/plugin-sdk` 这个旧包名，都不再是有效的消费方式——入口指向 `dist`，而 `dist` 由 `bun run build` 生成、被 `.gitignore` 排除，源码 tag 里没有可用入口；现行安装命令与 `publish.yml` 只针对 `@octanttech/plugin-runtime-sdk`（GitHub Packages）。

```ts
import { validatePluginManifest, resolveDependencyGraph, ParamSecretBox } from '@octanttech/plugin-runtime-sdk';
```

> **注意**：README 示例里的 `definePlugin` / `defineTool` 在代码中并不存在（全仓零匹配）。`src/index.ts` 只是四行 `export *`，实际公共符号来自 `crypto`、`dependencies`、`manifest`、`sm4` 四个模块，完整清单见 [类型导出面与公共 API](architecture/public-api-surface.md)；该不一致登记为 `DEF-001`。

## 四条最常用入口

### 1. 校验 manifest（上架/打包准入）

校验函数返回**判别联合**而不是抛异常，`issues` 已经是 `"path: message"` 形式的字符串数组，可直接回显给开发者：

```ts
const v2 = validatePluginManifest(rawJson);        // schemaVersion: 2（kind: pro | fast）
const v4 = validateUnifiedPluginManifest(rawJson); // schemaVersion: 4（capabilities）
if (!v2.ok) console.error(v2.issues); // e.g. ["kind: ..."] / ["install: Pro 插件必须声明 install"]
```

没有按 `schemaVersion` 自动分派的入口，调用方必须自己先读 `schemaVersion` 再选入口。包文件名与 kind 的一致性单独校验：`validatePackageFileName(fileName, kind)` 对应 `.proplugin` / `.fastplugin`，`validateUnifiedPackageFileName(fileName)` 对应 `.plugin`。逐条规则（zod 基础字段 → `superRefine` 交叉校验 → issue 字符串化）见 [工作流：manifest 校验与打包准入](workflows/manifest-validation.md)，字段全表见 [manifest 字段与 capabilities 参考](concepts/manifest-and-capabilities.md)。

### 2. 解析依赖并算钱

`resolveDependencyGraph(rootId, lookup, options)` 只需一个 `CatalogLookup`（`id → CatalogPlugin | null`），可选传 `ownedPluginIds`、`rootVersionRange`、`maxDepth`（默认 8）、`maxNodes`（默认 64）：

```ts
const resolution = resolveDependencyGraph('com.example.maven-pro', (id) => catalog.get(id) ?? null, {
  ownedPluginIds: userOwned
});
if (resolution.ok) {
  resolution.order;   // 依赖在前、主插件在后（拓扑序）
  resolution.lock;    // Record<pluginId, 精确版本>
  resolution.billing; // { totalCents, principal, dependencies, perInstallConsumption }
  resolution.warnings;// 可选依赖装不上时的告警
} else {
  resolution.code;    // not_found | invalid_range | no_matching_version | version_conflict | cycle | limit
}
```

失败码各自对应哪一步、安装顺序与扣费如何被宿主消费，见 [工作流：从安装点击到依赖安装计划](workflows/plugin-install-resolution.md) 与 [依赖声明、版本解析与统一计费模型](concepts/dependency-and-billing-model.md)。SDK 只算不扣，扣减由调用方执行。

### 3. 加解密插件参数

参数密文分两段，**传输**用 SM2（服务端按 `keyId` 选私钥，载荷形状与 ±2 分钟时间窗都在 SDK 内校验，nonce 防重放由 API 层用 Redis 负责），**落库**用信封加密（随机 16 字节 DEK 加密值、KEK 包裹 DEK，AAD 绑定 `entitlementId` / `sourcePluginId` / `paramKey`）：

```ts
const keyring = new Sm2Keyring([{ keyId: 'sm2-2025-01-01', privateKey }], 'sm2-2025-01-01');
const payload = keyring.decryptParamPayload(ciphertextHex, { keyId }); // { pluginId, key, value, ts }

const { kek, keyId: kekId } = loadParamKekFromEnv(process.env);
const box = new ParamSecretBox(kek, kekId);
const record = box.encrypt(payload.value, {
  entitlementId, sourcePluginId: payload.pluginId, paramKey: payload.key
});
const plaintext = box.decrypt(record, context); // string | null，失败一律 null
```

前端侧（或本地联调）用 `encryptSm2Payload(publicKey, { pluginId, key, value })` 生成密文；密钥生成用 `bun run keys`。协议细节见 [插件参数密文协议](concepts/param-cipher-protocol.md)，全链路见 [工作流：密文参数的全生命周期](workflows/param-secret-lifecycle.md)，密钥治理见 [密钥管理](operations/key-management.md)。

### 4. 构建、类型检查与测试

```bash
bun install
bun run build         # bun build → dist/index.js（external semver/sm-crypto/zod）+ tsc -p tsconfig.build.json 出 .d.ts
bun run check-types   # tsc --noEmit
bun run test          # vitest run，仅收集 src/**/*.test.ts（node 环境）
```

`dist` 是唯一分发形态，因此构建不是可选项。但发布链路存在两个已登记缺口：`publish.yml` 在 `v*` tag 上只跑 `check-types` 与 `test` 校验 tag/版本一致性后直接 `npm publish`，**从未执行 `bun run build`**（`DEF-025`）；它同时以 `bun install --frozen-lockfile` 开头，而仓库根目录没有任何 lockfile（`DEF-026`）。测试覆盖矩阵与未覆盖的行为见 [测试现状与验证策略](testing/test-strategy.md)，发布链路与产物风险见 [构建、类型检查与发布](operations/build-release.md)。

## 任务路由表

| 我要做的事 | 直达页面 | 关键入口 |
| --- | --- | --- |
| **确认当前坑与未修缺陷** | **[当前已知缺陷（Open Defects）](quality/defects.md)** | `DEF-001` ~ `DEF-026` 清单，P1 优先看 |
| **查某个问题是否曾经修过** | **[历史 Bug 修复记录](quality/bug-history.md)** | `BUG-xxx` 清单 + 提交哈希 |
| 定义插件 manifest（字段、默认值、上限、v2 → v4 演进） | [manifest 字段与 capabilities 参考](concepts/manifest-and-capabilities.md) | `pluginManifestSchema`、`unifiedPluginManifestSchema` |
| 校验 manifest / 打包前准入 | [工作流：manifest 校验与打包准入](workflows/manifest-validation.md) | `validatePluginManifest`、`validateUnifiedPluginManifest`、`validatePackageFileName` |
| 声明依赖、解析版本、算订单总额与安装次数 | [依赖声明、版本解析与统一计费模型](concepts/dependency-and-billing-model.md) | `resolveDependencyGraph` |
| 把安装点击接成安装计划（失败码语义） | [工作流：从安装点击到依赖安装计划](workflows/plugin-install-resolution.md) | `resolveDependencyGraph` 的 `order` / `lock` / `billing` |
| 处理参数密文（SM2 传输、SM4-GCM 落库、轮换） | [插件参数密文协议](concepts/param-cipher-protocol.md) | `Sm2Keyring`、`ParamSecretBox`、`encryptSm2Payload` |
| 看清密文从输入到落库的完整链路 | [工作流：密文参数的全生命周期](workflows/param-secret-lifecycle.md) | `decryptParamPayload` → `ParamSecretBox.encrypt/decrypt` |
| 运维密钥：生成、编码、轮换窗口 | [密钥管理](operations/key-management.md) | `bun run keys`、`loadParamKekFromEnv` |
| 看示例工程（fast-example / pro-example） | [示例工程：fast-example 与 pro-example](integrations/example-plugins.md) | `examples/*/plugin.json`、`PLUGIN.md` |
| 构建产物、发布 workflow、tag 与版本一致性 | [构建、类型检查与发布](operations/build-release.md) | `bun run build`、`publish.yml`、`package.json` 的 `main` / `files` |
| 跑测试、判断改动需要补哪些验证 | [测试现状与验证策略](testing/test-strategy.md) | `bun run test`、`vitest.config.ts` |
| 搞清插件 Pro/Fast 与统一插件的业务模型 | [插件业务模型：Pro / Fast 与统一插件](concepts/plugin-model.md) | `PLUGIN_KINDS`、`.plugin` |
| 确认 SDK 与宿主平台各负责什么 | [与宿主平台的契约](integrations/host-platform.md) | 扩展名/kind 映射、`hostApis`、密钥归属 |
| 了解模块边界与运行时依赖 | [仓库总览与模块地图](architecture/overview.md) | `src/` 四模块、`zod` / `semver` / `sm-crypto` |
| 查某个符号能不能从包根导入 | [类型导出面与公共 API](architecture/public-api-surface.md) | `src/index.ts` 的 `export *`、`dist/index.d.ts` |
| 理解自实现 SM4-GCM 的原因与边界 | [自实现 SM4 分组与 GCM 模式](architecture/sm4-gcm-implementation.md) | `sm4GcmEncrypt`、`sm4GcmDecrypt` |

## 任务分类速记

- **安装** → 走 GitHub Packages 私有 registry，包名 `@octanttech/plugin-runtime-sdk`，不要再用 `github:...#tag` 或旧 scope。
- **定义插件** → 先读 manifest 字段表，再按 v2（`kind` + `.proplugin/.fastplugin`）或 v4（`capabilities` + 统一 `.plugin`）选 schema；新上架只走 v4。
- **依赖/计费** → 一个入口 `resolveDependencyGraph`，产物是「拓扑安装顺序 + lock + 订单拆分」，SDK 只算不扣。
- **参数密文** → 两条链路别混：SM2 只管「传上来」，SM4-GCM 信封只管「存下去」，AAD 决定密文能否被挪用到别的插件/参数。
- **示例工程** → `examples/` 下两份 `plugin.json` 仍是 `schemaVersion: 2`，演示的是 v2 能力，不代表 v4 契约。
- **构建/发布** → `main` / `types` / `exports` 指向 `dist`，发布前必须 `bun run build`；`publish.yml` 目前不构建也不解决缺 lockfile 的问题。
- **测试** → 四个 `src/*.test.ts` 覆盖 manifest v2/v4、依赖解析、SM2/KEK、SM4-GCM 向量；构建产物、发布 workflow、示例一致性没有测试保护。
- **缺陷与历史 Bug** → 改动前先扫 [当前已知缺陷](quality/defects.md)，怀疑回归时查 [历史 Bug 修复记录](quality/bug-history.md) 的提交哈希与相关测试。
