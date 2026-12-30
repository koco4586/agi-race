import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../helpers.mjs';

/*
 * 四家對手內容的點名：events/ 底下一家一個檔，events/rival-events.mjs 把它們組成讀者讀的名字。
 *
 * 驅動器用嚴格相等找格、同一組只認第一格：升級格比 co ＋ lvl，拜訪格比 co ＋ n。
 * 缺一格，那一家的鍊就斷在那裡：永遠停在前一級、或永遠停在前一次來訪（缺第一次就一次都不來）；
 * 多一格，多的那一格永遠演不到；co 打錯字或 lvl / n 寫成字串，那一格沒有任何一家認得。
 * 都不會當掉，只會讓一整段安靜地消失，所以兩個池子都照驅動器的比法逐組點名：
 *   家檔     每一家的檔自己的三格升級格與兩格拜訪格，co 都是那一家
 *   組裝後   RIVAL_EVENTS 十二格、RIVAL_VISITS 八格，id 的順序寫死
 *   鍵序     RIVAL_NEWS 與 RIVAL_GONE3 的鍵序寫死：economy.mjs 的 RIVAL_NEWS_ANY 照 RIVAL_NEWS 的鍵序攤平；
 *            RIVAL_NEWS 每家的第零層逐句寫死
 *
 * 對手動態第零層是還沒結識的那一級：一句只在一家名下，同一季兩家講同一句，讀起來就是同一個模板；
 * 也不跟任何一家第一～三層的句子重複；那一級還沒見過玩家，句子裡沒有「你」。
 *
 * 第三級那一格的 accept 是「答應」那個選項的索引，驅動器拿 chose() 的回傳值跟它比，相等才升。
 * 沒有 accept 或指到不存在的選項，那一家永遠走不到第三級。
 *
 * --audit 的回聲探針要收每一格的 id：本文讀這一家前幾格選了什麼的 echo 分支，
 * 探針沒把那一格當成選過就一條都跑不到，分支裡會丟例外的展開式 --audit 也看不見。
 */
await import('../../src/registry.mjs');
const { echoIds } = await import('../../src/audit.mjs');
const { RIVAL_EVENTS, RIVAL_GONE3, RIVAL_NEWS, RIVAL_VISITS } = await import('../../src/events/rival-events.mjs');
const { newRivals } = await import('../../src/state.mjs');

const KEYS = newRivals(1).map((rival) => rival.key);
const LEVELS = [1, 2, 3];
const TIMES = [1, 2];
/* 四個家檔：檔名、匯出名字的前綴、那一家的 key。 */
const HOUSES = [
  ['rival-helion.mjs', 'HELION', 'helion'],
  ['rival-aurelian.mjs', 'AURELIAN', 'aurelian'],
  ['rival-covenant.mjs', 'COVENANT', 'covenant'],
  ['rival-changming.mjs', 'CHANGMING', 'changming'],
];

/* 每一個 key × values 的每一個值，在 pool 裡用 co 與 field 比對要恰好一格；回傳對不上的那幾組。 */
function rollCall(pool, field, values) {
  const bad = [];
  for (const key of KEYS) {
    for (const v of values) {
      const n = pool.filter((e) => e.co === key && e[field] === v).length;
      if (n !== 1) bad.push(`${key} ${field} ${v}：${n} 格`);
    }
  }
  return bad;
}

describe('家檔：一家一個檔', () => {
  test('每一個家檔：升級格三格 co 都是那一家、lvl 恰好 1、2、3；拜訪格兩格 co 都是那一家、n 恰好 1、2', async () => {
    for (const [file, prefix, key] of HOUSES) {
      const house = await load(file);
      const events = house[prefix + '_EVENTS'];
      const visits = house[prefix + '_VISITS'];
      assert.deepEqual(events.map((e) => e.co), [key, key, key], `${file} 的升級格不全是 ${key}`);
      assert.deepEqual(events.map((e) => e.lvl), LEVELS, `${file} 的升級格 lvl 不是 1、2、3`);
      assert.deepEqual(visits.map((e) => e.co), [key, key], `${file} 的拜訪格不全是 ${key}`);
      assert.deepEqual(visits.map((e) => e.n), TIMES, `${file} 的拜訪格 n 不是 1、2`);
    }
  });
});

describe('對手升級格：四家 × 三級', () => {
  test('恰好十二格：co 只有 newRivals() 的四個 key，每一家第一到第三級各恰好一格', () => {
    assert.deepEqual(rollCall(RIVAL_EVENTS, 'lvl', LEVELS), []);
    assert.equal(RIVAL_EVENTS.length, KEYS.length * LEVELS.length);
  });

  test('第三級那一格都有 accept，而且指到一個存在的選項', () => {
    const bad = RIVAL_EVENTS.filter((e) => e.lvl === 3)
      .filter((e) => !Number.isInteger(e.accept) || e.accept < 0 || e.accept >= e.opts.length)
      .map((e) => `${e.id}：accept 是 ${e.accept}，選項有 ${e.opts.length} 個`);
    assert.deepEqual(bad, []);
  });
});

describe('對手拜訪格：四家 × 兩次', () => {
  test('恰好八格：co 只有 newRivals() 的四個 key，每一家 n 1 與 2 各恰好一格', () => {
    assert.deepEqual(rollCall(RIVAL_VISITS, 'n', TIMES), []);
    assert.equal(RIVAL_VISITS.length, KEYS.length * TIMES.length);
  });
});

describe('組裝的順序', () => {
  test('RIVAL_EVENTS 與 RIVAL_VISITS 的 id 照 helion、aurelian、covenant、changming 接起來', () => {
    assert.deepEqual(RIVAL_EVENTS.map((e) => e.id), ['hel_l1', 'hel_l2', 'hel_l3', 'aur_l1', 'aur_l2', 'aur_l3',
      'cov_l1', 'cov_l2', 'cov_l3', 'cm_l1', 'cm_l2', 'cm_l3']);
    assert.deepEqual(RIVAL_VISITS.map((e) => e.id), ['hel_visit1', 'hel_visit2', 'aur_visit1', 'aur_visit2',
      'cov_visit1', 'cov_visit2', 'cm_visit1', 'cm_visit2']);
  });

  test('RIVAL_NEWS 的鍵序是 helion、changming、aurelian、covenant，每家第零層逐句不變', () => {
    assert.deepEqual(Object.keys(RIVAL_NEWS), ['helion', 'changming', 'aurelian', 'covenant']);
    assert.deepEqual(Object.fromEntries(Object.entries(RIVAL_NEWS).map(([key, tiers]) => [key, tiers[0]])), {
      helion: [
        '把三年的加速卡貨款一次付清，供應商的出貨表上，前九行都是它的訂單。',
        '替郡裡的電力公司出錢蓋了一座變電站，九條饋線全部接進它的園區。',
        '給一批應屆博士寄出聘書，回覆期限七十二小時，簽約金在簽名當天入帳。',
        '把一座資料中心才用了十四個月的冷卻系統拆掉，整套換成最新的那一代。',
        '讓一家物流公司免費用了九十天，第九十一天，合約自動轉成五年期。',
        '在新一輪募資的簡報上又自稱業界第一，那一頁的註腳寫著：依本公司定義。',
      ],
      changming: [
        '三十八個項目全數通過驗收，最後一份材料在截止前四十分鐘送到。',
        '派了三十個工程師到一座港口駐點，回程的車票，要等驗收那天才訂。',
        '在深圳機房跑完一次九十四天的訓練，中間換掉三十一台機器，一分鐘都沒有停。',
        '向審計組交了國家基金的帳冊：四個紙箱，每一頁都蓋了騎縫章。',
        '從大學借調了十二位教授，一人帶一個項目，辦公桌直接搬進組裡。',
        '把新模型接進了二十三個落地的項目，最早的一個在上線當晚就接好。',
      ],
      aurelian: [
        '放出新一版模型的權重，訓練設定、資料清單與評估腳本在同一個小時上線。',
        '這一季有三篇論文登在其他學門的期刊：冰河、候鳥遷徙，和一口古鐘的音高。',
        '登了一則勘誤，只為補上一篇漏引兩年的碩士論文；正文一個字都沒動。',
        '替別人的開源函式庫送了一百二十七個修正，一半在它自己用不到的地方。',
        '拿下兩個學會的年度最佳論文獎，兩篇的第一作者，博士畢業都還不到一年。',
        '受邀在一場學術會議上做主題演講，四十分鐘裡有一半講的是別家的論文。',
      ],
      covenant: [
        '對一份監管提案送出逐條意見，要求把第三方查核從「建議」改成「必須」。',
        '修好一個外部回報的漏洞，比自訂的九十天期限晚了二十六天，公告裡認了。',
        '公布這一季模型回絕自家人請求的次數：三十八次，沒有一次被推翻。',
        '上線前一季，先公告下一版要過的九項評估：只要一項沒過，就不上線。',
        '退回一份軍事目標評估的標案，退件理由只有一行，跟前三份一樣。',
        '這一季四十場面試的最後一題，都由面試官先答：說一次自己做錯的決定。',
        '接受一場電視專訪，鏡頭前的四個人，字幕上的頭銜都只打著「技術人員」。',
        '推掉了一輪投資，對方條件書的第十二條，要它刪掉憲章裡的一句話。',
      ],
    });
  });

  test('RIVAL_GONE3 的鍵序是 helion、aurelian、covenant', () => {
    assert.deepEqual(Object.keys(RIVAL_GONE3), ['helion', 'aurelian', 'covenant']);
  });
});

describe('對手動態第零層：一句只掛一家', () => {
  /* [家的 key, 句子]：四家第零層的每一句 */
  const tier0 = Object.entries(RIVAL_NEWS).flatMap(([key, tiers]) => tiers[0].map((said) => [key, said]));

  test('第零層的每一句在四家第零層裡只出現一次，也不等於任何一家第一～三層的任何一句', () => {
    const later = new Set(Object.values(RIVAL_NEWS).flatMap((tiers) => tiers.slice(1).flat()));
    const bad = [];
    for (const [key, said] of tier0) {
      const times = tier0.filter(([, other]) => other === said).length;
      if (times > 1) bad.push(`${key}：${said}（四家第零層裡出現 ${times} 次）`);
      if (later.has(said)) bad.push(`${key}：${said}（也在第一～三層）`);
    }
    assert.deepEqual(bad, [], '第零層這幾句不只掛一家：\n  ' + bad.join('\n  '));
  });

  test('第零層的每一句不含「你」字', () => {
    const bad = tier0.filter(([, said]) => said.includes('你')).map(([key, said]) => `${key}：${said}`);
    assert.deepEqual(bad, [], '第零層這幾句提到了玩家：\n  ' + bad.join('\n  '));
  });
});

describe('--audit 的回聲探針', () => {
  test('每一個對手格的 id 都在 --audit 的回聲探針裡', () => {
    const probed = new Set(echoIds());
    const missing = [...RIVAL_EVENTS, ...RIVAL_VISITS].map((e) => e.id).filter((id) => !probed.has(id));
    assert.deepEqual(missing, [], `--audit 的回聲探針缺這些對手格：${missing.join('、')}`);
  });
});
