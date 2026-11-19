# IM-plugin-SDK OpenWiki 维护说明

本文件是 OpenWiki 的用户 brief（控制元数据），不是文档页面，init/update 时不要改写它。
本仓库是 InteMatrix 插件开发者 SDK（`@intematrix-background/plugin-sdk`）：插件 manifest 校验、工具/Provider/Runtime 定义、脚本协议与宿主 API 类型、插件参数密文协议。

每次 `openwiki code --init` / `openwiki code --update` 都按下面三条主线维护，缺一不可。

## 主线 1：代码当前实现

写清楚这个仓库**现在真正怎么跑**：`src/` 各模块职责（manifest / dependencies / crypto / sm4 / index）、manifest schema 与校验规则、依赖声明与解析、参数密文协议（国密 SM2/SM4 的密钥与编码格式、与宿主侧 `InteMatrix-Background` 的互操作约束）、`examples/fast-example` 与 `pro-example` 的用法、构建与发布方式（`bun add github:...#tag`）、类型导出面、测试现状。以代码与测试为准，不要照抄 README。

## 主线 2：业务内容

写清楚这个仓库承载**什么业务**：插件 SDK 面向谁、插件开发者如何定义一个插件（manifest 字段、权限/凭据、工具与 Provider、runtime 与生命周期钩子）、插件如何被宿主平台加载与执行、参数密文协议的安全目标（谁能解密、密钥轮换）、版本与兼容策略、对宿主平台（IM-Plugin-Platform）的契约承诺。业务规则必须有代码或仓库文档证据，没有证据的只标「待确认」。

## 主线 3：缺陷与 Bug 记录（必须有两页）

- `/openwiki/quality/defects.md` —— **当前已知缺陷（Open Defects）**。证据来源：
  - 代码里的 `TODO` / `FIXME` / `HACK` / `XXX` / `@deprecated`，边界校验缺失、异常被吞、硬编码、协议实现与文档不一致的地方；
  - 被 `.skip` / `.only` / 注释掉的测试，与实现不一致或已失效的测试；
  - 密文协议实现风险（SM4 填充/MAC、密钥派生、随机源、编码格式）与跨语言/跨端互操作风险；
  - manifest/依赖校验的兼容性缺口（semver 边界、缺字段、未知字段处理）；
  - 版本发布与示例工程可能踩的坑（示例依赖、tag 与 SDK 版本漂移）。
- `/openwiki/quality/bug-history.md` —— **历史 Bug 修复记录**。用 `git log` / `git log -S` 还原 `fix:` / `fix(scope):` / `修复` / `hotfix` 类提交：问题现象 → 根因 → 修复方式 → 回归风险与相关测试/提交哈希。只写提交和代码能证明的内容。

### 记录格式（两页统一，逐条写全）

| 字段 | 要求 |
| --- | --- |
| ID | 稳定编号 `DEF-001` / `BUG-001`，已有编号不要改 |
| 严重级别 | P0 / P1 / P2 / P3，附一句判断理由 |
| 现象 | 触发条件 + 实际表现，不要只写结论 |
| 影响范围 | 哪些模块 / API / 示例 / 宿主集成受影响 |
| 证据 | `repo://path/to/file.ts#L10-L40` 或提交哈希 |
| 状态 | open / fixed / wontfix / 待确认 |
| 建议动作 | 修复方向或验证方式 |

- 两页顶部先给摘要：当前共 N 条、P0/P1 各多少条、最近核对时间。
- 已修复的移入 bug-history（或标 fixed 并注明修复提交），**不要直接删除记录**；历史记录只追加。
- 每次 update 重新核对：新增新发现项，已修复项改状态，失效项标 wontfix 并写原因。

## 结构与写作约定

- 中文（zh-CN）撰写；代码标识符、路径、命令、接口名保持原文。
- 新页面放在 `/openwiki/quality/` 下；不要重命名或删除已有页面与 `quickstart.md`。
- `quickstart.md` 的任务路由表必须能直接跳到「缺陷记录」和「历史 Bug 记录」两页。
- 页面之间用相对链接互相引用，不要重复大段内容；Front matter 按 OpenWiki/OKF 规范写。
- 只写有证据的结论；不要读取或记录 `.env*`、密钥、Token 等敏感值。
