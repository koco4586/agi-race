import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../helpers.mjs';

/*
 * 開局那一格的契約：`newGame(company, diff)` 造出來的 state 帶著那一格的兩樣東西。
 *
 *   fx       起始加成，`newGame` 自己套。真人玩、`--sim`、`--audit`、`--preview`
 *            都經過 `newGame`，所以四條路玩到的是同一個開局。fx 也可以改對手的初值
 *            （台北那一格：Heliacal、Signatory 的能力與對齊），套的時候 `state.rivals` 已經造好，
 *            所以探針帶一份 `newRivals` 的通用初值
 *   origin   那一格的 `key`。開場那一頁（`intro.mjs`）拿它回 `COMPANY_BY_KEY` 查 `tag`
 */

const { newGame, newRivals, COMPANIES, DIFFS } = await load('state.mjs');

/** 一格背景帶來的差：拿它跟「同一格但不套 fx」比。 */
const base = (diff) => ({
  money: diff.money, compute: 5, talent: 30, trust: 45, board: 65, cap: 5, align: 4,
});
/** fx 的探針：基準值加上一份通用的對手初值（newGame 套 fx 的時候對手已經在 state 上） */
const probeOf = (diff) => ({ ...base(diff), rivals: newRivals(diff.agg) });

describe('開局背景的起始加成', () => {
  test('四格的 fx 都被 newGame 套上去了', () => {
    for (const co of COMPANIES) {
      const b = base(DIFFS.normal);
      const probe = probeOf(DIFFS.normal);
      co.fx(probe);                       // 這一格宣稱它改了什麼
      const g = newGame(co, DIFFS.normal); // newGame 造出來的實際長相

      const moved = Object.keys(b).filter((k) => probe[k] !== b[k]);
      assert.ok(moved.length > 0, `${co.label} 的 fx 一個欄位都沒動，那它存在的意義是什麼`);

      for (const k of moved) {
        assert.equal(g[k], probe[k],
          `${co.label}：${k} 應該是 ${probe[k]}（基準 ${b[k]} 加上這一格的 fx），實際 ${g[k]}`);
      }
      assert.deepEqual(g.rivals, probe.rivals, `${co.label}：對手的初值應該是通用初值加上這一格的 fx`);
    }
  });

  test('沒被 fx 動到的欄位維持基準值', () => {
    for (const co of COMPANIES) {
      const b = base(DIFFS.normal);
      const probe = probeOf(DIFFS.normal);
      co.fx(probe);
      const g = newGame(co, DIFFS.normal);
      for (const k of Object.keys(b)) {
        if (probe[k] === b[k]) {
          assert.equal(g[k], b[k], `${co.label}：${k} 沒有人動它，不該從 ${b[k]} 變成 ${g[k]}`);
        }
      }
    }
  });

  test('四格互不相同 —— 不然開局四選一是假的', () => {
    const shapes = COMPANIES.map((co) => {
      const g = newGame(co, DIFFS.normal);
      return [g.money, g.compute, g.talent, g.trust, g.board].join('/');
    });
    assert.equal(new Set(shapes).size, COMPANIES.length,
      `四格造出來的起始資源有重複的：${shapes.join('　')}`);
  });
});

describe('開局那一格的 key', () => {
  test('每一格都有 key，互不重複，是小寫 ASCII 識別字', () => {
    const keys = COMPANIES.map((co) => co.key);
    keys.forEach((k, i) => {
      assert.ok(typeof k === 'string' && /^[a-z][a-z0-9_]*$/.test(k),
        `COMPANIES[${i}]（${COMPANIES[i].label}）的 key 是 ${k}，要是小寫 ASCII 識別字`);
    });
    assert.equal(new Set(keys).size, keys.length, `key 有重複的：${keys.join('、')}`);
  });

  test('newGame 把那一格的 key 寫進 state.origin', () => {
    for (const co of COMPANIES) {
      assert.equal(newGame(co, DIFFS.normal).origin, co.key,
        `${co.label}：state.origin 應該是 ${co.key}`);
    }
  });
});
