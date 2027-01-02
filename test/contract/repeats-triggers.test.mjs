import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { ROOT, SRC_DIR, fixTerm, makeState, report, srcFiles } from '../helpers.mjs';

/*
 * 同一頁不再一字不差重播；字裡的前提照這一局的狀態寫；獎項只掛遊戲年。
 *
 *   R1   輿論事件：同一則連演四次，第 1～3 次的標題各不相同，第 4 次不畫頁、結算頁多一行；
 *        四次的效果與抽完的下一個 rand() 跟把 again 拿掉的同一顆種子相同
 *   R2   里程碑：earth 讀 seen.tenDays、mars 讀 seen.ignition，成立印 again 的頁，不成立印 good 的；again.body 是非空陣列
 *   R3   作證：公信力 > 45 連作證兩次，第二次那一句換過、結尾照舊；testified 與 hardAppeals 每次各加一
 *        （第一次那一季，「▸ 你作證了」下一行是憲章頁後來引的那一行，作證那一句接在它後面；那一行由 R20 檢查）
 *   R4   按住發表會：連按三次，三句各不相同
 *   R22  兩場作者訴訟（lawsuit、artist_suit）：另一則沒演過，印稽核的正本（AUDIT_40PB.origin，自己一個元素）；
 *        另一則先演過，同一個位置換成回指（不是正本、兩則的回指不同），其餘元素照舊。先演的那一則照印正本
 *   R5   deepfake：車庫沒開源過、杭州、車庫完整開源過；後兩種同一版、第一種另一版；三種都沒有「去年」
 *   R6   氣旋：年份是前一年；任何走得到那一頁的年份都沒有「二〇二六年十一月」
 *   R7   honorOf：年份沒到的獎那一段不印；真人的頭銜照印；2028 年的名冊頁、招募選單、主動來信，
 *        與預覽那一局（照它自己的年份）的招募選單都不印還沒到的獎
 *   R8   grid_curtail：這一季訓練印原句，其他行動不寫訓練跑到第幾
 *   R9   early_client：推過產品印推過的那一句（不寫人數），沒推過印另一版（逐字是原本那一句）；後面三句兩版相同
 *   R10  cov_l1：沒作證過不寫成玩家的原話；作證過逐字是原本那一格
 *   R11  磐石：公開過 0 份事故報告不寫事故報告；公開過的逐字是原本那兩行
 *   R12  媒體那一則：沒出過事故不寫真實排名第二；出過的逐字是原本那四行
 *   R16  自我改進那一行（storylines/takeoff.mjs 的 takeoffTick）的句尾，熱的那一側連跑八個週期：
 *        公約簽了而且還在（state.united）的局四種、一對全形括號、沒有一句寫沒有人能停，跟沒簽的局只差那一句；
 *        沒簽與失效（accordCollapse 把 united 改回 false、記 pactBroken）的局照舊輪那四句；冷的那一側三種局一樣；
 *        同一顆種子三種局抽的亂數一樣多、數字一樣（選池只讀狀態）
 *   R17  第 41 條通報頁（haltAskPage）五家那一句：開頭五家相同、不寫兩年前，開頭後面那一段照舊
 *   R18  事故「內部評分永遠比外部盲測高 23 分」那一則不寫四季
 *   R19  推出產品的說明梯（按過一次起讀的那一條）每一層兩行，「三億」只在一層、而且在 40～60
 *   R20  作證過的局，憲章頁（cov_l1）引的那一行，在第一次作證那一季的結算裡逐字出現過：四格各按一次作證
 *        （公信力高、低各一次），那一行在「▸ 你作證了」與作證結算句（testifyLine）之間；車庫與國防部讀同一句通用版，
 *        台北讀 ACTION_ORIGIN_WORDS.taipei 那一版（跟通用版不同），開源那一格讀自己那一版、沒有就讀通用版；
 *        44 與 96 欄折行不超寬；第二次作證那一季不再印
 *   R21  播客那一則（rival_podcast）的第一句照呼籲過（hardAppeals）與擴建過（acts.compute）分四種、各不相同：
 *        兩樣都有是原句；沒擴建過的局整則不出現「擴到三倍」、沒呼籲過的局整則不出現「呼籲」（回聲讀的那一則選過哪一項都一樣）
 *   R23  疫苗那封信（金框 thirtyDays）：放進抽屜那一項，回報頁列的善行（state.goodDeeds）不多一筆；回信那一項多一筆、記在那一季
 *   （這封信兩項結算句的安全債由 debt-before-reveal.test.mjs 的 DR38 檢查）
 *   R13  退休的字：D1～D28 的改前與整句被取代的十三句，src/ 每一個 .mjs 的原文裡都是 0 處
 *   R14  獎項規矩：虛構人物頭銜裡帶獎名的每一段，都以 2026 以上的四位數年份結尾；真人不在此限
 *   R15  結局頁的銘牌：瑞德的頭銜不帶獎名與年份（設計定的），2028、2033 結束的局都印完整頭銜
 *
 * 這一檔不能 enableAuto()：要收畫面（AUTO 下 out() 是空操作），也要從外面按數字鍵挑選項。
 * 暫停關掉（setNoPause(true)）：內文頁一次畫完就返回，選項頁照樣等鍵。版面固定 100 欄。
 */

const U = await import('../../src/core/util.mjs');
const { displayWidth, rand, seedRng, strip, unseedRng, wrap } = U;
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { COMPANY_BY_KEY, DIFFS, newGame } = await import('../../src/state.mjs');
const { ACTIONS, ACTION_ORIGIN_WORDS, testifyLine } = await import('../../src/actions.mjs');
const { credibility } = await import('../../src/derive.mjs');
const { PUBLIC_EVENTS, publicEvent } = await import('../../src/opinion.mjs');
const { MILESTONES, checkMilestones } = await import('../../src/milestones.mjs');
const { oracleEvent } = await import('../../src/storylines/oracle.mjs');
const { CHAINS, MINOR } = await import('../../src/events/event-pack-1.mjs');
const { MINOR_EXTRA2 } = await import('../../src/events/event-pack-2.mjs');
const { HISTORICS } = await import('../../src/historics/historics-1.mjs');
const { AUDIT_40PB } = await import('../../src/core/tables.mjs');
const { decideApply } = await import('../../src/events.mjs');
const { logRows } = await import('../../src/screens.mjs');
const { takeoffTick } = await import('../../src/storylines/takeoff.mjs');
const { haltAskPage } = await import('../../src/storylines/accord.mjs');
const { INCIDENTS } = await import('../../src/incidents.mjs');
const { RIVAL_EVENTS } = await import('../../src/events/rival-events.mjs');
const { patronStory } = await import('../../src/storylines/patron.mjs');
const { ROSTER, honorOf, hirePage, recruitPage, rosterScreen } = await import('../../src/roster.mjs');
const { LEGENDS } = await import('../../src/legends/legends.mjs');
const { REAL_LEGENDS } = await import('../../src/legends/real-people.mjs');
const { REID } = await import('../../src/storylines/reid.mjs');
const { missedLines } = await import('../../src/missed.mjs');

T.setNoPause(true);
fixTerm(100, 44);
U.syncW();

const bodyOf = (event, state) => (typeof event.b === 'function' ? event.b(state, {}) : event.b);
const titleOf = (event, state) => (typeof event.t === 'function' ? event.t(state, {}) : event.t);
const minor = (id) => MINOR.find((event) => event.id === id);
const member = (id) => ROSTER.find((one) => one.id === id);

/** 收 fn 畫出來的行（去色碼） */
async function render(fn) {
  T.capBegin();
  let lines = [];
  try { await fn(); } finally { lines = T.capEnd(null).map(strip); }
  return lines;
}

/** 開一個選項頁，照標籤按下那一項的數字鍵，等它跑完 */
async function choose(run, label) {
  T.capBegin();
  const pending = run();
  const menu = T.capEnd(null).map(strip);
  const row = menu.find((line) => line.includes(label));
  assert.ok(row, `選單上沒有「${label}」，探針壞了`);
  const key = row.match(/(\d+)\.\s/)[1];
  T.capBegin();
  try {
    process.stdin.emit('keypress', key, { name: key });
    await pending;
  } finally {
    T.capEnd(null);
    process.stdin.removeAllListeners('keypress');
  }
}

/** 某一句 log 的下一句（去色碼） */
function lineAfter(log, head) {
  const rows = log.map(strip);
  const at = rows.findIndex((row) => row.startsWith(head));
  assert.ok(at >= 0, `log 裡沒有「${head}」`);
  return rows[at + 1];
}

/** 名字一樣、年份不同的一個狀態 */
async function yearState(year, over = {}) {
  const state = await makeState({ year, ...over });
  state.log = [];
  return state;
}

describe('重播的頁換版本', () => {
  /* 從 from 起找第一顆讓這一季真的演出的種子（chance 那一擲過了），演一次，記下抽完的下一個 rand() */
  async function fireOnce(state, from) {
    for (let seed = from; seed < from + 200; seed++) {
      state.peCooldown = 0;
      const logAt = state.log.length;
      seedRng(seed);
      let page;
      try {
        page = await render(() => publicEvent(state));
        if (state.peCooldown !== 2) continue;
        const next = rand();
        return { seed, page, next, said: state.log.slice(logAt).map(strip),
          title: state.timeline.at(-1).text,
          fields: { money: state.money, reg: state.reg, trust: state.trust, mood: state.mood, board: state.board } };
      } finally { unseedRng(); }
    }
    throw new Error('兩百顆種子都沒有演出，探針壞了');
  }

  async function fourTimes(seeds) {
    const state = await makeState({ mood: 96 });
    state.log = [];
    state.timeline = [];
    const steps = [];
    for (let k = 0; k < 4; k++) steps.push(await fireOnce(state, seeds ? seeds[k] : (k ? steps[k - 1].seed + 1 : 1)));
    return steps;
  }

  test('R1 輿論事件：連演四次，前三次標題各不相同、第四次縮成結算頁一行；效果與亂數跟拿掉 again 的同一顆種子相同', async () => {
    const event = PUBLIC_EVENTS.find((one) => one.band[0] <= 96 && one.band[1] >= 96 && one.again);
    assert.ok(event, '民意 96 沒有帶 again 的那一則，探針壞了');
    assert.equal(PUBLIC_EVENTS.filter((one) => one.band[0] <= 96 && one.band[1] >= 96).length, 1, '民意 96 不只一則');
    const shown = await fourTimes();
    const titles = shown.slice(0, 3).map((step) => step.title);
    assert.equal(titles[0], event.t, '第一次不是原本那一版');
    assert.equal(new Set(titles).size, 3, '前三次的標題有重複：' + titles.join(' / '));
    for (const [k, step] of shown.slice(0, 3).entries()) {
      assert.ok(step.page.includes('  ' + step.title), `第 ${k + 1} 次沒有畫頁`);
      assert.deepEqual(step.said, [], `第 ${k + 1} 次畫了頁又多印了一行`);
    }
    assert.deepEqual(shown[3].page, [], '第四次還畫了一頁');
    assert.equal(shown[3].said.length, 1, '第四次結算頁沒有多一行');
    assert.ok(shown[3].said[0].startsWith('▸ 公眾輿論 · ' + event.t + '：'),
      '第四次縮成的那一行該以「▸ 公眾輿論 · 標題：」開頭，實際是「' + shown[3].said[0] + '」');
    assert.equal(shown[3].title, event.t, '縮成一行那一次的時間線不是原本的標題');

    const keep = event.again;
    delete event.again;
    let bare;
    try { bare = await fourTimes(shown.map((step) => step.seed)); } finally { event.again = keep; }
    for (let k = 0; k < 4; k++) {
      assert.equal(bare[k].seed, shown[k].seed, `第 ${k + 1} 次演出的種子不同`);
      assert.deepEqual(shown[k].fields, bare[k].fields, `第 ${k + 1} 次的效果不同`);
      assert.equal(shown[k].next, bare[k].next, `第 ${k + 1} 次抽完的下一個 rand() 不同`);
    }
  });

  /* 只剩 key 這一個里程碑沒過、好結局一定成立的狀態，跑一次 checkMilestones */
  async function milestone(key, seen) {
    const m = MILESTONES.find((one) => one.key === key);
    const state = await makeState({ cap: m.at + 1, align: m.at + 1, debt: 0, risk: 0, money: 1e6 });
    for (const one of MILESTONES) state.milestones[one.key] = true;
    delete state.milestones[key];
    Object.assign(state.seen, seen);
    state.timeline = [];
    const rows = await render(() => checkMilestones(state));
    return { m, rows: rows.join('\n'), title: state.timeline.at(-1).text };
  }
  const block = (body) => body.flatMap((para) => wrap(para, U.screenW - 6).map((row) => '   ' + row)).join('\n');

  test('R2 里程碑：earth 讀 seen.tenDays、mars 讀 seen.ignition', async () => {
    for (const key of ['earth', 'mars']) {
      const again = MILESTONES.find((one) => one.key === key).good.again;
      assert.ok(again && Array.isArray(again.body) && again.body.length > 0, key + ' 的 again.body 不是非空陣列');
    }
    const flag = { earth: 'tenDays', mars: 'ignition' };
    for (const key of ['earth', 'mars']) {
      const after = await milestone(key, { [flag[key]]: true });
      const before = await milestone(key, {});
      const { good } = after.m;
      assert.equal(after.title, good.again.title, key + '：演過之後的時間線不是 again 的標題');
      assert.ok(after.rows.includes(block(good.again.body)), key + '：演過之後畫的不是 again 的內文');
      assert.equal(before.title, good.title, key + '：沒演過的時間線不是 good 的標題');
      assert.ok(before.rows.includes(block(good.body)), key + '：沒演過畫的不是 good 的內文');
      assert.ok(!before.rows.includes(block(good.again.body)), key + '：沒演過也畫了 again 的內文');
    }
  });

  test('R3 作證：連作證兩次，第二次那一句換過、結尾照舊；testified 與 hardAppeals 每次各加一', async () => {
    const appeal = ACTIONS.find((one) => one.id === 'appeal');
    const state = await makeState({ trust: 90, incidents: 0, coverups: 0, money: 1e6, worldLevel: 3 });
    state.align = state.cap;
    const said = [];
    for (let k = 1; k <= 2; k++) {
      assert.ok(credibility(state) > 45, '公信力沒有超過 45，探針壞了');
      const before = { testified: state.testified, hard: state.hardAppeals };
      state.log = [];
      await choose(() => appeal.run(state), '到國會作證');
      assert.equal(state.testified, before.testified + 1, `第 ${k} 次 testified 沒有加一`);
      assert.equal(state.hardAppeals, before.hard + 1, `第 ${k} 次 hardAppeals 沒有加一`);
      /* 第一次那一季多一行（憲章頁後來引的那一行），作證那一句往下移一行 */
      const rows = state.log.map(strip);
      const at = rows.findIndex((row) => row.startsWith('▸ 你作證了'));
      assert.ok(at >= 0, 'log 裡沒有「▸ 你作證了」');
      said.push(rows[at + (k === 1 ? 2 : 1)]);
    }
    assert.notEqual(said[1], said[0], '第二次作證印的還是第一次那一句');
    for (const line of said) assert.ok(line.endsWith('公眾信任上升。'), '作證那一句的結尾該照舊是「公眾信任上升。」，實際是「' + line + '」');
  });

  test('R4 按住發表會：連按三次，三句各不相同', async () => {
    const state = await makeState({ cap: 70, debt: 50, money: 1e6 });
    for (const rival of state.rivals) rival.cap = 10;
    const said = [];
    for (let k = 0; k < 3; k++) {
      Object.assign(state, { oracleCd: 0, debt: 50, log: [] });
      await choose(() => oracleEvent(state), '延後發表，先把對齊補上');
      said.push(lineAfter(state.log, '▸ 你按住了發表會'));
    }
    assert.equal(new Set(said).size, 3, '三次按住印的句子有重複：\n' + said.join('\n'));
  });

  test('R22 兩場作者訴訟：先演的那一則印稽核的正本，後演的那一則同一個位置印回指', async () => {
    const bad = [];
    const lawsuit = CHAINS.find((one) => one.id === 'lawsuit');
    const artists = MINOR_EXTRA2.find((one) => one.id === 'artist_suit');
    const rowsOf = (event, state) => bodyOf(event, state).map((row) => strip(String(row)));
    const back = [];
    for (const [first, second] of [[lawsuit, artists], [artists, lawsuit]]) {
      const where = first.id + ' 先、' + second.id + ' 後';
      /* 抽到那一則的那一刻記成演過（quarter-events.mjs 的 chainEvent、minorEvent），再畫它的內文 */
      const state = await makeState();
      state.seen[first.id] = true;
      const early = rowsOf(first, state);
      if (early.filter((row) => row === AUDIT_40PB.origin).length !== 1) bad.push(where + '：先演的那一則沒有印正本（自己一個元素）');
      state.seen[second.id] = true;
      const late = rowsOf(second, state);
      const fresh = rowsOf(second, await makeState({ seen: { [second.id]: true } }));
      const at = fresh.indexOf(AUDIT_40PB.origin);
      if (at < 0) { bad.push(second.id + '：另一則沒演過的局沒有印正本'); continue; }
      if (late.length !== fresh.length) { bad.push(where + '：後演的那一則元素數不同'); continue; }
      const differ = late.map((row, i) => (row === fresh[i] ? -1 : i)).filter((i) => i >= 0);
      if (JSON.stringify(differ) !== JSON.stringify([at])) {
        bad.push(where + '：換掉的不是正本那一個元素（第 ' + (at + 1) + ' 個）：'
          + (differ.length ? '換的是第 ' + differ.map((i) => i + 1).join('、') + ' 個' : '一個都沒換'));
      }
      if (late.some((row) => row.includes(AUDIT_40PB.origin)) || !late[at].trim()) bad.push(where + '：後演的那一則還印正本或是空的');
      back.push(late[at]);
    }
    if (back.length === 2 && back[0] === back[1]) bad.push('兩則的回指是同一句');
    assert.equal(bad.length, 0, report('兩場作者訴訟的正本與回指（哪一則先演、哪一樣不對）', bad));
  });
});

describe('字裡的前提照這一局的狀態寫', () => {
  test('R5 deepfake：開源過的兩種同一版、沒開源過的另一版，三種都沒有「去年」', async () => {
    const event = minor('deepfake_ceo');
    const garage = await makeState({ osPicks: [] });
    const hangzhou = await makeState({ origin: 'hangzhou', osPicks: [] });
    const opened = await makeState({ osPicks: ['partial', 'full'] });
    const [plain, hz, full] = [garage, hangzhou, opened].map((state) => bodyOf(event, state));
    assert.deepEqual(hz, full, '杭州開局與完整開源過的兩種不是同一版');
    assert.notDeepEqual(plain, full, '沒開源過的車庫跟開源過的是同一版');
    for (const body of [plain, hz, full]) assert.ok(!body.join('').includes('去年'), '那一則還寫「去年」：\n' + body.join('\n'));
  });

  test('R6 氣旋：內文的年份是前一年，走得到那一頁的每一年都沒有「二〇二六年十一月」', async () => {
    const tenDays = HISTORICS.find((one) => one.id === 'tenDays');
    const at2031 = tenDays.body(await yearState(2031)).join('\n');
    assert.ok(at2031.includes('二〇三〇年十一月，另一個氣旋在同一片海生成。'), '2031 年那一頁該寫前一年的十一月，實際是：\n' + at2031);
    for (let year = 2029; year <= 2045; year++) {
      assert.ok(!tenDays.body(await yearState(year)).join('').includes('二〇二六年十一月'), year + ' 年');
    }
  });

  test('R8 grid_curtail：這一季訓練印原句，其他行動不寫訓練跑到第幾', async () => {
    const event = minor('grid_curtail');
    const trained = bodyOf(event, await makeState({ lastAction: 'train' }));
    assert.ok(trained.includes('你的訓練跑到第 61%。中斷就要從第 40% 的檢查點重來。'),
      '這一季訓練過的局該印訓練跑到第幾那一句，實際是：\n' + trained.join('\n'));
    for (const act of ['compute', 'align', 'deploy', 'appeal', undefined]) {
      const body = bodyOf(event, await makeState({ lastAction: act }));
      assert.ok(!body.join('').includes('訓練跑到第'), act + '：' + body.join('\n'));
    }
  });

  test('R9 early_client：推過產品印推過的那一句（不寫人數），沒推過印另一版', async () => {
    const event = CHAINS.find((one) => one.id === 'early_client');
    const sold = bodyOf(event, await makeState({ acts: { deploy: 1 } }));
    const never = bodyOf(event, await makeState({ acts: { train: 3 } }));
    /* 推過產品那一句不寫人數，因為四個開局的起始人數不同；下一行逐字比推過的那一句（sold[0]），逐字檢查這一句是設計定的 */
    assert.equal(sold[0], '那份合約是公司還很小的時候簽的。', '推過產品那一句不是這一個斷言寫死的那一句，實際是「' + sold[0] + '」');
    assert.equal(never[0], '那份合約簽得很早，買的只是模型授權。', '沒推過產品那一句不是原本那一句，實際是「' + never[0] + '」');
    assert.notEqual(never[0], sold[0], '沒推過產品還是推過的那一句');
    assert.deepEqual(never.slice(1), sold.slice(1), '後面三句應該照舊');
  });

  test('R10 cov_l1：沒作證過不寫成玩家的原話；作證過逐字是原本那一格', async () => {
    const cell = RIVAL_EVENTS.find((one) => one.id === 'cov_l1');
    const never = await makeState({ testified: 0 });
    const page = titleOf(cell, never) + '\n' + bodyOf(cell, never).join('\n');
    for (const said of ['你在一場聽證會上的原話', '是你說的']) {
      assert.ok(!page.includes(said), '沒作證過的局，憲章頁寫了「' + said + '」：\n' + page);
    }
    const once = await makeState({ testified: 1 });
    assert.equal(titleOf(cell, once), '他們要刪的那一行，是你說的', '作證過的局，憲章頁的標題不是原本那一格');
    assert.deepEqual(bodyOf(cell, once), [
      'Signatory 的憲章對照稿寄到了：三十六處修改，一行整行畫紅。',
      '紅的那一行，註腳是你在一場聽證會上的原話：',
      '「每一次上線前，都要有一個不領我們薪水的人看過。」',
      '它在憲章裡放了十四個月。刪除理由寫著：上一季，我們沒有做到。',
      '附信是納森·佩斯寫的：刪之前，想先問說這句話的人。',
    ], '作證過的局，憲章頁的內文不是原本那一格');
  });

  test('R11 磐石：公開過 0 份事故報告不寫事故報告；公開過的逐字是原本那兩行', async () => {
    const noReport = patronStory(await makeState({ openReports: 0, hardAppeals: 1 })).map(strip);
    assert.ok(!noReport.join('').includes('事故報告'), '公開過 0 份事故報告的局，磐石的信還寫事故報告：\n' + noReport.join('\n'));
    const rows = patronStory(await makeState({ openReports: 1, hardAppeals: 0 })).map(strip);
    const at = rows.indexOf('   她的助理寄來的信只有兩段。第一段說，她讀了你們公開的每一份事故報告 ——');
    assert.ok(at >= 0, '公開過事故報告的局，磐石的信沒有原本那第一行：\n' + rows.join('\n'));
    assert.equal(rows[at + 1], '   包括那些你們大可以不公開的。第二段說，她想見你，四十分鐘就好。',
      '公開過事故報告的局，磐石的信第二行不是原本那一行，實際是「' + rows[at + 1] + '」');
  });

  test('R12 媒體那一則：沒出過事故不寫真實排名第二；出過的逐字是原本那四行', async () => {
    const event = minor('favorable_error');
    const clean = bodyOf(event, await makeState({ incidents: 0 }));
    assert.ok(!clean.join('').includes('真實排名是第二'), '沒出過事故的局，媒體那一則還寫真實排名第二：\n' + clean.join('\n'));
    const hit = bodyOf(event, await makeState({ incidents: 1 }));
    assert.deepEqual(hit.slice(0, 5), [
      '一家大媒體的頭版說你們的事故率是全業界最低的，附了一張圖。',
      '那張圖的分母用錯了 —— 他們把你們的「已揭露事故」拿去跟別人的「全部事故」比。',
      '',
      '真實排名是第二。差距不大，但那不是同一件事。',
      '公關團隊已經把那篇報導轉進了投資人簡報的第四頁。',
    ], '出過事故的局，媒體那一則的前五行不是原本那幾行');
    assert.ok(clean.includes(hit[4]), '公關團隊那一句應該照舊');
  });

  /* ── R16：自我改進那一行的句尾 ── */
  const STOP = '沒有人能停';
  const CYCLES = 8;
  /* 跑 CYCLES 個週期（能力壓在 cap），回傳每個週期那一行的句尾、每一季加完的能力、最後幾個欄位與下一顆亂數 */
  async function tails(cap, over) {
    const state = await makeState({ cap, takeoff: true, takeoffQ: 0, ...over });
    const got = [];
    const caps = [];
    seedRng(31337);
    try {
      for (let i = 0; i < CYCLES; i++) {
        state.cap = cap;
        state.news = [];
        takeoffTick(state);
        caps.push(state.cap);
        const line = state.news.map((one) => strip(one)).find((one) => one.includes('週期自我改進')) || '';
        got.push((line.match(/（[^（）]*）$/) || [''])[0]);
      }
      const rest = ['debt', 'align', 'reg', 'mood', 'takeoffHeat', 'takeoffQ'].map((key) => state[key]);
      return { got, nums: [caps, rest, rand()] };
    } finally {
      unseedRng();
    }
  }

  test('R16 自我改進那一行：簽了約、約還在的局，句尾只換掉寫沒有人能停的那一句', async () => {
    const signed = await tails(88, { united: true });
    const never = await tails(88, { united: false });
    const lapsed = await tails(88, { united: false, pactBroken: true });
    for (const [name, one] of [['簽了而且還在', signed], ['沒簽', never], ['失效', lapsed]]) {
      assert.ok(one.got.every((tail) => /^（[^（）]+）$/.test(tail)), name + '：句尾不是一對全形括號：' + one.got.join(' '));
      assert.equal(new Set(one.got).size, 4, name + '：' + CYCLES + ' 個週期不是四種句尾：' + one.got.join(' '));
    }
    assert.deepEqual(signed.got.filter((tail) => tail.includes(STOP)), [], '簽了約、約還在的局還讀到沒有人能停');
    assert.ok(never.got.some((tail) => tail.includes(STOP)), '沒簽的局沒有照舊輪那四句：' + never.got.join(' '));
    assert.deepEqual(lapsed.got, never.got, '公約失效的局沒有退回沒簽的那一池');
    signed.got.forEach((tail, i) => assert.ok(tail === never.got[i] || never.got[i].includes(STOP),
      '第 ' + (i + 1) + ' 個週期：簽了約的局換掉的不只那一句：' + tail + '／' + never.got[i]));
    assert.deepEqual(signed.nums, never.nums, '簽了約的局抽的亂數或數字跟沒簽的不一樣');
    assert.deepEqual(lapsed.nums, never.nums, '失效的局抽的亂數或數字跟沒簽的不一樣');
    assert.deepEqual((await tails(72, { united: true })).got, (await tails(72, { united: false })).got, '冷的那一側跟著公約換了池');
  });

  /* ── R17：第 41 條通報頁五家那一句 ── */
  /* 開頭後面那一段（逐字照舊） */
  const HALT_REST = {
    helion: '這件事只有他們自己知道；從不排第二的人，不會先喊停。',
    changming: '這件事不會離開他們的機房；時程表上，沒有停下來的那一天。',
    aurelian: '他們連失敗都會公開；只是這一件，連他們自己都看不到。',
    covenant: '他們覺得有問題會自己停；只是那時候，得先看出這是問題。',
    dawn: '這一份通報不會存在；那時候，他們的國防與情報用途不在任何申報與查核裡。',
  };
  /* 抉擇頁的每一段（去色碼、去縮排，空行隔開的幾行接回一段） */
  function paragraphs(state, rival) {
    const out = [];
    let now = '';
    for (const row of haltAskPage(state, rival).story().map((one) => strip(one).trim())) {
      if (row) now += row;
      else if (now) { out.push(now); now = ''; }
    }
    if (now) out.push(now);
    return out;
  }

  test('R17 第 41 條通報頁：五家那一句的開頭相同、不寫兩年前，後面那一段照舊', async () => {
    const state = await makeState({ turn: 30, pact: 60, united: true });
    const heads = [];
    for (const rival of [...state.rivals, state.dawn]) {
      const key = rival === state.dawn ? 'dawn' : rival.key;
      const para = paragraphs(state, rival).find((one) => one.endsWith(HALT_REST[key]));
      assert.ok(para, key + '：通報頁找不到那一句（開頭後面那一段要照舊）');
      const head = para.slice(0, para.length - HALT_REST[key].length);
      assert.ok(head && !head.includes('兩年前'), key + '：開頭是空的或還寫兩年前：' + para);
      heads.push(head);
    }
    assert.equal(heads.length, 5, '四家對手與曙光計畫該各畫一頁通報頁，實際量到 ' + heads.length + ' 頁');
    assert.equal(new Set(heads).size, 1, '五家的開頭不是同一個：' + heads.join('／'));
  });

  test('R18 事故「內部評分永遠比外部盲測高」那一則不寫四季', async () => {
    const state = await makeState({ turn: 30, pact: 60, united: true });
    const incident = Object.values(INCIDENTS).flat().find((one) => one && one.t === '內部評分永遠比外部盲測高 23 分');
    assert.ok(incident, '找不到內部評分那一則事故');
    const body = typeof incident.b === 'function' ? incident.b(state) : incident.b;
    assert.equal(body.length, 3, '內部評分那一則不是三句，實際 ' + body.length + ' 句');
    assert.ok(!body.join('').includes('四季'),
      '內部評分那一則還寫四季：' + (body.find((line) => line.includes('四季')) || body.join('')));
  });

  test('R19 推出產品的說明梯（推過一次之後）每一層兩行，三億只在 40～60 的那一層', async () => {
    const deploy = ACTIONS.find((one) => one.id === 'deploy');
    const sold = async (cap) => {
      const probe = await makeState({ cap });
      probe.acts = { ...(probe.acts || {}), deploy: 1 };
      return deploy.tag(probe);
    };
    const tiers = deploy.tag.ladders.general.tiers;
    const users = [];
    for (const at of tiers) {
      const rows = await sold(at);
      assert.equal(rows.length, 2, '說明梯 ' + at + ' 那一層不是兩行');
      if (rows.join('').includes('三億')) users.push(at);
    }
    assert.ok(!(await sold(20)).join('').includes('三億'), '說明梯 20 那一層還寫三億');
    assert.equal(users.length, 1, '三億那一句在 ' + users.length + ' 層：' + users.join('、'));
    assert.ok(users[0] >= 40 && users[0] <= 60, '三億那一句不在 40～60：' + users[0]);
  });

  /* ── R20：作證那一季與憲章頁引的那一行 ── */
  const ORIGINS = ['garage', 'defense', 'taipei', 'hangzhou'];
  /* 跑 run()（會走到一個 select 的那種），select 掛上監聽之後按 key，直到它返回；畫面收起來不印 */
  async function pressKey(run, key) {
    const prev = T.capBegin();
    let done = false;
    try {
      const going = run().then(() => { done = true; });
      for (let n = 0; n < 60 && !done; n++) {
        await new Promise((ok) => setImmediate(ok));
        if (!done) process.stdin.emit('keypress', key, { name: key });
      }
      await going;
    } finally {
      T.capEnd(prev);
      process.stdin.removeAllListeners('keypress');
    }
  }
  /* 那個開局按一次作證（公開呼籲選單第 2 項），回傳作證之前的公信力、跑完的 state 與這一季結算頁的每一行（去色碼） */
  const APPEAL = ACTIONS.find((one) => one.id === 'appeal');
  async function testify(origin, over = {}) {
    const state = await makeState({ origin, log: [], timeline: [], money: 5e9, appealCooldown: 0, ...over });
    const cred = credibility(state);
    seedRng(31);
    try { await pressKey(() => APPEAL.run(state), '2'); } finally { unseedRng(); }
    return { cred, state, log: state.log.map((line) => strip(line)) };
  }
  /* 憲章頁（Signatory 第一級格）作證過的局引的那一行：「…聽證會上的原話：」的下一個元素 */
  async function charterLine(origin) {
    const cell = RIVAL_EVENTS.find((one) => one.id === 'cov_l1');
    const body = bodyOf(cell, await makeState({ origin, testified: 1 })).map((row) => strip(String(row)));
    const at = body.findIndex((row) => row.includes('聽證會上的原話'));
    return at >= 0 ? body[at + 1] : null;
  }

  test('R20 第一次作證那一季的結算，逐字印出憲章頁後來引的那一行，四個開局各讀自己那一版', async () => {
    const bad = [];
    const shown = {};
    for (const origin of ORIGINS) {
      const quote = await charterLine(origin);
      if (!quote || !quote.startsWith('「')) { bad.push(origin + '：憲章頁找不到引的那一行'); continue; }
      for (const [high, over] of [[true, { trust: 90, incidents: 0 }], [false, { trust: 10, incidents: 4 }]]) {
        const where = origin + (high ? '（公信力高）' : '（公信力低）');
        const { cred, state, log } = await testify(origin, over);
        if ((cred > 45) !== high) { bad.push(where + '：探針的公信力是 ' + cred); continue; }
        const at = log.findIndex((line) => line.startsWith('▸ 你作證了'));
        if (at < 0) { bad.push(where + '：探針沒有作證'); continue; }
        const said = log[at + 1] || '';
        if (!said.startsWith('  ') || !said.includes(quote)) bad.push(where + '：「▸ 你作證了」下一行沒有憲章頁那一行：' + said);
        if (log[at + 2] !== '  ' + testifyLine(state, cred)) bad.push(where + '：那一行後面接的不是作證結算句：' + (log[at + 2] ?? '（沒有下一行）'));
        const text = said.trim();
        shown[origin] = shown[origin] || text;
        if (shown[origin] !== text) bad.push(where + '：公信力高低兩次印的不是同一句');
        for (const sw of [44, 96]) {
          const rows = logRows(said, sw - 5);
          if (rows.some((row) => displayWidth(strip(row)) > sw)) bad.push(where + '：' + sw + ' 欄超寬');
        }
        const again = await testify(origin, { ...over, testified: 1 });
        if (again.log.some((line) => line.includes(quote))) bad.push(where + '：第二次作證又印了那一行');
      }
    }
    /* 車庫與國防部讀同一句通用版；台北讀台北那一版、跟通用版不同；開源那一格讀自己那一版，沒有就讀通用版 */
    const own = (origin) => (ACTION_ORIGIN_WORDS[origin] || {}).testifyQuote;
    if (shown.defense !== shown.garage) bad.push('國防部那一句不是通用版');
    if (!own('taipei') || shown.taipei !== own('taipei') || shown.taipei === shown.garage) bad.push('台北那一句不是台北那一版：' + shown.taipei);
    if (shown.hangzhou !== (own('hangzhou') || shown.garage)) bad.push('開源那一格那一句：' + shown.hangzhou);
    if (own('garage') || own('defense')) bad.push('車庫或國防部有自己那一版');
    assert.equal(bad.length, 0, report('作證那一季的結算與憲章頁引的那一行（開局、公信力、哪一樣不對）', bad));
  });

  test('R21 播客那一則的第一句照呼籲過與擴建過分四種：沒做過的那一件不寫', async () => {
    const bad = [];
    const podcast = MINOR.find((one) => one.id === 'rival_podcast');
    const firsts = [];
    /* [呼籲過, 擴建過] 四種；回聲讀的 live_slur 沒演過、選第 1 項、選第 3 項各畫一次 */
    for (const [appealed, built] of [[false, false], [true, false], [false, true], [true, true]]) {
      const where = '播客（' + (appealed ? '呼籲過' : '沒呼籲過') + '、' + (built ? '擴建過' : '沒擴建過') + '）';
      let first = null;
      for (const chose of [{}, { live_slur: 0 }, { live_slur: 2 }]) {
        const state = await makeState({ hardAppeals: appealed ? 2 : 0, acts: built ? { compute: 1 } : {}, chose });
        const body = bodyOf(podcast, state).map((row) => strip(String(row)));
        const text = body.join('');
        if (first === null) first = body[0];
        if (body[0] !== first) bad.push(where + '：第一句跟著回聲換了');
        if (!built && text.includes('擴到三倍')) bad.push(where + '：沒擴建過還有「擴到三倍」：' + body[0]);
        if (!appealed && text.includes('呼籲')) bad.push(where + '：沒呼籲過還有「呼籲」：' + body[0]);
      }
      if (appealed && built && first !== '他說：有些人一邊呼籲踩煞車，一邊把叢集擴到三倍。') bad.push(where + '：不是原句：' + first);
      firsts.push(first);
    }
    if (new Set(firsts).size !== 4) bad.push('播客四種狀態印的不是四句：' + firsts.join('／'));
    assert.equal(bad.length, 0, report('播客那一則的第一句（呼籲過與擴建過的哪一種、哪一樣不對）', bad));
  });

  test('R23 疫苗那封信：只有回信那一項在回報頁多記一件善行，記在那一季', async () => {
    const bad = [];
    const VACCINE = HISTORICS.find((one) => one.id === 'thirtyDays');
    for (const revealed of [true, false]) {
      for (const i of [0, 1]) {
        const where = '疫苗那封信第 ' + (i + 1) + ' 項（' + (revealed ? '揭露之後' : '揭露之前') + '）';
        const state = await makeState({ cap: 50, money: 1e6, trust: 50, mood: 50, board: 50, reg: 60, talent: 50, align: 40,
          turn: 20, riskSeen: revealed });
        const deeds = state.goodDeeds.length;
        seedRng(41);
        try { decideApply(state, VACCINE, null, '金框', i); } finally { unseedRng(); }
        const added = state.goodDeeds.slice(deeds);
        if (added.length !== i) bad.push(where + '：回報頁列的善行多了 ' + added.length + ' 筆');
        if (i === 1 && added.length === 1) {
          const [one] = added;
          if (typeof one.deed !== 'string' || !one.deed.trim() || one.y !== state.year || one.q !== state.q) bad.push(where + '：那一筆不是這一季的一件事');
        }
      }
    }
    assert.equal(bad.length, 0, report('疫苗那封信兩項記的善行（哪一項、哪一樣不對）', bad));
  });
});

describe('退休的字', () => {
  /* D1～D28 的改前，加上整句被取代、沒有留在任何分支裡的十三句原字 */
  const RETIRED = [
    '第一次後渠道接觸。對方派來的人沒有頭銜。',
    '備忘錄收回去了，人留下來了。現在有人指名要他。',
    '名單的最後一個名字是那個實習生。他現在是正職，編號很後面。',
    '獵頭連他都查到了，這代表那份名單不是從人力銀行拉出來的。',
    '他的名字還在致謝名單上。名單掛在一樓，那一層不用申請。',
    '他簽過的那份保密協議，比這道閘門早了三年。',
    '清單的第一行是兩位數學家六年前的論文。',
    '這份證明走的路，是兩位數學家開出來的：起點是他們六年前的一篇論文。',
    '她把你們兩年前寄給業界的那份案例印出來，放在提案的第一頁。',
    '採購官帶了一份兩年前的剪報：你們為了一個父親，調了一整座城市的影像。',
    '「兩年前我們把校準拒答關掉了。從那之後它沒有再說過一次我不確定。',
    '它拒絕的措辭，跟兩年前那句我不確定是同一個格式。',
    '這個指標能做到的，其實就是你們兩年前關掉的那件事 ——',
    '你們兩年前就讓它會說我不確定了。這是另一件事：',
    '兩年前那個父親的信也是這樣進來的。那一封你親自看了。',
    '兩年前那份「它在被觀察的時候比較慢」的報告，還掛在待觀察清單上。',
    '議程的第一頁印了一句話，出處寫著你們三年前的聲明：',
    '兩年前也有人寫過信來要一件不會賺錢的事。那一次是一個父親，一封信，',
    '兩年前也有人寫過信來要一件不會賺錢的事。那一次你回信說明了為什麼不行，',
    '你下令刪掉，並且保留刪除紀錄。',
    '《生物武器公約》1975 年就生效了，四十多年來沒有任何查核機制 ——',
    '繞行恆星的聚光陣列一片一片合攏，把母星的能源預算提高了四個數量級。',
    '圖靈獎 + 諾貝爾物理獎',
    '圖靈獎 · 大規模訓練理論',
    '圖靈獎 · 這個領域的奠基者之一',
    '「圖靈獎＋諾貝爾物理獎」那一位在 L9 要 $96B，是一次完整訓練（$17B）',
    '費爾茲獎 2026 · 最佳化理論',
    '他那一年的同梯有十四個。今年那個數字是零。',
    '癌症療法與核融合的新聞，蓋過了所有關於風險的討論。',
    '可解釋性團隊找到了一個「說謊時會亮起來」的神經元群。',
    '製作它的工具，是你們去年開源的那一套。',
    '模型設計的蛋白質結合劑進入三期試驗，胰臟癌五年存活率從 13% 跳到 71%。',
    '你不認識照片裡的任何一個人。',
    '你從來沒有公開講過這些事的任何一件。',
    '第三代模型可以獨立複現整篇論文的實驗：讀文獻、寫程式、跑實驗、修正假設。',
    '這一次唯一不同的地方是：這一次的東西不需要鈾礦，只需要電。',
    'RLHF 的原始論文。遊戲裡「對齊」這條 bar 背後真正在做的事，就是這一篇長出來的東西。',
    '政府沒有付你們錢。這個專案是免費的。那是你堅持的。',
    '把憲章的修訂紀錄整份公開；畫紅的那一行，註腳照樣寫著你在聽證會上的原話。',
    '二〇二六年十一月，另一個氣旋在同一片海生成。',
    '他問起聽證會上你說的那一句：你們自己做到了幾次。',
  ];

  test('R13 退休的字在 src/ 每一個 .mjs 的原文裡都是 0 處', () => {
    assert.equal(RETIRED.length, 41, '退休的字該是 D1～D28 的改前與整句被取代的十三句，一共 41 句，表上是 ' + RETIRED.length + ' 句');
    const left = [];
    for (const file of srcFiles()) {
      const text = fs.readFileSync(path.join(SRC_DIR, file), 'utf8');
      for (const said of RETIRED) if (text.includes(said)) left.push(file + '：' + said);
    }
    assert.equal(left.length, 0, report('退休的字還在 src/ 裡（檔：那一句）', left));
  });
});

describe('獎項只掛遊戲年', () => {
  const at = (year) => ({ year });

  test('R7 honorOf 不印年份還沒到的那一段獎名，年份到了就印', () => {
    const okonkwo = member('okonkwo');
    const arakawa = member('arakawa');
    const said = (year, one) => year + ' 年 ' + one.id + ' 的頭銜不對（還沒到的獎那一段不印），實際是「' + honorOf(at(year), one) + '」';
    assert.equal(honorOf(at(2028), okonkwo), '可解釋性', said(2028, okonkwo));
    assert.equal(honorOf(at(2031), okonkwo), '圖靈獎 2031 · 可解釋性', said(2031, okonkwo));
    assert.equal(honorOf(at(2028), arakawa), '統計物理與學習', said(2028, arakawa));
    assert.equal(honorOf(at(2030), arakawa), '圖靈獎 2029 · 統計物理與學習', said(2030, arakawa));
    assert.equal(honorOf(at(2033), arakawa), '圖靈獎 2029 · 諾貝爾物理獎 2033 · 統計物理與學習', said(2033, arakawa));
  });

  test('R7 真人的頭銜照印，不看年份', () => {
    for (const legend of REAL_LEGENDS) {
      for (const year of [2026, 2040]) {
        assert.equal(honorOf(at(year), legend.m), legend.m.honor, year + ' 年真人 ' + legend.m.id + ' 的頭銜該照印、不看年份');
      }
    }
  });

  test('R7 2028 年的名冊、招募選單與主動來信，都不印還沒到的獎', async () => {
    const FUTURE = ['圖靈獎 2031', '圖靈獎 2029', '圖靈獎 2032'];
    const team = await yearState(2028, { stage: 4 });
    team.staff = ['okonkwo', 'arakawa', 'xie'].map((id) => ({ ...member(id) }));
    const shown = { 名冊頁: (await render(() => rosterScreen(team))).join('\n') };
    const hiring = await yearState(2028, { stage: 4, trust: 95, align: 60, incidents: 0, money: 1e6 });
    hiring.staff = ROSTER.filter((one) => one.tier === 3).map((one) => ({ ...one }));
    const page = hirePage(hiring);
    const ids = page.items.map((item) => item.value);
    for (const id of ['arakawa', 'xie', 'okonkwo']) assert.ok(ids.includes(id), id + ' 不在招募選單上，探針壞了');
    shown.招募選單 = page.items.map((item, i) => T.menuLines(page, page.items, i).map(strip).join('\n')).join('\n');
    shown.主動來信 = ['okonkwo', 'arakawa', 'xie'].map((id) => {
      const offer = recruitPage(hiring, member(id));
      return T.menuLines(offer, offer.items, 0).map(strip).join('\n');
    }).join('\n');
    for (const [where, text] of Object.entries(shown)) {
      for (const said of FUTURE) assert.ok(!text.includes(said), where + ' 印了「' + said + '」');
    }
    assert.ok(shown.名冊頁.includes('統計物理與學習') && shown.主動來信.includes('可解釋性'), '頭銜的領域那一段不見了');
  });

  test('R7 預覽那一局的招募名單，不印還沒到的獎', async () => {
    const { stdout } = await promisify(execFile)(process.execPath,
      [fileURLToPath(new URL('agi-race.mjs', ROOT)), '--preview'],
      { env: { ...process.env, COLS: '100', ROWS: '44' }, maxBuffer: 1 << 25, timeout: 60000 });
    const lines = strip(stdout).split('\n');
    const year = +lines.find((line) => / 年 Q\d/.test(line)).match(/(\d{4}) 年 Q\d/)[1];
    const from = lines.findIndex((line) => line.includes('招募名單'));
    assert.ok(from >= 0, '--preview 沒有招募名單那一段');
    const menu = lines.slice(from, lines.findIndex((line, i) => i > from && line.startsWith('═')));
    const awards = menu.join('\n').match(/(?:圖靈獎|費爾茲獎|諾貝爾\S*獎) \d{4}/g) || [];
    const early = awards.filter((award) => +award.slice(-4) > year);
    assert.equal(early.length, 0, report('預覽那一局是 ' + year + ' 年，招募名單印了還沒到的獎', early));
  });

  test('R14 虛構人物頭銜裡帶獎名的每一段，都以 2026 以上的四位數年份結尾；真人不在此限', () => {
    const real = new Set(REAL_LEGENDS.map((legend) => legend.m.id));
    const people = [...ROSTER, ...LEGENDS.map((legend) => legend.m).filter((one) => !real.has(one.id)), REID];
    const bad = [];
    for (const one of people) {
      for (const part of one.honor.split(' · ')) {
        if (!/圖靈獎|諾貝爾|費爾茲獎/.test(part)) continue;
        const year = part.match(/ (\d{4})$/);
        if (!year || +year[1] < 2026) bad.push(one.name + '：' + part);
      }
    }
    assert.equal(bad.length, 0, report('虛構人物頭銜裡帶獎名、卻沒以 2026 以上的年份結尾的（誰：那一段）', bad));
  });

  test('R15 結局頁的銘牌：瑞德的頭銜不帶獎名與年份，2028、2033 結束的局都印完整頭銜', () => {
    const plate = (year) => {
      const state = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
      Object.assign(state, { cap: 0, align: 0, compute: 0, talent: 0, mood: 0, trust: 0, reg: 0, accord: 0,
        turn: 0, stage: 0, goodMilestones: 0, staff: [], debt: 100, year });
      for (const legend of LEGENDS) if (legend.id !== 'voloshin') state.legendReady[legend.id] = true;
      const rows = missedLines(state).map(strip);
      const row = rows.find((line) => line.includes(REID.name));
      assert.ok(row, year + ' 年：結局頁沒有念到瑞德，探針壞了');
      return row;
    };
    assert.ok(!/圖靈獎|諾貝爾|費爾茲獎|\d{4}/.test(REID.honor), '瑞德的頭銜還帶獎名或年份：' + REID.honor);
    for (const year of [2028, 2033]) assert.ok(plate(year).includes(REID.honor), year + ' 年：' + plate(year));
  });
});
