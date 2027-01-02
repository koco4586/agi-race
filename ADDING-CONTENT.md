# ADDING-CONTENT.md

> ⚠️ **這份文件會劇透**
>
> 範例用的是遊戲裡真的事件、人物與字。只想玩的話，讀 `README.md` 就夠了。

加內容的參考手冊。**先查這張表，只讀你要的那一節。**
動程式本身的規則 —— 測試、ESM 的三個地雷、數值、版面 —— 在 [`MAINTENANCE.md`](MAINTENANCE.md)。加、刪或改完內容跑 `npm run check -- --fast --write`：這一份與 MAINTENANCE 裡產的區塊（各池幾則、量出來的版面這一類）照樹換掉；沒跑，`npm run check` 快的那一組會紅、印出是哪一塊。

**體例**：規則指向檢查它的那條測試，**沒有測試檢查的會明寫「沒有測試」**。

| 我要加 | 放哪裡 | 往下看 |
|---|---|---|
| 小事件 | `events/event-pack-4.mjs` 的 `MINOR_EXTRA4` | 『小事件的資料形狀』『fx 的兩種寫法』『讀得到玩家做過什麼』 |
| 連鎖與後續 | `CHAINS` ＋ `events/followups.mjs` 的 `CHAIN_FOLLOWUPS` | 『連鎖與後續』 |
| 歷史級金框 | `historics/historics-2.mjs` 的 `HISTORICS_EXTRA` | 『歷史級金框』 |
| 全球共管的事件 | `accord.mjs` 的 `TALK_EVENTS` / `PACT_EVENTS` / `ACCORD_STAGES` | 『全球共管的兩種事件』 |
| 行動或它的說明梯子 | `actions.mjs` 的 `ACTIONS`；`export` 在 `takeoff.mjs`、`accord` 在 `accord.mjs` | 『行動與說明梯子』 |
| 傳奇人物 | `legends/legends.mjs` / `legends-extra.mjs`；真實人物在 `real-people.mjs` | 『傳奇：needs + want』『常駐效果與真實人物』 |
| 考據條目 | `refs.mjs` 的 `REFS`。新分類要寫 `s`（大類，`SHELVES` 裡的一個）與 `note`；條目照年份畫，不用自己排 | 『文獻資料庫』 |
| 業界動態 | 九支季度 tick 往 `state.news` 推；一行的氛圍新聞在 `events/event-pack-1.mjs` 的 `FLAVOR` | 『業界動態』 |
| 輿論事件 | `opinion.mjs` 的 `PUBLIC_EVENTS`（`band` 是民意區間）。同一則第二次起換字的，多帶 `again: [{ t, b }, …]`：第二次起依序用，版本用完那一則縮成結算頁一行，效果每一次照算（`repeats-triggers.test.mjs` R1） | — |
| 事故 | `incidents.mjs` 的 `INCIDENTS[1..3]` 或 `events/incidents-extra.mjs` | — |
| 能力里程碑 | `milestones.mjs`，每個都要有 `good` 與 `bad` 兩個版本。同類突破已經演過時要換頁的，`good` 多帶 `again: { when, title, body }`：`when(state)` 讀 `state.seen`，成立時標題與內文換成 `again` 的，考據、效果、顏色與 kicker 照 `good`；`body` 照舊是陣列（`late-content.test.mjs`、`repeats-triggers.test.mjs` R2） | — |
| 可招募研究員 | `roster.mjs` 的 `ROSTER` 或 `ROSTER_EXTRA`。頭銜以「 · 」分段；獎項那一段寫成「獎名 年份」，年份只能是 2026 以上的遊戲年，虛構人物不掛真實過去的獎（真人的頭銜在 `legends/real-people.mjs`，段裡不寫年份）。畫面上的頭銜一律經過 `honorOf`：年份大於這一局 `state.year` 的那一段不印（`repeats-triggers.test.mjs` R7、R14） | — |
| 結局 | `endings.mjs` 的 `ENDINGS` + `checkEnd` + `verdict` + 評級表 | — |
| 新的狀態欄位 | 要真的有人讀 —— `test/contract/state-fields.test.mjs` 掃 `newGame()` 宣告的欄位與直接長在 `state` 上的欄位，死欄位會紅 | — |

**寫任何新內容之前先讀『文風』那一節。** 資料形狀對了但文風不對的內容，測試照樣通過。

---

## 文風

**五個標竿，全部在 `historics/historics-1.mjs`。寫新內容之前把它們讀過一遍。**

| 事件 | 它做對了什麼 |
|---|---|
| `itAsked` | 四句縮排引文撐起整頁。十九個實驗之後寫下的結論是「我們分辨不出來」，而那句話被公開了 |
| `firstProof` | 成就與代價同一頁：四千一百頁通過了同儕審查，而真正從頭讀完的人大約四十個 |
| `lastSpeaker` | 兩句話就是全部的張力 ——「語言活下來了。／說那個語言的人，從頭到尾還是只有她一個。」 |
| `thirtyDays` | 一百四十萬人沒有死，然後第三十一天來了一封信，第二頁只寫同一套流程怎麼反過來用 |
| `theGrid` | 「它是對的」之後才是真正的代價：調查報告七個月，結論是無法重建該決策的因果路徑 |

七條寫法，前五條五個標竿全部做到：

| | |
|---|---|
| **開頭是一個具體的時刻或一個人**，帶時間或數字 | 「禮拜五下午六點十一分」「她八十九歲，住在一個海岸邊的鎮上」「第三十九次跑同一份協議」。**沒有一個從概念開場** |
| **數字是骨架，而且可查證** | 內文**大半的行帶數字**（比例在底下量出來的版面那一塊的第一行）。寫「四千一百頁／七十三天／四十個人」，不寫「非常多」 |
| **一段全形空白（U+3000）縮排的引文是重心** | 五個裡五個都有，而且那段話就是這個事件被記住的原因。`wrapPlain()` 會刪掉行首的半形空白，全形的不刪；收尾標點不落在行首、也不把英數切開 |
| **代價與收穫在同一頁，而代價不在 `fx` 的數字裡** | fx 之外多寫一行 `C.Yel` 的：「你們的研究速度開始超過你們讀得完的速度」「全球六成的筆譯工作，在十八個月內消失」 |
| **結尾是一個小事實，不是結論** | 「請不要把它關掉。」「沒有人規定要這樣做。是他們自己加上去的。」不下判斷、不說教 |
| **鏡頭不在玩家臉上** | 以「你」開頭的行不到一成，帶問號的更少（比例在同一塊的第一行）。世界在動，玩家是其中一個位置 |
| **`echo()` 回呼一個很久以前的小決定** | `quirk` / `wiki_pause` / `books_optout` / `backdoor_logs` / `buried_report` / `model_welfare` / `the_letter` —— 回呼玩家自己都快忘了的那種。見『讀得到玩家做過什麼』 |

量出來的版面（`tools/doc-blocks.mjs` 載入 `src/`、照底下那張表的量法畫出來量的）：

<!-- gen:layout -->
```
母體 138 個事件 · 823 行內文（不算空行）；帶數字的行 78.6%、以「你」開頭 8.7%、帶問號 0.7%
小事件（119 個）   內文 3 行（p90 7，含空行），41/119 則帶空行   每行 60 欄（p90 88）
                   選項一律 3 個，119/119 都有，而且 357/357 個選項都有 tag
                   label 中位 20 欄（最大 24）· tag 中位 36 欄（p90 46）
金框（19 個）      內文 31 行（p10 25 · p90 34），空行 9 行   每行 52 欄（p90 70）
                   不給選項（0/19）
標題               小事件中位 26 欄（p90 32）· 金框中位 28 欄（p90 34）
考據行             116/138 = 84.1% 的事件有，中位 259 欄
```
<!-- /gen:layout -->

考據行要是真的，見『文獻資料庫』。

量法（產那一塊的 `layoutLines` 照這張表量）：

| | |
|---|---|
| 母體 | 小事件是 `registry.mjs` 併完的 `MINOR`，金框是併完的 `HISTORICS` |
| 探針狀態 | 車庫那一格、一般難度的新局，蓋上 `tools/doc-blocks.mjs` 的 `LAYOUT_PROBE`（能力 40、第 20 季的中盤）。寫成函式的 `b` / `body`、標題、`ref` 照這個狀態解開 |
| 內文 | 一律走 `screens.mjs` 的 `bodyOf()` 解開。**`echo()` 不算**：探針狀態的 `state.chose` 是空的，`chose()` 一律回 -1，量到的是沒有回聲的那一版 |
| 行寬 | `displayWidth()`，不算空行。金框的「內文 N 行」含空行，另外列空行數 |
| 帶數字 | 行裡有 ASCII 數字，或〇一二三四五六七八九十百千萬億兆其中一個（**不含「兩」**，它多半是「兩個人」不是數量）。問號是「？」或「?」 |
| 分位 | 線性內插後四捨五入 |
| 每一個數取哪一批 | 小事件的「內文 N 行」是每一則的行數（含空行），「每行 N 欄」是所有非空行合起來；金框的「空行 N 行」是每一則空行數的中位；考據行的分母是小事件加金框；第一行的三個比例是兩種的非空內文行合起來 |

**翻轉的種類不可以重複。** 寫新的之前掃一遍這張表，寫完把自己那一則加進去。
一格有幾版字（一般／開源／魯莽）而翻的是同一件事，就寫成一列，右欄寫 `id·版本`：

```
發表會 → 沒講的那一頁                     firstProof        ← 封掉了，這一型不准再用
同一套流程，把符號改一下就反過來          thirtyDays
它是對的，而沒有人重建得出為什麼          theGrid
語言活下來，說它的人還是只有一個          lastSpeaker
分辨不出那是什麼，而你得為此決定          itAsked
規格寫對了，要的東西不對                  對齊解鎖（safety.mjs）
換一個環境就沒事，差別不在模型            紅隊解鎖（safety.mjs）
變便宜之後，否決權消失了                  theDimming
社會價值跟營收的方向相反                  lastLine
你留下的警告本身就是誘因                  deepTime
單一議題沒有交集，十九個議題有            bargain·good      沒有合意的共謀                    bargain·bad
終止條件寫在第一頁                        longplan·good     每一步都合規，問題在順序          longplan·bad
把尺交出去                                yardstick·good    自己出題自己考                    yardstick·bad
第一頁給了別人，冰箱上的清單多了咖啡機    swarm·good        同一個結果，被翻開的是舊帳        swarm·bad
十三個簽名，都要等第十四行簽了才算數      accordSign·決定頁
這一次名單是你開的，下一趟上面可能有你    accordSign·不簽
來請你掛名，報價單上你是第十二項          hel_l1
送電上門，電表裝在對方那一側              hel_l2
沒有人刪掉那一條，只是沒抄過去            hel_l3
講稿不審，買的是你站上誰的台              hel_visit1        刻上去它付錢，拿下來想走的付      hel_visit2
用了你們六十三次，列在不算數那一欄        aur_l1
你們否決三次的實驗，別人做成了            aur_l2·一般·開源·魯莽
四千個名字照字母排，功勞刻意查不到        aur_l3
差幾題沒人記得，記得的是那一題            aur_visit1        要清掉的那一批，看得到哪一步學歪  aur_visit2
你說的話成了條款，刪之前先來問你          cov_l1
論文讀得到，停掉的判斷只在人身上          cov_l2
上半頁拒絕，下半頁同意被停，不矛盾        cov_l3
外人只在第一個月是外人                    cov_visit1        不必問你的事，付代價先來問        cov_visit2
名片上沒有職稱，只有單位的編號            cm_l1·一般·魯莽
你們走過的彎路，到他們那裡折成算力        cm_l2·一般·魯莽
一次事故都沒記，因為表上沒那一欄          cm_l3·一般·魯莽
出身不同的兩個模型，同一串字都照做        cm_visit1·一般·魯莽
最不准停的人，私下來問會不會一起停        cm_visit2
省下來的那幾處，就是會先燒掉的那幾處。    asante·開源
她開了十一年的條件，在這裡用不上。        halvorsen·開源
它很快就認出一隻魚，覺得不對勁，想了很久才發現是自己。  os_beat_1a
偷懶被當成了可愛，它到底自己做了沒有，就沒有人問了。  os_beat_3a
```

| 檢查它的測試 | 檢查什麼 |
|---|---|
| `event-body.test.mjs` · `news-wrap.test.mjs` · `layout.test.mjs` | 寬度與折行 |
| `content-ids.test.mjs` | id 不重複 |
| **沒有** | **上面那七條、那張翻轉表，一條都沒有測試檢查。** 它們靠讀，所以寫完新內容，要逐條對著五個標竿讀一遍 |

---

## 小事件的資料形狀

```js
{
  id: 'night_logs',                        // 唯一；同時是 state.seen 的一次性旗標
  when: (state) => state.turn >= 3 && state.cap >= 10, // 可省略；決定什麼時候進池
  until: 40,                               // 可省略；能力到這個數字的那一季起不進池（只掛在小公司規模的故事上）
  w: 3,                                    // 權重，預設 1
  after: ['prior_event_id'],               // 見『讀得到玩家做過什麼』
  kicker: '小事件 · 內部',                  // 決定框色（見 events.mjs 的 autoColor）
  t: '凌晨三點的那份日誌',
  b: ['第一段…', '', '第二段…'],            // 空字串＝空行；會自動折行
  ref: '真實論文出處。',                     // 選填，但這個專案的慣例是盡量寫
  opts: [
    { label: '徹查到底', wage: true, hint: '$12M　安全債 −−', tag: '選了會發生什麼的一句話',
      cost: 12,
      fx: effect({ money: -12, debt: -9 }) },
  ],
}
```

| 規則 | 檢查它的測試 |
|---|---|
| `id` 跟小事件、連鎖、後續、對手升級、對手拜訪五池都不撞名（`state.seen` 不分池子）；帶 `opts` 的內容一定要有 `id` | `content-ids.test.mjs` |
| **`until` 是能力的上限：能力到這個數字的那一季起不進池**（`quarter-events.mjs` 的 `inPool`；只有小事件與連鎖起始頁讀它）。只掛在小公司規模的故事上，寫在 `when` 底下，值是能力；現在掛的那幾則（幾則在這張表底下那一張產的表）與門檻 40 是 `chain-gates.test.mjs` 的 `GATE`／`UNTIL`，新加一則要掛就加進那張表。掛之前先量那一則閘之後在 900 場裡還出現幾次：出現時能力多半已經過了門檻的，掛上去就讀不到了 | `chain-gates.test.mjs`（掛的恰好是那張表、別的池子沒有 `until`、能力到門檻那一季不進池、兩個池子真的照它抽）；哪一則該掛**沒有**測試檢查，照這一列判 |
| `fx` 會扣錢就一定要有 `cost`，而且等於實扣的數字；`hint` / `tag` 上的金額要對得上 `fx` 真正動的那筆錢 | `option-cost.test.mjs` |
| **測試全過、`--audit` 與 `--preview` 沒印錯，不代表這一則有人讀得到。** 付不起的選項會灰掉，整頁都付不起才解開；接在那一項底下的後續跟著少演，沒有任何訊息。加完用 `test/helpers.mjs` 的 `playBatch(300, 1)` 跑一批（先 `enableAuto()`；每一場的狀態是 `games` 那一筆的 `s`），數幾場的 `state.seen` 有這個 `id`、`state.chose` 記的是第幾項（0 起算） | **沒有** |
| **買的是人的時間、少數幾個人、一件固定的東西，與律師費、和解金、違約金、判決賠償那一類人與法律的錢 → 掛 `wage: true`；算力、電力、罰款、禁令的損失、整間公司的薪資或營收 → 不掛。** 掛在選項物件上、接在 `label` 後面，不放進 `effect({…})`（`effect()` 沒有這個鍵，跑到就丟錯）；只掛在有 `cost` 的選項上，值只寫 `true`。掛了的選項，選單的價、付不起的門檻、結算扣的錢一起走 `wageInflation`（跟招募同一條）；不掛的走 `smallSpendInflation`。現在掛的是哪幾項，記在名單快照 `test/snapshots/wage-places.tsv`（一項一行，鍵是「事件 id 第 N 項」）：新加一項要掛，掛完跑 `node tools/snapshot.mjs --accept "<事件 id> 第 N 項"` 把那一項收進名單，拿掉一項也一樣點名收下（人與法律那一類的八則另列在 `wage-legal.test.mjs` 的 `LEGAL_OPTS`）。自動結算的後續（`CHAIN_FOLLOWUPS` 那一型，不帶 `opts`）照同一條判，掛在那一則物件上，`runPending` 照它走 `wageInflation`；現在掛的是 `salary_spiral` 與 `lawsuit_verdict`、`report_backup`、`client_sues` 四則，列在 `wage-legal.test.mjs` 的 WL3（後三則另列在同一支的 `LEGAL_FOLLOWUPS`） | `option-cost.test.mjs`（掛的恰好是名單上那幾項、只掛在有 `cost` 的選項上、選單結算與回聲同一條曲線）；`wage-legal.test.mjs` WL3（後續掛的恰好是那張表、都是自動結算的那一種）；`claimed-numbers.test.mjs` 的「自動結算的後續」那一條（帶 wage 的扣的是基準 × `wageInflation`、不帶的照舊）；`wage-legal.test.mjs` WL2（人與法律那十一則掛了、扣的是基準 × `wageInflation`）、WL5（名單以外字裡帶律師、和解、訴訟而且會扣錢的，掛不掛照 `OTHERS` 那張表）；哪一則該掛**沒有**測試檢查，照這一列判 |
| `fx` 回傳的結算句**寫到的**數字 = `fx` 實際改的量。走 `gainDecay` 的也一樣，要印玩家真的拿到的那個數字 | `fx-claims.test.mjs` |
| **玩家對齊會遞減的加法寫 `alignDecay(state)`，不寫 `gainDecay(state.align)`**；面額寫死的寫定值，加進 `align-eff.test.mjs` 的 `FIXED` | `align-eff.test.mjs` |
| 結算句裡安全債減掉的那一段一律接 `derive.mjs` 的 `debtDropText(扣之前, 扣之後)`：手寫的 `fx` 不寫死數字，`effect()` 的帳與公約的 `landedLine` 也走它；實際減掉不到 1 那一段連同分隔符一起不接 | `debt-drop.test.mjs` |
| 同一個計數器只有一個名字：coverups 是「未爆彈」、incidents 是「事故紀錄」，儀表板、團隊頁、結局頁、結算句共用 | `display-names.test.mjs` |
| **結算句沒寫的副作用不在那條的範圍裡** —— `fx` 動了董事會信心卻沒寫進結算句，不會有任何東西紅。用 `effect()` 就不會發生：帳是量出來的 | **沒有** |
| `effect()` 與等價的手寫 `fx`：state、摘要、側寫、換算後的金額與字串全部相同 | `effect.test.mjs` |
| 敘事不能有任何一行超過版面寬度 | `layout.test.mjs` |
| `b` / `body` 寫成函式，每一個渲染點都畫得出來：解開它的只有 `screens.mjs` 的 `bodyOf()`，沒有呼叫端先把函式呼叫掉再傳下去（直傳資料表欄位的渲染點現在 11 個） | `event-body.test.mjs` |
| 選項的 `barred`：以開局（`state.origin`）為鍵、沒有原型的表（`Object.assign(Object.create(null), {…})`），值是 `(state) => 一行`。查得到的那個開局，這一項是灰項、說明換成那一行。**只准一行**：事件頁的分頁算式假設每項說明一行。每個被閘的開局至少留一項沒被閘的選項；一頁全部灰的時候 `optionItems` 整批解開，只解開因為錢不夠而灰的，閘掉的那一項永遠是灰的 | `origin-gates.test.mjs` |
| **跟玩家在哪裡有關的字都掛起源旗標**：把玩家放進某一個國家的字（那一國的機構、職稱、政黨、州名、報紙）不寫死。原字留在原位、查不到讀原字；那個開局的版本寫進那個模組的 `*_ORIGIN_WORDS`（`events/followups.mjs` 的寫進 `events.mjs` 的 `FOLLOWUP_ORIGIN_WORDS`；以開局為鍵、沒有原型，值是 `{ 短鍵: 字 }`，上一行註解列每一個短鍵換的是哪一句），內文與標題寫成 `(state) => …` 在畫的那一刻查表；選項的名字與說明走那一項的 `labelBy`／`tagBy`（形狀同 `barredWhy`，值是一行字，選單、時間線、結算句與記憶讀同一個名字）。不能寫成函式的那幾種在抽到或畫出來之後照原字換：`t` 要留字串的業界動態帶 `word`（`flavorText`）、行動選單的說明梯子包一層 `swapLines`、抽句的池子走 `phaseLine`／`setbackLine`。每一格各寫自己那一版：`hangzhou` 是開源那一格的，`taipei` 是台北自己的物件、短鍵是 `hangzhou` 的短鍵裡有台北版的那幾個（只有開源那一格換的那一句台北讀原字），不指到別格。新的一張 `*_ORIGIN_WORDS` 要匯出：`origin-gates.test.mjs` 的 G15 從 `src/` 的匯出走，不必在那一條另外列 | `origin-gates.test.mjs` G15 · `origin-words.test.mjs` |
| **`label` 不能超過 24 欄。** `labelWidth()` 是 `max(12, min(24, screenW - 38))`，所以這是所有終端寬度都一樣的硬上限（12 個全形字），超過被無聲截成 `…`。`--audit` 不會列出來（截斷之後不算超寬）。小事件（併完的整個 `MINOR`）有測試量；連鎖、後續、金框與對手那幾池的選項沒有一條通用的，寫在那幾池的要自己量 `displayWidth(label)` | `late-content.test.mjs`「選項的 label 不超過 24 欄 —— 超過會被無聲截斷」（小事件）；其餘池子**沒有**通用的一條 |
| **選項順序會影響平衡統計** —— 第一個選項會被模擬 AI 選中 81%，見 MAINTENANCE 的『模擬 AI 的偏誤』 | **沒有** |
| **`fx` 裡寫死的金額是基準幣值**，執行時換算成當下的價碼（走 `repriceRun`：事件選項與自動結算的後續，支出乘 `smallSpendInflation(state)`，選項與後續掛 `wage: true` 的乘 `wageInflation(state)`；輿論、金框本身、傳奇、安全鏈、隱藏事件的支出也乘 `giftInflation(state)`（跟收入同一條）；收入一律乘 `giftInflation(state)`），連同 `hint` / `tag` 裡的 `$NNM` 一起改。不要自己先乘一個係數 | **沒有** |

掛 `until` 的有幾則（載入 `src/` 數的）：

<!-- gen:until -->
| 數什麼 | 幾個 |
|---|---|
| 掛 `until` 的小事件與連鎖 | 17 則 |
<!-- /gen:until -->

---

## `fx` 的兩種寫法

兩種可以並存，`src/` 裡大多數是宣告式。**新內容一律寫宣告式**；手寫留給真的需要條件、迴圈或擲骰的那些。
同一件效果的兩種寫法：

```js
// 手寫：扣之前存值，結算句的安全債那一段接 derive.mjs 的 debtDropText
fx: (state) => {
  const debtWas = state.debt;
  state.money -= 12; state.debt = Math.max(0, state.debt - 9); state.board -= 3;
  const debtPart = debtDropText(debtWas, state.debt);
  return '資金 -$12M' + (debtPart ? '、' + debtPart : '') + '、董事會信心 -3';
}

// 宣告：events.mjs 的 effect()
fx: effect({ money: -12, debt: -9, board: -3 })
```

| 兩種跑出來的 | |
|---|---|
| state | 逐位元相同。董事會信心本來不到 3 時，手寫的留著負數、`effect()` 當場夾到 0，呼叫端收過一次 `clampAll()` 才相同 |
| 結算句 | 董事會信心本來 ≥ 3 時一字不差。安全債那一段兩邊都接 `debtDropText`，被地板收掉時也一樣：實際減掉不到 1 那一段連同分隔符不印，1 以上一位小數（減掉 3.65 印「安全債 -3.7」，減掉 0.95、0.4 不印） |
| 董事會信心被邊界收掉 | 手寫的照印「董事會信心 -3」；`effect()` 印量到的差（本來 2 印「董事會信心 -2」，本來 0 那一段不印） |

| `effect()` 生成什麼 | |
|---|---|
| 上下界 | `events.mjs` 的 `FIELDS`，表上的每一欄。`Math.max(0, …)` 與 `clamp(…, 0, 100)` 不必再寫。表上的定義域跟 `derive.mjs` 的 `clampAll()` 是同一份，`effect.test.mjs` 綁著 |
| 摘要 | 照**宣告的順序**排，印**施加之後量到的差**。掛了 `decay` 的欄位直接印「對齊 +0.9」，不是「對齊 +2」—— 後者承諾了一個玩家沒拿到的數字。**動到的欄位不會漏**，因為帳是量出來的，不是另外寫的；不印的只有兩種：取一位小數是 0 的，與安全債實際減掉不到 1 的（跟手寫的結算句同一支 `debtDropText`） |

一格欄位可以是數字、`{ add: 2, decay: false }` 或 `{ rand: [18, 26], int: true }`。欄位以外還可以寫七個鍵：

| 鍵 | 是什麼 |
|---|---|
| `set` | 表上沒有的欄位（旗標、計數器）：`set: { cancerGift: 2 }` |
| `grace` | `grace(state, '那句話')` |
| `later` | `{ in: 4, id: 'xxx', mark: true }`，陣列也行；`mark` 就是 `chainMark(state)` |
| `say` | 走 `say()` 不回傳，值是色碼鍵：`say: 'Grn'` |
| `tail` | 接在帳後面的一句話，分隔符自己決定：`tail: '、訴訟進入審理'` |
| `after` | 多出來的幾行 |
| `raw` | 整支函式的逃生口（條件、迴圈、擲骰），不能再配別的鍵 |

| 三件要知道的 | |
|---|---|
| 打錯的鍵不會被安靜跳過 | 會在 fx 被跑的那一刻丟例外 —— `fx-claims` 會把每個 fx 跑一次 |
| `effect()` 放在 `events.mjs` | 它用到的函式在 `derive`（`gainDecay`、`alignDecay`、`say`、`alignShown`、`debtShown`、`debtDropText`、`debtQuiet`、`nudgeAccord`）、`grace`（`grace`）與 `events.mjs` 自己（`later`、`chainMark`）。內容檔 import `events.mjs` 的 `effect()`，所以 `events.mjs` 不 import 內容檔：兩邊互相 import 就是一個循環，`modules.test.mjs` 會失敗 |
| `marksOf()` 先讀宣告 | 側寫本來是掃 `fx` 原始碼推出來的，而 `effect()` 回傳的是一支通用施加器 —— 掃它會全空，而且不會有錯誤訊息。`memory.mjs` 的 `marksOf()` 有 `fx.decl` 就讀宣告，沒有才退回掃原始碼（`raw:` 與手寫的走那一條）。九條推導規則兩邊共用 |

---

## 連鎖與後續

連鎖放 `CHAINS`（同樣的資料形狀），在 `fx` 裡用 `later(state, 6, 'followup_id', data)` 排程，
後續內容放 `events/followups.mjs` 的 `CHAIN_FOLLOWUPS`。
後續可以是自動結算（只有 `t` / `b` / `fx`），也可以再給 `opts` 變成第二次抉擇。

自動結算的後續，`fx` 扣的錢走 `smallSpendInflation`（`runPending` 帶 `true`；金框排出去的一起），跟事件選項同一條曲線：同一筆基準佔一次訓練的比例，時代越後面越小。新寫的帳單，基準照現有扣錢的那幾則的量級寫（40～550）。

---

## 歷史級金框

```js
{ id, cond: (state) => …, p: 0.32, kicker, title, body: [...], ref,
  tl: ['時間線標題', '時間線註解'],
  fx: (state) => ['效果一', '效果二'] }
```

| | |
|---|---|
| 名額 | 開局抽籤（`histRoster`），**跟著池子大小走**（六成上下），所以加內容就自動放寬。池子幾個在 MAINTENANCE 的『目錄』內容層那一張產的表；一場實際開出約 9.5 個（`--sim 300` 的分佈表，在 MAINTENANCE 的『數值規則』）。仍然不要假設玩家一定看得到某一個 |
| 標題最容易超寬 | `title` 走 `goldBox`，**不會折行**（`layout.test.mjs`「金框：最長的標題也放得下」） |
| 要不要給 `grace` | 善意的第三階門檻是 8（`grace.mjs`），一場平均累積到的次數在門檻之下，第三階回報不到一半的場次拿得到（現在的數看 `node agi-race.mjs --sim 300` 印的「善意累積」那一行：平均幾次、各階幾場）；多一個穩定來源就會變成大多數場次都拿得到。四包小事件（`event-pack-1` ~ `event-pack-4`）裡**一個 `grace` 都沒有**，那是刻意的 —— 善意留給大場面抉擇與極少數金框；這一條沒有測試檢查 |
| `fx` 裡排了 `later()` 就要有內文 | 排出去的 id 要是 `CHAIN_FOLLOWUPS` 的一個鍵（金框的後續寫在 `historics/historics-2.mjs` 的 `HIST2_FOLLOWUPS`，由 `registry.mjs` 併進去），而且照字面寫成一個字串。`later(state, 6, '…', data)` 與 `effect()` 的 `later: { in: 6, id: '…' }` 都一樣。id 打錯、內文還沒寫、或 id 是算出來的，`content-ids.test.mjs` 會失敗，印出是哪一支檔第幾行、哪一個 id。遊戲自己不報錯：`runPending` 查不到那一則就跳過，畫面上沒有徵兆 |

---

## 全球共管的兩種事件

| 池子 | 額外欄位 |
|---|---|
| `TALK_EVENTS`（簽成之前） | `at`：進度條到幾點才出現 |
| `PACT_EVENTS`（簽成之後） | 可用 `when` |
| `ACCORD_STAGES`（讀完就走） | `at`：進度條到幾點演那一場 |

各幾個、掛在哪（載入 `src/` 數的）：

<!-- gen:accord -->
| 數什麼 | 幾個 |
|---|---|
| `TALK_EVENTS` | 6 個，`at` 8 / 20 / 32 / 45 / 60 / 80 |
| `PACT_EVENTS` | 9 個 |
| `ACCORD_STAGES` | 3 場，`at` 25 / 50 / 75 |
<!-- /gen:accord -->

| | |
|---|---|
| 簽後事件動什麼 | `state.pact`（履約度 0~100），它影響兩件事：公約撐不撐得住（掉到 8 就實質失效），與第 41 條的通報用過之後、嚴重的對手被自動停下的機率。第 41 條的通報一場只送一次，鑰匙在玩家這一邊（`storylines/accord.mjs` 的 `jointHaltEvent`）；談判那一則國防豁免（`talkDefense`）必出，頂回去的局簽約之後曙光計畫也在聯合監測裡，那一份通報也送得到它。紅隊報告第 41 頁那一句印出來的那一季，對方會照第 41 條送一份給你（一場一次，`selfHaltEvent`）。兩種通報排好之後、同一季稍後公約失效的，那一季不演、不算送過。演練（`pactDrill`）選了明年再談，那一份通報落在值班席的空窗裡。簽約之後每一季有一成機率，一家對手的激進度被推回一點（`pushRival`） |
| 談判事件動什麼 | `state.accord`，而且**一律走 `derive.mjs` 的 `nudgeAccord(state, accordShift)`，不要自己 `clamp`**：加分頂在 96、扣分能扣到 0，只有行動本身能把進度條推到 100，`accordSign()` 是保險絲（`test/unit/accord.test.mjs` 四組全檢查） |
| 加成不要給大 | 100 是一個門檻，末端每一點的邊際值都被放大 —— 推進是行動的工作，事件的題目是守不守得住。量到的數字在 MAINTENANCE 的『數值規則』 |

---

## 讀得到玩家做過什麼

```js
// state.chose[id]  = 選項編號    精確到「那一次你按了哪個鍵」
// state.marks[key] = 次數        九種傾向的側寫，跨事件累積
// state.ledger[]   = 完整流水帳  給玩家看（資訊選單 → 你做過的事），給結局念出來
b: (state) => [
  '第一段…',
  ...echo(state, chose(state, 'night_logs') === 0, '你上次徹查過那份日誌，所以…'),
  ...echo(state, markCount(state, 'cover') >= 6, '外面已經知道你們是哪一種公司了。'),
],
// echo 的參數先求值再傳進去，碰得到可能不存在的東西就用函式形式：
...echo(state, state.lostStaff.length > 0, () => ['最後走的是 ' + state.lostStaff.at(-1).name]),
```

| | |
|---|---|
| 誰自動有記錄 | `choiceEvent` 會自動呼叫 `remember()`，所以**所有走 `opts` 的選項全部有**。自己呼叫 `select` 的大場面（磐石、Χρησμός、星際之門、開源提案、共管簽不簽、兩個抉擇型金框）不經過它，`state.chose` 裡現在沒有它們；要回呼那一頁，就在那裡補一次 `remember(state, kind, id, idx, opt, title)`。**沒有測試檢查** |
| 側寫怎麼來 | **不是手寫標籤**，是從 `fx` 推導的：`trust` 升、`board` 降 → `open`；有 `sins` / `coverups` → `cover`；花錢又減 `debt` → `pay` + `mend`；推不出動作 → `quiet`。小事件、連鎖、後續與共管兩池的選項裡九成多推得出動作；推錯就在選項上寫 `mark: ['open']` 蓋掉，`mark: []` 是一個都不推（對手格全部這樣寫）（`test/unit/memory.test.mjs`） |
| 回聲的內容要對得上那一則的機制 | 回呼的是玩家按下去之後**實際發生的那件事**，不是你記得的那件事。踩過三種：把「配合降載」寫成「把高壓線關小」、把一份談四小時任務的報告寫成「四個月」、回呼另一則事件的回聲而不是玩家的選擇。寫之前把那一則的 `b` 與那個 `opts[i]` 打開來對。**沒有測試檢查** |
| `t` / `b` / `body` | 都可以是 `(state, data) => …`，金框那個欄位叫 `body`，兩個都行，哪一個渲染點都一樣。**要解開一律呼叫 `screens.mjs` 的 `bodyOf()`，不要自己寫 `typeof`** —— 多寫第二份實作，`event-body.test.mjs`「只有一套做法」會失敗，而第二份實作的代價是只有那一則事件剛好被抽中才炸的機率性崩潰 |
| 寫到「你們的紅隊」的字 | 讀 `memory.mjs` 的 `rtDone(state)`（紅隊演練做過幾次以上）換句，或寫成每一局都成立的一句：紅隊演練到 L2 才解鎖，很多事件與業界動態在那之前就抽得到。`test/contract/redteam-state.test.mjs` 的 R13（事件）與 R15（業界動態）掃池子檢查 |

**寫了 `chose(state, 'xxx')` 就一定要補 `after: ['xxx']`，而且沒有測試檢查。**
漏補不會有任何錯誤訊息，只會安靜地幾乎不出現：

| | |
|---|---|
| 不補的代價 | 小事件池一百多個、一場只跑得到 15 個上下（`playBatch` 三段各 300 場），**指定的兩則「先 a 後 b」都出現的機率平均約 0.7%** |
| 補了之後 | 裡面任何一個 id 真的發生過，這一頁的權重就乘 5（`quarter-events.mjs` 的 `afterBoost`）。現在幾條鏈、從幾則的 `after` 推出來，在這張表底下那一張產的表；`node tools/check-echoes.mjs 300`：**幾乎每一場都至少觸發一條，平均每場十幾條** |
| 掛哪個錨點最好 | `after` 列的 id 裡出現率最高的那幾個（種子 1~300）：`paed_onc` 99%、`gift_dataset` 89%、`poach_war` 67%、`quirk` 67%、`grid_curtail` 50% |
| 方向要量，不要讀 `when` | `the_letter` 要 `cap >= 45`、`model_refuses` 只要 34，所以「`model_refuses` 讀 `the_letter`」幾乎觸發不了（`check-echoes 300 --all` 量得到）。但反過來也不成立：`first_uncertain` 只要 `cap >= 22`、`the_letter` 要 45，`--order` 量到的首次出現中位數卻只差幾季 —— 池子裡一百多個事件在搶，`w` 小的可以晚很多季才輪到。用 `node tools/check-echoes.mjs 300 --order` |

回聲鏈有幾條（載入 `src/` 數的）：

<!-- gen:echoes -->
| 數什麼 | 幾個 |
|---|---|
| 帶 `after` 的小事件與連鎖 | 132 則 |
| 回聲鏈（那幾則 `after` 列的 id 合起來） | 215 條 |
<!-- /gen:echoes -->

---

## 行動與說明梯子

玩家一局按四十幾次行動選單，那是他看最多次的畫面。每一個行動的 `tag` 都是
`(state) => [第一行, 第二行]`，由 `memory.mjs` 的兩個工廠產生：

```js
tag: says([                      // 照 state.cap 分層，一級一層，中間不跳級
  [20, ['具體的事實。', '翻轉它的那一句。']],   // 第一層 = 這一項登場的那一級
  [30, [ … ]], [40, …], [50, …], [60, …], [70, …], [80, …], [90, …],
], [                             // 成立的第一個跟 tiers 抽一個，依序先中先用
  ['cover', 6, ['…', '…']],      // 這一層有 MARK_FLOOR = 26 的地板；第四格可以放條件 (state) => 真假
]),

tag: saysOn('accord', [ … ]),    // 照別的進度條分層
```

<!-- gen:debut -->
| 這一項的 unlock（第二種形狀是 `second.when`） | 第一層 | 量到的登場 cap（p10 · 中位 · p90） |
|---|---|---|
| 開局就在 | L0 | 啟動大規模訓練／擴建算力叢集／招募研究員／募集新一輪資金／取得對手的技術情報 |
| `levelOf(state.cap) >= 1` | L1 | 對齊與可解釋性研究 10.19 · 10.86 · 14.8 |
| `levelOf(state.cap) >= 1` | L1 | 推出產品、規模變現 10.19 · 10.86 · 14.8 |
| `worldPeak(state) >= 2` | L1 | 公開呼籲全球監管 11.07 · 15.41 · 21.39 |
| `worldPeak(state) >= 2` | L1 | 推動業界安全協定 11.07 · 15.41 · 21.36 |
| `state.treatySigned` | L1 | 續簽業界安全協定 11.38 · 18.81 · 30.65（900 場裡 884 場走到） |
| `levelOf(state.cap) >= 2` | L2 | 紅隊演練與部署前評估 20.49 · 22.61 · 24.27 |
| `state.reg >= UNLOCK_LOBBY_REG` | L2 | 遊說政府放寬監管 28.72 · 51.07 · 76.91（200 場裡 196 場走到） |
| `state.dawn.revealed` | L3 | 推動晶片與設備出口管制 34.39 · 42.56 · 54.05 |
<!-- /gen:debut -->

這一張由 `tools/debut.mjs` 量、一鍵檢查完整那一次比（慢的區塊）。量法：種子 1~200，把每一項自己的 `unlock` 包一層，
記下它第一次成立那一刻的 `state.cap`；沒走到的場不算進分位數，括號裡寫幾場走到；分位數線性內插。
第二種形狀那一列（第一次簽成協定之後換上的那一條）自動玩家本來不按協定，量的時候讓它從世界 L2 起、錢夠協定價碼三倍就談，
一直談到簽成，種子 1~900，記第一次簽成那一刻的 `state.cap`。第一層取中位數落在的那一級，p10 落在更低一級的照 p10。
**登場之前的層沒有人讀得到**，而它佔著第一格 —— 玩家真正讀到的第一句，寫的會是他跳過的那一級。

一項行動可以有同一個 id 的第二種形狀（`second`：`when`、`label`、`hint`、`tag`）：`when(state)` 成立時，
選單走 `actions.mjs` 的 `shapeOf` 換上那三欄，其餘欄位照原本那一項；`test/helpers.mjs` 的 `allTagRows()`
與 `content.test.mjs` 的 `ladders()` 都掃得到它。

| 檢查它的測試 | 檢查什麼 |
|---|---|
| `content.test.mjs` | 每一句在 66 欄以內、每一層正好兩行、`ACT_TAG_ROWS` 跟實際最長的說明一致、每一個行動都有會改寫的說明、每個行動至少六種不同的說明、走完自己那條進度條至少換過五次、沒有兩個行動共用同一組、說明裡不出現半形標點、每一條梯子讀得到 `axis` 與 `tiers`、每一層都落在等級邊界上、層是連續的等級、第一層 = 登場的那一級（對照表在測試裡）、同一條梯子裡沒有兩層的字一樣；側寫那一組：九條梯子掛了側寫、走過一整場層與側寫各至少佔三分之一、連續的季不黏在同一邊；星際之門那一組：沒人提過之前不提、兆元級還沒來不寫它在跑、拒絕了第一期不寫第一期在跑 |
| `action-tiers.test.mjs` | 季度主選單的四階解鎖 |
| `action-unlock.test.mjs` | 解鎖的那一刻要有人跟玩家說一句話 |
| `action-menu.test.mjs` | 「這一季選單上有哪幾項」只能有一份實作 |
| `origin-gates.test.mjs` | 開局的閘門三件：行動的 `barred`（哪個開局的哪一項是灰的、說明正好兩行且隨階段換層）、事件選項的 `barred`（說明一行且隨階段換層、每個被閘的開局至少留一項沒被閘的選項、整批解開不解開閘掉的那一項）、被閘掉的行動不推「◈ 新的選項」；「別的開局照舊」從 `COMPANIES` 扣掉被閘的那一格算。另外 G15 收全部以開局為鍵的表：從 `src/` 每一個模組的匯出往下走，有一個鍵是開局 key（或只差一個字母）、或掛在它列的那一份名字（`KNOWN`）底下的物件就是一張，新的一張匯出、或掛在匯出的東西上就收得到、不必加進 `KNOWN`；表沒有原型、每一個鍵都在 `COMPANY_BY_KEY` 裡 |
| `layout.test.mjs` | 「兩行說明的視覺層次」：顏色與粗體 |

| 規則 | 檢查它的測試 |
|---|---|
| 分派用的 `tag` 要自己掛 `axis`、`ladders` 與 `tiers`。那些欄位是 `says()` 留在它回傳的函式上的，而「擴建算力叢集」的 `tag`（`actions.mjs` 的 `computeTag`）是一支挑梯子的箭頭函式：`tiers` 是四條子梯子的聯集，`ladders` 是四條各自的層（兆元級那一條的第一層在 L4），問「第一層對不對」只能問 `ladders` | `content.test.mjs`「每一條梯子都寫著自己掛在哪一條軸、有哪幾層」「每一條梯子的第一層 = 它登場的那一級」 |
| 寫到一件事的那幾層，要等那件事發生了才讀得到。「擴建算力叢集」的四條梯子照星際之門的三個旗標換（見下表），不照 cap 分層：第一期要季數、能力、地位三道門檻都過而且玩家簽了才成立，第二期看地位、季數與錢，不看能力 | `content.test.mjs`「選單不能提到玩家還沒遇到的東西」的三條 |
| 掛了側寫的梯子，層與側寫都成立的那一季抽一個。**抽用的是 (季, 梯子) 的雜湊不是 `chance()`** —— 碰亂數流會讓整場的種子位移，而這是純顯示的改動 | `test/unit/memory.test.mjs`「側寫跟層抽一個 —— 走過一整場，兩邊都會出現」「同一季同一條梯子，呼叫幾次都回傳同一段字」；`content.test.mjs`「走過一整場，層與側寫各至少佔三分之一」「連續的季不會黏在同一邊 —— 那是雪崩不夠的徵兆」 |
| 兩行同一個灰，翻轉那一行加粗、不換顏色：這兩行是選項的註解，待在灰的那一層 | `layout.test.mjs`「兩行說明的視覺層次」 |

| 測試檢查不到的判斷 | |
|---|---|
| 梯子要掛在對的那條進度條上 | 「推動全球共管協議」寫的是一條談判的敘事弧（後渠道 → 框架草案 → 查核附件 → 批准程序），所以走 `saysOn('accord', …)`，八層對著四個階段的邊界（0/14/25/38/50/62/75/88）。掛在 `state.cap` 上的話，玩家推十幾季、進度條 0 爬到 100，兩行字一個都不會變。`says()` / `saysOn()` 會在回傳的函式上留下 `axis` 與 `tiers`，`allTagRows()` 照那一條掃 |
| 兩行怎麼寫 | 一行只有 33 個全形字，裝得下描述，裝不下轉折，寫出來的是圖說不是場景。有力量的寫法是「先給一個具體的事實，再翻轉它的意思」。每一層正好兩行是 `content.test.mjs` 檢查的，兩行怎麼寫沒有測試 |

| 條件 | 梯子 | 為什麼 |
|---|---|---|
| 什麼都還沒有 | `COMPUTE_SOLO`（L0~L2） | 第一期提案的條件是 `turn>=8 && cap>=16 && stage>=1`，種子 1~300 量到被問的那一季中位 turn 10、能力 18.1（開源那一家沒有星際之門，一直走這一條） |
| `stargate` | `COMPUTE_P1`（L1~L5） | 第一期在跑，兆元級還只是合約第十一條那條附註 |
| `stargate2` | `COMPUTE_P2`（L4~L9） | 兆元級在跑，種子 1~300 量到第二期被問的那一季中位 cap 50.68（四分位 42.78~56.97） |
| `stargateDeclined` | `COMPUTE_DECLINED`（L1~L9） | 種子 1~300 裡 22 場（7%）走到 |

**改 tag 行數要動三個地方，少一個就壞：** ① `actions.mjs` 的 `ACT_TAG_ROWS`（現在是 2）；
② `core/term.mjs` 的 `menuBodyH(itemCount, compact, tagRows)` —— `menuLines` 用所有項目裡最多的那個
tag 當固定保留行數，預算不跟著算的話選單會高出 `tagRows - 1` 行，而 `paint()` 是從上面砍的，
儀表板的頭幾行會安靜地不見；③ 兩個呼叫端 `loop.mjs` 與 `audit.mjs` 都要把 `ACT_TAG_ROWS`
傳進 `menuBudget()`。

---

## 傳奇：`needs` + `want`

傳奇是 `registry.mjs` 併完的 `LEGENDS`，幾位在 MAINTENANCE 的『目錄』內容層那一張產的表（`jdean` 是唯一的彩虹級，`always: true`，不看機率：兒童腫瘤那封信選了無償、照片那一頁演過兩季，他就來 ——
`legends/real-people.mjs` 的 `cond` 讀 `state.cancerPhotoTurn`，寫入者是 `storylines/cancer.mjs` 的 `paed_onc_result`，
`dean-photo.test.mjs` 檢查；一局最多收兩位，`jdean` 在的話三位）。

到來是一個抉擇（`grantLegend` → `personAsk`；瑞德與 Sanjay 走同一套）。一位人物要寫的字：

| 欄位 | 是什麼 |
|---|---|
| `body` | 抉擇頁的內文：他是誰、他為什麼來、他要什麼。不寫收下之後的事、不替玩家做決定 |
| `after` | 選了收之後那一頁的內文（效果行之前）。沒有要寫的就是空陣列 |
| `take` / `pass` | 兩個選項的 `label`（≤ 12 欄，不寫效果與數字）與 `tag`（游標停上去畫在底下，折成多行、整句印出來）。`take.tag` 一字不動取 `after` 裡的一句或相鄰兩句；真人那幾位的 `take.tag` 是顧問安排那一句，只印在這裡 |
| `declined` | 選了不收那一頁的內文，一到三行，結尾是一個小事實 |
| `choiceTitle` | 可省：原標題寫的是收下之後的結果時，抉擇頁與婉拒頁另用這一句；結果頁照原標題（現在只有 bengio 寫） |

| 哪一件 | 檢查它的 |
|---|---|
| 到來是抉擇：第一項收／合作接原本的效果，第二項什麼數字都不動、時間線記一筆、婉拒頁是 `declined`；抉擇頁沒有 `after` 的段落；來過的（`state.legendMet`，收或不收）這一局不再來、不佔名額 | `people-cap.test.mjs`（C3） |
| 一次給的範圍（表外的人一次給是 0）、名冊 `cap` 只有表上那六位、效果行的「訓練效率 +N%」等於名冊 `cap` × 100 | `people-cap.test.mjs`（C1、C2） |
| 某個開局的替代讀法（`alt` 的 `needs`、那一頁換成 `alt` 的標題、`body` 與 `after`，`take`／`pass`／`declined` 與 `miss` 省略時照原本那一句） | `origin-hangzhou.test.mjs`（N8） |
| `alt` 表沒有原型、每一個鍵都在 `COMPANY_BY_KEY` 裡 | `origin-gates.test.mjs`（G15） |
| 真實人物那幾頁標 `real: true`、考據行上面那一行聲明 | `real-people.test.mjs` |
| `fx` 回傳的結算句寫的數字 = 實際改的量 | `fx-claims.test.mjs`（三個傳奇池都在 `FX_POOLS` 裡） |
| 一場平均的傳奇人數 2.5~5 | `balance.test.mjs`「一場平均看得到 2.5 ~ 5 位傳奇研究員」 |
| 每一位三種玩法至少一種出現得了 | **沒有測試**；一鍵檢查的傳奇可達那一項會檢查（`tools/check-legends.mjs 200 --seed 1`，見 MAINTENANCE 的『檢查與測試』） |
| `needs` 只寫敘事前提、`ramp` 的範圍、每一位都有 `miss`、事蹟的長度與揭露順序 | **沒有測試**，靠讀 |

```js
{
  needs: (state) => !!state.takeoff || state.cap >= 70,   // 敘事前提：不成立那一頁就講不通
  want:  (state) => aff(ramp(state.align, 35, 75, 0.50),
                    ramp(state.turn, 18, 30, 0.25),
                    ramp(readiness(state), 0.55, 0.92, 0.25)),   // 親和度 0~1.6
  p: 0.60,
}
// 權重 = p × want(state) × 0.45^已有的傳奇數 × 早期阻尼((turn − 8) / 8 夾在 0~1)
// 所以第 8 季之前誰都不會來。aff 與 ramp 在 core/util.mjs。
```

| | |
|---|---|
| `needs` 只寫敘事前提 | 判準：這一句不成立的話，那一頁的字會不會變成假的？進池子、留成 `needs` 的 —— voloshin `dawn.revealed`（曙光計畫前首席科學家）、asante `stargate`（他來的第一週就在重排那座園區）、yoon `hardAppeals >= 1`（她讀的是你公開要求別人管你的那幾次）、halvorsen `stargateDeclined`（那封信的第一行是「你拒絕星際之門的第九天」）、boateng `incidents >= 1 && openReports >= 2`（她說「第一份」「第二份」）、kerr 有一家對手垮了、或 `stage >= 4` 而且領先每一家還活著的對手 15 以上（他待的那家待不下去）、marchetti `takeoff \|\| cap>=70`（她那一頁寫的是第一輪自我改進之後那三天）、hinton `leader(state).me && hardAppeals >= 1`（跑在最前面、而且公開要求過管自己）；池子以外還有彩虹級的 jdean：選了無償（`cancerGift >= 2`）。彩虹級不進池子，jdean 的 `needs` 只給結局頁判條件；他什麼時候來看 `cond`，`cond` 讀同一支、另外加照片與時點。`turn >= 16`、`align >= 28`、`trust >= 42` 這一類不是前提，寫進 `want`。**某個開局走不到那個前提**（開源那一家與台北那一格都沒有星際之門）就給那一位一份 `alt`：以 `state.origin` 為鍵、沒有原型的表，值至少有 `{ needs, title, body, after }`。原本的 `needs` 不成立時讀 `alt.needs`，那幾頁換成 `alt` 的標題、`body` 與 `after`；`alt` 另外帶了 `miss`、`ref`、`fx` 或 `take`／`pass`／`declined` 的讀它的，沒帶的照原本（`m` 一律照原本；讀法在 `legends.mjs` 的 `grantLegend` 與 `missed.mjs`）。目前帶 `alt` 的是 asante 與 halvorsen：asante 在開源那一格讀 `compute >= 40`、在台北讀 `taipeiPhase === 1`；halvorsen 在開源那一格讀完整開源選過兩次（`osPicks` 裡兩筆 `full`）、在台北讀 `taipeiLean && taipeiPhase < 2`（開源那一格的讀法 `origin-hangzhou.test.mjs` 檢查，台北版的 `fx` 與 `ref` `legend-alt.test.mjs` 檢查，鍵 `origin-gates.test.mjs` 檢查） |
| `ramp` 的範圍要看實測分佈 | `ramp(goodMilestones, 0, 4)` 看起來很合理，但實測的中位數遠高過上限 —— 那條 ramp 永遠貼在天花板，等於沒有鑑別度 |
| 每一位都要有一行 `miss` | 字串或 `(state) => 字串`。結局的「你沒有走到的那些」（`missed.mjs`）只從這一局條件沒成立過的人裡挑兩位念：條件成立是 `legends.mjs` 的 `legendReady`（`needs` 成立、而且 `p × want` 過池子的門檻；瑞德是 `reid.mjs` 的 `reidReady`），季中記在 `state.legendReady` 或終局成立都算成立過。名額滿、局先結束、機率沒抽到的不念，所以 `miss` 寫的是這一局沒走到哪條路 —— 寫出那條路怎麼走，帶上這一局的實際數字（`legend-miss.test.mjs` 檢查篩法）。`needs` / `want` 是這個遊戲最大的隱藏維度，`miss` 是它唯一的出口 |
| 事蹟要寫多長 | Jeff Dean 那兩頁是全遊戲最長的人物頁 —— 他可以這麼長，是因為一局最多來一次，而且是玩家做對一連串選擇才換到的。其他每一位一律寫成他的一半（各幾行幾字在這張表底下那一塊）。再短只剩履歷，再長就跟彩虹級分不出來 |
| 正文要有一段可以被複述的事蹟 | 不是「她是這個領域的權威」，是「三份報告的頁數分別是 89、114、7，最後那份只有七頁，因為委託方在第三週要求她停止。她還是把發票寄了出去」。事蹟擺在「他為什麼來找你」之前，注意揭露順序 —— 後面才出場的東西不要在前面被引用 |

人物頁有多長（載入 `src/` 數的；行數是 `body` 加 `after` 的項數，字數是兩份接起來的字元數）：

<!-- gen:legend-pages -->
| 數什麼 | 幾個 |
|---|---|
| Jeff Dean（`jdean`）那兩頁 | 55 行 / 993 字 |
| 其他每一位（12 位） | 23~37 行 / 493~630 字 |
<!-- /gen:legend-pages -->

預設策略跑出來的終局，`hardAppeals` 的中位數是 0：那是 --sim 的策略偏誤，不是玩家到不了 —— 所以 check-legends 要跑三種玩法。

```
miss 在結局那一頁長成這樣
  Geoffrey Hinton　反向傳播 · 圖靈獎 · 諾貝爾物理獎
    他只找跑在最前面、而且在領先的時候要求加強管自己的人。
    這一局你公開呼籲過 0 次。
```

---

## 常駐效果與真實人物

| | |
|---|---|
| 常駐旗標要跟著人走 | 傳奇人物給了常駐旗標（Jeff Dean 的 `deanSiphon` / `deanTail`）就在他的 `m` 物件上寫 `grants: ['deanSiphon', 'deanTail']`，`roster.mjs` 的離職處理會關掉它們。**沒有測試檢查。** 沒有這個的話，「掩蓋第二次他就會走」在機制上是沒有重量的：人走了，人才虹吸、招募折扣、事故尾端保護全部還在 |
| 離職規則分兩條 | 一般員工每季季尾依那時的團隊道德壓力（`strainOf(state)`，這一季的行動之後）× `ethic` 擲骰；那一季行動選單那一刻（`state.strainMenu`，`loop.mjs` 在 `actionMenu` 之前記）或季尾那時沒有警告（`dashboard.mjs` 的 `strainTier` 第 0 檔，1.6 以下）就不擲：選單上看過警告才會有人走，看到警告的那一季把壓力降回去就不擲；離開還會把 `cap` 帶去對手那裡（`rival.cap += member.cap * 22`；名冊那一筆沒有 `cap` 的，帶走的是 0）。帶 `loyal: true` 的不擲骰，從他到職那天起（`sinceCoverups`）你再掩蓋兩次他就走。一般員工那一條 `defection.test.mjs` 的 DF6 檢查（兩個時點、機率讀季尾的），loyal 那一條 `assert-reads-state.test.mjs` 的 AR3 檢查（掩蓋兩次就走、不擲骰） |
| 為什麼要分開 | 照一般規則擲骰，Dean 在壓力大的季度會被骰走，他給的常駐旗標與第三個名額跟著沒了 —— 那跟玩家做了什麼無關。帶 `loyal: true` 的只有 Dean 與 Sanjay，走不走只看你掩蓋了幾次 |
| 寫到真實人物（`legends/real-people.mjs` 的每一位）：每一格標 `real: true`，名冊那一筆帶 `advisor: true`、不帶 `cap`（能力寫成到來那一次給的 `capUp`，效果行印「能力 +」實際量），時間線那一句寫在 `advisorTl`；`test/contract/real-people.test.mjs`、`advisors.test.mjs` 與 `people-cap.test.mjs` 檢查 | 一律以「來信或來訪、擔任顧問」呈現：到來那一頁是合作／婉拒，婉拒的時間線那一筆也帶 `real`；時間線不寫加入、名冊頁另列顧問一段（不印道德星等，不替真實的人評分；結束合作的也在這一段，不進「已離職」）、人數不算顧問、離職頁不寫去了哪一家；數值照整份名冊算 · 虛構聲明只有一句 `FICTION_LINE`（`core/tables.mjs`）：整頁的畫面在考據行正上方印成一行白字（`screens.mjs` 的 `fictionRow`）；時間線那一筆傳 `tl` 的 `real`、業界動態那一則推帶 `real` 的 String 物件（`economy.mjs` 的 `realNews`），那一頁時間線與那一季的業界動態頂上就印一行灰字，那一筆、那一則本身不接標記；新的畫面或句子寫到他們，接上其中一種 · `REAL_LEGENDS` 那幾位的顧問安排那一句是抉擇頁合作那一項的說明文字（`take.tag`），不留在 `body`、不進 `after`，結果頁不印；44 與 96 欄都整句看得到（`advisors.test.mjs` A13、`people-cap.test.mjs` C4） · `ref` 只列出處與事實，不寫「虛構」（寫了測試會失敗） · 儀表板「Dean 說」只用 `derive.mjs` 的 `DEAN_QUOTES`：他公開說過、查得到出處的話，一句一筆帶連結，不收編造的句子 · 只寫公開可查證的成就、不要讓他們替任何立場背書、引用迷因或軼事要在文本裡就標明它是笑話 —— 這三條沒有測試檢查，只能靠自律 |

---

## 文獻資料庫

```js
{ g: '組名', s: '安全與對齊', note: '一句導言', items: [
  { t: '標題（就是超連結）', by: '第一作者 et al.', at: '年份 · 出處', url, d: '簡介' },
]}
```

`refs.mjs` 的 `REFS` 與 `legends/real-people.mjs` 的 `REF_PEOPLE`（registry 插在第 2 組），
合併之後的組：起點、這個領域的人，加上 `SHELVES` 三個大類（基礎與能力、安全與對齊、治理與社會）底下的分類。

幾組、幾條、每個大類底下幾類（載入 `src/` 數的）：

<!-- gen:refs -->
| 數什麼 | 幾個 |
|---|---|
| 合併之後的 `REFS`（`registry.mjs` 插進 `REF_PEOPLE`） | 20 組、268 條 |
| `SHELVES` 每個大類底下幾類 | 基礎與能力 5 · 安全與對齊 7 · 治理與社會 6 |
<!-- /gen:refs -->

| 規則 | 檢查它的測試 |
|---|---|
| 每一組都寫 `s`（`SHELVES` 裡的一個大類）與 `note`；沒有 `s` 的只有起點與人物頁 | `refs-menu.test.mjs` |
| 一個大類最多 8 類 —— 第二層加上返回不超過 9 項，數字鍵才直選得到 | `refs-menu.test.mjs` |
| 條目畫的時候照 `at` 的年份由舊到新排（同年照資料順序、沒有年份的排最後），資料裡的順序不用排 | `refs-menu.test.mjs` |
| 每組都有組名與導言、每篇都有標題說明與 https 連結、論文一定要有作者與出處、arXiv 連結指向 `abs` 不是 `pdf`、沒有重複收錄 | `content.test.mjs`「文獻資料庫」 |

**收錄門檻：`REFS` 只放可靠的、真實的、確定的、無爭議的。**

| 進得了 | 進不了 |
|---|---|
| 一手來源開得到，原文就是這樣寫 | 只讀到二手轉述的 |
| 數字帶得出分母、年份、季別 | 分母不明或被換過分母的 |
| 沒有人在爭的事實 | **有爭議的** —— 就算你認為某一邊對 |
| 已經發生的 | 預測、廠商指引、規劃值 |

**每一條都必須經過獨立查核才收得進來。** 獨立的意思是：

```
不是同一個人查兩次，是另一個人從頭查一次
查核的人要自己開一手來源 —— 不准只讀前一個人的結論就說「成立」
兩個人查的一致，不代表兩個人都對
```

這一條是量出來的，不是原則問題：自己標了「查證過」的考據，另一個人從頭查一次，抓到過確定的錯誤、超譯與重大遺漏。

**遊戲的歸遊戲，現實的歸現實。** 故事裡要寫什麼是故事的事，那是虛構；
`REFS` 是「這一頁的東西查得到」，一條不確定的就毀掉整頁的可信度。
有爭議的題材可以進故事，**但不可以進 `REFS`，也不可以在故事裡被寫成定論**。

| 沒有測試檢查的 | |
|---|---|
| 版面 | 三行：**標題自己一行，作者與出處合併成第二行，簡介縮排在下面。** 出處靠右對齊會跑版（標題一長就把它擠到下一行） |
| 組名 | **要短。** 主題選單的標籤欄是 `labelWidth()`：寬終端 24 欄，44 欄的終端只有 12 欄，超過被無聲截成 `…`（44 欄時現在有 8 組被截）；灰字的「N 篇」前面留一格空白，接在標籤欄後面。副標放 `note` |
| `t` | 留**完整的正式標題**，那是查得到的那個名字。顯示不下時渲染器先砍冒號後的副標，還是太長才 `fit()` |
| `by` | 存**完整的顯示字串**（三人以上「第一位 et al.」、兩人「甲 & 乙」）。渲染器直接印，不會自己補 et al. —— 補了會印出「Vaswani et al. et al.」。條約與機構文件省略 |
| `at` | 用**正式發表**那一年，不是預印本上傳年。arXiv 編號不用寫，渲染器會從 `url` 讀出來接在後面 |
| arXiv 的 ID | **一個都不能憑印象寫。** 加一條就拿標題去打 arXiv API 對比回傳的標題，對不上就不採用（有過一個沒採用的：照印象寫的編號查回來是完全不相干的論文）。API 連打二十幾次就回 429，冷卻是分鐘級。查不到的一律給搜尋連結 —— **搜尋連結永遠不會指錯，寫死一個猜來的 ID 會** |

每一條都有連結：直連 arXiv、Google Scholar、維基，其餘是官方頁與出版社／DOI。標題包成 OSC 8 超連結
（`core/term.mjs` 的 `link()`），所以 `strip()` 要刪得掉 OSC 8（`test/unit/util.test.mjs`），
而 `--ascii`（SAFE）模式只回傳純文字。

---

## 業界動態（`state.news`）

| | |
|---|---|
| 誰在推 | 九支季度 tick，名單是 `audit.mjs` 的 `NEWS_TICKS`。不帶效果的一行氛圍新聞走 `events/event-pack-1.mjs` 的 `FLAVOR`（讀開局的照一格一組接在最後：先是只在台北那一格的一組，最後是只在開源那一格的一組；各幾則在 MAINTENANCE 的『目錄』內容層那一張產的表），抽它的是同一個檔案的 `flavorNews()`，唯一的呼叫端是 `opinion.mjs` 的 `publicTick`。開源那一格的三拍另外各推一行新聞版（`economy.mjs` 的 `osBeatNews`，季度結算頁之前推） |
| 跟別層不一樣的地方 | 季度結算頁（`screens.mjs` 的 `reportScreen`）**每一則都把色碼包在字串裡** |
| 折行只有一份 | 色碼的處理收在 `wrap()` 本體裡，這一層不要再長出第二份（`news-wrap.test.mjs` 與 `wrap-ansi.test.mjs` 檢查）。點號前綴與續行縮排走 `screens.mjs` 的 `newsRows()`，`--audit` 叫的是同一支 |
| `--audit` 掃得到它 | 它不是靜態池子：`collectNews()` 把九支 tick 跑在 400 組不同的狀態上，亂數先上種子再還原（收到幾則、畫成幾行在這張表底下那一塊）。在新的模組裡 `state.news.push` 就要把那支 tick 加進 `NEWS_TICKS`，`news-audit.test.mjs` 會比對「`src/` 裡每一個 push 的模組」與取樣的出處，漏掉就紅 |

`--audit` 取樣收到幾則、畫成幾行（載入 `src/` 跑 `collectNews()` 數的）：

<!-- gen:news-sample -->
| 數什麼 | 幾個 |
|---|---|
| `--audit` 取樣的業界動態（`collectNews()`）：收到幾則、在 74 欄畫成幾行 | 318 則、423 行 |
<!-- /gen:news-sample -->

**加一則氛圍新聞**

```js
{ lv: [3, 6], t: '某連鎖書店把「人類作者」做成搜尋篩選項，使用率排到第二。' },
{ lv: [2, 8], when: (state) => markCount(state, 'open') >= 12,      // 選填，讀玩家做過什麼
  t: '一份產業透明度排名出爐，「主動揭露」那一欄拿滿分的只有一家。' },
```

| | |
|---|---|
| `lv: [早, 晚]` | 這一則講得通的能力等級，比對 `levelOf(worldCap(state))`。沒有這道門檻的時候，抽到的常落在區間外、有的落後玩家四級以上。現在種子 1~300 的抽取兩者都是 0（`news-flavor.test.mjs`「抽到的一定落在玩家的等級區間裡」） |
| 每一級都要有池子 | `news-flavor.test.mjs` 要求 L0~L10 每一級至少 8 則不帶 `when` 的。池子空了 `flavorNews()` 會退回整池，那一刻門檻就等於沒有 |
| `when` | 選填，讀 `chose` / `actCount` / `markCount`（見『讀得到玩家做過什麼』），或讀開局（`state.origin`，那一格自己的一組，接在陣列最後，`origin-hangzhou-text.test.mjs` 檢查）。門檻要先量觸發率再寫：`lobby` / `appeal` / `treaty` / `espionage` 四個行動在 `--sim` 下永遠是 0（`autoChoice` 不走那幾條），拿它們當門檻就是量不到的死內容。讀玩家狀態換字的那一則，`t` 寫成 `(state) => …`（`flavorText` 照叫；開源那一格第七對讀 `rtDone`）。`money`、`compute`、`talent`、`trust`、`board`、`rivals` 四個開局一開始就不一樣：門檻落在四個起始值之間的話，一鍵檢查的快的區塊那一項會印那一則「讀開局」而不過，`--write` 也修不了（`tools/doc-blocks.mjs` 的 `flavorGroups` 拿四個剛開局的狀態呼叫 `when`，回傳值不一樣就當成讀開局）。那一則不一定寫錯：換一個不落在起始值之間的門檻，或改 `flavorGroups` 的探針 |
| `state.newsSeen` | 抽過的不再抽，鍵是 `FLAVOR` 的索引。種子 1~300 一場抽 20.17 次；從種子 1 連跑，不讀開局的那幾則在第 28 場全部用到，連同台北與開源那一格那兩組、整池在第 252 場全部用到 |
| 文風 | 跟事件同一套，見『文風』。`news-flavor.test.mjs` 只量得出寬度（≤ 84 欄）、句號收尾、以「你」開頭 ≤ 10% |

**不要多消耗一次亂數**

這一層每一季都會跑，所以碰亂數流就是整場位移 —— 平衡的十個數字會全部變。

| 要的 | 不要的 |
|---|---|
| 先濾掉看過的，再 `pick()` 一次 | 「抽到重複就重抽」 |
| `if (chance(0.3) && !state.flag)` | `if (!state.flag && chance(0.3))` —— 短路跳過 `chance()` |
| 變體輪替用 `state.turn % n` | `pick(變體陣列)` |

`news-flavor.test.mjs` 的「每呼叫一次只消耗一次亂數」鎖著這件事：抽 40 次之後的
下一個亂數，要等於空轉 40 次之後的下一個。

**同一句不要一場念十幾次**

沒有下面三種修法的時候，幾句樣板會佔掉一場業界動態的一大塊。三種修法：

| | 用在哪 | 現在誰在用 |
|---|---|---|
| 一次性旗標 | 只印一次就夠的警告 | `state.takeoffWarned` |
| 門檻 ＋ 冷卻 | 每季都在動、但不是每季都值得印的 | 監管那兩句（`>2.2` 且同方向隔四季，方向反轉不受冷卻拘束） |
| 變體輪替 | 每季都一定會印的 | 自動研究、機櫃交付、起飛的週期句，各四句照季數輪 |

`test/unit/news-repeat.test.mjs` 檢查這三種。
