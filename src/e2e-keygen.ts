#!/usr/bin/env node
import { generateE2eKeypair } from './e2e.js';

const out = process.argv.includes('--out')
	? process.argv[process.argv.indexOf('--out') + 1]
	: process.env.IMX_E2E_DIR;
if (!out) {
	console.error('用法：imx-e2e-keygen --out <dir>（或设置 IMX_E2E_DIR）');
	process.exit(1);
}
const result = await generateE2eKeypair(out);
console.log(JSON.stringify(result));
