import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SRC_DIR } from '../helpers.mjs';

/*
 * 公司地位：它衡量的是「世界有多在乎你」，不是「你戶頭裡有多少錢」。
 *
 * 現實的錨：前幾年的 OpenAI 與 Anthropic 都是純燒錢的，沒有人因此覺得
 * 他們不重要；大家在乎的是模型能做到什麼。一個能解決費爾茲獎等級問題、
 * 能改善十幾億人糧食問題的模型，有沒有商業化並不影響它有多重要。
 *
 * 所以地位 = 能力 + 信任 + 人才，三項都是 0~100 的屬性，沒有金額。
 */
const { STAGES } = await import('../../src/core/tables.mjs');
const { statureOf } = await import('../../src/opinion.mjs');
const { newGame, COMPANIES, DIFFS } = await import('../../src/state.mjs');

/** checkStage 的判定規則，照同一條另寫一份 —— 測的是玩家真的會落在哪一階。 */
const stageOf = (v) => {
  let st = 0;
  for (let i = 0; i < STAGES.length; i++) if (v >= STAGES[i].at) st = i;
  return st;
};

/*
 * 這裡刻意用純物件而不是 makeState()：要測的是「statureOf 只看這幾個欄位」，
 * 所以探針本身就不該有別的欄位。代價是萬一它讀了別的東西會得到 undefined，
 * 算出 NaN —— 所以下面第一條先確認算出來的是有限的數。
 */
const st = (o) => statureOf({ cap: 50, trust: 50, talent: 50, money: 0, ...o });

describe('地位的量表', () => {
  test('算得出有限的分數，而且落在 0 ~ 120', () => {
    for (const cap of [0, 5, 20, 50, 80, 100]) {
      for (const trust of [0, 50, 100]) {
        for (const talent of [0, 50, 100]) {
          const v = st({ cap, trust, talent });
          assert.ok(Number.isFinite(v), `cap ${cap} / 信任 ${trust} / 人才 ${talent} 算出 ${v}`);
          assert.ok(v >= 0 && v <= 120, `cap ${cap} 算出 ${v}，量表是 0~120`);
        }
      }
    }
  });

  test('STAGES 是一條嚴格遞增、從 0 開始的梯子', () => {
    assert.equal(STAGES[0].at, 0);
    for (let i = 1; i < STAGES.length; i++) {
      assert.ok(STAGES[i].at > STAGES[i - 1].at,
        `STAGES[${i}] 的門檻 ${STAGES[i].at} 沒有比前一階高`);
    }
  });

  test('滿分的公司走得到最後一階，開局的公司在第 0 階', async () => {
    assert.equal(stageOf(st({ cap: 100, trust: 100, talent: 100 })), STAGES.length - 1);
    const state = newGame(COMPANIES[1], DIFFS.normal);
    assert.equal(stageOf(statureOf(state)), 0,
      '開局就升階的話，第一階那一頁的「有人第一次把你們寫進標題」是假的');
  });
});

describe('地位不是用錢買的', () => {
  test('現金跨八個量級，地位分數一分都不能動', () => {
    /* 0 到 $1000T：涵蓋車庫期到 L9 的整條幣值曲線 */
    const MONEY = [0, 50, 400, 800, 5e3, 1e5, 1e7, 1e9];
    const bad = [];
    for (const cap of [5, 20, 35, 50, 65, 80, 95]) {
      for (const trust of [10, 45, 80]) {
        for (const talent of [20, 55, 90]) {
          const base = st({ cap, trust, talent, money: 0 });
          for (const money of MONEY) {
            const v = st({ cap, trust, talent, money });
            if (v !== base) {
              bad.push(`cap ${cap} / 信任 ${trust} / 人才 ${talent}：$${money}M 時是 ${v}，沒錢時是 ${base}`);
            }
          }
        }
      }
    }
    assert.deepEqual(bad.slice(0, 5), [],
      '地位是「世界有多在乎你」，不是餘額：\n  ' + bad.slice(0, 5).join('\n  ') +
      (bad.length > 5 ? `\n  （共 ${bad.length} 組）` : ''));
  });

  test('負的現金也不能扣分 —— 燒錢的公司不會因此變得沒人在乎', () => {
    assert.equal(st({ money: -5e4 }), st({ money: 0 }));
  });

  test('一家不商業化、但模型極強的公司，走得到最後一階', () => {
    /*
     * 這是設計意圖，直接寫成斷言：
     * 錢包是空的、對外沒有產品，但模型強到能解掉幾十年的難題 ——
     * 這樣的公司就是文明的中心，這不是副作用，這是重點。
     */
    assert.equal(stageOf(st({ cap: 92, trust: 70, talent: 80, money: 0 })), STAGES.length - 1);
  });

  test('一家現金滿手、模型很弱的公司，停在最前面兩階', () => {
    const v = stageOf(st({ cap: 12, trust: 45, talent: 30, money: 2e6 }));
    assert.ok(v <= 1, `只有錢的公司爬到了第 ${v} 階「${STAGES[v].n}」`);
  });
});

describe('三個來源的配重', () => {
  const span = (k) => st({ [k]: 100 }) - st({ [k]: 0 });

  test('能力是主幹 —— 它一個人要比信任加人才加起來更重', () => {
    assert.ok(span('cap') > span('trust') + span('talent'),
      `能力 ${span('cap')}、信任 ${span('trust')}、人才 ${span('talent')}`);
  });

  test('三項都是單調遞增的', () => {
    for (const k of ['cap', 'trust', 'talent']) {
      let prev = -Infinity;
      for (let v = 0; v <= 100; v += 5) {
        const cur = st({ [k]: v });
        assert.ok(cur >= prev, `${k} 從 ${v - 5} 到 ${v} 的時候地位掉了`);
        prev = cur;
      }
    }
  });

  test('同樣的能力，沒人信任又留不住人的公司要低兩階以上', () => {
    /*
     * 現金項拿掉之後，信任與人才是地位上僅剩的兩條非能力槓桿。
     * 它們如果只值十幾分，這兩句話在機制上就沒有重量 ——
     * 那等於地位就是能力換算表，中間那兩欄是裝飾。
     */
    const bad = [];
    for (const cap of [20, 30, 40, 50, 60, 70, 80]) {
      const lo = stageOf(st({ cap, trust: 0, talent: 0 }));
      const hi = stageOf(st({ cap, trust: 100, talent: 100 }));
      if (hi - lo < 2) bad.push(`能力 ${cap}：最差 ${lo} 階、最好 ${hi} 階，只差 ${hi - lo}`);
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });
});

describe('0 ~ 100 的分數不准用會隨紀元長大的量來算', () => {
  /*
   * 掃全部同類，不只掃 statureOf。
   *
   * 這一類函式是「把狀態壓成一個固定上限的分數」。固定上限碰上一個
   * 指數成長的輸入，結果一定是：前幾季有鑑別度，之後永遠滿格。
   * 那一項看起來還在，實際上已經變成常數，而且不會有任何錯誤訊息。
   *
   * 計數（事故、掩蓋、公開報告）不在禁止之列 —— 它們不隨紀元長大。
   */
  const SCORES = [['opinion.mjs', 'statureOf'], ['derive.mjs', 'credibility'], ['derive.mjs', 'readiness']];
  const BANNED_FIELDS = ['money', 'lastRevenue', 'revQ', 'compute', 'buildPer', 'debt'];
  const BANNED_CALLS = ['eraInflation', 'spendInflation', 'revenueInflation', 'giftInflation',
                        'smallSpendInflation', 'wageInflation', 'valuation', 'trainCost', 'usd'];

  test('statureOf / credibility / readiness 都只讀 0~100 的屬性', () => {
    const bad = [];
    for (const [file, name] of SCORES) {
      const src = fs.readFileSync(path.join(SRC_DIR, file), 'utf8');
      const re = new RegExp('(?:export (?:function|const) ' + name + ')[\\s\\S]*?(?=\\n(?:export|/\\*|$))');
      const m = re.exec(src);
      assert.ok(m, `在 ${file} 裡找不到 ${name}，探針壞了`);
      const body = m[0].replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      for (const f of BANNED_FIELDS) {
        if (new RegExp('\\bstate\\.' + f + '\\b').test(body)) bad.push(`${name} 讀了 state.${f}`);
      }
      for (const c of BANNED_CALLS) {
        if (new RegExp('\\b' + c + '\\s*\\(').test(body)) bad.push(`${name} 呼叫了 ${c}()`);
      }
    }
    assert.deepEqual(bad, [],
      '固定上限的分數碰上指數成長的輸入，那一項遲早變成常數：\n  ' + bad.join('\n  '));
  });
});
