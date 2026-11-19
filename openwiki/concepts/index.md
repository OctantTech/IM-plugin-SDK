# 文件

- [依赖声明、版本解析与统一计费模型](dependency-and-billing-model.md) - 解释插件依赖嵌套的业务语义：manifest 里的 semver 范围如何经 BFS 解析成精确版本 lock 与「依赖先装」的拓扑安装顺序，环/深度/节点上限与版本冲突取交集策略如何失败，可选依赖为何只告警，以及 licenseType（free/perpetual/install_pack/subscription）如何决定 totalCents 与 perInstallConsumption——并记录规则注释与测试行为不一致之处。
- [manifest 字段与 capabilities 参考](manifest-and-capabilities.md) - 按字段分组列出插件 plugin.json 两代 schema（v2 的 pro/fast 与 v4 统一插件）的完整字段、默认值、上限与取值范围，标注跨字段不变量、v2→v4 的字段增删（kind/fs 消失、install 必填、新增 capabilities/scope/pricing）以及校验函数的返回形态。
- [插件参数密文协议（SM2 传输 + SM4-GCM 信封）](param-cipher-protocol.md) - 插件参数密文协议的安全目标与编码常量：前端用带 keyId 的 SM2 公钥加密 {pluginId,key,value,ts}，服务端按 keyId 解密并校验结构与 ±2 分钟时间窗；落库用随机 DEK 的 SM4-GCM 信封加密值、KEK 包裹 DEK，AAD 绑定 entitlementId/sourcePluginId/paramKey，并给出存储字段格式、错误语义与 keyId 轮换边界。
- [插件业务模型：Pro / Fast 与统一插件](plugin-model.md)
