import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState } from '../helpers.mjs';

/*
 * 選單與頁的幾個小毛病。
 *
 *   M1  世界剛過 L2 的那一季：結算頁（state.news）有「◈ 新的選項」推動業界安全協定、公開呼籲全球監管，
 *       下一季的選單有那兩項 —— 通知與選單同一季（actions.mjs 的 worldPeak 讀當下的世界等級，不等 checkLevelUp）；
 *       之後跨過 L2 的那一家解散，那兩項還在（高水位只升不降，unlockTick 記進 state.worldPeak）
 *   M2  對手動態：每一家第零層整池念過之後從頭再輪，兩輪裡同一句恰好兩次；走不走重輪不改亂數流
 *       （旗標全清與全滿兩場各跑六十季，下一顆亂數、四家的數與推的則數逐位元相同；每呼叫一次一顆亂數見 test/unit/news-repeat）
 *   M3  時間線（局中與結局之後）與「你做過的事」第一頁、中間頁、最後一頁：往前翻的那一項永遠第 1 項、往後翻的永遠第 2 項，
 *       用不到的那一項是灰的、按了不動；協定簽署與續簽（簽的都是成員的那一次）那一句兩行，
 *       第一行印家名（短名、照順序、用「、」接）：簽署印簽了的家，續簽印全部成員、這一次沒再簽的接 TREATY_SKIP
 *
 * 這一檔不能 enableAuto()：無人值守下 out() 是空操作、select() 自己選。
 */

const U = await import('../../src/core/util.mjs');
const { rand, seedRng, strip, unseedRng } = U;
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { ACTIONS, TREATY_SKIP, visibleActions } = await import('../../src/actions.mjs');
const { unlockTick } = await import('../../src/loop.mjs');
const { rivalNews, tickRivals } = await import('../../src/economy.mjs');
const { RIVAL_NEWS } = await import('../../src/events/rival-events.mjs');
const { timelineScreen } = await import('../../src/timeline.mjs');
const { memoryScreen } = await import('../../src/memory.mjs');

T.setNoPause(true);
fixTerm(100, 30);
U.syncW();

const tick = () => new Promise((done) => setTimeout(done, 1));
const listening = () => process.stdin.listenerCount('keypress') > 0;
const PAGE = /第 (\d+) \/ (\d+) 頁/;

/* 從一段畫面的最後一個頁碼往下：{ 頁, 總頁數, 那一頁選單的每一列 [編號, 標籤, 灰不灰] } */
function lastPage(lines) {
  const plain = lines.map(strip);
  let at = -1;
  plain.forEach((line, i) => { if (PAGE.test(line)) at = i; });
  if (at < 0) return null;
  const [page, total] = plain[at].match(PAGE).slice(1).map(Number);
  const rows = lines.slice(at + 1).flatMap((line) => {
    const m = strip(line).match(/^\s*(?:❯\s*)?(\d+)\.\s+(\S+)/);
    /* 灰項整列在灰字裡、標籤前面沒有 reset；可選的列在編號之後 reset，游標那一列是粗體 */
    return m ? [[Number(m[1]), m[2], !line.includes(U.C.reset + m[2]) && !line.includes(U.C.bold + m[2])]] : [];
  });
  return { page, total, rows };
}

/* 開一頁翻頁選單，照 keys 一個一個按數字鍵，每按一鍵記下停在哪一頁、選單長怎樣；最後按 leave 那一項離開 */
async function walk(open, leave, keys) {
  const seen = [];
  let done = false;
  let shown = null;
  T.capBegin();
  const run = Promise.resolve().then(open).finally(() => { done = true; });
  const look = () => { const got = lastPage(T.capEnd(null)); T.capBegin(); if (got) shown = got; };
  const press = async (key) => {
    process.stdin.emit('keypress', key, { name: key });
    for (let t = 0; t < 20 && !done && !listening(); t++) await tick();
    await tick();
    look();
  };
  try {
    for (let t = 0; t < 200 && !listening(); t++) await tick();
    look();
    seen.push(shown);
    for (const key of keys) { await press(key); seen.push(shown); }
    for (let k = 0; k < 3 && !done; k++) {
      const row = shown && shown.rows.find(([, label]) => label === leave);
      await press(row ? String(row[0]) : '9');
    }
  } finally {
    T.capEnd(null);
    process.stdin.removeAllListeners('keypress');
  }
  if (done) await run;
  return { seen, done };
}

describe('選單與頁', () => {
  test('M1 世界剛過 L2 的那一季：結算頁有那兩項的「◈ 新的選項」，下一季選單有那兩項；那一家解散了也還在', async () => {
    /* 你在 L1、四家都在 L1：那兩項不在、不通知 */
    const state = await makeState({ cap: 12, align: 10, worldLevel: 1 });
    for (const rival of state.rivals) rival.cap = 15;
    state.unlocked = {};
    const said = () => state.news.map(strip);
    const labelOf = (id) => ACTIONS.find((a) => a.id === id).label;
    state.news = [];
    unlockTick(state);
    for (const id of ['treaty', 'appeal']) {
      assert.ok(!said().some((line) => line.includes(labelOf(id))), '世界還在 L1 就通知了「' + labelOf(id) + '」');
      assert.ok(!visibleActions(state).some((a) => a.id === id), '世界還在 L1 就在選單上：' + id);
    }
    /* 這一季對手跨過 L2（tickRivals 那一步）；checkLevelUp 在結算頁之後，state.worldLevel 還是 1 */
    state.rivals[0].cap = 20.4;
    state.news = [];
    unlockTick(state);
    for (const id of ['treaty', 'appeal']) {
      assert.ok(said().some((line) => line.startsWith('◈ 新的選項：' + labelOf(id))),
        '世界剛過 L2 的那一季，結算頁沒有「' + labelOf(id) + '」的通知：' + said().join(' / '));
    }
    assert.equal(state.worldLevel, 1, '探針壞了：state.worldLevel 要等結算頁之後才改');
    const menu = visibleActions(state).map((a) => a.id);
    for (const id of ['treaty', 'appeal']) assert.ok(menu.includes(id), '通知了「' + labelOf(id) + '」，下一季的選單上卻沒有');
    /* 結算頁之後、checkLevelUp 之前，那一家解散了：世界退回 L1、state.worldLevel 沒記到 2 —— 那兩項照樣在 */
    state.rivals[0].alive = false;
    const after = visibleActions(state).map((a) => a.id);
    for (const id of ['treaty', 'appeal']) assert.ok(after.includes(id), '通知過的「' + labelOf(id) + '」在那一家解散之後消失了');
  });

  test('M2 對手動態：第零層整池念過從頭再輪、兩輪裡同一句恰好兩次；走不走重輪不改亂數流', async () => {
    const bad = [];
    const state = await makeState();
    seedRng(4040);
    for (const rival of state.rivals) {
      state.rel[rival.key] = 0;
      const pool = RIVAL_NEWS[rival.key][0];
      for (const round of [1, 2]) {
        const got = pool.map(() => rivalNews(state, rival));
        if (JSON.stringify([...got].sort()) !== JSON.stringify([...pool].sort())) {
          bad.push(rival.key + ' 第 ' + round + ' 輪不是整池各一次：\n    ' + got.join('\n    '));
        }
      }
    }
    unseedRng();
    assert.deepEqual(bad, [], bad.join('\n  '));

    /* 旗標全清與全滿（逼每一層第一次就走重輪）各跑六十季：亂數流、四家的數、推的則數都一樣 */
    const play = async (full) => {
      const one = await makeState({ cap: 30 });
      if (full) {
        for (const rival of one.rivals) {
          const seen = (one.rivalNewsSeen[rival.key] = Object.create(null));
          RIVAL_NEWS[rival.key].forEach((tier, at) => tier.forEach((_, i) => { seen['L' + at + ':' + i] = true; }));
        }
      }
      seedRng(2026);
      let said = 0;
      try {
        for (let i = 0; i < 60; i++) {
          one.turn = 12 + i;
          one.news = [];
          tickRivals(one);
          said += one.news.length;
        }
        return { next: rand(), said, rivals: JSON.stringify(one.rivals.map((r) => [r.cap, r.align, r.agg, r.care, r.alive])) };
      } finally { unseedRng(); }
    };
    const [fresh, full] = [await play(false), await play(true)];
    assert.ok(fresh.said >= 20, '六十季只推了 ' + fresh.said + ' 則，這一條測不出東西');
    assert.equal(full.next, fresh.next, '旗標全滿那一場走了重輪，亂數流跟著位移');
    assert.equal(full.rivals, fresh.rivals, '旗標全滿那一場，四家的數不一樣');
    assert.equal(full.said, fresh.said, '旗標全滿那一場推的則數不一樣（地雷 17：清旗標之後照樣有得抽）');
  });

  test('M3 時間線與「你做過的事」：1 往前翻、2 往後翻，用不到的灰掉、按了不動；協定兩句兩行、印家名', async () => {
    const timeline = await makeState({ cap: 60 });
    timeline.timeline = [...Array(40).keys()].map((at) => ({
      y: 2026 + Math.floor(at / 4), q: (at % 4) + 1, kind: 'policy', text: '第 ' + (at + 1) + ' 項紀錄', note: '附註 ' + (at + 1),
    }));
    const ledger = await makeState({ cap: 60 });
    ledger.chose = {}; ledger.marks = {};
    ledger.ledger = [...Array(60).keys()].map((at) => ({
      y: 2026 + Math.floor(at / 4), q: (at % 4) + 1, kind: 'minor', id: 'e' + at, t: '第 ' + (at + 1) + ' 個選擇', l: '選了第一項', m: [],
    }));
    for (const [name, open, prev, next, leave] of [
      ['時間線', () => timelineScreen(timeline), '上一頁', '下一頁', '返回'],
      ['結局之後的時間線', () => timelineScreen(timeline, true), '上一頁', '下一頁', '結束回顧'],
      ['你做過的事', () => memoryScreen(ledger), '前面一點', '更早以前', '返回'],
    ]) {
      const first = await walk(open, leave, []);
      const total = first.seen[0].total;
      assert.ok(total >= 3, name + '：探針只有 ' + total + ' 頁，這一條要三頁以上');
      /* 第一頁按 1（灰）不動；按 2 一路翻到最後一頁；最後一頁按 2（灰）不動；按 1 回前一頁 */
      const { seen, done } = await walk(open, leave, ['1', ...Array(total - 1).fill('2'), '2', '1']);
      assert.ok(done, name + '：按了「' + leave + '」沒有離開');
      const want = [1, 1, ...[...Array(total - 1).keys()].map((k) => k + 2), total, total - 1];
      assert.deepEqual(seen.map((one) => one.page), want, name + '：每按一鍵停的頁');
      for (const one of seen) {
        const where = name + ' 第 ' + one.page + ' / ' + one.total + ' 頁';
        assert.deepEqual(one.rows.map(([n, label]) => [n, label]), [[1, prev], [2, next], [3, leave]], where + '的選單');
        assert.equal(one.rows[0][2], one.page === 1, where + '：' + prev + '灰不灰');
        assert.equal(one.rows[1][2], one.page === one.total, where + '：' + next + '灰不灰');
        assert.equal(one.rows[2][2], false, where + '：' + leave + '是灰的');
      }
    }

    const TREATY = ACTIONS.find((a) => a.id === 'treaty');
    const table = async (over) => {
      const one = await makeState(over);
      one.rivals.forEach((rival) => Object.assign(rival, { alive: true, hostile: false }));
      one.log = [];
      return one;
    };
    const runSeeded = (one, seed) => { seedRng(seed); try { TREATY.run(one); } finally { unseedRng(); } };
    /* 種子 27：0.1880 談成；接著四家 0.0688、0.0163、0.0883、0.3164 都在簽約機率的下限 0.4 以下 —— 四家都簽 */
    const signed = await table({});
    runSeeded(signed, 27);
    assert.deepEqual(signed.log.slice(0, 2).map(strip), ['▸ 協定簽署：Heliacal、長明、Antecessor、Signatory', '　　承諾部署前評估與能力門檻通報。']);
    /* 種子 286：0.1024 談成；接著 0.0935、0.9389、0.0448、0.9025 —— Heliacal、Antecessor 簽，長明、Signatory 沒簽。
       成員是上面那一次簽的四家，續簽那一行列四家，這一次沒簽的長明、Signatory 接 TREATY_SKIP */
    const kept = await table({ treatySigned: true, treatyMembers: signed.treatyMembers });
    runSeeded(kept, 286);
    assert.deepEqual(kept.log.map(strip), ['▸ 續簽完成：Heliacal、長明' + TREATY_SKIP + '、Antecessor、Signatory' + TREATY_SKIP,
      '　　名字寫在那份沒有強制力的文件上。']);
  });
});
