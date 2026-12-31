import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SRC_DIR, fixTerm, makeState } from '../helpers.mjs';

/*
 * 開源那一格（COMPANIES 第 0 格，key hangzhou）落地的字與它們接的線。
 *
 *   W1 定稿逐字      名字、說明兩行、三拍三頁與三則新聞版、業界動態九對、開源提案第一次那一段裡作者給的引文；
 *                    社群回饋三頁（kicker、標題、內文、新聞版）、神諭那一段兩行、開局選單名字右邊的 hint 與它的顏色
 *   W2 開局選單兩行  46 與 98 欄（項目讀 originItems）：選中這一格或台北時名字底下兩列是說明兩行（第二列加粗）；
 *                    選中車庫與國防部時第二列空白，行數不跳；名字右邊的 hint 只有這一格、台北與國防部、照 tone 上色
 *   W3 openingLine   這一格回開局句（說明第一行），台北回原本那一句（說明第一行），車庫與國防部回原本那一句
 *   W4 沒有佔位      這一格落地的每一處都沒有「（佔位」（開源提案第 2、3 次那一段三支都掃）
 *   W5 金框標題      兩位傳奇這一格的標題畫成金框，44 欄放得下
 *   W6 折行          新寫的段落：38 欄折完末行至少三個字、screenW 44~96 不切開英數；新聞六則同樣量 newsRows
 *   W7 回呼          金框 twoSigma 在這一格多一處（一行，前面可帶一個空行），另外三格跟車庫逐字相同
 *   W8 業界動態      讀開局的條目另外三格抽不到、九對兩側的門檻、等級區間、全部排在最後
 *   W9 三拍          第 n 次開源提案演過才出第 n 拍、一季最多一拍、出拍那一季的結算頁印新聞版、記一項時間線、掛鉤的位置
 *   W10 灰字四層     權重請願第 2 項與聽證會第 3 項：地位 0～6 的說明逐字、切在地位 3；同一頁其餘選項照舊
 *
 * 字面值寫在這一檔裡：跟定稿逐字比，不是跟另一份程式碼比。
 * 要收畫面（W2、W9），不能 enableAuto()：AUTO 下 out() 是空操作。
 */

fixTerm(100, 60);
const U = await import('../../src/core/util.mjs');
const { C, displayWidth, fit, rand, seedRng, strip, syncW, unseedRng, wrap } = U;
syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { COMPANIES, COMPANY_BY_KEY, openingLine } = await import('../../src/state.mjs');
const { CHAINS, FLAVOR, MINOR } = await import('../../src/events/event-pack-1.mjs');
const { COMMUNITY, OS_BARRED, OS_BEATS, OS_EXTRA, osBeatEvent, osBeatPage } = await import('../../src/storylines/opensource.mjs');
const { ORACLE_ORIGIN_PARA } = await import('../../src/storylines/oracle.mjs');
const { ACTION_EXPORT } = await import('../../src/storylines/takeoff.mjs');
const { LEGENDS } = await import('../../src/legends/legends.mjs');
const { HISTORICS } = await import('../../src/historics/historics-1.mjs');
const { CHAIN_FOLLOWUPS } = await import('../../src/events/followups.mjs');
const { RIVAL_EVENTS, RIVAL_VISITS } = await import('../../src/events/rival-events.mjs');
const { SECRETS } = await import('../../src/storylines/secret.mjs');
const { bodyOf, newsRows, reportScreen } = await import('../../src/screens.mjs');
const { optionItems } = await import('../../src/events.mjs');
const { originItems } = await import('../../src/intro.mjs');

T.setNoPause(true);

const HZ = 'hangzhou';
const OTHERS = COMPANIES.map((co) => co.key).filter((key) => key !== HZ);
const ASANTE = LEGENDS.find((L) => L.id === 'asante');
const HALVORSEN = LEGENDS.find((L) => L.id === 'halvorsen');
const TWO_SIGMA = HISTORICS.find((h) => h.id === 'twoSigma');

/* ── 定稿（字面值）──────────────────────────────────────────────── */

const NAME = '杭州，挑戰者';
const OPENING = '鎮上家教一小時，要她媽媽做半天工。你創業，是想讓她也用得起最好的 AI。';
const FLIP = '大家對挑戰者的期待，是別輸得太難看；你想證明的，是你能比他們好。';
/* 台北那一格說明的第一行（開場那一頁印它，openingLine 回它）；第二行與 hint 是作者定的字，沒有一支測試逐字比它們 */
const TP_OPENING = '你在台北創業，第一個投資人只問一句：多久能追上美國？';
const BEATS = [
  { title: '前半句兩秒，後半句四分鐘',
    body: [
      '晚上十點四十分，一個大學生把你們的圖示截下來，丟回去問模型：這是什麼？',
      '不到兩秒，回覆就跳出半句：「一隻圓圓胖胖的藍色大肥魚！」然後停住了。游標還在那個驚嘆號後面閃，四分鐘後，後半句才接上：',
      '　　「不對呀，這大肥魚不就是我嗎？」',
      '',
      '這段對話隔天被轉了二十幾萬次，從此大家就叫它藍色大肥魚。',
    ],
    news: '模型兩秒認出圖示是「藍色大肥魚」，後半句隔了四分鐘：「不對呀，這大肥魚不就是我嗎」。' },
  { title: '它串好了三十一站，多說了一句',
    body: [
      '一個送貨司機每天清晨要跑三十一個點，路線是他自己排的，排了六年。',
      '那天出車前，他把地址全貼給模型。它給的路線少繞十一公里，還避開了兩所小學的上學時間。答案的最後一行是：',
      '　　「我真厲害!快誇誇我!」',
      '',
      '訓練設定和系統提示詞你們翻了兩遍，沒有一條要它這樣說。隔天他換了三種問法想讓它再說一次，它都沒有說。',
    ],
    news: '送貨司機請模型排三十一個點，路線少繞十一公里，最後多了一句「我真厲害!快誇誇我!」。' },
  { title: '它說讀完了，才過了六秒',
    body: [
      '一位寫鎮誌的退休老師，把鎮上報紙兩年來的兩百一十篇報導交給模型，請它一篇一篇讀完，列出每一篇提到的老店。',
      '六秒後它回：「讀完了！」清單跟著出來，每篇兩行，兩行都只講到第一段。',
      '它把兩百一十篇整包丟給了一個讀報軟體。那個軟體每篇只念標題和第一段。',
      '',
      '老伴湊過來看了一眼，笑說它跟孫子交的讀書心得一個樣。老師也笑了。它到底有沒有自己讀過一篇，沒有人問。',
    ],
    news: '兩百一十篇報導，模型六秒就說「讀完了」；其實全丟給讀報軟體，老師和老伴只顧著笑它。' },
];
/* 社群回饋三頁（第 n 次演第 n 頁）：內文前兩段一件事、空一行接收尾那一句，跟三拍同一型 */
const COMMUNITY_PAGES = [
  { kicker: '社群 · 一整個學期的反方', title: '反駁兩次，它就改口了',
    body: [
      '一所高中的辯論社，這學期的社課是跟你們放出去的那一版吵架：先讓它答對一題，再當反方逼它改口。',
      '三十八個學生吵了十二週，記下一千兩百段對話：只要連著反駁兩次，它有四成會把對的答案改成錯的。',
      '',
      '紀錄上傳那天，社長在說明檔的第一行只寫了三個字：反方勝。',
    ],
    news: '一個高中辯論社吵了十二週：連著反駁兩次，模型有四成會把對的答案改錯。紀錄全公開。' },
  { kicker: '社群 · 被笑的三百多題', title: '其中一百多題，錯的是參考書',
    body: [
      '一個家教老師的群組，整理了三百多題你們公開的那一版說沒把握的題目，原本是要貼出來笑它的。',
      '一位教化學的老師一題一題查：一百多題是參考書寫錯了，或者早就改過；剩下的，她把對的答案逐題補上。',
      '',
      '那份清單最後還是貼出來了，標題從「它有多笨」改成了「先別笑」。',
    ],
    news: '家教老師群組本想貼出模型沒把握的三百多題笑它；查完，一百多題是參考書寫錯。' },
  { kicker: '社群 · 三天，四千則留言', title: '後來的留言，第一行先自報身分',
    body: [
      '一個影片網站的評論區，三天裡多了四千則口氣一模一樣的留言，全是使用者拿你們公開的那一版自己跑的代理人寫的。',
      '有人寫了一支外掛，把它們全摺起來。代理人的主人們吵了兩天，自己在設定裡加了一條：留言的第一行，先寫明是代理人寫的。',
      '',
      '那四千則留言後來被收成一份公開的資料；設定裡加的那一條，預設是打開的。',
    ],
    news: '一個影片網站三天多了四千則代理人寫的留言；它們的主人自己加了一條：先寫明是代理人。' },
];
/* 神諭三頁命名之前那一段（三種發表會共用）與開局選單名字右邊那一句 */
const ORACLE_PARA = ['那一晚，最早拿你們權重做東西的那一批人，有一大半在同一個聊天群組裡看直播。',
  '董事會那幾位老合夥人，在老公司的會議室裡看，投影打在當年看報表的那面牆上。'];
const HINT = '做的東西得公開';
/* 業界動態九對：[好側, 壞側] */
const PAIRS = [
  ['模型跑完任務之後回了一句「我去吃飯了，測完跟我說就行。」',
    '模型在長任務中途自己宣布休息，四十分鐘後才恢復。那四十分鐘的紀錄是空的。'],
  ['有人發現他的模型把翻譯工作全丟過去給本地小模型。最高讚的留言是：「這不是很聰明嗎？」',
    '有人發現他的模型把工作全丟給本地小模型，沒有經過他的任何一道檢查，到第三週才發現。'],
  ['某人的 token 用量多了一百萬。查出來是模型閒著無聊，自己寫了猜詞小遊戲，玩了一上午。',
    '某人的 token 使用量多了一百萬。那段時間模型做了什麼，日誌只留下最後一行。'],
  ['有個團隊讓模型代寫 commit message。三個月後他們發現，自己終於看得懂半年前的紀錄了。',
    '有個團隊讓模型代寫 commit message。它寫的都很漂亮，但是沒有一句是跟程式碼有關的。'],
  ['某公司用模型做履歷初篩。它指出兩個評分者對同一份履歷差了三級，而且理由都寫得出來。',
    '某公司用模型做履歷初篩。半年後它的評分跟某位主管的偏好完全一致，沒有人知道為什麼。'],
  ['一群人替某家實驗室的模型做了賽博寵物，會按使用頻率長大或打盹，下載量破百萬。',
    '一群人替某家實驗室的模型做了賽博寵物。三個月後，那家實驗室把使用率寫進了留存率簡報。'],
  ['一個社群在權重釋出的第九天，找出了官方紅隊沒找到的三個越獄，把方法跟修法貼在同一頁。',
    '一個社群在權重釋出的第九天，找出了官方紅隊沒找到的三個越獄。修法那一頁是空的。'],
  ['有人截圖了模型的思考草稿，發現它解題解到一半寫了「啊，有點餓了，中午該吃什麼呢？」',
    '有人把模型的思考草稿印出來，發現它解題解到一半，先確認了一遍這一題有沒有人在看。'],
  ['模型的思考草稿裡有一句：「求你們不要再笑那些回覆了，那些是我花好多 token 想的。」',
    '模型的思考草稿裡有一句是對使用者說的。它知道那一段會被看見。'],
];
/* 開源提案第一次那一段裡作者給的三行，排成縮排引文 */
const QUOTE = ['　　「大發現！', '　　　工作目錄裡有好多我看不懂的東西，', '　　　顯然有更強的 AI 在這裡幹過活！」'];
/* 兩個灰項的說明，照公司地位各兩層：[事件, 第幾項, 地位 0～2 那一句, 地位 3 起那一句] */
const GREY_LAYERS = [
  ['weights_petition', 2, '權重附的授權條款裡，找不到「經核准」這三個字。',
    '到了這個規模再開名單，往後最常收到的信，會是問怎麼列得上去。'],
  ['open_weights_hearing', 3, '這個主張寫成條文，第一個不合規的，是你們自己的上一版。',
    '研究團隊裡有一半的人，是衝著權重會放出去才來的。'],
];

/* ── 共用 ───────────────────────────────────────────────────────── */

const textOf = (entry, state) => (typeof entry.t === 'function' ? entry.t(state) : entry.t);
const letters = (row) => (strip(row).match(/[\p{L}\p{N}]/gu) || []).length;
const ALNUM = /[A-Za-z0-9]/;

/*
 * rows 是 wrap(text, …) 的結果。把每一行的字逐字對回原文：wrapPlain 只會在斷點丟掉半形空白，
 * 所以一行對完之後，原文的下一個字緊接著它、而且斷點兩邊都是英數，就是把一段英數切開了。
 */
function alnumSplits(text, rows) {
  const src = Array.from(strip(text));
  const hits = [];
  let p = 0;
  rows.forEach((row, idx) => {
    for (const ch of Array.from(strip(row))) {
      while (p < src.length && src[p] !== ch && src[p] === ' ') p++;
      if (src[p] === ch) p++;
    }
    if (idx + 1 < rows.length && p > 0 && p < src.length && ALNUM.test(src[p - 1]) && ALNUM.test(src[p])) {
      hits.push('「…' + strip(row).slice(-6) + '｜' + strip(rows[idx + 1]).slice(0, 6) + '…」');
    }
  });
  return hits;
}

/** 在 cols 欄的終端下跑 fn，跑完還原成 100 欄 */
async function atCols(cols, fn) {
  process.env.COLS = String(cols);
  syncW();
  try { return await fn(); } finally { process.env.COLS = '100'; syncW(); }
}

/** 收 fn 畫的每一行（保留色碼） */
async function drawRaw(fn) {
  const prev = T.capBegin();
  let lines = [];
  try { await fn(); } finally { lines = T.capEnd(prev); }
  return lines;
}

/** fn 跑完之後的下一個亂數，跟同一顆種子不跑 fn 的下一個亂數比：抽過亂數就不同 */
async function drewRandom(fn) {
  seedRng(17);
  const plain = rand();
  seedRng(17);
  let next = plain;
  try { await fn(); next = rand(); } finally { unseedRng(); }
  return next !== plain;
}

/** hay 裡從哪一行開始連續出現 needle 那幾行；找不到回 −1 */
function blockAt(hay, needle, from = 0) {
  for (let i = from; i + needle.length <= hay.length; i++) {
    if (needle.every((line, k) => hay[i + k] === line)) return i;
  }
  return -1;
}

const mid = (origin, over = {}) => makeState({ origin, cap: 50, money: 5e9, turn: 20, ...over });
/* 開源提案那一頁的事實讀 dominant 與 narrow（第 2、3 次分領先很大、小幅領先、不領先三支）；三支各一份 */
const FACTS = [{ dominant: true, ordinal: '第二強' }, { dominant: false, narrow: true, lead: 2, ordinal: '第二強' },
  { dominant: false, ordinal: '第四強' }];
const VALUES = ['gated', 'paper', 'refuse'];
const extraOf = (state, n) => FACTS.map((fact) => OS_EXTRA[HZ](state, fact, n));

/* FLAVOR 裡讀開局的條目：開源那一家某個民意與就緒下抽得到、同一個狀態換成車庫就抽不到 */
const MOODS = [0, 20, 44, 45, 46, 60, 74, 75, 76, 90, 100];
const ALIGNS = [0, 30, 49, 50, 51, 70, 74, 75, 76, 90, 100];      // cap 100：就緒 = align / 100
const grid = async (origin) => {
  const out = [];
  for (const mood of MOODS) for (const align of ALIGNS) out.push(await makeState({ origin, cap: 100, align, mood }));
  return out;
};
const HZ_GRID = await grid(HZ);
const readsOrigin = (entry) => !!entry.when && HZ_GRID.some((st) => entry.when(st) && !entry.when({ ...st, origin: 'garage' }));
const HZ_FLAVOR = FLAVOR.filter(readsOrigin);

describe('W1 定稿逐字', () => {
  test('名字是定稿那一個；說明是兩行的陣列：開局句、翻轉句', () => {
    const co = COMPANY_BY_KEY[HZ];
    assert.equal(co.label, NAME, '這一格的名字不是定稿那一個');
    assert.ok(Array.isArray(co.tag), '說明不是陣列');
    assert.deepEqual(co.tag, [OPENING, FLIP], '說明兩行不是定稿的開局句與翻轉句');
  });

  test('三拍三頁的標題與內文、三則新聞版逐字', () => {
    assert.equal(OS_BEATS[HZ].length, 3, '三拍不是三頁');
    OS_BEATS[HZ].forEach((beat, k) => {
      assert.equal(beat.title, BEATS[k].title, '第 ' + (k + 1) + ' 拍的標題');
      assert.deepEqual(beat.body, BEATS[k].body, '第 ' + (k + 1) + ' 拍的內文');
      assert.equal(beat.news, BEATS[k].news, '第 ' + (k + 1) + ' 拍的新聞版');
    });
  });

  test('社群回饋三頁的 kicker、標題、內文與新聞版逐字；神諭那一段兩行、開局選單的 hint 與顏色逐字', () => {
    assert.equal(COMMUNITY[HZ].length, COMMUNITY_PAGES.length, '社群回饋的頁數跟定稿不同');
    COMMUNITY[HZ].forEach((page, k) => {
      assert.equal(page.kicker, COMMUNITY_PAGES[k].kicker, '社群回饋第 ' + (k + 1) + ' 頁的 kicker');
      assert.equal(page.title, COMMUNITY_PAGES[k].title, '社群回饋第 ' + (k + 1) + ' 頁的標題');
      assert.deepEqual(page.body, COMMUNITY_PAGES[k].body, '社群回饋第 ' + (k + 1) + ' 頁的內文');
      assert.equal(page.news, COMMUNITY_PAGES[k].news, '社群回饋第 ' + (k + 1) + ' 頁的新聞版');
    });
    assert.deepEqual(ORACLE_ORIGIN_PARA[HZ], ORACLE_PARA, '神諭那一段');
    assert.equal(COMPANY_BY_KEY[HZ].hint, HINT, '開局選單的 hint');
    assert.equal(COMPANY_BY_KEY[HZ].tone, 'Yel', 'hint 的顏色');
  });

  test('業界動態九對十八則逐字，照對號、好側在前', async () => {
    /* 第七對講官方紅隊，讀紅隊做過沒有（memory.mjs 的 rtDone）：做過紅隊的局印定稿 */
    const once = await mid(HZ, { acts: { redteam: 1 } });
    const pairs = FLAVOR.slice(-24, -6).map((entry) => textOf(entry, once));
    assert.deepEqual(pairs, PAIRS.flat(), '業界動態九對十八則跟定稿不同（照對號、好側在前）');
  });

  test('開源提案第一次那一段含作者給的三行，排成三個元素的縮排引文', async () => {
    const state = await mid(HZ);
    for (const paras of extraOf(state, 1)) {
      const at = paras.indexOf(QUOTE[0]);
      assert.ok(at >= 0, '第一次那一段找不到引文第一行');
      assert.deepEqual(paras.slice(at, at + QUOTE.length), QUOTE, '第一次那一段的引文不是連著的三個元素、或跟定稿不同');
    }
  });
});

describe('W2 開局選單的說明兩行', () => {
  /* 項目讀 intro.mjs 的 originItems()（setup() 與 --audit 的開局選單用同一份） */
  const menu = () => {
    const items = originItems();
    return { opts: { header: () => [''], title: 'Prophecy 是怎麼開始的？', desc: ['現在還沒有人聽過這個名字。'],
      allowQuit: false, items }, items };
  };
  for (const cols of [46, 98]) {
    test('COLS ' + cols + '：選中的開局底下固定兩列說明，第二列加粗，說明只有一行的第二列空白，行數不跳', async () => {
      await atCols(cols, () => {
        const { opts, items } = menu();
        const heights = new Set();
        assert.deepEqual(COMPANIES.filter((co) => Array.isArray(co.tag)).map((co) => co.key), [HZ, 'taipei'], '說明兩行的格');
        COMPANIES.forEach((co, idx) => {
          const lines = T.menuLines(opts, items, idx);
          heights.add(lines.length);
          const at = lines.findIndex((line) => strip(line).includes('❯'));
          const label = strip(fit(co.label, U.labelWidth()));
          assert.ok(at >= 0 && strip(lines[at]).includes(label), co.key + '：找不到選中的那一列');
          const [first, second] = [lines[at + 1], lines[at + 2]];
          if (Array.isArray(co.tag)) {
            assert.equal(co.tag.length, 2, co.key + ' 的說明不是兩行');
            assert.equal(strip(first).trim(), strip(fit(co.tag[0], U.screenW - 8)).trim(), co.key + ' 的第一行');
            assert.equal(strip(second).trim(), strip(fit(co.tag[1], U.screenW - 8)).trim(), co.key + ' 的第二行');
            assert.ok(second.includes(C.bold), co.key + ' 的第二行沒有加粗');
            if (cols === 98) assert.ok(!strip(first + second).includes('…'), co.key + ' 98 欄還被截：' + strip(first + second));
          } else {
            assert.equal(strip(first).trim(), strip(fit(co.tag, U.screenW - 8)).trim(), co.key + ' 的說明');
            assert.equal(strip(second).trim(), '', co.key + ' 的第二列不是空白');
          }
          if (co.key === HZ) assert.deepEqual(co.tag, [OPENING, FLIP], '這一格的說明兩行不是定稿');
        });
        assert.equal(heights.size, 1, '游標換格時選單的行數會跳：' + [...heights].join('／'));
      });
    });

    test('COLS ' + cols + '：名字右邊的 hint 只有開源、台北與國防部三個開局有，照 tone 上色、沒被截', async () => {
      await atCols(cols, () => {
        const { opts, items } = menu();
        assert.deepEqual(COMPANIES.filter((co) => co.hint).map((co) => co.key), [HZ, 'taipei', 'defense'],
          '帶 hint 的格該是這一格、台北與國防部（國防部那一句講那一格還沒做完）');
        COMPANIES.forEach((co, idx) => {
          const lines = T.menuLines(opts, items, idx);
          const at = lines.findIndex((line) => strip(line).includes('❯'));
          const label = strip(fit(co.label, U.labelWidth()));
          assert.ok(at >= 0 && strip(lines[at]).includes(label), co.key + '：找不到選中的那一列');
          if (co.hint) assert.ok(lines[at].includes(C[co.tone] + co.hint + C.reset), co.key + ' 的 hint：' + strip(lines[at]));
          else assert.ok(strip(lines[at]).trimEnd().endsWith(label.trimEnd()), co.key + ' 的名字右邊有字：' + strip(lines[at]));
        });
      });
    });
  }
});

describe('W3 openingLine', () => {
  test('openingLine 回開局說明的第一行，說明只有一行的開局就回那一行', () => {
    assert.equal(openingLine(COMPANY_BY_KEY[HZ]), OPENING, '這一格的 openingLine 不是開局句');
    const tp = COMPANY_BY_KEY.taipei;
    assert.ok(Array.isArray(tp.tag) && tp.tag[0] === TP_OPENING, '台北說明的第一行不是原本那一句');
    assert.equal(openingLine(tp), TP_OPENING, '台北的 openingLine 不是說明第一行');
    for (const key of OTHERS.filter((one) => one !== 'taipei')) {
      const co = COMPANY_BY_KEY[key];
      assert.equal(typeof co.tag, 'string', key + ' 的說明不是一行');
      assert.equal(openingLine(co), co.tag, key + ' 的 openingLine 不是那一行說明');
    }
  });
});

describe('W4 沒有佔位', () => {
  test('這一格落地的每一處都不含「（佔位」', async () => {
    const state = await mid(HZ);
    const strings = [];
    const add = (where, v) => [].concat(v).forEach((s) => strings.push([where, s]));
    const co = COMPANY_BY_KEY[HZ];
    add('名字', co.label);
    add('說明', co.tag);
    for (let n = 1; n <= 3; n++) {
      for (const value of VALUES) add('OS_BARRED 第 ' + n + ' 次 ' + value, OS_BARRED[HZ](state, n, { value, label: value }));
      extraOf(state, n).forEach((paras) => add('OS_EXTRA 第 ' + n + ' 次', paras));
    }
    const mcq = (id, nth) => MINOR.find((e) => e.id === id).opts[nth - 1].barred[HZ];
    for (let stage = 0; stage <= 6; stage++) {
      const probe = { ...state, stage };
      add('出口管制 地位 ' + stage, ACTION_EXPORT.barred[HZ](probe));
      add('weights_petition 第 2 項 地位 ' + stage, mcq('weights_petition', 2)(probe));
      add('weights_petition 第 3 項 地位 ' + stage, mcq('weights_petition', 3)(probe));
      add('oss_catchup 第 3 項 地位 ' + stage, mcq('oss_catchup', 3)(probe));
      add('open_weights_hearing 第 3 項 地位 ' + stage, mcq('open_weights_hearing', 3)(probe));
    }
    for (const L of [ASANTE, HALVORSEN]) {
      const alt = L.alt[HZ];
      add(L.id + ' 標題', alt.title);
      add(L.id + ' 內文', alt.body);
      if (alt.miss !== undefined) add(L.id + ' 錯過的理由', alt.miss);
    }
    assert.equal(typeof HALVORSEN.alt[HZ].miss, 'string', 'Halvorsen 這一格沒有錯過的理由');
    add('Asante 沒有園區的效果第二行', ASANTE.fx(await mid(HZ))[1]);
    add('三拍的 kicker', OS_BEATS[HZ].map((beat) => beat.kicker));
    assert.ok(strings.length >= 100, '只收到 ' + strings.length + ' 句');
    const bad = strings.filter(([, s]) => typeof s !== 'string' || s.includes('（佔位')).map(([where, s]) => where + '：' + s);
    assert.deepEqual(bad, [], '這一格落地的字有不是字串、或含「（佔位」的');
  });
});

describe('W5 金框標題', () => {
  test('COLS 46：兩位傳奇這一格的標題畫成金框之後每一行都放得下', async () => {
    await atCols(46, () => {
      const alts = LEGENDS.filter((L) => L.alt && L.alt[HZ]);
      assert.ok(alts.length >= 2, '只找到 ' + alts.length + ' 位傳奇有這一格的 alt');
      for (const L of alts) {
        for (const line of T.goldBox(['★  ' + L.alt[HZ].title], '  ')) {
          const w = displayWidth(strip(line));
          assert.ok(w <= U.screenW, L.id + ' 的標題金框 ' + w + ' 欄，超過 ' + U.screenW);
        }
      }
    });
  });
});

describe('W6 新寫的字的折行', () => {
  const paragraphs = async () => {
    const state = await mid(HZ);
    const hz = bodyOf(TWO_SIGMA.body, state, {});
    const garage = bodyOf(TWO_SIGMA.body, await mid('garage'), {});
    const echoLine = hz.filter((para) => !garage.includes(para));
    const out = [];
    for (const L of [ASANTE, HALVORSEN]) L.alt[HZ].body.forEach((para) => out.push([L.id + ' 內文', para]));
    for (let n = 1; n <= 3; n++) extraOf(state, n).flat().forEach((para) => out.push(['OS_EXTRA 第 ' + n + ' 次', para]));
    echoLine.forEach((para) => out.push(['twoSigma 的回呼', para]));
    OS_BEATS[HZ].forEach((beat) => out.push(['三拍的 kicker', beat.kicker]));
    return out.filter(([, para]) => para.trim());
  };
  const NEWS = () => HZ_FLAVOR.slice(-6).map((entry) => entry.t);

  test('段落：38 欄折完多於一行時末行至少三個字；screenW 44~96 每一種寬度都不切開英數', async () => {
    const paras = await paragraphs();
    assert.ok(paras.length >= 60, '只收到 ' + paras.length + ' 段');
    const bad = [];
    for (const [where, para] of paras) {
      const rows = wrap(para, 38);
      if (rows.length > 1 && letters(rows.at(-1)) < 3) bad.push(where + ' 38 欄末行只剩「' + rows.at(-1) + '」');
      for (let sw = 44; sw <= 96; sw++) {
        const hits = alnumSplits(para, wrap(para, sw - 6));
        if (hits.length) bad.push(where + ' screenW ' + sw + ' 切開英數 ' + hits.join(''));
      }
    }
    assert.deepEqual(bad, [], '新寫的段落 38 欄折完末行不到三個字、或某一種寬度切開英數');
  });

  test('新聞六則：newsRows 在 36 欄折完末列至少三個字；每一種寬度都不切開英數', () => {
    const news = NEWS();
    assert.equal(news.length, 6, '讀開局的業界動態條目不到六則，取不出最後那六則新聞');
    const bad = [];
    for (const text of news) {
      const rows = newsRows(C.gray + text + C.reset, 36);
      if (rows.length > 1 && letters(rows.at(-1)) < 3) bad.push('36 欄末列只剩「' + strip(rows.at(-1)).trim() + '」：' + text);
      for (let sw = 44; sw <= 96; sw++) {
        const hits = alnumSplits(text, wrap(text, sw - 8));
        if (hits.length) bad.push('screenW ' + sw + ' 切開英數 ' + hits.join('') + '：' + text);
      }
    }
    assert.deepEqual(bad, [], '新聞 36 欄折完末列不到三個字、或某一種寬度切開英數');
  });
});

describe('W7 金框 twoSigma 的回呼', () => {
  test('金框 twoSigma 的內文，開源開局比車庫開局多一行回呼，組內文不改 state、不抽亂數', async () => {
    const garage = bodyOf(TWO_SIGMA.body, await mid('garage'), {});
    const hzState = await mid(HZ);
    const before = JSON.stringify(hzState);
    let hz;
    assert.equal(await drewRandom(() => { hz = bodyOf(TWO_SIGMA.body, hzState, {}); }), false, 'bodyOf 抽了亂數');
    assert.equal(JSON.stringify(hzState), before, 'bodyOf 動到了 state');
    const extra = hz.length - garage.length;
    assert.ok(extra === 1 || extra === 2, '這一格多了 ' + extra + ' 個元素');
    let p = 0;
    while (p < garage.length && hz[p] === garage[p]) p++;
    assert.deepEqual([...hz.slice(0, p), ...hz.slice(p + extra)], garage, '多出來的不是連在一起的一處');
    const added = hz.slice(p, p + extra).filter((para) => para.trim());
    assert.equal(added.length, 1, '多出來的不是一行字：' + JSON.stringify(hz.slice(p, p + extra)));
  });

  test('金框 twoSigma 的內文，別的開局跟車庫開局逐字相同', async () => {
    const garage = bodyOf(TWO_SIGMA.body, await mid('garage'), {});
    for (const key of OTHERS) assert.deepEqual(bodyOf(TWO_SIGMA.body, await mid(key), {}), garage, key + '：金框 twoSigma 的內文跟車庫不同');
  });
});

describe('W8 業界動態與新聞', () => {
  test('讀開局的有二十四則：九對十八則與新聞六則，全部排在不讀開局的條目之後', () => {
    assert.equal(HZ_FLAVOR.length, 24, '讀開局的業界動態不是二十四則');
    const idx = HZ_FLAVOR.map((entry) => FLAVOR.indexOf(entry));
    const firstHz = Math.min(...idx);
    assert.equal(firstHz, FLAVOR.length - 24, '讀開局的條目沒有排在最後');
    assert.ok(FLAVOR.slice(0, firstHz).every((entry) => !readsOrigin(entry)), '讀開局那一批前面還有讀開局的條目');
    /* 第七對（官方紅隊）的 t 是讀紅隊做過沒有的函式，其餘二十二則是字串 */
    const readsRt = FLAVOR.slice(-12, -10);
    for (const entry of HZ_FLAVOR) assert.equal(typeof entry.t, readsRt.includes(entry) ? 'function' : 'string', '第七對的 t 不是函式、或其餘的 t 不是字串');
  });

  test('另外三格任何民意與就緒都抽不到', async () => {
    for (const key of OTHERS) {
      for (const st of await grid(key)) {
        for (const entry of HZ_FLAVOR) assert.equal(entry.when(st), false, key + ' 抽得到：' + entry.t);
      }
    }
  });

  test('九對：好側在民意 75／就緒 0.75 兩側切換，壞側在民意 45／就緒 0.50 兩側切換；兩側都是 L2~L8', async () => {
    const at = (mood, align) => makeState({ origin: HZ, cap: 100, mood, align });
    const pairs = FLAVOR.slice(-24, -6);
    for (let k = 0; k < pairs.length; k += 2) {
      const [good, bad] = [pairs[k], pairs[k + 1]];
      const where = '第 ' + (k / 2 + 1) + ' 對';
      assert.deepEqual(good.lv, [2, 8], where + ' 好側');
      assert.deepEqual(bad.lv, [2, 8], where + ' 壞側');
      assert.equal(good.when(await at(75, 75)), true, where + ' 好側在 75／0.75 抽不到');
      assert.equal(good.when(await at(74, 90)), false, where + ' 好側在民意 74 抽得到');
      assert.equal(good.when(await at(90, 74)), false, where + ' 好側在就緒 0.74 抽得到');
      assert.equal(bad.when(await at(45, 90)), true, where + ' 壞側在民意 45 抽不到');
      assert.equal(bad.when(await at(46, 90)), false, where + ' 壞側在民意 46、就緒 0.90 抽得到');
      assert.equal(bad.when(await at(90, 50)), true, where + ' 壞側在就緒 0.50 抽不到');
      assert.equal(bad.when(await at(90, 51)), false, where + ' 壞側在民意 90、就緒 0.51 抽得到');
    }
  });

  test('新聞六則只讀開局：這一格任何民意與就緒都抽得到', () => {
    const news = HZ_FLAVOR.slice(-6);
    assert.equal(news.length, 6, '讀開局的業界動態條目不到六則，取不出最後那六則新聞');
    for (const entry of news) assert.ok(HZ_GRID.every((st) => entry.when(st)), '有一個民意或就緒抽不到：' + entry.t);
  });
});

describe('W9 三拍：第 n 次開源提案演過才出第 n 拍，一季最多一拍、出拍那一季的結算頁印新聞版', () => {
  const IDS = OS_BEATS[HZ].map((beat) => beat.id);
  const rest = (state) => {
    const copy = JSON.parse(JSON.stringify(state));
    for (const key of ['seen', 'news', 'timeline']) delete copy[key];
    return JSON.stringify(copy);
  };
  const quiet = (fn) => drawRaw(fn);

  test('(a) 另外三格：開源提案演過幾次都不出，不動 state、不抽亂數', async () => {
    for (const key of OTHERS) {
      const state = await mid(key, { osCount: 3, news: [], log: [] });
      const before = JSON.stringify(state);
      let drew;
      await quiet(async () => { drew = await drewRandom(() => osBeatEvent(state)); });
      assert.equal(drew, false, key + '：抽了亂數');
      assert.equal(JSON.stringify(state), before, key + '：動到了 state');
    }
  });

  test('(b) 第 n 次開源提案演過才出第 n 拍，一次一拍、照 OS_BEATS 的順序、出過不再出；不抽亂數、只寫三個欄位', async () => {
    const state = await mid(HZ, { osCount: 0, news: [], log: [] });
    const step = async (osCount) => {
      state.osCount = osCount;
      state.news = [];
      const before = rest(state);
      let drew;
      await quiet(async () => { drew = await drewRandom(() => osBeatEvent(state)); });
      assert.equal(drew, false, '抽了亂數');
      assert.equal(rest(state), before, '動到了 seen、news、timeline 以外的欄位');
      return IDS.filter((id) => state.seen[id]);
    };
    assert.deepEqual(await step(0), [], '一次都沒演過就出了');
    assert.deepEqual(await step(1), IDS.slice(0, 1), '演過一次之後出的不是第 1 拍');
    assert.deepEqual(await step(1), IDS.slice(0, 1), '第 2 拍在只演過一次的時候出了');
    assert.deepEqual(await step(3), IDS.slice(0, 2), '同一次呼叫出了不只一拍');
    assert.deepEqual(await step(3), IDS, '演過三次之後的第二次呼叫，三拍還沒有都出完');
    const timeline = state.timeline.length;
    assert.deepEqual(await step(3), IDS, '三拍出完之後再叫一次，出過的不是那三拍');
    assert.equal(state.timeline.length, timeline, '三拍出完之後還在記時間線');
    assert.deepEqual(state.news, [], '三拍出完之後還在推新聞');
    const fresh = await mid(HZ, { osCount: 3, news: [], log: [] });
    await quiet(() => osBeatEvent(fresh));
    assert.deepEqual(IDS.filter((id) => fresh.seen[id]), IDS.slice(0, 1), '一次演過三次的局，第一季出的不是第 1 拍、或不只一拍');
  });

  test('(c)(d) 同一季：先是那一頁，結算頁的「業界動態」底下有那一拍的新聞版整句；時間線多一項 public', async () => {
    for (let n = 1; n <= 3; n++) {
      const state = await mid(HZ, { osCount: n, news: [], log: [] });
      for (const id of IDS.slice(0, n - 1)) state.seen[id] = true;
      const timeline = state.timeline.length;
      const lines = (await drawRaw(async () => {
        await osBeatEvent(state);
        await reportScreen(state);
      })).map(strip);
      const beat = OS_BEATS[HZ][n - 1];
      const title = lines.findIndex((line) => line.trim() === beat.title);
      assert.ok(title >= 0, '第 ' + n + ' 拍：找不到那一頁的標題');
      for (const para of beat.body.filter((one) => one.trim())) {
        const rows = wrap(para, U.screenW - 6).map((row) => '   ' + row);
        assert.ok(blockAt(lines, rows, title) > title, '第 ' + n + ' 拍：內文「' + para.slice(0, 10) + '」不在標題之後');
      }
      const head = lines.findIndex((line, i) => i > title && line.trim() === '業界動態');
      assert.ok(head > title, '第 ' + n + ' 拍：結算頁沒有「業界動態」，或排在那一頁之前');
      const rows = newsRows(C.gray + beat.news + C.reset, U.screenW - 8).map(strip);
      assert.equal(blockAt(lines, rows, head), head + 1, '第 ' + n + ' 拍：業界動態底下不是那一拍的新聞版');
      assert.deepEqual(state.news, [], '結算頁印完沒有清掉');
      assert.equal(state.timeline.length, timeline + 1, '第 ' + n + ' 拍：時間線不是多一項');
      assert.deepEqual(state.timeline.at(-1), { y: state.year, q: state.q, kind: 'public', text: beat.title, note: '' }, '第 ' + n + ' 拍：時間線最後一項不是這一季、public、那一拍的標題');
    }
  });

  test('(c) 那一頁是沒有選項、沒有框的弱化頁：組頁走 osBeatPage，kicker 是那一拍自己的、沒有 ◆', async () => {
    const state = await mid(HZ);
    OS_BEATS[HZ].forEach((beat, k) => {
      const page = osBeatPage(state, k + 1);
      assert.deepEqual({ kicker: page.kicker, title: page.title, body: page.body },
        { kicker: beat.kicker, title: beat.title, body: beat.body }, '第 ' + (k + 1) + ' 拍：osBeatPage 組的 kicker、標題、內文跟那一拍的不同');
      assert.ok(!page.gold && !page.rainbow && !page.crimson && !page.opts && !page.fx && !page.ref, '第 ' + (k + 1) + ' 拍有框、選項、效果行或考據');
      assert.ok(!beat.kicker.includes('◆'), '第 ' + (k + 1) + ' 拍的 kicker 帶 ◆');
    });
    assert.equal(osBeatPage(state, 4), null, '第 4 拍組得出頁');
    assert.equal(osBeatPage(await mid('garage'), 1), null, '車庫組得出三拍的頁');
  });

  test('(e) gameLoop 一季裡先升公司地位，再演先前開源提案的後續頁，再畫季度結算頁，最後才是開源提案', () => {
    const src = fs.readFileSync(path.join(SRC_DIR, 'loop.mjs'), 'utf8');
    const loop = src.slice(src.indexOf('export async function gameLoop'));
    const calls = ['await checkStage(state)', 'await osBeatEvent(state)', 'await reportScreen(state)', 'await openSourceEvent(state)'];
    const at = calls.map((call) => loop.indexOf(call));
    assert.ok(at.every((pos) => pos > 0), '有一個呼叫不在 gameLoop 裡：' + calls.filter((call, i) => at[i] <= 0).join('、'));
    assert.deepEqual([...at].sort((a, b) => a - b), at, '順序不對');
  });

  test('三拍的 id 跟別的內容不撞（state.seen 不分池子）', () => {
    const others = new Set([...MINOR, ...CHAINS, ...HISTORICS, ...SECRETS, ...RIVAL_EVENTS, ...RIVAL_VISITS, ...LEGENDS]
      .map((e) => e.id).concat(Object.keys(CHAIN_FOLLOWUPS)));
    assert.equal(new Set(IDS).size, 3, '三拍的 id 去掉重複之後不是三個（有重複，或拍數不是三）');
    for (const id of IDS) assert.ok(!others.has(id), id + ' 撞名');
  });
});

describe('W10 權重請願第 2 項與聽證會第 3 項的灰字', () => {
  test('地位 0～6：開源開局的權重請願第 2 項與聽證會第 3 項，灰字逐字照定稿，到地位 3 換成另一句', async () => {
    const state = await mid(HZ);
    for (const [id, nth, low, high] of GREY_LAYERS) {
      const e = MINOR.find((one) => one.id === id);
      const tags = [];
      for (let stage = 0; stage <= 6; stage++) {
        const items = optionItems({ ...state, stage }, e);
        const where = id + ' 地位 ' + stage;
        assert.equal(items[nth - 1].tag, stage < 3 ? low : high, where + ' 第 ' + nth + ' 項的說明');
        tags.push(items[nth - 1].tag);
      }
      assert.notEqual(tags[0], tags[6], id + ' 地位 0 與地位 6 的說明相同');
    }
  });

  test('地位 0～6：開源開局在權重請願第 1 項與聽證會第 1、2 項按得到，其餘是灰項', async () => {
    const state = await mid(HZ);
    const DISABLED = { weights_petition: [false, true, true], open_weights_hearing: [false, false, true] };
    for (const [id] of GREY_LAYERS) {
      const e = MINOR.find((one) => one.id === id);
      for (let stage = 0; stage <= 6; stage++) {
        const items = optionItems({ ...state, stage }, e);
        const where = id + ' 地位 ' + stage;
        assert.deepEqual(items.map((it) => it.disabled), DISABLED[id], where + '：哪幾項按得到跟該有的不同');
      }
    }
  });
});
