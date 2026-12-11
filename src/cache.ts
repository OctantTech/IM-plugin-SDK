/**
 * 插件隔离缓存桥（`ctx.cache`）：按 `(project/conversation, pluginId)` 命名空间隔离，支持 TTL 与原子计数。
 */

export interface CacheSetOptions {
	/** 过期时间（秒）；不传或 <= 0 表示永不过期（受宿主上限约束）。 */
	ttlSeconds?: number;
}

export interface CloudFunctionCacheBridge {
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
}

interface MemoryEntry {
	value: unknown;
	expiresAt: number | null;
}

function resolveTtlMs(options?: CacheSetOptions | number): number | null {
	const seconds = typeof options === 'number' ? options : options?.ttlSeconds;
	if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return null;
	return Math.round(seconds * 1000);
}

/**
 * 进程内缓存实现：供本地测试、单机开发与宿主默认命名空间隔离使用。
 */
export function createMemoryCache(options?: {
	namespace?: string;
	maxEntries?: number;
	now?: () => number;
}): CloudFunctionCacheBridge {
	const store = new Map<string, MemoryEntry>();
	const prefix = options?.namespace ? `${options.namespace}:` : '';
	const maxEntries = Math.max(16, options?.maxEntries ?? 1000);
	const now = options?.now ?? (() => Date.now());

	const fullKey = (key: string) => `${prefix}${key}`;

	const readValid = (key: string): MemoryEntry | undefined => {
		const k = fullKey(key);
		const entry = store.get(k);
		if (!entry) return undefined;
		if (entry.expiresAt !== null && entry.expiresAt <= now()) {
			store.delete(k);
			return undefined;
		}
		return entry;
	};

	const evictIfNeeded = () => {
		if (store.size < maxEntries) return;
		const ts = now();
		for (const [k, entry] of store.entries()) {
			if (entry.expiresAt !== null && entry.expiresAt <= ts) {
				store.delete(k);
			}
		}
		if (store.size >= maxEntries) {
			const oldest = store.keys().next().value;
			if (oldest !== undefined) store.delete(oldest);
		}
	};

	const bridge: CloudFunctionCacheBridge = {
		async get<T = unknown>(key: string): Promise<T | null> {
			const entry = readValid(key);
			return entry ? (entry.value as T) : null;
		},

		async set<T = unknown>(key: string, value: T, opts?: CacheSetOptions | number): Promise<void> {
			evictIfNeeded();
			const ttlMs = resolveTtlMs(opts);
			store.set(fullKey(key), {
				value,
				expiresAt: ttlMs !== null ? now() + ttlMs : null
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
			const ttlMs = resolveTtlMs(ttlSeconds);
			evictIfNeeded();
			store.set(fullKey(key), {
				value: next,
				expiresAt: current ? current.expiresAt : ttlMs !== null ? now() + ttlMs : null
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
		}
	};

	return bridge;
}
