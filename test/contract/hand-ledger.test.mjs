import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { classify } from '../../tools/classify.mjs';
import { SRC_DIR, fixTerm, makeState, report, srcFiles } from '../helpers.mjs';

/*
 * 手寫 fx 的結算句印量出來的帳。手寫的 fx 季末才 clampAll，寫死在字串裡的名目值在到頂、到底的局對不上實際，
 * 漏寫的欄位整欄不見。改法：施加之前記下要入帳的那幾欄，回傳時交給 events.mjs 的 measuredLedger 量差；
 * 施加的那幾行照舊。
 *
 * 檢查的是：
 *   H1  事件選項 9 個、回報第二格、融合電廠併網、主動來信收下、按住星際之門第二期，共 13 處。
 *   H2  傳奇 7 位（Voloshin、Asante、Yoon、Boateng、Ismail、Kerr、Marchetti）、Hinton、能力里程碑 3 版
 *       （自主研究與火星好的那一版、自我改進壞的那一版）、兒童腫瘤的 3 個選項，共 14 處。
 *   H3  src/（refs.mjs 除外）的字串字面值裡，沒有「欄名 ＋ 空白 ＋ 正負號 ＋ 數字」的形狀（欄名是 FIELDS 的 label，
 *       資金的數字前面可以帶 $）：結算句的數一律量出來。掃法照 debt-drop.test 的掃描 —— tools/classify.mjs 只留字串內容，
 *       形狀跨不過字串的邊界，所以程式組的「欄名 +」＋ 數字不算。不算的三種：選項說明（hint 的值：選之前的說明，
 *       寫的代價由 fx-claims.test 核）、每季的費率（欄名前面緊接「每季」：傳奇到來頁最後那一行，不是這一次的帳）、
 *       白名單（WHITE）。說明梯「能力 ++」那種記號不帶數字，本來就不是這個形狀。
 *       WHITE 每一筆都要真的命中：那一檔的字改掉了就從清單拿掉。
 *   H4  另外兩則手寫 fx：那句話回來的那一則（oracle_unmasked，揭露頁演過的局）與公約那一則（pactTheirSite）第三項
 *       （履約 50、10）。施加之前記下 state，有差的每一欄（FIELDS 上的數值欄）交給 measuredLedger 量，跟結算句的帳
 *       那一段照欄位比，少了、多了哪幾欄都紅。公約那一則帳後面那一句由 narrator-neutral.test.mjs 的 Z4 檢查；
 *       那句話回來那一則揭露之前不印安全債，是 debt-before-reveal.test.mjs 的 DR36 檢查的。
 *
 * H1、H2 同一套核法：
 *   同一個造好的局、同一個種子跑兩次：改前那一支（改成量帳之前的原始碼抄在這一檔，只拿來比）與現在這一支 ——
 *   state 逐位元相同、跑完之後的下一個亂數相同（結算句用 say 印的，state.log 最後一行另外核）；
 *   現在這一支的結算句裡，施加前後各自夾進上下界之後有差的每一欄恰好印一次、數字等於那個差
 *   （安全債減少照 debtDropText：不到 1 不印），沒差的欄不印數字；這一次被推到上界或 0、差是 0 的欄
 *   印 LEDGER_ZERO 那一句（events.mjs 有那兩句的時候）。
 *   探針五種局：一般、到頂、到底、過界（同一季前面直接寫的效果把欄位推出上下界、還沒 clampAll）、歸零；
 *   對齊與風險都揭露過。
 *   H1：有擲骰的三處兩個分支都要跑到。招募來信的開價印在來信那一頁，不入這一行的帳。
 *       回報第二格的 fx 從 checkGrace 拿量帳的函式（grace.mjs 不 import events.mjs）：fx 直接跑一次比改前，
 *       再整支 checkGrace 跑一次，時間線那一筆的帳照同一套核。
 *   H2：傳奇只核前面印帳的那一兩行（最後一行是每季的效果，「每季安全債 -6」不是這一次的帳）。
 *       用字寫、不印數的欄不核：Voloshin 的能力與對齊、Asante 的算力、Hinton 的對齊。
 *       Voloshin 的共管協議另外核（推到 96 就不再往上；共管不在上下界那一套裡），探針的共管 30、90、97 輪著；
 *       Yoon 的共管那一段走 accordPart（曙光計畫揭露之前不印），不核，探針的揭露與否輪著。
 *       只補了 debtDropText 第三個參數的四處（Halvorsen、Sokolov、Dean、Sanjay）揭露前不印安全債那一段，
 *       是 debt-before-reveal.test.mjs 的 DR20 檢查的（安全債等揭露頁那一條規矩的家：內容池每一支手寫的效果都掃）。
 *
 * 這一檔不能 enableAuto()：招募來信與第二期停在 select() 上，從外面按鍵（做法照 advisors.test.mjs 的 drive）。
 */

fixTerm(100, 44);
const U = await import('../../src/core/util.mjs');
const { C, chance, clamp, pick, rand, randFloat, randInt, round1, seedRng, strip, unseedRng } = U;
U.syncW();
const T = await import('../../src/core/term.mjs');
const { select } = T;
await import('../../src/registry.mjs');
const E = await import('../../src/events.mjs');
const { FIELDS, later } = E;
/* 到頂、到底那兩句：events.mjs 的 ledgerOf 印在差是 0 的欄名後面；events.mjs 還沒有那兩句的時候就是不印 */
const LEDGER_ZERO = E.LEDGER_ZERO || null;
const ZERO = LEDGER_ZERO ? [LEDGER_ZERO.top, LEDGER_ZERO.floor] : [];
const { MINOR } = await import('../../src/events/event-pack-1.mjs');
const { HISTORICS } = await import('../../src/historics/historics-1.mjs');
const { statusStrip } = await import('../../src/dashboard.mjs');
const { accordPart, acct, debtDropText, hireCost, price, researchers, say } = await import('../../src/derive.mjs');
const { GRACE_CHAIN, checkGrace, grace } = await import('../../src/grace.mjs');
const { eventScreen } = await import('../../src/screens.mjs');
const { tl } = await import('../../src/timeline.mjs');
const { TAIPEI_ROSTER, candidates, honorOf, recruitOffer, recruitPage, taipeiPreProof } = await import('../../src/roster.mjs');
const { SG2_STAGE, SG2_TURN, SG_ROUTE, stargatePhase2 } = await import('../../src/storylines/stargate.mjs');
/* registry 已經把 legends-extra 與真人併進 LEGENDS */
const { LEGENDS } = await import('../../src/legends/legends.mjs');
const { MILESTONES } = await import('../../src/milestones.mjs');
const { CANCER_EVENT } = await import('../../src/storylines/cancer.mjs');
const { CHAIN_FOLLOWUPS_EXTRA } = await import('../../src/storylines/oracle.mjs');
const { PACT_EVENTS } = await import('../../src/storylines/accord.mjs');

T.setNoPause(true);

/* ── 改前那一支：改成量帳之前的原始碼，一字不改；只有招募來信推進名冊那一筆跟著現在多記 hiredAt（新人保護期，跟量帳無關） ── */

const OLD = {
  H1: (state) => { state.trust -= 3; state.reg += 5; state.board += 4; state.sins += 1; for (const r of state.rivals) if (r.alive) r.agg *= 1.04; return '公眾信任 -3、全球監管 +5、董事會信心 +4（對手更激進）'; },
  H2: (state) => { state.board -= 8; state.trust += 6; state.mood += 2; const a = state.rivals.filter((r) => r.alive); if (a.length) { const r = a[Math.floor(rand() * a.length)]; r.cap += 0.8; } return '董事會信心 -8、公眾信任 +6（訂單被對手接走）'; },
  H3: (state) => {
    state.money -= 26; state.compute += 7; state.sins += 2;
    if (chance(0.3)) { state.trust -= 8; state.reg += 5; state.board -= 5; return '資金 -$26M、算力 +7；轉口被查獲：公眾信任 -8、全球監管 +5'; }
    return '資金 -$26M、算力 +7（目前沒有人問）';
  },
  H4: (state) => { state.money += 40; state.compute += 5; state.trust -= 8; state.sins += 2; state.dawn.base *= 1.06; return '資金 +$40M、算力 +5、公眾信任 -8（曙光計畫的進度加快了）'; },
  H5: (state) => { state.trust += 9; state.mood += 4; state.talent += 5; state.reg += 4; state.debt += 6; state.dawn.base *= 1.04; for (const r of state.rivals) if (r.alive) r.cap += 0.6; return '公眾信任 +9、人才 +5、全球監管 +4、安全債 +6（所有人都變強了）'; },
  H6: (state) => { state.trust += 6; state.board += 5; state.reg += 4; state.sins += 1; for (const r of state.rivals) if (r.alive) r.agg *= 1.05; return '公眾信任 +6、董事會信心 +5、全球監管 +4（對手更激進）'; },
  H7: (state) => { const n = state.coverups; state.coverups = 0; state.trust += 4 + n * 2; state.reg += 5; state.board -= 8; state.debt = Math.max(0, state.debt - 5); return '掩蓋紀錄清空、公眾信任 +' + (4 + n * 2) + '、全球監管 +5、董事會信心 -8'; },
  H8: (state) => { state.board += 5; state.sins += 2; if (chance(0.35)) { state.trust -= 10; state.reg += 6; return '董事會信心 +5；她手上有錄音：公眾信任 -10、全球監管 +6'; } return '董事會信心 +5（這次她沒有證據）'; },
  H9: (state) => {
    state.money -= 16; state.compute += 6; state.sins += 1;
    if (chance(0.32)) { state.debt += 8; state.trust -= 5; state.board -= 4; return '資金 -$16M、算力 +6；其中兩台在三個月後燒了：安全債 +8、公眾信任 -5、董事會信心 -4'; }
    return '資金 -$16M、算力 +6（目前運轉正常）';
  },
  H10: (state) => {
    state.trust += 14; state.mood += 8; state.board += 6; state.reg -= 3;
    const alive = state.rivals.filter((r) => r.alive);
    if (alive.length) { const r = pick(alive); r.care *= 1.12; }
    return '公眾信任 +14、民意 +8、董事會信心 +6';
  },
  H11: (state) => {
    const add = randInt(18, 26);
    state.compute += add;
    state.money += 260; state.board += 16; state.talent += 8; state.debt += 3; state.trust -= 7;
    state.mood = clamp(state.mood + 12, 0, 100);
    state.reg = clamp(state.reg - 4, 0, 100);
    return [
      '算力 +' + add + '、資金 +$260M、董事會信心 +16、人才 +8、民意 +12、全球監管 -4',
      C.Yel + '公眾信任 -7。「無限的能源」這四個字，第一年只屬於一家公司。' + C.reset,
    ];
  },
};

async function oldRecruitOffer(state) {
  if (state.turn < 5 || chance(0.86)) return;
  const pre = taipeiPreProof(state);
  const pool = candidates(state).filter((c) => (pre ? TAIPEI_ROSTER.includes(c) : c.tier >= 2)
    && state.money >= hireCost(state, c, 0.8));
  if (!pool.length) return;
  const c = pick(pool);
  const v = await select({ header: () => statusStrip(state), ...recruitPage(state, c) });
  if (v === 'yes') {
    state.money -= hireCost(state, c, 0.8); acct(state, '招募', -hireCost(state, c, 0.8));
    state.staff.push({ ...c, hiredAt: state.turn });
    state.talent += c.talent || 0;
    state.trust += c.ethic >= 3 ? 4 : 1;
    state.board += c.tier * 2;
    tl(state, 'staff', c.name + ' 加入 Prophecy', honorOf(state, c));
    await eventScreen(state, {
      kicker: '人才 · 加入',
      title: c.name + ' 加入了 Prophecy',
      body: [c.line, '', '你們的頂尖研究員名單上，現在有 ' + researchers(state).length + ' 個名字。'],
      fx: ['人才 +' + (c.talent || 0) + '，研究效率提升'],
      color: C.Grn,
    });
  }
}

/* 第二期只寫到「停在第一期」那一支：這一檔只按那一項 */
async function oldPhase2(state) {
  if (SG_ROUTE[state.origin] !== undefined) return;
  if (!state.stargate || state.stargate2 || state.stage < SG2_STAGE || state.turn < SG2_TURN) return;
  if (state.money < price(state, 20)) return;
  const v = await select({
    header: () => statusStrip(state),
    title: '星際之門第二期：兆元級',
    desc: [
      '合約裡那條附註被啟動了。這一次的數字是一兆美元，分散在四個大陸、十一座園區。',
      '它不再是一家公司的基礎建設 —— 它會變成一個國家等級的東西。',
    ],
    allowQuit: false,
    confirm: 'number',
    items: [
      { label: '推進到兆元級', value: 'yes', hint: '算力 ++++++　地位躍升',
        tag: '這會是人類蓋過最大的單一工程。也會是最難停下來的那個。' },
      { label: '停在第一期', value: 'no', hint: '信任 +　監管 −',
        tag: '你告訴合作方：我們先證明自己管得住現在這一座。' },
    ],
  });
  state.stargate2 = true;
  if (v === 'no') {
    state.trust += 8; state.mood += 5; state.reg -= 4; state.board -= 8;
    grace(state, '主動停在星際之門第一期');
    tl(state, 'policy', '主動停在星際之門第一期');
    say(state, '▸ 你按住了第二期。公眾信任 +8、董事會信心 -8', C.Cyn);
    return;
  }
  throw new Error('這一檔只按「停在第一期」，推進到兆元級那一支沒有寫在這裡');
}

/* H2 那 14 處（傳奇、真人、里程碑、兒童腫瘤） */
const OLD2 = {
  H14: (state) => {
    state.dawn.base *= 0.68;
    state.cap += randFloat(0.9, 1.5); state.align += randFloat(10, 15);
    state.accord = Math.max(state.accord, Math.min(96, state.accord + 12));   // 加分頂在 96：推到 100、決定簽不簽的是你（見 accord.mjs 的 nudgeAccord）
    state.trust += 8; state.reg += 4;
    return ['曙光計畫的推進速度下降約 32%、共管協議 +12',
            '能力與對齊同步提升；你第一次知道對面真正的數字'];
  },
  H15: (state) => {
    state.compute += randInt(12, 18);
    state.money += 60;
    const debtWas = state.debt;
    state.debt = Math.max(0, state.debt - 8);
    state.talent += 4;
    const debtPart = debtDropText(debtWas, state.debt);
    return ['算力 +' + '（大幅提升有效利用率）' + '、資金 +$60M' + (debtPart ? '、' + debtPart : ''),
            state.stargate ? '園區的每一個環節都被重新設計過一次' : '從配電到冷卻，每個環節都重新設計過一次'];
  },
  H16: (state) => {
    state.accord = Math.max(state.accord, Math.min(96, state.accord + 10));   // 加分頂在 96：推到 100、決定簽不簽的是你（見 accord.mjs 的 nudgeAccord）
    state.reg += 6; state.trust += 10; state.mood += 5;
    return [accordPart(state, 10) + '公眾信任 +10、全球監管 +6',
            '公開呼籲的效果 +55%　—— 她知道那些房間裡該說什麼話'];
  },
  H17: (state) => {
    const a = randFloat(7, 11);
    state.align += a;
    const debtWas = state.debt;
    state.debt = Math.max(0, state.debt - 20);
    state.trust += 10;
    state.reg += 4;
    state.board += 4;
    const debtPart = debtDropText(debtWas, state.debt);
    return ['對齊 +' + round1(a) + (debtPart ? '、' + debtPart : '') + '、公眾信任 +10、全球監管 +4',
            '事後檢討流程被整個廢掉重寫了一次',
            '對齊效率 +16%　公開呼籲 +20%　每季安全債 -6'];
  },
  H18: (state) => {
    const a = randFloat(6, 10);
    state.align += a;
    const debtWas = state.debt;
    state.debt = Math.max(0, state.debt - 12);
    state.talent += 5;
    state.trust += 6;
    state.mood += 4;
    const debtPart = debtDropText(debtWas, state.debt);
    return ['對齊 +' + round1(a) + (debtPart ? '、' + debtPart : '') + '、人才 +5',
            '公眾信任 +6、民意 +4',
            '對齊效率 +13%　公開呼籲 +18%　每季安全債 -5'];
  },
  H19: (state) => {
    const k = randFloat(0.9, 1.5);
    const a = randFloat(6, 10);
    state.cap += k;
    state.align += a;
    const debtWas = state.debt;
    state.debt = Math.max(0, state.debt - 9);
    state.trust += 6;
    state.reg += 5;
    for (const r of state.rivals) if (r.alive) { r.agg *= 0.93; r.care += 0.06; }
    const debtPart = debtDropText(debtWas, state.debt);
    return ['能力 +' + round1(k) + '、對齊 +' + round1(a) + (debtPart ? '、' + debtPart : ''),
            '公眾信任 +6、全球監管 +5；活著的對手全部放慢了發布節奏',
            '訓練效率 +7%　對齊效率 +14%　每季安全債 -3'];
  },
  H20: (state) => {
    const a = randFloat(9, 14);
    state.align += a;
    const debtWas = state.debt;
    state.debt = Math.max(0, state.debt - 20);
    state.trust += 8;
    state.board += 5;
    const debtPart = debtDropText(debtWas, state.debt);
    return ['對齊 +' + round1(a) + (debtPart ? '、' + debtPart : '') + '、公眾信任 +8、董事會信心 +5',
            '你第一次有了一套不依賴「看懂它」的驗證方法',
            '對齊效率 +20%　公開呼籲 +15%　每季安全債 -5'];
  },
  H21: (state) => {
    state.align += randFloat(8, 13);
    const capUp = randFloat(1.8, 3);
    state.cap += capUp;
    state.trust += 14; state.mood += 6; state.reg += 5;
    return ['能力 +' + round1(capUp) + '、對齊大幅提升、公眾信任 +14、全球監管 +5',
            '公開呼籲的效果 +45% —— 他說的話，全世界都會停下來聽'];
  },
  H22: (state) => { state.money += 70; state.trust += 10; state.cap += 3; state.board += 10; say(state, '資金 +$70M、能力 +3，並解鎖「自主研究加速」', C.Grn); },
  H23: (state) => { state.trust += 20; state.money += 90; state.reg -= 6; state.board += 10; say(state, '公眾信任 +20、資金 +$90M，世界對 AI 的恐懼下降', C.Grn); },
  H24: (state) => { state.debt += 26; state.cap += 5; state.trust -= 10;
                    say(state, '安全債 +26、能力 +5（不受控制的那種）', C.Red); },
  H25: (state) => {
    state.money -= 60; state.trust += 20; state.mood += 12; state.board -= 12; state.talent += 4;
    state.cancerGift = 2;
    grace(state, '把兒童腫瘤的標靶設計無償開放了兩年');
    later(state, 5, 'paed_onc_result', {});
    return '資金 -$60M、公眾信任 +20、民意 +12、董事會信心 -12';
  },
  H26: (state) => {
    state.money -= 15; state.trust += 8; state.mood += 4; state.board -= 4;
    state.cancerGift = 1;
    grace(state, '以成本價把模型授權給兒童腫瘤聯盟');
    later(state, 5, 'paed_onc_result', {});
    return '資金 -$15M、公眾信任 +8、民意 +4';
  },
  H27: (state) => {
    state.money += 85; state.trust -= 12; state.mood -= 8; state.sins += 1; state.board += 8;
    state.cancerGift = 0;
    return '資金 +$85M、公眾信任 -12、民意 -8、爭議決策 +1';
  },
};

/* ── 現在這一支 ── */

const optionFx = (id, label) => {
  const event = MINOR.find((one) => one.id === id);
  assert.ok(event, '事件池裡沒有 ' + id);
  const opt = event.opts.find((one) => one.label === label);
  assert.ok(opt, id + ' 沒有「' + label + '」那一項');
  return opt.fx;
};
/* 回報第二格：量帳的函式照 checkGrace 的傳法給（改前那一支不收第二個參數） */
const graceTwo = () => {
  const g2 = GRACE_CHAIN.find((one) => one.key === 'g2');
  assert.ok(g2, '回報裡沒有第二格');
  return (state) => g2.fx(state, E.measuredLedger);
};
const ignition = () => {
  const h = HISTORICS.find((one) => one.id === 'ignition');
  assert.ok(h, '金框裡沒有 ignition');
  return h.fx;
};

/* [id, 哪裡, 現在這一支, 有擲骰的話：從改前那一支的回傳看走了哪一支] */
const FX_PLACES = [
  ['H1', 'rival_podcast／公布對方的事故紀錄', optionFx('rival_podcast', '公布對方的事故紀錄')],
  ['H2', 'defense_order／拒絕整份合約', optionFx('defense_order', '拒絕整份合約')],
  ['H3', 'chip_export／透過第三地採購', optionFx('chip_export', '透過第三地採購'), (out) => out.includes('；')],
  ['H4', 'foreign_dinner／談下去', optionFx('foreign_dinner', '談下去')],
  ['H5', 'weights_petition／完整釋出權重', optionFx('weights_petition', '完整釋出權重')],
  ['H6', 'rival_incident_offer／公開那份分析', optionFx('rival_incident_offer', '公開那份分析')],
  ['H7', 'lab_leak_rumor／承認', optionFx('lab_leak_rumor', '承認，並主動給出全部細節')],
  ['H8', 'lab_leak_rumor／否認', optionFx('lab_leak_rumor', '否認'), (out) => out.includes('；')],
  ['H9', 'transformer_queue／買下現貨', optionFx('transformer_queue', '買下那批來歷不明的現貨'), (out) => out.includes('；')],
  ['H10', '回報第二格', graceTwo()],
  ['H11', 'ignition', ignition()],
];

const legendFx = (id) => {
  const one = LEGENDS.find((legend) => legend.id === id);
  assert.ok(one, '傳奇裡沒有 ' + id);
  return one.fx;
};
const milestoneFx = (key, kind) => {
  const one = MILESTONES.find((m) => m.key === key);
  assert.ok(one && one[kind], '里程碑裡沒有 ' + key + ' 的 ' + kind);
  return one[kind].fx;
};
const cancerFx = (label) => {
  const opt = CANCER_EVENT.opts.find((one) => one.label === label);
  assert.ok(opt, '兒童腫瘤沒有「' + label + '」那一項');
  return opt.fx;
};

/*
 * [id, 哪裡, 現在這一支, 帳印在哪, 用字寫、不核的欄, say 的顏色]
 * 帳印在哪：數字是回傳的前幾行（後面是敘事或每季的效果）；'log' 是 say 進 state.log 的最後一行。
 */
const FX_PLACES_2 = [
  ['H14', 'voloshin', legendFx('voloshin'), 1, ['cap', 'align']],
  ['H15', 'asante', legendFx('asante'), 1, ['compute']],
  ['H16', 'yoon', legendFx('yoon'), 1, []],
  ['H17', 'boateng', legendFx('boateng'), 1, []],
  ['H18', 'ismail', legendFx('ismail'), 2, []],
  ['H19', 'kerr', legendFx('kerr'), 2, []],
  ['H20', 'marchetti', legendFx('marchetti'), 1, []],
  ['H21', 'hinton', legendFx('hinton'), 1, ['align']],
  ['H22', '自主研究 好的那一版', milestoneFx('autonomous', 'good'), 'log', [], C.Grn],
  ['H23', '火星 好的那一版', milestoneFx('mars', 'good'), 'log', [], C.Grn],
  ['H24', '自我改進 壞的那一版', milestoneFx('recursive', 'bad'), 'log', [], C.Red],
  ['H25', '兒童腫瘤／無償開放', cancerFx('無償開放，並派團隊駐點'), 1, []],
  ['H26', '兒童腫瘤／以成本價授權', cancerFx('以成本價授權'), 1, []],
  ['H27', '兒童腫瘤／維持商業定價', cancerFx('維持商業定價'), 1, []],
];

/* ── 帳 ── */

const KEYS = Object.keys(FIELDS).filter((key) => !FIELDS[key].nudge);
const bound = (key, v) => {
  const field = FIELDS[key];
  let x = v;
  if (field.min !== undefined) x = Math.max(field.min, x);
  if (field.max !== undefined) x = Math.min(field.max, x);
  return x;
};
const amount = (key, d) => (d >= 0 ? '+' : '-') + (FIELDS[key].unit === 'base' ? '$' + Math.abs(d) + 'M' : Math.abs(d));

/* 這一欄該印的那一段；沒差（或安全債減不到 1）回 null */
function wanted(key, before, after) {
  const was = bound(key, before[key]);
  const now = bound(key, after[key]);
  if (key === 'debt' && now < was) return was - now < 1 ? null : FIELDS.debt.label + ' -' + round1(was - now);
  const d = round1(now - was);
  return d === 0 ? null : FIELDS[key].label + ' ' + amount(key, d);
}

/* 欄名後面緊接「 +」或「 -」的次數：印了數字的那幾段（到頂、到底那一句不算數字） */
function numbered(text, label) {
  let n = 0;
  for (let at = text.indexOf(label + ' '); at >= 0; at = text.indexOf(label + ' ', at + 1)) {
    const rest = text.slice(at + label.length + 1);
    if (ZERO.some((note) => rest.startsWith(note))) continue;
    if (rest[0] === '+' || rest[0] === '-') n++;
  }
  return n;
}

/* 差是 0、而這一欄這一次真的被往界外推（施加前後的值不同）：該印的那一句註（ledgerOf 的 LEDGER_ZERO），沒有回 null */
function zeroNote(key, before, after) {
  if (!LEDGER_ZERO) return null;
  const field = FIELDS[key];
  const raw = after[key] - before[key];
  const now = bound(key, after[key]);
  if (key === 'debt' && now < bound(key, before[key])) return null;
  if (raw > 0 && now === field.max) return field.label + ' ' + LEDGER_ZERO.top;
  if (raw < 0 && now === 0 && field.min === 0) return field.label + ' ' + LEDGER_ZERO.floor;
  return null;
}

function ledgerProblems(where, before, after, text, skip = []) {
  const bad = [];
  for (const key of KEYS) {
    if (skip.includes(key) || typeof before[key] !== 'number') continue;
    const label = FIELDS[key].label;
    const want = wanted(key, before, after);
    const n = numbered(text, label);
    if (want === null) {
      if (n) bad.push(where + '：' + label + '沒有差，卻印了數字：' + text);
      const note = zeroNote(key, before, after);
      if (note && !text.includes(note)) bad.push(where + '：' + label + '被推到界上，要印「' + note + '」：' + text);
      continue;
    }
    const at = text.indexOf(want);
    const next = at >= 0 ? text[at + want.length] : '';
    const glued = next === '.' || (next >= '0' && next <= '9');
    if (n !== 1 || at < 0 || glued) bad.push(where + '：要恰好印一次「' + want + '」：' + text);
  }
  return bad;
}

/* 共管協議（nudge，不在 KEYS 裡）：有差恰好印一次那個差、後面沒有黏著數字，沒差不印數字 */
function accordProblems(where, before, after, text) {
  const want = wanted('accord', before, after);
  const n = numbered(text, FIELDS.accord.label);
  if (want === null) return n ? [where + '：共管協議沒有差，卻印了數字：' + text] : [];
  const at = text.indexOf(want);
  const next = at >= 0 ? text[at + want.length] : '';
  const glued = next === '.' || (next >= '0' && next <= '9');
  return n !== 1 || at < 0 || glued ? [where + '：要恰好印一次「' + want + '」：' + text] : [];
}

/* 兩邊的 state 逐位元相同；不同的話回一行（接 node:assert 的差異頭八行） */
function sameState(where, got, old) {
  if (isDeepStrictEqual(got, old)) return [];
  const diff = new assert.AssertionError({ actual: got, expected: old, operator: 'deepStrictEqual' }).message;
  return [where + '：state 跟改前那一支不同：' + String(diff).split(String.fromCharCode(10)).slice(0, 8).join(' ')];
}

/* ── 探針 ── */

const OPEN = { alignSeen: true, riskSeen: true };
const PROBES = [
  ['一般', { trust: 62, mood: 48, reg: 44, board: 55, talent: 70, debt: 30, coverups: 2, sins: 3 }],
  ['到頂', { trust: 98, mood: 99, reg: 97, board: 99, talent: 98, debt: 30, coverups: 3, sins: 3 }],
  ['到底', { trust: 2, mood: 1, reg: 2, board: 3, talent: 1, debt: 3, coverups: 1, sins: 0 }],
  ['過界', { trust: 102.7, mood: -1.5, reg: 100, board: 101, talent: 100, debt: 0.4, coverups: 0, sins: 0 }],
  ['歸零', { trust: 0, mood: 0, reg: 0, board: 0, talent: 0, debt: 0, coverups: 0, sins: 0 }],
];
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
/* 種子的第一個 rand() 過得了招募來信的 chance(0.86) */
const RECRUIT_SEEDS = [30, 43, 50, 52, 53, 54];
/* H2 的共管輪著：一般、離 96 不到 12、已經過 96 */
const ACCORDS = [30, 90, 97];

async function probe(over, extra = {}) {
  return makeState({ ...OPEN, ...over, ...extra });
}

/* ── 停在 select() 上的畫面從外面按鍵（照 advisors.test.mjs） ── */

const tick = () => new Promise((done) => setTimeout(done, 1));
const listening = () => process.stdin.listenerCount('keypress') > 0;
const press = (key) => process.stdin.emit('keypress', key, { name: key });
function numberOf(frame, label) {
  const row = frame.map(strip).reverse().find((line) => /^\s*(❯\s*)?\d+\.\s/.test(line) && line.includes(label));
  return row ? row.match(/(\d+)\.\s/)[1] : null;
}
async function drive(fn, label) {
  const frames = [];
  let done = false;
  let error;
  let rest = [];
  T.capBegin();
  const run = Promise.resolve().then(fn).catch((err) => { error = err; }).finally(() => { done = true; });
  try {
    for (let turn = 0; turn < 600 && !done && frames.length < 10; turn++) {
      await tick();
      if (done || !listening()) continue;
      const frame = T.capEnd(null).map(strip);
      T.capBegin();
      frames.push(frame);
      const key = numberOf(frame, label);
      if (key === null) break;
      press(key);
      if (!listening()) { T.capEnd(null); T.capBegin(); }
    }
  } finally {
    rest = T.capEnd(null).map(strip);
    process.stdin.removeAllListeners('keypress');
  }
  if (done) await run;
  assert.equal(error, undefined, String(error && error.stack));
  return { frames, rest };
}

/* 同一個種子跑一次：回傳畫面與跑完之後的下一個亂數 */
async function seeded(seed, fn) {
  seedRng(seed);
  try {
    const got = await fn();
    return { got, next: rand() };
  } finally { unseedRng(); }
}

describe('H1 手寫 fx 的結算句印量出來的帳', () => {
  test('13 處：state 跟改前那一支逐位元相同，結算句每一欄等於夾過上下界的差、一欄不漏', async () => {
    const bad = [];
    const branches = new Map();

    for (const [id, where, now, branchOf] of FX_PLACES) {
      for (const [name, over] of PROBES) {
        for (const seed of SEEDS) {
          seedRng(1000 + seed);
          const base = await probe(over);
          unseedRng();
          const oldState = structuredClone(base);
          const newState = structuredClone(base);
          const old = await seeded(seed, () => OLD[id](oldState));
          const got = await seeded(seed, () => now(newState));
          const at = id + ' ' + where + '（' + name + '、種子 ' + seed + '）';
          bad.push(...sameState(at, newState, oldState));
          if (got.next !== old.next) bad.push(at + '：抽亂數的次數跟改前那一支不同');
          const text = strip([].concat(got.got).join('　'));
          bad.push(...ledgerProblems(at, base, newState, text));
          if (branchOf) {
            const seen = branches.get(id) || new Set();
            seen.add(branchOf(old.got));
            branches.set(id, seen);
          }
        }
      }
    }
    for (const [id, seen] of branches) assert.equal(seen.size, 2, id + '：兩個分支沒有都跑到');

    /* 回報第二格整支 checkGrace：量帳的函式要一路傳到那一格的 fx；帳在時間線那一筆的附註 */
    for (const [name, over] of PROBES) {
      const base = await probe(over, { grace: 5, graceDone: { g1: true } });
      const state = structuredClone(base);
      seedRng(7);
      T.capBegin();
      try { await checkGrace(state, E.measuredLedger); } finally { T.capEnd(null); unseedRng(); }
      const at = 'H10 回報第二格整支 checkGrace（' + name + '）';
      assert.equal(state.graceDone.g2, true, at + '：探針沒有走到第二格');
      bad.push(...ledgerProblems(at, base, state, strip(state.timeline.at(-1).note)));
    }

    for (const [name, over] of PROBES) {
      for (const seed of RECRUIT_SEEDS) {
        /* 對齊墊高、事故與未爆彈歸零：信任 2 的局公信力也過得了 tier 2 以上那幾位的門檻 */
        const base = await probe(over, { money: 1e6, turn: 20, align: 120, incidents: 0, coverups: 0 });
        const oldState = structuredClone(base);
        const newState = structuredClone(base);
        const old = await seeded(seed, () => drive(() => oldRecruitOffer(oldState), '收下這個人'));
        const got = await seeded(seed, () => drive(() => recruitOffer(newState), '收下這個人'));
        const at = 'H12 招募來信（' + name + '、種子 ' + seed + '）';
        assert.equal(newState.staff.length, base.staff.length + 1, at + '：探針沒有走到收下那一項');
        bad.push(...sameState(at, newState, oldState));
        if (got.next !== old.next) bad.push(at + '：抽亂數的次數跟改前那一支不同');
        const line = got.got.rest.find((one) => one.includes('研究效率提升'));
        assert.ok(line, at + '：加入那一頁沒有結算句：' + got.got.rest.join(' / '));
        bad.push(...ledgerProblems(at, base, newState, line, ['money']));
      }
    }

    for (const [name, over] of PROBES) {
      const base = await probe(over, { stargate: true, stargate2: false, stage: SG2_STAGE, turn: SG2_TURN + 2 });
      const oldState = structuredClone(base);
      const newState = structuredClone(base);
      const old = await seeded(7, () => drive(() => oldPhase2(oldState), '停在第一期'));
      const got = await seeded(7, () => drive(() => stargatePhase2(newState), '停在第一期'));
      const at = 'H13 按住第二期（' + name + '）';
      assert.equal(newState.stargate2, true, at + '：探針沒有走到第二期');
      assert.equal(newState.log.length, oldState.log.length, at + '：印的行數不同');
      bad.push(...sameState(at, { ...newState, log: newState.log.slice(0, -1) }, { ...oldState, log: oldState.log.slice(0, -1) }));
      if (got.next !== old.next) bad.push(at + '：抽亂數的次數跟改前那一支不同');
      const said = newState.log.at(-1);
      assert.ok(said.startsWith(C.Cyn + '▸ 你按住了第二期。'), at + '：結算句的開頭變了：' + strip(said));
      bad.push(...ledgerProblems(at, base, newState, strip(said)));
    }

    assert.equal(bad.length, 0, report('手寫的結算句跟量到的帳對不上（哪一處、哪一局：哪裡不對）', bad));
  });
});

describe('H2 傳奇、真人、里程碑、兒童腫瘤的結算句印量出來的帳', () => {
  test('14 處：state 跟改前那一支逐位元相同，結算句每一欄等於夾過上下界的差、一欄不漏', async () => {
    const bad = [];

    for (const [id, where, now, lines, skip, color] of FX_PLACES_2) {
      for (const [name, over] of PROBES) {
        for (const seed of SEEDS) {
          seedRng(1000 + seed);
          const base = await probe(over, { accord: ACCORDS[seed % ACCORDS.length] });
          unseedRng();
          base.dawn.revealed = seed % 2 === 0;
          const oldState = structuredClone(base);
          const newState = structuredClone(base);
          const old = await seeded(seed, () => OLD2[id](oldState));
          const got = await seeded(seed, () => now(newState));
          const at = id + ' ' + where + '（' + name + '、種子 ' + seed + '）';
          if (got.next !== old.next) bad.push(at + '：抽亂數的次數跟改前那一支不同');
          let text;
          if (lines === 'log') {
            assert.equal(newState.log.length, oldState.log.length, at + '：印的行數不同');
            bad.push(...sameState(at, { ...newState, log: newState.log.slice(0, -1) },
              { ...oldState, log: oldState.log.slice(0, -1) }));
            const said = newState.log.at(-1);
            if (!said.startsWith(color) || !said.endsWith(C.reset)) bad.push(at + '：結算句的顏色變了：' + strip(said));
            text = strip(said);
          } else {
            bad.push(...sameState(at, newState, oldState));
            text = strip([].concat(got.got).slice(0, lines).join('　'));
          }
          bad.push(...ledgerProblems(at, base, newState, text, skip));
          if (id === 'H14') bad.push(...accordProblems(at, base, newState, text));
        }
      }
    }

    assert.equal(bad.length, 0, report('手寫的結算句跟量到的帳對不上（哪一處、哪一局：哪裡不對）', bad));
  });
});

/* ── H3：字串裡寫死的「欄名 ±數字」 ── */

/* 紅的時候印的那一句，接在「檔:行 字面值」那幾行前面 */
const H3_MSG = '結算句寫死了欄名 ±數字：施加之前記下那幾欄，回傳交給 measuredLedger 量';

/* 白名單：檔 → 理由。那一檔裡的命中都不算 */
const WHITE = [
  ['audit.mjs', '範例資料：--audit 量寬用的探針（時間線分頁那兩筆附註、開源那一家的共管季末新聞），遊戲裡不印'],
];

/* 字面值是不是某一個物件的 hint 的值：從開頭的引號往回跳過空白、引號、+ 與識別字（C.Grn + '…' + 那一種接法），停在冒號而冒號前面是 hint */
function isHint(code, quote) {
  let at = quote - 1;
  while (at >= 0 && /[A-Za-z0-9_$. +'"`]/.test(code[at])) at--;
  if (code[at] !== ':') return false;
  let end = at - 1;
  while (end >= 0 && code[end] === ' ') end--;
  return code.slice(end - 3, end + 1) === 'hint' && !/[A-Za-z0-9_$]/.test(code[end - 4] || '');
}

describe('H3 src/ 的字串字面值裡沒有寫死的「欄名 ±數字」', () => {
  test('FIELDS 的欄名接空白、正負號與數字：選項說明、每季的費率與白名單之外為 0；白名單每一筆都命中', () => {
    const LF = String.fromCharCode(10);
    const OFF = String.fromCharCode(1);
    const labels = Object.values(FIELDS).map((field) => field.label).sort((a, b) => b.length - a.length);
    const shape = () => new RegExp('(' + labels.join('|') + ')[ 　]+[-+−][$]?[0-9]', 'g');
    assert.equal(shape().test('能力 ++ · 安全債 ++'), false, '說明梯不帶數字的記號被當成了這個形狀，探針壞了');
    assert.equal(shape().test('公眾信任 +8、董事會信心 -4'), true, '「公眾信任 +8」沒有命中，探針壞了');

    const hits = [];
    for (const file of srcFiles()) {
      if (file === 'refs.mjs') continue;
      const src = fs.readFileSync(path.join(SRC_DIR, file), 'utf8');
      const { code, kind } = classify(src);
      /* 只留字串內容，其餘換成一個不是空白的字元（形狀跨不過字串的邊界）；換行留著，行號對得上 */
      const text = Array.from({ length: src.length }, (_, i) => (kind[i] === 's' || src[i] === LF ? src[i] : OFF)).join('');
      for (const m of text.matchAll(shape())) {
        let from = m.index;
        while (from > 0 && kind[from - 1] === 's') from--;
        let to = m.index;
        while (to < src.length && kind[to] === 's') to++;
        const literal = src.slice(from, to);
        hits.push({
          file, literal,
          at: file + ':' + src.slice(0, m.index).split(LF).length + ' ' + literal,
          hint: isHint(code, from - 1),
          every: text.slice(m.index - 2, m.index) === '每季',
        });
      }
    }

    const hintCount = hits.filter((hit) => hit.hint).length;
    const everyCount = hits.filter((hit) => hit.every).length;
    assert.ok(hintCount > 0 && everyCount > 0,
      '選項說明命中 ' + hintCount + ' 處、每季的費率命中 ' + everyCount + ' 處：兩種都該有，探針壞了');
    const white = (hit) => WHITE.some(([file]) => file === hit.file);
    const rest = hits.filter((hit) => !hit.hint && !hit.every);

    const idle = WHITE.filter(([file]) => !rest.some((hit) => hit.file === file)).map(([file, why]) => '白名單 ' + file + '（' + why + '）');
    assert.equal(idle.length, 0, report('白名單這幾筆一處都沒命中，那一檔的字改掉了就從清單拿掉', idle));

    /* 一個字面值裡有幾個欄名就命中幾次，印的時候一個字面值一行 */
    const bad = [...new Set(rest.filter((hit) => !white(hit)).map((hit) => hit.at))];
    assert.equal(bad.length, 0, report(H3_MSG + '（檔:行 字面值）', bad));
  });
});

/* ── H4：另外兩則手寫 fx ── */

describe('H4 另外兩則手寫 fx（那句話回來、公約那一則第三項）的結算句等於量到的帳', () => {
  test('那句話回來（揭露頁演過）與記錄存檔（履約 50、10）：改了的欄位一個不漏、沒改的不印', async () => {
    const shelve = PACT_EVENTS.find((one) => one.id === 'pactTheirSite').opts[2];
    /* [哪一則, 造局, 跑 fx]：那句話回來那一則在揭露頁演過之後量（揭露之前不印安全債那一段是 DR36 的事，那一道閘壞了這一條不跟著紅） */
    const cases = [
      ['那句話回來（揭露頁演過）', { debt: 20, riskSeen: true, alignSeen: true }, (state) => CHAIN_FOLLOWUPS_EXTRA.oracle_unmasked.fx(state, {})],
      ['公約那一則第三項（履約 50）', { united: true, pact: 50, sins: 2 }, (state) => shelve.fx(state)],
      ['公約那一則第三項（履約 10）', { united: true, pact: 10, sins: 2 }, (state) => shelve.fx(state)],
    ];
    const parts = (text) => text.split('、').filter(Boolean);
    const bad = [];
    for (const [where, over, fx] of cases) {
      const state = await makeState(over);
      const was = { ...state };
      /* 帳那一段：公約那一則帳後面接「　／　」與一句話 */
      const said = strip(String(fx(state))).split('　／　')[0];
      const keys = Object.keys(FIELDS).filter((key) => typeof was[key] === 'number' && state[key] !== was[key]);
      const want = E.measuredLedger(state, keys, was);
      const missing = parts(want).filter((one) => !parts(said).includes(one));
      const extra = parts(said).filter((one) => !parts(want).includes(one));
      if (missing.length) bad.push(where + '：少了 ' + missing.join('、') + '：結算句是「' + said + '」');
      if (extra.length) bad.push(where + '：多了 ' + extra.join('、') + '：結算句是「' + said + '」');
      if (!missing.length && !extra.length && parts(said).length !== parts(want).length) {
        bad.push(where + '：同一欄印了兩次：結算句是「' + said + '」');
      }
    }
    assert.equal(bad.length, 0, report('手寫的結算句跟量到的帳對不上（哪一則：少了或多了哪幾欄：結算句）', bad));
  });
});
