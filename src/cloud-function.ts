/**
 * 插件云函数运行时 SDK（支持 `http` / `sse` / `ws` 三种协议模式）。
 *
 * 端点约定：`https://workspace.intematrix.tech/{conversationId}/{pluginId}/{fn}`
 * 计费约定：插件云函数涉及积分消耗时固定只从当前用户的**现金桶（cash_only）**扣费。
 */
import type { CloudFunctionBillingBridge } from './billing';
import type { CloudFunctionCacheBridge } from './cache';
import type { CloudFunctionMode } from './manifest';
import type { CloudFunctionNotifyBridge } from './notify';
import type { CloudFunctionStorageBridge } from './storage';
import type { PluginInvocationMeta, PluginLogger } from './types';

export interface CloudFunctionUserContext {
	userId: string;
	/** 当前用户可用的 API Key（当宿主能解析出可读 Key 时注入，默认用于官方 LLM 中转）。 */
	apiKey?: string | null;
	apiKeyId?: string | null;
	authSource: 'api_key' | 'session' | 'owner_fallback';
}

export interface CloudFunctionLlmModel {
	id: string;
	object: 'model';
	created: number;
	owned_by: string;
}

/** 宿主注入的官方 LLM 能力桥：默认走当前用户身份 + 现金桶（cash_only）按 token 用量计费。 */
export interface CloudFunctionLlmBridge {
	listModels(): Promise<CloudFunctionLlmModel[]>;
	/** OpenAI 兼容 `/chat/completions`（自动支持 `stream: true` SSE 流式与非流式 JSON）。 */
	chatCompletions(
		body: Record<string, unknown>,
		options?: { signal?: AbortSignal }
	): Promise<Response>;
}

export interface CloudFunctionContext {
	conversationId: string;
	projectId: string | null;
	pluginId: string;
	fnName: string;
	mode: CloudFunctionMode;
	pluginDir: string;
	workspaceDir: string;
	request: Request;
	url: URL;
	method: string;
	headers: Record<string, string>;
	query: Record<string, string>;
	user: CloudFunctionUserContext;
	/** 插件配置参数（明文/密文参数由宿主按需注入）。 */
	params: Record<string, string>;
	/** 本次调用的审计元信息。 */
	meta?: PluginInvocationMeta;
	/** 结构化日志记录器。 */
	logger?: PluginLogger;
	/** 官方 LLM 能力桥（manifest.capabilities.hostApis 包含 `llm` 时提供）。 */
	llm?: CloudFunctionLlmBridge;
	/** 插件隔离缓存桥（TTL KV / 计数）。 */
	cache?: CloudFunctionCacheBridge;
	/** 插件隔离持久化文件存储桥（防路径穿越）。 */
	storage?: CloudFunctionStorageBridge;
	/** 现金桶计费与官方/开发者分润流转桥。 */
	billing?: CloudFunctionBillingBridge;
	/** 通知与结构化错误日志桥（余额不足告警 / 错误上报 / 自定义通知）。 */
	notify?: CloudFunctionNotifyBridge;
	signal: AbortSignal;
	/** 快捷读取 JSON 请求体。 */
	json<T = Record<string, unknown>>(): Promise<T>;
	/** 快捷读取文本请求体。 */
	text(): Promise<string>;
}

export interface SseWriter {
	/** 发送标准 SSE 事件（自动按 `event:` / `data:` 编码）。 */
	send(data: unknown, options?: { event?: string; id?: string; retry?: number }): void;
	/** 写入原始 SSE 文本块（适合上游 SSE 透传）。 */
	raw(chunk: string): void;
	/** 发送 SSE 注释心跳（`: keepalive\n\n`）。 */
	comment(text?: string): void;
	/** 结束 SSE 流。 */
	close(): void;
}

export interface WsConnection {
	send(data: string | Uint8Array): void;
	close(code?: number, reason?: string): void;
	onMessage(handler: (data: string | Uint8Array) => void | Promise<void>): void;
	onClose(handler: (code: number, reason: string) => void | Promise<void>): void;
	onError(handler: (error: Error) => void): void;
}

export type HttpCloudFunctionHandler = (
	ctx: CloudFunctionContext
) => Promise<Response | Record<string, unknown> | string | void> | Response | Record<string, unknown> | string | void;

export type SseCloudFunctionHandler = (
	ctx: CloudFunctionContext,
	sse: SseWriter
) => Promise<Response | void> | Response | void;

export type WsCloudFunctionHandler = (
	ctx: CloudFunctionContext,
	ws: WsConnection
) => Promise<void> | void;

export interface DefinedCloudFunction<M extends CloudFunctionMode = CloudFunctionMode> {
	readonly mode: M;
	readonly handler: M extends 'http'
		? HttpCloudFunctionHandler
		: M extends 'sse'
			? SseCloudFunctionHandler
			: WsCloudFunctionHandler;
}

/** 定义普通 HTTP 模式云函数。 */
export function defineHttpFunction(handler: HttpCloudFunctionHandler): DefinedCloudFunction<'http'> {
	return { mode: 'http', handler };
}

/** 定义 SSE（Server-Sent Events）流式模式云函数。 */
export function defineSseFunction(handler: SseCloudFunctionHandler): DefinedCloudFunction<'sse'> {
	return { mode: 'sse', handler };
}

/** 定义 WebSocket（WS）双向长连接模式云函数。 */
export function defineWsFunction(handler: WsCloudFunctionHandler): DefinedCloudFunction<'ws'> {
	return { mode: 'ws', handler };
}

/** 格式化单条标准 SSE 帧。 */
export function formatSseEvent(
	data: unknown,
	options?: { event?: string; id?: string; retry?: number }
): string {
	const lines: string[] = [];
	if (options?.id) lines.push(`id: ${options.id}`);
	if (options?.event) lines.push(`event: ${options.event}`);
	if (typeof options?.retry === 'number' && Number.isFinite(options.retry)) {
		lines.push(`retry: ${Math.max(0, Math.floor(options.retry))}`);
	}
	const payload = typeof data === 'string' ? data : JSON.stringify(data);
	for (const line of payload.split(/\r?\n/)) {
		lines.push(`data: ${line}`);
	}
	return `${lines.join('\n')}\n\n`;
}

/** 构造工作区云函数访问 URL：`{origin}/{conversationId}/{pluginId}/{fn}`。 */
export function buildCloudFunctionUrl(input: {
	origin?: string;
	conversationId: string;
	pluginId: string;
	fn?: string;
}): string {
	const origin = (input.origin ?? 'https://workspace.intematrix.tech').replace(/\/+$/, '');
	const fn = input.fn?.trim() || 'index';
	return `${origin}/${encodeURIComponent(input.conversationId)}/${encodeURIComponent(input.pluginId)}/${encodeURIComponent(fn)}`;
}
