import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { SRC, fixTerm, makeState } from '../helpers.mjs';

/*
 * 選項頁按 ← 回上一頁（select() 的 opts.back）：有內文的抉擇頁回去讀內文，結束選單回去重看結算頁。
 * 分頁（paged()）按 q 跳到最後一頁，在最後一頁跟 Enter 一樣離開。
 *
 * 守的是：
 *   來回        兩頁版面按 ← 是第一次翻到的最後一頁，再按 ← 一頁一頁往前、第一頁停住；
 *               往後翻過最後一頁（→、Enter、數字），回到按 ← 之前那一幀、游標在按 ← 之前那一項，
 *               那一下按鍵不會變成選擇；前面幾頁按 q 先到最後一頁，翻過最後一頁才回
 *   同一場      按過 ← 再選跟直接選，回傳值、state.log 與整份 state 逐字相同；回來之後 Enter 照舊不確認
 *   沒接的不理  沒帶 back 的 select（只帶 items、只拔 Enter、公開呼籲、行動選單、沒有結算頁的結束選單）
 *               按 ← → 不重畫、不回傳、游標不動
 *   每一個入口  一般事件、開源提案、事故、瀕臨災難、歷史級五頁、結束選單：按 ← 畫出上一頁、沒有選項列，
 *               翻回來是同一幀選項頁（內文多頁的，第一頁按 q 是 ← 的第一幀，再按 Enter 才回）；
 *               同頁版面的內文頁就是選項頁拿掉選項的那一段。
 *               提示行：拔掉 Enter 的是 BACK_HINT，Enter 還在的（結束選單）是 ENTER_BACK_HINT
 *   結束選單    跟 intro.mjs 的 main() 同一種接法：結算頁有出頁才帶 ←，← 翻到的就是那幾頁結算頁；
 *               前面幾頁按 q 先到最後一頁，翻過最後一頁才回同一幀、游標不動；
 *               沒有結算頁的局照舊是一般選單那一句
 *   分頁按 q    結局頁、結算頁、事件內文：第一頁按 q 是那一份的最後一頁、沒有選項列、不離開；
 *               結局頁第 N−1 頁按 Enter 跟按 q 到的是同一幀，最後一頁按 q 才返回；
 *               結算頁最後一頁按 q 是結束選單，事件內文最後一頁按 Enter 才是選項頁
 *   無人值守    --sim 下 select 在讀鍵之前就回傳，不叫 back
 *
 * 這一檔不能 enableAuto()：AUTO 下 select() 自己選、out() 是空操作，畫面一行都收不到。
 * 暫停要開著（setNoPause(false)）：內文頁要等鍵，才看得到分頁與回來的那一下。
 */

const U = await import('../../src/core/util.mjs');
const { seedRng, strip, unseedRng } = U;
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { ACTIONS } = await import('../../src/actions.mjs');
const { choiceEvent } = await import('../../src/events.mjs');
const { RIVAL_EVENTS } = await import('../../src/events/rival-events.mjs');
const { INCIDENTS, fireIncident } = await import('../../src/incidents.mjs');
const { nearMiss } = await import('../../src/economy.mjs');
const { dawnContactEvent, opaquePlanEvent } = await import('../../src/historics/historics-1.mjs');
const { openSourceEvent, openSourcePage } = await import('../../src/storylines/opensource.mjs');
const { oracleEvent } = await import('../../src/storylines/oracle.mjs');
const { patronEvent } = await import('../../src/storylines/patron.mjs');
const { accordSign } = await import('../../src/storylines/accord.mjs');
const { actionMenu } = await import('../../src/loop.mjs');
const { aftermathLines, aftermathScreen } = await import('../../src/aftermath.mjs');
const { showEnding } = await import('../../src/endings.mjs');
const { aftermathProbe } = await import('../../src/audit.mjs');
const { postEnding } = await import('../../src/timeline.mjs');

T.setNoPause(false);

/* 有 back 的選項頁底下那一行：拔掉 Enter 的、Enter 還在的；沒有 back 的結束選單是一般選單那一句 */
const BACK_HINT = '↑/↓ 看說明 · 數字鍵確認選擇 · ← 回上一頁';
const ENTER_BACK_HINT = '↑/↓ 移動 · Enter 確認 · ← 回上一頁';
const MENU_HINT = '↑/↓ 移動 · Enter 確認 · 數字直選';

const CR = String.fromCharCode(13);
const tick = () => new Promise((resolve) => setTimeout(resolve, 1));
const press = (str, name) => process.stdin.emit('keypress', str, { name });
const listening = () => process.stdin.listenerCount('keypress') > 0;
const ITEMS = [
  { label: '第一項', value: 'a', tag: '第一項的說明' },
  { label: '第二項', value: 'b', tag: '第二項的說明' },
  { label: '第三項', value: 'c', tag: '第三項的說明' },
];

/* 80×24 內文三頁的那一則（對手升級格）；一般事件的兩種版面都拿它 */
const LONG = () => RIVAL_EVENTS.find((e) => e.id === 'hel_l3');
const eventState = () => makeState({ cap: 60, compute: 90, money: 5e9, turn: 30 });
const size = (cols, rows) => { fixTerm(cols, rows); U.syncW(); };

/** 游標那一列（去色碼），沒有就是空字串。 */
const cursorOf = (frame) => frame.filter((line) => line.includes('❯')).pop() || '';
/** 游標那一列的編號。 */
const numOf = (frame) => { const m = cursorOf(frame).match(/❯\s*(\d+)\./); return m ? +m[1] : -1; };
/** 分頁頁尾的「（第幾頁 / 共幾頁）」，只有一頁的是 null。 */
const pageOf = (frame) => {
  const m = frame.map((line) => line.match(/（(\d+) \/ (\d+)）/)).find(Boolean);
  return m ? [+m[1], +m[2]] : null;
};

/** 等到下一個畫面掛上監聽（或入口跑完），收下這段期間畫的那一幀（去色碼）。 */
async function frameAfter(run) {
  for (let i = 0; i < 200 && !listening() && !run.done; i++) await tick();
  await tick();
  return T.capEnd(null).map(strip);
}

/** 開始跑一個入口，收第一幀。 */
async function start(fn) {
  const run = { done: false, value: undefined };
  T.capBegin();
  run.p = Promise.resolve().then(fn).then((value) => { run.done = true; run.value = value; });
  run.first = await frameAfter(run);
  return run;
}

/** 按一個鍵，收下一幀。 */
async function key(run, str, name) {
  T.capBegin();
  press(str, name);
  return frameAfter(run);
}

/** 按 Enter 翻過先演的那幾頁，直到選項頁（畫面上有 ❯）。回傳沿路每一幀，最後一幀是選項頁。 */
async function toMenu(run) {
  const frames = [run.first];
  while (!cursorOf(frames[frames.length - 1])) {
    if (run.done || frames.length > 12) throw new Error('沒有停在選項頁');
    frames.push(await key(run, CR, 'return'));
  }
  return frames;
}

/** 一直按同一個鍵到入口跑完，拔掉殘留的監聽。沒有監聽又還沒跑完就是卡死了，不再按。 */
async function finish(run, str = '1', name = str) {
  for (let i = 0; i < 90 && !run.done && listening(); i++) await key(run, str, name);
  process.stdin.removeAllListeners('keypress');
  if (!run.done) throw new Error(`按 ${name} 沒有跑完（沒有監聽在等鍵，或按了九十次）`);
  await run.p;
}

/** 帶出場機率的入口：重設閘門重跑，直到它停在等鍵的畫面上。 */
async function startUntilOpen(name, state, reset, fn) {
  for (let i = 0; i < 300; i++) {
    reset(state);
    const run = await start(() => fn(state));
    if (!run.done) return run;
  }
  throw new Error(name + ' 三百次都沒有停在畫面上，探針壞了');
}

/** 結局頁之後那一段，接法跟 intro.mjs 的 main() 一樣：結算頁有出頁，結束選單才帶 ← 從最後一頁重看。 */
async function afterEnding(state, ending) {
  const lines = await aftermathScreen(state, ending);
  return postEnding(state, lines.length ? () => T.paged([''], lines, Infinity) : undefined);
}

/* 結束選單收尾那一鍵：第 3 項「回到主選單」。預設的 1 是「回顧發展時間線」，會走進時間線出不來 */
const HOME = ['3'];

/* ═══════════ 來回 ═══════════ */

/** 在 80×24 跑內文三頁的那一則，body 量完或丟例外，都把那一場收掉（按到跑完、拔掉監聽）。 */
async function onLong(body) {
  size(80, 24);
  const state = await eventState();
  const run = await start(() => choiceEvent(state, LONG(), null, 'chain'));
  try {
    return await body(run, state);
  } finally {
    await finish(run);
  }
}

describe('兩頁版面的來回', () => {
  test('選項頁按 ← 是第一次翻到的最後一頁；再按 ← 一頁一頁往前，第一頁停住', () => onLong(async (run) => {
    const pages = (await toMenu(run)).slice(0, -1);
    assert.ok(pages.length >= 2, `內文只有 ${pages.length} 頁，這一條要兩頁以上的那一則`);
    assert.deepEqual(await key(run, undefined, 'left'), pages[pages.length - 1], '← 之後不是第一次翻到的最後一頁');
    for (let k = pages.length - 2; k >= 0; k--) {
      assert.deepEqual(await key(run, undefined, 'left'), pages[k], `再按 ← 應該是第 ${k + 1} 頁`);
    }
    assert.deepEqual(await key(run, undefined, 'left'), pages[0], '第一頁按 ← 應該停在第一頁');
  }));

  test('→、Enter、數字 2 翻過最後一頁，或前面幾頁按 q 先到最後一頁再按 Enter：回到按 ← 之前那一幀、游標還在第 2 項、沒有選',
    () => onLong(async (run) => {
      await toMenu(run);
      const menu = await key(run, undefined, 'down');
      assert.equal(numOf(menu), 2, '↓ 之後游標應該在第 2 項');
      for (const [str, name] of [[undefined, 'right'], [CR, 'return'], ['2', '2']]) {
        await key(run, undefined, 'left');
        assert.deepEqual(await key(run, str, name), menu, `${name} 翻過最後一頁之後不是按 ← 之前那一幀`);
        assert.equal(run.done, false, `${name} 被當成了選擇`);
      }
      const last = await key(run, undefined, 'left');
      const at = pageOf(await key(run, undefined, 'left'));
      assert.ok(at && at[0] < at[1], '這一步要停在最後一頁以外的那一頁：' + JSON.stringify(at));
      assert.deepEqual(await key(run, 'q', 'q'), last, 'q 應該先到內文的最後一頁（按 ← 的第一幀）');
      assert.equal(run.done, false, 'q 讓它回傳了');
      const back = await key(run, CR, 'return');
      assert.deepEqual(back, menu, '最後一頁按 Enter 之後不是按 ← 之前那一幀');
      assert.equal(numOf(back), 2, '回來之後游標不在第 2 項');
      assert.equal(run.done, false, 'q 之後的 Enter 被當成了選擇');
    }));

  test('按過 ← 再選跟直接選是同一場：回傳值、state.log、整份 state 逐字相同；回來之後 Enter 不確認', async () => {
    const once = async (detour) => {
      seedRng(7);
      try {
        return await onLong(async (run, state) => {
          await toMenu(run);
          let enterTook = false;
          if (detour) {
            await key(run, undefined, 'left');
            await key(run, undefined, 'right');
            for (let i = 0; i < 3; i++) await key(run, CR, 'return');
            enterTook = run.done;
          }
          await key(run, '2', '2');
          await finish(run);
          return { enterTook, value: run.value, log: JSON.stringify(state.log), state: JSON.stringify(state) };
        });
      } finally {
        unseedRng();
      }
    };
    const direct = await once(false);
    const detour = await once(true);
    assert.equal(detour.enterTook, false, '回選項頁之後 Enter 把選擇按掉了');
    assert.equal(detour.value, direct.value, 'choiceEvent 的回傳值不同');
    assert.equal(detour.log, direct.log, 'state.log 不同');
    assert.equal(detour.state, direct.state, 'state 不同');
  });
});

/* ═══════════ 沒接的不理 ═══════════ */

describe('沒帶 back 的選單', () => {
  test('只帶 items、只拔 Enter、公開呼籲、行動選單、沒有結算頁的結束選單：← → 不重畫、不回傳，↓ 往下一格', async () => {
    size(100, 44);
    const ap = await eventState();
    const act = await eventState();
    const appeal = ACTIONS.find((a) => a.id === 'appeal');
    assert.ok(appeal, '找不到公開呼籲這個行動');
    /* 最後一個欄位是收尾那一鍵：行動選單每一項一個鍵（1～9、0、-、=、Backspace），第一項是 1 */
    const entries = [
      ['只帶 items', () => T.select({ items: ITEMS }), ['1']],
      ['只拔 Enter', () => T.select({ title: '你要怎麼做？', allowQuit: false, confirm: 'number', items: ITEMS }), ['1']],
      ['公開呼籲', () => appeal.run(ap), ['4']],
      ['行動選單', () => actionMenu(act), ['1']],
      ['沒有結算頁的結束選單', () => afterEnding(aftermathProbe('helion', true), 'RIVAL_DOOM'), HOME],
    ];
    const bad = [];
    for (const [name, fn, last] of entries) {
      const run = await start(fn);
      try {
        const before = numOf(run.first);
        if (before < 1) bad.push(`${name}：沒有停在選單上`);
        for (const dir of ['left', 'right']) {
          const drawn = await key(run, undefined, dir);
          if (drawn.length) bad.push(`${name}：${dir} 重畫了 ${drawn.length} 行`);
        }
        if (run.done) bad.push(`${name}：← → 讓它回傳了`);
        const moved = numOf(await key(run, undefined, 'down'));
        if (moved !== before + 1) bad.push(`${name}：↓ 之前在第 ${before} 項，之後在第 ${moved} 項`);
      } finally {
        await finish(run, ...last);
      }
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});

/* ═══════════ 每一個入口 ═══════════ */

/*
 * 每一個入口：[名字, 欄, 列, 版面, 跑到停在畫面上, 選單標題, 提示行（預設 BACK_HINT）]。
 * 跑到停在畫面上回傳 { state, run, mark：內文裡要有的那一句, last：收尾那一鍵（預設 1） }。
 * 版面：pages 是先翻內文再到選項頁（← 的第一幀等於第一次翻到的最後一頁；事故先演的那一頁、
 * 結束選單前面的結算頁也是這一種），strip 是同頁版面、選單上面是狀態條＋內文（歷史級那五頁也是這兩種）。
 */
function entryList() {
  const openSource = (name) => async () => {
    const state = await eventState();
    const run = await startUntilOpen(name, state, (s) => { s.osCd = 0; }, openSourceEvent);
    return { state, run, mark: openSourcePage(state, state.osCount).title };
  };
  const longEvent = async () => {
    const state = await eventState();
    const e = LONG();
    const run = await start(() => choiceEvent(state, e, null, 'chain'));
    return { state, run, mark: typeof e.t === 'function' ? e.t(state, null) : e.t };
  };
  const nearMissRun = async () => {
    const state = await eventState();
    return { state, run: await start(() => nearMiss(state)), mark: '它出去了四十分鐘' };
  };
  const incident = async () => {
    const state = await eventState();
    seedRng(3);
    try {
      const run = await start(() => fireIncident(state, 2));
      const hit = INCIDENTS[2].find((e) => run.first.some((line) => line.includes(e.t)));
      return { state, run, mark: hit ? hit.t : '（第一幀裡找不到事故的標題）' };
    } finally {
      unseedRng();
    }
  };
  const opaque = async () => {
    const state = await eventState();
    const run = await startUntilOpen('看不懂的方案', state, (s) => {
      delete s.seen.opaquePlan;
      s.seen.opaquePlanSeed = 1;
    }, opaquePlanEvent);
    return { state, run, mark: '一份通過形式化驗證、但沒有人看得懂的方案' };
  };
  const dawn = async () => {
    const state = await eventState();
    state.dawn.revealed = true;
    state.dawn.cap = 40;
    const run = await startUntilOpen('一場會面', state, (s) => {
      delete s.seen.dawnContact;
      s.seen.dawnContactSeed = 1;
    }, dawnContactEvent);
    return { state, run, mark: '日內瓦　星期四　一棟沒有掛牌的房子' };
  };
  const oracle = async () => {
    const state = await eventState();
    for (const rival of state.rivals) rival.cap = 30;
    return { state, run: await start(() => oracleEvent(state)), mark: '希臘文的「神諭」' };
  };
  const patron = async () => {
    const state = await eventState();
    Object.assign(state, { incidents: 0, openReports: 1 });
    return { state, run: await start(() => patronEvent(state)), mark: '磐石集團' };
  };
  const accord = async () => {
    const state = await makeState({ accord: 100, turn: 38 });
    state.dawn.revealed = true;
    return { state, run: await start(() => accordSign(state)), mark: '最後一站　星期日　你的辦公室' };
  };
  const endMenu = async () => {
    const state = aftermathProbe('helion', true);
    return { state, run: await start(() => afterEnding(state, 'UNITED')), mark: '併肩過的對手', last: HOME };
  };
  return [
    ['一般事件兩頁版面', 80, 24, 'pages', longEvent, '你要怎麼做？'],
    ['一般事件同頁版面', 100, 60, 'strip', longEvent, '你要怎麼做？'],
    ['開源提案兩頁版面', 80, 24, 'pages', openSource('開源提案兩頁版面'), '你要怎麼回應？'],
    ['開源提案同頁版面', 100, 60, 'strip', openSource('開源提案同頁版面'), '你要怎麼回應？'],
    ['事故先演一頁', 100, 30, 'pages', incident, '你要怎麼處理？'],
    ['瀕臨災難放不下', 80, 24, 'pages', nearMissRun, '你要怎麼處理？'],
    ['瀕臨災難放得下', 100, 60, 'strip', nearMissRun, '你要怎麼處理？'],
    ['看不懂的方案', 100, 60, 'strip', opaque, '你要怎麼做？'],
    ['看不懂的方案兩頁版面', 100, 30, 'pages', opaque, '你要怎麼做？'],
    ['一場會面', 100, 60, 'strip', dawn, '你要交換嗎？'],
    ['一場會面兩頁版面', 100, 30, 'pages', dawn, '你要交換嗎？'],
    ['神諭', 100, 60, 'strip', oracle, '你要怎麼發表它？'],
    ['神諭兩頁版面', 80, 24, 'pages', oracle, '你要怎麼發表它？'],
    ['磐石', 100, 60, 'strip', patron, '你要簽嗎？'],
    ['磐石兩頁版面', 100, 30, 'pages', patron, '你要簽嗎？'],
    ['共管簽署', 100, 60, 'strip', accord, '全球共管協議：你要怎麼做？'],
    ['共管簽署兩頁版面', 80, 24, 'pages', accord, '全球共管協議：你要怎麼做？'],
    ['結束選單', 80, 24, 'pages', endMenu, '接下來？', ENTER_BACK_HINT],
  ];
}

/** 選項頁上面那一段（menuLines 在選單標題前面放一行空白）要從 from 起、恰好是 body。 */
function headerSectionIs(menu, from, body, title, name) {
  const bad = [];
  if (JSON.stringify(menu.slice(from, from + body.length)) !== JSON.stringify(body)) {
    bad.push(`${name}：內文頁跟選項頁上面那一段不是逐行相同`);
  }
  if (menu[from + body.length] !== '' || (menu[from + body.length + 1] || '').trim() !== title) {
    bad.push(`${name}：選項頁上面那一段比內文頁長（接在後面的不是選單標題）`);
  }
  return bad;
}

/** 一個入口：選項頁 → ← 走到內文第一頁 → q 回來（內文多頁的，q 先到最後一頁、再按 Enter），量那幾件事。 */
async function checkEntry([name, cols, rows, layout, open, title, hint = BACK_HINT]) {
  size(cols, rows);
  const { run, mark, last = [] } = await open();
  const bad = [];
  try {
    const frames = await toMenu(run);
    const menu = frames[frames.length - 1];
    if (menu[menu.length - 1].trim() !== hint) bad.push(`${name}：提示行是 ${JSON.stringify(menu[menu.length - 1])}`);
    const first = await key(run, undefined, 'left');
    const shown = [first];
    for (let cur = first; pageOf(cur) && pageOf(cur)[0] > 1 && shown.length < 8;) {
      cur = await key(run, undefined, 'left');
      shown.push(cur);
    }
    if (!first.length) bad.push(`${name}：← 沒有畫出內文頁`);
    if (shown.some(cursorOf)) bad.push(`${name}：內文頁上有選項列`);
    if (!shown.some((frame) => frame.some((line) => line.includes(mark)))) bad.push(`${name}：內文頁沒有「${mark}」`);
    let back = await key(run, 'q', 'q');
    if (pageOf(shown[shown.length - 1])) {
      if (JSON.stringify(back) !== JSON.stringify(first)) bad.push(`${name}：內文第一頁按 q 不是 ← 的第一幀`);
      else back = await key(run, CR, 'return');
    }
    if (JSON.stringify(back) !== JSON.stringify(menu)) bad.push(`${name}：翻回來的不是原本那一幀選項頁`);
    if (layout === 'pages' && JSON.stringify(first) !== JSON.stringify(frames[frames.length - 2])) {
      bad.push(`${name}：← 的第一幀不是第一次翻到的最後一頁`);
    }
    if (layout !== 'pages' && pageOf(first)) bad.push(`${name}：同頁版面的內文頁不只一頁`);
    if (layout === 'strip') bad.push(...headerSectionIs(menu, 0, first.slice(0, -2), title, name));
  } finally {
    await finish(run, ...last);
  }
  return bad;
}

describe('有內文的抉擇頁與結束選單全部接 ←', () => {
  test('十八個入口：← 畫出上一頁、沒有選項列，翻回來是同一幀，提示行是那個入口帶 ← 的那一句', async () => {
    const bad = [];
    for (const entry of entryList()) bad.push(...await checkEntry(entry));
    size(100, 44);
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});

/* ═══════════ 結束選單 ═══════════ */

/** 在 80×24 跑結局頁之後那一段，body 量完或丟例外，都按「回到主選單」收掉。 */
async function onEnd(ending, body) {
  size(80, 24);
  const state = aftermathProbe('helion', true);
  const run = await start(() => afterEnding(state, ending));
  try {
    return await body(run, state);
  } finally {
    await finish(run, ...HOME);
  }
}

/** 一幀裡的字：去掉空行與分頁頁尾。 */
const solid = (frame) => frame.filter((line) => line.trim() && !pageOf([line]));

describe('結束選單', () => {
  test('有結算頁的局：按 ← 是結算頁的最後一頁、沒有選項列，再按 ← 一頁一頁往前，翻到的就是整份結算頁',
    () => onEnd('UNITED', async (run, state) => {
      const pages = (await toMenu(run)).slice(0, -1);
      assert.ok(pages.length >= 2, `結算頁只有 ${pages.length} 頁，這一條要兩頁以上的局`);
      const shown = [await key(run, undefined, 'left')];
      while (shown.length < pages.length) shown.unshift(await key(run, undefined, 'left'));
      assert.deepEqual(shown, pages, '← 翻到的不是第一次看過的那幾頁結算頁');
      assert.ok(!shown.some(cursorOf), '結算頁上有選項列');
      assert.deepEqual(shown.flatMap(solid), solid(aftermathLines(state, 'UNITED').map(strip)), '翻到的字不是整份結算頁');
    }));

  test('翻過最後一頁（→、Enter、數字 2）或前面幾頁按 q 先到最後一頁再按 Enter：回到按 ← 之前那一幀、游標還在第 2 項、沒有選',
    () => onEnd('UNITED', async (run) => {
      await toMenu(run);
      const menu = await key(run, undefined, 'down');
      assert.equal(numOf(menu), 2, '↓ 之後游標應該在第 2 項');
      for (const [str, name] of [[undefined, 'right'], [CR, 'return'], ['2', '2']]) {
        await key(run, undefined, 'left');
        assert.deepEqual(await key(run, str, name), menu, `${name} 翻過最後一頁之後不是按 ← 之前那一幀`);
        assert.equal(run.done, false, `${name} 讓結束選單回傳了`);
      }
      const last = await key(run, undefined, 'left');
      const at = pageOf(await key(run, undefined, 'left'));
      assert.ok(at && at[0] < at[1], '這一步要停在最後一頁以外的那一頁：' + JSON.stringify(at));
      assert.deepEqual(await key(run, 'q', 'q'), last, 'q 應該先到結算頁的最後一頁（按 ← 的第一幀）');
      assert.equal(run.done, false, 'q 讓結束選單回傳了');
      const back = await key(run, CR, 'return');
      assert.deepEqual(back, menu, '最後一頁按 Enter 之後不是按 ← 之前那一幀');
      assert.equal(numOf(back), 2, '回來之後游標不在第 2 項');
      assert.equal(run.done, false, 'q 之後的 Enter 讓結束選單回傳了');
    }));

  test('沒有結算頁的局：第一幀就是結束選單，提示行是一般選單那一句', () => onEnd('RIVAL_DOOM', async (run) => {
    assert.ok(cursorOf(run.first), '第一幀不是結束選單');
    assert.equal(run.first[run.first.length - 1].trim(), MENU_HINT);
  }));
});

/* ═══════════ 分頁按 q ═══════════ */

describe('分頁按 q 跳到最後一頁', () => {
  /* 結局頁「你沒有走到的那些」會抽亂數：種子同 audit.mjs 的 collectEnding，收完第一幀就 unseedRng() */
  test('結局頁：第一頁按 q 是最後一頁、沒有返回；第 N−1 頁按 Enter 是同一幀；最後一頁按 q 才返回', async () => {
    size(80, 24);
    const state = aftermathProbe('helion', true);
    seedRng(20260919);
    let run;
    try {
      run = await start(() => showEnding(state, 'UNITED', { rival: 'Helios Dynamics' }));
    } finally {
      unseedRng();
    }
    try {
      const [at, n] = pageOf(run.first) || [1, 1];
      if (n < 2) throw new Error(`結局頁只有 ${n} 頁，這一條要兩頁以上`);
      assert.equal(at, 1, '第一幀不是結局頁第 1 頁');
      const last = await key(run, 'q', 'q');
      assert.deepEqual(pageOf(last), [n, n], 'q 之後頁尾不是最後一頁');
      assert.equal(run.done, false, '前面幾頁按 q 讓結局頁返回了');
      assert.deepEqual(pageOf(await key(run, undefined, 'up')), [n - 1, n], '最後一頁按 ↑ 不是第 N−1 頁');
      assert.deepEqual(await key(run, CR, 'return'), last, '第 N−1 頁按 Enter 跟按 q 到的不是同一幀');
      await key(run, 'q', 'q');
      assert.equal(run.done, true, '最後一頁按 q 結局頁沒有返回');
    } finally {
      await finish(run);
    }
  });

  test('結算頁：第一頁按 q 是最後一頁、沒有選項列；再按 q 才是結束選單', () => onEnd('UNITED', async (run) => {
    const at = pageOf(run.first);
    assert.ok(at && at[0] === 1 && at[1] >= 2, '第一幀不是結算頁第 1 頁（兩頁以上）：' + JSON.stringify(at));
    assert.ok(!cursorOf(run.first), '結算頁第 1 頁有選項列');
    const last = await key(run, 'q', 'q');
    assert.deepEqual(pageOf(last), [at[1], at[1]], 'q 之後頁尾不是結算頁的最後一頁');
    assert.ok(!cursorOf(last), '結算頁最後一頁有選項列');
    const menu = await key(run, 'q', 'q');
    assert.ok(cursorOf(menu), '最後一頁按 q 之後沒有游標');
    assert.ok(menu.some((line) => line.trim() === '接下來？'), '最後一頁按 q 之後不是結束選單');
    assert.equal(run.done, false, '結束選單回傳了');
  }));

  test('其他分頁同一條：事件內文第一頁按 q 是內文最後一頁、沒有選項列；再按 Enter 才是選項頁', () => onLong(async (run) => {
    const at = pageOf(run.first);
    assert.ok(at && at[0] === 1 && at[1] >= 2, '第一幀不是事件內文第 1 頁（兩頁以上）：' + JSON.stringify(at));
    const last = await key(run, 'q', 'q');
    assert.deepEqual(pageOf(last), [at[1], at[1]], 'q 之後頁尾不是內文的最後一頁');
    assert.ok(!cursorOf(last), '內文最後一頁有選項列');
    const menu = await key(run, CR, 'return');
    assert.ok(cursorOf(menu), '內文最後一頁按 Enter 之後不是選項頁');
    assert.equal(run.done, false, 'choiceEvent 回傳了');
  }));
});

/* ═══════════ 無人值守 ═══════════ */

describe('無人值守', () => {
  /* 子行程：--sim 是 util.mjs 載入那一刻就凍結的，這個行程已經載過了。-e 的 argv 少一格，補一個佔位 */
  test('--sim 下 select 在讀鍵之前就回傳，不叫 back', async () => {
    const code = [
      "if (!process.argv.includes('--sim')) process.argv.push('--sim', '1');",
      'const T = await import(' + JSON.stringify(SRC + 'core/term.mjs') + ');',
      'let calls = 0;',
      "const items = [{ label: '一', value: 'a' }, { label: '二', value: 'b' }];",
      "const v = await T.select({ title: '你要怎麼做？', allowQuit: false, confirm: 'number', items,",
      '  back: async () => { calls++; } });',
      'await new Promise((resolve) => setTimeout(resolve, 20));',
      'console.log(JSON.stringify({ v, calls }));',
    ].join('\n');
    const run = promisify(execFile);
    const { stdout } = await run(process.execPath, ['--input-type=module', '-e', code, 'choice-back'],
      { maxBuffer: 1 << 20, timeout: 30000 });
    const got = JSON.parse(stdout.trim().split('\n').pop());
    assert.ok(got.v === 'a' || got.v === 'b', '無人值守的 select 沒有回傳選項：' + stdout);
    assert.equal(got.calls, 0, '無人值守叫了 back');
  });
});
