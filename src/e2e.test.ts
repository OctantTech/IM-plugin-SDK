import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
	decryptPluginE2eParam,
	encryptPluginE2eParamForTest,
	generateE2eKeypair
} from './e2e';

describe('e2e X25519 envelope', () => {
	it('keygen 后可解密浏览器格式的 envelope', async () => {
		const dir = await mkdtemp(join(tmpdir(), 'imx-e2e-'));
		const key = await generateE2eKeypair(dir);
		const envelope = encryptPluginE2eParamForTest(
			key.publicKey,
			key.keyId,
			'sshPrivateKey',
			'-----BEGIN OPENSSH PRIVATE KEY-----\nsecret\n'
		);
		const privateKey = await readFile(join(dir, 'e2e-private.pem'), 'utf8');
		expect(
			decryptPluginE2eParam(privateKey, envelope, { paramKey: 'sshPrivateKey' })
		).toContain('secret');
	});
});
