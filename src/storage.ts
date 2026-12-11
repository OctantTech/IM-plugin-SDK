/**
 * 插件持久化存储桥（`ctx.storage`）：隔离到插件专属存储目录，严格防路径穿越。
 */
import { PluginRuntimeError } from './errors';

export interface StorageEntryMeta {
	path: string;
	size: number;
	updatedAt: string;
}

export interface CloudFunctionStorageBridge {
	readText(path: string): Promise<string | null>;
	readJson<T = unknown>(path: string): Promise<T | null>;
	readBytes(path: string): Promise<Uint8Array | null>;
	writeText(path: string, content: string): Promise<void>;
	writeJson(path: string, value: unknown, pretty?: boolean): Promise<void>;
	writeBytes(path: string, bytes: Uint8Array): Promise<void>;
	exists(path: string): Promise<boolean>;
	delete(path: string): Promise<boolean>;
	list(prefix?: string): Promise<StorageEntryMeta[]>;
	stat(path: string): Promise<StorageEntryMeta | null>;
}

/**
 * 校验并归一化插件存储相对路径：禁止绝对路径、`..` 穿越与空字节。
 */
export function assertSafeStoragePath(rawPath: string): string {
	const cleaned = rawPath.replace(/\\/g, '/').replace(/^\/+/, '').trim();
	if (!cleaned || cleaned.includes('\0')) {
		throw new PluginRuntimeError('storage_path_invalid', `非法的存储路径：${rawPath}`);
	}
	const parts = cleaned.split('/').filter((part) => part.length > 0 && part !== '.');
	if (parts.length === 0 || parts.some((part) => part === '..')) {
		throw new PluginRuntimeError('storage_path_invalid', `存储路径禁止目录穿越：${rawPath}`);
	}
	return parts.join('/');
}

/**
 * 内存存储实现：供单元测试与本地模拟使用。
 */
export function createMemoryStorage(): CloudFunctionStorageBridge {
	const files = new Map<string, { bytes: Uint8Array; updatedAt: string }>();
	const encoder = new TextEncoder();
	const decoder = new TextDecoder();

	const bridge: CloudFunctionStorageBridge = {
		async readBytes(path) {
			const safe = assertSafeStoragePath(path);
			const hit = files.get(safe);
			return hit ? new Uint8Array(hit.bytes) : null;
		},

		async readText(path) {
			const bytes = await bridge.readBytes(path);
			return bytes ? decoder.decode(bytes) : null;
		},

		async readJson<T = unknown>(path: string) {
			const text = await bridge.readText(path);
			if (text === null) return null;
			return JSON.parse(text) as T;
		},

		async writeBytes(path, bytes) {
			const safe = assertSafeStoragePath(path);
			files.set(safe, { bytes: new Uint8Array(bytes), updatedAt: new Date().toISOString() });
		},

		async writeText(path, content) {
			await bridge.writeBytes(path, encoder.encode(content));
		},

		async writeJson(path, value, pretty = false) {
			const text = pretty ? JSON.stringify(value, null, 2) : JSON.stringify(value);
			await bridge.writeText(path, text);
		},

		async exists(path) {
			return files.has(assertSafeStoragePath(path));
		},

		async delete(path) {
			return files.delete(assertSafeStoragePath(path));
		},

		async list(prefix = '') {
			const normPrefix = prefix ? assertSafeStoragePath(prefix) : '';
			const result: StorageEntryMeta[] = [];
			for (const [path, entry] of files.entries()) {
				if (!normPrefix || path === normPrefix || path.startsWith(`${normPrefix}/`)) {
					result.push({ path, size: entry.bytes.byteLength, updatedAt: entry.updatedAt });
				}
			}
			return result.sort((a, b) => a.path.localeCompare(b.path));
		},

		async stat(path) {
			const safe = assertSafeStoragePath(path);
			const hit = files.get(safe);
			if (!hit) return null;
			return { path: safe, size: hit.bytes.byteLength, updatedAt: hit.updatedAt };
		}
	};

	return bridge;
}
