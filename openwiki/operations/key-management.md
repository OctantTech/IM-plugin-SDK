---
type: operations-guide
title: 密钥管理：SM2 密钥环与参数 KEK
description: 运维视角的密钥治理：bun run keys 生成的五个变量各自含义与格式、PLUGIN_PARAM_KEK 的 64 位 hex 与 base64 两种编码判定、PLUGIN_SM2_KEY_ID 与 PLUGIN_PARAM_KEK_ID 两套 keyId 的轮换窗口、哪些密钥只能留在服务端、KEK 丢失或替换时的可恢复性边界，以及代码尚未覆盖的重加密缺口。
tags: [key-management, sm2, kek, key-rotation, secrets, operations]
sources:
  - id: openwiki-source-ea70eb6c045047448e446296
    resource: repo://.gitignore
  - id: openwiki-source-e119253b3c3737247dc63f2a
    resource: repo://.openwikiignore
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
  - id: openwiki-source-ee3512420182c721e479a06d
    resource: repo://src/manifest.ts
  - id: openwiki-source-98d5ddb014a0fd4d678f6f2a
    resource: repo://tsconfig.json
generated: { by: "openwiki/0.5.2", at: "2026-11-18T07:40:41.930Z" }
verified:
  - by: openwiki/0.5.2
    at: 2026-11-18T07:40:41.930Z
---

# 密钥管理：SM2 密钥环与参数 KEK

密文参数协议本身（算法、载荷格式、AAD、存储字段）见 [参数密文协议](/openwiki/concepts/param-cipher-protocol.md)；本页只回答运维问题：**谁生成、放哪里、怎么轮换、弄丢了会怎样、代码没兜住的部分在哪**。

一句话结论：仓库提供的运维能力只有**一个输出到 stdout 的生成脚本**和**一个读 KEK 环境变量的函数**。SM2 密钥环的组装、轮换窗口的收敛、KEK 轮换的重加密迁移，全部由部署方自己实现；协议层对 KEK 轮换没有任何过渡能力。

## 密钥材料清单

| 材料 | 生成方式 | 变量名 | 格式 | 存放位置 | 谁读取 |
| --- | --- | --- | --- | --- | --- |
| SM2 私钥 | `bun run keys` | `PLUGIN_SM2_PRIVATE_KEY` | hex 字符串 | **仅服务端** env / KMS | 宿主组装 `Sm2Keyring` |
| SM2 公钥 | 同上，或由私钥推导 | `PLUGIN_SM2_PUBLIC_KEY` | hex 字符串 | 前端可公开 | `Sm2Keyring.publicKeys()` 下发 |
| SM2 keyId | 同上，形如 `sm2-YYYY-MM-DD` | `PLUGIN_SM2_KEY_ID` | 字符串 | 服务端与前端都需要 | `keyFor()` 选私钥 |
| KEK | 同上，`randomBytes(32)` 的 hex | `PLUGIN_PARAM_KEK` | 64 个 hex 字符，或解码后 32 字节的 base64 | **仅服务端** env / KMS | `loadParamKekFromEnv` |
| KEK id | 同上，脚本固定输出 `k1` | `PLUGIN_PARAM_KEK_ID` | 字符串，缺省 `k1` | 服务端 | `loadParamKekFromEnv` → 落库进 `cipherKeyId` |
| DEK | 运行时 `randomBytes(16)`，每条记录一个 | 无 | 16 字节 | 只在内存，包裹后随记录落库 | `ParamSecretBox` |

证据：`repo://scripts/generate-keys.ts#L1-L24` `repo://src/crypto.ts#L190-L207` `repo://src/crypto.ts#L218-L241`

**只能留在服务端的三种材料**：SM2 私钥、KEK、未包裹的 DEK。SM2 公钥是唯一可以下发的密钥材料，`publicKeys()` 输出的就是它。DEK 不持久化，丢失只影响单条记录的当次解密调用，可重新加密写入。

## `bun run keys` 到底做了什么

`package.json` 的 `keys` 脚本等于 `bun scripts/generate-keys.ts`。脚本动作只有四步：`generateSm2KeyPair()`、`randomBytes(32).toString('hex')`、用 ISO 日期拼出 keyId、逐行 `console.log` 五个 `KEY=VALUE`（外加首行一条以 `#` 开头的提示注释，共六行输出）。`repo://package.json#L14-L19` `repo://scripts/generate-keys.ts#L15-L24`

由此产生几条必须知道的运维事实：

- **脚本只写 stdout**：不落文件、不设文件权限、不调用任何 KMS API。所谓「结果放服务端 env / KMS」是文件头注释里的操作要求，代码里没有对应实现。私钥与 KEK 会原样出现在终端回滚缓冲、`script`/`tee` 日志、CI 任务日志中，转存动作与擦除责任全在操作者。首行输出是一条 `#` 注释，把整段输出重定向进 env 文件时它会变成一行注释而非变量。`repo://scripts/generate-keys.ts#L1-L24`
- **必须在 Bun 下运行，且直接吃源码**：脚本用无扩展名相对导入 `import { generateSm2KeyPair } from '../src/crypto'`，绕过包入口 `dist` 复用 `src/`，因此 `node` / `tsx` 下通常解析失败。`repo://scripts/generate-keys.ts#L12-L13`
- **一次运行同时产出传输层与落库层的密钥**：SM2 密钥对和 KEK 在同一次执行里各生成一份，无法只生成其中一种。`repo://scripts/generate-keys.ts#L15-L24`
- **`PLUGIN_PARAM_KEK_ID` 是硬编码的 `k1`**：脚本不会按日期或版本生成 KEK id，多代 KEK 在脚本输出里长得完全一样。`repo://scripts/generate-keys.ts#L24`
- **SM2 keyId 只精确到天**：`sm2-${new Date().toISOString().slice(0, 10)}`，同一天生成两对 SM2 密钥会得到相同 keyId，放进同一个密钥环后无法区分，`keyFor()` 只会命中数组里第一把。`repo://scripts/generate-keys.ts#L17` `repo://src/crypto.ts#L84-L89`

**因此最常见的误操作是**：为了轮换 SM2 而重跑 `bun run keys`——这会把 KEK 一起换掉，而 KEK 没有环、没有双读，结果是所有存量密文立刻解不开（返回 `null`，不是报错）。正确做法是把「生成 SM2 密钥对」与「生成 KEK」看成两次独立动作，脚本输出里只需要取其中的行。

发行面与源码面是分开的：包身份是 `@octanttech/plugin-runtime-sdk`（`private: false`，发布到 GitHub Packages），`main` / `types` / `exports` 全部指向 `./dist/index.js` 与 `./dist/index.d.ts`，`files` 白名单只有 `dist`、`examples`、`README.md`。因此 **`keys` 脚本只在源码仓库内可用**：安装 npm 包的下游只拿到 `dist`、`examples`、`README.md`，`scripts/` 不在其内，生成密钥必须回到源码仓库执行 `bun run keys`。它同时也不在 `tsconfig.json` 的 `include`（只含 `./src/**/*.ts` 与 `vitest.config.ts`）里，类型检查不覆盖生成脚本。见 [构建、类型检查与发布](/openwiki/operations/build-release.md)。`repo://package.json#L1-L19` `repo://package.json#L36-L40` `repo://tsconfig.json#L11`

## KEK：编码判定与读取路径

`loadParamKekFromEnv(env = process.env)` 是仓库内**唯一**读取 KEK 的代码。判定顺序：`trim()` → 空则抛 `invalid_key`（消息 `PLUGIN_PARAM_KEK is not configured`）→ 匹配 `^[0-9a-fA-F]{64}$` 就按 hex 解析 → **否则一律按 base64 解析** → 最后要求解码结果恰为 32 字节，否则抛 `invalid_key`（消息 `PLUGIN_PARAM_KEK must decode to 32 bytes`）。`repo://src/crypto.ts#L190-L207`

| 输入形态 | 走的路径 | 结果 |
| --- | --- | --- |
| 64 个 hex 字符（大小写均可） | hex 分支 | 32 字节，接受 |
| 任意其它字符串 | `Buffer.from(raw, 'base64')` | 解码后为 32 字节则接受 |
| 空串 / 只有空白 | 提前抛错 | `invalid_key` |
| 非 hex 且解码后 ≠ 32 字节 | 长度检查 | `invalid_key` |

三点运维含义：

1. **base64 分支没有严格校验**。`Buffer.from(x, 'base64')` 会忽略非法字符、容忍错误填充，因此一个被编辑器截断、换行或混入杂字符的 base64 值，只要恰好解出 32 字节就会被静默接受。此时配置看起来"加载成功"，真正表现是后续每条记录解密都返回 `null`——排障时很容易误判成数据损坏。`repo://src/crypto.ts#L198-L206` `repo://src/crypto.ts#L244-L269`
2. **错误码无法区分配置错误与轮换错误**。SM2 侧「未知 keyId」与 KEK 侧「未配置 / 长度不对」都归到 `ParamCryptoError.code === 'invalid_key'`，日志里必须靠 `message` 才能分辨，否则会把「前端还带着旧 keyId」误读成「KEK 配错了」。`repo://src/crypto.ts#L25-L34` `repo://src/crypto.ts#L87` `repo://src/crypto.ts#L196-L204`
3. **`PLUGIN_PARAM_KEK_ID` 会被 `trim()`，空值回落到 `k1`**：取值逻辑是 `env.PLUGIN_PARAM_KEK_ID?.trim() || 'k1'`。因此只有空白字符的 id 等同于未配置——宿主用该返回值构造 `ParamSecretBox` 时，新记录的 `cipherKeyId` 仍是 `k1`；而多打一个空格不会让存量记录变砖。反过来，大小写或任何非空白字符差异都是不同的 id，会让旧记录解不开。`repo://src/crypto.ts#L206`

脚本输出的是 **hex** 形态；base64 形态的存在意味着 KEK 可以来自 KMS 或外部密钥管理工具的导出值。这条路径在仓库内**没有任何生成、验证或示例代码**，是否需要 base64 完全取决于外部工具——**待确认**。`repo://scripts/generate-keys.ts#L16` `repo://src/crypto.ts#L198-L202`

测试钉住了两种编码的正例、缺失与非法长度：`repo://src/crypto.test.ts#L94-L105`

## SM2 密钥环：轮换窗口是纪律，不是代码

`Sm2Keyring` 构造时接收 `[{keyId, privateKey, publicKey?}]`；不给 `publicKey` 时会用 `sm2.getPublicKeyFromPrivateKey(privateKey)` 现算，所以**轮换时只需要保管私钥**，公钥可随时推导。`repo://src/crypto.ts#L63-L73`

| 行为 | 代码事实 | 运维含义 |
| --- | --- | --- |
| 环内密钥数量 | 构造只校验非空，**不限数量、不按时间淘汰** | 「当前 + 上一把」是部署纪律，不是代码约束 |
| 默认私钥 | 不传 `keyId` 时固定 `keys[0]`；构造参数 `activeKeyId` 被保存但**从不参与选择** | 数组顺序就是语义：调整顺序等于更换默认密钥 |
| 未知 keyId | 抛 `invalid_key`，消息 `unknown SM2 keyId: ...` | 旧私钥一旦移出数组，带旧 keyId 的在途密文立即失败 |
| 公钥下发 | `publicKeys()` 返回**整环**，当前在前 | 前端会同时看到新旧两把，但没有权威的「该用哪把」信号 |
| 过期提示 | `Sm2PublicKeyInfo.staleAfter` 声明了却**从不填充** | 前端拿不到公钥有效期，无法自动收敛轮换窗口 |

证据：`repo://src/crypto.ts#L51-L89` `repo://src/crypto.test.ts#L40-L69`（未知 keyId 用例）

轮换窗口由此有**下界但没有上界**：

- 下界可由协议推出——`assertFreshTimestamp` 默认 ±2 分钟双向窗口，所以切换默认私钥后，旧私钥至少要再保留 2 分钟，才能覆盖「已按旧 `ts` 加密、尚未到达服务端」的密文。`repo://src/crypto.ts#L140-L149`
- 上界无代码依据——前端缓存旧公钥多久、多久重新拉取 `publicKeys()`，仓库内没有任何 TTL、版本号或 `staleAfter` 支撑。**待确认**：前端公钥缓存策略；这个缺口本身记在 [当前已知缺陷](/openwiki/quality/defects.md)。
- 反向风险同样存在：旧私钥留在环里越久，`publicKeys()` 就越会把它继续下发给新客户端，前端可能一直用旧公钥加密。**保留（避免在途失败）与移除（避免旧公钥扩散）在当前实现里无法同时满足**。

## KEK 轮换：没有环，只能重加密

落库层与传输层的关键不对称：SM2 有环，**KEK 没有环**。

- `ParamSecretBox` 的实例绑定**一份** KEK 和**一个** id；`decrypt()` 用记录里的 `cipherKeyId` 去算派生 label `dek-wrap:${cipherKeyId}` 与包裹 AAD `plugin:dek-wrap:v1|key=${cipherKeyId}`，但**不会**按它去挑别把 KEK。`repo://src/crypto.ts#L173-L188` `repo://src/crypto.ts#L250-L256`
- 因此 KEK id 是**密钥的一部分**：换 `PLUGIN_PARAM_KEK` 会解不开旧记录，只换 `PLUGIN_PARAM_KEK_ID`（KEK 不变）同样解不开。测试用「换 id 的盒子」直接断言了 `null`。`repo://src/crypto.test.ts#L84-L92`
- 仓库内**没有**重加密迁移工具、没有按 `cipherKeyId` 分派 KEK 的代码、没有「旧盒解、新盒写」的批处理，也没有相关测试。这是本页要显式标注的缺口，见 [当前已知缺陷](/openwiki/quality/defects.md)。

```mermaid
flowchart TD
  A["确定要轮换哪一层"] --> B{"传输层还是落库层"}
  B -- "SM2 传输层" --> C["生成新密钥对 新 keyId 放在 keyring 首位"]
  C --> D["前端重新拉取 publicKeys"]
  D --> E{"旧私钥还要覆盖在途密文吗"}
  E -- "是" --> D
  E -- "否" --> F["把旧私钥移出 keys 数组"]
  B -- "KEK 落库层" --> G["无 KEK 环 无法双读"]
  G --> H["旧 KEK 加旧 id 逐行解密 新 KEK 加新 id 重新加密"]
  H --> I["写回 valueCipher cipherIv dekWrapped cipherKeyId"]
  I --> J{"全部记录迁移完成"}
  J -- "否" --> H
  J -- "是" --> K["再切换 PLUGIN_PARAM_KEK 与 PLUGIN_PARAM_KEK_ID"]
```

图：两层密钥的轮换路径——SM2 有并行窗口可用，KEK 必须先完成全量重加密才能切换环境变量。

迁移时必须注意两件事，都源自协议实现：

1. **AAD 三元组不落库**。`SecretAadContext` 的 `entitlementId` / `sourcePluginId` / `paramKey` 在加密后不进入任何存储字段，`decrypt(record, context)` 要求调用方另行提供。迁移脚本必须从数据库行身份（授权、插件 id、参数 key）重建 context，而不能从密文本身推导。`repo://src/crypto.ts#L151-L188` `repo://src/crypto.ts#L243-L269`
2. **`cipherKeyId` 即使迁移后仍是唯一线索**，但仓库里没有代码用它选 KEK，所以迁移过程必须自己维护 `id → KEK` 的映射并决定哪些行用哪个盒子解——这正是「KEK 环」缺失导致的额外开发量。

## 可恢复性边界

```mermaid
flowchart TD
  L["密钥丢失或变更"] --> S{"哪一层"}
  S -- "SM2 私钥" --> S1["在途 SM2 密文失败 decrypt_failed"]
  S1 --> S2["已落库密文不受影响 仍可正常读取"]
  S -- "SM2 keyId 移出环" --> S3["携带该 keyId 的请求失败 unknown SM2 keyId"]
  S -- "KEK 丢失" --> K1["全部存量密文永久不可读"]
  S -- "KEK 替换未迁移" --> K2["旧记录全部返回 null"]
  S -- "仅 KEK id 变更" --> K3["旧记录同样返回 null id 参与派生与 AAD"]
  S -- "AAD 三元组变更" --> K4["即使 KEK 正确也无法解密"]
```

图：两层密钥的失效边界——传输层事故影响在途请求，落库层事故影响全量存量数据。

| 事件 | 已落库密文 | 在途 SM2 密文 | 可否恢复 |
| --- | --- | --- | --- |
| SM2 私钥丢失（无备份） | 不受影响 | 全部失败 | 换新密钥对即可，存量数据无需处理 |
| SM2 私钥从环里移除 | 不受影响 | 带旧 keyId 的请求失败 | 把私钥放回环即恢复 |
| **KEK 丢失** | **永久不可读** | 不受影响 | **不可恢复**：DEK 只被 KEK 包裹，没有 escrow、备份或恢复代码 |
| KEK 被替换但旧值已销毁 | 永久不可读 | 不受影响 | 不可恢复 |
| KEK 被替换但旧值保留 | 迁移前为 `null` | 不受影响 | 可用旧 KEK 重加密恢复 |
| 仅 `PLUGIN_PARAM_KEK_ID` 变更 | 旧记录为 `null` | 不受影响 | 把 id 改回旧值即恢复 |
| `entitlementId` / `sourcePluginId` / `paramKey` 变更 | 旧记录为 `null` | 不受影响 | 不可恢复（AAD 不匹配） |

证据：`repo://src/crypto.ts#L173-L188` `repo://src/crypto.ts#L218-L269` `repo://src/crypto.test.ts#L73-L92`

结论性的运维规则：**KEK 是唯一没有退路的密钥**。SM2 私钥可以随时换（只影响在途请求），KEK 一旦丢失或未迁移就替换，等于永久销毁所有已录入的 App Secret / Token。KEK 必须有离线备份，且备份的是「KEK 字节 + 对应 id」这一对值。仓库里没有任何代码强制或提示这件事。

另外一条容易被忽略的持久化风险：`cipherKeyId`、`cipherIv`、`valueCipher`、`dekWrapped` 都是文本列，且全部逐字参与解析或密码学计算（`cipherKeyId` 甚至参与密钥派生与 AAD）。任何列长度截断、`TRIM`、大小写规范化、排序规则变更，都会让对应记录返回 `null`。迁移或清洗数据时这几列必须视为不透明字节序列。`repo://src/crypto.ts#L151-L164` `repo://src/crypto.ts#L234-L256`

## 哪些值算密钥：以 manifest 声明为界

密钥治理的入口不在 crypto 模块，而在插件 manifest：只有 `params[].kind === 'secret'` 的参数才应当走密文链路。

- `kind` 是必填枚举 `plain | secret`，没有默认值——避免「以为存了密文其实存了明文」。`repo://src/manifest.ts#L39-L45`
- `secret` 参数**不允许 `default`**，schema 层直接报错。`repo://src/manifest.ts#L55-L58`
- `secret` 参数必须同时出现在 `permissions.secrets` 里，反向也校验（`permissions.secrets` 里的每项都要有对应的 `secret` 参数），v2 与 v4 两套校验各有一份相同规则。`repo://src/manifest.ts#L186-L210` `repo://src/manifest.ts#L443-L459`
- `envKey` 只是把参数映射到大写环境变量名的声明，SDK 侧无消费代码，注入动作属宿主职责。`repo://src/manifest.ts#L50-L53`

示例：`repo://examples/fast-example/plugin.json#L10-L20`。SDK 只保证「声明一致」，真正的加密发生在宿主调用 `ParamSecretBox` 时；篡改 manifest 里 `secret` 的语义不需要改任何密码学代码，因此发布前必须靠 `validatePluginManifest` / `validateUnifiedPluginManifest` 拦住。

## 密钥卫生：仓库层面只挡住了一半

- `.openwikiignore` 明确把 `.env`、`.env.*`、`*.pem`、`*.hex`、`*.key`、`*.sqlite*`、`data/`、`backups/`、`logs/` 排除在文档 agent 的读写之外——这是**文档工具**的边界，注释也写明「只约束文档 agent，不影响 git」。`repo://.openwikiignore#L1-L17`
- `.gitignore` 只包含 `node_modules`、`dist`、`.turbo`、`*.log`、`.DS_Store`，**没有 `.env` / `*.pem` / `*.key`**。因此 git 层面没有阻止把密钥文件提交进仓库，唯一防线是人工 review。`repo://.gitignore#L1-L5`
- 仓库内不存在 `.env.example`，也没有说明「哪些变量必须注入」的示例文件（`.openwikiignore` 为 `.env.example`、`.env.middleware.example`、`.env.server.ssh.example` 留了白名单例外，但这些文件本身都不存在）。`README.md` 的开发命令也只列了 `bun run check-types` 与 `bun run test`，既没提 `keys` 也没有变量清单。变量清单只能从代码与本文档获得。`repo://.openwikiignore#L3-L7` `repo://README.md#L25-L31`

配套的日常纪律：日志与工单里只写变量名和格式，不写值；`bun run keys` 的输出不要留在共享 shell 历史或 CI 日志里；KEK 与私钥的值不要出现在提交、PR 描述或缺陷记录中。

## 上线前自检清单

1. `PLUGIN_PARAM_KEK` 是否恰好解析为 32 字节（hex 64 字符，或 base64 解码后 32 字节）？用 `loadParamKekFromEnv` 在启动路径上做一次显式校验，别等到第一条写入后才发现。`repo://src/crypto.ts#L190-L207`
2. `PLUGIN_PARAM_KEK_ID` 是否与存量记录的 `cipherKeyId` 一致？默认 `k1`，脚本也只输出 `k1`——如果手工改过 id，旧记录已经解不开。id 两端空白会被 `trim()` 掉，只有空白则回落到 `k1`。`repo://src/crypto.ts#L206` `repo://scripts/generate-keys.ts#L24`
3. KEK 是否有离线备份，备份是否记录了对应 id？这是唯一不可恢复的材料。
4. `Sm2Keyring` 的 `keys[0]` 是否是当前应下发的私钥？顺序即语义。`repo://src/crypto.ts#L84-L89`
5. 环里是否有超过两把私钥、是否有已不该下发的旧公钥通过 `publicKeys()` 继续暴露？`repo://src/crypto.ts#L75-L82`
6. 前端是否会带 `keyId`？不带的客户端永远只用 `keys[0]`，切换默认私钥时会立刻失败。`repo://src/crypto.ts#L84-L85`
7. 若刚做过 KEK 轮换，是否已完成全量重加密并抽查过 `decrypt` 返回值（`null` 而不是异常）？`repo://src/crypto.ts#L243-L269`

## 测试覆盖与未覆盖部分

`src/crypto.test.ts` 中与密钥治理直接相关的用例：`repo://src/crypto.test.ts#L22-L105`

| 被钉住的行为 | 位置 |
| --- | --- |
| 公钥加密 / 私钥解密往返，`publicKeys()` 只暴露环内 keyId | `repo://src/crypto.test.ts#L23-L38` |
| 未知 keyId 抛 `unknown SM2 keyId`；错误私钥解密失败 | `repo://src/crypto.test.ts#L40-L69` |
| 换 KEK id 的盒子解不开旧记录 | `repo://src/crypto.test.ts#L84-L92` |
| `PLUGIN_PARAM_KEK` 的 hex / base64 / 缺失 / 非法长度 | `repo://src/crypto.test.ts#L94-L105` |

没有用例覆盖、因而改动时不会有回归保护的部分：**多把私钥的轮换窗口**（环里放两把、按 keyId 分别解密）、**只改 `PLUGIN_PARAM_KEK_ID` 的后果**、**KEK 重加密迁移流程**、以及 **base64 输入损坏但仍解出 32 字节的静默接受**。这些缺口统一记在 [当前已知缺陷](/openwiki/quality/defects.md)。

## 相关页面

- 密文协议的算法与存储字段：[插件参数密文协议](/openwiki/concepts/param-cipher-protocol.md)
- 密钥在一次写入/读取链路中的位置：[密文参数全生命周期](/openwiki/workflows/param-secret-lifecycle.md)
- 密钥如何进入宿主运行环境：[宿主平台集成](/openwiki/integrations/host-platform.md)
- 脚本、tag 与分发面：[构建、类型检查与发布](/openwiki/operations/build-release.md)
- 密文相关缺陷记录：[当前已知缺陷](/openwiki/quality/defects.md)
- 自实现 SM4/GCM 的向量校验：[SM4 分组与 GCM 模式](/openwiki/architecture/sm4-gcm-implementation.md)
