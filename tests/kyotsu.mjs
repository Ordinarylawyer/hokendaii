// 共通書式に沿った入力（detail.mjs）・共通書式への書き出し（kyotsu.mjs・xlsx.mjs）のテスト
// tests/local/kyotsu.xlsx（裁判所公表の共通書式。リポジトリには入れない）があれば、実物への書き込みも確かめる
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { leibniz, ageAt, computeDetail, emptyDetail, emptyCase } from '../site/js/app/detail.mjs';
import { buildWrites, checkTemplate, READ_SHEETS } from '../site/js/app/kyotsu.mjs';
import { buildListSheets, damageItems } from '../site/js/app/sheet.mjs';
import { listHtml } from '../site/js/app/listview.mjs';
import { readKyotsu, readSide, applyWrites, readHeirs } from '../site/js/app/kyotsu-read.mjs';
import { readSheets } from '../site/js/app/xlsx.mjs';
import { SHEETS } from '../site/js/app/kyotsu.mjs';
import { buildWorkbook, setCells, shiftFormula, dropCachedValues, unescXml, dateSerial, fillWorkbook } from '../site/js/app/xlsx.mjs';
import { EXAMPLES } from '../site/js/app/examples.mjs';
import { run, stateFromExample, mergedOf, normalize } from '../site/js/app/model.mjs';
import * as EX_DETAILS from '../site/js/app/examples-detail.mjs';
import { JSZip } from './jszip.mjs';

let pass = 0, fail = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log('  ok  ', name); } catch (e) { fail++; console.log('  NG  ', name); console.log(e.message); } };
const ex = () => stateFromExample(EXAMPLES.find((e) => e.id === 'kyotsu-detail'));
const cellsOf = (w, sheet) => Object.fromEntries(w.cells[sheet].map((x) => [x.cell, x.value]));

await t('満年齢・ライプニッツ係数（共通書式と同じ式）', () => {
  assert.equal(ageAt('1985-06-15', '2025-03-31'), 39);
  assert.equal(ageAt('1985-06-15', '2025-06-14'), 40);          // DATEDIF(生年月日, 基準日 + 1) なので誕生日の前日に年をとる
  assert.equal(leibniz(0.03, 39, 39, 44), 4.5797);
  assert.equal(leibniz(0.03, 39, 44, 44), 0);
});

await t('入院雑費・通院交通費・休業損害・逸失利益の自動計算', () => {
  const s = ex();
  const c = computeDetail(s.detail, s.case, { accidentDate: s.basic.accidentDate, rate: 0.03 });
  assert.equal(c.hospMisc.days, 16); assert.equal(c.items.hospMisc, 24000);
  assert.deepEqual(c.transportRows.map((x) => [x.daysUsed, x.amount]), [[14, 11200], [20, 12000]]);
  assert.deepEqual(c.kPeriods.slice(0, 2).map((p) => [p.start, p.days, p.amount]), [['2024-04-10', 113, 1356000], ['2024-08-01', 92, 552000]]);
  assert.equal(c.fixedAge, 39);
  assert.equal(c.items.ippitsu, 1030432);
  assert.equal(c.total, 6420632);
  // 空の入力では 0
  assert.equal(computeDetail(emptyDetail(), emptyCase(), { accidentDate: '', rate: 0.03 }).total, 0);
});

await t('共通書式への書き込み：原告欄・上書きあり', () => {
  const s = ex(), v = run(s);
  const w = buildWrites(s, v, { side: 'plaintiff', override: true, remarks: true, writeCase: true, today: '2026-12-02' });
  const D = cellsOf(w, '損害額一覧表'), C = cellsOf(w, '事案の概要'), B = cellsOf(w, '治療費等集計表');
  assert.equal(C.E11, dateSerial('2024-04-10'));
  assert.equal(C.I38, dateSerial('1985-06-15'));
  assert.equal(C.D4, '原告　甲野太郎');
  assert.equal(B.H8, 800000);
  assert.equal(D.F53, 0.1);
  assert.equal(D.F56, -1005000);   // 任意保険金（治療費）
  assert.equal(D.F57, -300000);    // 任意保険金（その他）
  assert.equal(D.F60, -563949);    // 自賠責は遅延損害金に充当した分を除いた元本充当額
  assert.match(D.G60, /うち遅延損害金 186,051円、元本 563,949円/);
  assert.equal(D.F73, 390962);
  assert.ok(!('F7' in D) && !('F37' in D));
  assert.ok(w.notes.some((x) => /アプリで選んだ見解/.test(x)) && !w.notes.some((x) => /共通書式の自動計算（/.test(x)));   // 原告欄の治療費・休業損害は共通書式の式に任せる
});

await t('共通書式への書き込み：備考を書かない・上書きしない', () => {
  const s = ex(), v = run(s);
  const a = cellsOf(buildWrites(s, v, { side: 'trial1', override: true, remarks: false, writeCase: false }), '損害額一覧表');
  assert.equal(a.L60, -563949); assert.ok(!('M60' in a));
  assert.equal(a.L37, 1908000); assert.equal(a.L38, 1030432);
  const b = cellsOf(buildWrites(s, v, { side: 'plaintiff', override: false, writeCase: false }), '損害額一覧表');
  assert.equal(b.F60, -750000); assert.ok(!('G60' in b));
});

await t('簡単な入力（費目ごとの金額）からの書き込み', () => {
  const s = stateFromExample(EXAMPLES.find((e) => e.id === 'fictional'));
  s.detail.enabled = false;
  const w = buildWrites(s, run(s), { side: 'plaintiff', override: true, writeCase: false });
  const D = cellsOf(w, '損害額一覧表');
  const total = s.damages.reduce((x, d) => x + Number(d.amount), 0);
  const written = Object.entries(D).filter(([c, val]) => /^F(7|1[2-9]|2\d|3[0-9]|4[0-7])$/.test(c) && typeof val === 'number').reduce((x, [, val]) => x + val, 0);
  assert.equal(written, total);
});

await t('xlsx：共有数式の親セルを上書きしても子セルの式が残る', () => {
  assert.equal(shiftFormula('IF($F9="","",$F9)+A1', 1, 0), 'IF($F10="","",$F10)+A2');
  assert.equal(shiftFormula('SUM(H8:H104)*$B$1', 0, 2), 'SUM(J8:J104)*$B$1');
  const xml = '<worksheet><sheetData><row r="9"><c r="L9" s="1"><f t="shared" ref="L9:L10" si="0">$F9*2</f><v>0</v></c></row><row r="10"><c r="L10" s="1"><f t="shared" si="0"/><v>0</v></c></row></sheetData></worksheet>';
  const out = setCells(xml, [{ cell: 'L9', value: 5 }, { cell: 'F12', value: '甲' }]);
  assert.match(out, /<c r="L9" s="1"><v>5<\/v><\/c>/);
  assert.match(out, /<c r="L10" s="1"><f>\$F10\*2<\/f>/);
  assert.match(out, /<row r="12"><c r="F12" t="inlineStr"><is><t xml:space="preserve">甲<\/t><\/is><\/c><\/row>/);
  // 文字参照は 1 回だけ戻す（「&amp;lt;」は「&lt;」のまま）。共有数式を展開しても、数式の中の文字列が化けない
  assert.equal(unescXml('&amp;lt; &lt; &#65;&#x42; &quot;'), '&lt; < AB "');
  const x2 = '<worksheet><sheetData><row r="1"><c r="A1"><f t="shared" ref="A1:A2" si="3">IF(B1&lt;0,"&amp;lt;",B1)</f></c></row><row r="2"><c r="A2"><f t="shared" si="3"/></c></row></sheetData></worksheet>';
  assert.match(setCells(x2, [{ cell: 'A1', value: 1 }]), /<c r="A2"><f>IF\(B2&lt;0,&quot;&amp;lt;&quot;,B2\)<\/f>/);
  assert.equal(dropCachedValues('<c r="A1" t="str"><f>B1</f><v>x</v></c><c r="A2"><v>3</v></c>'), '<c r="A1"><f>B1</f></c><c r="A2"><v>3</v></c>');
});

await t('独自の一覧表：金額が計算結果と一致し、Excel として組み立てられる', async () => {
  for (const id of ['kyotsu-detail', 'fictional', 'R05-10-16']) {
    const s = stateFromExample(EXAMPLES.find((e) => e.id === id)), v = run(s);
    const items = damageItems(s, v);
    assert.equal(items.reduce((x, i) => x + i.amount, 0), v.r.damageTotal, id);
    const sheets = buildListSheets(s, v, { today: '2026-12-02' });
    const cells = sheets[0].rows.flat().filter(Boolean);
    const has = (n) => cells.some((c) => c.v === n);
    assert.ok(has(v.r.damageTotal) && has(v.r.principal) && has(v.r.afterNegligence), id);
    assert.ok(!cells.some((c) => typeof c.v === 'string' && /undefined|NaN/.test(c.v)), `${id}: undefined/NaN`);
    const zip = await JSZip.loadAsync(await buildWorkbook(JSZip, sheets));
    assert.equal(Object.keys(zip.files).filter((p) => /worksheets\/sheet\d+\.xml$/.test(p)).length, sheets.length);
    for (const p of Object.keys(zip.files).filter((x) => x.endsWith('.xml'))) assert.doesNotMatch(await zip.file(p).async('string'), /<f>/, '数式を入れない');
  }
  const s = ex(), v = run(s);
  assert.deepEqual(buildListSheets(s, v).map((x) => x.name), ['損害額一覧', '治療費等の明細', '計算の明細']);
});

await t('共通書式に沿った入力がない費目は、費目ごとの金額を使う', () => {
  const s = ex();
  s.damages = [
    { group: 'medical', label: '治療費（概算）', amount: '999' },          // 詳しい入力があるので使わない
    { group: 'care', label: '将来介護費', amount: '50,000' },              // 詳しい入力がないので使う
    { group: 'other', label: '車椅子', amount: '20000' },
  ];
  const v = run(s);
  assert.equal(v.r.damageTotal, 6420632 + 50000 + 20000);
  const D = cellsOf(buildWrites(s, v, { side: 'plaintiff', override: true, writeCase: false }), '損害額一覧表');
  assert.equal(D.F22, 50000); assert.equal(D.E22, '将来介護費');
  assert.equal(D.F31, 20000);
  assert.ok(!('F7' in D));                                               // 治療費は集計表の式に任せる（999 は書かない）
  const items = damageItems(s, v);
  assert.equal(items.reduce((x, i) => x + i.amount, 0), v.r.damageTotal);
  assert.ok(items.some((i) => i.label === '将来介護費') && !items.some((i) => i.amount === 999));
  // 詳しい入力を使わないときは、費目ごとの金額だけ
  s.detail.enabled = false;
  assert.equal(run(s).r.damageTotal, 999 + 50000 + 20000);
});

await t('架空の設例の共通書式に沿った入力は、費目ごとの合計が「費目ごとの金額」と同じ', () => {
  const { EXAMPLE_DETAILS } = EX_DETAILS;
  for (const id of Object.keys(EXAMPLE_DETAILS)) {
    const s = stateFromExample(EXAMPLES.find((e) => e.id === id));
    assert.ok(s.detail.enabled, id);
    const m = mergedOf(s);
    const sum = (list) => { const o = {}; for (const x of list) o[x.group] = (o[x.group] || 0) + Number(x.amount); return o; };
    const simple = sum(s.damages.filter((x) => Number(x.amount)));
    const used = sum([...m.detail, ...m.simple]);
    assert.deepEqual(used, simple, id);
    assert.equal(m.unused.length + m.simple.length, s.damages.filter((x) => Number(x.amount)).length, id);
    const v = run(s); s.detail.enabled = false;
    assert.equal(run(s).r.principal, v.r.principal, id);
  }
});

await t('自家用車の通院交通費・後遺障害の「自賠責認定と同じ」', () => {
  const s = ex();
  const c = computeDetail(s.detail, s.case, { accidentDate: s.basic.accidentDate, rate: 0.03 });
  const b = c.transportRows[1];
  assert.equal(b.car, true); assert.equal(b.oneWayCost, 300); assert.equal(b.amount, 12000);  // 20km × 15円 × 2 × 20日
  const x = computeDetail({ ...s.detail, transport: [{ hospital: 'Ａ病院', method: '自家用車', oneWay: '999', km: '12.5', perKm: '15', days: '3', evidence: '', note: '' }] }, s.case, { accidentDate: s.basic.accidentDate, rate: 0.03 });
  assert.equal(x.transportRows[0].amount, 1125);                                                // 12.5 × 15 × 2 × 3（運賃の欄は使わない）
  const w = buildWrites(s, run(s), { side: 'plaintiff', override: true, writeCase: true });
  const B = cellsOf(w, '治療費等集計表'), C = cellsOf(w, '事案の概要');
  assert.equal(B.E112, 300);
  assert.ok(Object.entries(B).some(([k, v]) => /^[A-Z]+112$/.test(k) && /自家用車 片道20km × 15円\/km/.test(String(v))));
  assert.equal(C.K72, '14級9号');                                                               // 「自賠責認定と同じ」なら自賠責の等級を書く
  // 前の版の JSON（「自賠責認定と同じ」の文字）は、チェックに置き換える
  const old = normalize({ ...s, case: { ...s.case, sequelae: [{ part: '頚部痛', jibai: '14級9号', claim: '自賠責認定と同じ' }] } });
  assert.deepEqual(old.case.sequelae[0], { part: '頚部痛', jibaiCode: 'II-14', jibaiNo: '9', same: true, claimCode: '', claimNo: '' });
});

await t('読み込み：原告側の欄を写す式をたどり、例示の文字は入力としない', () => {
  const sheets = {
    [SHEETS.damages]: {
      F8: { v: 30000, f: null }, G8: { v: 'コルセット', f: null },
      L8: { v: null, f: 'IF($F8="","",$F8)' },          // 試算1：原告側の欄を写すだけ
      I8: { v: 20000, f: null }, J8: { v: '必要性を争う', f: null },
      G7: { v: '治療費等集計表のとおり', f: null },       // 例示
      J59: { v: 0, f: 'I203' },                          // 他の行を参照する式（理由等として読まない）
    },
    [SHEETS.bills]: {}, [SHEETS.case]: { E11: { v: 44927, f: null }, D4: { v: '原告　○○', f: null } },
  };
  const k = readKyotsu(sheets);
  assert.equal(k.caseHasData, false); assert.equal(k.accidentDate, '');
  assert.equal(k.sides.plaintiff.rows.find((r) => r.row === 8).amount, 30000);
  assert.equal(k.sides.trial1.rows.find((r) => r.row === 8).amount, 30000);
  assert.equal(k.sides.trial1.hasData, false);                                  // 写しているだけの欄は入力なし
  const def = k.sides.defendant;
  assert.equal(def.hasData, true); assert.equal(def.rows.find((r) => r.row === 8).reason, '必要性を争う');
  assert.equal(k.sides.plaintiff.rows.find((r) => r.row === 7).reason, '');    // 例示の文字は読まない
  assert.equal(def.rows.find((r) => r.row === 59), undefined);
});

await t('独自の一覧表を画面で見る HTML', () => {
  for (const id of ['kyotsu-detail', 'fictional', 'R05-10-16']) {
    const s = stateFromExample(EXAMPLES.find((e) => e.id === id)), v = run(s);
    const html = listHtml(buildListSheets(s, v, { today: '2026-12-03' }));
    assert.doesNotMatch(html, /undefined|NaN|\[object/, id);
    assert.ok(html.includes(v.r.principal.toLocaleString('ja-JP')), `${id} 残元本`);
    assert.doesNotMatch(html, /\sstyle="|<script/i, `${id} style 属性・スクリプトを使わない`);
    // どの行も表の幅で終わる（列の数がそろう）
    for (const table of html.match(/<table class="lv">[\s\S]*?<\/table>/g)) {
      const widths = [...table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<t[dh]([^>]*)>/g)].reduce((n, c) => n + Number(/colspan="(\d+)"/.exec(c[1])?.[1] || 1), 0));
      assert.equal(new Set(widths).size, 1, `${id} 列の数 ${[...new Set(widths)]}`);
    }
  }
});


await t('物損を書き出し、読み直す（経済的全損・休車損・車両保険金の代位・相手方の保険金）', () => {
  const s = ex();
  s.basic.negligencePercent = '30';
  const pr = s.property;
  pr.enabled = true;
  pr.repair.amount = '878850';
  pr.kyusha.daily = '29497'; pr.kyusha.days = '4';
  pr.rental.daily = '5000'; pr.rental.days = '3';
  pr.insurance.paid = '778850'; pr.insurance.deductible = '100000'; pr.insurance.evidence = '乙11';
  pr.paid.push({ label: '被告の対物賠償保険金', amount: '10000', date: '', note: '' });
  pr.attorney = '20000';
  const v = run(s);
  const w = buildWrites(s, v, { side: 'plaintiff', override: true, writeCase: true });
  const c = cellsOf(w, SHEETS.damages);
  assert.equal(c.F78, 878850); assert.equal(c.F80, 15000); assert.equal(c.G80, '5,000円×3日');
  assert.equal(c.E81, '休車損'); assert.equal(c.F81, 117988);
  assert.equal(c.F91, 0.3);
  // 車両保険金：94 行に支払額を控除、95 行に過失割合分への充当を書き戻す（差し引き −515,195円＝代位額。U13 案A：修理費だけに対応）
  assert.equal(c.F94, -778850); assert.equal(c.G94, 778850); assert.equal(c.H94, '乙11');
  assert.equal(c.E95, '車両保険金のうち過失割合分への充当（控除しない）'); assert.equal(c.F95, 263655);
  assert.equal(c.F94 + c.F95, -515195);
  assert.match(c.G95, /裁判基準差額説（保険法25条1項2号・2項）。車両保険金 778,850円（免責 100,000円）は、まず対応する損害（車両修理費、計 878,850円）のうち被保険者の過失割合分（30%、263,655円）に充当され、残り 515,195円 の範囲で保険会社が代位する。支払額 778,850円 − 過失割合分への充当 263,655円 ＝ 控除額 515,195円。.*車両保険金は車両損害（修理費等）を填補するものとして計算（東京地判平成29年10月19日・金判1552号55頁参照）$/);
  assert.equal(c.E96, '被告の対物賠償保険金'); assert.equal(c.F96, -10000); assert.equal(c.G96, 10000);
  // 理由等を書かない設定では、考え方の注記は書かない（数値は書く）
  const cq = cellsOf(buildWrites(s, v, { side: 'trial1', override: true, remarks: false }), SHEETS.damages);
  assert.deepEqual([cq.L94, cq.M94, cq.L95, cq.M95], [-778850, 778850, 263655, undefined]);
  assert.equal(c.F104, 20000);
  assert.ok(w.notes.some((x) => x.includes('過失割合分への充当 263,655円 を書き戻しました')));
  // 案B
  s.options.U13 = 'B';
  const cb = cellsOf(buildWrites(s, v, { side: 'plaintiff', override: true }), SHEETS.damages);
  assert.equal(cb.F94 + cb.F95, -(778850 - Math.floor((878850 + 15000 + 117988) * 0.3)));
  assert.match(cb.G95, /車両修理費・代車費用・休車損、計 1,011,838円.*当該事故に係る物的損害の全体を填補するものとして計算/);
  // 読み直す（被告側の欄に書いたものを読む）
  s.options.U13 = 'A';
  const wd = buildWrites(s, v, { side: 'defendant', override: true });
  const p = readSide(applyWrites({ [SHEETS.damages]: {}, [SHEETS.bills]: {}, [SHEETS.case]: {} }, wd.cells), 'defendant', s.case, s.basic.accidentDate).prop;
  assert.equal(p.hasData, true);
  assert.equal(p.property.repair.amount, '878850');
  assert.deepEqual([p.property.kyusha.daily, p.property.kyusha.days, p.property.rental.daily, p.property.rental.days], ['29497', '4', '5000', '3']);
  assert.equal(p.property.insurance.paid, '778850');
  assert.equal(p.property.negligencePercent, '30');
  assert.equal(p.property.paid.length, 1);   // 書き戻しの行は既払金として読まない
  assert.equal(p.property.paid[0].amount, '10000');
  assert.equal(p.insurance, -515195);
  assert.equal(p.afterPay, 1011838 - 303551 - 515195 - 10000);
  // 経済的全損の書き出しと読み直し
  const s2 = ex();
  s2.property.enabled = true;
  Object.assign(s2.property.repair, { amount: '1413212' });
  Object.assign(s2.property.totalLoss, { market: '350000', buyCost: '60550' });
  s2.property.hyoka.percent = '10';
  const w2 = buildWrites(s2, run(s2), { side: 'defendant', override: true });
  const c2 = cellsOf(w2, SHEETS.damages);
  assert.equal(c2.I78, 0); assert.match(c2.J78, /経済的全損のため計上しない（修理費 1,413,212円 ＞ 時価額 350,000円＋買替諸費用 60,550円）/);
  assert.deepEqual([c2.E81, c2.I81, c2.E82, c2.I82, c2.E83], ['買換差額', 350000, '登録手続関係費', 60550, undefined]);
  const p2 = readSide(applyWrites({ [SHEETS.damages]: {}, [SHEETS.bills]: {}, [SHEETS.case]: {} }, w2.cells), 'defendant', s2.case, '').prop.property;
  assert.deepEqual([p2.totalLoss.mode, p2.repair.amount, p2.totalLoss.market, p2.totalLoss.buyCost], ['yes', '1413212', '350000', '60550']);
  // 共通書式に沿った入力を使わない設定なら、物損の欄の損害は書かない（費目ごとの金額を書く）
  const s3 = ex(); s3.property.repair.amount = '100000'; s3.propertyDamages = [{ kind: 'hyoka', label: '', amount: '20000', cover: '' }];
  const c3 = cellsOf(buildWrites(s3, run(s3), { side: 'plaintiff', override: true }), SHEETS.damages);
  assert.deepEqual([c3.F78, c3.E81, c3.F81], [undefined, '評価損', 20000]);
  // 名前等を消した状態と、古い保存データ
  assert.equal(normalize({}).property.totalLoss.mode, 'auto');
  assert.equal(normalize({ property: { totalLoss: { mode: 'x' } }, options: { U13: 'Z' } }).options.U13, 'A');
});

await t('書面に書く文字に、論点番号・案の記号・アプリ名を書かない（全部の設例・全部の欄）', () => {
  const bad = /\bU\d+\b|案[A-D]|hokendaii|アプリ/;
  for (const e of EXAMPLES) {
    for (const u of ['A', 'B']) {
      const s = stateFromExample(e);
      for (const id of ['U1', 'U2', 'U6', 'U9', 'U10', 'U12', 'U13']) s.options[id] = u;
      const v = run(s);
      if (!v.ok) continue;
      for (const side of ['plaintiff', 'defendant', 'trial1']) {
        const w = buildWrites(s, v, { side, override: true, writeCase: true });
        for (const list of Object.values(w.cells)) for (const x of list) if (typeof x.value === 'string') assert.ok(!bad.test(x.value), `${e.id} ${side} ${x.cell}: ${x.value}`);
      }
      const sheets = buildListSheets(s, v, { today: '2026-12-07' });
      for (const sh of sheets) for (const row of sh.rows) for (const c of row || []) if (c && typeof c.v === 'string' && !/^このアプリ（hokendaii）が独自の体裁/.test(c.v)) assert.ok(!bad.test(c.v), `${e.id} 一覧表 ${sh.name}: ${c.v}`);
    }
  }
});

await t('死亡事案：相続等一覧表に相続人ごとに書き、責任原因に民法711条を加え、読み直す', () => {
  const s = ex();
  s.basic.accidentDate = '2025-04-01'; s.basic.negligencePercent = '20'; s.basic.predispositionPercent = '';
  s.options.attorneyMode = 'rate'; s.options.attorneyPercent = '10';
  s.detail.enabled = false;
  s.damages = [{ group: 'ippitsu', label: '死亡逸失利益', amount: '40000000' }, { group: 'solatium', label: '死亡慰謝料', amount: '24000000' }];
  s.payments = [{ date: '2025-09-30', type: 'jibai', amount: '30000000', application: '', note: '', niniKind: 'other', heir: '' }, { date: '2025-12-15', type: 'pension_izoku', amount: '3000000', application: '', note: '', niniKind: 'other', heir: 'h1' }];
  s.case.liability = [{ subject: '被告', basis: '民法７０９条', detail: '', evidence: '' }, { subject: '被告', basis: '自賠法３条', detail: '', evidence: '' }];
  s.case.fixedDate = ''; s.case.plaintiff = '';
  s.death = { enabled: true, decedent: '甲野太郎', deathDate: '2025-04-01', source: '', heirs: [
    { key: 'h1', name: '甲野花子', relation: '配偶者', share: '1/2', own: '1000000', ownOther: '', ownOtherLabel: '' },
    { key: 'h2', name: '甲野一郎', relation: '子', share: '1/2', own: '500000', ownOther: '300000', ownOtherLabel: '墓碑建立費' }] };
  s.propertyDamages = [{ kind: 'repair', label: '', amount: '1000001', cover: '' }];   // 物損：過失2割で 800,001円
  const v = run(s);
  const w = buildWrites(s, v, { side: 'plaintiff', override: true, writeCase: true });
  const h = cellsOf(w, SHEETS.heirs), c = cellsOf(w, SHEETS.case), d = cellsOf(w, SHEETS.damages);
  // 物損は被相続人の物損の合計を相続分で分ける（53 行。円未満切り捨て）
  assert.equal(v.death.propertyTotal, 800001);
  assert.deepEqual([h.F53, h.G53], [400000, 400000]);
  assert.deepEqual(v.death.heirs.map((x) => x.property), [400000, 400000]);
  assert.equal(d.F78, 1000001);   // 被相続人の欄（損害額一覧表の物的損害）にも書く
  assert.deepEqual([h.E5, h.F5, h.G5, h.E6, h.G6], ['甲野花子', '配偶者', 0.5, '甲野一郎', 0.5]);
  assert.deepEqual([h.F24, h.G24, h.G25, h.E24, h.E25], [1000000, 500000, 300000, '固有の慰謝料（民法711条）', 'その他の固有の損害']);
  assert.equal(h.F33, 0.2);
  // 控除後（23 行 ＋ 固有の損害の過失相殺後 ＋ その相続人だけの給付）が、相続人ごとの残元本になる
  const [a, b] = v.death.heirs.map((x) => x.view.r);
  assert.equal(h.F23 + (1000000 - 200000) + (h.F38 || 0), a.principal);
  assert.equal(h.G23 + (800000 - 160000), b.principal);
  assert.equal(h.F38, -2400000); assert.equal(h.G38, undefined);
  assert.deepEqual([h.F44, h.G44], [a.attorney, b.attorney]);
  assert.equal(d.F73, undefined);   // 被相続人の欄には弁護士費用を書かない
  assert.deepEqual([c.E27, c.F27, c.E29, c.F29], ['その他', '民法７０９条、７１１条', 'その他', '自賠法３条、民法７１１条']);
  assert.deepEqual([c.D4, c.D69], ['原告　甲野花子ほか1名', '死亡日']);
  // 被告側の欄では相続等一覧表に書かない
  assert.equal(cellsOf(buildWrites(s, v, { side: 'defendant', override: true }), SHEETS.heirs).E5, undefined);
  // 読み直す
  const back = readHeirs(applyWrites({ [SHEETS.heirs]: {} }, w.cells));
  assert.deepEqual(back.map((x) => [x.name, x.relation, x.share, x.own, x.ownOther, x.ownOtherLabel]), [['甲野花子', '配偶者', '1/2', '1000000', '', ''], ['甲野一郎', '子', '1/2', '500000', '300000', 'その他の固有の損害']]);
  // 固有の慰謝料がなければ 711 条は加えない
  s.death.heirs.forEach((x) => { x.own = ''; });
  assert.equal(cellsOf(buildWrites(s, run(s), { side: 'plaintiff', override: true, writeCase: true }), SHEETS.case).E27, '民法７０９条');
});

// 相続人が10人（妻1/2、子9人各18分の1）の死亡事案
const manyHeirs = () => {
  const s = ex();
  s.basic.accidentDate = '2025-04-01'; s.basic.negligencePercent = '0'; s.basic.predispositionPercent = '';
  s.detail.enabled = false;
  s.damages = [{ group: 'ippitsu', label: '死亡逸失利益', amount: '36000000' }];
  s.payments = [];
  s.death = { enabled: true, decedent: '甲野太郎', deathDate: '2025-04-01', source: '', heirs: [
    { key: 'h1', name: '甲野花子', relation: '配偶者', share: '1/2', own: '1000000', ownOther: '', ownOtherLabel: '' },
    ...Array.from({ length: 9 }, (_, i) => ({ key: `h${i + 2}`, name: `甲野子${i + 1}`, relation: '子', share: '1/18', own: '100000', ownOther: '', ownOtherLabel: '' })),
  ] };
  return s;
};
await t('死亡事案：相続人が8人を超えるときは、相続等一覧表を複製したシートに8人ずつ書き、読み直せる', () => {
  const s = manyHeirs(), v = run(s);
  const w = buildWrites(s, v, { side: 'plaintiff', override: true, writeCase: true });
  const h1 = cellsOf(w, SHEETS.heirs), h2 = cellsOf(w, `${SHEETS.heirs}(2)`);
  assert.deepEqual([h1.E5, h1.E12, h1.M23, h2.E5, h2.E6, h2.E7], ['甲野花子', '甲野子7', 2000000, '甲野子8', '甲野子9', undefined]);
  assert.equal(h2.F23 + 100000, v.death.heirs[8].view.r.principal);
  assert.equal(h2.F33, 0);
  assert.match(h2.P16, /9人目から10人目（2枚目／全2枚）/);
  assert.ok(w.notes.some((n) => n.includes('相続等一覧表（死亡事案で使用）(2)')));
  const back = readHeirs(applyWrites({ [SHEETS.heirs]: {}, [`${SHEETS.heirs}(2)`]: {} }, w.cells));
  assert.deepEqual(back.map((x) => [x.key, x.name, x.share]).slice(7), [['h8', '甲野子7', '1/18'], ['h9', '甲野子8', '1/18'], ['h10', '甲野子9', '1/18']]);
});

const TEMPLATE = new URL('./local/kyotsu.xlsx', import.meta.url);
if (fs.existsSync(TEMPLATE)) {
  await t('実物の共通書式：相続人が8人を超えると相続等一覧表を複製し、読み直せる', async () => {
    const s = manyHeirs(), v = run(s);
    const w = buildWrites(s, v, { side: 'plaintiff', override: true, writeCase: true });
    const out = await fillWorkbook(JSZip, fs.readFileSync(TEMPLATE), w.cells);
    const zip = await JSZip.loadAsync(out);
    const wb = await zip.file('xl/workbook.xml').async('string');
    assert.match(wb, /<sheet name="相続等一覧表（死亡事案で使用）" [^>]*\/><sheet name="相続等一覧表（死亡事案で使用）\(2\)" /);
    assert.match(wb, /<definedName name="_xlnm.Print_Area" localSheetId="4">'相続等一覧表（死亡事案で使用）\(2\)'!\$D\$15:\$S\$70<\/definedName>/);
    assert.match(await zip.file('[Content_Types].xml').async('string'), /worksheets\/sheet6\.xml/);
    const sheets = await readSheets(JSZip, out, READ_SHEETS);
    assert.equal(readKyotsu(sheets).heirs.length, 10);
    // 複製しても、もう一度書き出せる（複製のあるファイルに書き足す）
    const again = await fillWorkbook(JSZip, out, w.cells);
    assert.equal(((await (await JSZip.loadAsync(again)).file('xl/workbook.xml').async('string')).match(/相続等一覧表（死亡事案で使用）\(2\)" sheetId/g) || []).length, 1);
  });
  await t('実物の共通書式に書き込める（tests/local/kyotsu.xlsx）', async () => {
    const s = ex(), v = run(s);
    const w = buildWrites(s, v, { side: 'plaintiff', override: true, remarks: true, writeCase: true, today: '2026-12-02' });
    const out = await fillWorkbook(JSZip, fs.readFileSync(TEMPLATE), w.cells);
    const zip = await JSZip.loadAsync(out);
    assert.ok(!zip.file('xl/calcChain.xml'));
    assert.match(await zip.file('xl/workbook.xml').async('string'), /fullCalcOnLoad="1"/);
    const all = (await Promise.all(Object.keys(zip.files).filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/.test(p)).map((p) => zip.file(p).async('string')))).join('');
    assert.match(all, /<c r="F60"[^>]*><v>-563949<\/v><\/c>/);
    // 書き込んだ共通書式を読み直すと、欄ごとの小計・過失相殺後・控除後・合計がアプリの計算と一致する
    const blankSheets = await readSheets(JSZip, fs.readFileSync(TEMPLATE), Object.values(SHEETS));
    assert.equal(readKyotsu(blankSheets).caseHasData, false);
    assert.deepEqual(Object.values(readKyotsu(blankSheets).sides).filter((x) => x.hasData), []);
    for (const id of ['kyotsu-detail', 'kyotsu-care', 'fictional', 'common-death', 'pre-pension', 'common-whiplash', 'H24-02-20', 'R05-10-16']) {
      for (const side of ['plaintiff', 'defendant', 'trial3']) {
        const st = stateFromExample(EXAMPLES.find((e) => e.id === id)), vv = run(st);
        const k2 = readKyotsu(await readSheets(JSZip, await fillWorkbook(JSZip, fs.readFileSync(TEMPLATE), buildWrites(st, vv, { side, override: true, writeCase: true }).cells), Object.values(SHEETS)));
        const x = k2.sides[side];
        assert.ok(x.hasData, `${id} ${side}`);
        assert.equal(x.subtotal, vv.r.damageTotal, `${id} ${side} 小計`);
        // 減額の欄にアプリの額を書くので、過失相殺後・控除後もアプリの計算と一致する
        assert.equal(x.afterNeg, vv.r.afterNegligence, `${id} ${side} 過失相殺後`);
        assert.equal(x.afterPay, vv.r.principal, `${id} ${side} 控除後`);
        assert.equal(x.attorney, vv.r.attorney, `${id} ${side} 弁護士費用`);
        // 既払金として取り込むと、種類ごとの合計が元の入力と同じ
        const byType = (l) => { const o = {}; for (const p of l) o[p.type] = (o[p.type] || 0) + Number(String(p.amount).replace(/,/g, '')); return o; };
        assert.deepEqual(byType(x.payments), byType(st.payments.filter((p) => !['non_deductible', 'jinsho_jibai_recovery'].includes(p.type))), `${id} ${side} 既払金`);
        // 任意保険金・自賠責保険金は、支払ごとに支払日も戻る
        const dated = (l) => l.filter((p) => ['nini', 'jibai'].includes(p.type)).map((p) => `${p.type} ${p.date} ${Number(String(p.amount).replace(/,/g, ''))} ${p.application || (p.type === 'nini' ? st.options.applicationNini : st.options.application)}`).sort();
        assert.deepEqual(dated(x.payments), dated(st.payments), `${id} ${side} 支払日`);
        assert.equal(k2.case.plaintiff, st.case.plaintiff); assert.equal(k2.case.birth, st.case.birth); assert.equal(k2.accidentDate, st.basic.accidentDate);
        // 読んだ明細から計算し直しても、共通書式に沿った入力の損害額は同じ
        const st2 = JSON.parse(JSON.stringify(st)); st2.detail = { ...x.detail, enabled: true }; st2.damages = [];
        const m1 = mergedOf(st), m2 = mergedOf(st2);
        const sum = (l) => l.reduce((a, y) => a + Number(y.amount), 0);
        if (st.detail.enabled) assert.equal(sum(m2.detail), sum(m1.detail), `${id} ${side} 明細`);
      }
    }
    // 空の共通書式は覚えてよい。書き込んだものは覚えない
    const blank = await checkTemplate(JSZip, fs.readFileSync(TEMPLATE));
    assert.ok(blank.ok && blank.blank, JSON.stringify(blank));
    const filled = await checkTemplate(JSZip, out);
    assert.ok(filled.ok && !filled.blank && filled.filled.includes('治療費等集計表!H8'));
    const fake = await JSZip.loadAsync(fs.readFileSync(TEMPLATE)); fake.file('xl/workbook.xml', (await fake.file('xl/workbook.xml').async('string')).replace('name="事案の概要"', 'name="別"'));
    assert.equal((await checkTemplate(JSZip, await fake.generateAsync({ type: 'uint8array' }))).ok, false);
    await assert.rejects(fillWorkbook(JSZip, fs.readFileSync(TEMPLATE), { 存在しないシート: [{ cell: 'A1', value: 1 }] }), /シートが見つかりません/);
  });
} else console.log('  --   tests/local/kyotsu.xlsx がないので、実物の共通書式への書き込みは確かめていません');

console.log(`kyotsu: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
