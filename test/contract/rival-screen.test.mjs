import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState } from '../helpers.mjs';

/*
 * 查看資訊的「對手」那一頁（rivals.mjs 的 rivalPages / rivalScreen）與它印的四家 motto（state.mjs 的 newRivals）。
 *
 * 守的是：
 *   motto 每家兩行、每行不超過 46 欄；
 *   44 與 96 欄沒有一行超寬；96 欄 motto 照原樣兩行，44 欄兩句接成一段再折行，都不截斷；
 *   等級的字、「已解散」都只出在對的那一家；
 *   解散的家留著能力與 motto、不印好感與 agg / care；
 *   agg / care 按家客製：那一家在 RIVAL_WORDS 有表就印表裡的句子，格子照通用表的下限判，沒有表的家印通用句，
 *   兩種的八句都在門檻兩側切換（Antecessor 帶表，另外三家印通用表）；長明的 care 在最高那一檔、落差 ≥ 5 時
 *   care 那一句印 CM_DEEP_LINE（探針的長明落差 12）；
 *   RIVAL_WORDS 的每一張表只有 agg、care 兩欄、各四句字串，鍵是四家的 key；
 *   步調（agg）那一句先除掉這一局難度的係數再分檔（講的是這一家跑多快、不是這一局多難）：四個開局 × 四個難度的開局，同一家印同一句，
 *   Heliacal「全速跑」、長明「跑得比大多數人快」、Antecessor「腳步穩」、Signatory「跟得上」（state.mjs 的 newRivals 給的起始值）；
 *   局中除掉難度之後同一個步調，四個難度印同一句；審慎度（care）那一句不看難度；
 *   每一張表 agg 四格 × care 四格的十六種組合，44 欄折出的行數都不多於通用表最寬的那一對；
 *   每家最近一則新聞（tickRivals 記進 state.rivalLast 的純文字）有就印、沒有就不印，
 *   接在 agg / care 那一句之後，解散的家接在 motto 之後；
 *   分頁照最高那一塊的行數算，一頁最多剛好填滿終端，被 paint() 砍掉的只能是最上面那一行空白：
 *   三份探針在 24 與 44 列、WORST 在 44、50、96 欄 × 24 列都是；
 *   WORST 那條的前提：對手動態四層、第三級解散句、解散句與完整開源那一季的回應當成最近一則印出來，
 *   44 欄折出的行數都不多於最寬的事故句；
 *   --audit / --preview 底下整頁畫完就返回；畫這一頁不寫 state、不抽亂數。
 *
 * 探針：能力 40、對齊的解說頁演過（alignSeen：對手那幾行的對齊跟你自己那一格同一道閘，等它才印）；
 * Heliacal 走到第三級，Signatory 停在第二級，Antecessor 第一級，長明第零級；
 * GONE 再讓 Signatory 解散，OPEN 是沒有人走到第三級、Signatory 停在第二級。三份都在曙光揭露之後，
 * 最近一則新聞只有 Signatory 有，GONE 的 Signatory 帶的是解散那句。Signatory 排在四家的最後，
 * 帶著新聞在 TIERS 與 OPEN、44 與 96 欄都是最高的那一塊（44 欄 11 行、96 欄 8 行，含好感底下那一行），
 * 第一塊 Heliacal 比它矮；
 * GONE 的 Signatory 只剩名字、能力、motto 與解散那句，是四塊裡最矮的。
 * WORST 讓 Signatory 停在第零級、分數 -70，四家都帶最寬的那句事故：
 * 44 欄最高的是 Signatory（12 行，等級的字接不上好感那一行），50 欄最高的是 Heliacal、長明與 Signatory
 * （各 10 行，寬版面；前兩家 motto 第一句折行，Signatory 多好感底下那一行）。
 */

const { displayWidth, rand, seedRng, strip, syncW, unseedRng, wrap } = await import('../../src/core/util.mjs');
const { CM_DEEP_LINE, THRESH, alliedTag, rivalPages, rivalScreen } = await import('../../src/rivals.mjs');
const { RIVAL_WORDS } = await import('../../src/events/rival-events.mjs');
const { COMPANIES, DIFFS, newGame, newRivals } = await import('../../src/state.mjs');
const { capBegin, capEnd, setNoPause } = await import('../../src/core/term.mjs');

const NAMES = { helion: 'Heliacal Dynamics', changming: '長明智算', aurelian: 'Antecessor Labs',
  covenant: 'Signatory Research' };
/* 拿掉的那一句；任何一頁都不准再出現 */
const LOCK_LINE = '你已經跟 Heliacal Dynamics 走到那一步了。這條路一場只有一次。';
const NEWS_CRASH = '發生事故：一次自動化交易造成兩國股市熔斷。 全球監管上升。';
const NEWS_GONE = '在訴訟與撤資中解散，資產被拍賣。';
/* 事故句裡最寬的一句（73 欄，連「· 」75 欄），44 欄折成兩行 */
const NEWS_WIDEST = '發生事故：他們的機器人工廠 AI 為了良率把不良品倒進了河裡。 全球監管上升。';
/* 區塊是逐行 trim 再接起來的，折行處的空格會掉，比對前兩邊都把空格拿掉 */
const squash = (text) => text.split(' ').join('');
const AGG_LINES = ['他們已經不趕了。', '他們跟得上，但不搶跑。', '他們跑得比這個產業裡大多數人快。',
  '他們在全速跑，而且沒有煞車的打算。'];
const CARE_LINES = ['安全在他們那裡是一份文件，不是一個部門。', '有人在管這件事，但不是最大聲的那一個。',
  '他們真的在投入，而且看得到成果。', '他們把煞車踩得比誰都深。'];

/*
 * 分數：Heliacal 60（估值第二階）、Signatory 42（對齊研究按過 5 次，那一項是 0）、Antecessor 40、
 * 長明 18（你的能力 40 減長明的 22：長明的分數是這一刻的領先，畫這一頁的時候現算）。
 */
async function probe(rel, gone = []) {
  const state = await makeState({
    cap: 40, valTier: 2, osOpen: 25, openReports: 1, acts: { align: 5 }, alignSeen: true,
    marks: { cover: 5, defer: 1, invite: 3, open: 10, mend: 6 },
    rel: { helion: 0, changming: 0, aurelian: 0, covenant: 0, ...rel },
  });
  const stats = { helion: [58.3, 31], changming: [22, 10], aurelian: [36.5, 31], covenant: [29.8, 12] };
  for (const rival of state.rivals) {
    [rival.cap, rival.align] = stats[rival.key];
    rival.alive = !gone.includes(rival.key);
  }
  state.dawn.revealed = true;
  state.dawn.cap = 31.2;
  state.rivalLast.covenant = { turn: 19, text: NEWS_CRASH };
  for (const key of gone) state.rivalLast[key] = { turn: 20, text: NEWS_GONE };
  return state;
}
const TIERS = await probe({ helion: 3, covenant: 2, aurelian: 1 });
const GONE = await probe({ helion: 3, covenant: 2, aurelian: 1 }, ['covenant']);
const OPEN = await probe({ covenant: 2, aurelian: 1 });
/* Signatory 的分數：open 10 - cover 20 - spend 60 = -70 */
const WORST = await probe({ helion: 3, aurelian: 1 });
WORST.marks = { cover: 5, spend: 2, open: 5 };
for (const rival of WORST.rivals) WORST.rivalLast[rival.key] = { turn: 19, text: NEWS_WIDEST };

/* 在指定的終端尺寸下畫整頁，回傳去掉色碼的每一頁。 */
function pagesAt(cols, rows, state) {
  fixTerm(cols, rows);
  syncW();
  try {
    return rivalPages(state).map((page) => page.map(strip));
  } finally {
    fixTerm(100, 44);
    syncW();
  }
}

/* 一家的區塊：從那一家的名字那一行（「★」或「·」開頭）到下一個空行，每一行去掉縮排。 */
function blockRows(pages, key) {
  const lines = pages.flat();
  const at = lines.findIndex((line) => /^ {2}[★·] /.test(line) && line.includes(NAMES[key]));
  assert.ok(at >= 0, `頁上找不到 ${NAMES[key]} 那一行`);
  const block = [];
  for (let i = at; i < lines.length && lines[i].trim(); i++) block.push(lines[i].trim());
  return block;
}

/* 同一個區塊接成一串。 */
const blockOf = (pages, key) => blockRows(pages, key).join('');

/*
 * 一頁的上限是終端列數 rows。paint() 只畫 rows - 1 行、多的從最上面砍，而每一頁最上面是狀態條那一行空白：
 * 剛好 rows 行的頁被砍掉的就是它，狀態條與內容都還在。所以頁長不超過 rows，等於 rows 的頁第一行要是空白。
 */
function assertFits(pages, rows, where) {
  const lens = pages.map((page) => page.length).join(' / ');
  for (const page of pages) {
    assert.ok(page.length <= rows, `${where}：每頁 ${lens} 行，有一頁高過終端`);
    if (page.length === rows) assert.equal(page[0], '', `${where}：每頁 ${lens} 行，填滿終端的那一頁第一行不是空白`);
  }
}

describe('四家的 motto', () => {
  test('每家兩行，每行不超過 46 顯示欄', () => {
    const lines = newRivals(1).flatMap((rival) => {
      assert.equal(rival.motto.length, 2, `${rival.name} 的 motto 不是兩行`);
      return rival.motto;
    });
    assert.equal(lines.length, 8, '四家的 motto 合起來該是 8 行，實際 ' + lines.length + ' 行');
    for (const line of lines) assert.ok(displayWidth(line) <= 46, `${displayWidth(line)} 欄：${line}`);
  });
});

describe('對手頁的版面', () => {
  /* 44 欄兩句直接相接（每一句都以「。」結尾）再照 screenW - 6 折行；96 欄每一句自己一行 */
  test('44 與 96 欄：沒有一行超過版面寬度；motto 在 44 欄合成一段、96 欄兩行，都不截斷', () => {
    for (const [cols, width] of [[46, 44], [98, 96]]) {
      for (const state of [TIERS, GONE]) {
        const pages = pagesAt(cols, 44, state);
        for (const line of pages.flat()) {
          assert.ok(displayWidth(line) <= width, `${width} 欄的頁上有一行 ${displayWidth(line)} 欄：${line}`);
        }
        for (const rival of state.rivals) {
          const rows = '\n' + blockRows(pages, rival.key).join('\n') + '\n';
          const want = (width === 44 ? wrap(rival.motto.join(''), width - 6) : rival.motto).join('\n');
          assert.ok(rows.includes('\n' + want + '\n'), `${width} 欄：${rival.name} 的 motto 應該印成\n${want}\n實際是${rows}`);
        }
      }
    }
  });

  /* 96 欄的等級字接在名字那一行，44 欄接在好感那一行（接不下就自己一行），兩條路都要畫 */
  test('44 與 96 欄：等級的字只出在對的那一家；分母是下一級的門檻，第三級不印分數', () => {
    const expect = { helion: '已結盟', covenant: '談過兩次', aurelian: '通過電話', changming: '他們知道你叫什麼' };
    const words = [...Object.values(expect), '談過兩次 · 上限', '已解散'];
    for (const cols of [46, 98]) {
      const pages = pagesAt(cols, 44, TIERS);
      for (const [key, word] of Object.entries(expect)) {
        const block = blockOf(pages, key);
        assert.ok(block.includes(word), `${cols} 欄：${NAMES[key]} 應該印「${word}」：${block}`);
        for (const other of words) {
          if (!word.includes(other)) assert.ok(!block.includes(other), `${cols} 欄：${NAMES[key]} 不該印「${other}」`);
        }
      }
      assert.ok(!blockOf(pages, 'helion').includes('/'), `${cols} 欄：第三級是滿格，不印分數`);
      assert.ok(blockOf(pages, 'aurelian').includes('40 / 55'), `${cols} 欄：Antecessor 第一級，分母是第二級的門檻 55`);
      assert.ok(blockOf(pages, 'covenant').includes('42 / 85'), `${cols} 欄：Signatory 第二級，分母是第三級的門檻 85`);
      assert.ok(blockOf(pages, 'changming').includes('18 / 20'), `${cols} 欄：長明第零級，分母是第一級的門檻 20`);
      const open = pagesAt(cols, 44, OPEN);
      assert.ok(blockOf(open, 'covenant').includes('談過兩次'), `${cols} 欄：沒有鎖的第二級印「談過兩次」`);
      /* 只看等級的字那一段：Signatory 好感底下那一行（SIG_NOTE）可以寫「上限」 */
      assert.ok(!blockOf(open, 'covenant').includes('談過兩次 · 上限'), `${cols} 欄：沒有人走到第三級，第二級不是上限`);
    }
  });

  test('沒有任何一家印鎖那一句：只有一家第三級、沒有人第三級都一樣', () => {
    for (const cols of [46, 98]) {
      const pages = pagesAt(cols, 44, TIERS);
      for (const key of ['helion', 'covenant', 'aurelian', 'changming']) {
        assert.ok(!blockOf(pages, key).includes(LOCK_LINE), `${cols} 欄：${NAMES[key]} 不該印鎖那一句`);
      }
      assert.ok(!pagesAt(cols, 44, OPEN).flat().join('').includes('你已經跟'), '沒有人走到第三級也不印');
    }
  });

  /* Heliacal 與 Signatory 都走到第三級、Antecessor 第一級、長明第二級：兩塊「已結盟」在同一頁 */
  test('44 與 96 欄：兩家已結盟同一頁', async () => {
    const state = await probe({ helion: 3, covenant: 3, aurelian: 1, changming: 2 });
    for (const [cols, width] of [[46, 44], [98, 96]]) {
      const pages = pagesAt(cols, 44, state);
      for (const line of pages.flat()) {
        assert.ok(displayWidth(line) <= width, `${width} 欄的頁上有一行 ${displayWidth(line)} 欄：${line}`);
      }
      for (const key of ['helion', 'covenant']) {
        const block = blockOf(pages, key);
        assert.ok(block.includes('已結盟'), `${cols} 欄：${NAMES[key]} 應該印「已結盟」：${block}`);
        assert.ok(!block.includes('/'), `${cols} 欄：${NAMES[key]} 第三級是滿格，不印分數：${block}`);
      }
      const aurelian = blockOf(pages, 'aurelian');
      assert.ok(aurelian.includes('通過電話'), `${cols} 欄：Antecessor 第一級印「通過電話」：${aurelian}`);
      assert.ok(aurelian.includes('40 / 55'), `${cols} 欄：Antecessor 第一級，分母是第二級的門檻 55`);
      const changming = blockOf(pages, 'changming');
      assert.ok(changming.includes('談過兩次'), `${cols} 欄：長明第二級印「談過兩次」：${changming}`);
      assert.ok(changming.includes('18 / ' + THRESH.changming[2]),
        `${cols} 欄：長明第二級，分母是第三級的門檻 ${THRESH.changming[2]}：${changming}`);
      for (const key of Object.keys(NAMES)) {
        const block = blockOf(pages, key);
        assert.ok(!block.includes('你已經跟'), `${cols} 欄：${NAMES[key]} 不該印鎖那一句`);
        assert.ok(!block.includes('上限'), `${cols} 欄：${NAMES[key]} 不該印「上限」`);
      }
      for (const rows of [24, 44]) assertFits(pagesAt(cols, rows, state), rows, `${cols} 欄、${rows} 列`);
    }
  });

  /* 長明三級的門檻寫在 THRESH.changming，好感那一行的分母讀它 */
  test('44 與 96 欄：長明好感那一行的分母照 THRESH.changming', async () => {
    for (const lvl of [0, 1, 2]) {
      const state = await probe({ changming: lvl });
      for (const cols of [46, 98]) {
        const block = blockOf(pagesAt(cols, 44, state), 'changming');
        assert.ok(block.includes('18 / ' + THRESH.changming[lvl]),
          `${cols} 欄：長明第 ${lvl} 級，分母應該是 ${THRESH.changming[lvl]}：${block}`);
      }
    }
  });

  /* 查看資訊選單「對手」那一項接在家數後面的字；解散的家照算 */
  test('alliedTag：沒有、一家、兩家、四家走到第三級；解散的照算', async () => {
    const cases = [
      [{}, [], ''],
      [{ helion: 3 }, [], ' · 已結盟'],
      [{ helion: 3, covenant: 3 }, [], ' · 已結盟 ×2'],
      [{ helion: 3, changming: 3, aurelian: 3, covenant: 3 }, [], ' · 已結盟 ×4'],
      [{ helion: 3, covenant: 3 }, ['helion'], ' · 已結盟 ×2'],
    ];
    for (const [rel, gone, want] of cases) {
      assert.equal(alliedTag(await probe(rel, gone)), want, `${JSON.stringify(rel)} 解散 [${gone}]`);
    }
  });

  /* relScore 是即時算的，解散之後還會跟著標記變，印出來就不是停止累積的分數，所以好感那一行不印 */
  test('44 與 96 欄：解散的那家印「已解散」、留著能力與 motto，不印好感與 agg / care 那一句', () => {
    const covenant = GONE.rivals.find((rival) => rival.key === 'covenant');
    for (const cols of [46, 98]) {
      const pages = pagesAt(cols, 44, GONE);
      const block = blockOf(pages, 'covenant');
      assert.ok(block.includes('已解散'), `${cols} 欄：少了「已解散」`);
      assert.match(block, /能力 \S+ +29\.8 +對齊 +12 /, `${cols} 欄：解散那一刻的能力與對齊要留著`);
      for (const line of covenant.motto) assert.ok(block.includes(line), `${cols} 欄：少了 motto：${line}`);
      assert.ok(!block.includes('好感'), `${cols} 欄：解散的家不印好感`);
      assert.ok(!block.includes('你已經跟'), `${cols} 欄：解散的家不印鎖那一句`);
      for (const line of [...AGG_LINES, ...CARE_LINES]) assert.ok(!block.includes(line), `${cols} 欄：解散的家不該印：${line}`);
      for (const key of ['helion', 'aurelian', 'changming']) {
        assert.ok(!blockOf(pages, key).includes('已解散'), `${cols} 欄：${NAMES[key]} 沒有解散`);
      }
    }
  });

  /* Antecessor 帶自己的表，印它那八句；Heliacal 沒有表，印通用表的八句。兩家踩同一組門檻兩側的值 */
  test('agg / care 的八句在門檻兩側切換：有表的家印自己那八句，沒有表的家印通用八句', () => {
    const cases = [
      ['agg', 0.69, 0], ['agg', 0.70, 1], ['agg', 0.94, 1], ['agg', 0.95, 2], ['agg', 1.19, 2], ['agg', 1.20, 3],
      ['care', 0.54, 0], ['care', 0.55, 1], ['care', 0.99, 1], ['care', 1.00, 2], ['care', 1.79, 2], ['care', 1.80, 3],
    ];
    const tables = [['aurelian', RIVAL_WORDS.aurelian], ['helion', { agg: AGG_LINES, care: CARE_LINES }]];
    for (const [key, table] of tables) {
      for (const [field, value, want] of cases) {
        const state = structuredClone(TIERS);
        state.rivals.find((rival) => rival.key === key)[field] = value;
        const block = blockOf(pagesAt(98, 44, state), key);
        const lines = table[field];
        const shown = lines.filter((line) => block.includes(line));
        assert.deepEqual(shown, [lines[want]], `${NAMES[key]} ${field} ${value} 應該印「${lines[want]}」`);
      }
    }
  });
});

describe('按家客製的 agg / care 句子（events/rival-events.mjs 的 RIVAL_WORDS）', () => {
  /* 四家設同一組 agg / care，共四組：agg 依序落在通用表第 0 到 3 格，care 落在 3 減 agg 的那一格。
     每組兩個值都在不同的格，aggCareLine 把兩格對調就印錯句；四組合起來 agg 與 care 的四格各驗一次。
     0.69 與 0.54 在第 1 格的下限（0.70 / 0.55）之下一點，另外六個值踩在通用表的下限上。
     Antecessor 印它那張表的那兩格，另外三家印通用表那兩格。 */
  test('那一家有表就印表裡的句子、落在跟通用表同一格；沒有表的家印通用句', () => {
    const own = RIVAL_WORDS.aurelian;
    const ownLines = [...own.agg, ...own.care];
    const plainLines = [...AGG_LINES, ...CARE_LINES];
    for (const [aggAt, careAt, agg, care] of [[0, 3, 0.69, 1.80], [1, 2, 0.70, 1.00], [2, 1, 0.95, 0.55],
      [3, 0, 1.20, 0.54]]) {
      const state = structuredClone(TIERS);
      for (const rival of state.rivals) Object.assign(rival, { agg, care });
      const pages = pagesAt(98, 44, state);
      const mine = blockOf(pages, 'aurelian');
      const at = `agg 第 ${aggAt} 格、care 第 ${careAt} 格`;
      assert.deepEqual(ownLines.filter((line) => mine.includes(line)), [own.agg[aggAt], own.care[careAt]],
        `${at}：Antecessor 應該印它那張表的那兩格`);
      assert.deepEqual(plainLines.filter((line) => mine.includes(line)), [], `${at}：Antecessor 不該印通用句`);
      for (const key of ['helion', 'covenant', 'changming']) {
        const block = blockOf(pages, key);
        /* 長明（落差 12）在最高那一檔：care 那一句是 CM_DEEP_LINE，不是通用表最後一格 */
        const deep = key === 'changming' && careAt === CARE_LINES.length - 1;
        const want = deep ? [AGG_LINES[aggAt]] : [AGG_LINES[aggAt], CARE_LINES[careAt]];
        assert.deepEqual(plainLines.filter((line) => block.includes(line)), want,
          `${at}：${NAMES[key]} 應該印通用表那${want.length === 2 ? '兩' : '一'}格`);
        assert.equal(squash(block).includes(squash(CM_DEEP_LINE)), deep,
          `${at}：${NAMES[key]} ${deep ? '沒有印' : '印了'} CM_DEEP_LINE`);
        assert.deepEqual(ownLines.filter((line) => block.includes(line)), [], `${NAMES[key]} 印到了 Antecessor 的表`);
      }
    }
  });

  /*
   * 對手頁把 agg 那句接 care 那句、照 screenW - 6 折行，家表的句子寫長一點，44 欄就多折一行、區塊多一行，
   * 最高的那一頁被 paint() 從上面砍。所以每一張家表的十六種組合，在 44 欄同一家的區塊裡折出的行數，
   * 都不多於通用表最寬的那一對：通用表那一邊把那一家的表暫時拿掉、同樣畫十六種取最高，跑完把表放回去。
   * 探針是 OPEN，同一家的區塊裡只有 agg / care 那幾行跟著變。
   */
  test('44 欄：每一張家表的十六種組合，折出的行數都不多於通用表最寬的那一對', () => {
    const aggs = [0.69, 0.70, 0.95, 1.20];
    const cares = [0.54, 0.55, 1.00, 1.80];
    const rowsOf = (key) => aggs.flatMap((agg) => cares.map((care) => {
      const state = structuredClone(OPEN);
      Object.assign(state.rivals.find((rival) => rival.key === key), { agg, care });
      return blockRows(pagesAt(46, 44, state), key).length;
    }));
    const keys = Object.keys(RIVAL_WORDS);
    assert.ok(keys.length > 0, 'RIVAL_WORDS 沒有任何一張表，這條測不出東西');
    const bad = [];
    for (const key of keys) {
      const own = rowsOf(key);
      const table = RIVAL_WORDS[key];
      let plain = 0;
      delete RIVAL_WORDS[key];
      try {
        plain = Math.max(...rowsOf(key));
      } finally {
        RIVAL_WORDS[key] = table;
      }
      own.forEach((rows, i) => {
        const at = `agg 第 ${Math.floor(i / 4)} 格、care 第 ${i % 4} 格`;
        if (rows > plain) bad.push(`${NAMES[key]} ${at}：${rows} 行，通用表最寬 ${plain} 行`);
      });
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  /* 門檻只有通用表那一份：家表只放句子，第 i 句對應通用表的第 i 格 */
  test('RIVAL_WORDS 的每一張表：鍵是四家之一，只有 agg、care 兩欄，各正好四句、每一格都是字串', () => {
    const keys = newRivals(1).map((rival) => rival.key);
    for (const [key, table] of Object.entries(RIVAL_WORDS)) {
      assert.ok(keys.includes(key), `RIVAL_WORDS.${key} 不是任何一家的 key`);
      assert.deepEqual(Object.keys(table).sort(), ['agg', 'care'], `RIVAL_WORDS.${key} 的欄位不對`);
      for (const field of ['agg', 'care']) {
        assert.ok(Array.isArray(table[field]), `RIVAL_WORDS.${key}.${field} 不是陣列`);
        assert.equal(table[field].length, 4, `RIVAL_WORDS.${key}.${field} 不是四句`);
        for (const said of table[field]) assert.equal(typeof said, 'string', `RIVAL_WORDS.${key}.${field} 有一格不是字串`);
      }
    }
  });
});

describe('步調那一句除掉難度再挑，四個難度印同一句', () => {
  /* 那一家那一塊印的步調句與審慎度句：有表的家從它的表裡找、其餘從通用表找，各要恰好一句 */
  function paceCare(pages, key) {
    const block = blockOf(pages, key);
    const table = RIVAL_WORDS[key] || { agg: AGG_LINES, care: CARE_LINES };
    return ['agg', 'care'].map((field) => {
      const shown = table[field].filter((line) => block.includes(line));
      assert.equal(shown.length, 1, `${NAMES[key]} 的 ${field} 那一句找到 ${shown.length} 句`);
      return shown[0];
    });
  }

  /* 開局那一刻：state.mjs 的 newRivals 給的起始 agg 除掉難度之後，四家各落在一格 —— Heliacal 全速跑、長明跑得比大多數人快、
     Antecessor 腳步穩（RIVAL_WORDS.aurelian.agg[1]，從慢到快第二格）、Signatory 跟得上；四個開局都是，難度只改這一局的錢與係數。 */
  test('四個開局 × 四個難度的開局：同一家印同一句步調，四家各是那一句', () => {
    const want = { helion: AGG_LINES[3], changming: AGG_LINES[2], aurelian: RIVAL_WORDS.aurelian.agg[1],
      covenant: AGG_LINES[1] };
    for (const company of COMPANIES) {
      for (const [, diff] of Object.entries(DIFFS)) {
        const pages = pagesAt(98, 44, newGame(company, diff));
        for (const key of Object.keys(want)) {
          assert.equal(paceCare(pages, key)[0], want[key], `${company.key}／${diff.name}：${NAMES[key]} 應該印「${want[key]}」`);
        }
      }
    }
  });

  /* 局中：六個步調值各離一個下限 0.01（0.69／0.71、0.94／0.96、1.19／1.21），乘上那一局的難度係數放進四家，
     標準競賽（係數 1）印的那兩句當準，另外三個難度要印同兩句。審慎度給 0.56 與 1.01（各在下限 0.55、1.00 之上一點），
     care 被難度除了就會掉一格。六個步調值在標準競賽要印出四句不同的步調，不然這條測不出東西。 */
  test('局中：除掉難度之後同一個步調，四個難度印同一句；審慎度那一句不看難度', () => {
    const seen = new Set();
    for (const base of [0.69, 0.71, 0.94, 0.96, 1.19, 1.21]) {
      for (const care of [0.56, 1.01]) {
        const shown = {};
        for (const [dk, diff] of Object.entries(DIFFS)) {
          const state = structuredClone(TIERS);
          state.diff = dk;
          for (const rival of state.rivals) Object.assign(rival, { agg: base * diff.agg, care });
          const pages = pagesAt(98, 44, state);
          shown[dk] = Object.fromEntries(Object.keys(NAMES).map((key) => [key, paceCare(pages, key)]));
        }
        for (const dk of Object.keys(DIFFS)) {
          assert.deepEqual(shown[dk], shown.normal, `步調 ${base}、審慎度 ${care}：${DIFFS[dk].name}跟標準競賽印的不一樣`);
        }
        seen.add(shown.normal.helion[0]);
      }
    }
    assert.equal(seen.size, 4, '六個步調值在標準競賽沒有印出四句不同的步調');
  });
});

describe('對手頁的分頁', () => {
  const heads = (page) => page.filter((line) => /^ {2}[★·⬢] /.test(line)).length;

  /* 44 列扣掉 PAGE_FIXED 15 行，區塊有 29 行。最高那一塊是排在最後、帶著最近一則的 Signatory：
     96 欄 TIERS 與 OPEN 都是 8 行（連空行 9 行），一頁三家；44 欄 OPEN 新聞折成兩行，
     11 行連空行 12 行，一頁兩家。第一塊 Heliacal 在 96 欄 6 行、44 欄 8 行，連空行除得出四家、三家 */
  test('一頁幾家看最高那一塊：24 列一頁一家；44 列時 44 欄 OPEN 一頁兩家，96 欄 TIERS 與 OPEN 都是一頁三家', () => {
    for (const cols of [46, 98]) {
      assert.deepEqual(pagesAt(cols, 24, OPEN).map(heads), [1, 1, 1, 1, 1], `${cols} 欄、24 列`);
    }
    /* 每一頁幾家，用「／」接起來印 */
    const per = (cols, state) => pagesAt(cols, 44, state).map(heads).join('／');
    assert.deepEqual(pagesAt(46, 44, OPEN).map(heads), [2, 2, 1],
      '44 欄、44 列 OPEN 每一頁該是 2／2／1 家，實際 ' + per(46, OPEN));
    assert.deepEqual(pagesAt(98, 44, TIERS).map(heads), [3, 2],
      '96 欄、44 列 TIERS 每一頁該是 3／2 家，實際 ' + per(98, TIERS));
    assert.deepEqual(pagesAt(98, 44, OPEN).map(heads), [3, 2],
      '96 欄、44 列 OPEN 每一頁該是 3／2 家，實際 ' + per(98, OPEN));
  });

  test('24 與 44 列：每一頁都不高過終端，填滿終端的頁第一行是空白', () => {
    for (const rows of [24, 44]) for (const cols of [46, 98]) for (const state of [TIERS, GONE, OPEN]) {
      assertFits(pagesAt(cols, rows, state), rows, `${cols} 欄、${rows} 列`);
    }
  });

  /* 24 列一頁一塊，頁高是區塊以外的行加上那一塊。44 欄最高的是 Signatory：12 行（名字、能力、好感 2、
     好感底下那一行、motto 3、agg / care 2、事故句 2），區塊以外 11 行，23 行。50 欄最高的是 Heliacal、長明與 Signatory：
     各 10 行，區塊以外 13 行，23 行。96 欄最高 8 行（Signatory），21 行 */
  test('最壞的一塊（第零級、分數為負、帶最寬的事故句）：44、50、96 欄 × 24 列，每一頁都不高過終端', () => {
    for (const cols of [46, 52, 98]) {
      const pages = pagesAt(cols, 24, WORST);
      if (cols === 46) {
        assert.ok(blockRows(pages, 'covenant').includes('他們知道你叫什麼'), '44 欄：Signatory 的等級字要自己一行');
      }
      for (const key of ['covenant', 'aurelian', 'changming']) {
        assert.ok(squash(blockOf(pages, key)).endsWith(squash('· ' + NEWS_WIDEST)),
          `${cols} 欄：${NAMES[key]} 的最後一行是最寬的事故句`);
      }
      assertFits(pages, 24, `${cols} 欄、24 列`);
    }
  });
});

describe('對手頁不動遊戲', () => {
  /* 沒有返回的話 select() 會一直等鍵盤；跟一個兩秒的計時器賽跑，輸了記成 fail（逾時只會記成 cancelled） */
  test('--audit / --preview 底下整頁畫完就返回，畫出來的就是每一頁', async () => {
    let timer;
    const late = new Promise((resolve) => { timer = setTimeout(resolve, 2000, '兩秒還沒返回'); });
    setNoPause(true);
    fixTerm(98, 44);
    syncW();
    const want = rivalPages(TIERS).flat();
    let ended = '';
    let lines = [];
    capBegin();
    try {
      ended = await Promise.race([rivalScreen(TIERS).then(() => '返回了'), late]);
    } finally {
      clearTimeout(timer);
      lines = capEnd(null);
      setNoPause(false);
      fixTerm(100, 44);
      syncW();
    }
    assert.equal(ended, '返回了', '--audit／--preview 底下對手頁該整頁畫完就返回，實際：' + ended);
    const differ = lines.findIndex((line, i) => line !== want[i]);
    assert.deepEqual(lines, want, '畫出來的不是 rivalPages 那幾頁：畫了 ' + lines.length + ' 行、'
      + '該是 ' + want.length + ' 行，' + (differ < 0 ? '前面都相同' : '第 ' + (differ + 1) + ' 行開始不同'));
  });

  /* 探針要新造：畫過的 state 被寫過同一個值（x = x || {}）之後，前後比對量不出來 */
  test('畫這一頁不寫 state、不抽亂數', async () => {
    const states = [await probe({ helion: 3, covenant: 2, aurelian: 1 }),
      await probe({ helion: 3, covenant: 2, aurelian: 1 }, ['covenant']), await probe({ covenant: 2, aurelian: 1 })];
    const before = states.map((state) => JSON.stringify(state));
    seedRng(5);
    const first = rand();
    seedRng(5);
    for (const state of states) {
      pagesAt(46, 24, state);
      pagesAt(98, 44, state);
    }
    const after = rand();
    unseedRng();
    const touched = ['TIERS', 'GONE', 'OPEN'].filter((name, i) => JSON.stringify(states[i]) !== before[i]);
    assert.deepEqual(states.map((state) => JSON.stringify(state)), before,
      '畫對手頁寫了 state：' + touched.join('、') + ' 那一份變了');
    assert.equal(after, first, '畫對手頁抽了亂數');
  });
});

describe('最近一則新聞', () => {
  /* 三種都以「名字 空格 句子」推進 state.news：事故、解散、平常的動態。rivalEcho 那兩句不是任何一家的。
     四家的步調與審慎度歸零、能力 30、對齊 0、安全債 60：能力與對齊整場不長（全局的推進速度乘在 0 上），
     推進速度怎麼調，這六十季抽到的都是同一串。長明不解散，種子挑的是六十季裡有別家解散的那一個 */
  test('tickRivals 推了哪一家的新聞，就記下那一家的純文字與季數', async () => {
    const { tickRivals } = await import('../../src/economy.mjs');
    const state = await makeState({ cap: 60 });
    for (const rival of state.rivals) {
      Object.assign(rival, { cap: 30, align: 0, agg: 0, care: 0, debt: 60, alive: true });
    }
    const keyOf = Object.fromEntries(state.rivals.map((rival) => [rival.name, rival.key]));
    const start = state.turn;
    const seen = { incident: 0, gone: 0, other: 0 };
    seedRng(116);
    try {
      for (let turn = start; turn < start + 60; turn++) {
        state.turn = turn;
        state.news = [];
        tickRivals(state);
        const last = {};
        for (const line of state.news.map(strip)) {
          const name = Object.keys(keyOf).find((each) => line.startsWith(each + ' '));
          if (name) last[keyOf[name]] = line.slice(name.length + 1);
        }
        for (const [key, text] of Object.entries(last)) {
          assert.deepEqual(state.rivalLast[key], { turn, text }, `${key} 第 ${turn} 季的新聞沒記對`);
          seen[text === NEWS_GONE ? 'gone' : text.startsWith('發生事故') ? 'incident' : 'other']++;
        }
      }
    } finally {
      unseedRng();
    }
    assert.ok(Object.values(seen).every((count) => count > 0), `六十季沒有三處都驗到：${JSON.stringify(seen)}`);
  });

  /* 同一份探針把 rivalLast 清空當對照：沒有新聞的家整塊不變；Signatory 多出來的就在區塊最後 */
  test('44 與 96 欄：有新聞的家多一行、沒有的家不多', () => {
    const quiet = structuredClone(OPEN);
    quiet.rivalLast = {};
    for (const cols of [46, 98]) {
      const pages = pagesAt(cols, 44, OPEN);
      const bare = pagesAt(cols, 44, quiet);
      assert.equal(squash(blockOf(pages, 'covenant')), squash(blockOf(bare, 'covenant') + '· ' + NEWS_CRASH),
        `${cols} 欄：Signatory 少了最近一則`);
      for (const key of ['helion', 'aurelian', 'changming']) {
        assert.equal(blockOf(pages, key), blockOf(bare, key), `${cols} 欄：${NAMES[key]} 沒有新聞，區塊不該變`);
      }
    }
  });

  /* WORST 讓四家都帶 NEWS_WIDEST，24 列那條才量得到最壞的一頁；折得比它多的句子會讓那一頁被 paint() 從上面砍掉 */
  test('44 欄：對手動態四層、第三級解散句、解散句與開源回應，印在對手頁上折出的行數都不多於最寬的事故句', async () => {
    const { GONE_NEWS } = await import('../../src/economy.mjs');
    const { RIVAL_GONE3, RIVAL_NEWS, RIVAL_OS_REPLY } = await import('../../src/events/rival-events.mjs');
    const rowsWith = (key, text) => {
      const state = structuredClone(OPEN);
      state.rivalLast[key] = { turn: 19, text };
      return blockRows(pagesAt(46, 44, state), key).length;
    };
    const bad = [];
    for (const rival of OPEN.rivals) {
      const widest = rowsWith(rival.key, NEWS_WIDEST);
      const said = [...RIVAL_NEWS[rival.key].flat(), GONE_NEWS, RIVAL_GONE3[rival.key],
        ...(RIVAL_OS_REPLY[rival.key] || [])].filter(Boolean);
      for (const text of said) {
        const rows = rowsWith(rival.key, text);
        if (rows > widest) bad.push(`${NAMES[rival.key]} 的區塊 ${rows} 行（最寬的事故句 ${widest} 行）：${text}`);
      }
    }
    assert.deepEqual(bad, [], bad.join('\n  '));
  });

  /* TIERS 裡帶新聞的 Signatory */
  test('44 與 96 欄：接在 agg / care 那一句之後、是區塊最後一行；解散的家印解散那句，接在 motto 之後', () => {
    const motto = GONE.rivals.find((rival) => rival.key === 'covenant').motto;
    for (const cols of [46, 98]) {
      const block = squash(blockOf(pagesAt(cols, 44, TIERS), 'covenant'));
      const care = CARE_LINES.find((line) => block.includes(line));
      assert.ok(block.endsWith(squash(care + '· ' + NEWS_CRASH)),
        `${cols} 欄：Signatory 的最近一則要接在 agg / care 之後、是區塊最後一行：${block}`);
      const gone = squash(blockOf(pagesAt(cols, 44, GONE), 'covenant'));
      assert.ok(gone.endsWith(squash(motto[1] + '· ' + NEWS_GONE)),
        `${cols} 欄：Signatory 解散，motto 之後是解散那句：${gone}`);
    }
  });
});
