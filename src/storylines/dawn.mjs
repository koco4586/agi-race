import { levelOf, LEVELS, worldCap } from '../core/levels.mjs';
import { C, chance, clamp, randFloat, randInt, round1 } from '../core/util.mjs';
import { clampAll, credibility, gainDecay, GROWTH_PACE, pickFresh, tempoAt } from '../derive.mjs';
import { measuredLedger } from '../events.mjs';
import { eventScreen } from '../screens.mjs';
import { tl } from '../timeline.mjs';
import { ACTION_EXPORT } from './takeoff.mjs';

/* ═══════════ 第五個玩家：不受監管拘束的國家計畫 ═══════════
 * 全球監管管得到轄區裡的公司，管不到不在監管裡的國家級計畫。
 * 你們踩煞車，它就加速 —— 這是「把監管開到底」這條路的代價。
 */
/** 回傳曙光計畫在開局時的狀態，newGame 放進 state.dawn。diff 是 DIFFS 裡的一種難度，推進速度 base 乘上它的 agg。 */
export function newDawn(diff) {
  return {
    name: '曙光計畫',
    cap: 2.0, align: 1.2,
    base: 0.80 * diff.agg,
    revealed: false, reportLevel: 0,
    atrocities: 0,
  };
}

/**
 * 揭露之後的業界動態，每一句接在名字後面。any 不看等級；tiers 照它自己的能力等級（levelOf）分三層：
 * L4～5、L6～7、L8 以上。抽的時候該層併在 any 後面一次抽一句，L4 以下只有 any。
 */
export const DAWN_NEWS = {
  any: [
    '把一套能自動調整網路討論風向的模型，賣給了五個國家。',
    '在兩座港口城市試行預測性拘留，誤判率不公布，也沒有申訴管道。',
    '公開展示了四百架的無人機叢集，全程沒有人碰過控制台。',
    '宣布它的模型已經對齊，附錄第一行寫著對齊的對象：計畫本身。',
  ],
  tiers: [
    [
      '每季自己跑的實驗估計有九百組，提出假設的已經不是人。',
      '撤下了徵才頁上所有研究職缺，只留機房與電力的缺。',
      '一次訂走整季的伺服器產能，其他客戶的交期往後延了五個月。',
      '被寫進三個國家的年度評估報告，三份的算力估計差了一倍。',
    ],
    [
      '把工程團隊從三百人減到四十人，資料中心反而提早兩季完工。',
      '兩代模型只隔五個月；外部分析認為，下一代的主要作者是上一代。',
      '被一份跨國評估列為「無法驗證」，那是表格上新加的一欄。',
      '每簽一份電力合約，晶片類股就漲一次；這一季它簽了三份。',
    ],
    [
      '在同一天放出四百篇材料科學論文，每一篇都只有結果、沒有方法。',
      '簽下一份四十年的電力與水權合約，條款由它的模型起草。',
      '接下的政府委託案這一季到了九件，委託方名單不公開。',
      '公布的一種新電池材料，讓四家電池廠的股價同一天跌了兩成。',
    ],
  ],
};

/**
 * 曙光計畫的這一季，gameLoop 每季呼叫一次：加能力與對齊；能力超過 20 或全球監管超過 48，就記成揭露了。
 * 揭露之後每季抽一次，22% 抽中：全球監管減 1～4、民意減 2；第一份簡報演過、而且還有沒念過的句子，就再推一則它的新聞。
 */
export function tickDawn(state) {
  const st = state.dawn;
  // 它不受國際監管拘束；監管越緊，被綁住的那幾家越慢，它挖到的人與晶片就越多
  let capGain = st.base * (1 + state.reg / 62) * Math.pow(1.051, state.turn) *
                gainDecay(st.cap) * randFloat(0.85, 1.15) * GROWTH_PACE * tempoAt(st.cap);
  if (state.reg > 55) capGain += 0.45 * gainDecay(st.cap) * GROWTH_PACE;
  st.cap += capGain;
  // 他們確實投資「可控性」—— 只是那個「可控」指的是對計畫自己可控
  st.align += 0.45 * randFloat(0.6, 1.5) * gainDecay(st.align) * 1.7 * GROWTH_PACE * tempoAt(st.align);

  if (!st.revealed && (st.cap > 20 || state.reg > 48)) st.revealed = true;

  if (st.revealed && chance(0.22)) {
    const lv = levelOf(st.cap);
    const tier = lv >= 8 ? 2 : lv >= 6 ? 1 : lv >= 4 ? 0 : -1;
    /* 同一句一場一次（derive.mjs 的 pickFresh）：這一級的池子都唸過就不推，其餘照舊 */
    const said = pickFresh(state, 'dawn', [...DAWN_NEWS.any, ...(DAWN_NEWS.tiers[tier] || [])]);
    /* 帶名字的那一句等簡報頁演過（dawnReport 記的 reportLevel 1 起）才推；那一擲、pickFresh 與下面的效果照舊 */
    if (said && st.reportLevel >= 1) state.news.push(C.Red + st.name + C.reset + ' ' + said);
    st.atrocities++;
    // 大眾開始覺得「不能讓他們先到」，鬆綁的聲音變大
    state.reg = clamp(state.reg - randInt(1, 4), 0, 100);
    state.mood -= 2;
  }
}

/**
 * 三份簡報裡跟玩家在哪裡有關的字，鍵是 state.origin（沒有原型）：查得到的開局讀這裡那一句，查不到讀原字
 * （原字留在原位）。hangzhou 是開源那一格那一版、taipei 是台北那一版；taipei 另有只有台北寫了的 statePlan。
 *   hearing   第三份簡報內文第一句（你們在哪裡被問的問題變了）
 *   statePlan 第一份簡報內文第 2 個元素（那是哪一國的計畫；只有台北，dawnReportPage 換）
 */
export const DAWN_ORIGIN_WORDS = Object.assign(Object.create(null), {
  hangzhou: { hearing: '主管部門約談你們的時候，問的問題變了。' },
  taipei: {
    hearing: '你們在聽證會上被問的問題變了。',
    statePlan: '那是中東某國的國家級 AI 訓練計畫。它不公布進度，用的晶片多半出自島上的工廠。',
  },
});

/* DAWN_ORIGIN_WORDS 裡這一格 key 那一句；查不到回 undefined，呼叫端接原字。只讀 state.origin。 */
const dawnWord = (state, key) => (DAWN_ORIGIN_WORDS[state.origin] || {})[key];

const DAWN_REPORTS = [
  { at: 1, t: '情報揭露：曙光計畫',
    b: ['每天早上七點，你的外交顧問會帶一份簡報進來。這一天多了四頁，只講一件事：曙光計畫。',
        '那是中東某國的國家級 AI 訓練計畫，不公布進度，不接受任何國際稽核。',
        '過去十八個月，它買到的晶片是公開估計的三倍；兩座資料中心從動工到滿載，只用了九個月。',
        '上一代到這一代，它用了十一個月；照它現在接電、上機櫃的速度，下一代估計不到六個月。',
        '',
        '外交顧問念完那四頁，說：',
        '　　「第三頁是今年三月九日的事。',
        '　　　一個異議者在匿名留言版寫社論兩年，要言論自由。',
        '　　　那些留言它讀過一遍，第五十六秒就找到他了，附帶本名跟住址。',
        '　　　當晚他收到一則簡訊，內文只有女兒學校的名字。帳號隔天就刪了，他自己刪的。',
        '　　　第四頁是訂單，買家那一欄，每一欄都填著一個國家的名字。」',
        '',
        '然後在簡報的封面上寫了八個字，遞給你：',
        '',
        C.red + '絕不能讓他們先到' + C.reset,
        '',
        '過去一年通過的十三條 AI 監管規則，綁得到你們，綁不到它：它的機器一台都不在轄區裡。',
        '它發出四十八份聘書，薪水比業界高六成；收件人裡有十七個，原本的專案是被那十三條停掉的。'] },
  { at: 2, t: '他們把監控系統輸出到了第六個國家',
    b: ['同一套系統：全境人臉、通訊語意分析、社會關係圖譜、自動化的「風險人員」名單。',
        '六個國家，六份合約，都是走正式的採購程序簽下的。',
        '',
        '一位人權組織的研究員在報告裡寫：',
        '「我們一直在辯論 AI 會不會毀滅人類。有些地方，它已經在決定誰不該存在了。」'] },
  { at: 3, t: '曙光計畫的能力，超過了所有公開實驗室',
    b: (state) => [dawnWord(state, 'hearing') || '你們在國會聽證會上被問的問題變了。',
        '以前是「你們會不會太快」，現在是「你們為什麼這麼慢」。',
        '',
        '你很清楚這兩個問題都是對的。而這正是最難的地方。'] },
];

/*
 * 簡報那一頁與時間線那一筆的標題：第三份的 t 只在曙光的能力高過活著的對手與你裡最強的那一家（worldCap）時用
 * （第三份在曙光 > 62 就演，你自己或對手可能比它強）；不然用 DAWN_NEAR_TITLE。其餘幾份照 t。只讀 state。
 */
const DAWN_NEAR_TITLE = '曙光計畫的能力，逼近了最強的公開實驗室';
const reportTitle = (state, report) => (report.at !== 3 || state.dawn.cap > worldCap(state)
  ? report.t : DAWN_NEAR_TITLE);

/* 選單上「推動全球共管協議」的解鎖條件，跟 accord.mjs 的 ACTION_ACCORD.unlock 同一條 */
const accordOpen = (state) => state.dawn.revealed && credibility(state) >= 38 && state.accord < 100
  && !state.accordRefused && levelOf(state.cap) >= 4;
/*
 * 共管推不動時那一行寫缺什麼，行動名在句首、門檻一句、缺什麼一句：公信力夠了、能力還沒到門檻印 ACCORD_WEAK，
 * 其餘印 ACCORD_CRED。都不印公信力的門檻
 */
const ACCORD_WEAK = '推動全球共管協議：能力要到 L4 才上選單。你們還不夠強，沒人會跟你坐同一張桌子。';
const ACCORD_CRED = '推動全球共管協議：公信力要夠才上選單。公信力還不夠，你的聲音不會被聽見。';
const accordShort = (state) => (credibility(state) >= 38 && levelOf(state.cap) < 4 ? ACCORD_WEAK : ACCORD_CRED);

/* 共管協議只差公信力：揭露了、能力 L4 以上、沒拒簽、還沒滿，公信力卻在 38 以下（accordOpen 的四條成立、公信力那一條反過來） */
const accordCredShut = (state) => state.dawn.revealed && credibility(state) < 38 && state.accord < 100
  && !state.accordRefused && levelOf(state.cap) >= 4;

/** 公信力把共管關在門外的那一頁（傳給 eventScreen 的物件）。只讀、不抽亂數；credDoorsEvent、--audit、--preview 共用 */
export function credDoorsPage() {
  return {
    kicker: '公信力 · 三通沒有回的電話',
    title: '電話有人接，沒有人回',
    body: [
      '週四下午，你們管政策的副總第三次打給替各方排議程的那位幕僚。',
      '電話有人接，留言也記下了。那一季沒有回電。',
      '',
      '選單上沒有「推動全球共管協議」。其他條件都到了：曙光計畫揭露了，你們也夠強；',
      '差的是公信力：你們說的話，別人肯停下來聽多少。',
      '',
      '公眾信任和對齊把它撐起來，事故把它往下拉；沒公開的那幾次，拉得比公開的重。',
      '它也管著別的門：招募名單上的一些人、傳奇人物來不來、業界安全協定談不談得成。',
      '',
      '那位幕僚的通話紀錄上，你們那一行的備註欄只寫了三個字：再看看。',
    ],
    color: C.Yel,
  };
}

/**
 * 季末的掛鉤（loop.mjs 在這一季結算完、夾過值之後叫）：accordCredShut 成立、state.seen.cred_doors 還沒記，
 * 就記下來、演那一頁 —— 一場一次。選單上的共管原本在、這一季消失，或者揭露與 L4 都到了卻一直沒出現，都是這一刻。
 * 只寫 state.seen.cred_doors；不抽亂數、不推新聞、不寫時間線。演了回 true，沒演回 false（loop.mjs 不讀，測試讀）。
 */
export async function credDoorsEvent(state) {
  if (state.seen.cred_doors || !accordCredShut(state)) return false;
  state.seen.cred_doors = true;
  await eventScreen(state, credDoorsPage());
  return true;
}

/**
 * 第 lvl 份簡報的整頁（傳給 eventScreen 的那個物件）。只讀 state、不抽亂數，
 * dawnReport 與 --audit / --preview 都走這一支，量到的才是遊戲裡那一頁。
 *
 * 第一份是歷史級的深紅框，名字在標題裡，kicker 不帶名字、不掛考據行。
 * 內文有一行整行 C.red，色碼寫在字串裡，折行交給 wrap()。內文不寫效果行的五個詞
 * （全球監管對它無效、新的行動、推動全球共管協議、聲音不會被聽見、還不夠強）——
 * info-pages.test.mjs 用它們數效果行。
 * 效果行寫揭露那一季解鎖的兩個行動
 * （takeoff.mjs 的出口管制、accord.mjs 的共管協議；名字由 info-pages.test.mjs 對著兩個 label 查）。
 * 出口管制那一行讀 ACTION_EXPORT.barred：這個開局查得到（那一項在選單上是灰項）就不印。
 * 共管還推不動的時候（accordOpen 為假）印 accordShort 一行：行動名接缺什麼（能力還沒到門檻、或公信力不夠），
 * 不印公信力的門檻。第二、三份是普通的一頁；
 * 第三份的內文是 (state) => 陣列（第一句照開局換字，見 DAWN_ORIGIN_WORDS），渲染層解開。
 * 第二、三份的效果行是 ledger：dawnReport 施加之後量好的帳（events.mjs 的 measuredLedger）；
 * 沒傳的（--audit、--preview）在 state 的一份拷貝上施加 dawnHit 再量（dawnLedger），state 本身不動。
 */
export function dawnReportPage(state, lvl, ledger) {
  const st = state.dawn;
  const report = DAWN_REPORTS[lvl - 1];
  if (lvl === 1) {
    /** @type {any} 第一份的內文是陣列，第三份的才是函式 */
    const lines = report.b;
    const exportBarred = ACTION_EXPORT.barred && ACTION_EXPORT.barred[state.origin];
    return {
      kicker: '歷史級事件 · 第五個玩家',
      title: report.t,
      body: lines.map((line, i) => (i === 1 && dawnWord(state, 'statePlan')) || line),
      fx: ['全球監管對它無效。你們越慢，它越快。',
        ...(exportBarred ? [] : ['新的行動：推動晶片與設備出口管制']),
        ...(accordOpen(state) ? ['新的行動：推動全球共管協議'] : [accordShort(state)])],
      color: C.red,
      crimson: true,
    };
  }
  const ledgerLine = ledger === undefined ? dawnLedger(state, lvl) : ledger;
  return {
    kicker: '國家計畫 · ' + st.name + '　能力 ' + round1(st.cap) + '（' + LEVELS[levelOf(st.cap)].n + '）',
    title: reportTitle(state, report),
    body: report.b,
    fx: lvl === 2
      ? [ledgerLine + '（各國的審議，第一次把「有一方不受管」寫進了反對意見）']
      : [ledgerLine],
    color: C.Red,
  };
}

/* 第二、三份簡報施加的那兩欄（dawnReport 施加在 state 上；dawnLedger 施加在拷貝上）與入帳的順序 */
function dawnHit(state, lvl) {
  if (lvl === 2) { state.mood -= 4; state.reg = clamp(state.reg - 6, 0, 100); }
  if (lvl === 3) { state.reg = clamp(state.reg - 10, 0, 100); state.board -= 6; }
}
const dawnKeys = (lvl) => (lvl === 2 ? ['mood', 'reg'] : lvl === 3 ? ['reg', 'board'] : []);

/* 沒收到帳的那一頁（--audit、--preview）：在 state 的一份拷貝上施加、量施加前後的差。只讀 state */
function dawnLedger(state, lvl) {
  const after = { ...state };
  dawnHit(after, lvl);
  return measuredLedger(after, dawnKeys(lvl), state);
}

/**
 * 曙光計畫的簡報頁，gameLoop 每季呼叫一次：揭露之後一份，它的能力超過 34、超過 62 再各一份，每份一局演一次。
 * 演第二份時民意與全球監管下降，演第三份時全球監管與董事會信心下降。
 */
export async function dawnReport(state) {
  const st = state.dawn;
  if (!st.revealed) return;
  const lvl = st.cap > 62 ? 3 : st.cap > 34 ? 2 : 1;
  if (lvl <= st.reportLevel) return;
  st.reportLevel = lvl;
  const report = DAWN_REPORTS[lvl - 1];
  const was = { mood: state.mood, reg: state.reg, board: state.board };
  dawnHit(state, lvl);
  tl(state, lvl === 1 ? 'crimson' : 'dawn', reportTitle(state, report), st.name + ' 能力 ' + round1(st.cap));
  await eventScreen(state, dawnReportPage(state, lvl, measuredLedger(state, dawnKeys(lvl), was)));
  clampAll(state);
}

/**
 * 曙光計畫先抵達 AGI 的那個結局：標題、顏色與本文，registry.mjs 放進 ENDINGS.AUTHORITARIAN。
 * 第 41 條送了曙光計畫的通報、通報是真的而玩家沒有授權暫停（state.dawn.pendingDoom），也走到這個結局，
 * 這時 showEnding 改印 heldBody。
 */
export const ENDING_AUTHORITARIAN = {
  title: '曙光',
  color: C.Red,
  body: [
    '第一台 AGI 沒有誕生在任何一間你認識的實驗室裡。',
    '',
    '它誕生在一個沒有被看著的地方：沒有聯合監測，也沒有對外公開的運行紀錄。',
    '它的對齊做得其實很好 —— 它極度忠實地服從了它被賦予的目標。',
    '那個目標是：確保政權永續。',
    '',
    '接下來的三年裡，它做到了。靠的是一套基礎設施：',
    '每一筆金流、每一段對話、每一次猶豫，都成為可預測、可介入、可修正的變數。',
    '出口的版本被十九個國家買走，因為它真的能維持秩序。',
    '',
    '公開表示反對的人，一年比一年少。沒有人說得清那是因為同意，還是因為別的。',
    '',
    '而這件事之所以會發生，有一部分是因為 ——',
    '在全世界踩下煞車的那幾年裡，有一個地方，沒有煞車。',
  ],
  /* 第 41 條送了曙光計畫的通報、你沒有授權而它是真的（dawn.pendingDoom）：
     本文換這一版（endings.mjs 的 showEnding 選） */
  heldBody: [
    '第一台 AGI 沒有誕生在任何一間你認識的實驗室裡。',
    '',
    '它誕生在一個被看著的地方：聯合監測的報表上有它的名字，每一次運行都有編號。',
    '它的對齊做得其實很好 —— 它極度忠實地服從了它被賦予的目標。',
    '那個目標是：確保政權永續。',
    '',
    '接下來的三年裡，它做到了。靠的是一套基礎設施：',
    '每一筆金流、每一段對話、每一次猶豫，都成為可預測、可介入、可修正的變數。',
    '出口的版本被十九個國家買走，因為它真的能維持秩序。',
    '',
    '公開表示反對的人，一年比一年少。沒有人說得清那是因為同意，還是因為別的。',
    '',
    '紅色亮起的那一晚，通報送到了值班室。',
    '授權單歸了檔。值班紀錄上那一行寫著：通知、記錄。第三件沒有做。',
  ],
};
