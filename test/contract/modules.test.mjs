import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { SRC_DIR, SRC, srcFiles } from '../helpers.mjs';

const run = promisify(execFile);
const FILES = srcFiles();
const read = (f) => fs.readFileSync(path.join(SRC_DIR, f), 'utf8');

/*
 * ── 相依圖 ──
 *
 * 節點是「相對 src/ 的路徑」，所以 core/util.mjs 跟 derive.mjs 是同一種東西。
 * import 目標要先相對於**寫下它的那個檔案**解析：core/term.mjs 寫的 './util.mjs'
 * 指的是 core/util.mjs，平層的 dashboard.mjs 寫的 './core/util.mjs' 指的是同一個。
 * 只認 './name.mjs' 的話，子資料夾裡的邊會整條消失 —— 而消失的邊不會讓任何
 * 一條測試變紅，只會讓循環群組跟「從入口到得了」兩條安靜地少守幾個模組。
 */
const resolveDep = (from, spec) => {
  const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/') + 1) : '';
  return path.posix.normalize(dir + spec).replace(/^\.\//, '');
};
const deps = {};
for (const f of FILES) {
  deps[f] = [...new Set(
    [...read(f).matchAll(/from\s+'(\.[\w./-]+\.mjs)'/g)].map((m) => resolveDep(f, m[1])),
  )];
}

describe('模組載入順序（TDZ 守門）', () => {
  /*
   * 這個專案有一個循環 import 群組（4 個模組）。ESM 的 live binding 讓它能跑，
   * 但只要有人在「頂層」去讀另一個還沒初始化完的模組的匯出，就會是 TDZ ReferenceError。
   * 而且它只在特定的載入順序下才會炸 —— 從 agi-race.mjs 進來不會，
   * 從中間某個模組進來才會。
   *
   * 型別檢查抓不到這件事（它看名字與形狀，不看載入的先後）。
   * 唯一能真正換一個載入順序的方法，是讓每個模組各自當一次進入點 ——
   * 所以這裡每個模組開一個獨立的 node 行程，分批跑。
   *
   * 同一條也擋幽靈 import：import 一個目標模組沒有匯出的名字，在 ESM 的連結期就是 SyntaxError。
   */
  const failures = [];
  test('每一個模組都能單獨當進入點載入', async () => {
    const BATCH = 8;
    for (let i = 0; i < FILES.length; i += BATCH) {
      const slice = FILES.slice(i, i + BATCH);
      const results = await Promise.all(slice.map(async (f) => {
        try {
          await run(process.execPath,
            ['--input-type=module', '-e', `await import(${JSON.stringify(SRC + f)});`],
            { timeout: 30000 });
          return null;
        } catch (e) {
          const msg = String(e.stderr || e.message).split('\n')
            .find((l) => /Error|error/.test(l)) || String(e.message).slice(0, 200);
          return `${f} → ${msg.trim()}`;
        }
      }));
      failures.push(...results.filter(Boolean));
    }
    assert.deepEqual(failures, [],
      '這些模組單獨載入會炸 —— 通常是頂層初始化去讀了循環另一端還沒準備好的匯出：\n  ' +
      failures.join('\n  '));
  });
});

describe('相依結構', () => {
  test('沒有模組 import 自己', () => {
    for (const f of FILES) assert.ok(!deps[f].includes(f), `${f} import 了自己`);
  });

  test('沒有指向不存在檔案的 import', () => {
    for (const f of FILES) {
      for (const d of deps[f]) {
        assert.ok(FILES.includes(d), `${f} import 了不存在的 ${d}`);
      }
    }
  });

  test('每個模組都從進入點到得了', () => {
    const seen = new Set();
    const walk = (f) => {
      if (seen.has(f)) return;
      seen.add(f);
      for (const d of deps[f] || []) walk(d);
    };
    const entry = fs.readFileSync(path.join(SRC_DIR, '..', 'agi-race.mjs'), 'utf8');
    for (const m of entry.matchAll(/'\.\/src\/([\w./-]+\.mjs)'/g)) walk(m[1]);
    walk('registry.mjs');
    const orphans = FILES.filter((f) => !seen.has(f));
    assert.deepEqual(orphans, [], `這些模組沒有人用：${orphans.join(', ')}`);
  });

  test('循環群組沒有長大（棘輪：最大 4 個模組、總共 4 個，不准更多）', () => {
    /*
     * Tarjan 強連通分量。循環本身是既有的技術債，這條測試不是要求歸零，
     * 是要求它不再擴散 —— 每多一個模組捲進來，TDZ 的風險面就多一塊。
     *
     * 量的是兩個數字，不是「只准有一個群組」：一個 15 個模組的群組裂成
     * 7 + 4 是變好，但「群組數 <= 1」會把那一次判成變壞。所以改成量
     * **最大的群組**與**總共有幾個模組在循環裡**，兩個都只准往下走。
     */
    let idx = 0;
    const I = {}, L = {}, on = {}, st = [], sccs = [];
    const sc = (v) => {
      I[v] = L[v] = idx++; st.push(v); on[v] = 1;
      for (const w of deps[v] || []) {
        if (I[w] === undefined) { sc(w); L[v] = Math.min(L[v], L[w]); }
        else if (on[w]) L[v] = Math.min(L[v], I[w]);
      }
      if (L[v] === I[v]) {
        const c = []; let w;
        do { w = st.pop(); on[w] = 0; c.push(w); } while (w !== v);
        if (c.length > 1) sccs.push(c);
      }
    };
    for (const f of FILES) if (I[f] === undefined) sc(f);
    const biggest = sccs.reduce((a, b) => (b.length > a.length ? b : a), []);
    const total = sccs.reduce((a, c) => a + c.length, 0);
    assert.ok(biggest.length <= 4,
      `最大的循環群組長到 ${biggest.length} 個模組了：\n  ${biggest.sort().join(' ')}`);
    assert.ok(total <= 4,
      `捲進循環的模組變成 ${total} 個了：\n  `
      + sccs.map((c) => `(${c.length}) ${c.sort().join(' ')}`).join('\n  '));
  });
});

describe('匯出名稱', () => {
  const owner = {};
  const dup = [];
  for (const f of FILES) {
    const t = read(f);
    /* let 也要抓：screenW 與 SAFE 是可變的匯出（syncW() 會重新指派） */
    const names = [
      ...[...t.matchAll(/^export\s+(?:async\s+)?function\s+(\w+)/gm)].map((m) => m[1]),
      ...[...t.matchAll(/^export\s+(?:const|let|var)\s+(\w+)/gm)].map((m) => m[1]),
    ];
    for (const n of names) {
      if (owner[n]) dup.push(`${n}（${owner[n]} 與 ${f}）`);
      else owner[n] = f;
    }
  }

  test('沒有兩個模組匯出同一個名字', () => {
    /* 撞名在這個專案炸過三次：本地變數叫 out / pick，
       正好蓋掉 term.mjs 和 util.mjs 的同名匯出。 */
    assert.deepEqual(dup, [], `重複的頂層匯出：${dup.join('、')}`);
  });
});

describe('零相依', () => {
  /*
   * 玩遊戲不必安裝任何東西：抓下來就 node agi-race.mjs。維護用的套件裝在 node_modules/，
   * 開發機與 CI 都有，src/ 或進入點 import 一個套件在那裡不會當掉、別的測試也不會紅 —— 擋它的是這兩條。
   *
   * ALLOWED 是准裝的名單，只有維護用的檢查：各做什麼在 MAINTENANCE.md『先知道這幾件事』的依賴那一列。
   * 多一個套件就多一批別人寫的程式在每一台開發機上跑，所以要多准一個是有意的決定，兩處一起改。
   */
  const ALLOWED = ['eslint', 'eslint-plugin-simple-import-sort', 'typescript'];

  test('只用 node: 內建模組，沒有任何第三方套件', () => {
    /* src/ 每一個模組加上進入點；import … from、只 import 不取名字、動態 import()、require() 都算，單雙引號都算 */
    const IMPORT = /\b(?:from\s*|import\s*\(?\s*|require\s*\(\s*)(['"])([^'"\n]+)\1/g;
    const texts = FILES.map((f) => [f, read(f)]);
    texts.push(['agi-race.mjs', fs.readFileSync(path.join(SRC_DIR, '..', 'agi-race.mjs'), 'utf8')]);
    const bad = [];
    for (const [f, text] of texts) {
      for (const m of text.matchAll(IMPORT)) {
        const spec = m[2];
        if (spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('node:')) continue;
        bad.push(`${f} → ${spec}`);
      }
    }
    assert.deepEqual(bad, [], `出現了外部相依（玩遊戲的人沒有裝）：${bad.join('、')}`);
  });

  test('package.json 沒有 dependencies，devDependencies 恰好是准的那幾個', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(SRC_DIR, '..', 'package.json'), 'utf8'));
    assert.equal(pkg.dependencies, undefined,
      'package.json 不准有 dependencies（玩遊戲不必安裝），實際是 ' + JSON.stringify(pkg.dependencies));
    assert.deepEqual(Object.keys(pkg.devDependencies || {}).sort(), ALLOWED,
      'devDependencies 該恰好是准的那幾個（' + ALLOWED.join('、') + '），實際是 ' + JSON.stringify(pkg.devDependencies));
  });
});
