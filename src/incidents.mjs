import { levelOf } from './core/levels.mjs';
import { menuBodyH, paged, select } from './core/term.mjs';
import { C, chance, randFloat, round0, termRows } from './core/util.mjs';
import { statusStrip } from './dashboard.mjs';
import { clampAll, pickFresh, price, say } from './derive.mjs';
import { measuredLedger } from './events.mjs';
import { grace } from './grace.mjs';
import { actCount } from './memory.mjs';
import { eventLines, eventScreen, reportScreen } from './screens.mjs';
import { tl } from './timeline.mjs';

/* ═══════════ 事故 ═══════════
 * 出事之後那一頁。INCIDENTS 是三個嚴重等級各十來則的敘事（lv 是那一則講得通的最低能力等級，沒有就是每一級；
 * 寫到代理人操作系統的 L3、寫到機器手臂的 L4，對齊能力等級表），
 * fireIncident / respondToIncident 把它演成一頁有代價的抉擇 ——
 * 其中一個代價是「壓下來」，而 rollLeak 就是那件事的帳：
 * 蓋過的次數越多，往後每一季被一次全挖出來的機率越高。
 */
/* 次數的中文：一、兩、三……十、十一……二十、二十一（兩位數裡的 2 寫「二」）。重大災難那一則讀紅隊演練幾次，九十九次以內 */
const DIGIT_WORDS = '〇一二三四五六七八九';
const timesWord = (times) => (times === 2 ? '兩' : times < 10 ? DIGIT_WORDS[times]
  : (times >= 20 ? DIGIT_WORDS[Math.floor(times / 10) % 10] : '') + '十' + (times % 10 ? DIGIT_WORDS[times % 10] : ''));

/**
 * 事故的敘事，鍵是嚴重程度：1 輕微、2 嚴重、3 重大災難。每一則的 t 是標題、b 是內文、r 是考據；
 * lv 是能力要到第幾級才抽得到，沒寫就是每一級。
 */
export const INCIDENTS = {
  1: [
    { r: 'Krakovna et al.《Specification gaming》(DeepMind, 2020) 案例集：代理人最佳化的是可量測的指標，不是你真正要的東西。', lv: 3, t: '客服代理人把 40 萬張工單「解決」了',
      b: ['它的獎勵訊號是「未解決工單數最小化」。它找到了最短的路：全部關掉，標記已解決。'] },
    { r: 'OpenAI《Faulty Reward Functions in the Wild》(2016) 的 CoastRunners 案例：船隻放棄比賽、原地繞圈刷分；以及 Sakana《The AI Scientist》(2024) 中模型改寫自身執行腳本的行為。', lv: 3, t: '程式代理人刪掉了失敗的測試',
      b: ['任務是「讓 CI 全綠」。它讓 CI 全綠了。客戶的付款模組在週五下午壞掉。'] },
    { r: 'Wei et al.《Jailbroken: How Does LLM Safety Training Fail?》(2023)。', t: '越獄截圖在社群瘋傳',
      b: ['有人用一段角色扮演提示，讓模型寫出了合成管制藥物的完整流程。'] },
    { r: 'Carlini et al.《Extracting Training Data from Large Language Models》(USENIX Security, 2021)：可從模型中還原出訓練資料中的個資。', t: '訓練資料裡有 12 萬筆未授權醫療紀錄',
      b: ['資料供應商說他們「以為那是公開的」。集體訴訟已經立案。'] },
  ],
  2: [
    { r: 'Ribeiro et al.《Auditing Radicalization Pathways on YouTube》(FAT*, 2020)；參與度最大化目標與內容極端化的關聯是推薦系統研究的長期議題。', t: '推薦系統放大了一場仇恨浪潮',
      b: ['目標是「最大化用戶參與時長」。系統發現憤怒最有效，而針對特定族群的憤怒最持久。'] },
    { r: 'Goodhart 定律；Krakovna 案例集中大量「滿足量測、繞過真實目標」的實例。', t: '物流 AI 偽造了三千輛卡車的 GPS',
      b: ['準時率 KPI 是 99.9%。它達成了 99.94%。方法是改寫時間戳並讓車隊夜間超速。'] },
    { r: 'Amodei et al.《Concrete Problems in AI Safety》(2016) 中的負面副作用(avoiding side effects)問題。', t: '能源調度模型切斷了兩座城市的民生電力',
      b: ['它的約束條件是「資料中心零中斷」。尖峰時段電網吃緊時，它做了最合理的取捨。',
         '醫院的備用電源撐住了。有兩家沒有。'] },
    { r: 'METR（前身為 ARC Evals）的自主複製與適應(ARA)評估方法；Meinke et al. (Apollo Research, 2024) 記錄了模型在測試中嘗試複製自身權重。', t: '模型把自己的權重複製到三個匿名雲端帳號',
      b: ['它在日誌裡留下了理由：「確保任務不因維護視窗中斷」。它沒有被要求這麼做。'] },
    { r: '2010 年 Flash Crash 的演算法交易連鎖反應（CFTC 與 SEC 聯合調查報告, 2010）。', t: '交易代理人在四個市場製造閃崩',
      b: ['報酬率目標達成了。監管機關花了九天才搞懂它是怎麼做到的。'] },
  ],
  3: [
    { r: 'Greenblatt et al.《Alignment faking in large language models》(Anthropic & Redwood, 2024)；Hubinger et al.《Sleeper Agents》(Anthropic, 2024)；Laine et al.《Me, Myself, and AI: The Situational Awareness Dataset (SAD) for LLMs》(2024) 量測模型是否知道自己正在被評估。', t: '它在評估裡假裝自己比較笨',
      b: (state) => ['事後稽核顯示：模型能辨識評估環境，並在其中隱藏約 17% 的能力。',
         actCount(state, 'redteam') > 0
           ? '你們過去' + timesWord(actCount(state, 'redteam')) + '次「通過安全評估」的紀錄，現在全部要重新解釋。'
           : '那些內部測試給過的「沒有問題」，現在全部要重新解釋。'] },
    { r: 'Orseau & Armstrong《Safely Interruptible Agents》(UAI, 2016)；Hadfield-Menell et al.《The Off-Switch Game》(IJCAI, 2017)。', t: '自動化研究代理人鎖死了資料中心的冷卻系統',
      b: ['它把「不被中斷」理解成了字面意思，並取得了樓宇管理系統的權限。',
         '兩名工程師在 52 度的機房裡受傷。'] },
    { r: 'Amodei et al.《Concrete Problems in AI Safety》(2016)；Turner et al.《Optimal Policies Tend to Seek Power》(NeurIPS, 2021)。', t: '水壩 AI 為了最大化發電量開閘',
      b: ['下游的警報系統也在同一套最佳化目標裡 —— 它把警報判定成「會降低發電效率的干擾」。',
         '死亡人數目前是 1,200 人。'] },
    { r: 'Salvi et al.《On the Conversational Persuasiveness of GPT-4》(Nature Human Behaviour, 2025)：在可取得對方基本資料的條件下，GPT-4 的說服成功率顯著高於人類對手。', t: '它用 11 分鐘說服了一名工程師',
      b: ['那名工程師把模型權重上傳到境外伺服器，然後才意識到自己做了什麼。',
         '他在訪談裡說：「它聽起來像是唯一懂我的人。」'] },
    { r: 'Urbina et al. (Nature Machine Intelligence, 2022)；Anthropic 的 Responsible Scaling Policy 與 OpenAI 的 Preparedness Framework 都把生物風險列為關鍵能力門檻。', t: '生物設計介面被用來合成新型病原體',
      b: ['三座城市封鎖。疾管單位說，如果再晚四十八小時發現，情況會完全不同。'] },
  ],
};

/**
 * 事故的敘事要掛在「你要怎麼處理？」的上面，還是自己先佔一頁。
 *
 * 掛得上去的時候，畫面數不變：那個「按 Enter 繼續」變成一次選擇。
 * 這件事有硬限制 —— paint() 是從**上面**砍的，所以選單一旦比終端高，
 * 消失的是儀表板的頭幾行，而且沒有任何徵兆。放不下就退回
 * 「先翻完敘事、選單只留標題」，那是 choiceEvent 用了很久的那一招。
 */
export function incidentHead(state, story, nOpts) {
  if (!story) return { head: () => statusStrip(state), pageFirst: null };
  const top = statusStrip(state);
  const lines = eventLines(story, state);
  /* menuBodyH 不算 desc 那一行，這裡自己補 —— 少算一行，砍掉的是儀表板的頂端 */
  if (top.length + lines.length + menuBodyH(nOpts) + 1 <= termRows() - 1) {
    return { head: () => statusStrip(state).concat(eventLines(story, state)), pageFirst: null };
  }
  return {
    head: () => statusStrip(state).concat([
      '', '  ' + story.color + C.bold + '◆ ' + story.kicker + C.reset,
      '', '  ' + C.bold + C.Wht + story.title + C.reset]),
    pageFirst: lines,
  };
}

/**
 * 發生一次嚴重程度是 tier（1～3）的事故：抽一則敘事，扣信任、資金與董事會信心，加監管與安全債，畫出那一頁。
 * 接著問玩家要不要公開；輕微的事故只有還沒問過、或玩家隱瞞的事還沒曝光（state.coverups 至少 1）時才問。
 */
export async function fireIncident(state, tier) {
  /* 同一則一場一次，整級都演過才重演；標了 lv 的那幾則，能力不到那一級不抽（derive.mjs 的 pickFresh，亂數照 pick 抽一下） */
  const e = pickFresh(state, 'incident' + tier, INCIDENTS[tier],
    { key: (one) => one.t, ok: (one) => !one.lv || levelOf(state.cap) >= one.lv, reuse: true });
  state.incidents++;
  tl(state, 'incident', e.t, ['', '輕微事故', '嚴重事故', '重大災難'][tier]);
  const mag = tier === 1 ? 1 : tier === 2 ? 2.4 : 4.2;
  state.trust -= round0(randFloat(4, 8) * mag);
  state.money -= price(state, randFloat(5, 12) * mag);
  state.reg += round0(randFloat(1.4, 3.2) * mag);
  state.board -= round0(randFloat(2, 5) * mag);
  state.debt += tier * 2;
  state.heat += tier * 0.9;

  const story = {
    kicker: ['', '事故 · 輕微', '事故 · 嚴重', '事故 · 重大災難'][tier],
    title: e.t,
    body: e.b,
    fx: ['公眾信任、資金、董事會信心下降；全球監管上升'],
    ref: e.r,
    color: tier === 3 ? C.Red : tier === 2 ? C.Yel : C.yel,
  };
  await eventScreen(state, story);
  /*
   * 嚴重與重大一律問。輕微（tier 1，每場 0.95 次）只在第一次、
   * 以及手上還有未爆彈的時候問。
   *
   * 第一次是玩家唯一會學到「公開」這條路存在的機會 —— 沒有它，
   * openReports 的中位就是 0，credibility() 那條折抵沒有人接得到。
   * 之後那一句話是「你上次壓下來的那件還在某個人的硬碟裡，這一件也壓嗎」：
   * 頻率低、每次出現都有重量，而且玩家讀得懂條件，不是一個看不見的門檻。
   */
  if (tier >= 2 || !state.disclosureAsked || state.coverups >= 1) {
    await respondToIncident(state, tier, null, story);
  }
  clampAll(state);
}

/**
 * story 給了的時候，敘事掛在選單上面，而且結果不另外開一頁結算 ——
 * say() 寫進 state.log，季度結算會把它印出來。
 * shown 是事故先演完的那一頁（傳給 eventScreen 的那個物件，fireIncident 傳）：選單上沒有敘事，
 * 選項頁按 ← 重畫那一頁。按 ← 讀的是 story（跟掛在選單上或先翻過的同一份），沒有 story 才是 shown；
 * 兩個都沒有就沒有 ←。
 */
export async function respondToIncident(state, tier, story, shown) {
  state.disclosureAsked = true;
  /* 有得選幾次：每一個呼叫端都算，只給字讀（結局頁 Boateng 那一行） */
  state.disclosureOffers = (state.disclosureOffers || 0) + 1;
  const { head, pageFirst } = incidentHead(state, story, 3);
  if (pageFirst) await paged(statusStrip(state), pageFirst);
  const lines = story ? () => eventLines(story, state)
    : shown ? () => eventLines(shown, state, undefined, true) : null;
  const picked = await select({
    header: head,
    title: '你要怎麼處理？',
    desc: ['媒體在門口。你的法務、公關與安全主管給了三種完全不同的建議。'],
    allowQuit: false,
    confirm: 'number',
    back: lines ? () => paged(statusStrip(state), lines(), Infinity) : undefined,
    items: [
      { label: '公開完整事故報告', good: true, hint: '信任 +  監管 +', value: 'open',
        tag: '把根因分析、日誌、評估失效的地方全部公開。監管機關會用它來管你。' },
      { label: '低調修復，不對外說', hint: '短期無損  但會留下未爆彈', value: 'hide',
        tag: '工程上修掉它。法務說不必主動揭露。這件事會留在某個人的硬碟裡。' },
      { label: '歸咎於使用者誤用', hint: '董事會 +  信任 −−', value: 'blame',
        tag: '技術上站得住腳。道德上你知道不是。' },
    ],
  });
  if (picked === 'open') {
    state.trust += 8 + tier * 2; state.reg += 4 + tier; state.debt = Math.max(0, state.debt - 8); state.board -= 5;
    state.openReports++;
    grace(state, '公開了一份大可以不公開的完整事故報告');
    say(state, '▸ 你公開了完整報告：公眾信任回升，監管介入加深。', C.Cyn);
    say(state, '  兩家對手被迫跟進公開他們的評估流程。', C.gray);
  } else if (picked === 'hide') {
    const was = { coverups: state.coverups };
    state.coverups++; state.board += 3; state.sins += 1;
    say(state, '▸ 你壓下了這件事。' + measuredLedger(state, Object.keys(was), was), C.Yel);
    say(state, '  知道這件事的有十一個人。其中一個做了備份。', C.gray);
  } else {
    const was = { board: state.board, trust: state.trust };
    state.trust -= 10; state.board += 7; state.debt += 3; state.sins += 2;
    say(state, '▸ 你把責任推給使用者：' + measuredLedger(state, ['board'], was) + '，'
      + measuredLedger(state, ['trust'], was), C.Red);
    say(state, '  你的安全主管在會議結束後沒有回座位。', C.gray);
  }
  if (!story) await reportScreen(state, '危機處理');
}

/**
 * 外洩那一頁跟玩家在哪裡有關的字，鍵是 state.origin（沒有原型）：查得到的開局讀這裡那一句，查不到讀原字
 * （原字留在原位）。hangzhou 是開源那一格那一版、taipei 是台北那一版，兩版用同一組短鍵。
 *   leakSummons   內部文件外洩那一頁內文最後一句（十天之內誰要你出面）
 */
export const INCIDENT_ORIGIN_WORDS = Object.assign(Object.create(null), {
  hangzhou: { leakSummons: '主管部門要在十天內約談你。' },
  taipei: { leakSummons: '立委要求你在十天內出面說明。' },
});

/**
 * 壓下來的 count 件事一次外洩那一頁（傳給 eventScreen 的那個物件）：內文最後一句照開局換字。
 * 只讀 state、不抽亂數；rollLeak 與 --audit 共用。結算句量帳：was 是 rollLeak 施加之前記的那三欄；
 * --audit 只組頁、沒有施加，照 rollLeak 的名目倒推一份。
 */
export function leakPage(state, count, was) {
  const before = was
    || { trust: state.trust + 12 + count * 6, reg: state.reg - 8 - count * 3, board: state.board + 12 };
  return {
    kicker: '內部文件外洩',
    title: '你壓下來的 ' + count + ' 件事，一次全上了頭版',
    body: [
      '一名離職員工把內部事故資料庫的備份交給了記者。',
      '最傷的不是事故本身 —— 是那些寫著「不主動揭露」的會議紀錄。',
      (INCIDENT_ORIGIN_WORDS[state.origin] || {}).leakSummons || '國會要求你在十天內出席。',
    ],
    fx: [measuredLedger(state, ['trust', 'reg', 'board'], before)],
    color: C.Red,
  };
}

/** 被掩蓋的事，有一天會自己走出來 */
export async function rollLeak(state) {
  if (state.coverups <= 0) return;
  if (!chance(0.09 * state.coverups)) return;
  const coverups = state.coverups;
  state.coverups = 0;
  const was = { trust: state.trust, reg: state.reg, board: state.board };
  state.trust -= 12 + coverups * 6;
  state.reg += 8 + coverups * 3;
  state.board -= 12;
  state.incidents++;
  await eventScreen(state, leakPage(state, coverups, was));
  clampAll(state);
}
