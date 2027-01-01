/*
 * 季度主選單的四階解鎖。
 *
 * 試玩回饋：「12 個選項的季度主選單，幾乎沒有重量。大部分季度我不是在權衡，
 * 我是在讀儀表板上哪個數字最低就去補哪個。它不是抉擇，是待辦清單。」
 *
 * 門檻的理由不是年份，是能力 —— 一間實驗室創立之後唯一預設在做的事情就是
 * 訓練，政策團隊、預備框架、外部紅隊、國際峰會全部是模型真的能做事之後
 * 才長出來的。所以：
 *
 *   開局       訓練 · 算力 · 招募 · 募資 · 情報
 *   我的 L1    對齊研究 · 推出產品     它已經有人用了，可不可信才第一次有代價
 *   我的 L2    紅隊演練               它開始真的做事，才會有「照你沒想到的方式做」
 *   世界 L2    公開呼籲 · 業界協定     那是世界的事，不是你的事
 *   state.reg 到某個值  遊說放寬           要先有監管才談得上放寬
 *
 * 世界那兩項看的是全世界最強的那一個到過哪一級（actions.mjs 的 worldPeak：你也算在內、當下算、只升不降）：
 * 你落後的時候，監管類的選項仍然會自己出現。那本身就是一句話。
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState, fixTerm } from '../helpers.mjs';

fixTerm(100, 44);

await import('../../src/registry.mjs');
const { ACTIONS, visibleActions, UNLOCK_LOBBY_REG } = await import('../../src/actions.mjs');
const U = await import('../../src/core/util.mjs');
const { menuLines, menuBudget } = await import('../../src/core/term.mjs');
const { header } = await import('../../src/dashboard.mjs');
const { actionHint } = await import('../../src/derive.mjs');
const { ACT_TAG_ROWS } = await import('../../src/actions.mjs');
const { newGame, COMPANY_BY_KEY, DIFFS } = await import('../../src/state.mjs');

/* 開局那一張選單上該有的五項，以及它們的順序無關 */
const OPENING = ['train', 'compute', 'hire', 'raise', 'espionage'];

const ids = (state) => visibleActions(state).map((a) => a.id);

/** 一個「除了指定的那幾個維度以外，什麼都跨過去了」的狀態 */
async function at(over) {
  const state = await makeState({ cap: 92, worldLevel: 9, reg: 80, accord: 40, trust: 78,
                                  openReports: 4, alignSeen: true, ...over });
  state.dawn.revealed = true;
  return state;
}

describe('開局的選單', () => {
  test('第一季只有五項 —— 創立之後唯一預設在做的事情就是訓練', () => {
    const state = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
    assert.deepEqual(ids(state).sort(), [...OPENING].sort(),
      '開局的選單是：' + ids(state).join('、'));
  });

  test('那五項一個都不會鎖 —— 從第一季到最後一季都在', () => {
    const locked = ACTIONS.filter((a) => OPENING.includes(a.id) && a.unlock);
    assert.deepEqual(locked.map((a) => a.id), [],
      '開局那五項裡有人掛了 unlock：' + locked.map((a) => a.label).join('、'));
  });
});

describe('能力階：我的模型跨過那條線之前，那些事沒有意義', () => {
  const capOnly = (cap) => at({ cap, align: cap * 0.86 });

  test('L0 沒有對齊研究，也沒有產品', async () => {
    const state = await capOnly(5);
    assert.ok(!ids(state).includes('align'), 'L0 就能做對齊研究 —— 那時它想做什麼都談不上');
    assert.ok(!ids(state).includes('deploy'), 'L0 就賣得出東西');
  });

  test('L1 開對齊研究與產品，紅隊還沒有', async () => {
    const state = await capOnly(12);
    assert.ok(ids(state).includes('align'), 'L1 還沒有對齊研究');
    assert.ok(ids(state).includes('deploy'), 'L1 還不能推出產品');
    assert.ok(!ids(state).includes('redteam'), 'L1 就有紅隊了 —— 它還沒開始真的做事');
  });

  test('L2 開紅隊', async () => {
    const state = await capOnly(22);
    assert.ok(ids(state).includes('redteam'), 'L2 還沒有紅隊演練');
  });

  /*
   * 一條通用的掃描：能力從 0 走到 100，可見的項目只准愈來愈多。
   * 中途消失一項的話，玩家會看到選單自己縮掉一格，而且沒有任何解釋。
   */
  test('能力往上走，選單只會長大，不會縮回去', async () => {
    let prev = new Set();
    for (let cap = 0; cap <= 100; cap += 2) {
      const now = new Set(ids(await capOnly(cap)));
      const gone = [...prev].filter((k) => !now.has(k));
      assert.deepEqual(gone, [], `能力 ${cap} 的時候，這些項目消失了：${gone.join('、')}`);
      prev = now;
    }
  });
});

/** 世界最強的模型停在能力 top：你在 mine，四家對手都壓在 top 以下、第一家等於 top（mine 比 top 高就是你最強） */
async function world(mine, top, over = {}) {
  const state = await at({ cap: mine, align: mine * 0.86, ...over });
  state.rivals.forEach((rival, i) => { rival.cap = i ? Math.min(top, 3) : top; });
  return state;
}

describe('世界階：那是世界的事，不是你的事', () => {
  test('世界還在 L1，就沒有人要管這件事', async () => {
    const state = await world(15, 18, { worldLevel: 1 });
    assert.ok(!ids(state).includes('appeal'), '世界 L1 就呼籲得動全球監管');
    assert.ok(!ids(state).includes('treaty'), '世界 L1 就有業界安全協定可以談');
  });

  test('世界到 L2 就開，而且不看你跑得多前面', async () => {
    /* 你自己還在 L0，落後一大截 —— 監管類的選項仍然會自己出現 */
    const state = await world(5, 21, { worldLevel: 2 });
    assert.ok(ids(state).includes('appeal'), '世界 L2 了還呼籲不動');
    assert.ok(ids(state).includes('treaty'), '世界 L2 了還談不了業界協定');
  });

  test('這兩項掛的是世界等級的高水位：當下跨過就開、不等 state.worldLevel，到過 L2 就不再消失', async () => {
    /* 對手這一季剛跨過 L2、checkLevelUp 還沒記（state.worldLevel 還是 1）：那兩項已經在 —— 跟解鎖通知同一季 */
    const crossed = await world(5, 21, { worldLevel: 1 });
    assert.ok(ids(crossed).includes('appeal'), '呼籲等 state.worldLevel 才開');
    assert.ok(ids(crossed).includes('treaty'), '協定等 state.worldLevel 才開');
    /* 到過 L2 的那一家解散了、世界剩 L1：記下來的高水位（state.worldPeak 或 state.worldLevel）是 2，那兩項還在 */
    for (const over of [{ worldPeak: 2, worldLevel: 1 }, { worldLevel: 2 }]) {
      const fell = await world(15, 18, over);
      assert.ok(ids(fell).includes('appeal'), '世界退回 L1，呼籲就不見了：' + JSON.stringify(over));
      assert.ok(ids(fell).includes('treaty'), '世界退回 L1，協定就不見了：' + JSON.stringify(over));
    }
  });
});

describe('監管階：要先有監管才談得上放寬', () => {
  test('門檻比開局的監管強度高 —— 不然它等於沒有門檻', async () => {
    const s0 = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
    assert.ok(UNLOCK_LOBBY_REG > s0.reg,
      `門檻 ${UNLOCK_LOBBY_REG} 沒有高過開局的 ${s0.reg}`);
  });

  test('門檻之下沒有這一項，到了就有', async () => {
    assert.ok(!ids(await at({ reg: UNLOCK_LOBBY_REG - 1 })).includes('lobby'),
      '還沒有監管就遊說得動放寬');
    assert.ok(ids(await at({ reg: UNLOCK_LOBBY_REG })).includes('lobby'),
      '監管到門檻了還是沒有這一項');
  });

  test('它掛的是監管，不是能力 —— L9 也不會自己長出來', async () => {
    assert.ok(!ids(await at({ cap: 95, reg: 0 })).includes('lobby'),
      '遊說掛到了能力上');
  });
});

describe('四階全開之後，版面還放得下', () => {
  /*
   * 選單項數會往下傳給 menuBudget()，所以解鎖改的不只是有哪幾項 ——
   * 儀表板被裁掉的行數也跟著變，而 paint() 是從上面砍的。
   * 這裡量的是最高的那一張：全部解開、加上「查看資訊」。
   */
  const CORE = ['資金', '能力', '對齊'];

  test('全部解開的選單比開局長 —— 不然上面整組測試是空的', async () => {
    const s0 = newGame(COMPANY_BY_KEY.garage, DIFFS.normal);
    const sMax = await at({});
    assert.ok(ids(sMax).length > ids(s0).length + 4,
      `全開 ${ids(sMax).length} 項、開局 ${ids(s0).length} 項`);
  });

  /** 全開的那一張選單，在指定高度下畫出來 */
  const fullMenu = async (rows) => {
    const state = await at({});
    const items = visibleActions(state).map((a) => ({
      label: a.label, hint: actionHint(a, state),
      tag: typeof a.tag === 'function' ? a.tag(state) : a.tag, value: a.id,
    }));
    items.push({ label: '查看資訊', value: 'info' });
    process.env.ROWS = String(rows);
    U.syncW();
    const budget = menuBudget(items.length, true, ACT_TAG_ROWS);
    const lines = menuLines({ compact: true, titleOptional: true,
      header: () => header(state, budget), title: 'x', desc: ['y'] }, items, 0);
    const head = header(state, budget).map((l) => U.strip(l)).join('\n');
    process.env.ROWS = '44';
    U.syncW();
    return { items, lines, head };
  };

  /* --audit 印的那六個高度 —— 選單長了之後儀表板被裁掉的行數會不一樣 */
  test('六個終端高度下，儀表板的核心欄位都沒被砍掉', async () => {
    for (const rows of [22, 24, 26, 30, 36, 44]) {
      const { head } = await fullMenu(rows);
      for (const k of CORE) assert.ok(head.includes(k), `${rows} 列時「${k}」被砍掉了`);
    }
  });

  /*
   * 選單本身不能高過 paint() 留的 termRows() - 1 行。
   * 全開那一張項目最多、留給儀表板的預算最少，每個高度下都是最緊的一張。
   */
  test('選單本身不會高過終端', async () => {
    for (const rows of [24, 28, 32, 36, 44, 50]) {
      const { items, lines } = await fullMenu(rows);
      assert.ok(lines.length <= rows - 1,
        `${rows} 列的終端畫出了 ${lines.length} 行，paint() 只留 ${rows - 1} 行（全開 ${items.length} 項）`);
    }
  });

  /*
   * 上面那條「核心欄位」量的是 header() 回傳的字；這條量的是 paint() 留下來的那一幀。
   * 22 與 24 列時儀表板的核心行已經砍不動，整幀要靠選單讓出空行與提示行才放得下
   * （term.mjs 的 yieldSpare）。README 寫 22 列以上核心狀態完整，檢查的是畫出來的這一幀。
   */
  test('22 與 24 列：整幀不超過列數 − 1，資金、能力、對齊那幾行與每一個選項都在幀裡；24 列時提示行也在', async () => {
    for (const rows of [22, 24]) {
      const { items, lines } = await fullMenu(rows);
      assert.ok(lines.length <= rows - 1,
        `${rows} 列的終端畫出了 ${lines.length} 行，paint() 只留 ${rows - 1} 行（全開 ${items.length} 項）`);
      const frame = lines.slice(-(rows - 1)).map((l) => U.strip(l));
      for (const k of CORE) {
        assert.ok(frame.some((l) => l.startsWith('  ' + k + ' ')), `${rows} 列時畫出來的幀裡沒有「${k}」那一行`);
      }
      const shown = frame.filter((l) => /^\s+(❯\s+)?\d+\. /.test(l)).length;
      assert.equal(shown, items.length, `${rows} 列時幀裡只有 ${shown} 個選項（全開 ${items.length} 項）`);
      /* 讓行的順序是空行先、提示行最後：24 列只讓 1 行，提示行還在 */
      if (rows === 24) assert.ok(frame.some((l) => l.includes('Enter 確認')), '24 列時幀裡沒有提示行');
    }
  });
});
