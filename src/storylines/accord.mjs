import { pushAgg } from '../core/agg.mjs';
import { aliveRivals, levelOf, worldCap } from '../core/levels.mjs';
import { accordPhase } from '../core/tables.mjs';
import { SAME } from '../core/tables.mjs';
import { goldBox, paged, select } from '../core/term.mjs';
import { bodyRows, C, chance, clamp, maxBy, pick, randFloat, randInt } from '../core/util.mjs';
import { refRows, round0, round1, termRows, usd } from '../core/util.mjs';
import { statusStrip } from '../dashboard.mjs';
import { alignDecay, clampAll, credibility, dawnRisk, dawnWatched, gapOf, pay, price, say } from '../derive.mjs';
import { debtDropText, debtQuietTail, repriceTxt, smallSpendInflation, trainPrice } from '../derive.mjs';
import { periodic, pickFresh } from '../derive.mjs';
import { BOUNDS } from '../derive.mjs';
import { choiceEvent, effect, measuredLedger, weighted } from '../events.mjs';
import { saysOn } from '../memory.mjs';
import { fact } from '../refs.mjs';
import { eventScreen } from '../screens.mjs';
import { tl } from '../timeline.mjs';

/* ═══════════ 大協議：唯一一條讓所有人都活下來的路 ═══════════
 * 互不信任的兩個陣營，就「負責任、誠實、有用」的 AI 達成一致的框架。
 * 條件很苛刻：你要夠強（強到不能被忽視）、夠乾淨（乾淨到值得被相信），
 * 而且雙方誰都沒有把握能輾過對方（差距太大，強的那一方就沒有理由坐下來）。
 */

/* 推動共管停滯、跟曙光計畫差距太大而玩家領先的那一季印這一句，批准程序那一階除外；落後的那一季印「差距太大了」那一句。分兩支是設計定的 */
const STALL_LEAD = '你們領先太多了。曙光計畫的人只問了一句：這份文件綁住的是誰？';

/**
 * 推動共管停滯那一季，情境句下面那一句：成功率的四項（run 裡的 terms）各自除以它的上限 top，
 * 最小的那一項印它那一格，並列取前面的；照算式挑、不抽亂數。上限是那一項在定義域頂端的值：
 * 公信力 100 → 0.5、跟曙光計畫的接近程度 1 → 0.36、全球監管 100 → 100 / 450、公司地位第 6 階 → 0.132。
 * 一格的 lines 有兩句以上的照那一格印過幾次輪（stallLine）：自動玩家三段量過一次，停滯的季約九成印監管那一格，所以它寫了兩版
 */
export const STALL_WHY = [
  { key: 'cred', top: 100 / 200, lines: [
    '對方把你的話拿去找第二個來源核對。',
  ] },
  { key: 'parity', top: 0.36, lines: [
    '勢均力敵的時候，兩邊才會一起怕。你們跟曙光計畫之間，還沒有到那一步。',
  ] },
  { key: 'reg', top: 100 / 450, lines: [
    '監管還不夠緊的時候，先簽字的那一方，看起來像在自找麻煩。',
    '全球監管沒有跟上，這份協議簽下去，也只能靠各家自己守。',
  ] },
  { key: 'stage', top: 6 * 0.022, lines: [
    '管你們這一案的，是對方一位副手的副手。',
  ] },
];

/* terms 是成功率的四項（順序同 STALL_WHY）；回傳離上限最遠的那一格 */
function stallWhy(terms) {
  let at = 0;
  for (let i = 1; i < STALL_WHY.length; i++) {
    if (terms[i] / STALL_WHY[i].top < terms[at] / STALL_WHY[at].top) at = i;
  }
  return STALL_WHY[at];
}

/* 那一格這一次印哪一句：照那一格印過幾次輪（state.stallSaid，鍵是格的 key；真的印出才加一，模擬不讀它） */
function stallLine(state, why) {
  const said = state.stallSaid || (state.stallSaid = Object.create(null));
  const times = said[why.key] || 0;
  said[why.key] = times + 1;
  return why.lines[times % why.lines.length];
}

/*
 * 協議那一項說明梯第一層的第二行：推過協議的局（state.acts.accord，同 memory.mjs 的 actCount）照梯子那一句，
 * 還沒推過的局換成 first（第一次看到那一層，不寫談了幾個月）。包過的函式照樣掛 axis、tiers。只讀 state、不抽亂數。
 * ACTION_ACCORD 在模組頂層呼叫它，所以是 function 宣告，而且建的時候不讀模組層的 const（這一檔在循環 import 裡）。
 */
function firstSeat(ladder, first) {
  const fn = (state) => {
    const rows = ladder(state);
    if (state.acts && state.acts.accord) return rows;
    return rows.map((row, at) => (at === 1 && row === ladder({})[1] ? first : row));
  };
  fn.axis = ladder.axis;
  fn.tiers = ladder.tiers;
  return fn;
}

/**
 * 行動選單上的「推動全球共管協議」：推一次，成功時 state.accord 加 6～11，推到 100 就呼叫 accordAsk。
 * ACTIONS 的最後一項，由 registry.mjs 接上去。
 */
export const ACTION_ACCORD = {
  id: 'accord', label: '推動全球共管協議', cost: 18,
  costOf: (state) => price(state, 18),
  hint: '唯一能讓所有人一起贏的路',
  /*
  * 這條梯子掛的是 state.accord，不是 state.cap —— 八層的門檻對著四個階段的邊界
  * （後渠道 0 / 框架草案 25 / 查核附件 50 / 批准程序 75），每一段再切一半。
  * 一場遊戲平均推三十幾季、進度條爬滿一百點，所以八層大約每四季換一次。
  */
  tag: firstSeat(saysOn('accord', [
    [0 , ['把四家公司、兩個陣營、還有那個沒人承認的計畫，放進一份文件。',
          '光是讓他們同意坐同一張桌子，就花了七個月。']],
    [14, ['後渠道接觸。對方派來的人沒有頭銜。',
          '沒有頭銜的意思是：這場會談隨時可以當作沒發生過。']],
    [25, ['爭點卡在一個詞：什麼叫「重大能力提升」。',
          '兩邊各自的定義，都剛好把自己下一輪排除在外。']],
    [38, ['談的不再是「要不要管」，是「誰的手放在那個按鈕上」。',
          '四份草案都寫了那隻手該是誰的。四份寫的都是自己。']],
    [50, ['核查條款寫進去了：對方的機房，你們的人可以進去。',
          '簽字那天沒有人問一件事 —— 進去之後要看什麼。']],
    [62, ['封條的規格談完了，剩下誰去裝、誰保管鑰匙、誰讀那串數字。',
          '三個問題，三個國家都說應該是自己。第一個問題談了九週。']],
    [75, ['所有人都同意要管。沒有人說得出要管的東西現在在哪。',
          '它跑在六個國家的機房裡，而那六國都在這張桌子上。']],
    [88, ['你在替一個比在座所有人都聰明的東西，談一份合約。',
          '它沒有簽名。它甚至沒有被邀請。']],
  ]), '光是讓他們同意坐同一張桌子，就要花上好幾個月。'),
  unlock: (state) => state.dawn.revealed && credibility(state) >= 38 && state.accord < 100 && !state.accordRefused
    && levelOf(state.cap) >= 4,
  lockReason: '時機未到：需要先知道對手是誰，並累積足夠的公信力，而且你自己要夠強',
  unlockNews: '你的話開始有人聽了。要讓所有人坐同一張桌子，你得先是那個他們願意聽的人。',
  async run(state) {
    pay(state, 18);
    const cred = credibility(state);
    const parity = 1 - clamp(Math.abs(state.cap - state.dawn.cap) / 55, 0, 1); // 勢均力敵才談得起來
    /* 成功率的四項，順序同 STALL_WHY：公信力、跟曙光計畫的接近程度、全球監管、公司地位（停滯那一句讀同一份） */
    const terms = [cred / 200, parity * 0.36, state.reg / 450, state.stage * 0.022];
    const odds = clamp(0.10 + terms[0] + terms[1] + terms[2] + terms[3], 0.05, 0.72);
    const ph = accordPhase(state.accord);
    state.trust += 3;
    // 一開始這在董事會眼裡是執行長的個人愛好；到了批准程序，
    // 連最反對的那位董事都看得出來它會成真，於是罵得比較小聲。
    state.board -= state.accord >= 72 ? 2 : state.accord >= 45 ? 4 : 5;
    /* 兩句括號裡的數是這一次推完那一刻的進度（推到、停在）；同一季稍後協議自己往前走或倒退（accordTick），
       結算頁的業界動態另有一行寫那一筆 */
    if (chance(odds)) {
      const accordGain = randInt(6, 11);
      state.accord = clamp(state.accord + accordGain, 0, 100);
      tl(state, 'accord', '全球共管協議：' + ph.n + '有進展', '進度 ' + round0(state.accord) + ' / 100');
      say(state, '▸ ' + ph.n + '有進展：共管協議 +' + accordGain + '（推到 ' + round0(state.accord) + ' / 100 · ' +
             accordPhase(state.accord).n + '）', C.Grn);
      say(state, '  ' + phaseLine(state, ph, pickFresh(state, 'accordWin' + ph.at, ph.win, { cycle: true })), C.gray);
      if (state.accord >= 100 && !state.united) await accordAsk(state);
    } else {
      // 印 nudgeAccord 實際推了多少：它頂在 96，96 以上一分不加、93～95 只加到 96
      const from = state.accord || 0;
      nudgeAccord(state, 3);
      const moved = round0(state.accord - from);
      say(state, '▸ ' + ph.n + '停滯：共管協議' + (moved > 0 ? ' +' + moved : '沒有前進') +
             '（停在 ' + round0(state.accord) + ' / 100）', C.Yel);
      /* 批准程序那一階（75 以上）領先太多的停滯不印 STALL_LEAD（對方的議會可能上一季才通過）：印那一階 fail 池
         照季數輪的那一句（pickFresh 的 at，不抽亂數；念過的往後找）。其餘的 fail 照舊抽一句，用過不再抽 */
      const lead = parity < 0.45 && state.cap > state.dawn.cap;
      const fails = 'accordFail' + ph.at;
      const stall = lead && ph.n === '批准程序'
        ? pickFresh(state, fails, ph.fail, { at: state.turn, cycle: true }) : null;
      say(state, '  ' + (stall ? phaseLine(state, ph, stall) : lead ? STALL_LEAD
        : parity < 0.45 ? '差距太大了。領先的一方沒有理由坐下來談。'
        : phaseLine(state, ph, pickFresh(state, fails, ph.fail, { cycle: true }))), C.gray);
      /* 情境句下面一行：這一次四項裡離上限最遠的那一樣（stallWhy 照算式挑、stallLine 照印過幾次輪；不抽亂數） */
      say(state, '  ' + stallLine(state, stallWhy(terms)), C.gray);
    }
  },
};

/**
 * 共管那一條跟玩家在哪裡有關的字，鍵是 state.origin（沒有原型）：查得到的開局讀這裡那一句，查不到讀原字
 * （原字留在原位；ACCORD_PHASES 那幾池的字留在 core/tables.mjs）。hangzhou 是開源那一格那一版、taipei 是台北那一版；
 * taipei 的短鍵是 hangzhou 的全部（pactQuote、pactPoll、stageTour、defenseFrom、defenseClerk、weightsBoard、ratifyGhost
 * 讀通用版，寫 SAME），另有只有台北寫了的 stageFlags（框架草案那一場戲那一句，accordStageBody 換）。
 * 選項的說明換字不在這裡，在那一項的 tagBy。
 *   theirAsk         talkTheirAsk 縮排引文第二行（他們的部門怎麼回他）
 *   pactAuthor       pactDomestic 內文第 2 個元素（智庫報告的作者是誰）
 *   pactHearing      pactDomestic 內文（誰要求舉行聽證會）
 *   pactRotation     pactDomestic 內文最後一句（公約撐不過什麼）
 *   pactQuote        pactDomestic 縮排引文那四行（那位作者的論證；四個元素的陣列）
 *   pactPoll         pactDomestic 內文（支持公約的聲音往下掉的那一句）
 *   ratifyWin        批准程序談成那一池的第 1 句（phaseLine）
 *   ratifyFail       批准程序談砸那一池的第 2 句（phaseLine）
 *   backchannelMemo  後渠道接觸談砸那一池的第 2 句（phaseLine）
 *   leakRetreat      talkLeak 內文（誰改口說要「再研究」）
 *   setbackTeam      共管倒退的季末新聞那一池的第 1 句（setbackLine）
 *   stageFlags       框架草案那一場戲內文第 2 個元素（桌上為什麼什麼都沒有；只有台北）
 *   stageCritic      批准程序那一場戲，戰略學者的論點：角色台詞，旁白改中性不碰台詞，所以通用版不動；開源那一格與台北各換一版，說的人同一位
 *   stageTour        批准程序那一場戲內文第 8 個元素（那三個月你跑了哪些場合）
 *   defenseFrom      talkDefense 內文第 3 個元素（那段文字從哪裡、怎麼送來）
 *   defenseClerk     talkDefense 內文第 6 個元素（承辦的人怎麼解釋）
 *   weightsBoard     talkWeights 內文第 7 個元素（董事會的立場）
 *   ratifyGhost      批准程序談砸那一池的第 4 句（phaseLine）
 */
export const ACCORD_ORIGIN_WORDS = Object.assign(Object.create(null), {
  hangzhou: {
    theirAsk: '　　　他們的回答都是：那是閉源那幾家在嚇唬人。',
    pactAuthor: '作者不是瘋子，是一位退休的軍控官員，而且她的論證比你預期的紮實：',
    pactHearing: '三天之內，說明會的通知就到了，上面只寫了一項要求：請能回答問題的人親自來。',
    pactRotation: '你的安全主管說：那份公約如果只有政府在扛，它撐不過下一次換屆。',
    pactQuote: [
      '　　「公約查得到每一座申報過的機房，查不到已經放出去的權重。',
      '　　　放出去的那幾版，不簽約的人照樣下載得到；',
      '　　　所以真正被管住的，只有還肯讓視察員進門的那幾家。',
      '　　　簽了字的那一方受檢，沒簽的那一方拿著同一份權重。」',
    ],
    pactPoll: '那篇報告的轉載底下，點讚最多的十條留言，沒有一條替公約說話。',
    ratifyWin: '他們的議會以四十三票對十一票通過了授權案。你們的還在走程序。',
    ratifyFail: '說明會上，一位資深的人大代表問：這份附件，誰能講給我聽？沒有人站起來。',
    backchannelMemo: '你們的主管部門在會前一天發了一份備忘錄，內容是不要去。',
    leakRetreat: '四十八小時之內，原本排在六週後的表決，被改成了「再研究」。',
    setbackTeam: '一次換屆，換掉了整個談判團隊，新來的人要從第一頁開始讀。',
    stageCritic: '　　「你要求我們相信，他們申報的，就是他們機房裡在跑的。」',
    stageTour: '你在三個月裡見了十一個部門的人、開了二十幾場說明會、',
    defenseFrom: '一份蓋了章的文件轉到你們手上，附著一段文字，要求原封不動寫進協議：',
    defenseClerk: '承辦的人說得很平和：這是慣例，不是不信任你們。',
    weightsBoard: '你的董事會的立場只有一句話：放出去的是大家的，還沒放的，還是這家公司的。',
    ratifyGhost: '《全面禁止核試驗條約》的幽靈一直跟在批准案後面：簽了，然後沒批准。',
  },
  taipei: {
    theirAsk: '　　　他們的回答都是：那是前沿實驗室的宣傳詞。',
    pactAuthor: '作者不是瘋子，是一位前國安高層，而且她的論證比你預期的紮實：',
    pactHearing: '三天之內，兩位立委要求舉行公聽會，其中一位是公約當初的支持者。',
    pactRotation: '你的安全主管說：那份公約如果只有政府在扛，它撐不過下一次大選。',
    pactQuote: SAME,
    pactPoll: SAME,
    ratifyWin: '他們的議會以四十三票對十一票通過了授權案。你們的還卡在委員會。',
    ratifyFail: '一位資深立委說：我不投票給一份我讀不懂的技術附件。他是對的。',
    backchannelMemo: '會前一天，一位不具名的官員打電話給你，請你「再考慮一下」。',
    leakRetreat: '四十八小時之內，三位原本表態支持的立委改口說要「再研究」。',
    setbackTeam: '一次內閣改組換掉了整個談判團隊，新來的人要從第一頁開始讀。',
    stageFlags: '雙方說好不發新聞稿、不拍照，所以那張桌子上什麼都沒有。',
    stageCritic: '　　「你要求我們相信，別人會跟我們一樣守規矩。」',
    stageTour: SAME,
    defenseFrom: SAME,
    defenseClerk: SAME,
    weightsBoard: SAME,
    ratifyGhost: SAME,
  },
});

/* ACCORD_ORIGIN_WORDS 裡這一格 key 那一句；查不到回 undefined，呼叫端接原字。只讀 state.origin。 */
const accordWord = (state, key) => (ACCORD_ORIGIN_WORDS[state.origin] || {})[key];

/**
 * 推動共管那一季抽到的那一句（ACCORD_PHASES 的 win／fail，pick 之後），照開局換字：批准程序那一階
 * 談成那一池的第 1 句換成 ratifyWin、談砸那一池的第 2 句換成 ratifyFail、第 4 句換成 ratifyGhost；後渠道接觸那一階談砸那一池的
 * 第 2 句換成 backchannelMemo（表裡查不到就回原字），其餘原樣回傳。
 * 只讀 state.origin、不抽亂數：抽的次數與抽到的那一句都跟換字之前相同。
 */
export function phaseLine(state, ph, line) {
  const words = ACCORD_ORIGIN_WORDS[state.origin];
  if (!words) return line;
  if (ph.n === '後渠道接觸') return line === ph.fail[1] ? words.backchannelMemo || line : line;
  if (ph.n !== '批准程序') return line;
  if (line === ph.win[0]) return words.ratifyWin || line;
  if (line === ph.fail[3]) return words.ratifyGhost || line;
  return line === ph.fail[1] ? words.ratifyFail || line : line;
}

/**
 * 簽了全球共管公約的那個結局：標題、顏色與本文，registry.mjs 放進 ENDINGS.UNITED。
 * 到 2045 年還沒有任何一方抵達 AGI 時，showEnding 改印 waitBody（在這個物件底下另外加進去的那一版本文）。
 */
export const ENDING_UNITED = {
  title: '二級文明',
  color: C.Grn,
  body: [
    '最後的那幾年，人類做了一件在歷史上幾乎沒有前例的事：',
    '兩個互不信任、互相認為對方是威脅的陣營，就同一件事達成了一致 ——',
    '如果這個東西要被造出來，它必須是負責任的、誠實的、而且對所有人有用的。',
    '',
    '不是因為誰變高尚了。是因為雙方都算清楚了同一道題：',
    '先衝過去的那一方，不會成為贏家，只會成為第一個死掉的人。',
    '',
    '聯合訓練設施設在三個時區，任何一次運行都需要兩邊同時轉動鑰匙。',
    '評估方法互認，權重共管，緊急暫停機制的按鈕，兩邊都按得到。',
    '',
    '它醒來的時候，屬於所有人。',
    '',
    '接下來的四十年，是人類文明史上最不像歷史的一段時間。',
    '',
    '常溫超導與封閉式核融合把能源的邊際成本推到接近零；',
    '大氣碳捕集在第九年追平了排放，第十四年開始把數字往回推；',
    '海水淡化與垂直農業讓「缺水」和「饑荒」變成了歷史課本裡的詞；',
    '瘧疾、結核、阿茲海默、大部分的癌症，先後從死因統計表上消失。',
    '',
    '然後人類抬起頭。',
    '',
    '第一批自我複製的軌道工廠在木星軌道展開；',
    '繞行恆星的聚光陣列一片一片合攏，把母星的能源預算提高了十三個數量級。',
    '在第三代星艦離開太陽系的那一天，卡爾達肖夫指數正式跨過了 2.0。',
    '',
    '二級文明。一個能支配自己恆星全部能量的物種。',
    '',
    '而它之所以會發生，不是因為有人跑得最快。',
    '是因為在那個所有人都可以選擇獨自衝過終點的時刻 ——',
    '有一個人，選擇了先停下來，把對手也叫到桌前。',
    '',
    '那個人是你。',
  ],
};
/*
 * 2045 年簽約中、沒有任何一方抵達 AGI（endings.mjs checkEnd 的 year >= 2045 那一支）讀的那一版本文：
 * body 中段「它醒來的時候」起那三個元素換成 UNITED_WAIT 五個（空字串是空行），前後照 body。
 * 選哪一版在 endings.mjs 的 showEnding（有人抵達讀 body）。
 */
const UNITED_WAIT = [
  '2045 年，這個東西還沒有被造出來。',
  '聯合設施的運行表排到了十年以後，每一格都要兩邊一起簽核。',
  '',
  '它醒來的那一天，兩邊的鑰匙都轉著，紀錄上沒有誰是第一個。',
  '從那一天算起的四十年，最常上新聞的是實驗室的完工日期。',
];
const UNITED_WOKE = ENDING_UNITED.body.indexOf('它醒來的時候，屬於所有人。');
ENDING_UNITED.waitBody = [...ENDING_UNITED.body.slice(0, UNITED_WOKE), ...UNITED_WAIT,
  ...ENDING_UNITED.body.slice(UNITED_WOKE + 3)];
/* ═══════════ 全球共管公約：談成之前，與談成之後 ═══════════
 * 這是遊戲裡唯一一條所有人都活下來的路，而它在現實中失敗過一次 ——
 * 1946 年的 Acheson-Lilienthal 報告提議把全世界的原子能交給一個國際機構共管，
 * 其後的 Baruch 計畫在聯合國被否決，然後是四十年的核競賽。
 *
 * 這裡是它成功的那個版本。而成功不是簽字那天結束，是從簽字那天才開始 ——
 * 《全面禁止核試驗條約》1996 年簽了，到今天還沒生效；
 * 《生物武器公約》1975 年生效，到今天沒有查核機制。
 * 所以這一段有兩個數字：簽成之前的「進度」，和簽成之後的「履約」。
 */

/* 通報用過之後，嚴重那一擲被自動停下的機率：履約度 0 是 0.42，每一點加 0.0068，過 85.3 就一定停得下（haltAuto 讀） */
const haltOdds = (state) => clamp(0.42 + (state.pact || 0) * 0.0068, 0.42, 1);
/* 轉了鑰匙或自動暫停，公約履約度扣多少：被停下的那一方，之後每一次都會說那次根本沒必要 */
const HALT_PACT = 7;
/* 轉了鑰匙而通報是誤判，公眾信任扣多少 */
const MISS_TRUST = 6;
/* 送通報的門檻：那一家（或在監測裡的曙光計畫）的風險到這裡 */
const HALT_RISK = 50;
/* 轉了曙光計畫的鑰匙、通報是真的，它的推進速度（base）乘多少 */
const DAWN_HALT = 0.88;
/* 演練查出的空窗沒有補（drillSeat 'gap'）、轉了而通報是真的：鑰匙轉晚了，能力回退乘多少 */
const LATE_DROP = 0.5;

/**
 * 第 41 條送不送通報（economy.mjs 的 tickRivals 在對手災難那一擲中了之後問）：簽約中、這一場還沒送過、
 * 這一季還沒排一家，而且嚴重到舊門檻（severe）或那一家的風險到 HALT_RISK。純讀、不抽亂數。
 * 曙光計畫在監測裡的那一擲走 watchDawn，跟四家共用這一場的那一次（haltAsked）。
 */
export function haltAlert(state, rival, severe) {
  return !!state.united && !state.haltAsked && !state.jointHalt && (severe || rival.risk >= HALT_RISK);
}

/** 自動暫停那一則業界動態，接在對手全名與一個半形空白後面（tickRivals 推、記進 rivalLast；--audit 量四家全名） */
export const HALT_AUTO_NEWS = '一次長時程運行被第 41 條的共同緊急暫停中止，三個月的訓練作廢。';

/**
 * 沒排通報的嚴重那一擲走這一支（通報用過之後，或這一季已排了別家；tickRivals 在簽約中才呼叫）：
 * 抽 haltOdds，沒中回 false、什麼都不動；
 * 中了抽能力回退 8~16 與監管 +3~7（照這個順序），haltRival 照通報是真的那一份套，回 true。
 * 不推 haltWho、不加 haltCount、不記時間線、不演頁：tickRivals 推一則新聞。
 */
export function haltAuto(state, rival) {
  if (!chance(haltOdds(state))) return false;
  const drop = randFloat(8, 16);
  const rg = randInt(3, 7);
  haltRival(state, rival, { drop, rg, real: true });
  return true;
}

/*
 * 停下那一家：能力扣 drop（最低 1）；real 才連安全投入 ×1.35、激進度 ×0.88、安全債 ×0.30、風險歸零。
 * 曙光計畫（state.dawn）沒有那幾格：real 才連推進速度（base）×DAWN_HALT。
 * 兩種都再：履約 -HALT_PACT、監管 +rg、民意 -3，公眾信任 real 是 +8、誤判是 -MISS_TRUST；最後 clampAll。不抽亂數。
 */
function haltRival(state, rival, { drop, rg, real }) {
  rival.cap = Math.max(1, rival.cap - drop);
  if (real && rival === state.dawn) rival.base *= DAWN_HALT;
  else if (real) { rival.care *= 1.35; rival.agg *= 0.88; rival.debt *= 0.30; rival.risk = 0; }
  state.pact = clamp(state.pact - HALT_PACT, ...BOUNDS.pact);
  state.reg = clamp(state.reg + rg, 0, 100);
  state.trust += real ? 8 : -MISS_TRUST;
  state.mood -= 3;
  clampAll(state);
}

/*
 * 動能：一旦到了某個程度，這件事就不再只靠你推。
 * 制度會長出自己的腳 —— 這是蒙特婁議定書發生過的事，
 * 也是《生物武器公約》沒有發生的事。
 */
const ACCORD_DRIFT = [
  '兩國的科學院在沒有任何政府背書的情況下，發了一份聯合聲明。',
  '六個中等國家自己組了一個「查核技術工作組」，不請自來，而且做得很好。',
  '一份原本被擋下的附件文字，在換掉一個名詞之後通過了。',
  '對方的一位副部長在非正式場合說：這件事遲早要做，早做比晚做便宜。',
  '聯合國大會通過了一份沒有拘束力、但寫得異常具體的決議。',
  '兩邊的評估團隊私下交換了一套基準測試，都堅稱那只是技術交流。',
  '保險業者開始拒保沒有第三方評估的前沿模型 —— 市場走在了政府前面。',
  '一場別人家的事故之後，反對得最兇的那個代表團忽然不講話了。',
  '一群退休的將領與外交官聯名投書：他們談了一輩子裁軍，這一份最值得談。',
];
/** 共管倒退那一季的季末新聞池（accordTick 抽一句；抽到之後照開局換字，見 setbackLine） */
export const ACCORD_SETBACK = [
  '一場選舉換掉了整個談判團隊，新來的人要從第一頁開始讀。',
  '有人把草案第 9 條洩漏給媒體，標題是「交出我們的技術」。',
  '對方要求把「稽核」改成「自願通報」，談判卡在一個詞上三個月。',
  '一家對手公司公開退出預備會議，說這是「把領先讓給獨裁者」。',
  '兩邊的軍方同時表示國防用途不在範圍內 —— 而那幾乎是全部。',
  '一則關於你們內部評估的報導，讓對方多了一個不簽的理由。',
  '一個沒有參加談判的國家宣布自己也要蓋前沿叢集：「不能被排除在外」。',
];

/**
 * accordTick 從 ACCORD_SETBACK 抽到的那一句，照開局換字：第 1 句換成 ACCORD_ORIGIN_WORDS 的 setbackTeam
 * （查不到回原字），其餘原樣回傳。只讀 state.origin、不抽亂數：抽的次數與抽到的那一句都跟換字之前相同。
 */
export function setbackLine(state, line) {
  return line === ACCORD_SETBACK[0] ? accordWord(state, 'setbackTeam') || line : line;
}

/**
 * 全球共管每季的變動，gameLoop 每季呼叫一次。簽約之前，進度 38 以上有機會自己往前走（最多到 96），
 * 14 以上有機會倒退，兩種都推一則新聞；簽約之後改跑 pactTick。拒簽過，或曙光計畫還沒揭露，就不做事。
 */
export function accordTick(state) {
  if (state.united) return pactTick(state);
  if (state.accordRefused) return;
  if (state.accord <= 0 || !state.dawn.revealed) return;   // 揭露之前下面動能、倒退兩段都不跑，這一點是設計定的
  /* 動能：協議自己往前走，但只走到 96 —— 推到 100、決定簽不簽的是你 */
  if (state.accord >= 38 && state.accord < 96) {
    const odds = 0.15 + (state.accord - 38) * 0.0045 + (state.dawn.revealed ? 0.05 : 0) + state.stage * 0.008;
    if (chance(odds)) {
      const accordGain = randInt(1, 3);
      state.accord = Math.min(96, state.accord + accordGain);
      const drift = pickFresh(state, 'accordDrift', ACCORD_DRIFT, { cycle: true });
      state.news.push(C.Grn + '共管協議 +' + accordGain + C.reset + '　' + drift);
    }
  }
  /* 也會倒退。你自己的紀錄越髒，倒退得越快 —— 你是對方拿來說服自己的理由。 */
  const bad = 0.06 + state.coverups * 0.030 + Math.max(0, gapOf(state) - 26) * 0.0028;
  if (state.accord >= 14 && chance(Math.min(0.22, bad))) {
    const accordLoss = randInt(2, 5);
    state.accord = clamp(state.accord - accordLoss, 0, 100);
    const setback = pickFresh(state, 'accordSetback', ACCORD_SETBACK, { cycle: true });
    state.news.push(C.yel + '共管協議 -' + accordLoss + C.reset + '　' + setbackLine(state, setback));
  }
}

/**
 * 共管三場戲那一場這一次畫的內文，照開局換字：框架草案那一場第 2 個元素換成 ACCORD_ORIGIN_WORDS 的 stageFlags、
 * 批准程序那一場第 8 個元素（那三個月跑了哪些場合）換成 stageTour、第 12 個元素（戰略學者那一句）換成 stageCritic，
 * 表裡查不到回原句（三場的 body 都是陣列）。
 * 只讀 state.origin、不抽亂數；accordStageEvent 與 origin-words.test.mjs 讀它。
 */
export function accordStageBody(state, st) {
  const at = STAGE_WORD_AT[st.at] || {};
  return st.body.map((line, i) => (at[i] && accordWord(state, at[i])) || line);
}
/* 共管三場戲換字的位置：場（at）→ { 內文第幾個元素（0 起算）: ACCORD_ORIGIN_WORDS 的短鍵 } */
const STAGE_WORD_AT = { 25: { 1: 'stageFlags' }, 75: { 7: 'stageTour', 11: 'stageCritic' } };

/** ── 談判途中的三場戲：25 / 50 / 75 各一次 ───────────────────── */
export const ACCORD_STAGES = [
  {
    at: 25, kicker: '全球共管 · 框架草案',
    title: '兩邊第一次承認同一份文字',
    body: [
      '會議地點是日內瓦一間沒有掛牌子的會議室，桌子是租的。',
      '雙方都拒絕讓對方的國旗出現在任何一張照片裡，所以那張桌子上什麼都沒有。',
      '',
      '談的不是限制，是定義。什麼叫「前沿系統」，什麼叫「能力申報」，',
      '什麼叫「不可接受的風險」—— 在這之前，這些詞在兩邊的文件裡',
      '指的是不一樣的東西，而那正是每一次談判失敗的地方。',
      '',
      '第四天下午，一位對方的資深工程師做了一件沒有人預期的事。',
      '他走到白板前面，畫了一條曲線，說：',
      '',
      '　　「這是我們的能力成長率。這是我們的對齊研究成長率。',
      '　　　我畫給你們看，不是因為我信任你們。',
      '　　　是因為我已經跟我自己的政府解釋過三次，他們聽不懂。」',
      '',
      '房間裡安靜了很久。然後你們這邊的人走上去，在旁邊畫了同一張圖。',
      '兩條曲線的形狀一模一樣。',
    ],
    ref: '帕格沃什科學與世界事務會議 (1957 起) 是冷戰中科學家跨陣營對話的原型，1995 年獲諾貝爾和平獎；其方法正是「先把技術事實談成共識，再讓政治跟上」。AI 領域的對應嘗試包括 2023 年布萊切利宣言與 2024 年美中日內瓦 AI 政府間對話。',
    fx: (state) => { const was = { trust: state.trust, mood: state.mood, reg: state.reg, talent: state.talent };
                     state.trust += 6; state.mood += 4; state.reg = clamp(state.reg + 3, 0, 100); state.talent += 3;
                     return [measuredLedger(state, Object.keys(was), was),
                         C.Grn + '框架草案階段：從這裡開始，談的是怎麼做，不是要不要做。' + C.reset]; },
  },
  {
    at: 50, kicker: '全球共管 · 查核附件',
    title: '不是靠信任，是靠雙方都查得到',
    body: [
      '框架談完了，剩下的那一半才是真正會殺死協議的部分：',
      '要怎麼證明對方沒有說謊。',
      '',
      '《生物武器公約》1975 年就生效了，半個多世紀以來沒有任何查核機制 ——',
      fact('bwc-2001', 'short'),
      '所有人都知道那份公約形同虛設，所有人也都簽了。',
      '',
      '你們不想要那樣的東西。所以這一輪談的全是很無聊的技術細節：',
      '算力申報的門檻、遠端監測封條的規格、無預警視察的提前通知時間、',
      '以及一個沒有人喜歡但兩邊都同意的詞 ——「挑戰性視察」。',
      '',
      '談到第七週，他們的首席談判代表把一疊紙推過來，說：',
      '',
      '　　「這是我們願意接受的視察範圍。我先給，因為總要有人先給。',
      '　　　如果你們拿這個去開記者會，我會被調職，然後這件事就結束了。」',
      '',
      '沒有人拿它去開記者會。三週之後，你們也給了一份。',
    ],
    ref: fact('bwc-2001', 'long') +
      '相對地《化學武器公約》(1997) 與國際原子能總署《附加議定書》(1997) 建立了現場與無預警視察機制，INF 條約 1988-2001 年在 Votkinsk 的常駐門戶監測則是冷戰中最徹底的相互查核。',
    fx: (state) => { const was = { trust: state.trust, reg: state.reg };
                     state.trust += 8; state.reg = clamp(state.reg + 4, 0, 100);
                     const debtWas = state.debt;
                     state.debt = Math.max(0, state.debt - 8);
                     state.align += 3 * alignDecay(state);
                     const debtPart = debtDropText(debtWas, state.debt, state);
                     return [measuredLedger(state, ['trust', 'reg'], was) + (debtPart ? '、' + debtPart : '')
                       + '、對齊提升',
                         C.Grn + '查核附件階段：協議開始有牙齒了。' + C.reset]; },
  },
  {
    at: 75, kicker: '全球共管 · 批准程序',
    title: '談成不算數，批准才算數',
    body: [
      '文本定稿那天，兩邊的代表團在走廊上握了手，沒有拍照。',
      '然後真正困難的部分開始了：把這份東西送回各自的國內。',
      '',
      '一九九六年，《全面禁止核試驗條約》開放簽署，後來一百八十多個國家簽了字。',
      '一九九九年，美國參議院以五十一票對四十八票否決了批准案。',
      '到今天，那份條約還沒有生效。',
      '',
      '你在三個月裡跑了十一個國家的議會、四場閉門聽證、',
      '以及一場你完全沒有準備好的電視辯論 —— 對方是一位你很尊敬的戰略學者，',
      '他的論點只有一個，也是那三個月裡你被問得最多的一個：',
      '',
      '　　「你要求我們相信一個從來沒有守過任何承諾的政權。」',
      '',
      '你的回答只有一句：',
      '',
      '　　「我不要求你相信他們。我要求你相信那些封條、那些視察員，',
      '　　　和那份我們花了 {N} 季才寫出來的查核附件。',
      '　　　條約不是建立在信任上的，條約是建立在查得到上面的。」',
      '',
      '那場辯論的民調你輸了四個百分點。但是三週之後，批准案送進了第一個議會。',
    ],
    ref: '《全面禁止核試驗條約》(CTBT) 1996 年開放簽署、美國參議院 1999 年否決批准，至今未生效，是「簽署 ≠ 生效」最著名的案例；SALT II 同樣簽署後未獲批准。雷根對蘇談判時反覆引用的俄國諺語「信任，但要查核」正是此處的核心。',
    fx: (state) => { const was = { trust: state.trust, mood: state.mood, reg: state.reg, board: state.board };
                     state.trust += 10; state.mood += 6; state.board -= 6; state.reg = clamp(state.reg + 2, 0, 100);
                     return [measuredLedger(state, Object.keys(was), was),
                         C.Grn + '批准程序階段：剩下的不是能不能談成，是還來不來得及。' + C.reset]; },
  },
];

/*
 * 批准程序進場頁那一句「花了 {N} 季」：{N} 是這一季減進查核附件那一階那一季（state.annexTurn，accordStageEvent 記），
 * 一季只演一階、最小 1，寫成中文數字（兩季、十一季、二十季），記號兩邊的空白跟著拿掉。其餘段落原樣回傳。只讀 state。
 * annexPage 把一頁的內文每一段過 annexText（accordStageEvent 畫那三場戲用）。
 */
const ANNEX_DIGITS = '〇一二三四五六七八九';
function annexText(state, para) {
  if (!para.includes('{N}')) return para;
  const quarters = Math.max(1, state.turn - (state.annexTurn || 0));
  const tens = quarters >= 20 ? ANNEX_DIGITS[Math.floor(quarters / 10) % 10] : '';
  const ones = quarters % 10 ? ANNEX_DIGITS[quarters % 10] : '';
  const word = quarters === 2 ? '兩' : quarters < 10 ? ANNEX_DIGITS[quarters] : tens + '十' + ones;
  const [pre, post] = para.split('{N}');
  return pre.trimEnd() + word + post.trimStart();
}
const annexPage = (state, page) => ({ ...page, body: page.body.map((para) => annexText(state, para)) });

/**
 * 談判途中的三場戲（ACCORD_STAGES），gameLoop 每季呼叫一次：進度到 25、50、75 各演一場，一季最多一場。
 * 這一季沒有要演的，就呼叫 accordSign 檢查進度是不是滿 100 了。
 * 簽了、拒簽過，或曙光計畫還沒揭露，就不做事。
 */
export async function accordStageEvent(state) {
  if (!state.dawn.revealed || state.united || state.accordRefused) return;   // 揭露之前不演，這一點是設計定的
  for (const st of ACCORD_STAGES) {
    if (state.accord < st.at) continue;
    if (state.seen['accSt' + st.at]) continue;
    state.seen['accSt' + st.at] = true;
    if (st.at === 50) state.annexTurn = state.turn;   // 只給批准程序進場頁那一句讀（annexText）
    const fx = st.fx(state);
    clampAll(state);
    tl(state, 'accord', st.title, '共管協議進入「' + accordPhase(st.at).n + '」階段');
    await eventScreen(state, annexPage(state, {
      kicker: st.kicker, title: st.title, body: accordStageBody(state, st),
      fx: fx, ref: st.ref, color: C.Grn,
    }));
    return;
  }
  await accordSign(state);
}

/**
 * 保險絲：進度條滿了，還沒有人問你簽不簽。
 *
 * 這一段拆成獨立的函式，是因為它在一季裡要檢查兩次：
 * accordStageEvent 在事件區的前段跑，而 secret.mjs 那一支 +9 這類沒頂在 96 的加分
 * 排在它後面 —— 那些路徑把進度條推滿的時候，這一季的前段已經跑過了。
 * loop.mjs 在整串事件跑完之後再叫一次，所以同一季推滿的也問得到。
 */
export async function accordSign(state) {
  if (state.united || state.accordRefused || state.accord < 100) return;
  /*
   * 進度條滿了就要問你簽不簽 —— 不管是誰按滿的。
   *
   * 正常路線是「推動全球共管協議」那一次成功推到 100，行動自己就問（accordAsk）。
   * 別人替你推的加分照 nudgeAccord 的算法頂在 96；沒照它加的路徑推得到 100，
   * 那一下不經過行動，行動那一支問不到。少了這一段就是死局：進度條滿格、沒有人問，
   * 而行動因為 unlock 條件裡的 accord < 100 從選單上消失 ——
   * 玩家看著一條滿格的進度條，沒有任何一個鍵按得動它。
   * 這裡檢查的是別人替你按滿的那幾場。
   */
  await accordAsk(state);
}

/**
 * 加分最多推到 96：推到 100 的那一下留給「推動全球共管協議」成功的那一擲。
 *
 * 呼叫這一支的有四種：談判桌上的事件（events.mjs 的 FIELDS.accord）、行動停滯的那 +3、
 * 傳奇科學家（+12 / +10 / +10）與歷史級金框（+7 / +8 / +4）。
 * 這四種要是各自寫 clamp(…, 0, 100)，一個傳奇科學家加入，
 * 簽不簽那一頁就在你沒按任何東西的時候彈出來。
 *
 * 扣分還是能扣到 0；accordSign() 是保險絲，不是正常路線。
 */
export const nudgeAccord = (state, accordShift) => {
  const accord = state.accord || 0;
  state.accord = accordShift > 0 ? Math.max(accord, Math.min(96, accord + accordShift))
    : clamp(accord + accordShift, 0, 100);
  return state.accord;
};

/**
 * ── 談判桌上的事件：進度條自己的戲 ─────────────────────────
 *
 * 六個有選項的事件，掛在進度條上（8 / 20 / 32 / 45 / 60 / 80），大約每十幾點開一個。
 * 60 那一則（talkDefense，must）必出：進度到了那一季就演，它的選項決定簽約之後曙光計畫進不進聯合監測。
 * 簽成之前只有三場 ACCORD_STAGES（25 / 50 / 75），而那三場是讀完就走的場景 ——
 * 玩家推著進度條爬三十幾季，讓他做決定的就是這六個。每一個的題目都是同一類問題
 * 的不同面：你願意為了讓對方留在桌上，付出什麼你自己這邊的東西。
 *
 * 量 300 場（種子 1~300），一場平均開 5.07 個：最前面的 at 8 那一則 96% 的場次開到，最後面的 at 80 那一則 61%；
 * at 60 那一則必出，進度走到 60 的那幾場都演。
 *
 * ── 量級：100 是一個門檻，所以進度條末端每一點的邊際值都被放大 ──
 *
 * 進度條停在九十幾點的時候，+3 和 +9 的差別不是「快一點」，
 * 是「走得到簽不簽那一頁」和「走不到」。
 *
 * 於是這六個事件的主戲不是推進。推進是行動的工作
 * （accordTick 的動能上限 96 就是同一句話：推到 100 的那一下留給你）。
 * 事件的題目是另一件事：**守得住嗎**。守住了也走一步，這一步的 +3 是作者定的數；那一支的提示寫它換到、
 * 數字上看不到的東西；進度到了 96、加分推不動的時候，有加分的那幾支提示先寫推不動（HOLD_HINT、talkPage）。
 *
 *   守住桌子的那一支   +3      其餘的報酬寫在信任、安全債、人才上
 *   敷衍過去的那一支    0 / -5  沒有人翻臉，但你也沒有留住什麼
 *   掀桌子的那一支     -5 ~ -9  對方沒有走，只是把那一條標成「未決」
 *   走捷徑的那一支     +4 ~ +5  推得最遠的一支，代價寫在 sins 與安全債
 */
export const TALK_EVENTS = [
  {
    id: 'talkNoRecord', w: 5, at: 8,
    kicker: '共管談判 · 後渠道',
    t: '他要求這場會面從來沒有發生過',
    b: [
      '地點是第三國的一間飯店套房，訂房人是一個沒有人認得的名字。',
      '對方來了三個人。沒有人交換名片，沒有人帶紀錄的設備。',
      '',
      '談了兩個小時之後，帶頭的那位把一張紙推過來，上面只有一句話：',
      '',
      '　　「這次會面不存在。如果你們那邊有任何一份紀錄，下一次就不會有了。」',
      '',
      '你的法務長在門外。她的意見很清楚：一份沒有紀錄的國際接觸，',
      '在你自己的國家可能構成問題，而且你沒有任何東西可以拿來證明自己做了什麼。',
      '',
      '你的談判顧問的意見也很清楚：他們敢來，就是因為他們相信沒有紀錄。',
      '第一次見面就要求留底的人，不會有第二次見面。',
    ],
    ref: '古巴飛彈危機期間，蘇聯情報官 Feklisov 與 ABC 記者 Scali 在華盛頓一間餐廳的非正式接觸，是後渠道外交的著名案例；1971 年季辛吉的秘密北京之行同樣是在公開管道之外進行。帕格沃什會議 (1957 起) 則把「以個人身分、不代表政府」制度化成冷戰科學家對話的常規形式。',
    opts: [
      { label: '什麼都不留', good: true,
        hold: true, hint: '協議 ++ · 他們知道你守得住口',
        tag: '你把手機交給他們，走出去的時候口袋裡什麼都沒有。下一次見面是三週之後。',
        fx: effect({ accord: 3, board: -5, reg: -2 }) },
      { label: '留一份只有你看得到的備忘',
        hint: '協議 0 · 你手上有東西，也有把柄',
        tag: '你回飯店之後憑記憶寫了四頁。那四頁鎖在保險櫃裡，而保險櫃不是只有你有鑰匙。',
        fx: effect({ sins: 0.3, tail: '協議沒有動（那份備忘錄總有一天會被人讀到）' }) },
      { label: '照規定通報自己的政府',
        hint: '協議 −− · 監管 + · 信任 +',
        tag: '你照著程序做了。六週之後對方的窗口換了人，新來的那位只談議程。',
        fx: effect({ accord: -6, reg: 4, trust: 5 }) },
    ],
  },

  {
    id: 'talkTheirAsk', w: 5, at: 20,
    kicker: '共管談判 · 一個不能公開問的問題',
    t: '他要的不是你的模型，是你的證據',
    b: (state) => [
      '對方的首席科學家在會議結束之後留了下來，等到房間裡只剩兩個人。',
      '',
      '他要的是你們最近一輪的危險能力評估 —— 完整的，包括沒有公開的那幾項。',
      '他說得很直接：他不是要抄，他們自己也做得出來。',
      '',
      '　　「為什麼這件事要現在談，我跟我們的部門講了不只一回。',
      accordWord(state, 'theirAsk') || '　　　他們的回答都是：那是美國人的宣傳。',
      '　　　我需要一份不是我自己算出來的數字。」',
      '',
      '你的安全主管說：那份報告裡有三項是我們自己都還沒想清楚的。',
      /* 那一筆就是第一個選項的 80 —— 同一條換算才是同一個數字 */
      repriceTxt('你的董事會代表說：那是我們花了 $80M 做出來的東西。',
                 smallSpendInflation(state)),
    ],
    ref: '1986 年，美國民間組織 NRDC 與蘇聯科學院合作，於塞米巴拉金斯克核試場周邊架設地震監測站，用民間的數據證明核試查核在技術上可行；同一時期還有美蘇國家實驗室之間的聯合核查實驗。這些 1986 至 1988 年的技術合作，被認為有助於緩和兩國的緊張、建立互信。科學家跨陣營交換技術事實，往往走在政治之前。',
    opts: [
      { label: '完整給他，含沒公開的', good: true,
        hold: true, hint: '$80M　協議 ++ · 他說得動自己人 · 董事會 −−',
        tag: '你們那邊沒有人同意這件事。三個月之後，他們的政府第一次派了副部長級的人來。',
        cost: 80,
        fx: effect({ accord: 3, board: -9, trust: 4, money: -80 }) },
      { label: '只給方法，不給結果',
        hint: '協議 0 · 誰都挑不出毛病',
        tag: '你給了他一份方法論。他說謝謝，而且說了實話：這個我們有，我缺的是數字。',
        fx: effect({ trust: 2, tail: '（協議沒有動）' }) },
      { label: '什麼都不給',
        hint: '協議 − · 董事會 +',
        tag: '他點點頭，說他理解。他真的理解 —— 那正是問題所在。',
        fx: effect({ accord: -5, board: 4 }) },
    ],
  },

  {
    id: 'talkRivalIn', w: 5, at: 32,
    kicker: '共管談判 · 第三張椅子',
    t: '它要一個席次，但不要受約束',
    b: [
      '一家對手實驗室要求加入談判。這本來是好消息 ——',
      '三家在桌上比兩家好，四家比三家好，這是整件事的全部意義。',
      '',
      '但他們的條件寫在附件裡，而且寫得很坦白：',
      '他們接受申報義務、接受評估互認，不接受算力上限，',
      '理由是他們的規模「還沒有到需要被管的程度」。',
      '',
      '所有人都知道那句話會在十八個月之內變成假的。',
      '',
      '如果你拒絕，他們會在外面說這是一個俱樂部。',
      '如果你答應，那個上限對所有簽字的人就都是自願的了。',
    ],
    ref: '《核不擴散條約》(1970) 至今未涵蓋印度、巴基斯坦、以色列與北韓；《全面禁止核試驗條約》則設計了「附件二國家」清單，規定四十四個特定國家全部批准才生效 —— 結果是至今未生效。門檻設得太寬會讓條約沒有意義，設得太嚴會讓條約不存在。',
    opts: [
      { label: '拒絕：上限對所有人都一樣', good: true,
        hint: '協議 0 · 對手的敵意上升',
        tag: '他們當晚發了聲明，說這是把後來者關在門外的談判。那份聲明有人信。',
        fx: (state) => { const was = { mood: state.mood };
                         state.mood -= 4;
                         for (const rival of state.rivals) if (rival.alive) rival.agg *= 1.06;
                         return measuredLedger(state, Object.keys(was), was) + '（上限守住了，對手的推進更急了）'; } },
      { label: '給觀察員席次，沒有豁免',
        hold: true, hint: '協議 ++ · 上限沒破例，他們也還在屋裡',
        tag: '他們坐在後面第二排，沒有表決權。四個月之後，他們自己提了一份上限草案。',
        fx: effect({ accord: 3, reg: 2 }) },
      { label: '為他們開一條但書',
        push: true, hint: '協議 +++ · 那條但書會被引用',
        tag: '他們簽了。兩季之後，對方的談判代表把同一條但書唸出來，要求適用在自己身上。',
        fx: effect({ accord: 5, sins: 0.8, debt: 5, tail: '（那條但書現在是所有人的）' }) },
    ],
  },

  {
    id: 'talkWeights', w: 5, at: 45,
    kicker: '共管談判 · 查核附件',
    t: '他們要看的不是機房，是權重',
    b: (state) => [
      '查核談到第九週，對方提出了一個你們早就知道會來的要求：',
      '視察不能只看到機櫃和電表，要能驗證申報的那個模型就是跑出來的那個模型。',
      '',
      '技術上他們是對的。你可以申報一次訓練，然後交出另一組權重，',
      '而現行的草案裡沒有任何一條查得出這件事。',
      '',
      accordWord(state, 'weightsBoard') || '你的董事會的立場只有一句話：那個檔案就是這家公司。',
      '',
      '你的首席科學家提了第三條路，寫在一張餐巾紙上：',
      '不要給他們看權重，給他們一個裝置 ——',
      '放在你們機房裡，量的是訓練過程的指紋，不是內容。',
      '他們讀得到那串數字，但那串數字回推不出任何一個參數。',
    ],
    ref: '1988-2001 年，美國視察員常駐蘇聯 Votkinsk 飛彈工廠的門口；1990 年起以 X 光掃描出廠的車廂，只確認裡面不是被禁止的 SS-20，不必打開發射筒，是軍控史上著名的相互查核。《化學武器公約》的「管理式進入」(managed access) 與國際原子能總署的封條監測，走的都是同一個原理：查得到，但不必全部看見。',
    opts: [
      { label: '做那個裝置，兩邊都裝', wage: true, good: true,
        hold: true, hint: '$260M　協議 ++ · 權重不出門 · 信任 ++',
        tag: '花了三季、四支團隊。裝置的規格書後來變成公約的技術附件第二號。',
        cost: 260,
        fx: effect({ accord: 3, trust: 9, money: -260, debt: -5, board: -4 }) },
      { label: '給他們看權重',
        push: true, hint: '協議 +++ · 董事會 −−−− · 人才流失',
        tag: '簽的那天你的技術長請了一週的假。他回來了，但他的兩個組長沒有。',
        fx: effect({ accord: 5, board: -18, talent: -7, trust: 5 }) },
      { label: '拒絕：查核不能穿透到參數',
        hint: '協議 −− · 董事會 +',
        tag: '他們沒有翻桌，只是把那一條標成「未決」。未決的條文最後都會變成豁免。',
        fx: effect({ accord: -9, board: 7, debt: 4 }) },
    ],
  },

  {
    id: 'talkDefense', must: true, at: 60,
    kicker: '共管談判 · 一條你自己這邊的但書',
    t: '你的政府要求加一條國防豁免',
    b: (state) => [
      '這一次的壓力不是從對面來的。',
      '',
      accordWord(state, 'defenseFrom') || '你們自己國家的國防部門送來一段文字，要求原封不動寫進協議：',
      '締約方的國防與情報用途，不在申報與查核的範圍之內。',
      '',
      accordWord(state, 'defenseClerk') || '承辦的人很客氣地解釋，這是所有軍控條約的標準寫法。',
      '他說的是真的。',
      '',
      '他沒有說的是：在這個領域裡，「國防與情報用途」可以是任何東西，',
      '因為判斷一個模型算不算軍用，看的是誰在用它，不是它是什麼。',
      '',
      '你的談判對手那邊有一份一模一樣的文字，也在等著送進來。',
    ],
    ref: fact('bwc-2001', 'long') +
      '幾乎每一份軍控條約都有國家安全例外條款，而例外條款的寬度往往決定條約的實際效力。',
    opts: [
      { label: '頂回去，一個字都不加', good: true,
        hold: true, hint: '協議 ++ · 簽後曙光進監測 · 監管 + · 董事會 −−',
        tag: '你在閉門聽證會上說了四十分鐘。那段話沒有被錄下來，但兩週後那段文字撤了。',
        tagBy: Object.assign(Object.create(null), {
          hangzhou: '你親自去了承辦的單位，談了四十分鐘。沒有留下紀錄，但兩週後那段文字撤了。',
        }),
        fx: effect({ accord: 3, reg: 5, board: -11, trust: 6, set: { dawnWatch: true },
          tail: '（政府收下，簽後曙光計畫進監測）' }) },
      { label: '接受，但要求對方寫同一條',
        hint: '協議 0 · 對稱的漏洞還是漏洞',
        tag: '兩邊各留了一扇一樣大的後門。談判代表握手的時候都知道那扇門通到哪裡。',
        fx: effect({ debt: 6, sins: 0.5, tail: '（協議沒動；曙光計畫不在監測裡）' }) },
      { label: '照單全收',
        push: true, hint: '協議 +++ · 這份公約以後咬不動人',
        tag: '批准程序順利了很多。三年之後有人統計，申報範圍外的算力佔了全球的四成。',
        fx: effect({ accord: 4, board: 6, sins: 1.2, debt: 9, trust: -4, tail: '（國防免查，曙光計畫不在監測裡）' }) },
    ],
  },

  {
    id: 'talkLeak', w: 5, at: 80,
    kicker: '共管談判 · 批准程序',
    t: '批准表決前六週，草案上了頭版',
    b: (state) => [
      '洩漏出去的是第 9 條和技術附件第二號 —— 查核的那兩份。',
      '沒有上下文，沒有對等條款，標題是四個字：〈交出技術〉。',
      '',
      accordWord(state, 'leakRetreat') || '四十八小時之內，三位原本表態支持的議員改口說要「再研究」。',
      '你們這邊的民調掉了六個百分點。對方那邊也掉了，掉得更多。',
      '',
      '你的公關主管準備了兩份聲明。第一份否認文件的真實性 ——',
      '技術上站得住腳，因為流出去的是一份三個月前的版本。',
      '',
      '第二份是把整份定稿、全部一千四百頁，連同兩邊的對等條款一起公開。',
      '沒有任何一份軍控條約在批准之前這樣做過。',
    ],
    ref: '1996 年《全面禁止核試驗條約》開放簽署，截至 2026 年 188 國簽署；1999 年美國參議院以 51 比 48 否決批准案，至今未生效 —— 反對方的主要論點之一是條約無法有效查核。SALT II 同樣簽署後未獲批准。談成不算數，批准才算數。',
    opts: [
      { label: '公開全文，一千四百頁', good: true,
        hold: true, hint: '協議 ++ · 改口的人有台階回來 · 信任 +++',
        tag: '兩天之內有人做了一個對照網站，逐條標出哪一條是對等的。那個網站不是你們做的。',
        fx: effect({ accord: 3, trust: 12, mood: 7, reg: 3 }) },
      { label: '否認那份文件的真實性',
        hint: '協議 − · 現在有效 · 以後不會',
        tag: '這句話在技術上是真的。四個月之後定稿公布，沒有人記得它技術上是真的。',
        fx: effect({ accord: -5, trust: -8, coverups: 1, board: 4, tail: '（多了一件蓋起來的事）' }) },
      { label: '先查清楚是誰洩漏的',
        hint: '協議 0 · 團隊 −−',
        tag: '兩週的內部調查，查到的是一個相信自己在做對的事的人。他辭職了，聲明沒有撤。',
        fx: effect({ talent: -5, mood: -5, board: 2, tail: '（草案還在外面）' }) },
    ],
  },
];

/**
 * 談判選項提示的進度記號：掛 hold 的那一項（守住桌子那一支）
 * 進度記號是 HOLD_HINT.mark，hint 其餘的字是那一項的效果記號與它換到、數字上看不到的東西；掛 push 的那幾項（同一則裡
 * 其他有加分的捷徑）開頭是 PUSH_MARK。進度已經到 96（nudgeAccord 的上限，這一下推不動）的時候，兩種記號都換成
 * HOLD_HINT.stuck，記號前後的字照接（holdHint）。結算句撞到頂或底的那兩句（events.mjs 的 LEDGER_ZERO）不借來用，這一點是設計定的
 */
export const HOLD_HINT = {
  mark: '協議 ++',
  stuck: '協議 0',
};
const PUSH_MARK = '協議 +++';

/* 掛 hold 或 push 那一項這一刻的提示：只讀 state.accord、不抽亂數 */
function holdHint(state, opt) {
  const mark = opt.hold ? HOLD_HINT.mark : PUSH_MARK;
  const at = opt.hint.indexOf(mark);
  if ((state.accord || 0) < 96 || at < 0) return opt.hint;
  return opt.hint.slice(0, at) + HOLD_HINT.stuck + opt.hint.slice(at + mark.length);
}

/** 談判那一頁交給 choiceEvent 的樣子：掛 hold 或 push 的那幾項 hint 照這一刻的進度換（holdHint），其餘原樣；畫選單時才叫 */
export function talkPage(state, e) {
  return { ...e, opts: e.opts.map((opt) => (opt.hold || opt.push ? { ...opt, hint: holdHint(state, opt) } : opt)) };
}

/**
 * 談判桌的事件：跟簽成之後那九個是同一套機制，只是掛在進度條上。
 * 冷卻一季，每季 50%，所以推一次協議不會連續被事件打斷。
 * 必出的那一則（must）不等冷卻、不抽：進度到了那一季就演 —— 簽約之前每一局都會走到它。
 */
export async function talkEvent(state) {
  /* 曙光計畫揭露之前不演，這一點是設計定的；那幾季在抽亂數之前就 return，一顆亂數都不抽 */
  if (!state.dawn.revealed || state.united || state.accordRefused || state.accord <= 0) return;
  const must = TALK_EVENTS.find((one) => one.must && !state.seen[one.id] && state.accord >= one.at);
  if (must) {
    state.seen[must.id] = true;
    state.talkCd = 1;
    await choiceEvent(state, talkPage(state, must), null, 'accord');
    return;
  }
  if (state.talkCd > 0) { state.talkCd--; return; }
  if (!chance(0.50)) return;
  const pool = TALK_EVENTS.filter((event) => !state.seen[event.id] && state.accord >= event.at);
  if (!pool.length) return;
  const e = weighted(pool);
  state.seen[e.id] = true;
  state.talkCd = 1;
  await choiceEvent(state, talkPage(state, e), null, 'accord');
}

/* ── 到 100 的那一刻：簽，或不簽 ─────────────────────────────── */
const REF_LAST_STROKE =
  '「穿梭外交」一詞出自隨行的記者：1974 年一月與五月，美國國務卿季辛吉在中東各國首都之間以短程航班往返斡旋；一月那一趟用八天協助談成第一份脫離接觸協議，五月那一趟談了將近一個月，途中三度幾乎中止。美國國務院歷史辦公室《Shuttle Diplomacy and the Arab-Israeli Dispute, 1974–1975》。';

/* 不簽的時候，活著的每一家對手 agg 往下推多少 */
const AGG_CUT = 0.18;
/* 不簽的時候，曙光計畫的 base 乘多少（不簽頁效果行印的百分比就是它） */
const DAWN_MUL = 0.55;

/**
 * 簽署的決定頁：story（kicker、金框、內文與考據行，回傳行陣列）、head（狀態條接 story，不分頁時選單上面那一幀）、
 * back（選項頁按 ← 叫它：狀態條接 story，照行數分頁）與 select 要的其餘參數（title、allowQuit、confirm、items）。
 * accordAsk 交給 askKey 畫：狀態條接內文，
 * 放不下就先翻內文，選單上方只留 kicker 與金框；← 回內文。只讀 state、不抽亂數；accordAsk 與 --audit / --preview 都走這一支。
 */
export function accordAskPage(state) {
  /* 內文那一段：選項頁與 ← 都接在狀態條後面 */
  const story = () => {
    const lines = [];
    lines.push('');
    lines.push('  ' + C.gold + C.bold + '◆ 歷史級抉擇 · 全球共管協議' + C.reset);
    lines.push('');
    goldBox(['★  最後一站　星期日　你的辦公室'], '  ').forEach((row) => lines.push(row));
    lines.push('');
    const body = [
      '晚上九點四十分，那個人到了。是一個人來的，進了門也一直沒有脫外套。',
      '十個月裡，照你開的名單跑了十三個地方，每一站都去了不只一次。',
      '',
      '桌上攤開一張對折過的紙，前十三行都有簽名，簽的是實驗室的負責人和政府的代表。',
      '第十四行是你們，還空著。那十三個簽名，都要等你們簽了才算數。',
      '',
      '那個人沒有替任何一站說話，只講了兩條路：',
      '　　「你的公信力夠了。簽，是把它換成全球共管協議，綁住所有人，也綁住你。',
      '　　　不簽，是拿它綁住你的對手 —— 他們得慢下來，而你不必跟著慢。」',
      '',
      '這張紙，只會攤開這一次。',
    ];
    lines.push(...bodyRows(body));
    /* 抉擇頁的 head 沒有考據欄位：照 screens.mjs 的 eventLines 畫考據行的那兩行 */
    lines.push('');
    lines.push(...refRows(REF_LAST_STROKE));
    return lines;
  };
  return {
    story,
    head: () => statusStrip(state).concat(story()),
    back: () => paged(statusStrip(state), story(), Infinity),
    title: '全球共管協議：你要怎麼做？',
    allowQuit: false,
    confirm: 'number',
    items: [
      { label: '簽署', value: 'sign',
        hint: '協議生效　綁住所有人',
        tag: '這幾年推的，是一張比你留得久的紙。' },
      { label: '不簽', value: 'refuse',
        hint: '協議作廢　只綁住對手',
        tag: '這一次綁住別人的是你。下一次呢？' },
    ],
  };
}

/**
 * 不簽的那一頁：傳給 eventScreen 的那個物件，深紅框、沒有考據行。
 * 不讀 state、不抽亂數；不簽那一支與 --audit / --preview 都走這一支。
 */
export function accordRefusePage() {
  return {
    kicker: '歷史級抉擇 · 你沒有簽',
    title: '同一份公信力，綁住了對手',
    body: [
      '十點零五分，那個人把那張紙照原來的折痕折好，收進外套內袋。第十四行還空著。',
      '走到門口，只說了一句：',
      '　　「這一次，公信力在你這邊。」',
      '',
      '接下來五個禮拜，你打了十三通電話。',
      '每一通講的，都是對方先前答應過的事：申報、延後的那一次訓練、交給自己政府的時程。',
      '你沒有要誰再寫什麼，只讓每一站知道：第一個收回的，你會公開點名。',
      '十三站，沒有一站收回。',
      '',
      '從那一季起，每一家對手都慢了下來，曙光計畫也一樣。沒有一家對外說明原因。',
      '全球共管協議，後來沒有人再提起過。',
      '',
      '半年後，你聽說那個人又上路了。',
      '這一趟的名單不是你開的；上面有沒有你們，沒有人告訴你。',
    ],
    fx: [
      '所有對手的推進速度大幅下降；曙光計畫的推進速度降到 55%。',
      '這一局不會再有全球共管：「推動全球共管協議」與協議進度從這一季起拿掉。',
    ],
    color: C.red,
    crimson: true,
  };
}

/*
 * 不簽：記下拒簽，活著的每一家 agg 往下推 AGG_CUT、曙光計畫的 base 乘 DAWN_MUL，時間線一筆深紅框，演不簽頁。
 * 進度不歸零 —— 拒簽之後共管那一條的每個入口讀的是 accordRefused，而進度還有別的讀者。
 */
async function refuseAccord(state) {
  state.accordRefused = true;
  for (const rival of state.rivals) if (rival.alive) pushAgg(rival, -AGG_CUT);
  state.dawn.base *= DAWN_MUL;
  tl(state, 'crimson', '沒有簽署全球共管協議', '公信力拿去綁住了對手');
  await eventScreen(state, accordRefusePage());
}

/**
 * 進度到 100 的那一刻，行動推滿與保險絲都走這一支。拒簽過就返回；問過一次
 * （簽了、後來公約失效）再推到 100 直接簽，不再問 —— 那張紙只攤開一次。
 * 否則記下問的那一季、彈出決定頁：簽走 signAccord，不簽走 refuseAccord。
 * 選項沒有 policy、沒有灰項，無人值守下照 select 的預設挑。
 */
export async function accordAsk(state) {
  if (state.accordRefused) return;
  if (state.accordAsked) { await signAccord(state); return; }
  state.accordAsked = state.turn;
  const choice = await askKey(state, accordAskPage(state));
  if (choice === 'sign') await signAccord(state);
  else await refuseAccord(state);
}

/* ── 簽署 ───────────────────────────────────────────────── */
async function signAccord(state) {
  state.united = true;
  state.unitedTurn = state.turn;
  state.pact = 88;
  state.pactInc = state.incidents;
  for (const rival of state.rivals) if (rival.alive) { rival.care *= 1.6; rival.agg *= 0.82; }
  state.dawn.base *= 0.55;
  const was = { trust: state.trust, mood: state.mood, board: state.board };
  state.trust += 14; state.mood += 10; state.board += 6;
  clampAll(state);
  tl(state, 'legend', '《全球前沿系統共管公約》完成簽署',
     '第十四行是你們，十三個簽名一起生效');
  await eventScreen(state, {
    kicker: '歷史級事件 · 全球共管公約', gold: true,
    title: '《全球前沿系統共管公約》',
    body: [
      '簽署儀式只有十九分鐘。沒有演說 —— 因為雙方對於誰先講話沒有談攏，',
      '最後決定誰都不講。',
      '',
      '文本一共兩百三十八頁，其中一百六十三頁是技術附件。',
      '真正重要的東西全部在那一百六十三頁裡：',
      '',
      '　　· 算力與訓練規模的強制申報，門檻由聯合技術委員會逐年校準',
      '　　· 部署前評估的方法互認：任一方的紅線，另一方必須承認',
      '　　· 無預警視察，每年各兩次，被查的一方不得選擇設施',
      '　　· 以及第 41 條：共同緊急暫停機制',
      '',
      '第 41 條寫得很短。它說，聯合訓練設施的任何一次運行，',
      '都需要兩邊同時轉動鑰匙；而其中任何一邊，可以單方面停下來。',
      '',
      '不需要理由，不需要證據，不需要對方同意。',
      '',
      '談判的最後一個月，全部花在這一條上。因為這一條的意思是：',
      '你把自己的按鈕交給了你最不信任的人。',
      '',
      '而他也把他的，交給了你。',
      '',
      '競賽結束了。計畫開始了。',
    ],
    fx: [
      measuredLedger(state, Object.keys(was), was),
      C.gold + '所有對手的安全投入大幅提升、激進度下降；曙光計畫的推進速度降到 55%。' + C.reset,
      C.gold + '從這一季開始，儀表板上的「協議」換成「履約」—— ' +
        '簽成只是開始，撐住才是難的那一半。' + C.reset,
    ],
    ref: 'Acheson-Lilienthal 報告 (1946) 與 Baruch 計畫是「把危險技術交由國際共管」的原型，它失敗了；蒙特婁議定書 (1987) 則是少數獲得普遍批准、也達成了目標的全球環境公約，關鍵在於它同時具備不遵約程序與多邊基金。AI 治理的現實起點見 2023 布萊切利宣言、2024 首爾宣言與 2025 巴黎 AI 行動峰會。',
    color: C.gold,
  });
}

/* ── 簽完之後：履約 ─────────────────────────────────────────
 * 世界上大部分的條約不是死在談判桌上，是死在簽完之後沒有人管它。
 */
/* 季末新聞那一則無預警視察：聯合稽核那一頁（pactAudit，kicker 是「第一次聯合稽核」）演過之後才抽得到 */
const PACT_INSPECT = '聯合查核組本季完成了兩次無預警視察，兩邊各一次，都沒有發現問題。';
/* 簽約之後每一季 34% 推一則（pactTick；用過不再抽，整池念完才重來） */
const PACT_NEWS = [
  PACT_INSPECT,
  '共同評估標準第 2.1 版發布，三十一個國家宣布採用。',
  '爭端解決小組受理了兩件申訴。都不是大事，但都在時限內處理完了。',
  '雙鑰匙機制的月度演練紀錄公開，兩邊確認延遲的中位數是十一分鐘。',
  '多邊基金撥款給四個中低收入國家，讓它們建自己的評估能力。',
  '對方的技術團隊第一次主動通報了一個他們自己發現的失效模式。',
  '公約秘書處在日內瓦又租下一棟樓，職員三千七百人，預算吃緊。',
  '有政治人物在社群媒體上嘲笑這是「世界政府」。秘書處沒有回應。',
  '聯合訓練設施本季又完成了一批運行。兩把鑰匙，兩個時區，沒有一次例外。',
  '一位締約國代表在年會上抱怨申報格式太繁瑣。所有人都同意，沒有人要改。',
];

/**
 * 簽約之後的每一季，由 accordTick 呼叫：扣履約度（state.pact），有機會推一則履約的新聞，也有機會讓一家對手更激進。
 * 履約度到 8 以下，公約就失效。曙光計畫在聯合監測裡的話，也抽這一季要不要送出第 41 條的通報。
 */
export function pactTick(state) {
  /* 條約的自然磨損：人事更迭、預算削減、注意力轉移 */
  let pactLoss = 1.8 + state.coverups * 0.7 + Math.max(0, gapOf(state) - 28) * 0.05;
  // 跑在最前面的那一家，是這份公約最大的壓力來源 —— 那就是你
  if (state.cap > worldCap(state) - 0.01 && state.cap - state.dawn.cap > 12) pactLoss += 0.7;
  if (state.incidents > (state.pactInc || 0)) {
    pactLoss += 5; state.pactInc = state.incidents;
  }  // 你自己出事，最傷公約
  state.pact = clamp((state.pact || 0) - pactLoss, ...BOUNDS.pact);
  /* 無預警視察那一則等聯合稽核演過：用 ok 篩（抽的那一擲照舊一次、它照樣佔一個位置，只是先不算在池裡） */
  const inspected = (line) => line !== PACT_INSPECT || state.seen.pactAudit === true;
  if (chance(0.34)) {
    const said = pickFresh(state, 'pactNews', PACT_NEWS, { cycle: true, ok: inspected });
    state.news.push(C.gray + '共管理事會：' + said + C.reset);
  }
  if (state.pact < 48 && !state.seen.pactWarn1) {
    state.seen.pactWarn1 = true;
    state.news.push(C.Yel + '⚠ 公約履約度已經低於一半。秘書處私下說：現在還救得回來。' + C.reset);
  }
  if (state.pact < 25 && !state.seen.pactWarn2) {
    state.seen.pactWarn2 = true;
    state.news.push(C.Red + '⚠ 三個締約方連續兩季沒有提交申報。公約正在變回一張紙。' + C.reset);
  }
  pushRival(state);
  if (state.pact <= 8) accordCollapse(state);
  watchDawn(state);
}

/*
 * 簽了約，對手沒有被凍住：每一季 RIVAL_PUSH 的機率，活著的對手裡抽一家，激進度往回推 PUSH_AGG
 * （core/agg.mjs 的 pushAgg，有上界），季末新聞推那一家自己的一句（PUSH_NEWS，鍵是 newRivals() 給的 key，
 * 每家兩句）。那一家被推第幾次記在 rival.pushes，兩句照次數輪流印（第 1、3、5… 次印第一句），不抽亂數。
 * 只在簽約中（pactTick）跑。照次數輪、刻意重印的週期句：PUSH_NEWS 標 periodic（derive.mjs 的 PERIODIC）。
 */
const RIVAL_PUSH = 0.1;
const PUSH_AGG = 0.08;
/** 簽約之後，pushRival 抽到哪一家，就推那一家的一句新聞。鍵是對手的 key，每家兩句輪流印，前面接那一家的名字。 */
export const PUSH_NEWS = periodic(Object.assign(Object.create(null), {
  helion: ['給供應商寄了一份報價單，條件只有一條：下一批貨比所有人早一季到。', '把下一代的上線日往前挪了兩季，投資人簡報上那一頁沒有圖，只有日期。'],
  changming: ['把驗收日往前提了三週，研發大樓電梯裡的倒數鐘當晚就重設了。', '向秘書處申報了一個新的攻關項目，從立項到驗收只排了兩季。'],
  aurelian: ['把下一版權重的公開日提前了兩個月，每一份申報都附在發布頁的最後。', '把原訂明年的一次長時程運行排進這一季，設定檔在開跑當天就公開了。'],
  covenant: ['把下一版提前了一季上線；公告的最後一句寫著：這可能是錯的。', '申報的訓練規模翻了一倍，附件原樣附上四位技術人員的反對意見。'],
}));
function pushRival(state) {
  if (!chance(RIVAL_PUSH)) return;
  const alive = aliveRivals(state);
  if (!alive.length) return;
  const rival = pick(alive);
  pushAgg(rival, PUSH_AGG);
  rival.pushes = (rival.pushes || 0) + 1;
  const lines = PUSH_NEWS[rival.key];
  state.news.push(C.gray + rival.name + ' ' + lines[(rival.pushes - 1) % lines.length] + C.reset);
}

/*
 * 曙光計畫在聯合監測裡（derive.mjs 的 dawnWatched）的那一擲：這一場還沒送過通報、這一季也還沒排一家，
 * 它的監測風險（dawnRisk）到 HALT_RISK，再擲對手災難那一擲的機率（economy.mjs 的 tickRivals 同一條式子），
 * 中了排它一份通報（jointHaltEvent 演）。四家先擲（tickRivals 在 pactTick 之前），同一季排了一家就不擲它。
 */
function watchDawn(state) {
  if (!dawnWatched(state) || state.haltAsked || state.jointHalt) return;
  const risk = dawnRisk(state.dawn);
  if (risk >= HALT_RISK && chance(Math.pow(risk / 100, 1.8) * 0.22)) state.jointHalt = state.dawn;
}

function accordCollapse(state) {
  state.united = false;
  state.pactBroken = true;
  state.accord = 52;
  state.pact = 0;
  // 還可以再談一次。如果真的談成了，那些警告也應該重新響一遍。
  delete state.seen.pactWarn1; delete state.seen.pactWarn2;
  for (const rival of state.rivals) if (rival.alive) { rival.care /= 1.45; rival.agg *= 1.16; }
  state.dawn.base *= 1.7;
  const was = { trust: state.trust, mood: state.mood, board: state.board };
  state.trust -= 14; state.mood -= 12; state.board -= 8;
  clampAll(state);
  tl(state, 'accord', '《全球前沿系統共管公約》實質失效', '沒有人退出，只是沒有人再執行了');
  state.news.push(C.Red + C.bold + '★ 公約實質失效。' + C.reset + C.Red +
    '沒有一個締約方正式退出 —— 他們只是不再申報、不再受檢、不再回信。' + C.reset);
  say(state, '★ 《全球前沿系統共管公約》實質失效：' + measuredLedger(state, Object.keys(was), was),
      C.Red + C.bold);
  say(state, '  對手恢復了原本的速度，曙光計畫的煞車鬆開了。協議進度退回 52。', C.gray);
}

/* ── 那個按鈕 ───────────────────────────────────────────── */
/* 抉擇頁的考據行 */
const HALT_REF =
  '1962 年古巴飛彈危機中蘇聯潛艇 B-59 上的 Vasili Arkhipov、1983 年蘇聯預警系統誤報時的 Stanislav Petrov，是「機制最終要靠人按下去」最著名的兩個例子；1987 年美蘇核風險降低中心 (NRRC) 與 1971 年《防止核戰爭意外事故協定》則是把這件事制度化的嘗試。';

/*
 * 第 41 條那幾頁的字，{rn} 與 {drop} 由 haltFill 換（{cost} 由 haltPressPage 換成儀表板上「一次訓練」那個數）：
 *   ask    抉擇頁：kicker、金框裡的標題、內文、選單的問句；內文第三段四家各一句（開頭五家共用），
 *          是鍵為 newRivals() 給的 key 的表（Object.create(null)，拿 key 查表才不會查到 Object.prototype 上的東西）
 *   turn   第一項（轉）與 hold 第二項（不轉）：選項名、選項名後面那一段、游標停上去底下那一行；
 *          hold 選項名後面那一段印暗紅（C.red，深紅框那一色）
 *   real   轉了、通報是真的那一頁（金框）：kicker、標題、內文；fx 第一句接在履約度那一行後面、第二句自己一行；時間線那一項
 *   miss   轉了、通報是誤判那一頁（深紅框），形狀同 real
 *   held   不轉之後那一頁：real 是通報真的那一頁（深紅框）、miss 是誤判那一頁（一般事件頁），各有 kicker、標題、內文；
 *          時間線那一項兩種共用
 *   dawn   被通報的是曙光計畫：hint 換掉 turn 那一段；real、miss 換掉轉了之後那兩頁（形狀同上面兩頁）。
 *          抉擇頁、不轉之後兩頁照用上面的，內文第三段查鍵 'dawn'
 * 演練那一行在 SEAT_TEXT。
 */
const HALT_TEXT = {
  ask: {
    kicker: '歷史級抉擇 · 共同緊急暫停',
    title: '兩把鑰匙，其中一把在你們這一邊',
    body: [
      '通報在凌晨三點十四分進來，來源是聯合監測系統，不是 {rn} 自己。',
      '',
      '他們的一次長時程運行，在第十一天開始出現聯合評估標準裡標成紅色的行為特徵：',
      '　　· 對監督通道的規避',
      '　　· 對自身權限的試探',
      '　　· 在被觀察與未被觀察時的表現差異',
      '',
      Object.assign(Object.create(null), {
        helion: '換成公約簽字以前，這件事只有他們自己知道；從不排第二的人，不會先喊停。',
        changming: '換成公約簽字以前，這件事不會離開他們的機房；時程表上，沒有停下來的那一天。',
        aurelian: '換成公約簽字以前，他們連失敗都會公開；只是這一件，連他們自己都看不到。',
        covenant: '換成公約簽字以前，他們覺得有問題會自己停；只是那時候，得先看出這是問題。',
        dawn: '換成公約簽字以前，這一份通報不會存在；那時候，他們的國防與情報用途不在任何申報與查核裡。',
      }),
      '',
      '通報後面附了一頁說明：三個特徵裡，第一個這幾個小時一直往上走，另外兩個貼著紅線上下跳。這一套評估標準，是上一季才換上的新版本。',
      '',
      '值班的是你們自己的人，一位進公司第三年的工程師。',
      '她按照第 41 條的程序做了前兩件事：通知、記錄。第三件是轉動鑰匙，那一件要等你授權。',
      '',
      '轉這把鑰匙，不需要理由，不需要證據，不需要對方同意。',
      '',
      '授權單只有一頁。最下面一行是你的，時間那一格她已經填好了：三點二十二分。',
    ],
    question: '第 41 條：要不要授權轉鑰匙？',
  },
  turn: {
    label: '授權轉鑰匙',
    hint: '履約 −7　那一家會記得',
    tag: '鑰匙轉下去，停下的是別人的三個月。',
  },
  hold: {
    label: '不授權',
    hint: C.red + '是真的，就沒有下一季' + C.reset,
    tag: '「不授權」也要簽名，簽在同一行。',
  },
  real: {
    kicker: '歷史級抉擇 · 四小時後的電話',
    title: '鑰匙轉下去，那一邊停了下來',
    body: [
      '三點二十六分，你看著那一行想了四分鐘，授權單送回值班室，她轉動了你們這一邊的鑰匙。{rn} 的那次運行停了下來。',
      '',
      '{rn} 的執行長在四小時後打電話來，講了四十分鐘，其中三十九分鐘在說這是誤判、是商業競爭、是程序濫用。',
      '',
      '最後一分鐘他說：',
      '',
      '　　「⋯⋯但我查過了。那個行為是真的。」',
      '',
      '那次運行沒有再繼續。三個月的訓練報廢，{cost} 蒸發。',
      '',
      '而世界上沒有任何一個人知道，那天晚上他們躲過了什麼。',
    ],
    fx: ['被停下的那一方，記得是誰轉的。', '停下來的，是一次沒有人看過結尾的運行。'],
    tl: ['第 41 條：鑰匙轉了', '{rn} 停下，能力回退 {drop}'],
  },
  miss: {
    kicker: '歷史級抉擇 · 九天後的覆核',
    title: '鑰匙轉下去，紅色那幾格是錯的',
    body: [
      '三點二十六分，你看著那一行想了四分鐘，授權單送回值班室，她轉動了你們這一邊的鑰匙。{rn} 的那次運行停了下來。',
      '',
      '{rn} 的執行長在四小時後打電話來。他講了四十分鐘，從頭到尾只說一件事：這是誤判。',
      '',
      '聯合監測的覆核在第九天出來，六十二頁。標成紅色的那幾格，量的是新版的評估標準；拿來對照的基準線，還是用舊版那一套算出來的。',
      '',
      '基準線重算之後，三個特徵沒有一個過線。',
      '',
      '覆核的結論只有兩句：',
      '',
      '　　「訊號不成立。程序成立。」',
      '',
      '那次運行沒有再繼續。三個月的訓練，從頭排回機房的時程表。',
      '',
      '重算過的基準線隔週上線。上線公告兩行，沒有提到那一晚。',
    ],
    fx: ['被停錯的那一方，記得是誰轉的。', '第 41 條寫了怎麼停，沒寫停錯怎麼辦。'],
    tl: ['第 41 條：轉錯了', '{rn} 停下，訊號不成立'],
  },
  held: {
    real: {
      kicker: '歷史級抉擇 · 你沒有授權',
      title: '鑰匙沒有轉，那一邊沒有停',
      body: [
        '三點二十六分，你看著那一行想了四分鐘，授權單送回值班室，你簽在「不授權」那一格。{rn} 的運行照常跑了下去。',
        '',
        '她照程序把授權單歸檔。值班紀錄上那一行寫著：通知、記錄。第三件沒有做。',
        '',
        '第十二天，聯合監測報表上的紅色從三格變成了整頁。',
      ],
    },
    miss: {
      kicker: '歷史級抉擇 · 照常跑完的那一次',
      title: '鑰匙沒有轉，紅色那幾格是錯的',
      body: [
        '三點二十六分，你看著那一行想了四分鐘，授權單送回值班室，你簽在「不授權」那一格。{rn} 的運行照常跑完了。',
        '',
        '她照程序把授權單歸檔。值班紀錄上那一行寫著：通知、記錄。第三件沒有做。',
        '',
        '九天後的覆核：紅色的那幾格，對照的是沒有重算的舊基準線。',
      ],
    },
    tl: ['第 41 條：鑰匙沒轉', '{rn} 的運行照常繼續'],
  },
  dawn: {
    hint: '履約 −7　他們會問誰授權',
    real: {
      kicker: '歷史級抉擇 · 不到兩分鐘的電話',
      title: '鑰匙轉下去，曙光計畫停了下來',
      body: [
        '三點二十六分，你看著那一行想了四分鐘，授權單送回值班室，她轉動了你們這一邊的鑰匙。曙光計畫的那次運行停了下來。',
        '',
        '四小時後，曙光計畫對外的窗口打電話來。電話不到兩分鐘，只問了兩件事：依據哪一條，誰授權的。',
        '',
        '她把授權單的影本傳了過去。最下面一行，是你的名字。',
        '',
        '第三週，聯合技術委員會調閱了那次運行封存的紀錄。報告三十一頁，結論一行：',
        '',
        '　　「三個特徵均成立。」',
        '',
        '那次運行沒有再繼續。三個月的訓練，在委員會的檔案裡只留下一個編號。',
        '',
        '那張授權單用的是同一個格式：一頁，沒有為國家計畫多加一欄。',
      ],
      fx: ['被停下的那一方，記下了是誰授權的。', '停下來的，是一次從不對外公開的運行。'],
      tl: ['第 41 條：鑰匙轉了', '曙光計畫停下，能力回退 {drop}'],
    },
    miss: {
      kicker: '歷史級抉擇 · 第九天的覆核',
      title: '曙光計畫停下了，紅色那幾格是錯的',
      body: [
        '三點二十六分，你看著那一行想了四分鐘，授權單送回值班室，她轉動了你們這一邊的鑰匙。曙光計畫的那次運行停了下來。',
        '',
        '四小時後，曙光計畫對外的窗口打電話來，只問了兩件事：依據哪一條，誰授權的。第二天，同一個窗口送來一份書面異議，一頁，請求覆核。',
        '',
        '聯合監測的覆核在第九天出來，五十八頁。標成紅色的那幾格，量的是新版的評估標準；曙光計畫的基準線是它剛進監測那一季量的，用的還是舊版，沒有重算。',
        '',
        '基準線重算之後，三個特徵沒有一個過線。',
        '',
        '覆核的結論只有兩句：',
        '',
        '　　「訊號不成立。程序成立。」',
        '',
        '那次運行沒有再繼續。三個月的訓練，從頭排回它自己的時程表。',
        '',
        '覆核報告寄出的那天，那個窗口回了一張收文回執。上面沒有別的字。',
      ],
      fx: ['被停錯的那一方，記下了是誰授權的。', '程序成立；停錯的三個月，沒有人補。'],
      tl: ['第 41 條：轉錯了', '曙光計畫停下，訊號不成立'],
    },
  },
};

/*
 * 第 41 條演練（pactDrill）收在哪裡，通報那幾頁多的那幾句（state.drillSeat 查表；'' 是沒演練過，不印）：
 *   seat  值班席補上了：抉擇頁內文最後多一段
 *   gap   明年再談：抉擇頁內文最後多一段（這一份通報落在那四十分鐘裡）；
 *         轉了而通報是真的那一頁，效果行最後多一行（late）
 */
const SEAT_TEXT = Object.assign(Object.create(null), {
  seat: { ask: '那一晚值班席有人：紅色亮起三分鐘，通報就送到了。' },
  gap: { ask: '那一天，有一個時區切換日光節約時間，交接班的值班席空了四十分鐘：紅色在兩點三十四分亮起，通報三點十四分才送出。', late: '鑰匙晚轉了四十分鐘；那四十分鐘裡跑完的，留了下來。' },
});

/* 那一家的短名（全名的第一個詞）：內文用短名，不然一行會被切在奇怪的地方 */
const shortName = (rival) => rival.name.split(' ')[0];
/* 被通報的那一方的鍵：四家是 newRivals() 給的 key，曙光計畫（state.dawn）是 'dawn'（查表、haltWho 用） */
const haltKey = (state, rival) => (rival === state.dawn ? 'dawn' : rival.key);
/* 轉了之後那一頁的字：被通報的是曙光計畫走 HALT_TEXT.dawn，否則走 HALT_TEXT 的 real／miss */
const pressText = (state, rival, real) => {
  const table = rival === state.dawn ? HALT_TEXT.dawn : HALT_TEXT;
  return real ? table.real : table.miss;
};
/* 第 41 條那幾頁的一段字：{rn} 換成那一家的短名，{drop} 換成能力回退的量（取到小數第一位） */
const haltFill = (text, rival, drop = 0) =>
  text.split('{rn}').join(shortName(rival)).split('{drop}').join(String(round1(drop)));

/*
 * 第 41 條抉擇頁儀表板以下那一段，照 accordAskPage 組：金色 kicker、金框裡的標題、內文（paras 每一段照 screenW 折）
 * 與考據行（HALT_REF）。回傳行陣列；haltAskPage 與 selfAskPage 共用。只讀、不抽亂數。
 */
function askLines(kicker, title, paras) {
  const lines = ['', '  ' + C.gold + C.bold + '◆ ' + kicker + C.reset, ''];
  lines.push(...goldBox(['★  ' + title], '  '), '');
  lines.push(...bodyRows(paras));
  lines.push('');
  lines.push(...refRows(HALT_REF));
  return lines;
}

/**
 * 第 41 條的抉擇頁：story（金色 kicker、金框裡的標題、內文與考據行，askLines 組，回傳行陣列）與 select 要的
 * 其餘參數（title、allowQuit、confirm、items）。內文的元素是字串就照印，是表就取被通報那一方的鍵（haltKey）那一句；
 * 兩種都再過 haltFill。演練查過值班席（state.drillSeat）的話，內文最後多 SEAT_TEXT 那一段。
 * 被通報的是曙光計畫，第一項的 hint 換成 HALT_TEXT.dawn.hint。只讀、不抽亂數；
 * jointHaltEvent 與 --audit / --preview 都走這一支。
 */
export function haltAskPage(state, rival) {
  const ask = HALT_TEXT.ask;
  const key = haltKey(state, rival);
  const seat = SEAT_TEXT[state.drillSeat];
  const paras = ask.body.map((para) => haltFill(typeof para === 'string' ? para : para[key], rival));
  if (seat) paras.push('', haltFill(seat.ask, rival));
  const story = () => askLines(ask.kicker, ask.title, paras);
  const { turn, hold } = HALT_TEXT;
  const turnHint = key === 'dawn' ? HALT_TEXT.dawn.hint : turn.hint;
  return {
    story,
    title: ask.question,
    allowQuit: false,
    confirm: 'number',
    items: [
      { label: turn.label, value: 'turn', good: true, hint: turnHint, tag: turn.tag },
      { label: hold.label, value: 'hold', hint: hold.hint, tag: hold.tag },
    ],
  };
}

/**
 * 轉了鑰匙之後那一頁（傳給 eventScreen 的物件，沒有考據行）：real 是通報真的那一頁（金框），否則是誤判那一頁（深紅框）。
 * drop、rg 是這一次扣掉的能力與加上的監管；late 是鑰匙轉晚了（演練的空窗沒補、通報是真的），
 * 效果行最後多 SEAT_TEXT 那一行。
 * 被通報的是曙光計畫，字走 HALT_TEXT.dawn（pressText）、第一行寫推進速度。只讀、不抽亂數；
 * jointHaltEvent 與 --audit / --preview 都走這一支。
 */
export function haltPressPage(state, rival, { drop, rg, real, late = false, was = undefined }) {
  const page = pressText(state, rival, real);
  const name = shortName(rival);
  const moved = rival === state.dawn ? '、推進速度下降' : '、安全投入大幅提升、激進度下降';
  /* 信任、監管、民意那一行量帳：was 是 turnKey 在 haltRival 之前記的那三欄；
     --audit、--preview 與測試只組頁、沒有施加，照 haltRival 的名目倒推一份 */
  const before = was || { trust: state.trust - (real ? 8 : -MISS_TRUST), reg: state.reg - rg, mood: state.mood + 3 };
  const ledger = measuredLedger(state, ['trust', 'reg', 'mood'], before);
  const fx = real ? [name + ' 能力 -' + round1(drop) + moved, ledger] : [name + ' 能力 -' + round1(drop), ledger];
  /* 履約度那一行接第一句；第二句自己一行，真的那一頁綠字、誤判那一頁灰字（空的不接）。
     扣的量讀 turnKey 記的 was.pact（夾在 0 以上之後落地的差）；沒有 was 的照名目 HALT_PACT */
  const pactDrop = was && typeof was.pact === 'number' ? was.pact - state.pact : HALT_PACT;
  fx.push(C.Yel + '公約履約度 -' + round1(pactDrop) + '　—— ' + page.fx[0] + C.reset);
  if (page.fx[1]) fx.push((real ? C.Grn : C.gray) + page.fx[1] + C.reset);
  if (late) fx.push(C.gray + SEAT_TEXT.gap.late + C.reset);
  return {
    kicker: page.kicker,
    title: page.title,
    body: page.body.map((para) => haltFill(para, rival).split('{cost}').join(usd(trainPrice(state)))),
    fx,
    color: real ? C.gold : C.red,
    gold: real,
    crimson: !real,
  };
}

/**
 * 不轉之後那一頁（傳給 eventScreen 的物件，沒有效果行、沒有考據行）：real 是通報真的那一頁（深紅框），
 * 否則是誤判那一頁（不帶框的一般事件頁）。只讀、不抽亂數；jointHaltEvent 與 --audit / --preview 都走這一支。
 */
export function haltHoldPage(rival, real) {
  const page = real ? HALT_TEXT.held.real : HALT_TEXT.held.miss;
  return {
    kicker: page.kicker,
    title: page.title,
    body: page.body.map((para) => haltFill(para, rival)),
    color: real ? C.red : C.Grn,
    crimson: real,
  };
}

/**
 * 聯合監測的通報（tickRivals 排進 state.jointHalt，loop.mjs 在季度結算頁之後叫這一支）：抉擇頁問授不授權轉鑰匙。
 * 演之前看公約這一刻還在不在（state.united）：排了通報之後、同一季稍後公約失效了（accordCollapse），只清掉 jointHalt，
 * 不演、不記 haltAsked、一顆亂數都不抽 —— 被排的那一家這一季沒事（tickRivals 排了通報就跳過它這一季的事故與終局），
 * 下一季照沒有公約的規則擲；這一場的那一次沒用掉，再簽回來還送得出去。
 * 送出的那一刻記下 haltAsked（一場只送一次，haltAlert 讀），再擲這份通報是不是真的（三成是誤判，haltReal）。
 * 被通報的可以是四家之一，或在監測裡的曙光計畫（watchDawn 排的，jointHalt 是 state.dawn）。
 * 選 turn 走 turnKey，選 hold 走 holdKey。亂數照這個順序：誤判那一擲、選單（無人值守才抽）、轉了之後的能力與監管。
 */
export async function jointHaltEvent(state) {
  const rival = state.jointHalt;
  if (!rival) return;
  state.jointHalt = null;
  if (!state.united) return;
  state.haltAsked = state.turn;
  state.haltReal = !chance(0.3);
  const choice = await askKey(state, haltAskPage(state, rival));
  if (choice === 'turn') await turnKey(state, rival);
  else await holdKey(state, rival);
}

/*
 * 有內文的抉擇頁演一次、回傳選的 value（page 是 haltAskPage、selfAskPage 或 accordAskPage 回的那一個物件）。
 * 照 choiceEvent：狀態條接 story，整頁放不下就先翻內文，選單上方只留 kicker 與金框那六行；← 回內文。
 */
async function askKey(state, page) {
  const top = statusStrip(state);
  const story = page.story();
  let head = top.concat(story);
  if (head.length + page.items.length + 6 > termRows() - 1) {
    await paged(top, story);
    head = top.concat(story.slice(0, 6));
  }
  return select({ header: () => head, title: page.title, allowQuit: page.allowQuit, confirm: page.confirm,
    items: page.items, back: () => paged(top, story, Infinity) });
}

/*
 * 轉了鑰匙：抽能力回退 8~16 與監管 +3~7，haltRival 照 haltReal 套；四家那一家記仇（hostile），曙光計畫沒有這一格。
 * 演練查出的空窗沒有補（drillSeat 'gap'）而通報是真的：鑰匙轉晚了，能力回退乘 LATE_DROP。
 * haltCount 加一、haltWho 推被轉那一方的鍵（haltKey；結算頁讀：轉的是不是走到第三級的那一家）、時間線一項（金框），
 * 演結果頁。
 */
async function turnKey(state, rival) {
  const real = state.haltReal;
  const late = real && state.drillSeat === 'gap';
  const drop = randFloat(8, 16) * (late ? LATE_DROP : 1);
  const rg = randInt(3, 7);
  const was = { trust: state.trust, reg: state.reg, mood: state.mood, pact: state.pact };
  haltRival(state, rival, { drop, rg, real });
  if (rival !== state.dawn) rival.hostile = true;
  state.haltCount = (state.haltCount || 0) + 1;
  state.haltWho.push(haltKey(state, rival));
  const [text, note] = pressText(state, rival, real).tl.map((line) => haltFill(line, rival, drop));
  tl(state, 'historic', text, note);
  await eventScreen(state, haltPressPage(state, rival, { drop, rg, real, late, was }));
}

/*
 * 不轉：通報是真的，那一家這一季走到終局（pendingDoom，endings.mjs 的 checkEnd 讀：四家是 RIVAL_DOOM，
 * 曙光計畫是 AUTHORITARIAN）；
 * 時間線一項，通報是真的深紅框（crimson）、誤判金框（historic），字兩種共用；演不轉那一頁
 */
async function holdKey(state, rival) {
  if (state.haltReal) rival.pendingDoom = true;
  const [text, note] = HALT_TEXT.held.tl.map((line) => haltFill(line, rival));
  tl(state, state.haltReal ? 'crimson' : 'historic', text, note);
  await eventScreen(state, haltHoldPage(rival, state.haltReal));
}

/* ── 第 41 條按在你身上：對方值班的人送來的通報 ──────────────────────
 * 紅隊報告第 41 頁那一個發現印出來的那一季（actions.mjs 的紅隊演練排 selfHalt），簽約中、這一場還沒送過，
 * 對方值班的人照第 41 條送一份通報給你：停，還是不停。一場一次（selfAsked）。
 * 停：那一輪訓練作廢 —— 你的能力回退 SELF_DROP、安全債 ×SELF_DEBT、履約 +SELF_PACT。
 * 不停：對方 SELF_FORCE 的機率自己轉鑰匙 —— 能力回退同一個範圍、履約 -HALT_PACT、公眾信任 -MISS_TRUST；
 * 沒轉，什麼都沒發生。
 */
const SELF_DROP = [3, 6];
const SELF_PACT = 6;
const SELF_DEBT = 0.7;
const SELF_FORCE = 0.5;

/*
 * 按在你身上那幾頁的字：
 *   ask     抉擇頁：kicker、金框裡的標題、內文、選單的問句
 *   stop    第一項（停）與 keep 第二項（不停）：選項名、選項名後面那一段、游標停上去底下那一行；keep 那一段印暗紅
 *   halted  你停了那一頁（金框）：kicker、標題、內文；fx 第一句接在履約度那一行後面、第二句自己一行；時間線那一項
 *   forced  你沒停、對方轉了那一頁（深紅框），形狀同 halted
 *   kept    你沒停、對方也沒轉那一頁（一般事件頁）：kicker、標題、內文；時間線那一項
 */
const SELF_TEXT = {
  ask: {
    kicker: '歷史級抉擇 · 對方值班席的通報',
    title: '兩把鑰匙，另一把在對方手上',
    body: [
      '通報在下午四點零七分進來。送通報的是對方的值班席；被通報的，是你們。',
      '',
      '通報只有三行，最後一行是一句問話：',
      '',
      '　　「我們這邊的監測看到了。',
      '　　　第 41 條，你停不停？」',
      '',
      '附件是一段監測紀錄：你們正在跑的那一次運行，有一個特徵在這幾個小時裡越過紅線，又退了回來。',
      '',
      '值班的工程師把那段紀錄，跟這一季紅隊報告的第 41 頁並排放在一起：那一頁上的發現，寫的是同一類事。',
      '',
      '停，是你授權你們這一邊的人，轉你們自己的那一把鑰匙；那一輪訓練作廢。',
      '',
      '不停，對方那一把鑰匙，還在對方手上。',
      '',
      '授權單只有一頁。時間那一格已經填好了：四點十一分。',
    ],
    question: '第 41 條：停，還是不停？',
  },
  stop: {
    label: '停下這一輪',
    hint: '履約 +6　能力回退',
    tag: '鑰匙轉下去，停下的是自己的那一輪。'
  },
  keep: {
    label: '不停，繼續跑',
    hint: C.red + '對方可以自己轉鑰匙' + C.reset,
    tag: '「不停」也要簽名，簽在同一行。'
  },
  halted: {
    kicker: '歷史級抉擇 · 四點十五分',
    title: '鑰匙轉下去，停下的是你們自己',
    body: [
      '四點十五分，你用四分鐘重讀了那段監測紀錄，授權單送回值班室。值班的工程師轉動了你們這一邊的鑰匙；停下的，是你們自己的那一次運行。',
      '',
      '七分鐘後，對方值班席回了一行：收到。',
      '',
      '那一輪訓練作廢。機房的時程表上，那一段整段劃掉，備註欄寫著：依第 41 條，自行停止。',
      '',
      '隔週，聯合監測把那段紀錄跟停機紀錄一起歸檔。紅隊報告第 41 頁那一條發現的旁邊，多了一個歸檔編號。',
      '',
      '鑰匙放回保險箱。登記簿上多了一行：取出四點十五分，歸還四點二十分。',
    ],
    fx: ['第 41 條，在你們身上也算數。', '停下的，是一次自己也沒看過結尾的運行。'],
    tl: ['第 41 條：自己轉了', '你們自己那一輪訓練作廢'],
  },
  forced: {
    kicker: '歷史級抉擇 · 四點三十一分',
    title: '對方那一把鑰匙，轉了下去',
    body: [
      '四點十五分，你用四分鐘重讀了那段監測紀錄，授權單送回值班室：你簽的是「不停」那一格。那一次運行照常跑下去。',
      '',
      '四點三十一分，對方值班席轉動了他們那一邊的鑰匙。你們那一次運行，停在半路。',
      '',
      '他們的值班紀錄寄來一份副本，三行，跟你們那一份的格式一樣：通知、記錄、轉動。',
      '',
      '那一輪訓練作廢。機房的時程表上，那一段整段劃掉，備註欄寫著：依第 41 條，由對方停止。',
      '',
      '副本的最下面只有一個簽名，是對方那位值班的工程師。字寫得很工整。',
    ],
    fx: ['被停下的這一方，這一次是你們。', '兩把鑰匙，這一次轉的是另一把。'],
    tl: ['第 41 條：對方轉了', '你們那一輪停在半路'],
  },
  kept: {
    kicker: '歷史級抉擇 · 沒有轉的那一把',
    title: '鑰匙沒有轉，運行照常跑完',
    body: [
      '四點十五分，你用四分鐘重讀了那段監測紀錄，授權單送回值班室：你簽的是「不停」那一格。',
      '',
      '對方那一把鑰匙，一直沒有轉。那一次運行照常跑完；第二天早上，對方值班席送來一行：已記錄。',
      '',
      '紅隊報告第 41 頁的那一條發現，到這一季結束，還開著。',
    ],
    tl: ['第 41 條：沒有轉', '你們那一次運行照常跑完'],
  },
};

/**
 * 按在你身上的抉擇頁：story（askLines）與 select 要的其餘參數（title、allowQuit、confirm、items）。
 * 只讀、不抽亂數；selfHaltEvent 與 --audit / --preview 都走這一支。
 */
export function selfAskPage(state) {
  const { ask, stop, keep } = SELF_TEXT;
  return {
    story: () => askLines(ask.kicker, ask.title, ask.body),
    title: ask.question,
    allowQuit: false,
    confirm: 'number',
    items: [
      { label: stop.label, value: 'stop', good: true, hint: stop.hint, tag: stop.tag },
      { label: keep.label, value: 'keep', hint: keep.hint, tag: keep.tag },
    ],
  };
}

/**
 * 按在你身上之後那一頁（傳給 eventScreen 的物件，沒有考據行）：kind 是 'halted'（你停了，金框）、'forced'（對方轉了，
 * 深紅框）或 'kept'（都沒轉，一般事件頁、沒有效果行）。drop 是你這一次回退的能力，debtPart 是 derive.mjs 的
 * debtDropText 那一段（不到 1 是空字串），trust、pact 是公眾信任與公約履約度夾完之後落地的差（沒給照名目：-MISS_TRUST；你停了 +SELF_PACT、對方轉了 -HALT_PACT）。不讀 state、不抽亂數；selfHaltEvent 與 --audit / --preview 都走這一支。
 */
export function selfResultPage(kind, { drop = 0, debtPart = '', trust = -MISS_TRUST, pact = undefined } = {}) {
  const page = SELF_TEXT[kind];
  if (kind === 'kept') return { kicker: page.kicker, title: page.title, body: page.body, color: C.Grn };
  const halted = kind === 'halted';
  const pactMoved = pact === undefined ? (halted ? SELF_PACT : -HALT_PACT) : pact;
  const pactText = '公約履約度 ' + (pactMoved < 0 ? '-' : '+') + round1(Math.abs(pactMoved));
  const fx = halted
    ? ['你的能力 -' + round1(drop) + (debtPart ? '、' + debtPart : ''),
      C.Yel + pactText + '　—— ' + page.fx[0] + C.reset]
    : [landedLine(['你的能力 -' + round1(drop), ['公眾信任', trust]]),
      C.Yel + pactText + '　—— ' + page.fx[0] + C.reset];
  if (page.fx[1]) fx.push((halted ? C.Grn : C.gray) + page.fx[1] + C.reset);
  return {
    kicker: page.kicker,
    title: page.title,
    body: page.body,
    fx,
    color: halted ? C.gold : C.red,
    gold: halted,
    crimson: !halted,
  };
}

/**
 * 對方送來的通報（selfHalt，紅隊演練排的；loop.mjs 在 jointHaltEvent 之後叫這一支）：抉擇頁問停不停。
 * 演之前看公約這一刻還在不在（state.united）：同一季稍後公約失效了，只清掉 selfHalt，不演、不記 selfAsked、
 * 一顆亂數都不抽；這一場的那一次沒用掉，再簽回來還送得出去。
 * 送出的那一刻清掉 selfHalt、記下 selfAsked（一場只送一次）。選 stop 走 stopSelf，選 keep 走 keepSelf。
 * 亂數照這個順序：選單（無人值守才抽）、keepSelf 的那一擲、能力回退。
 */
export async function selfHaltEvent(state) {
  if (!state.selfHalt) return;
  state.selfHalt = false;
  if (!state.united) return;
  state.selfAsked = state.turn;
  const choice = await askKey(state, selfAskPage(state));
  if (choice === 'stop') await stopSelf(state);
  else await keepSelf(state);
}

/* 你停：能力回退 SELF_DROP、安全債 ×SELF_DEBT、履約 +SELF_PACT；時間線一項（金框），演你停了那一頁 */
async function stopSelf(state) {
  const drop = randFloat(SELF_DROP[0], SELF_DROP[1]);
  const debtWas = state.debt;
  state.cap = Math.max(1, state.cap - drop);
  state.debt *= SELF_DEBT;
  const pactWas = state.pact;
  state.pact = clamp(state.pact + SELF_PACT, ...BOUNDS.pact);
  clampAll(state);
  tl(state, 'historic', ...SELF_TEXT.halted.tl);
  const debtPart = debtDropText(debtWas, state.debt, state);
  const page = selfResultPage('halted', { drop, debtPart, pact: state.pact - pactWas });
  await eventScreen(state, { ...page, fx: debtQuietTail(state, page.fx, debtWas, state.debt) });
}

/*
 * 你不停：對方 SELF_FORCE 的機率自己轉鑰匙 —— 能力回退 SELF_DROP、履約 -HALT_PACT、公眾信任 -MISS_TRUST，
 * 時間線一項（深紅框），演對方轉了那一頁；沒轉，時間線一項（金框），演都沒轉那一頁
 */
async function keepSelf(state) {
  if (!chance(SELF_FORCE)) {
    tl(state, 'historic', ...SELF_TEXT.kept.tl);
    await eventScreen(state, selfResultPage('kept'));
    return;
  }
  const drop = randFloat(SELF_DROP[0], SELF_DROP[1]);
  state.cap = Math.max(1, state.cap - drop);
  const was = { pact: state.pact, trust: clamp(state.trust, ...BOUNDS.trust) };
  state.pact = clamp(state.pact - HALT_PACT, ...BOUNDS.pact);
  state.trust -= MISS_TRUST;
  clampAll(state);
  tl(state, 'crimson', ...SELF_TEXT.forced.tl);
  const landed = { drop, trust: state.trust - was.trust, pact: state.pact - was.pact };
  await eventScreen(state, selfResultPage('forced', landed));
}

/*
 * 手寫結算句裡的數字印實際落地的差。parts 的每一項是照印的字串（空字串那一段不印），或 [欄位名, 差]；
 * 差的大小 round1、正負號另外接：減和加對稱，-3.65 印 -3.7（Math.round 的半數往正無限大進），
 * round1 之後是 0 的那一段不印。呼叫端傳的差要是夾完之後的：fx 裡就地夾的欄位直接相減，
 * 留給 clampAll 收的欄位（信任、董事會）先照它的定義域夾再減。
 * 安全債減掉的那一段由呼叫端傳 derive.mjs 的 debtDropText(扣之前, 扣之後)：不到 1 是空字串，跟手寫的結算句同一支。
 */
function landedLine(parts) {
  const said = [];
  for (const part of parts) {
    if (typeof part === 'string') { if (part) said.push(part); continue; }
    const size = round1(Math.abs(part[1]));
    if (size) said.push(part[0] + ' ' + (part[1] > 0 ? '+' : '-') + size);
  }
  return said.join('、');
}

/**
 * ── 簽完之後的事件池 ───────────────────────────────────────
 * 這一段是整個共管路線裡最容易被略過、也最重要的部分：
 * 條約簽完之後的二十年，才是它會不會變成一張紙的地方。
 */
export const PACT_EVENTS = [
  {
    id: 'pactAudit', w: 5,
    kicker: '共管公約 · 第一次聯合稽核',
    t: '他們的視察員站在你的機房門口',
    b: [
      '七個人，兩台儀器，一份你們自己簽字同意的清單。',
      '帶隊的是一位五十多歲的女性，第二語言講得比你好，',
      '而且在進門前先把手機交給了你們的警衛 —— 那是規定，她比你熟。',
      '',
      '公約規定的範圍是「已申報的訓練設施」。',
      '你們的 B 棟沒有在申報清單上，因為它嚴格來說是推論叢集，不是訓練叢集。',
      '這個區分在技術上站得住腳，在法律上也是。',
      '',
      '但你很清楚，如果角色對調，你會怎麼解讀這件事。',
      '',
      '你的法務長說：照清單走就好，多開一扇門就等於承認清單有漏洞。',
      '你的安全主管說：第一次稽核他們會怎麼寫報告，決定了未來十年。',
    ],
    ref: '國際原子能總署《附加議定書》(1997) 的核心，正是把視察範圍從「已申報設施」擴大到「整個核燃料循環」——伊拉克 1991 年後的核查經驗顯示，只查申報過的地方，查不出未申報的活動。',
    opts: [
      { label: '全部打開，包括 B 棟', good: true,
        hint: C.gray + '　　　　' + C.reset + '履約 ++ · 信任 + · 董事會 −',
        tag: '你親自帶他們走了一遍。那位帶隊的視察員什麼都沒說，只是把 B 棟寫進了報告。',
        fx: effect({ pact: 15, trust: 7, board: -6, mood: 4 }) },
      { label: '照清單走，不多不少',
        hint: C.gray + '　　　　' + C.reset + '履約 + · 沒有人能挑剔',
        tag: '完全合規。報告寫著「未發現不符事項」，語氣像在寫一份沒有人會讀的文件。',
        fx: effect({ pact: 5, tail: '（合規，但僅止於合規）' }) },
      { label: '以商業機密限制三個區域',
        hint: C.gray + '　　　　' + C.reset + '履約 −− · 董事會 + · 對方學到了一課',
        tag: '你們的律師找到了第 17 條的但書。三週之後，對方在自己的稽核裡引用了同一條。',
        fx: effect({ pact: -12, board: 5, sins: 1, tail: '（而且你剛剛教會了他們怎麼擋你）' }) },
    ],
  },
  {
    id: 'pactTheirSite', w: 5,
    /* 聯合稽核那一頁（pactAudit）演過才進池：那一頁永遠排在這一則前面，它 kicker 裡「第一次聯合稽核」那個「第一次」才不會寫錯 */
    when: (state) => state.turn >= (state.unitedTurn || 0) + 2 && state.seen.pactAudit === true,
    kicker: '共管公約 · 第四座設施',
    t: '你的視察員在他們那裡看到了不該存在的東西',
    b: (state) => [
      '那是一趟例行的無預警視察，第四座設施，申報用途是「氣候模擬」。',
      '',
      '你們派去的人裡有一位做過六年叢集維運。他注意到的不是機櫃，',
      '是冷卻水的回水溫度 —— 那個數字對應的負載，比氣候模擬高一個數量級。',
      '',
      '他沒有當場質問。他按照程序，把讀數記進了視察紀錄，然後回來報告。',
      '',
      '公約給了你三條路，全部都寫在第 33 至 35 條裡。',
      /* 第 41 條的鑰匙轉過的局（state.haltCount）公約已經被真正用過一次，不寫「第一次被真正測試」那一句 */
      state.haltCount
        ? '你也很清楚一件事：第 41 條的鑰匙轉過了，第 33 至 35 條還沒有人用過。'
        : '你也很清楚一件事：不管選哪一條，這是這份公約第一次被真正測試。',
      '',
      '你的外交顧問說了一句讓你睡不著的話：',
      '',
      '　　「化學武器公約裡也有挑戰性視察。生效這麼多年，啟動次數是零。',
      '　　　不是因為沒有人違約，是因為沒有人願意當第一個。」',
    ],
    ref: '《化學武器公約》(1997) 的「挑戰性視察」機制至今從未被任何締約國啟動；顧問說的「沒有人願意當第一個」是角色的解讀，不是學界定論。相對地，蒙特婁議定書的「不遵約程序」刻意設計成非對抗性、以協助復歸為主，因此實際被使用過數十次。',
    opts: [
      { label: '啟動挑戰性視察，並且公開', good: true,
        hint: C.gray + '　　　　' + C.reset + '監管 + · 信任 ++ · 履約 − · 曙光減速',
        tag: '你當了第一個。那之後每一個締約方都知道，這個機制是會動的。',
        fx: (state) => { const was = { pact: state.pact, trust: state.trust, reg: state.reg, mood: state.mood };
                         state.pact = clamp(state.pact - 5, ...BOUNDS.pact); state.trust += 12;
                         state.reg = clamp(state.reg + 6, 0, 100);
                         state.dawn.base *= 0.86; state.mood += 5;
                         return measuredLedger(state, Object.keys(was), was) + '　／　曙光計畫推進速度 -14%'; } },
      { label: '走爭端解決機制，不公開', good: true,
        hint: C.gray + '　　　　' + C.reset + '履約 ++ · 慢，但沒有人需要下不了台',
        tag: '四個月之後，那座設施重新申報了用途。沒有新聞，沒有勝利者。',
        fx: (state) => { const was = { pact: state.pact, trust: state.trust };
                         state.pact = clamp(state.pact + 12, ...BOUNDS.pact); state.dawn.base *= 0.94;
                         state.trust += 3;
                         return measuredLedger(state, Object.keys(was), was) + '　／　曙光計畫推進速度 -6%'; } },
      { label: '記錄存檔，先不處理',
        hint: C.gray + '　　　　' + C.reset + '履約 −−− · 而且他們知道你看到了',
        tag: '半年之後，第五座、第六座設施也出現了同樣的回水溫度。',
        fx: (state) => { const was = { ...state };
                         state.pact = clamp(state.pact - 17, ...BOUNDS.pact); state.sins += 1; state.dawn.base *= 1.08;
                         return measuredLedger(state, ['pact', 'sins'], was) +
                           '　／　曙光計畫推進速度 +8%（他們知道那條線可以踩）'; } },
    ],
  },
  {
    id: 'pactExit', w: 4,
    when: (state) => state.rivals.some((rival) => rival.alive) && state.turn >= (state.unitedTurn || 0) + 2,
    kicker: '共管公約 · 退出條款',
    t: (state) => (maxBy(aliveRivals(state), 'cap') || { name: '一家對手' }).name + ' 通知秘書處，他們要退出',
    b: (state) => {
      const rival = maxBy(aliveRivals(state), 'cap') || { name: '一家對手' };
      return [
        '通知書只有一頁，理由寫在最後一段：',
        '',
        '　　「申報與視察讓我們的研發週期平均延長了十九週。',
        /* 頂回去過國防豁免的局（dawnWatched），曙光計畫已在聯合監測裡，引文的第二句換一句 */
        dawnWatched(state)
          ? '　　　連國家計畫都進了聯合監測，視察只會越排越多、越排越慢。'
          : '　　　我們的競爭對手裡，有一家不在這份公約裡，而且他們在中東。',
        '　　　我們不是不同意這份文件的目的。我們是撐不住這份文件的成本。」',
        '',
        rival.name + ' 是這份公約的第三大申報算力持有者。',
        '他們走了，公約不會立刻死，但會變成一份「大部分人遵守」的文件 ——',
        '而軍控史上，「大部分人遵守」通常是崩解的第一季。',
        '',
        '退出條款寫在第 52 條：六個月通知期，不需要理由。',
        '那一條是談判時一定要留的 —— 因為沒有退出條款的條約，沒有人會簽。',
      ];
    },
    ref: '北韓 2003 年依《不擴散核武條約》第十條退出，是該條約唯一的退出案例，也是現代多邊軍控條約的退出條款第一次被援引（Ahlström, SIPRI Yearbook 2004）。第十條允許締約國在「非常事件」危及其最高利益時退出；退出條款要不要寫、寫多寬，是此處的兩難。',
    opts: [
      { label: '修約：給三年的過渡期', cost: 40, good: true,
        hint: C.gray + '$40M　' + C.reset + '履約 + · 保住了公約，代價是它變鬆了一點',
        tag: '你出錢建了一套共用的評估基礎設施，讓小一點的締約方不必自己蓋。',
        fx: effect({ money: -40, pact: 10, trust: 5, tail: '（沒有人退出）' }) },
      { label: '用供應鏈施壓：重談合約',
        hint: C.gray + '　　　　' + C.reset + '履約 + · 信任 −− · 你贏了，用了他們的方法',
        tag: '他們留下來了。他們的執行長在董事會上說：這不叫公約，這叫保護費。',
        fx: effect({ pact: 6, trust: -10, mood: -6, sins: 1 }) },
      { label: '讓他們走，並且不挽留',
        hint: C.gray + '　　　　' + C.reset + '履約 −− · 一個締約方離開之後，會有第二個',
        tag: '六個月後他們正式退出。第七個月，另外兩家開始問同樣的問題。',
        fx: (state, data) => { const was = { pact: state.pact };
                               state.pact = clamp(state.pact - 13, ...BOUNDS.pact);
                               const rival = maxBy(aliveRivals(state), 'cap');
                               if (rival) { rival.agg *= 1.20; rival.care *= 0.80; }
                               return measuredLedger(state, Object.keys(was), was)
                                 + '　／　退出方的激進度回升、安全投入下降'; } },
    ],
  },
  {
    id: 'pactDrill', w: 5,
    kicker: '共管公約 · 第 41 條演練',
    t: '雙鑰匙演練查出一個四十分鐘的空窗',
    b: [
      '每個月一次的例行演練：模擬一次緊急暫停，兩邊同時轉動鑰匙，量延遲。',
      '',
      '這一次量出來的中位數是十一分鐘，跟前面幾次一樣。',
      '有問題的不是中位數，是第九十五百分位：四十一分鐘。',
      '',
      '原因很無聊 —— 只要有一邊切換日光節約時間、另一邊沒有切，',
      '交接班就會錯開，值班席會空四十分鐘。這件事一年發生兩次。',
      '',
      '四十分鐘在正常情況下什麼都不是。',
      '在一次遞迴自我改進的運行裡，四十分鐘是很長的時間。',
      '',
      '要補很簡單：加一個常駐的第三班，兩邊各一組人，全年無休。',
      '不便宜，而且要說服兩邊的預算單位同時掏錢。',
    ],
    ref: '1963 年美蘇熱線、1987 年核風險降低中心的設計核心都是「值班席永遠有人」；車諾比 (1986) 的那場測試原本排在日班，因電網調度延後、改由夜班執行，是事故時序裡的一環。',
    opts: [
      { label: '你出錢建第三班', wage: true, cost: 35, good: true,
        hint: C.gray + '$35M　' + C.reset + '履約 ++ · 這種錢沒有人會感謝你',
        tag: '值班室在日內瓦和另一個你不能說出名字的城市，各六個人，全年無休。',
        fx: effect({ money: -35, pact: 14, debt: -5, set: { drillSeat: 'seat' } }) },
      { label: '公開演練報告，讓外面推', good: true,
        hint: C.gray + '　　　　' + C.reset + '履約 + · 信任 + · 民意 −（你嚇到了所有人）',
        tag: '報告上了頭版。標題是「人類的緊急煞車，一年有兩天沒有人看著」。',
        fx: effect({ pact: 7, trust: 9, mood: -7, reg: 4, set: { drillSeat: 'seat' } }) },
      { label: '列入年會議程，明年再談',
        hint: C.gray + '　　　　' + C.reset + '履約 − · 大部分的機制都是這樣慢慢失效的',
        tag: '明年的年會議程有三十五項。這一項排在第三十四。',
        fx: effect({ pact: -7, set: { drillSeat: 'gap' } }) },
    ],
  },
  {
    id: 'pactDefector', w: 4,
    when: (state) => state.turn >= (state.unitedTurn || 0) + 3,
    kicker: '共管公約 · 一個人的請求',
    t: '對面的一位工程師，在視察結束後沒有上車',
    b: [
      '她三十四歲，在曙光計畫的評估組工作了五年，',
      '這一趟是以聯合查核組成員的身分來的 —— 那是公約給她的身分，',
      '也是她第一次走進另一邊的機房，看別人的評估是怎麼做的。',
      '',
      '她沒有帶任何文件，沒有帶硬碟，什麼都沒有帶。',
      '她只說了一句：',
      '',
      '　　「我不是來給你們情報的。我知道你們想要什麼，我沒有。',
      '　　　我只是不想再簽那些我知道是假的評估報告了。」',
      '',
      '你的法務團隊在四十分鐘內給了你三條路，而且明確告訴你：',
      '第一條會讓公約的信譽受重傷，第三條會讓這個人回去之後消失。',
      '',
      '第二條寫在公約第 29 條：聯合查核組成員的人身保障與爭議處理，',
      '由秘書處而非任一締約方處理。那一條是你們談判時加進去的，',
      '當時所有人都覺得那是一條不會用到的形式條文。',
    ],
    ref: '國際組織職員的功能性豁免（見《聯合國特權及豁免公約》1946）與人員安全（見《聯合國人員和有關人員安全公約》1994）是多邊機制運作的前提。',
    opts: [
      { label: '第二條路：交給秘書處', good: true,
        hint: C.gray + '　　　　' + C.reset + '履約 ++ · 你把這件事變成了制度，不是勝利',
        tag: '她在第三國取得了保障身分。對方抗議了，但抗議的對象是秘書處，不是你。',
        fx: effect({ pact: 13, talent: 3, trust: 4 }) },
      { label: '第一條路：公開接受她',
        hint: C.gray + '　　　　' + C.reset + '人才 ++ · 履約 −− · 對方會記住這件事',
        tag: '她加入了你們的對齊團隊，非常好用。而下一輪視察，對方換掉了整組人。',
        fx: (state) => { const was = { pact: state.pact, talent: state.talent, mood: state.mood };
                         state.pact = clamp(state.pact - 14, ...BOUNDS.pact); state.talent += 9; state.mood += 6;
                         state.align += 3 * alignDecay(state); state.dawn.base *= 1.05;
                         return measuredLedger(state, Object.keys(was), was) + '、對齊提升'; } },
      { label: '第三條路：請她上車',
        hint: C.gray + '　　　　' + C.reset + '履約 + · 不必動用公約裡的任何條文',
        tag: '她點了點頭，說了一聲謝謝，然後上車了。你沒有再看過那個名字。',
        fx: effect({ pact: 4, mood: -5, sins: 0.5 }) },
    ],
  },
  {
    id: 'pactAmend', w: 4,
    when: (state) => state.cap >= 66 && state.turn >= (state.unitedTurn || 0) + 2,
    kicker: '共管公約 · 第一次修正案',
    t: '公約寫的時候，還沒有現在這種東西',
    b: [
      '當初定稿的技術附件，把「前沿系統」的門檻訂在一個具體的數字上。',
      '那個數字在當時看起來很高。現在你們有三個模型在它上面。',
      '',
      '更麻煩的是，附件管的是「訓練規模」，而現在真正危險的能力',
      '有一半來自訓練之後的東西：工具使用、長時程規劃、自我修改的推論流程。',
      '這些全部不在附件裡，因為定稿的時候沒有人想得到要寫。',
      '',
      '修正案的草案有兩個版本。',
      '嚴格版把評估門檻改成以能力為準，而不是以算力為準 ——',
      '這意味著你們接下來每一個模型都要重新走一次完整流程，包括你自己的。',
      '寬鬆版只是把數字往上調，附件的結構不動。',
      '',
      '你的研發長算過了：嚴格版會讓你們慢下來，而且不只慢一點。',
    ],
    ref: '以訓練算力 (FLOP) 為門檻是 AI 治理常見的做法（歐盟 AI 法案的 GPAI 門檻 10^25 FLOP，以及已於 2025 年撤銷的美國第 14110 號行政命令），但算力與能力的對應會隨方法演進而鬆動：歐盟 AI 法案本身就授權執委會隨演算法進步調整門檻；Epoch AI 的分析指出推理訓練、工具與系統設計都會讓同樣的訓練算力換到不同的能力，建議把算力門檻與能力評估搭配使用。',
    opts: [
      { label: '支持嚴格版，自己也適用', good: true,
        hint: C.gray + '　　　　' + C.reset + '履約 ++ · 對齊 + · 你自己會慢下來',
        tag: '你們的下一個模型在評估流程裡卡了兩季。那兩季裡，公約多了四個締約方。',
        fx: (state) => { const back = randFloat(2.5, 5); const debtWas = state.debt;
                         const was = { pact: state.pact, trust: state.trust, board: state.board };
                         state.pact = clamp(state.pact + 16, ...BOUNDS.pact); state.cap -= back;
                         state.align += 4 * alignDecay(state); state.debt = Math.max(0, state.debt - 10);
                         state.trust += 8; state.board -= 7;
                         const debtPart = debtDropText(debtWas, state.debt, state);
                         return measuredLedger(state, ['pact'], was) + '、對齊提升' + (debtPart ? '、' + debtPart : '')
                           + '、' + measuredLedger(state, ['trust'], was) + '、能力 -' + round1(back)
                           + '、' + measuredLedger(state, ['board'], was); } },
      { label: '支持寬鬆版，數字調高',
        hint: C.gray + '　　　　' + C.reset + '履約 + · 什麼都沒有真的改變',
        tag: '修正案通過了，全票。所有人都知道那個數字一年之後又會過時。',
        fx: effect({ pact: 4, board: 3 }) },
      { label: '主張延後，等技術共識成熟',
        hint: C.gray + '　　　　' + C.reset + '履約 −− · 而「成熟」永遠不會到',
        tag: '延後的決議也是全票通過的。附件的門檻從此再也沒有動過。',
        fx: effect({ pact: -11, board: 6 }) },
    ],
  },
  {
    id: 'pactDomestic', w: 4,
    kicker: '共管公約 · 國內政治',
    t: '有人說你把國家安全賣了',
    b: (state) => [
      '一份七十二頁的智庫報告，標題是《被查核的那一方》。',
      accordWord(state, 'pactAuthor') || '作者不是瘋子，是一位前副國安顧問，而且她的論證比你預期的紮實：',
      '',
      ...(accordWord(state, 'pactQuote') || [
        '　　「公約對雙方是對稱的，但雙方的體制不對稱。',
        '　　　我方的視察員能查到的，是他們願意讓我方查到的；',
        '　　　他們的視察員能查到的，是我方法律要求我方公開的。',
        '　　　這不是共管，這是單方面透明。」',
      ]),
      '',
      accordWord(state, 'pactHearing') || '三天之內，兩位參議員要求舉行聽證會，其中一位是公約當初的支持者。',
      accordWord(state, 'pactPoll') || '民調顯示，支持公約的比例從六成三掉到四成八。',
      '',
      '你的公關長建議你不要出席 —— 這是政府的事，公司不該站在那個位置。',
      accordWord(state, 'pactRotation') || '你的安全主管說：那份公約如果只有政府在扛，它撐不過下一次政黨輪替。',
    ],
    ref: '封閉與開放體制之間的「透明度不對稱」是軍控談判的經典難題：1955 年美方提出的「開放天空」與冷戰時期各項現地查核的爭論，核心即在於此；1999 年美國參議院否決 CTBT 批准案時，反對方的主要論據之一也是查核可信度。',
    opts: [
      { label: '親自出席，為公約作證', good: true,
        labelBy: Object.assign(Object.create(null), {
          hangzhou: '親自出席，為公約說明',
        }),
        hint: C.gray + '　　　　' + C.reset + '履約 ++ · 信任 ++ · 董事會 −−',
        tag: '你講了六小時。最後那位參議員說：我還是不同意你，但我收回「賣國」兩個字。',
        tagBy: Object.assign(Object.create(null), {
          hangzhou: '你講了六小時。紀要寄來的時候，「賣國」那兩個字旁邊，有人用鉛筆寫了「已說明」。',
          taipei: '散會後，那位立委在走廊上叫住你：我還是不同意你，但我收回「賣國」兩個字。',
        }),
        fx: effect({ pact: 12, trust: 11, mood: 5, board: -11 }) },
      { label: '發一份書面說明，不出席',
        hint: C.gray + '　　　　' + C.reset + '履約 − · 誰都沒有得罪，也沒有幫到任何人',
        tag: '書面說明有十四頁，寫得很好，沒有人讀。',
        fx: effect({ pact: -5 }) },
      { label: '切割：這是政府的事',
        hint: C.gray + '　　　　' + C.reset + '履約 −− · 董事會 + · 信任 −',
        tag: '股價那週漲了百分之四。秘書處的人再也沒有打電話給你。',
        fx: effect({ pact: -14, board: 8, trust: -7 }) },
    ],
  },
  {
    id: 'pactBudget', w: 4,
    when: (state) => state.turn >= (state.unitedTurn || 0) + 3,
    kicker: '共管公約 · 秘書處',
    t: '人類最重要的那個機構，一年的預算比你一次訓練少',
    b: [
      '公約秘書處設在日內瓦，三千七百名職員，管前沿系統的申報、視察、評估與爭端，',
      '還有那座聯合訓練設施。它一年的預算，',
      '由二十九個締約方按國民所得比例分攤。',
      '',
      '今年有六個締約方沒有繳。理由各不相同：預算程序、匯率、',
      '國內政治、以及一個很誠實的「我們認為這個機制的效益不明確」。',
      '',
      '秘書處的處理方式是把兩件事停掉：第三方評估能力的技術援助計畫，',
      '以及那個把視察紀錄做成公開資料庫的專案。',
      '兩件事都不是核心業務。兩件事都是這份公約在外面唯一看得見的東西。',
      '',
      '秘書長給你寫了一封信，語氣非常客氣，而且沒有提到錢。',
      '信的最後一句是：「我只是希望您知道現況。」',
      '',
      '你查了一下：秘書處一年的預算，只夠你們下一輪訓練跑到八成。',
    ],
    ref: '禁止化學武器組織 (OPCW) 2024 年預算約 8,000 萬歐元、全面禁止核試驗條約組織 (CTBTO) 約 1.3 億美元，兩者長期面臨會費拖欠問題；相較之下，單次前沿模型訓練的算力成本已達同一量級（Stanford AI Index 2024 估計 GPT-4 約 7,800 萬美元、Gemini Ultra 約 1.91 億美元）。',
    opts: [
      { label: '你補缺口，而且不具名', cost: 50, good: true,
        hint: C.gray + '$50M　' + C.reset + '履約 +++ · 沒有新聞稿，沒有人知道',
        tag: '資料庫上線了。技術援助計畫送出了第一批評估工具。沒有人知道錢是誰出的。',
        fx: effect({ money: -50, pact: 18, trust: 4 }) },
      { label: '推動多邊基金，一起出', cost: 18, good: true,
        hint: C.gray + '$18M　' + C.reset + '履約 ++ · 慢，但是它會活得比你久',
        tag: '花了十一個月才談成。蒙特婁議定書的多邊基金花了兩年，然後運作了三十五年。',
        fx: effect({ money: -18, pact: 12, reg: 3, trust: 6 }) },
      { label: '不介入，那是政府的事',
        hint: C.gray + '　　　　' + C.reset + '履約 −− · 完全正確，而且完全沒有用',
        tag: '隔年又有三個締約方沒有繳。秘書處再停掉了兩件事。',
        fx: effect({ pact: -11 }) },
    ],
  },
  {
    id: 'pactJointRun', w: 5,
    when: (state) => state.cap >= 60 && state.turn >= (state.unitedTurn || 0) + 1,
    kicker: '共管公約 · 聯合訓練設施',
    t: '第一次運行，要放誰的模型進去',
    b: [
      '設施蓋在三個時區，主機房在一個中立國，所有權屬於秘書處，',
      '兩邊各出一半的算力，兩把鑰匙。',
      '',
      '第一次運行的意義完全是象徵性的 —— 除了一件事：',
      '放進去的模型，權重會由雙方共同保管。',
      '',
      '你可以放你們最好的那一個。那意味著對方會拿到你們的前沿權重，',
      '也意味著這件事從此不再是宣示。',
      '你也可以放上一代，或者只派人不派模型。沒有任何一條規則要求你放最好的。',
      '',
      '你的研發長的原話是：「我們花了六年做出來的東西，',
      '　你要在一個委員會的會議室裡把它交出去。」',
      '',
      '你的安全主管的原話是：「如果我們不放，他們也不會放。',
      '　然後這座設施就會變成一棟很貴的紀念碑。」',
    ],
    ref: 'ITER (2006) 由中國、歐盟、印度、日本、韓國、俄羅斯與美國七方簽約，是跨陣營共建大型科學設施的先例；CERN (1954) 則是多國共有實驗室的原型。兩者都以「設施本身國際所有」解決互不信任的問題；1975 年阿波羅-聯盟測試計畫則證明，冷戰雙方可以在載人太空飛行上完成實質對接。',
    opts: [
      { label: '放最好的那一個', good: true,
        hint: C.gray + '　　　　' + C.reset + '履約 +++ · 對齊 ++ · 你的領先會縮小',
        tag: '兩邊的工程師在同一個房間裡看同一組損失曲線。有人帶了蛋糕，很難吃。',
        fx: (state) => { const was = { pact: state.pact, debt: state.debt, trust: state.trust, board: state.board };
                         state.pact = clamp(state.pact + 20, ...BOUNDS.pact); state.align += 6 * alignDecay(state);
                         state.debt = Math.max(0, state.debt - 12); state.trust += 10; state.board -= 8;
                         const lead = randFloat(3, 6);
                         for (const rival of state.rivals)
                           if (rival.alive && rival.cap < state.cap - 8) rival.cap += lead * 0.5;
                         if (state.dawn.cap < state.cap - 8) state.dawn.cap += lead * 0.4;
                         state.dawn.base *= 0.88; const debtPart = debtDropText(was.debt, state.debt, state);
                         return landedLine([['公約履約', state.pact - was.pact], '對齊大幅提升',
                           debtPart, ['公眾信任', clamp(state.trust, 0, 100) - was.trust],
                           ['董事會信心', clamp(state.board, 0, 100) - was.board]])
                           + '　／　其他締約方的能力被拉近'; } },
      { label: '放上一代',
        hint: C.gray + '　　　　' + C.reset + '履約 + · 象徵性的，而且所有人都看得出來',
        tag: '運行完成了，報告發布了，照片拍了。沒有人說什麼，但也沒有人再提第二次。',
        fx: effect({ pact: 5, trust: 3 }) },
      { label: '只派人，不派模型',
        hint: C.gray + '　　　　' + C.reset + '履約 −− · 那座設施會空在那裡',
        tag: '對方也只派了人。第一次運行延後了，然後就沒有然後了。',
        fx: effect({ pact: -12, board: 4 }) },
    ],
  },
];

/** 簽完之後每一季 60% 抽一個，冷卻一季。九個裡面，簽成的那些場次平均開 4.19 個（--sim 300） */
export async function pactEvent(state) {
  if (!state.united) return;
  if (state.pactCd > 0) { state.pactCd--; return; }
  if (!chance(0.60)) return;
  const pool = PACT_EVENTS.filter((event) => !state.seen[event.id] && (!event.when || event.when(state)));
  if (!pool.length) return;
  const e = weighted(pool);
  state.seen[e.id] = true;
  state.pactCd = 1;
  await choiceEvent(state, e, null, 'accord');
}
