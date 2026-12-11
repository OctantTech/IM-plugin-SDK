/**
 * 插件运行时通用基础类型集合。
 */

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonObject | JsonValue[];
export type JsonObject = { [key: string]: JsonValue };

export type Result<T, E = string> = { ok: true; data: T } | { ok: false; error: E };

export type PluginLogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface PluginLogger {
	debug(message: string, meta?: Record<string, unknown>): void;
	info(message: string, meta?: Record<string, unknown>): void;
	warn(message: string, meta?: Record<string, unknown>): void;
	error(message: string, meta?: Record<string, unknown>): void;
}

export interface PluginInvocationMeta {
	requestId: string;
	conversationId: string;
	projectId: string | null;
	pluginId: string;
	pluginVersion?: string;
	fnName: string;
	startedAt: string;
}

export interface PluginHealthStatus {
	ok: boolean;
	pluginId: string;
	version?: string;
	latencyMs?: number;
	checks?: Record<string, { ok: boolean; message?: string }>;
}
