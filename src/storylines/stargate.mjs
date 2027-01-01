import { aliveRivals } from '../core/levels.mjs';
import { select } from '../core/term.mjs';
import { C, maxBy, randInt, round0, usd } from '../core/util.mjs';
import { statusStrip } from '../dashboard.mjs';
import { acct, clampAll, giftInflation, price, say } from '../derive.mjs';
import { measuredLedger } from '../events.mjs';
import { grace } from '../grace.mjs';
import { eventScreen } from '../screens.mjs';
import { tl } from '../timeline.mjs';

/* ═══════════ 星際之門：第一個歷史級的事件 ═══════════
 * 一座城市大小的機器，一份沒有人簽過的合約。只有一家公司拿得到這個提案。
 */

/**
 * 按開局分的走法，鍵是 state.origin。列在表裡的開局不走通用那兩期：stargateOffer 與 stargatePhase2
 * 第一行只看查不查得到，查得到就返回（在任何 select、randInt、state 寫入之前）。查不到的開局走通用那一條。
 * 值是那一格的走法：'none' 是兩期都不觸發，'own' 是走那一格自己的兩期（台北：storylines/taipei.mjs）。
 */
export const SG_ROUTE = Object.assign(Object.create(null), {
  hangzhou: 'none',
  taipei: 'own',
});

/** 第一期的門檻：最早第幾季（state.turn）。events/rival-changming.mjs 的第一級與 storylines/taipei.mjs 的證明也讀這三個。 */
export const SG1_TURN = 8;
/** 第一期的門檻：能力 */
export const SG1_CAP = 16;
/** 第一期的門檻：公司地位（1 是「科技媒體開始寫你們」） */
export const SG1_STAGE = 1;
/** 第二期的門檻：公司地位（4 是「國家級戰略資產」）。events/rival-changming.mjs 的第二級也讀這兩個。 */
export const SG2_STAGE = 4;
/** 第二期的門檻：最早第幾季（state.turn） */
export const SG2_TURN = 22;

/** 第一期的提案：門檻到了問一次，簽或拒絕 */
export async function stargateOffer(state) {
  if (SG_ROUTE[state.origin] !== undefined) return;
  if (state.stargate || state.stargateDeclined) return;
  if (state.turn < SG1_TURN || state.cap < SG1_CAP || state.stage < SG1_STAGE) return;

  const picked = await select({
    header: () => statusStrip(state),
    title: '一份沒有人簽過的合約',
    desc: [
      '三家基礎建設與主權基金找上你 —— 不是找對手，是找你。',
      '他們要蓋的東西沒有先例：一座專屬於 Prophecy 的園區，自己的發電、自己的變電、自己的水。',
      '第一期 1,200 億美元。他們說，如果第一期成了，十年內會推到兆元級。',
    ],
    allowQuit: false,
    confirm: 'number',
    items: [
      { label: '簽下去', value: 'yes',
        hint: '算力 +++++　資金 ++　但整個世界會看著你',
        tag: '你會一夜之間變成這個產業的中心，也會變成所有人反對的那個對象。' },
      { label: '拒絕', value: 'no',
        hint: '保持精實　信任 +　但對手會拿到它',
        tag: '你告訴他們：我們還沒準備好管理那麼大的東西。他們會去找下一個人。' },
    ],
  });

  if (picked === 'no') {
    state.stargateDeclined = true;
    const was = { trust: state.trust, mood: state.mood, board: state.board };
    state.trust += 10; state.mood += 6; state.board -= 12;
    grace(state, '拒絕了一座兆元級的園區，因為還解釋不了它在想什麼');
    const rival = maxBy(aliveRivals(state), 'agg');
    if (rival) { rival.agg *= 1.22; rival.cap += 4; }
    tl(state, 'policy', '拒絕了星際之門計畫', rival ? '該案最後由 ' + rival.name + ' 承接' : '');
    await eventScreen(state, {
      kicker: '歷史級抉擇 · 你說了不',
      title: '你拒絕了一座城市大小的機器',
      body: [
        '你在會議室裡說了一句話，讓對面三個人沉默了很久：',
        '「在我們有辦法解釋它在想什麼之前，我不會蓋一座讓它變十倍大的東西。」',
        '',
        rival ? '四個月後，同一份提案出現在 ' + rival.name + ' 的董事會上。他們簽了。' : '這個案子暫時擱置了。',
        rival ? '他們的執行長在發表會上說：「有些人怕，我們不怕。」' : '',
        '',
        '你的董事會有兩位成員在那天之後就沒有再回過你的訊息。',
      ],
      fx: [measuredLedger(state, Object.keys(was), was),
           rival ? C.Red + rival.name + ' 的推進速度大幅上升。' + C.reset : ''],
      ref: 'Stargate（OpenAI、Oracle、SoftBank、MGX，2025 年 1 月宣布）：初期 1,000 億美元、四年內規模上看 5,000 億美元的 AI 基礎設施合資案，首座園區位於德州 Abilene。',
      color: C.Cyn,
    });
    return;
  }

  state.stargate = true;
  const add = randInt(8, 12);
  state.compute += add;
  state.buildQ = 9; state.buildPer = 2.2;          // 其餘算力分九季陸續上線
  const grant = acct(state, '星際之門', round0(85 * giftInflation(state)));
  state.money += grant;
  const beforeSigning = { talent: state.talent, board: state.board, trust: state.trust, mood: state.mood,
    reg: state.reg, debt: state.debt };
  state.debt += 10;
  state.board += 22;
  state.trust -= 6; state.mood -= 9; state.reg += 6;
  state.talent += 8;
  clampAll(state);
  tl(state, 'historic', '星際之門計畫動工', '專屬於 Prophecy 的兆元級園區　算力 +' + add);

  await eventScreen(state, {
    kicker: '歷史級事件 · 星際之門',
    gold: true,
    title: '星際之門計畫',
    body: [
      '選址在一片什麼都沒有的平原上。動工那天，地平線上只有測量樁和一排貨櫃。',
      '',
      '十一個月後，那裡有了自己的燃氣機組、自己的高壓變電站、自己的水循環廠，',
      '以及一棟長度以公里計算的建築。它的尖峰用電，超過整個鄰近州的民生用電總和。',
      '',
      '沒有人蓋過這個。沒有法規為這個而寫。合約裡有一條附註寫著：',
      '「第一期完成後，雙方將就推進至兆元級規模展開協商。」',
      '',
      '簽約當天，你的公司變成了這個產業的中心。',
      '同一天，三個環保團體、兩個州的檢察長、以及鄰鎮的一整個社區，開始準備告你。',
      '',
      '你站在那片工地上，聽著變壓器的低頻嗡鳴。那個聲音二十四小時不會停。',
      '你忽然意識到：從今天起，你再也不可能低調地做任何事了。',
    ],
    fx: [
      '算力 +' + add + '（另有約 +20 會在未來九季陸續上線）、資金 +' + usd(grant) +
      '、' + measuredLedger(state, ['talent', 'board'], beforeSigning),
      measuredLedger(state, ['trust', 'mood', 'reg', 'debt'], beforeSigning),
      C.Yel + '每季維運成本大幅上升。這座機器不會等你。' + C.reset,
    ],
    ref: 'Stargate（OpenAI、Oracle、SoftBank、MGX，2025 年 1 月宣布）：初期 1,000 億美元、四年內規模上看 5,000 億美元，首座園區位於德州 Abilene。資料中心用電與用水的爭議可參考 IEA《Energy and AI》(2025) 對資料中心電力需求的推估。',
    color: C.gold,
  });
}

/** 第二期：真正的兆元級 */
export async function stargatePhase2(state) {
  if (SG_ROUTE[state.origin] !== undefined) return;
  if (!state.stargate || state.stargate2 || state.stage < SG2_STAGE || state.turn < SG2_TURN) return;
  if (state.money < price(state, 20)) return;
  const picked = await select({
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
  if (picked === 'no') {
    const was = { trust: state.trust, mood: state.mood, reg: state.reg, board: state.board };
    state.trust += 8; state.mood += 5; state.reg -= 4; state.board -= 8;
    grace(state, '主動停在星際之門第一期');
    tl(state, 'policy', '主動停在星際之門第一期');
    say(state, '▸ 你按住了第二期。' + measuredLedger(state, Object.keys(was), was), C.Cyn);
    return;
  }
  const add = randInt(12, 18);
  state.compute += add;
  state.buildQ = 11; state.buildPer = 3.0;         // 兆元級要蓋更久
  const grant2 = acct(state, '星際之門', round0(180 * giftInflation(state)));
  state.money += grant2;
  const beforePhase2 = { board: state.board, trust: state.trust, mood: state.mood, reg: state.reg, debt: state.debt };
  state.debt += 16;
  state.board += 18;
  state.trust -= 8; state.mood -= 12; state.reg += 9;
  clampAll(state);
  tl(state, 'historic', '星際之門推進至兆元級', '四個大陸、十一座園區　算力 +' + add);
  await eventScreen(state, {
    kicker: '歷史級事件 · 星際之門第二期',
    gold: true,
    title: '一兆美元',
    body: [
      '這個數字大到沒有人能直覺理解。它超過絕大多數國家的年度總產出。',
      '十一座園區同時動工，其中三座有自己的港口，兩座有自己的核子反應爐執照申請。',
      '',
      '經濟學家開始用「戰後重建」來比喻它。歷史學家說找不到合適的比喻。',
      '',
      '在其中一座園區的落成典禮上，有人問你：這是為了什麼？',
      '你本來準備了一段關於人類潛能的講稿。但你看著那片延伸到地平線的機櫃，',
      '最後只說了一句：',
      '',
      '「為了讓我們只需要做對一次。」',
    ],
    fx: ['算力 +' + add + '（另有約 +33 會在未來十一季陸續上線）、資金 +' + usd(grant2) +
         '、' + measuredLedger(state, ['board'], beforePhase2),
         measuredLedger(state, ['trust', 'mood', 'reg', 'debt'], beforePhase2)],
    ref: 'Stargate 的公開規劃即以四年 5,000 億美元為目標；業界對兆元級 AI 基礎建設的討論可參考各大雲端業者 2025 年後的資本支出指引，以及 IEA 對資料中心電力需求的推估。',
    color: C.gold,
  });
}
