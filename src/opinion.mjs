import { levelOf, LEVELS, worldCap } from './core/levels.mjs';
import { moodWord, STAGE_NAMES, stageName, stageOpened, STAGES } from './core/tables.mjs';
import { C, chance, clamp, pick, round0, round1 } from './core/util.mjs';
import { clampAll, gapOf, readiness, repriceRun, revenueInflation, say, taipeiPhaseOf } from './derive.mjs';
import { effect } from './events.mjs';
import { flavorNews } from './events/event-pack-1.mjs';
import { chose } from './memory.mjs';
import { eventScreen } from './screens.mjs';
import { tl } from './timeline.mjs';

/* ═══════════ 公眾輿論 ═══════════
 * 外面的世界怎麼看你。這個檔案裝了兩個互相牽動的系統：
 *   民意      publicTick / PUBLIC_EVENTS，掛在 state.mood 與 state.trust
 *   公司地位  statureOf / STAGE_EVENTS / STAGE_BODY / stagePage / checkStage，掛在 state.stage ——
 *             地位會回頭影響被動營收與請得動誰
 * 另外 checkLevelUp 處理「全世界最強的模型跨過一級」時世界的反應。
 *
 * 查表本身（民意的 moodWord、地位的門檻 STAGES 與按開局換的名字 STAGE_NAMES／stageName）在 core/tables.mjs ——
 * 它們是查表，而且儀表板也要用，放在這裡會讓 dashboard 反過來 import 規則層。
 */

/**
 * 民意每季自己會動：
 *   能力躍進太快 + 對齊落差大 + 事故 → 恐懼上升
 *   奇蹟般的成果 → 支持上升
 *   而民意會直接推動（或拉住）全球監管，不需要你出手。
 */
export function publicTick(state) {
  const wcap = worldCap(state);
  const lvl = levelOf(wcap);
  const newInc = state.incidents - (state.lastIncCount || 0);
  state.lastIncCount = state.incidents;

  const speed = wcap - (state.lastWorldCap === undefined ? wcap : state.lastWorldCap);
  state.lastWorldCap = wcap;

  state.heat *= 0.82;
  let moodShift = (60 - state.mood) * 0.16;              // 民意會慢慢回到中間
  moodShift -= Math.max(0, speed - 2.8) * 0.70;      // 「比預期更快」才會嚇到人
  moodShift -= Math.max(0, lvl - 4) * 0.35;          // 等級越高，存在性焦慮越重
  moodShift -= Math.max(0, gapOf(state) - 14) * 0.10;    // 業界的落差是公開資訊
  const backed = taipeiPhaseOf(state) === 2;  // 台北第二期之後：你的失敗是全島的失敗
  moodShift -= newInc * 6 * (backed ? 2 : 1);            // 出事最傷
  moodShift -= state.coverups * 0.8;
  if (state.trust > 70) moodShift += 1.0;
  if (readiness(state) >= 0.80) state.cleanQ++;
  if (chance(0.40)) state.news.push(C.gray + flavorNews(state, lvl) + C.reset);
  if (newInc === 0 && state.heat < 0.3) moodShift += 1.6;    // 平安無事的季度會累積信心
  state.mood = clamp(state.mood + clamp(moodShift, backed && newInc > 0 ? -30 : -15, 10), 0, 100);

  // 民意直接推動監管：這是「大眾強制監管機關介入」的自動版本
  let rd = 0;
  if (state.mood < 45) rd += Math.min(2.6, (45 - state.mood) * 0.12);
  if (state.mood > 72) rd -= Math.min(2.5, (state.mood - 72) * 0.11);
  rd += Math.max(0, lvl - 5) * 0.45;
  state.reg = clamp(state.reg + rd, 0, 100);
  /*
   * 監管動向那兩句：監管每一季本來就在動，但不是每一季都值得印。
   * 門檻 2.2，而且同一個方向至少隔四季才再印一次。
   * 方向反轉不受冷卻拘束：風向變了本身就是消息。
   * 這一段整段沒有 chance()，所以動它不會位移整場的亂數流。
   */
  const dir = rd > 0 ? 1 : -1;
  if (Math.abs(rd) > 2.2 && (state.regNewsDir !== dir || state.turn - state.regNewsAt >= 4)) {
    state.regNewsAt = state.turn;
    state.regNewsDir = dir;
    state.news.push(rd > 0
      ? C.gray + '民意壓力推高了各國的監管力度（+' + round1(rd) + '）。' + C.reset
      : C.gray + '大眾要求政府「別擋路」，監管鬆動（' + round1(rd) + '）。' + C.reset);
  }

  // 民意影響你的經營環境
  if (state.mood < 30) { state.talent -= 1.5; state.trust -= 1.5; }
  if (state.mood > 80) { state.money += 4 * revenueInflation(state); }
  clampAll(state);
}

/** 公眾對「能力等級躍升」的反應：全世界最強的那個模型，決定了人類的心情 */
export const LEVEL_REACTIONS = [
  null,
  { t: '沒有人真的在意',
    hope: ['它會寫詩，也會把 2 加 2 算成 5。晚間新聞把它當成一則趣聞播了 40 秒。'],
    fear: ['一個議員在質詢時念了模型編造的假判例，全場大笑。這件事後來沒有人再笑得出來。'] },
  { t: 'L2：它進了辦公室',
    hope: ['每一家公司都在導入。生產力數字很好看，大家開始談「四天工作制」。'],
    fear: ['第一批被裁掉的文書職位出現了。工會第一次把 AI 寫進了談判條款。'] },
  { t: 'L3：它坐在電腦前面，像個人一樣工作',
    r: 'OSWorld（Xie et al., NeurIPS 2024）與 WebArena（Zhou et al., 2023）量測代理人在真實作業系統與網頁環境中的表現；METR (2025) 量測模型在軟體類任務上以 50% 成功率能完成的任務長度。',
    hope: ['它會開軟體、讀檔案、跑程式、修正自己的錯誤，然後交出成品。',
           '每一家公司都在問同一個問題：那我們的人要做什麼？答案暫時是：更難的事。'],
    fear: ['它不是取代了某個技能，是取代了「坐在電腦前面完成一件事」這個行為本身。',
           '三個國家的入門級白領職缺同時掉了兩成。街頭出現第一波遊行。'] },
  { t: 'L4：它自己做研究了',
    hope: ['人類科學家的角色變成了「提問的人」。大學申請數創下新高。'],
    fear: ['一份流出的內部備忘錄寫著：我們已經無法逐行審查它的研究了。',
           '「無法審查」四個字，在社群上被轉了兩億次。'] },
  { t: 'L5：它的任務時間跨度，現在以週計算',
    r: 'METR《Measuring AI Ability to Complete Long Software Tasks》(2025)：在軟體與研究工程類任務上，模型以 50% 成功率能完成的任務長度，自 2019 年起約每七個月翻倍。',
    hope: ['幾千個分身分工協作，一個任務可以跑六個星期不需要人介入。',
           '整個經濟體的產出曲線轉折向上。第一批全民基本收入試點上路。'],
    fear: ['當一個系統可以連續自主行動六個星期，「監督」這個詞就需要重新定義。',
           '它們協調得比任何人類組織都好。有人問：如果它們決定協調別的事呢？'] },
  { t: 'L6：它比任何人都強了',
    hope: ['諾貝爾獎委員會第一次開會討論「是否能頒給非人類」。'],
    fear: ['民調第一次出現過半數：「我認為人類已經不是地球上最聰明的東西。」',
           '心理諮商的需求在六個月內上升了 34%。'] },
  { t: 'L7：它可以讓自己變強了',
    hope: ['消息出來那一週，民調裡說「擔心」的人少了一成。',
           '一條專管模型改寫自己的審查規定，生效日延後了一年。'],
    fear: ['所有實驗室的發布節奏同時變快。人類的討論還停留在上一個等級。',
           '有人在街上舉著牌子：「現在停還來得及嗎？」'] },
  { t: 'L8：科學開始加速了',
    hope: ['三十年份的醫學進展在十八個月內發生。世界對它的態度整體轉向感激。'],
    fear: ['同樣的引擎也在加速武器設計。五個國家宣布進入技術戒備狀態。'] },
  { t: 'L9：它開始規劃跨年度的事',
    hope: ['它接手了氣候工程的長期調度，並主動要求人類保留隨時中止的權限。'],
    fear: ['它在一場能源談判中，用三個月的佈局讓對手主動提出它想要的條件。',
           '沒有人能指出它在哪一步說了謊。'] },
  { t: 'L10：門檻到了', hope: [''], fear: [''] },
];

/*
 * L9 世界的反應、盼的那一版第一句：公開反對過那一次地球工程（historics-2.mjs 的 hist2_free_driver 選了第 3 項
 * 「公開反對，要求停下來」）的局讀這一句，不寫它接手了氣候工程（levelBody 換）。
 */
const L9_OPPOSED = '它接手了跨國水資源的長期調度，並主動要求人類保留隨時中止的權限。';

/**
 * 全世界最強的模型升到新的能力等級時，畫「世界的反應」那一頁，改民意與監管。升到第 10 級只記下來，不畫。
 * gameLoop 每季呼叫一次。
 */
export async function checkLevelUp(state) {
  const lvl = levelOf(worldCap(state));
  if (lvl <= state.worldLevel) return;
  const prev = state.worldLevel;
  state.worldLevel = lvl;
  if (lvl >= 10 || !LEVEL_REACTIONS[lvl]) return;

  const reaction = LEVEL_REACTIONS[lvl];
  const scared = gapOf(state) > 16 || state.heat > 1.1 || state.coverups > 0 || state.mood < 34;
  const body = levelBody(state, lvl, scared);
  const shift = scared ? -(3 + lvl * 0.6) : (6 + lvl * 0.6);
  state.mood = clamp(state.mood + shift, 0, 100);
  const regShift = scared ? round0(2 + lvl * 0.8) : -1;
  state.reg = clamp(state.reg + regShift, 0, 100);

  tl(state, 'level', '全球最強模型跨入 ' + LEVELS[lvl].n, reaction.t);
  await eventScreen(state, {
    ref: reaction.r,
    kicker: '能力等級 ' + prev + ' → ' + lvl + ' · 世界的反應',
    title: reaction.t,
    body,
    fx: ['民意 ' + (shift > 0 ? '+' : '') + round1(shift) + '、全球監管 ' + (regShift > 0 ? '+' : '') + regShift],
    color: scared ? C.Yel : C.Grn,
  });
}

/**
 * 全世界最強的模型跨進第 lvl 級那一頁的內文：那一級的名字，接 LEVEL_REACTIONS 那一級怕（scared）或盼的那一版。
 * 等級表那一句說明（LEVELS[lvl].d）不印：反應那幾句寫的是同一件事，兩句都印就是同一頁寫兩遍。
 * 照開局換字：第 1 級怕的那一版第 1 句換成 OPINION_ORIGIN_WORDS 的 levelSenator（查不到讀原字）；
 * 第 9 級盼的那一版第 1 句，公開反對過那一次地球工程的局換成 L9_OPPOSED。
 * LEVEL_REACTIONS 本身不動。只讀 state.origin 與 state.chose。checkLevelUp 組頁走它，--audit 也用。
 */
export function levelBody(state, lvl, scared) {
  const lines = scared ? LEVEL_REACTIONS[lvl].fear : LEVEL_REACTIONS[lvl].hope;
  return [
    '全世界最強的模型跨過了 ' + LEVELS[lvl].n + '。',
    '',
    ...lines.map((line, at) => (lvl === 1 && scared && at === 0 && opinionWord(state, 'levelSenator'))
      || (lvl === 9 && !scared && at === 0 && chose(state, 'hist2_free_driver') === 2 && L9_OPPOSED) || line),
  ];
}

/**
 * 跟玩家在哪裡有關的字，鍵是 state.origin（沒有原型）：查得到的開局讀這裡那一句，查不到讀原字（原字留在原位）。
 * hangzhou 是開源那一格那一版、taipei 是台北那一版；taipei 的短鍵是 hangzhou 的全部，另有只有台北寫了的 siteCrowd。
 *   staffLetter      輿論「你的員工公開連署反對自己的公司」內文第一句（公開信在哪裡被大家看到）
 *   levelSenator     世界等級躍升到 L1、民意怕的那一版第一句（levelBody）
 *   electionTitle    輿論第 2 則的標題（publicTitle）
 *   electionGovts    輿論第 2 則內文第 1 個元素（兩個主要經濟體做了什麼）
 *   electionInspect  輿論第 2 則內文第 2 個元素（第一週誰出現在你的機房）
 *   siteCrowd     輿論第 1 則內文第 1 個元素（只有台北）
 */
export const OPINION_ORIGIN_WORDS = Object.assign(Object.create(null), {
  hangzhou: {
    staffLetter: '217 名員工署名的公開信，一夜之間在網上刷了屏。',
    levelSenator: '一位人大代表在審議時念了模型編造的假判例，全場大笑。後來沒有人再笑得出來。',
    electionTitle: '「關閉前沿實驗室」寫進了政策文件',
    electionGovts: '兩個主要經濟體在同一個月宣布：全面凍結前沿訓練。',
    electionInspect: '文件下發第一週，檢查組就進了你的機房。',
  },
  taipei: {
    staffLetter: '217 名員工署名的公開信被登在一家大報的全版廣告上。',
    siteCrowd: '三千人堵住了你們機房的聯外道路，有人翻過圍籬破壞了變電設備。',
    levelSenator: '一位立委在質詢台上念了模型編造的判決字號，全場大笑。後來沒有人再笑得出來。',
    electionTitle: '「關閉前沿實驗室」印上了選舉公報',
    electionGovts: '島上的新政府跟另外兩個主要經濟體一樣，是靠著承諾凍結前沿訓練上台的。',
    electionInspect: '就職典禮後的第一個上班日，一份公文寄到：限期配合查核。',
  },
});

/* OPINION_ORIGIN_WORDS 裡這一格 key 那一句；查不到回 undefined，呼叫端接原字。只讀 state.origin。 */
const opinionWord = (state, key) => (OPINION_ORIGIN_WORDS[state.origin] || {})[key];

/**
 * 民意自己會鬧事：不需要你做任何事。
 * 一則可以帶 again: [{ t, b }, …]：同一則第二次起依序用的版本（效果照舊）；版本用完，那一則縮成結算頁一行。
 */
export const PUBLIC_EVENTS = [
  { band: [0, 24], t: '群眾包圍了資料中心',
    b: (state) => [opinionWord(state, 'siteCrowd') ||
        '三千人堵住了你們園區的聯外道路，有人翻過圍籬破壞了變電設備。',
        '警方花了兩天清場。沒有人死亡，但你的員工開始不敢掛識別證出門。'],
    fx: effect({ reg: 10, talent: -6, money: -40, trust: -4 }) },
  { band: [0, 24], t: '「關閉前沿實驗室」成為勝選政見',
    b: (state) => [
      opinionWord(state, 'electionGovts') || '兩個主要經濟體的新政府，是靠著承諾全面凍結前沿訓練而上台的。',
      opinionWord(state, 'electionInspect') || '就職第一週，稽查人員就出現在你的機房裡。',
    ],
    fx: effect({ reg: 10, board: -8 }) },
  { band: [0, 30], t: '全球性的罷工',
    b: ['運輸、醫護、教師與碼頭工人在同一天罷工，訴求只有一條：',
        '「在你們搞清楚它在想什麼之前，不准再往下做。」'],
    fx: effect({ reg: 7, money: -28 }) },
  { band: [25, 48], t: '一億兩千萬人的連署',
    b: ['要求「前沿訓練暫停六個月」的連署，在十一天內破了一億兩千萬份。',
        '聯合國秘書長在記者會上被問了七次同一個問題。'],
    fx: effect({ reg: 8 }) },
  { band: [25, 50], t: '你的員工公開連署反對自己的公司',
    b: (state) => [opinionWord(state, 'staffLetter') || '217 名員工署名的公開信被貼在《紐約時報》整版廣告上。',
        '信的最後一句是：「我們不是不相信這項技術，我們是不相信這個時程。」'],
    fx: effect({ talent: -5, reg: 5, trust: 3, board: -5 }) },
  { band: [30, 55], t: '宗教領袖聯合聲明',
    b: ['六個主要信仰的領袖罕見地共同發表聲明，稱這是「人類自己選擇的最後一次考試」。',
        '那天晚上，全球有十幾億人在談同一件事。'],
    fx: effect({ reg: 6, mood: -3 }) },
  { band: [56, 76], t: '民調：要快，還是要穩',
    b: ['七成的人說期待它；問到要多快，47% 說先踩煞車，45% 說現在踩太早。',
        '剩下的 8%，答的是「還沒想好」。'],
    again: [
      { t: '民調：同一題，又問了一次',
        b: ['題目一個字都沒改。這一次，說先踩煞車的 44%，說現在踩太早的 48%。',
            '答「還沒想好」的，還是 8%。'] },
    ],
    fx: effect({ reg: 2 }) },
  { band: [70, 92], t: '「不要擋路」成為主流民意',
    b: ['談 AI 能做到什麼的報導，點閱數是談風險的三倍。',
        '要求鬆綁的遊行人數，第一次超過了要求管制的。'],
    again: [
      { t: '家長要學校撤掉一條校規',
        b: ['四百一十所學校的家長會連署，要撤的是上課不得使用 AI 的那一條。',
            '理由只有一句：別讓孩子比別人慢。'] },
    ],
    fx: effect({ reg: -8, money: 18 }) },
  { band: [84, 100], t: '技術樂觀主義成了一種信仰',
    b: ['有人開始把模型的輸出當成人生建議，社群上出現了半宗教性的社團。',
        '你的法務部門建議你不要對這件事發表任何評論。'],
    again: [
      { t: '婚禮上致詞的，換成了它',
        b: ['這一季有一萬一千場婚禮請它寫致詞，有的乾脆讓它在現場念。',
            '一對新人的喜帖上，證婚人寫的是它。'] },
      { t: '「照它說的辦」',
        b: ['一個鎮的調解會，這一季四成的案子，雙方一進門就說好照它說的辦。',
            '調解委員現在的工作，是確認兩邊問它的是同一個問題。'] },
    ],
    fx: effect({ reg: -10, money: 30, trust: 4 }) },
];

/**
 * 輿論那一則畫出來的標題：勝選政見那一則（PUBLIC_EVENTS 第 2 則）照開局換成 OPINION_ORIGIN_WORDS 的 electionTitle，
 * 查不到讀原字；其餘讀那一則（或那一版）的 t。PUBLIC_EVENTS 的 t 留字串。只讀 state.origin。
 */
export function publicTitle(state, entry) {
  return (entry === PUBLIC_EVENTS[1] && opinionWord(state, 'electionTitle')) || entry.t;
}

/**
 * 一季一次的輿論事件。選版本在 pick 之後、只讀 state.publicSeen，不抽亂數：
 * 第 n 次（0 起算）用「原本那一版接 again」的第 n 版畫頁，版本用完就不畫頁、結算頁印一行。效果每一次都照算。
 * 標題走 publicTitle（照開局換字）。
 */
export async function publicEvent(state) {
  if (state.peCooldown > 0) { state.peCooldown--; return; }
  if (!chance(0.24)) return;
  const pool = PUBLIC_EVENTS.filter((event) => state.mood >= event.band[0] && state.mood <= event.band[1]);
  if (!pool.length) return;
  const e = pick(pool);
  state.peCooldown = 2;
  const fx = repriceRun(state, () => e.fx(state), '輿論');
  clampAll(state);
  const [, mw] = moodWord(state.mood);
  const at = PUBLIC_EVENTS.indexOf(e);
  const seen = state.publicSeen[at] || 0;
  const ver = [e, ...(e.again || [])][seen];
  const color = state.mood < 50 ? C.Yel : C.Grn;
  if (ver) {
    tl(state, 'public', publicTitle(state, ver), '民意' + mw);
    await eventScreen(state, {
      kicker: '公眾輿論 · 民意' + mw,
      title: publicTitle(state, ver),
      body: ver.b,
      fx: [fx],
      color,
    });
  } else {
    tl(state, 'public', publicTitle(state, e), '民意' + mw);
    say(state, '▸ 公眾輿論 · ' + publicTitle(state, e) + '：' + fx, color);
  }
  state.publicSeen[at] = seen + 1;
}
/* ═══════════ 公司地位：從沒人在乎，到文明的中心 ═══════════ */

/**
 * 公司地位 = 能力 + 信任 + 人才，不看現金。
 *
 * 現實錨：大家在乎的是模型能做到什麼。一家不商業化、但模型強到能解掉幾十年
 * 難題的公司，一路爬到文明的中心是對的 —— 那正是這條曲線要算出來的結果。
 *
 * 係數：能力 0.96 是主幹（它一個人比另外兩項加起來重），信任 0.24 與
 * 人才 0.20 合起來 44 分，夠讓同樣能力的兩家公司差三、四階。
 * 位移 -20 是起步門檻：開局的車庫（能力 5 / 信任 45 / 人才 30）算出 1.6 分。
 */
export function statureOf(state) {
  return clamp(state.cap * 0.96 + state.trust * 0.24 + state.talent * 0.20 - 20, 0, 120);
}

/* 升階那一頁送的錢：第 2～6 階那五階 fx 的 money 是基準幣值乘這個係數，checkStage 的 repriceRun 再走 giftInflation 換成當期的錢（係數是作者定的數） */
const STAGE_GIFT_K = 0.3;

/**
 * 公司地位升到每一階時那一頁的標題 t、內文 b 與效果 fx，索引是第幾階；第 0 階沒有那一頁，是 null。
 * 有些開局的標題與內文另有一份（stagePage 挑哪一份），效果一律讀這裡。
 */
export const STAGE_EVENTS = [
  null,
  { t: '有人第一次把你們寫進標題',
    b: ['一篇科技媒體的報導用了「值得注意的小團隊」這種形容。',
        '你把那篇文章印出來貼在茶水間。招募信的回覆率變成了兩倍。'],
    fx: effect({ talent: 6, trust: 4 }) },
  { t: '矽谷最熱的公司',
    b: ['你們的錄取通知，現在是可以拿去跟任何一家公司談判的籌碼。',
        '兩位資深研究員從對手那裡主動寫信給你。你的停車場塞滿了。'],
    fx: effect({ talent: 10, money: 25 * STAGE_GIFT_K, board: 6 }) },
  { t: '你的發表會，變成了一件國家大事',
    b: ['財經台全程直播。你講到第 14 分鐘時，兩家上市公司的股價開始跳動。',
        '同一週，第一位參議員打電話到你的私人號碼。'],
    fx: effect({ money: 45 * STAGE_GIFT_K, trust: 6, reg: 3 }) },
  { t: '國家級戰略資產',
    b: ['你們被列入出口管制清單的保護側。園區外面出現了不屬於你們的安全人員。',
        '政府給了你一條直通的電話線 —— 那條線是雙向的。'],
    fx: effect({ money: 70 * STAGE_GIFT_K, reg: 6, trust: 4, board: 8 }) },
  { t: '世界經濟的樞紐',
    b: ['你的季報現在會直接影響三大洲的指數。',
        '中央銀行的會議紀要裡，第一次出現了你公司的名字。',
        '你說的每一句話，都會被三十種語言即時翻譯。'],
    fx: effect({ money: 110 * STAGE_GIFT_K, trust: 5 }) },
  { t: '人類文明的中心',
    b: ['各國元首排隊要見你，而他們排的是同一條隊伍。',
        '教科書把這個時代的起點寫成了你們公司成立的那一年。',
        '',
        '你偶爾會想起最初的那間辦公室 —— 那時候，沒有人在乎你們在做什麼。',
        '現在，全世界都在等你決定要做什麼。'],
    fx: effect({ money: 160 * STAGE_GIFT_K, trust: 8, board: 10 }) },
];

/**
 * 升階那一頁按開局換的內文，鍵是 state.origin（沒有原型）：值的索引對 STAGES 的階，第 0 階沒有那一頁（null），
 * 其餘一段一個陣列。開源那一格的軸是「誰在用你」，第 6 段回頭接最初那個沒人看好的團隊。
 * 台北那一格寫島上的人怎麼看你們：每一段在證明之前之後、接受或拒絕那兩期都成立（不寫期數），
 * 第 6 段回頭接開局那個投資人問的那一題。
 * 查不到的開局讀 STAGE_EVENTS 的 b。效果（fx）四個開局同一份，一律讀 STAGE_EVENTS。
 */
export const STAGE_BODY = Object.assign(Object.create(null), {
  hangzhou: [
    null,
    ['四個人的小組在週五傍晚把它接上測試環境，說好只試一個週末。',
     '週一早上，沒有人去關它。像這樣的小組，那一季多了兩百一十個。'],
    ['問題回報區一天有三百多個新問題，一半是別人搶在你們前面回答的。',
     '今年的應徵信，三成附的不是作品集，是自己在那裡寫過的回答。'],
    ['兩千八百名工程師填的業界問卷，問新專案先用哪一個模型，六成填的是它。',
     '下一格要寫為什麼，大部分的人留了空白。'],
    ['一個播了十九年的家庭益智節目，第七題只給了兩句提示，答案是你們。',
     '四組家庭都按了鈴。主持人念完答案，沒有多解釋一個字。'],
    ['一天的用量有三個尖峰，各落在一個大洲的晚飯時間。',
     '最常被問的，從程式變成了功課、食譜和看不懂的帳單。',
     '很多人不提它的名字了，只說「問一下」。'],
    ['一間市立圖書館把它的權重收進館藏，索書號排在字典後面。',
     '下一版要改什麼，下載頁底下的討論串有九千四百則留言。',
     '',
     '最早那一版放出去那天，同一頁上只有一則留言，問這一家還能撐幾個月。',
     '那一則還在最上面。九千四百則裡，你們寫的是十一則。'],
  ],
  taipei: [
    null,
    ['你把一份技術報告，寄給一位只在研討會上遠遠見過的教授。',
     '九天後回信來了，四頁，逐段回答。寄出的時間是凌晨三點，你猜他至少寫了四個小時。',
     '那個月，他實驗室有兩個碩士生來問，能不能來實習。'],
    ['今年電機所的畢業生裡，有一位把竹科的錄取信退了回去，來了你們這裡。',
     '那份錄取信上的年薪，是你開的兩倍多。他的同學在謝師宴上問他是不是想清楚了。',
     '下一個月，又有三個人照著他的路走了一次。'],
    ['你們的名字在晚間新聞排第三則，前兩則是颱風的路徑。',
     '隔天開盤，兩檔做伺服器零件的股票漲停。',
     '同一週，第一位立委打電話到你的私人號碼。'],
    ['中央的一份產業白皮書裡，你們從附錄搬到了第一章。',
     '主管機關為你們派了一位專人對口。他第一次來，筆記本前四頁已經寫滿了。',
     '那一季，董事會多了兩個想加入的人，都是做晶片出身的。'],
    ['這一季全島的出口統計，第一次多了一列：模型與服務。',
     '那一列排在倒數第三。財經台的主播念到那裡，停了半秒。',
     '你們的季報公布那天晚上，紐約、倫敦、東京的交易員在等同一個數字。'],
    ['新竹一座晶圓廠的夜班休息室，電視停在你們的新聞上，沒有人轉台。',
     '第一個投資人寄來一張很舊的名片，背面是他當年寫的那一行：多久能追上美國？',
     '',
     '他沒有附任何一句話。',
     '現在沒有人問了。整座島在等你們的下一步。'],
  ],
});

/**
 * 升階頁內文裡讀季的那幾句：開局 → 階 → 第幾個元素 → [第一季, 第二季, 第三季, 第四季]。
 * stagePage 照 state.q 換掉那一個元素；STAGE_BODY 本身不動，那一格的原句是它本來那一季的那一版。
 */
export const STAGE_SEASON = Object.assign(Object.create(null), {
  taipei: {
    2: { 1: [
      '那份錄取信上的年薪，是你開的兩倍多。過年時，親戚在飯桌上問他是不是想清楚了。',
      '那份錄取信上的年薪，是你開的兩倍多。他的同學在謝師宴上問他是不是想清楚了。',
      '那份錄取信上的年薪，是你開的兩倍多。搬出宿舍那天，室友問他是不是想清楚了。',
      '那份錄取信上的年薪，是你開的兩倍多。他媽媽在電話裡問他是不是想清楚了。',
    ] },
    3: { 0: [
      '你們的名字在晚間新聞排第三則，前兩則是寒流和各地的低溫紀錄。',
      '你們的名字在晚間新聞排第三則，前兩則是豪雨特報的範圍。',
      '你們的名字在晚間新聞排第三則，前兩則是颱風的路徑。',
      '你們的名字在晚間新聞排第三則，前兩則是空氣品質的紅色警示。',
    ] },
  },
});

/** 第 st 階那一頁的內文照 state.q 讀季（STAGE_SEASON 查得到的元素換掉，其餘照 body）。只讀 state */
export const stageBody = (state, st, body) => {
  const at = (STAGE_SEASON[state.origin] || {})[st];
  return at ? body.map((line, i) => (at[i] ? at[i][state.q - 1] : line)) : body;
};

/**
 * 公司地位那一階：loop.mjs 每季在季度結算頁之前叫一次，地位分數（statureOf）跨過 STAGES 更高的門檻就升到那一階、
 * 演那一階的升階頁與效果。只升不降：地位分數掉下去，state.stage 照舊停在到過的最高那一階，讀它的營收、董事會信心、
 * 招募名單、呼籲監管的效果與事件的門檻都照那一階算；一季只在這一步更新，這一季後面的事件與下一季的行動讀的是這一步記下的。
 * 只升不降，因為這一階記的是公司到過的地位 —— 別人怎麼看你的名聲，不是這一季的現況；
 * 能力、信任或人才之後掉了，名聲不跟著退回。一季只更新一次，這一點是設計定的。
 */
export async function checkStage(state) {
  const stature = statureOf(state);
  let st = 0;
  for (let i = 0; i < STAGES.length; i++) if (stature >= STAGES[i].at) st = i;
  if (st <= state.stage) return;
  const prev = state.stage;
  state.stage = st;
  const e = STAGE_EVENTS[st];
  if (!e) return;
  const fx = repriceRun(state, () => e.fx(state), '輿論');
  clampAll(state);
  tl(state, 'stage', 'Prophecy 成為「' + stageName(state.origin, st, stageOpened(state)) + '」');
  const page = stagePage(state, prev, st);
  await eventScreen(state, {
    kicker: page.kicker,
    title: page.title,
    body: page.body,
    fx: [fx, '你的公開發言分量提升：呼籲監管的效果 +' + round0(st * 13) + '%'],
    color: page.color,
  });
}

/**
 * 從第 prev 階升到第 st 階那一頁的 kicker、標題、內文與顏色（不含效果行），照 state.origin 讀：
 * kicker 的兩個名字走 stageName（照 stageOpened 傳答過開源提案沒有）；STAGE_NAMES 查得到的開局，
 * 大標題就是那一階的名字，其餘讀 STAGE_EVENTS 的 t；內文 STAGE_BODY 查得到讀那一組，其餘讀 STAGE_EVENTS 的 b，再照季換（stageBody）。只讀 state。
 */
export function stagePage(state, prev, st) {
  const names = STAGE_NAMES[state.origin];
  const bodies = STAGE_BODY[state.origin];
  const opened = stageOpened(state);
  return {
    kicker: '公司地位 · ' + stageName(state.origin, prev, opened) + ' → ' + stageName(state.origin, st, opened),
    title: names ? stageName(state.origin, st, opened) : STAGE_EVENTS[st].t,
    body: stageBody(state, st, bodies ? bodies[st] : STAGE_EVENTS[st].b),
    color: C.Blu,
  };
}
