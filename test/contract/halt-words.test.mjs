import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeState } from '../helpers.mjs';

/*
 * 第 41 條兩份授權單的結果頁第一句點明送回前花了幾分鐘；轉了而通報是真的那一頁不寫十一億，瑞德那一則不寫年份，四天工作制第三項不寫十一次。
 *
 *   G1  授權單送回之後的九頁：第一句照舊以送回的時間開頭（三點二十六分、四點十五分），中間多了點明那幾分鐘的半句
 *       （開頭不再是「…分，授權單送回值班室」接後半句），授權單送回值班室那一段還在
 *   G2  轉了而通報是真的那一頁不寫死「十一億美元」，{cost} 換掉了；四家與曙光計畫各畫一次
 *   G3  瑞德那一則（頭銜、錯過那一句、信、內文、請她來之後）不寫具體年份與「八年」；四天工作制第三項的說明不寫「十一次」「兩年」
 * 新換上的那幾句的字是設計定的，這一檔不逐字比那幾句，只檢查 G1～G3 列的那幾件。
 */

await import('../../src/registry.mjs');
const { haltHoldPage, haltPressPage, selfResultPage } = await import('../../src/storylines/accord.mjs');
const { REID } = await import('../../src/storylines/reid.mjs');
const { MINOR_EXTRA3 } = await import('../../src/events/event-pack-3.mjs');

const HALT_OLD = '三點二十六分，授權單送回值班室';
const SELF_OLD = '四點十五分，授權單送回值班室';

describe('授權單、十一億、瑞德、十一次', () => {
  test('G1 九頁結果頁的第一句點明那幾分鐘', async () => {
    const state = await makeState();
    const firsts = [];
    for (const rival of [...state.rivals, state.dawn]) {
      for (const real of [true, false]) {
        firsts.push(['轉了', haltPressPage(state, rival, { drop: 10, rg: 5, real }).body[0]]);
        if (rival !== state.dawn) firsts.push(['沒轉', haltHoldPage(rival, real).body[0]]);
      }
    }
    for (const [kind, line] of firsts) {
      assert.ok(line.startsWith('三點二十六分') && line.includes('授權單送回值班室'), kind + '：' + line);
      assert.ok(!line.startsWith(HALT_OLD), kind + ' 還是原本那一句：' + line);
    }
    for (const kind of ['halted', 'forced', 'kept']) {
      const line = selfResultPage(kind, { drop: 5 }).body[0];
      assert.ok(line.startsWith('四點十五分') && line.includes('授權單送回值班室'), kind + '：' + line);
      assert.ok(!line.startsWith(SELF_OLD), kind + ' 還是原本那一句：' + line);
    }
  });

  test('G2 轉了而通報是真的那一頁不寫死十一億美元', async () => {
    const state = await makeState();
    for (const rival of [...state.rivals, state.dawn]) {
      const text = haltPressPage(state, rival, { drop: 10, rg: 5, real: true }).body.join('\n');
      assert.ok(!text.includes('十一億') && !text.includes('{cost}'), rival.name + '：' + text);
    }
  });

  test('G3 瑞德不寫具體年份與八年；四天工作制第三項不寫十一次', () => {
    const reid = [REID.honor, REID.miss, ...REID.body, ...REID.after].join('\n');
    assert.ok(!/\d{4}/.test(reid) && !reid.includes('八年'), '瑞德那一則還寫具體年數：\n' + reid);
    const fourDay = MINOR_EXTRA3.find((one) => one.id === 'four_day');
    assert.ok(fourDay, '找不到 four_day');
    const tag = fourDay.opts[2].tag;
    assert.ok(!tag.includes('十一次') && !tag.includes('兩年'), '四天工作制第三項：' + tag);
  });
});
