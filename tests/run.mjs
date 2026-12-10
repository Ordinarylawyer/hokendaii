// すべてのテストを順に実行する: node tests/run.mjs
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
let ok = true;
for (const t of ['engine.mjs', 'examples.mjs', 'kyotsu.mjs', 'care.mjs', 'wage.mjs', 'akai.mjs', 'lossrate.mjs', 'property.mjs', 'heirs.mjs', 'jpdate.mjs', 'privacy.mjs']) {
  console.log(`== ${t}`);
  const r = spawnSync(process.execPath, [fileURLToPath(new URL(t, import.meta.url))], { stdio: 'inherit', env: process.env });
  if (r.status !== 0) ok = false;
}
// 画面が読むデータ（site/js/data.mjs）が data/*.json と合っているか
{
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../tools/build-data.mjs', import.meta.url)), '--check'], { stdio: 'inherit', env: process.env });
  if (r.status !== 0) ok = false;
}
console.log(ok ? 'ALL PASS' : 'FAILED');
process.exit(ok ? 0 : 1);
