---
type: implementation-notes
title: 自实现 SM4 分组与 GCM 模式
description: 说明 src/sm4.ts 为什么不用运行时内置的 sm4-gcm、SM4 密钥扩展与轮函数的实现要点、GCM 的 GHASH/CTR/J0（含非 96 位 IV 分支）与常量时间 tag 校验，以及国标向量与 NIST AES 向量双向验证覆盖了哪些路径、哪些分支仍无独立测试。
tags: [sm4, gcm, cryptography, ghash, test-vectors, implementation-notes]
verified:
  - by: openwiki/0.5.2
    at: 2026-11-12T08:50:59.286Z
sources:
  - id: openwiki-source-e6509e1fe62e435df9208376
    resource: repo://src/crypto.ts
  - id: openwiki-source-c601fa2fe36d467123567e82
    resource: repo://src/sm-crypto.d.ts
  - id: openwiki-source-5e670a50335f45092917c66c
    resource: repo://src/sm4.test.ts
  - id: openwiki-source-64ec8f980237b1cde002988e
    resource: repo://src/sm4.ts
generated: { by: "openwiki/0.5.2", at: "2026-11-12T08:50:59.286Z" }
---

# 自实现 SM4 分组与 GCM 模式

`src/sm4.ts` 是整个仓库唯一**零依赖**的模块：头部只有注释和常量，没有任何 `import`，因此它是引用树的叶子；上层只有 `src/crypto.ts` 通过 `sm4GcmEncrypt` / `sm4GcmDecrypt` 使用它。`repo://src/sm4.ts#L1-L7` `repo://src/crypto.ts#L16-L20`

本页只讲算法层与它的验证边界。信封格式、AAD 绑定什么、密钥怎么轮换，见 [参数密文协议](/openwiki/concepts/param-cipher-protocol.md)。

## 为什么不用现成实现

运行时自带的 OpenSSL 绑定（Bun / Node 的 `crypto`）**不提供 `sm4-gcm`**，而密文协议明确要求「SM2 传输 + SM4-GCM 落库」。可选方案有三个，代码选择了第三个：

| 方案 | 结论 |
| --- | --- |
| 用运行时的 `createCipheriv('sm4-gcm', ...)` | 不可用，运行时没有该算法 |
| 用 `sm-crypto` 的 `sm4` | 不可用：该依赖只用于 SM2/SM3；`src/sm-crypto.d.ts` 把 `sm4` 一律声明为 `unknown`，说明它没有被纳入使用面 |
| 自实现分组 + GCM | 采用：无原生依赖，服务端与测试共用同一份实现 |

`repo://src/sm-crypto.d.ts#L1-L20` `repo://package.json#L16-L20`

自实现带来的直接要求是**必须被独立验证**，于是测试采用「两条独立证据链」的策略：SM4 分组层用国标向量，GCM 层用 NIST 的 AES-GCM 向量（把 AES-128-ECB 当作注入的分组原语）。两条链一起错到互相抵消的概率被压到很低。

## 分组层：常量、密钥扩展、轮函数

### 常量表

- `SBOX`：256 字节 S 盒常量数组，`tau` 按大端序对 32 位字的四个字节分别查表。`repo://src/sm4.ts#L9-L26` `repo://src/sm4.ts#L41-L49`
- `FK`：4 个系统参数常量，密钥扩展时与 key 的 4 个字异或。`repo://src/sm4.ts#L28`
- `CK`：不写死 32 个常量，而是按国标公式 `CK_ij = (4i + j) * 7 mod 256` 在模块加载时算出，再按大端拼成 32 位。这既省掉手抄错常量的风险，也让公式本身成为可核对点。`repo://src/sm4.ts#L30-L35`

### 密钥扩展 `sm4KeySchedule`

输入必须 16 字节，否则抛裸 `Error('SM4 key must be 16 bytes')`；输出 `Uint32Array(32)` 轮密钥。流程是标准 K 扩展：`K[0..3] = MK[0..3] ^ FK`，然后 32 轮 `K[i+4] = K[i] ^ T'(K[i+1] ^ K[i+2] ^ K[i+3] ^ CK[i])`。实现用一个长度 4 的环形缓冲 `tmp` 覆盖写，因此内存是 O(1) 而不是保留 36 个字。`repo://src/sm4.ts#L78-L92`

轮函数分两个：`t`（线性变换用 `rotl 2/10/18/24`，加解密用）与 `tPrime`（用 `rotl 13/23`，仅密钥扩展用）。两者的共同前置是 `tau`。`repo://src/sm4.ts#L37-L59`

### 加解密 `cryptBlock`

加密与解密**共用一个循环**，唯一差别是轮密钥取用顺序：`decrypt ? rk[31 - i] : rk[i]`。这正是 SM4 的设计——解密结构相同、密钥倒序。轮状态存在 `Uint32Array(36)` 里，最后按 `x[35]`、`x[34]`、`x[33]`、`x[32]` 的**逆序**写回输出，也就是反序变换 R。`repo://src/sm4.ts#L94-L105`

两条对外原语 `sm4EncryptBlock` / `sm4DecryptBlock` 只是「先扩展密钥再调 `cryptBlock`」的薄封装——这一点对性能有实际后果，见下文「密钥调度的成本」。

## GCM 层：把分组原语作为参数注入

GCM 不直接绑定 SM4，而是接收 `type BlockCipher = (block: Uint8Array) => Uint8Array`，即任意 16 字节分组**加密**函数：

```ts
export function gcmEncrypt(
	encryptBlock: BlockCipher,
	iv: Uint8Array,
	plaintext: Uint8Array,
	aad: Uint8Array = new Uint8Array()
): { ciphertext: Uint8Array; tag: Uint8Array }
```

`repo://src/sm4.ts#L117` `repo://src/sm4.ts#L182-L219`

这个注入点有且只有两个用途：

1. **测试可达性**：`src/sm4.test.ts` 传入一个基于 `node:crypto` 的 `aes-128-ecb` 封装，从而可以用 NIST 的 AES-GCM 向量单独验证 GHASH/CTR/J0 而不依赖 SM4 是否正确。`repo://src/sm4.test.ts#L30-L37`
2. **生产封装**：`sm4GcmEncrypt` / `sm4GcmDecrypt` 用闭包 `(block) => sm4EncryptBlock(key, block)` 把密钥绑进去，对上层呈现为普通的 key/iv/ct/tag 接口。

注意 GCM 解密侧**只用分组加密**（CTR 与 GHASH 都只需要正向原语），这一点由签名体现：`gcmDecrypt` 也只接受 `encryptBlock`，`sm4DecryptBlock` 在生产路径上完全没被用到。

### 控制流

```mermaid
flowchart TD
  A["进入 gcmDecrypt(encryptBlock, iv, ct, tag, aad)"] --> B["H = encryptBlock(全零 16 字节)"]
  B --> C{"iv.length === 12 ?"}
  C -- "是" --> D["J0 = iv 后接 0x00000001"]
  C -- "否" --> E["J0 = GHASH(H, 空 AAD, iv || 零填充 || len(iv) 比特)"]
  D --> F["S = GHASH(H, aad, ciphertext)"]
  E --> F
  F --> G["expected = encryptBlock(J0) XOR S"]
  G --> H{"tag 长度相等且逐字节 XOR 累加为 0 ?"}
  H -- "否" --> I["返回 null，不产出任何明文"]
  H -- "是" --> J["counter 从 J0 起每块 inc32 后取 keystream"]
  J --> K["返回 plaintext"]
```

图：`gcmDecrypt` 的控制流——**先验 tag、后解明文**，认证失败时明文从未被构造出来。

### J0 与两处重复的逻辑

`gcmEncrypt` 与 `gcmDecrypt` 各写了一遍完全相同的 J0 计算，没有抽成公共函数：`repo://src/sm4.ts#L192-L204` `repo://src/sm4.ts#L230-L241`

- **96 位 IV（快路径）**：`J0 = IV || 0x00000001`。
- **其他长度 IV（通用分支）**：`J0 = GHASH(H, {}, IV || 0…0 || [len(IV)]_64)`。实现方式是开一个 `ceil(len/16)*16 + 16` 字节的缓冲，把 IV 拷进去、把 `iv.length * 8` 的大端 64 位长度写进最后 8 字节，再喂给 `ghash`；中间的空隙天然为零。`ghash` 自己会再追加一个长度块，那个块里 AAD 长度为 0、数据长度为缓冲长度——因此语义上就是「对 IV 做一次 GHASH」。

生产路径永远走快路径：`ParamSecretBox.encrypt` 用 `randomBytes(12)` 生成 IV，解包 DEK 时也用 12 字节 wrap IV。因此通用分支在生产中不可达，只对「外部传入非 96 位 IV」的调用者有意义。`repo://src/crypto.ts#L218-L233`

### 计数器 `inc32`

`inc32` 从第 15 字节往前加，最多进位到第 12 字节（即只递增低 32 位），提前 `break` 退出，符合 GCM 对 `inc32` 的定义。加解密都在「先 inc32、再加密计数器」的次序上，与标准一致（第一个数据块用 `inc32(J0)`）。`repo://src/sm4.ts#L171-L176` `repo://src/sm4.ts#L207-L214`

### GHASH

`ghashMul` 是 128 次迭代的朴素移位乘（bit-serial）：`a` 的第 i 个**最高位优先**比特决定是否把 `v` 异或进 `z`；每轮 `v` 右移一位，若移出的最低位为 1 则再异或 `R = 0xe100000000…0`（实现上就是 `v[0] ^= 0xe1000000`，因为高 32 位恰好承载 bit 0/8/16/24）。`repo://src/sm4.ts#L119-L147`

`ghash` 的组织方式是「先 AAD、后密文、最后长度块」：`feed` 对每段数据按 16 字节分块，**每段各自零填充到块边界**（AAD 的尾巴不会和密文的首块拼在一起），每块先与累加器 `y` 异或再做乘法；最后构造 16 字节长度块——前 8 字节是 `aad.length * 8`、后 8 字节是 `ciphertext.length * 8`，用 `BigInt` 计算以避免 32 位溢出。`repo://src/sm4.ts#L149-L169`

### tag 校验与失败语义

- tag 输出固定 16 字节，没有截断 tag（`tagLength`）的参数。
- 校验分两步：先比长度，`expected.length !== tag.length` 直接返回 `null`；再对 16 字节做 `diff |= expected[i] ^ tag[i]` 的**全量 XOR 累加**，不提前 return，因此比较时间与 tag 内容无关（常量时间比较）。`repo://src/sm4.ts#L242-L248`
- 失败语义是**返回 `null` 而不是抛异常**，注释写明理由：让 API 层能给统一错误、不泄露细节。上层 `ParamSecretBox.decrypt` 正是据此把「解包失败 / 解开但 tag 不符 / 结构损坏」全部收敛成 `null`。`repo://src/sm4.ts#L221-L228` `repo://src/crypto.ts#L243-L269`
- 与之不一致的是长度校验：`sm4KeySchedule` 与 `cryptBlock` 抛的是裸 `Error`，不是上层错误体系里的 `ParamCryptoError`。这个不一致记录在 [缺陷记录](/openwiki/quality/defects.md)，它也被 [公共 API](/openwiki/architecture/public-api-surface.md) 引用为错误语义断层。

## 状态与不变量

| 不变量 | 依据 |
| --- | --- |
| 模块无状态：`CK` 是唯一的模块级计算产物，其余全部是函数内的局部缓冲 | `repo://src/sm4.ts#L30-L35` |
| 密钥、分组长度必须精确为 16 字节，否则抛错 | `repo://src/sm4.ts#L78-L79` `repo://src/sm4.ts#L94-L95` |
| 认证先于解密：tag 不符时明文不会被计算 | `repo://src/sm4.ts#L242-L258` |
| 解密不修改入参（`j0.slice()` 得到 counter，输出写入新数组） | `repo://src/sm4.ts#L205-L214` |
| IV 的随机性与唯一性由调用方负责，本模块不做任何校验 | `repo://src/crypto.ts#L218-L227` |

最后一条是重要的使用约束：`gcmEncrypt` 对 `iv` 长度没有任何检查——传 0 字节 IV 也会走通用分支算出一个 J0。GCM 的安全性完全依赖「同一密钥下 IV 不重复」，这个责任在 `ParamSecretBox`（每条记录 `randomBytes(12)`，DEK 也是每次 `randomBytes(16)` 新生成）。

## 密钥调度的成本

`sm4EncryptBlock(key, block)` 内部每次都重新跑 `sm4KeySchedule`，它没有缓存、也不接受预扩展的轮密钥。而 `sm4GcmEncrypt` 的闭包是 `(block) => sm4EncryptBlock(key, block)`，GCM 对**每个计数器块**（以及 H、J0）都要调用一次闭包，于是一次加密的密钥扩展次数是 `2 + ceil(len/16)` 左右，而不是 1 次。`repo://src/sm4.ts#L107-L113` `repo://src/sm4.ts#L264-L281`

对插件参数这种长度（几十字节到几 KB）的场景，这是可接受的常数开销；但如果将来用它加密大对象，优化点很明确——把 `sm4KeySchedule` 提到闭包外，或在 `BlockCipher` 之上加一层接受 `rk` 的变体。`sm4KeySchedule` 目前已经是导出符号，所以这条优化不需要改公开 API 形态。

## 测试向量覆盖：哪些路径被钉住，哪些没有

`src/sm4.test.ts` 共三个 `it`，形成两条证据链。`repo://src/sm4.test.ts#L20-L72`

| 被测路径 | 向量来源 | 断言内容 |
| --- | --- | --- |
| `sm4EncryptBlock` / `sm4DecryptBlock`，key 与明文同为 `0123456789abcdeffedcba9876543210` | GB/T 32907-2016 标准向量 | 密文必须是 `681edf34d206965e86b3e94f536e4246`，且解密回原文。这一条同时覆盖了 S 盒、`CK` 公式、密钥扩展、`t`、反序变换。`repo://src/sm4.test.ts#L20-L28` |
| `gcmEncrypt`，空明文 + 空 IV 前缀（全零 key/iv） | NIST AES-GCM（AES-128，96 位 IV） | tag 必须是 `58e2fccefa7e3061367f1d57a4e7455a`；这一条把 `H` 与 `GHASH` 的纯 tag 路径钉住。`repo://src/sm4.test.ts#L39-L44` |
| `gcmEncrypt` + `gcmDecrypt`，16 字节全零明文 | 同上 | ciphertext `0388dace…`、tag `ab6e47d4…`，并断言解密往返；覆盖 `inc32(0)` 与单块 CTR。`repo://src/sm4.test.ts#L46-L55` |
| `sm4GcmEncrypt` / `sm4GcmDecrypt` 的 SM4 封装 | 自造用例（非标准向量） | 往返（含中文明文与 `plugin:param:v1` AAD）、翻转密文首字节后返回 `null`、换 AAD 后返回 `null`。`repo://src/sm4.test.ts#L57-L72` |
| 端到端信封：`valueCipher` 被篡改、换 KEK 解不开 | `src/crypto.test.ts` | `ParamSecretBox.decrypt` 返回 `null`，不抛异常。`repo://src/crypto.test.ts#L84-L92` |

### 当前无独立测试覆盖的分支

下面这些分支在代码里存在，但没有任何一条测试用例单独打到它们——改动这些区域时不能指望 `bun run test` 报错：

- **非 96 位 IV 的 J0 分支**（`iv.length !== 12`）：`gcmEncrypt` 与 `gcmDecrypt` 各有一份，全部测试都用 12 字节 IV，因此这段 `Math.ceil` + `BigInt` 长度写入的代码从未被执行过。这是本模块最值得补的一条向量（NIST 的 AES-GCM 用例里有 8 字节 / 60 字节 IV 的例子可直接借用）。`repo://src/sm4.ts#L196-L204`
- **tag 长度不等于 16 的早退分支**（`expected.length !== tag.length`）：测试里的 tag 始终是 16 字节。`repo://src/sm4.ts#L245`
- **长度校验抛错分支**：没有任何测试断言 `SM4 key must be 16 bytes` / `SM4 block must be 16 bytes`。`repo://src/sm4.ts#L79` `repo://src/sm4.ts#L95`
- **多块明文 + 非空 AAD 的 GHASH**：NIST 用例的明文恰好 1 块、AAD 为空；SM4 用例有 AAD 但只做往返与篡改，不与任何独立实现比对。也就是说「AAD 参与 GHASH 时的填充与长度块」只被往返自洽性检验，未被外部向量锚定。`repo://src/sm4.ts#L149-L169` `repo://src/sm4.test.ts#L57-L72`
- **GB/T 32907 的第二条向量**（1,000,000 次迭代的向量）未纳入，因此没有覆盖「长序列密钥复用下的稳定性」。
- 通用 `gcmEncrypt` / `gcmDecrypt` 的错误路径（如 `ghashMul` 之外的边界）同样没有负向用例；`src/crypto.test.ts` 覆盖的是信封层的失败语义，与本层的 tag 校验分支不是同一段代码。

这套覆盖的取舍是有意的：以「国标锚定分组 + NIST 锚定 GCM」为最小充分集。但读代码时要知道，**非 96 位 IV 分支的生产可达性为零**（`ParamSecretBox` 固定用 12 字节 IV），所以它既无测试也无实际执行——它是扩展点，不是受验证的功能。

## 修改这个模块时的检查清单

1. **不要改 IV 的默认值来源**：96 位快路径是唯一被生产使用、也被向量锚定的分支；引入别的 IV 长度前先补上面对应的 NIST 向量。
2. **保持「先验 tag 后解密」的顺序**：任何把 CTR 解密提前到 tag 比较之前的重构，都会把认证加密退化成「先给出明文再报错」。
3. **保持比较的常量时间形态**：`diff |= ...` 的全量 XOR 不能换成 `===` 或带提前 `return` 的循环。
4. **新增失败语义请沿用 `null`**：调用方 `ParamSecretBox.decrypt` 已经在 `try/catch` 里把异常也吞成 `null`，但 `null` 是契约，异常只是兜底。
5. **若引入截断 tag 或新 IV 长度**，需要同步更新 `src/sm4.test.ts` 与 [缺陷记录](/openwiki/quality/defects.md) 里的相应条目，并按 [测试策略](/openwiki/testing/test-strategy.md) 的规矩补上负向用例。
