import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SRC_DIR, srcFiles } from '../helpers.mjs';

/*
 * 字照能力等級表、不寫死代數。
 *
 *   L1  src 裡不寫死模型的代數與改版次數：「第 N 代模型」「在第 N 代的時候」「第 N 次改版」一處都沒有
 *       （遊戲記不得訓練到第幾代，state 裡沒有那個欄位；叢集、資料、星艦的「第 N 代」不在這條）
 *   L2  斷線二十六小時那一則的 kicker 與整段效果行不寫「實驗」，這一點是設計定的；Hassabis 那一句不寫「已經證明了它可以做研究」
 *       （做研究是能力等級 L4 的事，Hassabis 沒有等級門檻、第 8 季後就可能來）；能力等級 L2 的 assistant 標題不寫「自己做研究」（L4 的事）
 */

await import('../../src/registry.mjs');
const { HISTORICS_EXTRA } = await import('../../src/historics/historics-2.mjs');
const { MILESTONES } = await import('../../src/milestones.mjs');
const { REAL_LEGENDS } = await import('../../src/legends/real-people.mjs');

const GEN = /第[一二三四五六七八九十0-9 ]{1,3}代(模型|的時候)|第[一二三四五六七八九十0-9 ]{1,3}次改版/;

describe('能力等級與代數', () => {
  test('L1 src 不寫死模型的代數與改版次數', () => {
    const hits = [];
    for (const file of srcFiles()) {
      fs.readFileSync(path.join(SRC_DIR, file), 'utf8').split('\n').forEach((line, i) => {
        const m = GEN.exec(line);
        if (m) hits.push(file + ':' + (i + 1) + '　' + m[0]);
      });
    }
    assert.deepEqual(hits, [], '寫死的代數：\n  ' + hits.join('\n  '));
  });

  test('L2 斷線二十六小時那一則，kicker 與效果行都不寫「實驗」', () => {
    const quiet = HISTORICS_EXTRA.find((one) => one.id === 'quietHours');
    assert.ok(quiet, '找不到 quietHours');
    assert.ok(!quiet.kicker.includes('實驗'), 'kicker 還寫「實驗」：' + quiet.kicker);
    const fx = quiet.fx({ mood: 50, trust: 50, board: 50, money: 1e4, reg: 40, debt: 10 }).map(String).join(' ');
    assert.ok(!fx.includes('實驗'), '效果行還寫「實驗」：' + fx);
  });

  test('L2 Hassabis 到來那一頁不寫你們的模型已經證明能做研究', () => {
    const hassabis = REAL_LEGENDS.find((one) => one.id === 'hassabis');
    assert.ok(hassabis, '找不到 Hassabis');
    assert.ok(!hassabis.body.join('').includes('已經證明了它可以做研究'), 'Hassabis 那一頁還寫「你們已經證明了它可以做研究」');
  });

  test('L2 里程碑 assistant 的標題不寫自己做研究，那是能力等級 L4 的事', () => {
    const assistant = MILESTONES.find((one) => one.key === 'assistant');
    for (const kind of ['good', 'bad']) {
      assert.ok(!assistant[kind].title.includes('自己做研究'), 'assistant ' + kind + ' 的標題還寫自己做研究');
    }
  });
});
