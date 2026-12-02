// テストで site/vendor/jszip.min.js を読む（package.json が ES モジュール指定なので、.cjs として一時的に写して読む）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'site', 'vendor', 'jszip.min.js');
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hokendaii-')), 'jszip.cjs');
fs.copyFileSync(src, tmp);
export const JSZip = createRequire(import.meta.url)(tmp);
