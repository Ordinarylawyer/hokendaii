// 架空の設例に付ける「共通書式に沿った入力」（事案の概要・治療費等・損害項目）。
// 費目ごとの合計は、各設例の「費目ごとの金額」と同じにしてある（どちらで計算しても結果は同じ。tests/kyotsu.mjs で確かめる）。
// 共通書式で表せないもの（相続分を掛けた死亡逸失利益など）は入れず、「費目ごとの金額」の入力を使う。
const P = (end = '', daily = '', mode = '休業期間', days = '', rate = '') => ({ end, daily, mode, days, rate });
const kyugyoDays = (daily, days, reason, evidence = '') => ({ periods: [P('', String(daily), '休業日数', String(days), '100'), P(), P()], reason, evidence });
const ippitsu1 = (income, lossRate, endAge, reason, evidence = '') => ({ periods: [{ income: String(income), lossRate: String(lossRate), livingRate: '0', endAge: String(endAge) }, { income: '', lossRate: '', livingRate: '', endAge: '' }, { income: '', lossRate: '', livingRate: '', endAge: '' }], reason, evidence });
const bill = (hospital, ym, inDays, outDays, amount, evidence = '', note = '') => ({ hospital, ym, inDays: inDays ? String(inDays) : '', outDays: outDays ? String(outDays) : '', amount: String(amount), evidence, note });
const sol = (kind, amount, reason = '', evidence = '') => ({ kind, amount: String(amount), reason, evidence });
const tr = (name, kind, start, end) => ({ name, kind, start, end });
const parties = { caseNo: '令和●年(ワ)第●●●●号', author: '' };

export const EXAMPLE_DETAILS = {
  'common-whiplash': {
    case: {
      ...parties, plaintiff: '甲野一郎', defendant: '乙川二郎', place: '大阪市中央区○○町2丁目先路上', scene: '片側1車線の直線道路',
      manner: '信号待ちで停止中の原告車両に、被告車両が後方から追突した。',
      vehicles: [{ side: '原告側', type: '普通乗用自動車', regNo: '', driver: '原告', owner: '原告' }, { side: '被告側', type: '普通乗用自動車', regNo: '', driver: '被告', owner: '被告' }],
      liability: [{ subject: '被告', basis: '民法７０９条', detail: '前方不注視', evidence: '甲1' }],
      birth: '1990-04-12', job: '会社員', injury: '頚椎捻挫',
      treatments: [tr('Ａ整形外科', '通院', '2024-09-02', '2025-02-28')],
      fixedLabel: '症状固定日', fixedDate: '2025-02-28',
    },
    detail: {
      bills: [bill('Ａ整形外科', '2024-09', 0, 10, 150000, '甲3の1'), bill('Ａ整形外科', '2024-10', 0, 8, 120000, '甲3の2'), bill('Ａ整形外科', '2024-11', 0, 6, 110000, '甲3の3'),
        bill('Ａ整形外科', '2024-12', 0, 3, 90000, '甲3の4'), bill('Ａ整形外科', '2025-01', 0, 2, 70000, '甲3の5'), bill('Ａ整形外科', '2025-02', 0, 1, 60000, '甲3の6')],
      transport: [{ hospital: 'Ａ整形外科', oneWay: '500', days: '', evidence: '甲4', note: 'バス・電車' }],
      kyugyo: kyugyoDays(8000, 50, '事故前3か月の給与から日額8,000円。休業日数は休業損害証明書による', '甲5'),
      solatium: [sol('通院慰謝料', 890000, '通院約6か月（実通院30日）')],
    },
  },
  'common-himoku': {
    case: {
      ...parties, plaintiff: '甲野花子', defendant: '乙川三郎', place: '堺市堺区○○町先交差点', scene: '信号機のない交差点',
      manner: '通勤のため自転車で交差点を直進中の原告に、左方から進入した被告車両が衝突した。',
      liability: [{ subject: '被告', basis: '民法７０９条', detail: '交差点進入時の安全確認義務違反', evidence: '甲1' }],
      birth: '1982-01-20', job: '会社員', injury: '右大腿骨骨折',
      treatments: [tr('Ｂ病院', '入院', '2024-10-01', '2024-10-20'), tr('Ｂ病院', '通院', '2024-10-21', '2025-01-31')],
      fixedLabel: '症状固定日', fixedDate: '2025-01-31',
    },
    detail: {
      bills: [bill('Ｂ病院', '2024-10', 20, 0, 1200000, '甲3の1'), bill('Ｂ病院', '2024-11', 0, 8, 400000, '甲3の2'), bill('Ｂ病院', '2024-12', 0, 6, 250000, '甲3の3'), bill('Ｂ病院', '2025-01', 0, 4, 150000, '甲3の4')],
      kyugyo: kyugyoDays(10000, 300, '日額は事故前3か月の給与から', '甲5'),
      solatium: [sol('入通院慰謝料', 3000000, '入院20日・通院約3か月')],
    },
  },
  'common-kenpo': {
    case: {
      ...parties, plaintiff: '甲野三郎', defendant: '乙川四郎', place: '神戸市中央区○○通先交差点', scene: '信号機により交通整理の行われている交差点',
      manner: '原動機付自転車で直進中の原告と、対向右折の被告車両が衝突した。',
      birth: '1975-08-08', job: '自営業', injury: '左肩打撲、腰椎捻挫',
      treatments: [tr('Ｃクリニック', '通院', '2024-11-15', '2025-03-31')],
      fixedLabel: '症状固定日', fixedDate: '2025-03-31',
    },
    detail: {
      bills: [bill('Ｃクリニック', '2024-11', 0, 10, 300000, '甲3の1', '健康保険で受診（総額）'), bill('Ｃクリニック', '2024-12', 0, 10, 300000, '甲3の2'), bill('Ｃクリニック', '2025-01', 0, 8, 200000, '甲3の3'),
        bill('Ｃクリニック', '2025-02', 0, 6, 120000, '甲3の4'), bill('Ｃクリニック', '2025-03', 0, 4, 80000, '甲3の5')],
      kyugyo: kyugyoDays(7500, 40, '確定申告書から日額7,500円', '甲5'),
      solatium: [sol('通院慰謝料', 1160000, '通院約4.5か月')],
    },
  },
  'common-jinsho': {
    case: {
      ...parties, plaintiff: '甲野四郎', defendant: '乙川五郎', place: '京都市下京区○○町先路上', scene: '片側2車線の道路',
      manner: '車線変更してきた被告車両が、原告車両の右側面に衝突した。',
      birth: '1984-05-10', job: '会社員', injury: '頚椎捻挫、右手関節捻挫',
      treatments: [tr('Ｄ病院', '入院', '2024-07-01', '2024-07-10'), tr('Ｄ病院', '通院', '2024-07-11', '2025-01-31')],
      fixedLabel: '症状固定日', fixedDate: '2025-01-31',
      sequelae: [{ part: '頚部痛', jibai: '14級9号', claim: '', same: true }],
    },
    detail: {
      bills: [bill('Ｄ病院', '2024-07', 10, 0, 800000, '甲3の1'), bill('Ｄ病院', '2024-08', 0, 10, 300000, '甲3の2'), bill('Ｄ病院', '2024-09', 0, 8, 200000, '甲3の3'),
        bill('Ｄ病院', '2024-10', 0, 6, 120000, '甲3の4'), bill('Ｄ病院', '2024-11', 0, 4, 80000, '甲3の5')],
      kyugyo: kyugyoDays(10000, 100, '事故前3か月の給与から日額10,000円', '甲5'),
      ippitsu: ippitsu1(4803809, 5, 45, '事故前年の年収。14級9号、喪失期間5年', '甲6'),
      solatium: [sol('入通院慰謝料', 1000000, '入院10日・通院約6か月'), sol('後遺障害慰謝料', 1100000, '14級')],
    },
  },
  'common-death': {
    case: {
      ...parties, plaintiff: '甲野春子', defendant: '乙川六郎', place: '大阪府豊中市○○町先横断歩道', scene: '信号機のない横断歩道',
      manner: '横断歩道を横断中の被害者に、被告車両が衝突した。被害者は同日死亡した。原告は被害者の配偶者である。',
      birth: '1970-02-14', job: '会社員', injury: '脳挫傷',
      treatments: [tr('Ｅ救命救急センター', '入院', '2024-05-20', '2024-05-20')],
      fixedLabel: '死亡日', fixedDate: '2024-05-20',
      other: '死亡逸失利益は、相続分（2分の1）を掛けた額を「費目ごとの金額」で入れている（共通書式の逸失利益の欄では相続分を表せないため）。',
    },
    detail: {
      otherActive: [{ label: '葬儀費用', amount: '1500000', reason: '', evidence: '甲7' }],
      solatium: [sol('死亡慰謝料', 14000000, '被害者本人の慰謝料（相続分）と原告固有の慰謝料')],
    },
  },
  'death-heirs': {
    case: {
      ...parties, plaintiff: '', defendant: '乙川次郎', place: '大阪市北区○○町2丁目先横断歩道', scene: '信号機により交通整理の行われている交差点',
      manner: '青信号に従って横断歩道を横断中の被害者（甲野太郎）に、右折してきた被告車両が衝突した。被害者は同日死亡した。原告らは被害者の妻と子である。',
      birth: '1970-02-14', job: '会社員', injury: '脳挫傷',
      treatments: [tr('Ｆ救命救急センター', '入院', '2025-04-01', '2025-04-01')],
      fixedLabel: '死亡日', fixedDate: '2025-04-01',
      liability: [{ subject: '被告', basis: '民法７０９条', detail: '右折時の歩行者の安全確認義務違反', evidence: '甲1' }],
    },
    detail: {
      otherActive: [{ label: '葬儀費用', amount: '1500000', reason: '', evidence: '甲7' }],
      ippitsu: { periods: [{ income: '5000000', lossRate: '100', livingRate: '30', endAge: '67' }, { income: '', lossRate: '', livingRate: '', endAge: '' }, { income: '', lossRate: '', livingRate: '', endAge: '' }], reason: '事故前年の年収。一家の支柱（生活費控除率30%）、就労可能年数12年（55歳から67歳）', evidence: '甲6' },
      solatium: [sol('死亡慰謝料', 24000000, '被害者本人の慰謝料（遺族固有の慰謝料は相続人ごとに入れる）')],
    },
  },
  fictional: {
    case: {
      ...parties, plaintiff: '甲野五郎', defendant: '乙川七郎', place: '大阪市淀川区○○1丁目先交差点', scene: '信号機により交通整理の行われている交差点',
      manner: '通勤のため原動機付自転車で青信号に従って直進中の原告に、赤信号を無視して進入した被告車両が衝突した。',
      birth: '1985-03-01', job: '会社員', injury: '左脛骨高原骨折',
      treatments: [tr('Ｅ病院', '入院', '2024-06-10', '2024-07-19'), tr('Ｅ病院', '通院', '2024-07-20', '2025-06-30')],
      fixedLabel: '症状固定日', fixedDate: '2025-06-30',
      sequelae: [{ part: '左膝の神経症状', jibai: '12級13号', claim: '', same: true }],
    },
    detail: {
      bills: [bill('Ｅ病院', '2024-06', 21, 0, 900000, '甲3の1'), bill('Ｅ病院', '2024-07', 19, 0, 600000, '甲3の2'), bill('Ｅ病院', '2024-08', 0, 12, 150000, '甲3の3'),
        bill('Ｅ病院', '2024-09', 0, 10, 90000, '甲3の4'), bill('Ｅ病院', '2024-10', 0, 8, 60000, '甲3の5')],
      transport: [{ hospital: 'Ｅ病院', oneWay: '1500', days: '', evidence: '甲4', note: 'タクシー' }],
      hospMisc: { daily: '1500', days: '', reason: '', evidence: '' },
      kyugyo: kyugyoDays(12000, 200, '事故前3か月の給与から日額12,000円', '甲5'),
      ippitsu: ippitsu1(5442847, 14, 50, '事故前年の年収。12級13号、喪失期間10年', '甲6'),
      solatium: [sol('入通院慰謝料', 1400000, '入院40日・通院約11か月'), sol('後遺障害慰謝料', 2900000, '12級')],
    },
  },
  'pre-pension': {
    case: {
      ...parties, plaintiff: '甲野六郎', defendant: '乙川八郎', place: '奈良市○○町先路上', scene: '見通しの悪いカーブ',
      manner: 'センターラインを越えてきた被告車両が、原告車両に正面衝突した。',
      birth: '1983-02-01', job: '会社員', injury: '腰椎圧迫骨折（既往の脊柱管狭窄症あり）',
      treatments: [tr('Ｆ病院', '入院', '2023-06-01', '2023-07-10'), tr('Ｆ病院', '通院', '2023-07-11', '2024-05-31')],
      fixedLabel: '症状固定日', fixedDate: '2024-05-31',
      sequelae: [{ part: '脊柱の変形', jibai: '10級', claim: '', same: true }],
    },
    detail: {
      bills: [bill('Ｆ病院', '2023-06', 25, 0, 1100000, '甲3の1'), bill('Ｆ病院', '2023-07', 10, 0, 500000, '甲3の2'), bill('Ｆ病院', '2023-08', 0, 10, 200000, '甲3の3'),
        bill('Ｆ病院', '2023-09', 0, 10, 120000, '甲3の4'), bill('Ｆ病院', '2023-10', 0, 8, 80000, '甲3の5')],
      kyugyo: kyugyoDays(12500, 240, '事故前3か月の給与から日額12,500円', '甲5'),
      ippitsu: ippitsu1(4143587, 27, 67, '事故前年の年収。10級相当、67歳まで', '甲6'),
      solatium: [sol('入通院慰謝料', 2000000, '入院約40日・通院約10か月'), sol('後遺障害慰謝料', 8000000)],
    },
  },
  'pre-kenpo': {
    case: {
      ...parties, plaintiff: '甲野七郎', defendant: '乙川九郎', place: '大阪府吹田市○○町先交差点', scene: '信号機により交通整理の行われている交差点',
      manner: '原告車両が交差点を直進中、黄信号で進入した被告車両と出会い頭に衝突した。',
      birth: '1968-11-03', job: '会社員', injury: '頚椎捻挫（既往の頚椎椎間板ヘルニアあり）',
      treatments: [tr('Ｇ整形外科', '通院', '2024-03-01', '2024-06-30')],
      fixedLabel: '症状固定日', fixedDate: '2024-06-30',
    },
    detail: {
      bills: [bill('Ｇ整形外科', '2024-03', 0, 12, 500000, '甲3の1', '健康保険で受診（総額）'), bill('Ｇ整形外科', '2024-04', 0, 12, 450000, '甲3の2'), bill('Ｇ整形外科', '2024-05', 0, 10, 300000, '甲3の3'), bill('Ｇ整形外科', '2024-06', 0, 8, 250000, '甲3の4')],
      kyugyo: kyugyoDays(8000, 100, '日額は事故前3か月の給与から', '甲5'),
      solatium: [sol('通院慰謝料', 1800000, '通院4か月')],
    },
  },
  'pre-kaigo': {
    case: {
      ...parties, plaintiff: '甲野八郎', defendant: '乙川十郎', place: '大阪府高槻市○○町先路上', scene: '歩道のない道路',
      manner: '道路端を歩行中の原告に、被告車両が接触した。',
      birth: '1940-07-07', job: '無職', injury: '大腿骨頚部骨折（既往の骨粗しょう症あり）',
      treatments: [tr('Ｈ病院', '入院', '2023-10-10', '2023-12-31')],
      fixedLabel: '症状固定日', fixedDate: '2025-03-31',
    },
    detail: {
      bills: [bill('Ｈ病院', '2023-10', 22, 0, 1200000, '甲3の1', '後期高齢者医療で受診（総額）'), bill('Ｈ病院', '2023-11', 30, 0, 1000000, '甲3の2'), bill('Ｈ病院', '2023-12', 31, 0, 800000, '甲3の3')],
      care: [{ label: '介護費（症状固定まで）', amount: '4000000', reason: '日額8,000円 × 500日（介護保険サービスの総額）', evidence: '甲6' }],
      solatium: [sol('入院慰謝料', 6000000, '入院約3か月とその後の在宅療養')],
    },
  },
  'pre-rosai': {
    case: {
      ...parties, plaintiff: '甲野九郎', defendant: '乙川一男', place: '大阪市此花区○○町先路上', scene: '工場敷地前の道路',
      manner: '業務中に原告が運転する貨物自動車と、被告車両が衝突した。',
      birth: '1984-08-20', job: '運転手', injury: '右肩腱板損傷（既往の変性あり）',
      treatments: [tr('Ｉ病院', '入院', '2024-02-15', '2024-02-28'), tr('Ｉ病院', '通院', '2024-03-01', '2025-01-31')],
      fixedLabel: '症状固定日', fixedDate: '2025-01-31',
      sequelae: [{ part: '右肩関節の機能障害', jibai: '12級6号', claim: '', same: true }],
    },
    detail: {
      bills: [bill('Ｉ病院', '2024-02', 14, 0, 1300000, '甲3の1'), bill('Ｉ病院', '2024-03', 0, 12, 500000, '甲3の2'), bill('Ｉ病院', '2024-04', 0, 12, 400000, '甲3の3'), bill('Ｉ病院', '2024-05', 0, 10, 300000, '甲3の4')],
      kyugyo: kyugyoDays(10000, 200, '給付基礎日額相当', '甲5'),
      ippitsu: ippitsu1(5024167, 14, 50, '事故前年の年収。12級6号、喪失期間10年', '甲6'),
      solatium: [sol('入通院慰謝料', 1600000, '入院14日・通院約11か月'), sol('後遺障害慰謝料', 2900000, '12級')],
    },
  },
  'pre-jinsho': {
    case: {
      ...parties, plaintiff: '甲野十郎', defendant: '乙川二男', place: '兵庫県西宮市○○町先交差点', scene: '信号機のない交差点',
      manner: '原告車両と被告車両が出会い頭に衝突した。',
      birth: '1984-03-03', job: '会社員', injury: '頚椎捻挫、腰椎捻挫（既往の椎間板変性あり）',
      treatments: [tr('Ｊ整形外科', '通院', '2024-01-20', '2024-12-20')],
      fixedLabel: '症状固定日', fixedDate: '2024-12-20',
      sequelae: [{ part: '頚部・腰部の神経症状', jibai: '12級13号', claim: '', same: true }],
    },
    detail: {
      kyugyo: kyugyoDays(10000, 100, '事故前3か月の給与から日額10,000円', '甲5'),
      ippitsu: ippitsu1(3052634, 14, 48, '事故前年の年収。12級13号、喪失期間8年', '甲6'),
      solatium: [sol('入通院慰謝料', 1000000, '通院約11か月'), sol('後遺障害慰謝料', 2000000)],
    },
  },
};
