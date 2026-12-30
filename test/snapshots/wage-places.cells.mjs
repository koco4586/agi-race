/*
 * 取字表：快照「wage-places」（掛薪資曲線的選項）。一格是一個掛了 wage 的選項，鍵是「事件 id 第 N 項」（選項在那一頁的位置，
 * 不是選項名：只改選項名不紅），值一律寫 wage。快照有、這裡沒有的就是少掛了，這裡有、快照沒有的就是多掛了。
 * 名單在同一個資料夾的 wage-places.tsv；test/contract/option-cost.test.mjs 掛 wage 那一條比它，也核這裡收的池子跟那一支的
 * OPTIONS 同一批（少收一池那一條紅）。wage 該掛在哪一類選項上、值是不是 true，在 option-cost.test.mjs 另外兩條。
 */

await import('../../src/registry.mjs');
const { ACCORD_STAGES, PACT_EVENTS, TALK_EVENTS } = await import('../../src/storylines/accord.mjs');
const { CHAINS, MINOR } = await import('../../src/events/event-pack-1.mjs');
const { CHAIN_FOLLOWUPS } = await import('../../src/events/followups.mjs');
const { RIVAL_EVENTS, RIVAL_VISITS } = await import('../../src/events/rival-events.mjs');

const rows = [];
/* 同一個選項物件掛在兩則事件上的只算第一次（同 option-cost.test.mjs 的 seen） */
const seen = new Set();
const collect = (id, e) => {
  if (!e || !Array.isArray(e.opts)) return;
  e.opts.forEach((opt, i) => {
    if (seen.has(opt)) return;
    seen.add(opt);
    if ('wage' in opt) rows.push([id + ' 第 ' + (i + 1) + ' 項', () => 'wage']);
  });
};
MINOR.forEach((e, i) => collect(e.id || '#' + i, e));
CHAINS.forEach((e, i) => collect(e.id || '#' + i, e));
for (const [id, e] of Object.entries(CHAIN_FOLLOWUPS)) collect(id, e);
for (const pool of [TALK_EVENTS, PACT_EVENTS, ACCORD_STAGES, RIVAL_EVENTS, RIVAL_VISITS]) pool.forEach((e, i) => collect(e.id || '#' + i, e));

export const CELLS = rows;
