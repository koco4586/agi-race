import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { classify } from '../../tools/classify.mjs';
import { SRC_DIR, SRC, enableAuto, load, report, srcFiles } from '../helpers.mjs';

const LF = String.fromCharCode(10);
const FILES = srcFiles();
const read = (f) => fs.readFileSync(path.join(SRC_DIR, f), 'utf8');

/*
 * ── 相依圖 ──
 *
 * 節點是「相對 src/ 的路徑」，所以 core/util.mjs 跟 derive.mjs 是同一種東西。
 * import 目標要先相對於**寫下它的那個檔案**解析：core/term.mjs 寫的 './util.mjs'
 * 指的是 core/util.mjs，平層的 dashboard.mjs 寫的 './core/util.mjs' 指的是同一個。
 * 只比對 './name.mjs' 的話，子資料夾裡的邊會整條消失 —— 而消失的邊不會讓任何
 * 一條測試變紅，只會讓檢查循環與「從進入點到得了」的兩條安靜地少檢查幾個模組。
 *
 * 讀的是 import … from './x.mjs' 這一種寫法，export … from 也算。
 * deps 讀不到的那幾種寫法，src/ 一處都不准有，由下面「載入別的模組只寫 import … from 這一種」那一條檢查。
 */
const resolveDep = (from, spec) => {
  const dir = from.includes('/') ? from.slice(0, from.lastIndexOf('/') + 1) : '';
  return path.posix.normalize(dir + spec).replace(/^\.\//, '');
};
const deps = {};
for (const f of FILES) {
  deps[f] = [...new Set(
    [...read(f).matchAll(/from\s+'(\.[^'\n]+)'/g)].map((m) => resolveDep(f, m[1])),
  )];
}

describe('每個模組各當一次進入點', () => {
  /*
   * 有的錯只在某一種載入順序下才出現，從 agi-race.mjs 進來不一定碰得到，型別檢查也照樣通過
   * （它看名字與形狀，不看載入的先後）。例如一支模組的頂層要等別的模組先載入才不會 throw exception，
   * 或頂層讀到別的模組還沒有值的 const（TDZ）。
   * 所以每個模組各當一次進入點：那一次載入的只有它自己 import 得到的那幾支。
   *
   * import 一個目標模組沒有匯出的名字，這一條也會失敗：ESM 在連結時就丟 SyntaxError。
   *
   * 一支模組開一個 worker，一批八個。載入過的模組與全域變數，worker 之間都不共用，所以讀不到別的模組先載入留下的東西。
   * 三十秒還沒結束的也算失敗：頂層有跑不完的迴圈、開了計時器沒有關，或在等鍵盤輸入
   * （stdin: true 讓 worker 的 process.stdin 開著）。
   */
  const loadAlone = (f) => new Promise((done) => {
    let wrong = '';
    const worker = new Worker(new URL(SRC + f), { stdin: true });
    const clock = setTimeout(() => { wrong = '三十秒還沒結束'; worker.terminate(); }, 30000);
    worker.on('error', (e) => {
      /* stack 裡第一個 src/ 底下的檔與行號，例如 missed.mjs:28 */
      const at = /^[\w./-]+:\d+/.exec(String(e && e.stack).split(SRC)[1]);
      wrong = String(e) + (at ? '（' + at[0] + '）' : '');
    });
    worker.on('exit', (code) => {
      clearTimeout(clock);
      done(wrong || code ? [`${f}：${wrong || 'exit code ' + code}`] : []);
    });
  });
  test('每一個模組都能單獨當進入點載入', async () => {
    const bad = [];
    for (let i = 0; i < FILES.length; i += 8) {
      bad.push(...(await Promise.all(FILES.slice(i, i + 8).map(loadAlone))).flat());
    }
    assert.equal(bad.length, 0, report('這些模組單獨載入會出錯', bad));
  });
});

describe('相依結構', () => {
  /*
   * 下面這幾種寫法也載入得到別的模組，上面的 deps 卻讀不到：兩支模組用它們互相載入，
   * 檢查循環的那一條照樣通過。所以 src/ 載入別的模組只准寫 import … from './x.mjs'。
   * from 後面多空幾格的，deps 讀得到，也一起不准：classify() 把註解換成空白，分不出是多空幾格，還是夾了一段註解。
   */
  const UNREAD = [
    [/\bimport\s*['"]/g, "只載入、不取名字（import './x.mjs'）"],
    [/\bimport\s*\(/g, "動態 import（await import('./x.mjs')）"],
    [/\bfrom(?! ')\s*['"]/g, "from 後面不是一個空格加單引號（該寫成 from './x.mjs'）"],
  ];
  test('載入別的模組只寫 import … from 這一種（鎖 0）', () => {
    const bad = [];
    for (const f of FILES) {
      const { code } = classify(read(f));
      for (const [shape, what] of UNREAD) {
        for (const m of code.matchAll(shape)) bad.push(`${f}:${code.slice(0, m.index).split(LF).length}：${what}`);
      }
    }
    assert.equal(bad.length, 0, report("src/ 載入別的模組只准寫 import … from './x.mjs'，檢查循環的那一條才讀得到", bad));
  });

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
    const orphans = FILES.filter((f) => !seen.has(f));
    assert.deepEqual(orphans, [], `這些模組沒有人用：${orphans.join(', ')}`);
  });

  test('沒有 import 循環（鎖 0）', () => {
    /*
     * 從每一支模組順著 import 一路往下走，走回這一路上已經走過的那一支，就是一個循環。
     * 為什麼一個都不准有，與多一道 import 就繞成循環的時候怎麼改：MAINTENANCE 的『ESM 的三個地雷』(2)。
     */
    const loops = [];
    const done = new Set();
    const walk = (f, trail) => {
      if (trail.includes(f)) { loops.push([...trail.slice(trail.indexOf(f)), f]); return; }
      if (done.has(f)) return;
      for (const d of deps[f] || []) walk(d, [...trail, f]);
      done.add(f);
    };
    for (const f of FILES) walk(f, []);
    const [shortest = []] = loops.sort((a, b) => a.length - b.length);
    assert.equal(loops.length, 0, 'src/ 有 import 循環：' + shortest.join(' → ')
      + '（箭頭左邊的 import 右邊的；不只一個的時候只印一個）');
  });
});

describe('匯出名稱', () => {
  /*
   * 兩個模組匯出同一個名字，看的人分不出 import 進來的是哪一個，改的時候容易改錯一份。
   * 兩邊各有人用的時候，型別檢查、ESLint 與 knip 都不報，只有這一條會紅。
   *
   * 每一個模組匯出哪些名字，從載入的模組讀，不掃原始碼：export 不管怎麼寫都算。
   */
  test('沒有兩個模組匯出同一個名字', async () => {
    enableAuto();
    const owner = new Map();
    const dup = [];
    for (const f of FILES) {
      for (const name of Object.keys(await load(f))) {
        if (owner.has(name)) dup.push(`${name}（${owner.get(name)} 與 ${f}）`);
        else owner.set(name, f);
      }
    }
    assert.deepEqual(dup, [], `重複的頂層匯出：${dup.join('、')}`);
  });
});

describe('零相依', () => {
  /*
   * 玩遊戲不必安裝任何東西：抓下來就 node agi-race.mjs。維護用的套件裝在 node_modules/，
   * 開發機與 CI 都有，src/ 或進入點 import 一個套件在那裡不會當掉、別的測試也不會紅 —— 會失敗的只有這兩條。
   *
   * ALLOWED 是准裝的名單，只有維護用的檢查：各做什麼在 MAINTENANCE.md『先知道這幾件事』的依賴那一列。
   * 多一個套件就多一批別人寫的程式在每一台開發機上跑，所以要多准一個是有意的決定，兩處一起改。
   */
  const ALLOWED = ['eslint', 'eslint-plugin-simple-import-sort', 'knip', 'typescript'];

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
