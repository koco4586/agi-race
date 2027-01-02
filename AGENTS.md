# AGENTS.md

給來改這個倉庫的 coding agent。怎麼跑、模組怎麼分、每一道檢查什麼時候會失敗，在 `MAINTENANCE.md`；加內容（事件、行動、傳奇、考據、業界動態）在 `ADDING-CONTENT.md`。這一份只放三樣：句子怎麼寫、那兩份裡做哪一件事之前先翻哪裡，與做錯了也沒有檢查會紅的幾件事。

## 句子怎麼寫

文件、註解、測試的名字、斷言與工具印的字：**不要讓沒有生命的東西當主詞去做只有人或動物會做的動作，寫回實際上發生了什麼。**
測試、檢查、工具、函式、句子與頁面都沒有生命。例如「這一條測試守著兩邊一樣」寫成「這一條測試檢查兩邊一樣」，「沒有測試擋得住」寫成「測試照樣通過」，「訊息講是哪一行」寫成「訊息印出是哪一行」。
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
每一個詞換成什麼，在 MAINTENANCE『句子怎麼寫』。
出處：Clark, T. H., Martin, M. B., & Mahowald, K. (2026). Why is AI-generated language so hard to understand? arXiv. <https://arxiv.org/abs/2610.29162>

## 先讀哪裡

| 要做的事 | 先讀 |
|---|---|
| 改完任何東西 | clone 之後 `npm ci` 一次；改到一半跑 `npm run check -- --fast`，交出去之前跑完整的 `npm run check`。每一項什麼時候會失敗，在 MAINTENANCE『檢查與測試』 |
| 寫新測試、讀紅字、換作者挑定的字 | MAINTENANCE『檢查與測試』的測試那一段：寫一條新測試之前先答的四問、紅的時候怎麼印、快照怎麼點名收下 |
| 寫掃原始碼的測試或工具、跑 `tools/mutate.mjs`、新寫一個數、修 ESLint 或 `style.test.mjs` 報的違規 | MAINTENANCE『檢查與測試』：掃描走 `tools/classify.mjs`，不用行比對或純正規表示式；`mutate` 給副本、不給工作中的倉庫；數得出來的數由工具產；每一條風格規則都是一處都不准有，報出來的改程式 |
| 改經濟、平衡、難度、能力門檻 | MAINTENANCE『數值規則』：平衡的數怎麼跑、怎麼判；純改名、純搬家、純文案改寫之後要一位不差；平衡的區間只准收緊 |
| 讀 `--sim` 印的數、排選項的順序 | MAINTENANCE『模擬 AI 的偏誤』；ADDING-CONTENT『小事件的資料形狀』 |
| 新開一個內容模組或內容池、加或改一個畫面 | MAINTENANCE『registry.mjs：唯一的組裝點』『加一個內容池或畫面要動的手寫清單』『版面規則』 |
| 看到不對勁的東西 | MAINTENANCE『已知的粗糙處』；排出去的後續查不到內文時，遊戲不報錯，`content-ids.test.mjs` 會失敗，見 ADDING-CONTENT『歷史級金框』 |
| 註解寫著「作者定的數」「作者定的字」「設計定的」 | 這幾處不是從別處算出來的，倉庫裡沒有推導可以照著重算：改到它之前，先確定這是你有意的改動，不是別的改動帶出來的副作用。三個詞的意思在 MAINTENANCE『用語表』 |
| 寫事件、選項、說明的字 | ADDING-CONTENT『文風』『小事件的資料形狀』『fx 的兩種寫法』『讀得到玩家做過什麼』『行動與說明梯子』『業界動態』 |
| 寫到真實人物或考據 | ADDING-CONTENT『常駐效果與真實人物』『文獻資料庫』；README 的「聲明」 |

## 做錯了也沒有檢查會紅的事

- **無人值守跑遊戲的測試或腳本，先呼叫 `test/helpers.mjs` 的 `enableAuto()`，再用 `await import()` 載入 `src/`。** `src/core/util.mjs` 的 `AUTO` 在它載入的那一刻就定了，頂層的 `import` 又比任何一行程式先跑；順序反了，遊戲會整個畫出來、停在選單上等鍵盤。
- **改一則內容的觸發條件，或改一個欄位一次加減多少之前，先搜這個欄位還有誰在讀。** 別的內容可能靠它開門，改了之後那些內容出現的次數會翻好幾倍，測試照樣綠。
- **改一個數，把引用到它的註解與文件的句子一起改；句子裡的數自己重新量，不抄舊的。** 工具產的區塊由一鍵檢查比對；手寫的句子多半沒有東西核，漏了一句不會紅，那一句就一直寫著舊的數。
- **既有測試因為你有意改的行為而紅：照新行為改那一條的預期，不刪測試、不放寬斷言。** 檢查平衡區間的測試例外：區間只准收緊，開寬了 `balance.test.mjs` BB1 會紅；數字撞到了界，先確定那一項會動是你有意的改動，不是別的改動帶出來的副作用。
- **寫回顧玩家做過什麼的字（「你說了」「你做了」那一類），只寫選單上預告過的。** 選單上沒寫過的話，不替玩家說。
- **寫到真實世界還會變的事，帶時點（「至 2026-11 止」這一型）。** 正本放 `src/refs.mjs` 的 `FACTS`、用 `fact('題目')` 讀，那一題加進 `test/contract/refs-facts.test.mjs` 的 `CHANGING`：沒加進去的，沒有東西核它帶了時點。
- **README 與提交訊息不劇透。** 劇透是說出來之後，玩家在遊戲裡真的遇到時會少了驚喜或樂趣的東西：故事線、事件、結局、人物的名字與內容都算；機制的詞（季、選項、門檻、能力等級）可以寫。
- **一鍵檢查紅在產的區塊、訊息寫著要跑 `--write` 時，先確認那些數本來就該變。** 純文案改寫之後動了的平衡數字、放寬的區間、變少的測試條數，都是要回頭查的，不是用 `--write` 收下的。

## 建議

- 純文案改寫跟改機制、加內容分開提交。純文案的那一筆，平衡的數應該一位不差（`node tools/balance.mjs`，跑法在 MAINTENANCE『數值規則』）；混在同一筆裡，數動了分不出是哪一半動的。
- 提交訊息照 Google 的〈Writing good CL descriptions〉寫（<https://google.github.io/eng-practices/review/developer/cl-descriptions.html>）：第一行一句話寫做了什麼，空一行，內文寫為什麼改、改了什麼。標題寫成 `類型: 標題`，冒號後空一格，PR 的標題也一樣；類型用 `feat`、`fix`、`refactor`、`test`、`docs`、`style`、`perf`、`build`、`ci`、`chore` 其中一個。
