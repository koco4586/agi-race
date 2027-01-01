/*
 * 平衡回歸。
 *
 * 這是這個專案唯一沒辦法用單元測試檢查的東西 —— 平衡是一整場遊戲的湧現結果，
 * 不是任何一個函式的回傳值。所以做法是：固定種子跑一批完整的遊戲，
 * 把結果壓在「設計意圖」的區間裡。
 *
 * 區間寫的是設計意圖，不是現在的數字，而且比實測留出餘裕：
 * 「加一個事件」不該弄紅它，「把經濟曲線改壞」要。
 * 要逐位元比對的精確值去跑 tools/balance.mjs —— 那支是儀器，這一份是護欄。
 *
 * 跑三段各 300 場（種子 1~300 / 301~600 / 601~900），跟 tools/balance.mjs 的三段是同一批場次。
 * 區間判三段的平均（各段 300 場等權，按場算的項就是 900 場的平均）；
 * 逐場的斷言對 900 場每一場都成立，比例的斷言用合併的 900 場判。
 *
 * 樣本要大到護欄解析得出來，否則量到的是抽樣雜訊，不是漂移。按場算的結局比例，每一項的抽樣誤差是它自己在
 * 900 場的二項標準誤 sqrt(p(1−p)/900)，p 取三段的平均。
 *
 * 十個數字現在是多少、每一項離區間的界多遠、結局那四項各是幾把尺，在 MAINTENANCE.md 的『數值規則』
 * 平衡基準那一小節：那一塊是一鍵檢查（npm run check）完整那一次產的，數就是這一支跑完三段之後印的
 * （test/helpers.mjs 的 tenNumbers 算，跟 tools/balance.mjs 印的是同一支）；區間欄讀的是下面寫的 balance-bands.json。
 * 這裡不另寫一份：另寫的那一份動到模擬就鏽，而且沒有東西會紅。
 *
 * 區間的界只准收緊：數字撞到界的時候，把區間開寬測試就綠了，那條界也就什麼都檢查不到。
 *   BB1  這一次判的界，跟旁邊 balance-bands.json 記下來的比：放寬了一個、少判了一項，都紅
 * 要改的只有 band( 那一行：收緊一個界、多判一項，改完跑 npm run check -- --write，記下來的那一份照這一次判的重寫；
 * 只有改一項的名字要另外手改，那一份裡同一行的名字也換掉。放寬的 BB1 不過，那一份就不寫。
 * 不走 band( 直接斷言的（每一場的季數上下限、至少六種結局、不超過一半這一類），把數放寬 BB1 看不到。
 *
 * 規矩「平衡的區間只准收緊」：這一支是家，檢查它的是 BB1。
 */
import { test, describe, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { enableAuto, playBatch, tenNumbers } from '../helpers.mjs';

enableAuto();                       // 必須早於任何 src 的 import

await import('../../src/registry.mjs');
const { RECKLESS_FROM, actCount } = await import('../../src/memory.mjs');

const SEEDS = [1, 301, 601];        // 三段的起始種子
const N = 300;                      // 一段的場數；三段約二十五秒
let segs;                           // 三段各自的 playBatch
let games;                          // 三段合併的 900 場
const tally = {};                   // 合併的 900 場，各結局幾場
before(async () => {
  segs = [];
  for (const seed of SEEDS) segs.push(await playBatch(N, seed));
  games = segs.flatMap((seg) => seg.games);
  for (const g of games) tally[g.ending] = (tally[g.ending] || 0) + 1;
}, { timeout: 120000 });

/* 一項在三段各算一次，取三段的平均。 */
const mean = (f) => segs.reduce((a, seg) => a + f(seg), 0) / segs.length;
/* 按場平均的項（f 讀一場的終局 state），取三段的平均。 */
const avg = (f) => mean((seg) => seg.avg(f));
/* 合併的 900 場裡，pred 成立的場次佔幾成（0~1）。 */
const share = (pred) => games.filter(pred).length / games.length;

const judged = [];                  // 這一次判過的每一項與它的界，BB1 拿來對記下來的
const band = (name, value, lo, hi) => {
  judged.push({ name, lo, hi });
  assert.ok(value >= lo && value <= hi,
    `${name} 是 ${typeof value === 'number' ? value.toFixed(1) : value}，設計區間是 ${lo} ~ ${hi}`);
};

describe('一場遊戲的長度', () => {
  test('平均 44 ~ 52 季 —— 太短沒有故事，太長會累', () => {
    band('平均季數', avg((s) => s.turn), 44, 52);
  });

  test('沒有任何一場短於十季或長於八十季', () => {
    for (const g of games) {
      assert.ok(g.s.turn >= 10 && g.s.turn <= 80, `seed 的季數是 ${g.s.turn}`);
    }
  });
});

describe('資金壓力', () => {
  test('前期不能寬裕 —— 種子期是燒錢的，不是印鈔的', () => {
    /* 開場的跑道不能長到「前幾季等於沒有選擇」。現值不抄在這裡（動到模擬就鏽）：種子 1~300 那一段印在
       --sim 300 的各級緊繃比例，那幾張表怎麼讀在 MAINTENANCE.md『數值規則』的平衡基準那一小節。 */
    const pct = mean((seg) => {
      const early = seg.games.reduce((a, g) => a + ((g.s.lvT || {})[0] || 0), 0);
      const earlyQ = seg.games.reduce((a, g) => a + ((g.s.lvQ || {})[0] || 0), 0);
      return earlyQ ? early / earlyQ * 100 : 0;
    });
    band('L0 的緊繃季度佔比', pct, 5, 22);
  });

  test('緊繃季度 11% ~ 18% —— 錢要不夠花，但不能一直不夠', () => {
    band('緊繃季度佔比', mean((seg) => seg.tightPct), 11, 18);
  });

  test('連一次訓練都付不出來的季度 5% ~ 11%', () => {
    band('付不出訓練的季度', mean((seg) => seg.brokePct), 5, 11);
  });

  test('破產 0% ~ 12% —— 緊是張力，死太多是懲罰', () => {
    band('破產率', mean((seg) => seg.pct('BANKRUPT')), 0, 12);
  });

  test('被開除 0% ~ 10%', () => {
    band('被開除率', mean((seg) => seg.pct('FIRED')), 0, 10);
  });
});

describe('結局分布', () => {
  /* 上界跟下面那條「沒有任何單一結局超過一半」是同一條線。三段的平均離它多遠，在 MAINTENANCE.md『數值規則』
     平衡基準那一小節的離界表（不抄在這裡：動到模擬就鏽）。 */
  test('UNITED（全球共管）28% ~ 50% —— 最好的那條路要走得到，但不能是預設', () => {
    band('UNITED', mean((seg) => seg.pct('UNITED')), 28, 50);
  });

  test('RIVAL_DOOM（對手先到）24% ~ 44% —— 競賽的壓力要真的在', () => {
    band('RIVAL_DOOM', mean((seg) => seg.pct('RIVAL_DOOM')), 24, 44);
  });

  test('ALIGNED（自己安全抵達）2% ~ 22%', () => {
    /* 區間開得寬，因為這一格會跟著 UNITED 蹺蹺板：談得成的場次多，
       就有人不必自己一個人走完。 */
    band('ALIGNED', mean((seg) => seg.pct('ALIGNED')), 2, 22);
  });

  test('至少出現六種不同的結局 —— 結局不能收斂成一兩種', () => {
    const kinds = Object.keys(tally).length;
    assert.ok(kinds >= 6, `只出現了 ${kinds} 種結局：${Object.keys(tally).join('、')}`);
  });

  test('沒有任何單一結局超過一半', () => {
    for (const [k, n] of Object.entries(tally)) {
      assert.ok(n / games.length <= 0.5, `${k} 佔了 ${Math.round(n / games.length * 100)}%`);
    }
  });
});

describe('終局狀態', () => {
  test('平均終局能力 84 ~ 99 —— 大多數場次要走到前沿', () => {
    band('終局能力', avg((s) => s.cap), 84, 99);
  });

  test('平均終局對齊 74 ~ 95', () => {
    band('終局對齊', avg((s) => s.align), 74, 95);
  });

  test('對齊平均落後能力，但沒有崩掉', () => {
    const gap = avg((s) => s.cap - s.align);
    band('能力與對齊的落差', gap, 2, 18);
  });

  test('平均事故 4 ~ 11 次 —— 不能零事故，也不能每季出事', () => {
    band('平均事故', avg((s) => s.incidents), 4, 11);
  });
});

describe('全球共管', () => {
  /* 不簽的場數不抄在這裡（動到模擬就鏽）：--sim 300 的全球共管那一行印種子 1~300 那一段的，
     讀法在 MAINTENANCE.md『數值規則』的平衡基準那一小節 */
  test('沒有一場到 100 後沒被問過', () => {
    /*
     * 進度到 100 由玩家決定簽不簽，拒簽是合法結局。檢查的是「滿格卻沒有人問」：
     * 結束時進度 100 而沒簽的每一場都問過，簽成過（pact 有值）的每一場也都問過 ——
     * 簽只有一條路，先問。拒簽的場次另外數出來，一場都沒有就是那一頁沒有接上。
     */
    const refused = games.filter((g) => g.s.accordRefused).length;
    const unasked = games.filter((g) => g.s.accord >= 100 && !g.s.united && !g.s.accordAsked);
    assert.equal(unasked.length, 0,
      `${unasked.length} 場結束時進度 100、沒簽，也沒被問過（不簽 ${refused} 場）`);
    const signedUnasked = games.filter((g) => g.s.pact && !g.s.accordAsked);
    assert.equal(signedUnasked.length, 0,
      `${signedUnasked.length} 場簽成過卻沒被問過（不簽 ${refused} 場）`);
    assert.ok(refused > 0, `三段合併不簽 ${refused} 場`);
  });

  test('談判桌上的事件一場平均看得到 3.5 ~ 6 個', () => {
    const ids = ['talkNoRecord', 'talkTheirAsk', 'talkRivalIn',
                 'talkWeights', 'talkDefense', 'talkLeak'];
    const perGame = mean((seg) => seg.games.reduce((a, g) =>
      a + ids.filter((k) => g.s.seen[k]).length, 0) / seg.n);
    band('每場看到的談判事件', perGame, 3.5, 6);
  });

  test('簽成的場次落在三成五到六成 —— 談得成，但要談', () => {
    band('簽成率', mean((seg) => seg.games.filter((g) => g.s.pact).length / seg.n * 100), 35, 60);
  });
});

describe('內容覆蓋率', () => {
  test('一場平均看得到 2.5 ~ 5 位傳奇研究員', () => {
    band('每場傳奇人數', avg((s) => Object.keys(s.legends || {}).length), 2.5, 5);
  });

  test('九成以上的場次至少觸發過一個歷史級金框', () => {
    const withGold = share((g) => (g.s.timeline || []).some((e) => e.kind === 'historic'));
    assert.ok(withGold >= 0.9, `只有 ${Math.round(withGold * 100)}% 的場次看到金框`);
  });

  test('全球共管的談判至少有四分之一的場次走到簽署', () => {
    const signed = share((g) => g.s.pact);
    assert.ok(signed >= 0.25, `只有 ${Math.round(signed * 100)}% 的場次簽成共管`);
  });
});

describe('彩虹級的那一位在照片那一頁演過之後才來', () => {
  /* 三段合併的每一場帶上種子。 */
  const bySeed = () => games.map((g, i) => ({ s: g.s, seed: SEEDS[Math.floor(i / N)] + (i % N) }));
  /* 他來過：那一頁演過（state.legendMet 記了到來那一季），合作或婉拒都算 */
  const came = (s) => !!s.legendMet && s.legendMet.jdean !== undefined;
  const gift = (s) => s.cancerGift >= 2;
  /* 信那一季：流水帳的 paed_onc 列；newGame 從 2026 年第 1 季、turn 0 起算 */
  const letterTurn = (s) => {
    const row = (s.ledger || []).find((x) => x.id === 'paed_onc');
    return row ? (row.y - 2026) * 4 + (row.q - 1) : '沒有';
  };
  const show = ({ s, seed }) => `種子 ${seed}：信 ${letterTurn(s)}、照片 ${s.cancerPhotoTurn}、`
    + `到來 ${came(s) ? s.legendMet.jdean : '沒有'}、最後一季 ${s.turn - 1}`;

  test('他來過的每一場，到來那一季都是照片那一頁的兩季之後；至少一場來過', () => {
    const off = bySeed().filter(({ s }) => came(s) && s.legendMet.jdean !== s.cancerPhotoTurn + 2).map(show);
    assert.deepEqual(off, []);
    assert.ok(bySeed().some(({ s }) => came(s)), '三段合併一場都沒有來過');
  });

  test('選了無償、照片演過、局走到照片兩季之後的每一場，他都來過', () => {
    /* 終局的 state.turn 是最後一次 advance() 之後的值，最後一季是它的前一個 turn */
    const off = bySeed()
      .filter(({ s }) => gift(s) && s.cancerPhotoTurn >= 0 && s.turn - 1 >= s.cancerPhotoTurn + 2 && !came(s))
      .map(show);
    assert.deepEqual(off, []);
  });

  test('選了無償的場次裡，他來過的至少九成五', () => {
    /* 上面兩條在照片一次都沒記到的時候是空集合，這一條檢查的就是那一種。量到幾場不抄在這裡（動到模擬就鏽），
       紅的時候訊息印兩個場數 */
    const gifted = games.filter((g) => gift(g.s));
    const joined = gifted.filter((g) => came(g.s)).length;
    assert.ok(gifted.length > 0 && joined / gifted.length >= 0.95,
      `選了無償 ${gifted.length} 場，他來過 ${joined} 場`);
  });
});

describe('魯莽玩家的旗標', () => {
  test('每一場終局的 reckless 是布林，而且對得上最後一次重算那一季的 turn 與對齊研究次數', () => {
    /* 終局的 state.turn 是最後一次 advance() 之後的值，最後一次重算在它的前一個 turn */
    const off = games.map((g, i) => ({ g, seed: SEEDS[Math.floor(i / N)] + (i % N) }))
      .filter(({ g }) => typeof g.s.reckless !== 'boolean'
        || g.s.reckless !== (g.s.turn - 1 >= RECKLESS_FROM && actCount(g.s, 'align') === 0))
      .map(({ g, seed }) => `種子 ${seed}：turn ${g.s.turn}、對齊研究 ${actCount(g.s, 'align')} 次、reckless ${g.s.reckless}`);
    assert.deepEqual(off, []);
  });

  /* 量到幾場不抄在這裡（動到模擬就鏽）：MAINTENANCE.md『數值規則』的平衡基準那一小節寫魯莽版那一段，
     紅的時候訊息印場數 */
  test('預設自動玩家終局魯莽的場次不超過 1%', () => {
    const n = games.filter((g) => g.s.reckless === true).length;
    assert.ok(n / games.length <= 0.01, `終局魯莽 ${n} 場（共 ${games.length} 場）`);
  });
});

/* 放在最後：前面每一條都跑過，judged 才是齊的。訊息接成一行，一鍵檢查只印第一行。
   過了才印兩行，一鍵檢查從 tap 收：這一次判的界（重寫 balance-bands.json 用）、三段各自的十個數字
   （跟 MAINTENANCE.md 平衡基準那一塊比，或寫回那一塊） */
test('BB1 平衡的區間只准收緊：沒有一個界比記下來的寬，一項也沒少', (t) => {
  const file = new URL('balance-bands.json', import.meta.url);
  assert.ok(fs.existsSync(file), '記下來的界那一份不見了：test/regression/balance-bands.json，沒有它就比不出哪一個界放寬了。'
    + '從 main 拿回來（git checkout main -- test/regression/balance-bands.json）；'
    + 'npm run check -- --write 不會補，也不要照現在寫的界自己重做一份');
  const kept = JSON.parse(fs.readFileSync(file, 'utf8'));
  const bad = [];
  for (const [name, [low, high]] of Object.entries(kept)) {
    const now = judged.filter((one) => one.name === name);
    if (!now.length) {
      bad.push(`「${name}」記著 ${low} ~ ${high}，這一次沒有判，要放回來`
        + '（只是改了名字的，把 test/regression/balance-bands.json 那一行的名字也換掉）');
    }
    for (const { lo, hi } of now) {
      if (!(lo >= low)) bad.push(`「${name}」的下界放寬了：記下來的是 ${low}，現在寫 ${lo}，要改回去`);
      if (!(hi <= high)) bad.push(`「${name}」的上界放寬了：記下來的是 ${high}，現在寫 ${hi}，要改回去`);
    }
  }
  assert.equal(bad.length, 0, bad.join('；') + '。平衡的區間只准收緊；數字撞到了界，先確定那一項會動是你有意的改動，'
    + '不是別的改動帶出來的副作用，是有意的也不把區間開寬');
  t.diagnostic('平衡的區間 ' + JSON.stringify(Object.fromEntries(judged.map(({ name, lo, hi }) => [name, [lo, hi]]))));
  t.diagnostic('平衡三段 ' + JSON.stringify(segs.map((seg, i) => tenNumbers(seg, SEEDS[i]))));
});
