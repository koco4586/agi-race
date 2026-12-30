import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, makeState } from '../helpers.mjs';

/*
 * 安全研究鏈（safety.mjs 的 checkSafetyChain）怎麼算點、怎麼走階。
 *
 *   門檻遞增      每一階要的點數比前一階多
 *   押一季算兩點  一季對齊研究或紅隊演練（alignInvest）抵兩個 mend 或 open ——
 *                 真的花掉一季，要比在事件裡選一個好選項重
 *   三個來源      押掉的季數 × 2、側寫裡的 mend 與 open 相加；open 跟 mend 一樣一點算一點
 *   一次一階      點數一次跨過好幾階，這一次也只走一階
 *   有盡頭        走完最後一階，點數再多也不再動 safetyTech
 *
 * 門檻不抄 SAFETY_CHAIN：檔案載入時對每一階用 mend 從 0 一點一點加，量出剛好走得動的那個數，
 * 走不動就是鏈尾。「停在第幾階」用 makeState({ safetyTech: lv }) 設。
 * 走階那一頁的 eventScreen 在無人值守下是空操作，所以 enableAuto() 要在任何模組載入之前。
 */
enableAuto();

const { checkSafetyChain } = await import('../../src/safety.mjs');

const LIMIT = 500;

/* 停在第 lv 階、帶著這些點數跑一次，回傳走了幾階。 */
async function advance(lv, { invest = 0, mend = 0, open = 0 } = {}) {
  const state = await makeState({ safetyTech: lv, alignInvest: invest, marks: { mend, open } });
  await checkSafetyChain(state);
  return state.safetyTech - lv;
}

/* 每一階剛好走得動的 mend 數，量到走不動為止（鏈走完了）。 */
const AT = [];
for (let lv = 0; lv < 50 && await advance(lv, { mend: LIMIT }); lv++) {
  let at = 0;
  while (!(await advance(lv, { mend: at }))) at++;
  AT.push(at);
}
/* 每一條先確認量得出門檻 —— 量不出來的話，下面的迴圈一圈都不跑，會安靜地綠。 */
const chain = () => {
  assert.ok(AT.length > 0, `mend 加到 ${LIMIT} 也走不動第 0 階 —— mend 沒有被算進點數`);
  return AT;
};

describe('安全研究鏈：點數與走階', () => {
  test('門檻一階比一階高', () => {
    const at = chain();
    for (let lv = 1; lv < at.length; lv++) {
      assert.ok(at[lv] > at[lv - 1], `第 ${lv} 階的門檻 ${at[lv]} 沒有比前一階的 ${at[lv - 1]} 高`);
    }
  });

  test('押一季算兩點：每一階要押的季數，正好是 mend 門檻的一半（無條件進位）', async () => {
    for (const [lv, at] of chain().entries()) {
      const need = Math.ceil(at / 2);
      assert.equal(await advance(lv, { invest: need }), 1, `第 ${lv} 階（門檻 ${at}）：押 ${need} 季走不動`);
      assert.equal(await advance(lv, { invest: need - 1 }), 0, `第 ${lv} 階（門檻 ${at}）：押 ${need - 1} 季就走動了`);
    }
  });

  test('三個來源相加：季數 × 2 + mend + open 剛好到門檻就走，差一點不走；open 跟 mend 一樣一點算一點', async () => {
    for (const [lv, at] of chain().entries()) {
      const invest = Math.floor(at / 4);
      const rest = at - invest * 2;
      const mend = Math.floor(rest / 2);
      const open = rest - mend;
      assert.equal(await advance(lv, { invest, mend, open }), 1, `第 ${lv} 階：${invest} 季 + mend ${mend} + open ${open} 走不動`);
      assert.equal(await advance(lv, { invest, mend, open: open - 1 }), 0, `第 ${lv} 階：差一點也走動了`);
      assert.equal(await advance(lv, { open: at }), 1, `第 ${lv} 階：open ${at} 走不動`);
      assert.equal(await advance(lv, { open: at - 1 }), 0, `第 ${lv} 階：open ${at - 1} 就走動了`);
    }
  });

  test('一次一階：點數一次跨過全部門檻，這一次也只走一階', async () => {
    for (const lv of chain().keys()) {
      assert.equal(await advance(lv, { invest: LIMIT, mend: LIMIT, open: LIMIT }), 1, `第 ${lv} 階一次走了不只一階`);
    }
  });

  test('有盡頭：走完最後一階，點數再多也不再動 safetyTech', async () => {
    assert.equal(await advance(chain().length, { invest: LIMIT, mend: LIMIT, open: LIMIT }), 0);
  });
});
