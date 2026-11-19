---
type: 示例工程
title: 示例工程：fast-example 与 pro-example
description: 逐个拆解 examples/fast-example 与 examples/pro-example 的 manifest 字段意图、PLUGIN.md 文档纪律、hello.py 与 install/verify/build/test 脚本的真实行为，给出「v2 可通过、v4 不适用」的校验结论，并记录示例相对“新上架只接受 v4”契约的滞后。
tags: [examples, plugin-manifest, fast-plugin, pro-plugin, documentation-discipline]
sources:
  - id: openwiki-source-3483be40aa2f70e9dbd3af2d
    resource: repo://examples/fast-example/plugin.json
  - id: openwiki-source-b6a7ea66d1ecbf64ce4ded17
    resource: repo://examples/fast-example/PLUGIN.md
  - id: openwiki-source-6c22c68d573a35da0b2d916b
    resource: repo://examples/fast-example/scripts/hello.py
  - id: openwiki-source-cd40a01775df09365921d0aa
    resource: repo://examples/pro-example/install/install.sh
  - id: openwiki-source-f18629f08755ffd0c4e4ad41
    resource: repo://examples/pro-example/install/verify.sh
  - id: openwiki-source-e713a143b2fcf4a6cbe14af9
    resource: repo://examples/pro-example/legal/third-party.md
  - id: openwiki-source-8473ba528e7d34c0b946b44c
    resource: repo://examples/pro-example/plugin.json
  - id: openwiki-source-1397a289aafd1a54c5bb8ff1
    resource: repo://examples/pro-example/PLUGIN.md
  - id: openwiki-source-b9c39296dd0bd4b171f866a2
    resource: repo://examples/pro-example/scripts/build.sh
  - id: openwiki-source-bcf612c0a8d935214bb89371
    resource: repo://examples/pro-example/scripts/test.sh
  - id: openwiki-source-2be998e3f689a29931b52e6d
    resource: repo://examples/pro-example/scripts/verify.sh
  - id: openwiki-source-5b54a58d1b51cd490b0e7162
    resource: repo://package.json
  - id: openwiki-source-23775c3de52f3ab95a13cb8b
    resource: repo://README.md
  - id: openwiki-source-d1fbef09192ffbab6eff0bc2
    resource: repo://src/index.ts
  - id: openwiki-source-578b99fe74582953f6faa2ba
    resource: repo://src/manifest.test.ts
  - id: openwiki-source-ee3512420182c721e479a06d
    resource: repo://src/manifest.ts
  - id: openwiki-source-493ba14a90823e29eec8dfdf
    resource: repo://tsconfig.build.json
  - id: openwiki-source-98d5ddb014a0fd4d678f6f2a
    resource: repo://tsconfig.json
generated: { by: "openwiki/0.5.2", at: "2026-11-18T07:40:41.930Z" }
verified:
  - by: openwiki/0.5.2
    at: 2026-11-18T07:40:41.930Z
---

# 示例工程：fast-example 与 pro-example

`examples/` 是 SDK 里唯一「可直接抄的插件写法」：`fast-example` 是「只有文档 + 脚本」的最小形态，`pro-example` 是「安装方法 + 工具链 + build/test/verify 门禁」的完整形态。两者都停在 `schemaVersion: 2`（`kind: 'pro' | 'fast'`），也就是 `src/manifest.ts` 里被标为 **legacy 兼容** 的那一代，而不是注释中「新上架只接受」的 v4 统一插件。`repo://src/manifest.ts#L282-L289`

本页按「字段意图 → 文档纪律 → 脚本真实行为 → 校验结论 → 发布影响 → 偏差」逐项说明，不重复 [插件模型](/openwiki/concepts/plugin-model.md) 与 [manifest 字段与 capabilities 参考](/openwiki/concepts/manifest-and-capabilities.md) 里的字段级规则，只讲这两个示例**实际是什么样、抄的时候会踩到什么**。所有结论来自源码阅读，**没有执行任何示例脚本**。

## 在仓库中的位置：随包发布，但不被任何自动化校验

`package.json` 的 `files` 是 `dist`、`examples`、`README.md` 三项，`examples` 会随 npm 包发布到 GitHub Packages；README 的目录段也把 `examples/` 描述为「fast/pro 插件示例」。`repo://package.json#L8-L13` `repo://package.json#L36-L40` `repo://README.md#L18-L23`

但两份 tsconfig 都不覆盖示例：`tsconfig.json` 的 `include` 只有 `./src/**/*.ts` 与 `./vitest.config.ts`，`tsconfig.build.json` 的 `include` 也只有 `./src/**/*.ts`。测试则全部用内联夹具（`basePro()` / `baseFast()` / `baseUnified()`），**没有任何测试读取 `examples/*/plugin.json`**。`repo://tsconfig.json#L11-L12` `repo://tsconfig.build.json#L9-L10` `repo://src/manifest.test.ts#L9-L56`

后果很具体：示例的类型检查、schema 合法性、`scripts`/`install` 指向的文件是否存在，全靠人工对照。示例与 schema 一起漂移（见文末偏差清单）不会让 CI 变红，只会在插件开发者照抄时暴露。`examples/.gitignore` 只有一行 `dist/`，说明示例目录预期有构建产物，但仓库里没有任何构建示例产物的命令。

### 发布影响：示例是「对外承诺」的一部分

因为 `examples` 在 `files` 里，`npm pack` / 发布到 `npm.pkg.github.com` 的 tarball 会带上这两个 v2 示例。于是有两层影响：其一，示例的偏差会成为**已发布事实**，消费者拿到的是 `dist` + 两个 v2 示例 + README，而 README 描述的 `definePlugin` / `defineTool` 与 `src/index.ts` 实际导出（`crypto`、`dependencies`、`manifest`、`sm4`）并不一致；其二，示例没有任何校验兜底，所以「发出去的示例是否仍与 `src/manifest.ts` 对齐」无法在发布前被自动发现。`repo://package.json#L36-L40` `repo://README.md#L14-L23` `repo://src/index.ts#L1-L4`

## fast-example：v2 的最小 Fast 插件

### plugin.json 字段意图

| 字段 | 示例取值 | 意图 |
| --- | --- | --- |
| `schemaVersion` / `kind` | `2` / `"fast"` | 声明走 v2 + Fast 分支；v2 就是靠 `kind` 决定能力边界的 |
| `id` / `version` | `com.example.hello-fast` / `1.0.0` | 满足 id 正则（小写字母/数字/`._-`）与 semver 字面量 |
| `publisher` | `{ type: "official", name: "InteMatrix" }` | 官方发布者写法 |
| `dependencies` | `[]` | 显式空数组：不演示嵌套依赖 |
| `params` | 单个 `apiToken`，`type: text`、`kind: "secret"`、`required: false` | 演示「只写不读」的密文参数：**没有 `default`**（schema 明确禁止 secret 带默认值） |
| `permissions` | `fs: "none"`、`exec: false`、`net: []`、`secrets: ["apiToken"]` | 三条 Fast 禁令的合规写法：无文件系统、不可执行系统命令、无网络；secret 与参数互相登记 |
| `legal` | 三份 `legal/*.md` + `collectsPersonalData: false` + `externalApis: []` | 三份法律文档都必须落在 `legal/` 且是 `.md` |
| `scripts` | `{ "hello": "scripts/hello.py" }` | Fast 脚本只允许 `py/ts/mts/cts` |
| 未写 | `install` / `icon` / `compat` / `longDescription` / `pluginMd` | `install` 缺失是**故意**的：Fast 出现 `install` 会被 schema 拒绝；`pluginMd` 省略则吃默认值 `PLUGIN.md` |

`repo://examples/fast-example/plugin.json#L1-L29` `repo://src/manifest.ts#L113-L181`

这里有一处语义值得注意而不是「差不多就行」：Fast 的 `permissions.exec` 被 schema 强制为 `false`，但 Fast 插件**仍然声明 python 脚本入口**。所以 `exec: false` 表达的是「插件不得自行发起进程执行」，而不是「宿主不执行插件脚本」——执行发生在宿主的受限 runner 里，`PLUGIN.md` 也是这么写的（python/ts，默认无网络）。`repo://src/manifest.ts#L161-L181` `repo://examples/fast-example/PLUGIN.md#L16-L18`

### 校验结论：v2 通过，v4 不适用

把这份 manifest 喂给 `validatePluginManifest`（即 `pluginManifestSchema`）会一次性通过：`schemaVersion: 2` 是字面量匹配、`kind: "fast"` 落在枚举内、三份 legal 路径都满足 `legal/*.md` 前缀/后缀检查、`scripts.hello` 以 `.py` 结尾、`apiToken` 同时出现在 `params` 与 `permissions.secrets`。`repo://src/manifest.ts#L113-L181` `repo://src/manifest.ts#L228-L241` `repo://src/manifest.ts#L252-L262`

它**不能**通过 `validateUnifiedPluginManifest`，而且不是「差一点」：v4 里 `schemaVersion` 是 `z.literal(4)`、没有 `kind` 字段、`capabilities` 为必填（有默认值但语义完全不同）、`install` 为必填且 `script` 必须以 `.sh` 结尾。Fast 示例既没有 `install` 也没有 `capabilities`，所以 v4 校验器对它**不适用**（不是「v4 校验失败需要修字段」这种可修补的关系，而是两代契约）。`repo://src/manifest.ts#L390-L431` `repo://src/manifest.ts#L494-L504`

这就是本页要指出的核心滞后：示例演示的是 legacy 契约，而代码注释声明「新上架只接受本 schema」。条目级跟进见 [已知缺陷](/openwiki/quality/defects.md)。

### PLUGIN.md 的结构与文档纪律

`examples/fast-example/PLUGIN.md` 是六段式：**场景 → 工具 → 文档阅读来源 → 安装方法 → 参数 → 失败与降级**。这套骨架本身就是示例要教的东西——每一段都在替 manifest 解释「为什么」，例如：

- 「工具」段把 `scripts.hello` 翻译成人类可读签名 `hello(name)`，并说明参数走 `--name`、输出 JSON。
- 「安装方法」段明确 **Fast 没有安装步骤**，与 manifest 里缺 `install` 互为证据。
- 「参数」段补出协议细节：浏览器 SM2 加密后提交、服务端 SM4-GCM 落库（协议本身见 [参数密文协议](/openwiki/concepts/param-cipher-protocol.md)）。
- 「失败与降级」段给出边界承诺：脚本超时/异常**只让该工具不可用，不影响整轮对话**。

`repo://examples/fast-example/PLUGIN.md#L3-L26`

纪律上的问题在「文档阅读来源」段：它把 `docs/plugin-redesign.md` 与 `packages/plugin-core/src/manifest.ts` 当作规则出处，而本仓库既没有 `docs/` 也没有 `packages/`，真正生效的校验器是 `src/manifest.ts`。`repo://examples/fast-example/PLUGIN.md#L11-L14` `repo://src/manifest.ts#L1-L11`

### hello.py 的真实行为

九行标准库脚本：`argparse` 取 `--name`（默认 `world`），`print(json.dumps({'message': f'hello {args.name}'}, ensure_ascii=False))`。没有网络、没有文件读写、没有读 stdin，也**完全不消费** `apiToken`——它演示的是「脚本如何被宿主调用并返回结构化结果」，不是密文参数如何注入。`ensure_ascii=False` 保证中文不被转义，这是脚本作者要注意的一个小约定。`repo://examples/fast-example/scripts/hello.py#L1-L9`

## pro-example：v2 的 Pro 插件与安装生命周期

### plugin.json 字段意图

| 字段 | 示例取值 | 意图 |
| --- | --- | --- |
| `schemaVersion` / `kind` | `2` / `"pro"` | Pro 分支：`install` 必须存在 |
| `params` | `mavenSettings`（`textarea` + `secret`，无默认值）、`mavenMirror`（`url` + `plain`，`default` 指向阿里云镜像） | 同一份 manifest 里并列演示 secret 与 plain，并展示 plain 参数可以带默认值 |
| `permissions` | `fs: "codeRepo"`、`exec: true`、`net: ["repo.maven.apache.org", "maven.aliyun.com"]`、`secrets: ["mavenSettings"]` | Pro 才有的代码仓访问与真实命令执行；`net` 只写主机名、不写协议（schema 正则强制） |
| `legal` | 三份 `legal/*.md` + `externalApis: ["https://repo.maven.apache.org"]` | 法律文档 + 外部 API 清单 |
| `install` | `mode: "script"`、`script: "install/install.sh"`、`verify: "install/verify.sh"`、`timeoutMs: 900000` | 演示 Pro 必填的安装方法：脚本式安装 + 健康检查 + 超时 |
| `scripts` | `build` / `test` / `verify` → `scripts/*.sh` | Pro 的 `.sh` 门禁脚本命名约定 |
| `dependencies` | `[]` | 与 Fast 示例一样留空，嵌套依赖只在 `PLUGIN.md` 文字里提 |

`repo://examples/pro-example/plugin.json#L1-L51` `repo://src/manifest.ts#L28-L111`

两个细节值得抄的时候留意：`timeoutMs: 900000` **恰好等于 schema 默认的 15 分钟**，所以它是「显式声明但无实际差异」的演示；`install` 的三种 mode 里只演示了 `script`，`bundle` / `script+bundle`（自带工具链）在示例里没有任何落点。`repo://src/manifest.ts#L82-L111`

### 校验结论：v2 通过，v4 不适用

投给 `validatePluginManifest` 同样通过：`kind: "pro"` 配上存在 `install` 满足 Pro 分支，`install.mode: "script"` 带上 `script` 满足 `superRefine` 的两种必填组合检查，`mode !== 'bundle'` 也不需要 `bundle` 字段；`net` 两个主机名匹配 `hostnamePattern`，`mavenSettings` 在 `permissions.secrets` 中登记。`repo://src/manifest.ts#L82-L111` `repo://src/manifest.ts#L155-L181`

它同样**不适用** v4 校验器：`schemaVersion` 不是 `4`、缺少 `capabilities` 与 `scope`/`pricing`、且 v4 的 `install` 不再有 `bundle`-only 分支（只允许 `script` 与 `script+bundle`，`script` 必填且必须 `.sh`）。Pro 示例的 `install.script` 虽然已是 `.sh`，仍无法跨代通过。`repo://src/manifest.ts#L300-L326` `repo://src/manifest.ts#L390-L431`

### 安装与门禁的生命周期

示例把 v2 的安装契约写成了可执行流程：用户点击触发异步安装，`install.sh` 负责幂等地准备/校验工具链，`install/verify.sh` 是「安装成功」的判据，`scripts/build|test|verify` 是后续代码仓阶段的门禁，失败则 fail-closed。

```mermaid
flowchart TD
    Click["用户点击安装"] --> Install["install/install.sh 幂等安装工具链"]
    Install --> Verify["install/verify.sh 健康检查"]
    Verify -->|"java 存在"| Ready["工具链就绪"]
    Verify -->|"java 缺失 exit 1"| Failed["安装失败 提示重试"]
    Ready --> Build["scripts/build.sh"]
    Build --> Test["scripts/test.sh"]
    Test --> Gate["scripts/verify.sh"]
    Gate --> Done["代码仓阶段继续"]
    Failed --> FailClosed["该代码仓阶段 fail-closed"]
```

图中每一步都能在示例里找到对应文件，但**这些脚本目前只有骨架语义**（见下节），所以它演示的是流程形状而不是可用的工具链安装。

### 脚本的真实行为

| 脚本 | 实际做了什么 | 与文档/契约的差距 |
| --- | --- | --- |
| `install/install.sh` | `set -eu`；`command -v java` / `command -v mvn` 有则打印版本，无则往 stderr 打「真实插件在这里从 toolchain/ 解包或安装」；最后 `echo "[install] ok"` | 头部注释说「失败 exit 非 0」，但缺 java/mvn **不会** `exit` 非 0，脚本仍以 0 结束——安装阶段永远不会失败 |
| `install/verify.sh` | `set -eu`；只检查 `command -v java`，缺失则 `java missing` + `exit 1`，否则打印 `[verify] toolchain ready` | `PLUGIN.md` 说健康检查是 `java -version` / `mvn -v` 两者，实际只验 java，不验 mvn |
| `scripts/build.sh` | `echo "[build] mvn -q -DskipTests package"` | 只打印命令文本，不执行 `mvn` |
| `scripts/test.sh` | `echo "[test] mvn -q test"` | 同上 |
| `scripts/verify.sh` | `echo "[verify] build/test artifacts ok"` | 无任何校验逻辑，恒定成功 |

`repo://examples/pro-example/install/install.sh#L1-L14` `repo://examples/pro-example/install/verify.sh#L1-L5` `repo://examples/pro-example/scripts/build.sh#L1-L3` `repo://examples/pro-example/scripts/test.sh#L1-L3` `repo://examples/pro-example/scripts/verify.sh#L1-L3` `repo://examples/pro-example/PLUGIN.md#L7-L10`

这不是「示例写得偷懒」那么简单：它让示例演示的失败语义**无法被验证**。`PLUGIN.md` 承诺的「安装失败返还安装次数」「工具链安装失败 → 该代码仓阶段 fail-closed，不静默降级」，在示例里只有 `verify.sh` 一处真的会返回非 0，而 `install.sh` 的缺口足以让宿主把「没装成」判成装成。`repo://examples/pro-example/PLUGIN.md#L17-L19` `repo://examples/pro-example/PLUGIN.md#L30-L32`

### PLUGIN.md 的结构与文档纪律

`pro-example` 的 `PLUGIN.md` 是七段式：**场景 → 工具链 → 文档阅读来源 → 安装方法 → 参数 → 依赖与计费 → 失败与降级**。相对 Fast 多了「工具链」和「依赖与计费」两段，正好对应 Pro 才有的 `install` 与「嵌套依赖统一计费」的业务规则（计费的解析与求和见 [依赖与计费模型](/openwiki/concepts/dependency-and-billing-model.md)）。`repo://examples/pro-example/PLUGIN.md#L3-L32`

文档纪律的问题与 Fast 同源：`docs/plugin-redesign.md` 不存在；「离线环境可从自带 `toolchain/` 解包」里的 `toolchain/` 目录在示例中也不存在（`install.sh` 只是把这句话打进 stderr）。`repo://examples/pro-example/PLUGIN.md#L9-L14` `repo://examples/pro-example/install/install.sh#L7-L7`

## 两个示例共同演示了什么、没演示什么

**演示到的 SDK 能力**（都以「字段怎么写」而非「运行时怎么跑」的形式）：

- v2 schema 的全套必填项：`schemaVersion` + `kind`、`displayName`、`publisher`、`legal` 三件套、`permissions`、`scripts`。
- 参数两态：`secret`（不允许 `default`，必须登记在 `permissions.secrets`）与 `plain`（可带 `default`）。
- 两代权限边界的对照：Fast 的 `fs: none` + `exec: false` + 空 `net` 与 Pro 的 `fs: codeRepo` + `exec: true` + 白名单 `net`。
- `install` 的脚本式安装 + `verify` 健康检查 + `timeoutMs`。
- 脚本命名约定：Fast 用 `hello` 这类工具名指向 `.py`，Pro 用 `build` / `test` / `verify` 指向 `.sh`。

**完全没演示到的能力**（读者容易误以为「示例已经覆盖」）：

- **v4 统一插件**：`capabilities`（`tools` / `skills` / `hooks` / `runtime` / `provider` / `hostApis`）、`scope`、`pricing`、`.plugin` 包扩展名。仓库里 v4 的唯一可用样例是测试夹具 `baseUnified()`，示例目录没有 v4 manifest。`repo://src/manifest.test.ts#L119-L144` `repo://src/manifest.ts#L376-L431`
- **非空 `dependencies`**：两个示例都是 `[]`，所以 semver 范围写法、拓扑安装顺序、版本冲突、付费依赖计费在示例里一处都没有落地，只有 `PLUGIN.md` 的一句话描述。`repo://examples/pro-example/PLUGIN.md#L26-L28`
- **另外两种 install mode**：`bundle` 与 `script+bundle`（自带工具链、`platforms` 声明）没有示例。
- **密文参数的实际使用**：`apiToken` / `mavenSettings` 只声明，没有任何脚本读取它们；SM2/SM4 信封不在这两个示例里出现。
- **`icon` / `compat` / `longDescription` / `pluginMd` 显式覆盖**：两个 manifest 都没写，全部走默认值。

## 与 schema、文档的偏差清单

| 偏差 | 现象 | 证据 |
| --- | --- | --- |
| 版本漂移 | 两个示例都是 `schemaVersion: 2` + `kind`，仓库无 v4 示例；而代码注释声明「新上架只接受 v4」 | `repo://examples/fast-example/plugin.json#L2-L4` `repo://examples/pro-example/plugin.json#L2-L4` `repo://src/manifest.ts#L282-L289` |
| 校验器错配 | 两份 manifest 只对 `validatePluginManifest`（v2）有意义，`validateUnifiedPluginManifest`（v4）对它们不适用 | `repo://src/manifest.ts#L252-L262` `repo://src/manifest.ts#L494-L504` |
| 悬空文档引用 | 两处 `PLUGIN.md` 引用 `docs/plugin-redesign.md`，Fast 还引用 `packages/plugin-core/src/manifest.ts`；两者在仓库中都不存在 | `repo://examples/fast-example/PLUGIN.md#L11-L14` `repo://examples/pro-example/PLUGIN.md#L12-L15` |
| 悬空目录引用 | Pro `PLUGIN.md` 与 `install.sh` 提到自带 `toolchain/`，示例无该目录 | `repo://examples/pro-example/PLUGIN.md#L9-L9` `repo://examples/pro-example/install/install.sh#L7-L7` |
| 安装失败信号缺失 | `install.sh` 注释承诺失败 exit 非 0，实际恒返回 0 | `repo://examples/pro-example/install/install.sh#L1-L14` |
| 健康检查不完整 | `verify.sh` 只验 java，不验 mvn，与 `PLUGIN.md` 描述不一致 | `repo://examples/pro-example/install/verify.sh#L1-L5` `repo://examples/pro-example/PLUGIN.md#L8-L10` |
| 门禁脚本是占位符 | `build` / `test` / `verify` 只 echo 命令文本，不执行 `mvn`，`verify` 恒成功 | `repo://examples/pro-example/scripts/build.sh#L1-L3` `repo://examples/pro-example/scripts/verify.sh#L1-L3` |
| `net` 与 `externalApis` 不对齐 | `net` 声明两个主机，`legal.externalApis` 只列 `repo.maven.apache.org`；`legal/third-party.md` 又说访问两个镜像，而 `PLUGIN.md` 称安装走离线包库、不访问公网 | `repo://examples/pro-example/plugin.json#L27-L39` `repo://examples/pro-example/legal/third-party.md#L1-L3` `repo://examples/pro-example/PLUGIN.md#L17-L19` |
| 无自动化校验 | 没有测试/类型检查覆盖 `examples/`，schema 也只校验 `legal/*` 路径前缀而不校验文件与 `scripts`/`install` 目标是否存在 | `repo://package.json#L36-L40` `repo://tsconfig.json#L11-L12` `repo://src/manifest.ts#L228-L241` |

最后一条是理解全部偏差的钥匙：校验器的职责边界到「路径长得像 `legal/*.md`」为止，`install/install.sh`、`scripts/*.sh`、`toolchain/` 是否真的存在全靠人工。而版本漂移那条因为示例随包发布，会直接变成对外可见的过期样板。条目级跟进记录见 [已知缺陷](/openwiki/quality/defects.md)。

## 改这两个示例时要注意什么

1. **不要再产出 v2 示例**：如果目标是给开发者「现在该怎么写」，正解是补一份 v4（`schemaVersion: 4` + `capabilities` + `install.script` 必须 `.sh` + `.plugin` 包名），v2 示例应显式标注为历史写法。`repo://src/manifest.ts#L300-L326` `repo://src/manifest.ts#L390-L431`
2. **脚本行为要能被文档承诺验证**：修 `install.sh` 让缺 java/mvn 时 `exit` 非 0，并让 `verify.sh` 与 `PLUGIN.md` 对「健康检查查什么」保持一致，否则「失败返还安装次数」「fail-closed 不静默降级」两条业务规则在示例层面不可信。
3. **补一条读取示例 manifest 的测试**：`examples/*/plugin.json` 直接喂给 `validatePluginManifest`（v2 示例）或 `validateUnifiedPluginManifest`（未来的 v4 示例），可以一次性锁住「示例至少是 schema 合法的」，代价极小。示例既然留在 `files` 发布清单里，这条测试几乎是必需的。`repo://src/manifest.ts#L252-L262` `repo://src/manifest.ts#L494-L504`
4. **删掉或建起悬空引用**：`docs/plugin-redesign.md`、`packages/plugin-core/src/manifest.ts`、`toolchain/` 三者择一处理（补文件或改文案），否则示例在教开发者相信一个不存在的规则源。
5. **发布前对齐 README**：README 宣传的 `definePlugin` / `defineTool` 在 `src/index.ts` 中并不存在，而 README 与 `examples/` 一起发布，两处对外文案应与真实导出一起收敛。`repo://README.md#L14-L23` `repo://src/index.ts#L1-L4`

## 相关页面

- [manifest 字段与 capabilities 参考](/openwiki/concepts/manifest-and-capabilities.md) — 字段级约束与 v2 → v4 差异速查
- [插件业务模型](/openwiki/concepts/plugin-model.md) — Pro / Fast 到统一插件的模型演进与失败语义
- [manifest 校验流程](/openwiki/workflows/manifest-validation.md) — 校验入口与错误汇总形式
- [已知缺陷](/openwiki/quality/defects.md) — 本页列出的偏差的跟踪条目
- [快速上手](/openwiki/quickstart.md) — 从零写一个 manifest 的最短路径
- [仓库总览与模块地图](/openwiki/architecture/overview.md) — `src/` 各模块与示例的位置关系
