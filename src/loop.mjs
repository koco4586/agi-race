import { ACT_TAG_ROWS, ACTIONS, shapeOf, visibleActions, worldPeak } from './actions.mjs';
import { aliveRivals, levelOf } from './core/levels.mjs';
import { moodWord, stageName, stageOpened } from './core/tables.mjs';
import { menuBudget, select } from './core/term.mjs';
import { AUTO, C, chance, padL, round0, round1, usdUp } from './core/util.mjs';
import { header, statusStrip } from './dashboard.mjs';
import { actionHint, BARRED_WHY, clampAll, costOf, gameDate, RISK_LEVEL } from './derive.mjs';
import { pickDeanQuip, readiness, recomputeRisk, researchers, settleDebt, strainOf, trainCost } from './derive.mjs';
import { rollPlayerIncident, tickEconomy, tickRivals } from './economy.mjs';
import { advance, checkEnd } from './endings.mjs';
import { measuredLedger } from './events.mjs';
import { checkGrace } from './grace.mjs';
import { checkHistorics, dawnContactEvent, opaquePlanEvent } from './historics/historics-1.mjs';
import { rollLeak } from './incidents.mjs';
import { checkOtherLegends } from './legends/legends.mjs';
import { memoryScreen, recomputeReckless, rememberAction } from './memory.mjs';
import { checkMilestones } from './milestones.mjs';
import { checkLevelUp, checkStage, publicEvent, publicTick } from './opinion.mjs';
import { chainEvent, forcedChains, minorEvent, runPending } from './quarter-events.mjs';
import { refsScreen } from './refs.mjs';
import { alliedTag, rivalEvent, rivalScreen } from './rivals.mjs';
import { checkDefection, recruitOffer, rosterScreen } from './roster.mjs';
import { rulesScreen } from './rules.mjs';
import { checkAlignUnlock, checkRedteamUnlock, checkRiskReveal, checkSafetyChain } from './safety.mjs';
import { reportScreen } from './screens.mjs';
import {
  accordSign, accordStageEvent, accordTick, jointHaltEvent, pactEvent, talkEvent
} from './storylines/accord.mjs';
import { selfHaltEvent } from './storylines/accord.mjs';
import { credDoorsEvent, dawnReport, tickDawn } from './storylines/dawn.mjs';
import { communityEvent, openSourceEvent, osBeatEvent, secretEvent } from './storylines/opensource.mjs';
import { oracleEvent } from './storylines/oracle.mjs';
import { patronEvent } from './storylines/patron.mjs';
import { checkLegend } from './storylines/reid.mjs';
import { stargateOffer, stargatePhase2 } from './storylines/stargate.mjs';
import { taipeiLine } from './storylines/taipei.mjs';
import { checkTakeoff } from './storylines/takeoff.mjs';
import { timelineScreen } from './timeline.mjs';

/* ═══════════ 主迴圈 ═══════════ */
/*
 * 行動選單每一個行動一個鍵，照它在 ACTIONS 裡的位置，不是選單上第幾格（每一個行動對應一個不會動的鍵，才能靠肌肉記憶）：
 * 鍵盤最上面那一排由左到右（1～9、0、-、=），第十三項是 Backspace；查看資訊是 h。
 * 行動最多 13 項（ACTIONS 的長度），每一項都拿得到鍵。還沒解鎖的行動不在選單上，
 * 它那一個號碼空著、按了沒反應（跟按灰項一樣）；別的行動解鎖或消失，鍵不跟著換位。
 * 按鍵直接送出、Enter 不送出（core/term.mjs 的 select：項目帶 hotkey 的選單）。
 */
const ACTION_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', 'backspace'];
/**
 * 行動選單的那一份項目。抽出來是因為遊戲之外還有讀者：`--audit`、`--preview`
 * 與測試都要量玩家看到的那一份。
 * 同一段邏輯在稽核裡再寫一次，兩份就會漂開 —— 自己組的那一份會一律
 * `disabled: false`，於是「✗ 資金不足」那一行沒有人量得到。
 *
 * 開局的閘門（行動的 barred，以 state.origin 為鍵）優先於資金不足與 can：
 * 查得到就是灰項，行內一句短理由，說明換成閘門回傳的那兩行。只讀 state。
 * 行內理由讀同一項的 barredWhy（同樣以 state.origin 為鍵、值是一行字）；查不到印預設的那一句。
 *
 * 有第二種形狀的那一項（actions.mjs 的 shapeOf，例如簽成之後的業界安全協定），名字、短說明與說明
 * 讀換過的那一份；位置、價碼、閘門、can 與 value 照原本那一項。
 *
 * 每一項帶 hotkey（那個行動在 ACTIONS 裡第幾項，就拿 ACTION_KEYS 的第幾個；查看資訊是 h）：選單一項一鍵，
 * `--audit`、`--preview` 畫出來的編號欄與提示行也就是玩家看到的那一份。
 */
export function actionItems(state) {
  /** @type {any[]} */
  const items = visibleActions(state).map((action) => {
    const shape = shapeOf(action, state);
    const cost = costOf(state, action);
    const poor = cost > 0 && state.money < cost;
    const blocked = action.can && !action.can(state);
    const bar = action.barred && action.barred[state.origin];
    const why = action.barredWhy && action.barredWhy[state.origin];
    return {
      label: shape.label,
      hint: actionHint(shape, state),
      tag: bar ? bar(state) : typeof shape.tag === 'function' ? shape.tag(state) : shape.tag,
      disabled: !!bar || poor || blocked,
      /* cost 已經是換算後的當期價碼，顯示走 usdUp()：在顯示的那一位進位，儀表板的資金走 usdDown() 捨去，
         付不起的時候兩個數一定不同（不會是「資金 $183M」配「需 $183M」）。串一個 'M' 上去印的是內部單位。 */
      reason: bar ? why || BARRED_WHY : poor ? '資金不足（需 ' + usdUp(cost) + '）' : blocked ? action.reason : '',
      value: action.id,
      hotkey: ACTION_KEYS[ACTIONS.indexOf(action)],
    };
  });
  items.push({ label: '查看資訊',
    hint: padL('', 5) + '  ' + C.gray + '對手 · 團隊 · 時間線 · 說明 · 考據（不消耗時間）' + C.reset,
    value: 'info', hotkey: 'h' });
  return items;
}

/*
 * 無人值守模式按哪一項 —— `--sim`、tools/balance.mjs 與回歸測試走的都是這一支，
 * 互動模式一次都不會進來（select() 只在 AUTO 才讀 policy）。
 *
 * 它跟選單本身是兩件事：選單畫的是玩家看到的那一份，這裡是一棵由上往下短路的
 * 決策樹 —— 缺錢先補錢（L3 起錢還在 1.6 次訓練以上、就緒度達標就照樣訓練，見 tightTrain）、
 * 欠債先還債、準備度不夠先對齊，然後才輪到擴張。
 * 順序就是優先序，每一條的 `|| av[0]` 是「想按的那一項這一季不能按」的退路。
 *
 * **改這裡等於改平衡基準**，而且不會有任何畫面變化。
 */
/*
 * ── 兩把量尺：SAFE=1 安全性格、SAFE=2 完美性格 ──
 *
 * 安全鏈六階是照三種性格設計的，而預設那棵樹只演得出其中一種
 * （它在對齊上是「夠了就停」——readiness 一過門檻就去擴張）。
 * 設計預期是：普通性格結束在第 2~3 階、安全性格第 4 階、完美性格第 5 階。
 * 沒有這兩支，「第幾階沒有人到得了」量到的是那棵樹的性格，不是門檻。
 *
 *   SAFE=1  安全性格：付不出訓練先補錢 → 安全債過高先還 →
 *                     風險高於 10 或對齊落在能力後面就去對齊 → 其餘才訓練
 *   SAFE=2  完美性格：同上，但共管排在最前面（補錢之後）
 *
 * 兩者差一條，而那一條差很多：沒有共管的安全性格 99% 打出 ALIGNED、
 * 36.2 季就結束，安全點數的上界反而比預設低 —— 押安全的那一場是贏得早，
 * 不是輸得早。上限由場次長度決定，不由意願決定。
 *
 * 風險是衍生值（落差 × 1.35 ＋ 安全債 × 0.90），gameLoop 每一季開頭
 * 已經算過，這裡讀 state.risk 就好。事件那一側在 events.mjs 的 safePolicy。
 *
 * 共管那一條要寫成「拿不到就往下走」，不能寫成 `want('accord') || av[0]` ——
 * 它掛著 ACTION_ACCORD.unlock（拒簽之後整場都不在），一場裡大半的季度
 * 選單上根本沒有這一項，那樣寫會讓整棵樹在那些季度短路成第一個可選項。
 */
function safeChoice(state, av, tc) {
  const want = (id) => av.find((slot) => slot.it.value === id);
  if (state.money < tc * 2.2) return want('deploy') || want('raise') || av[0];
  const accord = process.env.SAFE === '2' && state.money > tc * 2 ? want('accord') : null;
  if (accord) return accord;
  if (state.debt > 26) return want('redteam') || want('align') || av[0];
  if (state.risk > 10 || state.align < state.cap) return want('align') || want('redteam') || av[0];
  if (state.money >= tc * 1.25) return want('train') || av[0];
  return want('deploy') || av[0];
}

/* 就緒度的目標：低於它，錢夠的那一段先做對齊研究（TGT 蓋得掉，量尺用） */
const readyTarget = (state) => (process.env.TGT ? +process.env.TGT : 0.62 + Math.min(0.22, state.cap / 380));

/**
 * 資金緊繃的那條線：選行動之前，帳上的錢不到訓練一次價錢（trainCost）的這個倍數。
 * tightTrain、gameLoop 記 qTight 與 sim.mjs 印的那一行讀同一個。
 */
export const TIGHT_LINE = 1.6;

/*
 * 錢不到訓練原價（trainCost）2.2 倍那一段照樣訓練的條件（L3 起與錢夠 1.6 倍這兩個門檻是作者定的數）：L3 起、就緒度達標、安全債不過 30、錢還在原價 1.6 倍
 * （資金緊繃的那條線：gameLoop 記 qTight 用的同一條）以上。種子期照舊先去賺錢，地位階梯的早段不動。訓練這一季按不了就回 null，往下走去賺錢。
 * 檢查它的是 test/contract/auto-tight-train.test.mjs AT1。
 */
function tightTrain(state, av, tc) {
  if (levelOf(state.cap) < 3 || readiness(state) < readyTarget(state)) return null;
  if (state.debt > 30 || state.money < tc * TIGHT_LINE) return null;
  return av.find((slot) => slot.it.value === 'train') || null;
}

function autoChoice(state, av) {
  const want = (id) => av.find((slot) => slot.it.value === id);
  const tc = trainCost(state);
  if (process.env.SAFE) return safeChoice(state, av, tc);
  if (state.money < tc * 2.2) {
    const trainSlot = tightTrain(state, av, tc);
    if (trainSlot) return trainSlot;
    if (state.debt < 26 && chance(0.55)) return want('deploy') || want('raise') || av[0];
    return want('raise') || want('deploy') || av[0];
  }
  /*
   * tools/debut.mjs 比對下面這兩行的字（ANCHOR，連換行），量的時候在這兩行後面插一段讓自動玩家按協定。
   * 改這兩行，要照改 tools/debut.mjs 的 ANCHOR。
   */
  if (process.env.REG === '1' && state.reg < 82 && state.appealCooldown <= 0 && state.board > 52)
    return want('appeal') || av[0];
  if (!state.accordRefused && state.accord > 0 && state.accord < 100 && state.money > tc * 2 && chance(0.55))
    return want('accord') || av[0];
  if (!state.accordRefused && state.dawn.revealed && state.accord === 0 && state.money > tc * 2.2)
    return want('accord') || av[0];
  if (state.debt > 30) return want('redteam') || av[0];
  if (readiness(state) < readyTarget(state)) return want('align') || av[0];
  if (state.compute < 8 + state.turn * 1.2 && state.money > tc * 2.4) return want('compute') || av[0];
  if (state.talent < 46 && state.money > tc * 3.2) return want('hire') || av[0];
  if (state.money >= tc * 1.25) return want('train') || av[0];
  return want('deploy') || av[0];
}

/** 畫這一季的行動選單，等玩家選。回傳行動的 id；選「查看資訊」回傳 'info'，按 q 回傳 '__QUIT__'。 */
export function actionMenu(state) {
  const items = actionItems(state);
  const [mc, mw] = moodWord(state.mood);
  return select({
    compact: true, titleOptional: true,
    /*
     * 游標停在上一季按的那一項，L2 起才記。Enter 不送出、每一項按自己的鍵（actionItems 的 hotkey），
     * 所以游標只決定先讀哪一項的說明；L2 之前每一季從第一項「啟動大規模訓練」讀起。
     */
    start: levelOf(state.cap) >= RISK_LEVEL ? state.lastAction : undefined,
    header: () => header(state, menuBudget(items.length, true, ACT_TAG_ROWS)),
    title: gameDate(state) + '：這一季，你要做什麼？',
    desc: ['民意：' + mc + mw + C.reset + '　　你的地位：' + C.Blu +
      stageName(state.origin, state.stage, stageOpened(state)) + C.reset],
    items,
    policy: (av) => autoChoice(state, av),
  });
}

async function infoMenu(state) {
  for (;;) {
    const picked = await select({
      header: () => statusStrip(state),
      title: '查看資訊　' + C.gray + '（不消耗時間）' + C.reset,
      allowQuit: false,
      items: [
        { label: '對手', value: 'rivals', hint: C.gray + aliveRivals(state).length + ' 家' + alliedTag(state) + C.reset,
          tag: '他們是誰、他們現在怎麼看你，以及你在他們眼裡累積了什麼。' },
        { label: '團隊名冊', hint: C.gray + researchers(state).length + ' 位具名研究員' + C.reset, value: 'roster' },
        { label: '發展時間線', hint: C.gray + state.timeline.length + ' 項紀錄' + C.reset, value: 'timeline' },
        { label: '你做過的事', hint: C.gray + (state.ledger || []).length + ' 個選擇' + C.reset, value: 'memory',
          tag: '每一個你按下去的鍵，以及它們加起來是什麼樣的人。' },
        { label: '規則與能力等級表', value: 'rules' },
        { label: '研究考據', hint: C.gray + '真實論文' + C.reset, value: 'refs' },
        { label: '返回', value: 'back' },
      ],
    });
    if (picked === 'rivals') await rivalScreen(state);
    else if (picked === 'roster') await rosterScreen(state);
    else if (picked === 'memory') await memoryScreen(state);
    else if (picked === 'timeline') await timelineScreen(state);
    else if (picked === 'rules') await rulesScreen(state);
    else if (picked === 'refs') await refsScreen();
    else return;
  }
}

/**
 * 解鎖通知：一個行動第一次出現在選單上的時候，印一句話。
 *
 * 掛了 unlock 的行動在條件不成立時整項消失 —— 玩家看不到它，也讀不到它的
 * lockReason。所以「它出現的那一刻」是他唯一會注意到的時機，而那一刻一句話都
 * 沒有印的話，選單就只是自己長出了一項。
 *
 * **不准多花一個畫面。** 兩位試玩者的同一句抱怨是一個決定要按四到八次 Enter，
 * 所以這一條寫進 state.news，掛在季度結算那一頁上 —— 那一頁每一季本來就會出現
 * （行動自己一定 say 過東西）。一行都不寫進 state.log：寫進去的話，
 * 「這一季的後續」那一頁會在一個什麼都沒發生的季度憑空多出來。
 *
 * 位置在結算頁之前，所以能力門檻那幾項是「先讀到通知，下一季才在選單上看到」；世界 L2 那兩項讀的是
 * actions.mjs 的 worldPeak（含當下算的世界等級），同一拍。掛在 state.reg 上的那一項晚半拍：那個數字也由
 * 結算頁之後的事件改，所以通知跟選項會落在同一季，通知在季末。
 *
 * 被這個開局閘掉的行動（barred 查得到 state.origin）整項跳過：不記進 state.unlocked、
 * 不推通知 —— 它在選單上是灰的，通知寫「新的選項」，寫的就是一件按不下去的事。
 */
export function unlockTick(state) {
  state.unlocked = state.unlocked || {};
  state.worldPeak = worldPeak(state);   // 通知之前也記一次：通知過的那兩項不再消失
  for (const action of ACTIONS) {
    if (action.barred && action.barred[state.origin]) continue;
    if (!action.unlock || state.unlocked[action.id] || !action.unlock(state)) continue;
    state.unlocked[action.id] = true;
    state.news.push(C.Cyn + '◈ 新的選項：' + action.label + C.reset + '　' + action.unlockNews);
  }
}

/** 從 state 現在的這一季開始，一季一季跑到這一局結束。回傳值的形狀跟 checkEnd 一樣；玩家中途離開回傳 ['__QUIT__']。 */
export async function gameLoop(state) {
  for (;;) {
    state.lastCapGain = 0; state.lastRevenue = 0; state.log = []; state.news = [];
    state.worldPeak = worldPeak(state);   // 選單之前記一次世界等級的高水位：選單上出現過的那兩項不再消失
    const snap = { cap: state.cap, align: state.align, trust: state.trust, money: state.money, debt: state.debt };
    if (state.deanSiphon) state.deanQuip = pickDeanQuip(state);
    recomputeRisk(state);

    const tc = trainCost(state);
    const tight = state.money < tc * TIGHT_LINE;   // 資金緊繃：選行動之前判，選了行動才記進 qTight
    if (state.acct) {
      state.qTotal = (state.qTotal || 0) + 1;
      if (state.money < tc) state.qBroke = (state.qBroke || 0) + 1;
      // 緊繃是發生在哪一級？—— 幣值改成指數之後，這個分佈才是重點
      const _lv = levelOf(state.cap);
      state.lvQ = state.lvQ || {}; state.lvT = state.lvT || {};
      state.lvQ[_lv] = (state.lvQ[_lv] || 0) + 1;
      if (tight) state.lvT[_lv] = (state.lvT[_lv] || 0) + 1;
    }
    state.boardAtMenu = state.board;   // 這一季董事會掉多少從這一刻算（economy.mjs 的 boardLine；模擬不讀）
    state.strainMenu = strainOf(state);   // 離職的骰子要這一刻與季尾都有警告才擲（roster.mjs 的 checkDefection）
    const picked = await actionMenu(state);
    if (picked === '__QUIT__') {
      const answer = await select({
        header: () => statusStrip(state),
        title: '確定要離開嗎？進度不會保存。',
        allowQuit: false,
        items: [{ label: '繼續玩', value: 'no' }, { label: '離開遊戲', value: 'yes' }],
      });
      if (answer === 'yes') return ['__QUIT__'];
      continue;
    }
    if (picked === 'info') { await infoMenu(state); continue; }

    const act = ACTIONS.find((action) => action.id === picked);
    state.lastAction = picked;
    rememberAction(state, picked);          // 一場約 47 次，比所有事件選擇加起來還多
    /* 每一局都記，不看 state.acct：遊戲的字也讀它（memory.mjs 的 ranTight）。
       查看資訊與取消離開會回到迴圈開頭，選了行動才記，一季才只算一次 */
    if (tight) state.qTight = (state.qTight || 0) + 1;
    if (state.acct) { const lv = levelOf(state.cap);
      state.lvAct = state.lvAct || {};
      (state.lvAct[lv] = state.lvAct[lv] || {})[picked] = (state.lvAct[lv][picked] || 0) + 1; }
    await act.run(state);
    clampAll(state);
    recomputeReckless(state);          // 這一季按了對齊研究，這一季之後的格就讀一般版

    tickEconomy(state);
    tickRivals(state);
    tickDawn(state);
    publicTick(state);
    accordTick(state);
    recomputeRisk(state);
    if (AUTO && process.env.TRACE) console.log('T' + String(state.turn).padStart(2) +
      ' 能力 ' + round1(state.cap).toString().padStart(5) + ' L' + levelOf(state.cap) +
      ' Δ' + round1(state.deltaQ ? state.deltaQ.cap : 0).toString().padStart(5) +
      ' $' + round0(state.money).toString().padStart(4) + ' 算力' + round0(state.compute) +
      ' 行動:' + act.id + '（' + act.label + '）');

    const doom = await rollPlayerIncident(state);
    await rollLeak(state);
    recomputeRisk(state);
    unlockTick(state);          // 要在結算頁之前：那一頁會把 state.news 印完並清掉
    /*
     * 能力里程碑、公司地位與開源那一家的三拍排在季度結算頁**之前**。
     *
     * 它們是這一季的頭條，不是附註：跨過一個里程碑、或者公司從「新創」變成
     * 「業界要角」，是玩家這一季最想先知道的事。排在結算頁後面的時候，
     * 他先讀完一頁收支，才被告知剛才那一季其實發生了一件大事。
     * 三拍那一頁推的新聞版要讓緊接著的結算頁印出來（那一頁印完就清掉 state.news）。
     * 開源那一格的社群回饋接在三拍後面；三拍演了的那一季不演（一季最多一頁社群）。
     *
     * checkMilestones 拿 state.log 當暫存區，所以它一定要把 log 還回去 ——
     * 見那一支裡的註解。
     */
    await checkMilestones(state);
    await checkStage(state);
    const beat = await osBeatEvent(state);
    await communityEvent(state, beat);
    await reportScreen(state);

    await jointHaltEvent(state);
    await selfHaltEvent(state);        // 紅隊報告第 41 頁讓對方送了一份通報給你（一場一次）
    /*
     * 三頁一次性的解說，順序就是玩家拿到它們的順序：L1 拿到對齊研究、
     * L2 攤開風險組、L2 拿到紅隊演練。風險揭露那一頁的最後一段寫了
     * 「紅隊演練也在今天解鎖」，下一頁接著寫它防的是什麼 —— 夾在中間的話
     * 那句話會指向一頁還沒出現的東西。
     */
    await checkAlignUnlock(state);     // 跨進 L1 的那一季，印一次對齊是什麼
    await checkRiskReveal(state);      // 跨進 L2 的那一季，風險組一次攤開
    await checkRedteamUnlock(state);   // 同一季，印一次紅隊是什麼
    await checkSafetyChain(state);
    await checkGrace(state, measuredLedger);
    await checkTakeoff(state);
    await dawnReport(state);
    await accordStageEvent(state);
    await talkEvent(state);
    await pactEvent(state);
    await checkLevelUp(state);
    await stargateOffer(state);
    await stargatePhase2(state);
    await taipeiLine(state);
    await checkDefection(state);
    await checkLegend(state);
    await checkOtherLegends(state);
    await recruitOffer(state);
    await publicEvent(state);
    await oracleEvent(state);
    await patronEvent(state);
    await checkHistorics(state);
    await opaquePlanEvent(state);
    await dawnContactEvent(state);
    await openSourceEvent(state);
    await secretEvent(state);
    await rivalEvent(state);
    if (state.safetyGift) await checkSafetyChain(state);   // Signatory 第三級送的那一格：答應的同一季演下一頁
    await minorEvent(state);
    await forcedChains(state);
    await chainEvent(state);
    await runPending(state);
    await accordSign(state);   // 這一季才被別人推滿的，也要走到問；問過的（簽了、後來公約失效）直接簽
    if (state.log.length) await reportScreen(state, '這一季的後續');
    /*
     * 這一季所有的事件都結算完了，在算風險與結局之前夾一次。
     * 內容裡有兩百多處直接寫 state.talent += 3 之類的，全部靠 clampAll 收尾；
     * 只要最後一個動它的人在本季最後一次 clampAll 之後，就會漏出去。
     * 實測 120 場有一場的人才跑到 104 —— 儀表板那一欄是 0~100，
     * 玩家會看到「人才 104」。test/regression/determinism.test.mjs 檢查這件事。
     */
    settleDebt(state, snap.debt);      // L2 之前，這一季安全債的淨增只算一半
    clampAll(state);
    recomputeRisk(state);
    await credDoorsEvent(state);       // 共管只差公信力的第一季演一頁（一場一次），讀的是夾過的值

    state.deltaQ = { cap: state.cap - snap.cap, align: state.align - snap.align,
                     trust: state.trust - snap.trust, money: state.money - snap.money };
    advance(state);
    if (doom) return [doom];
    const end = checkEnd(state);
    if (end) return end;
  }
}
