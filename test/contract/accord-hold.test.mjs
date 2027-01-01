import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState, report } from '../helpers.mjs';

/*
 * 共管談判那六則：守住桌子的那一支也走一步；進度到了推不動的地方，有加分的選項先寫推不動。
 *
 * 為什麼：談判選項的加分走 nudgeAccord，它推到 96 就停（推到 100 的那一下留給行動）。進度已經到 96，提示還印推得動的
 * 記號，選下去卻一分都不動，提示就跟結算對不上。
 *
 * 規矩「共管進度推不動之後，談判選項先寫推不動」：這一支是家，檢查它的是 H2。
 *
 *   H1  掛 hold 的每一支（守住桌子的那一支；talkRivalIn 是觀察員席次）推 +3，talkRivalIn 的「拒絕」照舊 0
 *   H2  提示（talkPage，talkEvent 交給 choiceEvent 的那一頁），每一則談判都量：進度 < 96 照原樣，守住那一支帶
 *       HOLD_HINT.mark；≥ 96 有加分的每一支都換成 HOLD_HINT.stuck、不印推得動的記號、代價記號照接，沒有加分的原樣。
 *       talkEvent 畫出來的選單照這一刻的進度：必出的那一則與抽籤抽到的其餘五則各畫一次。
 *       hold 與 push 掛錯了地方也是這一條紅（沒加分的被換了、有加分的沒換）。紅的時候印出是 talkPage 那一頁還是 talkEvent 畫的選單
 *   H3  提示整行 ≤ 45 欄；46 欄的選單每一列 ≤ 46；98 欄整句不截
 *
 * 六則談判裡守住桌子的那一支，提示逐字等於快照，由 picked-words.test.mjs 的 PW1 檢查；
 * 推不動時換上的 HOLD_HINT.stuck 不逐字檢查是設計定的。這一檔檢查的是效果（H1）、閘（H2）與寬度（H3）。
 * 檔頂固定 100 × 60；H3 量 46、98 欄時暫時換 COLS、量完換回。talkEvent 的選單從外面按鍵、收畫面。
 */

fixTerm(100, 60);
const U = await import('../../src/core/util.mjs');
const { displayWidth, seedRng, strip, unseedRng } = U;
U.syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { optionItems } = await import('../../src/events.mjs');
const { HOLD_HINT, TALK_EVENTS, talkEvent, talkPage } = await import('../../src/storylines/accord.mjs');

/* 推得動的記號：協議後面接加號（「協議 +」「協議 ++」「協議 +++」） */
const PUSHING = '協議 +';
const count = (text, sub) => text.split(sub).length - 1;

async function atCols(cols, fn) {
  const was = process.env.COLS;
  process.env.COLS = String(cols);
  U.syncW();
  try { return await fn(); } finally { process.env.COLS = was; U.syncW(); }
}

const find = (id) => TALK_EVENTS.find((one) => one.id === id);
const gains = (opt) => !!(opt.fx && opt.fx.decl && opt.fx.decl.accord > 0);
/* H2、H3 量的四個進度：推得動的兩個、剛好推不動與再上去一點 */
const ACCORDS = [50, 95.5, 96, 99];

test('H1 談判守住桌子的那一支推 +3，talkRivalIn 的「拒絕」照舊 0', async () => {
  /* 掛 hold 的每一支：[事件 id, 第幾項（從 0 數）, 選項] */
  const holds = TALK_EVENTS.flatMap((e) => e.opts.flatMap((opt, k) => (opt.hold ? [[e.id, k, opt]] : [])));
  assert.ok(holds.length > 0, '一支掛 hold 的都沒有，探針壞了');

  /* 效果：進度 40 推一下 */
  const moved = async (opt) => {
    const state = await makeState({ accord: 40, money: 1e9 });
    opt.fx(state, {});
    return state.accord - 40;
  };
  for (const [id, k, opt] of holds) assert.equal(await moved(opt), 3, id + ' 第 ' + (k + 1) + ' 項（守住桌子的那一支）不是 +3');
  assert.equal(await moved(find('talkRivalIn').opts[0]), 0, 'talkRivalIn 的「拒絕」動了進度');
});

test('H2 進度 96 以上，有加分的選項先說推不動（talkPage 那一頁與 talkEvent 畫的選單）', async () => {
  const { mark, stuck } = HOLD_HINT;
  assert.ok(mark && stuck && mark !== stuck && !stuck.includes(PUSHING), 'HOLD_HINT 的兩格是空的、一樣，或推不動那一句還帶加號');
  const tail = (hint) => hint.slice(hint.indexOf(' · '));

  /* talkPage 那一頁：每一則談判，進度 50、95.5、96、99 */
  for (const e of TALK_EVENTS) {
    const id = e.id;
    for (const [k, opt] of e.opts.entries()) {
      if (opt.hold) assert.equal(count(opt.hint, mark), 1, id + ' 第 ' + (k + 1) + ' 項的提示裡進度記號「' + mark + '」不是恰好一次：' + opt.hint);
    }
    for (const accord of ACCORDS) {
      const state = await makeState({ accord, money: 1e9 });
      const page = talkPage(state, e);
      for (const [j, opt] of e.opts.entries()) {
        const got = page.opts[j].hint;
        const label = 'talkPage ' + id + ' 第 ' + (j + 1) + ' 項 進度 ' + accord;
        if (!gains(opt)) { assert.equal(page.opts[j], opt, label + '：沒有加分的那一項被換了'); continue; }
        if (accord < 96) assert.equal(got, opt.hint, label + '：還推得動卻換了提示：' + got);
        else if (opt.hold) assert.equal(got, opt.hint.split(mark).join(stuck), label + '：守住那一支的提示不對：' + got);
        else assert.ok(got.startsWith(stuck) && tail(got) === tail(opt.hint), label + '：代價記號沒有照接：' + got);
        if (accord >= 96) {
          assert.ok(!got.includes(PUSHING) && count(got, stuck) === 1, label + '：推不動了還印推得動的記號：' + got);
        }
      }
    }
  }

  /*
   * talkEvent 畫出來的選單：每一則談判各畫一次，只留那一則沒演過（必出的國防豁免那一則走必出那一支，
   * 其餘五則走抽籤那一支：種子從 1 往上試，抽中那一季才有選單），按第 1 項。國防豁免那一則另畫進度 60 那一次
   */
  const listening = () => process.stdin.listenerCount('keypress') > 0;
  const tick = () => new Promise((done) => setTimeout(done, 1));
  const defense = find('talkDefense');
  /* 選單上那一項（帶數字鍵的那一列；從後面找，內文裡出現同一串字的那一行不算） */
  const rowOf = (menu, opt) => [...menu].reverse().find((line) => /^\s*(❯\s*)?\d+\.\s/.test(line) && line.includes(opt.label)) || '';
  const menuAt = async (accord, e) => {
    for (let seed = 1; seed <= 40; seed++) {
      const state = await makeState({ accord, money: 1e9 });
      state.dawn.revealed = true;
      state.talkCd = 0;
      for (const one of TALK_EVENTS) if (one !== e) state.seen[one.id] = true;
      let done = false;
      T.setNoPause(true);
      seedRng(seed);
      T.capBegin();
      const pending = Promise.resolve().then(() => talkEvent(state)).finally(() => { done = true; });
      try {
        for (let i = 0; i < 400 && !listening() && !done; i++) await tick();
        const menu = T.capEnd(null).map(strip);
        if (!listening()) {
          await pending;
          continue;
        }
        T.capBegin();
        process.stdin.emit('keypress', '1', { name: '1' });
        await pending;
        return menu;
      } finally {
        T.capEnd(null);
        process.stdin.removeAllListeners('keypress');
        T.setNoPause(false);
        unseedRng();
      }
    }
    return assert.fail('進度 ' + accord + '：' + e.id + ' 四十個種子都沒有停在選單上，探針壞了');
  };
  const pushOpt = defense.opts.find((opt) => opt.push);
  const low = await menuAt(60, defense);
  assert.ok(rowOf(low, defense.opts[0]).includes(mark) && !rowOf(low, defense.opts[0]).includes(stuck),
    '進度 60 選單上守住那一項的提示不是進度記號：' + rowOf(low, defense.opts[0]));
  assert.ok(rowOf(low, pushOpt).includes(PUSHING), '進度 60 選單上捷徑那一項沒有印推得動的記號：' + rowOf(low, pushOpt));
  const bad = [];
  for (const e of TALK_EVENTS) {
    const high = await menuAt(97, e);
    for (const opt of e.opts.filter(gains)) {
      const row = rowOf(high, opt);
      if (!row.includes(stuck) || row.includes(PUSHING)) bad.push('talkEvent ' + e.id + '：還印推得動的記號：' + (row || '選單上沒有「' + opt.label + '」'));
    }
  }
  assert.equal(bad.length, 0, report('進度 97 talkEvent 畫的選單（哪一則：哪裡不對：印了什麼）', bad));
});

test('H3 談判那六則有加分的選項，提示整行 45 欄以內、46 欄的選單不超寬、98 欄整句不截', async () => {
  for (const e of TALK_EVENTS) {
    const id = e.id;
    for (const accord of ACCORDS) {
      const state = await makeState({ accord, money: 1e9 });
      const items = optionItems(state, talkPage(state, e));
      for (const [j, opt] of e.opts.entries()) {
        if (!gains(opt)) continue;
        const label = id + ' 第 ' + (j + 1) + ' 項 進度 ' + accord;
        assert.ok(displayWidth(items[j].hint) <= 45, label + '：提示 ' + displayWidth(items[j].hint) + ' 欄（上限 45）：' + items[j].hint);
        for (const cols of [46, 98]) {
          const lines = await atCols(cols, () => T.menuLines({ title: '你要怎麼做？' }, items, j));
          for (const line of lines) {
            assert.ok(displayWidth(line) <= cols, label + ' ' + cols + ' 欄：' + displayWidth(line) + ' 欄 ' + strip(line));
          }
          if (cols === 98) {
            const row = lines.map(strip).find((line) => line.includes(opt.label));
            assert.ok(row && row.includes(items[j].hint), label + ' 98 欄：提示被截了：' + row);
          }
        }
      }
    }
  }
});
