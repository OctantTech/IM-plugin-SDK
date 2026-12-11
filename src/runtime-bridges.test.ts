import { describe, expect, it } from 'vitest';
import { computeDeveloperRevenueSplit, roundPluginPoints } from './billing';
import { createMemoryCache } from './cache';
import { isPluginRuntimeError, PluginRuntimeError } from './errors';
import { createConsoleNotifyBridge } from './notify';
import { assertSafeStoragePath, createMemoryStorage } from './storage';

describe('SDK runtime bridges (cache / storage / billing / notify / errors)', () => {
	it('cache supports TTL, incr and getOrSet', async () => {
		let now = 1_000_000;
		const cache = createMemoryCache({ namespace: 'p1', now: () => now });
		await cache.set('k1', { a: 1 }, { ttlSeconds: 10 });
		expect(await cache.get('k1')).toEqual({ a: 1 });
		expect(await cache.has('k1')).toBe(true);

		now += 11_000;
		expect(await cache.get('k1')).toBeNull();
		expect(await cache.has('k1')).toBe(false);

		expect(await cache.incr('hits', 1, 60)).toBe(1);
		expect(await cache.incr('hits', 4, 60)).toBe(5);

		let calls = 0;
		const v1 = await cache.getOrSet('computed', () => {
			calls += 1;
			return 'hello';
		});
		const v2 = await cache.getOrSet('computed', () => {
			calls += 1;
			return 'world';
		});
		expect(v1).toBe('hello');
		expect(v2).toBe('hello');
		expect(calls).toBe(1);
	});

	it('storage enforces safe paths and supports text/json/bytes/list', async () => {
		expect(assertSafeStoragePath('/foo/bar.json')).toBe('foo/bar.json');
		expect(() => assertSafeStoragePath('../secret.txt')).toThrow(PluginRuntimeError);
		expect(() => assertSafeStoragePath('a/../../b')).toThrow(PluginRuntimeError);

		const storage = createMemoryStorage();
		await storage.writeJson('state/config.json', { ok: true });
		await storage.writeText('logs/day1.txt', 'hello');
		expect(await storage.exists('state/config.json')).toBe(true);
		expect(await storage.readJson('state/config.json')).toEqual({ ok: true });
		expect(await storage.readText('logs/day1.txt')).toBe('hello');
		const listed = await storage.list('state');
		expect(listed.map((e) => e.path)).toEqual(['state/config.json']);
		expect(await storage.delete('state/config.json')).toBe(true);
		expect(await storage.stat('state/config.json')).toBeNull();
	});

	it('billing computes official vs developer revenue split accurately', () => {
		const official = computeDeveloperRevenueSplit({
			billingOwner: 'official',
			grossPoints: 100
		});
		expect(official.platformFeePoints).toBe(100);
		expect(official.developerNetPoints).toBe(0);

		const dev = computeDeveloperRevenueSplit({
			billingOwner: 'developer',
			grossPoints: 100,
			platformFeeBps: 2000,
			pointsPerYuan: 100
		});
		expect(dev.platformFeePoints).toBe(20);
		expect(dev.developerNetPoints).toBe(80);
		expect(dev.developerNetYuan).toBe(0.8);
		expect(roundPluginPoints(0.1 + 0.2)).toBe(0.3);
	});

	it('notify emits structured insufficientBalance and errorLog events', async () => {
		const events: Record<string, unknown>[] = [];
		const notify = createConsoleNotifyBridge({
			pluginId: 'official-llm-relay',
			fnName: 'index',
			userId: 'u-1',
			onEvent: (e) => events.push(e)
		});
		await notify.insufficientBalance({ requiredPoints: 50, availablePoints: 10 });
		await notify.errorLog({ code: 'upstream_error', message: 'timeout' });
		expect(events).toHaveLength(2);
		expect(events[0]).toMatchObject({
			kind: 'insufficient_balance',
			level: 'warn',
			code: 'insufficient_cash_points'
		});
		expect(events[1]).toMatchObject({
			kind: 'runtime_error',
			level: 'error',
			code: 'upstream_error'
		});
	});

	it('PluginRuntimeError maps error codes to standard HTTP statuses', () => {
		const err = new PluginRuntimeError('insufficient_cash_points', '现金桶不足');
		expect(isPluginRuntimeError(err)).toBe(true);
		expect(err.status).toBe(402);
		expect(err.toJSON()).toEqual({
			error: { code: 'insufficient_cash_points', message: '现金桶不足' }
		});
	});
});
