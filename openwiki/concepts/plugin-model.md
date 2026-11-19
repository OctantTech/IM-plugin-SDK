---
type: "参考"
title: "插件业务模型：Pro / Fast 与统一插件"
openwiki_generated: true
sources:
  - id: openwiki-source-3483be40aa2f70e9dbd3af2d
    resource: repo://examples/fast-example/plugin.json
  - id: openwiki-source-b6a7ea66d1ecbf64ce4ded17
    resource: repo://examples/fast-example/PLUGIN.md
  - id: openwiki-source-cd40a01775df09365921d0aa
    resource: repo://examples/pro-example/install/install.sh
  - id: openwiki-source-f18629f08755ffd0c4e4ad41
    resource: repo://examples/pro-example/install/verify.sh
  - id: openwiki-source-8473ba528e7d34c0b946b44c
    resource: repo://examples/pro-example/plugin.json
  - id: openwiki-source-1397a289aafd1a54c5bb8ff1
    resource: repo://examples/pro-example/PLUGIN.md
  - id: openwiki-source-5b54a58d1b51cd490b0e7162
    resource: repo://package.json
  - id: openwiki-source-23775c3de52f3ab95a13cb8b
    resource: repo://README.md
  - id: openwiki-source-baab5e3b3eb4afb62964097b
    resource: repo://src/dependencies.ts
  - id: openwiki-source-d1fbef09192ffbab6eff0bc2
    resource: repo://src/index.ts
  - id: openwiki-source-578b99fe74582953f6faa2ba
    resource: repo://src/manifest.test.ts
  - id: openwiki-source-ee3512420182c721e479a06d
    resource: repo://src/manifest.ts
generated: { by: "openwiki/0.5.2", at: "2026-11-18T07:40:41.930Z" }
verified:
  - by: openwiki/0.5.2
    at: 2026-11-18T07:40:41.930Z
---


# 插件业务模型：Pro / Fast 与统一插件

这个仓库发布的包是 `@octanttech/plugin-runtime-sdk`（`package.json` 的 `name`），但它不是运行时，而是**插件开发者与宿主平台之间的契约库**。`plugin.json` 是契约中心：打包、上架、安装三方都读它，而 SDK 只负责把这份契约**校验成规范形态**、把依赖声明解析成安装顺序与账单。真正的安装执行、沙箱执行、扣费都在宿主侧（InteMatrix 插件平台），本仓库只负责产出可被审计的声明与解析结果。`repo://package.json#L1-L3` `repo://src/manifest.ts#L1-L11` `repo://src/dependencies.ts#L1-L11`

因此本页回答的是「业务模型」层面的三个问题：插件分几种形态、每种形态承诺了什么能力边界、以及谁有权安装/执行插件。字段级的逐项约束见 [manifest 字段与 capabilities 参考](./manifest-and-capabilities.md)，本页不重复。

## 服务对象：插件开发者，而不是终端用户

SDK 的消费面可以按角色切开（宿主如何调用这些函数属于宿主仓库，本仓库无证据，标**待确认**）：

| 角色 | 与本页相关的职责 | 证据 |
| --- | --- | --- |
| 插件开发者 | 按两代 schema 之一写 `plugin.json`、`PLUGIN.md`、`legal/*.md`；在 `examples/` 里对照 Pro / Fast 写法 | `repo://README.md#L18-L23` |
| 宿主：打包 / 上架 / 安装 | 调 `validatePluginManifest` / `validateUnifiedPluginManifest` 与包扩展名校验 | `repo://src/manifest.ts#L248-L262` `repo://src/manifest.ts#L494-L517` |
| 宿主：安装前解析 | 调 `resolveDependencyGraph` 拿安装顺序、lock 与账单 | `repo://src/dependencies.ts#L90-L99` |
| 宿主：执行 | 用沙箱/受限 runner 跑安装脚本与工具入口 | 本仓库无实现，**待确认** |

README 的定位描述（「提供插件 manifest 校验、工具/Provider/Runtime 定义、脚本协议与宿主 API 类型」）超出了实际导出面：README 演示的 `import { definePlugin, defineTool } from '@octanttech/plugin-runtime-sdk'` 在代码里没有对应符号，`src/index.ts` 只是四行 `export *`（crypto / dependencies / manifest / sm4），v4 的 tools/skills/hooks/runtime **只以 zod schema 形式存在**于 `src/manifest.ts`。所以「插件开发者用 SDK 定义插件」目前等价于「用 schema 校验自己的 manifest」，而不是用一个编程式 DSL。`repo://README.md#L3-L16` `repo://package.json#L31-L31` `repo://src/index.ts#L1-L4` `repo://src/manifest.ts#L328-L388`

## 三种插件形态一览

业务上只有一条演进线：**v2 把插件分成 Pro 与 Fast 两类**，**v4 把它们合并成一种统一插件**，用 `capabilities` 显式声明能力，用 `pricing` / `scope` 表达授权与安装范围。

| 维度 | v2 `kind: 'pro'` | v2 `kind: 'fast'` | v4 统一插件 |
| --- | --- | --- | --- |
| schema 入口 | `validatePluginManifest` | 同左 | `validateUnifiedPluginManifest` |
| `schemaVersion` | `2` | `2` | `4` |
| 包扩展名 | `.proplugin` | `.fastplugin` | `.plugin` |
| 安装 | **必须有** `install` | **禁止** `install` | **必须有** `install.sh` |
| 执行权限 | 可声明 `permissions.exec: true` | **禁止** `permissions.exec` | 由 `capabilities` + `permissions.exec` 表达 |
| 脚本类型 | 不限（示例用 `.sh`） | 仅 `.py` / `.ts` / `.mts` / `.cts` | 不再按 `kind` 限制，入口由 tool/hook 的 `runtime` 声明 |
| 文件系统 | `permissions.fs: 'none' \| 'codeRepo'` | 同左（示例为 `none`） | **字段已移除** |
| 定价 | 无 | 无 | `pricing.model: 'free' \| 'paid'`，无金额 |
| 安装范围 | 无 | 无 | `scope: 'project' \| 'user'`，默认 `project` |

证据：`repo://src/manifest.ts#L113-L181` `repo://src/manifest.ts#L390-L431`

```mermaid
flowchart TD
  dev["插件开发者编写 plugin.json 与 PLUGIN.md"] --> pick{"schemaVersion"}
  pick -- "2" --> v2["v2 按 kind 分叉"]
  pick -- "4" --> v4["v4 统一插件"]
  v2 -- "kind: pro" --> pro["打包 .proplugin 必须声明 install 允许 exec"]
  v2 -- "kind: fast" --> fast["打包 .fastplugin 禁止 install 与 exec 脚本仅 py/ts"]
  v4 --> uni["打包 .plugin install.sh 必填 能力写入 capabilities"]
  pro --> installEntry["用户点击安装 由 web 触发"]
  uni --> installEntry
  fast --> runner["宿主受限 runner 直接执行脚本 无安装步骤"]
  installEntry --> sandbox["宿主沙箱执行安装脚本与工具入口"]
  runner --> sandbox
  agent["agent"] -. "禁止发起安装" .-> installEntry
```

图：三种插件形态的分叉、打包约定与安装/执行责任链。agent 与安装入口之间只允许「无权限」关系，这是文件头注释写明的纪律，代码里没有对应强制点。

## v2：Pro 与 Fast 的能力边界

`kind` 在 v2 里不是标签，而是**触发一整套跨字段校验的开关**：`repo://src/manifest.ts#L155-L181`

- `kind: 'pro'` ⇒ 没有 `install` 直接失败（`Pro 插件必须声明 install`）；
- `kind: 'fast'` ⇒ 出现 `install` 失败、`permissions.exec: true` 失败、`scripts` 里任何路径不以 `.py|.ts|.mts|.cts` 结尾也失败（正则 `/\.(py|ts|mts|cts)$/`）。

这四条拒绝行为被测试逐条固定：Pro 缺 `install`、Fast 带 `install`、Fast 带 `exec`、Fast 用 `.sh` 脚本。`repo://src/manifest.test.ts#L70-L83`

两个官方示例正好是这两条线的样板：

- **Fast = 只有文档 + 脚本，不安装任何系统依赖**。`examples/fast-example` 声明 `fs: none`、`exec: false`、`net: []`，唯一工具是 `scripts/hello.py`（读 `--name` 输出问候 JSON），另有 1 个 `secret` 参数 `apiToken`。`repo://examples/fast-example/plugin.json#L1-L29` `repo://examples/fast-example/scripts/hello.py#L1-L8`
- **Pro = 真实工具链**。`examples/pro-example` 声明 `fs: codeRepo`、`exec: true`、两个 `net` 主机，`install.mode: 'script'` 带 `verify: install/verify.sh` 与 `timeoutMs: 900000`，`scripts` 是 `build` / `test` / `verify` 三个 `.sh`。`repo://examples/pro-example/plugin.json#L1-L51`

### Pro 的 `install`：装什么、怎么判成功

v2 的 `install` 有三种模式：`script`、`bundle`、`script+bundle`。一致性规则是反向的——`mode !== 'bundle'` 必须有 `script`；`mode !== 'script'` 必须有 `bundle`（注释里写作「bundle/toolchain」）。`timeoutMs` 默认 15 分钟。`repo://src/manifest.ts#L82-L111`

Pro 示例把这条契约写成了可执行的语义：`install/install.sh` **幂等**（已装则只打印版本，未装则提示真实插件从自带 `toolchain/` 解包或走内网源），`install/verify.sh` 用 `java -version` / `mvn -v` 做健康检查、**作为「安装成功」的判据**。`repo://examples/pro-example/PLUGIN.md#L7-L19` `repo://examples/pro-example/install/install.sh#L1-L14` `repo://examples/pro-example/install/verify.sh#L1-L5`

失败语义也是业务规则的一部分：**工具链安装失败 → 该代码仓阶段 fail-closed，提示用户重试，不静默降级**；用户点击安装后异步执行，离线包库不访问公网，**失败会返还安装次数**。`repo://examples/pro-example/PLUGIN.md#L17-L32`

### Fast 的「无安装」语义

Fast 插件的形态约束是「**只有文档 + 脚本**」：**没有安装步骤**，安装到代码仓后由宿主用受限 runner 执行脚本（python/ts，**默认无网络**）。失败边界也被限定得很窄——**脚本超时/异常只让该工具不可用，不影响整轮对话**。`repo://examples/fast-example/PLUGIN.md#L3-L26`

这条「工具级失败不升级为对话级失败」与 Pro 的「工具链失败 fail-closed」形成对照，是两种形态在可用性策略上的核心差别。

## 打包纪律：扩展名与 `kind` 强绑定

v2 的包名不是自由命名：`PLUGIN_PACKAGE_EXTENSIONS` 把 `pro → .proplugin`、`fast → .fastplugin` 固化在代码里，`expectedPackageExtension(kind)` 暴露期望值，`validatePackageFileName(fileName, kind)` 做**大小写不敏感**的 `endsWith` 判断。注释把用途写得很直白：**防把 `.proplugin` 装进 Fast 槽**。`repo://src/manifest.ts#L15-L21` `repo://src/manifest.ts#L264-L278`

这是一道独立于 manifest 的闸门——manifest 内部的 `kind` 校验和包文件名的校验是两个函数，调用方必须两个都跑。测试固定了四个组合：`.proplugin`+pro ✅、`.fastplugin`+fast ✅、`.fastplugin`+pro ❌、`.zip`+fast ❌。`repo://src/manifest.test.ts#L111-L116`

v4 把这道闸门简化为「只接受 `.plugin`」：`validateUnifiedPackageFileName` 只判断后缀，`.proplugin` / `.fastplugin` 一律拒绝。`repo://src/manifest.ts#L506-L517` `repo://src/manifest.test.ts#L158-L162`

## v4：统一插件（新上架唯一接受）

v4 的设计意图写在 schema 上方的注释里：**sandbox 统一后不再有 `kind: pro|fast`，统一 `.plugin` 包；执行能力由 `capabilities` 声明、由同一个 sandbox 执行；免费/付费只在授权层**。`repo://src/manifest.ts#L280-L289`

三处结构性变化：

1. **能力从隐式约定变成显式声明**。`capabilities` 包含 `tools`（可被 agent 调用的工具，含 `entry` / `runtime` / `timeoutMs`）、`skills`（随插件携带的知识文档）、`hooks`（`install` / `uninstall` / `before_tool` / `after_tool` 四个生命周期事件）、`runtime`（自带运行时，带 `testCommand` 验收命令）、`provider`（SDK 不校验结构，由宿主解释）与 `hostApis`（`files` / `exec` / `secrets` / `apiKeys` / `events` / `runtime`）。`repo://src/manifest.ts#L376-L388`
2. **不再有「无安装」插件**。`install` 从可选变必填，脚本**必须以 `.sh` 结尾**，`mode` 只保留 `script` / `script+bundle`（默认 `script`），`script+bundle` 才要求 `bundle`。`repo://src/manifest.ts#L300-L326` `repo://src/manifest.ts#L427-L428`
3. **定价与范围下沉到授权层**。`pricing` 只有 `model: 'free' | 'paid'` 和一句 `note`，**没有任何金额字段**；`scope` 是 `'project' | 'user'`，默认 `project`，注释指出 provider 等用户级能力用 `user`。schema 上方的注释还写明「官方环境/数据插件必须 free」——这只是 schema 注释，代码里没有对应校验（谁算「官方环境/数据插件」、由谁强制，**待确认**）。真正的授权类型 `licenseType`（`free` / `perpetual` / `install_pack` / `subscription`）与 `priceCents` 只存在于目录侧 `CatalogPlugin`，插件作者无法自行定价。`repo://src/manifest.ts#L410-L418` `repo://src/dependencies.ts#L15-L28`

所以「Pro / Fast」在 v4 里被拆成了两个正交维度：**能做什么**（`capabilities` + `permissions`）与**要不要付费、装在哪个范围**（`pricing` + `scope`）。这也是为什么 v4 的 `permissions` 里删掉了 `fs`——文件访问能力改由 `hostApis` 里的 `files` 表达。

## 兼容与迁移：两代并列，不是替换

`validatePluginManifest`、`.proplugin`、`.fastplugin` **作为 legacy 兼容继续保留**，但**新上架只接受 v4 schema**。`repo://src/manifest.ts#L286-L289`

两代能低成本共存，是因为参数、法律文档、依赖这三块**共用同一个子 schema**（`pluginParamSchema`、`pluginLegalSchema`、`pluginDependencySchema`），迁移时不改这些写法；因此 secret 参数必须登记到 `permissions.secrets`（且反向一一对应）、三份法律文档必须落在 `legal/*.md`、不能依赖自己、依赖 id 不得重复这些纪律在两代完全一致。`repo://src/manifest.ts#L37-L80` `repo://src/manifest.ts#L183-L241` `repo://src/manifest.ts#L432-L486`

v4 的测试同时固定了迁移的可见后果：校验通过后 `'kind' in manifest === false`、`'fs' in permissions === false`（默认值填充 + 未知字段丢弃），包名只接受 `.plugin`，而 secret 与 legal 规则仍然生效。`repo://src/manifest.test.ts#L146-L172`

**版本漂移（待确认）**：仓库里的两个示例仍停在 v2（`schemaVersion: 2`，`kind` 分别为 `pro` / `fast`），仓库内**没有 v4 的示例 manifest**，v4 的可用写法只由测试夹具 `baseUnified()` 固定。同时两处 `PLUGIN.md` 与 `src/manifest.ts` 头部都引用 `docs/plugin-redesign.md` 作为规则来源，而该文件在仓库中不存在；Fast 示例还指向更早的包路径 `packages/plugin-core/src/manifest.ts`。所以「v2 示例是否仍被允许上架」「统一插件对开发者的迁移文档在哪」只能以代码为准，业务侧的迁移节奏**待确认**。`repo://examples/pro-example/plugin.json#L1-L9` `repo://examples/fast-example/plugin.json#L1-L8` `repo://examples/fast-example/PLUGIN.md#L11-L15` `repo://src/manifest.test.ts#L119-L144` `repo://src/manifest.ts#L1-L11`

## 「谁能安装/执行插件」的证据出处

这条最容易被误读的业务纪律，原文只存在于 `src/manifest.ts` 的文件头注释：

> `agent 永不安装插件：入口只有用户点击（安装动作由 web 触发，与 manifest 无关）。`

`repo://src/manifest.ts#L10-L10`

它的含义与边界值得逐条说清：

| 主张 | 证据强度 | 说明 |
| --- | --- | --- |
| 安装动作由用户在 web 上点击触发 | 注释 + 示例文档 | Pro 示例写「用户点击安装时异步执行 `install.sh`」；代码里没有任何安装入口函数 | 
| agent 不得安装插件 | **仅注释** | `src/` 中不存在 agent 侧安装 API，也没有可被 agent 调用的安装函数；这是「没有实现」而非「有校验拦截」 |
| 安装动作与 manifest 无关 | 注释 | manifest 只描述要怎么装（`install`）与需要什么权限，不描述何时/谁来装 |
| 扣费由调用方完成 | 代码注释 | 依赖解析只返回 `perInstallConsumption`，注释写明「由调用方扣减」`repo://src/dependencies.ts#L1-L11` `repo://src/dependencies.ts#L278-L281` |

换句话说，SDK 提供的是**可被审计的声明面**（`install`、`permissions`、`hostApis`、`pricing`），而「谁按下安装按钮、谁执行脚本、谁扣次数」全部落在宿主。宿主是否真的只在用户点击后才安装、是否有服务端强制，本仓库**无法证明，待确认**。

付费依赖的衔接也在同一层：Pro 插件可在 `dependencies` 声明其他插件（示例提到 git 插件），**下单时依赖统一计费**；解析器把「主插件 + 未拥有的付费依赖」求和成 `totalCents`，已拥有的不重复收费，按安装次数授权的插件进入 `perInstallConsumption`。`repo://examples/pro-example/PLUGIN.md#L26-L28` `repo://src/dependencies.test.ts#L54-L97`

## 失败与降级语义对照

| 场景 | 行为 | 证据 |
| --- | --- | --- |
| Fast 脚本超时/异常 | 只让该工具不可用，不影响整轮对话 | `repo://examples/fast-example/PLUGIN.md#L24-L26` |
| Pro 工具链安装失败 | 该代码仓阶段 fail-closed，提示用户重试，不静默降级 | `repo://examples/pro-example/PLUGIN.md#L30-L32` |
| Pro 安装失败 | 返还安装次数 | `repo://examples/pro-example/PLUGIN.md#L17-L19` |
| 安装脚本超时上限 | `install.timeoutMs` 最大 30 分钟，默认 15 分钟 | `repo://src/manifest.ts#L93-L99` |
| 包名与 `kind` 不匹配 | `validatePackageFileName` 返回 `{ ok: false, issue }`，不抛异常 | `repo://src/manifest.ts#L269-L278` |
| manifest 违反形态纪律 | 整体校验失败，返回 `issues: string[]`，不返回部分结果 | `repo://src/manifest.ts#L155-L181` `repo://src/manifest.ts#L248-L262` |

## 给插件开发者的形态选择清单

1. **只写文档 + 少量 python/ts 脚本、不装任何东西** → v2 时代对应 `kind: 'fast'`（`.fastplugin`）；v4 时代统一为 `.plugin`，但仍可不声明 `exec` 权限。
2. **需要真实工具链（JDK、Maven、自带 runtime）** → 必须有安装脚本；v2 对应 `kind: 'pro'` + `install`，v4 对应必填的 `install.script`（`.sh`）。
3. **要让 agent 调用** → v4 在 `capabilities.tools[]` 里声明 `name` / `entry` / `runtime` / `timeoutMs`；v2 没有这层表达，只有 `scripts` 这个「名字 → 路径」的扁平映射。
4. **要用户级能力（如 provider）** → v4 用 `scope: 'user'`；v2 无对应字段。
5. **涉及付费** → 只能声明 `pricing.model: 'paid'`，金额与授权类型由平台目录决定，不要试图在 manifest 里写价格。

## 相关页面

- [manifest 字段与 capabilities 参考](./manifest-and-capabilities.md) — 每个字段的约束、默认值与 v2→v4 差异速查
- [依赖声明、版本解析与统一计费模型](./dependency-and-billing-model.md) — `dependencies`、`licenseType` 与账单
- [参数密文协议](./param-cipher-protocol.md) — `kind: 'secret'` 参数在业务上的加密语义
- [manifest 校验流程](../workflows/manifest-validation.md) — 打包/上架/安装侧如何调用校验入口
- [仓库总览与模块地图](../architecture/overview.md) — SDK 在插件生态中的位置
