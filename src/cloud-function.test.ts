import { describe, expect, it } from 'vitest';
import {
	buildCloudFunctionUrl,
	defineHttpFunction,
	defineSseFunction,
	defineWsFunction,
	formatSseEvent
} from './cloud-function';
import { validateUnifiedPluginManifest } from './manifest';

describe('cloud-function SDK & manifest schema', () => {
	it('defines http, sse and ws cloud functions cleanly', () => {
		const h = defineHttpFunction(async () => ({ ok: true }));
		const s = defineSseFunction(async (_ctx, sse) => {
			sse.send({ delta: 'hi' });
			sse.close();
		});
		const w = defineWsFunction(async (_ctx, ws) => {
			ws.send('connected');
		});
		expect(h.mode).toBe('http');
		expect(s.mode).toBe('sse');
		expect(w.mode).toBe('ws');
	});

	it('formats SSE events and builds workspace cloud function URLs', () => {
		expect(formatSseEvent({ text: 'hello' }, { event: 'delta', id: '1' })).toBe(
			'id: 1\nevent: delta\ndata: {"text":"hello"}\n\n'
		);
		expect(
			buildCloudFunctionUrl({
				conversationId: '3329de16-6234-4485-a4c6-f3567e68cc8f',
				pluginId: 'official-llm-relay',
				fn: 'index'
			})
		).toBe(
			'https://workspace.intematrix.tech/3329de16-6234-4485-a4c6-f3567e68cc8f/official-llm-relay/index'
		);
	});

	it('validates unified manifest with http/sse/ws cloudFunctions and llm hostApi', () => {
		const res = validateUnifiedPluginManifest({
			schemaVersion: 4,
			id: 'official-llm-relay',
			version: '1.0.0',
			displayName: '官方大语言模型中转',
			legal: {
				privacy: 'legal/privacy.md',
				terms: 'legal/terms.md',
				thirdParty: 'legal/third-party.md'
			},
			install: {
				mode: 'script',
				script: 'install.sh'
			},
			capabilities: {
				hostApis: ['llm', 'apiKeys'],
				cloudFunctions: [
					{
						name: 'index',
						mode: 'sse',
						entry: 'functions/index.mjs',
						billingMode: 'cash_only',
						auth: 'user_key'
					},
					{
						name: 'models',
						mode: 'http',
						entry: 'functions/models.mjs',
						methods: ['GET'],
						billingMode: 'free'
					},
					{
						name: 'realtime',
						mode: 'ws',
						entry: 'functions/realtime.mjs',
						billingMode: 'cash_only'
					}
				]
			}
		});
		expect(res.ok).toBe(true);
		if (res.ok) {
			expect(res.manifest.capabilities.cloudFunctions).toHaveLength(3);
			expect(res.manifest.capabilities.cloudFunctions.map((f) => f.mode)).toEqual([
				'sse',
				'http',
				'ws'
			]);
		}
	});

	it('rejects duplicate cloudFunction names', () => {
		const res = validateUnifiedPluginManifest({
			schemaVersion: 4,
			id: 'dup-fn-plugin',
			version: '1.0.0',
			displayName: 'Dup',
			legal: {
				privacy: 'legal/privacy.md',
				terms: 'legal/terms.md',
				thirdParty: 'legal/third-party.md'
			},
			install: { mode: 'script', script: 'install.sh' },
			capabilities: {
				cloudFunctions: [
					{ name: 'index', mode: 'sse', entry: 'functions/a.mjs' },
					{ name: 'index', mode: 'http', entry: 'functions/b.mjs' }
				]
			}
		});
		expect(res.ok).toBe(false);
	});
});
