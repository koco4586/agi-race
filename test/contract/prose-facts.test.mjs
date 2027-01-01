import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SRC_DIR, fixTerm, makeState, report, srcFiles } from '../helpers.mjs';

/*
 * 字裡的事實：玩家讀到的一句話寫的是現實或這一局的事，那件事要成立。家數跟著還在的對手、虛構人物不掛真實的獎、
 * 四個開局都讀的通用句不寫只在某些局才對的事；字寫錯了，玩家讀到的就是假的。
 *
 *   X1  家數接量詞「家」：二寫成兩。讀還在的對手有幾家的那兩句：事故揭露那一句（economy.mjs 的 rivalEcho 往下那一句，
 *       比對的是還在的對手加你們、另外的是還在的對手）與全面揭露那一句（actions.mjs 的 appealPage）。還在 0～4 家各畫一次：
 *       家數對、二寫成兩、沒有一句是「二家」；一家都不在了，事故那一句不寫、全面揭露那一句只交自己的
 *   X2  虛構人物不掛 2026 年以前的真實獎項，字裡也不寫（頭銜那一欄是 repeats-triggers.test.mjs 的 R14 檢查）：
 *       src/ 沒有「八年來第一次」；「圖靈獎」只在真人那一檔（legends/real-people.mjs），其餘每一處後面都接 2026 以後的年份；
 *       瑞德收下那一筆的時間線（storylines/reid.mjs）與時間線預覽（preview.mjs）是同一句、不帶獎名
 *   X3  第 41 條演練那一頁寫值班席為什麼會空：四個開局讀到的都不寫「兩個時區的日光節約」—— 錯開是因為一邊切換、
 *       另一邊沒有切，不是兩邊切換的日期不同
 *   X4  L5 法律與稽核自動化好的那一版：四個開局讀到的都不寫「訴願」—— 那一頁要找的是從來沒有申訴過的人，
 *       申訴的紀錄裡找不到他們
 *   X5  簽下磐石那一頁寫簽約金是「現在」幾次完整訓練：那個數用頁畫出來那一刻的訓練價碼算（簽約那一筆算力加上去之後；
 *       價碼跟著算力漲，用加之前的價碼，頁上的「現在」就是假的）
 *   X6  能力到 60 那一季的警告寫「現在的就緒度」：季中推進業界動態、那一季第一個結算頁才印（通常是季度結算頁，
 *       出了沒有故事的事故是「危機處理」那一頁），中間對齊或能力動了，印的是那一頁畫出來那一刻的、跟同一頁狀態條的就緒同一個數
 *   X7  跨進 L2 那一頁：狀態條的風險字與效果行的風險，照畫那一刻的落差與安全債算 —— 不是這一季稍早記下的
 *       state.risk；那一行的風險是內文寫的「前面兩個算出來的」，跟同一行印的落差、安全債是同一刻
 *
 * 不 enableAuto()：X1、X3、X4 都只讀 state、不畫選單；X2 讀 src/ 的檔；X5、X6、X7 要收真的畫出來的那一頁
 * （無人值守下 out() 不收字），關掉暫停、選單停住時送一個數字鍵。
 */

const U = await import('../../src/core/util.mjs');
const { round0, round1, seedRng, strip, unseedRng } = U;
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { rivalEcho, tickEconomy } = await import('../../src/economy.mjs');
const { appealPage } = await import('../../src/actions.mjs');
const { COMPANIES } = await import('../../src/state.mjs');
const { PACT_EVENTS } = await import('../../src/storylines/accord.mjs');
const { MILESTONES, milestonePage } = await import('../../src/milestones.mjs');
const { optionItems } = await import('../../src/events.mjs');
const { bodyOf, reportScreen } = await import('../../src/screens.mjs');
const { readiness, recomputeRisk, riskOf, riskWord, trainCost } = await import('../../src/derive.mjs');
const { patronEvent, patronSign } = await import('../../src/storylines/patron.mjs');
const { respondToIncident } = await import('../../src/incidents.mjs');
const { checkRiskReveal } = await import('../../src/safety.mjs');

/* 家數的寫法，索引是家數 */
const WORD = ['〇', '一', '兩', '三', '四', '五'];

/* 還在 alive 家對手、側寫往「蓋起來」那一側跨過門檻的一局：rivalEcho 推往下那一句 */
async function withAlive(alive) {
  const state = await makeState({ marks: { open: 0, cover: 4 } });
  state.rivals.forEach((rival, i) => { rival.alive = i < alive; });
  state.news = [];
  return state;
}

describe('家數', () => {
  test('X1 事故揭露與全面揭露那兩句：家數讀還在的對手、二寫成兩，沒有「二家」', async () => {
    const bad = [];
    let two = 0;
    for (let alive = 0; alive <= 4; alive++) {
      const state = await withAlive(alive);
      rivalEcho(state);
      const echo = state.news.map((line) => strip(line)).join('');
      const blow = strip(appealPage(state).items.find((item) => item.value === 'blow').tag);
      if (alive === 0) {
        if (echo) bad.push('還在 0 家：事故揭露那一句還講了：' + echo);
        if (!blow.includes('把你自己的內部評估報告')) bad.push('還在 0 家：全面揭露那一句不是只交自己的：' + blow);
      } else {
        if (!echo.includes('比對了' + WORD[alive + 1] + '家公司')) bad.push('還在 ' + alive + ' 家：比對的家數不對：' + echo);
        if (!echo.includes('另外' + WORD[alive] + '家的數字')) bad.push('還在 ' + alive + ' 家：另外的家數不對：' + echo);
        if (!blow.includes('把' + WORD[alive] + '家公司的內部評估報告')) bad.push('還在 ' + alive + ' 家：全面揭露的家數不對：' + blow);
      }
      for (const text of [echo, blow]) {
        if (text.includes('二家')) bad.push('還在 ' + alive + ' 家：寫成了二家：' + text);
        two += text.split('兩家').length - 1;
      }
    }
    assert.equal(bad.length, 0, report('事故揭露與全面揭露那兩句的家數', bad));
    assert.equal(two, 3, '五局裡「兩家」應該恰好三處（事故那一句還在一家、兩家各一處，全面揭露還在兩家一處），量到 ' + two);
  });
});

/* 一行裡最後一個單引號字串（瑞德那兩處的 note 都是那一行最後一個字面值） */
const lastQuoted = (line) => {
  const parts = line.split("'");
  return parts.length >= 3 && parts.length % 2 === 1 ? parts[parts.length - 2] : null;
};

describe('虛構人物的獎', () => {
  test('X2 src/ 沒有一處寫「八年來第一次」', () => {
    const bad = [];
    for (const f of srcFiles()) {
      const text = fs.readFileSync(path.join(SRC_DIR, f), 'utf8');
      if (text.includes('八年來第一次')) bad.push(f + '：還寫著「八年來第一次」');
    }
    assert.equal(bad.length, 0, report('虛構人物的獎與瑞德時間線那一句', bad));
  });

  test('X2 「圖靈獎」只在真人那一檔，別處的後面都接 2026 以後的年份', () => {
    const REAL = 'legends/real-people.mjs';
    const AWARD = '圖靈獎';
    const bad = [];
    let dated = 0;
    for (const f of srcFiles()) {
      const text = fs.readFileSync(path.join(SRC_DIR, f), 'utf8');
      if (f === REAL) continue;
      for (let at = text.indexOf(AWARD); at >= 0; at = text.indexOf(AWARD, at + 1)) {
        const after = text.slice(at + AWARD.length, at + AWARD.length + 5);
        const year = after.startsWith(' ') && /^[0-9]{4}$/.test(after.slice(1)) ? Number(after.slice(1)) : 0;
        if (year < 2026) bad.push(f + '：不是真人、也沒有 2026 以後的年份：' + text.slice(at, at + 16).split('\n')[0]);
        else dated++;
      }
    }
    assert.ok(dated >= 5, '帶年份的「圖靈獎」只掃到 ' + dated + ' 處，探針沒有掃到招募名單');
    assert.equal(bad.length, 0, report('虛構人物的獎與瑞德時間線那一句', bad));
  });

  test('X2 瑞德收下那一筆的時間線，跟時間線預覽是同一句', () => {
    const WHO = '艾芙琳·瑞德加入了 Prophecy';
    const notes = ['storylines/reid.mjs', 'preview.mjs'].map((f) => {
      const rows = fs.readFileSync(path.join(SRC_DIR, f), 'utf8').split('\n')
        .filter((line) => line.includes(WHO) && line.includes("'legend'"));
      assert.equal(rows.length, 1, f + ' 裡記時間線「' + WHO + '」的那一行不是恰好一行：' + rows.length);
      return lastQuoted(rows[0]);
    });
    assert.ok(notes[0] && notes[0] !== WHO, 'reid.mjs 那一行讀不到 note');
    assert.equal(notes[1], notes[0], '時間線預覽跟瑞德收下那一筆不是同一句');
  });

  test('X2 瑞德時間線那一句不帶獎名', () => {
    const bad = [];
    const WHO = '艾芙琳·瑞德加入了 Prophecy';
    const notes = ['storylines/reid.mjs', 'preview.mjs'].map((f) => {
      const rows = fs.readFileSync(path.join(SRC_DIR, f), 'utf8').split('\n')
        .filter((line) => line.includes(WHO) && line.includes("'legend'"));
      assert.equal(rows.length, 1, f + ' 裡記時間線「' + WHO + '」的那一行不是恰好一行：' + rows.length);
      return lastQuoted(rows[0]);
    });
    assert.ok(notes[0] && notes[0] !== WHO, 'reid.mjs 那一行讀不到 note');
    if (/圖靈獎|諾貝爾|費爾茲獎/.test(notes[0])) bad.push('瑞德時間線那一句：帶獎名：' + notes[0]);
    assert.equal(bad.length, 0, report('虛構人物的獎與瑞德時間線那一句', bad));
  });
});

/* 四個開局各一份中局的狀態 */
const ORIGINS = COMPANIES.map((co) => co.key);
const mid = (origin) => makeState({ origin, cap: 50, money: 5e9, turn: 20 });
/* 池子裡 id 那一則；找不到就紅 */
const find = (pool, id) => {
  const e = pool.find((one) => one.id === id);
  assert.ok(e, '找不到 ' + id);
  return e;
};
const onlyText = (list) => list.filter((one) => typeof one === 'string');
/* 一則事件畫出來的字：kicker、標題、內文每一個元素、每一項的名字、hint 與說明（optionItems，跟 choiceEvent 同一份） */
const eventPage = (e, st) => onlyText([e.kicker, typeof e.t === 'function' ? e.t(st, {}) : e.t, ...bodyOf(e.b, st, {}),
  ...(e.opts ? optionItems(st, e).flatMap((it) => [it.label, strip(String(it.hint || '')), it.tag]) : [])]);

describe('第 41 條演練那一頁', () => {
  test('X3 第 41 條演練那一頁四個開局都不寫兩個時區的日光節約', async () => {
    const drill = find(PACT_EVENTS, 'pactDrill');
    const bad = [];
    for (const origin of ORIGINS) {
      const hit = eventPage(drill, await mid(origin)).find((text) => text.includes('兩個時區的日光節約'));
      if (hit) bad.push(origin + '：寫了兩個時區的日光節約：' + hit);
    }
    assert.equal(ORIGINS.length, 4, '開局不是四格');
    assert.equal(bad.length, 0, report('第 41 條演練那一頁把值班席空出來的原因寫成兩邊切換日期不同', bad));
  });
});

describe('法律與稽核自動化好的那一版', () => {
  test('X4 L5 法律與稽核自動化好的那一版四個開局都不寫訴願', async () => {
    const legal = MILESTONES.find((one) => one.key === 'legalops');
    assert.ok(legal, '找不到 L5 法律與稽核自動化');
    const bad = [];
    for (const origin of ORIGINS) {
      const good = milestonePage(await mid(origin), legal, false);
      const hit = onlyText([good.title, ...good.body]).find((text) => text.includes('訴願'));
      if (hit) bad.push(origin + '：好的那一版寫了訴願：' + hit);
    }
    assert.equal(ORIGINS.length, 4, '開局不是四格');
    assert.equal(bad.length, 0, report('法律與稽核自動化好的那一版寫了訴願', bad));
  });
});

/* 等一毫秒：讓選單有機會掛上讀鍵的那一支 */
const tick = () => new Promise((done) => setTimeout(done, 1));

/*
 * 真的畫一次 page() 演的那幾頁：100 欄、暫停關掉，收 out() 畫的行（core/term.mjs 的收集器），選單停住時送數字鍵 1
 * （選第一項）。回傳畫出來的每一行（去色）
 */
async function drawn(page) {
  const was = [process.env.COLS, process.env.ROWS];
  fixTerm(100, 44);
  U.syncW();
  T.setNoPause(true);
  const prev = T.capBegin();
  let done = false;
  const run = page().then(() => { done = true; });
  let lines = [];
  try {
    for (let i = 0; i < 400 && !done; i++) {
      if (process.stdin.listenerCount('keypress') > 0) process.stdin.emit('keypress', '1', { name: '1' });
      await tick();
    }
  } finally {
    lines = T.capEnd(prev);
    process.stdin.removeAllListeners('keypress');
    T.setNoPause(false);
    for (const [key, value] of [['COLS', was[0]], ['ROWS', was[1]]]) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    U.syncW();
  }
  if (done) await run;
  return lines.map((line) => strip(line));
}

/* 畫出來的字去掉空白接成一串（折行的地方接回去；全形空白也去掉） */
const joined = (lines) => lines.join('').replace(/\s/g, '');

/*
 * 簽下磐石那一頁：選單上按 1（簽下去）；能力 40、對齊 38、信任 80、公開過一份事故報告，磐石那八個條件都成立。
 * 回傳演完的 state 與畫出來的字（去色、去空白接成一串）
 */
async function signPatron(compute) {
  const state = await makeState({ cap: 40, align: 38, trust: 80, incidents: 0, openReports: 1, turn: 25, compute });
  state.log = [];
  state.news = [];
  const lines = await drawn(() => patronEvent(state));
  return { state, text: lines.join('').split(' ').join('') };
}

describe('磐石那一頁', () => {
  test('X5 簽下磐石那一頁寫現在幾次完整訓練：用頁畫出來那一刻的訓練價碼算', async () => {
    seedRng(3);
    let signed;
    try {
      signed = await signPatron(10);
    } finally {
      unseedRng();
    }
    const { state, text } = signed;
    assert.equal(state.patron, true, '探針壞了：選單上按了 1，磐石那一份沒有簽下去');
    const said = /現在([0-9.]+)次完整訓練/.exec(text);
    assert.ok(said, '簽下去那一頁找不到講簽約金是現在幾次完整訓練的那一句');
    const sign = patronSign(state);
    const now = (sign / trainCost(state)).toFixed(1);
    const before = (sign / trainCost({ ...state, compute: 10 })).toFixed(1);
    assert.notEqual(now, before, `探針壞了：簽約前後的訓練價碼算出來都是 ${now} 次，分不出讀的是哪一刻`);
    assert.equal(said[1], now, `頁上印 ${said[1]} 次；那一頁畫出來那一刻（算力 ${state.compute}）的價碼算是 ${now} 次，`
      + `簽約那一筆算力加上去之前（算力 10）的是 ${before} 次`);
  });
});

/*
 * 能力 61、對齊 40 的一局跑一次季末結算（economy.mjs 的 tickEconomy 推起飛前那一句），推了之後對齊加 6：
 * 里程碑或事件在推與印之間動了對齊。回傳那一局與推進那一刻那一句帶的就緒度
 */
async function warned() {
  const state = await makeState({ cap: 61, align: 40, money: 9e5, autoResearch: false, buildQ: 0, turn: 30 });
  state.log = [];
  state.news = [];
  seedRng(7);
  try {
    tickEconomy(state);
  } finally {
    unseedRng();
  }
  const item = state.news.find((one) => String(one).includes('現在的就緒度'));
  assert.ok(item, '探針壞了：能力 61 跑完季末結算，業界動態裡沒有起飛前那一句');
  const pushed = Number(/現在的就緒度 ([0-9]+)%/.exec(strip(String(item)))[1]);
  state.align += 6;
  return { state, pushed };
}

describe('起飛前那一句的就緒度', () => {
  test('X6 能力到 60 那一季的警告：季度結算頁與「危機處理」那一頁都印那一刻的就緒度', async () => {
    const bad = [];
    const pages = [
      ['季度結算頁', (state) => reportScreen(state)],
      ['「危機處理」那一頁（沒有故事的輕微事故，選公開）', (state) => respondToIncident(state, 1, null, null)],
    ];
    for (const [where, show] of pages) {
      const { state, pushed } = await warned();
      const text = joined(await drawn(() => show(state)));
      const now = round0(readiness(state) * 100);
      assert.notEqual(pushed, now, `探針壞了：${where}推進那一刻與印出來那一刻的就緒度都是 ${now}%，分不出讀的是哪一刻`);
      const said = /現在的就緒度([0-9]+)%/.exec(text);
      const strips = [...text.matchAll(/就緒([0-9]+)%/g)].map((hit) => Number(hit[1]));
      if (!said) bad.push(where + '：畫出來的頁上找不到起飛前那一句');
      else if (Number(said[1]) !== now) {
        bad.push(where + '：那一句印 ' + said[1] + '%；印出來那一刻的就緒度是 ' + now + '%（同一頁狀態條印 '
          + strips.join('%、') + '%），推進業界動態那一刻是 ' + pushed + '%');
      }
      if (!strips.length) bad.push(where + '：畫出來的頁上找不到狀態條的就緒');
      else if (strips.some((one) => one !== now)) bad.push(where + '：同一頁狀態條印的就緒（' + strips.join('%、') + '%）不是 ' + now + '%');
    }
    assert.equal(bad.length, 0, report('起飛前那一句印的就緒度不是印出來那一刻的', bad));
  });
});

describe('跨進 L2 那一頁的風險', () => {
  test('X7 跨進 L2 那一頁：狀態條的風險字與效果行的風險，照畫那一刻的落差與安全債算', async () => {
    /* 能力 21、對齊 14、安全債 12：季中記下的風險（loop.mjs 叫 recomputeRisk）是 20、可控；
       記下之後那一季的里程碑加了安全債 20，畫這一頁那一刻是 38、緊繃 */
    const state = await makeState({ cap: 21, align: 14, debt: 12, turn: 12 });
    recomputeRisk(state);
    const kept = state.risk;
    state.debt += 20;
    const now = riskOf(state);
    const [, keptWord] = riskWord(kept);
    const [, nowWord] = riskWord(now);
    assert.ok(keptWord !== nowWord && round0(kept) !== round0(now),
      `探針壞了：季中記下的風險 ${round1(kept)}（${keptWord}）與畫那一刻的 ${round1(now)}（${nowWord}）印出來分不開`);
    const text = joined(await drawn(() => checkRiskReveal(state)));
    assert.equal(state.riskSeen, true, '探針壞了：能力 21 的局沒有演跨進 L2 那一頁');
    const word = /風險(穩定|可控|緊繃|危險|臨界|失控邊緣|無法預測)/.exec(text);
    assert.ok(word, '跨進 L2 那一頁的狀態條找不到風險那一個字');
    assert.equal(word[1], nowWord, `狀態條的風險印「${word[1]}」：畫這一頁那一刻的落差與安全債算是「${nowWord}」`
      + `（${round1(now)}），季中記下的是「${keptWord}」（${round1(kept)}）`);
    const fx = /落差([0-9.]+)安全債([0-9]+)風險([0-9]+)/.exec(text);
    assert.ok(fx, '跨進 L2 那一頁找不到落差、安全債、風險那一行');
    assert.equal(Number(fx[3]), round0(now), `效果行印落差 ${fx[1]}、安全債 ${fx[2]}、風險 ${fx[3]}：`
      + `照畫這一頁那一刻的落差與安全債算是 ${round0(now)}，季中記下的是 ${round0(kept)}`);
  });
});
