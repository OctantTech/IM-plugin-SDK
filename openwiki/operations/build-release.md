---
type: operations-guide
title: 构建、类型检查与发布
description: 当前发布链路是「先 bun build 出单文件 ESM dist/index.js（external semver/sm-crypto/zod）+ tsc -p tsconfig.build.json 只出 .d.ts」，再由 publish.yml 在 v* tag 上校验 tag 与 package.json 版本一致后 npm publish 到 GitHub Packages；本文逐步核对 workflow 的步骤顺序、权限与 registry，并指出「发布前从未执行构建导致 dist 缺失」这一阻断性风险。
tags: [build, release, typescript, distribution, ci, versioning, github-packages]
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
  - id: openwiki-source-5b54a58d1b51cd490b0e7162
    resource: repo://package.json
  - id: openwiki-source-23775c3de52f3ab95a13cb8b
    resource: repo://README.md
  - id: openwiki-source-f85f098659802a1426928b04
    resource: repo://scripts/generate-keys.ts
  - id: openwiki-source-eca1ad01332e235288c1dbb7
    resource: repo://src/crypto.test.ts
  - id: openwiki-source-d1fbef09192ffbab6eff0bc2
    resource: repo://src/index.ts
  - id: openwiki-source-ee3512420182c721e479a06d
    resource: repo://src/manifest.ts
  - id: openwiki-source-493ba14a90823e29eec8dfdf
    resource: repo://tsconfig.build.json
  - id: openwiki-source-98d5ddb014a0fd4d678f6f2a
    resource: repo://tsconfig.json
  - id: openwiki-source-fbadcd8591b65031efaaedce
    resource: repo://vitest.config.ts
generated: { by: "openwiki/0.5.2", at: "2026-11-18T07:40:41.930Z" }
---

# 构建、类型检查与发布

## 一句话结论

这个包**有构建产物**：`dist/index.js`（ESM 单文件）+ `dist/*.d.ts`，`package.json` 的 `main` / `types` / `exports` 全部指向 `dist`，`files` 白名单也只含 `dist`、`examples`、`README.md`。发布由 `.github/workflows/publish.yml` 承担：`push` 到 `v*` tag 时安装依赖、跑 `check-types` 与 `test`、校验 `tag` 与 `package.json` 的 `version` 一致，最后 `npm publish` 到 GitHub Packages（`npm.pkg.github.com`）。**但该 workflow 从头到尾没有执行 `bun run build`**，而 `dist` 又被 `.gitignore` 排除，于是发布出来的 tarball 里没有 `dist` —— 这是本页最需要关注的事实。

`repo://package.json#L1-L44` `repo://.github/workflows/publish.yml#L1-L30` `repo://.gitignore#L1-L3`

## 产物契约：dist 里有什么

| 字段 | 值 | 含义 |
| --- | --- | --- |
| `name` | `@octanttech/plugin-runtime-sdk` | scoped 包名，与仓库名 `IM-plugin-SDK` 不同 |
| `version` | `1.0.0` | 发布版本，被 publish.yml 与 tag 名比对 |
| `private` | `false` | 元数据未阻止发布 |
| `type` | `module` | 纯 ESM |
| `main` | `./dist/index.js` | 运行时入口是**打包产物**，不是源码 |
| `types` | `./dist/index.d.ts` | 声明入口也是产物 |
| `exports` | `{ ".": { types, import } }` | 只有根导出，无子路径导出，也没有导出 `./package.json` |
| `files` | `dist`, `examples`, `README.md` | 白名单式打包；`src/`、`scripts/`、测试与 tsconfig 都不发 |
| `publishConfig.registry` | `https://npm.pkg.github.com` | 发布目标是 GitHub Packages 私有 registry |
| `repository` | `https://github.com/OctantTech/IM-plugin-SDK.git` | GitHub Packages 的归属依赖它 |

`repo://package.json#L1-L44`

因为入口指向 `dist`，仓库里被 `.gitignore` 掉的 `dist` 就是**唯一的分发形态**：源码不再随包发布，消费方拿到的是普通 JS + `.d.ts`，不再需要直接加载 TypeScript。`repo://.gitignore#L1-L3`

## 构建：两个阶段、两个工具

`build` 脚本是一条 `&&` 链，失败即中断：

```bash
bun build src/index.ts --target=node --format=esm --outfile dist/index.js \
  --external semver --external sm-crypto --external zod \
  && tsc -p tsconfig.build.json
```

`repo://package.json#L15`

1. **`bun build` 产运行时**：以 `src/index.ts` 为唯一入口（它只有 4 行 `export *`，覆盖 crypto / dependencies / manifest / sm4），把四个模块打成**单个** `dist/index.js`，`--target=node`、`--format=esm`。`node:crypto` 等内建模块不打包；`semver`、`sm-crypto`、`zod` 被显式声明为 external，因此在产物里保留为裸 `import`，由 `dependencies` 在安装时提供 —— 这意味着这三个包**必须**继续留在 `dependencies` 里，误移到 `devDependencies` 会让消费方 `ERR_MODULE_NOT_FOUND`。`repo://package.json#L15-L24` `repo://src/index.ts#L1-L4`
2. **`tsc -p tsconfig.build.json` 只产声明**：`extends ./tsconfig.json`，把 `noEmit` 翻成 `false`、开 `declaration` + `emitDeclarationOnly`、`outDir: dist`，`include` 为 `./src/**/*.ts` 并 `exclude` 掉 `./src/**/*.test.ts`。所以 `dist` 里最终是 `index.js` + `index.d.ts` + 各模块的 `crypto.d.ts` / `dependencies.d.ts` / `manifest.d.ts` / `sm4.d.ts`：运行时只有一个文件，类型面仍按模块分层（`index.d.ts` 的 `export * from './crypto'` 能在 dist 内解析）。`repo://tsconfig.build.json#L1-L11` `repo://tsconfig.json#L1-L13`

构建的两个结构性缺口（不是当下报错，但会影响产物正确性）：

- **不清理 `dist`**。脚本里没有 `rm -rf dist`，`tsconfig.build.json` 也没有 `clean`：删除或重命名 `src/` 下的模块后，旧的 `dist/<old>.d.ts` 会留在原处，并因为 `files: ["dist"]` 一起被打进包。发布前应先清空 `dist`（或把清理塞进 `build`）。
- **bundle 与声明是两条独立链路**。`bun build` 只做打包，不做类型检查，也不校验声明是否与导出一致；两段靠 `&&` 串联，唯一的中间保证是 `tsc` 对 `src` 的检查。
- 手写的环境声明 `src/sm-crypto.d.ts`（为无类型的 CJS 包 `sm-crypto` 提供 `declare module`）在编译期被 `include: ["./src/**/*.ts"]` 命中，是 `check-types` 与声明生成能解析该依赖的前提。`repo://src/sm-crypto.d.ts#L1-L20` `repo://tsconfig.build.json#L9-L10`

## 脚本清单与各自的边界

`scripts` 共四个（`package.json` 是唯一权威）：`build`、`check-types`、`test`、`keys`。

| 目的 | 命令 | 实际执行 | 覆盖范围 |
| --- | --- | --- | --- |
| 出产物 | `bun run build` | `bun build … --outfile dist/index.js` + `tsc -p tsconfig.build.json` | `src/index.ts` 及其传递依赖；声明排除 `*.test.ts` |
| 类型检查 | `bun run check-types` | `tsc --noEmit` | `include` 仅 `./src/**/*.ts` 与 `./vitest.config.ts` |
| 单元测试 | `bun run test` | `vitest run` | `include: ['src/**/*.test.ts']`，`environment: 'node'` |
| 生成部署密钥 | `bun run keys` | `bun scripts/generate-keys.ts` | 向 stdout 打印 SM2 密钥对与 KEK（运维动作） |

`repo://package.json#L14-L19` `repo://tsconfig.json#L10-L12` `repo://vitest.config.ts#L3-L8` `repo://scripts/generate-keys.ts#L1-L24`

需要特别注意的边界：

- **`examples/` 与 `scripts/` 都不在 `check-types` 范围内**：`tsconfig.json` 的 `include` 不含它们，而 `examples/` 下也没有自己的 `tsconfig.json`，所以示例 manifest 与生成密钥脚本只能靠运行时校验或人工对照。`repo://tsconfig.json#L11` `repo://src/manifest.ts#L244-L262`
- **`keys` 脚本会打印真实密钥**：`PLUGIN_SM2_PRIVATE_KEY` 与 `PLUGIN_PARAM_KEK` 是服务端机密，文档、issue、PR 里**一律不得回显任何实际输出值**；需要演示时只写字段名。脚本本身不属于发布面（`files` 不含 `scripts`），只在源码仓库内以 `bun run keys` 运行，并通过相对路径 `import '../src/crypto'` 复用源码而非 `dist`。`repo://scripts/generate-keys.ts#L1-L24` `repo://package.json#L36-L40`
- **没有 lint、格式检查或覆盖率门槛**：自动化质量门只有 `check-types` 与 `test`，而它们在 `publish.yml` 里是被执行的前置步骤（见下节），不再依赖人工纪律。`repo://package.json#L14-L19` `repo://.github/workflows/publish.yml#L15-L17`

## 发布链路：publish.yml 逐步骤核对

```mermaid
flowchart TD
  A["push tag v*"] --> B["checkout v4"]
  B --> C["setup-bun 1.4.0"]
  C --> D["bun install --frozen-lockfile"]
  D --> E["bun run check-types"]
  E --> F["bun run test"]
  F --> G["setup-node 22 且 registry-url 指向 npm.pkg.github.com"]
  G --> H["校验 GITHUB_REF_NAME 去掉 v 等于 package.json version"]
  H -->|不一致| X["exit 1 拒绝发布"]
  H -->|一致| I["npm publish 且 NODE_AUTH_TOKEN 使用 GITHUB_TOKEN"]
  I --> J["GitHub Packages 上出现新版本"]
  D -->|仓库无 lockfile| Y["安装步骤失败"]
  J --> K["产物中无 dist 因为未执行 bun run build"]
```

图：workflow 的步骤顺序（左列成功路径）与两条已在仓库内容中定位的失败路径。

| 环节 | 现状 | 证据 |
| --- | --- | --- |
| 触发 | 仅 `push` 到 `v*` tag；没有 `workflow_dispatch`、没有分支触发 | `repo://.github/workflows/publish.yml#L2-L4` |
| 权限 | `contents: read` + `packages: write` —— 足以推包，不足以改代码 | `repo://.github/workflows/publish.yml#L5-L7` |
| 安装 | `bun install --frozen-lockfile`，Bun 固定 1.4.0 | `repo://.github/workflows/publish.yml#L12-L15` |
| 质量门 | `bun run check-types` 紧接 `bun run test`，任一失败即在上传前终止 | `repo://.github/workflows/publish.yml#L16-L17` |
| registry 配置 | `actions/setup-node` 的 `registry-url: https://npm.pkg.github.com`（写入工作区 `.npmrc`）与 `package.json` 的 `publishConfig.registry` 指向同一地址 | `repo://.github/workflows/publish.yml#L18-L21` `repo://package.json#L41-L43` |
| 版本校验 | `tag="${GITHUB_REF_NAME#v}"`、`pkg=$(node -p "require('./package.json').version")`，不相等 `exit 1`；**位置在 `npm publish` 之前** | `repo://.github/workflows/publish.yml#L22-L27` |
| 发布 | `npm publish`，`NODE_AUTH_TOKEN` 取 `secrets.GITHUB_TOKEN` | `repo://.github/workflows/publish.yml#L28-L30` |
| **缺失环节** | 没有 `bun run build`、没有 `npm pack --dry-run`、没有 `test -f dist/index.js`、没有 `--provenance`、没有校验 tag 是否落在 `main` 上 | `repo://.github/workflows/publish.yml#L11-L30` |

registry 这一项是「双保险」：即使 `setup-node` 没写 `registry-url`，`publishConfig.registry` 也会把 `npm publish` 指向 GitHub Packages；反过来 `NODE_AUTH_TOKEN` 用的是仓库自带的 `GITHUB_TOKEN`，因此不需要额外的 `NPM_TOKEN` secret，但前提是 `permissions: packages: write` 不被人删掉。

## 风险一（阻断级）：发布前未构建，dist 缺失

把三条事实放在一起就能看出问题：

1. `publish.yml` 的步骤序列里**没有** `bun run build`；
2. `package.json` 没有 `prepublishOnly` / `prepack` / `prepare` 之类的生命周期钩子，因此 `npm publish` 本身也不会触发构建；
3. `dist` 被 `.gitignore` 排除，`actions/checkout` 得到的工作区里**不存在** `dist`。

`repo://.github/workflows/publish.yml#L11-L30` `repo://package.json#L14-L19` `repo://.gitignore#L2-L2`

后果链条很直接：`files` 白名单里的 `dist` 指向一个不存在的目录，而 npm 打包对白名单中**缺失的条目是静默跳过**、不会报错，所以 tarball 只会包含 `examples/` 与 `README.md`（外加始终包含的 `package.json`）；而 `main`、`types`、`exports` 全都指向 `dist/index.js` / `dist/index.d.ts`。于是发布成功的包在安装后第一次 `import '@octanttech/plugin-runtime-sdk'` 就会解析失败（`ERR_MODULE_NOT_FOUND` / 找不到声明文件），并且**版本号已经消耗掉**（GitHub Packages 上同一版本不能直接覆盖重发，只能升版本或删版本重发）。`repo://package.json#L5-L13` `repo://package.json#L36-L40`

这类「发布产物缺失」属于本页与缺陷清单的交叉项，修复与回归跟踪见 [已知缺陷](/openwiki/quality/defects.md)。最小修复方案（建议顺序）：

```yaml
# 在 check-types 之前插入，让构建失败也拦得住发布
- run: bun run build
- run: test -f dist/index.js && test -f dist/index.d.ts
# 并在发布前确认白名单真的进了 tarball
- run: npm pack --dry-run
```

更彻底的做法是把 `build` 挂成 `prepublishOnly`，让本地 `npm publish` 与 CI 走同一条路；但要注意 `prepublishOnly` 只对 `npm publish` 生效，`bun publish` 不走它，因此 CI 里显式的一步仍然必要。

## 风险二：workflow 要求 lockfile，但仓库没有提交 lockfile

`publish.yml` 用的是 `bun install --frozen-lockfile`，该模式要求仓库里存在**已提交**的 lockfile（`bun.lock` / `bun.lockb`）。当前仓库树里没有 `bun.lock`、`bun.lockb`，也没有 `package-lock.json`，因此安装步骤是该 job 最可能的第一个失败点 —— 而它发生在 `check-types` / `test` 之前，表现为「tag 推上去了、workflow 红了、包没发出来」。`repo://.github/workflows/publish.yml#L15`

即使绕过这一条（例如改成 `bun install`），可复现性也不会自动变好：三个运行时依赖都是 caret 范围（`semver ^7.7.2`、`sm-crypto ^0.3.13`、`zod ^4.1.12`），没有 lockfile 时同一次发布在不同时间安装会解析到不同次版本，`dist` 的字节内容因此不可复现。`repo://package.json#L20-L24`

两种收敛方式，二选一：把 lockfile 提交进仓库（并在 CI 里保持 `--frozen-lockfile`），或者明确放弃可复现构建、把 `--frozen-lockfile` 去掉以免 CI 假失败。当前状态是两者都没做。

## 版本不变式：现在由 CI 自动强制

旧结论「tag 与版本一致性只能靠手工 git 命令校验」**已经不成立**。`publish.yml` 的「校验 tag 与版本一致」步骤在 `npm publish` 之前执行，逻辑是：

```bash
tag="${GITHUB_REF_NAME#v}"                          # v1.2.3 -> 1.2.3
pkg=$(node -p "require('./package.json').version")  # 读被 tag 提交里的 package.json
[ "$tag" = "$pkg" ] || { echo "tag 与 package.json 版本不一致，拒绝发布" >&2; exit 1; }
```

`repo://.github/workflows/publish.yml#L22-L27`

因此**「打了 tag 但忘记改 `version`」这条漂移已经被自动化堵死**：不一致就直接失败，不会产出错版包。剩下的缺口是：

| 仍未校验 | 后果 | 可补的手段 |
| --- | --- | --- |
| tag 是否指向 `main` 上的提交 | 可以在任意历史/旁支提交上打 tag 并成功发布 | 在 workflow 里 `git merge-base --is-ancestor $GITHUB_SHA origin/main` |
| `version` 是否相对上一版递增（semver 规则） | 可以发 `1.0.0` → `1.0.0`（会被 registry 拒）或回退版本号 | `git describe --tags --abbrev=0` + `semver` 比对 |
| tag 是轻量还是附注、是否带发布说明 | 无发布说明可查，解释只能落在 commit message | 用 `git tag -a` 并让 workflow 生成 release notes |
| 版本号是否被 `bun.lock` 之外的字段（如 `package.json` 描述）同步 | 描述类文案可以与实际能力脱节 | 人工 review |

人工复核（在本地或排障时仍需）：

```bash
git tag -l                        # 现存 tag 列表
git rev-list -n 1 v1.0.0          # tag 指向的提交
git show v1.0.0:package.json | grep '"version"'   # 该 tag 下的实际版本号
```

注意这些命令只是**事后核对**：只要 `publish.yml` 跑通，`tag`/`version` 的一致性在发布前就已成立；真正需要人工确认的是「这个 tag 是否指向你想发布的那个提交」。

## 测试只验证源码，不验证产物

`vitest` 的 `include` 只有 `src/**/*.test.ts`，用例全部通过相对路径导入源码（`./crypto`、`./dependencies`、`./manifest`、`./sm4`），没有任何用例加载 `dist/index.js` 或消费 `dist/index.d.ts`。所以：

- `bun build` 参数写错（漏掉某个 `--external`、入口改错、`--format` 改成 cjs）时，`check-types` 与 `test` 依然全绿；
- `.d.ts` 与运行时不匹配（例如导出了新符号但声明没跟上）也没有自动检测；
- `files` 白名单是否真的包含产物，只能在 `npm pack --dry-run` 或安装侧发现。

`repo://vitest.config.ts#L3-L8` `repo://package.json#L15-L17` `repo://src/index.ts#L1-L4`

一个低成本补强：加一条「构建后冒烟」测试或 CI 步骤，`import('../dist/index.js')` 并断言核心导出存在（例如 `validatePluginManifest`、`resolveDependencyGraph`、`ParamSecretBox`），顺带验证三个 external 依赖在 Node 下能正确解析。

## 消费方如何安装

README 给出的方式是按 scope 从 GitHub Packages 安装，而不是按 git tag 装源码：

```bash
# ~/.npmrc
# @octanttech:registry=https://npm.pkg.github.com
# //npm.pkg.github.com/:_authToken=<GITHUB_TOKEN>
bun add @octanttech/plugin-runtime-sdk@^1.0.0
```

`repo://README.md#L5-L12`

两个运维含义：

- **scope 映射必须显式配置**。包以 `@octanttech/` 为前缀发布到 `npm.pkg.github.com`，而公共 npm 上没有这个 scope：不写 `@octanttech:registry=...` 时安装会打到默认 registry 并得到 404，而不是提示「包是私有的」。registry 是私有的，`GITHUB_TOKEN` 需要能读该组织的包。`repo://README.md#L7-L12` `repo://package.json#L41-L43`
- **`keys` 脚本拿不到**。`scripts/` 不在 `files` 白名单内，安装方只能看到 `dist`、`examples`、`README.md`；生成服务端密钥必须回到源码仓库执行 `bun run keys`（且绝不要在共享终端或日志里回显输出）。`repo://package.json#L36-L40` `repo://scripts/generate-keys.ts#L1-L24`

## 仓库内第二个 workflow：只维护文档

除 `publish.yml` 外，`.github/workflows/openwiki-update.yml` 是另一条自动化流程，职责**仅限**刷新 `openwiki/` 文档：`workflow_dispatch` 与每日 `0 8 * * *` 触发，`fetch-depth: 0` 取全量历史，`continue-on-error` 运行 `openwiki code --update --print`，删除临时态 `openwiki/.run.json`，再用 `create-pull-request` 在固定分支 `openwiki/update` 开 PR（`add-paths` 只含 `openwiki`、`AGENTS.md`、`CLAUDE.md` 与该 workflow 文件本身），OpenWiki 失败时末步 `exit 1` 但 PR 仍保留。它不构建、不测试、不打 tag、也不碰 `package.json`，因此**不会**顺手改版本号，也不与发布链路耦合。`repo://.github/workflows/openwiki-update.yml#L1-L79`

## 相关页面

- 模块职责、`src/index.ts` 与 dist 的对应关系：[仓库总览与模块地图](/openwiki/architecture/overview.md)
- `dist/*.d.ts` 暴露了哪些符号（发布契约的真实内容）：[类型导出面与公共 API](/openwiki/architecture/public-api-surface.md)
- 发布产物缺失、发布链路缺口的缺陷登记：[已知缺陷](/openwiki/quality/defects.md)
- `check-types` 与 `test` 覆盖了什么、哪些路径无测试：[测试策略](/openwiki/testing/test-strategy.md)
- 首次安装与最小可用示例：[快速开始](/openwiki/quickstart.md)
