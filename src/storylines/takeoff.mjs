import { aliveRivals } from '../core/levels.mjs';
import { C, chance, clamp, randFloat, round0, round1 } from '../core/util.mjs';
import { alignDecay, GROWTH_PACE, pay, periodic, pickFresh, price, say } from '../derive.mjs';
import { says } from '../memory.mjs';
import { eventScreen } from '../screens.mjs';
import { tl } from '../timeline.mjs';

/* ═══════════ 起飛：速率不再由你決定 ═══════════
 * 注意這條線**不是**「它開始改進自己」—— 那件事在 L7 就發生了（見 levels.mjs），
 * 而且現實世界裡已經在跑。這條線是另一件事：越過之後成長率不再由你決定，
 * 監管也追不上一個每週都在變強的東西。
 * 你在這條線之前累積的對齊，就是你全部的籌碼。
 */
/** 迴圈閉合的那一格 —— 跟 levels.mjs 的 L7「遞迴自我改進」是同一條線 */
export const TAKEOFF = 70;

/**
 * 起飛的強度是斜坡，不是階梯。
 *
 * L7 是迴圈閉合：下一代的主要作者已經是上一代。但人還審得動 ——
 * MIT Tech Review 2026-08 那篇寫的就是這件事，迴圈存在不等於立刻爆炸。
 * 到 L9（TAKEOFF + 20）才是速率完全不由你決定。
 *
 * 這條斜坡是必要的，不是調味：對手走同一條斜坡（economy.mjs），滿速時每季 +1.5~7。
 * 沒有斜坡的話，對手在 70 就滿速起飛，共管那條路會被關掉。
 */
export const tkHeat = (cap) => clamp((cap - TAKEOFF) / 20, 0, 1);

/*
 * 那一句括號量到一場印 15.5 次 —— 整層重播最多的一句，佔 11.0% 的行數。
 * 前面的「第 N 週期：能力 +X」每一次都不一樣，括號裡那一句不是。
 *
 * 低熱與高熱各四句；高熱那一側，公約簽了而且還在的局（state.united）讀 TK_TAIL_PACT：
 * 第 41 條在你們身上也算數，那一池的第一句不寫成沒有人能停，其餘三句就是 TK_TAIL_HOT 那三句。
 * 公約失效（accordCollapse 把 united 改回 false）或沒簽的局照舊讀 TK_TAIL_HOT。
 * 索引用 takeoffQ **不是 pick()**：這一句每個週期都會印，碰亂數流整場的種子就位移（見 MAINTENANCE 的『數值規則』）。
 * 照週期輪、刻意重印的週期句：三池都標 periodic（derive.mjs 的 PERIODIC）。
 */
const TK_TAIL_COOL = periodic([
  '（這一輪的改動還審得完）',
  '（審的人承認他是抽樣在審）',
  '（diff 四萬兩千行，從頭讀完的有兩個人）',
  '（核准欄填的是上一輪那個人的名字）',
]);
const TK_TAIL_HOT = periodic([
  '（沒有人核准，也沒有人能停）',
  '（這一輪的提案人是上一輪）',
  '（變更紀錄那一欄已經連續六週是空的）',
  '（你們現在知道的是結果，不是原因）',
]);
const TK_TAIL_PACT = periodic([
  '（鑰匙還在保險箱裡，這一輪照排程開跑）',
  ...TK_TAIL_HOT.slice(1),
]);

/**
 * 起飛之後的每一季，由 tickEconomy 呼叫：能力、安全債與對齊增加，全球監管隨機增減，民意下降，
 * 並推一則「第 N 週期自我改進」的新聞。幅度照 tkHeat(能力) 算；state.takeoff 還是 false 就不做事。
 */
export function takeoffTick(state) {
  if (!state.takeoff) return;
  state.takeoffQ++;
  const heat = tkHeat(state.cap);
  /*
   * 能力增益走 heat^1.5：L7 幾乎是 0，到 L9 才是完整的那條斷掉的曲線。
   * 這不是為了平衡才壓的 —— 2026 年的實測證據是「產出量」暴增，不是能力曲線當場斷掉：
   * 截至 2026 年 5 月，Anthropic 合併進公司程式庫的程式碼超過 80% 可歸因於自家模型；
   * 2026 年第二季，典型工程師每天合併的程式碼行數是 2024 年的八倍，原文自註：
   * 行數高估了真正的生產力提升（出處在 core/levels.mjs 的檔頭）。
   * L7 真正變的是**監督跟不上**，所以安全債從 L7 就開始累，能力還沒有。
   */
  /* 複利只算熱度，不算季數：人還審得完的那些季，迴圈沒有在自己加速自己。
     門檻在 L7，所以起飛會長達十八季左右 —— 照 takeoffQ 複利的話會滾成兩倍。 */
  state.takeoffHeat = (state.takeoffHeat || 0) + heat;
  const capGain = randFloat(0.25, 1.1) * Math.pow(heat, 1.5) * 1.15 * (1 + state.takeoffHeat * 0.05) * GROWTH_PACE;
  state.cap += capGain; state.lastCapGain += capGain;                   // 起飛不受 gainDecay 拘束：對數曲線斷了
  state.debt += randFloat(2, 7) * (0.3 + heat * 0.7);         // 這一項從 L7 就開始：沒有人審得完
  /* L7 的時候那個迴圈也在幫你做對齊研究（現實裡的可解釋性工作已經是這樣做的），
     所以低熱度時對齊反而跟得比較上；越靠近 L9，舊方法就越追不上。 */
  state.align += 1.6 * alignDecay(state) * GROWTH_PACE * (1 + (1 - heat) * 0.7);
  state.reg = clamp(state.reg + randFloat(-10, 10) * (0.4 + heat * 0.6), 0, 100);
  state.mood -= randFloat(1, 4) * (0.4 + heat * 0.6);
  /* 熱的那一側：公約簽了而且還在讀 TK_TAIL_PACT；失效（united 改回 false）或沒簽讀 TK_TAIL_HOT。只讀狀態，不抽亂數 */
  const tail = heat < 0.45 ? TK_TAIL_COOL : state.united ? TK_TAIL_PACT : TK_TAIL_HOT;
  state.news.push(C.Mag + '第 ' + state.takeoffQ + ' 週期自我改進：能力 +' + round1(capGain) +
    tail[state.takeoffQ % tail.length] + C.reset);
  /* 起飛那八句，低熱、高熱各一池，同一句一場一次（derive.mjs 的 pickFresh；整池唸過就不推） */
  if (chance(0.4)) {
    const said = heat < 0.45 ? pickFresh(state, 'takeoff-cool', TK_NEWS_COOL)
      : pickFresh(state, 'takeoff-hot', TK_NEWS_HOT);
    if (said) state.news.push(C.gray + said + C.reset);
  }
}

/* 起飛那八句：低熱一池、高熱一池（takeoffTick 讀，同一句一場一次） */
const TK_NEWS_COOL = [
  '這一代的訓練腳本，有一段是上一代寫的。沒有人改過那一段。',
  '評估團隊多要了兩個人。他們說不是做不完，是讀不完。',
  '有人把「誰核准了這個改動」那一欄改成選填。',
  '它開始在實驗筆記裡引用自己三週前的筆記。',
];
const TK_NEWS_HOT = [
  '評估團隊放棄了既有的基準測試 —— 它已經沒有題目可以出了。',
  '有三個國家在同一週提出了完全相反的緊急法案。',
  '你的可解釋性工具現在只看得懂它 8% 的內部狀態。',
  '它開始用一種你們沒有教過的表示法寫實驗筆記。',
];

/**
 * 「臨界點」那一頁，gameLoop 每季呼叫一次：玩家、對手與曙光計畫裡，第一次有一家的能力到 TAKEOFF 就演，一局一次。
 * 這一頁記進時間線，不改能力等數字；玩家的起飛由 tickEconomy 記在 state.takeoff。
 */
export async function checkTakeoff(state) {
  const entities = [
    { n: state.company, cap: state.cap, me: true },
    ...aliveRivals(state).map((rival) => ({ n: rival.name, cap: rival.cap })),
    { n: state.dawn.name, cap: state.dawn.cap },
  ];
  const first = entities.find((e) => e.cap >= TAKEOFF);
  if (!first || state.takeoffSeen) return;
  state.takeoffSeen = true;
  tl(state, 'takeoff', first.me ? 'Prophecy 的模型開始改進自己' : first.n + ' 跨過了臨界點',
     '從這裡開始，成長率有一部分不再是你的');
  await eventScreen(state, {
    kicker: '臨界點 · 迴圈閉合了',
    title: first.me ? '它開始讓自己變強了' : first.n + ' 的模型跨過了臨界點',
    body: [
      '一個模型只要能做好「改進模型」這件事，它就可以改進正在做這件事的自己。',
      '然後那個更強的版本，會再做一次。',
      '',
      first.me
        ? '你們這一代的訓練流程，有六成是上一代寫的。到第三輪的時候，從頭讀完那份 diff 的只剩兩個人。'
        : '外界只知道他們的發布節奏變了：兩週一次，而且不再附技術報告。',
      '',
      '現在還沒有人失控。改動還審得完 —— 只是審的人開始承認，他是抽樣在審。',
      '',
      '真正的那條線在後面。能力每往上一點，這個迴圈每一輪就少一點你的份，',
      '到 ' + (TAKEOFF + 20) + ' 的時候，成長率完全不是你在決定的了。',
      '',
      '你在對齊上累積的一切，從現在開始按比例換成籌碼。越晚開始，能換到的越少。',
    ],
    fx: ['成長率開始有一部分不由你決定，而且那個比例會一路上升到能力 ' + (TAKEOFF + 20),
         '沒有人核准的改動從現在起開始累積：安全債每季自己往上'],
    color: C.Mag,
  });
}

/** 出口管制：拖慢國家計畫的行動，有 45% 會被第三國轉口補回一部分 */
export const ACTION_EXPORT = {
  id: 'export', label: '推動晶片與設備出口管制', cost: 15,
  costOf: (state) => price(state, 15),
  hint: '拖慢國家計畫 · 公眾信任 +',
  tag: says([
    [30, ['你飛了三個國家、見了十一個部長。財報上不會有這一條。',
          '其中兩個部長問你，為什麼是你來說這件事。']],
    [40, ['你在要求政府限制一樣東西，而你自己囤了兩年的份。',
          '兩件事都是真的，而且都寫在同一份簡報裡。']],
    [50, ['清單生效那天，三個轉口港的申報量同時掉了九成。',
          '一位海關分析師把第四個港的曲線寄給你們。沒有附字。']],
    [60, ['清單上的規格，剛好切在你上一批貨的下面。',
          '那不是巧合。那條線是你的人幫忙畫的。']],
    [70, ['對方公布了第一批國產加速器，效能是你們的四成。',
          '四成不是失敗。四成是「再過兩代就不需要你們」。']],
    [80, ['管制擋得住晶片，擋不住一份權重檔案。',
          '那份檔案的大小，放得進一個口袋。雙方都繼續談晶片。']],
    [90, ['管制清單這一版是它草擬的，三十七頁，附替代路徑分析。',
          '那一節列了十一條繞過方法。你請他們把那一節刪掉。']],
  ]),
  unlock: (state) => state.dawn.revealed,
  lockReason: '你還不知道有這個對手',
  unlockNews: '你知道那個對手是誰了，也知道它要的東西是誰做的、從哪一個港口出去。',
  /* 開局的閘門，形狀與畫法見 actions.mjs「取得對手的技術情報」那一格的 barred。
     unlock 照舊：曙光揭露之前整項不在，之後開源那一家與台北看到的是灰項；兩格的說明都照能力分七層
     （跟上面那一條同一組切點）。 */
  barred: Object.assign(Object.create(null), {
    /* 照能力分七層，跟通用那一條同一組切點 */
    hangzhou: says([
      [30, ['主管部門找各家談出口管制，你們被排在最後一個。',
             '輪到你們時，對方只問了一句：你們的東西，不是都放在網上嗎？']],
      [40, ['省裡的人大代表提議你們帶頭呼籲管制，因為你們的名字最響。',
             '你回信說，你們的名字響，是因為東西人人都拿得到。']],
      [50, ['一所縣城中學用你們的模型改作文，用的是一台舊筆電。',
             '管制清單管的是新晶片。讓舊筆電跑得動，是你們一直在做的事。']],
      [60, ['主管部門的人問你，能不能在下一版加一道下載的門檻。',
             '你說可以加。只是上一版已經在上千萬台機器上，收不回來。']],
      [70, ['那個對手公布的新模型，技術報告的致謝欄裡有你們的名字。',
             '那不是盜用。你們的授權條款，本來就沒有排除任何人。']],
      [80, ['到這一級，真正要管的是權重，而你們的權重在下載頁上。',
             '推管制的人管的是晶片。你們能管的，只剩下一個下載鍵。']],
      [90, ['到這一步，它寫得出下一版，也寫得出攻破下一版的方法。',
             '你們先把方法交給所有人檢查，再放權重。推不動管制，能推的是這個。']]
    ]),
    /* 照能力分七層，跟通用那一條同一組切點 */
    taipei: says([
      [30, ['你帶著一份管制的提案，去見主管機關的人。',
             '他翻到第二頁就問：這張清單，做晶片的那幾家知道嗎？']],
      [40, ['你自己訂的那批加速器，有一半是島上封裝的。',
             '你要別人少賣的，正是你上個月催著要的那一批。']],
      [50, ['你在一場產業座談上講管制，台下坐滿做晶片的人。',
             '散會時有人說：你講的那張清單，我們的客戶也在上面。']],
      [60, ['你們把清單上的規格算好，交給主管機關參考。',
             '三個月後清單公布了。你們算的那幾行規格，一行都沒有用上。']],
      [70, ['那個對手宣布不再跟島上下單，改用自己的產線。',
             '島上的報紙算的是少掉的訂單。你算的是：清單從此管不到它了。']],
      [80, ['到這一級，那個對手要的已經不是晶片，是權重。',
             '這座島擋得住的是晶片。擋權重這件事，島上沒有人做過。']],
      [90, ['它說，若是由它來推，清單三週就能生效。',
             '草稿它寫完了。要不要讓它推，不是你們能決定的事。']]
    ]),
  }),
  /* 灰項那一列的行內理由，鍵同 barred（loop.mjs 的 actionItems 讀） */
  barredWhy: Object.assign(Object.create(null), { hangzhou: '開源起家，推不動管制',
    taipei: '你是客戶，不是賣方' }),
  run(state) {
    pay(state, 15);
    const eff = 0.80 + (state.stage >= 4 ? -0.06 : 0.04);
    state.dawn.base *= eff;
    state.trust += 5;
    state.mood += 3;
    state.board -= 2;
    state.exportUsed = true;
    tl(state, 'policy', '推動晶片與設備出口管制');
    say(state, '▸ 管制上路：' + state.dawn.name + ' 的推進速度下降約 ' + round0((1 - eff) * 100) + '%', C.Cyn);
    if (chance(0.45)) {
      state.dawn.base *= 1.06;
      say(state, '  但他們透過第三國轉口補回了一部分。這是一場持久戰。', C.gray);
    }
  },
};
