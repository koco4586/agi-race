import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { enableAuto, makeState } from '../helpers.mjs';

/* signAccord() 會畫一整頁金框並等按鍵 —— 沒有先打開無人值守模式，
   這個檔案會停在那裡不動。必須早於任何 src 的 import。 */
enableAuto();

const { ACCORD_PHASES, accordPhase } = await import('../../src/core/tables.mjs');
const { nudgeAccord } = await import('../../src/derive.mjs');
const { ACCORD_STAGES, TALK_EVENTS, ACTION_ACCORD } = await import('../../src/storylines/accord.mjs');
/* 共管那一項是 registry 推進 ACTIONS 的，不先接線就掃不到它 */
await import('../../src/registry.mjs');
const { visibleActions } = await import('../../src/actions.mjs');
/* 有內文要跟著物價換算的事件，b 是函式而不是陣列 —— 一律經過 bodyOf 才看得到行數 */
const { bodyOf } = await import('../../src/screens.mjs');
const { rand, seedRng, strip, unseedRng } = await import('../../src/core/util.mjs');
const { accordAsk, accordSign, accordStageEvent, accordTick, pactTick, talkEvent } = await import('../../src/storylines/accord.mjs');
const { header } = await import('../../src/dashboard.mjs');
const { dawnReportPage } = await import('../../src/storylines/dawn.mjs');
const { checkEnd } = await import('../../src/endings.mjs');
const { actionItems, actionMenu } = await import('../../src/loop.mjs');

/*
 * 全球共管（storylines/accord.mjs；進度條的加減在 derive.mjs 的 nudgeAccord），各組檢查的事：
 *
 *   進度條：加分頂在 96，最後那一筆永遠由你簽
 *     別人推的加分頂在 96，已經過 96 的不被加分壓回，扣分照扣到 0；96 與 99 的時候行動還在選單上。
 *   進度條：簽字的保險絲
 *     accordSign 在 99 不簽，在 100 選了簽署就簽成、履約度起算；已經簽過的不再簽。
 *     回報「剛好 100 點的時候不會跳事件」由這一組與「加分頂在 96」那一組檢查。
 *   進度到 100 先問，選了「簽署」才簽
 *     保險絲與行動推滿走同一頁：記下問的那一季；選了簽署，效果逐欄等於那一頁寫死的數。
 *   不簽
 *     記下拒簽；活著的每一家 agg −0.18、曙光 base ×0.55；沒簽、進度不動、時間線多一筆深紅框。
 *     2045 年收場是 TIMEOUT；進度扣回 60 之後，自動玩家照常挑行動，不短路成第一個可選項。
 *   不簽之後，共管整條拿掉
 *     進度 60 與 100：選單、簡報那一行、儀表板那一行都不在。
 *     accordTick、talkEvent、accordStageEvent、accordSign、accordAsk 五個入口不動 state、不抽亂數。
 *   問過一次之後
 *     簽了、公約失效、再推到 100：不再問，直接簽，不抽亂數。
 *   進度條：它自己的事件
 *     談判桌上至少六個事件鋪滿四個階段，各有三個選項、考據與會動進度條的效果。
 *     最溫和那一支加起來不超過十五點，事件量跟簽成之後同一個量級；回報「沒有自己的隨進度條的事件」由這一組檢查。
 *   進度條：說明跟著它走
 *     說明掛在 state.accord，進度不同說明就不同，換段的門檻對得上四個談判階段；回報「說明都是一樣的」由這一組檢查。
 *   共同緊急暫停：記下被按的那一家
 *     jointHaltEvent 那一頁選了轉鑰匙（GOOD=1 按第一項），state.haltWho 多一筆被轉那一家的 key。
 *     第 41 條其餘的機制（送不送通報、轉與不轉、自動暫停、監測格）在 test/contract/joint-halt.test.mjs。
 */

/* 無人值守下那一頁由 GOOD=1 代按：挑第一項「簽署」，不抽亂數。跑完還原。 */
async function withGood(fn) {
  const was = process.env.GOOD;
  process.env.GOOD = '1';
  try {
    return await fn();
  } finally {
    if (was === undefined) delete process.env.GOOD;
    else process.env.GOOD = was;
  }
}

/*
 * 無人值守下那一頁沒有 policy、沒有灰項：先抽 chance(0.72) 挑第一項，沒中再 pick 一次。
 * 種子 2 的頭兩顆是 0.81、0.56 —— 沒挑第一項，pick 到索引 1，也就是「不簽」。
 */
const REFUSE_SEED = 2;
/* 種子 5 的第一顆是 0.014，比行動成功率的下限 0.05 還低：推一次一定談成 */
const ACT_SEED = 5;

/* 推到 accord 的一局：曙光已揭露（行動才解鎖）、公信力過門檻、第二家已經解散（驗「活著的才動」） */
async function fullState(accord) {
  const state = await makeState({ accord, turn: 38 });
  state.dawn.revealed = true;
  state.rivals[1].alive = false;
  return state;
}

/* 保險絲問，種子 2 讓那一頁挑「不簽」 */
async function refuse(state) {
  seedRng(REFUSE_SEED);
  try {
    await accordSign(state);
  } finally {
    unseedRng();
  }
}

/* 跑一次 fn(state)：same 是 state 一個字都沒變，drew 是它抽過亂數（下一顆跟沒跑過的時候不一樣） */
async function measure(state, fn) {
  const was = JSON.stringify(state);
  seedRng(11);
  const want = rand();
  seedRng(11);
  try {
    await fn(state);
    return { same: JSON.stringify(state) === was, drew: rand() !== want };
  } finally {
    unseedRng();
  }
}
describe('進度條：加分頂在 96，最後那一筆永遠由你簽', () => {
  test('別人推的進度最多到 96', () => {
    for (const [from, d] of [[0, 12], [50, 10], [90, 12], [95, 8], [96, 10]]) {
      const state = { accord: from };
      nudgeAccord(state, d);
      assert.ok(state.accord <= 96, `從 ${from} 加 ${d} 變成 ${state.accord}`);
    }
  });

  test('已經在 96 以上的時候，加分不會反過來把它壓下來', () => {
    /* Math.min(96, accord + accordShift) 單獨用會把 98 壓成 96 —— 那是扣分，不是加分 */
    for (const from of [97, 98, 99, 100]) {
      const state = { accord: from };
      nudgeAccord(state, 9);
      assert.equal(state.accord, from, `${from} 被加分壓成了 ${state.accord}`);
    }
  });

  test('扣分還是能扣到 0 —— 頂的只有加分那一邊', () => {
    const state = { accord: 4 };
    nudgeAccord(state, -9);
    assert.equal(state.accord, 0);
  });

  test('行動在滿格之前一直按得到', () => {
    /* 走玩家看到的那一支：行動在不在選單上，只看 visibleActions() 的回傳值。
       世界 L2 那兩項讀 levelOf(worldCap(state))，探針要帶 rivals */
    const can = (accord) => visibleActions({
      accord, dawn: { revealed: true }, cap: 60, align: 55, trust: 70, rivals: [],
      incidents: 2, coverups: 0, sins: 0, debt: 10, openReports: 2, turn: 30, stage: 3,
    }).includes(ACTION_ACCORD);
    assert.ok(can(96), '96 的時候按不到 —— 那正是別人推滿之後會卡住的位置');
    assert.ok(can(99), '99 的時候按不到');
  });
});

describe('進度條：簽字的保險絲', () => {
  test('accordSign 在滿格的時候會簽，沒滿不會', async () => {
    const { accordSign } = await import('../../src/storylines/accord.mjs');
    const mk = async (accord) => {
      const state = await makeState({ accord, turn: 30 });
      state.united = false;
      return state;
    };
    const a = await mk(99);
    await accordSign(a);
    assert.ok(!a.united, '99 就簽了');

    /* 滿格之後問的那一頁由無人值守代按：GOOD=1 挑第一項「簽署」 */
    const b = await mk(100);
    await withGood(() => accordSign(b));
    assert.ok(b.united, '滿了卻沒有簽 —— 這就是玩家看到的那條死路');
    assert.ok(b.pact > 0, '簽了但履約度沒有起算');
  });

  test('已經簽過的不會再簽一次', async () => {
    const { accordSign } = await import('../../src/storylines/accord.mjs');
    const state = await makeState({ accord: 100, turn: 30 });
    state.united = true; state.unitedTurn = 12; state.pact = 50;
    await accordSign(state);
    assert.equal(state.unitedTurn, 12, '重簽了一次');
    assert.equal(state.pact, 50);
  });
});

describe('進度到 100 先問，選了「簽署」才簽', () => {
  /*
   * 簽署那一頁寫死的效果，逐欄對：履約 88、活著的每一家 care ×1.6、agg ×0.82、曙光 base ×0.55、
   * 信任 +14、民意 +10、董事會 +6。trust / board 另外加上推滿那一下自己動的量。
   */
  const assertSigned = (before, state, trust, board) => {
    assert.equal(state.united, true, '選了簽署卻沒有簽成');
    assert.equal(state.unitedTurn, before.turn);
    assert.equal(state.pact, 88);
    state.rivals.forEach((rival, i) => {
      const was = before.rivals[i];
      assert.equal(rival.care, was.alive ? was.care * 1.6 : was.care, rival.key + ' 的 care');
      assert.equal(rival.agg, was.alive ? was.agg * 0.82 : was.agg, rival.key + ' 的 agg');
    });
    assert.equal(state.dawn.base, before.dawn.base * 0.55);
    assert.equal(state.trust, before.trust + trust + 14);
    assert.equal(state.mood, before.mood + 10);
    assert.equal(state.board, before.board + board + 6);
  };

  test('保險絲：問的那一季記下來，選了簽署才走簽署那一頁的效果', async () => {
    const state = await fullState(100);
    const before = JSON.parse(JSON.stringify(state));
    await withGood(() => accordSign(state));
    assert.equal(state.accordAsked, before.turn, '沒有記下問的那一季 —— 那一頁沒有出現');
    assertSigned(before, state, 0, 0);
  });

  test('行動推滿：同一頁、同一套效果（推的那一下信任 +3、董事會 −2）', async () => {
    const state = await fullState(95);
    const before = JSON.parse(JSON.stringify(state));
    seedRng(ACT_SEED);
    try {
      await withGood(() => ACTION_ACCORD.run(state));
    } finally {
      unseedRng();
    }
    assert.equal(state.accord, 100, '這一下沒有推滿，探針壞了');
    assert.equal(state.accordAsked, before.turn, '沒有記下問的那一季 —— 那一頁沒有出現');
    assertSigned(before, state, 3, -2);
  });
});

describe('不簽', () => {
  test('拒簽全球共管協議：記下拒簽，還在的對手激進度與曙光的推進速度下降，共管進度不動', async () => {
    const state = await fullState(100);
    const before = JSON.parse(JSON.stringify(state));
    await refuse(state);
    assert.equal(state.accordAsked, before.turn);
    assert.equal(state.accordRefused, true, '選了不簽卻沒有記下來');
    assert.equal(state.united, false);
    assert.equal(state.accord, 100, '進度被動過 —— 拒簽之後它還有別的讀者');
    state.rivals.forEach((rival, i) => {
      const was = before.rivals[i];
      assert.equal(rival.agg, was.alive ? was.agg - 0.18 : was.agg, rival.key + ' 的 agg');
    });
    assert.equal(state.dawn.base, before.dawn.base * 0.55);
    assert.equal(state.timeline.length, before.timeline.length + 1);
    const last = state.timeline[state.timeline.length - 1];
    assert.deepEqual([last.kind, last.text], ['crimson', '沒有簽署全球共管協議']);
  });

  test('不簽之後 2045 年收場是 TIMEOUT，不是 UNITED', async () => {
    const state = await fullState(100);
    await refuse(state);
    Object.assign(state, { year: 2045, q: 1 });
    assert.deepEqual(checkEnd(state), ['TIMEOUT']);
  });

  test('拒簽之後進度被扣回 60：自動玩家照常往下走，不會短路成第一個可選項', async () => {
    /*
     * 對照組是同一局拿掉拒簽、進度歸零、曙光未揭露 —— 那兩行共管的規則都不成立。
     * 安全債 40 讓兩邊都走到「先還債」那一行（紅隊演練，不是第一個可選項）。
     * 種子 1 的第一顆是 0.18：不讀拒簽的那一版會在 chance(0.55) 中獎，退到第一個可選項。
     */
    const state = await fullState(100);
    await refuse(state);
    Object.assign(state, { accord: 60, debt: 40, money: 5e9 });
    const control = JSON.parse(JSON.stringify(state));
    Object.assign(control, { accordRefused: false, accord: 0 });
    control.dawn.revealed = false;
    const choose = async (st) => {
      seedRng(1);
      try {
        return await actionMenu(st);
      } finally {
        unseedRng();
      }
    };
    const got = await choose(state);
    assert.equal(got, await choose(control));
    assert.notEqual(got, actionItems(state).find((it) => !it.disabled).value, '兩邊都挑第一個可選項，探針分不出短路');
  });
});

describe('不簽之後，共管整條拿掉', () => {
  /* 拒簽之後進度可能停在 100，也可能被別的內容扣回 100 以下 */
  for (const accord of [60, 100]) {
    test(`進度 ${accord}：選單、簡報那一行、儀表板那一行都不在；五個入口不動 state、不抽亂數`, async () => {
      const state = await fullState(100);
      await refuse(state);
      state.accord = accord;
      const shown = (st) => ({
        action: visibleActions(st).includes(ACTION_ACCORD),
        brief: dawnReportPage(st, 1).fx.includes('新的行動：' + ACTION_ACCORD.label),
        dash: header(st).map(strip).some((line) => line.includes('全球共管公約')),
      });
      assert.deepEqual(shown(state), { action: false, brief: false, dash: false });
      /* 同一局沒有拒簽的話，進度 60 那三樣都在 —— 探針量得到差別 */
      if (accord < 100) {
        assert.deepEqual(shown({ ...state, accordRefused: false }), { action: true, brief: true, dash: true });
      }
      for (const [name, fn] of [['accordTick', accordTick], ['talkEvent', talkEvent],
        ['accordStageEvent', accordStageEvent], ['accordSign', accordSign], ['accordAsk', accordAsk]]) {
        assert.deepEqual(await measure(state, fn), { same: true, drew: false }, name);
      }
    });
  }
});

describe('問過一次之後', () => {
  test('公約失效之後再推到 100：不再問，直接簽，一顆亂數都不抽', async () => {
    const state = await fullState(100);
    await withGood(() => accordSign(state));
    const asked = state.accordAsked;
    assert.ok(asked > 0, '第一次到 100 沒有問');
    /* 履約度掉到底，公約失效，進度退回 */
    state.pact = 5;
    seedRng(3);
    pactTick(state);
    unseedRng();
    assert.equal(state.united, false, '公約沒有失效，探針壞了');
    Object.assign(state, { accord: 100, turn: state.turn + 6 });
    const { drew } = await measure(state, accordSign);
    assert.equal(state.united, true, '失效之後再推到 100 沒有簽');
    assert.equal(state.accordAsked, asked, '又問了一次');
    assert.equal(drew, false, '又彈了那一頁（抽了亂數）');
  });
});

describe('進度條：它自己的事件', () => {
  test('談判桌上有六個有選擇的事件，鋪滿整條進度條', () => {
    assert.ok(TALK_EVENTS.length >= 6, `只有 ${TALK_EVENTS.length} 個`);
    const ats = TALK_EVENTS.map((e) => e.at).sort((a, b) => a - b);
    assert.ok(ats[0] <= 12, `第一個要到 ${ats[0]} 點才出現，前面那一段還是空的`);
    assert.ok(ats[ats.length - 1] >= 75, `最後一個在 ${ats[ats.length - 1]}，批准那一段沒有戲`);
    /* 四個階段（0 / 25 / 50 / 75）每一段至少一個 */
    for (const lo of [0, 25, 50, 75]) {
      const hi = lo + 25;
      assert.ok(ats.some((a) => a >= lo && a < hi),
        `${lo}~${hi} 這一段沒有任何事件`);
    }
  });

  /* 宣告式的 fx 把進度條寫在 decl.accord，手寫的還是那一行 nudgeAccord。 */
  const movesAccord = (fx) => (fx.decl
    ? fx.decl.accord !== undefined || /nudgeAccord/.test(String(fx.decl.raw || ''))
    : /nudgeAccord/.test(String(fx)));

  test('每個事件都有三個選項、考據、以及會動進度條的效果', async () => {
    const state = await makeState({ cap: 55 });
    for (const e of TALK_EVENTS) {
      const body = bodyOf(e.b, state, {});
      assert.ok(e.opts.length >= 3, `${e.id} 只有 ${e.opts.length} 個選項`);
      assert.ok(e.ref && e.ref.length > 40, `${e.id} 沒有考據`);
      assert.ok(body.length >= 8, `${e.id} 的本文只有 ${body.length} 行`);
      const moves = e.opts.filter((o) => movesAccord(o.fx)).length;
      assert.ok(moves >= 2, `${e.id} 只有 ${moves} 個選項會動到進度條`);
    }
  });

  test('事件不是進度的來源 —— 最溫和那一支加起來不超過十五點', () => {
    /*
     * 100 是一個門檻，所以進度條末端每一點的邊際值都被放大。
     * 推進是行動的工作，事件的題目是守不守得住。
     * 六則的第一項有五則是守住桌子那一支，各 +3，talkRivalIn 的第一項「拒絕」0：加起來 15；+3 是作者定的數。
     */
    let sum = 0;
    for (const e of TALK_EVENTS) {
      const state = { accord: 40, rivals: [], board: 50, reg: 40, trust: 50, mood: 50,
                  talent: 70, money: 1e6, debt: 20, sins: 0, coverups: 0 };
      e.opts[0].fx(state);
      sum += state.accord - 40;
    }
    assert.ok(sum <= 15, `最溫和那一支加起來是 +${sum}，會把進度條白送出去`);
  });

  test('簽成之前的事件量，跟簽成之後同一個量級', async () => {
    const { PACT_EVENTS } = await import('../../src/storylines/accord.mjs');
    const before = TALK_EVENTS.length + ACCORD_STAGES.length;
    assert.ok(before >= PACT_EVENTS.length * 0.8,
      `簽成之前 ${before} 個、簽成之後 ${PACT_EVENTS.length} 個 —— 最長的那一段還是最空的`);
  });
});

describe('進度條：說明跟著它走', () => {
  test('說明掛的是 state.accord，不是 state.cap', () => {
    assert.equal(ACTION_ACCORD.tag.axis, 'accord',
      '說明還掛在能力上 —— 玩家推十幾季協議會看到一模一樣的兩行字');
  });

  test('同一個能力、不同進度，說明就不一樣', () => {
    const at = (accord) => ACTION_ACCORD.tag({ cap: 55, accord }).join('|');
    const seen = new Set([0, 14, 25, 38, 50, 62, 75, 88, 100].map(at));
    assert.ok(seen.size >= 8, `八個階段只有 ${seen.size} 種說明`);
  });

  test('門檻對得上四個談判階段的邊界', () => {
    const rungs = ACTION_ACCORD.tag.tiers;
    for (const p of ACCORD_PHASES.filter((x) => x.at < 100)) {
      assert.ok(rungs.includes(p.at),
        `「${p.n}」從 ${p.at} 開始，但說明在那裡不換`);
    }
  });

  test('每一段的說明都在它自己那個階段裡', () => {
    /* 例如 50 那一層寫的要是查核，不能還在寫後渠道 */
    const at = (accord) => ACTION_ACCORD.tag({ cap: 55, accord });
    assert.match(at(0).join(''), /桌子|文件/);
    assert.match(at(14).join(''), /後渠道/);
    assert.match(at(50).join(''), /核查|查核/);
    assert.equal(accordPhase(50).n, '查核附件');
  });
});

/* 共同緊急暫停按的是哪一家，記在 state.haltWho；結算頁讀它決定第三級那一家的段落。 */
describe('共同緊急暫停：記下被按的那一家', () => {
  test('jointHaltEvent 按一次推一筆被按那一家的 key，兩次就兩筆', async () => {
    const { jointHaltEvent } = await import('../../src/storylines/accord.mjs');
    const state = await makeState({ turn: 30, pact: 60 });
    state.united = true;
    const [helion, , aurelian] = state.rivals;
    state.jointHalt = aurelian;
    await withGood(() => jointHaltEvent(state));
    assert.deepEqual(state.haltWho, ['aurelian']);
    state.jointHalt = helion;
    await withGood(() => jointHaltEvent(state));
    assert.deepEqual(state.haltWho, ['aurelian', 'helion']);
  });
});
