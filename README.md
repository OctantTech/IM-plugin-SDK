# IM Plugin SDK

InteMatrix 插件开发者 SDK。提供插件 manifest 校验、工具/Provider/Runtime 定义、脚本协议与宿主 API 类型。

私有发布在 GitHub Packages（`npm.pkg.github.com`，仅组织成员可读）：

```bash
# ~/.npmrc
# @octanttech:registry=https://npm.pkg.github.com
# //npm.pkg.github.com/:_authToken=<GITHUB_TOKEN>
bun add @octanttech/plugin-runtime-sdk@^1.2.4
```

```ts
import { definePlugin, defineTool } from '@octanttech/plugin-runtime-sdk';
```

## 目录

- `src/manifest.ts` — 插件 manifest 与统一校验
- `src/dependencies.ts` — 依赖声明/解析
- `src/crypto.ts`, `src/sm4.ts` — 插件参数密文协议
- `examples/` — fast/pro 插件示例

## 开发

```bash
bun install
bun run check-types
bun run test
```

## 多语言元数据（i18n）

v2 / v4 manifest 可在 `plugin.json` 顶层声明 `i18n`，按 locale 块提供展示文案：

```json
{
  "i18n": {
    "en": {
      "displayName": "Document Parser",
      "description": "Parse PDF / DOCX into Markdown",
      "params": {
        "apiToken": { "label": "API Token", "description": "Used for authentication" }
      }
    }
  }
}
```

- locale 键支持 `en` / `en-US` / `zh-cn` / `zh-TW` 等；
- locale 块支持 `displayName`、`name`、`title`、`description`、`summary` 及 `params` 文案；
- 平台当前要求所有新插件版本提供 `i18n.en`；`PLUGIN-en.md` 与 `REPORT-en.md` 属于平台包文档，不在 manifest schema 内。

## 宿主能力（hostApis）

`capabilities.hostApis` 声明插件需要的宿主 API，当前允许：

`files`、`exec`、`secrets`、`apiKeys`、`events`、`runtime`、`llm`、`cache`、`storage`、`billing`、`notify`

`llm` 面向云函数：宿主注入 `ctx.llm.chatCompletions()` / `ctx.llm.listModels()`，用于官方 LLM
中转、按 token 计费等场景（见 `src/cloud-function.ts`）。SDK 只校验枚举，具体能力由宿主实现。

## e2e 参数（SSH 私钥）

插件在 `plugin.json` 声明 `params[].kind = "e2e"`，安装脚本调用 runner 内置 CLI 生成 per-install 密钥对：

```bash
imx-e2e-keygen --out "$IMX_E2E_DIR"
# 生成 e2e-private.pem（0600）与 e2e-public-key.json
```

运行时用私钥解密平台下发的信封：

```ts
import { decryptPluginE2eParam } from '@octanttech/plugin-runtime-sdk';

const envelope = JSON.parse(params.sshPrivateKey);
const pem = await readFile(`${process.env.IMX_E2E_DIR}/e2e-private.pem`, 'utf8');
const sshKey = decryptPluginE2eParam(pem, envelope, { paramKey: 'sshPrivateKey' });
```

SSH 用完立即删除临时文件并限制权限；平台服务不持有私钥。
