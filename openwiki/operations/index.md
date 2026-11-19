# 文件

- [构建、类型检查与发布](build-release.md) - 当前发布链路是「先 bun build 出单文件 ESM dist/index.js（external semver/sm-crypto/zod）+ tsc -p tsconfig.build.json 只出 .d.ts」，再由 publish.yml 在 v* tag 上校验 tag 与 package.json 版本一致后 npm publish 到 GitHub Packages；本文逐步核对 workflow 的步骤顺序、权限与 registry，并指出「发布前从未执行构建导致 dist 缺失」这一阻断性风险。
- [密钥管理：SM2 密钥环与参数 KEK](key-management.md) - 运维视角的密钥治理：bun run keys 生成的五个变量各自含义与格式、PLUGIN_PARAM_KEK 的 64 位 hex 与 base64 两种编码判定、PLUGIN_SM2_KEY_ID 与 PLUGIN_PARAM_KEK_ID 两套 keyId 的轮换窗口、哪些密钥只能留在服务端、KEK 丢失或替换时的可恢复性边界，以及代码尚未覆盖的重加密缺口。
