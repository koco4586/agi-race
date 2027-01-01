import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeState, SRC_DIR } from '../helpers.mjs';

/*
 * 「換一種寫法，但玩家那邊一個位元都不能變。」
 *
 * 效果從函式改成宣告（events.mjs 的 effect()）是一次純粹的形式改寫：
 * 同一份效果，兩種寫法，state 要逐位元相同，側寫要是同一組，
 * 換算過的金額與字串也要一樣。這幾條就是那個「相同」的定義。
 *
 * 案例是十二個從 src/ 原樣抄來的 fx，一個字沒改，每一筆標了出處。
 * 挑它們是因為它們把九個動詞都走過一遍：純欄位加減、clamp、gainDecay、
 * later + chainMark、say、grace、nudgeAccord、以及那 45 個真的需要
 * 條件與擲骰的其中一個（走 raw:）。
 *
 * 十二筆裡有八筆的摘要一字不差。另外四筆是**刻意**不一樣的，
 * 每一筆的新句子都寫在 txt 上釘死 —— 不釘的話這條測試只證明了
 * 「兩邊都會產生某種字串」。
 */
const { C, chance, clamp, seedRng, strip, unseedRng } = await import('../../src/core/util.mjs');
const { BOUNDS, clampAll, gainDecay, repriceRun, say } = await import('../../src/derive.mjs');
const { FIELDS, effect, later } = await import('../../src/events.mjs');
const { nudgeAccord } = await import('../../src/storylines/accord.mjs');
const { grace } = await import('../../src/grace.mjs');
const { chainMark } = await import('../../src/events/event-pack-1.mjs');
const { marksOf } = await import('../../src/memory.mjs');

/* 跟 fx-claims 用同一個探針，不是另外捏一個看起來很像的。
   alignSeen、riskSeen 開著：對齊與安全債的結算句各有自己的閘門（align-reveal、debt-before-reveal），
   兩種寫法都照它走。 */
const PROBE = { cap: 50, money: 5e4, trust: 60, reg: 45, debt: 30, talent: 40, align: 45,
                alignSeen: true, riskSeen: true };

const SAMPLES = [

  { id: 'S01', from: 'events/event-pack-1.mjs:38　MINOR「規格投機」opts[0]', shape: '純欄位加減',
    fx: (state) => { state.money -= 12; state.debt = Math.max(0, state.debt - 9); state.board -= 3; return '資金 -$12M、安全債 -9、董事會信心 -3'; },
    decl: { money: -12, debt: -9, board: -3 } },

  { id: 'S02', from: 'events/event-pack-1.mjs:44　MINOR「規格投機」opts[2]', shape: '純欄位加減',
    fx: (state) => { state.money -= 1; state.trust += 5; state.reg += 3; state.debt = Math.max(0, state.debt - 3); return '資金 -$1M、公眾信任 +5、全球監管 +3、安全債 -3'; },
    decl: { money: -1, trust: +5, reg: +3, debt: -3 } },

  { id: 'S03', from: 'accord.mjs:652　TALK_EVENTS opts[1]', shape: '純欄位加減 + 尾巴',
    fx: (state) => { state.talent -= 5; state.mood -= 5; state.board += 2;
                     return '人才 -5、民意 -5、董事會信心 +2（草案還在外面）'; },
    decl: { talent: -5, mood: -5, board: +2, tail: '（草案還在外面）' } },

  { id: 'S04', from: 'accord.mjs:527　TALK_EVENTS opts[1]', shape: 'nudgeAccord + clamp',
    fx: (state) => { nudgeAccord(state, 1); state.reg = clamp(state.reg + 2, 0, 100);
                     return '共管協議 +1、全球監管 +2'; },
    decl: { accord: +1, reg: +2 } },

  { id: 'S05', from: 'accord.mjs:316　ACCORD_STAGES at:75', shape: 'clamp · 回傳陣列',
    fx: (state) => { state.trust += 10; state.mood += 6; state.board -= 6; state.reg = clamp(state.reg + 2, 0, 100);
                     return ['公眾信任 +10、民意 +6、全球監管 +2、董事會信心 -6',
                         C.Grn + '批准程序階段：剩下的不是能不能談成，是還來不來得及。' + C.reset]; },
    decl: { trust: +10, mood: +6, reg: +2, board: -6,
            after: [C.Grn + '批准程序階段：剩下的不是能不能談成，是還來不來得及。' + C.reset] } },

  /* 對齊在 45 的時候，宣告的 +2 實際只給到 +0.9。手寫那句承諾了 +2 再用括號註補救。 */
  { id: 'S06', from: 'events/event-pack-2.mjs:46　MINOR_EXTRA2 opts[1]', shape: 'gainDecay',
    fx: (state) => { state.money -= 11; state.debt = Math.max(0, state.debt - 8); state.align += 2 * gainDecay(state.align); state.board -= 5; return '資金 -$11M、安全債 -8、對齊 +2（越高越難再推進）、董事會信心 -5'; },
    decl: { money: -11, debt: -8, align: +2, board: -5 },
    txt: ['資金 -$11M、安全債 -8、對齊 +0.9、董事會信心 -5'] },

  /* 「對齊提升」是為了不承諾 +3 才這樣寫的 —— 生成端直接印它真的給了多少。 */
  { id: 'S07', from: 'accord.mjs:284　ACCORD_STAGES at:50', shape: 'gainDecay + clamp · 回傳陣列',
    fx: (state) => { state.trust += 8; state.reg = clamp(state.reg + 4, 0, 100);
                     state.debt = Math.max(0, state.debt - 8);
                     state.align += 3 * gainDecay(state.align);
                     return ['公眾信任 +8、全球監管 +4、安全債 -8、對齊提升',
                         C.Grn + '查核附件階段：協議開始有牙齒了。' + C.reset]; },
    decl: { trust: +8, reg: +4, debt: -8, align: +3,
            after: [C.Grn + '查核附件階段：協議開始有牙齒了。' + C.reset] },
    txt: ['公眾信任 +8、全球監管 +4、安全債 -8、對齊 +1.4',
          C.Grn + '查核附件階段：協議開始有牙齒了。' + C.reset] },

  /* state.debt 動了 4 點，手寫那句沒寫。fx-claims 只查結算句寫到的欄位，所以它不會變紅。 */
  { id: 'S08', from: 'events/event-pack-1.mjs:1533　CHAINS「集體訴訟」opts[2]', shape: 'later + chainMark',
    fx: (state) => { state.money -= 30; state.trust += 10; state.reg += 5; state.debt = Math.max(0, state.debt - 4); later(state, 4, 'provenance_standard', chainMark(state)); return '資金 -$30M、公眾信任 +10、全球監管 +5'; },
    decl: { money: -30, trust: +10, reg: +5, debt: -4,
            later: { in: 4, id: 'provenance_standard', mark: true } },
    txt: ['資金 -$30M、公眾信任 +10、全球監管 +5、安全債 -4'] },

  { id: 'S09', from: 'events/event-pack-1.mjs:1530　CHAINS「集體訴訟」opts[1]', shape: 'later + chainMark + 尾巴',
    fx: (state) => { state.board += 4; later(state, 5, 'lawsuit_verdict', chainMark(state)); return '董事會信心 +4、訴訟進入審理'; },
    decl: { board: +4, tail: '、訴訟進入審理', later: { in: 5, id: 'lawsuit_verdict', mark: true } } },

  { id: 'S10', from: 'legends-extra.mjs:452　LEGENDS_EXTRA 里程碑 good', shape: 'say（不回傳）',
    fx: (state) => { state.money += 20; state.trust += 8; state.talent += 4;
                     say(state, '資金 +$20M、公眾信任 +8、人才 +4', C.Grn); },
    decl: { money: +20, trust: +8, talent: +4, say: 'Grn' } },

  /* 人才 +4 是手寫那句漏掉的第二筆。 */
  { id: 'S11', from: 'cancer.mjs:44　PAED_ONC opts[0]', shape: 'grace + later + set',
    fx: (state) => {
      state.money -= 60; state.trust += 20; state.mood += 12; state.board -= 12; state.talent += 4;
      state.cancerGift = 2;
      grace(state, '把兒童腫瘤的標靶設計無償開放了兩年');
      later(state, 5, 'paed_onc_result', {});
      return '資金 -$60M、公眾信任 +20、民意 +12、董事會信心 -12';
    },
    decl: { money: -60, trust: +20, mood: +12, board: -12, talent: +4,
            set: { cancerGift: 2 },
            grace: '把兒童腫瘤的標靶設計無償開放了兩年',
            later: { in: 5, id: 'paed_onc_result' } },
    txt: ['資金 -$60M、公眾信任 +20、民意 +12、董事會信心 -12、人才 +4'] },

  /* 分岔在哪一欄、機率多少、兩條路各寫什麼，是敘事決定，欄位表沒有位置放它。 */
  { id: 'S12', from: 'events/event-pack-1.mjs:721　MINOR「出口管制」opts[2]', shape: '條件 + 擲骰（raw）',
    fx: (state) => {
      state.money -= 26; state.compute += 7; state.sins += 2;
      if (chance(0.3)) { state.trust -= 8; state.reg += 5; state.board -= 5; return '資金 -$26M、算力 +7；轉口被查獲：公眾信任 -8、全球監管 +5'; }
      return '資金 -$26M、算力 +7（目前沒有人問）';
    } },

];
/* raw: 那一筆的宣告就是它自己的函式 —— 寫在這裡才不必把同一支函式抄兩遍。 */
SAMPLES[11].decl = { raw: SAMPLES[11].fx };

/** 跑一支 fx，回傳 { state, txt }。say() 型的把摘要寫進 state.log，所以兩邊都收。 */
async function runOne(fn, over) {
  const state = await makeState({ ...PROBE, ...over });
  state.log = [];
  seedRng(7);
  let ret;
  try { ret = fn(state); } finally { unseedRng(); }
  const lines = ret === undefined ? [] : (Array.isArray(ret) ? ret : [ret]);
  return { state, txt: [...lines, ...state.log] };
}

/*
 * 逐位元比對兩個 state。
 * state.log 不進比對 —— say() 型的 fx 把摘要寫進那裡，那一份算摘要不算 state，
 * 混在一起比會讓用詞差異報成「state 不同」。
 */
function deepDiff(a, b, where, out) {
  if (where === 'log') return out;
  if (Object.is(a, b)) return out;
  const objA = a && typeof a === 'object';
  const objB = b && typeof b === 'object';
  if (!objA || !objB) { out.push(where + '：' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); return out; }
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    deepDiff(a[key], b[key], where ? where + '.' + key : key, out);
  }
  return out;
}

describe('effect() 造出來的 fx 跟手寫的 fx 等價', () => {
  test('施加後的 state 逐位元相同 —— 收邊前與收邊後都比', async () => {
    const bad = [];
    for (const sample of SAMPLES) {
      const hand = await runOne(sample.fx);
      const made = await runOne(effect(sample.decl));
      const raw = deepDiff(hand.state, made.state, '', []);
      const hand2 = await runOne(sample.fx);
      const made2 = await runOne(effect(sample.decl));
      clampAll(hand2.state);
      clampAll(made2.state);
      const closed = deepDiff(hand2.state, made2.state, '', []);
      for (const line of new Set([...raw, ...closed])) bad.push(`${sample.id}　${sample.from}　${line}`);
    }
    assert.deepEqual(bad, [], '宣告式跑出來的 state 跟手寫的不一樣：\n  ' + bad.join('\n  '));
  });

  /*
   * 欄位表的定義域比手寫 fx 的 inline clamp 早一步收邊，所以在貼著邊界的狀態上，
   * 收邊「前」是會有差的（reg 99 + 2 → 手寫 101、宣告 100）。遊戲真正留下的是
   * 收邊「後」那一份 —— clampAll() 在每個 fx 之後都會跑。這條檢查的是那一份。
   */
  test('貼著邊界也一樣 —— reg 99 · debt 2，收邊後相同', async () => {
    const edge = { reg: 99, debt: 2, board: 99, talent: 99, mood: 99, trust: 99 };
    const bad = [];
    for (const sample of SAMPLES) {
      const hand = await runOne(sample.fx, edge);
      const made = await runOne(effect(sample.decl), edge);
      clampAll(hand.state);
      clampAll(made.state);
      for (const line of deepDiff(hand.state, made.state, '', [])) bad.push(`${sample.id}　${line}`);
    }
    assert.deepEqual(bad, [], '收邊之後還是不一樣：\n  ' + bad.join('\n  '));
  });
});

describe('生成的摘要跟手寫的那句', () => {
  test('十二筆裡有八筆一字不差', async () => {
    const same = [];
    const bad = [];
    for (const sample of SAMPLES) {
      const hand = await runOne(sample.fx);
      const made = await runOne(effect(sample.decl));
      const want = sample.txt || hand.txt;
      if (!sample.txt) same.push(sample.id);
      try {
        assert.deepEqual(made.txt, want);
      } catch {
        bad.push(`${sample.id}　${sample.from}\n      現在　${hand.txt.map(strip).join(' ⏎ ')}`
          + `\n      生成　${made.txt.map(strip).join(' ⏎ ')}`);
      }
    }
    assert.deepEqual(bad, [], '生成的句子跟釘住的不一樣：\n  ' + bad.join('\n  '));
    assert.equal(same.length, 8, `一字不差的變成 ${same.length} 筆了（應該是 8）：${same.join(' ')}`);
  });

  test('金額寫成基準幣值的 $NNM —— repriceTxt 比對得到的形狀', async () => {
    const made = await runOne(effect({ money: -12, debt: -9 }));
    assert.equal(made.txt[0], '資金 -$12M、安全債 -9');
  });

  test('欄位順序照宣告的順序，不照欄位表的順序', async () => {
    const forth = await runOne(effect({ trust: +5, reg: +3 }));
    const back = await runOne(effect({ reg: +3, trust: +5 }));
    assert.equal(forth.txt[0], '公眾信任 +5、全球監管 +3');
    assert.equal(back.txt[0], '全球監管 +3、公眾信任 +5');
  });

  test('計數欄位一樣入帳 —— 團隊頁看得到累計值，那每一次加減也要看得到', async () => {
    const made = await runOne(effect({ money: -4, sins: +1, talent: -4 }));
    assert.equal(made.txt[0], '資金 -$4M、爭議決策 +1、人才 -4');
    assert.equal(made.state.sins, 1);
  });

  test('表上沒有的欄位會當場炸掉，不會安靜地被忽略', async () => {
    const state = await makeState(PROBE);
    assert.throws(() => effect({ nosuchfield: +1 })(state), /不存在的鍵：nosuchfield/);
    assert.throws(() => effect({ talnet: -5 })(state), /不存在的鍵：talnet/);
  });
});

describe('marksOf 對兩種寫法給出同一組側寫', () => {
  /*
   * effect() 回傳的是一支通用施加器 —— 它的原始碼裡一個 state.trust += 都沒有。
   * 所以 marksOf 不能靠**掃 fx 的原始碼**推側寫：那樣宣告式寫的那一半會安靜地
   * 歸零，連帶結局的回顧、對手怎麼讀你（economy.mjs 的 rivalEcho 讀 marks.open /
   * marks.cover）、安全鏈的計數，全部一起。
   *
   * 下面每一筆都是「同一個效果的兩種寫法」，九種側寫各至少走到一次。
   */
  const CASES = [
    { decl: { trust: +6, board: -4 }, fx: (state) => { state.trust += 6; state.board -= 4; } },
    { decl: { trust: +6, reg: +3 }, fx: (state) => { state.trust += 6; state.reg += 3; } },
    { decl: { sins: +2 }, fx: (state) => { state.sins += 2; } },
    { decl: { coverups: +1 }, fx: (state) => { state.coverups += 1; } },
    { decl: { board: +5, trust: -4 }, fx: (state) => { state.board += 5; state.trust -= 4; } },
    { decl: { money: -10, debt: -5 }, fx: (state) => { state.money -= 10; state.debt = Math.max(0, state.debt - 5); } },
    { decl: { money: -10, trust: +4 }, fx: (state) => { state.money -= 10; state.trust += 4; } },
    { decl: { money: -10, talent: +3 }, fx: (state) => { state.money -= 10; state.talent += 3; } },
    { decl: { debt: -6 }, fx: (state) => { state.debt = Math.max(0, state.debt - 6); } },
    { decl: { debt: +6 }, fx: (state) => { state.debt += 6; } },
    { decl: { talent: +5, board: -5 }, fx: (state) => { state.talent += 5; state.board -= 5; } },
    { decl: { talent: -5 }, fx: (state) => { state.talent -= 5; } },
    { decl: { reg: +4 }, fx: (state) => { state.reg = clamp(state.reg + 4, 0, 100); } },
    { decl: { mood: +3 }, fx: (state) => { state.mood = clamp(state.mood + 3, 0, 100); } },
    { decl: { align: +2 }, fx: (state) => { state.align += 2 * gainDecay(state.align); } },
    { decl: { compute: { rand: [18, 26], int: true } }, fx: (state) => { state.compute += 18; } },
    { decl: { debt: { rand: [-6, -3] } }, fx: (state) => { state.debt -= 4; } },
    { decl: { set: { cancerGift: 2 } }, fx: (state) => { state.cancerGift = 2; } },
  ];

  test('十八組等價寫法，marksOf 給出同一組', () => {
    const bad = [];
    for (const one of CASES) {
      const want = marksOf({ fx: one.fx });
      const got = marksOf({ fx: effect(one.decl) });
      if (want.join() !== got.join()) {
        bad.push(`${JSON.stringify(one.decl)}　手寫 [${want}]　宣告 [${got}]`);
      }
    }
    assert.deepEqual(bad, [], '兩種寫法推出來的側寫不一樣：\n  ' + bad.join('\n  '));
  });

  test('十二個樣本也一樣', () => {
    const bad = [];
    for (const sample of SAMPLES) {
      const want = marksOf({ fx: sample.fx });
      const got = marksOf({ fx: effect(sample.decl) });
      if (want.join() !== got.join()) bad.push(`${sample.id}　手寫 [${want}]　宣告 [${got}]`);
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('九種側寫在上面全部走到過 —— 不然這幾條只是在比兩個空陣列', () => {
    const seen = new Set();
    for (const one of CASES) for (const mark of marksOf({ fx: effect(one.decl) })) seen.add(mark);
    const want = ['open', 'cover', 'pay', 'mend', 'defer', 'people', 'spend', 'invite', 'quiet'];
    assert.deepEqual(want.filter((k) => !seen.has(k)), []);
  });

  test('raw: 那一格還是掃原始碼 —— 條件分支裡的欄位也算進去', () => {
    const inner = (state) => {
      state.money -= 26;
      if (chance(0.3)) { state.trust -= 8; state.board += 5; }
    };
    assert.deepEqual(marksOf({ fx: effect({ raw: inner }) }), marksOf({ fx: inner }));
    assert.ok(marksOf({ fx: effect({ raw: inner }) }).includes('cover'));
  });

  test('選項上手寫的 mark 仍然蓋過推導', () => {
    assert.deepEqual(marksOf({ mark: ['open'], fx: effect({ talent: -5 }) }), ['open']);
  });

  test('raw: 不能再配欄位或動詞 —— 那兩半只會有一半生效', () => {
    assert.throws(() => effect({ raw: (state) => '', money: -5 }), /逃生口/);
  });
});

describe('欄位表的定義域跟 clampAll() 是同一份', () => {
  /*
   * 檢查的是「表上寫 0~100、clampAll 收 0~120」這種漂移：兩邊都不會報錯，
   * 但每個 fx 之後 clampAll 都會跑一次，所以玩家拿到的永遠是 clampAll 那一份，
   * 而摘要印的是欄位表那一份。兩邊的界都讀 derive.mjs 的 BOUNDS：clampAll 一欄一行
   * state.X = clamp(state.X, ...BOUNDS.X)，這裡照那一行讀出它收哪一欄，界取 BOUNDS 的那一格
   * （上界是 Infinity 的就是沒有上界）。讀別一欄那一格的行（state.trust 讀 BOUNDS.reg）不算收到。
   */
  const body = fs.readFileSync(path.join(SRC_DIR, 'derive.mjs'), 'utf8');
  const block = body.slice(body.indexOf('export function clampAll')).split('\n}')[0];
  const closed = {};
  for (const m of block.matchAll(/state\.(\w+)\s*=\s*clamp\(state\.\1,\s*\.\.\.BOUNDS\.\1\)/g)) {
    const [min, max] = (BOUNDS || {})[m[1]] || [];
    closed[m[1]] = max === Infinity ? { min } : { min, max };
  }

  /* 表上有界、clampAll 沒收的例外名單。 */
  /* 公約履約由 accord.mjs 動它的十一處當場收（界讀 BOUNDS.pact）；三個計數欄位只會往上加，下界 0 只是防呆。 */
  const NOT_IN_CLAMP_ALL = ['pact', 'sins', 'coverups', 'incidents'];

  test('剖析器真的讀到東西了', () => {
    assert.ok(Object.keys(closed).length >= 9,
      `只從 clampAll 讀到 ${Object.keys(closed).length} 個欄位，剖析器八成壞了`);
  });

  test('clampAll 收的每一個欄位，表上的上下界一模一樣', () => {
    const bad = [];
    for (const [key, want] of Object.entries(closed)) {
      const field = FIELDS[key];
      if (!field) { bad.push(`clampAll 收 ${key}，欄位表上沒有它`); continue; }
      if (field.min !== want.min) bad.push(`${key} 下界：表上 ${field.min}、clampAll ${want.min}`);
      if (field.max !== want.max) bad.push(`${key} 上界：表上 ${field.max}、clampAll ${want.max}`);
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('表上有界、clampAll 沒收的只有公約履約與三個計數欄位', () => {
    const extra = Object.keys(FIELDS)
      .filter((key) => FIELDS[key].min !== undefined || FIELDS[key].max !== undefined)
      .filter((key) => !(key in closed) && !NOT_IN_CLAMP_ALL.includes(key));
    assert.deepEqual(extra, [],
      `這幾欄的上下界只有欄位表知道，clampAll 不收：${extra.join('、')}`);
  });
});

describe('repriceRun 對兩種寫法產出同樣的金額與字串', () => {
  /*
   * 宣告裡的 money: -12 是基準幣值，跟內容裡寫死的 12 同一個單位；生成的字是 $12M，
   * 形狀跟手寫的一樣，所以 repriceRun 內層的 repriceTxt 照樣改得動。
   * 順序是「先生成，再交給 repriceRun 改寫」—— 生成端完全不必讀當期物價。
   */
  const CAPS = [5, 50, 78];

  async function priced(fn, cap) {
    const state = await makeState({ ...PROBE, cap, money: 5e6 });
    state.log = [];
    const before = state.money;
    seedRng(7);
    let out;
    try { out = repriceRun(state, () => fn(state), '選項', true); } finally { unseedRng(); }
    const lines = out === undefined ? [] : (Array.isArray(out) ? out : [out]);
    return { spent: state.money - before, txt: [...lines, ...state.log] };
  }

  test('三個能力等級上，資金差逐位元相同', async () => {
    const bad = [];
    for (const cap of CAPS) {
      for (const sample of SAMPLES) {
        const hand = await priced(sample.fx, cap);
        const made = await priced(effect(sample.decl), cap);
        if (!Object.is(hand.spent, made.spent)) {
          bad.push(`cap ${cap}　${sample.id}　手寫 ${hand.spent}　宣告 ${made.spent}`);
        }
      }
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  test('摘要一字不差的那八筆，換算過的字串也一字不差', async () => {
    const bad = [];
    for (const cap of CAPS) {
      for (const sample of SAMPLES.filter((one) => !one.txt)) {
        const hand = await priced(sample.fx, cap);
        const made = await priced(effect(sample.decl), cap);
        if (hand.txt.join('⏎') !== made.txt.join('⏎')) {
          bad.push(`cap ${cap}　${sample.id}\n      手寫　${hand.txt.map(strip).join(' ⏎ ')}`
            + `\n      宣告　${made.txt.map(strip).join(' ⏎ ')}`);
        }
      }
    }
    assert.deepEqual(bad, [], '換算之後的字串對不上：\n  ' + bad.join('\n  '));
  });

  test('金額真的被換算過 —— 不然上面兩條是在比兩份沒動過的字', async () => {
    const low = await priced(effect(SAMPLES[0].decl), 5);
    const high = await priced(effect(SAMPLES[0].decl), 78);
    assert.ok(Math.abs(high.spent) > Math.abs(low.spent) * 100,
      `cap 5 花 ${low.spent}、cap 78 花 ${high.spent} —— 沒有換算`);
    assert.ok(!high.txt[0].includes('$12M'), `cap 78 還印著基準幣值：${high.txt[0]}`);
  });
});

describe('effect() 是 function 宣告', () => {
  test('不是 const 箭頭函式 —— 19 個內容檔會在頂層呼叫它', () => {
    /* 內容檔跟 events.mjs 同在一個 4 個模組的循環群組裡。const 綁定在模組
       求值之前是 TDZ，function 宣告在實例化階段就綁好了。 */
    assert.equal(typeof effect, 'function');
    assert.match(effect.toString(), /^function\s/);
  });

  test('回傳的是函式，而且宣告掛在它身上', () => {
    const decl = { money: -12 };
    const fn = effect(decl);
    assert.equal(typeof fn, 'function');
    assert.equal(fn.decl, decl);
  });

  test('接得住第二個參數 —— 呼叫端是 o.fx(state, data)', async () => {
    const state = await makeState(PROBE);
    let got = null;
    effect({ raw: (one, data) => { got = data; return ''; } })(state, { seed: 7 });
    assert.deepEqual(got, { seed: 7 });
  });
});
