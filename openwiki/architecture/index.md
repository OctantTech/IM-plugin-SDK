# 文件

- [仓库总览与模块地图](overview.md) - IM-plugin-SDK 是以 @octanttech/plugin-runtime-sdk 发布的、带构建的纯 TypeScript ESM 包：src 下 manifest / dependencies / crypto / sm4 四个模块经 src/index.ts 统一出口，bun build 产出 dist/index.js、tsc 产出类型声明；本文给出模块职责、引用方向、外部运行时依赖的介入点与构建/发布形态。
- [类型导出面与公共 API](public-api-surface.md) - 以 src/index.ts 的 4 行 export * 与 package.json 的 dist 入口映射为唯一依据，逐条列出 @octanttech/plugin-runtime-sdk 对外暴露的 40 个运行时符号与 20 个纯类型符号，说明 v2/v4 两代 manifest 契约并存的导出面，并记录 README 宣传但代码中不存在的 definePlugin / defineTool。
- [自实现 SM4 分组与 GCM 模式](sm4-gcm-implementation.md) - 说明 src/sm4.ts 为什么不用运行时内置的 sm4-gcm、SM4 密钥扩展与轮函数的实现要点、GCM 的 GHASH/CTR/J0（含非 96 位 IV 分支）与常量时间 tag 校验，以及国标向量与 NIST AES 向量双向验证覆盖了哪些路径、哪些分支仍无独立测试。
