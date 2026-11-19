# 文件

- [示例工程：fast-example 与 pro-example](example-plugins.md) - 逐个拆解 examples/fast-example 与 examples/pro-example 的 manifest 字段意图、PLUGIN.md 文档纪律、hello.py 与 install/verify/build/test 脚本的真实行为，给出「v2 可通过、v4 不适用」的校验结论，并记录示例相对“新上架只接受 v4”契约的滞后。
- [与宿主平台（IM-Plugin-Platform / InteMatrix-Background）的契约](host-platform.md) - 以 @octanttech/plugin-runtime-sdk（v1.0.0，仅 dist 入口的 ESM 私有包）为 SDK 承诺面，逐项拆开宿主实现面：包扩展名与 kind 的两道独立闸门、安装入口只能由用户点击、v4 hostApis 与 sandbox runtime 声明、依赖 lock 与扣费的分工、SM2 私钥/KEK 的托管边界，以及必须逐字对齐的跨端常量。
