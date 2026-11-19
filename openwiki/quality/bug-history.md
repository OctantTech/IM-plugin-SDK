---
type: 参考
title: 历史 Bug 修复记录
description: 只追加的缺陷修复台账：1 条有提交与代码双重证据的已修复记录（BUG-006 包名 re-scope 与发布链路）＋5 条缺提交证据的待确认候选（BUG-001 ~ BUG-005），并说明本仓 git 历史被 filter-repo 裁剪、git log -S 无法追溯中间版本的原因、检索方法与本轮核对发现的漂移。
tags: [bug-history, defect-tracking, git-history, release, param-crypto, quality]
verified:
  - by: openwiki/0.5.2
    at: 2026-11-18T07:40:41.930Z
sources:
  - id: openwiki-source-f2608d0d515da097485b6ec5
    resource: repo://.github/workflows/publish.yml
  - id: openwiki-source-ea70eb6c045047448e446296
    resource: repo://.gitignore
  - id: openwiki-source-5b54a58d1b51cd490b0e7162
    resource: repo://package.json
  - id: openwiki-source-23775c3de52f3ab95a13cb8b
    resource: repo://README.md
  - id: openwiki-source-eca1ad01332e235288c1dbb7
    resource: repo://src/crypto.test.ts
  - id: openwiki-source-e6509e1fe62e435df9208376
    resource: repo://src/crypto.ts
  - id: openwiki-source-baab5e3b3eb4afb62964097b
    resource: repo://src/dependencies.ts
  - id: openwiki-source-d1fbef09192ffbab6eff0bc2
    resource: repo://src/index.ts
  - id: openwiki-source-5e670a50335f45092917c66c
    resource: repo://src/sm4.test.ts
  - id: openwiki-source-64ec8f980237b1cde002988e
    resource: repo://src/sm4.ts
  - id: openwiki-source-493ba14a90823e29eec8dfdf
    resource: repo://tsconfig.build.json
generated: { by: "openwiki/0.5.2", at: "2026-11-18T07:40:41.930Z" }
---

# 历史 Bug 修复记录

## 摘要

| 项 | 值 |
| --- | --- |
| 已确认的修复记录 | **1 条**（`BUG-006`，提交 `3a06486f75ca0d930c9f0d7e13bd06c009e322d4`） |
| 待确认候选（形态像修复、无提交证据） | 5 条（`BUG-001` ~ `BUG-005`） |
| P0 / P1（已确认条目内） | **0 条 / 1 条**（`BUG-006` 为 P1：发布链路被完全阻断） |
| 候选条目里的严重级别分布 | P1 2 条（`BUG-001` `BUG-004`）、P2 2 条（`BUG-002` `BUG-003`）、P3 1 条（`BUG-005`） |
| 可检索的历史范围 | 主 `3a06486f…`（`main`、`origin/main` 一致）；tag `v1.0.0` 仍指向改名前的 `38afc607…`；`pr-60` / `pr-64` / `pr-68` 三条遗留分支折叠为同一个 `3d5c6a49…` |
| 最近核对时间 | 本轮（基准 HEAD = `3a06486f`；上一轮记录于 2026-11-12，基准为 `38afc607`） |

**一句话结论**：本轮终于有一条**能用提交与代码同时证明**的修复——`build(release)` 提交 `3a06486f` 把包从 `@intematrix-background/plugin-sdk` 改为 `@octanttech/plugin-runtime-sdk`、把 `main`/`types`/`exports` 指向 `dist` 产物，并新增只在 `v*` tag 上运行、且强制 `tag == version` 才发布的 `.github/workflows/publish.yml`。除这一条，其余仍是 5 条“代码形态像某次修复的结果、但没有提交能证明”的候选，全部标 `待确认`。仓库历史依旧被 `git filter-repo` 裁剪成快照（`commit-map` 1877 条 `old → new`、绝大多数分支映射为全零），因此 `git log -S<symbol>` 仍搜不到任何中间版本；本页不虚构修复记录。

## 证据盘点：可读的历史锚点

本轮核对同样没有 `git log` 输出可用，结论来自仓库根目录下的 git 元数据文本文件（`.git/` 现已被 `.openwikiignore` 排除在文档读取范围之外，这些文件不作为 `repo://` 证据链接引用；代码侧结论一律走 `repo://` 行号）。

| git 元数据 | 读到的内容 | 对“修复历史”的含义 |
| --- | --- | --- |
| `.git/COMMIT_EDITMSG` | `build(release): 插件运行时 SDK 私有发布为 @octanttech/plugin-runtime-sdk`，正文写明改名原因、dist 产物与新增 publish workflow | 当前 HEAD 是**发布链路提交**，不是 `fix:` 类提交；但它修复的是一处发布阻断，已作为 `BUG-006` 登记 |
| `.git/refs/heads/main`、`.git/refs/remotes/origin/main` | 都是 `3a06486f75ca0d930c9f0d7e13bd06c009e322d4` | 本地与远端同一个提交，没有“本地领先的修复提交” |
| `.git/FETCH_HEAD` | `3a06486f…` ← `branch 'main' of https://github.com/OctantTech/IM-plugin-SDK` | 该提交确实来自上游 `main`，不是本地私有提交 |
| `.git/refs/tags/v1.0.0` | `38afc607ca4ae6baad790e7f9e021103fd7a2406` | tag 仍停在**改名之前**的快照，与 `main` 是两个不同的提交对象（见“本轮核对发现的漂移”） |
| `.git/packed-refs` | `pr-60` / `pr-64` / `pr-68` 全部指向 `3d5c6a495b3a97ac75cddb61adc111d5e984f8e8` | 存在第三个提交对象，但没有任何可读说明，不能当作修复证据 |
| `.git/info/refs`、`.git/ORIG_HEAD` | `main` = `135773c8a082191512464e0bf5e83e940b9b6df0` | 打包成 pack 时的旧 `main` 快照，说明 `3a06486f` 是其后新造的提交 |
| `.git/filter-repo/commit-map` | 1877 行 `old → new`，大量 `new` 为全零 | 上游历史被 `git filter-repo` 重写过，被删掉的提交一律映射为 `0000…` |
| `.git/filter-repo/ref-map` | 32 条分支映射：`feat/*` 与 `pr-22`~`pr-47` 全部映射为 `0000…`；`main` 映射为 `135773c8`；`pr-60/64/68` 折叠为同一个 `3d5c6a49…` | 分支层面的历史被删除或压平，这些提交的说明不再可达 |
| `.git/logs/` | 本轮不可读（路径被 `.openwikiignore` 排除），无法复核 reflog | 无法追溯被 reset / rebase / 删除掉的修复提交 |
| `.git/objects/pack/*.pack` | 单一 pack，38 263 字节（索引推算约 129 个对象） | 对象库容量不足以容纳 `commit-map` 里的 1877 条提交，旧提交对象已不在本地 |

```mermaid
graph LR
  TAG["tag v1.0.0"] --> C1["38afc607 改名前的快照"]
  MAIN["main 与 origin/main"] --> C2["3a06486f build(release) 改名与发布工作流"]
  PRS["pr-60 pr-64 pr-68"] --> C3["3d5c6a49 无提交说明的折叠提交"]
```

图：本轮可读的三类 ref 各自指向的提交对象；tag 与 `main` 不是同一个提交，`pr-*` 分支的提交没有可读说明，因此三者都不能拼出一条完整的历史链。

由此得到的结论（都可复核）：

1. **修复历史仍被裁剪掉了**：`commit-map` 证明上游曾有 1877 条提交被重写，本地对象库只剩一个 38 KB 的 pack；`ref-map` 显示绝大多数分支被映射为 `0…0`。`git log -S<symbol>` 在本仓库里搜不到“引入 / 回退 / 再修复”的中间版本。
2. **本轮多了一条可证实的修复**：`.git/COMMIT_EDITMSG` 的提交正文 + `package.json` 的现名/入口 + `publish.yml` 的步骤序列三者互相印证了同一次改动，因此 `BUG-006` 从“候选”升级为“已修复”，并保留提交哈希 `3a06486f`。
3. **`3d5c6a49…` 依旧不是可用证据**：它是三条遗留分支指向的同一个提交，既没有说明也没有可读差异；把它写成“某次修复”就是虚构。
4. **`38afc607…` 变为“历史快照”**：它现在是 tag `v1.0.0` 的指向，而不再是 `main`；上一轮把它当作唯一基线锚点，本轮必须改写为“tag 锚点”，两者内容不同（见漂移一节）。

## 检索方法与本次核对结果

在**有完整历史的克隆**里（`.github/workflows/openwiki-update.yml` 用 `fetch-depth: 0` 正是为此，见 [构建、类型检查与发布](/openwiki/operations/build-release.md)），应按下面的顺序检索；本次核对的结果一并列出。

| 目的 | 命令 | 本次结果 |
| --- | --- | --- |
| 列出提交与分支/tag 标记 | `git log --oneline --decorate` | 本轮无法执行；从 refs 能证明至少两个不同提交对象存在：`3a06486f`（HEAD、`main`、`origin/main`）与 `38afc607`（tag `v1.0.0`），中间是否还有提交不可知 |
| 按关键字找修复类提交 | `git log --oneline --all --grep='fix' --grep='hotfix' --grep='修复' -i` | 唯一可读的 HEAD 提交说明是 `build(release): …`，不含 `fix` / `hotfix` / `修复` 字样 |
| 按符号追溯引入/修改点 | `git log -S<symbol> --oneline -- src/crypto.ts`（`<symbol>` 取 `entitlementId`、`StoredSecretEnvelope`、`sm4GcmDecrypt`、`resolveDependencyGraph` 等） | 无中间版本可追溯：命中集为空或仅基线快照 |
| 单文件历史 | `git log --follow --oneline -- src/crypto.ts` | 不可用（历史被裁剪） |
| 找被删除后又加回的行 | `git log -S'installId' --oneline` | 无结果；`installId` 在当前代码里只剩注释与用例标题的残留说法（见 `BUG-001`） |
| 看发布链路何时引入 | `git log --oneline -- .github/workflows/publish.yml` | 不可用；但 HEAD 提交说明与 `publish.yml` 的存在共同指向同一次 `build(release)` 改动 |
| 追 reflog | `git reflog` | 不可用：`.git/logs/` 被 `.openwikiignore` 排除，本轮无法读取 |

命令本身是通用的，本页只记录“本次核对结论”。任何一条后续如果出现匹配结果，按下面的登记规则**追加**条目，不要改写已有条目。

## 已修复条目

| ID | 严重级别 | 现象 | 影响范围 | 证据 | 状态 | 建议动作 |
| --- | --- | --- | --- | --- | --- | --- |
| BUG-006 | P1（发布链路被完全阻断，包根本发不出去；不损坏已发布数据，也不影响正在使用 1.0.0 的调用方） | 包名是 `@intematrix-background/plugin-sdk` 时无法发布到 GitHub Packages —— 该 registry 只接受与仓库归属同名的 `@octanttech` scope，而 `plugin-sdk` 这个名称又已被对外 OpenAPI 聚合包占用；同时仓库没有可发布的产物形态与发布流水线 | 整个 npm 分发面（消费方 `bun add` / `npm i` 拿不到包）；`name` / `main` / `types` / `exports` / `files` / `publishConfig` 这批发布元数据；此后所有 tag 发布流程 | `repo://package.json#L2-L13` `repo://package.json#L36-L43` `repo://.github/workflows/publish.yml#L1-L30` `repo://README.md#L5-L12` | fixed（提交 `3a06486f75ca0d930c9f0d7e13bd06c009e322d4`，提交类型 `build(release)` 而非 `fix`） | 保留 `tag == version` 门禁；另外补 `bun run build` 与产物断言（见下文“回归风险与相关测试”） |

### 四段细节

1. **问题现象**：消费方按文档 `bun add @octanttech/plugin-runtime-sdk@^1.0.0` 时，registry 上不存在可安装的包 —— 旧包名不在 `@octanttech` scope 下，GitHub Packages 拒绝发布；即使强行发布，`main` / `types` / `exports` 也须指向构建产物，而仓库里没有任何产物生成与上传的自动化。影响是“包无法分发”，而不是运行时错误。
2. **根因**：发布目标 registry 的 scope 约束与仓库归属绑死（`publishConfig.registry` = `https://npm.pkg.github.com`，而包名的作用域必须是仓库所有者 `@octanttech`），旧名 `@intematrix-background/plugin-sdk` 既不匹配 scope、又与其他产品线已占用的名称冲突。证据链：`repo://package.json#L41-L43`（registry）、`repo://package.json#L2-L2`（现名即修复后的形态）。
3. **修复方式**（一个提交 `3a06486f`，三块改动）：
   - **改名与发布元数据**：`name` 改为 `@octanttech/plugin-runtime-sdk`、`private: false`、`publishConfig.registry` 指向 GitHub Packages、`repository` 指向上游仓。`repo://package.json#L1-L4` `repo://package.json#L32-L43`
   - **补可发布产物**：`main` / `types` / `exports` 全部指向 `dist/index.js` 与 `dist/index.d.ts`，`files` 白名单收窄为 `dist` / `examples` / `README.md`；`build` 脚本用 `bun build … --external semver --external sm-crypto --external zod` 出单文件 ESM，再用 `tsc -p tsconfig.build.json` 只产 `.d.ts`。`repo://package.json#L5-L19` `repo://package.json#L36-L40` `repo://tsconfig.build.json#L1-L11` `repo://src/index.ts#L1-L4`
   - **新增发布门禁**：`publish.yml` 只在 `push` 到 `v*` tag 时触发，顺序是 `bun install --frozen-lockfile` → `bun run check-types` → `bun run test` → 校验 `GITHUB_REF_NAME` 去掉 `v` 后等于 `package.json` 的 `version`（不等则 `exit 1`）→ `npm publish`（`NODE_AUTH_TOKEN` 用 `GITHUB_TOKEN`，依赖 `packages: write` 权限）。`repo://.github/workflows/publish.yml#L1-L30`
   - **旧数据/旧消费方怎么办**：包名变更属于对外契约破坏，但 SDK 尚未被外部生产使用（`examples/` 与 README 同步改写为新名），因此没有迁移步骤；宿主侧已存的密文与存储格式未受影响（本次改动不触碰 `src/crypto.ts` / `src/sm4.ts` 的 AAD 与信封格式）。
4. **回归风险与相关测试**：
   - **现有护栏**：`publish.yml` 把 `check-types` 与 `test` 放在发布之前，所以类型错误与用例失败会阻断发布（`repo://.github/workflows/publish.yml#L15-L17`）。`test` 覆盖 `src/**/*.test.ts` 共 4 个文件 24 个 `it`（crypto 5、dependencies 7、manifest 8、sm4 4），`check-types` 的 `include` 只有 `./src/**/*.ts` 与 `vitest.config.ts`（`repo://tsconfig.json#L11-L12` `repo://vitest.config.ts#L3-L7`）。
   - **静默回归点一：产物没进包**。`publish.yml` 全程没有 `bun run build`，`package.json` 也没有 `prepublishOnly` / `prepack`，而 `dist` 被 `.gitignore` 排除 —— 于是 tag 检查通过、`npm publish` 成功，tarball 里却可能没有 `dist`，首屏 `import` 直接 `ERR_MODULE_NOT_FOUND`（消费方视角与修复前一样“装不上”）。这只是 **部分修复**，已作为发布风险记录在 [构建、类型检查与发布](/openwiki/operations/build-release.md)。
   - **静默回归点二：external 依赖被移位**。产物把 `semver` / `sm-crypto` / `zod` 保留为裸 `import`，因此它们必须留在 `dependencies`；误移到 `devDependencies` 时测试仍全绿，只有消费方会挂（`repo://package.json#L15-L24`）。
   - **静默回归点三：`files` 白名单收窄**。`examples/` 是白名单成员，示例随包发布；下文 `BUG-005` 关联的示例漂移与文档引用问题会一起进入消费方视野（`repo://package.json#L36-L40`）。
   - **没有用例保护的部分**：没有任何用例加载 `dist/index.js` 或消费 `dist/*.d.ts`（`vitest` 只收 `src/**/*.test.ts`），产物正确性只能靠 `npm pack --dry-run` 或安装侧发现；`publish.yml` 也不校验 tag 是否落在 `main` 上，因此可以在任意提交上打 tag 发布。

## 本轮核对发现的漂移（与 defects 页对齐）

上一轮至今，仓库基线从 `38afc607` 前进到 `3a06486f`，但 [已知缺陷](/openwiki/quality/defects.md) 仍以旧快照取证（该页摘要为“已修复 0 条”）。本轮据此核出三处需要留痕的漂移，**均不构成新的已修复条目**：

1. **`DEF-001` 仍开放，但证据行号已失效**。缺陷页引用 `repo://package.json#L27` 证明描述里承诺“host API types”，而当前该行是 `typescript` 依赖（`repo://package.json#L25-L30`），描述已移到 `repo://package.json#L31` 并改写为“manifest 校验、crypto/sm4 密文协议、依赖声明与工具定义”。然而承诺本身没有消失，只是搬到了 README 第一段（`repo://README.md#L3-L3`），示例也依然在 `import` 不存在的符号：`repo://README.md#L14-L16` 的 `definePlugin` / `defineTool` 全仓零匹配，`repo://src/index.ts#L1-L4` 仍只有 4 行 `export *`。结论：`DEF-001` 的“发布面已改名”这一半被 `BUG-006` 覆盖，“缺符号 + 承诺宿主 API 类型”这一半仍未修复。
2. **tag 与 HEAD 内容不一致**（依据 git 元数据，见上文“证据盘点”，不作为 `repo://` 证据引用）。tag `v1.0.0` 指向 `38afc607`（改名前的快照），而 `main` 是 `3a06486f`；两者 `package.json` 的 `version` 都是 `1.0.0`，`publish.yml` 只比对 tag 名与版本号，因此从 tag 发布会“通过门禁但内容不是当前 HEAD”。这条风险属于发布纪律，详见 [构建、类型检查与发布](/openwiki/operations/build-release.md)。
3. **`BUG-005` 仍然是待确认候选**：`resolveDependencyGraph` 冲突分支末尾的两条 `continue;` 原样保留在 `repo://src/dependencies.ts#L170-L174`，与 `DEF-004` 是同一处；本轮没有新增证据，故不升级。

## 待确认候选条目

下表用 INSTRUCTIONS.md 的七列格式。**五条全部标 `待确认`**：它们之所以被列出来，是因为当前代码的形态明显是“某次修复之后的样子”（注释专门解释了为什么这样做、或有针对性的边界处理与测试），但仓库内没有任何提交能证明那次修复确实发生过、发生在什么时候、改了什么。

| ID | 严重级别 | 现象 | 影响范围 | 证据 | 状态 | 建议动作 |
| --- | --- | --- | --- | --- | --- | --- |
| BUG-001 | P1（若回归，插件升级后已存密文全部读不出，用户必须重填密钥） | 信封 AAD 里绑定的是**授权 id** `entitlementId` 而不是 `installId`；代码注释明确写着“不是 installId：同一授权的代码仓新版本可以继承同一份密文”。若曾用 `installId` 做 AAD，则插件每升一版安装实例 id 变化，旧密文解不开。**命名迁移未收尾**：模块头注释与用例标题仍写“AAD 绑定 install / plugin / key”，是改名残留 | `src/crypto.ts` 的 `SecretAadContext` / `aadFor`；宿主 `plugin_params` 里所有 secret 参数；宿主侧解密调用方 | `repo://src/crypto.ts#L166-L171` `repo://src/crypto.ts#L180-L184` `repo://src/crypto.ts#L9-L9` `repo://src/crypto.ts#L243-L269` `repo://src/crypto.test.ts#L72-L82` | 待确认 | 在完整历史里跑 `git log -S'installId' -- src/crypto.ts`；若找到替换提交，升级为正式记录并补“是否需要数据迁移”的结论；否则把两条注释改成 `entitlement`，并按“设计沿革”说明 |
| BUG-002 | P2（只影响读取路径的类型健壮性，回归表现为线上偶发解密失败且难定位） | 从数据库读回的信封，`cipher_*` 都是 text 列，读出来是 `string`，不能假定仍是 `PARAM_CIPHER_ALG` 字面量；为此专门引入 `StoredSecretEnvelope` 放宽 `cipherAlg` 为 `string`，并由 `decrypt()` 自己校验算法 | `src/crypto.ts` 的 `SecretEnvelopeRecord` / `StoredSecretEnvelope` / `ParamSecretBox.decrypt`；任何把库记录直接回传给 SDK 的宿主代码 | `repo://src/crypto.ts#L160-L164` `repo://src/crypto.ts#L244-L245` | 待确认 | 历史里查 `git log -S'StoredSecretEnvelope'`；若无提交，则把“类型必须放宽”的理由并入密文协议文档，作为现状约束而不是历史修复 |
| BUG-003 | P2（涉及解密失败时是否泄露原因，属安全边界；不影响正常路径） | 解密失败（tag 不匹配、结构损坏、KEK 不匹配、算法不符）一律返回 `null`，注释写明“调用方给统一错误，不泄露细节”；`gcmDecrypt` 的 tag 比较用逐字节累积异或，避免提前返回 | `src/sm4.ts` 的 `gcmDecrypt`；`src/crypto.ts` 的 `ParamSecretBox.decrypt`；宿主 API 层的错误映射 | `repo://src/sm4.ts#L221-L248` `repo://src/crypto.ts#L243-L269` `repo://src/crypto.test.ts#L84-L92` | 待确认 | 历史里查 `git log -S'=== tag'`、按 `diff` 变量名查 tag 比较的改动；若确认曾直接比较 tag 或直接抛错，登记为安全修复并说明回归测试位置 |
| BUG-004 | P1（SM4-GCM 是落库密文的唯一实现；回归会破坏全部 secret 参数的读写与跨端互操作） | 运行时（Bun/Node 的 OpenSSL）不带 `sm4-gcm`，因此自实现 SM4 分组 + GCM，并用国标向量与 NIST GCM 向量双向校验。这种“为什么自己实现”的注释通常对应一次“依赖原生算法失败”的排查 | `src/sm4.ts` 全模块；`src/crypto.ts` 的信封加解密；宿主侧互操作（见 [参数密文协议](/openwiki/concepts/param-cipher-protocol.md)） | `repo://src/sm4.ts#L1-L7` `repo://src/sm4.test.ts#L20-L27` `repo://src/sm4.test.ts#L30-L72` | 待确认 | 历史里查是否曾引入/移除 `node:crypto` 的 `sm4-gcm` 调用（`git log -S'sm4-gcm' -- src`）；有则登记为算法可用性修复，并把两组测试向量标为回归护栏 |
| BUG-005 | P3（死代码，无运行时行为差异；只是可读性与可疑改动痕迹） | `resolveDependencyGraph` 的分支里出现连续两条 `continue;`，第二条永远不可达，像是某次改动后留下的残骸 | `src/dependencies.ts` 的版本冲突分支；不影响 `version_conflict` 的判定结果 | `repo://src/dependencies.ts#L151-L175` | 待确认 | 历史里查该分支是否曾在此处做过“重新选版本后继续”的逻辑；清理死代码时记录为“非修复性清理”，与缺陷页 `DEF-004` 互相引用 |

### 每条缺什么证据

- **共同缺失**：一个能证明“修改前行为”的提交（及其父提交 diff）。本地历史被裁剪为快照后，这类证据已不可获得；只能依靠未来的完整克隆或上游仓库。
- `BUG-001` / `BUG-002` / `BUG-003`：缺“修改前”的代码形态。当前代码只给出了“修改后”的样子与书面理由（`BUG-001` 额外缺一次“installId → entitlementId”的改名提交，尽管注释残留已经证明改过）。
- `BUG-004`：缺“为什么不再用原生实现”的排查记录（失败报错、尝试过的算法名）。
- `BUG-005`：缺改动前的分支结构；也可能从来就是这样，属于编码疏忽而非修复残留。

## 登记规则

本页只追加，不删除、不重排。后续 update 若在完整历史里找到真实的修复提交，按下面的七列格式补一行到上表“已修复条目”，并把对应候选的 `状态` 从 `待确认` 改为 `fixed` 并注明修复提交哈希；候选说明保留，作为“曾经这么判断”的留痕。

登记一条记录时必须凑齐四段内容（`BUG-006` 即为范例），缺任何一段就标 `待确认` 而不是 `fixed`：

1. **问题现象**：触发条件 + 实际表现（例如“按 scope 发布时 registry 拒绝，消费方装不上”），不能只写结论。
2. **根因**：指向具体代码位置 `repo://path#Lx-Ly`，说明当时为什么会错。
3. **修复方式**：一个提交哈希 + 一句话说明改成了什么；涉及协议/存储格式或包名的变更，必须回答“旧数据/旧消费方怎么办”。
4. **回归风险与相关测试**：哪些现有测试会在回归时失败（当前测试面见 [测试策略](/openwiki/testing/test-strategy.md)），以及是否有覆盖不到路径（例如产物未被打包、依赖宿主侧行为的互操作用例）。

编号从 `BUG-001` 起连续递增，`ID` 一旦分配不再修改；**下一个可用编号是 `BUG-007`**。同一次缺陷在 [已知缺陷](/openwiki/quality/defects.md) 里有 `DEF-xxx` 编号的，修复后把该条缺陷标 `fixed` 并注明修复提交哈希，同时在本页追加对应的 `BUG-xxx` 记录，两边用 ID 互相引用。注意：本页的 `BUG-006` 目前**没有**对应的 `DEF-` 条目（缺陷页是后来按改名后的快照重写的），登记时要么在缺陷页补一条已修复项，要么在 `BUG-006` 旁注明“无对应 DEF 编号”。

## 相关页面

- 当前仍开放的缺陷（本页的镜像面，注意其证据行号仍基于上一轮快照）：[已知缺陷](/openwiki/quality/defects.md)
- 测试怎么覆盖各模块、哪些路径无测试：[测试策略](/openwiki/testing/test-strategy.md)
- 发布链路逐步骤核对、`dist` 缺失与 tag 漂移的完整分析：[构建、类型检查与发布](/openwiki/operations/build-release.md)
- 模块职责与 `src/index.ts` 的导出面：[仓库总览与模块地图](/openwiki/architecture/overview.md)
- 密文协议现状（AAD 绑定、KEK 轮换）与 `BUG-001` ~ `BUG-004` 的上下文：[参数密文协议](/openwiki/concepts/param-cipher-protocol.md)、[密钥管理](/openwiki/operations/key-management.md)
- 首次安装与最小可用示例（`BUG-006` 修复后的消费方入口）：[快速开始](/openwiki/quickstart.md)
