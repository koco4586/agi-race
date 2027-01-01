import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState, report } from '../helpers.mjs';

/*
 * 曙光線與公約線的旁白只述說、寫成中性（不帶政治色彩與立場），角色台詞的通用版一字不動；只改旁白這一點是設計定的。
 *
 * 照 state 讀的旁白：
 *   Z1  公開呼籲頁的紅字，曙光揭露之前與簽約之後讀同一句（不寫任何國家或計畫的名字、不寫家數），
 *       揭露了、還沒簽約讀另一句，兩句都不是原句、66 欄以內
 *   Z2  推動共管停滯、差距太大那一句：你領先讀另一句、寫出曙光計畫的名字、80 欄以內，落後照原句，兩支抽的亂數一樣多
 *   Z3  二級文明在 2045 年、沒有任何一方抵達讀另一版本文（中段換掉、前後照舊），有人抵達照原本文，
 *       兩版在 46 與 98 欄都不超寬
 *   Z4  公約那一則（對方設施的回水溫度）第三項的結算句，帳後面那一句照原句（帳本身由 hand-ledger.test.mjs 的 H4 檢查）
 *   Z5  看不懂的方案整份公開、沒有活著的對手那一句效果行，揭露之後寫名字、揭露之前不寫名字（有對手那一支本來就分兩句）
 * 只換旁白、台詞不動：
 *   Z6  台詞逐字等於這一支寫死的原文：批准程序的戰略學者、對方首席科學家的部門、退出那一家的引文、視察員那一頁她說的
 *       與法務的三條路、外交顧問念的那一段與封面上的八個字、人權研究員
 *   Z7  曙光結局兩版在目標、它怎麼做到的、反對的人那三處讀同一句；第 41 條那一版的開頭是它自己那一句
 *   Z8  視察員的選單順序與效果不動，名字帶內文的序數、24 欄以內（連對方首席科學家那一則第 1 項的名字與花費）
 *   Z9  修正案不寫死年數
 *
 * 換上的字逐字等於快照（picked-words.test.mjs 的 PW1）；Z5 那一句、Z8 首席科學家那一項的名字、修正案 pactAmend
 * 內文的 b[0]、b[5] 兩句不逐字檢查是設計定的，Z9 只核整份內文沒有寫死年數。這一檔核畫面在哪一種局讀換上的那一格、
 * 哪一種局讀原句，原來那幾句寫死在這一檔拿來比；Z6 的台詞與 Z7 第 41 條那一版的開頭也寫死在這一檔、逐字比。
 * 揭露頁共管推不動那一行（能力沒到 L4 併成一行）由 accord-gate.test.mjs 的 R2 檢查。
 */

const U = await import('../../src/core/util.mjs');
const { C, displayWidth, rand, seedRng, strip, unseedRng } = U;
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { appealPage } = await import('../../src/actions.mjs');
const { ENDING_AUTHORITARIAN, dawnReportPage } = await import('../../src/storylines/dawn.mjs');
const { ACCORD_STAGES, ACTION_ACCORD, ENDING_UNITED, PACT_EVENTS, TALK_EVENTS } = await import('../../src/storylines/accord.mjs');
const { opaquePlanEvent } = await import('../../src/historics/historics-1.mjs');
const { collectEnding } = await import('../../src/audit.mjs');

async function atCols(cols, fn) {
  process.env.COLS = String(cols);
  U.syncW();
  try { return await fn(); } finally { delete process.env.COLS; U.syncW(); }
}

const tick = () => new Promise((done) => setTimeout(done, 1));
const listening = () => process.stdin.listenerCount('keypress') > 0;

/*
 * 跑一個有選項頁的入口（照 debt-drop.test.mjs 的按法）：暫停關掉，等選項頁掛上監聽，按下 label 那一項，
 * 收按下去之後畫的每一行（去色碼）。入口沒停在選項頁（被機率閘掉）回傳 null。
 */
async function choose(entry, label) {
  let done = false;
  let after = null;
  T.setNoPause(true);
  T.capBegin();
  const pending = Promise.resolve().then(entry).finally(() => { done = true; });
  try {
    for (let i = 0; i < 400 && !listening() && !done; i++) await tick();
    const menu = T.capEnd(null).map(strip);
    if (!listening()) { await pending; return null; }
    const row = menu.find((line) => /(\d+)\.\s/.test(line) && line.includes(label));
    assert.ok(row, '選項頁上沒有「' + label + '」，探針壞了');
    const key = row.match(/(\d+)\.\s/)[1];
    T.capBegin();
    process.stdin.emit('keypress', key, { name: key });
    await pending;
    after = T.capEnd(null).map(strip);
  } finally {
    T.capEnd(null);
    process.stdin.removeAllListeners('keypress');
    T.setNoPause(false);
  }
  return after;
}

/* 一頁收下來的字接成一串、拿掉半形空白（折行斷在空白上），找整段 */
const squash = (text) => text.split(' ').join('');
const flat = (lines) => squash(lines.map((line) => strip(line)).join(''));

const OLD_WARN = '警告：監管綁得住四家公司，綁不住不需要對任何人解釋的政權。';
const OLD_STALL = '差距太大了。領先的一方沒有理由坐下來談。';
const NAMED = ['曙光', '國家', '政權', '中東', '計畫'];
const COUNTED = /[0-9一二三四五六七八九十兩]家/;

describe('照 state 讀的旁白', () => {
  test('Z1 公開呼籲頁的紅字：揭露之前與簽約之後同一句、不寫名字與家數，揭露了另一句', async () => {
    /* 公開呼籲頁說明的第二行（紅字） */
    const warnOf = async (revealed, united) => {
      const state = await makeState();
      state.dawn.revealed = revealed;
      state.united = united;
      const line = appealPage(state).desc[1];
      assert.ok(line.startsWith(C.Red), '紅字那一行不是 C.Red：' + JSON.stringify(line));
      return { text: strip(line), name: state.dawn.name };
    };
    const before = await warnOf(false, false);
    const named = await warnOf(true, false);
    const signed = await warnOf(true, true);
    assert.equal(signed.text, before.text, '簽約之後讀的不是揭露之前那一句');
    assert.notEqual(named.text, before.text, '揭露之後跟揭露之前同一句');
    for (const word of [...NAMED, before.name].filter(Boolean)) {
      assert.ok(!before.text.includes(word), '揭露之前那一句寫了名字（' + word + '）：' + before.text);
    }
    assert.ok(!COUNTED.test(before.text), '揭露之前那一句寫死了家數：' + before.text);
    for (const one of [before, named]) {
      assert.ok(one.text && one.text !== OLD_WARN, '紅字還是原句或空的');
      assert.ok(displayWidth(one.text) <= 66, '紅字 ' + displayWidth(one.text) + ' 欄（上限 66）：' + one.text);
    }
  });

  test('Z2 推動共管停滯、差距太大那一句：你領先讀另一句、寫出曙光計畫的名字，落後照原句', async () => {
    /* 推動共管沒擲中、跟曙光計畫差距太大：領先與落後同一個種子、同一個機率（對齊、信任寫死），只差誰在前面 */
    const stallOf = async (cap, dawnCap, seed) => {
      const state = await makeState({ cap, align: 40, accord: 30 });
      state.dawn.revealed = true;
      state.dawn.cap = dawnCap;
      seedRng(seed);
      try {
        await ACTION_ACCORD.run(state);
        return { log: state.log.map((line) => strip(line).trim()), next: rand(), name: state.dawn.name };
      } finally { unseedRng(); }
    };
    let stalled = 0;
    for (let seed = 1; seed <= 40 && stalled < 3; seed++) {
      const lead = await stallOf(80, 20, seed);
      const behind = await stallOf(20, 80, seed);
      assert.equal(lead.next, behind.next, '種子 ' + seed + '：領先與落後兩支抽的亂數不一樣多');
      const at = lead.log.findIndex((line) => line.includes('停滯'));
      const back = behind.log.findIndex((line) => line.includes('停滯'));
      assert.equal(at < 0, back < 0, '種子 ' + seed + '：領先與落後一支停滯一支沒有');
      if (at < 0) continue;
      stalled++;
      assert.equal(behind.log[back + 1], OLD_STALL, '落後那一支不是原句');
      assert.ok(lead.log[at + 1] && lead.log[at + 1] !== OLD_STALL, '領先那一支還是原句：' + lead.log[at + 1]);
      assert.ok(lead.log[at + 1].includes(lead.name), '領先太多那一句沒有寫出曙光計畫的名字：' + lead.log[at + 1]);
      assert.ok(displayWidth(lead.log[at + 1]) <= 80, '種子 ' + seed + '：' + ACTION_ACCORD.id + ' 停滯、你領先那一句 '
        + displayWidth(lead.log[at + 1]) + ' 欄（上限 80）');
    }
    assert.ok(stalled > 0, '四十個種子都沒有停滯，探針壞了');
  });

  test('Z3 二級文明 2045 年沒有一方抵達讀另一版本文、有人抵達讀原本文，46 與 98 欄都不超寬', async () => {
    /* 簽約中、2045 年。沒有任何一方抵達讀 waitBody，有人抵達讀原本文 */
    const BEFORE = '評估方法互認，權重共管，緊急暫停機制的按鈕，兩邊都按得到。';
    const AFTER = '常溫超導與封閉式核融合把能源的邊際成本推到接近零；';
    const WOKE = ['它醒來的時候，屬於所有人。', '接下來的四十年，是人類文明史上最不像歷史的一段時間。'];
    const at2045 = (cap) => (probe) => ({ ...probe, year: 2045, q: 1, united: true, cap,
      dawn: { ...probe.dawn, cap: 70 }, rivals: probe.rivals.map((rival) => ({ ...rival, cap: Math.min(rival.cap, 60) })) });
    assert.ok(Array.isArray(ENDING_UNITED.waitBody), 'ENDING_UNITED 沒有 waitBody');
    const wait = ENDING_UNITED.waitBody.filter(Boolean);
    for (const cols of [46, 98]) {
      await atCols(cols, async () => {
        const waited = await collectEnding('UNITED', at2045(80));
        const arrived = await collectEnding('UNITED', at2045(100));
        for (const [name, page] of [['沒有人抵達', waited], ['有人抵達', arrived]]) {
          const over = page.map((line) => strip(line)).flatMap((line, i) => (displayWidth(line) > U.screenW
            ? ['第 ' + (i + 1) + ' 行：' + displayWidth(line) + ' 欄（上限 ' + U.screenW + '）：' + line.trim()] : []));
          assert.equal(over.length, 0, report(cols + ' 欄、' + name + '：結局頁超過版面寬的行', over));
          assert.ok(flat(page).includes(BEFORE) && flat(page).includes(AFTER), cols + ' 欄、' + name + '：前後那幾段不在');
        }
        for (const para of wait) assert.ok(flat(waited).includes(squash(para)), cols + ' 欄：沒有人抵達那一版少了「' + para + '」');
        for (const para of WOKE) {
          assert.ok(!flat(waited).includes(squash(para)), cols + ' 欄：沒有人抵達那一版還印「' + para + '」');
          assert.ok(flat(arrived).includes(squash(para)), cols + ' 欄：有人抵達那一版少了「' + para + '」');
        }
      });
    }
  });

  test('Z4 公約那一則（對方設施的回水溫度）第三項的結算句，帳後面那一句照原句', async () => {
    /* 第三項「記錄存檔」：帳是 hand-ledger.test.mjs 的 H4 檢查的；這裡只核帳後面那一句 */
    const site = PACT_EVENTS.find((one) => one.id === 'pactTheirSite');
    const shelve = site.opts[2];
    for (const pact of [50, 10]) {
      const state = await makeState({ united: true, pact, sins: 2 });
      const said = shelve.fx(state);
      assert.ok(said.endsWith('曙光計畫推進速度 +8%（他們知道那條線可以踩）'), '履約 ' + pact + '：結算句後半變了：' + said);
    }
  });

  test('Z5 看不懂的方案整份公開那一句效果行：揭露之後寫名字、揭露之前不寫名字', async () => {
    /* 四家對手都不在了：效果行「所有人都拿到了它」那一句，揭露前後各演一局 */
    const allGot = async (revealed) => {
      for (let seed = 1; seed <= 300; seed++) {
        const state = await makeState({ cap: 60, compute: 90, money: 5e9, turn: 30 });
        state.rivals.forEach((rival) => { rival.alive = false; });
        state.dawn.revealed = revealed;
        state.seen.opaquePlanSeed = 1;
        seedRng(seed);
        let page;
        try { page = await atCols(98, () => choose(() => opaquePlanEvent(state), '不執行，把整份方案公開')); } finally { unseedRng(); }
        if (!page) continue;
        const line = page.map((row) => row.trim()).find((row) => row.startsWith('所有人都拿到了它'));
        assert.ok(line, '揭露' + (revealed ? '之後' : '之前') + '：結果頁沒有「所有人都拿到了它」那一句，探針壞了');
        return { line, name: state.dawn.name };
      }
      return assert.fail('三百個種子都沒有演到看不懂的方案');
    };
    const hidden = await allGot(false);
    const shown = await allGot(true);
    assert.ok(shown.line.includes(shown.name), '揭露之後沒有寫名字：' + shown.line);
    assert.ok(!shown.line.includes('不需要對任何人解釋'), '揭露之後還印揭露之前的代稱：' + shown.line);
    for (const word of [...NAMED, hidden.name]) {
      assert.ok(!hidden.line.includes(word), '揭露之前那一句寫了名字（' + word + '）：' + hidden.line);
    }
  });
});

describe('只換旁白、台詞一字不動', () => {
  test('Z6 角色台詞逐字等於這裡寫死的原文', async () => {
    const state = await makeState();
    state.dawn.revealed = true;

    /* 台詞（原文寫死在這裡） */
    const ratify = ACCORD_STAGES.find((one) => one.at === 75);
    assert.ok(ratify.body.includes('　　「你要求我們相信一個從來沒有守過任何承諾的政權。」'), '批准程序：戰略學者那一句變了');
    const ask = TALK_EVENTS.find((one) => one.id === 'talkTheirAsk');
    assert.ok(ask.b(state).includes('　　　他們的回答都是：那是美國人的宣傳。'), '對方首席科學家：他的部門那一句變了');
    const exit = PACT_EVENTS.find((one) => one.id === 'pactExit');
    assert.ok(exit.b({ ...state, united: true, dawnWatch: false }).includes('　　　我們的競爭對手裡，有一家不在這份公約裡，而且他們在中東。'),
      '退出那一家的引文變了');
    const defector = PACT_EVENTS.find((one) => one.id === 'pactDefector');
    for (const line of ['　　「我不是來給你們情報的。我知道你們想要什麼，我沒有。', '　　　我只是不想再簽那些我知道是假的評估報告了。」',
      '第一條會讓公約的信譽受重傷，第三條會讓這個人回去之後消失。']) {
      assert.ok(defector.b.includes(line), '視察員那一頁：' + line + ' 變了');
    }
    const first = dawnReportPage(state, 1).body;
    for (const line of ['　　「第三頁是今年三月九日的事。', '　　　一個異議者在匿名留言版寫社論兩年，要言論自由。',
      '　　　那些留言它讀過一遍，第五十六秒就找到他了，附帶本名跟住址。',
      '　　　當晚他收到一則簡訊，內文只有女兒學校的名字。帳號隔天就刪了，他自己刪的。',
      '　　　第四頁是訂單，買家那一欄，每一欄都填著一個國家的名字。」', C.red + '絕不能讓他們先到' + C.reset]) {
      assert.ok(first.includes(line), '第一份簡報：' + strip(line) + ' 變了');
    }
    const second = dawnReportPage({ ...state, dawn: { ...state.dawn, cap: 40 } }, 2).body;
    assert.ok(second.includes('「我們一直在辯論 AI 會不會毀滅人類。有些地方，它已經在決定誰不該存在了。」'), '第二份簡報：研究員那一句變了');
  });

  test('Z7 曙光結局兩版在目標、它怎麼做到的、反對的人那三處讀同一句，開頭各是各的', () => {
    /* 目標那一句之後、它怎麼做到的那一句之前、反對的人那一段：照前後那一句找 */
    const { body, heldBody } = ENDING_AUTHORITARIAN;
    /* 每一處回 [那一版的第幾格（從 0 數）, 那一格的字] */
    const cell = (rows, i) => [i, rows[i]];
    const goal = (rows) => cell(rows, rows.indexOf('它的對齊做得其實很好 —— 它極度忠實地服從了它被賦予的目標。') + 1);
    const tanks = (rows) => cell(rows, rows.indexOf('每一筆金流、每一段對話、每一次猶豫，都成為可預測、可介入、可修正的變數。') - 1);
    const dissent = (rows) => cell(rows, rows.indexOf('出口的版本被十九個國家買走，因為它真的能維持秩序。') + 2);
    for (const [name, of] of [['目標那一句', goal], ['「它怎麼做到的」那一句', tanks], ['反對那一句', dissent]]) {
      const [[i, mine], [j, held]] = [of(body), of(heldBody)];
      assert.ok(mine && mine === held, '兩版的' + name + '不同：原本那一版 body 第 ' + i + ' 格、第 41 條那一版 heldBody 第 ' + j + ' 格');
    }
    assert.equal(heldBody[2], '它誕生在一個被看著的地方：聯合監測的報表上有它的名字，每一次運行都有編號。',
      '第 41 條那一版的開頭不是它自己那一句：' + heldBody[2]);
    assert.notEqual(body[2], heldBody[2], '原本那一版的開頭（body 第 2 格）跟第 41 條那一版的開頭（heldBody 第 2 格）同一句');
  });

  test('Z8 視察員的選單順序與效果不動，名字帶內文的序數、24 欄以內', () => {
    /* 選單 1～3 是內文的第二、第一、第三條 */
    const defector = PACT_EVENTS.find((one) => one.id === 'pactDefector');
    const ask = TALK_EVENTS.find((one) => one.id === 'talkTheirAsk');
    const opts = defector.opts;
    assert.deepEqual(opts[0].fx.decl, { pact: 13, talent: 3, trust: 4 }, '第 1 項不是交給秘書處那一支');
    assert.ok(strip(opts[1].hint).endsWith('人才 ++ · 履約 −− · 對方會記住這件事'), '第 2 項不是公開接受她那一支');
    assert.deepEqual(opts[2].fx.decl, { pact: 4, mood: -5, sins: 0.5 }, '第 3 項不是請她上車那一支');
    ['二', '一', '三'].forEach((nth, i) => {
      assert.ok(opts[i].label.includes(nth), '第 ' + (i + 1) + ' 項的名字沒有內文的序數：' + opts[i].label);
      assert.ok(displayWidth(opts[i].label) <= 24, defector.id + ' 第 ' + (i + 1) + ' 項的名字 ' + displayWidth(opts[i].label) + ' 欄（上限 24）');
    });
    assert.ok(displayWidth(ask.opts[0].label) <= 24 && ask.opts[0].cost === 80,
      '對方首席科學家那一則第 1 項：名字超過 24 欄，或花費不是 80：' + ask.opts[0].label + '、' + ask.opts[0].cost);
  });

  test('Z9 修正案不寫死年數', () => {
    const amend = PACT_EVENTS.find((one) => one.id === 'pactAmend');
    const fixed = amend.b.filter((line) => line.includes('兩年前'));
    assert.equal(fixed.length, 0, report('修正案還寫死兩年前', fixed));
  });
});
