import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState, report } from '../helpers.mjs';

/*
 * 離職：選單上看過警告才會有人走，看不到的數不趕人，新人四季內不走，帶對齊的人去最在乎安全的那一家；兩則跟離職、
 * 長脈絡有關的事件照真的發生過的事才進池。警告分檔只有一支（dashboard.mjs 的 strainTier）：儀表板團隊那一行、
 * 名冊頁的評語與擲不擲讀同一支，玩家在選單上看到的警告就是這一季會不會有人走。
 *
 *   DF1  就緒度上畫面之前不算：readinessShown 為假（L0）時 strainParts 的就緒度那一項是 0、為真時照舊
 *        （低於 52% 2.2、低於 66% 1.0）；L0 只有就緒度不好的局 checkDefection 一顆亂數都不抽、沒有人走，
 *        同一個名冊在 L1 照擲（一位一顆，有人走再多抽離職頁那一顆）
 *   DF2  新人保護期：招募（hireMenu）、主動來信（recruitOffer）、Dean 在的時候找上門（tickEconomy 的虹吸）
 *        推進名冊那一筆記 hiredAt 是那一季；招進來的那一季與後三季不擲、第五季起照擲，沒有 hiredAt 的照擲。
 *        紅的第一行印出是哪一步：哪一個入口沒記下那一季、招進來第幾季該跳過卻擲了、第幾季該擲卻沒擲
 *   DF3  去向：走的人道德敏感度 3 以上或帶 align 的去 care 最高的那一家，其餘去 cap 最高的（名冊上道德敏感度 3 的都帶
 *        align，探針另放一位道德敏感度 3、拿掉 align 的複本）
 *   DF4  兩則事件照真的發生過的事進池：the_one_you_let_go 的 cond 只在有研究員走過的局成立（只有顧問結束合作的局
 *        不成立）；lost_middle 的 when 在 Sokolov 來過（state.legendMet 記過）的局不成立
 *   DF5  選單那一刻記下壓力：gameLoop 停在行動選單上時 state.strainMenu 等於那一刻的 strainOf（到選單之前先放一個
 *        舊的值 4.2，記下的不是沿用的那一個），那一幀團隊那一行的警告照它分檔（1.37 沒有、2.11 有）
 *   DF6  兩個時點都有警告才擲：checkDefection 要選單那一刻與現在都有警告才擲：選單那一刻 1.37、這一季被推到 2.11
 *        的局一顆亂數都不抽、沒有人走（還沒到過選單、只看現在壓力的同一局每一位擲一顆）；選單那一刻 2.11、做完事
 *        還是 2.11 的局每一位擲一顆、六十個種子裡有人走；選單那一刻 2.11、這一季做完事降回 1 的局一顆都不抽、沒有人走；
 *        機率讀季尾那一刻的壓力：選單那一刻 4.2、季尾 2.11 的局，六十個種子誰走、抽幾顆都跟選單那一刻 2.11 的局一樣
 *        （季尾也是 4.2 的局有種子走的人不一樣）
 *   DF7  同一支分檔：壓力 0～4.2 的八個探針，儀表板團隊那一行與名冊頁「團隊道德壓力」那一行印同一檔（< 1.6 沒有
 *        警告／穩定，< 3 有人在私下討論，以上隨時會有人遞辭呈），分檔就是 dashboard.mjs 的 strainTier
 *
 * 這一檔不能 enableAuto()：行動選單、招募與主動來信要停在選單上、從外面按鍵（照 info-screens.test.mjs 的 drive）。
 */

fixTerm(100, 44);
const U = await import('../../src/core/util.mjs');
const { rand, seedRng, strip, unseedRng } = U;
U.syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { readiness, readinessShown, strainOf, strainParts } = await import('../../src/derive.mjs');
const { header, strainTier } = await import('../../src/dashboard.mjs');
const { ROSTER, TAIPEI_ROSTER, checkDefection, hireMenu, hirePage, recruitOffer, rosterScreen } = await import('../../src/roster.mjs');
const { REAL_LEGENDS } = await import('../../src/legends/real-people.mjs');
const { tickEconomy } = await import('../../src/economy.mjs');
const { gameLoop } = await import('../../src/loop.mjs');
const { SECRETS } = await import('../../src/storylines/secret.mjs');
const { MINOR } = await import('../../src/events/event-pack-1.mjs');
const { inPool } = await import('../../src/quarter-events.mjs');

T.setNoPause(true);

const tick = () => new Promise((done) => setImmediate(done));
const listening = () => process.stdin.listenerCount('keypress') > 0;
const press = (key) => process.stdin.emit('keypress', key, { name: key });

/* 九項以內的選單上，標籤含 label 的那一項的數字鍵；沒有就是 null（從一幀的最後面找：正在等鍵的選單一定在最後） */
function numberOf(frame, label) {
  const row = frame.map(strip).reverse().find((line) => /^\s*(❯\s*)?\d+\.\s/.test(line) && line.includes(label));
  return row ? row.match(/(\d+)\.\s/)[1] : null;
}

/*
 * 跑 fn；每一次它停在 select() 上，按 next：next 是一個鍵就每一次都按它，是函式就把畫出來的那一幀交給它決定按什麼鍵，
 * 回傳 null 就停。回傳收到的幀數、fn 有沒有返回、返回值與丟出的例外（照 info-screens.test.mjs）。
 */
async function drive(fn, next) {
  let frames = 0;
  let done = false;
  let value;
  let error;
  T.capBegin();
  const run = Promise.resolve().then(fn).then((got) => { value = got; }, (err) => { error = err; })
    .finally(() => { done = true; });
  try {
    for (let turn = 0; turn < 800 && !done; turn++) {
      await tick();
      if (done || !listening()) continue;
      const frame = T.capEnd(null);
      T.capBegin();
      frames++;
      const key = typeof next === 'function' ? next(frame) : next;
      if (key === null) break;
      press(key);
      /* 這一鍵把選單按掉了：select() 按掉之前會再畫一次自己，那一次不是下一幀 */
      if (!listening()) {
        T.capEnd(null);
        T.capBegin();
      }
    }
  } finally {
    T.capEnd(null);
    process.stdin.removeAllListeners('keypress');
  }
  if (done) await run;
  assert.equal(error, undefined, String(error && error.stack));
  return { frames, done, value };
}

/* 畫一次 fn（不停在選單上的畫面），回傳去色碼的每一行 */
async function render(fn) {
  T.capBegin();
  let lines = [];
  try { await fn(); } finally { lines = T.capEnd(null); }
  return lines.map(strip);
}

/* 一次 checkDefection（畫面收掉）之後的下一顆亂數 */
async function defect(state, seed) {
  seedRng(seed);
  T.capBegin();
  let next;
  try {
    await checkDefection(state);
  } finally {
    T.capEnd(null);
    next = rand();
    unseedRng();
  }
  return next;
}

/* 同一個種子往下抽 n 顆之後的那一顆 */
function after(seed, n) {
  seedRng(seed);
  try {
    for (let i = 0; i < n; i++) rand();
    return rand();
  } finally {
    unseedRng();
  }
}

/* 一次 checkDefection 抽了幾顆亂數：defect() 回的那一顆等於同一個種子往下抽 n 顆之後的那一顆，就是 n；
   0～8 顆都對不上回 null */
function drawn(seed, next) {
  for (let n = 0; n <= 8; n++) if (after(seed, n) === next) return n;
  return null;
}

/* 名冊上的人（複本）；顧問是真人那一筆（帶 advisor） */
const copy = (member) => ({ ...member });
const advisor = () => copy(REAL_LEGENDS.find((entry) => entry.id === 'jdean').m);
/* 台北那三位：沒有 loyal、沒有 hiredAt，壓力到了每一位都擲一顆 */
const crew = () => TAIPEI_ROSTER.map(copy);
/* 走了誰（id 用頓號接） */
const ids = (state) => state.lostStaff.map((member) => member.id).join('、');
/* 就緒度那一項改之前的算法 */
const oldReadiness = (state) => (readiness(state) < 0.52 ? 2.2 : readiness(state) < 0.66 ? 1.0 : 0);
/* 其餘四項都是 0 的局 */
const QUIET = { sins: 0, coverups: 0, heat: 0, risk: 0 };
/* 爭議決策（sins）就是團隊道德壓力的局：其餘四項是 0 */
async function team(sins) {
  const state = await makeState({ ...QUIET, sins });
  state.staff = crew();
  state.lostStaff = [];
  return state;
}
/* 走之前的對手裡 care 最高與 cap 最高的那一家 */
async function tops() {
  const probe = await makeState({ sins: 10 });
  const alive = probe.rivals.filter((rival) => rival.alive);
  return {
    careTop: alive.reduce((a, b) => (b.care > a.care ? b : a)).name,
    capTop: alive.reduce((a, b) => (b.cap > a.cap ? b : a)).name,
  };
}

/* 跑 gameLoop 到行動選單：記下那一幀（去色碼）與那一刻的 strainMenu、strainOf，然後按 q、離開遊戲 */
async function atMenu(state) {
  let seen = null;
  let step = 0;
  const got = await drive(() => gameLoop(state), (frame) => {
    step++;
    if (step === 1) {
      seen = { frame: frame.map(strip), menu: state.strainMenu, live: strainOf(state) };
      return 'q';
    }
    return step === 2 ? numberOf(frame, '離開遊戲') : null;
  });
  assert.ok(got.done, 'gameLoop 按了離開遊戲沒有返回');
  assert.deepEqual(got.value, ['__QUIT__'], 'gameLoop 按了離開遊戲，回傳的不是 __QUIT__');
  assert.ok(seen.frame.some((line) => line.includes('這一季，你要做什麼？')), '第一幀不是行動選單');
  return seen;
}

/* 儀表板團隊那一行的警告與名冊頁的評語，照第幾檔（0 是 1.6 以下、1 是 3 以下、2 是以上） */
const WARN = ['', '⚠ 有人在私下討論離職', '⚠ 隨時會有人遞辭呈'];
const WORD = ['穩定', '有人在私下討論', '隨時會有人遞辭呈'];
const tierOf = (strain) => (strain < 1.6 ? 0 : strain < 3 ? 1 : 2);
const teamLine = (lines) => lines.find((line) => line.startsWith('  團隊 '));
/* 團隊那一行印的是不是第 want 檔：第 0 檔沒有 ⚠，其餘恰好是那一檔的警告 */
const warnIs = (row, want) => (want ? WARN.every((one, i) => !i || row.includes(one) === (i === want)) : !row.includes('⚠'));

describe('離職：看不到的數不趕人，新人四季內不走，帶對齊的人去最在乎安全的那一家', () => {
  test('DF1 就緒度上畫面之前不算進離職的壓力；L0 只有就緒度不好的局不擲骰', async () => {
    const shown = new Set();
    for (const cap of [0, 3, 6, 9, 9.9, 10, 14, 25, 40, 70]) {
      for (const ratio of [0.3, 0.6, 0.9]) {
        const state = await makeState({ cap, align: cap * ratio, ...QUIET });
        shown.add(readinessShown(state));
        const want = readinessShown(state) ? oldReadiness(state) : 0;
        assert.equal(strainParts(state).readiness, want, '能力 ' + cap + '、就緒度 ' + ratio + ' 的局：離職壓力裡就緒度那一項不對');
      }
    }
    assert.deepEqual([...shown].sort(), [false, true], '前提：探針要涵蓋上畫面之前與之後');

    const l0 = () => makeState({ cap: 8, align: 2, ...QUIET });
    const l1 = () => makeState({ cap: 12, align: 3, ...QUIET });
    const probe = await l0();
    assert.equal(readinessShown(probe), false, '前提：能力 8 的就緒度還沒上畫面');
    assert.ok(oldReadiness(probe) >= 1.6, '前提：照改之前的算法，這一局光就緒度就到離職的門檻');
    assert.equal(strainOf(probe), 0, 'L0 只有就緒度不好的局，團隊道德壓力不是 0');
    let rolled = false;
    for (let seed = 1; seed <= 60; seed++) {
      const quiet = await l0();
      quiet.staff = crew();
      quiet.lostStaff = [];
      const next = await defect(quiet, seed);
      assert.equal(next, after(seed, 0), 'L0 種子 ' + seed + '：抽了亂數');
      assert.equal(quiet.lostStaff.length, 0, 'L0 種子 ' + seed + '：有人走了：' + ids(quiet));
      const loud = await l1();
      loud.staff = crew();
      loud.lostStaff = [];
      const n = await defect(loud, seed);
      assert.equal(n, after(seed, crew().length + (loud.lostStaff.length ? 1 : 0)), 'L1 種子 ' + seed + '：不是一位一顆');
      if (loud.lostStaff.length) rolled = true;
    }
    assert.ok(rolled, 'L1 六十個種子都沒有人走：探針到不了離職');
  });

  test('DF2 新人四季內不走：三個入口記下招進來的那一季，那一季與後三季不擲、第五季起照擲', async () => {
    /*
     * 分兩步核，紅的第一行印出是哪一步：先核三個入口記下的季（沒記下的印出是哪一個入口），
     * 再直接放好 hiredAt 核保護期（該跳過卻擲了、該擲卻沒擲，印招進來第幾季）
     */
    const seen = (staff) => staff.map((member) => member.id + ' 的 hiredAt 是 ' + member.hiredAt).join('、')
      || '名冊是空的';
    /* 三個入口記 hiredAt：招募、主動來信（台北證明之前的名單）、Dean 在的時候找上門 */
    const taipei = () => makeState({ origin: 'taipei', turn: 10, stage: 4, trust: 90, money: 1e9 });
    const hired = await taipei();
    const key = String(hirePage(hired).items.findIndex((item) => item.value === 'taipei_2') + 1);
    assert.equal((await drive(() => hireMenu(hired), key)).frames, 1,
      '前提沒成立：招募沒有停在選單上，量不到招募記下的季');
    assert.deepEqual(hired.staff.map((member) => [member.id, member.hiredAt]), [['taipei_2', 10]],
      '入口沒記下招進來的那一季：招募（hireMenu）推進名冊的那一筆 hiredAt 該是 10，名冊上是 ' + seen(hired.staff));

    let offered = null;
    for (let seed = 1; seed <= 120 && !offered; seed++) {
      const state = await taipei();
      seedRng(seed);
      try { if ((await drive(() => recruitOffer(state), '1')).frames) offered = state; } finally { unseedRng(); }
    }
    assert.ok(offered, '前提沒成立：一百二十個種子都沒有人主動來信，量不到主動來信記下的季');
    assert.deepEqual(offered.staff.map((member) => member.hiredAt), [10],
      '入口沒記下招進來的那一季：主動來信（recruitOffer）收下的那一筆 hiredAt 該是 10，名冊上是 '
      + seen(offered.staff));

    let siphoned = null;
    for (let seed = 1; seed <= 400 && !siphoned; seed++) {
      const state = await makeState({ deanSiphon: true, cap: 60, turn: 23 });
      state.staff = [advisor()];
      state.news = [];
      state.log = [];
      seedRng(seed);
      try { tickEconomy(state); } finally { unseedRng(); }
      if (state.staff.length > 1) siphoned = state;
    }
    assert.ok(siphoned, '前提沒成立：四百個種子都沒有人因為 Dean 找上門，量不到找上門記下的季');
    assert.deepEqual(siphoned.staff.map((member) => member.hiredAt), [undefined, 23],
      '入口沒記下招進來的那一季：Dean 在的時候找上門（economy.mjs 的 runSiphon）那一筆 hiredAt 該是 23'
      + '（顧問那一筆沒有 hiredAt），名冊上是 ' + seen(siphoned.staff));

    /*
     * 保護期：招進來第 k 季（那一季是 0）；團隊道德壓力夠高，沒受保護的每一位都擲一顆。
     * hiredAt 在這裡直接放，不經三個入口。擲沒擲從外面看不到，看抽了幾顆亂數：擲一次骰子抽一顆，
     * 有人走離職頁再抽一顆（辭職台詞）；同一個種子跑完 checkDefection 再抽的那一顆，等於那個種子
     * 往下抽 n 顆之後的那一顆，就是抽了 n 顆（defect、after、drawn）
     */
    const rollMsg = (k, seed, rolls, gone, got) => {
      const who = k === null ? '沒有 hiredAt 的人（這一季 20）'
        : '招進來第 ' + k + ' 季的人（hiredAt 直接放 ' + (20 - k) + '、這一季 20）';
      /* 擲了幾顆骰子：抽的顆數扣掉有人走時離職頁那一顆；扣成負的或對不上，就只寫抽了幾顆亂數 */
      const rolled = got === null ? -1 : got - gone;
      const count = rolled < 0
        ? '種子 ' + seed + ' 抽了 ' + (got === null ? '不是 0～8 顆' : got + ' 顆') + '亂數'
          + (gone ? '、有人走了' : '')
        : '種子 ' + seed + ' 擲了 ' + rolled + ' 顆骰子' + (gone ? '、有人走了（離職頁另抽 1 顆亂數）' : '');
      const tail = who + '，' + count + '，該擲 ' + rolls + ' 顆';
      if (!rolls && (gone || rolled > 0)) return '保護期內該跳過的季擲了離職的骰子：' + tail;
      if (rolls && !gone && rolled === 0) return '保護期過了該擲的季沒擲離職的骰子：' + tail;
      return '抽亂數的次數不對：' + tail;
    };
    for (const k of [0, 1, 2, 3, 4, 5, null]) {
      let left = 0;
      for (let seed = 1; seed <= 40; seed++) {
        const state = await makeState({ turn: 20, sins: 10 });
        const member = copy(TAIPEI_ROSTER.find((one) => one.id === 'taipei_2'));
        if (k !== null) member.hiredAt = 20 - k;
        state.staff = [member];
        state.lostStaff = [];
        const rolls = k !== null && k < 4 ? 0 : 1;
        const next = await defect(state, seed);
        const gone = state.lostStaff.length ? 1 : 0;
        assert.equal(next, after(seed, rolls + gone), rollMsg(k, seed, rolls, gone, drawn(seed, next)));
        left += state.lostStaff.length;
      }
      const where = k === null ? '沒有 hiredAt 的人' : '招進來第 ' + k + ' 季的人';
      if (k !== null && k < 4) assert.equal(left, 0, '保護期內該跳過的季有人走了：' + where);
      else assert.ok(left > 0, '前提沒成立：' + where + '照擲了，壓力 10 的局四十個種子卻都沒有人走，'
        + '量不到過了保護期會走');
    }
  });

  test('DF3 走的人道德敏感度 3 以上或帶 align 的去 care 最高的那一家，其餘去 cap 最高的', async () => {
    /* 去向：照走之前的對手算 care 最高與 cap 最高的那一家 */
    const { careTop, capTop } = await tops();
    assert.notEqual(careTop, capTop, '前提：care 最高與 cap 最高的不是同一家');
    const roster = ROSTER.concat(TAIPEI_ROSTER).filter((member) => !member.advisor && member.ethic >= 1 && !member.loyal);
    /* 名冊上道德敏感度 3 的都帶 align：另放一位道德敏感度 3、拿掉 align 的複本，「3 以上」那一半才分得出來 */
    const three = roster.find((member) => member.ethic === 3 && member.align);
    assert.ok(three, '前提：名冊上要有一位道德敏感度 3、帶 align 的人（拿他做不帶 align 的複本）');
    const bare = { ...three, id: three.id + '（拿掉 align 的複本）' };
    delete bare.align;
    const people = [...roster, bare];
    const kinds = new Set();
    for (const one of people) {
      const want = one.ethic >= 3 || one.align ? careTop : capTop;
      kinds.add((one.ethic >= 3 ? (one.align ? 'ethic+align' : 'ethic') : one.align ? 'align' : 'none') + ' ' + want);
      let gone = null;
      for (let seed = 1; seed <= 200 && !gone; seed++) {
        const state = await makeState({ sins: 10 });
        state.staff = [copy(one)];
        state.lostStaff = [];
        await defect(state, seed);
        gone = state.lostStaff[0] || null;
      }
      assert.ok(gone, one.id + '：兩百個種子都沒有走');
      assert.equal(gone.wentTo, want, one.id + '（道德敏感度 ' + one.ethic + '、align ' + (one.align || 0) + '）去錯了家');
    }
    const need = ['ethic ' + careTop, 'align ' + careTop, 'none ' + capTop];
    assert.ok(need.every((kind) => kinds.has(kind)),
      '前提：探針裡要有道德敏感度 3 以上不帶 align、只帶 align、兩樣都沒有的三種人，有的是：' + [...kinds].sort().join('、'));
  });

  test('DF4 兩則事件照真的發生過的事進池：有研究員走過才念放走的人，Sokolov 來過就不念', async () => {
    const { careTop, capTop } = await tops();
    /* the_one_you_let_go：只數不是顧問的離職者；第 22 季、能力 40 那兩道照舊 */
    const letGo = SECRETS.find((one) => one.id === 'the_one_you_let_go');
    const researcher = () => ({ ...copy(TAIPEI_ROSTER[1]), wentTo: careTop });
    const lost = async (staff, over = {}) => {
      const state = await makeState({ turn: 30, cap: 50, ...over });
      state.lostStaff = staff;
      return letGo.cond(state);
    };
    const said = 'the_one_you_let_go 的 cond：';
    assert.equal(await lost([]), false, said + '沒有人走過卻成立');
    assert.equal(await lost([{ ...advisor(), wentTo: capTop }]), false, said + '只有顧問結束合作過卻成立');
    assert.equal(await lost([researcher()]), true, said + '有研究員走過卻不成立');
    assert.equal(await lost([researcher(), { ...advisor(), wentTo: capTop }]), true, said + '研究員走過、最後一位是顧問，卻不成立');
    assert.equal(await lost([researcher()], { turn: 21 }), false, said + '第 21 季（22 季之前）就成立');
    assert.equal(await lost([researcher()], { cap: 39 }), false, said + '能力 39（40 之前）就成立');

    /* lost_middle：Sokolov 來過（收或不收都記在 legendMet）的局不進池；別人來過不影響 */
    const middle = MINOR.find((one) => one.id === 'lost_middle');
    const pool = await makeState({ turn: 20, cap: 30 });
    assert.equal(middle.when(pool), true, 'lost_middle 的 when：第 20 季、Sokolov 沒來過，卻不成立');
    assert.equal(inPool(pool, middle), true, '第 20 季、Sokolov 沒來過，不在池子裡');
    pool.legendMet.volos = 12;
    assert.equal(middle.when(pool), true, 'lost_middle 的 when：別的人物來過就不成立');
    pool.legendMet.sokolov = 14;
    assert.equal(middle.when(pool), false, 'lost_middle 的 when：Sokolov 來過還成立');
    assert.equal(inPool(pool, middle), false, 'Sokolov 來過還在池子裡');
    assert.equal(middle.when(await makeState({ turn: 6, cap: 30 })), false, 'lost_middle 的 when：第 6 季就成立');
  });

  test('DF5 行動選單那一刻記下團隊道德壓力，那一幀團隊那一行照它印警告', async () => {
    /* 到選單之前 strainMenu 先放一個舊的值（上一季記的 4.2）：記下的要是這一刻的，不是沿用 */
    const stale = async (sins) => Object.assign(await team(sins), { strainMenu: 4.2 });
    const low = await atMenu(await stale(1.37));
    const high = await atMenu(await stale(2.11));
    for (const [seen, want] of [[low, 1.37], [high, 2.11]]) {
      assert.equal(seen.menu, want, '行動選單那一刻記的壓力不是 ' + want + '（到選單之前記的是 4.2）');
      assert.equal(seen.menu, seen.live, '行動選單那一刻記的壓力跟那一刻的 strainOf 不同');
    }
    const lowRow = teamLine(low.frame);
    const highRow = teamLine(high.frame);
    assert.ok(lowRow && highRow, '行動選單那一幀沒有團隊那一行');
    assert.ok(warnIs(lowRow, 0), '選單那一刻 1.37，團隊那一行印了警告：' + lowRow.trim());
    assert.ok(warnIs(highRow, 1), '選單那一刻 2.11，團隊那一行不是「有人在私下討論離職」：' + highRow.trim());
  });

  test('DF6 選單那一刻與季尾都有警告才擲離職的骰子，機率讀季尾那一刻的壓力', async () => {
    /*
     * 選單那一刻記的壓力直接寫成 1.37、2.11（DF5 檢查的是記下來的就是那一刻的 strainOf）。
     * 這一季：選單那一刻 1.37、做完事被推到 2.11 —— 不擲、沒有人走；沒到過選單（讀現在的壓力）的同一局每一位擲一顆
     */
    for (let seed = 1; seed <= 60; seed++) {
      const pushed = await team(2.11);
      pushed.strainMenu = 1.37;
      assert.equal(await defect(pushed, seed), after(seed, 0), '種子 ' + seed + '：選單上沒有警告的那一季抽了亂數');
      assert.equal(pushed.lostStaff.length, 0, '種子 ' + seed + '：選單上沒有警告的那一季有人走了：' + ids(pushed));
      const live = await team(2.11);
      assert.equal(live.strainMenu, null, '前提：newGame 的 strainMenu 是 null（還沒到過選單）');
      const n = await defect(live, seed);
      assert.equal(n, after(seed, crew().length + (live.lostStaff.length ? 1 : 0)), '種子 ' + seed + '：沒到過選單的局不是一位一顆');
    }

    /*
     * 選單那一刻記到 2.11：做完事還是 2.11 —— 每一位一顆、有人走；做完事降回 1（沒有警告）—— 補救回去了，不擲、沒有人走。
     * 機率讀季尾那一刻：選單那一刻 4.2、季尾 2.11 的那一季，誰走、抽幾顆跟選單那一刻也是 2.11 的一樣；
     * 季尾也是 4.2 的那一季六十個種子裡要有走的人不一樣，這一段才分得出讀的是哪一刻
     */
    let left = 0;
    let apart = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const kept = await team(2.11);
      kept.strainMenu = 2.11;
      const n = await defect(kept, seed);
      assert.equal(n, after(seed, crew().length + (kept.lostStaff.length ? 1 : 0)),
        '種子 ' + seed + '：選單上有警告、做完事還是 2.11 的那一季不是一位一顆');
      left += kept.lostStaff.length;
      const fell = await team(2.11);
      fell.strainMenu = 4.2;
      assert.equal(await defect(fell, seed), n, '種子 ' + seed + '：選單那一刻 4.2、季尾 2.11 的那一季抽的顆數跟選單那一刻 2.11 的不同');
      assert.equal(ids(fell), ids(kept), '種子 ' + seed + '：選單那一刻 4.2、季尾 2.11 的那一季走的人是「' + ids(fell)
        + '」，選單那一刻 2.11 的是「' + ids(kept) + '」：離職的機率讀了選單那一刻的壓力，不是季尾的');
      const hot = await team(4.2);
      hot.strainMenu = 4.2;
      await defect(hot, seed);
      if (ids(hot) !== ids(kept)) apart++;
      const eased = await team(1);
      eased.strainMenu = 2.11;
      assert.equal(await defect(eased, seed), after(seed, 0),
        '種子 ' + seed + '：選單上有警告、這一季做完事降回 1（沒有警告）的那一季抽了亂數：補救回去了還照擲');
      assert.equal(eased.lostStaff.length, 0, '種子 ' + seed + '：選單上有警告、這一季降回 1 的那一季有人走了：' + ids(eased));
    }
    assert.ok(left > 0, '選單上有警告、做完事還是 2.11 的六十個種子都沒有人走：探針到不了離職');
    assert.ok(apart > 0, '前提：季尾 4.2 與 2.11 的局六十個種子走的人都一樣，分不出離職的機率讀哪一刻的壓力');
  });

  test('DF7 同一個壓力，儀表板團隊那一行與名冊頁的評語印同一檔', async () => {
    const bad = [];
    for (const strain of [0, 1.37, 1.59, 1.6, 2.11, 2.99, 3, 4.2]) {
      const state = await team(strain);
      assert.equal(strainOf(state), strain, '前提：壓力 ' + strain + ' 的探針其餘四項不是 0');
      const want = tierOf(strain);
      if (strainTier(strain) !== want) bad.push(strain + '：strainTier 是 ' + strainTier(strain) + '，要 ' + want);
      const row = teamLine(header(state).map(strip));
      if (!row || !warnIs(row, want)) bad.push(strain + '：儀表板團隊那一行是「' + (row || '').trim() + '」，要第 ' + want + ' 檔');
      const line = (await render(() => rosterScreen(state))).find((one) => one.includes('團隊道德壓力：'));
      if (!line || line.trim() !== '團隊道德壓力：' + WORD[want]) {
        bad.push(strain + '：名冊頁是「' + (line || '').trim() + '」，要「' + WORD[want] + '」');
      }
    }
    assert.equal(bad.length, 0, report('同一個壓力，儀表板與名冊頁要印同一檔（壓力：哪裡不對）', bad));
  });
});
