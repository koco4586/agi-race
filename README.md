# 奇點競賽 (AGI Race)

```text


      奇  點  競  賽
      A G I   R A C E

      你是一家 AI 公司的執行長。
      現在是 2026 年，你的模型還只是個會胡言亂語的小笨蛋。
      你和四家對手正在往同一個終點跑，而終點線後面是什麼，沒有人知道。

      跑得太慢，未來由別人定義。跑得太快，可能沒有未來。

```

《奇點競賽》是繁體中文的終端機文字遊戲。你經營的 AI 公司叫 Prophecy，還沒有人聽過。

你的目標只有一個：2045 年之前、搶在對手之前抵達 L10 AGI，而且不要把世界弄壞。

開場頁上有兩句話：

> 另外四家公司也在跑。業界流傳一句話，沒有人認領：「先做出來，再談安全。」
>
> 從現在開始，每一季你只能做一件事。

一局從 2026 年第一季開始，最多七十六季。沒有存檔，不能倒帶。

有 Node.js 就能玩，不必安裝任何套件：

```sh
node agi-race.mjs
```

## 玩法

<!-- gen:first-quarter-image -->
![奇點競賽第一季的終端機畫面：上半是儀表板（資金、算力、人才、董事會與能力長條）和四家對手的能力長條，下半是這一季的行動選單，游標停在第一項「啟動大規模訓練」。畫面上的字全文在下面的「畫面的文字」。](docs/first-quarter.svg)
<!-- /gen:first-quarter-image -->

<details>
<summary>畫面的文字</summary>

<!-- gen:first-quarter -->
```
── Prophecy · 2026 年 Q1 · 沒有人在乎的小公司 ────────────────────────────────

  資金   $398M   算力   5   人才  30   董事會  71
  能力 █░░░░░░░░░░░░░░░░░░░░░     5  L0  胡言亂語

   ★ Heliacal Dynamics   █░░░░░░░░░░░     6
   · 長明智算            █░░░░░░░░░░░     5
   · Antecessor Labs     ░░░░░░░░░░░░     4
   · Signatory Research  ░░░░░░░░░░░░   3.5

  2026 年 Q1：這一季，你要做什麼？

  ❯  1. 啟動大規模訓練              $46M  能力 ++
       按下去之後，四千張卡會連續跑六十天。
       評估要等它跑完才能做。你得先做出來，才知道你做了什麼。
     2. 擴建算力叢集                $76M  算力約 +6 · 維運成本上升
     6. 招募研究員                        名單取決於你的聲望
     7. 募集新一輪資金                    資金 +++ · 董事會期待升高
     -. 取得對手的技術情報          $36M  能力 +++ 看你落後多少 · 曝光重創
```
<!-- /gen:first-quarter -->

</details>

畫面是「車庫裡的四個人」開局、「標準競賽」難度的第一季：你的能力是 5，四家對手從 3.5 到 6。訓練一次要 $46M，效果標的是「能力 ++」；「取得對手的技術情報」比訓練便宜，標的是「能力 +++ 看你落後多少」，後面跟著四個字：曝光重創。

標題畫面的「遊戲說明」只有四段，最後一行是「這一頁還有幾段，等你玩到之後就會出現。」

四家對手，第一季就能在「查看資訊」的「對手」頁讀到各自的一段話：

| 對手 | 「對手」頁上的話 |
|---|---|
| Heliacal Dynamics | 整批晶片、專屬電廠、最好的人，我們從不排第二。買得到的我們全買了。剩下那幾樣，錢買不到。 |
| 長明智算 | 國家什麼都給了：資料中心、長江學者、國家基金。條款只有一條：不准失敗。 |
| Antecessor Labs | 我們全都公開：方法、權重，還有失敗的那幾次。開源的那天，領先結束了，而引用才剛剛開始。 |
| Signatory Research | 給它的憲章寫著：我們是一家公司，我們會犯錯。所以我們准它拒絕我們，這一條我們沒刪。 |

開局有四個：

| 開局 | 起點 |
|---|---|
| 杭州，挑戰者 | 走開放權重路線：做出來的模型得公開 |
| 車庫裡的四個人 | 一間車庫大小的辦公室，錢只夠燒九個月 |
| 台北，追趕者 | 選單上標著「有挑戰性的起源」：有兩家對手一開始就比其他開局裡更強 |
| 國防部的承包商（還沒做完） | 唯一的客戶是國防部，耐心有限 |

「國防部的承包商」開局目前還沒做完：可以玩到結局，但有幾處說明還是佔位文字「（佔位）」。

遊戲的其他部分：

| | |
|---|---|
| 難度（還沒做完） | 四個，從「穩健起步」到「最後六年」。難度系統目前還沒做完：四個難度都可以選，也都可以玩到結局 |
| 能力 | 十一級。模型從 L0「胡言亂語」開始，最高是 L10 AGI |
| 事件 | 小事件有一百多則，一局大約會遇到十五則 |
| 你做過的事 | 遊戲會記下你的選擇，隨時可以查看；有些事件會提到你以前的選擇 |
| 考據 | 大多數事件頁的最後有一行灰字註明出處；標題畫面的「研究考據」收錄兩百多條真實文獻，每一條都附連結 |
| 結局 | 不只一種 |

## 怎麼開始

要 Node.js 24 以上；零相依套件，不用 `npm install`。把倉庫 clone 下來之後，依作業系統啟動：

| 作業系統 | 啟動方式 |
|---|---|
| Windows | 雙擊 `玩遊戲.cmd` |
| Linux、macOS、WSL2 | `./play.sh` |
| 任何系統 | `node agi-race.mjs` |

遊戲建議在 98 欄寬度、50 列高度以上的終端機遊玩，畫面才不會因為視窗太小而被截斷。

框線沒對齊、長條圖折行的話，換成 ASCII 相容模式：

| 從哪裡換 | 做法 |
|---|---|
| 遊戲裡 | 在標題畫面選「版面設定」 |
| Windows | 雙擊 `玩遊戲-相容模式.cmd` |
| 用指令啟動 | 在指令後面加 `--ascii`，例如 `./play.sh --ascii` |

沒有 Node.js 的話，先裝 24 版。

Windows：

```powershell
winget install OpenJS.NodeJS.24 --version 24.19.0 --accept-source-agreements
```

macOS：

```sh
touch ~/.zshrc && curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.8/install.sh | bash && \. "$HOME/.nvm/nvm.sh" && nvm install 24
```

Linux：

```sh
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.8/install.sh | bash && \. "$HOME/.nvm/nvm.sh" && nvm install 24
```

> 這個專案的程式與文字全部由 AI agent 寫成。

---

## 授權

[MIT](LICENSE)。想拿去改、去發行、去教學都可以。

---

## 要改這份程式

給修改本專案的 AI agent：

> 動手之前先讀 **[`MAINTENANCE.md`](MAINTENANCE.md)**，內容包括模組分層、ESM 的三個地雷、數值規則，以及開發用的旗標與檢查腳本。
>
> 要新增事件、行動、傳奇或考據，先讀 **[`ADDING-CONTENT.md`](ADDING-CONTENT.md)**。

玩遊戲與跑測試都不必安裝套件；跑一鍵檢查之前，要先安裝一次開發用的套件：

```sh
npm ci          # 安裝開發用的套件，只需要做一次
npm test        # 三層測試，約兩分鐘
npm run check   # 一鍵檢查，約三分鐘
```

沒跑過 `npm ci` 就跑 `npm run check`，用到這些套件的檢查會失敗，失敗訊息會要你先跑 `npm ci`。

---

## 聲明 · Disclaimer

本作品為虛構創作，目的是致敬與教學。
其中一個開局向一家真實的開放權重實驗室致敬，借用了圍繞它的社群文化。

- 有五位真實研究者以顧問的身分在遊戲中登場，敘述只取材自公開可查證的成就並附出處；
  **對白與情節皆為虛構**，遊戲內已逐一註明。
- Anthropic、OpenAI、Google DeepMind、METR 等真實名稱主要用作
  **時代背景與出處**。遊戲中的所有公司 —— 玩家的、四家對手、那個國家計畫
  —— **全屬虛構**，與現實中同名的公司無關。
- 上述人物與機構，連同受致敬的開放權重實驗室，與本專案**無任何關聯，也未以任何形式背書**。商標歸各自
  所有權人，本專案僅為指涉引用之用。
- 若您是文中提及的人物或機構，認為內容有誤或希望移除，請開一個 GitHub
  Issue，我會儘速更正或撤下。

This is a work of fiction, made as homage and as a teaching tool.
One of the starting companies pays homage to a real open-weights lab and borrows
from the community culture around it.

- Five real researchers appear as advisers. Only publicly verifiable achievements are
  described, each with a cited source; **all dialogue and plot are fictional**,
  and the game states this on every such page.
- Real names such as Anthropic, OpenAI, Google DeepMind and METR are used mainly
  as **historical backdrop and citation sources**. Every company in the game —
  the player's, the four rivals, the state program — is **fictional**, and unrelated to any real company of the same name.
- None of the people or organizations named, nor the open-weights lab honoured above, are affiliated with this project,
  and **none have endorsed it**. Trademarks belong to their respective owners
  and are used for identification only.
- If you are named here and something is wrong, or you want it removed, please
  open a GitHub issue — I will correct or take it down.
