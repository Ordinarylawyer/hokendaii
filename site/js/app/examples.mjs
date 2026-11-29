// 画面の「設例」。最高裁判決の認容額を再現する設例と、架空の設例。
// expect は計算結果の期待値（1 円単位）。tests/examples.mjs が、画面と同じ手順で計算して確かめる。
// 判決の設例は、判決文・判例解説に示された数字だけを使い、当事者名は入れていない。

const st = (o) => o;   // 読みやすさのため（中身は画面の state と同じ形）

export const EXAMPLES = [
  {
    id: 'fictional',
    title: '架空の設例：労災・自賠責・任意保険が重なる後遺障害事案',
    note: '架空の数字です。費目拘束（労災の療養給付のうち過失相殺後の治療費を超える分は他の費目から引かない）、労災の控除前相殺、自賠責・任意保険の法定充当を見るための例です。',
    state: st({
      basic: { accidentDate: '2024-06-10', ratePercent: '', endDate: '2026-11-30', predispositionPercent: '', negligencePercent: '20', jinshoLimit: '', jinshoCourtStandard: '', predispositionClause: false },
      damages: [
        { group: 'medical', label: '治療費', amount: '1800000' },
        { group: 'medical_other', label: '入院雑費・通院交通費', amount: '150000' },
        { group: 'kyugyo', label: '休業損害', amount: '2400000' },
        { group: 'ippitsu', label: '後遺障害逸失利益（12級）', amount: '6500000' },
        { group: 'solatium', label: '傷害慰謝料・後遺障害慰謝料', amount: '4300000' },
      ],
      payments: [
        { date: '2024-12-20', type: 'rosai_ryoyo', amount: '1800000', application: '', note: '' },
        { date: '2024-12-20', type: 'rosai_kyugyo', amount: '1440000', application: '', note: '' },
        { date: '2025-03-14', type: 'nini', amount: '500000', application: '', note: '' },
        { date: '2025-09-30', type: 'jibai', amount: '2240000', application: '', note: '' },
        { date: '2025-11-28', type: 'rosai_shogai', amount: '1560000', application: '', note: '' },
      ],
      options: { attorneyMode: 'rate', attorneyPercent: '10' },
      recovery: { jibaiKind: 'grade12', fund: '3000000' },
    }),
    expect: null,   // tests/examples.mjs が値を固定する
  },
  {
    id: 'H22-09-13',
    title: '最判平成22年9月13日（労災・年金と自賠責の充当）',
    note: '最高裁判所判例解説民事篇平成22年度・判タ1337号93頁に示された計算過程の再現。自賠責は法定充当、任意保険は元本充当＋遅延損害金免除。労災の療養給付・休業給付の内訳は示されていないので「費目を限定せず控除」で入れている。',
    state: st({
      basic: { accidentDate: '2002-03-06', ratePercent: '5', endDate: '', predispositionPercent: '', negligencePercent: '' },
      damages: [
        { group: 'negative', label: '逸失利益等', amount: '80000000' },
        { group: 'medical', label: 'その他', amount: '18731606' },
      ],
      payments: [
        { date: '2005-03-30', type: 'nini', amount: '13316613', application: 'principal_waive', note: '' },
        { date: '2005-03-30', type: 'social_unspecified', amount: '18884263', application: '', note: '療養給付・休業給付' },
        { date: '2005-03-30', type: 'pension', amount: '3923327', application: '', note: '障害基礎年金・障害厚生年金（自賠責の支払前）' },
        { date: '2005-03-31', type: 'jibai', amount: '22190000', application: 'legal', note: '' },
        { date: '2005-06-01', type: 'pension', amount: '7761687', application: '', note: '自賠責の支払後の年金（支給確定分を含む）' },
      ],
      options: { dayCount: 'days_excl' },
    }),
    expect: { interestPaid: 9614095, principal: 42269811 },
  },
  {
    id: 'H24-02-20',
    title: '最判平成24年2月20日（人身傷害保険・裁判基準差額説）',
    note: '過失1割。人傷保険金5824万6898円のうち代位するのは5041万8676円。',
    state: st({
      basic: { accidentDate: '2005-05-01', ratePercent: '5', endDate: '', predispositionPercent: '', negligencePercent: '10' },
      damages: [{ group: 'negative', label: '損害（2人分の合計）', amount: '78282219' }],
      payments: [
        { date: '2006-01-01', type: 'nini', amount: '1239297', application: 'principal_waive', note: '' },
        { date: '2006-01-01', type: 'nini', amount: '7930904', application: 'principal_waive', note: '' },
        { date: '2007-10-25', type: 'jinsho', amount: '58246898', application: '', note: '' },
      ],
      options: { dayCount: 'years_plus_days_incl' },
    }),
    expect: { afterNegligence: 70453997, principal: 10865120, jinshoRange: 50418676 },
  },
  {
    id: 'R04-03-24',
    title: '最判令和4年3月24日（人傷一括払い後の自賠責回収）',
    note: '人傷会社が自賠責から回収した額は、被害者の請求額から引かない。人傷会社の求償額は U8（判決待ち）で変わる。',
    state: st({
      basic: { accidentDate: '2017-04-25', ratePercent: '5', endDate: '2018-05-30', predispositionPercent: '', negligencePercent: '30' },
      damages: [{ group: 'negative', label: '損害（弁護士費用を除く）', amount: '3411398' }],
      payments: [
        { date: '2017-06-30', type: 'nini', amount: '238237', application: 'principal_waive', note: '対人賠償保険金' },
        { date: '2018-03-12', type: 'jibai', amount: '750000', application: 'legal', note: '後遺障害' },
        { date: '2018-05-15', type: 'jinsho', amount: '146683', application: '', note: '' },
        { date: '2018-05-30', type: 'jinsho', amount: '963498', application: '', note: '' },
        { date: '2018-07-01', type: 'jinsho_jibai_recovery', amount: '835110', application: '', note: '' },
      ],
      options: { dayCount: 'accident_incl', attorneyMode: 'amount', attorneyAmount: '140000' },
    }),
    expect: { principal: 1407804, unpaidInterest: 16174, victimTotal: 1563978 },
  },
  {
    id: 'R05-10-16',
    title: '最判令和5年10月16日（人傷保険金額を超える支払）上告人X1',
    note: '人傷保険金額を超えて支払った分は自賠責の立替払として全額を控除し、法定充当する。相続分による按分はアプリ外で行い、相続人ごとに入れる。',
    state: st({
      basic: { accidentDate: '2016-05-02', ratePercent: '5', endDate: '', predispositionPercent: '', negligencePercent: '30', jinshoLimit: '15000000' },
      damages: [{ group: 'negative', label: '相続した損害＋固有の損害', amount: '44926406' }],
      payments: [
        { date: '2016-12-28', type: 'jinsho', amount: '15000000', application: '', note: '' },
        { date: '2017-11-17', type: 'jinsho', amount: '15000000', application: '', note: '' },
      ],
      options: { dayCount: 'accident_incl_leap', rounding: 'floor' },
    }),
    expect: { principal: 17290006, jinshoRange: 1522078 },
  },
  {
    id: 'R07-07-04',
    title: '最判令和7年7月4日（素因減額と人傷の代位）',
    note: '素因3割・過失2割。約款に素因減額の定めがある場合、差額説の基準は素因減額後の損害額。',
    state: st({
      basic: { accidentDate: '2018-05-01', ratePercent: '5', endDate: '', predispositionPercent: '30', negligencePercent: '20', predispositionClause: true },
      damages: [{ group: 'negative', label: '人的損害', amount: '9412961' }],
      payments: [
        { date: '2019-02-01', type: 'nini', amount: '800000', application: 'principal_waive', note: '' },
        { date: '2020-01-01', type: 'jinsho', amount: '6663789', application: '', note: '' },
      ],
    }),
    expect: { afterNegligence: 5271258, principal: 0, jinshoRange: 5345974 },
  },
];
