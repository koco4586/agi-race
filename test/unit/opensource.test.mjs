import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, makeState } from '../helpers.mjs';

/*
 * 開源提案的事件鍊（storylines/opensource.mjs）與完整開源那一季 Antecessor 的回應（economy.mjs 的 osReplyNews）。
 *
 *   上限       同一個 state 一直叫，演到第三次就停：osCount 停在 3，之後每呼叫一次冷卻不減、亂數流一個都不動
 *   選擇       每一次選完 osPicks 多一筆、值是選的那一項，osOpen 照選項加（四個值各驗到）
 *   回聲       第二、三頁讀 osPicks 的最後一筆，印那一項的 label；第一頁、或還沒選過，沒有這一段
 *   回應       選完整開源的那一季推一則「Antecessor Labs ＋ 空格 ＋ 第 k 句」並記進 rivalLast，k 是這一場第幾次開源提案；
 *              另外三項不推、Antecessor 解散了不推；osReplyNews 不抽亂數；RIVAL_OS_REPLY 沒有原型、只有 aurelian 一家、三句
 *   善行       選完整開源那一次寫進善行紀錄的那一句讀那一次上一代的排名：第二強是原本那一句，第四強是 fullDeed 給的另一句；
 *              善意回報第三頁那封信列最後三件不同的事，同一句記過幾次只列最後那一次
 *
 * 事件頁畫出來的就是 openSourcePage 組的那一份，由 test/contract/opensource-page.test.mjs 檢查。
 * 這一檔要無人值守模式替它按選項，所以 enableAuto() 要在任何模組載入之前。
 */
enableAuto();

const { osReplyNews } = await import('../../src/economy.mjs');
const { RIVAL_OS_REPLY } = await import('../../src/events/rival-events.mjs');
const { fullDeed, openSourceEvent, openSourcePage } = await import('../../src/storylines/opensource.mjs');
const { GRACE_CHAIN } = await import('../../src/grace.mjs');
const { rand, seedRng, strip, unseedRng } = await import('../../src/core/util.mjs');

const OSPT = { full: 25, gated: 12, paper: 0, refuse: -15 };
/* 第二、三頁的回聲行：上一次選的那一項的 label 放進這一句 */
const ECHO = (label) => '「' + label + '」是上一次的回答；這一次，他們又來了。';

/* 一場裡開源提案能演的狀態：能力與季數都過門檻、錢付得起學術沙盒。 */
const osState = () => makeState({ cap: 50, money: 5e9, turn: 20 });

describe('一場最多三次', () => {
  test('同一個 state 一直叫：演到第三次就停，之後冷卻不減、亂數流一個都不動', async () => {
    seedRng(11);
    const state = await osState();
    for (let i = 0; i < 400; i++) {
      state.osCd = 0;
      await openSourceEvent(state);
    }
    unseedRng();
    assert.equal(state.osCount, 3, '一場演了 ' + state.osCount + ' 次');
    assert.equal(state.osPicks.length, 3);

    state.osCd = 5;
    await openSourceEvent(state);
    assert.equal(state.osCd, 5, '第三次之後連冷卻都不該減');

    /* 抽 40 次之後的下一個數，要等於一次都沒叫的下一個數 */
    seedRng(4242);
    for (let i = 0; i < 40; i++) {
      state.osCd = 0;
      await openSourceEvent(state);
    }
    const after = rand();
    seedRng(4242);
    const plain = rand();
    unseedRng();
    assert.equal(after, plain, '第三次之後呼叫一次還是消耗了亂數');
    assert.equal(state.osCount, 3);
  });
});

describe('每一次的選擇', () => {
  test('osPicks 多一筆、值是選的那一項，osOpen 照選項加（四個值各驗到）', async () => {
    const seen = {};
    seedRng(23);
    const state = await osState();
    const byLabel = Object.fromEntries(openSourcePage(state, 1).items.map((it) => [it.label, it.value]));
    for (let i = 0; i < 400 && Object.keys(seen).length < 4; i++) {
      state.osCd = 0;
      state.osCount = 0;
      state.log = [];
      const before = { picks: state.osPicks.length, pts: state.osOpen };
      await openSourceEvent(state);
      if (!state.osCount) continue;
      const value = byLabel[state.log.map(strip).find((l) => l.includes('開源提案：')).split('開源提案：')[1]];
      assert.equal(state.osPicks.length, before.picks + 1, '選完之後 osPicks 要多一筆');
      assert.equal(state.osPicks[state.osPicks.length - 1], value, 'osPicks 的最後一筆不是選的那一項');
      assert.equal(state.osOpen - before.pts, OSPT[value], value + ' 給的點數不對');
      seen[value] = true;
    }
    unseedRng();
    assert.deepEqual(Object.keys(seen).sort(), Object.keys(OSPT).sort());
  });
});

describe('第二、三頁讀得到上一次', () => {
  /* 那一頁的回聲段落（去色碼、去縮排）：帶著回聲行 label 之後那一截的行 */
  const echoOf = (state, n) => openSourcePage(state, n).story.map(strip)
    .filter((l) => l.includes(ECHO('').slice(1))).map((l) => l.trim());

  test('第二、三頁印 osPicks 最後一筆那一項的 label；第一頁沒有這一段', async () => {
    const state = await osState();
    const items = openSourcePage(state, 1).items;
    assert.equal(items.length, 4);
    for (const it of items) {
      state.osPicks = [it.value];
      assert.deepEqual(echoOf(state, 1), [], '第一頁不該讀上一次');
      assert.deepEqual(echoOf(state, 2), [ECHO(it.label)], '第二頁：上一次選 ' + it.value);
      assert.deepEqual(echoOf(state, 3), [ECHO(it.label)], '第三頁：上一次選 ' + it.value);
    }
    const label = (value) => items.find((it) => it.value === value).label;
    state.osPicks = ['full', 'refuse'];
    assert.deepEqual(echoOf(state, 3), [ECHO(label('refuse'))], '第三頁讀的要是最後一筆');
    state.osPicks = ['refuse', 'full'];
    assert.deepEqual(echoOf(state, 3), [ECHO(label('full'))], '第三頁讀的要是最後一筆');
    state.osPicks = [];
    assert.deepEqual(echoOf(state, 2), [], '還沒選過就沒有這一段');
    assert.deepEqual(echoOf(state, 3), [], '還沒選過就沒有這一段');
  });
});

describe('完整開源那一季 Antecessor 回一則新聞', () => {
  /*
   * 在 state 上演第 n 次開源提案，直到無人值守按下 want 那一項；回傳這一次推的新聞（去色碼）。
   * 按到別項就把 osPicks 與 Antecessor 的 rivalLast 放回去再來。
   */
  async function play(state, n, want) {
    for (let i = 0; i < 400; i++) {
      const keep = { picks: [...state.osPicks], last: state.rivalLast.aurelian };
      state.osCd = 0;
      state.osCount = n - 1;
      state.news = [];
      await openSourceEvent(state);
      if (state.osCount !== n) continue;
      if (state.osPicks[state.osPicks.length - 1] === want) return state.news.map(strip);
      state.osPicks = keep.picks;
      if (keep.last) state.rivalLast.aurelian = keep.last;
      else delete state.rivalLast.aurelian;
    }
    throw new Error('四百次都沒有按到 ' + want + '，探針壞了');
  }
  const PRIOR = { turn: 3, text: '（探針）之前那一則。' };

  test('第 1、2、3 次各選一次完整開源：每一次多一則，是第 k 句，記進 rivalLast', async () => {
    seedRng(5);
    const state = await osState();
    const name = state.rivals.find((rival) => rival.key === 'aurelian').name;
    const said = [];
    for (const n of [1, 2, 3]) {
      state.turn = 20 + n;
      const news = await play(state, n, 'full');
      const text = RIVAL_OS_REPLY.aurelian[n - 1];
      assert.deepEqual(news, [name + ' ' + text], '第 ' + n + ' 次');
      assert.deepEqual({ ...state.rivalLast.aurelian }, { turn: 20 + n, text }, '第 ' + n + ' 次的 rivalLast');
      said.push(text);
    }
    unseedRng();
    assert.equal(new Set(said).size, 3, '三次要是三句不同的');
  });

  test('另外三項不推，rivalLast.aurelian 不變', async () => {
    seedRng(6);
    for (const want of ['gated', 'paper', 'refuse']) {
      const state = await osState();
      state.rivalLast.aurelian = { ...PRIOR };
      for (const n of [1, 2, 3]) {
        assert.deepEqual(await play(state, n, want), [], want + ' 第 ' + n + ' 次不該推新聞');
        assert.deepEqual({ ...state.rivalLast.aurelian }, PRIOR, want + ' 第 ' + n + ' 次動到了 rivalLast');
      }
    }
    unseedRng();
  });

  test('Antecessor 解散了，選完整開源也不推', async () => {
    seedRng(7);
    const state = await osState();
    state.rivals.find((rival) => rival.key === 'aurelian').alive = false;
    state.rivalLast.aurelian = { ...PRIOR };
    for (const n of [1, 2, 3]) {
      assert.deepEqual(await play(state, n, 'full'), [], '第 ' + n + ' 次不該推新聞');
      assert.deepEqual({ ...state.rivalLast.aurelian }, PRIOR, '第 ' + n + ' 次動到了 rivalLast');
    }
    unseedRng();
  });

  test('osReplyNews 不抽亂數', async () => {
    const state = await osState();
    state.osCount = 2;
    seedRng(99);
    osReplyNews(state);
    const after = rand();
    seedRng(99);
    const plain = rand();
    unseedRng();
    assert.equal(state.news.length, 1, '探針壞了：這一次該推一則');
    assert.equal(after, plain, 'osReplyNews 消耗了亂數');
  });

  test('RIVAL_OS_REPLY 沒有原型，只有 aurelian 一家，三句', () => {
    for (const key of ['constructor', 'toString', 'hasOwnProperty']) {
      assert.equal(RIVAL_OS_REPLY[key], undefined, key + ' 查到了 Object.prototype 上的東西');
    }
    assert.deepEqual(Object.keys(RIVAL_OS_REPLY), ['aurelian']);
    const said = RIVAL_OS_REPLY.aurelian;
    assert.ok(Array.isArray(said) && said.length === 3, 'aurelian 要是三句的陣列');
    for (const text of said) assert.ok(typeof text === 'string' && text.length, '有一句是空的');
  });
});

describe('完整開源寫進善行紀錄的那一句', () => {
  /* 原本那一句：上一代只輸給你們現在這一版的時候讀它 */
  const SECOND = '把上一代模型的權重完整公開，即使那是世界第二強的模型';
  /* 第三頁那封信列善行的那一行 */
  const row = (one) => '　　' + one.y + ' 年 Q' + one.q + '　' + one.deed + '。';

  /* 能力 50（上一代 39）；四家對手的能力照 caps，曙光沒揭露。無人值守一直演第一次，直到按下完整開源；回傳那一次記的善行 */
  async function fullOnce(caps) {
    const state = await osState();
    state.rivals.forEach((rival, i) => { rival.cap = caps[i]; rival.alive = true; });
    state.dawn.revealed = false;
    const page = openSourcePage(state, 1);
    for (let i = 0; i < 400; i++) {
      const keep = { rivals: state.rivals.map((rival) => ({ ...rival })), deeds: state.goodDeeds.length };
      state.osCd = 0;
      state.osCount = 0;
      await openSourceEvent(state);
      if (state.osPicks[state.osPicks.length - 1] === 'full') return { page, deeds: state.goodDeeds.slice(keep.deeds) };
      assert.equal(state.goodDeeds.length, keep.deeds, '沒選完整開源卻記了善行');
      state.rivals = keep.rivals;
    }
    throw new Error('四百次都沒有按到完整開源，探針壞了');
  }

  test('第二強讀原本那一句、第四強讀另一句（fullDeed）；第三頁那封信同一句只列最後那一次', async () => {
    seedRng(31);
    const second = await fullOnce([30, 30, 30, 30]);
    const fourth = await fullOnce([45, 45, 30, 30]);
    unseedRng();
    assert.equal(second.page.ordinal, '第二強', '探針壞了：上一代該排第二');
    assert.equal(fourth.page.ordinal, '第四強', '探針壞了：上一代該排第四');
    assert.deepEqual(second.deeds.map((one) => one.deed), [SECOND]);
    assert.equal(fullDeed(2, '第二強'), SECOND);
    assert.deepEqual(fourth.deeds.map((one) => one.deed), [fullDeed(4, '第四強')]);
    assert.notEqual(fullDeed(4, '第四強'), SECOND, '第四強還在念第二強那一句');
    assert.ok(!fullDeed(4, '第四強').includes('第二強'), '第四強那一句寫了第二強：' + fullDeed(4, '第四強'));

    const g3 = GRACE_CHAIN.find((one) => one.key === 'g3');
    const a1 = { y: 2030, q: 1, deed: SECOND };
    const b = { y: 2031, q: 2, deed: '把兒童腫瘤的標靶設計無償開放了兩年' };
    const a2 = { y: 2032, q: 3, deed: SECOND };
    const c = { y: 2033, q: 4, deed: fullDeed(4, '第四強') };
    const lines = async (goodDeeds) => g3.body(await makeState({ goodDeeds })).filter((line) => line.startsWith('　　'));
    assert.deepEqual(await lines([a1, b, a2, c]), [b, a2, c].map(row), '同一句記過兩次，要只列最後那一次');
    assert.deepEqual(await lines([a1, a2, { ...a2, y: 2034 }]), [row({ ...a2, y: 2034 })], '三筆同一句只列一行');
    assert.deepEqual(await lines([b, a1, c, { ...b, deed: '主動停在星際之門第一期' }]),
      [a1, c, { ...b, deed: '主動停在星際之門第一期' }].map(row), '沒有重複的時候照舊列最後三筆');
  });
});
