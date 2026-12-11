/** 插件 e2e 参数：X25519 + HKDF-SHA256 + AES-256-GCM（浏览器 WebCrypto 对齐）。 */
import {
	createCipheriv,
	createDecipheriv,
	createPrivateKey,
	createPublicKey,
	diffieHellman,
	generateKeyPairSync,
	hkdfSync,
	randomBytes,
	randomUUID
} from 'node:crypto';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const X25519_SPKI_PREFIX = Buffer.from('302a300506032b656e032100', 'hex');

export interface E2eEnvelope {
	v: 1;
	alg: 'X25519-HKDF-SHA256-AES-256-GCM';
	keyId: string;
	ephemeralPublicKey: string;
	iv: string;
	ciphertext: string;
	tag: string;
}

function b64url(buffer: Buffer): string {
	return buffer.toString('base64url');
}

function fromB64url(value: string): Buffer {
	return Buffer.from(value, 'base64url');
}

function rawPublicKey(publicKey: ReturnType<typeof generateKeyPairSync>['publicKey']): Buffer {
	const der = publicKey.export({ format: 'der', type: 'spki' }) as Buffer;
	return der.subarray(der.length - 32);
}

function publicKeyObject(raw: Buffer) {
	return createPublicKey({
		key: Buffer.concat([X25519_SPKI_PREFIX, raw]),
		format: 'der',
		type: 'spki'
	});
}

function aad(keyId: string, paramKey: string): Buffer {
	return Buffer.from(`imx-e2e:v1:${keyId}:${paramKey}`, 'utf8');
}

function deriveKey(shared: Buffer, keyId: string, paramKey: string): Buffer {
	return Buffer.from(hkdfSync('sha256', shared, Buffer.from(keyId, 'utf8'), Buffer.from(`imx-e2e:${paramKey}`, 'utf8'), 32));
}

/** 生成 per-install 密钥对：私钥 PKCS8 PEM 0600，公钥 JSON。 */
export async function generateE2eKeypair(outDir: string): Promise<{ keyId: string; publicKey: string }> {
	const { privateKey, publicKey } = generateKeyPairSync('x25519');
	const keyId = randomUUID();
	const raw = rawPublicKey(publicKey);
	const pem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
	await mkdir(outDir, { recursive: true, mode: 0o700 });
	await writeFile(join(outDir, 'e2e-private.pem'), pem, { mode: 0o600 });
	await chmod(join(outDir, 'e2e-private.pem'), 0o600);
	await writeFile(
		join(outDir, 'e2e-public-key.json'),
		JSON.stringify({ v: 1, alg: 'X25519', keyId, publicKey: b64url(raw) }, null, 2) + '\n',
		{ mode: 0o600 }
	);
	return { keyId, publicKey: b64url(raw) };
}

/** 用 per-install 私钥解密平台存下的 envelope。 */
export function decryptPluginE2eParam(
	privateKeyPem: string,
	envelope: E2eEnvelope,
	options: { paramKey: string }
): string {
	if (
		envelope.v !== 1 ||
		envelope.alg !== 'X25519-HKDF-SHA256-AES-256-GCM' ||
		!envelope.keyId ||
		!envelope.ephemeralPublicKey ||
		!envelope.iv ||
		!envelope.ciphertext ||
		!envelope.tag
	) {
		throw new Error('e2e envelope 非法');
	}
	const privateKey = createPrivateKey(privateKeyPem);
	const shared = diffieHellman({
		privateKey,
		publicKey: publicKeyObject(fromB64url(envelope.ephemeralPublicKey))
	});
	const key = deriveKey(shared, envelope.keyId, options.paramKey);
	const decipher = createDecipheriv('aes-256-gcm', key, fromB64url(envelope.iv));
	decipher.setAAD(aad(envelope.keyId, options.paramKey));
	decipher.setAuthTag(fromB64url(envelope.tag));
	return Buffer.concat([
		decipher.update(fromB64url(envelope.ciphertext)),
		decipher.final()
	]).toString('utf8');
}

/** 供测试/浏览器对齐的加密端（插件侧一般不加密，由用户浏览器加密）。 */
export function encryptPluginE2eParamForTest(
	installPublicKey: string,
	keyId: string,
	paramKey: string,
	plaintext: string
): E2eEnvelope {
	const { privateKey, publicKey } = generateKeyPairSync('x25519');
	const shared = diffieHellman({
		privateKey,
		publicKey: publicKeyObject(fromB64url(installPublicKey))
	});
	const key = deriveKey(shared, keyId, paramKey);
	const iv = randomBytes(12);
	const cipher = createCipheriv('aes-256-gcm', key, iv);
	cipher.setAAD(aad(keyId, paramKey));
	const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
	return {
		v: 1,
		alg: 'X25519-HKDF-SHA256-AES-256-GCM',
		keyId,
		ephemeralPublicKey: b64url(rawPublicKey(publicKey)),
		iv: b64url(iv),
		ciphertext: b64url(ciphertext),
		tag: b64url(cipher.getAuthTag())
	};
}
