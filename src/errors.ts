/**
 * 插件云函数标准错误码与错误类型。
 */

export type PluginErrorCode =
	| 'bad_request'
	| 'unauthorized'
	| 'forbidden'
	| 'not_found'
	| 'method_not_allowed'
	| 'upgrade_required'
	| 'insufficient_cash_points'
	| 'billing_conflict'
	| 'rate_limited'
	| 'timeout'
	| 'storage_path_invalid'
	| 'upstream_error'
	| 'internal_error';

const DEFAULT_HTTP_STATUS: Record<PluginErrorCode, number> = {
	bad_request: 400,
	unauthorized: 401,
	forbidden: 403,
	not_found: 404,
	method_not_allowed: 405,
	upgrade_required: 426,
	insufficient_cash_points: 402,
	billing_conflict: 409,
	rate_limited: 429,
	timeout: 504,
	storage_path_invalid: 400,
	upstream_error: 502,
	internal_error: 500
};

export class PluginRuntimeError extends Error {
	readonly code: PluginErrorCode;
	readonly status: number;
	readonly details?: Record<string, unknown>;

	constructor(
		code: PluginErrorCode,
		message: string,
		options?: { status?: number; details?: Record<string, unknown>; cause?: unknown }
	) {
		super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
		this.name = 'PluginRuntimeError';
		this.code = code;
		this.status = options?.status ?? DEFAULT_HTTP_STATUS[code] ?? 500;
		this.details = options?.details;
	}

	toJSON(): { error: { code: PluginErrorCode; message: string; details?: Record<string, unknown> } } {
		return {
			error: {
				code: this.code,
				message: this.message,
				...(this.details ? { details: this.details } : {})
			}
		};
	}
}

export function isPluginRuntimeError(value: unknown): value is PluginRuntimeError {
	return value instanceof PluginRuntimeError;
}
