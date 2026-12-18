// 画面の「設例」。よくある事例（架空）と、最高裁判決の認容額を再現する設例。
// expect は計算結果の期待値（1 円単位）。tests/examples.mjs が、画面と同じ手順で計算して確かめる。
// 判決の設例は、判決文・判例解説に示された数字だけを使い、当事者名は入れていない。

const st = (o) => o;   // 読みやすさのため（中身は画面の state と同じ形）

export const EXAMPLES = [
  {
    id: 'common-whiplash',
    group: 'common',
    title: 'むち打ち（傷害のみ）・任意保険の一括対応',
    note: '架空の事例です。加害者の任意保険会社が治療費を病院に直接払い、休業損害を内払いした後の残額を計算します。一括対応で任意保険会社が払った分は、自賠責の分を含めて「任意保険」として入れます（任意保険会社が後で自賠責から回収しても、被害者の請求額は変わりません）。内払は、元本に充当し、その部分の遅延損害金は請求しない扱い（元本充当と遅延損害金免除の黙示の合意。計算方法の初期値）にしています。',
    state: st({
      basic: { accidentDate: '2024-09-02', ratePercent: '', endDate: '2026-03-31', predispositionPercent: '', negligencePercent: '10' },
      damages: [
        { group: 'medical', label: '治療費', amount: '600000' },
        { group: 'medical_other', label: '通院交通費', amount: '30000' },
        { group: 'kyugyo', label: '休業損害', amount: '400000' },
        { group: 'solatium', label: '傷害慰謝料', amount: '890000' },
      ],
      payments: [
        { date: '2024-12-25', type: 'nini', amount: '200000', application: '', note: '休業損害の内払' },
        { date: '2025-01-31', type: 'nini', amount: '600000', application: '', note: '治療費（病院へ直接払い）' },
      ],
      options: { attorneyMode: 'rate', attorneyPercent: '10' },
    }),
    expect: { afterNegligence: 1728000, interestPaid: 0, principal: 928000, unpaidInterest: 43857, attorney: 92800 },   // 手計算で確かめた値（92万8000円 × 3% × 575日 / 365 ＝ 43,857円）
  },
  {
    id: 'common-jibai',
    group: 'common',
    title: '自賠責の被害者請求・充当の方法による違い（後遺障害14級）',
    note: '架空の事例です。治療費は加害者の任意保険会社が病院に直接払い（50万円）、後遺障害（14級）の分は被害者請求で自賠責から75万円を受けています。自賠責の支払の充当は、初期値の「元本充当＋遅延損害金免除」（自賠責の支払を元本から引き、その部分の遅延損害金は請求しない。共通書式も自賠責の支払を元本から引く式になっています）で計算しています。3つの充当方法のうち、判例の充当方法は「法定充当」で、自賠責保険金は支払日までの遅延損害金に先に充当されます（最判平成16年12月20日・集民215号987頁。判決当時の民法491条1項、現行の民法489条1項）。残りの2つ（元本充当＋確定遅延損害金、元本充当＋遅延損害金免除）は判例の充当方法ではありません。判例どおりに計算するときは、計算方法の欄の「自賠責の充当」か、支払の行の「充当」で「法定充当」を選びます。この事例では、元本充当＋遅延損害金免除なら残元本275万円・遅延損害金16万4773円（請求額318万9773円）、法定充当なら自賠責のうち13万0890円が遅延損害金に充当されて残元本288万0890円・遅延損害金6万4879円（請求額323万3858円）、元本充当＋確定遅延損害金なら残元本275万円・遅延損害金19万2821円（自賠責75万円に対する支払日までの確定遅延損害金2万8047円を含む。請求額324万5868円）になります（いずれも弁護士費用は残元本の1割）。',
    state: st({
      basic: { accidentDate: '2024-04-01', ratePercent: '', endDate: '2026-03-31', predispositionPercent: '', negligencePercent: '' },
      damages: [
        { group: 'medical', label: '治療費', amount: '500000' },
        { group: 'kyugyo', label: '休業損害', amount: '300000' },
        { group: 'ippitsu', label: '後遺障害逸失利益（14級）', amount: '1200000' },
        { group: 'solatium', label: '傷害慰謝料・後遺障害慰謝料', amount: '2000000' },
      ],
      payments: [
        { date: '2024-09-30', type: 'nini', amount: '500000', application: '', note: '治療費（病院へ直接払い）' },
        { date: '2025-06-30', type: 'jibai', amount: '750000', application: '', note: '後遺障害（14級）の被害者請求' },
      ],
      options: { application: 'principal_waive', attorneyMode: 'rate', attorneyPercent: '10' },
    }),
    expect: { afterNegligence: 4000000, interestPaid: 0, principal: 2750000, unpaidInterest: 164773, attorney: 275000 },   // 手計算で確かめた値（275万円 × 3% × 729日 / 365 ＝ 164,773円）
  },
  {
    id: 'common-himoku',
    group: 'common',
    title: '労災の給付が費目を超える事例（費目拘束）',
    note: '架空の事例です。業務中の事故で被害者の過失が5割。治療費は全額を労災の療養給付（200万円）で、休業は労災の休業給付（給付基礎日額の6割、180万円）で受けています。労災の休業給付と「同一の事由」の関係に立つのは消極損害だけで、慰謝料・積極損害からは引けません（最判昭和62年7月10日）。療養給付は療養費（この事例では治療費だけ）に対応するものとして扱います（U10）。そのため、過失相殺後の治療費100万円・休業損害150万円を超える部分（計130万円）は、慰謝料から引けません。慰謝料150万円はそのまま残ります。費目拘束がなければ請求額は400万円 − 380万円 = 20万円になるところです。休業特別支給金（2割）は損害から引きません（最判平成8年2月23日）。',
    state: st({
      basic: { accidentDate: '2024-10-01', ratePercent: '', endDate: '', predispositionPercent: '', negligencePercent: '50' },
      damages: [
        { group: 'medical', label: '治療費', amount: '2000000' },
        { group: 'kyugyo', label: '休業損害', amount: '3000000' },
        { group: 'solatium', label: '傷害慰謝料', amount: '3000000' },
      ],
      payments: [
        { date: '2025-03-31', type: 'rosai_ryoyo', amount: '2000000', application: '', note: '療養給付（治療費の全額）' },
        { date: '2025-03-31', type: 'rosai_kyugyo', amount: '1800000', application: '', note: '休業給付（6割）' },
        { date: '2025-03-31', type: 'non_deductible', amount: '600000', application: '', note: '休業特別支給金（2割）' },
      ],
    }),
    expect: { afterNegligence: 4000000, principal: 1500000 },   // 手計算で確かめた値
  },
  {
    id: 'common-kenpo',
    group: 'common',
    title: '健康保険で通院・過失あり（U2・U6）',
    note: '架空の事例です。治療に健康保険を使い（治療費の総額100万円のうち70万円が健保の療養の給付、30万円が自己負担）、被害者の過失が3割の事例です。健保の給付を過失相殺の前に引くか後に引くか（U2）で残額が変わります。自己負担分は加害者側の任意保険が立て替えています。',
    state: st({
      basic: { accidentDate: '2024-11-15', ratePercent: '', endDate: '', predispositionPercent: '', negligencePercent: '30' },
      damages: [
        { group: 'medical', label: '治療費（総額）', amount: '1000000' },
        { group: 'kyugyo', label: '休業損害', amount: '300000' },
        { group: 'solatium', label: '傷害慰謝料', amount: '1160000' },
      ],
      payments: [
        { date: '2025-03-31', type: 'kenpo_ryoyo', amount: '700000', application: '', note: '療養の給付（7割）' },
        { date: '2025-04-30', type: 'nini', amount: '300000', application: 'principal_waive', note: '自己負担分の立替' },
      ],
    }),
    expect: { afterNegligence: 1722000, principal: 722000 },   // 手計算で確かめた値
  },
  {
    id: 'common-jinsho',
    group: 'common',
    title: '自分の人身傷害保険で先に払いを受けた事例（自賠責回収・U8）',
    note: '架空の事例です。被害者の過失が4割で、自分の人身傷害保険から先に300万円を受け取り、残りを加害者に請求します。人傷保険金のうち被害者の過失分に充てられる部分は加害者への請求額から引かれません（裁判基準差額説）。人傷会社は後に自賠責から195万円（傷害120万円＋14級75万円）を回収しています。人傷会社が代位取得した請求権（72万円）は自賠責から受けた額の限度で消滅するので（最判令和8年12月15日。U8 案B）、人傷会社が加害者に請求できる額は残りません。その事件の原審の考え方（U8 案A）なら、72万円を請求できることになります。',
    state: st({
      basic: { accidentDate: '2024-07-01', ratePercent: '', endDate: '', predispositionPercent: '', negligencePercent: '40' },
      damages: [
        { group: 'medical', label: '治療費', amount: '1500000' },
        { group: 'kyugyo', label: '休業損害', amount: '1000000' },
        { group: 'ippitsu', label: '後遺障害逸失利益（14級）', amount: '1100000' },
        { group: 'solatium', label: '傷害慰謝料・後遺障害慰謝料', amount: '2100000' },
      ],
      payments: [
        { date: '2025-06-30', type: 'jinsho', amount: '3000000', application: '', note: '' },
        { date: '2025-09-30', type: 'jinsho_jibai_recovery', amount: '1950000', application: '', note: '' },
      ],
    }),
    expect: { afterNegligence: 3420000, principal: 2700000, jinshoRange: 720000 },   // 手計算で確かめた値
  },
  {
    id: 'common-death',
    group: 'common',
    title: '死亡事故（配偶者の分・遺族年金と自賠責・U9）',
    note: '架空の事例です。亡くなった方の損害を相続分で按分した額と、配偶者固有の慰謝料を、配偶者の分として入れています（相続人全員について相続人ごとに計算する例は「死亡事案（相続人ごと）」の設例にあります）。自賠責の死亡保険金3000万円のうち配偶者の分1500万円と、配偶者が受け取る遺族厚生年金の支給確定分を引きます。遺族年金を過失相殺の前に引くか後に引くかは U9 で、初期値は障害年金についての最判令和8年12月18日と同じく減額の前に引きます（給付額のうち第三者の過失割合に相当する額を引くのと同じ）。',
    state: st({
      basic: { accidentDate: '2024-05-20', ratePercent: '', endDate: '', predispositionPercent: '', negligencePercent: '20' },
      damages: [
        { group: 'ippitsu', label: '死亡逸失利益（相続分）', amount: '20000000' },
        { group: 'solatium', label: '死亡慰謝料（相続分）＋固有の慰謝料', amount: '14000000' },
        { group: 'funeral', label: '葬儀費', amount: '1500000' },
      ],
      payments: [
        { date: '2024-12-20', type: 'jibai', amount: '15000000', application: '', note: '死亡保険金のうち配偶者の分' },
        { date: '2025-12-15', type: 'pension_izoku', amount: '2400000', application: '', note: '遺族厚生年金（支給確定分）' },
      ],
      options: { attorneyMode: 'rate', attorneyPercent: '10' },
    }),
    expect: { afterNegligence: 28400000, interestPaid: 499528, principal: 11979528, attorney: 1197952 },   // 手計算で確かめた値
  },
  {
    id: 'fictional',
    group: 'common',
    title: '通勤中の事故（労災・自賠責・任意保険）・後遺障害12級',
    note: '架空の数字です。費目拘束（労災の療養給付のうち過失相殺後の治療費・入院雑費・通院交通費を超える分は慰謝料等から引かない。U10 は案B）、労災の控除前相殺、自賠責の法定充当（任意保険の内払は元本充当）を見るための例です。',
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
    group: 'case',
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
    group: 'case',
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
    group: 'case',
    title: '最判令和4年3月24日（人傷一括払い後の自賠責回収）',
    note: '人傷会社が自賠責から回収した額は、被害者の請求額から引かない。人傷会社の求償額からは引く（最判令和8年12月15日。U8 案B）。',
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
    group: 'case',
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
    group: 'case',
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
  {
    id: 'TK-R07-08-20',
    group: 'case',
    title: '東京高判令和7年8月20日（人傷保険金額を超える支払と自賠責からの回収）',
    note: '判決（原審：東京地判令和6年9月5日）の数字による再現です。人傷保険金額5000万円、支払額6309万1316円、裁判基準損害額7434万6752円、被害者の過失7割、人傷会社の自賠責回収額3008万2998円。人傷保険金5000万円は全額が過失分（5204万2726円）に充てられ代位の範囲は0、超える1309万1316円は自賠責の立替払なので、回収額のうち1699万1682円が自賠責保険会社に対する不当利得になります。事故日は判決のとおり、支払日・回収日は判決から特定できないので仮に置いています（遅延損害金の額は判決と比べられません）。',
    state: st({
      basic: { accidentDate: '2015-07-23', ratePercent: '5', endDate: '', predispositionPercent: '', negligencePercent: '70', jinshoLimit: '50000000' },
      damages: [{ group: 'other', label: '損害（相続人ら固有の損害を含む。弁護士費用を除く）', amount: '74346752' }],
      payments: [
        { date: '2016-02-29', type: 'jinsho', amount: '63091316', application: '', note: '人傷一括払（支払日は仮置き）' },
        { date: '2016-06-30', type: 'jinsho_jibai_recovery', amount: '30082998', application: '', note: '平成28年6月までに回収（日は仮置き）' },
      ],
    }),
    expect: { afterNegligence: 22304026, jinshoRange: 0 },
  },
  {
    id: 'R08-12-15',
    group: 'case',
    title: '最判令和8年12月15日（人傷会社の自賠責回収と求償額）',
    note: '判決の数字のうち人的損害の部分を再現しています。人的損害2667万2451円、被害者の過失6%（過失相殺後2507万2103円）、人傷保険金583万3983円、人傷会社の自賠責回収120万円。代位取得額は 583万3983円 ＋ 2507万2103円 − 2667万2451円 ＝ 423万3635円で、人傷会社が代位取得した請求権は自賠責から受けた120万円の限度で消滅するので、人傷会社の請求額は303万3635円です（原審は、人傷保険金から120万円を引いた残りが代位取得額を上回るとして引きませんでした）。判決は、物損（過失相殺後622万4407円。車両保険金662万1710円の支払で全額を代位取得）と合わせて925万8042円と、最終の保険金支払日の翌日の平成29年6月14日からの年5分の遅延損害金を認めました。事故日（判決には平成28年4月とだけあります）と、保険金の支払日・自賠責からの回収日は仮に置いています（人傷保険金の最終の支払日を平成29年6月13日としています）。',
    state: st({
      basic: { accidentDate: '2016-04-01', ratePercent: '5', endDate: '', predispositionPercent: '', negligencePercent: '6' },
      damages: [{ group: 'other', label: '人的損害', amount: '26672451' }],
      payments: [
        { date: '2017-06-13', type: 'jinsho', amount: '5833983', application: '', note: '人傷保険金（支払日は仮置き）' },
        { date: '2017-07-31', type: 'jinsho_jibai_recovery', amount: '1200000', application: '', note: '人傷会社が自賠責から受けた額（日は仮置き）' },
      ],
      options: { rounding: 'floor' },
    }),
    expect: { afterNegligence: 25072103, jinshoRange: 4233635 },
  },
  {
    id: 'R08-12-18',
    group: 'case',
    title: '最判令和8年12月18日（障害年金と過失相殺・素因減額）',
    note: '判決の数字のうち、休業損害246万7316円・後遺障害逸失利益1751万2876円と、障害基礎年金・障害厚生年金の支給確定分486万1426円（令和2年9月分〜令和6年8月分）を入れています（ほかの損害は判決に書かれていないので入れていません）。被害者の過失5%、既往症（慢性腎不全）による減額20%。判決は、年金の額のうち第三者の過失割合（95%）と減額しない部分の割合（80%）に相当する額だけを損害賠償額から控除するとし、年金を控除した後に過失相殺・素因減額をした原審を是認しました（年金を減額の後に全額控除する考え方は採られませんでした）。事故日（判決には平成30年4月とだけあります）と年金の支給日は仮に置いています。',
    state: st({
      basic: { accidentDate: '2018-04-01', ratePercent: '', endDate: '', predispositionPercent: '20', negligencePercent: '5' },
      damages: [
        { group: 'kyugyo', label: '休業損害', amount: '2467316' },
        { group: 'ippitsu', label: '後遺障害逸失利益', amount: '17512876' },
      ],
      payments: [
        { date: '2024-08-31', type: 'pension', amount: '4861426', application: '', note: '障害基礎年金・障害厚生年金（令和2年9月分〜令和6年8月分。支給日は仮置き）' },
      ],
    }),
    expect: { afterPredisposition: 15984154, afterNegligence: 15184946, principal: 11490262 },   // (246万7316 ＋ 1751万2876 − 486万1426) × 0.8 × 0.95（手計算）
  },
{
    id: 'pre-pension', group: 'pre',
    title: '障害年金・素因減額20%と過失5%',
    note: '架空の事例です。最判令和8年12月18日（令和7年(受)第351号）と同じ型（被害者の過失5%、既往症による減額20%）にしています（数字はその事件のものではありません）。障害基礎年金・障害厚生年金の支給確定分は、同判決のとおり、年金の額のうち第三者の過失割合と減額しない部分の割合に相当する額（600万円 × 95% × 80% ＝ 456万円）を引きます（減額の前に引くのと同じ。判例の再現は「最判令和8年12月18日」の設例にあります）。',
    state: st({
      basic: { accidentDate: '2023-06-01', ratePercent: '', endDate: '', predispositionPercent: '20', negligencePercent: '5' },
      damages: [
        { group: 'medical', label: '治療費', amount: '2000000' },
        { group: 'kyugyo', label: '休業損害', amount: '3000000' },
        { group: 'ippitsu', label: '後遺障害逸失利益', amount: '20000000' },
        { group: 'solatium', label: '傷害慰謝料・後遺障害慰謝料', amount: '10000000' },
      ],
      payments: [
        { date: '2023-12-28', type: 'nini', amount: '2000000', application: 'principal_waive', note: '治療費（任意保険の一括対応）' },
        { date: '2024-09-30', type: 'jibai', amount: '10510000', application: '', note: '後遺障害7級' },
        { date: '2025-12-01', type: 'pension', amount: '6000000', application: '', note: '障害基礎年金・障害厚生年金（支給確定分）' },
      ],
      options: { attorneyMode: 'rate', attorneyPercent: '10' },
    }),
    expect: { afterPredisposition: 28000000, afterNegligence: 26600000, interestPaid: 984673, principal: 10514673, attorney: 1051467 },   // 手計算で確かめた値
  },
  {
    id: 'pre-kenpo', group: 'pre',
    title: '健康保険（療養の給付・傷病手当金）・素因減額10%と過失20%（U2）',
    note: '架空の事例です。治療に健康保険を使い（治療費の総額150万円のうち105万円が療養の給付）、会社員なので休業中に傷病手当金を受けています。どちらも健保の給付なので、過失相殺・素因減額の前に引くか後に引くか（U2）、不法行為の時に填補されたとみるか（U6）で結果が変わります。自己負担分は任意保険が立て替えています。',
    state: st({
      basic: { accidentDate: '2024-03-01', ratePercent: '', endDate: '', predispositionPercent: '10', negligencePercent: '20' },
      damages: [
        { group: 'medical', label: '治療費（総額）', amount: '1500000' },
        { group: 'kyugyo', label: '休業損害', amount: '800000' },
        { group: 'solatium', label: '傷害慰謝料', amount: '1800000' },
      ],
      payments: [
        { date: '2024-08-31', type: 'kenpo_ryoyo', amount: '1050000', application: '', note: '療養の給付（7割）' },
        { date: '2024-09-30', type: 'kenpo_shobyo', amount: '400000', application: '', note: '傷病手当金' },
        { date: '2024-10-31', type: 'nini', amount: '450000', application: 'principal_waive', note: '自己負担分の立替' },
      ],
    }),
    expect: { afterPredisposition: 3690000, afterNegligence: 2952000, principal: 1052000 },   // 手計算で確かめた値
  },
  {
    id: 'pre-kaigo', group: 'pre',
    title: '介護保険と後期高齢者医療・素因減額30%と過失10%（U2・U6）',
    note: '架空の事例です。高齢の歩行者で、既往症による減額が30%、過失が10%。治療は後期高齢者医療（9割給付。種類は「健保・国保 療養の給付」で入れています）、事故後の介護は介護保険（9割給付）を使っています。介護保険の給付は介護費からしか引けません（費目拘束）。',
    state: st({
      basic: { accidentDate: '2023-10-10', ratePercent: '', endDate: '', predispositionPercent: '30', negligencePercent: '10' },
      damages: [
        { group: 'medical', label: '治療費（総額）', amount: '3000000' },
        { group: 'care', label: '介護費（症状固定まで）', amount: '4000000' },
        { group: 'solatium', label: '傷害慰謝料', amount: '6000000' },
      ],
      payments: [
        { date: '2024-03-31', type: 'kenpo_ryoyo', amount: '2700000', application: '', note: '後期高齢者医療の療養の給付（9割）' },
        { date: '2025-03-31', type: 'kaigo_hoken', amount: '3600000', application: '', note: '介護給付（9割）' },
        { date: '2025-04-30', type: 'nini', amount: '700000', application: 'principal_waive', note: '自己負担分の立替' },
      ],
    }),
    expect: { afterPredisposition: 9100000, afterNegligence: 8190000, principal: 3080000 },   // 手計算で確かめた値
  },
  {
    id: 'pre-rosai', group: 'pre',
    title: '労災・素因減額20%と過失30%（控除前相殺・費目拘束）',
    note: '架空の事例です。労災の給付は、素因減額・過失相殺をした後の額から引きます（控除前相殺。最判平成元年4月11日）。案の切替えはありません。減額後の治療費・休業損害を超える給付は、ほかの費目から引けません（費目拘束）。自賠責（12級）は人損全体に充てます。',
    state: st({
      basic: { accidentDate: '2024-02-15', ratePercent: '', endDate: '', predispositionPercent: '20', negligencePercent: '30' },
      damages: [
        { group: 'medical', label: '治療費', amount: '2500000' },
        { group: 'kyugyo', label: '休業損害', amount: '2000000' },
        { group: 'ippitsu', label: '後遺障害逸失利益（12級）', amount: '6000000' },
        { group: 'solatium', label: '傷害慰謝料・後遺障害慰謝料', amount: '4500000' },
      ],
      payments: [
        { date: '2024-08-30', type: 'rosai_ryoyo', amount: '2500000', application: '', note: '療養給付（治療費の全額）' },
        { date: '2024-08-30', type: 'rosai_kyugyo', amount: '1200000', application: '', note: '休業給付（6割）' },
        { date: '2025-02-28', type: 'rosai_shogai', amount: '2000000', application: '', note: '障害一時金（12級）' },
        { date: '2025-03-31', type: 'jibai', amount: '2240000', application: '', note: '後遺障害12級' },
      ],
    }),
    expect: { afterPredisposition: 12000000, afterNegligence: 8400000, interestPaid: 128054, principal: 1688054 },   // 手計算で確かめた値
  },
  {
    id: 'pre-jinsho', group: 'pre',
    title: '人身傷害保険・素因減額20%と過失30%（約款の素因減額の定め）',
    note: '架空の事例です。自分の人身傷害保険から350万円を受け取っています。約款に既存の障害・疾病の影響を除いて支払う定めがあり、裁判所が素因減額をした疾患がこれに当たるときは、差額説の基準は素因減額後の損害額になります（最判令和7年7月4日）。「人身傷害保険」欄のチェックを外すと、定めがない場合（基準は素因減額前の損害額）と比べられます。',
    state: st({
      basic: { accidentDate: '2024-01-20', ratePercent: '', endDate: '', predispositionPercent: '20', negligencePercent: '30', predispositionClause: true },
      damages: [
        { group: 'kyugyo', label: '休業損害', amount: '1000000' },
        { group: 'ippitsu', label: '後遺障害逸失利益', amount: '3000000' },
        { group: 'solatium', label: '傷害慰謝料・後遺障害慰謝料', amount: '3000000' },
      ],
      payments: [
        { date: '2024-12-20', type: 'jinsho', amount: '3500000', application: '', note: '' },
      ],
    }),
    expect: { afterPredisposition: 5600000, afterNegligence: 3920000, principal: 2100000, jinshoRange: 1820000 },   // 手計算で確かめた値
  },
  {
    id: 'kyotsu-detail', group: 'kyotsu',
    title: '共通書式に沿って入力する設例（後遺障害14級・入通院・休業・任意保険の一括対応）',
    note: '架空の事例です。「共通書式に沿った入力・書き出し」の画面で、共通書式と同じ項目を入れています。入院雑費は入院日数、通院交通費は通院日数から自動で計算し、逸失利益のライプニッツ係数は症状固定時の年齢と法定利率から計算します。同じ画面の「共通書式に書き出す」で、裁判所のウェブサイトから取得した共通書式（Excel）を読み込ませると、ここで入れた内容を書き込めます。',
    state: st({
      basic: { accidentDate: '2024-04-10', ratePercent: '', endDate: '', predispositionPercent: '', negligencePercent: '10' },
      damages: [],
      case: {
        caseNo: '令和●年(ワ)第●●●●号', plaintiff: '甲野太郎', defendant: '乙山次郎', time: '08:30', place: '大阪市北区○○町1丁目先交差点', evidence: '甲1',
        scene: '信号機により交通整理の行われている交差点', manner: '青信号で横断歩道を横断中の原告に、右折してきた被告車両が衝突した。',
        vehicles: [{ side: '原告側', type: '歩行者', regNo: '', driver: '原告', owner: '' }, { side: '被告側', type: '普通乗用自動車', regNo: 'なにわ300あ1234', driver: '被告', owner: '被告' }],
        liability: [{ subject: '被告', basis: '民法７０９条', detail: '右折時の歩行者の安全確認義務違反（道路交通法38条1項）', evidence: '甲1' }],
        birth: '1985-06-15', job: '会社員', injury: '頚椎捻挫、右膝挫傷',
        treatments: [
          { name: 'Ａ病院', kind: '入院', start: '2024-04-10', end: '2024-04-25' },
          { name: 'Ａ病院', kind: '通院', start: '2024-04-26', end: '2024-06-30' },
          { name: 'Ｂクリニック', kind: '通院', start: '2024-07-01', end: '2025-03-31' },
        ],
        fixedLabel: '症状固定日', fixedDate: '2025-03-31',
        sequelae: [{ part: '右膝の疼痛', jibai: '14級9号', claim: '', same: true }],
      },
      detail: {
        enabled: true,
        bills: [
          { hospital: 'Ａ病院', ym: '2024-04', inDays: '16', outDays: '', amount: '800000', evidence: '甲5の1', note: '' },
          { hospital: 'Ａ病院', ym: '2024-05', inDays: '', outDays: '8', amount: '60000', evidence: '甲5の2', note: '' },
          { hospital: 'Ａ病院', ym: '2024-06', inDays: '', outDays: '6', amount: '45000', evidence: '甲5の3', note: '' },
          { hospital: 'Ｂクリニック', ym: '2024-07', inDays: '', outDays: '10', amount: '50000', evidence: '甲6の1', note: '' },
          { hospital: 'Ｂクリニック', ym: '2024-09', inDays: '', outDays: '10', amount: '50000', evidence: '甲6の2', note: '症状固定まで' },
        ],
        transport: [
          { hospital: 'Ａ病院', oneWay: '400', days: '', evidence: '甲7', note: 'バス' },
          { hospital: 'Ｂクリニック', method: '自家用車', oneWay: '', km: '20', perKm: '15', days: '', evidence: '甲7', note: '' },
        ],
        brace: { amount: '30000', reason: '膝装具', evidence: '甲8' },
        hospMisc: { daily: '1500', days: '', reason: '', evidence: '' },
        kyugyo: { periods: [
          { end: '2024-07-31', daily: '12000', mode: '休業期間', days: '', rate: '100' },
          { end: '2024-10-31', daily: '12000', mode: '休業期間', days: '', rate: '50' },
          { end: '', daily: '', mode: '休業期間', days: '', rate: '' },
        ], reason: '事故前3か月の給与（休業損害証明書）', evidence: '甲9' },
        ippitsu: { periods: [
          { income: '4500000', lossRate: '5', livingRate: '0', endAge: '44' },
          { income: '', lossRate: '', livingRate: '', endAge: '' },
          { income: '', lossRate: '', livingRate: '', endAge: '' },
        ], reason: '令和6年源泉徴収票', evidence: '甲10' },
        solatium: [
          { kind: '入通院慰謝料', amount: '1300000', reason: '入院16日・通院約11か月', evidence: '' },
          { kind: '後遺障害慰謝料', amount: '1100000', reason: '14級', evidence: '' },
        ],
      },
      payments: [
        { date: '2024-08-30', type: 'nini', amount: '300000', application: 'principal_waive', note: '休業損害の内払', niniKind: 'other' },
        { date: '2025-04-15', type: 'nini', amount: '1005000', application: 'principal_waive', note: '治療費（病院へ直接払い）', niniKind: 'treatment' },
        { date: '2025-08-29', type: 'jibai', amount: '750000', application: 'legal', note: '後遺障害14級' },
      ],
      options: { attorneyMode: 'rate', attorneyPercent: '10' },
    }),
    // 手計算で確かめた値（共通書式に書き出して Excel の式で計算した「過失相殺後」「控除後」とも一致）
    expect: { damageTotal: 6420632, afterNegligence: 5778569, interestPaid: 186051, principal: 3909620, attorney: 390962 },
  },
  {
    id: 'kyotsu-care', group: 'kyotsu',
    title: '介護費がある設例（後遺障害2級・付添い・既払介護費・将来介護費・介護保険）',
    note: '架空の事例です。「共通書式に沿った入力・書き出し」の画面で、よく使う費目のボタンから、通院付添費・既払介護費・将来介護費を入れています。将来介護費は、親族介護（72歳まで）と職業介護（平均余命まで）の2行で、平均余命は症状固定日に公表済みの最新の簡易生命表（令和5年表）から引いています。休業損害（家事従事者）と逸失利益の基礎収入は、賃金センサス（女・学歴計・全年齢。事故時・症状固定時の年の表）から入れています。自賠責保険金は法定充当（支払日までの遅延損害金に先に充て、残りを元本に充てる。最判平成16年12月20日）、任意保険の内払は元本に充当し、その部分の遅延損害金は請求しない扱い（元本充当と遅延損害金の免除の黙示の合意。最判平成22年9月13日の事案の前提となった合意と同じ）です。介護保険の給付は、既払分だけを控除しています（論点 U12 案A）。U12 を案B にすると、将来介護費の行に入れた介護保険の給付見込み（月額15万円）も控除します。',
    state: st({
      basic: { accidentDate: '2023-05-20', ratePercent: '', endDate: '', predispositionPercent: '', negligencePercent: '10' },
      damages: [],
      case: {
        caseNo: '令和●年(ワ)第●●●●号', plaintiff: '丙川花子', defendant: '丁原三郎', time: '17:40', place: '大阪市中央区○○町2丁目先道路', evidence: '甲1',
        scene: '信号機により交通整理の行われていない交差点', manner: '横断歩道を横断中の原告に、被告車両が左方から進行してきて衝突した。',
        vehicles: [{ side: '原告側', type: '歩行者', regNo: '', driver: '原告', owner: '' }, { side: '被告側', type: '普通乗用自動車', regNo: 'なにわ500か5678', driver: '被告', owner: '被告' }],
        liability: [{ subject: '被告', basis: '民法７０９条', detail: '前方注視義務違反', evidence: '甲1' }],
        birth: '1958-08-10', job: '家事従事者', injury: '頚髄損傷、頭部外傷',
        treatments: [
          { name: 'Ａ病院', kind: '入院', start: '2023-05-20', end: '2023-08-31' },
          { name: 'Ｂ病院', kind: '通院', start: '2023-09-01', end: '2024-09-30' },
        ],
        fixedLabel: '症状固定日', fixedDate: '2024-09-30',
        sequelae: [{ part: '四肢の麻痺', jibai: '別表第一 2級1号', claim: '', same: true }],
      },
      detail: {
        enabled: true,
        bills: [
          { hospital: 'Ａ病院', ym: '2023-05', inDays: '104', outDays: '', amount: '3000000', evidence: '甲5の1', note: '入院（5月20日〜8月31日）' },
          { hospital: 'Ｂ病院', ym: '2023-09', inDays: '', outDays: '20', amount: '200000', evidence: '甲5の2', note: '' },
          { hospital: 'Ｂ病院', ym: '2024-04', inDays: '', outDays: '20', amount: '200000', evidence: '甲5の3', note: '症状固定まで' },
        ],
        transport: [
          { hospital: 'Ｂ病院', oneWay: '300', days: '', evidence: '甲6', note: 'バス' },
        ],
        hospMisc: { daily: '1500', days: '', reason: '', evidence: '' },
        hospCare: { daily: '6500', days: '', reason: '近親者付添い', evidence: '甲7' },
        tsukisoi: [{ label: '通院付添費', price: '3300', count: '30', reason: '', evidence: '甲7' }],
        carePast: [{ label: '介護費（症状固定後）', unit: '日額', price: '8000', count: '', start: '2024-10-01', end: '2025-09-30', amount: '', reason: '', evidence: '甲8' }],
        careFuture: [
          { label: '将来介護費（親族介護）', unit: '日額', price: '8000', endMode: 'age', endAge: '72', benefit: '', selfPay: false, reason: '', evidence: '甲8' },
          { label: '将来介護費（職業介護）', unit: '日額', price: '15000', endMode: 'life', endAge: '', benefit: '150000', selfPay: false, reason: '', evidence: '甲9' },
        ],
        life: { sex: '女', basis: 'fixed', pick: 'published', rounding: 'floor', years: '' },
        wage: { basis: 'fixed', year: '', pick: 'year', sex: 'female', edu: 'all', age: 'all', rate: '100' },
        kyugyo: { periods: [
          { end: '2023-08-31', daily: '10949', mode: '休業期間', days: '', rate: '100' },
          { end: '2024-09-30', daily: '10949', mode: '休業期間', days: '', rate: '50' },
          { end: '', daily: '', mode: '休業期間', days: '', rate: '' },
        ], reason: '家事従事者。令和5年賃金構造基本統計調査（産業計・企業規模計・女・学歴計・全年齢）年収3,996,500円÷365＝日額10,949円', evidence: '' },
        ippitsu: { periods: [
          { income: '4194400', lossRate: '100', livingRate: '0', endAge: '76' },
          { income: '', lossRate: '', livingRate: '', endAge: '' },
          { income: '', lossRate: '', livingRate: '', endAge: '' },
        ], reason: '家事従事者。令和6年賃金構造基本統計調査（産業計・企業規模計・女・学歴計・全年齢）年収4,194,400円。終期は平均余命の約2分の1', evidence: '' },
        solatium: [
          { kind: '入通院慰謝料', amount: '3000000', reason: '入院104日・通院約13か月', evidence: '' },
          { kind: '後遺障害慰謝料', amount: '20000000', reason: '2級', evidence: '' },
        ],
      },
      payments: [
        { date: '2024-03-29', type: 'nini', amount: '1000000', application: 'principal_waive', note: '休業損害の内払', niniKind: 'other' },
        { date: '2024-10-15', type: 'nini', amount: '3400000', application: 'principal_waive', note: '治療費（病院へ直接払い）', niniKind: 'treatment' },
        { date: '2025-03-31', type: 'jibai', amount: '30000000', application: 'legal', note: '後遺障害（別表第一 2級）' },
        { date: '2025-09-30', type: 'kaigo_hoken', amount: '1800000', application: '', note: '症状固定後の介護給付（9割）' },
      ],
      options: { attorneyMode: 'rate', attorneyPercent: '10' },
    }),
    // 手計算で確かめた値（簡易生命表・賃金センサスの値とライプニッツ係数の式から別に計算。共通書式に初期値の設定で書き出して Excel の式で計算した「過失相殺後」「控除後」とも一致）
    expect: { damageTotal: 142713404, afterNegligence: 128442063, interestPaid: 6942957, principal: 99185020, attorney: 9918502 },
  },
  // ---------- 物損・人損と物損の事例 ----------
  {
    id: 'property-only', group: 'property',
    title: '物損だけの事例（修理費・評価損・代車費用・相手方の対物賠償の内払）',
    note: '架空の事例です。物損の入力は「共通書式に沿った入力・書き出し」の画面の「物損」にあります（人身損害はないので、この画面の結果は 0 円です。物損の結果は下の結果の欄の「物損」に出ます）。評価損は修理費の20%、代車費用は日額6,000円×20日。被告の対物賠償保険から50万円の内払があり、全額を控除します。過失は原告1割です。',
    state: st({
      basic: { accidentDate: '2025-06-10', ratePercent: '', endDate: '', predispositionPercent: '', negligencePercent: '10' },
      damages: [], payments: [],
      case: {
        caseNo: '令和●年(ワ)第●●●●号', plaintiff: '戊田四郎', defendant: '己野五郎', time: '14:15', place: '大阪市西区○○町3丁目先交差点', evidence: '甲1',
        scene: '信号機により交通整理の行われていない交差点', manner: '交差点を直進中の原告車両に、左方から進入した被告車両が衝突した。',
        vehicles: [{ side: '原告側', type: '普通乗用自動車', regNo: 'なにわ300さ1111', driver: '原告', owner: '原告' }, { side: '被告側', type: '普通乗用自動車', regNo: 'なにわ500た2222', driver: '被告', owner: '被告' }],
        liability: [{ subject: '被告', basis: '民法７０９条', detail: '徐行・左方の安全確認義務違反', evidence: '甲1' }],
      },
    }),
    property: {
      repair: { amount: '800000', reason: '修理見積書', evidence: '甲3' },
      tow: { amount: '30000', reason: '', evidence: '甲4' },
      rental: { daily: '6000', days: '20', reason: '', evidence: '甲5' },
      hyoka: { percent: '20', reason: '', evidence: '甲6' },
      paid: [{ label: '被告の対物賠償保険金（内払）', amount: '500000', date: '2025-09-30', note: '' }],
      attorney: '50000',
    },
    expect: { principal: 0 },
    expectProperty: { subtotal: 1110000, afterNeg: 999000, deducted: 499000, total: 549000 },   // 手計算：80万＋3万＋12万＋16万＝111万、1割減額で99万9000円、内払50万円を引いて49万9000円
  },
  {
    id: 'mixed', group: 'property', detailFrom: 'common-whiplash',
    title: '人損と物損がある事例（むち打ち＋車両損害・自分の車両保険と免責額）',
    note: '架空の事例です。人身損害は「むち打ち（傷害のみ）・任意保険の一括対応」の設例と同じです。物損は、原告が自分の車両保険から修理費の保険金40万円（免責5万円）を受けています。車両保険金は、まず修理費の過失割合分（1割、4万5000円）に充て、残り35万5000円の範囲で保険会社が代位します（保険法25条、裁判基準差額説）。被告に請求できる物損は、免責5万円と、代車費用・評価損の過失相殺後の額です（論点 U13 案A。案B にすると、代車費用・評価損も車両保険の対象になります）。物損の入力は「共通書式に沿った入力・書き出し」の画面の「物損」、結果は下の結果の欄の「物損」にあります。',
    state: st({
      basic: { accidentDate: '2024-09-02', ratePercent: '', endDate: '2026-03-31', predispositionPercent: '', negligencePercent: '10' },
      damages: [
        { group: 'medical', label: '治療費', amount: '600000' },
        { group: 'medical_other', label: '通院交通費', amount: '30000' },
        { group: 'kyugyo', label: '休業損害', amount: '400000' },
        { group: 'solatium', label: '傷害慰謝料', amount: '890000' },
      ],
      payments: [
        { date: '2024-12-25', type: 'nini', amount: '200000', application: '', note: '休業損害の内払' },
        { date: '2025-01-31', type: 'nini', amount: '600000', application: '', note: '治療費（病院へ直接払い）' },
      ],
      options: { attorneyMode: 'rate', attorneyPercent: '10' },
    }),
    property: {
      repair: { amount: '450000', reason: '修理見積書', evidence: '甲10' },
      rental: { daily: '5000', days: '14', reason: '', evidence: '甲11' },
      hyoka: { percent: '10', reason: '', evidence: '甲12' },
      insurance: { paid: '400000', deductible: '50000', date: '2024-10-31', evidence: '甲13' },
    },
    expect: { afterNegligence: 1728000, interestPaid: 0, principal: 928000, unpaidInterest: 43857, attorney: 92800 },
    expectProperty: { subtotal: 565000, afterNeg: 508500, subrogation: 355000, deducted: 153500 },   // 手計算：45万＋7万＋4万5000円、1割減額で50万8500円。代位 40万−4万5000円＝35万5000円。残り＝免責5万＋代車6万3000円＋評価損4万0500円
  },
  {
    id: 'TK-H30-04-25', group: 'case',
    title: '東京高判平成30年4月25日（車両保険金の代位・物損全体に対応）',
    note: '過失3割の被害者（会社）が、修理費87万8850円から免責10万円を引いた車両保険金77万8850円を受けた事案。車両保険金は修理費と休車損害（日額2万9497円×4日）の全体を填補するとして、保険会社の代位は47万9799円、被害者が請求できるのは21万7988円（論点 U13 案B）。U13 を案A（車両損害に限る）にすると、原審の東京地判平成29年10月19日と同じく、代位51万5195円・請求18万2592円になります。物損の入力は「共通書式に沿った入力・書き出し」の画面の「物損」にあります（金判1552号51頁・判時2416号34頁）。',
    state: st({
      basic: { accidentDate: '2015-04-02', ratePercent: '5', endDate: '', predispositionPercent: '', negligencePercent: '30' },
      damages: [], payments: [],
      options: { U13: 'B' },
    }),
    property: {
      repair: { amount: '878850' },
      kyusha: { daily: '29497', days: '4', reason: '（売上額−流動経費）の1日あたりの額×休車日数' },
      insurance: { paid: '778850', deductible: '100000', date: '2015-07-01' },
    },
    expect: { principal: 0 },
    expectProperty: { subtotal: 996838, afterNeg: 697787, subrogation: 479799, deducted: 217988 },
  },
  {
    id: 'TC-H29-10-19', group: 'case',
    title: '東京地判平成29年10月19日（経済的全損・車両保険金の代位）',
    note: '過失7割の被害者が、修理費141万3212円が車両時価額35万円と買替諸費用6万0550円の合計を超えるので経済的全損とされ、車両損害は41万0550円。車両保険金28万9200円は、まず過失相殺分28万7385円に充てられ、保険会社の代位は1815円、被害者が請求できるのは12万1350円（金判1552号55頁・判時2416号38頁）。物損の入力は「共通書式に沿った入力・書き出し」の画面の「物損」にあります。',
    state: st({
      basic: { accidentDate: '2015-04-02', ratePercent: '5', endDate: '', predispositionPercent: '', negligencePercent: '70' },
      damages: [], payments: [],
    }),
    property: {
      repair: { amount: '1413212' },
      totalLoss: { market: '350000', buyCost: '60550', reason: '' },
      insurance: { paid: '289200', date: '2016-11-04' },
    },
    expect: { principal: 0 },
    expectProperty: { subtotal: 410550, afterNeg: 123165, subrogation: 1815, deducted: 121350 },
  },
  // ---------- 死亡事案（相続人ごとに計算する） ----------
  {
    id: 'death-heirs', group: 'kyotsu',
    title: '死亡事故（妻と子2人・遺族固有の慰謝料・遺族厚生年金・自賠責）',
    note: '架空の事例です。被相続人（夫）の損害と自賠責の死亡保険金3000万円を、相続分（妻2分の1、子各4分の1）で費目ごとに分け、相続人ごとに固有の慰謝料（民法711条）を加えて計算します。妻が受け取る遺族厚生年金は、既払金の受取人を妻にして、妻が相続した逸失利益からだけ控除します（最大判平成5年3月24日）。損害は「共通書式に沿った入力・書き出し」の画面（葬儀費用、死亡逸失利益：年収500万円・生活費控除率30%・55歳から67歳、死亡慰謝料（本人分））で入れ、相続人と固有の慰謝料は「計算」の画面の「死亡事案（相続人ごとに計算する）」の欄にあります。相続関係説明図等メーカーの JSON からも取り込めます。',
    state: st({
      basic: { accidentDate: '2025-04-01', ratePercent: '', endDate: '', predispositionPercent: '', negligencePercent: '20' },
      damages: [
        { group: 'funeral', label: '葬儀費用', amount: '1500000' },
        { group: 'ippitsu', label: '死亡逸失利益', amount: '34839000' },
        { group: 'solatium', label: '死亡慰謝料（本人分）', amount: '24000000' },
      ],
      payments: [
        { date: '2025-09-30', type: 'jibai', amount: '30000000', application: '', note: '死亡保険金', heir: '' },
        { date: '2025-12-15', type: 'pension_izoku', amount: '3000000', application: '', note: '遺族厚生年金（支給確定分）', heir: 'h1' },
      ],
      options: { attorneyMode: 'rate', attorneyPercent: '10' },
      death: { enabled: true, decedent: '甲野太郎', deathDate: '2025-04-01', source: '', heirs: [
        { key: 'h1', name: '甲野花子', relation: '配偶者', share: '1/2', own: '1000000', ownOther: '', ownOtherLabel: '' },
        { key: 'h2', name: '甲野一郎', relation: '子', share: '1/4', own: '500000', ownOther: '', ownOtherLabel: '' },
        { key: 'h3', name: '甲野二郎', relation: '子', share: '1/4', own: '500000', ownOther: '', ownOtherLabel: '' },
      ] },
    }),
    // 被相続人の欄（相続前。遺族年金を除く）：6033万9000円 × 0.8
    expect: { afterNegligence: 48271200 },
    // 相続人ごとの残元本（手計算）
    //   妻：損害（相続分＋固有）75万＋1741万9500円＋1200万＋100万 → 過失相殺後 2493万5600円。自賠責1500万から遅延損害金 2493万5600円×3%×182/365＝37万3009円 を引いた 1462万6991円 を元本に充当 → 1030万8609円。
    //       遺族厚生年金 300万×（1−0.2）＝240万 を逸失利益から控除 → 790万8609円
    //   子：損害 37万5000円＋870万9750円＋600万＋50万 → 1246万7800円。自賠責750万から遅延損害金 1246万7800円×3%×182/365＝18万6504円 を引いた額を元本に充当 → 515万4304円
    expectHeirs: [7908609, 5154304, 5154304],
  },
];
