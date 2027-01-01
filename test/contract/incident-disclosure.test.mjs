import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, makeState } from '../helpers.mjs';

enableAuto();                       // 必須早於任何 src 的 import

/*
 * 「你要怎麼處理？」那個三選一，是玩家唯一能把一次事故變成一份公開報告的地方，
 * 而 credibility() 把公開過的事故從一次扣 4 折成扣 1.5。
 *
 * 分界線是「這件事外面知不知道」，不是「嚴不嚴重」：
 *   該給 —— 事故（tier 1 ~ 3）、瀕臨災難（攔下它的是別人家的風控，
 *           只有會議室裡那幾個人知道）。
 *   不給 —— 掩蓋外洩（已經上頭版）、第三方評估報告（別人發表的）、
 *           饋贈的帳單（訴狀與調查報告都已經送達）、能力里程碑（自動觸發的）。
 *
 * tier 1 不是每一次都問：第一次一定問，之後只在 coverups >= 1 的時候問。
 * 第一次是玩家唯一會學到這條路存在的機會；之後那一頁的題目是
 * 「你上次壓下來的那件也還在，這一件也壓嗎」。
 */

const { fireIncident, INCIDENTS, respondToIncident } = await import('../../src/incidents.mjs');
const { nearMiss } = await import('../../src/economy.mjs');
const { statusStrip } = await import('../../src/dashboard.mjs');
const { incidentHead } = await import('../../src/incidents.mjs');
const { menuLines } = await import('../../src/core/term.mjs');
const U = await import('../../src/core/util.mjs');

async function probe(over) {
  const state = await makeState({ cap: 55, money: 5e4, ...over });
  state.log = []; state.news = [];
  return state;
}

describe('玩家知道的事故，玩家有機會公開', () => {
  test('嚴重與重大事故跳得出「公開完整事故報告」', async () => {
    process.env.GOOD = '1';                 // 模擬一律選 good: true 的那一個
    try {
      for (const tier of [2, 3]) {
        const state = await probe();
        await fireIncident(state, tier);
        assert.equal(state.openReports, 1,
          `tier ${tier} 的事故沒有給玩家決定要不要公開的機會`);
      }
    } finally { delete process.env.GOOD; }
  });

  test('瀕臨災難也給 —— 那一次外面完全不知道', async () => {
    process.env.GOOD = '1';
    try {
      const state = await probe({ cap: 82, risk: 76 });
      await nearMiss(state);
      assert.equal(state.openReports, 1, '瀕臨災難沒有給公開的機會');
    } finally { delete process.env.GOOD; }
  });

  test('輕微事故第一次一定問，之後看手上有沒有未爆彈', async () => {
    process.env.GOOD = '1';
    try {
      const first = await probe();
      await fireIncident(first, 1);
      assert.equal(first.openReports, 1, '第一次的輕微事故就沒有給公開的機會');

      const again = await probe();
      await fireIncident(again, 1);
      await fireIncident(again, 1);
      assert.equal(again.openReports, 1,
        '手上沒有未爆彈，第二次的輕微事故還是問了');

      const dirty = await probe();
      await fireIncident(dirty, 1);
      dirty.coverups = 1;
      await fireIncident(dirty, 1);
      assert.equal(dirty.openReports, 2,
        '手上有未爆彈，輕微事故卻直接結算了');
    } finally { delete process.env.GOOD; }
  });

  test('壓下來也還是一個選擇 —— 不是只有一條路', async () => {
    const state = await probe();
    await respondToIncident(state, 2);
    assert.ok((state.openReports || 0) + (state.coverups || 0) + (state.sins || 0) > 0,
      '三個分支都沒有留下痕跡');
  });
});

describe('多出來的抉擇沒有多出畫面', () => {
  test('事故的抉擇頁在 22 ~ 60 列都放得下', async () => {
    /*
     * 敘事掛在選單上面是為了不多一頁。代價是那一頁會變高，
     * 而 paint() 是從上面砍的 —— 放不下的時候必須退回
     * 「先翻完敘事、選單只留標題」，否則消失的是儀表板的頭幾行。
     */
    const bad = [];
    for (const rows of [22, 24, 26, 30, 36, 44, 60]) {
      process.env.ROWS = String(rows);
      U.syncW();
      for (const tier of [1, 2, 3]) for (const e of INCIDENTS[tier]) {
        const state = await probe();
        const story = { kicker: '事故 · 輕微', title: e.t, body: e.b, ref: e.r,
                        fx: ['公眾信任、資金、董事會信心下降；全球監管上升'], color: U.C.Yel };
        const { head } = incidentHead(state, story, 3);
        const n = menuLines({ header: head, title: '你要怎麼處理？',
          desc: ['媒體在門口。'] }, [
          { label: '公開完整事故報告', hint: 'x', tag: 'x', value: 'open' },
          { label: '低調修復，不對外說', hint: 'x', tag: 'x', value: 'hide' },
          { label: '歸咎於使用者誤用', hint: 'x', tag: 'x', value: 'blame' },
        ], 0).length;
        if (n > rows) bad.push(`${rows} 列：${e.t} 畫了 ${n} 行`);
      }
    }
    delete process.env.ROWS;
    U.syncW();
    assert.deepEqual(bad.slice(0, 5), [], `${bad.length} 種組合放不下`);
  });

  test('statusStrip 只算一次 —— 敘事上面不准再疊一條狀態條', async () => {
    const state = await probe();
    const story = { kicker: '事故 · 輕微', title: 't', body: ['b'], color: U.C.Yel };
    const { head } = incidentHead(state, story, 3);
    const lines = head().map((l) => U.strip(l));
    const strips = lines.filter((l) => l.includes('就緒') || l.includes('估值 ')).length;
    assert.ok(strips <= statusStrip(state).length,
      '選單的表頭疊了兩份狀態條');
  });
});
