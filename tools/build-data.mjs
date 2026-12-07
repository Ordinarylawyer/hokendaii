// data/*.json から、画面が読む site/js/data.mjs を作る（画面は通信をしないため、データを JS に埋め込む）
//   node tools/build-data.mjs          … 作り直す
//   node tools/build-data.mjs --check  … 最新かどうかを確かめる（テストから呼ぶ）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, 'data', f), 'utf8'));
const out = path.join(root, 'site', 'js', 'data.mjs');

export function build() {
  const cases = read('cases.json');
  const issues = read('open_issues.json');
  const statutes = read('statutes.json');
  const data = {
    asOf: issues._meta.as_of,
    cases: Object.fromEntries(cases.cases.map((c) => [c.id, {
      court: c.court, date: c.date, caseNo: c.case_no, reporter: c.reporter || '', url: c.url, holding: c.holding,
    }])),
    pending: cases.pending.map((p) => ({
      id: p.id, court: p.court, date: p.judgment_date.slice(0, 10), caseNo: p.case_no, url: p.summary_url, issue: p.issue, openIssue: p.open_issue_id,
    })),
    issues: issues.issues.map((u) => ({
      id: u.id, title: u.title, options: u.options, default: u.default, status: u.status,
      pending: !!u.pending, caseNo: u.case || '', judgmentDate: u.judgment_date || '',
    })),
    statutes: statutes.statutes.map((s) => {
      const m = /law\/([0-9A-Z]+)/.exec(s.url || '');
      return { law: s.law, article: s.article, summary: s.summary, url: m ? `https://laws.e-gov.go.jp/law/${m[1]}` : '', when: s.when || '' };
    }),
    jibaiLimits: read('jibai_limits.json'),
    legalRates: read('legal_rates.json'),
    lifeTables: (() => {
      const lt = read('life_tables.json');
      return { source: lt._meta.source, sourceUrl: lt._meta.source_url, tables: lt.tables.map((t) => ({ year: t.year, label: t.label, published: t.published, url: t.url, male: t.male, female: t.female })) };
    })(),
  };
  // 労働能力喪失率表（昭和32年7月2日基発第551号）
  const lr = read('loss_rates.json');
  data.lossRates = { source: lr._meta.source, byGrade: lr.byGrade };
  // 赤い本（令和8年版 上巻）の基準額（計算に使う。版と頁を出典として明記）
  const ah = read('akai_hon.json');
  data.akaiHon = { meta: ah._meta, standards: ah.standards, tables: ah.tables };
  // 賃金センサスは数が多いので、改行を入れずに書く
  const wage = (() => {
    const w = read('wage_census.json');
    return { source: w._meta.source, sourceUrl: w._meta.source_url, ages: w.ages, tables: w.tables.map((t) => ({ year: t.year, label: t.label, published: t.published, file: t.file, edus: t.edus, data: t.data })) };
  })();
  return `// このファイルは tools/build-data.mjs が data/*.json から作ります。直接直さないでください。\nexport const DATA = ${JSON.stringify(data, null, 1).replace(/\[\n\s+([-\d.,\n\s]+?)\n\s+\]/g, (m, body) => `[${body.replace(/\s+/g, '')}]`)};\nDATA.wageCensus = ${JSON.stringify(wage)};\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const src = build();
  if (process.argv.includes('--check')) {
    const cur = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
    if (cur !== src) { console.error('site/js/data.mjs が data/*.json と合っていません。node tools/build-data.mjs で作り直してください。'); process.exit(1); }
    console.log('site/js/data.mjs は最新です。');
  } else {
    fs.writeFileSync(out, src);
    console.log('site/js/data.mjs を作りました。');
  }
}
