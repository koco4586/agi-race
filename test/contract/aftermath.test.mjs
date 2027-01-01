import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SRC_DIR } from '../helpers.mjs';

/*
 * 結算頁（aftermath.mjs）：結局頁之後，你跟四家對手最後停在哪裡的那一頁。
 *
 * 各組檢查的事：
 *   結局分層表 —— 分層表的鍵跟 ENDINGS 一一對上
 *   哪些局出頁、每一塊什麼時候印 —— 出不出頁，頁首、短段、帳各在哪一種局面印
 *   日期 —— 印的是 relAt 存下來的那一季
 *   版面 —— 四個寬度沒有一行超寬、帳斷行不丟項、帳上的欄位名就是 FIELDS 的 label
 *   只讀不寫、不抽亂數
 *   二十八段佔位 —— 四家的二十八段結算段落，每一段都在 --audit 掃到的某一頁上；照局面分支的函式格兩支都在
 *   aftermathScreen —— 畫的就是 aftermathLines 那幾行，intro.mjs 的 main() 在對的位置呼叫它
 *
 * 局面一律從 audit.mjs 的 aftermathProbe / collectAftermath 來，二十八段那一組走 aftermathSweep ——
 * --audit 量的就是這幾支，這裡再造一份局面的話，兩邊量的就不是同一頁。
 * aftermathLines 直接回傳行，收 aftermathScreen 的那一條走 capBegin / capEnd，所以這一檔不開無人值守模式。
 */

const U = await import('../../src/core/util.mjs');
const { displayWidth, rand, round1, seedRng, strip, unseedRng, usd } = U;
await import('../../src/registry.mjs');
const { ENDINGS } = await import('../../src/endings.mjs');
const { FIELDS } = await import('../../src/events.mjs');
const { RIVAL_AFTERMATH } = await import('../../src/events/rival-events.mjs');
const { GONE_WORD } = await import('../../src/rivals.mjs');
const { capBegin, capEnd, setNoPause } = await import('../../src/core/term.mjs');
const { ENDING_TIER, PLAYS_LABEL, VISIT_TOP, aftermathLines, aftermathScreen } = await import('../../src/aftermath.mjs');
const { aftermathProbe, aftermathSweep, collectAftermath } = await import('../../src/audit.mjs');

const KEYS = ['helion', 'changming', 'aurelian', 'covenant'];
/* 帳裡演過幾格那一行（標籤是 PLAYS_LABEL）：去色碼、去掉開頭空白之後以「標籤　」開頭的行 */
const playsRows = (page) => page.split('\n').map((line) => line.trimStart())
  .filter((line) => line.startsWith(PLAYS_LABEL + '　'));
const SHAPES = ['', 'l2', 'gone', 'two', 'all'];
/* 去色碼之後的整頁，一行一行。 */
const text = (lines) => lines.map((line) => strip(line)).join('\n');
/* 去色碼、去掉所有空白的整頁：段落折行時斷點上的半形空白會被丟掉，比對段落要兩邊都去掉。 */
const flat = (lines) => lines.map((line) => strip(line)).join('').replace(/\s+/g, '');
const squash = (para) => para.replace(/\s+/g, '');
/* 帳上一個數字的印法：錢照 usd()、正數帶 +，其餘正負號加一位小數。 */
const shown = (field, value) => (field === 'money' ? (value >= 0 ? '+' : '') + usd(value) : (value >= 0 ? '+' : '-') + Math.abs(round1(value)));

async function atCols(cols, fn) {
  process.env.COLS = String(cols);
  U.syncW();
  try { return await fn(); } finally { delete process.env.COLS; U.syncW(); }
}

describe('結局分層表', () => {
  test('鍵等於 ENDINGS 的 12 個 key，不多不少，四層各是哪幾個結局照這一條寫死的表', () => {
    assert.equal(Object.keys(ENDINGS).length, 12, '前提：registry 已經把 UNITED 與 AUTHORITARIAN 併進 ENDINGS');
    assert.deepEqual(Object.keys(ENDING_TIER).sort(), Object.keys(ENDINGS).sort());
    assert.equal(Object.getPrototypeOf(ENDING_TIER), null, '拿結局的 key 查表，要沒有原型');
    const groups = {};
    for (const [key, tier] of Object.entries(ENDING_TIER)) groups[tier] = [...(groups[tier] || []), key].sort();
    assert.deepEqual(groups, {
      united: ['UNITED'],
      common: ['ALIGNED', 'FREEZE', 'NARROW', 'UNEASY'],
      unreached: ['BANKRUPT', 'FIRED', 'RIVAL_SAFE', 'TIMEOUT'],
      none: ['AUTHORITARIAN', 'DOOM_SELF', 'RIVAL_DOOM'],
    });
  });
});

describe('哪些局出頁、每一塊什麼時候印', () => {
  test('none 那一層回傳空陣列，其餘九個結局都出頁', () => {
    for (const key of Object.keys(ENDINGS)) {
      assert.equal(collectAftermath(key, 'helion', true).length > 0, ENDING_TIER[key] !== 'none', key);
    }
  });

  test('獨特層照 haltWho 分兩支：按的是它印 halt、沒按或按的是別家印 united；別層不看 haltWho', () => {
    const cells = RIVAL_AFTERMATH.aurelian.l3;
    const halted = flat(collectAftermath('UNITED', 'aurelian', true));
    const other = aftermathProbe('aurelian', false);
    other.haltWho = ['helion', 'covenant'];
    for (const page of [flat(collectAftermath('UNITED', 'aurelian', false)), flat(aftermathLines(other, 'UNITED'))]) {
      assert.ok(page.includes(squash(cells.united[0])) && !page.includes(squash(cells.halt[0])), '沒按它：印 united');
    }
    assert.ok(halted.includes(squash(cells.halt[0])) && !halted.includes(squash(cells.united[0])), '按的是它：印 halt');
    assert.equal(flat(collectAftermath('ALIGNED', 'aurelian', true)), flat(collectAftermath('ALIGNED', 'aurelian', false)));
  });

  test('第二級的短段不印帳：別家也有帳與演過的格數，整頁的帳只有第三級那一家的一份', () => {
    const probe = aftermathProbe('helion', true);
    const others = KEYS.filter((key) => key !== 'helion');
    assert.ok(others.some((key) => Object.keys(probe.relGave[key]).length && probe.relPlays[key]), '前提：別家的帳不是空的');
    const page = text(aftermathLines(probe, 'UNITED'));
    for (const word of ['你們之間', '你付出去', '它給你的']) {
      assert.equal(page.split(word).length - 1, 1, word);
    }
    assert.equal(playsRows(page).length, 1, PLAYS_LABEL + ' 那一行');
    assert.equal(page.split('被你封在第二級的').length - 1, 0, '被你封在第二級的');
    assert.equal(page.split('第二級　').length - 1, 3, '三家各一行「第二級　第 N 季」');
  });

  test('帳上演過幾格那一項照 relPlays 印次數，拜訪到上限才接 VISIT_TOP', () => {
    /* 探針那一家演過五格（升三級、拜訪兩次）：那一項印的是五格，不是拜訪的兩次；拜訪到了上限，接 VISIT_TOP */
    const full = text(collectAftermath('UNITED', 'helion', true));
    assert.deepEqual(playsRows(full), [PLAYS_LABEL + '　5 次' + VISIT_TOP], '那一項不是演過的五格、或拜訪到頂沒接 VISIT_TOP');
    const probe = aftermathProbe('helion', true);
    probe.relTrades.helion = 1;
    probe.relPlays.helion = 4;
    const page = text(aftermathLines(probe, 'UNITED'));
    assert.deepEqual(playsRows(page), [PLAYS_LABEL + '　4 次'], '拜訪沒到頂還接了 VISIT_TOP');
  });

  test('帳上是零的項不印：某一欄是 0、整本帳是空的、演過 0 格', () => {
    const probe = aftermathProbe('helion', true);
    probe.relGot.helion = { compute: 3, talent: 0 };
    probe.relGave.helion = { money: 0, trust: 0.02 };
    const page = text(aftermathLines(probe, 'UNITED'));
    assert.ok(page.includes('它給你的　算力 +3'));
    for (const word of ['你付出去', '人才', '資金', '公眾信任']) assert.ok(!page.includes(word), word);
    probe.relPlays.helion = 0;
    assert.deepEqual(playsRows(text(aftermathLines(probe, 'UNITED'))), [], '演過 0 格還印了那一項');
  });

  test('停在第二級的別家只有自己那一行「第二級　第 N 季」，不列在帳裡', () => {
    const probe = aftermathProbe('helion', true);
    assert.ok(!flat(aftermathLines(probe, 'UNITED')).includes('被你封在第二級的'));
    probe.rel.changming = 1;
    probe.rel.covenant = 0;
    const seconds = aftermathLines(probe, 'UNITED').map((line) => strip(line).trimStart())
      .filter((line) => line.startsWith('第二級　'));
    assert.deepEqual(seconds, ['第二級　第 34 季 · 2034 Q2'], '只有 Antecessor 那一行');
    probe.rel.aurelian = 1;
    assert.deepEqual(aftermathLines(probe, 'UNITED').map((line) => strip(line).trimStart())
      .filter((line) => line.startsWith('第二級　')), []);
  });

  test('只有第二級的局出頁、只有頁首與短段，沒有帳；四家都不到第二級不出頁', () => {
    const lines = collectAftermath('ALIGNED', 'helion', false, 'l2');
    const page = text(lines);
    assert.ok(lines.length > 0);
    for (const word of ['你們之間', '第三級', '你付出去', '它給你的', '被你封在第二級的']) {
      assert.ok(!page.includes(word), word);
    }
    assert.deepEqual(playsRows(page), [], PLAYS_LABEL + ' 那一行');
    assert.equal(page.split('第二級　').length - 1, 4, '四家各一行「第二級　第 N 季」');
    const probe = aftermathProbe('helion', false, 'l2');
    probe.rel = { helion: 1, changming: 1, aurelian: 0, covenant: 1 };
    assert.deepEqual(aftermathLines(probe, 'ALIGNED'), []);
  });

  test('第三級那一家解散了帳裡多一行 GONE_WORD；停在第二級的家解散了那一行接「 · 」與 GONE_WORD', () => {
    assert.ok(!text(collectAftermath('UNITED', 'helion', true)).includes(GONE_WORD), '沒有人解散的時候不印');
    const gone = collectAftermath('UNITED', 'helion', true, 'gone').map((line) => strip(line));
    assert.equal(gone.filter((line) => line.trim() === GONE_WORD).length, 1, '帳裡的那一行');
    const second = new RegExp('^ +第二級　第 \\d+ 季 · \\d{4} Q[1-4] · ' + GONE_WORD + '$');
    assert.equal(gone.filter((line) => second.test(line)).length, 1, '解散的第二級那一家');
    assert.ok(flat(gone).includes(squash(RIVAL_AFTERMATH.helion.l3.halt[0])), '解散了照樣印那一段');
  });

  /* 'two'：Heliacal 第 45 季走到第三級（按的是它），長明晚一季也走到第三級（沒按它），另外兩家停在第二級 */
  test('兩家走到第三級（\'two\'）：兩家各一段、各一本帳，照排法排；第二級的家各一行', () => {
    const lines = collectAftermath('UNITED', 'helion', true, 'two');
    const page = text(lines);
    assert.equal(page.split('你們之間').length - 1, 2, '兩本帳');
    const thirds = lines.map((line) => strip(line).trim()).filter((line) => line.startsWith('第三級　'));
    assert.deepEqual(thirds, ['第三級　第 45 季 · 2037 Q1', '第三級　第 46 季 · 2037 Q2'], '照走到第三級的先後');
    const all = flat(lines);
    const first = all.indexOf('你們之間');
    const at = [all.indexOf(squash(RIVAL_AFTERMATH.helion.l3.halt[0])), first,
      all.indexOf(squash(RIVAL_AFTERMATH.changming.l3.united[0])), all.indexOf('你們之間', first + 1)];
    assert.ok(at.every((pos) => pos >= 0), `Heliacal 的 halt 第一段、長明的 united 第一段與兩本帳都要在頁上：${at}`);
    assert.deepEqual([...at].sort((one, two) => one - two), at, 'Heliacal 那一段 ＜ 第一本帳 ＜ 長明那一段 ＜ 第二本帳');
    assert.equal(page.split('第二級　').length - 1, 2, '停在第二級的兩家各一行「第二級　第 N 季」');
    assert.ok(!page.includes('被你封在第二級的'));
  });

  test('四家都走到第三級（\'all\'）：四段、四本帳，沒有第二級的短段', () => {
    const lines = collectAftermath('UNITED', 'helion', false, 'all');
    const page = text(lines);
    assert.equal(page.split('你們之間').length - 1, 4, '四本帳');
    const thirds = lines.map((line) => strip(line).trim()).filter((line) => line.startsWith('第三級　'));
    assert.deepEqual(thirds, ['第三級　第 45 季 · 2037 Q1', '第三級　第 46 季 · 2037 Q2', '第三級　第 47 季 · 2037 Q3',
      '第三級　第 48 季 · 2037 Q4'], '照走到第三級的先後');
    assert.equal(page.split('第二級　').length - 1, 0, '沒有停在第二級的家');
    for (const key of KEYS) {
      assert.ok(flat(lines).includes(squash(RIVAL_AFTERMATH[key].l3.united[0])), `${key} 的 united 第一段`);
    }
  });

  /*
   * 每一家一個帶名字的標頭、家與家之間隔開。標頭是 aftermath.mjs 的 familyHead 用那一家全名畫的標題線，不帶句讀（。，；：與」）；
   * 探針裡依序是 Heliacal 的標頭、它那一段、第一本帳的標題「你們之間」、長明的標頭、長明那一段。錢的正數帶 +。
   */
  test('每一家一個帶名字的標頭，在那一家的段落前面、上一家的帳或短段後面；帳上的錢正數帶 +', () => {
    const probe = aftermathProbe('helion', true, 'two');
    const lines = aftermathLines(probe, 'UNITED').map((line) => strip(line));
    /* 帶名字的標頭：那一家的全名、沒有句讀的那一行；段落：那一段開頭八個字落在的那一行 */
    const headOf = (key) => {
      const name = probe.rivals.find((rival) => rival.key === key).name;
      return lines.findIndex((line) => line.includes(name) && !/[。，；：」]/.test(line));
    };
    const paraOf = (para) => lines.findIndex((line) => line.replace(/\s+/g, '').includes(squash(para).slice(0, 8)));
    const levels = probe.rivals.filter((rival) => probe.rel[rival.key] >= 2).map((rival) => rival.key);
    const heads = levels.map(headOf);
    assert.ok(heads.every((at) => at >= 0), '有一家沒有帶名字的標頭：' + levels.map((key, i) => key + ' ' + heads[i]).join('、'));
    assert.equal(new Set(heads).size, heads.length, '兩家共用了同一個標頭');
    const hHead = headOf('helion');
    const cHead = headOf('changming');
    const helion = paraOf(RIVAL_AFTERMATH.helion.l3.halt[0]);
    const cm = paraOf(RIVAL_AFTERMATH.changming.l3.united[0]);
    const firstBook = lines.findIndex((line) => line.trim() === '你們之間' || line.includes('── 你們之間'));
    assert.ok(hHead < helion && helion < firstBook && firstBook < cHead && cHead < cm,
      'Heliacal 的標頭 ＜ 它那一段 ＜ 第一本帳 ＜ 長明的標頭 ＜ 長明那一段：' + [hHead, helion, firstBook, cHead, cm].join(' '));
    const got = lines.find((line) => line.includes('它給你的') && line.includes('資金'));
    assert.ok(got && /資金 \+\$/.test(got), '「它給你的」那一行的錢沒有帶 +：' + got);
  });
});

describe('日期', () => {
  test('結算頁印跟對手的關係升到各級的日期，照存下來的那一季：第幾季讀 turn，年季讀 y 與 q，不從 turn 換算', () => {
    const probe = aftermathProbe('helion', true);
    assert.deepEqual([probe.relAt.helion[3].turn, probe.relAt.changming[2].turn], [44, 26], '前提：探針存的 turn');
    const rows = (lines) => lines.map((line) => strip(line).trim());
    const page = rows(aftermathLines(probe, 'UNITED'));
    assert.ok(page.includes('第三級　第 45 季 · 2037 Q1'), '第三級');
    assert.ok(page.includes('第二級　第 27 季 · 2032 Q3'), '長明的第二級');
    probe.relAt.helion[3] = { turn: 44, y: 1999, q: 4 };
    probe.relAt.changming[2] = { turn: 26, y: 1998, q: 1 };
    const stored = rows(aftermathLines(probe, 'UNITED'));
    assert.ok(stored.includes('第三級　第 45 季 · 1999 Q4'), '第三級的年季不從 turn 換算');
    assert.ok(stored.includes('第二級　第 27 季 · 1998 Q1'), '第二級的年季不從 turn 換算');
  });
});

describe('版面', () => {
  test('COLS 46 / 62 / 74 / 98 × 每一個結局 × 四家輪流當第三級那一家 × 五種局面：沒有一行超寬', async () => {
    const over = [];
    for (const cols of [46, 62, 74, 98]) await atCols(cols, () => {
      for (const key of Object.keys(ENDINGS)) for (const holder of KEYS) for (const halted of [true, false]) {
        for (const shape of SHAPES) {
          for (const line of collectAftermath(key, holder, halted, shape)) {
            const width = displayWidth(strip(line));
            if (width > U.screenW) over.push(`${cols} 欄　${key} ${holder} ${shape}　${width} 欄　${strip(line)}`);
          }
        }
      }
    });
    assert.deepEqual(over.slice(0, 8), [], `${over.length} 行超寬`);
  });

  test('44 欄：「你付出去」「它給你的」各三項全部印得出來，放不下就斷行', async () => {
    await atCols(46, () => {
      const probe = aftermathProbe('helion', true);
      const rows = aftermathLines(probe, 'UNITED').map((line) => strip(line));
      const at = (word) => rows.findIndex((row) => row.includes(word));
      assert.ok(at('它給你的') - at('你付出去') >= 2, '前提：44 欄的「你付出去」真的斷了行');
      const page = rows.join('\n');
      for (const book of [probe.relGave.helion, probe.relGot.helion]) {
        assert.equal(Object.keys(book).length, 3, '前提：探針的帳一邊三項');
        for (const [field, value] of Object.entries(book)) {
          assert.ok(page.includes(FIELDS[field].label + ' ' + shown(field, value)), field);
        }
      }
    });
  });

  test('帳上的欄位名就是 FIELDS 的 label，整頁不出現「公信力」', () => {
    const probe = aftermathProbe('helion', true);
    const page = text(aftermathLines(probe, 'UNITED'));
    for (const field of [...Object.keys(probe.relGave.helion), ...Object.keys(probe.relGot.helion)]) {
      assert.ok(page.includes(FIELDS[field].label + ' '), field);
    }
    assert.ok(page.includes('公眾信任'), '前提：探針的帳有 trust');
    assert.ok(!page.includes('公信力'));
  });
});

describe('只讀不寫、不抽亂數', () => {
  test('渲染前後 state 深度相等；上種子渲染之後下一個 rand() 跟沒渲染一樣', () => {
    for (const shape of SHAPES) {
      const probe = aftermathProbe('covenant', true, shape);
      const before = JSON.stringify(probe);
      seedRng(11);
      const want = [rand(), rand()];
      seedRng(11);
      const lines = aftermathLines(probe, 'UNITED');
      const got = [rand(), rand()];
      unseedRng();
      assert.ok(lines.length > 0, shape);
      assert.equal(JSON.stringify(probe), before, shape);
      assert.deepEqual(got, want, shape);
    }
  });
});

describe('二十八段佔位', () => {
  test('--audit 的掃描裡，四家輪流當第三級那一家、三層兩支輪完，28 段每一段都在某一頁上；函式格兩支都在', async () => {
    const cells = Object.values(RIVAL_AFTERMATH).flatMap((house) => [...Object.values(house.l3), ...Object.values(house.l2)]);
    assert.equal(cells.length, 28);
    assert.equal(new Set(cells.map((cell) => cell.join(''))).size, 28, '28 段互不相同');
    const pages = [];
    const sweep = await aftermathSweep((lines) => { pages.push(flat(lines)); });
    const all = pages.join('|');
    /* 函式格（照局面分支的那一句）照沒做過與做過兩種局各解一次：解出來的每一版都要在某一頁上 */
    const probes = KEYS.flatMap((holder) => [false, true].map((done) => aftermathProbe(holder, true, '', done)));
    const versions = (para) => (typeof para === 'function'
      ? [...new Set(probes.map((one) => [].concat(para(one)).join('')))] : [para]);
    const fns = cells.flat().filter((para) => typeof para === 'function');
    assert.ok(fns.length > 0 && fns.every((para) => versions(para).length >= 2), '前提：函式格在，而且兩種局各解出一支');
    assert.deepEqual(cells.filter((cell) => cell.some((para) => versions(para).some((one) => !all.includes(squash(one))))), []);
    assert.deepEqual([sweep.total, sweep.missing], [28, []]);
  });
});

describe('aftermathScreen', () => {
  test('不出頁的局什麼都不畫；出頁的局畫的就是 aftermathLines 那幾行', async () => {
    const probe = aftermathProbe('helion', true);
    const solid = (lines) => lines.map((line) => strip(line)).filter((line) => line.trim());
    setNoPause(true);
    try {
      let prev = capBegin();
      await aftermathScreen(probe, 'RIVAL_DOOM');
      assert.deepEqual(capEnd(prev), []);
      prev = capBegin();
      await aftermathScreen(probe, 'UNITED');
      assert.deepEqual(solid(capEnd(prev)), solid(aftermathLines(probe, 'UNITED')));
    } finally {
      setNoPause(false);
    }
  });

  test('intro.mjs 的 main() 在 showEnding 之後、postEnding 之前呼叫它', () => {
    const src = fs.readFileSync(path.join(SRC_DIR, 'intro.mjs'), 'utf8');
    const main = src.slice(src.indexOf('export async function main'));
    const at = ['await showEnding(', 'await aftermathScreen(state, key)', 'await postEnding('].map((call) => main.indexOf(call));
    assert.ok(at.every((pos) => pos > 0), '三個呼叫都要在 main() 裡');
    assert.deepEqual([...at].sort((a, b) => a - b), at);
  });
});
