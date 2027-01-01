import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState } from '../helpers.mjs';

/*
 * 傳奇的另一版（alt，以 state.origin 為鍵）可以帶自己的考據（ref）與收下跑的效果（fx）。
 *
 *   LA1  alt 的 fx 跟原本那一份同一個施加：Halvorsen、Asante 的台北版，同一份 state、同一個種子各跑一次，
 *        state 逐位元相同、之後的亂數流相同；回傳的行數相同、字不同、每一行 ≤ 80 欄，數跟著施加（Halvorsen 的有效算力、
 *        能力與資金那一段，Asante 量帳那一段，跟原本那一份同一句）；grantLegend 收下那一頁的效果行是 alt 那幾行、不是原本那幾行
 *        （探針在揭露頁之後，效果行照原樣比；揭露頁之前收下那一頁不印「每季安全債」那一段，
 *        是 debt-before-reveal.test.mjs 的 DR2 檢查的，那一道閘壞了這一條不跟著紅）
 *   LA2  考據行：台北局的抉擇頁、結果頁、婉拒頁印 alt 的 ref（Halvorsen、Asante 的台北版都帶自己的，跟原本那一條不同），
 *        車庫與開源那一格照原本的
 *   LA3  Halvorsen 還在名冊上的局（state.staff 有她），Dean 到來那一頁內文裡 swap.from 那一句換成 swap.to
 *        （legends.mjs 的 swapPage）、Okafor 讀 halvorsenLine（roster.mjs 的 lineOf；印在招募選單與主動來信），
 *        收下過、已經離職的局（state.legends 還存著）與沒收下過的局讀原本那一句；swap.from 跟 Dean 內文那一句逐字相同；
 *        換上的兩句各 ≤ 80 欄（Dean 那一句是內文一個元素，Okafor 那一句連「」）。
 *        同一條規矩落在兩處程式（Dean 那一頁、Okafor 那一句），一條檢查，紅的訊息印出是哪一處。
 *        招募選單與主動來信都只比 Okafor 那一項說明的第一行：那一句是第一行，後面的行是效果
 *        （安全債那一段等揭露頁，debt-before-reveal.test.mjs 檢查），那幾行多一行少一行，這一條不跟著紅
 *
 * 換上的兩句的字是設計定的，這一檔檢查機制、讀法與寬，不檢查字面：Dean 那一句的 to 換成探針字串再畫，
 * 哪一局讀哪一句，跟 swap.to 寫的是什麼字無關。
 * 這一檔不能 enableAuto()：要收畫面，也要從外面在抉擇頁按數字鍵。
 */

fixTerm(100, 44);
const U = await import('../../src/core/util.mjs');
const { displayWidth, rand, round1, seedRng, strip, unseedRng, wrap } = U;
U.syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { LEGENDS, grantLegend } = await import('../../src/legends/legends.mjs');
const { REAL_LEGENDS } = await import('../../src/legends/real-people.mjs');
const { ROSTER, ROSTER_EXTRA, hirePage, lineOf, recruitPage } = await import('../../src/roster.mjs');

T.setNoPause(true);

const legendOf = (id) => LEGENDS.find((legend) => legend.id === id);
const HALVORSEN = legendOf('halvorsen');
const ASANTE = legendOf('asante');
const DEAN = REAL_LEGENDS.find((legend) => legend.id === 'jdean');
const OKAFOR = ROSTER_EXTRA.find((member) => member.id === 'okafor');

const tick = () => new Promise((done) => setTimeout(done, 1));
const listening = () => process.stdin.listenerCount('keypress') > 0;
const press = (key) => process.stdin.emit('keypress', key, { name: key });

/*
 * 跑 fn；每一次它停在選單上（掛上 keypress 監聽的那一刻），收那一幀、按 key。數字鍵按下去選單先重畫一幀
 * 再返回，那一幀丟掉。回傳每一幀與最後一鍵之後畫的行（rest），都去色碼（照 taipei-line.test.mjs）。
 */
async function drive(fn, key) {
  const frames = [];
  let done = false;
  let error;
  let rest = [];
  T.capBegin();
  const run = Promise.resolve().then(fn).catch((err) => { error = err; }).finally(() => { done = true; });
  try {
    for (let turn = 0; turn < 800 && !done; turn++) {
      await tick();
      if (done || !listening()) continue;
      frames.push(T.capEnd(null));
      T.capBegin();
      press(key);
      if (!listening()) { T.capEnd(null); T.capBegin(); }
    }
  } finally {
    rest = T.capEnd(null);
    process.stdin.removeAllListeners('keypress');
  }
  await run;
  assert.equal(error, undefined, String(error && error.stack));
  return { frames: frames.map((frame) => frame.map(strip)), rest: rest.map(strip) };
}

/* 一段內文或效果行畫出來的那幾行（三格縮排，寬 screenW - 6）；考據行（寬 screenW - 8，前面接「考據　」） */
const rowsOf = (para) => wrap(para, U.screenW - 6).map((row) => '   ' + row);
const hasPara = (lines, para) => rowsOf(para).every((row) => lines.includes(row));
const refRows = (ref) => wrap('考據　' + ref, U.screenW - 8).map((row) => '   ' + row);
const hasRef = (lines, ref) => refRows(ref).every((row) => lines.includes(row));

/* 台北局、兩位的台北版都進得了池子的探針 */
const taipeiProbe = (over = {}) => makeState({ origin: 'taipei', turn: 20, cap: 50, stage: 3,
  taipeiPhase: 1, taipeiLean: true, ...over });

/*
 * Halvorsen 的三種局：[說法, 讀不讀提到她的那一句, (名冊上的其他人) => makeState 的欄位]。
 * 收下就記 state.legends、離職不清（roster.mjs 的 checkDefection 只把她從名冊拿掉、推進 lostStaff），名冊才是還在
 */
const HALVORSEN_CASES = [
  ['還在名冊上', true, (staff = []) => ({ legends: { halvorsen: true }, staff: [...staff, { ...HALVORSEN.m }] })],
  ['收下過、已經離職', false, (staff = []) => ({ legends: { halvorsen: true }, staff, lostStaff: [{ ...HALVORSEN.m }] })],
  ['沒收下過', false, (staff = []) => ({ legends: {}, staff })],
];

/* 同一份 state 的兩份複本、同一個種子，各跑一次 fx：回傳 [回傳的字, 跑完的 state（JSON）, 之後的第一個 rand()] */
function runFx(fx, json, seed) {
  const state = JSON.parse(json);
  seedRng(seed);
  try {
    const got = fx(state);
    return [got, JSON.stringify(state), rand(), state];
  } finally {
    unseedRng();
  }
}

describe('傳奇的另一版', () => {
  test('LA1 傳奇的台北版效果跟原本那一份做的事一樣、只換字，收下那一頁印的是台北版那幾行', async () => {
    for (const legend of [HALVORSEN, ASANTE]) {
      const alt = legend.alt && legend.alt.taipei;
      assert.equal(typeof (alt && alt.fx), 'function', legend.id + '：台北版沒有自己的 fx');
      /* 安全債的閘（riskSeen）開與關、減到底、人才頂到上界 */
      for (const over of [{ riskSeen: true }, { riskSeen: false }, { riskSeen: true, debt: 3 }, { riskSeen: true, talent: 99 }]) {
        const json = JSON.stringify(await taipeiProbe(over));
        const before = JSON.parse(json);
        for (const seed of [1, 7, 301]) {
          const where = legend.id + ' ' + JSON.stringify(over) + ' 種子 ' + seed;
          const [orig, origState, origNext] = runFx(legend.fx, json, seed);
          const [got, gotState, gotNext, after] = runFx(alt.fx, json, seed);
          assert.equal(gotState, origState, where + '：跑完的 state 不同');
          assert.equal(gotNext, origNext, where + '：之後的亂數流不同');
          assert.ok(Array.isArray(got) && got.length === orig.length && got.every((line) => typeof line === 'string'),
            where + '：回傳的不是跟原本一樣多行的字');
          assert.notDeepEqual(got, orig, where + '：回傳的字跟原本那一份一樣');
          assert.deepEqual(got.filter((line) => displayWidth(line) > 80), [], where + '：效果行超過 80 欄');
          const text = got.join('\n');
          if (legend === HALVORSEN) {
            assert.ok(text.includes('有效算力 +' + (after.compute - before.compute)), where + '：有效算力不是加的那個數');
            assert.ok(text.includes('能力 +' + round1(after.cap - before.cap)), where + '：能力不是加的那個數');
            const money = orig[1].slice(0, orig[1].indexOf('、公眾信任'));
            assert.ok(text.includes(money), where + '：資金與安全債那一段跟原本那一份不同：' + money);
          } else {
            const ledger = orig[0].slice(orig[0].indexOf('）、') + 1);
            assert.ok(got[0].startsWith('算力 +') && got[0].endsWith(ledger), where + '：量帳那一段跟原本那一份不同：' + got[0]);
          }
        }
      }
      /* 收下那一頁：效果行裡沒有錢的那幾行（錢會照通膨換算）是 alt 那幾行；只有原本那一份有的不在頁上 */
      const state = await taipeiProbe({ riskSeen: true });
      const [want] = runFx(alt.fx, JSON.stringify(state), 11);
      const [old] = runFx(legend.fx, JSON.stringify(state), 11);
      seedRng(11);
      let page;
      try { page = await drive(() => grantLegend(state, legend), '1'); } finally { unseedRng(); }
      assert.equal(page.frames.length, 1, legend.id + '：沒有停在抉擇頁');
      assert.equal(state.riskSeen, true, '探針應該在揭露頁之後：效果行照原樣印，揭露前那一道閘壞了這一條不跟著紅');
      for (const line of want.filter((one) => !one.includes('$'))) {
        assert.ok(hasPara(page.rest, line), legend.id + '：收下那一頁少了 alt 的效果行「' + line + '」');
      }
      for (const line of old.filter((one) => !one.includes('$') && !want.includes(one))) {
        assert.ok(!hasPara(page.rest, line), legend.id + '：收下那一頁還印原本的效果行「' + line + '」');
      }
    }
  });

  test('LA2 考據行：台北局三頁印 alt 的 ref（沒帶讀原本的），車庫與開源照原本的', async () => {
    for (const legend of [HALVORSEN, ASANTE]) {
      const own = legend.alt.taipei.ref;
      assert.ok(typeof own === 'string' && own.trim() !== '' && own !== legend.ref,
        legend.id + ' 台北版沒有自己的考據');
    }
    for (const legend of [HALVORSEN, ASANTE]) {
      for (const origin of ['taipei', 'garage', 'hangzhou']) {
        const alt = legend.alt && legend.alt[origin];
        const ref = (alt && alt.ref) || legend.ref;
        const where = legend.id + ' ' + origin;
        const taken = await drive(async () => grantLegend(await taipeiProbe({ origin }), legend), '1');
        const passed = await drive(async () => grantLegend(await taipeiProbe({ origin }), legend), '2');
        assert.equal(taken.frames.length, 1, where + '：沒有停在抉擇頁');
        for (const [page, lines] of [['抉擇頁', taken.frames[0]], ['結果頁', taken.rest], ['婉拒頁', passed.rest]]) {
          assert.ok(hasRef(lines, ref), where + ' ' + page + '：考據行不是這一版的');
          if (ref !== legend.ref) assert.ok(!hasRef(lines, legend.ref), where + ' ' + page + '：還印原本的考據');
        }
      }
    }
  });

  test('LA3 Halvorsen 還在名冊上的局 Dean 與 Okafor 讀提到她的那一句，其餘的局讀原本的', async () => {
    /* Dean 到來那一頁：swap.to 換成探針字串，Halvorsen 還在名冊上的局抉擇頁印它、不印 from；
       其餘兩種局印 from、不印它 */
    const swap = DEAN.swap;
    assert.ok(swap && typeof swap.when === 'function' && typeof swap.to === 'string', 'Dean 沒有帶 swap');
    assert.equal(DEAN.body.filter((line) => line === swap.from).length, 1, 'swap.from 不是 Dean 內文裡恰好一句');
    const keep = swap.to;
    assert.ok(displayWidth(keep) <= 80, 'Dean 換上的那一句 ' + displayWidth(keep) + ' 欄（上限 80）');
    swap.to = '探針：Halvorsen 還在名冊上的局那一句，';
    try {
      for (const [where, on, over] of HALVORSEN_CASES) {
        const state = await makeState({ cancerGift: 2, ...over() });
        const ask = (await drive(() => grantLegend(state, DEAN), '2')).frames[0];
        assert.ok(ask, 'Dean 沒有停在抉擇頁（Halvorsen ' + where + '）');
        const [want, other] = on ? [swap.to, swap.from] : [swap.from, swap.to];
        assert.ok(hasPara(ask, want) && !hasPara(ask, other), 'Dean 到來那一頁讀錯了那一句（Halvorsen ' + where + '）');
      }
    } finally {
      swap.to = keep;
    }

    assert.equal(typeof OKAFOR.halvorsenLine, 'string', 'Okafor 沒有提到 Halvorsen 的那一句');
    assert.ok(OKAFOR.halvorsenLine.startsWith('「') && OKAFOR.halvorsenLine.endsWith('」') &&
      OKAFOR.halvorsenLine !== OKAFOR.line, 'Okafor 那一句不是自帶「」的另一句');
    assert.ok(displayWidth(OKAFOR.halvorsenLine) <= 80,
      'Okafor 那一句連「」' + displayWidth(OKAFOR.halvorsenLine) + ' 欄（上限 80）');
    for (const [where, on, over] of HALVORSEN_CASES) {
      assert.equal(lineOf(await makeState(over()), OKAFOR), on ? OKAFOR.halvorsenLine : OKAFOR.line,
        'Okafor：Halvorsen ' + where + '的局讀錯了那一句');
    }
    for (const member of ROSTER.filter((one) => one.id !== 'okafor')) {
      assert.equal(lineOf(await makeState(HALVORSEN_CASES[0][2]()), member), member.line,
        member.id + '：換了不該換的那一句');
    }

    /*
     * Okafor 那一句印在招募選單（第 3 級的其他人都已經在名冊上，他排得進前四位）與主動來信那一頁。
     * 兩處都只比說明的第一行：說明是一行字或幾行的陣列，那一句在第一行；後面的行是效果，多一行少一行不歸這一條
     */
    const firstLine = (tag) => (Array.isArray(tag) ? tag[0] : tag);
    for (const [where, on, over] of HALVORSEN_CASES) {
      const others = ROSTER.filter((one) => one.tier >= 3 && one.id !== 'okafor').map((one) => ({ ...one }));
      const state = await makeState({ stage: 3, trust: 90, ...over(others) });
      const want = on ? OKAFOR.halvorsenLine : OKAFOR.line;
      const item = hirePage(state).items.find((one) => one.value === 'okafor');
      assert.ok(item, '招募選單上沒有 Okafor（Halvorsen ' + where + '）');
      assert.equal(item.tag[0], want, '招募選單 Okafor 那一句（Halvorsen ' + where + '）');
      assert.equal(firstLine(recruitPage(state, OKAFOR).items[0].tag), want,
        '主動來信 Okafor 那一項說明的第一行（Halvorsen ' + where + '）');
    }
  });
});
