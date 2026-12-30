import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { classify } from '../../tools/classify.mjs';
import { fixTerm, makeState, report, srcFiles, SRC_DIR } from '../helpers.mjs';

/*
 * 寫玩家做過什麼的句子，要讀得到那件事。
 *
 *   AR1  src/（refs.mjs 除外）每一個有中文的字串字面值，只看字串內容（tools/classify.mjs 的骨架），比詞彙表
 *        （VOCAB：講玩家做過什麼常用的寫法，一列一個標籤與正規表示式）。命中的那一句要嘛在讀 state
 *        的分支裡，要嘛在白名單（WHITELIST：[檔, 句子片段, 理由]）。白名單的每一筆都要真的命中一句：句子改了、
 *        那一筆就死了，死的也紅。
 *   AR2  memory.mjs 的 DID 每一個鍵：開局的 state 是假；照 MADE 造的那一種 state 是真、NEAR 那一種（只差一點）是假；
 *        讀的東西遊戲裡真的有人寫（WRITES 那一行在那一檔的程式碼裡，OPTS 那一則的那一項真的在）；查不到的鍵丟錯。
 *   AR2b 四家結算段落的函式格：沒做過與做過兩種局那一格回的不是同一支，結算頁上印的就是那一局那一格回的那一支；
 *        渲染前後 state 深度相等、下一個亂數不變。哪一支是成立的那一支不核（要把字抄進來才核得到）。
 *   AR2c 資金緊繃的季數，真的在玩的局也記：沒有掛模擬的記帳（state.acct），在行動選單上翻一次查看資訊、按一次離開又取消，
 *        再按一個行動；那一季的錢不到 1.6 次訓練，ranTight 是真、qTight 是 1（翻資訊與取消離開都不多算一季），錢夠的是假。
 *        每一步先核畫面真的到了那一頁：按鍵沒有作用的話，不多算一季就沒有核到。模擬一律掛著記帳，
 *        平衡的數與回歸測試看不到這一件。這一條也靠不呼叫 enableAuto()：無人值守下選單自己選，不等按鍵。
 *   AR3  離職頁引的那一句照那個人為什麼走（roster.mjs 的 resignLine 讀 derive.mjs 的 strainParts）：
 *        五種局（每一種只有一項 strain 不是 0；風險那一項單獨 1.5、到不了離職的門檻 1.6，那一局帶 0.2 的爭議決策，
 *        風險仍是最大的那一項）離職頁印那一項對的那一句（RESIGN）；loyal 的研究員掩蓋兩次走的那一頁印掩蓋那一句
 *        （就算爭議決策比掩蓋大）；同一個種子、離職那一季跑完下一個亂數，等於擲骰的人數（有人走再加照抽的那一次）之後的那一顆。
 *        這一檔不呼叫 enableAuto()：無人值守下 out() 是空操作，離職頁一行都收不到。
 *
 * 分支怎麼認（branchOf）：從字面值往外一層一層找 ——
 *   包住它的 echo(…)、saysOn(…)，或 says(…) 的第二個參數（側寫那一層；第一個參數是能力的梯子，不算）
 *   同一層的三元（? 之前）或 &&，條件讀 state（state、did、chose、actCount、markCount、rtDone、agoOf）
 *   if (…) 讀 state 的那一句或那一塊、else 那一塊
 *   opts／decide／items 陣列裡的一項（選項的名字、說明與結果）；帶 decide 的那一則自己的 fx（那就是第一項）；
 *   選項的 fx 寫成具名函式（fx: 名字）的，那一支函式裡的字
 *   *_FOLLOWUPS 表裡的一則（後續是排它的那一件排進來的）
 * when／cond 不算：事件多半有 when，讀的是季數與能力，不是那一件事。結果頁、錯過句、變體表的條件寫在
 * 別的地方，這裡認不出來，那幾句寫進白名單，理由寫「有條件：」接條件寫在哪裡。
 * 主詞不是「你」的句子與台詞裡的指控，詞彙表抓不到，不在這一條的範圍。
 */

const LF = String.fromCharCode(10);

/* AR1 紅的時候接在「檔:行 句子」後面印的那一句 */
const AR_MSG = '這一句講玩家做過的事：放進讀得到那件事的分支（echo／chose／did），或寫進白名單附理由';

/* 詞彙表：[標籤, 正規表示式（只比字串內容）] */
const VOCAB = [
  ['你當年', /你們?當年|當年你/],
  ['你那時', /你們?那時|那時候?你|你們?那時候/],
  ['你當時', /你們?當時|當時你/],
  ['你當初', /你們?當初|當初你/],
  ['你那一次／那一季／那一年', /你們?那一(次|季|年|天|晚|週|個月)|那一(次|季|年)你/],
  ['上一季你／你上一季', /上一季你|你們?上一季/],
  ['你上次／上一次', /你們?上(一)?次|上(一)?次你/],
  ['去年你／你去年', /去年你|你們?去年|[兩三四五六七八九十]年前你|你們?[兩三四五六七八九十]年前/],
  ['你曾', /你們?曾/],
  ['你從沒／從來沒／一次都沒', /你們?(從來?沒|從未|一次也?都?沒|始終沒)/],
  ['你沒', /你們?沒(有)?(回|簽|公開|選|做|按|推|答應|拒絕|裁|讓|留|停|蓋|放|說|開|賣|交|給|接|去|來|擋|等|動|把|再|跟|理|收|退|問|讀|看|要|用|派|請|招|撥|付|出)/],
  ['你借給', /你們?借給/],
  ['你裁／開除／砍', /你們?(親手)?(裁掉|裁了|裁員|開除|砍了|砍掉|正在砍|解僱|辭退)/],
  ['你答應', /你們?答應/],
  ['你拒絕', /你們?(拒絕|婉拒|回絕|推掉)/],
  ['你選了／你選的', /你們?選(了|過|的|擇了)/],
  ['你回信／回了', /你們?(回信|回了|回覆了|回過)/],
  ['你簽', /你們?(簽了|簽過|簽下|簽的|簽署了)/],
  ['你公開', /你們?(公開了|公開過|公布了|發表了|發布了|放出了|開源了)/],
  ['你放走／放了', /你們?(放走|放掉|放了|讓[^，。]{0,4}走)/],
  ['你讀了／你收下／退回', /你們?(讀了|讀過|收下|收了|退回|退了)/],
  ['你做過／你做了', /你們?(做過|做了|一路上|一直沒)/],
  ['你按過／你按了', /你們?(按過|按了|按下了?)/],
  ['你給了／送了／撥了／出錢', /你們?(給了|給過|送了|送過|撥了|出錢|出了錢|付了|付過|捐了)/],
  ['你推出', /你們?(推出了|推出過|上線了|部署了)/],
  ['你擋過／反對過', /你們?(擋過|擋下|擋了|反對過|反對了|公開反對|否決了|攔下)/],
  ['你同意／批准', /你們?(同意了|同意過|批准了|點頭了|點了頭)/],
  ['你說過／告訴', /你們?(說過|告訴過|講過|承諾過|承諾了|保證過)/],
  ['你停下／暫停', /你們?(停下了?|暫停了|延後了|喊停)/],
  ['你蓋了／擴建了／招了', /你們?(蓋了|蓋過|擴建了|招了|請了|挖了|聘了)/],
  ['你決定了', /你們?(決定了|決定過|做的決定|做過的決定)/],
  ['你留下／保住', /你們?(留下了|留了|保住了|守住了)/],
  ['因為你／是你', /因為你們?(當|那|上|曾|沒|去|一|親|自)|是你們?(當年|那時|親手|自己|上一?次|去年)/],
  ['你們需要那筆錢類', /你們?需要那/],
  ['你…過（經驗態）', /你們?[^，。！？「」：；、]{0,5}過(?![去來頭程後於得])/],
  ['你派過去／借過去', /你們?(派|借|送)(過去|了|出去)/],
];

/*
 * 白名單：命中詞彙表、但不是斷言玩家做過什麼，或條件寫在這裡認不出來的地方。[檔（src/ 起算）, 句子片段, 理由]；
 * 理由寫它為什麼不算斷言（當場敘述、假設語氣、標題這一類），或「有條件：」接條件寫在哪裡。一筆蓋同一檔裡含這一段的每一句。
 */
const WHITELIST = [
  ['actions.mjs', '空地是你自己買的', '有條件：COMPUTE_P1 那一條梯子，COMPUTE_TAG 讀 state.stargate'],
  ['actions.mjs', '你沒有回答，因為答案是對手', '當場敘述'],
  ['actions.mjs', '你拒絕的那份合約', '有條件：COMPUTE_DECLINED 那一條梯子，讀 state.stargateDeclined'],
  ['actions.mjs', '你拒絕過一座一兆美元的東西', '有條件：COMPUTE_DECLINED 那一條梯子，讀 state.stargateDeclined'],
  ['actions.mjs', '誰先跑是你簽的', '現在式的習慣'],
  ['actions.mjs', '用的是你們自己拉的一路電', '這一季的擴建敘述'],
  ['actions.mjs', '是你們自己出錢蓋的', '這一季的擴建敘述'],
  ['actions.mjs', '先問你們撐不撐得過明年', '不是斷言'],
  ['actions.mjs', '才知道你做了什麼', '行動說明（ACTIONS 的 tag 是選單說明，不是選項結果）'],
  ['actions.mjs', '你簽的是一張同意書', '行動說明，現在式'],
  ['actions.mjs', '你們做了一整季的實驗', '行動說明：這一項自己的敘述'],
  ['actions.mjs', '你們發表了論文', '這一季行動的結果抽句'],
  ['actions.mjs', '先去問在你這裡待過的人', '行動說明'],
  ['actions.mjs', '你還沒答應過的日期', '行動說明'],
  ['actions.mjs', '你給了一個數字', '行動說明，現在式'],
  ['actions.mjs', '那份意見書你沒有讀完', '行動說明：這一次遊說自己的敘述'],
  ['actions.mjs', '是它幫你潤過的', '行動說明：這一次呼籲自己的敘述'],
  ['actions.mjs', '你問過自己一次', '有條件：變體表 barred.taipei（只分開局）；開局設定，不是玩家的選擇'],
  ['economy.mjs', '有人替你擋了一次', '時間線標題與 kicker'],
  ['economy.mjs', '是因為你之前做過的那些選擇', '有條件：graceSave 只在 state.graceShield 時演；泛指，不點名哪一件'],
  ['endings.mjs', '在你之前跨過了那條線', '結局敘述'],
  ['endings.mjs', '不是你按下的那個按鈕', '結局標題'],
  ['endings.mjs', '你曾經有機會讓世界停下來聽你說話', '有條件：結局類型本身；泛指'],
  ['endings.mjs', '你們讀過。', '有條件：結局「最後一則日誌」照紅隊做過沒有分兩支'],
  ['endings.mjs', '你曾經以為最大的風險是 AI 失控', '內心'],
  ['endings.mjs', '和你當年面對的完全一樣', '結局後的未來'],
  ['endings.mjs', '年你做了', '有條件：結局摘要讀 state.turn'],
  ['events/event-pack-1.mjs', '你沒見過的病名', '不是斷言'],
  ['events/event-pack-1.mjs', '公關長建議你拒絕', '建議，不是斷言'],
  ['events/event-pack-1.mjs', '追到了你們兩年前的水準', '講能力，不是行為'],
  ['events/event-pack-1.mjs', '鎮長在議會上把用水報表投影出來', '用水報表是法定申報，不是玩家的選擇'],
  ['events/event-pack-1.mjs', '鎮長在鎮人代會上把用水報表投影出來', '杭州那一格的用水報表，跟通用版同判'],
  ['events/event-pack-1.mjs', '鎮長在鎮民代表會上把用水報表投影出來', '台北那一格的用水報表，跟通用版同判'],
  ['events/event-pack-1.mjs', '你們去年開放的那套偵測工具', '有條件：變體表 opsTools，呼叫端在 robocall 第一項的 echo 裡'],
  ['events/event-pack-2.mjs', '一段你沒說過的話', '標題，講的是假影片'],
  ['events/event-pack-2.mjs', '你如果拒絕', '假設語氣'],
  ['events/event-pack-2.mjs', '其中一部分是你們自己的輸出', '世界前提'],
  ['events/event-pack-2.mjs', '你支持過一次', '有條件：變體表 vsFedEcho，呼叫端在 state_patchwork 第一項的 echo 裡'],
  ['events/event-pack-2.mjs', '她說：那一次你們做得不錯', '台北字表 `leaseSaid`，呼叫端在 `event-pack-2.mjs` 那一個讀 state 的分支裡（通用版 `:1367`），經 `pack2Word` 讀到'],
  ['events/event-pack-3.mjs', '是你們自己的人做的，而且經過核准', '事件前提是一項內部研究，玩家在這一頁才決定要不要公開'],
  ['events/event-pack-3.mjs', '你們去年全部營收的一倍半', '量詞，不是行為'],
  ['events/event-pack-3.mjs', '你去年出錢擋過一次幾乎一樣的規則', '有條件：變體表 patchVote（只有杭州那一格），呼叫端在 ratepayer 第三項的 echo 裡'],
  ['events/event-pack-3.mjs', '上一次你是', '有條件：台北字表 curtailBought，呼叫端在 curtailment 讀 grid_curtail 選第 3 項的 echo 裡；通用那一句本身在 echo 裡'],
  ['events/rival-covenant.mjs', '那就先把你停下來', '指的是模型'],
  ['events/rival-covenant.mjs', '跟你只見過一次', '前提'],
  ['events/rival-helion.mjs', '最後兩頁你們簽了', '有條件：對手動態第三層；升到第三級只有按「簽，連最後兩頁一起」那一項'],
  ['events/rival-helion.mjs', '你一次都沒有打斷', '停機那一夜的敘述'],
  ['grace.mjs', '大部分你們從來沒有聽過的實驗室', '不是斷言'],
  ['grace.mjs', '替你說話的是你沒見過的人', '標題'],
  ['grace.mjs', '列的是你做過而且對你自己不利的那些事', '有條件：回報第三格讀 state.goodDeeds 列出那幾件'],
  ['historics/historics-1.mjs', '一個你沒聽過的生物安全研究團體', '不是斷言'],
  ['historics/historics-1.mjs', '你回了一句', '有條件：歷史級抉擇選了只執行看得懂的部分才演'],
  ['historics/historics-1.mjs', '你沒有說的是後面半句', '內心'],
  ['historics/historics-1.mjs', '你按下了那個按鈕', '有條件：歷史級抉擇的結果頁'],
  ['historics/historics-1.mjs', '你們自己也說不清楚來歷的', '有條件：歷史級抉擇的結果頁'],
  ['historics/historics-1.mjs', '你們自己都還沒有公開的評估失敗案例', '有條件：曙光交換的結果頁'],
  ['historics/historics-1.mjs', '他們的論文你們讀過', '有條件：曙光交換的結果頁'],
  ['historics/historics-1.mjs', '你們透過別的管道拿到的版本', '不是斷言'],
  ['historics/historics-1.mjs', '而你沒有經過任何人的授權', '有條件：歷史級抉擇的結果頁'],
  ['historics/historics-2.mjs', '你們沒有做錯事', '安慰句'],
  ['incidents.mjs', '你公開了完整報告', '有條件：事故頁選了公開才印'],
  ['legends/legends-extra.mjs', '那座你沒有蓋的機器', '有條件：Halvorsen 那一位要拒絕過星際之門才來'],
  ['legends/legends-extra.mjs', '這一局你沒有拒絕過那座機器', '有條件：錯過句，讀 state.stargateDeclined'],
  ['legends/legends-extra.mjs', '你們放了兩次', '有條件：杭州那一版的 needs 讀 osPicks 裡完整開源兩次'],
  ['legends/legends-extra.mjs', '你們超過美國', '有條件：台北那一版讀 state.taipeiAhead'],
  ['legends/legends-extra.mjs', '你拒絕星際之門的第九天', '有條件：拒絕過星際之門的那一版（三元）'],
  ['legends/legends.mjs', '這一局你沒有蓋到那個規模', '有條件：錯過句讀 state'],
  ['legends/legends.mjs', '樓是你們自己的', '前提'],
  ['legends/legends.mjs', '這一局你做過', '有條件：錯過句讀次數'],
  ['legends/legends.mjs', '這是你自己選來的', '有條件：三元讀 L.always'],
  ['legends/real-people.mjs', '這一局你沒有做到那個程度', '有條件：Dean 的錯過句讀 gaveFree(state) 等'],
  ['legends/real-people.mjs', '這一局你公開呼籲過', '有條件：Hinton 的錯過句讀呼籲次數'],
  ['legends/real-people.mjs', '前提是你已經解掉過幾個了', '假設'],
  ['memory.mjs', '蓋過', '有條件：側寫的重量，讀這一次之前的側寫次數才印'],
  ['memory.mjs', '你做過的事', '畫面標題'],
  ['milestones.mjs', '它記得你上次說過的話', '能力標題'],
  ['opinion.mjs', '主管機關為你們派了一位專人對口', '敘述'],
  ['preview.mjs', '第 41 條按在你身上', '第 41 條的預覽（假設）'],
  ['rules.mjs', '但你還沒驗過的那一段', '說明頁'],
  ['safety.mjs', '減掉你驗過它會照做的那些', '定義句'],
  ['safety.mjs', '這一季你們的模型跨過了 L1', '讀 state 的現況'],
  ['safety.mjs', '上面每一項都是你們自己的問題', '不是斷言'],
  ['storylines/accord.mjs', '如果你拒絕', '假設語氣'],
  ['storylines/accord.mjs', '如果你答應', '假設語氣'],
  ['storylines/accord.mjs', '都要等你們簽了才算數', '有條件：那一頁在函式裡讀 state 組'],
  ['storylines/accord.mjs', '歷史級抉擇 · 你沒有簽', '有條件：拒簽之後的結果頁'],
  ['storylines/accord.mjs', '你沒有要誰再寫什麼', '有條件：選了之後的結果頁'],
  ['storylines/accord.mjs', '值班的是你們自己的人', '停機那一夜的敘述'],
  ['storylines/accord.mjs', '停下的是你們自己', '標題'],
  ['storylines/accord.mjs', '停下的，是你們自己的那一次運行', '停機那一夜的敘述'],
  ['storylines/accord.mjs', '你簽的是「不停」那一格', '有條件：選了不停之後的結果頁'],
  ['storylines/accord.mjs', '你們那一次運行', '結果'],
  ['storylines/accord.mjs', '你的研發長算過了', '不是斷言'],
  ['storylines/cancer.mjs', '你的財務長算過了', '不是斷言'],
  ['storylines/fate.mjs', '你的評估主管試跑了一輪', '不是斷言'],
  ['storylines/fate.mjs', '一個你沒聽過的基金會', '標題'],
  ['storylines/opensource.mjs', '但你保住了領先', '有條件：選項結果'],
  ['storylines/oracle.mjs', '你沒有說「最對齊」', '有條件：選項結果'],
  ['storylines/oracle.mjs', '你們從來沒有見過的題型', '不是斷言'],
  ['storylines/patron.mjs', '上一次你因為不確定而停下來', '問句'],
  ['storylines/patron.mjs', '你婉拒了', '有條件：選項結果'],
  ['storylines/secret.mjs', '我不需要你答應我', '台詞'],
  ['storylines/secret.mjs', '你上一次因為好奇而問它一個問題', '問句'],
  ['storylines/secret.mjs', '你們從來沒有針對那個語言做過任何最佳化', '遊戲裡沒有「針對語言最佳化」這個動作，這句永遠為真'],
  ['storylines/secret.mjs', '那時候你半夜問它一些完全沒有用的問題', '創辦人個人的回憶，不是遊戲裡的決定'],
  ['storylines/stargate.mjs', '你拒絕了一座城市大小的機器', '有條件：拒絕之後的結果頁'],
  ['storylines/taipei.mjs', '你們超過了美國最好的那一個', '有條件：讀 state.taipeiAhead'],
  ['storylines/takeoff.mjs', '你們沒有教過的表示法', '講模型'],
  ['storylines/takeoff.mjs', '你回信說，你們的名字響', '杭州那一格的這一句放進白名單是設計定的'],
];

/* ── 掃描 ── */

const QUOTES = new Set(["'", '"', '`']);
const OPEN = { '(': ')', '[': ']', '{': '}' };
const CLOSE = new Set([')', ']', '}']);
const CJK = /[㐀-鿿]/;
/* 條件讀 state：state 這個識別字，或讀玩家做過什麼的那幾支 */
const READS = /\bstate\b|\b(?:did|chose|didChoose|actCount|markCount|rtDone|agoOf)\s*\(/;
/* 陣列裡的每一項都是一個選項的那幾個鍵 */
const OPTION_KEYS = ['opts', 'decide', 'items'];

/* 命中的那一句：照 。！？ 與換行切 */
function sentenceOf(text, at) {
  const ends = /[。！？\n]/;
  let s = at;
  while (s > 0 && !ends.test(text[s - 1])) s--;
  let e = at;
  while (e < text.length && !ends.test(text[e])) e++;
  return text.slice(s, Math.min(text.length, e + 1)).trim();
}

/* 骨架上的每一個字面值（開頭引號的位置、結尾引號的位置、外面每一層括號的開頭），與括號的配對 */
function literalsOf(code) {
  const stack = [];
  const match = new Map();
  const lits = [];
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if (QUOTES.has(ch)) {
      const j = code.indexOf(ch, i + 1);
      const end = j < 0 ? code.length : j;
      lits.push({ start: i, end, stack: stack.slice() });
      i = end;
      continue;
    }
    if (OPEN[ch]) stack.push(i);
    else if (CLOSE.has(ch)) {
      const o = stack.pop();
      if (o !== undefined) { match.set(o, i); match.set(i, o); }
    }
  }
  return { lits, match };
}

/* 骨架 [from, to) 走一遍：跳過字面值，每一個同一層（括號深度 0）的位置交給 visit(位置, 深度) */
function eachTop(code, from, to, visit) {
  let depth = 0;
  for (let k = from; k < to; k++) {
    const c = code[k];
    if (QUOTES.has(c)) { const j = code.indexOf(c, k + 1); k = j < 0 ? to : j; continue; }
    if (OPEN[c]) { depth++; continue; }
    if (CLOSE.has(c)) { depth--; continue; }
    if (depth === 0 && visit(k) === false) return;
  }
}

/* [from, to) 同一層往回找到的第一個 , 或 ; 之後的位置（找不到是 from） */
function spanStart(code, from, to) {
  let at = from;
  eachTop(code, from, to, (k) => { if (code[k] === ',' || code[k] === ';') at = k + 1; });
  return at;
}

/* o 那一個 { 的物件裡，pos 之前同一層最後一個 key: */
function keyAt(code, o, pos) {
  let key = null;
  eachTop(code, o + 1, pos, (k) => {
    const m = /^([A-Za-z_$][\w$]*)\s*:(?!:)/.exec(code.slice(k, k + 40));
    if (m && !/[\w$.]/.test(code[k - 1] || '')) key = m[1];
  });
  return key;
}

/* 條件那一段：去掉 key: 與箭頭函式的參數（(state) => 本身不算讀） */
function condOf(nc, from, to) {
  let s = nc.slice(from, to);
  const arrow = s.lastIndexOf('=>');
  if (arrow >= 0) s = s.slice(arrow + 2);
  return s.replace(/^\s*[A-Za-z_$][\w$]*\s*:(?!:)/, '');
}

/* says(tiers, marks) 的第幾個參數（字面值在第幾個逗號之後） */
function argIndex(code, o, pos) {
  let n = 0;
  eachTop(code, o + 1, pos, (k) => { if (code[k] === ',') n++; });
  return n;
}

/* 一個字面值在不在讀 state 的分支裡：回傳分支的種類，不在就回 null */
function branchOf(code, nc, match, lit, optionFns) {
  const { stack, start } = lit;
  let inner = start;
  /* s 是 -1 那一圈是檔案的最外層（不在任何括號裡） */
  for (let s = stack.length - 1; s >= -1; s--) {
    const o = s >= 0 ? stack[s] : -1;
    const from = spanStart(code, o + 1, inner);
    let kind = null;
    eachTop(code, from, inner, (k) => {
      const c = code[k];
      const ternary = c === '?' && code[k + 1] !== '.' && code[k + 1] !== '?' && code[k - 1] !== '?';
      const and = c === '&' && code[k + 1] === '&';
      if ((ternary || and) && READS.test(condOf(nc, from, k))) { kind = ternary ? '三元' : '&&'; return false; }
      return true;
    });
    if (kind) return kind;
    const head = code.slice(from, inner);
    const ifm = /^\s*(else\s+)?if\s*\(/.exec(head);
    if (ifm) {
      const p = from + ifm[0].length - 1;
      const q = match.get(p);
      if (q !== undefined && q < inner && READS.test(nc.slice(p + 1, q))) return 'if';
    }
    if (/^\s*else\b/.test(head)) return 'else';
    if (s < 0) break;
    const before = code.slice(Math.max(0, o - 40), o);
    if (code[o] === '(') {
      const name = (/([A-Za-z_$][\w$]*)\s*$/.exec(before) || [])[1];
      if (name === 'echo') return 'echo';
      if (name === 'saysOn') return 'saysOn';
      if (name === 'says' && argIndex(code, o, start) >= 1) return 'says 側寫層';
    }
    if (code[o] === '{') {
      const tail = before.replace(/\s+$/, '');
      if (/\belse$/.test(tail)) return 'else';
      if (tail.endsWith(')')) {
        const close = o - (before.length - tail.length) - 1;
        const open = match.get(close);
        if (open !== undefined && /\bif\s*$/.test(code.slice(Math.max(0, open - 10), open))
          && READS.test(nc.slice(open + 1, close))) return 'if';
      }
      if (isOption(code, stack, s)) return '選項';
      if (keyAt(code, o, start) === 'fx' && hasDecide(code, match, o)) return '選項';
      if (/_FOLLOWUPS\s*=\s*$/.test(before)) return '後續';
    }
    /* 選項的 fx 寫成具名函式（fx: vaccineReply）：那一支函式裡的字就是那一項的結果 */
    const named = /\bfunction\s+([A-Za-z_$][\w$]*)\s*\([^()]*\)\s*$/.exec(before)
      || /\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*\([^()]*\)\s*=>\s*$/.exec(before);
    if (named && optionFns.has(named[1])) return '選項';
    inner = o;
  }
  return null;
}

/* stack[s] 那一個 { 是不是一個選項：opts／decide／items 陣列裡的一項（陣列直接寫在 opts: 後面，或是那個屬性的值） */
function isOption(code, stack, s) {
  const up = stack[s - 1];
  if (up === undefined || code[up] !== '[') return false;
  const upup = stack[s - 2];
  return /\b(?:opts|decide|items)\s*[:=]\s*$/.test(code.slice(Math.max(0, up - 40), up))
    || (upup !== undefined && code[upup] === '{' && OPTION_KEYS.includes(keyAt(code, upup, up)));
}

/* o 那一個 { 的物件同一層有沒有 decide: （帶 decide 的那一則，它自己的 fx 就是第一項） */
function hasDecide(code, match, o) {
  let decide = false;
  eachTop(code, o + 1, match.get(o) ?? code.length, (k) => {
    if (/^decide\s*:(?!:)/.test(code.slice(k, k + 10)) && !/[\w$.]/.test(code[k - 1] || '')) decide = true;
  });
  return decide;
}

/* 骨架上 pos 那一刻包住它的每一層括號 */
function stackAt(code, pos) {
  const stack = [];
  for (let i = 0; i < pos; i++) {
    const ch = code[i];
    if (QUOTES.has(ch)) { const j = code.indexOf(ch, i + 1); i = j < 0 ? pos : j; continue; }
    if (OPEN[ch]) stack.push(i);
    else if (CLOSE.has(ch)) stack.pop();
  }
  return stack;
}

/* 這一檔裡寫成 fx: 名字 的選項（或帶 decide 那一則自己的 fx）用到的函式名 */
function optionFnsOf(code, match) {
  const names = new Set();
  for (const m of code.matchAll(/\bfx\s*:\s*([A-Za-z_$][\w$]*)\s*(?=[,}\s])/g)) {
    const stack = stackAt(code, m.index);
    const s = stack.length - 1;
    if (s >= 0 && code[stack[s]] === '{' && (isOption(code, stack, s) || hasDecide(code, match, stack[s]))) names.add(m[1]);
  }
  return names;
}

/* 一份原始碼裡每一句命中：{ file, line, sentence, label, branch } */
function hitsOf(file, src) {
  const { code, kind } = classify(src);
  let nc = '';
  for (let k = 0; k < src.length; k++) nc += kind[k] === 'm' ? ' ' : src[k];
  const { lits, match } = literalsOf(code);
  const optionFns = optionFnsOf(code, match);
  const hits = [];
  for (const lit of lits) {
    const text = src.slice(lit.start + 1, lit.end);
    if (!CJK.test(text)) continue;
    const seen = new Set();
    let branch;
    for (const [label, re] of VOCAB) {
      const all = new RegExp(re.source, 'g');
      let m;
      while ((m = all.exec(text))) {
        const sentence = sentenceOf(text, m.index);
        if (seen.has(sentence)) continue;
        seen.add(sentence);
        if (branch === undefined) branch = branchOf(code, nc, match, lit, optionFns);
        hits.push({ file, line: src.slice(0, lit.start).split(LF).length, sentence, label, branch });
      }
    }
  }
  return hits;
}

const FILES = srcFiles().filter((file) => file !== 'refs.mjs');
const HITS = FILES.flatMap((file) => hitsOf(file, fs.readFileSync(path.join(SRC_DIR, file), 'utf8')));
const covers = (entry, hit) => entry[0] === hit.file && hit.sentence.includes(entry[1]);

/* ── AR3 的局：離職頁照名冊上的人擲骰，畫面收進 capBegin／capEnd ── */

fixTerm(100, 44);
const U = await import('../../src/core/util.mjs');
const { rand, seedRng, strip, unseedRng } = U;
U.syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
const { ROSTER, checkDefection } = await import('../../src/roster.mjs');
const { strainOf, strainParts, trainCost } = await import('../../src/derive.mjs');
const { actionItems, gameLoop } = await import('../../src/loop.mjs');

T.setNoPause(true);

/* 每一項 strain 對的那一句：字是 src/ 裡的原句，哪一項對哪一句是設計定的 */
const RESIGN = {
  sins: '我不是不能接受風險。我是不能接受我們假裝那不是風險。',
  coverups: '我在會議紀錄裡讀到了自己的名字，在一個我不同意的決定下面。',
  readiness: '我來這裡，是因為你們說會做得不一樣。',
  heat: '你們還是會做出來的。只是不會有我。',
  risk: '你們還是會做出來的。只是不會有我。',
};
const RESIGN_QUOTES = [...new Set(Object.values(RESIGN))];

/* 五種局：能力 20（L2，就緒度那一項照算）、其餘四項是 0；就緒度那一局把對齊壓到 8（就緒度 0.4） */
const KINDS = [
  ['sins', { sins: 5 }],
  ['coverups', { coverups: 3 }],
  ['readiness', { align: 8 }],
  ['heat', { heat: 5 }],
  ['risk', { risk: 80, sins: 0.2 }],
];

/* 名冊上四位道德敏感度 3 的研究員（都不是 loyal、沒有 hiredAt：照擲骰） */
const crew = () => ROSTER.filter((member) => member.ethic >= 3 && !member.advisor).slice(0, 4).map((member) => ({ ...member }));

async function probe(over, staff) {
  const state = await makeState({ cap: 20, align: 17.2, sins: 0, coverups: 0, heat: 0, risk: 0, ...over });
  state.staff = staff;
  state.lostStaff = [];
  return state;
}

/* 一次 checkDefection 畫出來的行（去色碼）與跑完之後的下一顆亂數 */
async function defect(state, seed) {
  seedRng(seed);
  T.capBegin();
  let lines = [];
  let next;
  try {
    await checkDefection(state);
  } finally {
    lines = T.capEnd(null).map(strip);
    next = rand();
    unseedRng();
  }
  return { lines, next };
}

/* 同一個種子往下抽 n 顆之後的那一顆 */
function after(seed, n) {
  seedRng(seed);
  try {
    for (let i = 0; i < n; i++) rand();
    return rand();
  } finally {
    unseedRng();
  }
}

/* 頁上引了哪幾句 */
const quoted = (lines) => RESIGN_QUOTES.filter((line) => lines.some((row) => row.includes('「' + line + '」')));

/* ── AR2c 的局：真的在玩的一季，按鍵從外面補 ── */

/* 畫出來的那一頁上，label 那一項的數字鍵 */
const numberKey = (label) => (text) => text.match(new RegExp('([0-9]+)[.] ' + label))?.[1];
const listening = () => process.stdin.listenerCount('keypress') > 0;

/*
 * 帳上 money 的中局跑 gameLoop 一季：開查看資訊、返回，按離開、按「繼續玩」，回到行動選單按 action 那一項；
 * 之後下一次停下來等按鍵就收掉。每一步按鍵之前先核畫面上有那一頁才有的字，沒有就不往下按。
 * 回傳收掉那一刻的 state 與 lost（哪一步停的不是該停的那一頁；每一步都對，lost 是空字串）。
 * select() 掛 keypress 監聽的那一刻就是它畫完、在等按鍵。
 */
async function playQuarter(money, action) {
  const state = await makeState({ money });
  const { hotkey } = actionItems(state).find((item) => item.value === action);
  const menu = '這一季，你要做什麼？';
  const steps = [[menu, () => 'h'], ['規則與能力等級表', numberKey('返回')],
    [menu, () => 'q'], ['確定要離開嗎？', numberKey('繼續玩')], [menu, () => hotkey]];
  let step = 0;
  let lost = '';
  seedRng(7);
  T.capBegin();
  try {
    let done = false;
    const run = gameLoop(state).finally(() => { done = true; });
    for (let turn = 0; turn < 600 && !done; turn++) {
      await new Promise((resolve) => setTimeout(resolve, 1));
      if (!listening()) continue;
      if (step === steps.length) break;
      const [page, keyOf] = steps[step++];
      const text = T.capEnd(null).map(strip).join(LF);
      T.capBegin();
      if (!text.includes(page)) {
        lost = `第 ${step} 步停的不是有「${page}」的那一頁`;
        break;
      }
      const key = keyOf(text);
      process.stdin.emit('keypress', key, { name: key });
      /* 這一鍵把選單按掉了：select() 按掉之前會再畫一次自己，那一次不是下一頁 */
      if (!listening()) {
        T.capEnd(null);
        T.capBegin();
      }
    }
    if (done) await run;
  } finally {
    T.capEnd(null);
    process.stdin.removeAllListeners('keypress');
    unseedRng();
  }
  return { state, lost };
}

describe('寫玩家做過什麼的句子要讀得到那件事', () => {
  test('AR1 命中詞彙表的每一句：在讀 state 的分支裡或在白名單；白名單沒有死的', () => {
    /* 分支的判法自己先過一遍：認得的形狀要認得、不算的形狀要不算（判法壞了，下面那一條會安靜地全綠） */
    const SHAPES = [
      ["x = [...echo(state, chose(state, 'a') === 0, '你上一次查過。')];", 'echo'],
      ["x = (state) => (did(state, 'k') ? '你上一次查過。' : '查過了。');", '三元'],
      ["x = actCount(state, 'deploy') > 0 && '你上一次查過。';", '&&'],
      ["if (state.haltCount > 0) { say(state, '你上一次查過。'); }", 'if'],
      ["e = { opts: [{ label: '查', tag: '你上一次查過。' }] };", '選項'],
      ["e = { decide: [{ label: '查', after: ['你上一次查過。'] }] };", '選項'],
      ["e = { fx: (state) => '你上一次查過。', decide: [] };", '選項'],
      ["function reply(state) { return ['你上一次查過。']; }" + LF + "e = { decide: [{ label: '回', fx: reply }] };", '選項'],
      ["function done(state) { return ['你上一次查過。']; }" + LF + 'e = { fx: done };', null],
      ["page = { items: earned ? [{ label: '查', tag: '你上一次查過。' }] : [] };", '選項'],
      ["export const X_FOLLOWUPS = { a: { b: ['你上一次查過。'] } };", '後續'],
      ["x = says([[0, ['查過了。']]], [['open', 8, ['你上一次查過。']]]);", 'says 側寫層'],
      ["e = { when: (state) => state.turn > 3, b: ['你上一次查過。'] };", null],
      ["x = says([[0, ['你上一次查過。']]]);", null],
      ["x = ok ? '你上一次查過。' : '查過了。';", null],
      ["e = { fx: (state) => '你上一次查過。' };", null],
    ];
    for (const [src, want] of SHAPES) {
      const got = hitsOf('判法', src).map((hit) => hit.branch);
      assert.deepEqual(got, [want], '判法：' + src);
    }

    assert.ok(HITS.length >= 300, '只掃到 ' + HITS.length + ' 句，掃描八成壞了');
    const loose = HITS.filter((hit) => !hit.branch && !WHITELIST.some((one) => covers(one, hit)));
    assert.equal(loose.length, 0, report('命中詞彙表、不在讀 state 的分支也不在白名單的句子（檔:行 句子）',
      loose.map((hit) => hit.file + ':' + hit.line + '　' + hit.sentence)) + LF + AR_MSG);
    const dead = WHITELIST.filter((one) => !HITS.some((hit) => covers(one, hit)));
    assert.equal(dead.length, 0, report('白名單裡這幾筆沒有命中任何一句（句子改了就刪掉或改那一筆）',
      dead.map((one) => one[0] + '：' + one[1])));
    for (const one of WHITELIST) assert.ok(one.length === 3 && one[2].trim(), '白名單一句一個理由：' + one[1]);
    for (const one of WHITELIST) assert.ok(FILES.includes(one[0]), '白名單上的檔不在 src/：' + one[0]);
  });

  test('AR2 did() 每一個鍵讀遊戲裡真的有人寫的 state：開局是假、做過那件事是真', async () => {
    await import('../../src/registry.mjs');
    const { newGame, COMPANY_BY_KEY, DIFFS } = await import('../../src/state.mjs');
    const { DID, did } = await import('../../src/memory.mjs');
    const fresh = () => newGame(COMPANY_BY_KEY.garage, DIFFS.normal);

    /* 做過那件事的局：照 memory.mjs 那一列的註解造 */
    const MADE = Object.assign(Object.create(null), {
      lentName: (state) => { state.chose = { hel_l1: 0 }; },
      sentTen: (state) => { state.chose = { cov_l3: 0 }; },
      fixedChangming: (state) => { state.chose = { cm_l3: 0 }; state.relGot.changming = { money: 260 }; },
      haltUsed: (state) => { state.haltCount = 1; },
      testified: (state) => { state.testified = 1; },
      ranTight: (state) => { state.qTight = 1; },
      soldCards: (state) => { state.chose = { dead_cards: 2 }; },
      deployed: (state) => { state.acts = { deploy: 1 }; },
      openedReport: (state) => { state.openReports = 1; },
      appealed: (state) => { state.appeals = 1; },
      sourceAudit: (state) => { state.chose = { eu_conformity: 0 }; },
      opposedFreeDriver: (state) => { state.chose = { hist2_free_driver: 2 }; },
    });
    /* 只差一點、不算做過的局 */
    const NEAR = Object.assign(Object.create(null), {
      lentName: (state) => { state.chose = { hel_l1: 1, hel_l2: 2, hel_l3: 0, hel_visit2: 2 }; },
      sentTen: (state) => { state.chose = { cov_l2: 0, cov_l3: 1 }; },
      fixedChangming: (state) => { state.chose = { cm_l3: 0 }; },
      soldCards: (state) => { state.chose = { dead_cards: 1 }; },
      sourceAudit: (state) => { state.chose = { gift_dataset: 0, eu_conformity: 2 }; },
      opposedFreeDriver: (state) => { state.chose = { hist2_free_driver: 0 }; },
    });
    /* 讀的東西誰在寫：[檔, 那一行（程式碼，註解不算）] */
    const CHOSEN = ['memory.mjs', 'state.chose[id] = idx;'];
    const WRITES = Object.assign(Object.create(null), {
      lentName: [CHOSEN], sentTen: [CHOSEN], soldCards: [CHOSEN], sourceAudit: [CHOSEN], opposedFreeDriver: [CHOSEN],
      fixedChangming: [CHOSEN, ['rivals.mjs', 'book[field] = (book[field] || 0) + delta;']],
      haltUsed: [['storylines/accord.mjs', 'state.haltCount = (state.haltCount || 0) + 1;']],
      testified: [['actions.mjs', 'state.testified++']],
      ranTight: [['loop.mjs', 'state.qTight = (state.qTight || 0) + 1;']],
      deployed: [['memory.mjs', 'state.acts[id] = (state.acts[id] || 0) + 1;']],
      openedReport: [['incidents.mjs', 'state.openReports++;']],
      appealed: [['actions.mjs', 'state.appeals++;']],
    });
    /* 讀 chose 的那幾個鍵：那一則、那一項真的在 */
    const OPTS = Object.assign(Object.create(null), {
      lentName: [['hel_l1', 0], ['hel_l2', 1], ['hel_visit1', 1], ['hel_visit2', 1]],
      sentTen: [['cov_l3', 0]], fixedChangming: [['cm_l3', 0]], soldCards: [['dead_cards', 2]],
      sourceAudit: [['gift_dataset', 1], ['eu_conformity', 0]], opposedFreeDriver: [['hist2_free_driver', 2]],
    });

    assert.ok(DID && typeof did === 'function', 'memory.mjs 要匯出 DID 與 did');
    assert.equal(Object.getPrototypeOf(DID), null, 'DID 拿鍵查表，要沒有原型');
    assert.deepEqual(Object.keys(DID).sort(), Object.keys(MADE).sort(), 'DID 的鍵與這裡造局的表逐鍵對上');
    for (const key of ['沒有這件事', 'toString', 'constructor']) assert.throws(() => did(fresh(), key), /did/, key);

    const { RIVAL_EVENTS, RIVAL_VISITS } = await import('../../src/events/rival-events.mjs');
    const { CHAINS, MINOR } = await import('../../src/events/event-pack-1.mjs');
    const { CHAIN_FOLLOWUPS } = await import('../../src/events/followups.mjs');
    const events = [...RIVAL_EVENTS, ...RIVAL_VISITS, ...CHAINS, ...MINOR, ...Object.entries(CHAIN_FOLLOWUPS).map(([id, e]) => ({ id, ...e }))];
    const code = (file) => {
      const src = fs.readFileSync(path.join(SRC_DIR, file), 'utf8');
      const { kind } = classify(src);
      return src.split('').map((ch, k) => (kind[k] === 'm' ? ' ' : ch)).join('');
    };
    for (const key of Object.keys(DID)) {
      const before = fresh();
      assert.equal(did(before, key), false, key + '：開局的 state 要是假');
      const made = fresh();
      MADE[key](made);
      assert.equal(did(made, key), true, key + '：做過那件事的 state 要是真');
      if (NEAR[key]) {
        const near = fresh();
        NEAR[key](near);
        assert.equal(did(near, key), false, key + '：只差一點的 state 要是假');
      }
      assert.ok(WRITES[key], key + '：要寫明讀的東西是誰寫的');
      for (const [file, line] of WRITES[key]) assert.ok(code(file).includes(line), key + '：' + file + ' 裡沒有 ' + line);
      for (const [id, k] of OPTS[key] || []) {
        const e = events.find((one) => one.id === id);
        assert.ok(e && (e.opts || e.decide || [])[k], key + '：' + id + ' 的第 ' + (k + 1) + ' 項不在');
      }
    }
  });

  test('AR2b 四家結算段落的函式格照局面各印各的那一支，渲染不寫 state、不抽亂數', async () => {
    /* 結局段落的函式格：兩種局各印各的那一支 */
    const { strip, rand, seedRng, unseedRng } = await import('../../src/core/util.mjs');
    const { RIVAL_AFTERMATH } = await import('../../src/events/rival-events.mjs');
    const { aftermathLines } = await import('../../src/aftermath.mjs');
    const { aftermathProbe } = await import('../../src/audit.mjs');
    const END = { halt: ['UNITED', true], united: ['UNITED', false], common: ['ALIGNED', false], unreached: ['BANKRUPT', false] };
    const flat = (lines) => lines.map((line) => strip(line)).join('').replace(/\s+/g, '');
    let cells = 0;
    for (const [holder, house] of Object.entries(RIVAL_AFTERMATH)) {
      for (const level of ['l3', 'l2']) {
        for (const [tier, paras] of Object.entries(house[level])) {
          for (const para of paras.filter((one) => typeof one === 'function')) {
            cells++;
            const where = holder + ' ' + level + '.' + tier;
            const [key, halted] = END[tier];
            const shape = level === 'l2' ? 'l2' : '';
            const [no, yes] = [false, true].map((done) => aftermathProbe(holder, halted, shape, done));
            const [saidNo, saidYes] = [no, yes].map((probe) => [].concat(para(probe)).join(''));
            assert.ok(typeof saidNo === 'string' && saidNo && saidYes && saidNo !== saidYes, where + '：兩種局要各一支');
            const [pageNo, pageYes] = [no, yes].map((probe) => flat(aftermathLines(probe, key)));
            const squash = (text) => text.replace(/\s+/g, '');
            assert.ok(pageNo.includes(squash(saidNo)) && !pageNo.includes(squash(saidYes)),
              where + '：沒做過的局，結算頁印的不是那一格回給沒做過的局的那一支');
            assert.ok(pageYes.includes(squash(saidYes)) && !pageYes.includes(squash(saidNo)),
              where + '：做過的局，結算頁印的不是那一格回給做過的局的那一支');
            for (const probe of [no, yes]) {
              const was = JSON.stringify(probe);
              seedRng(5);
              const want = [rand(), rand()];
              seedRng(5);
              aftermathLines(probe, key);
              const got = [rand(), rand()];
              unseedRng();
              assert.equal(JSON.stringify(probe), was, where + '：渲染不寫 state');
              assert.deepEqual(got, want, where + '：渲染不抽亂數');
            }
          }
        }
      }
    }
    assert.ok(cells >= 5, '前提：四家的結算段落有函式格（' + cells + ' 格）');
  });

  test('AR2c 真的在玩的局也記資金緊繃：錢不夠的一季選了行動，記一季，ranTight 就是真', async () => {
    const { did } = await import('../../src/memory.mjs');
    const cost = trainCost(await makeState());
    const [tight, ample] = [await playQuarter(cost * 1.5, 'deploy'), await playQuarter(cost * 3, 'deploy')];
    for (const [name, { state, lost }] of [['錢只夠 1.5 次訓練的局', tight], ['錢夠 3 次訓練的局', ample]]) {
      assert.equal(lost, '', '前提沒成立：' + name + lost);
      assert.equal(state.lastAction, 'deploy', '前提沒成立：' + name + '沒有走到按下行動那一步');
      assert.equal(state.acct, undefined, '前提沒成立：' + name + '掛了模擬的記帳');
    }
    assert.equal(did(tight.state, 'ranTight'), true, '錢只夠 1.5 次訓練的那一季按了行動，ranTight 該是真，實際是假');
    assert.equal(tight.state.qTight, 1, '選行動之前翻了一次查看資訊、按了一次離開又取消，資金緊繃該記 1 季，實際 '
      + tight.state.qTight + ' 季');
    assert.equal(did(ample.state, 'ranTight'), false, '錢夠 3 次訓練的那一季按了行動，ranTight 該是假，實際是真');
  });
});

describe('AR3 離職頁引的那一句照那個人為什麼走', () => {
  test('AR3 五種局各印那一項對的那一句；loyal 掩蓋兩次走的那一頁印掩蓋那一句；亂數照舊多抽一顆', async () => {
    const bad = [];
    for (const [kind, over] of KINDS) {
      const parts = strainParts(await probe(over, crew()));
      const top = Object.keys(parts).reduce((a, b) => (parts[b] > parts[a] ? b : a));
      assert.equal(top, kind, `${kind} 那一局最大的一項是 ${top}：${JSON.stringify(parts)}`);
      assert.ok(strainOf(await probe(over, crew())) >= 1.6, `${kind} 那一局到不了離職的門檻`);
      let drew = null;
      for (let seed = 1; seed <= 400 && !drew; seed++) {
        const state = await probe(over, crew());
        const { lines, next } = await defect(state, seed);
        /* 每一位擲一次；有人走才演離職頁、照抽那一次 */
        if (next !== after(seed, crew().length + (state.lostStaff.length ? 1 : 0))) bad.push(`${kind} 種子 ${seed}：亂數多抽或少抽了`);
        if (state.lostStaff.length) drew = { seed, lines };
      }
      if (!drew) { bad.push(`${kind}：四百個種子都沒有人走`); continue; }
      const got = quoted(drew.lines);
      if (got.length !== 1 || got[0] !== RESIGN[kind]) bad.push(`${kind}（種子 ${drew.seed}）引的是：${got.join(' / ') || '沒有'}`);
    }

    /* loyal：只有一位、掩蓋兩次（sinceCoverups 0）；爭議決策 5 比掩蓋 3.2 大，引的仍是掩蓋那一句；loyal 不擲骰 */
    const loyal = { ...crew()[0], loyal: true, sinceCoverups: 0 };
    const state = await probe({ coverups: 2, sins: 5 }, [loyal]);
    const { lines, next } = await defect(state, 7);
    assert.deepEqual(state.lostStaff.map((member) => member.id), [loyal.id], 'loyal 那一位沒有走');
    const got = quoted(lines);
    if (got.length !== 1 || got[0] !== RESIGN.coverups) bad.push(`loyal：引的是 ${got.join(' / ') || '沒有'}`);
    if (next !== after(7, 1)) bad.push('loyal：亂數不是只多抽照抽的那一顆');
    assert.equal(bad.length, 0, report('離職頁引的那一句或抽的亂數不對（哪一種局：哪裡不對）', bad));
  });
});
