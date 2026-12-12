/**
 * 插件隔离缓存桥（`ctx.cache`）：
 *
 * - **SaaS 多租户前缀叠加**：所有 key 自动叠加 `imx:plugin-cache:t:{tenantId}:w:{workspaceId}:p:{pluginId}:{key}`，
 *   确保不同租户/用户、不同工作区/项目、不同插件之间 100% 隔离不串键；
 * - **强制最大失效时间（Max TTL）**：默认 1 小时（3600s），用户可自定义但**绝不能超过上限（默认 7 天 = 604800s）**，
 *   杜绝永不过期的内存泄漏；
 * - **垃圾清理机制（GC）**：读取惰性清理 + 定时主动清扫（默认每 60s 清理全部过期键）+ 容量上限淘汰。
 */

/** 默认缓存失效时间：1 小时（3600 秒）。 */
export const DEFAULT_CACHE_TTL_SECONDS = 60 * 60;
/** 硬上限最大缓存失效时间：7 天（604,800 秒）。 */
export const MAX_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60;
/** 默认垃圾清理周期：60 秒。 */
export const DEFAULT_CACHE_GC_INTERVAL_MS = 60 * 1000;

export interface CacheSetOptions {
	/** 自定义过期时间（秒）；缺省使用默认 TTL（1 小时），超过 maxTtlSeconds 会自动钳制到上限。 */
	ttlSeconds?: number;
}

export interface SaasCacheScope {
	/** 租户 / 用户标识（多租户隔离第一层）。 */
	tenantId: string;
	/** 工作区 / 项目 / 对话标识（多租户隔离第二层）。 */
	workspaceId: string;
	/** 插件标识（多租户隔离第三层）。 */
	pluginId: string;
	/** 可选自定义顶层前缀，默认 `imx:plugin-cache`。 */
	prefix?: string;
}

export interface CloudFunctionCacheBridge {
	/** 实际生效的最大 TTL（秒）。 */
	readonly maxTtlSeconds: number;
	/** 实际生效的默认 TTL（秒）。 */
	readonly defaultTtlSeconds: number;
	/** 当前 SaaS 命名空间前缀。 */
	readonly keyPrefix: string;
	get<T = unknown>(key: string): Promise<T | null>;
	set<T = unknown>(key: string, value: T, options?: CacheSetOptions | number): Promise<void>;
	del(key: string): Promise<boolean>;
	has(key: string): Promise<boolean>;
	/** 原子递增（适用于限流/计数），返回递增后的新值。 */
	incr(key: string, delta?: number, ttlSeconds?: number): Promise<number>;
	/** 读穿缓存：命中直接返回，未命中执行 factory 并回填。 */
	getOrSet<T = unknown>(
		key: string,
		factory: () => Promise<T> | T,
		options?: CacheSetOptions | number
	): Promise<T>;
	/** 主动执行一次过期键垃圾回收，返回清理条目数。 */
	sweep(): number;
	/** 停止后台 GC 定时器（销毁实例时调用）。 */
	dispose(): void;
}

function sanitizeSegment(raw: string, fallback: string): string {
	const cleaned = String(raw || '')
		.trim()
		.replace(/[^A-Za-z0-9._-]/g, '_');
	return cleaned || fallback;
}

/**
 * 构造 SaaS 多租户分层缓存前缀：`{prefix}:t:{tenantId}:w:{workspaceId}:p:{pluginId}`。
 */
export function buildSaasCachePrefix(scope: SaasCacheScope): string {
	const root = (scope.prefix?.trim() || 'imx:plugin-cache').replace(/:+$/, '');
	const t = sanitizeSegment(scope.tenantId, 'anonymous');
	const w = sanitizeSegment(scope.workspaceId, 'default');
	const p = sanitizeSegment(scope.pluginId, 'plugin');
	return `${root}:t:${t}:w:${w}:p:${p}`;
}

/**
 * 构造完整的 SaaS 隔离缓存 Key。
 */
export function buildSaasCacheKey(scope: SaasCacheScope, key: string): string {
	const cleanKey = String(key || '').trim();
	if (!cleanKey) throw new Error('cache key 不能为空');
	return `${buildSaasCachePrefix(scope)}:${cleanKey}`;
}

/**
 * 归一化并钳制 TTL（秒）：
 * - 不传 / `<= 0` / 非有限数 → 使用 `defaultTtlSeconds`（不会永不过期）；
 * - 超过 `maxTtlSeconds` → 强制钳制到 `maxTtlSeconds`（硬上限 `MAX_CACHE_TTL_SECONDS` = 7 天）。
 */
export function clampCacheTtlSeconds(
	requested: number | undefined,
	options?: { defaultTtlSeconds?: number; maxTtlSeconds?: number }
): number {
	const hardMax = Math.min(
		MAX_CACHE_TTL_SECONDS,
		Math.max(1, Math.floor(options?.maxTtlSeconds ?? MAX_CACHE_TTL_SECONDS))
	);
	const fallback = Math.min(
		hardMax,
		Math.max(1, Math.floor(options?.defaultTtlSeconds ?? DEFAULT_CACHE_TTL_SECONDS))
	);
	if (typeof requested !== 'number' || !Number.isFinite(requested) || requested <= 0) {
		return fallback;
	}
	return Math.min(hardMax, Math.max(1, Math.floor(requested)));
}

interface MemoryEntry {
	value: unknown;
	expiresAt: number;
}

export interface MemoryCacheOptions {
	/** 推荐：SaaS 多租户作用域（自动叠加 `imx:plugin-cache:t:...:w:...:p:...` 前缀）。 */
	scope?: SaasCacheScope;
	/** 兼容旧参：简单命名空间字符串（未传 scope 时使用）。 */
	namespace?: string;
	/** 默认 TTL（秒），默认 3600s（1 小时）。 */
	defaultTtlSeconds?: number;
	/** 允许的最大 TTL（秒），不得超过 MAX_CACHE_TTL_SECONDS（7 天）。 */
	maxTtlSeconds?: number;
	/** 单实例最大条目数，超过时先 GC 再按 FIFO 淘汰，默认 1000。 */
	maxEntries?: number;
	/** 定时 GC 间隔（毫秒）；0 表示禁用后台定时器（仅惰性清理与手动 sweep），默认 60000ms。 */
	gcIntervalMs?: number;
	now?: () => number;
}

/**
 * 进程内缓存实现（支持 SaaS 前缀叠加、最大 TTL 硬上限与自动 GC 垃圾清理）。
 */
export function createMemoryCache(options?: MemoryCacheOptions): CloudFunctionCacheBridge {
	const store = new Map<string, MemoryEntry>();
	const keyPrefix = options?.scope
		? buildSaasCachePrefix(options.scope)
		: options?.namespace
			? `imx:plugin-cache:ns:${sanitizeSegment(options.namespace, 'default')}`
			: 'imx:plugin-cache:ns:default';

	const maxTtlSeconds = Math.min(
		MAX_CACHE_TTL_SECONDS,
		Math.max(1, Math.floor(options?.maxTtlSeconds ?? MAX_CACHE_TTL_SECONDS))
	);
	const defaultTtlSeconds = Math.min(
		maxTtlSeconds,
		Math.max(1, Math.floor(options?.defaultTtlSeconds ?? DEFAULT_CACHE_TTL_SECONDS))
	);
	const maxEntries = Math.max(16, options?.maxEntries ?? 1000);
	const now = options?.now ?? (() => Date.now());

	const fullKey = (key: string) => {
		const cleanKey = String(key || '').trim();
		if (!cleanKey) throw new Error('cache key 不能为空');
		return `${keyPrefix}:${cleanKey}`;
	};

	const computeTtlMs = (opts?: CacheSetOptions | number): number => {
		const requested = typeof opts === 'number' ? opts : opts?.ttlSeconds;
		return clampCacheTtlSeconds(requested, { defaultTtlSeconds, maxTtlSeconds }) * 1000;
	};

	const sweep = (): number => {
		const ts = now();
		let removed = 0;
		for (const [k, entry] of store.entries()) {
			if (entry.expiresAt <= ts) {
				store.delete(k);
				removed += 1;
			}
		}
		return removed;
	};

	const readValid = (key: string): MemoryEntry | undefined => {
		const k = fullKey(key);
		const entry = store.get(k);
		if (!entry) return undefined;
		if (entry.expiresAt <= now()) {
			store.delete(k);
			return undefined;
		}
		return entry;
	};

	const evictIfNeeded = () => {
		if (store.size < maxEntries) return;
		sweep();
		while (store.size >= maxEntries) {
			const oldest = store.keys().next().value;
			if (oldest === undefined) break;
			store.delete(oldest);
		}
	};

	const gcMs = options?.gcIntervalMs ?? DEFAULT_CACHE_GC_INTERVAL_MS;
	let gcTimer: ReturnType<typeof setInterval> | null = null;
	if (gcMs > 0) {
		gcTimer = setInterval(() => {
			sweep();
		}, gcMs);
		if (typeof gcTimer === 'object' && gcTimer && 'unref' in gcTimer && typeof gcTimer.unref === 'function') {
			gcTimer.unref();
		}
	}

	const bridge: CloudFunctionCacheBridge = {
		maxTtlSeconds,
		defaultTtlSeconds,
		keyPrefix,

		async get<T = unknown>(key: string): Promise<T | null> {
			const entry = readValid(key);
			return entry ? (entry.value as T) : null;
		},

		async set<T = unknown>(key: string, value: T, opts?: CacheSetOptions | number): Promise<void> {
			evictIfNeeded();
			store.set(fullKey(key), {
				value,
				expiresAt: now() + computeTtlMs(opts)
			});
		},

		async del(key: string): Promise<boolean> {
			return store.delete(fullKey(key));
		},

		async has(key: string): Promise<boolean> {
			return readValid(key) !== undefined;
		},

		async incr(key: string, delta = 1, ttlSeconds?: number): Promise<number> {
			const current = readValid(key);
			const base = typeof current?.value === 'number' && Number.isFinite(current.value) ? current.value : 0;
			const next = base + delta;
			evictIfNeeded();
			store.set(fullKey(key), {
				value: next,
				expiresAt: current ? current.expiresAt : now() + computeTtlMs(ttlSeconds)
			});
			return next;
		},

		async getOrSet<T = unknown>(
			key: string,
			factory: () => Promise<T> | T,
			opts?: CacheSetOptions | number
		): Promise<T> {
			const hit = readValid(key);
			if (hit) return hit.value as T;
			const computed = await factory();
			await bridge.set(key, computed, opts);
			return computed;
		},

		sweep,

		dispose() {
			if (gcTimer) {
				clearInterval(gcTimer);
				gcTimer = null;
			}
		}
	};

	return bridge;
}
