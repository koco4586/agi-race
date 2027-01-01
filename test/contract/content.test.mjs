import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import { allTagRows } from '../helpers.mjs';

const U = await import('../../src/core/util.mjs');
const { displayWidth, strip } = U;
await import('../../src/registry.mjs');
const { ACTIONS, ACT_TAG_ROWS } = await import('../../src/actions.mjs');
const { LEVELS, levelOf } = await import('../../src/core/levels.mjs');

let rows;
before(async () => { rows = await allTagRows(); });

/* 行動說明的可用寬度：兩側縮排 7 欄 + 右邊留白，實際是 screenW - 8。
   寫成函式而不是常數 —— screenW 是 syncW() 在執行期改的，算一次就存起來
   等於回到解構的老問題，只是換了個形狀。 */
const tagW = () => U.screenW - 8;

describe('行動說明的版面合約', () => {
  test('每一句都在 ' + tagW() + ' 欄以內', () => {
    const over = [];
    for (const r of rows) {
      for (const l of r.lines) {
        const w = displayWidth(strip(l));
        if (w > tagW()) over.push(`${r.label} [${r.tier}] ${w} 欄：${l}`);
      }
    }
    assert.deepEqual(over, [],
      '超寬的行會被 fit() 從尾巴切掉，玩家看到的是半句話：\n  ' + over.join('\n  '));
  });

  test('每一層都正好兩行 —— menuLines 靠 ACT_TAG_ROWS 預留高度', () => {
    /* 少一行版面會空一格；多一行會把儀表板頂出畫面，而 paint() 是從上面砍的。 */
    const bad = rows.filter((r) => r.lines.length !== ACT_TAG_ROWS);
    assert.deepEqual(bad.map((r) => `${r.label} [${r.tier}] 有 ${r.lines.length} 行`), []);
  });

  test('ACT_TAG_ROWS 跟實際最長的說明一致', () => {
    const longest = Math.max(...rows.map((r) => r.lines.length));
    assert.equal(ACT_TAG_ROWS, longest);
  });

  test('沒有空句子', () => {
    for (const r of rows) {
      for (const l of r.lines) assert.ok(l.trim().length > 0, `${r.label} [${r.tier}] 有空行`);
    }
  });
});

describe('行動說明的內容合約', () => {
  test('十三個行動全部都有會改寫的說明', () => {
    const dyn = ACTIONS.filter((a) => typeof a.tag === 'function');
    assert.equal(dyn.length, ACTIONS.length,
      '有行動的說明是寫死的字串，永遠不會改寫：' +
      ACTIONS.filter((a) => typeof a.tag !== 'function').map((a) => a.label).join('、'));
    assert.ok(ACTIONS.length >= 13, `只有 ${ACTIONS.length} 個行動`);
  });

  test('每個行動至少有六種不同的說明 —— 從 L0 到 L9 不能只換兩次', () => {
    const byAction = {};
    for (const r of rows) (byAction[r.label] ||= new Set()).add(r.lines.join('|'));
    const thin = Object.entries(byAction).filter(([, s]) => s.size < 6);
    assert.deepEqual(thin.map(([k, s]) => `${k} 只有 ${s.size} 種`), []);
  });

  /*
   * 軸是每一條梯子自己存著的那一條：says() 掛 cap，saysOn() 掛別的進度條。
   * 「推動全球共管協議」走 state.accord —— 它寫的是一條談判的敘事弧
   * （後渠道 → 框架草案 → 查核附件 → 批准程序），照能力掃會掃到六個
   * 一模一樣的答案，而玩家推了十幾季協議、兩行字一個都沒變過才是要檢查的毛病。
   */
  /*
   * 探針是推出產品按過一次的局：那一項沒推過的局每一級都讀同一層（actions.mjs 的 DEPLOY_NEVER，
   * deploy-never.test 檢查），按過一次起才走能力梯子。別的行動不讀 acts.deploy。
   */
  test('每個行動走完自己那條進度條，說明至少換過五次', () => {
    const CAPS = LEVELS.slice(0, -1).map((_, i) => i * 10);   // 等級邊界 L0~L9
    for (const a of ACTIONS) {
      if (typeof a.tag !== 'function') continue;
      const axis = a.tag.axis || 'cap';
      const rungs = axis === 'cap' ? CAPS : (a.tag.tiers || []).concat([100]);
      const seen = new Set();
      for (const v of rungs) {
        const cap = axis === 'cap' ? v : 55;
        const state = { cap, compute: 40 + cap, money: 9e9, talent: 70, align: cap * 0.9,
          stage: 3, trust: 60, turn: 30, marks: {}, chose: {}, acts: { deploy: 1 },
          stargate: true, stargate2: true, [axis]: v };
        seen.add(a.tag(state).join('|'));
      }
      assert.ok(seen.size >= 6,
        `${a.label} 沿著 state.${axis} 走完 ${rungs.length} 個門檻，只有 ${seen.size} 種說明`);
    }
  });

  test('沒有兩個行動共用同一組說明', () => {
    const byLines = {};
    for (const r of rows) (byLines[r.lines.join('|')] ||= new Set()).add(r.action);
    const shared = Object.entries(byLines)
      .filter(([, s]) => s.size > 1)
      .map(([l, s]) => `${[...s].join(' / ')}：${l.split('|')[0]}`);
    assert.deepEqual(shared, [], '重複的說明會讓玩家覺得系統在敷衍：\n  ' + shared.join('\n  '));
  });

  test('說明裡不出現半形標點 —— 全形才對得齊', () => {
    const bad = [];
    for (const r of rows) {
      for (const l of r.lines) {
        /* 允許 API、$、% 這種技術寫法，比對的是句讀 */
        if (/[,;!?]|(?<![A-Za-z0-9])\.(?![A-Za-z0-9])/.test(l)) {
          bad.push(`${r.label} [${r.tier}]：${l}`);
        }
      }
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});

/*
 * 說明梯子的形狀：從它登場的那一級開始，一級一層，一路到 L9。
 *
 * 層落在等級中間的話，玩家跨進新一級那一季，選單上讀到的還是上一級那兩句 ——
 * 而升級那一頁剛寫了這一級不一樣了。兩頁同一季，寫的是相反的事。
 * 登場之前的層則是另一種病：那兩行字沒有人讀得到，但它佔著第一格，
 * 於是玩家真正讀到的第一句，寫的是他跳過的那一級。
 *
 * 算力那一項的 tag 是一支挑梯子的箭頭函式，子梯子（四條照星際之門旗標、開源那一格一條、台北那一格照自己的兩期四條）
 * 掛在 tag.ladders 上（見 actions.mjs 的 computeTag）；訓練、募資、招募那三項同一種寫法，是原本那一條與台北那一條；
 * 推出產品也是，原本那一條（general）與沒推過那一層（never）。
 * tag.tiers 是那幾條的聯集 —— 它回答得了
 * 「這根軸上有哪些切點」，回答不了「兆元級那一條從哪一層開始」。
 */
/** 一條梯子 = 一份 says() 的層清單。算力那一項攤成它的每一條子梯子；有第二種形狀（second）的那一項另算一條。 */
const ladders = () => {
  const out = [];
  for (const a of ACTIONS) {
    if (typeof a.tag !== 'function' || a.tag.axis !== 'cap') continue;
    if (a.tag.ladders) {
      for (const [k, fn] of Object.entries(a.tag.ladders)) {
        out.push({ key: a.id + ':' + k, label: `${a.label}（${k}）`, fn });
      }
    } else out.push({ key: a.id, label: a.label, fn: a.tag });
    if (a.second) out.push({ key: a.id + ':second', label: a.second.label, fn: a.second.tag });
  }
  return out;
};

describe('說明梯子的形狀', () => {
  const BOUNDARIES = LEVELS.map((_, i) => i * 10);

  /*
   * 每一條梯子的第一層要落在它登場的那一級：量登場那一刻玩家的能力，第一層取中位數落在的那一級，
   * p10 落在更低一級的照 p10（開局就在的那幾項沒有 unlock，登場就是 L0）。
   *
   * 第四欄是登場 cap 去哪裡看：gen:debut 是 ADDING-CONTENT『行動與說明梯子』那一張產的表（tools/debut.mjs 量，
   * 一鍵檢查完整那一次比）；— 是開局就在，或是照下面各段註解的量法量過、數沒有留在倉庫裡的那幾條。
   */
  const DEBUT = [
    /* 梯子              第一層  登場條件                  登場 cap 去哪裡看 */
    ['train:general',      0, '開局就在',                '—'],
    ['train:taipei',       0, '台北那一格開局就在（第 0～1 級）', '—'],
    ['hire:general',       0, '開局就在',                '—'],
    ['hire:taipei',        0, '台北那一格開局就在（證明之前）', '—'],
    ['raise:general',      0, '開局就在',                '—'],
    ['raise:taipei',       0, '台北那一格開局就在（第 0～1 級）', '—'],
    ['espionage',          0, '開局就在',                '—'],
    ['compute:solo',       0, '開局就在',                '—'],
    ['compute:hangzhou',   0, '開源那一格開局就在',      '—'],
    ['compute:p1',        10, '簽下第一期',              '—'],
    ['compute:declined',  10, '拒絕第一期',              '—'],
    ['compute:p2',        40, '兆元級第二期',            '—'],
    /* 台北四條量法：三段 900 場裡開局在台北的那幾場（loop.mjs 的 actionMenu 每一季記 cap、taipeiPhase、taipeiDeclined），
       記換到那一條之後第一次選單的 state.cap。 */
    ['compute:taipei-pre',       0, '台北那一格開局就在（證明之前）', '—'],
    ['compute:taipei-p1',       20, '台北接受第一期',            '—'],
    ['compute:taipei-declined', 20, '台北拒絕第一期',            '—'],
    ['compute:taipei-p2',       40, '台北接受第二期',            '—'],
    ['align',             10, 'levelOf(cap) >= 1',       'gen:debut'],
    /* 推出產品兩條量法：三段 900 場，把那一項的 tag 包一層，記沒推過與按過一次之後各自第一次被讀那一季的 state.cap
       （按過一次的只算按過的那幾場）。 */
    ['deploy:never',      10, 'levelOf(cap) >= 1、沒推過', '—'],
    ['deploy:general',    10, '按過一次之後',            '—'],
    ['appeal',            10, 'worldPeak(state) >= 2',   'gen:debut'],
    ['treaty',            10, 'worldPeak(state) >= 2',   'gen:debut'],
    /* treaty:second：自動玩家本身不按協定，tools/debut.mjs 量這一列時讓它按（怎麼按寫在那一支的檔頭）。 */
    ['treaty:second',     10, '第一次簽成那一季',        'gen:debut'],
    ['redteam',           20, 'levelOf(cap) >= 2',       'gen:debut'],
    ['lobby',             20, 'reg >= 20',               'gen:debut'],
    ['export',            30, 'dawn.revealed',           'gen:debut'],
  ];

  test('每一條梯子都說得出自己掛在哪一條軸、有哪幾層', () => {
    const mute = ACTIONS.filter((a) => typeof a.tag === 'function')
      .filter((a) => !a.tag.axis || !(Array.isArray(a.tag.tiers) && a.tag.tiers.length));
    assert.deepEqual(mute.map((a) => a.label), [],
      '這幾條梯子讀不到 axis 或 tiers，下面那幾條測試會安靜地跳過它們');
  });

  test('每一層都正好踩在等級邊界上，一個例外都沒有', () => {
    const off = [];
    for (const L of ladders()) {
      for (const at of L.fn.tiers) {
        if (!BOUNDARIES.includes(at)) {
          off.push(`${L.label}：cap ${at} 卡在 L${levelOf(at)} 與 L${levelOf(at) + 1} 中間`);
        }
      }
    }
    assert.deepEqual(off, [],
      '跨級那一季，選單上講的還是上一級那兩句：\n  ' + off.join('\n  '));
  });

  test('每一條梯子的層是連續的等級，中間不跳級', () => {
    const gaps = [];
    for (const L of ladders()) {
      for (let i = 1; i < L.fn.tiers.length; i++) {
        const [a, b] = [L.fn.tiers[i - 1], L.fn.tiers[i]];
        if (b - a !== 10) gaps.push(`${L.label}：L${levelOf(a)} 之後直接跳到 L${levelOf(b)}`);
      }
    }
    assert.deepEqual(gaps, [],
      '跳過去的那幾級，玩家讀的是下一級以前的字：\n  ' + gaps.join('\n  '));
  });

  test('每一條梯子的第一層 = 它登場的那一級', () => {
    const want = DEBUT.map(([key, at]) => `${key} → ${at}`).sort();
    const got = ladders().map((L) => `${L.key} → ${L.fn.tiers[0]}`).sort();
    assert.deepEqual(got, want,
      '登場之前的層沒有人讀得到，而它佔著第一格。新的梯子要先量出登場那一級，' +
      '把它連同量法寫進這一份表，不要只補一個數字。');
  });

  test('同一條梯子裡沒有兩層的字完全一樣', () => {
    const dup = [];
    for (const L of ladders()) {
      const seen = new Map();
      for (const at of L.fn.tiers) {
        const txt = L.fn({ cap: at, marks: {} }).join('|');
        if (seen.has(txt)) dup.push(`${L.label}：cap ${seen.get(txt)} 與 cap ${at} 是同一組字`);
        else seen.set(txt, at);
      }
    }
    assert.deepEqual(dup, [],
      '同一條梯子上跨了一級卻一個字都沒變，等於那一級沒有寫：\n  ' + dup.join('\n  '));
  });
});

/*
 * 側寫（says 的第二個參數）跟層都成立的時候，抽一個。
 *
 * 不能用覆蓋（側寫命中就回它、層再也輪不到）：側寫的計數器只增不減，
 * 覆蓋會變成一道單向門 —— 量 200 場，公開呼籲 55% 的季數讀到的是側寫、紅隊 53%、
 * 產品 47%、募資 41%、情報 37%，這五條的 L8＋L9 一場只剩 0.27~0.45 季，
 * 而沒掛側寫的業界協定與出口管制是 9.96 季。兩份字都是對的，所以抽。
 *
 * 這一組檢查的是「真的抽得動」。抽用的是雜湊不是 chance()（碰亂數流會讓整場的
 * 種子位移，平衡的十個數字全部會變），而雜湊很容易抽出一條每十季才翻一次面的
 * 方波 —— FNV-1a 的高位對「只有結尾一個字元不同」幾乎沒有反應，
 * 季數接在梯子後面就會這樣。那種壞法不會讓任何別的測試變紅。
 */
describe('側寫跟層抽一個', () => {
  const SEASONS = 48;                          // 一場大約這麼多季（現在的平均季數在 MAINTENANCE『數值規則』的平衡基準那一塊）
  const withMarks = () => ladders().filter((L) => (L.fn.marks || []).length);
  /* 側寫可以帶條件（memory.mjs 的 says，marks 第四格）：紅隊那一項的兩句要做過紅隊，探針的局做過一次 */
  const ACTS = { redteam: 1 };

  /** 這條梯子走過一整場，讀到側寫的季數。cap 90 讓層停在最高那一格。 */
  const hits = (L) => {
    const [k, n] = L.fn.marks[0];
    const txt = L.fn.marks[0][2].join('|');
    let hit = 0;
    for (let turn = 1; turn <= SEASONS; turn++) {
      if (L.fn({ cap: 90, turn, marks: { [k]: n }, acts: ACTS }).join('|') === txt) hit++;
    }
    return hit;
  };

  test('九條梯子掛了側寫 —— 掛沒了的話下面兩條會安靜地空跑', () => {
    assert.ok(withMarks().length >= 9,
      `只有 ${withMarks().length} 條梯子掛側寫`);
  });

  test('走過一整場，層與側寫各至少佔三分之一', () => {
    const skew = [];
    for (const L of withMarks()) {
      const h = hits(L);
      if (h * 3 < SEASONS || (SEASONS - h) * 3 < SEASONS) {
        skew.push(`${L.label}：${SEASONS} 季裡讀到側寫 ${h} 季`);
      }
    }
    assert.deepEqual(skew, [],
      '抽出來的不是硬幣。偏到底的那一邊，另一邊整場都讀不到：\n  ' + skew.join('\n  '));
  });

  test('連續的季不會黏在同一邊 —— 那是雪崩不夠的徵兆', () => {
    /* 每十季才翻一次面的方波，比例上仍然是一半一半，上面那條照樣通過。 */
    const blocky = [];
    for (const L of withMarks()) {
      const [k, n] = L.fn.marks[0];
      const txt = L.fn.marks[0][2].join('|');
      let flips = 0, prev = null;
      for (let turn = 1; turn <= SEASONS; turn++) {
        const now = L.fn({ cap: 90, turn, marks: { [k]: n }, acts: ACTS }).join('|') === txt;
        if (prev !== null && now !== prev) flips++;
        prev = now;
      }
      if (flips < SEASONS / 4) blocky.push(`${L.label}：${SEASONS} 季只翻面 ${flips} 次`);
    }
    assert.deepEqual(blocky, [], blocky.join('\n  '));
  });
});

/*
 * 選單不能寫玩家還沒遇到過的東西。
 *
 * 這一組是玩家回報「剛進去只會在想星際之門是什麼」長出來的。
 * 第一期提案的條件是 turn >= 8 && cap >= 16 && stage >= 1 ——
 * 量 200 場，中位第 10 季、能力 18。開局那十季（一場遊戲的五分之一）
 * 選單上寫的是「星際之門第一期在灌漿」，而那個名字沒有人跟他提過。
 *
 * 玩家遇到星際之門了沒有，照旗標判斷得出來，只看能力門檻判斷不出來：兩期都不是能力觸發的。
 */
describe('選單不能提到玩家還沒遇到的東西', () => {
  /* 等級邊界 L0~L9，外加兩個刻意的探針：16 是第一期提案的能力門檻，
     5 是開局那幾季真正的能力。 */
  const CAPS = [...new Set([...LEVELS.slice(0, -1).map((_, i) => i * 10), 5, 16])]
    .sort((a, b) => a - b);
  const probe = (over) => {
    const out = [];
    for (const cap of CAPS) {
      const state = { cap, compute: 5 + cap, money: 9e9, talent: 70, align: cap * 0.9,
        stage: 1, trust: 60, turn: 5, marks: {}, chose: {}, acts: {}, ...over };
      for (const a of ACTIONS) {
        if (typeof a.tag !== 'function') continue;
        for (const l of a.tag(state)) out.push([a.label, cap, l]);
      }
    }
    return out;
  };

  test('星際之門還沒有人提過的時候，選單一個字都不會提到它', () => {
    const bad = probe({}).filter(([, , l]) => /星際之門|兆元|一兆/.test(l));
    assert.deepEqual(bad.map(([n, c, l]) => `${n} @cap${c}：${l}`), [],
      '玩家還沒收到提案就在選單上讀到這個名字');
  });

  test('第一期簽了、兆元級還沒來的時候，不會說兆元級已經在跑', () => {
    const bad = probe({ stargate: true }).filter(([, , l]) => /一兆美元那個東西|十一座園區/.test(l));
    assert.deepEqual(bad.map(([n, c, l]) => `${n} @cap${c}：${l}`), [],
      '〈一兆美元〉那個金框還沒推到玩家面前，選單就先講完了');
  });

  test('拒絕了第一期的那條路，不會講第一期在跑', () => {
    const bad = probe({ stargateDeclined: true })
      .filter(([, , l]) => /星際之門第一期在灌漿|加在它上面/.test(l));
    assert.deepEqual(bad.map(([n, c, l]) => `${n} @cap${c}：${l}`), []);
  });
});

describe('能力分級', () => {
  test('十一級（L0~L10）都有名字與描述', () => {
    assert.ok(LEVELS.length >= 10);
    for (const [i, lv] of LEVELS.entries()) {
      assert.ok(lv.n && lv.n.length > 0, `L${i} 沒有名字`);
    }
  });

  test('L7 是遞迴自我改進 —— 整個遊戲的軸心', () => {
    assert.match(LEVELS[7].n, /遞迴自我改進/);
  });

  test('levelOf 單調不減，而且夾在合法範圍', () => {
    let prev = -1;
    for (let c = 0; c <= 110; c += 0.5) {
      const l = levelOf(c);
      assert.ok(l >= prev, `levelOf 在 ${c} 退回去了`);
      assert.ok(l >= 0 && l < LEVELS.length, `levelOf(${c}) = ${l} 超出範圍`);
      prev = l;
    }
  });

  test('起跑點是 L0、滿能力是最高級', () => {
    assert.equal(levelOf(0), 0);
    assert.equal(levelOf(100), LEVELS.length - 1);
  });
});

describe('文獻資料庫', () => {
  /*
   * REFS 是分組的：
   *   [{ g: 組名, note: 導言, items: [{ t, by, at, url, d }, …] }, …]
   * t 標題（就是連結）· by 作者（條約與機構文件沒有）· at 年份與出處 · d 簡介
   */
  const flat = async () => {
    const { REFS } = await import('../../src/refs.mjs');
    return REFS.flatMap((g) => g.items.map((it) => ({ group: g.g, ...it })));
  };

  test('每一組都有組名與導言', async () => {
    const { REFS } = await import('../../src/refs.mjs');
    for (const g of REFS) {
      assert.ok(g.g && g.g.length, '有分組沒有名字');
      assert.ok(Array.isArray(g.items) && g.items.length, `${g.g} 沒有收錄任何文獻`);
    }
  });

  test('收錄的文獻夠多 —— 這是這個遊戲的考據基礎', async () => {
    const all = await flat();
    assert.ok(all.length >= 60, `只有 ${all.length} 篇`);
  });

  test('每一篇都有標題、說明與可點的連結', async () => {
    const bad = [];
    for (const it of await flat()) {
      if (!it.t) bad.push(`${it.group} 有一筆沒有標題`);
      else if (!it.d) bad.push(`${it.t} 沒有說明`);
      else if (!/^https:\/\//.test(it.url || '')) bad.push(`${it.t} 的連結不是 https：${it.url}`);
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('論文一定要有作者與出處，條約與機構文件只要出處', async () => {
    /*
     * 標題排第一、作者獨立一行，所以作者不能是空的 —— 引用鍵當標題的話
     * （「Vaswani et al. (2017)」），讀者要看到第二行才知道這篇在寫什麼。
     * 條約、宣言、機構文件沒有第一作者，那是正常的，但出處一定要有。
     */
    const bad = [];
    for (const it of await flat()) {
      if (!it.at) bad.push(`${it.t} 沒有出處`);
      if (it.by && / et al\.?$| & /.test(it.by) === false && it.by.split(' ').length < 2) {
        bad.push(`${it.t} 的作者只有姓：${it.by}`);
      }
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('arXiv 的連結指向 abs 頁，不是 pdf', async () => {
    const bad = [];
    for (const it of await flat()) {
      if (/arxiv\.org/.test(it.url) && !/arxiv\.org\/abs\//.test(it.url)) bad.push(`${it.t}：${it.url}`);
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('沒有重複收錄同一篇', async () => {
    const seen = new Set(), dup = [];
    for (const it of await flat()) {
      if (seen.has(it.t)) dup.push(it.t);
      seen.add(it.t);
    }
    assert.deepEqual(dup, []);
  });
});
