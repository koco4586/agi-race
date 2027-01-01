import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState, report } from '../helpers.mjs';
import { readSnap } from '../../tools/snapshot.mjs';

/*
 * 台北那一格的幾處字：作者挑定的那幾句在頁上的位置與次數、哪一種局讀哪一句、放不放得進那一頁，
 * 台北畫得到的那幾頁不准有的詞，第二期那兩頁不動。
 * 為什麼：挑定的字逐字等於快照，由 picked-words.test.mjs 檢查（test/snapshots/picked-words.tsv 裡鍵開頭是「台北 」的那幾格）；
 * 字對了，還要印在對的那一頁、對的那一句後面、只印一次、只在該印的局印、放得進版面，這一支檢查這些。
 * 挑定的字從快照讀，這一支不另寫一份。
 *
 *   TW1  挑定的句子在它那一頁各印一次、照原本的順序與位置：第一份文件台北版三句；自動電話每一季的第一句是那一季的那一句，
 *        寄來的文件那一句每一季都印，去年假影片選第 3 項的局多印的那一句接在它後面；第一期抉擇頁的說明與金框四句
 *        （追平與領先兩種都是），金框裡晶片先去了哪裡那一句前面是產能那一句、一句交代設計的字（非空、沒有佔位）、一行空行
 *   TW2  去年假影片沒選第 3 項的局（沒選過、選第 1 項、選第 2 項），自動電話不印那一份文件的第二點
 *   TW3  第一份文件台北版換掉的那幾句（跟車庫那一版不一樣的那幾行，當場比兩版得出）不寫人數
 *   TW4  放得進那一頁：挑定的每一格不寬於它那一頁的上限，第一期抉擇頁的說明一行，第一期金框每一行不寬於 80 欄
 *   TW5  台北畫得到的這幾頁沒有矽盾、初選、地檢署
 *   TW6  擴建算力叢集台北那四條說明不寫「卡」（「卡在」是動詞，不算）
 *   TW7  第二期的抉擇頁與金框跟改字之前逐字相同
 *
 * 訴訟那一則各開局讀哪一句：台北與車庫那兩句逐字在 picked-words.test.mjs，國防部讀原標題在 origin-words.test.mjs 的 H2。
 */

fixTerm(100, 44);
const U = await import('../../src/core/util.mjs');
U.syncW();
await import('../../src/registry.mjs');
const { strip } = U;
const { ACTIONS } = await import('../../src/actions.mjs');
const { CHAINS } = await import('../../src/events/event-pack-1.mjs');
const { MINOR_EXTRA3 } = await import('../../src/events/event-pack-3.mjs');
const { SECRETS } = await import('../../src/storylines/secret.mjs');
const { ACTION_EXPORT } = await import('../../src/storylines/takeoff.mjs');
const { taipeiAskPage, taipeiGoldPage, taipeiDeclinePage } = await import('../../src/storylines/taipei.mjs');
const { bodyOf } = await import('../../src/screens.mjs');
const { optionItems } = await import('../../src/events.mjs');

/* 快照裡台北那一格的字（鍵開頭是「台北 」）；這一支用到的鍵寫在 KEY */
const PICKED = readSnap('picked-words');
const KEY = {
  doc: ['台北 第一份文件 內文第 5 行', '台北 第一份文件 內文第 7 行', '台北 第一份文件 內文第 18 行'],
  season: (q) => '台北 自動電話 第 ' + q + ' 季 內文第 1 行',
  sum: '台北 自動電話 內文第 5 行',
  file: '台北 自動電話 去年假影片選第 3 項的局 內文第 9 行',
  ask: '台北 第一期抉擇頁的說明',
  gold: ['台北 第一期金框 內文第 3 行', '台北 第一期金框 內文第 11 行', '台北 第一期金框 內文第 12 行', '台北 第一期金框 內文第 17 行'],
};
/* 一句在那一頁的第幾行（從 1 數）；沒印出來就寫沒印出來 */
const rowOf = (at) => (at < 0 ? '沒印出來' : '第 ' + (at + 1) + ' 行');
const pick = (key) => {
  assert.ok(PICKED.has(key), '快照 picked-words 沒有「' + key + '」這一格（鍵改了的話，這一支的 KEY 跟著改）');
  return PICKED.get(key);
};

/* 每一格的上限：抉擇頁的說明 42 欄，行動選單說明一行 66 欄，行內理由 20 欄；沒寫的 80 欄（一般內文） */
const LIMIT = {
  '台北 訴訟那一則的標題': 42,
  '台北 訴訟那一則 車庫開局讀的標題': 42,
  '台北 第一期抉擇頁的說明': 42,
  '台北 訓練的說明 能力 0 第一行': 66,
  '台北 募資的說明 能力 10 第二行': 66,
  '台北 出口管制灰項的說明 能力 60 第二行': 66,
  '台北 出口管制灰項的說明 能力 90 第二行': 66,
  '台北 出口管制灰項的行內理由': 20,
  '台北 擴建算力叢集 接受第二期 能力 50 第一行': 66,
};

/* 第二期那兩頁改字之前的字（效果行去色碼；金框當季到的算力給 10） */
const HEAD_P2 = {
  ask: {
    title: '這一次，來的是整條供應鏈',
    desc: ['設計、做晶片和封測的人都願意聽你說話。'],
    items: [
      { label: '接下整條鏈', hint: '算力 ++++++　擴建再降價　帳可以先記著', tag: '從今天起，你們出的事，就是這座島的事。', value: 'yes' },
      { label: '到這裡就好', hint: '信任 +　民意 +　監管 −　董事會 −', tag: '你說：後面這一段，我們想自己走。', value: 'no' },
    ],
  },
  gold: {
    kicker: '歷史級事件 · 整條供應鏈',
    title: '整座島的命運與你同在',
    body: [
      '這一次是一張會議通知：星期六早上八點，新竹。',
      '',
      '長桌的一邊坐著設計晶片、晶片製造、封裝測試的代表，從上游到下游，一間公司一位。',
      '他們沒有帶合約，帶的是一張排程表。每一間公司的第一行，都是你們。',
      '',
      '這一行的規矩是先付錢才有貨。散會前，有人把那一條劃掉，在旁邊寫：',
      '這一次你們先拿，錢等你們站穩了再給。',
      '',
      '坐在最旁邊的那一位頭髮全白了，整場沒有說話。',
      '起身的時候，他看著你，說了那天唯一的一句：',
      '',
      '　　「你們不能失敗，也不會失敗。」',
      '',
      '回程的高速公路上，你數了一下：那張表上的每一間，都在一個下午開得到的地方。',
      '',
      '那張表上，你們那一行沒有寫付款日。',
    ],
    fx: [
      '算力 +10（另有約 +33 會在未來十一季陸續上線）',
      '擴建算力叢集六折、維運的算力那一項少三成',
      '這一局不會再因為錢結束',
      '事故扣的民意加倍。有人看見你身後站著整座島，也加快了腳步。',
    ],
  },
};

/*
 * 台北那一格不准出現的詞：矽盾（設計定的：那一句寫的是整座島做晶片的人，這一格不用矽盾這個說法）、
 * 初選（台北那一格沒有初選這回事）、地檢署（訴訟是民事，寄件人不是地檢署）
 */
const GONE = ['矽盾', '初選', '地檢署'];
/* 第一份文件台北版不寫創業的是幾個人（設計定的）：一個數字接「人」或「個人」就算寫了人數 */
const HEADCOUNT = /[一二三四五六七八九十兩\d]\s*個?人/;
/* 第一期金框裡寫產能的那一句（逐字，這一支靠它找位置）：交代設計的那一句接在它後面 */
const TP_QUEUE = '原本排在最前面的那幾行先進產能，現在寫的是你們。';

const find = (pool, id) => {
  const one = pool.find((e) => e.id === id);
  assert.ok(one, '內容池裡找不到 ' + id);
  return one;
};
const onlyText = (list) => list.filter((one) => typeof one === 'string').map(strip);
/* 一則事件畫出來的字：標題、內文、每一項的名字與說明（跟 choiceEvent 同一份 optionItems） */
const eventPage = (e, st) => onlyText([typeof e.t === 'function' ? e.t(st, {}) : e.t, ...bodyOf(e.b, st, {}),
  ...(e.opts ? optionItems(st, e).flatMap((it) => [it.label, it.tag]) : [])]);
const askText = (pg) => onlyText([pg.title, ...pg.desc, ...pg.items.flatMap((it) => [it.label, it.hint, it.tag])]);
const infoText = (pg) => onlyText([pg.kicker, pg.title, ...pg.body, ...(pg.fx || [])]);
/* 一條說明梯子每一層的兩行 */
const rungs = (fn) => fn.tiers.flatMap((at) => fn({ cap: at, marks: {} }));
const times = (list, line) => list.filter((one) => one === line).length;
const BUILD = ACTIONS.find((a) => a.id === 'compute').tag.ladders;
const BUILD_KEYS = ['taipei-pre', 'taipei-p1', 'taipei-p2', 'taipei-declined'];
const AHEAD = [[false, '追平'], [true, '領先']];

describe('台北那一格挑定的字：位置、局面與版面', () => {
  test('TW1 挑定的句子在它那一頁各印一次、照原本的順序與位置（追平與領先都是）', async () => {
    const tp = await makeState({ origin: 'taipei' });
    const bad = [];

    /* 第一份文件台北版：三句各一次、照原本的順序 */
    const doc = bodyOf(find(SECRETS, 'first_document').body, tp, {});
    const docAt = KEY.doc.map((key) => doc.indexOf(pick(key)));
    KEY.doc.forEach((key) => {
      if (times(doc, pick(key)) !== 1) bad.push('第一份文件：「' + key + '」那一句不是恰好一次：印了 ' + times(doc, pick(key)) + ' 次');
    });
    if (!(docAt[0] < docAt[1] && docAt[1] < docAt[2])) bad.push('第一份文件：三句不是照原本的順序：' + docAt.map(rowOf).join('、'));

    /* 自動電話：每一季的第一句是快照裡那一季的那一句；寄來的文件那一句每一季都恰好一次；去年假影片選第 3 項的局，第二點那一句接在它後面、恰好一次 */
    const robocall = find(MINOR_EXTRA3, 'robocall');
    for (const q of [1, 2, 3, 4]) {
      const plain = robocall.b(await makeState({ origin: 'taipei', q }));
      if (plain[0] !== pick(KEY.season(q))) bad.push('自動電話第 ' + q + ' 季：第一句不是那一季挑定的那一句：' + plain[0]);
      if (times(plain, pick(KEY.sum)) !== 1) bad.push('自動電話第 ' + q + ' 季：寄來的文件那一句不是恰好一次：印了 ' + times(plain, pick(KEY.sum)) + ' 次');
      const file = robocall.b(await makeState({ origin: 'taipei', q, chose: { deepfake_ceo: 2 } }));
      if (times(file, pick(KEY.file)) !== 1 || file.indexOf(pick(KEY.file)) < file.indexOf(pick(KEY.sum))) {
        bad.push('自動電話第 ' + q + ' 季、去年假影片選第 3 項：第二點那一句不是在寄來的文件那一句之後恰好一次：印了 '
          + times(file, pick(KEY.file)) + ' 次');
      }
    }

    /* 第一期：抉擇頁的說明是挑定的那一行；金框四句照順序，機櫃那一句緊接在前一句後面、前面空一行，最後一句收尾 */
    for (const [ahead, name] of AHEAD) {
      const st = { ...tp, taipeiAhead: ahead };
      const desc = taipeiAskPage(st, 1).desc[0];
      if (desc !== pick(KEY.ask)) bad.push('第一期抉擇頁（' + name + '）：說明不是挑定的那一行：' + desc);
      const body = taipeiGoldPage(st, 1, 10).body;
      const spots = KEY.gold.map((key) => body.indexOf(pick(key)));
      KEY.gold.forEach((key) => {
        if (times(body, pick(key)) !== 1) bad.push('第一期金框（' + name + '）：「' + key + '」那一句不是恰好一次：印了 ' + times(body, pick(key)) + ' 次');
      });
      if (!(spots[0] < spots[1] && spots[2] === spots[1] + 1 && spots[2] < spots[3] && spots[3] === body.length - 1)) {
        bad.push('第一期金框（' + name + '）：四句的位置不對：' + spots.map(rowOf).join('、') + '（內文共 ' + body.length + ' 行）');
      }
      if (body[spots[1] - 1] !== '') bad.push('第一期金框（' + name + '）：晶片先去了哪裡那一句前面不是空行');
      /* 晶片先去了哪裡那一句前面：產能那一句、一句交代設計的字（非空、沒有佔位），再一行空行 */
      const queue = body.indexOf(TP_QUEUE);
      const design = body[queue + 1];
      if (times(body, TP_QUEUE) !== 1) bad.push('第一期金框（' + name + '）：產能那一句不是恰好一次：印了 ' + times(body, TP_QUEUE) + ' 次');
      else if (typeof design !== 'string' || !design.trim() || /（(佔位|待填)/.test(design) || queue + 3 !== spots[1]) {
        bad.push('第一期金框（' + name + '）：產能那一句之後不是一句非空的字、再空一行接晶片先去了哪裡那一句：' + design);
      }
    }
    assert.equal(bad.length, 0, report('挑定的句子不在原本的位置、或不是恰好一次', bad));
  });

  test('TW2 去年假影片沒選第 3 項的局，自動電話不印那一份文件的第二點', async () => {
    const robocall = find(MINOR_EXTRA3, 'robocall');
    const bad = [];
    for (const q of [1, 2, 3, 4]) {
      for (const chose of [{}, { deepfake_ceo: 0 }, { deepfake_ceo: 1 }]) {
        const plain = robocall.b(await makeState({ origin: 'taipei', q, chose }));
        if (plain.includes(pick(KEY.file))) bad.push('自動電話第 ' + q + ' 季（選過 ' + JSON.stringify(chose) + '）：印了第二點那一句');
      }
    }
    assert.equal(bad.length, 0, report('沒選假影片第 3 項的局印了第二點', bad));
  });

  test('TW3 第一份文件台北版換掉的那幾句不寫人數', async () => {
    /* 換掉的那幾句：台北版裡、車庫那一版沒有的行（整頁全掃不行：各開局共用的那幾行本來就寫了人數） */
    const page = async (origin) => bodyOf(find(SECRETS, 'first_document').body, await makeState({ origin }), {});
    const plain = new Set(await page('garage'));
    const changed = (await page('taipei')).map((line, at) => ({ line, at })).filter(({ line }) => line && !plain.has(line));
    assert.ok(changed.length > 0, '第一份文件台北版跟車庫那一版一行都沒有不一樣，探針壞了');
    const bad = changed.filter(({ line }) => HEADCOUNT.test(line)).map(({ line, at }) => '第一份文件台北版第 ' + (at + 1) + ' 行：寫了人數：' + line);
    assert.equal(bad.length, 0, report('第一份文件台北版換掉的那幾句寫了人數', bad));
  });

  test('TW4 放得進那一頁：挑定的每一格不寬於上限、抉擇頁說明一行、金框每行 80 欄內', async () => {
    const tp = await makeState({ origin: 'taipei' });
    const bad = [];
    const mine = [...PICKED.keys()].filter((key) => key.startsWith('台北 '));
    assert.ok(mine.length > 0, '快照 picked-words 沒有鍵開頭是「台北 」的格');
    for (const key of mine) {
      const limit = LIMIT[key] || 80;
      const width = U.displayWidth(pick(key));
      if (width > limit) bad.push(key + '：' + width + ' 欄（上限 ' + limit + '）');
    }
    for (const key of Object.keys(LIMIT)) if (!PICKED.has(key)) bad.push(key + '：LIMIT 寫了這一格，快照沒有（鍵改了的話跟著改）');
    for (const [ahead, name] of AHEAD) {
      const st = { ...tp, taipeiAhead: ahead };
      const lines = taipeiAskPage(st, 1).desc.length;
      if (lines !== 1) bad.push('第一期抉擇頁（' + name + '）：說明 ' + lines + ' 行（要一行）');
      for (const row of taipeiGoldPage(st, 1, 10).body) {
        if (U.displayWidth(row) > 80) bad.push('第一期金框（' + name + '）：' + U.displayWidth(row) + ' 欄（上限 80）：' + row);
      }
    }
    assert.equal(bad.length, 0, report('台北那一格的字放不進那一頁', bad));
  });

  test('TW5 台北畫得到的這幾頁沒有矽盾、初選、地檢署', async () => {
    const tp = await makeState({ origin: 'taipei' });
    const robocall = find(MINOR_EXTRA3, 'robocall');
    const pages = [['第一份文件', bodyOf(find(SECRETS, 'first_document').body, tp, {})], ['訴訟', eventPage(find(CHAINS, 'lawsuit'), tp)]];
    for (const q of [1, 2, 3, 4]) {
      for (const chose of [{}, { deepfake_ceo: 0 }, { deepfake_ceo: 2 }]) {
        pages.push(['自動電話第 ' + q + ' 季 ' + JSON.stringify(chose), eventPage(robocall, await makeState({ origin: 'taipei', q, chose }))]);
      }
    }
    for (const phase of [1, 2]) {
      pages.push(['第 ' + phase + ' 期抉擇頁', askText(taipeiAskPage(tp, phase))]);
      pages.push(['第 ' + phase + ' 期金框', infoText(taipeiGoldPage(tp, phase, 10))]);
    }
    pages.push(['拒絕頁', infoText(taipeiDeclinePage(tp, tp.rivals[0]))]);
    const ladder = (id) => ACTIONS.find((a) => a.id === id).tag.ladders.taipei;
    pages.push(['訓練與募資台北', [...rungs(ladder('train')), ...rungs(ladder('raise'))]]);
    pages.push(['出口管制台北灰項', [...rungs(ACTION_EXPORT.barred.taipei), ACTION_EXPORT.barredWhy.taipei]]);
    pages.push(['擴建台北', BUILD_KEYS.flatMap((key) => rungs(BUILD[key]))]);
    const bad = [];
    for (const [where, lines] of pages) {
      for (const line of lines) for (const word of GONE) if (line.includes(word)) bad.push(where + '：有「' + word + '」：' + line);
    }
    assert.equal(bad.length, 0, report('台北畫得到的頁上有不准出現的詞', bad));
  });

  test('TW6 擴建算力叢集台北那四條說明不寫「卡」（「卡在」不算）', () => {
    const bad = BUILD_KEYS.flatMap((key) => rungs(BUILD[key]).filter((line) => line.split('卡在').join('').includes('卡'))
      .map((line) => '擴建台北 ' + key + '：寫了「卡」：' + line));
    assert.equal(bad.length, 0, report('擴建台北的說明寫了「卡」', bad));
  });

  test('TW7 第二期的抉擇頁與金框跟改字之前逐字相同', async () => {
    const p2 = { ...(await makeState({ origin: 'taipei' })), taipeiPhase: 1, stage: 5 };
    const ask = taipeiAskPage(p2, 2);
    const gold = taipeiGoldPage(p2, 2, 10);
    assert.deepEqual({ title: ask.title, desc: ask.desc, items: ask.items.map(({ label, hint, tag, value }) => ({ label, hint, tag, value })) },
      HEAD_P2.ask, '第二期抉擇頁的字跟改字之前不一樣');
    assert.deepEqual({ kicker: gold.kicker, title: gold.title, body: gold.body, fx: gold.fx.map(strip) }, HEAD_P2.gold, '第二期金框的字跟改字之前不一樣');
  });
});
