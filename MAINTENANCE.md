# MAINTENANCE.md

> ⚠️ **這份文件會劇透**
>
> 故事線、事件、結局與人物，這裡直接寫名字與內容。只想玩的話，讀 `README.md` 就夠了。

給要動這份程式的人看的。想玩的人看 `README.md`。

**體例**：規則指向檢查它的那條測試，**沒有測試檢查的會明寫「沒有測試」**。
散文只留給測試檢查不到的東西：判準、現實的錨，以及會安靜壞掉的那幾條。
**章節不編號** —— 編號會隨著增刪往後推，引用它的註解卻不會跟著紅。引用一律寫標題。
**數得出來的數由工具產**：前後兩行 HTML 註解（`gen:名字`、`/gen:名字`）夾住的那一段是 `tools/doc-blocks.mjs` 產的，不手改；怎麼重產在『檢查與測試』。

**加內容**（小事件、金框、行動、傳奇、考據、業界動態）看 [`ADDING-CONTENT.md`](ADDING-CONTENT.md)。

| 這一節 | 什麼時候看 |
|---|---|
| 先知道這幾件事 | 第一次打開這個 repo |
| 檢查與測試 | 改完程式，要知道跑什麼、怎麼判讀 |
| 目錄 | 一個檔案該放哪、誰依賴誰、新開局的內容放哪 |
| ESM 的三個地雷 | 動 import，或在模組頂層寫宣告 |
| `registry.mjs`：唯一的組裝點 | 新開一個內容模組 |
| 加一個內容池或畫面要動的手寫清單 | 新開一個內容池或一個畫面 |
| 數值規則 | 調經濟曲線、難度、能力門檻 |
| 模擬 AI 的偏誤 | 讀 `--sim` 跑出來的任何數字之前 |
| 一次性旗標、冷卻與排程 | 加一個要記住「發生過」的東西 |
| 版面規則 | 動畫面、寬度、顏色 |
| 已知的粗糙處 | 看到不對勁的東西，先確認是不是已知的 |
| 句子怎麼寫 | 寫文件、註解、測試的名字、斷言與工具印的字之前 |
| 用語表 | 測試紅了、工具或帶旗標跑印出來的字裡，碰到這份專案自己的詞（探針、金框、L3 這一類） |

---

## 先知道這幾件事

| | |
|---|---|
| 這是什麼 | 零相依的 Node ESM CLI 文字遊戲，繁體中文。每個資料夾有幾個檔，看這張表底下那一張 |
| 入口 | `agi-race.mjs`（33 行，只解析 `ARGV`，分派到 `main` / `runAudit` / `runLevels` / `runPreview`） |
| 真正的程式 | `src/` 底下的模組：幾個、怎麼分看底下那一張。分層表在『目錄』，模組檔頭不帶章節編號 |
| 依賴 | **玩遊戲零相依**：`src/` 只 import `node:readline`，`agi-race.mjs` 只 import `src/`；`test/` 與 `tools/` 另外用 `node:test`、`node:assert/strict`、`node:fs`、`node:path`、`node:url`、`node:child_process`、`node:util`、`node:crypto`。維護才要的在 `devDependencies`（版本寫死、`package-lock.json` 鎖住；`npm ci` 裝進 `node_modules/`，不進版控），一鍵檢查用它們：`eslint` 掃寫錯的程式與風格；`eslint-plugin-simple-import-sort` 是 ESLint 的外掛，檢查 import 的順序；`typescript` 只拿來檢查型別，不產檔、不換語言；`knip` 找 `src/` 裡沒有人用的匯出與沒有人載入的模組。**永遠不要加 `dependencies`；`devDependencies` 只准有名單上的那幾個**（`test/contract/modules.test.mjs`「零相依」兩條檢查：`src/` 與進入點只准 import 相對路徑與 `node:`；`package.json` 沒有 `dependencies`、`devDependencies` 恰好是那一支的 `ALLOWED`）。要多准一個：`npm install --save-dev --save-exact 名字@版本`，加進 `ALLOWED`，這一格寫它做什麼 |
| 檢查 | 改完跑 `npm run check`：一鍵檢查，約 170 秒，`.github/workflows/ci.yml` 跑的是同一支；`npm run check -- --fast` 只跑快的那一組，約 11 秒；加 `--write` 把文件裡產的區塊照樹寫回。clone 之後先 `npm ci` 一次（ESLint、型別檢查與沒有人用的匯出那三項要用；`npm test` 不必）。最慢的一項是測試，約 120 秒；三層各幾條在底下第二張表。這一份寫的秒數都是在一台 Intel Core Ultra 9 275HX 的筆電上量的 |
| 版本控制 | git。動之前確認工作區乾淨。 |
| 換行 | 一律 **LF**（`.cmd` 例外用 CRLF），`.gitattributes` 鎖住。寫檔案的工具很容易破壞它，見『已知的粗糙處』 |

<!-- gen:tree -->
| 資料夾 | 幾個 | 怎麼分 |
|---|---:|---|
| `src/` | 61 個模組 | 平放 28 · `core/` 5 · `events/` 11 · `historics/` 2 · `legends/` 3 · `storylines/` 12 |
| `test/` | 155 個檔 | 測試檔 `unit/` 17 · `contract/` 130 · `regression/` 5；其餘 `helpers.mjs`、`snapshots/picked-words.cells.mjs`、`snapshots/wage-places.cells.mjs` |
| `tools/` | 11 支 | `balance` · `break-check` · `check` · `check-echoes` · `check-legends` · `classify` · `debut` · `doc-blocks` · `first-quarter` · `mutate` · `snapshot` |
<!-- /gen:tree -->

<!-- gen:tests -->
| 測試 | 條數（tap 的 `# pass`） |
|---|---:|
| `test/unit/` | 270 |
| `test/contract/` | 1308 |
| `test/regression/` | 58 |
| 合計（`npm test`） | 1636 |
<!-- /gen:tests -->

兩張都是 `tools/doc-blocks.mjs` 產的：上面那張數 `.mjs`，加了或刪了檔就跑 `npm run check -- --fast --write`；這一張是一鍵檢查完整那一次跑三層時收的，加了或刪了測試就跑 `npm run check -- --write`。行數不寫：每一筆都會變，要看就跑 `find src -name '*.mjs' | xargs wc -l`。

---

## 檢查與測試

### 一鍵檢查 —— 改完跑這一個

```bash
npm ci                           # clone 之後一次：照 package-lock.json 裝維護用的套件到 node_modules/（玩遊戲不必）
npm run check                    # 完整的一次，約 170 秒（就是 node tools/check.mjs）
npm run check -- --fast          # 只跑快的那一組，約 11 秒：改到一半先看一眼
npm run check -- --fast --write  # 快的區塊照樹寫回；不帶 --fast 是完整的一次照跑、慢的區塊也照寫（加了測試、動到模擬就跑這個）
```

每一項各判各的、全部跑完才結束。一項印兩行：`▸ 項名`，底下 `✓` 或 `✗`、秒數與一句摘要；沒過的那一項把它的輸出接在底下（最多 40 行）；過了也要讓人知道的事一件一行接在摘要底下（換行那一項沒套用的 `.gitignore` 規則）。
最後一行是 `✓ N 項都過了` 或 `✗ 沒過 N 項：…`，exit code 0 或 1；旗標打錯 exit code 2。
`--write` 是同一套流程把「比」換成「寫」：兩個區塊的項照樹把區塊整段換掉（帶 `--fast` 只換快的），其餘各項照跑照判。

| 組 | 項 | 檢查什麼 | 秒 |
|---|---|---|---:|
| 快 | 換行 | `.cmd`、`.bat` 每一行是 CRLF，其餘的檔一個 CR 都沒有（`.gitattributes` 的規矩）。讀的是工作區裡的檔，掃哪幾支：有 `.git` 的樹上執行 git（`git ls-files -z --cached --others --exclude-standard`），追蹤的加上沒追蹤也沒被忽略的，`.gitignore`、`.git/info/exclude` 與全域設定忽略的都照 git 不掃；執行不了 git（叫不起來、exit code 不是 0、這一棵不是倉庫的根）這一項不過，不改走別條路。沒有 `.git` 的樹（`git archive` 解開的副本）自己讀 `.gitignore`：`!` 開頭與帶 `**`、`?`、`[…]`、反斜線的規則它不處理，那一條不套用、摘要底下一條印一行，這一項照判。前 8000 個位元組有 NUL 的當二進位不判。只有它在檢查 | 0.3 |
| 快 | 快的區塊與衝突記號 | `tools/doc-blocks.mjs`：文件裡產的快的區塊跟樹上數的一樣，檔數、內容的個數與測試檔頭抽的「哪一支在檢查」都是（底下那一張）；`README.md` 那一幀第一季的畫面，圖那一行（連替代文字）、收起來的文字版那一塊與整份的圖 `docs/first-quarter.svg`，跟遊戲現在畫的逐字一樣；圖底下那一句手寫的數與效果跟同一幀對得上（核數的句子：對不上就不過，`--write` 不改它）。`src/` 有一個模組載不起來，內容的個數那幾塊都不比、這一項不過；測試檔頭的「規矩」那一行寫壞了，「哪一支在檢查」那一塊不比、這一項不過。記號不成對、名字不在它的 `BLOCKS` 裡、區塊外面有合併衝突的記號，也不過，而且 `--write` 一個檔都不寫 | 1.4 |
| 快 | 畫面 | `node agi-race.mjs --audit --cols 98` 印的判定：超寬的行 0、時間線分頁與結算頁段落 `✓`、六個終端高度都 `✓ 核心狀態完整`、選單高度每一列 `✓ 放得下`、沒有 `AUDIT ERROR`；每一組都要讀得到。`--audit` 自己的 exit code 永遠是 0，這一項讀它的輸出判 | 1.5 |
| 快 | ESLint | `eslint .`，跟 `npm run lint` 同一個指令（規則與記數檔在下面的風格規則那一段）；再做規則清單的體檢：交給 ESLint 的每一條風格規則至少餵一段寫錯的程式，有一段沒被報就不過（設定檔裡那一條被拿掉或改鬆）。`npm test` 不跑 ESLint。沒裝就不過，訊息寫著要跑 `npm ci` | 3.4 |
| 快 | 型別檢查 | `typescript` 照根目錄的 `tsconfig.json` 查 `src/` 每一個模組與進入點，單獨跑是 `npx tsc`。這幾種會失敗：忘了 import、import 了來源沒有的名字、呼叫多給引數、對字串或陣列叫沒有的方法；忘了 import 的那一行沒有測試走到的話，測試層不會紅。設定是寬鬆的（`strict` 關著）：沒寫型別的參數當成什麼都收，少給引數、讀一般物件上沒有的欄位它不報，所以 `state` 的欄位名打錯，型別檢查照樣通過。查完再做設定的體檢：該報的每一種錯各寫一段故意寫錯的程式（`tools/check.mjs` 的 `TYPE_PROBES`），放進暫存資料夾、用同一份 `compilerOptions` 查，有一段沒被報就不過，印是哪一種（設定被改鬆，例如 `checkJs` 改成 `false`）。`src/` 的檔或 `agi-race.mjs` 寫了 `@ts-nocheck`（整個檔都不查）或 `@ts-ignore`（下一行的錯不報）也不過，印是哪一個檔、哪一行；照字面找，註解裡只是提到也算。推出來的型別太窄的地方用 JSDoc 標（`/** @type {…} */`，一顆星的註解它不讀）；`src/` 多用了一個 Node 的名字，加進 `tools/node-names.d.ts` | 1.8 |
| 快 | 沒有人用的匯出 | `knip` 照根目錄的 `knip.jsonc` 查 `src/`：沒有別的檔在用的匯出（只有測試在用的算有人用），與進入點、測試、工具都沒有載入的模組。只有測試載入、遊戲走不到的模組它不報，由 `modules.test.mjs`「每個模組都從進入點到得了」檢查。`knip` 照 `import` 判斷誰在用，所以載入模組要寫明路徑，而且寫出用到的名字（`const { usd } = await import('../../src/core/util.mjs')`），或存成一個名字再讀（`const M = await import(…)`、`M.usd`）。換成它讀不出的寫法，它就把那個模組的匯出全部當成有人用：回傳模組的函式（`() => import(…)`）、先宣告再解構賦值（`({ usd } = await import(…))`）、`M[變數]`、把整個 `M` 傳給函式都是。跑完再做 `knip` 的體檢：抄一份這一棵到暫存資料夾，`src/` 每一個有匯出的模組多加一個沒有人用的匯出，有一個模組沒被報就不過，印是哪一個模組、哪一支檔載入它的寫法 `knip` 讀不出；每一支檔的寫法都讀得出，就是 `knip.jsonc` 排除了那個模組或被改鬆 | 2.4 |
| 慢 | 測試 | 三層各跑一次，條數讀 tap 的 `# pass`；沒過的每一條印名字、檔:行與訊息的第一行。順便收三層各幾條、`style.test.mjs` 印的棘輪實測與 `balance.test.mjs` 印的兩行（三段各自的十個數字、這一次判的界），給下一項 | 123 |
| 慢 | 慢的區塊 | 文件裡產的慢的區塊跟這一次量的一樣：三層條數、棘輪實測與平衡三段（種子 1、301、601 各 300 場，都是上一項收的，這一項不再跑一次）、`node agi-race.mjs --audit --cols 46` 第一行的超寬行數、`tools/debut.mjs --json` 量的說明梯子登場 cap（ADDING-CONTENT『行動與說明梯子』那一張）；整份產的 `test/regression/balance-bands.json` 跟這一次判的界一樣。測試那一項沒過，條數、棘輪與平衡那三塊、`balance-bands.json` 都不比，這一項也不過；`debut` 量不到，那一塊不比、這一項也不過 | 15 |
| 慢 | 傳奇可達 | `node tools/check-legends.mjs 200 --seed 1`：一位傳奇三種玩法都出不來，或三種玩法的平均人數出了 2.5 ~ 4.2，這一項就失敗。測試層沒有檢查這兩件 | 19 |
| 慢 | 啟動器 | 用 `dash` 在倉庫外面真的跑一次 `play.sh --levels`，印的要跟直接跑 `node agi-race.mjs --levels` 一樣（`play.sh` 裡混進 bash 才有的寫法，這一項就失敗，例如 `${BASH_SOURCE[0]}`：語法上沒有錯，跑到那一行才印 Bad substitution）；有 `.git` 的樹上，`play.sh` 在 git 索引裡的 mode 是 `100755`；找不到 node 時 `play.sh` 印的兩道安裝指令（「Linux / WSL2」「macOS」），跟 `README.md` 安裝那一節「Linux：」「macOS：」底下那兩行逐字相同（兩邊各寫一次，改一邊另一邊不會跟著動）。這一半比字、不跑 `play.sh`，每一個作業系統上結果一樣：照 sh 展開不加引號的 here-document 那樣，拿掉反斜線跳脫、`$NEED_MAJOR` 換成 `play.sh` 寫的值。對不上就印兩邊各第幾行、從第幾個字起不一樣 | 3 |

產的區塊（`tools/doc-blocks.mjs`）：

| | |
|---|---|
| 長什麼樣 | 前後各一行 HTML 註解、各自一行：開頭那一行寫 `gen:名字`，結尾那一行寫 `/gen:名字`，畫出來看不到。中間那一段整段由它產。哪幾塊、各放在哪一份文件，在它的 `BLOCKS`；內容的個數產哪幾筆，在它的 `COUNTS`（一筆一列）。圖與 JSON 不能夾記號，整份由它產的檔在它的 `FILES`（`docs/first-quarter.svg`、`test/regression/balance-bands.json`）；手寫、只核數的句子在它的 `SENTENCES`（README 圖底下那一句，那一句寫的每一個數與引的字怎麼找、跟什麼對，在 `tools/first-quarter.mjs` 的 `sentenceGaps`） |
| 快的與慢的 | 快的一秒內數得出來，每一次都比，`--fast` 也比：`tree` 數檔案系統；`rules` 讀測試檔的檔頭；內容的個數（這一份的 `rule-pools`、`content-pools`、`origin-words`、`decide`，ADDING-CONTENT 的 `until`、`echoes`、`accord`、`refs`、傳奇人物頁幾行幾字的 `legend-pages`、`--audit` 取樣的業界動態幾則幾行的 `news-sample`，與照探針把小事件和金框畫出來量的 `layout`）載入 `src/` 的模組去數。載入模組會跑它們的頂層，所以在另開的子行程裡載入：不載入 `agi-race.mjs`（不開遊戲），印的只准是那一份數，多印一個字、exit code 不是 0，那幾塊都不比。`README.md` 的 `first-quarter-image`（圖那一行，替代文字跟圖檔裡的標題是同一句）、`first-quarter`（收起來的文字版）與整份的 `docs/first-quarter.svg` 是同一幀：`tools/first-quarter.mjs` 在它自己另開的子行程裡照遊戲的路畫車庫、標準競賽、第一季的行動選單（80 欄 50 列），節錄標題線、資金與能力、四家對手、這一季的問題與選單前五項，每一段照字找、找不到就不產；圖裡每一個字照格子定位，跟讀者的字型無關，哪一台機器產的都一樣。圖底下那一句是作者讀過的手寫的字，不產：那一句寫的開局與難度、你的能力、對手幾家與從幾到幾、訓練的價錢與效果、情報那一項比訓練便宜與它標的效果，跟同一幀讀到的對，對不上就不過、印那一句寫的與那一幀現在是多少。慢的（這一份的 `tests`、`ratchets`、`audit46`、`balance`，ADDING-CONTENT 的 `debut`，與整份的 `balance-bands.json`）要跑過三層或模擬才量得到，只在完整那一次比，`--fast --write` 不碰它們；量的是一鍵檢查自己：測試那一項順便收、慢的區塊那一項跑，子行程照樣不帶那六個環境變數（下一張表） |
| 不手改 | 手改的會被比對出來：印哪一份文件、第幾行、哪一塊、寫的是什麼、該是什麼。改了它數的東西，跑寫回，差異只落在區塊裡：加一支檔、加、刪或改一則內容、改了測試檔頭的「規矩」那一行、改到第一季那一幀畫得到的字（價錢、儀表板、選單前五項）是 `npm run check -- --fast --write`（README 圖底下那一句跟著不過的話，照訊息手改那一句）；加了測試、動到模擬或版面是 `npm run check -- --write`（動到模擬的每一筆 commit 都跑，平衡基準那一塊就換成這一棵的數） |
| 放在哪 | 寫它的那一節裡，自己一段。不放進表格的格子、不放進句子（兩邊合併之後重產，格子裡那一個會留下衝突記號）；一個數只在一塊裡出現；帶數的程式碼區塊連圍欄整個放進區塊（記號放在圍欄裡會被照字印出來） |
| 合併之後 | 衝突在區塊裡面的，寫回整段換掉；在區塊外面的要先手清，清掉之前只比對與寫回都不過 |
| 新寫一個數之前 | 先問是不是數出來或量出來的：設計定的數、從程式引的一個門檻，照手寫。是數出來的，每次都一樣、一秒內數得出的進快的區塊，跑三層或模擬才量得到、一分鐘上下的進慢的區塊；每次都不一樣、或要跑十幾分鐘以上的，不寫成現況，要留就寫成帶日期與 commit 的紀錄；約略的秒數可以寫：它每次跑都不一樣，可是要等多久、指令的逾時設多少看的就是它，寫成「約 N 秒」，量級對就好 |

| 要先知道的 | |
|---|---|
| 可執行位元讀 git 索引 | 可執行位元只記在 git 索引裡（Windows 的檔案系統沒有這個位元），啟動器那一項讀 `git ls-files -s`，不是 `100755` 就不過。樹上沒有 `.git`（`git archive` 解開的副本、下載的壓縮檔）就沒有索引：那一小項不判，摘要寫「這一棵沒有 .git：可執行位元沒讀」，`dash` 那一半照跑、整項過不過看它。這種樹上直接跑完整的一次就好 |
| 要有 `dash` | Debian／Ubuntu 內建。Windows 用 Git for Windows 的 `usr/bin/dash.exe`：PATH 上沒有，就照 `git --exec-path` 往上找。都找不到，啟動器那一項不過 |
| 子行程不帶六個環境變數 | `GOOD`、`REG`、`SAFE`、`TGT`、`TRACE` 是模擬玩家的開關，殼層裡留著一個，測試（平衡三段在裡面）與傳奇跑的就不是同一批遊戲；`AGI_MUTATING` 是突變與機械關的子行程帶的，帶著它測試會跳過 `mutate-anchors.test.mjs` 那一條（每一筆的 from 找得到） |
| 設定檔跑的是同一支 | `.github/workflows/ci.yml` 一個 job、四步：取碼、裝 Node、`npm ci`、`npm run check`。三格：Ubuntu × Node 24（`engines` 的下限）、Ubuntu × Node 26（比下限新的那一條長期支援線）、Windows × Node 24（玩家用 `.cmd` 開的那一邊）。要加一道把關，加進 `tools/check.mjs`，不加進設定檔 |

### 測試

```bash
npm test                 # 三層，約 105 秒
npm run test:unit        # 約 10 秒
npm run test:contract    # 約 75 秒（TDZ 那一檔單獨跑就要 34 秒）
npm run test:regression  # 約 37 秒
npm run lint             # 只跑 ESLint（eslint .），約 3 秒；npm test 不跑它，一鍵檢查的 ESLint 那一項跑的就是它
node --test --test-reporter=tap test/contract/<檔>.test.mjs   # 單跑一支、看每一條紅的整則訊息
node tools/break-check.mjs <清單.json>   # 機械關：照清單在副本上改壞、只跑列出的檔，核對該紅的紅了沒有
node tools/snapshot.mjs                  # 快照：逐份比作者挑定的字，--accept 點名收下
```

三層加起來就是 `npm test` 的條數：它只撿三層的 `*.test.mjs`，`test/helpers.mjs` 是共用的入口、不算一條。每一層有幾支檔、幾條，在『先知道這幾件事』那兩張產的表。
測試一個套件都不用：沒有 `npm ci` 過的樹上，`npm test` 照樣全綠；一鍵檢查的 ESLint、型別檢查與沒有人用的匯出那三項不過，訊息寫著要跑 `npm ci`。遊戲本身照跑。
`package.json` 的 `engines` 是 `>=24.0.0`，整段落在維護用的套件要的 Node 範圍裡（要得最窄的是 ESLint 10 的 `^20.19.0 || ^22.13.0 || >=24`）：照 `engines` 裝的 Node 都跑得動一鍵檢查。

| 層 | 檢查什麼 | 例 |
|---|---|---|
| `test/unit/` | 純函式的性質 | `eraInflation` 單調不減、`fit()` 不切半個全形字、`wageInflation` 漲得比 `spendInflation` 慢、`nudgeAccord` 的 96 上限、四家的關係分數各讀各的欄位 |
| `test/contract/` | 跨模組的結構、版面與詞彙；一條規矩的家；測試、工具與文件自己的規矩 | 每個模組單獨當進入點都載得起來（TDZ）、沒有兩個模組匯出同一個名字、行動說明不超過 66 欄、`core/` 不往上依賴、選單不提玩家還沒遇到的東西、風險揭露頁演過之前不印安全債、作者挑定的字逐字不變、測試的名字寫它檢查的那一件 |
| `test/regression/` | 一整場遊戲的湧現行為 | 同一顆種子跑出同一場、結局分布落在設計區間、公司地位階梯的節奏、沒有一場到 100 之後沒被問過簽不簽 |

**一條規矩由哪一支測試檢查：**

| 規矩是哪一種 | 去哪裡查 |
|---|---|
| 某個時點之前不印、不列、不能選（閘門型），家的檔頭寫了「規矩」那一行的 | 這一段底下產的「哪一支在檢查」那一張：一條規矩一列，「家」是專門檢查它的那一支（`test/` 底下的路徑，不帶 `.test.mjs`）與檢查它的那幾條的代號，「別處也檢查它的」是家以外也檢查它的那幾支，括號裡寫為什麼在那裡。打開家那一支，檔頭一個代號一行寫那一條檢查什麼 |
| 每一頁都要符合的性質（寬度、行數、等級的切點） | 沒有家，照頁檢查：在那一頁自己的測試檔。『版面規則』那張表「檢查它的測試」那一欄 |
| 那一張上沒有的 | 家的檔頭還沒寫「規矩」那一行。查這兩份文件裡帶「檢查它的」欄的手寫表（『版面規則』、『目錄』的開局的內容放哪裡、ADDING-CONTENT 各節），再打開表上列的那一支看檔頭 |

要確定一條規矩真的有測試檢查：照家的檔頭挑它檢查的那一處程式，寫一筆機械關（改壞那一處、點名家裡該紅的那幾條），跑 `node tools/break-check.mjs`；該紅的紅了、印出來的第一行寫的是那一條規矩，就是有測試檢查。

**寫一條新測試：**

| | |
|---|---|
| 先答四問 | 一、它真的檢查東西嗎：把它檢查的那一處改壞，它會紅；拿掉它，同一處改壞時沒有別條檢查同一件事的會紅。二、能不能跟家裡已有的用更通用的寫法一起做到：掃整場、每一個開局都跑、掃整張表，常走到的地方交給通用的那一條，很少走到的頁才另寫一條直接造那一頁。三、好不好讀：名字一句話寫它檢查的那一件、60 字以內，一條檢查一件；每一個斷言帶訊息，寫哪一頁或哪一項、該是什麼、實際是什麼。四、檢查的是意圖，不是做法或結果：多出一處沒照做的會紅，換一種做法而意圖還在不會白紅；寫死的個數、抄一份表去對另一份表，檢查的是結果 |
| 家有兩種 | 閘門型照規矩聚：一條規矩一支檔，檔名寫那一條規矩，不往以哪一次改動命名的檔裡加。每一頁都要符合的性質照頁聚：放在那一頁自己的檔裡，跨很多支是對的。同一句規矩落在兩處不同的程式，算一件、寫成一條，紅的訊息印出是哪一處。檔頭第一句寫這一支檢查哪一條規矩、接一句白話寫為什麼、再一條一行列代號與檢查什麼、靠什麼前提才成立；只在倉庫外查得到的東西不寫：只讀這個倉庫的人照著找不到（`section-refs.test.mjs` 的 RF3 檢查；比對哪幾種寫法、每一種的例句與那張表怎麼讀，寫在 `test/contract/outside-refs.json`）。閘門型的家與別處檢查它的，各在檔頭寫一行「規矩」（底下的寫法），「哪一支在檢查」那一張照它抽 |
| 送出改動之前跑兩樣 | 機械關：每一條新寫或拆出來的測試交一筆「改壞哪一處、哪幾條該紅」，跑 `node tools/break-check.mjs <清單.json>`，清單寫會紅卻沒紅的那一筆 exit code 1。命名與引用的檢查，`npm test` 裡就跑：`test/contract/test-names.test.mjs` 檢查以哪一次改動命名的測試檔、名字兩個以上分號、名字超過 60 字，這三條是棘輪、逐檔記帳（每一支幾處記在 `test/contract/ratchet-counts.json`），每一支只准變少：多了紅、列那一支的每一處；修掉了沒把那一支記的收下來也紅、印出要收到幾（收到 0 的那一列刪掉）；一處從這一支搬到那一支，兩支都紅。`test/contract/section-refs.test.mjs` 檢查註解與文件裡的引用照著找得到：章節不准引編號、引到的章節標題要在、用檔名指到的測試檔與代號要在，倉庫外面才查得到的出處一處都不准寫（註解、`MAINTENANCE.md`、`ADDING-CONTENT.md`、`AGENTS.md`、測試名與 `test/` 底下的字串都掃） |

機械關的清單是一個 JSON 陣列，一筆一個物件；`file` 一律是樹根起的相對路徑、正斜線：

```json
[
  {
    "id": "這一筆的名字",
    "break": [{ "file": "src/derive.mjs", "from": "改壞之前的那一段（在那一支檔裡恰好一次）", "to": "改壞之後的那一段" }],
    "red": [{ "file": "test/contract/debt-before-reveal.test.mjs", "name": "DR5" }]
  }
]
```

| 機械關 | |
|---|---|
| `red` 的 `name` | 那一條的名字，或名字開頭的代號（名字以「代號 」開頭）；改壞之前在沒改的副本跑一次，每一條要恰好對到一條、而且是綠的 |
| 印什麼 | 一筆一行：`✓` 或 `✗`、`id`、該紅的紅了沒（清單沒列卻紅的另印條數）、秒數；`✓` 的底下每一條紅的印名字與訊息的第一行 |
| exit code | 0 每一筆都照清單紅了；1 有一筆沒照清單：沒紅、改壞之後沒跑到（那一支載不起來也算）、對不到那一條、改壞之前就紅、`from` 不是恰好一次、一支檔跑超過五分鐘；2 參數或清單的形狀不對、副本的位置在這一棵裡，一筆都不跑，或跑到一半它自己出錯（抄檔、刪檔失敗這一類），判不出來 |
| 改的是副本 | 每一筆另開一份這一棵的副本（不帶 `.git`、`node_modules/` 與 `.gitignore` 整個忽略的頂層資料夾，修改時間照抄），開在作業系統的暫存資料夾，`--work <資料夾>` 換地方；那個資料夾在這一棵裡就不跑。路徑不准帶 `..`、不准是絕對路徑；跑完核清單列出的檔在這一棵裡沒變 |
| 跑測試的子行程 | 不帶 `GOOD`、`REG`、`SAFE`、`TGT`、`TRACE`；帶 `AGI_MUTATING=1`，跳過 `mutate-anchors.test.mjs` 那一條。清單列了被跳過的測試，那一筆改壞之前就算被跳過、不跑，算沒照清單 |

「規矩」那一行，一條規矩一行、不折行，寫在檔頭（第一個 `test(` 或 `describe(` 之前）：

```
 * 規矩「<規矩名>」：這一支是家，檢查它的是 <代號>～<代號>。
 * 規矩「<規矩名>」：這一支是家，整支都檢查它。
 * 規矩「<規矩名>」：家在 <家的檔名>.test.mjs，這一支檢查它的是 <代號>、<代號>（<為什麼在這裡，一句>）。
```

規矩名全倉庫一字不差（照名字聚）；代號是測試名開頭的那一個，一段寫成 `DR1～DR6`；括號裡是說明，照抄進表。家裡每一條都檢查這一條規矩的寫「整支都檢查它」，表上寫「整支」：棘輪不編號、點不到代號，家裡有棘輪就寫這一種。每一頁都要符合的性質沒有家，不寫這一行。註解裡一行的開頭是「規矩「」就要是這三種之一：形狀不對、寫在檔頭以外、代號在那一支找不到、寫整支卻一條測試都沒有、家不在或沒寫它是家、一條規矩兩個家，快的區塊與衝突記號那一項不過、印出是哪一支第幾行。改了這一行跑 `npm run check -- --fast --write`。

哪一支在檢查（從測試檔頭的「規矩」那一行抽的）：

<!-- gen:rules -->
| 規矩 | 家 | 別處也檢查它的 |
|---|---|---|
| 上一代是訓練之前的那一版 | `contract/last-gen-before-train` 整支 | — |
| 作者挑定的字逐字不變 | `contract/picked-words` 整支 | — |
| 共管進度推不動之後，談判選項先寫推不動 | `contract/accord-hold` H2 | — |
| 婉拒過的研究員不會自己進來 | `contract/declined-staff` 整支 | — |
| 平衡的區間只准收緊 | `regression/balance` BB1 | — |
| 曙光計畫的名字等第一份簡報演過才出現 | `contract/dawn-name-reveal` 整支 | — |
| 測試的名字寫它檢查的那一件 | `contract/test-names` 整支 | — |
| 結算句不寫解散的對手的名字 | `contract/rival-gone-unnamed` 整支 | `contract/news-flavor` NF1（那四則是氛圍新聞，跟池子的形狀與抽法放在一起） |
| 董事會一季掉得多才說原因 | `contract/board-drop-reason` 整支 | — |
| 註解與文件裡的引用照著找得到 | `contract/section-refs` 整支 | — |
| 風險揭露頁演過之前不印安全債 | `contract/debt-before-reveal` DR1～DR20、DR23、DR24、DR28、DR29、DR35～DR38、B2 | `contract/rules-sections` R1（說明頁自己看揭露過了沒有，不經 debtShown） |
<!-- /gen:rules -->

**作者挑定的字：快照。** 作者一格一格挑定的字（與掛 wage 的那一份名單）逐格記在快照檔，遊戲畫出來的要逐格等於它：

| | |
|---|---|
| 長什麼樣 | `test/snapshots/<名字>.tsv` 一格一行：鍵、一個 TAB、字，照鍵排。鍵寫那一格在遊戲裡的位置（哪一頁、哪一則、第幾行）。每一格從遊戲哪裡取字，寫在同一個資料夾的 `<名字>.cells.mjs`（取字表：一格一列，鍵與取字的函式，字不寫在那裡）。有哪幾份、各由哪一支測試比、紅的時候印什麼，在 `tools/snapshot.mjs` 的 `SNAPS` |
| 誰在比 | `picked-words`（作者挑定的字）由 `picked-words.test.mjs` 的 PW1 比；`wage-places`（掛 wage 的選項，鍵是「事件 id 第 N 項」，只改選項名不紅）由 `option-cost.test.mjs` 掛 wage 那一條比。改一個字、遊戲畫不到一格、取字表多一格或少一格都紅：第一行印出是哪一份的哪一格，底下並排印快照的與畫出來的；取字表一格把字寫死了（快照的字加上引號出現在取字表裡）也紅 |
| 換字 | 改完字跑 `node tools/snapshot.mjs` 看哪幾格不一樣，再 `node tools/snapshot.mjs --accept "<鍵>" "<鍵>"…` 只把點名的那幾格照遊戲收下，測試不用改。commit 裡快照檔的差異一格一行，每一行都要是你有意換的字，不是別的改動帶出來的副作用 |
| 為什麼不整份寫回 | 整份照遊戲重寫，順手跑一次就把改錯的字收下了：這一支沒有 `--write`，一鍵檢查的 `--write` 也不碰快照 |
| 加一份 | `SNAPS` 加一列、寫它的取字表，跑 `node tools/snapshot.mjs --init <名字>` 產第一版（那一份已經有了就不產、exit code 2）；第一版照遊戲現在畫的產，每一格逐格看過、確定是有意要鎖住的字，不是別的改動帶出來的副作用，才收 |
| 字裡夾著算出來的數 | 取字表只取不帶數的那一段（`picked-words.cells.mjs` 的檔頭寫那四處怎麼取），調平衡不會紅 |

**紅的時候怎麼印：**

| | |
|---|---|
| 一個斷言的訊息 | 寫哪一頁或哪一項、該是什麼、實際是什麼。探針造不出那一條要的局面時，第一個斷言先核那個前提，紅的第一行以「前提沒成立：」開頭：壞的是探針走不到，不是那一條檢查的那一件，去別處找 |
| 掃很多處、列成清單的 | 呼叫 `test/helpers.mjs` 的 `report(標題, 清單)`，寫成 `assert.equal(bad.length, 0, report(…))`（比長度、不比陣列，清單只印一次）。一條的樣子是「位置：哪裡不對：印了什麼」，第一個全形冒號之前是位置。十條以內一條一行；超過十條，先印「哪裡不對：」「在哪裡：」兩行，各印歸成哪幾種、各幾條，再列前十條與「…另 N 條」 |
| 「哪裡不對」那一行 | 只差在數字與對齊的算同一種，數字印成 N；最多印五種，其餘寫「另 N 種」 |
| 「在哪裡」那一行 | 只差在數字的位置算同一種，印的時候填回那幾條實際的數：只有一個就印它，不只一個印最小～最大（是範圍，中間的不一定每一個都在）。種類超過五種只看位置的第一個詞（切在第一個空白或開括號之前）；最多印五種，其餘寫「另 N 個位置（M 條）」 |
| 一鍵檢查與機械關 | 只印每一條紅的名字與訊息的第一行；整則要單跑那一支（上面那一段指令的 `--test-reporter=tap` 那一行） |

**查搬過的測試從哪裡來：** `git blame -C -C <檔>`。從別支搬過來的行，指到搬之前那一支最後一次改它的 commit，行旁邊印原本那一支的檔名；不帶 `-C` 只指到搬的那一筆。

**五件要自己知道的：**

| | |
|---|---|
| 可重現性是地基 | `core/util.mjs` 的 `seedRng()` 是全遊戲唯一的亂數插座。繞過它直接用 `Math.random`，`test/regression/determinism.test.mjs` 會失敗 —— 它把 `Math.random` 換成會計數的版本跑完整一場 |
| TDZ 那條補的是型別檢查的洞 | **TDZ**（暫時死區）＝模組頂層讀到循環另一端還沒初始化的 `const`。只在特定載入順序下才炸，所以 `test/contract/modules.test.mjs` 讓每個模組各開一個行程當進入點。判準在『ESM 的三個地雷』(2) |
| 探針的覆蓋率是測試自己的盲點 | `test/helpers.mjs` 的 `allTagRows()` 帶哪幾組分支旗標去探行動說明，就決定了哪些畫面被掃過。加新的分支旗標時順手加一組探針。**這件事沒有測試檢查** |
| 平衡區間寫的是設計意圖 | 區間開得比實測寬，所以「加一個事件」不會弄紅它、「把經濟曲線改壞」會。**區間只准收緊**：放寬一個界、少判一項，`balance.test.mjs` BB1 紅（要改哪裡在『數值規則』的平衡基準那一小節）；撞到就停下來，不是把線移開 |
| 契約檢查形狀，量級用設計意圖區間 | 斷言方向、單調、順序、邊界，與同一個系統裡兩個常數的關係（押一季算兩點、季末警告跟破產同一條線）；門檻與季數在測試裡量出來再用。形狀檢查不到的量級才開區間，開在現值的約一半到兩倍，測試名寫設計意圖；現值不寫進註解（動到模擬就鏽，而且沒有東西會紅）：十個數字的現值在『數值規則』的平衡基準那一小節產的那一塊，其餘的看 `--sim 300` 印的表，或紅的時候訊息印的數。改常數落在區間內不用動契約；超出區間就是設計改了，同一個 commit 換區間並在測試名寫新的設計意圖，不是把線移開。每一段機制的係數或門檻在 `tools/mutate.mjs` 有一筆打掉它的突變 |

### 診斷腳本 —— 一支一支跑的儀器

一鍵檢查跑其中幾支：`--audit --cols 98` 與 `--cols 46`、`debut`、`check-legends` 帶 `--seed 1`；啟動器那一項另經 `play.sh` 跑一次 `--levels`。平衡三段的十個數字從 `balance.test.mjs` 收，不跑 `tools/balance.mjs`。
這張表寫每一支自己怎麼讀；其餘的只印給人看，不會讓一鍵檢查失敗。

| 指令 | 算過的條件 | 怎麼判讀 |
|---|---|---|
| `node tools/balance.mjs`（一段 300 場約 10 秒） | 十個數字跟基準一位不差 | 它是**儀器不是測試**，不判斷好壞。純改名／純搬家／純文案改寫之後必須完全相同；改門檻、加內容會動：跑 `npm run check -- --write`，基準那一塊就換成新的。`balance.test.mjs` 檢查的是區間（有寬度：跑出區間會失敗，悄悄漂 0.3% 照樣通過）。基準在『數值規則』 |
| `node tools/debut.mjs`（約 15 秒，四個子行程同時跑；一鍵檢查完整那一次的慢的區塊跑它） | 沒有硬性通過條件；量不到就 exit code 1、不印表 | 說明梯子的登場 cap：能力軸上的每一項 `unlock` 第一次成立那一刻的能力（種子 1~200），與第二種形狀第一次成立那一刻的（種子 1~900）；量法與那一張表在 ADDING-CONTENT『行動與說明梯子』。不帶旗標印給人看，`--json` 給一鍵檢查。第二種形狀那一列要讓自動玩家按協定，所以它**靠 `src/loop.mjs` 的兩行字**：`autoChoice` 裡判 `process.env.REG === '1'` 的那個 `if` 與它底下的 `return`（監管玩法按公開呼籲的那兩行）。量那一列的子行程載入 `src/loop.mjs` 時在那兩行之後插一段（不寫檔），那兩行改了任何一個字、或換了折行的位置就量不到、慢的區塊不過，訊息印那兩行與出現幾次：改那兩行就照改 `tools/debut.mjs` 的 `ANCHOR`。另兩種量不到：插的那一段沒生效（900 場一場都沒簽成）、子行程跑的種子跟該跑的對不上 |
| `node agi-race.mjs --audit --cols 98`（96 欄版面；一鍵檢查的畫面那一項） | 去色碼後第一行 `超寬的行：0`、第二行 `時間線分頁：✓`、第三行 `結算頁段落：✓`、六個終端高度都是 `✓ 核心狀態完整`、高度清單二十四列 `✓ 放得下`（行動選單、台北選單、國防部選單、開源選單、國防部軍事合約、台北招募選單各四個終端高度；標準是列數 − 1 行）；整份輸出沒有 `AUDIT ERROR` | 行動選單掃兩份（有錢／沒錢），「✗ 資金不足」那一行只有付不起的時候才畫得出來；台北選單、國防部選單、開源選單與國防部軍事合約那幾份探針的游標停在灰項上。台北偷情報與出口管制、開源那一家出口管制照各自 `barred` 的 tiers 每一層各畫一次（台北那兩項 `origin-gates.test.mjs` G21 檢查）。核心狀態那六列有 `test/contract/layout.test.mjs`「--audit 的核心狀態完整性」檢查（44 與 96 欄各跑一次）。**加新的內容池要順手加進 `src/audit.mjs` 的掃描清單**（『加一個內容池或畫面要動的手寫清單』）；清單是手寫的，有測試檢查的只有三處：業界動態的出處（`news-audit.test.mjs`）、對手格都在回聲探針裡（`rival-pools.test.mjs`）、結算頁二十八段都印得出來（`aftermath.test.mjs`）。exit code 永遠是 0，一鍵檢查讀的就是這幾列 |
| `node agi-race.mjs --audit --cols 46`（44 欄版面） | 第一行的數字不增加（現在幾行在這張表底下那一塊） | 最窄的版面上本來就有超寬的行：金框、傳奇的框、時間線的金框、里程碑標題、共管事件與後續。**沒有測試檢查**；一鍵檢查完整那一次的慢的區塊比第一行，數變了就紅，寫回之後差異看得到是變多還是變少 |
| `node agi-race.mjs --preview` | 整份輸出沒有 `PREVIEW ERROR` | exit code 永遠是 0。而且要真的看一眼輸出 |
| `node agi-race.mjs --levels`（動過任何 cap 門檻就跑） | 沒有硬性通過條件 | 能力軸上七套切法的對照（見下）；里程碑那幾列印鍵與標題，標題是好的那一版的。四張報告：跨進去什麼都不會發生的等級（現在是 L0 / L10 沒有里程碑、L10 沒有自己那一層說明）、釘在同一個能力值上的切點、差一點點就對齊的切點（9 / 51 / 79 / 89 —— 玩家會在同一季連看兩頁）、節奏曲線的急轉彎 |
| `node agi-race.mjs --sim 300` | 跑得完不丟例外 | 三百場會踩到絕大多數程式路徑，漏掉的 import、打錯的變數名、undefined 屬性都在這裡變例外。第 i 場的種子是 `--seed` 起點 + i（預設 1），所以跑的**就是** `playBatch(300, 1)` 那一批（`test/regression/sim-seed.test.mjs`）。換 `--seed` 確認結論不是挑到的場次 |
| `node agi-race.mjs --sim 300 --diff all` | 看對照表，不看勝率 | 也可以指定單一難度 `easy` / `normal` / `hard` / `brutal`。**量的是選擇分佈的分歧度**，怎麼讀在『數值規則』的「難度」 |
| `node tools/check-echoes.mjs`（預設 150 場，`diag-runs.test.mjs` 檢查這個預設；動過事件的 `b` 正文或 `after` 前置 id 才跑，兩個欄位見 ADDING-CONTENT 的『小事件的資料形狀』） | 三項 `✓`：至少觸發一條的場次 ≥ 70%、平均每場 ≥ 2.0 條、遠低於期望值 = 0 條 | **「掛零」本身不是病徵，要跟期望值比**：鏈 `a → b` 的上限就是 `a` 的出現率，比的是「`a` 出現過的場次 × `b` 自己的出現率」。方向對的鏈只會比期望值高（`afterBoost` 拉五倍），低到剩五分之一以下就是方向寫反了。`--order` 印首次出現的季數中位數，`--all` 印每條鏈的觸發率。結果跟著那一批場次走：同一棵樹換一批場次，「遠低於期望值」會在 0 與 1、2 條之間跳 |
| `node tools/check-legends.mjs`（預設每種玩法 120 場，`diag-runs.test.mjs` 檢查這個預設；動過傳奇的 `needs` 硬門檻／`want` 親和度權重／`p` 基礎機率才跑，三個欄位見 ADDING-CONTENT 的『傳奇：needs + want』；一鍵檢查跑 `200 --seed 1`） | 兩項 `✓`：三種玩法都掛零的 0 位、三種玩法的平均人數 2.5~4.2 | 跑預設 / `REG=1` 監管 / `GOOD=1` 聖人三種。只在一種玩法出現得了是正常的（那正是「不同的打法召來不同的人」）。三種都 0% 才算失敗：那一頁二十幾行手寫內容沒有任何人讀得到 |
| `node tools/mutate.mjs <副本>`（十八筆，每筆跑一次整套；整輪要跑二十幾分鐘，不進一鍵檢查） | 十八個破壞，每一個都至少有一條測試失敗 | 依序打掉公信力的事故懲罰、`usd()` 的金額格式、`wrap()` 的折行、選單的解鎖隱藏、公司地位的現金項、能力等級的取整、安全債的累積、`--sim` 的固定種子、破產要連兩季、ALIGNED 的就緒度門檻、自主研究的安全債、監管的產業反推、對手風險裡的安全債、玩家的事故機率、安全鏈的對齊投入、側寫的靜默地帶、遊說的 `run`、`unseedRng`。跑過一次整輪的紀錄（2026-11-01）：十八筆每一筆都有測試失敗，約二十六分鐘；最薄的是只紅 1 條的三筆：自主研究的安全債、玩家的事故機率、`unseedRng`；紅最多的是 `usd()` 的金額格式，130 條。各紅幾條會跟著測試變。`mutate-anchors.test.mjs` 那一條在突變中跳過（`mutate.mjs` 自己帶 `AGI_MUTATING=1`），紅的條數不含它；測試一個套件都不用，副本不必裝。它會真的改寫給它的路徑底下的檔案、跑完再寫回去，中途打斷就留下突變的那個檔：給一份副本（`git archive HEAD` 解開，再放進要驗的改動），不要給工作中的 repo |
| `node tools/break-check.mjs <清單.json>`（機械關；一筆約是清單列的那幾支檔跑一次的時間，開副本不到一秒，改壞之前另跑一次） | 每一筆都照清單紅了、exit code 0 | 跟 `mutate` 反過來：清單是寫測試的人交的，一筆寫「改壞這一處，這幾條會紅」。它自己開副本改、跑完刪掉，給的就是工作中的 repo。清單怎麼寫、它印什麼，在上面的測試那一段 |

<!-- gen:audit46 -->
44 欄（`node agi-race.mjs --audit --cols 46`）第一行：超寬的行 27
<!-- /gen:audit46 -->

`check-echoes` 與 `check-legends` 讀第一個數字當場次數，平常不固定種子：每次跑的是另一批場次。`check-legends` 帶 `--seed N` 時第 i 場用 N + i，同一棵樹每次一樣。
**場次調小之後的掛零是取樣雜訊，不是回歸。**

能力軸被**七個系統各切了一次**，切法全不一樣，而且沒有任何一個檔案 import 另一個的切點：

```
能力等級      每 10 點一級                       core/levels.mjs
說明梯子      從登場那一級起，一級一層到 L9      memory.mjs 的 says()＋actions.mjs
節奏曲線      TEMPO_PTS 的每一個轉折             derive.mjs
能力里程碑    MILESTONES 的每一個                milestones.mjs
起飛門檻      TAKEOFF = 70                       storylines/takeoff.mjs
成本曲線轉折  GAIN_DECAY_KNEE = 50               derive.mjs
側寫地板      MARK_FLOOR = 26                    memory.mjs
```

`cap-axis.mjs` 把這七份切點**讀回來**（不是另寫一份）排在同一根軸上。
加一個 cap 門檻要把它接進 `CAP_SYSTEMS`；切點是讀回來的還是另寫一份，由
`test/contract/cap-axis.test.mjs`「切點是讀回來的，不是另寫一份」檢查。

### 掃描器的底座：`tools/classify.mjs`

| | |
|---|---|
| 為什麼需要它 | **掃這份原始碼不可以用行比對，也不可以用純 regex。** `src/` 的內容檔大半是帶中文的字串內容：`b: ['他說：「先做出來，再談安全。」']` 裡有逗號、冒號、括號與 if/for，但它一行程式碼都不是；反過來，兩三個字元的識別字也會在敘事裡到處誤中 |
| 它做什麼 | `classify(src)` 逐字元標成「程式碼 / 字串內容 / 註解」，回傳兩個**跟原始碼等長**的字串：`code`（字串內容與註解換成空白，換行原位保留）與 `kind`（每字元一個 `c`/`s`/`m`）。等長且逐字元對齊，所以行號與欄位還對得上，報錯指得到人。用它的有 `test/contract/style.test.mjs`、下面那兩個詞彙表測試，以及每一次改名 |
| 它不是 parser | 正規表示式字面值用「前一個字元能不能結束一個運算式」的通行啟發法判斷；樣板字串裡的內插整段當內容（`src/` 一處都沒有，`classify.test.mjs`「src 裡不准出現樣板字串的內插」檢查）。**它列出的都是真的；它沒列出不代表沒有。** 它自己的體檢在 `test/contract/classify.test.mjs` |

### 詞彙表 —— 名字是被鎖住的

| 測試 | 檢查什麼 |
|---|---|
| `test/contract/display-names.test.mjs` | 色碼表 `C` 的十七個鍵一個都不准變（十六個 SGR ＋ 後面補掛的 `C.gold`；`C.reset` / `C.gray` / `C.bold` 另外對過控制碼）、`C` 的舊鍵不准回來（鎖 0）、`screenW` 是活繫結、**沒有人解構 `screenW`**（鎖 0，掃 `src` / `test` / `tools`）、退休的顯示名稱（掩蓋、公開事故、掩蓋未爆、公眾情緒）不准回來（鎖 0） |
| `test/contract/dawn-names.test.mjs` | 那個國家計畫：欄位 `state.dawn`（`src/` 骨架裡屬性位置的 `state` 鎖 0）、時間線樣式鍵 `dawn`，而且每一個 `tl()` 寫死的 kind 都查得到 `TL_STYLE` |
| `test/contract/module-headers.test.mjs` | 檔頭橫幅不准帶章節編號（鎖 0），而且橫幅與標題要還在 |

前兩個檢查的是**寫錯了不會有任何人紅**的那一類：屬性名與標籤字串打錯，讀到的是 `undefined`，
畫面照畫、測試照過。函式與變數名不必列進去 —— 寫回舊名字是 ReferenceError，整批直接紅。
要判斷一條守則值不值得留就用 `tools/mutate.mjs`：把它拿掉、
故意把名字寫回去，看還有沒有別條紅。

### 風格規則 —— 手寫的掃描、ESLint 與 knip 各檢查哪幾條

風格規則是從 Google Python Style Guide 轉譯過來的那幾條，下表是全部。`R` 是它們的編號（只是識別碼、不連號）；兩條棘輪的第一欄寫「棘輪」、不編號，名字就是它數的東西，紅的時候印的、測試名與底下那張產的表都用這個名字。
ESLint 檢查得了的交給 ESLint：規則在倉庫根目錄的 `eslint.config.mjs`，這幾條只掃 `src/`，選項為什麼那樣設寫在每一條旁邊。
匯出有沒有別的檔在用由 `knip` 檢查，在一鍵檢查的「沒有人用的匯出」那一項。其餘的在 `test/contract/style.test.mjs`，判在 `classify` 的骨架上。

| | 規則 | 檢查它的 | 上限 |
|---|---|---|---|
| R2 | 大寫留給值，要呼叫的匯出一律小駝峰 | ESLint `no-restricted-syntax` | 一處都不准有 |
| R3 | 單字元的名字只准白名單 `i` `j` `k` `e` `f` `C` | ESLint `id-length` | 一處都不准有 |
| R4 | 匯出的名字不以 `Str`、`Dict`、`List`、`Arr`、`Num`、`Obj` 結尾 | ESLint `no-restricted-syntax`（跟 R2 同一條） | 一處都不准有 |
| R7 | 內層的名字不准蓋掉外層同名的（import 進來的與外層的區域名字都算，外層宣告在後面的也算） | ESLint `no-shadow` | 一處都不准有 |
| 棘輪 | 頂層匯出上面要有緊鄰的說明：數「沒有緊鄰說明的頂層匯出」 | `style.test.mjs` | 底下產的表 |
| R10 | 每個模組的檔頭至少三行 | `style.test.mjs` | 鎖 0 |
| R11 | TODO 寫成 `TODO: <連結或人> - <要做什麼>` | `style.test.mjs` | 鎖格式（全專案 0 個） |
| R12 | 一個函式的判斷點不超過 40 | ESLint `complexity`（`max: 41`：它從 1 起算；巢狀的函式各算各的） | 一處都不准有 |
| 棘輪 | 程式碼行不超過 120 顯示欄：數「超過 120 欄的程式碼行」 | `style.test.mjs` | 底下產的表 |
| R18 | import 的模組路徑與大括號內的名字都照字母排、不分大小寫，`node:` 與 `src/` 的模組之間空一行；順序錯了跑 `npm run lint -- --fix`，逗號後面少的那一格自己補 | ESLint 的外掛 `simple-import-sort/imports` | 一處都不准有 |
| R19 | 縮排兩格、不用 tab | `style.test.mjs` | 鎖 0 |
| R20 | 匯出要有別的檔案在用 · 宣告了、import 了卻沒有人讀的名字 · 常數條件 | `knip` · ESLint `no-unused-vars`、`no-constant-condition`（這兩條四區都掃） | 一處都不准有 |
| R21 | 用 `===` / `!==`，不用 `var` | ESLint `eqeqeq`、`no-var` | 一處都不准有 |

棘輪的上限與實測（一鍵檢查完整那一次跑 `style.test.mjs` 時收的）：

<!-- gen:ratchets -->
| 棘輪（`style.test.mjs`） | 上限（`BASE`） | 實測 |
|---|---:|---:|
| 沒有緊鄰說明的頂層匯出 | 0 | 0 |
| 超過 120 欄的程式碼行 | 0 | 0 |
<!-- /gen:ratchets -->

`eslint.config.mjs` 的第一塊另外開了一批四區（`src/`、`test/`、`tools/`、`agi-race.mjs`）都掃的：寫錯了不一定會當掉的那一類
（打錯的全域、重複的鍵、永遠成立的條件……），現在都是 0 處，清單就是那一塊。規則一律是 error。

**上限記在兩個地方**：

| | `style.test.mjs` | ESLint |
|---|---|---|
| 記在哪 | 各條 `describe` 裡的 `BASE`。棘輪是「現在有幾個，不准更多」，鎖 0 是一個都不准有 | `eslint-suppressions.json`（記數檔）：每個檔、每條規則一個數，ESLint 產、不手改。沒記進去的規則一處都不准有；現在是空的，每一條都是一處都不准有 |
| 多一處 | 實測要恰好等於 `BASE`：多一處就紅 | 任何一個檔多一處就紅（exit code 1），從一個檔搬到另一個檔也紅 |
| 清掉了 | 也紅，訊息印出是哪一條、把 `BASE` 收到幾：**清掉就把 `BASE` 改成新的實測值**，跟著 commit（上限與實測並排在上面那張產的表）。`--write` 不替它改，改之前一鍵檢查完整那一次不過 | 紅（exit code 2）：跑 `npm run lint -- --prune-suppressions`，記數檔跟著 commit |
| 檢查不到 | 同一次改動裡清掉一處又多一處（數沒變） | 同一個檔裡清掉一處又多一處。設定檔被改鬆：上面那張表交給 ESLint 的那幾條，由一鍵檢查的 ESLint 那一項做體檢（每一條至少餵一段寫錯的程式、檔名掛在 `src/core/` 底下，被拿掉、範圍改窄到掃不到 `src/core/`、選項調寬到不報那一段都不過；餵的那幾段在 `tools/check.mjs` 的 `PROBES`）；範圍改窄但還掃得到 `src/core/` 的，被排掉的檔有記數才不過（`eslint .` exit code 2）；四區那一批拿掉一條現在 0 處的、或那幾條選項調寬而那一段照樣報（例如 `id-length` 的白名單多一個 `q` 以外的字母），不會紅 |
| 量實測 | 每一條棘輪各用 `t.diagnostic` 印一行「棘輪「超過 120 欄的程式碼行」上限 N 實測 N」，一鍵檢查的測試那一項從 tap 收、照引號裡的名字寫進上面那張產的表（名字列在 `tools/doc-blocks.mjs` 的 `RATCHETS`）；那一行的字改了，慢的區塊那一項不過、印出是哪一個沒印 | 記數檔就是實測 |

**改名或搬一個有記數的檔**：舊路徑的數用不到了、新路徑的違規沒記，`npm run lint` exit code 1。
先 `npm run lint -- --prune-suppressions` 清掉舊路徑，再 `node node_modules/eslint/bin/eslint.js <新路徑> --suppress-all` 只記那一個檔。
**不要對 `.` 跑 `--suppress-all`**：它會把別處新的違規一併記進去。

---

## 目錄

| 頂層 | |
|---|---|
| `agi-race.mjs` | 入口：解析 ARGV，分派到 `main` / `runAudit` / `runLevels` / `runPreview` |
| `src/` | 遊戲本體的模組：一部分平放，其餘在 `core/`、`events/`、`historics/`、`legends/`、`storylines/`；每一層放什麼在下面幾小節，每一個資料夾幾個檔在『先知道這幾件事』那張產的表 |
| `test/` | 三層測試 `unit/`、`contract/`、`regression/` 與共用入口 `helpers.mjs`（『檢查與測試』的測試那一段） |
| `tools/` | 零相依，不屬於遊戲本體：一鍵檢查 `check`、產文件區塊的 `doc-blocks`（README 那一幀第一季的畫面由它叫 `first-quarter` 畫）、診斷腳本（`balance`、`debut`、`check-echoes`、`check-legends`、`mutate`，讀法在『檢查與測試』）、掃描器的底座 `classify` |
| `玩遊戲.cmd` · `玩遊戲-相容模式.cmd` | Windows 啟動器（後者關掉 ANSI 與全形對齊）。會呼叫 `agi-race.mjs`，路徑不要改 |
| `play.sh` | Linux / macOS / WSL2 啟動器。**純 POSIX sh，不是 bash** —— 有人會 `sh play.sh`，那時候 `${BASH_SOURCE[0]}` 直接印 Bad substitution。它自己解析符號連結、檢查 node 版本、locale 不是 UTF-8 時提醒，然後原樣傳參數。改完要用 WSL2 或真的 Linux 跑過，Git Bash 不算數 |
| `AGENTS.md` | 給來改這個倉庫的 coding agent：句子怎麼寫、做哪一件事之前先翻這兩份維護文件的哪一節，與做錯了也沒有檢查會紅的幾件事 |
| `CLAUDE.md` | 只有一行 `@AGENTS.md`：讀 `CLAUDE.md` 的工具也讀到 `AGENTS.md` 那一份 |
| `package.json` | `type: module`、engines、scripts、`devDependencies`（維護用的套件，准哪幾個在『先知道這幾件事』的依賴那一列）。永遠不要有 dependencies |
| `package-lock.json` · `eslint.config.mjs` · `eslint-suppressions.json` | 鎖住維護用的套件與它們帶進來的套件的版本（`npm ci` 照它裝）· ESLint 的規則 · ESLint 的記數檔，現在是空的（『檢查與測試』的風格規則那一段） |
| `tsconfig.json` · `tools/node-names.d.ts` · `knip.jsonc` | 型別檢查的設定 · 宣告 `src/` 用到的 Node 名字的那一份 · `knip` 的設定（『檢查與測試』的一鍵檢查那一段） |
| `.gitattributes` | 換行規則 · `.editorconfig` 編輯器風格 · `.gitignore` `node_modules/`、系統與編輯器的雜物、`.claude/` 底下本機的設定檔 |

### 開局的內容放哪裡

新的開局內容**照種類放進既有的資料夾**，不開以開局為單位的資料夾（`src/origins/` 之類）：

| 種類 | 放哪 | 檢查它的 |
|---|---|---|
| 故事線、整頁的戲 | `storylines/` | 新檔登記進 `content-folders.test.mjs` 的 `HOME`（『加一個內容池或畫面要動的手寫清單』）；沒登記不會紅 |
| 候選人池 | `roster.mjs`，跟 `ROSTER_EXTRA` 放一起；台北那三位是 `TAIPEI_ROSTER`，不併進 `ROSTER` | `ROSTER` 的人沒有測試；`TAIPEI_ROSTER` 的三位由 `taipei-recruit.test.mjs` 檢查形狀與讀法，名字、頭銜與那一句話逐字等於快照，由 `picked-words.test.mjs` 的 PW1 檢查 |
| 業界動態、開局那幾拍這種成批的字 | `events/` 底下一個開局一檔，比照 `rival-*.mjs`：讀它的那一支直接 import，不走 `registry.mjs`；這一檔不 import `events.mjs` | 新檔登記進 `content-folders.test.mjs` 的 `HOME`。這一檔 import `events.mjs` 又被 `event-pack-1.mjs` 讀的話，它會捲進四個模組的那一團、在循環裡的模組變成 5 個，`modules.test.mjs` 紅 |
| 以開局為鍵的表（沒有原型） | 放在被它改的那個東西旁邊：掛在行動、事件選項、事件、傳奇上的，跟那一項寫在一起；整段換掉的，跟它換掉的那一段放在同一個模組。有哪幾張：照這張表底下那一行 grep 開局的 key；`origin-gates.test.mjs` 的 G15 從匯出走、照鍵與它列的那一份名字（`KNOWN`）找出每一張。有固定讀法的幾種：行動與事件選項的 `barred`（台北的偷情報與出口管制、開源那一格的出口管制，說明照能力分層：`says`，跟通用那一條同一組切點）與 `barredWhy`（灰項那一列的行內理由，一行字；查不到印預設句 —— `derive.mjs` 的 `BARRED_WHY`，行動、事件選項與開源提案三處讀它）、事件選項的 `labelBy` 與 `tagBy`（選項名與說明換字，一行字；`events.mjs` 的 `optionItems` 讀，`choiceEvent` 的時間線、結算句與記憶讀同一個名字）、事件的 `refBy`（考據換字，一段字；`events.mjs` 的 `refOf` 讀，`choiceEvent` 與 `--audit` 的 `cellLines` 畫考據走它；`ref` 本身照舊是字串）。跟玩家在哪裡有關的字：一個模組一張 `*_ORIGIN_WORDS`（哪幾個模組、幾張，在這張表底下那一張產的表），值是 `{ 短鍵: 字 }`，原字留在原位、查不到讀原字。`hangzhou` 是開源那一格那一版；每一張都有 `taipei`，是台北自己那一版（自己的物件，短鍵是 `hangzhou` 的全部加上只有台北寫了的那幾個；讀通用版是有意的那一格寫 `core/tables.mjs` 的 `SAME`，值是 `null`，查表照舊接原字）。車庫與國防部讀通用版是規則：通用版就是照美國寫的。選項的 `labelBy`／`tagBy` 同理，值是一行字（各幾個也在底下那一張產的表）：有台北版的那幾項兩格各一行，其餘只有 `hangzhou`。查表都在畫的那一刻：事件的標題與內文寫成 `(state) => …`；業界動態 `t` 是字串的那一則帶 `word`（短鍵），抽完由 `flavorText` 換；行動選單的說明梯子回傳之後由 `actions.mjs` 的 `swapLines` 換；共管兩池與季末新聞抽完由 `phaseLine`、`setbackLine` 換；輿論的標題走 `publicTitle`、世界反應的內文走 `levelBody`、沒有選項的後續那一頁的 kicker 走 `followupKicker`。鍵都要在 `COMPANY_BY_KEY` 裡 | `origin-gates.test.mjs` 的 G15 收全部（`originTables()`：從 `src/` 每一個模組的匯出往下走陣列與一般物件，有一個鍵是開局 key 或只差一個字母的、或掛在 `KNOWN` 那一份名字底下的，就是一張；`KNOWN` 裡的名字走不到就紅）：表沒有原型、每一個鍵都在 `COMPANY_BY_KEY` 裡；新的一張只要匯出、或掛在匯出的東西上就收得到，不必加進 `KNOWN`。原始碼裡照 `Object.assign(Object.create(null), {…})` 寫了、卻沒匯出也沒掛在匯出的東西上的，G15 紅。`origin-words.test.mjs` 檢查那幾張表與選項換字畫出來的字（開源版與台北版）：每一處只換讀得到自己那一版的格、台北版是自己的物件而且短鍵恰好是開源版的全部加只有台北寫了的那幾個、不帶地域字與陣營字，第二段那幾則（開源那一格不寫選舉）的結構與效果跟車庫相同；通用版的原句當場從車庫那一格畫、不另寫一份，改通用版的字它不紅 |
| 要被別的模組讀的開局資料 | 零 import 的檔，或 `core/` | 任何一檔讀的資料檔，只要經過一條 import 走回讀它的那一檔，就多一個循環，`modules.test.mjs` 紅。讀開局資料的模組裡，在循環群組裡的是 `event-pack-1.mjs`：它讀的資料檔只要經過任何一條 import 走進群組，群組就變大 |

換字的表幾張、帶換字的選項幾個（載入 `src/` 數的）：

<!-- gen:origin-words -->
| 數什麼 | 幾個 |
|---|---|
| `*_ORIGIN_WORDS` | 17 張：`actions` · `events/event-pack-1` · `events/event-pack-2` · `events/event-pack-3` · `events/event-pack-4` · `events/followups` · `events/incidents-extra` · `events/rival-covenant` · `grace` · `historics/historics-1` · `historics/historics-2` · `incidents` · `milestones` · `opinion` · `storylines/accord` · `storylines/dawn` · `storylines/secret` |
| 帶 `tagBy` 的事件選項 | 14 個 |
| 帶 `labelBy` 的事件選項 | 14 個 |
<!-- /gen:origin-words -->

一個開局動到了哪些地方：`grep -rnw <key> src test`（key 是 `hangzhou` / `garage` / `taipei` / `defense`）。

### 底層 `src/core/`（不要往上依賴）

收「**不讀 `state`、不畫一整頁**」的那些檔案，只准 import 同在 `core/` 的東西 ——
`test/contract/core-layer.test.mjs` 鎖 0 檢查。`rules.mjs` 技術上也分得出層（它只 import `core/`），
但它是給玩家看的說明頁，所以留在 `src/` 平放。

| 檔案 | 職責 |
|---|---|
| `core/util.mjs` | `C` 色碼、`clamp`/`randFloat`/`randInt`/`pick`/`chance`、一份清單裡某一欄最大的那一筆 `maxBy`、`ramp`/`aff`、亂數插座 `seedRng`/`unseedRng`/`rand`、全形寬度 `displayWidth`/`pad`/`padL`/`fit`、`labelWidth`、折行 `wrap`（中日文逐字斷行：不切開英數；收尾標點不落在行首，連著兩個也一直往前退到不是為止，`wrap-alnum.test.mjs` (c)）、折好的每一行接上縮排與顏色的 `wrapRows`（畫一頁的內文用 `bodyRows`、考據行用 `refRows`，縮排與寬度寫在這兩支裡）、`strip`、`usd`、`screenW` 與 `syncW`、`termRows`、載入時凍結的 `ARGV`/`AUTO`/`SIM_N`/`SIM_DIFF`/`SIM_SEED`。**這個檔案 import 數 = 0，請維持** |
| `core/term.mjs` | 輸出緩衝 `out`/`flush`（內部的 `paint`）、鍵盤 `select`（游標停著的那一項放不下的字由右往左滾：三個時間 `SCROLL_DELAY_MS`/`SCROLL_STEP_MS`/`SCROLL_HOLD_MS`，一幀畫什麼的純函式 `sliceCols`/`scrollPlan`/`scrollAt`，測試換時鐘用 `setScrollClock`；全遊戲唯一的計時器在這裡）、分頁 `paged`、有內文的抉擇頁 `storySelect`、畫面收集 `capBegin`/`capEnd`、`goldBox`/`crimsonBox`/`rainbowBox`、`menuLines`（第四個參數是滾動的那一幀，不帶就是沒滾的樣子）/`menuBodyH`/`menuBudget`、`SAFE`/`setSafe`、`NOPAUSE`/`setNoPause`、超連結 `link`、`bye` |
| `core/tables.mjs` | 七個查表：`AGI` 能力終點、`TL_STYLE` 時間線樣式、`STAGES` 公司地位門檻與共用那一組名字、`STAGE_NAMES`／`STAGE_NAMES_UNOPENED`／`stageName`（按開局換的地位名字，查不到回共用那一組；還沒答過開源提案時某幾階換一個名字，`stageName` 的第三個參數決定；`src/` 讀地位名字一律走 `stageName`，傳 `stageOpened(state)`）、`ACCORD_PHASES`／`accordPhase`、`moodWord`、`AUDIT_40PB`（那份 40PB 資料集來源稽核的頁數、結論、來歷三句：稽核結果頁、集體訴訟、布魯塞爾、創作者訴訟四頁讀同一份，一句自己一個內文元素，`same-page.test.mjs` S4；兩場訴訟後演的那一則，來歷那一句換成回指上一場，`repeats-triggers.test.mjs` R22）；另有兩個常數：`FICTION_LINE`（真實人物的虛構聲明，全遊戲只有這一句：整頁的畫面印成一行白字，時間線的一頁有帶 `real` 的條目時頂上、季報的業界動態在第一則帶 `real` 的那一則前面印成一行灰字）、`SAME`（開局變體表台北那一格讀通用版是有意的就寫它，值是 `null`）。讀 `state` 的只有 `stageOpened`（`state.osPicks` 有一筆以上） |
| `core/levels.mjs` | `LEVELS` L0~L10、`levelOf`、還在的對手 `aliveRivals`、你與還在的對手裡最高的能力 `worldCap` |
| `core/agg.mjs` | `AGG_MAX`、`AGG_FLOOR` 與 `pushAgg`：對手 `agg` 加減一筆，推高時上限取 `max(AGG_MAX, 現值)`，往下推下限取 `min(現值, max(AGG_FLOOR, 推完))`，已經越界的一家不拉回；`CARE_MAX`：對手 `care` 的上界，`economy.mjs` 的 `rivalEcho` 夾到它，業界安全協定第一次簽成乘上去的那一筆不超過它；`pushCare`：對手 `care` 加一筆（只收加法），推高時上限取 `max(CARE_MAX, 現值)`，Heliacal 與長明兩家的交易用（`rival-helion.mjs`、`rival-changming.mjs`） |

### 規則層

| 檔案 | 職責 |
|---|---|
| `state.mjs` | `DIFFS` 難度、`COMPANIES` 四個開局（`key` 是 `hangzhou` / `garage` / `taipei` / `defense`，寫進 `state.origin`；`tag` 是開局選單上的說明，一行的字串或兩行的陣列，開場那一頁只印第一行 `openingLine`；台北、開源那一格與國防部另有 `hint`（開局選單上名字右邊那一句；國防部那一句寫那一格還沒做完）與 `tone`（它的顏色，C 表的鍵名））與 `COMPANY_BY_KEY`、`newGame`（全部欄位唯一的定義處，開局的 `fx` 在這裡套；協定的成員 `treatyMembers` 與第一次簽成那一季的能力 `treatyCap` 也在這裡；共管進「查核附件」那一階（50）那一季的 `annexTurn`：`storylines/accord.mjs` 的 `accordStageEvent` 寫，批准程序進場頁「花了幾季」那一句讀，只給字讀）、`newRivals`（四家各有 `key`：`helion` / `changming` / `aurelian` / `covenant`，程式判斷是哪一家只看它；是四個開局共用的初值，台北局美國兩家 Heliacal、Signatory 的開局能力與對齊由台北那一格的 `fx` 再乘 `TAIPEI_US_HEAD`（1.7））。它只 import `storylines/dawn.mjs` |
| `derive.mjs` | **所有衍生數值**：`gainDecay`/`GAIN_DECAY_KNEE`、對齊效率 `alignEff`／`alignDecay`／`cutAlignEff`／`ALIGN_EFF_FLOOR`／`ALIGN_EFF_LABEL`（長明的交易扣它；會遞減的對齊加法一律乘 `alignDecay`）、`GROWTH_PACE`/`trainBoost`/`tempoAt`（`tempoAt` 跨進 L2 那一段是斜坡：能力 16 → 26 從 1.36 一路降到 0.57，不在一個能力點上掉一截；`wage-legal.test.mjs` WL1 檢查）、`eraInflation`/`spendInflation`/`revenueInflation`/`smallSpendInflation`/`giftInflation`/`wageInflation`、`price`/`pay`/`wage`/`repriceRun`/`repriceTxt`（`repriceRun` 跑完 fx，那一筆手寫的結算句記了揭露前減的安全債就接 `debtQuiet` 那一句：陣列另起一行、字串接在最後）、`valuation`、`readiness`/`credibility`（事故分三種扣：公開過的一件 1.5、能力里程碑帶來的 `msIncidents` 一件 3、其餘沒公開的一件 4；`openReports` 不收里程碑那幾件；印給玩家看的那一行是 `actions.mjs` 的 `credibilityLines`）/`riskOf`/`recomputeRisk`（`riskOf` 現算這一刻的風險、不寫 state，紅隊演練判第 41 頁那一個發現、事件頁狀態條的風險字（`dashboard.mjs` 的 `statusStrip`）與風險揭露頁那一行的風險（`safety.mjs` 的 `riskRevealPage`）讀它；`recomputeRisk` 把它寫進 `state.risk`）、`riskShown`/`settleDebt`、`trainCost`、`trainPrice`（台北那一格的訓練折扣分兩段收：第 0～1 級七折、第 2 級 0.85（折扣收一半）、第 3 級起原價；訓練的價、儀表板與第 41 條轉了而通報是真的那一頁讀它，`trainCost` 照舊是有沒有錢的尺）、`taipeiEarly`（台北那一格第 0～1 級：訓練七折與訓練、募資讀台北那兩層說明是同一個判斷）、`taipeiPhaseOf`（台北接受到第幾期，別的開局 0）、`acct`、`leader`、`loopClosed`（自己的模型在 L7 以上、起飛已經開始；儀表板「迴圈閉合了」與季度小結那一句讀它）、`sum`/`staffCap`/`staffAlign`/`strainParts`/`strainOf`（名冊的加總與離職壓力，顧問照算；`strainParts` 是爭議決策、掩蓋、heat、就緒度、風險五項，就緒度那一項 L1 起才算（`readinessShown` 為假時是 0），`strainOf` 是它們照這個順序的和）、`researchers`/`advisors`（名冊分成研究員與顧問，畫面讀）、儀表板「Dean 說」的語錄 `DEAN_QUOTES`／`pickDeanQuip`（他公開說過的話，一句一筆帶出處；那一行放不下整句加出處的那一季不印）、`say`、`debtDropText`（結算句的安全債那一段：扣之前減扣之後，不到 1 回傳空字串，1 以上取一位小數；傳了 `state` 而風險揭露頁還沒演過（`debtShown`）也回傳空字串，減了 1 以上就記一筆給 `repriceRun`；手寫的結算句、`effect()` 的帳、公約的 `landedLine` 都接它）、揭露頁演過之前那一句 `DEBT_QUIET`／`debtQuiet`（減了 1 以上的那一筆接在結算句後面，不帶數、不寫「安全債」；兩句照印過幾次輪著印、不抽亂數；`effect()` 的帳、對齊研究、紅隊演練與 `repriceRun` 接它；自己畫頁、不經 `repriceRun` 的四處手寫結算句（`economy.mjs` 的 `graceSave`、`storylines/accord.mjs` 的 `stopSelf`、`storylines/opensource.mjs` 開源提案的全部開源與分級開放）走 `debtQuietTail`，接法同 `repriceRun`）、儀表板「安全債」三個字的顏色 `debtTint`（門檻是結局判定的 30／50／70：綠、黃、橙、紅）、`accordPart`（效果行裡共管那一段：曙光計畫揭露之前整段不印、進度照加；揭露前加得到共管的四個來源 —— Bengio、Yoon、全球算力普查、隱藏事件那一通電話 —— 接它）、欄位上下界的正本 `BOUNDS`（`events.mjs` 的 `FIELDS`、`clampAll`、`economy.mjs` 那一次監管的夾與 `accord.mjs` 公約履約的夾都讀它，`dash-bounds.test.mjs` B4）、`clampAll` |
| `memory.mjs` | 選擇的記憶層：`remember`/`rememberAction`/`marksOf`/`chose`/`markCount`/`actCount`/`echo`、玩家做過的事 `DID`／`did`（一件事一個鍵、一行讀 state；查不到的鍵丟錯；寫「你做過什麼」的句子讀它）、`agoOf`／`agoIn`（回聲裡的時間詞照那一次選擇實際離現在多久印）、`leaning`、`rtDone`（紅隊演練做過幾次以上，寫到你們紅隊的字照它換句）、說明梯子的工廠 `says`/`saysOn`（`MARK_FLOOR`；`says` 的側寫可以帶第四格條件，次數到了而且條件成立才算；側寫的字可以是收 `(state, 次數)` 的函式）、`weighOutcome`、魯莽旗標 `RECKLESS_FROM`／`recomputeReckless`、`memoryScreen` |
| `events.mjs` | `choiceEvent`、`minorEvent`／`chainEvent`／`forcedChains`、`inPool`（小事件與連鎖起始頁進池的條件：沒演過、`when` 成立、能力 < `until`）、`weighted`（含 `afterBoost`）、`optionItems`（選項名與說明照開局換字，讀那一項的 `labelBy`／`tagBy`）、`refOf`（事件的考據照開局換字，讀那一則的 `refBy`；`choiceEvent` 與 `--audit` 畫頁那一刻叫）、`optionCurve`（選項扣款走哪一條曲線，就是 `repriceRun` 的第四個參數：掛 `wage: true` 的是 `'wage'`，其餘 `true`）、`later`／`runPending`（自動結算的後續也可以帶 `wage: true`：扣款走 `'wage'`，其餘 `true`）、決定型抉擇 `decideEvent`（抉擇頁、選單、結果頁是 `decideStory`／`decideItems`／`decideApply`，`--audit` 也走這三支）、宣告式效果 `FIELDS` / `effect()`、手寫 fx 的結算句 `measuredLedger`（跟 `effect()` 同一套帳：夾過上下界的實際差，到頂、到底印 `LEDGER_ZERO`） |
| `actions.mjs` | `ACTIONS` 玩家行動（`registry.mjs` 再併進出口管制與共管兩項）、`ACT_TAG_ROWS`、`visibleActions`／`shapeOf`、訓練那一支記下訓練之前的能力 `state.lastGenCap`（上一代照實記：`state.mjs` 的 `lastGenOf` 讀、夾到現在的能力，開源提案與 Antecessor 的交易讀它）、情報與業界安全協定的算式（每一家願意簽的機率照 care：`signOdds`，0.4 + 0.3 × care 夾在 0.4～0.9，帶敵意的 0.35、關係第三級必簽；協定簽成記下簽的家 `state.treatyMembers` 與那一季的能力 `state.treatyCap`；續簽分續簽與新加入兩段印（續簽那一行列這一次之前的全部成員，沒再簽的接 `TREATY_SKIP`）、破局先從成員挑退出的家）、失敗句梯子 `TREATY_BREAKS`、公開呼籲的子選單（`appealPage` 組那一份選單，作證與白皮書的結算句 `testifyLine`／`paperLine`，三支 `--audit` 也用；第一次作證那一季，作證結算句前面多印憲章頁後來引的那一行，台北與開源那一格讀 `testifyQuote`）、`ACTION_ORIGIN_WORDS`（遊說與公開呼籲那幾句的開局版；說明梯子那兩行回傳之後由不匯出的 `swapLines` 換）、招募研究員的說明 `hireLadders`（台北證明之前讀 `HIRE_TAIPEI`）、推出產品的說明 `deployLadders`（`state.acts.deploy` 是 0 的局每一級讀沒推過那一層 `DEPLOY_NEVER`，按過一次起讀能力梯子）、擴建算力叢集台北那四條 `COMPUTE_TP`（`taipeiLadderOf` 照兩期挑）、訓練與募資台北第 0～1 級那兩層（`taipeiEarlyLadders`）、招募的短說明台北證明之前那一句（`hint` 可以是讀狀態的函式，`actionHint` 收）；訓練、對齊研究、紅隊演練、推出產品四項的說明裡安全債那一段，與取得對手技術情報結算句裡安全債的數，風險揭露頁演過（`debtShown`）才印（`debt-before-reveal.test.mjs#DR3`、`#DR4`） |
| `economy.mjs` | `tickEconomy`/`tickRivals`/`rivalEcho`、一家對手這一刻的風險 `rivalRiskOf`（`tickRivals` 每季記進那一家的 `risk`；`endings.mjs` 的 `checkEnd` 判它到終點是哪一個結局時現算）、對手出事故那一池 `RIVAL_INCIDENTS`（同一季已經推過的那一句不挑，`news-once.test.mjs#O6`）、Dean 在的時候的人才虹吸（不匯出的 `runSiphon`，`tickEconomy` 叫；抽人的池排除玩家婉拒過主動來信的那幾位 `state.declined`，`declined-staff.test.mjs` DS2）、董事會掉得多的那一季印原因（`boardLine`，`settleBoard` 加完叫：從選單那一刻算掉 `BOARD_SAY_DROP` 點以上，照掉得最多的那種原因印 `BOARD_WHY` 那一格，兩版照 `state.boardSaid` 輪、不抽亂數）、對手動態 `rivalNews`（一層念完一輪才重來）／`GONE_NEWS`／`osReplyNews`、開源那一格三拍與社群回饋的新聞版 `osBeatNews`、`rollPlayerIncident`、陸續交貨那一句 `BUILD_NEWS`、台北第二期之後錢為負那一句 `TAIPEI_BROKE_WARN` |
| `rivals.mjs` | **四家對手的關係軌**：分數 `relScore`（純函式；`MED`/`PT`/`CAPN` 把側寫換成點數、`THRESH` 門檻、`VAL_AT`/`VAL_PTS` 估值階、`HOSTILE_PTS` 帶 hostile 的扣分（全面揭露與第 41 條轉了鑰匙寫）；Signatory 另讀對齊研究按過的次數，長明讀這一刻的領先 `events/rival-changming.mjs` 的 `cmLeadNow`、現算不記）、等級 `relLevel`、查看資訊選單「對手」那一項接的 `alliedTag`、驅動器 `rivalEvent`（遊戲裡唯一寫 `state.rel` 的地方，自己不抽亂數；拜訪上限 `VISIT_MAX`；每演一格把 `state.relPlays` 那一家加一，結算頁演過幾格那一項讀它，`playsWith`）；**查看資訊的「對手」頁** `rivalPages`／`rivalScreen`（只讀不寫、不抽亂數，標題底下一行圖例，每家一塊：等級、能力、簽約中的聯合監測、好感對下一級門檻（長明的標籤是 `CM_LABEL`，Signatory 底下多一行 `SIG_NOTE`，長明在對齊效率扣過之後多一行（`cmEffRows`、`CM_EFF_NOTE`））、motto 兩行、`agg`／`care` 各翻成一句（`aggCareLine`：`agg` 先除掉這一局難度的係數再分檔，四個難度同一家印同一句；`care` 照原值，長明在最高那一檔、落差 5 以上印 `CM_DEEP_LINE`）；分頁照最高那一塊算） |
| `endings.mjs` | `ENDINGS` 結局的文本（`registry.mjs` 再併進 `UNITED` 與 `AUTHORITARIAN`；`UNEASY` 與 `DOOM_SELF` 帶 `noRt`：一次紅隊演練都沒做過的局，本文寫到紅隊報告的那一段換掉，`showEnding` 讀；二級文明在 2045 年沒有任何一方抵達 AGI 的局，`showEnding` 讀 `waitBody`）、`checkEnd` 判定、`showEnding`、`advance` |
| `aftermath.mjs` | 結局頁之後的**結算頁**：`ENDING_TIER` 把每一個結局分成獨特／一般／沒抵達／不出頁四層；`aftermathLines`（只讀不寫、不抽亂數）與 `aftermathScreen`（跟結局頁同一種 `paged`）。每一家一個帶名字的標頭（那一家的名字畫成一條標題線，家與家之間就是下一家的這一條）；走到第三級的每一家各一段、各接「你們之間」的帳（標題是一行灰字，錢的正數帶 +），照走到第三級的先後（`relAt[key][3].turn`）排，停在第二級的每一家一段短段；段落是 `events/rival-events.mjs` 的 `RIVAL_AFTERMATH` |
| `opinion.mjs` | 公眾輿論 `publicTick` 與 `PUBLIC_EVENTS`（`t` 是字串，畫的標題走 `publicTitle`）、`OPINION_ORIGIN_WORDS`（輿論三則與 L1 世界反應那一句的開局版；第 1 則那一句只有台北）、公司地位 `statureOf`／`STAGE_EVENTS`（效果四個開局共用）／`STAGE_BODY`（按開局換的升階頁內文）／`STAGE_SEASON`／`stageBody`（升階頁裡讀季的那幾句照 state.q 換）／`stagePage`（升階那一頁的 kicker、標題、內文，`--audit` 與 `--preview` 也用）／`checkStage`、跨級的反應 `LEVEL_REACTIONS`／`levelBody`（那一頁的內文：等級名接反應那幾句，不重印等級表那一句；照開局換字；第 9 級盼的那一版，公開反對過那一次地球工程的局換 `L9_OPPOSED`；`--audit` 也用）／`checkLevelUp` |
| `dashboard.mjs` | `header`（優先序裁切，每一行是一支不匯出的 `⋯Row`（`rivalRows` 也是）；落差讀夾過的對齊算的 `gapPrinted`、能力讀 `capPrinted`，狀態條同；風險揭露頁演過（`debtShown`）之後風險那一行接「安全債」三個字，只印字、照 `debtTint` 上色、不印數）、`REV_LABEL`（第二行營收那一欄的名字「近四季平均營收」；印的數是 `revQ` 本身，即最近四季的平均、一季的量，`REV_TIMES` 1）、`statusStrip`（風險那一個字讀 `derive.mjs` 的 `riskOf`，畫的那一刻現算）、團隊道德壓力的分檔 `strainTier`（1.6、3 兩個切點分三檔：團隊那一行第 1 檔起印警告、第 2 檔印名冊頁最高那一檔的字；`roster.mjs` 的名冊頁評語與 `checkDefection` 讀同一支。放在這一檔是因為 `roster.mjs` 本來就 import 它，反過來會多一個循環群組；`defection.test.mjs` DF7）、`rivalGauge`／`dawnGauge`（儀表板與對手頁共用的能力條；`rivalGauge` 收 `state`，對手那幾行跟你自己那一格同一套閘：對齊等 `alignShown`、落差等 `riskShown`，擠成一行的清單落差上畫面之前名字不上色）、`dawnCell`（曙光計畫在聯合監測裡的那一格：`dawnGauge` 的第二個參數，有字就換掉「不受國際監管拘束」）、`monitorCell`（簽約中活著的對手那一格聯合監測：印風險等級的字、字帶等級的顏色，不印數字；儀表板的完整對手清單與對手頁共用） |
| `incidents.mjs` | `INCIDENTS` 三級事故（`registry.mjs` 再併進 `events/incidents-extra.mjs` 的三級）、`fireIncident`／`respondToIncident`（每問一次「你要怎麼處理？」`state.disclosureOffers` 加一，只給字讀：結局頁 Boateng 沒走到的那一行報有得選幾次、公開過幾份）、`rollLeak` 與它那一頁 `leakPage`（`--audit` 也用）、`INCIDENT_ORIGIN_WORDS`（外洩那一頁的開局版） |
| `milestones.mjs` | `MILESTONES` 能力里程碑，一份完整的清單（`test/contract/milestone-list.test.mjs`）；`milestonePage`（這一次畫的標題與內文：again 與開局換字，swarm 那一格內文的 `{N}` 換成懸了幾年（遊戲年減 1934 的中文數字），推出產品沒按過的局再照 `NEVER_DEPLOYED` 換句，`--audit` 也用）、`MILESTONE_ORIGIN_WORDS`、`MILESTONE_GAP_FLOOR`（`checkMilestones` 判好壞的落差地板，用到它的只有開頭三格；`test/contract/milestone-floor.test.mjs`）；`checkMilestones` 量 fx 前後的事故差，壞的那一版自帶的事故記進 `state.msIncidents`（公信力照里程碑的權重扣、不算沒公開，`openReports` 不動；`test/contract/milestone-floor.test.mjs` F4，權重由 `credibility-text.test.mjs` 檢查）；好的那一版演過記 `state.seen['<key>:good']`（只給字讀：金框 `ignition` 讀 `mars` 那一格換版） |
| `screens.mjs` | `eventLines`／`eventScreen`（`real: true` 的頁在考據行上面印白字聲明）、`fictionRow`（聲明那一行，預設白字：名冊頁、離職頁、結局頁與 `choiceEvent` 也印它）、`reportScreen`（業界動態裡有帶 `real` 的新聞 —— `economy.mjs` 推的 String 物件 —— 第一則帶 `real` 的那一則前面印一行灰字聲明；起飛前那一句（`economy.mjs` 的 `markLevelAndWarn` 推、`state.takeoffWarnAt` 記它是第幾則）印之前把就緒度換成印出來那一刻的，跟同一頁狀態條的「就緒」同一個數）、`bodyOf`、`newsRows`、`logRows`、人物到來的抉擇頁 `askPage`（照 `jointHaltEvent` 的版面：狀態列接內文，放不下先翻內文，選單上方只留 kicker 與框；放不放得下把說明文字的行數算進去）與它的選項 `askItems`（說明文字照 `screenW - 8` 折成多行、整句印出來，最後補一個空字串讓 `menuLines` 的粗體落在空行上；`--audit` 與 `--preview` 畫人物抉擇頁的選單也走它） |
| `refs.mjs` | 考據畫面：`REFS` 文獻、`SHELVES` 三個大類、`refsScreen`；現實的事一題一句正本 `FACTS` 與讀它的 `fact`（考據行與本文寫同一件事都接這一句）。主題選單兩層：第一層是這個領域的人、起點、三個大類、返回；第二層是一個大類底下的分類與返回；返回與 q／Esc 都退一層。條目頁照 `at` 的年份由舊到新畫，排的是複本，`REFS` 的順序不動 |
| `rules.mjs` · `timeline.mjs` | 說明畫面（`RULE_SECTIONS` 一段一列：基底段（`when` 是 `null` 的）局中一定印（`price` 那一段寫價錢跟著你自己的能力漲，局中一定印、標題畫面不印），其餘照 `when` 讀 state 成立才印；一段的 `text` 是一行的字串或兩行的陣列；標題畫面印基底段（`onTitle` 是 `false` 的不印）、多一行 `RULE_TITLE_HINT`；`rulesSections` 判哪幾段；四個開局同一份；建議的終端大小 `TERM_SIZE`）、成就時間線（`tl` 是全遊戲記事的唯一入口） |
| `roster.mjs` · `safety.mjs` · `grace.mjs` · `missed.mjs` | 科學家與招募（`ROSTER`，`registry.mjs` 再併進同一檔的 `ROSTER_EXTRA`；候選人說的那一句（招募選單、主動來信、加入時那一行）走 `lineOf`：Halvorsen 還在名冊上（`state.staff` 有她）的局，帶 `halvorsenLine` 的那一位讀那一句，其餘讀 `line`；招募選單與名冊頁研究員效果裡的安全債那一段，風險揭露頁演過（`debtShown`）才列（`debt-before-reveal.test.mjs#DR2`）；名冊頁只列研究員、另列顧問一段（不印道德星等；結束合作的顧問也在這一段、一位一行，「已離職」只列研究員），離職頁的顧問寫結束合作、不寫去向，研究員走的那一頁引的辭職台詞照 `strainParts` 最大的那一項讀（`resignLine`；loyal 那一位掩蓋兩次走的讀掩蓋那一句），時間線一位一筆，字在 `ADVISOR_WORDS`；離職的骰子看這一季兩個時點的團隊道德壓力，行動選單那一刻的（`state.strainMenu`，`loop.mjs` 記）與季尾擲的那一刻的（`strainOf`，這一季的行動之後）都在警告那幾檔（`dashboard.mjs` 的 `strainTier` 第 1 檔起）才擲，機率讀季尾的：選單上沒有警告、這一季做完事才升上來的下一季才擲，選單上看到警告、這一季把壓力降回第 0 檔的那一季不擲（`defection.test.mjs` DF5、DF6）；`state.strainMenu` 是 `null`（還沒到過選單）只看季尾的；loyal 那一條線不看它；名冊頁「團隊道德壓力」那一行的評語照 `strainTier` 分檔（`defection.test.mjs` DF7）；主動來信（`recruitOffer`）婉拒的那一位記進 `state.declined`（只記 id），招募選單與之後的來信照舊列得到他（`declined-staff.test.mjs` DS1、DS2）；新人保護期：招募、主動來信與 Dean 在的時候找上門（`economy.mjs` 的 `runSiphon`）推進名冊那一筆記 `hiredAt`，招進來的那一季與後三季不擲離職（`PROTECT_Q`，沒有 `hiredAt` 的照擲）；研究員的去向：道德敏感度 3 以上或帶 `align` 的去 care 最高的那一家，其餘去 cap 最高的；台北那一格證明之前（`taipeiPreProof`）名單只有 `TAIPEI_ROSTER` 三位）、安全研究鏈（第 6 階自我報告那一頁的最後兩行讀 `state.warned`：演過近災的局回到白板上那一句，沒演過的局讀另一支；只讀不寫）＋三頁一次性的解說、善意回報（`GRACE_CHAIN` 三頁，`--audit` 也畫；`GRACE_ORIGIN_WORDS` 是那幾頁的開局版）、結局的「你沒有走到的那些」（念到真實人物時兩位之後印一行白字聲明） |

規則層那幾池各幾則（載入 `src/` 數的；「—」是 `registry.mjs` 不併的池）：

<!-- gen:rule-pools -->
| 池 | 在哪 | 這一檔裡 | `registry.mjs` 併完之後 |
|---|---|---:|---:|
| `ACTIONS` | `actions.mjs` | 11 | 13 |
| `ENDINGS` | `endings.mjs` | 10 | 12 |
| `INCIDENTS` 三級 | `incidents.mjs` | 4 / 5 / 5 | 10 / 11 / 11 |
| `MILESTONES` | `milestones.mjs` | 20 | — |
| `PUBLIC_EVENTS` | `opinion.mjs` | 9 | — |
| `STAGE_EVENTS` | `opinion.mjs` | 7 | — |
| `ROSTER` | `roster.mjs` | 10 | 18 |
| `ROSTER_EXTRA` | `roster.mjs` | 8 | 併進 `ROSTER` |
<!-- /gen:rule-pools -->

### 內容層：四個資料夾

內容模組放在資料夾裡，因為**資料夾本身就是路標** —— 打開 `events/event-pack-1.mjs`，
檔案樹上直接看得到還有第二包第三包，而檔案裡沒有一個字寫到這件事。
`test/contract/content-folders.test.mjs` 檢查這張分配表。

| 資料夾 | 檔案 | 內容 |
|---|---|---|
| `events/` | `event-pack-1.mjs` | `MINOR` 小事件、`CHAINS` 連鎖、`FLAVOR` 氛圍新聞（讀開局的那幾則照一格一組接在最後）＋ `flavorNews()`、`flavorText()`（一則畫出來的字：帶 `word` 的照開局換字，`t` 是函式的照 state 叫 —— 開源那一格第七對讀紅隊做過沒有、颱風那一則讀季）、`PACK1_ORIGIN_WORDS` |
| | `event-pack-2.mjs` | `MINOR_EXTRA2`、`PACK2_ORIGIN_WORDS` |
| | `event-pack-3.mjs` | `MINOR_EXTRA3`、`PACK3_ORIGIN_WORDS`、`PACK3_SEASON`（杭州與台北兩格自動電話那一則的四季版） |
| | `event-pack-4.mjs` | `MINOR_EXTRA4`，新的小事件進這一包；`PACK4_ORIGIN_WORDS` |
| | `followups.mjs` | `CHAIN_FOLLOWUPS`、`FOLLOWUP_ORIGIN_WORDS`、`followupKicker`（沒有選項的後續與決定型的後續那一頁的 kicker，`events.mjs` 的 `runPending`、`decideEvent` 與 `--audit` 讀） |
| | `incidents-extra.mjs` | `INCIDENTS_EXTRA`（三級）、`INCIDENT_EXTRA_ORIGIN_WORDS` |
| | `rival-events.mjs` | **只組裝，不放字**：把下面四家的檔接成 `RIVAL_EVENTS` 十二格升級（四家 × 三級）、`RIVAL_VISITS` 八格拜訪（四家 × 兩次）、`RIVAL_FOLLOWUPS`（現在是空表）、`RIVAL_NEWS` 對手動態四層、`RIVAL_GONE3` 第三級解散句、`RIVAL_OS_REPLY` 完整開源那一季的回應、`RIVAL_AFTERMATH` 結算頁段落、`RIVAL_WORDS` 對手頁按家客製的 agg／care 句子（現在只有 Antecessor 帶）。只有 `RIVAL_FOLLOWUPS` 經過 `registry.mjs`，其餘由 `rivals.mjs`、`economy.mjs`、`aftermath.mjs` 直接讀 |
| | `rival-helion.mjs` | Heliacal 的字：升級格與拜訪格選項的交易（檔裡的 `deal`）與說明（`hint`、第三級第一項的結盟字；fx 動到信任、對齊、安全債、人才、資金而 `hint` 不提的那幾欄，寫進那一項的 `silent`）、`HELION_EVENTS` 三格升級、`HELION_VISITS` 兩格拜訪、`HELION_FOLLOWUPS`、`HELION_NEWS` 四層、`HELION_GONE3`、`HELION_AFTERMATH`（第三級四段、第二級三段；一段可以是讀 state 的函式，照局面分支，`aftermath.mjs` 照那一局解） |
| | `rival-aurelian.mjs` | 同形，`AURELIAN_` 開頭；`deal` 動的是它的能力（往你的上一代靠）與 `state.osOpen`；另有 `AURELIAN_OS_REPLY` 三句與 `AURELIAN_WORDS` |
| | `rival-covenant.mjs` | 同形，`COVENANT_` 開頭；`deal` 動它的 `agg`，第三級答應那一項另外送安全研究鏈的下一頁（記 `state.safetyGift`）；另有 `COVENANT_ORIGIN_WORDS`（第二次拜訪那兩句的開局版） |
| | `rival-changming.mjs` | 同形，`CHANGMING_` 開頭，沒有 `GONE3`（長明不解散）；`deal` 另帶魯莽版（`state.reckless`）那一組與扣的對齊效率（`CM_CUT`）；另有第三級閘門的 `CM_L3_LEAD`，`rivals.mjs` 的 `THRESH` 讀它 |
| `historics/` | `historics-1.mjs` | `HISTORICS` 歷史級金框（帶 `decide` 的是全球算力普查與疫情第三十天那封信，後者第二項的 fx 是 `vaccineReply`（安全債那一筆在兩項共有的第一行；回報頁列的那一件善行只記在這一項，善意的次數兩項都加），五季後的連鎖 `hist_biosec` 讀 `state.decided.thirtyDays`）＋ `HIST_FOLLOWUPS`、`checkHistorics`、兩個抉擇型金框 `opaquePlanEvent`／`dawnContactEvent`、`genevaRt`（日內瓦兩頁讀紅隊的兩句：做過紅隊演練印原句，一次都沒做過印另一句）、`HISTORIC_ORIGIN_WORDS`（普查那一頁第一項的說明與結果頁那三句，開源那一格與台北的版本；兩格另有 `ignition` 內文那一句與時間線那一筆的第二句，`checkHistorics` 照「id＋Tl」讀） |
| | `historics-2.mjs` | `HISTORICS_EXTRA` ＋ `HIST2_FOLLOWUPS`、`HISTORIC_EXTRA_ORIGIN_WORDS`（quietHours 那兩句的開局版） |
| `legends/` | `legends-extra.mjs` | `LEGENDS_EXTRA` |
| | `real-people.mjs` | `REAL_LEGENDS`、`REF_PEOPLE`、`DEAN_FOLLOWUPS`（Ghemawat；`arrive` 演他的抉擇頁，`runPending` 先叫它）。`REAL_LEGENDS` 的每一位與 Ghemawat 都以顧問的形式出現：到來那一頁是合作／婉拒，每一格都標 `real: true`，名冊那一筆帶 `advisor: true`、沒有 `cap`（能力是到來那一次給的，數值照算、畫面不算研究員），`REAL_LEGENDS` 的時間線那一句是 `advisorTl`，顧問安排那一句是抉擇頁合作那一項的說明文字（`take.tag`），結果頁不印。`test/contract/real-people.test.mjs`、`advisors.test.mjs` 與 `people-cap.test.mjs` 檢查 |
| | `legends.mjs` | `LEGENDS`（另有隱藏的瑞德在 `storylines/reid.mjs`，所以 `check-legends` 比併完的 `LEGENDS` 多報一位）、`aheadPage`（那一版帶 ahead 的傳奇，證明那一季領先一截的局換那三句）、`swapPage`（那一位帶 `swap` 而 `swap.when(state)` 成立的局，抉擇頁內文裡等於 `swap.from` 的那一句換成 `swap.to`；現在只有 Dean，Halvorsen 還在名冊上的局）、`grantLegend`（開局的另一版 `alt` 可以帶自己的 `ref`（抉擇頁、婉拒頁、結果頁的考據行）與 `fx`（收下跑它的），沒帶讀原本的；`fx` 的施加要跟原本那一份一樣 —— 同樣的欄位、數與亂數順序，只換回傳的字，`legend-alt.test.mjs`）、`checkOtherLegends`；人物到來的抉擇：`personItems`（兩個選項）、`personAsk`（記 `state.legendMet`、演 `askPage`）、`passPage`（婉拒那一頁）、`personPass`（婉拒：時間線一筆、演婉拒頁）—— 傳奇、瑞德與 Sanjay 都走這四支，`--audit` 走 `personItems` 與 `passPage` |

各池幾則（載入 `src/` 數的；「—」是 `registry.mjs` 不併的池）：

<!-- gen:content-pools -->
| 池 | 在哪 | 這一檔裡 | `registry.mjs` 併完之後 |
|---|---|---:|---:|
| `MINOR` | `events/event-pack-1.mjs` | 41 | 119 |
| `MINOR_EXTRA2` | `events/event-pack-2.mjs` | 38 | 併進 `MINOR` |
| `MINOR_EXTRA3` | `events/event-pack-3.mjs` | 30 | 併進 `MINOR` |
| `MINOR_EXTRA4` | `events/event-pack-4.mjs` | 10 | 併進 `MINOR` |
| `MINOR` 的選項（`opts`） | `events/event-pack-1.mjs` | 123 | 357 |
| `CHAINS` | `events/event-pack-1.mjs` | 10 | 17 |
| `CHAIN_FOLLOWUPS` | `events/followups.mjs` | 34 | 52 |
| `INCIDENTS_EXTRA` 三級 | `events/incidents-extra.mjs` | 6 / 6 / 6 | 併進 `INCIDENTS` |
| `FLAVOR` | `events/event-pack-1.mjs` | 127 | — |
| `FLAVOR` 只在一格抽得到的（接在最後） | `events/event-pack-1.mjs` | 台北那一格 18 · 開源那一格 24 | — |
| `HISTORICS` | `historics/historics-1.mjs` | 7 | 19 |
| `HISTORICS_EXTRA` | `historics/historics-2.mjs` | 12 | 併進 `HISTORICS` |
| `LEGENDS` | `legends/legends.mjs` | 3 | 13 |
| `LEGENDS_EXTRA` | `legends/legends-extra.mjs` | 6 | 併進 `LEGENDS` |
| `REAL_LEGENDS` | `legends/real-people.mjs` | 4 | 併進 `LEGENDS` |
<!-- /gen:content-pools -->

四包小事件的差別只有取材年代，資料形狀完全一樣 —— 前三包都偏大（多大在『已知的粗糙處』），新的進 `events/event-pack-4.mjs`。

### 故事線 `src/storylines/`（各自一個機制）

| 檔案 | 機制 | | 檔案 | 機制 |
|---|---|---|---|---|
| `accord.mjs` | 全球共管公約（最大的系統）。旁白只述說，台詞照角色。推動共管停滯、跟曙光計畫差距太大那一句照誰領先分兩句（你領先讀 `STALL_LEAD`，到了批准程序那一階改印那一階 fail 池照季數輪的一句；落後照原句，抽的亂數一樣多），下面一行讀 `STALL_WHY`：成功率四項（公信力、跟曙光計畫的接近程度、全球監管、公司地位）各自除以上限最小的那一格，`stallWhy` 照算式挑、不抽亂數，一格有兩版的由 `stallLine` 照 `state.stallSaid` 輪；`ENDING_UNITED.waitBody` 是 2045 年沒有任何一方抵達 AGI 那一版本文（`endings.mjs` 的 `showEnding` 選）。談判事件（`talkEvent`）、階段事件（`accordStageEvent`）、動能與倒退（`accordTick`）在曙光揭露之前不演：不改 state、不推新聞、不抽亂數，進度由別的來源照加（`test/contract/accord-reveal.test.mjs` J1）。談判事件 `TALK_EVENTS`（國防豁免那一則 `talkDefense` 帶 `must`：進度到 60 那一季必演，頂回去寫 `state.dawnWatch`；`talkEvent` 交給 `choiceEvent` 的是 `talkPage`：守住桌子那一支掛 `hold`、同一則的捷徑掛 `push`，進度到 96 這兩種的進度記號換成 `HOLD_HINT.stuck`）與簽後事件 `PACT_EVENTS`；第 41 條：`jointHaltEvent`（被通報的是四家之一，或在聯合監測裡的曙光計畫 —— `pactTick` 裡的 `watchDawn` 排的；演練查出的值班席那幾句在 `SEAT_TEXT`；轉了而通報是真的那一頁，訓練報廢的金額讀 `trainPrice`，`{cost}` 由 `haltPressPage` 換）、對方送給你的那一份 `selfHaltEvent`（抉擇頁 `selfAskPage`、三種結果頁 `selfResultPage`）；簽約之後 `pushRival` 每季一成推回一家的激進度、推那一家一句季末新聞（`PUSH_NEWS`，每家兩句照被推次數輪流）；`ACCORD_ORIGIN_WORDS` 與 `phaseLine`（批准程序那兩池、後渠道接觸談砸那一池抽到之後照開局換字）、`accordStageBody`（階段事件這一次畫的內文，照開局換字）、`ACCORD_SETBACK`／`setbackLine`（共管倒退的季末新聞，抽到之後照開局換字） | | `patron.mjs` | 磐石集團 |
| `fate.mjs` | 命運的饋贈 | | `takeoff.mjs` | 遞迴自我改進的斜坡（`ACTION_EXPORT` 放在這裡；出口管制在開源那一格與台北是灰項） |
| `secret.mjs` | 隱藏事件的池子 `SECRETS`、`SECRET_ORIGIN_WORDS`（那一份早期文件開源那一格與台北那一格的版本） | | `dawn.mjs` | 曙光計畫；旁白只述說，台詞照角色；公開呼籲頁的紅字（`actions.mjs` 的 `appealWarn`）揭露前不寫名字、不寫家數，揭露了、還沒簽約才寫名字；`DAWN_ORIGIN_WORDS`；`ENDING_AUTHORITARIAN` 的 `heldBody`（第 41 條送了曙光計畫的通報、你沒授權而它是真的那條路，結局頁印這一版本文；`endings.mjs` 的 `showEnding` 讀 `dawn.pendingDoom` 選它）；共管只差公信力的第一季那一頁（`credDoorsPage`，季末 `loop.mjs` 叫 `credDoorsEvent`） |
| `oracle.mjs` | Χρησμός；`ORACLE_ORIGIN_PARA`（發表會三頁命名之前那一段，按開局，開源那一格與台北） | | `reid.mjs` | 艾芙琳·瑞德 |
| `opensource.mjs` | 開源提案（寫 `state.osOpen` 與 `osPicks`；事實行與完整開源的說明分不領先、小幅領先、領先很大三支；開源那一格完整開源以外三項灰（`OS_BARRED`），上一代領先超過 `OS_GATED_OPEN` 的門檻時學術機構那一項不灰、說明換成 `OS_GATED_TAG` 那一句；第一次答完時地位名字翻過來就寫進那一季的結算句）、開源那一格的三拍（`OS_BEATS`／`osBeatEvent`，季度結算頁之前演）與社群回饋（`COMMUNITY`／`communityPage`／`communityEvent`：第一次開源提案之後、民意到門檻的季，三拍之後演）、抽隱藏事件的 `secretEvent` | | `cancer.mjs` | 兒童癌症 |
| `stargate.mjs` | 星際之門（`SG_ROUTE`：`'none'` 兩期都不觸發、`'own'` 走自己的兩期；兩期的門檻常數） | | `taipei.mjs` | 台北自己的兩期（`taipeiLine`、組頁 `taipeiAskPage`／`taipeiGoldPage`／`taipeiDeclinePage`；寫 `state.taipeiPhase`／`taipeiDeclined`／`taipeiLean`／`taipeiAhead`） |

### 組裝與進入點

| 檔案 | 職責 |
|---|---|
| `registry.mjs` | **唯一的組裝點**，見『registry.mjs：唯一的組裝點』 |
| `loop.mjs` | `gameLoop`：每一季的完整順序（行動選單之前記 `state.boardAtMenu`，董事會這一季掉多少從那一刻算，模擬不讀；同一處記 `state.strainMenu`（那一刻的 `strainOf`），`roster.mjs` 的 `checkDefection` 季尾要它與那時的 `strainOf` 都有警告才擲，模擬也讀；行動結算之後 `recomputeReckless`，季末那一串檢查裡跑 `rivalEvent`）。`autoChoice` 是自動玩家那棵決策樹。它 import 的模組很多，這是刻意的 —— 它就是編排者 |
| `intro.mjs` | 標題畫面、難度與開局選擇（兩份選單的項目是 `difficultyItems` 與 `originItems`，`--audit` 的開局選單也讀 `originItems`）、開場那一頁、`main`（結局頁之後叫結算頁） |
| `sim.mjs` | `playSeeded`（一場可重現的遊戲，`--sim` 與回歸測試共用）、`simGames`、`runSims`、分歧度 `tvd` |
| `cap-axis.mjs` | `--levels`：能力軸上七套切法的對照表。**不擁有任何資料**，只讀回來 |
| `audit.mjs` | `--audit`，清單是手寫的，見『加一個內容池或畫面要動的手寫清單』。取樣的那幾支（`collectNews`／`collectEnding`／`collectAftermath`／`aftermathSweep`／`echoIds`／`taipeiActSweep`）測試也拿去用；`collectNews` 的探針一半揭露了曙光計畫，揭露了的那一半記成第一份簡報演過（曙光帶名字的那一則等那一頁演過才推） |
| `preview.mjs` | `--preview`，清單同上 |

---

## ESM 的三個地雷

模組之間不能隨便前向引用。有三件事要小心。

### (1) 不能對 import 進來的綁定賦值

```js
import { SAFE } from './core/term.mjs';
SAFE = true;           // ✗ TypeError：Assignment to constant variable
```

可變的全域一律用「宣告在自己的模組 + 匯出存取函式」：

| 全域 | 存取方式 |
|---|---|
| `CAPTURE` | `capBegin()` / `capEnd(prev)`。它自己連 export 都不用，外面只有這兩支 |
| `SAFE` | 讀 `SAFE`，寫 `setSafe(enabled)` |
| `NOPAUSE` | 讀 `NOPAUSE`，寫 `setNoPause(enabled)` |
| `screenW` | 讀 `screenW`，只由 `core/util.mjs` 自己的 `syncW()` 改 |

讀取靠 live binding，是即時的。**但不要解構它** —— 解構拿到的是當下那個值的副本，
之後 `syncW()` 改了你也讀不到（版面的測試會整檔假性全紅）。要用就 `import * as U` 讀 `U.screenW`。
`test/contract/display-names.test.mjs`「沒有人解構 screenW（鎖 0）」掃 `src` / `test` / `tools`。

### (2) 模組頂層的 initializer 會在載入時執行

A 的**頂層**運算式讀了 B 的 `const`，而 B 透過任何一條路又 import 了 A，就 TDZ 爆掉
（`ReferenceError: Cannot access 'C' before initialization`）。現存一個循環群組：

```
(4) events events/event-pack-1 events/followups storylines/accord
```

| | |
|---|---|
| 棘輪 | `test/contract/modules.test.mjs` 量**最大的群組 ≤ 4**、**在循環裡的模組總共 ≤ 4**，兩個都只准往下。量的是這兩個、不是群組數 —— 一個大群組裂成兩個小的是變好，群組數卻多了一個 |
| 判準 | 函式裡面怎麼互相呼叫都沒關係（那是執行期，模組都載完了），**頂層 initializer 只能讀不會經過任何 import 繞回自己的模組**。`core/` 永遠安全（`core-layer.test.mjs` 鎖著它不往上依賴）；同一個循環群組裡的兩個模組互讀頂層的 `const`，就看載入順序會不會炸 |
| 工廠函式 | 被頂層呼叫的（`says` / `saysOn` / `effect`）要寫成 **function 宣告** —— function 在模組實例化階段就綁好，`const` 在模組求值前處於 TDZ。同一個理由，這種工廠**自己也不能讀模組層的 `const`**：`effect()` 一個欄位表的鍵都不碰，讀表全部延到 fx 被跑的那一刻 |

### (3) 註解與字串裡的名字不算依賴

不要因為註解提到某個名字就去 import 它 —— 那會憑空長出模組循環。
掃描原始碼的測試都先把註解與字串挖空再判（見『檢查與測試』的「掃描器的底座」）。

---

## `registry.mjs`：唯一的組裝點

每一個擴充池都在這一檔 import、在這一檔併進主資料，**而且順序有意義**：

```js
REFS.splice(1, 0, REF_PEOPLE);                    // 插在第 2 組，位置固定
Object.assign(CHAIN_FOLLOWUPS, GIFT_FOLLOWUPS);   // 後者會覆蓋同名 key
append(ACTIONS, [ACTION_EXPORT, ACTION_ACCORD]);  // 接在尾巴；這兩個行動放在別的模組
```

| | |
|---|---|
| 新內容池怎麼接 | **匯出成具名常數**（`XXX_EXTRA`），然後在這裡併進去。不要在內容模組的頂層直接 `MINOR.push(...)` —— 那會讓載入順序變成隱含依賴 |
| 不走這裡的池子 | 對手的字（`events/rival-events.mjs`）：`RIVAL_EVENTS` 與 `RIVAL_VISITS` 由 `rivals.mjs` 的驅動器照四家的等級與冷卻**指定要演哪一則**，`RIVAL_NEWS`／`RIVAL_GONE3`／`RIVAL_OS_REPLY` 由 `economy.mjs` 推，`RIVAL_AFTERMATH` 由 `aftermath.mjs` 讀，`RIVAL_WORDS` 由 `rivals.mjs` 的對手頁讀。只有 `RIVAL_FOLLOWUPS` 併進 `CHAIN_FOLLOWUPS` |
| 測試要先載它 | 測試跑遊戲之前要先載入 `src/registry.mjs`；`test/helpers.mjs` 的 `playSeeded()` 自己先載。少了它遊戲照跑，但跑的是內容殘缺的版本（結局的比例整個走樣），而且不會有任何錯誤訊息 |
| 它不宣告內容 | 只做組裝；`append` 是把一批內容接在一池尾巴的那一行 |

---

## 加一個內容池或畫面要動的手寫清單

靜態池子沒有通用的列舉方式，所以下面每一處都是人手抄的。**少一處多半不會紅、不會當，只會安靜地量不到。**

| # | 檔案 | 改什麼 | 漏了會怎樣 |
|---|---|---|---|
| 1 | `src/registry.mjs` | 併進主資料（由驅動器指定要演哪一則的池子例外，見上表） | 內容不存在，`--sim` 照跑 |
| 2 | `test/helpers.mjs` 的 `FX_POOLS` | 一個池一行，`shape` 寫 fx 藏在哪 | 讀 `allFxSources()` 的契約（現在是 `fx-claims`、`align-reveal`、`debt-before-reveal`）整池跳過 |
| 3 | `src/audit.mjs` 的 `FX_POOLS` | 結算句的寬度 | 效果字串超寬量不到 |
| 4 | `src/audit.mjs` 名字以 `Sweep` 結尾的那幾支 | **逐池一個 for 迴圈**，寫成一支函式、在 `runAudit` 裡叫：整頁的畫面與選單各一次 `check(行, 名字)`，規則說明是 `cap(名字, 畫面)`。現在掃了哪些，`grep -n -e "^[^*]*check(" -e "cap('" src/audit.mjs` 一行一處（`^[^*]*` 濾掉註解；`const cap =` 那一行是 `cap` 的定義，不算）；超寬時印出來的名字是 `check` 的第二個參數、`cap` 的第一個參數 | 內文與選項選單一行都量不到，「超寬的行：0」照樣印 0。對手格漏了 `echoIds()` 的話 `rival-pools.test.mjs` 紅 |
| 5 | `src/audit.mjs` 的 `screenHeights` 與 `printHeights` | 自己算分頁的畫面：`screenHeights` 加一格 `[名字, 幾行]`，`printHeights` 的 `PAGED` 加它的名字 | 24 列終端上被 `paint()` 從上面砍掉也沒人知道 |
| 6 | `src/preview.mjs` | 新畫面加一行 `await xxxScreen(sampleGame)` | `--preview` 看不到它 |
| 7 | `test/contract/option-cost.test.mjs` 的 `collect()` · `test/snapshots/wage-places.cells.mjs` 收的那幾池 | 有選項的池加兩行；取字表那一份把那一池也收進來 | 付不起的選項沒人驗；取字表少收的那一池掛了 wage，`option-cost.test.mjs` 掛 wage 那一條會紅、印出是哪一項 |
| 8 | `test/contract/prose-money.test.mjs` 的 `POOLS` | 加兩行 | 散文裡的金額沒人驗 |
| 9 | `test/contract/content-folders.test.mjs` 的 `HOME` 與 `POOLS` · `content-ids.test.mjs` 的命名空間 | 新檔名歸資料夾、新池的 id 前綴 | 檔案放錯資料夾或 id 撞名，測試照樣通過 |
| 10 | `test/contract/wrap-ansi.test.mjs` 的 `ALL_IDS` | 新池的 id 會被別處的內文當成選過的讀（`chose`），就把那一池加進去（現在是小事件、連鎖、金框三池；`src/audit.mjs` 的 `echoIds()` 是另一份，多共管簽成之後的 `PACT_EVENTS` 與對手的 `RIVAL_EVENTS`、`RIVAL_VISITS`） | 折行那一支照探針攤內文的時候，讀那一池選過什麼的分支攤不出來、量不到，不會紅 |

`tools/check-echoes.mjs` 只掃 `[...MINOR, ...CHAINS]`，其他池的 `echo` 觸發率量不到；那是工具不是測試，漏了不會紅。文件裡各池幾則那幾張產的表也一樣：新的池要有自己的一列，就在 `tools/doc-blocks.mjs` 的 `COUNTS` 加一列；沒加不會紅，表上少這一池。

### 決定型的事件

金框（`HISTORICS`）與後續（`CHAIN_FOLLOWUPS`）裡，內文寫的是一件要你決定的事的那幾則帶 `decide`：`events.mjs` 的 `decideEvent` 先演抉擇頁，選了演那一項的結果頁。現在是哪幾則（載入 `src/` 數的）：

<!-- gen:decide -->
| 數什麼 | 幾個 |
|---|---|
| 帶 `decide` 的金框與後續 | 4 則：`computeCensus`、`hist2_old_plants`、`hist2_rebuild`、`thirtyDays` |
<!-- /gen:decide -->

| | | 檢查它的 |
|---|---|---|
| `decide` 的形狀 | `[{ label, cost, tag, after, fx }, …]`：`tag` 兩行說明（或讀 `state` 的函式）、`after` 結果頁的內文（陣列或函式）、`cost` 那一項扣的基準幣值（選單照它印當期價碼；不扣錢的不寫，印「無成本」）。事件的 `b`／`body` 只寫到要你決定的那裡；事件要有 `id`，後續的 `id` 等於它在 `CHAIN_FOLLOWUPS` 的鍵 | `decide-events.test.mjs` D2 |
| 第一項就是原效果 | 第一項不寫 `fx`：它就是事件本身那一支，扣款曲線、緊急融資地板、`clampAll`、時間線都照原本的入口（後續 `runPending`、金框 `checkHistorics`）；第二項起各帶自己的 `fx` | D2 |
| 無人值守按第一項、不抽亂數 | `select` 帶 `policy: (ok) => ok[0]`，十個平衡數字跟沒有 `decide` 時逐位元相同；`--sim` 走不到第二項起，那幾項的效果只有 D2 直接跑 | D1 |
| 不走 `choiceEvent` | 不照側寫彎效果、不寫側寫；選了第幾項記在 `state.decided[id]`（0 起） | D1、D2 |
| `--audit` 自己撿 | `audit.mjs` 的 `decideSweep` 掃兩池裡帶 `decide` 的每一則（抉擇頁、選單、每一項的結果頁），不用加進上面那張清單；印「決定型抉擇：N 則、M 頁」 | 寬度由 `terminal-size.test.mjs` 檢查（96 欄 `--audit` 0 行超寬）；撿不撿得到沒有測試 |

---

## 數值規則

### 成長

| | |
|---|---|
| `gainDecay(capOrAlign)` | 對數尺度的遞減。50 以下每 40 點減半，以上每 26 點 —— 越往後越陡，因為現實的減速正好發生在那裡（卡的是電力、資本與資料，不是晶片） |
| `alignDecay(state)` | 對齊的 `gainDecay` 再乘對齊效率（`alignEff`，1 減掉 `state.alignCut`、到 `ALIGN_EFF_FLOOR` 為止）。玩家對齊會遞減的加法只寫它，`align-eff.test.mjs` 的 AE1 檢查 |
| `GROWTH_PACE` | 全局推進速度（`0.63`）。改它等於改整場遊戲的長度 |
| `trainBoost(state)` | 早期加速，你的第一個模型跑得比後來每一個都快；能力 20～60 另有一段 +0.35 的訓練加成（20～30 爬升、30～50 持平、50～60 收掉）：自己來的人不再送整段能力，中段那一段要你自己訓練出來。只有啟動大規模訓練與儀表板的估算讀它（`accord-gate.test.mjs` R3、R4） |
| `tempoAt(capOrAlign)` | 一條分段線性的整形曲線，**只做一件事**：把「每一級停留多久」壓平。`gainDecay` 是單調的，修不了中期太快、後期太慢這種不平整 |

**那個「每級幾倍」不在 `gainDecay` 身上。** 真正的倍率是「一點能力要花多少錢」＝
`eraInflation(cap) / gainDecay(cap)`，遞減與漲價兩條曲線疊起來才有那個數字。

| 量到的 | |
|---|---|
| 逐級比 | **前段 3.41 倍、後段 3.74 倍**，平均約 3.5 倍 |
| 兩條曲線各自 | `gainDecay` 自己每級只有 1.19~1.31 倍，`eraInflation` 自己每級 2.87 倍 |
| L0→L1 不算 | 量到 2.01，那是 `gainDecay` 的指數在 0 附近被夾住的邊界效果，不要算進平均 |
| 現實的底 | 每級 3~7 倍是為了遊戲性定的，遊戲的一級不對應現實的半代或一代。現實裡一代前沿模型的訓練算力約前一代的 70 倍（GPT-3 → GPT-4 約 68 倍，Epoch AI，至 2025-11），換成美元一代約 20 倍（GPT-3 → GPT-4 開發期的硬體攤提 $4M → $90M，Cottier 等，2025-02）；遊戲每級漲得比這慢得多，慢下來的那一段有一部分本來就會被演算法效率（同樣表現要的算力約每 8 個月減半，Epoch AI，2024-03）與你自己的營收成長抵銷。3.5 倍落在區間的下緣；再往上取也塞不進來 —— 每級 7 倍走完十級 ≈ 10^8.5，一場幾十季的遊戲裝不下 |

這個數字沒有常數可以查，只能寫在文件上（玩家看不到它：遊戲說明那一頁不寫錢的尺度）。
`test/unit/cost-ladder.test.mjs` 會把這一段、`derive.mjs` 的註解跟量到的值三方比對。

### 錢

**單位：內部一律是「百萬美元」，只有顯示的時候才換算**（`usd()`：`740` → `$740M`、
`2800` → `$2.8B`、`1200000` → `$1.20T`）。不要改這個單位 —— 內容字串裡三百多處寫死的 `$NNM` 都靠它，
`repriceTxt` 的正規表示式也比對得到 `$NNM`。

| | |
|---|---|
| `eraInflation(cap)` | 幣值本身，`exp((cap−5)/9.5)`；cap 5 以下是 1、100 以上不再漲。`eraInflation(5) = 1` 是定義 |
| `spendInflation(state)` | 你要付的 = `3 × eraInflation × (1 + 算力×0.0025)` |
| `revenueInflation(state)` | 你收得到的 = `3 × eraInflation × revenueCostRatio(cap)` |
| `revenueCostRatio(cap)` | 營收對成本的比 = `1 + 0.42·sin(πt) − 0.46·t²`，`t = (cap−5)/87` 夾在 0~1。中段最大、越靠近前沿越小（`revenueCostRatio(92) = 0.54`） |
| `smallSpendInflation(state)` | 事件選項的花費（沒掛 `wage` 的：罰款、禁令的損失、算力、電力、整間公司的事）與後續的帳單（`runPending` 自動結算的與決定型的，金框排出去的一起；掛 `wage: true` 的後續除外），`3 × eraInflation^0.79` |
| `giftInflation(state)` | 一次性的餽贈、獎金、里程碑分紅，與沒有選項、直接結算的扣款（`repriceRun` 不帶 `mild`、里程碑），`3 × (eraInflation×revenueCostRatio)^0.79` |
| `wageInflation(state)` | 人的價碼，`3 × eraInflation^0.30`（漲最慢）：招募、薪水，與掛 `wage: true` 的事件選項與後續；律師費、和解金、違約金、判決賠償那一類人與法律的錢也走它（選項八則、自動結算的後續三則，名單在 `wage-legal.test.mjs`） |
| `licenseRevenue(state)` | 每季都會進來的授權收入 = `(26 × clamp(stage/2, 0, 1) + 6 × revenueInflation) × (0.5 + trust/120) × (1 + stage×0.13)`。`economy.mjs` 的 `settleCashflow` 照它入帳（記在 `state.lastLicense`），估值也讀它 |
| `valuation(state)` | 近四季授權收入的平均乘四（`licQ × 4`；開局那一季窗還空著，讀這一季的 `licenseRevenue`）× `(14 + (cap/100)^2.2 × 40 + trust×0.05)` ＋ 手上那個東西本身的價值。推出產品的一次性進帳不算。季末結算記兩個近四季平均：`revQ` 是全部營收（含一次性進帳），儀表板營收那一欄印它；`licQ` 只有授權收入，估值讀它（`test/contract/valuation-license.test.mjs` VL1） |
| 檢查這張表的測試 | `test/unit/economy.test.mjs`：單調性、現實錨點、`wageInflation` 要比 `spendInflation` 慢、`giftInflation` 與 `smallSpendInflation` 跟漲但打折 |

| | |
|---|---|
| 印金額一律走 `usd()` 這一家 | 不要自己串一個 `'M'` —— 串上去印的是內部單位：cap 45 的玩家會看到 `$3616M`（應該是 `$3.6B`），而行動選單是全遊戲被看最多次的一頁。`usd()` 四捨五入，換單位的邊界照四捨五入之後判（`999.5` → `$1.0B`、`999500` → `$1.00T`，不是 `$1000M`、`$1000B`；小數位的邊界照舊，`screen-money.test.mjs` 季度結算頁那一條）；**需要額**（行動與事件選項灰項的「資金不足（需 …）」）走 `usdUp()`，在顯示的那一位進位；**玩家手上的錢**（儀表板、狀態條、結局頁的資金）走 `usdDown()`，捨去。付不起的時候兩個顯示一定不同，不會是「資金 $183M」配「需 $183M」（`test/contract/claimed-numbers.test.mjs`）。`test/unit/screen-money.test.mjs` 最上面那一段是**掃描式**的：把所有畫面渲染出來（自己斷言至少 400 個，取樣掉下去就紅），看有沒有人印出 `usd()` 根本產不出來的金額 |
| 內容裡寫死的金額不用改 | `BASE = 3` 折在 `spendInflation` / `revenueInflation` 裡。它們是用「一家 2026 年新創」的尺度寫的，執行時自動被抬到當期幣值 |
| 計價的唯一入口 | `repriceRun(state, fn, tag, mild)`：支出看 `mild` —— 不帶乘 `giftInflation`（跟收入同一條）、`true` 乘 `smallSpendInflation`、`'wage'` 乘 `wageInflation`；收入一律乘 `giftInflation`，並改寫回傳字串裡的 `$NNM`。**走 `choiceEvent` 的選項（小事件、連鎖、共管、對手格，`mild`）、後續、輿論、金框、傳奇、安全鏈、隱藏事件全部走這條路**：選項的 `mild` 由 `events.mjs` 的 `optionCurve` 給（掛 `wage: true` 的是 `'wage'`，其餘 `true`），選單的價與付不起的門檻（`optionK`）讀同一個欄位；後續（`runPending` 自動結算的與決定型的，金框排出去的一起）帶 `true`，自動結算的那一則掛 `wage: true` 的帶 `'wage'`；輿論、金框、傳奇、安全鏈、隱藏事件不帶 `mild`；里程碑在 `milestones.mjs` 裡自己換算，扣的與送的都乘 `giftInflation`（它要先把 `state.log` 收起來） |
| 手寫 fx 的結算句用 `measuredLedger` 量，不手抄數字：`src/` 的字串裡不寫「欄名 ±數字」，結算句的數由 `measuredLedger` 量（選項說明與「每季」的費率不算） | `hand-ledger.test.mjs` H1～H4 |
| 沒有選項就扣錢的，金額旁邊用括號寫錢花在哪 | `money-why.test.mjs` |
| 絕對門檻都跟著 `trainCost(state)` | 破產線、緊急融資、選項的資金緩衝。不要再寫死 `state.money < 20`：在一次訓練 $123B 的年代那等於零。台北那一格的訓練價另有 `trainPrice`（第 0～1 級七折、第 2 級 0.85、第 3 級起原價），只給訓練的價、儀表板（「一次訓練」、「這帶來」那一行、資金變紅的兩處）與第 41 條轉了而通報是真的那一頁的訓練報廢金額；這些門檻照讀 `trainCost`。台北第二期之後 `checkEnd` 不回 `BANKRUPT` |

**現實的錨（每一級對一個）**，參照狀態照 `economy.test.mjs` 的 `at(cap, 算力)`，括號裡是 cap / 算力：

```
L0 訓練  $46M  (5/12)     GPT-4 世代（GPT-4 的訓練估 $40M～$78M：Epoch AI 2025-02 版、AI Index 2024）
L1 訓練 $151M  (16/22)    GPT-4 與 Gemini Ultra 之間（$78M～$191M，AI Index 2024，至 2024-04）
L2 訓練 $401M  (25/34)    GPT-4.5 最後一次訓練（約 $386M，Epoch AI 估，至 2025-10）
L4 訓練  $2.0B (40/50)
L5 訓練  $10B  (55/70)    Dario Amodei 2024-04 受訪說的 2026 前後一個模型 $10B（NYT 的 Ezra Klein 訪談）
L6 擴建  $69B  (68/88)
L7 訓練 $123B  (78/105)   超過星際之門第一期（OpenAI 公告先投入 $100B，2025-01-21）
L8 擴建 $613B  (88/125)   超過星際之門四年的總額（同一份公告：四年 $500B）
L9 擴建 $1.48T (96/145)   一次點擊超過整個兆元計畫（OpenAI 稱八年的算力承諾約 $1.4T，至 2025-11）
```

| | |
|---|---|
| 人跟機器要走不同的曲線 | 算力成本每年翻兩三倍（你買的是更多晶片；前沿模型的訓練成本每年約 2.4 倍，Epoch AI，2024-06，2025-01 更新），薪水不會 —— 能做那件事的人不會指數成長，一個人一年就是一年。現實的錨：一次前沿訓練是幾億美元（Grok 4 約 $490M，Epoch AI，至 2025-09）。所以 `wageInflation` 走 `eraInflation^0.30`。事件選項買的是人的時間、少數幾個人、一件固定的東西時掛 `wage: true`，跟招募走同一條；律師費、和解金、違約金那一類人與法律的錢也掛，選項與自動結算的後續都是（ADDING-CONTENT 的『小事件的資料形狀』；名單在 `wage-legal.test.mjs` WL2） |
| 省下來的錢要搬到對的科目 | 搬到 `upkeep` 的算力係數，不能憑空消失 —— 真正會把前沿實驗室拖垮的是持有算力：電、冷卻、折舊（OpenAI 2024 年的雲端算力約 $7B，超過當年總成本一半：Epoch AI，2025-10） |
| 被動營收到了前沿不夠付維運，是故意的 | `upkeep` 的 `eraInflation` 指數是斜坡 `0.62 + 0.18·clamp((cap−40)/55, 0, 1)`：cap 40 以下不動，cap 95 走到 0.80。`passive` 的常數項掛在 `stage` 上，所以沒有人聽過你的時候拿不到它。兩者合起來只加深前沿、不波及早期，量出來就是各級緊繃比例後段那個峰（下面「平衡基準」寫形狀的那張表第一列，數跑 `node agi-race.mjs --sim 300` 看）。現實對照：OpenAI 2025 年營收 $13.1B、營業虧損 $20.9B（外流的審計財報，2026-06 報導；OpenAI 沒有公布），營收除以總成本約 0.38 |
| 磐石集團的三個數字 | `patron.mjs` 的 `patronMcap` / `patronSign` / `patronQuarter` 也掛在紀元上，畫面顯示的就是它們算出來的 —— 不要再寫死金額。市值走 `eraInflation^0.30`（跟 `wageInflation` 同一個理由），$4T → $23T；簽約金是 65 × `revenueInflation`、季度後盾是 38 × `revenueInflation`，兩筆走同一條曲線，因為她是一張資產負債表不是一筆獎金 |

### 平衡基準

**`node tools/balance.mjs --json` 印的十個數字是精確值，不是區間。** 沒有改到東西就重跑得到同一組。

三段種子一律都跑：`--n 300` 配 `--seed 1`、`--seed 301`、`--seed 601`，一段約 10 秒。
**判區間看合併那一欄**：合併是三段逐項平均、取兩位（各段 300 場等權），平均出區間就停下來；
三段各自的值照樣列出來，單段出區間不必停下來，但要標出是哪一段哪一項。

底下這一塊是一鍵檢查完整那一次量的、`tools/doc-blocks.mjs` 產的：三段的數是 `balance.test.mjs` 跑完那三段印的（子行程不帶 `GOOD`、`REG`、`SAFE`、`TGT`、`TRACE`），跟 `tools/balance.mjs --json --n 300` 印的是同一支函式算的（`test/helpers.mjs` 的 `tenNumbers`）；
區間欄讀 `test/regression/balance-bands.json`（傳奇那一條，`balance.test.mjs` 不算隱藏的那一位，十個數字算）；離界、三段之間差與幾把尺是從這兩樣算的。
動到模擬的每一筆 commit 都跑 `npm run check -- --write`，這一塊就換成那一棵的數；忘了跑，完整那一次的慢的區塊紅、指到這一塊。不手改。

<!-- gen:balance -->
```
            種子 1~300    301~600   601~900  合併 900      區間
季數             49.64      49.45     49.16     49.42     44~52
緊繃%            13.34      13.16     13.01     13.17     11~18
付不出訓練%       6.75       6.91      6.68      6.78      5~11
終局能力         92.40      92.97     92.07     92.48     84~99
終局對齊         88.63      88.78     87.87     88.43     74~95
傳奇              3.32       3.29      3.34      3.32     2.5~5
UNITED           47.67      46.33     46.33     46.78     28~50
RIVAL_DOOM       27.67      30.00     25.67     27.78     24~44
ALIGNED           6.00       4.67      7.33      6.00      2~22
BANKRUPT          2.67       1.33      1.33      1.78      0~12
```

合併每一項都在區間內；三段單段也都在、沒有一項在界上。

| 項 | 合併 | 區間 | 合併離最近的界 | 三段之間差 | 三段裡最貼邊的 |
|---|---:|---|---|---:|---|
| 季數 | 49.42 | 44~52 | 上界 2.58 | 0.48 | 種子 1 的 49.64，離上界 2.36 |
| 緊繃% | 13.17 | 11~18 | 下界 2.17 | 0.33 | 種子 601 的 13.01，離下界 2.01 |
| 付不出訓練% | 6.78 | 5~11 | 下界 1.78 | 0.23 | 種子 601 的 6.68，離下界 1.68 |
| 終局能力 | 92.48 | 84~99 | 上界 6.52 | 0.90 | 種子 301 的 92.97，離上界 6.03 |
| 終局對齊 | 88.43 | 74~95 | 上界 6.57 | 0.91 | 種子 301 的 88.78，離上界 6.22 |
| 傳奇 | 3.32 | 2.5~5 | 下界 0.82 | 0.05 | 種子 301 的 3.29，離下界 0.79 |
| UNITED | 46.78 | 28~50 | 上界 3.22 | 1.34 | 種子 1 的 47.67，離上界 2.33 |
| RIVAL_DOOM | 27.78 | 24~44 | 下界 3.78 | 4.33 | 種子 601 的 25.67，離下界 1.67 |
| ALIGNED | 6.00 | 2~22 | 下界 4.00 | 2.66 | 種子 301 的 4.67，離下界 2.67 |
| BANKRUPT | 1.78 | 0~12 | 下界 1.78 | 1.34 | 種子 301 的 1.33，離下界 1.33 |
| 能力與對齊的落差 | 4.05 | 2~18 | 下界 2.05 | 0.43 | 種子 1 的 3.77，離下界 1.77 |

| 結局 | 900 場的二項標準誤 | 合併離最近的界是幾把尺 |
|---|---:|---:|
| UNITED | 1.66pp | 1.94 |
| RIVAL_DOOM | 1.49pp | 2.53 |
| ALIGNED | 0.79pp | 5.05 |
| BANKRUPT | 0.44pp | 4.04 |
<!-- /gen:balance -->

**判斷一個改動「推了多少」只能看合併的那一欄。**
同一份程式碼、三批各 300 場就差這麼多（上面那一塊的「三段之間差」）—— **單一 300 場樣本的二項標準差是 2~3pp**，比多數改動的效果還大。
純改名、純搬家、純文案改寫則是另一回事：
那十個數字必須**一位不差**，差一位就是改到了行為。
對手格的選項掛交易（各家檔裡的 `deal` 或 `effect`，不交易的那一項是 `effect({})`），`mark: []` 照舊不推側寫。
`relScore` 一家一條公式（`rivals.mjs` 的 `SCORE`）：Heliacal 是側寫與估值階取高，Signatory 是側寫加對齊研究那一項，
拿掉 `mark: []` 的話 `memory.mjs` 的 `marksOf` 改從 `fx` 推側寫（用 `effect` 宣告的那幾項照宣告推，信任加、董事會減推得出 `open`），
這兩家的升級時機跟著動；Antecessor 是 `state.osOpen` 加 15 × `state.openReports`，`osOpen` 除了開源提案，
它第二級那兩項的 `deal` 也會加；長明是你這一刻對它的領先（`events/rival-changming.mjs` 的 `cmLeadNow`，驅動器演格、畫對手頁的那一刻現算）。
改交易的數字、改門檻或第三級的規則照樣會動十個數字：多演或少演一格抉擇頁，自動玩家就多抽或少抽幾次亂數，整場換路。

`test/regression/balance.test.mjs` 檢查的是區間（照設計意圖寫，不照現在的數字寫），
跑的是同樣三段各 300 場（`SEEDS = [1, 301, 601]`），**區間判三段的平均**，跟上表合併那一欄同一個判法；
逐場的斷言對 900 場每一場都成立，比例的斷言（沒有單一結局過半、九成以上的場次看過金框、終局魯莽不超過 1%、
選了無償的場次裡 `jdean` 來過至少九成五）用合併的 900 場判。所以單段越界不會讓它紅。
「來過」讀 `state.legendMet.jdean`（那一頁演過，合作或婉拒都算）。
付不出訓練% 與緊繃% 按季度算，抽樣誤差比按場算的小；按場算的結局比例抽樣誤差大得多，
尺是每一項自己在 900 場的二項標準誤 `sqrt(p(1−p)/900)`，p 取合併（上面那一塊最後一張表）。
**區間只准收緊**；往 `UNITED` 推的內容撞到上界 50、往 `RIVAL_DOOM` 壓的內容撞到下界 24，撞到了，先確定那一項會動是你有意的改動，不是別的改動帶出來的副作用；是有意的也不移線。
界寫在 `balance.test.mjs` 每一項自己的 `band(` 那一行；`test/regression/balance-bands.json` 是照上一次判的產的那一份，`balance.test.mjs` BB1 拿這一次判的跟它比：

| 做了什麼 | 手改哪裡 | 接著 |
|---|---|---|
| 收緊一個界、多判一項 | `band(` 那一行 | 跑 `npm run check -- --write`，`balance-bands.json` 與上面那一塊的區間欄跟著換 |
| 改一項的名字 | `band(` 那一行，與 `balance-bands.json` 同一行的名字；上面那一塊有的那幾項，`tools/doc-blocks.mjs` 的 `BAND_OF` 也要 | 同上；少改一處，紅的那一則印出是哪一處 |
| 搬位置、換寫法（界抽成常數、折成好幾行、換順序） | 沒有別處 | 判的界一樣就不紅 |
| 放寬一個界、拿掉或跳過一項 | 改回去 | BB1 紅，印出是哪一項、記下來的是多少、現在寫多少；`--write` 也不收 |
| 連 `balance-bands.json` 一起手改寬 | — | 沒有測試會紅：讀差異時看這一份，每一個數都只准往窄的那一邊走 |
| 放寬不走 `band(` 的斷言（每一場 10～80 季、至少六種結局、沒有單一結局過半這一類） | — | 沒有東西會紅 |

`--sim 300` 多印幾張分佈表（種子 1~300，跟上表同一份程式碼）：各級緊繃比例、每級停留季數、全球共管簽成幾場與簽成之後的去向、終局估值、金框、真實人物與磐石、破產、選了無償與 Jeff Dean。要看就跑 `node agi-race.mjs --sim 300`。
**形狀比數字重要**，因為加內容本來就會讓數字移一點：

| 形狀 | 壞掉會長什麼樣 |
|---|---|
| 各級緊繃是**兩個峰**：種子期在失血、L8~L9 燒得最兇，中段 L4~L6 最鬆。中段最鬆是有意的，一次性送的兩筆錢壓得小：升階那一頁送的錢是五階的 `money` 乘 `opinion.mjs` 的 `STAGE_GIFT_K`（0.3），磐石的簽約金是 65 × `revenueInflation` | 變成單調上升或單調下降，就是幣值曲線被動到了 |
| 每級停留**兩頭最長**（L1→L2 是「把公司蓋起來」、L7 之後是 gainDecay 的尾巴），中段最短 | 那不是 bug |
| 簽成之後不會再被搶走 | 真的被搶就是有 bug。`--sim 300` 那一行的「簽成 N 場」與「簽成後拿到 UNITED（二級文明）M 場」差的那幾場，每一場都要找得到不是被搶的原因。讀過的原因：第 41 條送了通報、沒轉鑰匙，通報是真的，Heliacal 或曙光計畫當季走到終局（那是不轉的後果）；轉了鑰匙、公約還在，跨進 L9 那一季一筆後續帳單把錢打到負的，接著連兩季重大災難、募資補不上（是錢先撐不住）；沒送過通報（有資格的那幾季那一擲都沒中）或送過也轉了鑰匙，之後履約度磨到 8 以下、公約實質失效，接著對手或你自己走到終局（同一季幾家同時到，判定先看你；那是公約失效的後果） |

**UNITED 對「加內容」極度敏感，而放大器是共管那道懸崖。** `accord` 是一道 100 點的
硬門檻，沒有遞減（談成一次就 `+randInt(6, 11)`），而且事件只能把它推到 96（`nudgeAccord`
的上限），推到 100 的那一下通常是玩家按的行動；停在 85~99 的場次離那一頁不到 15 點，
任何餵公信力、餵錢、餵信任的新內容都會把其中一撮推過線；談判事件的加分也是：每一則各有一支守住桌子，
各 +3（`TALK_EVENTS` 掛 `hold` 的那幾支）。
到 100 彈出簽署事件，由玩家決定簽不簽：簽了才走得到 `UNITED`；不簽是合法結局 ——
四家對手與曙光計畫一起拖慢，共管整條從那一局拿掉（`--sim 300` 印的全球共管那一行的「不簽」）。
自動玩家在那一頁按第一項「簽署」約 86%（72% 直接挑第一項，其餘在兩項之間抽）；
第一次問的那一季存在 `state.accordAsked`（存的是 `turn`）。
人物到來的抉擇頁同一個抽法：自動玩家約 86% 收下，十個數字裡的傳奇只數收下的；Jeff 婉拒的場次沒有 Sanjay、人才虹吸與第三個名額。
談判事件的加成往下砍**壓不動** UNITED，往上加卻推得動 ——
要壓 UNITED 就動懸崖的形狀，不是砍個別事件；要加事件的進度，先量 UNITED。

**這十個數字量不到 `lobby` / `appeal` / `treaty` / `espionage` 四個行動。**
`autoChoice` 那棵決策樹只在模擬用的 `REG=1` 之下提到 `appeal`，另外三個 id 一次都沒提過；三段 900 場裡四個 id 都被按 0 次。
動這四項十個數字一位都不會變，但改完也量不到，只能靠人玩。

**五格的魯莽版（`state.reckless` 是 true 的那一版字）也不在這十個數字裡。**
預設自動玩家三段 900 場終局魯莽 0 場，整場沒按過對齊研究的一場都沒有。
改那幾行字十個數字一位都不會變；寬度由 `--audit` 回聲探針裡帶 `reckless` 的那一組掃，內容只能靠人玩。

### 難度

四個難度（`state.mjs` 的 `DIFFS`）只變兩個數字：起始資金 450 / 360 / 294 / 240，
與侵略性係數 `agg` 0.84 / 1.00 / 1.16 / 1.34 —— 四家對手的 `agg` 與曙光計畫的 `base` 都乘它，
對手的 `care` 不乘（`test/unit/rivals.test.mjs`）。這一局玩的是哪一個存在 `state.diff`
（只存 key，用 `DIFFS[key]` 查回來），結局頁會印出來（`test/contract/difficulty.test.mjs`）；
對手頁的步調那一句拿它把係數除回去再分檔，同一家在四個難度印同一句 —— 那一句寫的是那一家的性格，
難度只在對手跑多快的數字上（`test/contract/rival-screen.test.mjs`「步調那一句除掉難度再挑，四個難度印同一句」那一組）。

**驗收指標不是勝率。** 贏不了的遊戲不好玩，所以後面兩個難度要做的事是
**壓力讓你選一些你平常不會選的選項，而且要讓你記得**。量得出來的形狀是「選擇分佈的分歧度」：
`--sim N --diff all` 拿 `state.marks`、`state.acts` 與 `state.chose` 三層分佈，
各自跟標準那一批比總變異距離（0% 一模一樣，100% 完全不重疊）。

跑 `node agi-race.mjs --sim 300 --diff all` 看四個難度的對照表（季數、破產、每場決定、三種分歧；四個難度都是種子 1~300）。
表的最後一行（取樣雜訊）是基準自己切成兩半比出來的底線 —— 模擬 AI 有 28% 是隨機的（『模擬 AI 的偏誤』），
所以分歧度本來就不會是 0。它的樣本只有一半，當上界讀。
**三個難度要跟那一行比，不是跟 0 比。**
**難度動得最多的是選了幾次，不是選了什麼**：同頁選項分歧落在雜訊以內，行動分歧只高過雜訊一點（行動選單上的分佈動了一點），
動得最多的是每場決定與季數 —— **選得更少**。

### 能力等級與起飛

```
L6 超人類工程師 → L7 遞迴自我改進 → L8 科學引擎 → L9 長程策略體

export const TAKEOFF = 70;                                      // = L7
export const tkHeat = (cap) => clamp((cap - TAKEOFF) / 20, 0, 1);  // 到 L9 才滿
```

**改任何一個 cap 門檻之前先跑 `node agi-race.mjs --levels`** —— 這根軸上有七套互不相識的切法。

| | |
|---|---|
| RSI 為什麼在 L7 不在 L9 | **遊戲自己的資料就指著 L7**（`milestones.mjs` 的 `silicon`「它設計了自己的下一代晶片」掛在 `cap 74`）；以及至 2026-09 的現實（Anthropic〈When AI builds itself〉：截至 2026 年 5 月，合併進公司程式庫的程式碼超過 80% 可歸因於自家模型；METR 量到的任務時間跨度 2024 之後每約三個月翻倍；AI 2027 把「超人類程式設計師」放在「超人類 AI 研究員」之前）。`test/contract/content.test.mjs`「L7 是遞迴自我改進」釘住這一條 |
| `heat` 決定三件事 | 能力增益 `heat^1.5`（L7 幾乎是 0）、安全債 `0.3 + heat×0.7`（**這一項從 L7 就開始**）、新聞用哪一組文案 |
| 為什麼能力增益壓到幾乎 0 | 2026 年的實測證據是「產出量」暴增，不是能力曲線當場斷掉。L7 真正變的是**監督跟不上** —— 所以安全債先動，能力還沒有 |
| 踩過的坑 ① 對手也吃同一條線 | 直接把門檻搬到 70、其他不動的話，四家對手在 70 就開始每季 +1.5~7 能力，量出來全球共管大幅減少、`RIVAL_DOOM` 大幅增加。那不是「更危險」，是把另一條路關掉。對手的加速也要乘 `heat^1.5` |
| 踩過的坑 ② 每季複利會滾掉 | `1 + takeoffQ × 0.05` 那種式子是照「起飛只有六季」校準的，而 L7 起飛長達十六季，滾下去將近兩倍。現在累加 `heat`（`state.takeoffHeat`） |
| 踩過的坑 ③ 對手沒有紅隊演練可以壓安全債 | 紅隊演練是玩家行動選單上的一項，對手沒有這一項（它們的安全投入只在 `care` 那一行）。同一個安全債係數打在他們身上重得多，所以他們用 `0.15 + heat × 0.85` |
| 唯一該動的旋鈕 | `tkHeat` 的分母（現在是 20，也就是 L9 封頂）。不要去調共管的節奏來補，那會把兩個系統綁死 |
| 等級文案會被截斷 | 儀表板的「現在的它」是 `derive.mjs` 裡用 `room` 截的，**關鍵子句要放前面** —— L6 寫成「一個它抵得過三十個你最好的工程師。要做什麼還是人決定。」的話，截完剩「…要…」，而後半句正是 L6 跟 L7 的分界。`test/contract/level-reactions.test.mjs` 檢查等級表跟跨級那一頁的反應對得上；那一頁只印等級名、不重印等級表那一句（`test/contract/same-page.test.mjs` S1） |
| 字的強度照 `core/levels.mjs` 的等級表；`src/` 不寫死模型的代數與改版次數 | `test/contract/level-words.test.mjs` |

### 反覆踩到的教訓

| | |
|---|---|
| 一、修的順序是「先改經濟規模，再改敘述」 | 星際之門在金框裡是一兆美元，而玩家打到 L9 點一次擴建才 $30B 的話，去寫「這一次是它的千分之二」來遷就是錯的修法 —— 該改的是 `eraInflation` 的分母 |
| 二、有門檻的地方，邊際值是非線性的 | 共管進度條的上限是 100，而大量場次結束時卡在九十幾點，所以末端每一點的價值被放大。談判事件的加成往下砍，`UNITED` 動不了；往上加卻推得動。任何掛在「到達某個數字」上的系統都有這個性質 |
| 三、改錢的公式之前先想有沒有別的機制用到絕對金額 | 董事會信心的算式用到 `state.lastRevenue`。營收變成指數成長之後，那一項每季給到 +500，董事會永遠貼在 100，「被開除」這個結局直接消失 —— 所以現在寫成 `lastRevenue / (32 × eraInflation^0.75)`（`economy.mjs`）。`test/unit/stature.test.mjs`「0 ~ 100 的分數不准用會隨紀元長大的量來算」檢查同一類錯 |
| 改估值公式等於改平衡 | `valuation()` 的讀者是儀表板（`dashboard.mjs` 兩處）、結局頁（`endings.mjs`）、`--sim` 的統計（`sim.mjs`），以及 `rivals.mjs` 的 `climbValuation`：它每季拿估值把 `state.valTier` 推過 `VAL_AT` 三階（$2T / $20T / $80T），Heliacal 的 `relScore` 讀 `VAL_PTS[valTier]`。公式一動，Heliacal 的升級時機就移，升級格一演亂數流就位移，十個數字跟著變。營收那一塊讀的是 `licQ`（授權收入的近四季平均），所以動 `licenseRevenue` 也是動估值；推出產品的進帳不進 `licQ`，那一筆的大小不改估值。`test/unit/rival-driver.test.mjs` 檢查 `valTier` 照 `VAL_AT` 爬階，公式動了多少只有 `tools/balance.mjs` 量得到。成本那一側也一樣：`eraInflation` / `spendInflation` / `revenueInflation` / `revenueCostRatio` 全部掛在現金流上，動一個就動全部 |
| 新增會動錢的路徑要補 `acct()` | `sim.mjs` 裡的現金流分類、每級行動分佈、共管遙測都只在 `state.acct` 存在時才記錄。漏了 `acct(state, '科目', 金額)` 它會落進「其他」那一欄，以後量現金流的人會被誤導。**沒有測試檢查** |

---

## 模擬 AI 的偏誤（很重要）

`--sim`、`tools/balance.mjs` 與回歸測試量的不是真人，是兩個自動玩家：抉擇頁走 `core/term.mjs` 的 `select()`，行動選單走 `loop.mjs` 的 `autoChoice`。十個數字量到的是它們的性格。

**抉擇頁：72% 選第一個、28% 隨機**（所以第一個選項實際上會被選中約 81%）：

```js
const c = ok.length ? (opts.policy ? opts.policy(ok)
  : (good ? (ok.find((slot) => slot.it.good) || ok[0])
          : (chance(0.72) ? ok[0] : pick(ok)))) : …;
```

**固定種子不等於無偏。** 種子固定之後那個 81% 的偏誤一點都沒有消失 ——
它只是從「每次跑都不一樣的偏誤」變成「每次跑都一樣的偏誤」。

| 後果 | |
|---|---|
| 選項順序會直接影響模擬統計 | 把好選項放第一個，模擬出來的結果就偏樂觀 |
| 要測「玩家一直做錯選擇」 | 把 `ok[0]` 暫時改成 `ok[ok.length - 1]` 跑一次，**測完改回來** |
| 兩個環境變數 | `GOOD=1` 一律選 `good: true` 的選項，`REG=1` 走監管路線 |
| 只有互動才有的東西，模擬走不到 | 例如游標停在上一季按的那一項、按 ← 回內文。量到 0 場不等於玩家遇不到，這種要另外驗 |

**行動選單：`autoChoice` 是一棵由上往下短路的決策樹**，順序就是優先序（tc 是 `trainCost`，一次訓練的錢）：

| 順序 | 條件 | 按什麼 |
|---|---|---|
| 1 | `SAFE=1`／`SAFE=2` | 整棵換成 `safeChoice`（安全性格、完美性格；兩種的差別寫在它上面的註解） |
| 2 | 錢不到 2.2 tc | L3 起、就緒度達標、安全債不過 30、錢還在 1.6 tc 以上就訓練（`tightTrain`）；其餘推出產品或募資 |
| 3 | `REG=1`，監管、冷卻、董事會都過得了 | 公開呼籲 |
| 4 | 共管談到一半、錢多過 2 tc（55% 的機率）；或曙光計畫揭露了、還沒開談、錢多過 2.2 tc | 推動共管 |
| 5 | 安全債超過 30 | 紅隊演練 |
| 6 | 就緒度低於 `readyTarget`（0.62 起，能力每 38 點加 0.1，最多 0.84；`TGT` 蓋得掉） | 對齊研究 |
| 7 | 算力不到 8 ＋ 1.2 × 季數、錢多過 2.4 tc；人才不到 46、錢多過 3.2 tc | 擴建算力；招募 |
| 8 | 錢夠 1.25 tc | 訓練；都不成立就推出產品 |

| 後果 | |
|---|---|
| 模擬裡的 `UNITED` 比真人玩起來高 | 第 4 條會刻意去推共管 |
| 對齊研究一場只按幾次 | 對齊另有不花錢的來源（事件、人物、留住的研究員），就緒度多數季在目標以上，第 6 條很少輪到 |
| 錢緊的時候被砍的不只是能力 | 第 2 條讓 L3 起、錢還在緊繃線（1.6 tc）以上的那幾季照樣訓練；種子期（L0～L2）照舊先去賺錢，地位階梯的早段不動 |
| 改這棵樹等於改平衡基準 | 玩家看不到任何差別；十個數字跟著動：跑 `npm run check -- --write`，『數值規則』的平衡基準那一塊照這一棵重產 |

檢查它的：第 2 條是 `test/contract/auto-tight-train.test.mjs` AT1；其餘幾條沒有逐條的測試，十個數字（`tools/balance.mjs` 的精確值、`balance.test.mjs` 的區間）是唯一的護欄。

---

## 一次性旗標、冷卻與排程

| | |
|---|---|
| `state.seen[id] = true` | 一次性事件的通用旗標，**不分池子**：兩個池子用了同一個 `id`，後到的那一則會被當成看過、再也進不了池。`test/contract/content-ids.test.mjs` 檢查小事件、連鎖、後續、對手升級、對手拜訪五池之間不撞名；也寫這個旗標的其他池子（金框、隱藏事件、共管的談判與簽後事件、能力里程碑好的那一版演過的 `'<key>:good'`）跟它們撞名**沒有測試**，只有一對有：隱藏事件那一封鉛筆寫的信是 `pencil_letter`，跟小事件 `the_letter` 不撞（`test/contract/accord-reveal.test.mjs` J2）。`seen.cred_doors` 是公信力那一頁（共管只差公信力的第一季演一次），`storylines/dawn.mjs` 的 `credDoorsEvent` 寫、讀 |
| `state.minorCd` / `chainCd` / `osCd` / `talkCd` / `pactCd` / `secretCd` / `commCd` | 各自的冷卻計數，在自己的排程函式裡遞減 |
| `state.commCount` | 開源那一格的社群回饋演了幾次，`storylines/opensource.mjs` 的 `communityEvent` 寫也讀，到 `COMMUNITY_MAX` 就不再演 |
| `state.newsSeen[i]` / `rivalNewsSeen[key]` | 氛圍新聞抽過就不再抽，鍵是 `FLAVOR` 的索引不是 `id`；對手動態同一種東西多一層：外層鍵是對手的 `key`，照那一家的 `state.rel` 只抽 `RIVAL_NEWS` 那一層（空層才往下退），旗標鍵是「L層:索引」。那一層整池念過就清掉那一層的旗標、從頭再輪，所以一層念完一輪才重來（`test/contract/menu-pages.test.mjs`）。**濾完只准 `pick()` 一次** —— 重抽會多消耗亂數，整場位移（`test/contract/news-flavor.test.mjs`、`test/unit/news-repeat.test.mjs` 各檢查一邊）。人才虹吸、起飛、曙光的業界動態那三池不走這個旗標，走 `pickFresh`（下一列） |
| `state.lineSeen` | 「同一句用過不再抽」的旗標：`derive.mjs` 的 `pickFresh` 記「池名:句子」，唸過的那一句不再推。抽法跟 `pick` 一樣（同一下亂數、同一個位置），抽到唸過的往後找第一句沒唸過的；整池都唸過，帶 `cycle` 的那一池清掉自己的旗標、從抽到的位置重來（一池念完一輪才重印），不帶的就不推（人才虹吸、起飛、曙光的業界動態一場一次）；給了 `at` 就不抽亂數、從那個位置往後找（共管批准程序那一階領先太多的停滯照季數輪）；事故那一則也走它，整級都演過才重演，標了 `lv` 的那幾則能力不到那一級不抽（`test/contract/news-once.test.mjs`） |
| `state.regNewsAt` / `regNewsDir` | 監管那兩句的冷卻：同一個方向隔四季才再印，方向反轉不受拘束（`test/unit/news-repeat.test.mjs`） |
| `state.publicSeen[i]` | 輿論事件每一則演過幾次，鍵是 `PUBLIC_EVENTS` 的索引（`Object.create(null)`）。`opinion.mjs` 的 `publicEvent` 在 `pick` 之後讀它選版本、演完加一：第 n 次用「原本那一版接 `again`」的第 n 版畫頁，版本用完不畫頁、結算頁印一行；選版本不抽亂數（`test/contract/repeats-triggers.test.mjs` R1） |
| `state.testified` | 公開呼籲裡作證過幾次（選單第 2 項，車庫那一格叫「到國會作證」），`actions.mjs` 作證那一支跟 `hardAppeals` 同一行加一。只有字讀它：同一支的結算句 `testifyLine`（照次數走梯子：第一次、第二次、第三次、第四次以後各一句）與第一次那一季多印的那一行（憲章頁後來引的那一句）、`events/rival-covenant.mjs` 的 `cov_l1`（0 次那一版不寫成玩家的原話）、`grace.mjs` 聽證會那一頁的通用版、`storylines/fate.mjs` 講稿那一句（這兩處 0 次那一版不寫成你上過聽證會）與 `storylines/patron.mjs` 的磐石來信（沒公開過事故報告的局，`hardAppeals` 比它多讀公開呼籲那一支，否則讀作證那一支；`echo-anchors.test.mjs` E1）；磐石與瑞德的門檻讀的是 `hardAppeals`（R3、R10） |
| `state.oracleHeld` | 按住發表會幾次，`storylines/oracle.mjs` 延後發表那一支加一，同一檔的 `heldLine` 照它換結算句：第一次、第二次、第三次以後（R4） |
| `later(state, turns, id, data)` | 排一個 `turns` 季之後回來的後續，到期由 `runPending` 處理。`state.pending` 是還沒到期的。**查不到的 id 靜默跳過** |
| `state.accordAsked` / `accordRefused` | 共管到 100 的簽署事件，`storylines/accord.mjs` 的 `accordAsk` 與不簽那一支寫。`accordAsked` 是第一次問的那一季的 `turn`（0 是沒問過），問過就不再問：公約失效之後再推到 100 直接簽。`accordRefused` 是選了不簽：共管那一條的每個入口（行動的 `unlock`、`dawn.mjs` 的 `accordOpen`、`accordTick`、階段戲與談判事件、保險絲）、`loop.mjs` 的 `autoChoice`、儀表板的 `pactRow` 與 `sim.mjs` 的 `simGames` 都讀它，入口讀在抽亂數之前。拒簽之後進度不歸零（`test/unit/accord.test.mjs`） |
| `state.accordPeak` | 共管協議推到過的最高值，`derive.mjs` 的 `clampAll` 寫、`dashboard.mjs` 的 `pactRow` 讀：推過的進度回到 0，協議那一行照畫（`test/contract/dash-bounds.test.mjs` B2） |
| `state.stallSaid` | 推動共管停滯那一句每一格印過幾次：`storylines/accord.mjs` 的 `stallLine` 寫也讀（鍵是 `STALL_WHY` 那一格的 `key`、`Object.create(null)`，第一次停滯才建），照它在那一格的幾版之間輪（監管那一格兩版）。只有畫面讀：選哪一格由 `stallWhy` 照算式挑，不抽亂數、不動數值（`test/contract/accord-gate.test.mjs` R5～R7） |
| `state.haltAsked` / `haltReal` | 第 41 條的通報，兩個都由 `storylines/accord.mjs` 的 `jointHaltEvent` 寫。`haltAsked` 是送出通報的那一季的 `turn`（0 是沒送過），同一檔的 `haltAlert` 與 `watchDawn`（曙光計畫在聯合監測裡那一擲）讀：送過就不再送，一場一次，四家與曙光計畫共用這一次。排了通報、同一季稍後公約失效的，`jointHaltEvent` 只清掉 `jointHalt`：不演、不記 `haltAsked`（這一場的那一次留著，再簽回來還送得出去），被排的那一家這一季沒事。`haltReal` 是那份通報是不是真的（送出那一刻擲，三成是誤判，玩家看不到），`jointHaltEvent` 自己讀（轉了套哪一份效果、不轉的話那一家走不走到終局）、`endings.mjs` 的 `UNITED` 評語讀。送過之後，對手嚴重那一擲改走 `haltAuto`：`economy.mjs` 的 `tickRivals` 當下照履約度擲、停下了就推一則業界動態，不演頁、不推 `haltWho`、不記時間線（`test/contract/joint-halt.test.mjs`） |
| `state.dawnWatch` / `drillSeat` | 兩個都由 `storylines/accord.mjs` 那幾個選項的效果宣告（`set`）寫。`dawnWatch`：談判那一則國防豁免（`talkDefense`）第 1 項頂回去寫 true，`derive.mjs` 的 `dawnWatched` 讀（簽約中而且是 true，曙光計畫就在聯合監測裡）。`drillSeat`：第 41 條演練（`pactDrill`）三項寫 `'seat'`（補了第三班、公開演練報告）或 `'gap'`（明年再談），`''` 是沒演練過；`accord.mjs` 的 `haltAskPage`（抉擇頁多一段）與 `turnKey`（空窗而通報是真的，能力回退減半）讀（`test/contract/joint-halt-reach.test.mjs`） |
| `state.selfAsked` / `selfHalt` | 第 41 條按在你身上那一份。`selfHalt`：`actions.mjs` 的紅隊演練寫（第 41 頁那一句印出來、簽約中、這一場還沒送過），`storylines/accord.mjs` 的 `selfHaltEvent` 讀、清掉（同一季稍後公約失效的，只清掉、不演、不記 `selfAsked`）。`selfAsked`：`selfHaltEvent` 寫送出的那一季的 `turn`（0 是沒送過），紅隊演練讀：送過就不再排，一場一次（`test/contract/joint-halt-reach.test.mjs`） |
| `state.rtLast` / `rtCrew` / `rtOpen` | 紅隊那一線的狀態。誰寫：`actions.mjs` 的紅隊演練寫 `rtLast`（那一季的 `turn`，-1 是沒做過）；`events/event-pack-3.mjs` 心理評估那一則（`redteam_burnout`）第一、三項的 `set` 寫 `rtCrew`（`'rotate'` 輪調、`'out'` 一線標註移到外包商，第二項不寫）；公開紅隊大賽那一則（`public_redteam`）三項的 `set` 寫 `rtOpen`（第一項 `'open'`、第二、三項 `'shut'`）。誰讀：`rtLast` 是長明拜訪第一格的「上一季」；`rtCrew` 是紅隊演練（`'rotate'` 減的安全債 ×0.7）與工會、辭呈兩段回聲（`'out'`）；`rtOpen` 是紅隊那一項說明「報告是公開的」那一句（要是 `'open'`，沒演過那一則不算）。做過幾次讀 `memory.mjs` 的 `rtDone`（`test/contract/redteam-state.test.mjs`） |
| `state.treatySigned` / `treatyCd` / `treatyFails` / `treatyMembers` / `treatyCap` | 業界安全協定的五個欄位。`treatySigned`：第一次簽成寫 true，之後同一項換成維持協定（`second`，選單走 `shapeOf`）；`storylines/reid.mjs` 也讀。`treatyCd`：破局那一支寫 3、協定的 `can` 讀、`economy.mjs` 的 `decayQuarter` 每季減一 —— 第 N 季破局，第 N+3 季才能再談。`treatyFails`：一整場破局幾次，第一次協定與維持協定的破局都加一；失敗句梯子 `TREATY_BREAKS` 一整場一條，照它讀第幾格，超過格數停在最後一格。`treatyMembers`：協定現在的成員（家的 key）：第一次簽成寫簽的那幾家，維持協定時第一次簽的照 `state.rivals` 的順序接進來，破局退出的拿掉；續簽與破局的結算句、破局挑退出的家讀它（簽成之後先從成員挑，挑到的不是成員印拒絕加入）。`treatyCap`：第一次簽成那一季的能力，續簽不更新；續簽說明梯 20 那一層讀。這兩欄只給字讀（`test/contract/treaty.test.mjs`） |
| `state.safetyGift` | Signatory 第三級答應那一刻記 true（`events/rival-covenant.mjs` 的 `deal`）；`loop.mjs` 在同一季對手事件之後叫 `safety.mjs` 的 `checkSafetyChain`，那一次不看點數直接演安全研究鏈的下一頁，然後清掉；鏈走完了只清旗標（`test/contract/trades.test.mjs`） |
| `state.alignCut` | 答應長明的交易扣的對齊效率合計：`events/rival-changming.mjs` 的 `deal`（`derive.mjs` 的 `cutAlignEff`）寫，`alignEff` 讀 |
| `state.taipeiPhase` / `taipeiDeclined` / `taipeiLean` | 台北自己的兩期，只有 `storylines/taipei.mjs` 寫：`taipeiPhase` 接受到第幾期（0／1／2；`derive.mjs` 的 `taipeiPhaseOf` 讀，擴建、維運、事故、破產那幾處讀它，Asante 與 Halvorsen 台北版的條件也讀：接了第二期之後兩位都不來）、`taipeiDeclined` 拒絕的是第幾期（拒絕過就不再問）、`taipeiLean` 第一期那一頁出現那一季算力低於 23（Halvorsen 台北版讀）；前兩個另有 `roster.mjs` 的 `taipeiPreProof` 讀（兩個都是 0 就是證明之前，招募走台北那一份）（`test/contract/taipei-line.test.mjs`、`taipei-recruit.test.mjs`） |
| `state.taipeiAhead` | 台北證明那一季能力領先還活著的 Heliacal／Signatory 較強那一家 ≥ 1 點（`AHEAD_LEAD`）：只有 `storylines/taipei.mjs` 的第一期寫（演抉擇頁之前，接受拒絕都記）；同一檔第一期那兩頁（抉擇頁的標題、金框那一頁內文第一句）與 `legends.mjs` 的 `aheadPage`（Halvorsen 台北版那三句，幾季後才讀）讀，不到讀原句。只有字讀它（`test/contract/origin-gates.test.mjs` G20） |
| `state.legendReady` | 這一局條件成立過的傳奇：`{ 傳奇的 id 或 'reid': true }`，只寫 true。`legends.mjs` 的 `markReady` 寫，`checkOtherLegends`（`legendReady`）與 `storylines/reid.mjs` 的 `checkLegend`（`reidReady`）每季一開頭呼叫，在名額、早期阻尼與 turn 16 的閘之前 —— 名額滿照記。`missed.mjs` 讀：記過的（或終局成立的）不念錯過句（`test/contract/legend-miss.test.mjs`） |
| `state.legendMet` | 這一局到來過的人物：`{ 傳奇的 id、'reid' 或 'sanjay': 到來那一季的 turn }`，收或不收都記。`legends.mjs` 的 `personAsk` 在演抉擇頁之前寫（任何 state 改動與 `fx` 之前），`checkOtherLegends` 的彩虹級那一圈與池子、`storylines/reid.mjs` 的 `checkLegend` 讀：記過的這一局不再來；`events/event-pack-3.mjs` 的 `lost_middle` 也讀：Sokolov 來過的局那一則不進池。名額照 `legendCount`，只數收下的（`test/contract/people-cap.test.mjs` C3） |
| `state.timeline` | 玩家可以回顧的成就時間線，用 `tl(state, kind, text, note, real)` 寫入；`real` 為真的那一筆寫到真實人物的虛構情節：那一筆照一般的畫法，它所在的那一頁頂上印一行灰字聲明，那一行算進分頁（`timeline.mjs`） |
| 每季結尾要 `clampAll(state)` | 要在算風險與結局之前，否則屬性會漏出 0~100（例：`talent` 跑到 104）。`test/unit/clamp-all.test.mjs` 掃每一個有範圍的欄位 |

### 四家對手的關係軌用的欄位（`state-fields.test.mjs` 檢查沒有人讀的欄位，但只檢查得到純量）

| 欄位 | 形狀 | 誰寫 | 誰讀 |
|---|---|---|---|
| `origin` | 開局的 `key`：`hangzhou` / `garage` / `taipei` / `defense` | `newGame()` | 以開局為鍵的表（哪幾張：`origin-gates.test.mjs` 的 G15 從匯出走、照鍵與它列的那一份名字找出每一張）與查它們的那幾支（地位名字的 `stageName`：儀表板標題列、行動選單地位那一行、升階那一頁、時間線那一項；選項換字的 `optionItems` 與 `choiceEvent`、考據換字的 `refOf`；`*_ORIGIN_WORDS` 在畫的那一刻查：內文與標題的函式、`testifyLine`／`paperLine`／`appealPage`、行動選單說明梯子的 `swapLines`、`phaseLine`、`setbackLine`、`flavorText`、`publicTitle`、`levelBody`、`followupKicker`、`leakPage`、`milestonePage`）；業界動態讀開局的那幾則（`FLAVOR` 的 `when`）與金框 `twoSigma` 那一處回聲；`storylines/taipei.mjs` 的 `taipeiLine`（台北以外的開局第一行返回）與 `derive.mjs` 的 `taipeiPhaseOf`、`trainPrice`；`roster.mjs` 的 `taipeiPreProof` 與 `candidates`（台北那一格的母體多 `TAIPEI_ROSTER`）；`intro.mjs` 的開場那一頁 |
| `rel` | `{ helion, changming, aurelian, covenant }` → 0~3，**等級的權威**，只升不退 | `rivals.mjs` 的 `rivalEvent`（升級格演完 +1；第三級要玩家答應） | `relLevel` / `alliedTag`、驅動器的鍊式判定、資訊頁 `rivalScreen`、結算頁（`aftermath.mjs`） |
| `relCd` | 每家一個冷卻季數 | 驅動器演完一格 | 驅動器逐家判 |
| `relTrades` | 每家停在第二級時來拜訪過幾次，最多兩次（`VISIT_MAX`） | 拜訪格演完 | 驅動器決定給第幾次的格、結算頁的帳（到了上限，演過幾格那一項接 `VISIT_TOP`） |
| `relPlays` | 每家演過幾格（升級格與拜訪格都算，拒絕的也算）；開局沒有這一欄，第一次演的時候建（沒有原型） | 驅動器，每演一格加一 | 結算頁帳上演過幾格那一項（標籤是 `aftermath.mjs` 的 `PLAYS_LABEL`，`playsWith`） |
| `relAt` | 每家 `{ 級: { turn, y, q } }`：升到那一級那一刻 `state` 上的 `turn` / `year` / `q`，不從 `turn` 換算 | 驅動器，`rel` +1 的同一刻（拜訪格不寫；第三級沒答應不寫） | 結算頁的「第 N 季 · YYYY Qn」，N 是 `turn + 1`；結算頁排走到第三級的先後（`relAt[key][3].turn`）；長明第二、三級的年紀那一句 |
| `relGave` / `relGot` | 每家 `{ 欄位: 帶正負號的累計 }`：你付出去的／它給你的。資金、算力、能力、對齊、人才、信任、董事會往上進 `relGot`、往下進 `relGave`；安全債反過來 | 驅動器，升級格與拜訪格演完量 `choiceEvent` 前後的差（含 `clampAll` 與 `weighOutcome`；快照先照 `clampAll` 收過，演之前就超出邊界的那一段不算；第三級沒答應照記）。`RIVAL_FOLLOWUPS` 不經過驅動器，不進帳 | 結算頁的帳 |
| `haltWho` | 第 41 條玩家每轉一次鑰匙推一筆被轉那一方的鍵：四家是那一家的 `key`，曙光計畫是 `'dawn'`；自動暫停不推 | `storylines/accord.mjs` 的 `jointHaltEvent`：選了轉鑰匙那一支（`turnKey`，鍵由 `haltKey` 給） | 結算頁：第三級那一家在獨特層的段落分「按的就是它」與其餘兩支 |
| `osOpen` | 開源提案四個選項與 Antecessor 第二級交易的累計點數 | `storylines/opensource.mjs`；`events/rival-aurelian.mjs` 的 `deal`（第二級那兩項） | Antecessor 的 `relScore` |
| `osPicks` | 開源提案每一次選的那一項的 `value`，照次序 | `storylines/opensource.mjs` 的 `openSourceEvent` | 同一檔的 `openSourcePage`（第二、三頁印上一次選了什麼）、Antecessor 第二級（含 `'full'` 的那一版字）、`core/tables.mjs` 的 `stageOpened`（有一筆以上就是答過開源提案；地位名字的每一個讀者都傳它給 `stageName`，`openSourceEvent` 答之前也讀它） |
| `lastLicense` | 這一季入帳的授權收入（`licenseRevenue` 那一筆）；`newGame()` 不給這一欄 | `economy.mjs` 的 `settleCashflow` | 同一檔季末的 `rollRevenueWindow`（推進 `licHist`） |
| `licHist` / `licQ` | 最近四季的授權收入／它們的平均；`newGame()` 給 `[]`／`0`。推出產品的一次性進帳不進來（那一筆只進 `revHist`／`revQ`） | `economy.mjs` 的 `rollRevenueWindow`，季末結算的最後一步 | `valuation()` 的營收那一塊（`licQ` 是 0 的時候讀 `licenseRevenue`），經它推 `valTier` |
| `valTier` | 估值走到第幾階，0~3，門檻是 `VAL_AT` | 驅動器，鍊式一次 +1 | Heliacal 的 `relScore` |
| `reckless` | 布林：沒有對齊與可解釋性團隊的玩家。`state.turn` 12 起（`RECKLESS_FROM`，結算頁的第 13 季起）「對齊與可解釋性研究」按過 0 次（`state.acts.align`）就是 true，按過一次就回到 false；`newGame()` 是 false。同一個次數 Signatory 的 `relScore` 也讀：加 6 × min(次數, 10) − 30 | `memory.mjs` 的 `recomputeReckless`，`loop.mjs` 每季在行動結算之後、`tickEconomy` 之前呼叫：中途開始按，同一季後面的格就讀一般版，演過的格不回頭 | 長明三格升級、長明拜訪第一則、Antecessor 第二級的兩版字 |
| `rivalLast` | 每家最近一則新聞的純文字 `{ turn, text }`，不帶顏色碼與名字 | `economy.mjs` 的 `tickRivals`：事故、解散、動態與第 41 條的自動暫停（`HALT_AUTO_NEWS`）四處；完整開源那一季 Antecessor 的回應：`economy.mjs` 的 `osReplyNews`（`storylines/opensource.mjs` 呼叫） | 資訊頁 `rivalScreen` 印一行灰字 |
| `rivals[i].hostile` | 對手物件上的布林，`newRivals()` 不給這一欄 | 寫 true 的兩處：`actions.mjs` 的全面揭露（還活著的每一家）、`storylines/accord.mjs` 的 `jointHaltEvent` 選了轉鑰匙（被轉的那一家）。寫回 false 的是 `actions.mjs` 業界安全協定簽成與維持協定那兩支（簽的那幾家） | `relScore` 扣 `HOSTILE_PTS`、協定的簽署機率 |
| `rivals[i].pushes` | 對手物件上的整數，`newRivals()` 不給這一欄 | `storylines/accord.mjs` 的 `pushRival`：簽約之後推回那一家的激進度一次加一 | 同一支：照次數輪流印 `PUSH_NEWS` 那一家的兩句（第 1、3、5… 次印第一句） |

物件型欄位（`rel` / `relCd` / `relTrades` / `relPlays` / `relAt` / `relGave` / `relGot`）用括號寫法（`state.relCd[k] = 2`）那條測試挖不掉，純寫入照樣算「有人讀」—— 有沒有真的讀者要自己看。

---

## 版面規則

**`paint()` 是從上面砍的，不是從下面。** 這是這個專案最陰險的一種壞法：

```js
const rows = termRows() - 1;
if (ls.length > rows) ls = ls.slice(ls.length - rows);   // core/term.mjs
```

一個畫面只要超過列數 − 1 行，最上面那幾行就會**安靜地消失** —— 不捲動、不報錯、沒有任何徵兆，
而且在寬終端上測起來完全正常。按「項數」分頁（假設每項 1.4 行）的畫面正好會撞上它：
金框與彩虹框一個佔六行，24 列的終端上被砍掉 21 行。
所以**每一個自己算分頁的畫面都要按行數算，不能按項數猜**，而且要加進 `--audit` 的高度檢查
（`audit.mjs` 的 `timelinePagingNote` 可以照抄）。用 `paged()` 的不用擔心。

| 規則 | 檢查它的測試 |
|---|---|
| 沒有任何一行超過版面寬度（行動選單 / 選單的說明行 / 狀態條 / 金框 / 結局頁 / 傳奇銘牌）；選單的說明行照版面寬度折行、一個字都不截 | `layout.test.mjs` · `ending-layout.test.mjs` |
| 遊戲說明：每一個解鎖段只在自己的條件成立時印（同一條條件的段一起開）、標題畫面印基底段（`onTitle` 是 `false` 的除外）與提示行、局中不印提示行、四個開局同一頁；兩行的段一行一行折；46 欄不超寬、每段不超過它的行數上限、標題畫面本文 12 行以內；能力等級表從本文之後的下一頁開頭、只印名字；頁上沒有金額。選行動的鍵、推出產品、董事會、就緒、爭議決策五段在、條件與順序照表（就緒那一段跟儀表板的就緒那一格同一道閘 `readinessShown`；爭議決策那一段局中一定印、標題畫面不印）；目標那一段寫遊戲在哪一年結束，開場的目標行與 README 那一句跟它同一句；`riskSeen` 之前印的段不寫安全債 | `layout.test.mjs`（「遊戲說明」那三條）· `rules-sections.test.mjs` R1～R5 · `origin-hangzhou.test.mjs` N6 |
| 小終端上資金／能力／對齊（畫協議那一行的局連協議）都還在，選單整幀不超過列數 − 1 行。行動選單不到 28 列省掉行動描述，還放不下就讓行：差幾行讓幾行，依序是選項上面的空行、選項下面的空行、提示行、儀表板最後那一條分隔線 —— 全開 14 項時 24 列讓 1 行、22 列讓 3 行，畫協議那一行的局 24 列讓 2 行、22 列讓 4 行（提示行不見時 q 照樣能用） | `layout.test.mjs` · `action-tiers.test.mjs` · `dash-bounds.test.mjs` |
| 建議的終端大小是 `rules.mjs` 的 `TERM_SIZE`（98 欄 × 50 列）：98 欄是版面寬度到頂（`screenW` 96）的那一個、`--audit` 在那個欄數不超寬；50 列是全開 14 項的行動選單、最滿的儀表板一行都不丟的最小值。說明頁 terminal 那一段與 README 那一句寫的就是這兩個數 | `terminal-size.test.mjs` |
| 風險與落差在 L2 之前**整欄不畫**（`derive.mjs` 的 `riskShown`），`statusStrip` 的犧牲順序因此照欄位名不照索引 | `risk-reveal.test.mjs` · `strip.test.mjs` |
| 印出來的對齊夾 100、落差是能力減夾過的對齊再夾 0、能力往下取到小數一位（`derive.mjs` 的 `alignPrinted`／`gapPrinted`／`capPrinted`，儀表板、狀態條、結局頁都讀這三支；狀態、`levelOf` 與風險式不動）；協議那一行揭露前不畫、推過回到 0 照畫、header 的預算不丟它 | `dash-bounds.test.mjs` · `claimed-numbers.test.mjs` C9 |
| 結算句印夾過上下界的實際差；到頂或到底照 LEDGER-zero 印 | `ledger-shown.test.mjs` B1（夾過上下界的差） |
| `statusStrip` 空間不夠時**丟掉整個欄位**、不截斷數字（截斷會變成「估值 $32…」），而且就緒度永遠留著 | `strip.test.mjs` |
| 被犧牲掉的那兩欄在完整儀表板上另有一行 | `strip.test.mjs` |
| 全形寬度算 `displayWidth()` 不算 `.length`、`fit()` 不切半個全形字 | `util.test.mjs` |
| 版面測試跑在它以為的寬度上（`fixTerm` → `syncW()` → `screenW`） | `layout.test.mjs` |
| 結局頁與稽核共用同一份渲染 | `ending-layout.test.mjs` |
| `tools/mutate.mjs` 每一筆 `from` 在它的檔裡找得到 | `mutate-anchors.test.mjs` |
| 公信力那一行寫的跟公式扣的是同一件事 | `credibility-text.test.mjs` |
| 查看資訊的「對手」頁：44 與 96 欄沒有一行超寬、motto 折行不截斷、分頁照最高那一塊算、`--audit`／`--preview` 底下整頁畫完就返回；每一頁標題底下一行圖例（`RIVAL_LEGEND`）、Signatory 好感底下一行（`SIG_NOTE`：對齊研究上選單之前一句，之後照按過的次數寫那一項還欠幾分、已經加到幾分或到頂了，第三級與解散不印）、長明那一列的標籤叫領先（`CM_LABEL`）、長明在最高那一檔而落差 5 以上審慎度那一句印 `CM_DEEP_LINE`；步調那一句除掉難度的係數再分檔，四個開局 × 四個難度的開局同一家印同一句、局中同一個步調四個難度同一句，審慎度那一句不看難度；對手的對齊與落差跟你自己那一格同一套閘（對齊等 `alignShown`、落差等 `riskShown`，之前那一段不印）與同一組顏色門檻（12／25，`dashboard.mjs` 的 `gapTint`，完整清單與擠成一行的清單都是；擠成一行的清單落差上畫面之前名字不上色） | `rival-screen.test.mjs` · `rival-legend.test.mjs` · `align-reveal.test.mjs`（對手那幾行的對齊）· `risk-reveal.test.mjs`（對手那幾行的落差、擠成一行的清單的顏色） |
| 多頁選單（時間線、你做過的事、對手頁）游標預設在下一頁、最後一頁在離開那一項；時間線（局中與結局之後）與你做過的事的兩個翻頁項固定佔第 1、2 項，用不到的那一項灰掉 | `paging-cursor.test.mjs` · `menu-pages.test.mjs` |
| 行動選單每一項一個鍵，鍵跟著行動走（照 `ACTIONS` 的順序：1～9、0、-、=、Backspace），還沒解鎖的行動那一個號碼空著、按了沒反應；h 查看資訊，Enter 不送出，↑/↓ 只讀說明；編號欄印那個鍵，Backspace 印 ⌫、Windows 上沒有 WT_SESSION 的舊主控台印 BS | `action-keys.test.mjs` |
| 灰項：游標停得上（↑/↓ 一次一格、不跳過）、Enter 與數字鍵選不到、停在上面照畫說明 | `select-disabled.test.mjs` |
| 深紅框 `crimsonBox` 只有曙光第一份簡報，跟金框 `goldBox` 同形（行數、每一行的字與顯示寬都相同） | `info-pages.test.mjs` |
| 彩虹框 `rainbowBox` 給 `always: true` 的傳奇（現在只有 `jdean`）與它在時間線上的那一格 | **沒有** |
| 沒有選項、沒有框的頁（`eventScreen`）弱化：沒有 ◆、kicker 不上色不加粗、標題白字不加粗、內文跟決定頁同一種白字；決定頁（`choiceEvent`、事故的「你要怎麼處理？」）與帶框的頁不動 | `info-pages.test.mjs` |
| 回聲寫時間詞走 `agoIn`，不寫死去年、上一季 | `echo-ago.test.mjs` |
| 寫「你做過什麼」的句子要在讀 state 的分支裡 | `assert-reads-state.test.mjs` |
| 金框的時間線第一句讀那一頁的標題（`events.mjs` 的 `frameTl`），要另寫一句的帶 `tlOwn`、那一句的詞在標題或內文裡；結局頁「這一局沒有發生」不列里程碑雙胞胎已經演過的那一則 | `same-page.test.mjs` S3 |
| 隨機抽字一律走 `pickFresh`（帶 `cycle`：整池念完才重來），不直接 `pick` 字串陣列；刻意重播的池子寫 `periodic: true`（`derive.mjs` 的 `periodic()` 標上並登記進 `PERIODIC`） | `news-once.test.mjs` O4、O5 |
| 說明梯子：一層的字可以是讀 state 的函式（`says()` 收，`fn.marks` 掛門檻那一次的兩行字）；回頭補那一層不寫次數（`mend` 是事件選項累積的側寫，不是按這一項的次數） | `echo-anchors.test.mjs` E2 |
| 季節字讀遊戲的季、原句那一季照舊 | `season-words.test.mjs` |
| 家數接量詞寫兩家（事故揭露、全面揭露那兩句讀還在的對手） | `prose-facts.test.mjs` |
| 虛構人物不掛 2026 年以前的真實獎項，字裡也不寫（`src/` 沒有寫死的年數；圖靈獎只在真人那一檔或接 2026 以後的年份） | `prose-facts.test.mjs` |
| 考據：現實的事一題一句正本，在 `refs.mjs` 的 `FACTS`；考據行與本文用 `fact('題目')` 接，別處不另寫一種說法 | `refs-facts.test.mjs` RF |
| 開局變體表：每一張表台北那一格要齊，或寫 `SAME`（讀通用版是有意的）；車庫、國防部讀通用版 | `origin-words.test.mjs` H15、H2 |
| **自己算分頁的新畫面** —— 只有你加進 `--audit` 才有保護 | **沒有** |
| **寬度上限**：`screenW` 宣告值 74，`syncW()` 把終端欄數減二、夾在 44~96 之間。所有敘事都要走 `core/util.mjs` 的 `bodyRows`（每一段折在 `screenW - 6`、縮排三格）；行首或縮排不同的走 `wrapRows`，寬度一樣是 `screenW - 6` | **沒有** |
| **`header(state, budget)` 用優先序裁切**：`add(priority, line)` 的 `priority` 越小越優先保留 | **沒有** |
| **選項的名字、`hint`、灰項理由與游標那一項底下的說明（`tag`）照欄寬截（`fit`）、不折行**；互動的選單上游標停著的那一項：名字放不下的那一列一停上去就是名字接提示（灰項接「✗ 理由」）的一串、名字是完整的，停住 `SCROLL_DELAY_MS` 再一格（`SCROLL_STEP_MS`）才動，那一串先滾，到尾巴停 `SCROLL_HOLD_MS` 跳回開頭，底下的說明一行一行接著滾；放得下的不滾、沒被游標選到的列照截、不加行。計時器只在互動的 `select` 掛：無人值守、`--audit`／`--preview`、輸入或輸出不是終端、正在收畫面都不掛，畫的是 `menuLines` 不帶第四個參數的那一幀；選定、離開、按 ← 回內文、Ctrl+C 都清掉，真的計時器 `unref`。ASCII 相容模式照樣滾：換符號是輸出時整串換的，所以游標停著的那一項先換成 ASCII 再量寬、再切（`asciiCursor`），整個詞一起換的 `Χρησμός` 切到一半也是換好的字、那一列不變寬；其餘的列照舊在輸出時換。截掉的字 `--audit` 不會列出來，要靠 `--preview` 看 | `menu-scroll-frame.test.mjs` SF1～SF4 · `menu-scroll.test.mjs` MS1～MS7 |
| **`paged()` 有兩條路**（↑ 上一頁 · ↓/Enter 下一頁 · q 跳到最後一頁，在最後一頁跟 Enter 一樣離開）：**互動時**是重畫迴圈，每次重算 `per`（終端可以中途被拉大縮小），從第三個參數那一頁進來（預設第一頁，`Infinity` 夾成最後一頁）；**`--sim` / `--audit` / `--preview` 走另一條**，不看第三個參數，把每一頁依序畫完才返回 —— 那一條不能省，稽核量的是全部的行，只畫第一頁的話它會以為內容變短了 | `choice-back.test.mjs`（從最後一頁進、按 q 跳到最後一頁） |
| 選項頁按 ← 回上一頁：一般事件、開源提案、事故、瀕臨災難、歷史級七頁（看不懂的方案、一場會面、神諭、磐石、共管簽署、第 41 條轉鑰匙、第 41 條按在你身上）、人物抉擇頁（`askPage`）的 `select` 帶 `back` 回內文，兩頁版面回內文的最後一頁、同頁版面是拿掉選項的同一頁。歷史級七頁與人物抉擇頁同一型：狀態條接內文，放不下先翻內文，選單上方只留 kicker 與框（看不懂的方案、一場會面、神諭、磐石四頁走 `core/term.mjs` 的 `storySelect`，共管簽署與第 41 條那兩頁走 `storylines/accord.mjs` 的 `askKey`）。結束選單（`postEnding`）在這一局有結算頁時帶 `back`，從結算頁的最後一頁重看，沒有結算頁就不帶。回來游標停在原本那一項，Enter 照舊（拔掉 Enter 的頁 —— 神諭、磐石也在內 —— 回來照樣不確認；沒有內文、不帶 `back` 的台北兩期、星際之門兩期、主動來信的招募也拔掉 Enter，提示行是「↑/↓ 看選項說明 · 請用數字鍵確認你的選擇」）。有 `back` 的選項頁提示行：拔掉 Enter 的是「↑/↓ 看說明 · 數字鍵確認選擇 · ← 回上一頁」，Enter 還在的（結束選單）是「↑/↓ 移動 · Enter 確認 · ← 回上一頁」。新的抉擇頁有內文就要帶 `back`，`--audit`／`--preview` 手寫的事件選單也要帶 —— 不帶只會安靜地少一條路、量不到那一句 | `choice-back.test.mjs` · `event-confirm.test.mjs` |

---

## 已知的粗糙處

誠實列一下，免得下一個接手的人以為是自己弄壞的。

| 是什麼 | 為什麼不修 | 踩到會怎樣 |
|---|---|---|
| **檔頭寫在 import 後面的檔，兩道 import 之間只寫了一兩行註解，R10（檔頭至少三行）就失敗** | R10 從檔案開頭往下略過空行與 import，數遇到的第一段註解有幾行；先遇到兩道 import 之間的註解，就不會再往下數檔頭。一道 import 寫成幾行都整道略過，所以超過 120 欄的名單在大括號裡換行就好 | 失敗時印的是兩道 import 之間那一段註解的行數，後面的檔頭寫了幾行都不算。那一段註解寫滿三行，R10 會通過，檔頭一樣沒有數到。要說明某一道 import，把註解寫在那一道的行尾或大括號裡面，R10 會連註解一起略過 |
| **稀有 × 稀有的回聲鏈在模擬裡判不出方向** | 兩邊都只有個位數百分比的出場率，取樣打不到 | 兩百多條鏈裡，`check-echoes 300` 每跑一次有個位數到二十出頭條列在「掛零但判不出來」（量過七次，每次的條數都不一樣），而且每次換一批，要靠 `--order` 的中位數人眼看。`safety_lead_quits ↔ exit_book`、`the_letter ↔ model_refuses` 雙向都寫了，四個事件在同一次 `--order` 裡各只有 3%~8% 的場次出現，兩個方向都會掛零，同一次跑兩邊一起掛零也有。`science_gift ↔ wiki_pause`、`redteam_burnout ↔ union_drive` 也是雙向都寫了 |
| **`board_seat` 要 `board <= 58`，模擬 AI 幾乎不會讓董事會掉到那裡** | 那是『模擬 AI 的偏誤』寫的那一件，不是內容壞了 | 經過它的回聲鏈也落在「判不出來」那一欄 |
| **內容檔偏大**：`event-pack-1.mjs`、`storylines/accord.mjs`、`event-pack-2.mjs`、`-3`、`historics/historics-1.mjs` 各一千多到兩千多行 | 幾乎是純資料，還讀得動 | 新的小事件進 `events/event-pack-4.mjs`（『目錄』的內容層那一段） |
| **排出去的後續查不到內文時沒有任何聲音** | `later()` 的 id 散在各池的 `fx` 裡，要把 `fx` 跑過才收得到 | `runPending` 對查不到的 id **靜默跳過** —— 排了不會回來，畫面上沒有徵兆；只少一則的話，`balance.test.mjs` 照樣通過。**沒有一條測試掃過全部的 `later()` id**，會紅的只有測試裡寫了 id 的那幾則（散在好幾支測試裡，有的排錯 id 也紅、有的只在內文被刪掉時紅）。其餘排出去的 id **沒有測試檢查** |
| **一個循環群組，4 個模組** | `events` 與它的內容檔（`event-pack-1`、`followups`、`accord`）；內容檔在載入時就呼叫 `effect()`，靠它是 function 宣告撐著。這個群組變大，`modules.test.mjs` 的棘輪那一條就失敗 | 要在裡面任何一個檔案的**頂層**加 initializer，先看『ESM 的三個地雷』(2) |
| **`memory.mjs` 的 `leaning()` docstring 是漂的** | 沒人修 | 寫回傳 `[{key, n, v}]`，實際是 `{key, n, d, v}` |
| **`audit.mjs` 與 `preview.mjs` 的清單是手寫的** | 靜態池子沒有通用的列舉方式 | 十處列在『加一個內容池或畫面要動的手寫清單』；有測試檢查的只有業界動態的出處（`news-audit.test.mjs`）、對手格的回聲探針（`rival-pools.test.mjs`）、結算頁的段落（`aftermath.test.mjs`） |
| **`refs.mjs` 的版面邏輯在 `audit.mjs` 裡有第二份** | 還沒收 | 兩邊必須一模一樣才量得準，但沒有測試檢查它們一致。`screens.mjs` 的 `newsRows()` 是同一個問題的正確解法（兩邊叫同一支） |

**寫檔案的時候小心換行**：

| | |
|---|---|
| Windows 上寫檔的工具 | 有的工具預設把換行寫成 CRLF，一次就能把整個 `src/` 翻掉：例如 Python 的 `io.open(p, 'w')`，要傳 `newline=''` 或用 `open(p, 'wb')` |

改完跑 `npm run check -- --fast`：換行那一項列出哪一個檔有 CR、第一個在第幾行。`.gitattributes` 會在 commit 時正規化回 LF，
但工作區會先亂一輪。

| 工具本身的坑 | |
|---|---|
| `node --test` 在管線下走 spec reporter | 不輸出 TAP 的 `not ok`。要明細就指定 `--test-reporter=tap`，數量讀 `# fail N` |
| Node 24 的 `node --test <目錄>` 不會遞迴 | 要給 glob，或什麼都不給讓它自己找 —— `package.json` 的 `test` 給的是三層的 glob（`test/unit`、`test/contract`、`test/regression` 各一個 `*.test.mjs`）；什麼都不給的話 `test/helpers.mjs` 也會被當成一條算進去 |

---

## 句子怎麼寫

**不要讓沒有生命的東西當主詞去做只有人或動物會做的動作，寫回實際上發生了什麼。** 文件、註解、測試的名字、斷言與工具印的字都照這一條；`src/` 裡玩家讀得到的字照 ADDING-CONTENT『文風』。
為什麼：Clark et al. (2026) 在第 3.1 節寫道：

> We count the instances of inanimate subjects used with active verbs that typically take only animate subjects.
> Examples include “is_file() swallows that and returns False” and “Puzzle patterns where this asymmetry bites”.
> Such sentences violate a selectional restriction (Chomsky, 1965) on which verbs typically take which subjects.
> They can be understood as personification or metonymy (Lakoff and Johnson, 1980),
> but readers use animacy as a cue during parsing (Trueswell et al., 1994),
> and without additional context, a mismatch may elicit a P600 response
> associated with reanalysis (Kim and Osterhout, 2005; Kuperberg, 2007).

主詞沒有生命、動詞卻是生物才做的動作，兩邊對不上。
沒有別的上下文時，讀的人可能要重新分析這一句的結構。
在這個倉庫裡還多一層：「擋」有時候是測試失敗，有時候是少印一行字，有時候是選單上不能選，讀的人要回頭讀程式才分得出是哪一種。

| 不寫 | 改寫成 | 例 |
|---|---|---|
| 守、盯 | 檢查 | 「這一條守兩邊一樣」寫成「這一條檢查兩邊一樣」 |
| 擋、抓、攔、放過 | 會失敗、照樣通過、列出、不印 | 「型別檢查抓不到」寫成「型別檢查照樣通過」 |
| 講、說、宣稱、點名、叫你 | 寫、印、列、寫名字 | 「訊息叫你跑 `npm ci`」寫成「訊息寫著要跑 `npm ci`」 |
| 認、懂、問、知道 | 比對得到、格式不對、呼叫、讀 | 「問幾次都同一個答案」寫成「呼叫幾次都回傳同一段字」 |
| 吃、吞、咬、抄 | 傳給、刪掉、用到、不印出來、出錯、另寫一份 | 「eventScreen 吃的物件」寫成「傳給 eventScreen 的物件」 |
| 管、負責、住在、記得、記著、瞎 | 只處理、影響、寫在、存、寫著、沒測到 | 「探針瞎了」寫成「這一條等於沒測」 |

主詞是人的時候照寫。主詞是放字的地方也照寫：「名字只寫那一件事」。「看」當「讀」或「取決於」用，照寫；遊戲印出選單等玩家選，可以寫「問」。
這一條沒有測試檢查，靠 code review 讀 diff。
出處：Clark, T. H., Martin, M. B., & Mahowald, K. (2026). Why is AI-generated language so hard to understand? arXiv. <https://arxiv.org/abs/2610.29162>

---

## 用語表

測試紅的時候、工具與帶旗標跑印出來的字裡，與原始碼的註解裡，這份專案自己的詞。一個詞一行，細節在最右那一欄指的地方。從「能力等級」到「選了無償」是遊戲裡的東西（排在最後的「緊繃」「選了無償」是遊戲裡的狀態，只有模擬才數、才印）；從「T」到「快照」是測試與工具的；「作者定的數」「作者定的字」「設計定的」是註解裡的。

| 詞 | 是什麼 | 在哪裡看得到、定義在哪 |
|---|---|---|
| 能力等級（L0～L10） | 能力（`state.cap`）每 10 點一級，L0 到 L10，每一級有一個名字與一句描述。測試名開頭的 L 接數字，也可能是那一支檔自己的測試代號（看它的檔頭） | `src/core/levels.mjs` 的 `LEVELS` 與 `levelOf`；`node agi-race.mjs --levels` 每一級一段；『數值規則』的能力等級與起飛那一小節 |
| 那一格 | 一個開局。開局選單上每一個開局各是一格，「台北那一格」指的是開局選台北的那一種局 | `src/state.mjs` 的 `COMPANIES`（`key` 寫進 `state.origin`）；『目錄』的開局的內容放哪裡那一小節 |
| 金框 | 大事件，`HISTORICS` 的一則：一局先抽一份名單，名單上的條件成立才有機會演；標題畫在金色的框裡，所以這樣叫。傳奇到來那一頁與幾條故事線的大抉擇頁也用同一種框 | `src/historics/`；`src/core/term.mjs` 的 `goldBox`；ADDING-CONTENT『歷史級金框』 |
| 雙胞胎 | 寫同一件事的一則大事件與一個能力里程碑：里程碑好的那一版演過，結局頁列這一局錯過的大事件時就不列它 | `src/missed.mjs` 的 `TWINS`；『版面規則』那張表寫金框時間線那一列 |
| 彩虹框 | 框線與字一格一格換顏色的框，給條件一成立就一定會來的那種傳奇：到來那一頁與時間線上那一筆 | `src/core/term.mjs` 的 `rainbowBox`；『版面規則』那張表彩虹框那一列 |
| 彩虹級 | 帶 `always: true` 的傳奇：條件一成立就一定來，不受名額與機率影響 | `src/legends/legends.mjs` 的 `checkOtherLegends`；`node tools/check-legends.mjs --all` 印的那一欄 |
| 灰項 | 選單上畫成灰色、現在按不下去的那一項：游標停得上、讀得到說明，名字後面接「✗」與理由 | `src/core/term.mjs` 的 `select`（`disabled` 與 `reason`）；『版面規則』那張表灰項那一列 |
| 說明梯子 | 行動選單上一項的說明照現在的能力一層一層換，每一層從一個能力門檻起；玩家過去的選擇累積夠了，那一層可能換成寫他是哪一種人的那一句 | `src/memory.mjs` 的 `says`；ADDING-CONTENT『行動與說明梯子』；`--levels` 的「梯子」那一欄寫「梯」接數字，是第幾層從那一個能力起 |
| 側寫 | 這一局的玩家是哪一種人：每一個選擇照它實際動了哪些數推成幾種傾向，一種記一個次數（不是照選項的文案） | `src/memory.mjs` 的 `marksOf` 與 `state.marks`；ADDING-CONTENT『讀得到玩家做過什麼』；`--sim` 印的「選擇側寫」 |
| 回聲 | 因為玩家之前的某一個選擇才印出來的那一段字 | `src/memory.mjs` 的 `echo`；ADDING-CONTENT『讀得到玩家做過什麼』 |
| 回聲鏈 | 一對事件：後演的那一則讀得到先演的那一則怎麼選；先演的那一則選過，後演的那一則比較容易抽到 | 後演那一則的 `after`、`src/events.mjs` 的 `afterBoost`；`node tools/check-echoes.mjs` 量鏈在模擬裡觸發得到 |
| 換字 | 同一處的字照這一局的開局換成那一個開局的版本，查不到就讀原字；表是一個模組一張的 `*_ORIGIN_WORDS`（開局 → 短鍵 → 字），事件選項另有 `labelBy`、`tagBy` | 『目錄』的開局的內容放哪裡那一小節（以開局為鍵的表那一列與底下那張產的表） |
| 地域字 | 只有照美國寫的那一版才說得通的字（國會、聯邦這一類）：開源版與台北版畫出來的字裡不准有 | 『目錄』的開局的內容放哪裡那一小節，以開局為鍵的表那一列：清單在「檢查它的」那一欄列的測試裡 |
| 陣營字 | 把政治分成兩邊的說法（兩黨、朝野這一類）：開源版與台北版的新字裡不准有 | 同上 |
| 緊繃 | 一季選行動之前，帳上的錢不到訓練一次價錢的 1.6 倍；每一局都數，選了行動才算一季（遊戲的字讀的是有沒有過，`src/memory.mjs` 的 `ranTight`）。「資金緊繃度」與「緊繃%」是模擬裡這種季佔全部季的比例，「各級緊繃比例」照那一季的能力等級分開算 | `src/loop.mjs` 數 `qTight` 的那幾行；`--sim` 與 `tools/balance.mjs` 印的；『數值規則』的平衡基準那一小節 |
| 選了無償 | 兒童癌症那一則選了不收錢的那一項（`state.cancerGift` 是 2）；`--sim` 那一行數的是這種場次 | `src/sim.mjs` 印的那一行；`src/storylines/cancer.mjs` 的 `CANCER_EVENT` |
| T | `TRACE=1` 帶 `--sim` 跑時，每一季印一行，開頭的 T 接 `state.turn`：開局那一季是 0，每過一季加 1 | `src/loop.mjs` 印那一行的地方 |
| Δ | 同一行的 Δ：上一季整季的能力變化（`state.deltaQ.cap`）。那一行印在這一季寫 `deltaQ` 之前，讀到的還是上一季的 | 同上 |
| 探針 | 為了畫某一頁、掃某一種說明而特地造的一份遊戲狀態，測試與 `--audit` 都用 | `test/helpers.mjs` 的 `makeState` 與 `allTagRows()`；`src/audit.mjs`；『檢查與測試』的測試那一段（探針的覆蓋率那一列） |
| 骨架 | 原始碼的字串內容與註解換成空白之後剩下的程式碼，行號與欄位對得上原始碼；風格規則那幾條判在它上面 | `tools/classify.mjs` 回傳的 `code`；『檢查與測試』的掃描器的底座那一段 |
| TDZ | 暫時死區：模組頂層讀到循環另一端還沒初始化的 `const`，只在某一種載入順序下才丟 ReferenceError | 『檢查與測試』的測試那一段（TDZ 那一列） |
| 鎖 0 | 這一種一處都不准有，實測要是 0 | 『檢查與測試』的風格規則那一段（規則表的上限那一欄、寫上限記在哪的那張表） |
| 鎖格式 | 只准照規定的那一種寫法，寫錯一處就紅（`TODO` 那一條） | 同上 |
| 棘輪 | 把現在有幾處記成上限、只准往下走的數，多了就紅；名字寫「只准變少」的那幾條還要實測恰好等於上限，修掉了卻沒把上限收下來也紅、訊息寫要改成幾 | 只准變少的那幾條，上限在那一條 `describe` 的 `BASE` 或 `test/contract/ratchet-counts.json`；『檢查與測試』的風格規則那一段（寫上限記在哪的那張表）與測試那一段（送出改動之前跑兩樣） |
| 記帳 | 只准變少的數裡逐檔記的那幾條，每一支檔各記幾處；一條一份，鍵是那一條的名字 | `test/contract/ratchet-counts.json`，`test/helpers.mjs` 的 `countsByFile` 核；『檢查與測試』的測試那一段（送出改動之前跑兩樣） |
| 記數檔 | 寫著每一個檔、每一條規則現在有幾處違規的那一份：ESLint 產、不手改，數只准往下收 | `eslint-suppressions.json`；『檢查與測試』的風格規則那一段 |
| 記下來的界 | 平衡的區間每一項上一次判的下界與上界；區間只准收緊，這一次判的比它寬就紅 | `test/regression/balance-bands.json`；『數值規則』的平衡基準那一小節 |
| 家 | 專門檢查一條規矩的那一支測試檔；家與別處也檢查它的測試檔，檔頭各寫一行「規矩」，「哪一支在檢查」那一張表照那一行產 | `tools/doc-blocks.mjs`；『檢查與測試』的測試那一段（寫一條新測試那張表寫家的那一列、「規矩」那一行的寫法） |
| 機械關 | 寫測試的人交一份清單：改壞哪一處、哪幾條該紅；工具在副本照著改壞、只跑清單列的檔，核對該紅的紅了沒有 | `tools/break-check.mjs`；『檢查與測試』的測試那一段（送出改動之前跑兩樣、機械關那張表） |
| 產的區塊 | 文件裡由工具照樹產的那一段，前後各一行 `gen:名字`、`/gen:名字` 的記號，不手改；快的每一次都比，慢的要跑過三層或模擬，只在完整的一鍵檢查比 | `tools/doc-blocks.mjs` 的 `BLOCKS`；『檢查與測試』的一鍵檢查那一段（產的區塊那張表） |
| 整份產的檔 | 整份由工具照樹產、夾不了記號的檔（README 那一幀第一季的畫面的圖、平衡的區間記下來的界）：跟區塊一起比、一起寫回，差一個位元組就不過，訊息印第一個不一樣的那一行 | `tools/doc-blocks.mjs` 的 `FILES`；『檢查與測試』的一鍵檢查那一段（產的區塊那張表） |
| 核數的句子 | 文件裡手寫、寫著樹上數得到的數的那幾句（README 圖底下那一句）：工具不產、不寫回，只核那一句寫的數與引的字跟樹上的對不對得上，對不上就不過、`--write` 也不過，訊息印那一句寫的與現在是多少 | `tools/doc-blocks.mjs` 的 `SENTENCES`；『檢查與測試』的一鍵檢查那一段（產的區塊那張表） |
| 快照 | 作者挑定的字（與掛 wage 的那一份名單）逐格記下來的檔，一格一行，遊戲畫出來的要逐格等於它；取字表是同一份的另一支，寫每一格從遊戲哪裡取字。換字要在指令裡寫出那幾格的鍵才收下，沒有整份寫回 | `test/snapshots/`、`tools/snapshot.mjs`；『檢查與測試』的測試那一段（作者挑定的字：快照那一張） |
| 作者定的數 | 這個專案的作者定下來的數，不是算出來的；倉庫裡沒有它的推導，不能照著別的數重算。改到它之前，先確定這是你有意的改動，不是別的改動帶出來的副作用 | `src/` 的註解裡，寫在那個數旁邊 |
| 作者定的字 | 作者寫定、要照原樣留著的字。跟「作者挑定的字」不同：那一批是作者一格一格挑出來、收進快照逐格比的；這一種沒進快照，有沒有一支測試逐字比它、是哪一支，寫在用到它的那一句旁邊 | 測試的註解裡，寫在那幾個字旁邊；「作者挑定的字」見上面的快照 |
| 設計定的 | 數或做法有意這樣選、找不到留下來的理由的地方；不寫是誰定的，作者定下來的數另寫「作者定的數」；不是算出來的，也不是漏寫 | `src/` 的註解裡，寫在那個數或那一個選擇旁邊 |
