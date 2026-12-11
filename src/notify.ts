/**
 * 插件通知与结构化错误日志桥（`ctx.notify`）。
 *
 * 覆盖场景：
 * - 现金桶余额不足告警（`insufficient_balance`）
 * - 运行时错误日志上报（`runtime_error`）
 * - 配额/限流预警（`quota_warning`）
 * - 计费结算回执（`billing_settled`）
 * - 自定义业务通知（`custom`）
 */

export type NotificationLevel = 'info' | 'warn' | 'error' | 'critical';
export type NotificationKind =
	| 'insufficient_balance'
	| 'runtime_error'
	| 'quota_warning'
	| 'billing_settled'
	| 'custom';

export interface PluginNotificationPayload {
	kind: NotificationKind;
	level: NotificationLevel;
	title: string;
	message: string;
	code?: string;
	meta?: Record<string, unknown>;
}

export interface InsufficientBalanceNotice {
	requiredPoints: number;
	availablePoints: number;
	message?: string;
	meta?: Record<string, unknown>;
}

export interface ErrorLogNotice {
	code: string;
	message: string;
	stack?: string;
	context?: Record<string, unknown>;
}

export interface CloudFunctionNotifyBridge {
	/** 发送现金桶余额不足通知（供前端/小程序提示充值并留存审计）。 */
	insufficientBalance(input: InsufficientBalanceNotice): Promise<void>;
	/** 上报结构化错误日志（供开发者排查与运维告警）。 */
	errorLog(input: ErrorLogNotice): Promise<void>;
	/** 发送通用通知事件。 */
	send(payload: PluginNotificationPayload): Promise<void>;
}

/**
 * 默认控制台结构化通知实现：输出统一 JSON 日志，可供本地开发与宿主默认桥接。
 */
export function createConsoleNotifyBridge(scope: {
	pluginId: string;
	fnName: string;
	conversationId?: string;
	userId?: string;
	onEvent?: (entry: Record<string, unknown>) => void;
}): CloudFunctionNotifyBridge {
	const emit = (payload: PluginNotificationPayload) => {
		const record: Record<string, unknown> = {
			task: 'plugin-cloud-fn.notify',
			timestamp: new Date().toISOString(),
			pluginId: scope.pluginId,
			fnName: scope.fnName,
			...(scope.conversationId ? { conversationId: scope.conversationId } : {}),
			...(scope.userId ? { userId: scope.userId } : {}),
			...payload
		};
		if (scope.onEvent) {
			scope.onEvent(record);
		} else if (payload.level === 'error' || payload.level === 'critical') {
			console.error(JSON.stringify(record));
		} else if (payload.level === 'warn') {
			console.warn(JSON.stringify(record));
		} else {
			console.info(JSON.stringify(record));
		}
	};

	return {
		async insufficientBalance(input) {
			emit({
				kind: 'insufficient_balance',
				level: 'warn',
				code: 'insufficient_cash_points',
				title: '现金桶积分不足',
				message:
					input.message ||
					`插件云函数仅支持现金桶积分，需要 ${input.requiredPoints} 分，当前可用 ${input.availablePoints} 分`,
				meta: {
					requiredPoints: input.requiredPoints,
					availablePoints: input.availablePoints,
					...(input.meta ?? {})
				}
			});
		},

		async errorLog(input) {
			emit({
				kind: 'runtime_error',
				level: 'error',
				code: input.code,
				title: `云函数错误: ${input.code}`,
				message: input.message,
				meta: {
					...(input.stack ? { stack: input.stack } : {}),
					...(input.context ?? {})
				}
			});
		},

		async send(payload) {
			emit(payload);
		}
	};
}
