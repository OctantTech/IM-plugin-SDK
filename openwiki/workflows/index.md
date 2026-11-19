# 文件

- [工作流：manifest 校验与打包准入](manifest-validation.md)
- [工作流：密文参数的全生命周期](param-secret-lifecycle.md) - 端到端串联参数密文：前端取公钥并 SM2 加密 → 服务端按 keyId 解密并校验载荷与时间窗（nonce 由 API 层负责）→ ParamSecretBox 信封加密落库 → 读取时解包 DEK 并解密，并标出各阶段失败分支与 AAD 绑定导致的迁移约束。
- [工作流：从安装点击到依赖安装计划](plugin-install-resolution.md) - 端到端说明用户点击安装后宿主如何调用 resolveDependencyGraph：需要准备哪三类输入（rootId、CatalogLookup、ownedPluginIds）、解析循环的六个阶段各自何时失败于哪个错误码，以及 order/lock/billing/warnings 四个产物分别由谁消费。宿主侧扣费、写库、执行安装属于 InteMatrix-Background，本页标为待确认。
