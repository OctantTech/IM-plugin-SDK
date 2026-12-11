/**
 * 插件云函数计费与分润流转 SDK（`ctx.billing`）。
 *
 * 核心规则：
 * 1. **现金桶唯一口径**：所有插件云函数积分消耗只允许从当前用户的**现金桶（`cash_only`）**扣费，不动赠送桶与套餐桶；
 * 2. **官方计费 vs 开发者计费流转**：
 *    - `official`（官方插件）：实扣积分全额归入平台收入账；
 *    - `developer`（第三方开发者插件）：实扣积分按平台抽成比例（`platformFeeBps`，如 2000 = 20%）拆分，
 *      开发者净收益自动进入开发者待结算分润流转台账（`settled_to_developer`），供后续提现/结算。
 * 3. **两阶段冻结结算**：`freeze` → 执行业务 → `capture`（成功结算）或 `refund`（失败全额原路退回现金桶）。
 */

export type BillingOwnerKind = 'official' | 'developer';
export type BillingBucketMode = 'cash_only' | 'free';
export type BillingFlowStatus =
	| 'quoted'
	| 'frozen'
	| 'captured'
	| 'refunded'
	| 'settled_to_developer'
	| 'insufficient_cash';

/** 默认平台技术服务费率（基点，10000 = 100%，2000 = 20%）。 */
export const DEFAULT_DEVELOPER_PLATFORM_FEE_BPS = 2000;
/** 默认积分与人民币换算比（100 积分 = 1 元）。 */
export const DEFAULT_POINTS_PER_YUAN = 100;

/** 统一按两位小数四舍五入，避免浮点误差。 */
export function roundPluginPoints(value: number): number {
	return Math.round(value * 100) / 100;
}

export interface DeveloperRevenueSplit {
	billingOwner: BillingOwnerKind;
	grossPoints: number;
	platformFeeBps: number;
	platformFeePoints: number;
	developerNetPoints: number;
	developerNetYuan: number;
}

/**
 * 计算官方 / 开发者计费分润流转明细：
 * - `official`：平台收 100%，开发者分润为 0；
 * - `developer`：按 `platformFeeBps`（默认 20%）扣除平台费后，其余归开发者待结算收益。
 */
export function computeDeveloperRevenueSplit(input: {
	billingOwner: BillingOwnerKind;
	grossPoints: number;
	platformFeeBps?: number;
	pointsPerYuan?: number;
}): DeveloperRevenueSplit {
	const gross = Math.max(0, roundPluginPoints(input.grossPoints));
	const pointsPerYuan =
		typeof input.pointsPerYuan === 'number' && input.pointsPerYuan > 0
			? input.pointsPerYuan
			: DEFAULT_POINTS_PER_YUAN;

	if (input.billingOwner === 'official' || gross === 0) {
		return {
			billingOwner: input.billingOwner,
			grossPoints: gross,
			platformFeeBps: input.billingOwner === 'official' ? 10000 : 0,
			platformFeePoints: gross,
			developerNetPoints: 0,
			developerNetYuan: 0
		};
	}

	const feeBps = Math.min(
		10000,
		Math.max(0, Math.round(input.platformFeeBps ?? DEFAULT_DEVELOPER_PLATFORM_FEE_BPS))
	);
	const platformFeePoints = roundPluginPoints((gross * feeBps) / 10000);
	const developerNetPoints = roundPluginPoints(Math.max(0, gross - platformFeePoints));
	const developerNetYuan = roundPluginPoints(developerNetPoints / pointsPerYuan);

	return {
		billingOwner: 'developer',
		grossPoints: gross,
		platformFeeBps: feeBps,
		platformFeePoints,
		developerNetPoints,
		developerNetYuan
	};
}

export interface BillingQuoteInput {
	amount: number;
	platformFeeBps?: number;
}

export interface BillingQuoteResult {
	bucket: BillingBucketMode;
	billingOwner: BillingOwnerKind;
	cashAvailablePoints: number;
	requiredPoints: number;
	sufficient: boolean;
	split: DeveloperRevenueSplit;
}

export interface BillingFreezeInput {
	amount: number;
	bizId?: string;
	idempotencyKey?: string;
}

export interface BillingFreezeResult {
	status: 'frozen' | 'insufficient_cash';
	freezeId: string | null;
	frozenPoints: number;
	cashAvailablePoints: number;
}

export interface BillingCaptureResult {
	status: 'captured' | 'settled_to_developer';
	freezeId: string;
	consumedPoints: number;
	split: DeveloperRevenueSplit;
}

export interface BillingRefundResult {
	status: 'refunded';
	freezeId: string;
	refundedPoints: number;
	reason: string;
}

/**
 * 宿主注入的计费桥（`ctx.billing`）：插件代码通过它查询现金桶余额、试算分润或按需冻结/结算/退费。
 */
export interface CloudFunctionBillingBridge {
	readonly bucket: BillingBucketMode;
	readonly billingOwner: BillingOwnerKind;
	/** 查询当前调用用户现金桶可用积分。 */
	cashAvailable(): Promise<number>;
	/** 试算本次计费与官方/开发者分润流转。 */
	quote(input: BillingQuoteInput): Promise<BillingQuoteResult>;
	/** 从当前用户现金桶预扣冻结积分。 */
	freeze(input: BillingFreezeInput): Promise<BillingFreezeResult>;
	/** 结算已冻结积分（官方归平台，开发者按分润流转台账入账）。 */
	capture(freezeId: string): Promise<BillingCaptureResult>;
	/** 业务失败时全额原路退回现金桶。 */
	refund(freezeId: string, reason: string): Promise<BillingRefundResult>;
}
