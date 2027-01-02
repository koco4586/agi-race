import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { fixTerm, makeState, report } from '../helpers.mjs';

/*
 * 跟玩家在哪裡有關的字照開局換：通用版照美國寫（州、參議員、國會），開源那一格與台北各有自己那一版，
 * 寫在以開局為鍵的表裡（*_ORIGIN_WORDS 那幾張模組表、照季換的 PACK3_SEASON、選項上的 labelBy／tagBy）。
 * 車庫與國防部讀通用版是規則，不是缺格。這一支檢查讀法、形狀與「沒有地域字」，不檢查字面：
 * 通用版的原句當場畫，這一檔不另寫，改通用版的字這一支不紅；作者挑定的通用版句子由 picked-words.test.mjs 逐字檢查。
 *
 * 鍵是這一支自己編的代號，CELL 寫每一個鍵讀的是哪一張表的哪一格（或哪一則事件第幾項的 labelBy／tagBy）。
 * 一個鍵畫在一處的第幾個元素，載入時把那一格換成探針字、用讀得到它的開局畫那一處找出來（POS）；
 * 那個位置上車庫照常畫的（PLAIN）就是原字（ORIG）。通用版那一份（GENERIC）是以開局為鍵的表（模組表、PACK3_SEASON、
 * 選項上的 labelBy／tagBy）裡開源那一格與台北那一版都拿掉之後車庫畫的，同一個位置的字是 GEN：車庫若讀到開局那幾版，
 * ORIG 跟著變、GEN 不會。H2、H7、H9 拿車庫與國防部畫的跟 GENERIC、GEN 比。字頭只是分類：
 *   T、F      只換地域字的格。only 的那幾處只有開源那一格換，其餘兩格都換
 *   J、K      地域字補遺：J 在第一段，K 在第二段那幾則（選舉、公投、試算表、自動電話）；哪一格讀得到照 CELLS
 *   其餘      開源那一格或台北整句重寫、新加的格（HP、HC、HS、HZ-…；TP-、HT-、TPW-、CO-TP-、SITE-、R3-25…），照 CELLS
 *   R3-25…    台北電費那一條線（B39）：熱浪、傍晚降載、電費帳單三則台北自己那一版，台北一定要有、跟通用版不同
 *
 *   H1 開源版與台北版     畫出來的字不含 FORBIDDEN 那幾個詞、「州」只在「杭州」裡（台北版同一張清單，只拿掉里長）、沒有佔位；
 *      不帶地域字         每一處只換它讀得到的那幾格的元素，每一格的探針字畫在恰好一個元素上
 *   H2 車庫與國防部讀通用版 車庫與國防部每一處每一格畫的都是通用版那一句（GEN；同一個鍵畫在幾處，每一處都比那一句）；
 *                         台北讀不到自己那一版的格也讀通用版，台北說明池那幾處換在開源版換的位置
 *   H3 表的形狀           換字的表沒有原型、鍵恰好是那幾格；台北是自己的物件、短鍵是開源版的全部加只有台北的那幾個；
 *                         每一個鍵讀得到的那一格非空、沒有佔位；電費那幾格台北一定要有、跟原字不同，畫出來的元素數跟
 *                         那一格讀通用版時一樣（兩行的回聲兩行、一行的一行：B39_SHAPE）；換字不寫 state、不抽亂數
 *   H4 寬度與折行         新字照寫的規矩：不寬於原字加 6 欄（整句重寫的格照 HZ_OWN、TP_OWN 的上限）、內文 38 欄末行至少三個字、
 *                         選項名與 kicker 不寬於原字、標題、業界動態、共管季末新聞、結算句、行動選單與選項說明的上限；
 *                         screenW 44～96 不切開英數
 *   H5 開源提案三支       領先 0 以下讀不領先那一支、大於 4 讀領先那一支，車庫與開源那一格同一份（每一個幅度都跟車庫另一個
 *                         幅度畫的那一份比）；0 到 4 之間是小幅領先那一支；開源那一格第二、三次讀 mid
 *   H6 完整開源的結算句   曙光已揭露而且低於上一代時多一筆，否則沒有；拉的算式不變
 *   H7 早期文件           開源版只換 T11a～T11c 那幾處、使命宣言接回開局那一句、新字不寫人數；台北同樣那幾處換自己那一版；
 *                         車庫與國防部畫的是通用版那一份（GENERIC）
 *   H8 第 2 階的稱呼      還沒答過開源提案時讀 STAGE_NAMES_UNOPENED；第一次答開源提案那一季結算句寫翻過來的那一刻
 *   H9 選項名換字的一致   選單、時間線、結算那一行、記憶讀同一個名字（choiceEvent 與公開呼籲）；電費帳單那一則畫出來的
 *                         考據台北讀 refBy（events.mjs 的 refOf），其餘讀通用版
 *   H10 第一段的用字      每一個 J 鍵：開源版不含代議與遊說那幾個詞、台北版不含議員、議會、郡；兩版都換了；讀不到自己那一版的
 *                         格讀通用版；J35、K24、K25 的開源版同寫「主管部門」
 *   H11 第二段不寫選舉    開源那一格畫出來的那幾則（每一條回聲、選項名與說明；後續、輿論與季末新聞走遊戲自己那一支）
 *                         不含選舉那幾個字；台北畫這幾則，只有讀得到台北版的 J、K 鍵與 SITE 格那幾個元素跟車庫不同
 *   H12 第二段的結構與效果 那幾則開源版跟車庫比：不同的元素恰好是 K 鍵；元素數、選項數、hint 與價相同；每一項的效果在
 *                         只差 origin 的 state 上、同一顆種子跑出同一行與同一份 state（字串欄位不算，排進去的後續 id 算）；
 *                         ACCORD_SETBACK 的句數與順序不變
 *   H13 不帶陣營字        每一個開源版、台北版換過的字不含陣營那一張清單的詞
 * H4、H13 量的是畫出來的新字，前提是每一格在畫面上找得到位置（H1 檢查）：找不到的那幾格，兩條的第一個斷言
 * 就紅、第一行是「前提沒成立」，不混進寬度與陣營字那一張清單。
 *   H14 台北說明池的格    業界動態台北那一組（成對、排在開源那一組前面、證明之前跟 taipeiPreProof 同一個判斷、另外三格抽不到）；
 *                         神諭那幾頁命名之前那一段（表沒有原型、鍵是開源那一格與台北、各畫在命名那一段之前、不畫別格那一段、
 *                         車庫沒有）；都沒有佔位
 *   H15 台北那一格要齊    *_ORIGIN_WORDS、PACK3_SEASON、STAGE_BODY、STAGE_NAMES：表沒有原型、只有開局鍵；開源版的每一個鍵
 *                         （每一階）台北也有，或那一格寫 SAME（core/tables.mjs：讀通用版是有意的）；SAME 那一格台北畫出來的
 *                         是通用版那一句。選項上的 tagBy／labelBy 不在這一條（只有開源那一格的那幾項，台北讀通用版）
 *
 * 台北說明池那幾格（業界動態台北那一組、神諭那一段、第一份文件台北版）是台北自己寫的字，不是把原字換掉地域字：
 * 不進 H1、H4 那一套（字裡可以寫「美國」）。H2、H3、H7 檢查第一份文件台北版換在開源版換的位置、沒有佔位；
 * 業界動態那一處（newsOf）不算台北那一組，那一組與神諭那一段由 H14 檢查。自動電話台北那三句（K23～K25）也是台北自己的字，
 * 但放在換地域字的表裡，照 K 鍵走 H1～H4（H11 的選舉字只檢查開源那一格：台北可以寫「傳票」）。
 *
 * 整句重寫或新加的格（HZ_OWN、TP_OWN 那幾格）H4 的寬度照那兩張的上限，不照「不寬於原字加 6 欄」（那一條檢查的是只換地域字的格），
 * 其餘的規矩照舊。只有台北寫了的格（TP_NEW）通用版那一句照舊是原字；其中 HZ_TP 那幾格開源那一格也有自己那一版。
 * 園區那幾句（SITE-）每一句都畫：H1 檢查台北換了、H2 檢查車庫與國防部讀通用版，開源那一格讀到台北的字 H1 也會紅。
 * 電費帳單第 3 項的說明（J16）台北也有自己那一版。九份指引讀電費帳單選第 2 項的那一行（CO-TP-2）只有台北，選第 1 項的局與
 * 另外三格讀通用版：那一則照電費帳單選第 1、2 項各畫一次。
 * H6、H8、H9、H11 要按數字鍵挑選項或收畫面，不能 enableAuto()：AUTO 下 select() 自己挑、out() 是空操作。
 */

fixTerm(100, 80);
const U = await import('../../src/core/util.mjs');
const { C, displayWidth, rand, round1, seedRng, strip, syncW, unseedRng, wrap } = U;
syncW();
const T = await import('../../src/core/term.mjs');
await import('../../src/registry.mjs');
T.setNoPause(true);

const { SAME, STAGES, STAGE_NAMES, STAGE_NAMES_UNOPENED, accordPhase, stageName } = await import('../../src/core/tables.mjs');
const { COMPANIES, COMPANY_BY_KEY } = await import('../../src/state.mjs');
const { ACTIONS, ACTION_ORIGIN_WORDS, appealPage, paperLine, testifyLine } = await import('../../src/actions.mjs');
const { ACCORD_ORIGIN_WORDS, ACCORD_SETBACK, ACCORD_STAGES, PACT_EVENTS, TALK_EVENTS, accordStageBody, accordTick, phaseLine,
  setbackLine } = await import('../../src/storylines/accord.mjs');
const { HISTORICS, HISTORIC_ORIGIN_WORDS, checkHistorics } = await import('../../src/historics/historics-1.mjs');
const { HISTORIC_EXTRA_ORIGIN_WORDS } = await import('../../src/historics/historics-2.mjs');
const { GRACE_CHAIN, GRACE_ORIGIN_WORDS } = await import('../../src/grace.mjs');
const { CHAINS, FLAVOR, MINOR, PACK1_ORIGIN_WORDS, flavorNews, flavorText } = await import('../../src/events/event-pack-1.mjs');
const { PACK2_ORIGIN_WORDS } = await import('../../src/events/event-pack-2.mjs');
const { PACK3_ORIGIN_WORDS, PACK3_SEASON } = await import('../../src/events/event-pack-3.mjs');
const { PACK4_ORIGIN_WORDS } = await import('../../src/events/event-pack-4.mjs');
const { COVENANT_ORIGIN_WORDS } = await import('../../src/events/rival-covenant.mjs');
const { RIVAL_EVENTS, RIVAL_VISITS } = await import('../../src/events/rival-events.mjs');
const { CHAIN_FOLLOWUPS } = await import('../../src/events/followups.mjs');
const { FOLLOWUP_ORIGIN_WORDS, followupKicker } = await import('../../src/events.mjs');
const { INCIDENT_EXTRA_ORIGIN_WORDS } = await import('../../src/events/incidents-extra.mjs');
const { INCIDENTS, INCIDENT_ORIGIN_WORDS, leakPage } = await import('../../src/incidents.mjs');
const { DAWN_ORIGIN_WORDS, dawnReportPage } = await import('../../src/storylines/dawn.mjs');
const { SECRETS, SECRET_ORIGIN_WORDS } = await import('../../src/storylines/secret.mjs');
const { MILESTONES, MILESTONE_ORIGIN_WORDS, milestonePage } = await import('../../src/milestones.mjs');
const { OPINION_ORIGIN_WORDS, PUBLIC_EVENTS, STAGE_BODY, checkStage, levelBody, publicEvent, publicTitle, stagePage } =
  await import('../../src/opinion.mjs');
const { OS_EXTRA, OS_PAGES, openSourceEvent, openSourcePage } = await import('../../src/storylines/opensource.mjs');
const { choiceEvent, decideItems, optionItems } = await import('../../src/events.mjs');
const { runPending } = await import('../../src/quarter-events.mjs');
const { bodyOf, logRows, newsRows } = await import('../../src/screens.mjs');
const { header, statusStrip } = await import('../../src/dashboard.mjs');
const { actionMenu } = await import('../../src/loop.mjs');
const { ORACLE_ORIGIN_PARA, oracleEvent } = await import('../../src/storylines/oracle.mjs');
const { taipeiPreProof } = await import('../../src/roster.mjs');

/* 全球算力普查那一則決定型抉擇第一項的說明（T5a、T5b）：開源那一格與台北讀自己的兩句，第二行接同一個句尾 */
const CENSUS = HISTORICS.find((one) => one.id === 'computeCensus');
const censusTag = (st) => decideItems(st, CENSUS, '金框')[0].tag;

/*
 * 每一個鍵讀的那一格：[表, 短鍵]（以開局為鍵的模組表；PACK3_SEASON 照季換，四季同一個位置），
 * 或 [事件 id, 第幾項（0 起算）, 'labelBy' 或 'tagBy']（那一項以開局為鍵的名字或說明）。
 * 字不寫在這裡：原字是車庫那一份同一個位置畫出來的，開源版與台北版是那一格那兩個開局的值。
 */
const CELL = {
  T1: ['ACTION_ORIGIN_WORDS', 'testifyFirst'], T2a: ['ACTION_ORIGIN_WORDS', 'testifyLabel'],
  T2b: ['ACTION_ORIGIN_WORDS', 'paperRead'], T3: ['ACCORD_ORIGIN_WORDS', 'theirAsk'], T4: ['talkDefense', 0, 'tagBy'],
  T5a: ['HISTORIC_ORIGIN_WORDS', 'censusFirst'], T5b: ['HISTORIC_ORIGIN_WORDS', 'censusList'],
  T6a: ['ACCORD_ORIGIN_WORDS', 'pactHearing'], T6b: ['ACCORD_ORIGIN_WORDS', 'pactRotation'],
  T6c: ['pactDomestic', 0, 'tagBy'], T7: ['ACCORD_ORIGIN_WORDS', 'ratifyFail'], T8: ['PACK1_ORIGIN_WORDS', 'senatorDraft'],
  T9: ['PACK1_ORIGIN_WORDS', 'lawsuitTitle'], T10a: ['COVENANT_ORIGIN_WORDS', 'visitLaw'],
  T10b: ['COVENANT_ORIGIN_WORDS', 'visitStatute'], T11a: ['SECRET_ORIGIN_WORDS', 'founders'],
  T11b: ['SECRET_ORIGIN_WORDS', 'mission'], T11c: ['SECRET_ORIGIN_WORDS', 'signers'],
  T15: ['MILESTONE_ORIGIN_WORDS', 'persuasionElder'], F2: ['INCIDENT_ORIGIN_WORDS', 'leakSummons'],
  F3: ['DAWN_ORIGIN_WORDS', 'hearing'], F4a: ['FOLLOWUP_ORIGIN_WORDS', 'returnsAsk'],
  F4b: ['FOLLOWUP_ORIGIN_WORDS', 'allySaid'], F5: ['PACK1_ORIGIN_WORDS', 'adLabel'], F6: ['neighbor_hum', 2, 'tagBy'],
  'F7-t': ['PACK2_ORIGIN_WORDS', 'vsFedTitle'], 'F7-b1': ['PACK2_ORIGIN_WORDS', 'vsFedSplit'],
  'F7-b2': ['PACK2_ORIGIN_WORDS', 'vsFedDraft'], 'F7-e1': ['PACK2_ORIGIN_WORDS', 'vsFedEcho'],
  'F7-o1': ['state_vs_fed', 0, 'labelBy'], 'F7-o2': ['state_vs_fed', 1, 'labelBy'], 'F7-o3': ['state_vs_fed', 2, 'labelBy'],
  'F8-t': ['PACK3_ORIGIN_WORDS', 'patchTitle'], 'F8-b1': ['PACK3_ORIGIN_WORDS', 'patchCount'],
  'F8-b2': ['PACK3_ORIGIN_WORDS', 'patchConflict'], 'F8-b3': ['PACK3_ORIGIN_WORDS', 'patchFreeze'],
  'F8-e3': ['PACK3_ORIGIN_WORDS', 'patchSuit'], 'F8-o1': ['state_patchwork', 0, 'labelBy'],
  F9: ['PACK3_ORIGIN_WORDS', 'ratepayerBill'], F10: ['ACCORD_ORIGIN_WORDS', 'ratifyWin'],
  F11: ['ACCORD_ORIGIN_WORDS', 'pactAuthor'], F12: ['INCIDENT_EXTRA_ORIGIN_WORDS', 'gridDispatch'],
  F13: ['PACK4_ORIGIN_WORDS', 'courtFormat'], F14: ['campus_lease', 2, 'labelBy'],
  F15: ['OPINION_ORIGIN_WORDS', 'staffLetter'], J1: ['ACTION_ORIGIN_WORDS', 'lobbyPitch'],
  J2: ['ACTION_ORIGIN_WORDS', 'appealMember'], J3: ['ACCORD_ORIGIN_WORDS', 'backchannelMemo'],
  J4: ['PACK1_ORIGIN_WORDS', 'senatorTitle'], J5: ['PACK1_ORIGIN_WORDS', 'senatorBill'],
  J6: ['PACK1_ORIGIN_WORDS', 'senatorLobby'], J7: ['PACK1_ORIGIN_WORDS', 'waterMeeting'],
  J8: ['PACK1_ORIGIN_WORDS', 'budgetNews'], J9: ['deepfake_ceo', 2, 'tagBy'], J10: ['celeb_voice', 2, 'tagBy'],
  J11: ['PACK2_ORIGIN_WORDS', 'vsFedSenator'], J12: ['PACK2_ORIGIN_WORDS', 'drillQuestion'],
  J13: ['PACK2_ORIGIN_WORDS', 'leaseLevy'], J14: ['PACK2_ORIGIN_WORDS', 'leaseCallWater'],
  J15: ['PACK2_ORIGIN_WORDS', 'leaseCallWell'], J16: ['ratepayer', 2, 'tagBy'], J17: ['PACK3_ORIGIN_WORDS', 'hearingMember'],
  J18: ['PACK3_ORIGIN_WORDS', 'hearingUnaware'], J19: ['PACK3_ORIGIN_WORDS', 'patchVote'],
  J20: ['state_patchwork', 2, 'tagBy'], J21: ['GRACE_ORIGIN_WORDS', 'g2Hearing'],
  J22: ['HISTORIC_EXTRA_ORIGIN_WORDS', 'hearingPraise'], J23: ['ACCORD_ORIGIN_WORDS', 'leakRetreat'],
  J24: ['OPINION_ORIGIN_WORDS', 'levelSenator'], J25: ['PACK1_ORIGIN_WORDS', 'curtailShare'],
  J26: ['PACK1_ORIGIN_WORDS', 'curtailList'], J27: ['PACK1_ORIGIN_WORDS', 'townPower'],
  J28: ['FOLLOWUP_ORIGIN_WORDS', 'votesCounties'], J29: ['PACK1_ORIGIN_WORDS', 'opsTitle'],
  J30: ['PACK1_ORIGIN_WORDS', 'opsSides'], J31: ['PACK1_ORIGIN_WORDS', 'opsTools'], J32: ['PACK1_ORIGIN_WORDS', 'opsReports'],
  J33: ['PACK1_ORIGIN_WORDS', 'opsPayers'], J34: ['election_ops', 0, 'tagBy'],
  J35: ['HISTORIC_EXTRA_ORIGIN_WORDS', 'outageFiling'], K1: ['PACK1_ORIGIN_WORDS', 'opsTitle'],
  K2: ['PACK1_ORIGIN_WORDS', 'opsSides'], K3: ['PACK1_ORIGIN_WORDS', 'opsTools'], K4: ['PACK1_ORIGIN_WORDS', 'opsReports'],
  K5: ['PACK1_ORIGIN_WORDS', 'opsPayers'], K6: ['PACK1_ORIGIN_WORDS', 'opsDays'], K7: ['election_ops', 0, 'labelBy'],
  K8: ['election_ops', 0, 'tagBy'], K9: ['PACK1_ORIGIN_WORDS', 'townTitle'], K10: ['PACK1_ORIGIN_WORDS', 'townPower'],
  K11: ['PACK1_ORIGIN_WORDS', 'townQuestion'], K12: ['PACK1_ORIGIN_WORDS', 'townPhoto'],
  K13: ['PACK1_ORIGIN_WORDS', 'townMeeting'], K14: ['datacenter_town', 1, 'labelBy'],
  K15: ['FOLLOWUP_ORIGIN_WORDS', 'votesKicker'], K16: ['FOLLOWUP_ORIGIN_WORDS', 'votesTitle'],
  K17: ['FOLLOWUP_ORIGIN_WORDS', 'votesDay'], K18: ['FOLLOWUP_ORIGIN_WORDS', 'votesCounties'],
  K19: ['FOLLOWUP_ORIGIN_WORDS', 'leaksMargin'], K20: ['FOLLOWUP_ORIGIN_WORDS', 'leaksColumn'],
  K21: ['FOLLOWUP_ORIGIN_WORDS', 'leaksVillages'], K22: ['town_deal_leaks', 0, 'tagBy'],
  K23: ['PACK3_SEASON', 'robocallVoice'], K24: ['PACK3_ORIGIN_WORDS', 'robocallSummons'],
  K25: ['PACK3_ORIGIN_WORDS', 'robocallFile'], K26: ['OPINION_ORIGIN_WORDS', 'electionTitle'],
  K27: ['OPINION_ORIGIN_WORDS', 'electionGovts'], K28: ['OPINION_ORIGIN_WORDS', 'electionInspect'],
  K29: ['ACCORD_ORIGIN_WORDS', 'setbackTeam'], K30: ['PACK2_ORIGIN_WORDS', 'memeStage'],
  K31: ['PACK1_ORIGIN_WORDS', 'townFor'], K32: ['PACK1_ORIGIN_WORDS', 'townAgainst'],
  'HP-q': ['ACCORD_ORIGIN_WORDS', 'pactQuote'], 'HP-poll': ['ACCORD_ORIGIN_WORDS', 'pactPoll'],
  'HC-b3': ['PACK1_ORIGIN_WORDS', 'catchupShare'], 'HC-l1': ['oss_catchup', 0, 'labelBy'],
  'HC-t1': ['oss_catchup', 0, 'tagBy'], 'HC-l2': ['oss_catchup', 1, 'labelBy'], 'HC-t2': ['oss_catchup', 1, 'tagBy'],
  'HS-a7': ['HISTORIC_ORIGIN_WORDS', 'censusTop'], 'HS-a9': ['HISTORIC_ORIGIN_WORDS', 'censusYou'],
  'HS-a11': ['HISTORIC_ORIGIN_WORDS', 'censusWatch'], J36: ['PACK2_ORIGIN_WORDS', 'leaseSaid'],
  J37: ['PACK1_ORIGIN_WORDS', 'townSlide'], 'TP-rent': ['PACK1_ORIGIN_WORDS', 'rentNews'],
  'HT-1': ['DAWN_ORIGIN_WORDS', 'statePlan'], 'HT-2': ['PACK1_ORIGIN_WORDS', 'heatNews'],
  'HT-3': ['ACCORD_ORIGIN_WORDS', 'stageFlags'], 'HT-4': ['ACCORD_ORIGIN_WORDS', 'stageCritic'],
  'TPW-5': ['PACK3_ORIGIN_WORDS', 'patchNine'], 'TPW-6': ['PACK3_ORIGIN_WORDS', 'patchOther'],
  'CO-TP-2': ['PACK3_ORIGIN_WORDS', 'patchSubsidy'], 'SITE-01': ['PACK1_ORIGIN_WORDS', 'siteDoc'],
  'SITE-02': ['grid_curtail', 1, 'tagBy'], 'SITE-03': ['coolant_leak', 0, 'labelBy'],
  'SITE-04': ['PACK1_ORIGIN_WORDS', 'siteLeakQ'], 'SITE-05': ['datacenter_town', 2, 'tagBy'],
  'SITE-06': ['PACK2_ORIGIN_WORDS', 'siteNew'], 'SITE-07': ['transformer_queue', 2, 'labelBy'],
  'SITE-08': ['PACK2_ORIGIN_WORDS', 'siteHum'], 'SITE-09': ['PACK2_ORIGIN_WORDS', 'siteVigil'],
  'SITE-10': ['PACK2_ORIGIN_WORDS', 'siteBadge'], 'SITE-11': ['PACK3_ORIGIN_WORDS', 'siteRate'],
  'SITE-12': ['PACK4_ORIGIN_WORDS', 'siteEff'], 'SITE-13': ['PACK4_ORIGIN_WORDS', 'siteTotal'],
  'SITE-14': ['jevons_watt', 1, 'tagBy'], 'SITE-15': ['FOLLOWUP_ORIGIN_WORDS', 'siteKicker'],
  'SITE-16': ['FOLLOWUP_ORIGIN_WORDS', 'siteOffshore'], 'SITE-17': ['HISTORIC_ORIGIN_WORDS', 'siteLine'],
  'SITE-18': ['HISTORIC_ORIGIN_WORDS', 'ignitionTl'], 'SITE-19': ['OPINION_ORIGIN_WORDS', 'siteCrowd'],
  'TP-low': ['ACTION_ORIGIN_WORDS', 'testifyLow'], 'R3-25a': ['PACK3_ORIGIN_WORDS', 'ratepayerCause'],
  'R3-25e': ['PACK3_ORIGIN_WORDS', 'ratepayerBought'], 'R3-25f': ['PACK3_ORIGIN_WORDS', 'ratepayerCut'],
  'R3-25g': ['grid_curtail', 2, 'labelBy'], 'R3-25h': ['PACK3_ORIGIN_WORDS', 'curtailBought'],
  'R3-25j': ['PACK1_ORIGIN_WORDS', 'curtailReserve'], 'R3-25k': ['ratepayer', 0, 'labelBy'],
  'HZ-R3-23a': ['ACCORD_ORIGIN_WORDS', 'defenseFrom'], 'HZ-R3-23b': ['ACCORD_ORIGIN_WORDS', 'defenseClerk'],
  'HZ-R3-23d': ['ACCORD_ORIGIN_WORDS', 'stageTour'], 'HZ-R3-24-3a': ['ACCORD_ORIGIN_WORDS', 'weightsBoard'],
  'HZ-R3-23i': ['ACCORD_ORIGIN_WORDS', 'ratifyGhost'], 'HZ-R3-23j': ['pactDomestic', 0, 'labelBy'],
};
const TABLES = { ACTION_ORIGIN_WORDS, ACCORD_ORIGIN_WORDS, COVENANT_ORIGIN_WORDS, DAWN_ORIGIN_WORDS, FOLLOWUP_ORIGIN_WORDS,
  GRACE_ORIGIN_WORDS, HISTORIC_EXTRA_ORIGIN_WORDS, HISTORIC_ORIGIN_WORDS, INCIDENT_EXTRA_ORIGIN_WORDS, INCIDENT_ORIGIN_WORDS,
  MILESTONE_ORIGIN_WORDS, OPINION_ORIGIN_WORDS, PACK1_ORIGIN_WORDS, PACK2_ORIGIN_WORDS, PACK3_ORIGIN_WORDS, PACK3_SEASON,
  PACK4_ORIGIN_WORDS, SECRET_ORIGIN_WORDS };
/* 選項上掛 labelBy／tagBy 的那幾則從這幾池找 */
const EVENTS = [...MINOR, ...CHAINS, ...Object.values(CHAIN_FOLLOWUPS), ...TALK_EVENTS, ...PACT_EVENTS];
const optionOf = (id, at) => {
  const e = EVENTS.find((one) => one.id === id);
  if (!e || !e.opts || !e.opts[at]) throw new Error('CELL 指到的 ' + id + ' 第 ' + (at + 1) + ' 項不在');
  return e.opts[at];
};
/* 那一格那一個開局現在的值（沒有那一格是 undefined；兩行以上的格是陣列，PACK3_SEASON 是四季的陣列） */
function cellValue(key, origin) {
  const [where, at, field] = CELL[key];
  if (field) {
    const by = optionOf(where, at)[field];
    return by ? by[origin] : undefined;
  }
  return (TABLES[where][origin] || {})[at];
}
/* 那一格那一個開局換成 value，回傳換回去的那一支（本來沒有那一格的，換回去就拿掉） */
function swapCell(key, origin, value) {
  const [where, at, field] = CELL[key];
  const opt = field ? optionOf(where, at) : null;
  const hadBy = !field || !!opt[field];
  if (field && !opt[field]) opt[field] = Object.create(null);
  const box = field ? opt[field] : TABLES[where][origin];
  const slot = field ? origin : at;
  const had = slot in box;
  const was = box[slot];
  box[slot] = value;
  return () => {
    if (had) box[slot] = was;
    else delete box[slot];
    if (!hadBy) delete opt[field];
  };
}
/*
 * 地域字補遺的鍵讀得到自己那一版的格：J1～J26、J35 有開源版，其中 HZ_J 那幾格（選項上的 tagBy，只有開源那一格）以外台北也有
 * 自己那一版；J27～J34 只有台北在第一段換（同一個元素開源那一格在第二段，是 K 鍵），J36、J37 也只有台北；K 鍵開源那一格都有，
 * 台北有自己那一版的是 TP_K（選項名與說明、跟 J 鍵同一個元素的那幾個除外）。開源那一格整句重寫或新加的鍵（HZ_NEW、HZ_B39）
 * 只有開源那一格；台北寫了的格（TP_NEW）只有台北，其中 HZ_TP 那幾格兩格都有。九份指引讀電費帳單選第 2 項的那一行 CO-TP-2
 * 也在 TP_NEW、只有台北。電費那一條線的格（B39）只有台北。
 */
const B39 = Object.keys(CELL).filter((key) => key.startsWith('R3-25'));
const HZ_J = ['J9', 'J10', 'J20'];
const BOTH_J = ['J1', 'J2', 'J3', 'J4', 'J5', 'J6', 'J7', 'J8', 'J11', 'J12', 'J13', 'J14', 'J15', 'J16', 'J17', 'J18', 'J19', 'J21',
  'J22', 'J23', 'J24', 'J25', 'J26', 'J35'];
const TP_J = ['J27', 'J28', 'J29', 'J30', 'J31', 'J32', 'J33', 'J34', 'J36', 'J37'];
const K_KEYS = Object.keys(CELL).filter((key) => key.startsWith('K'));
const TP_K = ['K6', 'K9', 'K11', 'K12', 'K13', 'K15', 'K16', 'K17', 'K19', 'K20', 'K21', 'K23', 'K24', 'K25', 'K26', 'K27', 'K28',
  'K29', 'K30', 'K31', 'K32'];
const HZ_NEW = ['HP-q', 'HP-poll', 'HC-b3', 'HC-l1', 'HC-t1', 'HC-l2', 'HC-t2', 'HS-a7', 'HS-a9', 'HS-a11'];
const TP_NEW = ['TP-rent', 'HT-1', 'HT-2', 'HT-3', 'HT-4', 'TPW-5', 'TPW-6',
  ...Object.keys(CELL).filter((key) => key.startsWith('SITE-')), 'TP-low', 'CO-TP-2'];
const HZ_TP = ['TP-rent', 'HT-4', 'SITE-03', 'SITE-17', 'SITE-18'];
const HZ_B39 = ['HZ-R3-23a', 'HZ-R3-23b', 'HZ-R3-23d', 'HZ-R3-24-3a', 'HZ-R3-23i', 'HZ-R3-23j'];
const CELLS = Object.fromEntries([...HZ_J.map((key) => [key, ['hangzhou']]), ...BOTH_J.map((key) => [key, ['hangzhou', 'taipei']]),
  ...TP_J.map((key) => [key, ['taipei']]), ...K_KEYS.map((key) => [key, TP_K.includes(key) ? ['hangzhou', 'taipei'] : ['hangzhou']]),
  ...HZ_NEW.map((key) => [key, ['hangzhou']]), ...HZ_B39.map((key) => [key, ['hangzhou']]),
  ...TP_NEW.map((key) => [key, HZ_TP.includes(key) ? ['hangzhou', 'taipei'] : ['taipei']]), ...B39.map((key) => [key, ['taipei']])]);
/* 某一格讀不讀得到那一處那一個鍵自己那一版：J、K 鍵與整句重寫、新加的鍵照 CELLS；T、F 鍵 only 的那幾處只有開源那一格，其餘兩格 */
const readers = (key, site) => CELLS[key] || (site.only ? ['hangzhou'] : ['hangzhou', 'taipei']);
const reads = (origin, key, site) => readers(key, site).includes(origin);
/*
 * 開源那一格整句重寫或新加的格（作者挑定、一整句重寫，不是只換地域字）開源版的寬度上限，H4 拿它代替「不寬於原字加 6 欄」：
 * 作者定的數（T5b 是接上句尾的整行；SITE-18 照台北那一格的 42）。標題、選項名、說明那幾條照舊另核，
 * 標題只有 HZ_TITLE_OWN 那一格不比「原字加 4 欄」。
 */
const HZ_OWN = { T9: 42, J6: 80, F3: 80, T5a: 66, T5b: 66, 'HP-q': 80, 'HP-poll': 80, 'HC-b3': 80, 'HC-l1': 24, 'HC-t1': 66,
  'HC-l2': 24, 'HC-t2': 66, 'HS-a7': 80, 'HS-a9': 80, 'HS-a11': 80,
  T6a: 80, T6c: 88, T7: 80, J23: 80, 'TP-rent': 84, 'HT-4': 80, 'SITE-03': 18, 'SITE-17': 80, 'SITE-18': 42,
  'HZ-R3-23a': 80, 'HZ-R3-23b': 80, 'HZ-R3-23d': 80, 'HZ-R3-24-3a': 80, 'HZ-R3-23i': 80, 'HZ-R3-23j': 20 };
const HZ_TITLE_OWN = ['SITE-18'];
/*
 * 台北重寫或新加的那幾格（作者挑定、逐字兩格）台北版的寬度上限：作者定的數。
 * H4 拿它代替「不寬於原字加 6 欄」與標題的「不寬於原字加 4 欄」；kicker 不寬於原字、標題 42 欄、其餘的規矩照舊。
 */
const TP_OWN = { J1: 66, J3: 80, J6: 80, J8: 80, J12: 80, J13: 80, J14: 80, J15: 80, J19: 80, J24: 80, J35: 80, J36: 80, J37: 80,
  K6: 80, K9: 42, K11: 80, K12: 80, K13: 80, K15: 24, K16: 42, K17: 80, K19: 80, K20: 80, K21: 80, K23: 80, K26: 42, K27: 80, K28: 80,
  K29: 80, K30: 80, K31: 80, K32: 80, 'F8-t': 42, 'F8-b1': 80, 'F8-b2': 80, 'F8-b3': 80, 'TP-rent': 80, 'HT-1': 80, 'HT-2': 80,
  'HT-3': 80, 'HT-4': 80, 'TPW-5': 80, 'TPW-6': 80,
  'SITE-01': 42, 'SITE-02': 80, 'SITE-03': 24, 'SITE-04': 80, 'SITE-05': 80, 'SITE-06': 80, 'SITE-07': 24, 'SITE-08': 80,
  'SITE-09': 80, 'SITE-10': 42, 'SITE-11': 104, 'SITE-12': 80, 'SITE-13': 80, 'SITE-14': 80, 'SITE-15': 42, 'SITE-16': 80,
  'SITE-17': 80, 'SITE-18': 42, 'SITE-19': 80, 'TP-low': 76 };
/*
 * 電費那一條線（B39）那幾格，與同一條線換了台北字的三個既有的鍵（F9、TPW-5、T6c；SITE-11 同樣 104）：作者定的數。
 * TPW-5 照這一條線的上限 90
 */
Object.assign(TP_OWN, { 'R3-25a': 104, 'R3-25e': 90, 'R3-25f': 90, 'R3-25g': 24, 'R3-25h': 90, 'R3-25j': 90, 'R3-25k': 24,
  F9: 90, 'TPW-5': 90, T6c: 80 });
/*
 * 電費帳單第 3 項的說明（J16）照 46 欄選單說明的上限 36（選單說明截斷不折行）、九份指引讀電費帳單選第 2 項的那一行
 * （CO-TP-2）照作者定的上限 64
 */
Object.assign(TP_OWN, { J16: 36, 'CO-TP-2': 64 });
/* 開源那一格自己那一組公司地位每一階的名字（逐字） */
const HEAD_HZ_STAGES = ["沒人看好的團隊", "值得一試的選項", "開源社群的寵兒", "業界的預設選項", "家喻戶曉的名字", "世界各地的日常", "人類的公共財"];
/* 開源那一格第 2、3 次開源提案那一段，領先與落後兩支（逐字） */
const HEAD_HZ_LATER = [
  { lead: ["", "算過了：這一版放出去，後面追的人一個晚上就少走半年。", "會議只開了二十分鐘，討論的是哪一天放。"],
    trail: ["", "放出去之後，誰都能拿它跟別家的比，比輸的那幾項也藏不住。", "模型卡上「做不好的事」那一欄寫了兩頁。"] },
  { lead: ["", "這一版排世界第二，放出去誰都下載得到。", "研究員私下賭了一頓飯，賭別家幾天能靠它追上來；最短的一注是十一天。"],
    trail: ["", "這一版不是最強的；比它強的那幾個，沒有一個能整份拿走。", "這一次的代價不高。董事會只問了一句：一直這樣送，換到了什麼。"] },
];

const HZ = 'hangzhou';
const OTHERS = COMPANIES.map((co) => co.key).filter((key) => key !== HZ);
/* 開源版不准出現的字；「州」另外看（只准出現在「杭州」裡）。台北版同一張清單，只拿掉「里長」（台北准寫里長：作者定的） */
const FORBIDDEN = ['兩黨', '參議', '眾議', '國會', '美國', '政黨輪替', '聯邦', '國安顧問', '紐約時報', '里長'];
const FORBIDDEN_TP = FORBIDDEN.filter((word) => word !== '里長');
const regional = (text, origin = HZ) => (origin === 'taipei' ? FORBIDDEN_TP : FORBIDDEN).filter((word) => text.includes(word))
  .concat(text.split('杭州').join('').includes('州') ? ['州'] : []);
const letters = (row) => (strip(row).match(/[\p{L}\p{N}]/gu) || []).length;
const ALNUM = /[A-Za-z0-9]/;

/* rows 是 wrap(text, …) 的結果；斷點兩邊都是英數，就是把一段英數切開了（寫法照 origin-hangzhou-text.test.mjs） */
function alnumSplits(text, rows) {
  const src = Array.from(strip(text));
  const hits = [];
  let p = 0;
  rows.forEach((row, idx) => {
    for (const ch of Array.from(strip(row))) {
      while (p < src.length && src[p] !== ch && src[p] === ' ') p++;
      if (src[p] === ch) p++;
    }
    if (idx + 1 < rows.length && p > 0 && p < src.length && ALNUM.test(src[p - 1]) && ALNUM.test(src[p])) {
      hits.push('「…' + strip(row).slice(-6) + '｜' + strip(rows[idx + 1]).slice(0, 6) + '…」');
    }
  });
  return hits;
}

/** fn 跑完之後的下一個亂數，跟同一顆種子不跑 fn 的下一個亂數比：抽過亂數就不同 */
async function drewRandom(fn) {
  seedRng(17);
  const plain = rand();
  seedRng(17);
  let next = plain;
  try { await fn(); next = rand(); } finally { unseedRng(); }
  return next !== plain;
}

/** 跑 run()（會走到一個 select 的那種），select 掛上監聽之後按 key，直到它返回；畫面收起來不印，畫過的每一行（去色碼）回傳 */
async function press(run, key) {
  const prev = T.capBegin();
  let done = false;
  let lines = [];
  try {
    const going = run().then(() => { done = true; });
    for (let n = 0; n < 60 && !done; n++) {
      await new Promise((ok) => setImmediate(ok));
      if (!done) process.stdin.emit('keypress', key, { name: key });
    }
    await going;
  } finally {
    lines = T.capEnd(prev);
    process.stdin.removeAllListeners('keypress');
  }
  return lines.map(strip);
}

/** 收 fn 畫的每一行（去色碼） */
async function draw(fn) {
  const prev = T.capBegin();
  let lines = [];
  try { await fn(); } finally { lines = T.capEnd(prev); }
  return lines.map(strip);
}

/* 那個開局的中局；回聲讀的兩個選擇先記成選過（state_patchwork 第 1 項、resume_screen），換字的那幾行才畫得出來 */
const drawState = (origin, over = {}) => makeState({ origin, cap: 50, money: 5e9, turn: 20,
  chose: { state_patchwork: 0, resume_screen: 0 }, ...over });

const find = (pool, id) => {
  const e = pool.find((one) => one.id === id);
  assert.ok(e, '找不到 ' + id);
  return e;
};
const titleOf = (e, st) => (typeof e.t === 'function' ? e.t(st, {}) : e.t);
const onlyText = (list) => list.filter((one) => typeof one === 'string');
/* 一頁事件畫出來的字：標題、內文每一個元素、每一項的名字與說明（optionItems，跟 choiceEvent 同一份） */
const eventPage = (e, st) => onlyText([titleOf(e, st), ...bodyOf(e.b, st, {}),
  ...(e.opts ? optionItems(st, e).flatMap((it) => [it.label, it.tag]) : [])]);
/* 沒有選項的一頁（傳給 eventScreen 的物件）畫出來的字 */
const infoPage = (pg, st) => onlyText([pg.kicker, pg.title, ...bodyOf(pg.body, st, {}), ...(pg.fx || [])]);
/* 批准程序那一池（談成 win、談砸 fail）每一句抽到之後畫出來的樣子 */
const ratify = (st, kind) => {
  const ph = accordPhase(75);
  return ph[kind].map((line) => phaseLine(st, ph, line));
};
/* 回聲讀的那幾個選擇蓋在 st 的 chose 上（不改 st 本身） */
const picked = (st, picks) => ({ ...st, chose: { ...st.chose, ...picks } });
/* 行動選單上那一項在能力 cap 讀到的說明兩行 */
const actionTag = (id, st, cap) => ACTIONS.find((a) => a.id === id).tag({ ...st, cap });
/* 一則事件選單上每一項的名字與說明 */
const optionsOf = (e, st) => onlyText(optionItems(st, e).flatMap((it) => [it.label, it.tag]));
/* 標題與內文，不含選項（開局閘掉的選項說明在開源那一格本來就不同） */
const storyOf = (e, st) => onlyText([titleOf(e, st), ...bodyOf(e.b, st, {})]);
/* 台北那一組業界動態：某個台北的狀態抽得到、同一個狀態換成車庫就抽不到的每一則（證明之前、兩期、拒絕與停在第一期，民意與就緒高低） */
const TP_GRID = [];
for (const over of [{}, { taipeiPhase: 1 }, { taipeiPhase: 2 }, { taipeiDeclined: 1 }, { taipeiPhase: 1, taipeiDeclined: 2 }]) {
  for (const mood of [20, 60, 90]) for (const align of [40, 90]) TP_GRID.push(await makeState({ origin: 'taipei', cap: 100, mood, align, ...over }));
}
const TP_NEWS = FLAVOR.filter((f) => !!f.when && TP_GRID.some((st) => f.when(st) && !f.when({ ...st, origin: 'garage' })));
/* 業界動態每一則抽到之後畫出來的字。台北那一組不算：它是台北自己寫的字（不是換地域字），由 H14 檢查 */
const newsOf = (st) => FLAVOR.filter((f) => !TP_NEWS.includes(f)).map((f) => flavorText(st, f));

/*
 * 每一處：哪幾個鍵、在哪裡、怎麼畫（回傳畫出來的每一個元素）。only 的那幾處只有開源那一格換字，台北讀通用版；
 * J、K 鍵讀得到自己那一版的格見 CELLS。回聲那幾處自己帶 chose（picked）。
 * kind 是 H4 量那一個元素的方式（said 結算句、label 選項名、tag 選項說明、title 標題、news 業界動態、
 * body 內文、action 行動選單說明、kicker、setback 共管季末新聞）。
 */
/*
 * only 那幾處裡，台北給了自己那一版的：第一份文件（台北說明池）、全球算力普查第一項的說明兩行與說服好的那一版；
 * 普查的結果頁（台北寫 SAME）、talkDefense 照舊讀通用版
 */
const TP_OWN_SITES = ['first_document', '全球算力普查', 'persuasion 好的那一版'];
/* 第一份簡報（深紅框）的 kicker、標題與內文（效果行照開局換行數，不在這一處） */
const dawnFirst = (st) => {
  const pg = dawnReportPage(st, 1);
  return onlyText([pg.kicker, pg.title, ...pg.body]);
};
/*
 * 共管三場戲那一場這一次畫的內文，照位置取那幾個元素（0 起算）：同一頁其餘是現實的軍控史，不是換地域字的格，
 * 不進 H1 那一套。框架草案那一場第 2 個元素是台北換的那一句；批准程序那一場第 8、12 個元素是那三個月、戰略學者那一句
 */
const accordStageAt = (st, at, idx) => {
  const body = accordStageBody(st, ACCORD_STAGES.find((one) => one.at === at));
  return idx.map((i) => body[i]);
};
/*
 * ignition 時間線那一筆的第二句（SITE-18）：真的跑一次 checkHistorics（名單只有它、條件與機率換成一定成立，
 * 照 same-page.test.mjs 的 framed），收時間線最後一筆的 note。每一格載入時收一份（IGNITION_TL），畫法清單讀這一份，
 * 畫的時候不寫 state、不抽亂數；POS 探那一格的時候另收一份探針字那一版
 */
const IGNITION = find(HISTORICS, 'ignition');
async function ignitionNote(origin) {
  const st = await makeState({ origin, cap: 95, compute: 200, align: 90, money: 1e6, trust: 70, mood: 50, board: 50, reg: 50,
    accord: 50, stage: 4, turn: 30, incidents: 0 });
  st.seen.histRoster = '|ignition|';
  const at = HISTORICS.indexOf(IGNITION);
  HISTORICS[at] = { ...IGNITION, cond: () => true, p: 1 };
  seedRng(7);
  try { await draw(() => checkHistorics(st)); } finally { unseedRng(); HISTORICS[at] = IGNITION; }
  return st.timeline.at(-1).note;
}
const IGNITION_TL = Object.create(null);
for (const origin of ['garage', 'defense', HZ, 'taipei']) IGNITION_TL[origin] = await ignitionNote(origin);
const SITES = [
  /* 第一次作證的結算句：公信力高（T1）與低（TP-low，只有台北）各畫一次 */
  { where: '作證第一次的結算句', keys: ['T1', 'TP-low'], kind: 'said',
    draw: (st) => [testifyLine({ ...st, testified: 1 }, 60), testifyLine({ ...st, testified: 1 }, 40)] },
  /* 說明是一行字或幾行的陣列（作證那一項兩行）：攤平再收，每一行都進掃描（onlyText 只收字串，陣列不攤會整項漏掉） */
  { where: '公開呼籲選單', keys: ['T2a'], kind: 'label',
    draw: (st) => onlyText(appealPage(st).items.flatMap((it) => [it.label, ...[].concat(it.tag)])) },
  { where: '白皮書的結算句', keys: ['T2b'], kind: 'said', draw: (st) => [paperLine(st)] },
  { where: 'talkTheirAsk', keys: ['T3'], kind: 'body', draw: (st) => eventPage(find(TALK_EVENTS, 'talkTheirAsk'), st) },
  { where: 'talkDefense', keys: ['T4', 'HZ-R3-23a', 'HZ-R3-23b'], kind: 'tag', only: true,
    draw: (st) => eventPage(find(TALK_EVENTS, 'talkDefense'), st) },
  { where: 'talkWeights', keys: ['HZ-R3-24-3a'], kind: 'body', draw: (st) => eventPage(find(TALK_EVENTS, 'talkWeights'), st) },
  { where: 'pactDomestic', keys: ['F11', 'T6a', 'T6b', 'T6c', 'HP-q', 'HP-poll', 'HZ-R3-23j'], kind: 'body',
    draw: (st) => eventPage(find(PACT_EVENTS, 'pactDomestic'), st) },
  { where: '批准程序談成那一池', keys: ['F10'], kind: 'said', draw: (st) => ratify(st, 'win') },
  { where: '批准程序談砸那一池', keys: ['T7', 'HZ-R3-23i'], kind: 'said', draw: (st) => ratify(st, 'fail') },
  { where: '全球算力普查', keys: ['T5a', 'T5b'], kind: 'tag', only: true, draw: (st) => censusTag(st) },
  { where: '全球算力普查第一批簽的結果頁', keys: ['HS-a7', 'HS-a9', 'HS-a11'], kind: 'body', only: true,
    draw: (st) => bodyOf(CENSUS.decide[0].after, st, {}) },
  { where: '業界動態', keys: ['T8', 'F5', 'J8', 'J26', 'TP-rent', 'HT-2'], kind: 'news', draw: (st) => newsOf(st) },
  { where: '曙光第一份簡報', keys: ['HT-1'], kind: 'body', draw: (st) => dawnFirst(st) },
  { where: '共管框架草案那一場', keys: ['HT-3'], kind: 'body', draw: (st) => accordStageAt(st, 25, [1]) },
  { where: '共管批准程序那一場', keys: ['HZ-R3-23d', 'HT-4'], kind: 'body', draw: (st) => accordStageAt(st, 75, [7, 11]) },
  { where: 'lawsuit', keys: ['T9'], kind: 'title', draw: (st) => eventPage(find(CHAINS, 'lawsuit'), st) },
  { where: 'cov_visit2', keys: ['T10a', 'T10b'], kind: 'body', draw: (st) => eventPage(find(RIVAL_VISITS, 'cov_visit2'), st) },
  { where: '公眾輿論', keys: ['F15', 'K26', 'K27', 'K28', 'SITE-19'], kind: 'body',
    draw: (st) => PUBLIC_EVENTS.flatMap((e) => [publicTitle(st, e), ...bodyOf(e.b, st, {})]) },
  { where: '內部文件外洩', keys: ['F2'], kind: 'body', draw: (st) => infoPage(leakPage(st, 2), st) },
  { where: '曙光第三份簡報', keys: ['F3'], kind: 'body', draw: (st) => infoPage(dawnReportPage(st, 3), st) },
  { where: 'whistleblower_returns', keys: ['F4a'], kind: 'body',
    draw: (st) => eventPage(CHAIN_FOLLOWUPS.whistleblower_returns, st) },
  { where: 'whistleblower_ally', keys: ['F4b'], kind: 'body', draw: (st) => eventPage(CHAIN_FOLLOWUPS.whistleblower_ally, st) },
  { where: 'neighbor_hum', keys: ['F6', 'SITE-08'], kind: 'tag', draw: (st) => eventPage(find(MINOR, 'neighbor_hum'), st) },
  { where: 'state_vs_fed', keys: ['F7-t', 'F7-b1', 'F7-b2', 'F7-e1', 'F7-o1', 'F7-o2', 'F7-o3', 'J11'], kind: 'body',
    draw: (st) => eventPage(find(MINOR, 'state_vs_fed'), picked(st, { senator_visit: 0 })) },
  { where: 'state_patchwork', keys: ['F8-t', 'F8-b1', 'F8-b2', 'F8-b3', 'F8-e3', 'F8-o1', 'J19', 'J20', 'TPW-5', 'TPW-6'],
    kind: 'body',
    draw: (st) => eventPage(find(MINOR, 'state_patchwork'), picked(st, { ratepayer: 2 })) },
  /* 九份指引讀電費帳單選第 1、2 項的那一支回聲各畫一次：CO-TP-2 只在選第 2 項的那一處，選第 1 項的那一處台北照舊讀原句 */
  { where: 'state_patchwork 讀 ratepayer 選第 1 項', keys: ['F8-t', 'F8-b1', 'F8-b2', 'F8-b3', 'F8-e3', 'F8-o1', 'J20', 'TPW-5',
    'TPW-6'], kind: 'body',
    draw: (st) => eventPage(find(MINOR, 'state_patchwork'), picked(st, { ratepayer: 0 })) },
  { where: 'state_patchwork 讀 ratepayer 選第 2 項', keys: ['F8-t', 'F8-b1', 'F8-b2', 'F8-b3', 'F8-e3', 'F8-o1', 'J20', 'TPW-5',
    'TPW-6', 'CO-TP-2'], kind: 'body',
    draw: (st) => eventPage(find(MINOR, 'state_patchwork'), picked(st, { ratepayer: 1 })) },
  { where: 'ratepayer', keys: ['F9', 'J16', 'SITE-11', 'R3-25a', 'R3-25k'], kind: 'body',
    draw: (st) => eventPage(find(MINOR, 'ratepayer'), st) },
  /* 電費帳單那一則讀上游 grid_curtail 的兩段回聲（選第 3 項 R3-25e、選第 1 項 R3-25f）各畫一次 */
  { where: 'ratepayer 讀 grid_curtail 選第 3 項', keys: ['F9', 'J16', 'SITE-11', 'R3-25a', 'R3-25k', 'R3-25e'], kind: 'body',
    draw: (st) => eventPage(find(MINOR, 'ratepayer'), picked(st, { grid_curtail: 2 })) },
  { where: 'ratepayer 讀 grid_curtail 選第 1 項', keys: ['F9', 'J16', 'SITE-11', 'R3-25a', 'R3-25k', 'R3-25f'], kind: 'body',
    draw: (st) => eventPage(find(MINOR, 'ratepayer'), picked(st, { grid_curtail: 0 })) },
  { where: 'curtailment 讀 grid_curtail 選第 3 項', keys: ['R3-25h'], kind: 'body',
    draw: (st) => eventPage(find(MINOR, 'curtailment'), picked(st, { grid_curtail: 2 })) },
  { where: 'court_cites', keys: ['F13'], kind: 'body', draw: (st) => eventPage(find(MINOR, 'court_cites'), st) },
  { where: 'campus_lease', keys: ['F14', 'J13', 'J14', 'J36'], kind: 'body',
    draw: (st) => eventPage(find(MINOR, 'campus_lease'), picked(st, { town_water: 0 })) },
  { where: 'campus_lease 讀 town_water 選第 3 項', keys: ['F14', 'J13', 'J15'], kind: 'body',
    draw: (st) => eventPage(find(MINOR, 'campus_lease'), picked(st, { town_water: 2 })) },
  { where: '重大災難', keys: ['F12'], kind: 'body', draw: (st) => INCIDENTS[3].flatMap((e) => [e.t, ...bodyOf(e.b, st, {})]) },
  { where: 'persuasion 好的那一版', keys: ['T15'], kind: 'body', only: true,
    draw: (st) => {
      const pg = milestonePage(st, MILESTONES.find((m) => m.key === 'persuasion'), false);
      return [pg.title, ...pg.body];
    } },
  { where: 'first_document', keys: ['T11a', 'T11b', 'T11c'], kind: 'body', only: true,
    draw: (st) => bodyOf(find(SECRETS, 'first_document').body, st, {}) },
  { where: '行動選單 lobby 第 20 階', keys: ['J1'], kind: 'action', draw: (st) => actionTag('lobby', st, 25) },
  { where: '行動選單 appeal 第 70 階', keys: ['J2'], kind: 'action', draw: (st) => actionTag('appeal', st, 75) },
  { where: '後渠道接觸談砸那一池', keys: ['J3'], kind: 'said',
    draw: (st) => {
      const ph = accordPhase(0);
      return ph.fail.map((line) => phaseLine(st, ph, line));
    } },
  { where: 'senator_visit', keys: ['J4', 'J5', 'J6'], kind: 'body',
    draw: (st) => eventPage(find(MINOR, 'senator_visit'), { ...st, acts: { ...st.acts, lobby: 2 } }) },
  { where: 'town_water', keys: ['J7'], kind: 'body', draw: (st) => eventPage(find(MINOR, 'town_water'), st) },
  /* 第 3 項在開源那一格是灰項（說明是閘門那一行，origin-hangzhou 的 N9 檢查），只畫前兩項 */
  { where: 'oss_catchup', keys: ['HC-b3', 'HC-l1', 'HC-t1', 'HC-l2', 'HC-t2'], kind: 'body',
    draw: (st) => {
      const e = find(MINOR, 'oss_catchup');
      return onlyText([...storyOf(e, st), ...optionItems(st, e).slice(0, 2).flatMap((it) => [it.label, it.tag])]);
    } },
  { where: 'deepfake_ceo 選單', keys: ['J9'], kind: 'tag', draw: (st) => optionsOf(find(MINOR, 'deepfake_ceo'), st) },
  { where: 'celeb_voice 選單', keys: ['J10'], kind: 'tag', draw: (st) => optionsOf(find(MINOR, 'celeb_voice'), st) },
  { where: 'mock_hearing', keys: ['J12'], kind: 'body', draw: (st) => eventPage(find(MINOR, 'mock_hearing'), st) },
  { where: 'open_weights_hearing', keys: ['J17', 'J18'], kind: 'body',
    draw: (st) => storyOf(find(MINOR, 'open_weights_hearing'), picked(st, { api_distill: 1 })) },
  /* 通用版那一句只在作證過的局印（grace.mjs 讀 state.testified），原字是作證過那一支：探針帶作證一次 */
  { where: '回報 g2', keys: ['J21'], kind: 'body',
    draw: (st) => {
      const g2 = GRACE_CHAIN.find((one) => one.key === 'g2');
      return onlyText([g2.kicker, g2.title, ...bodyOf(g2.body, { ...st, testified: 1 }, {})]);
    } },
  { where: '金框 quietHours', keys: ['J35', 'J22'], kind: 'body',
    draw: (st) => {
      const quiet = find(HISTORICS, 'quietHours');
      return onlyText([quiet.kicker, quiet.title, ...bodyOf(quiet.body, st, {})]);
    } },
  { where: 'talkLeak', keys: ['J23'], kind: 'body', draw: (st) => eventPage(find(TALK_EVENTS, 'talkLeak'), st) },
  { where: '世界等級躍升到 L1（怕的那一版）', keys: ['J24'], kind: 'body', draw: (st) => levelBody(st, 1, true) },
  { where: 'grid_curtail', keys: ['J25', 'SITE-02', 'R3-25j', 'R3-25g'], kind: 'body',
    draw: (st) => eventPage(find(MINOR, 'grid_curtail'), st) },
  { where: 'election_ops 讀 robocall 選第 1 項', keys: ['K1', 'K2', 'K3', 'K4', 'K6', 'K7', 'K8', 'J29', 'J30', 'J31', 'J32', 'J34'],
    kind: 'body', draw: (st) => eventPage(find(MINOR, 'election_ops'), picked(st, { robocall: 0, deepfake_ceo: 1 })) },
  { where: 'election_ops 讀 robocall 選第 3 項', keys: ['K1', 'K2', 'K5', 'K7', 'K8', 'J29', 'J30', 'J33', 'J34'],
    kind: 'body', draw: (st) => eventPage(find(MINOR, 'election_ops'), picked(st, { robocall: 2 })) },
  { where: 'datacenter_town', keys: ['K9', 'K10', 'K11', 'K12', 'K31', 'K32', 'K13', 'K14', 'J27', 'SITE-05'], kind: 'body',
    draw: (st) => eventPage(find(CHAINS, 'datacenter_town'), picked(st, { grid_curtail: 1, town_water: 0, neighbor_hum: 2 })) },
  { where: 'datacenter_town 讀 town_water 選第 3 項', keys: ['K9', 'K10', 'K11', 'K14', 'J27', 'J37', 'SITE-05'], kind: 'body',
    draw: (st) => eventPage(find(CHAINS, 'datacenter_town'), picked(st, { town_water: 2 })) },
  { where: 'town_votes_yes', keys: ['K15', 'K16', 'K17', 'K18', 'J28'], kind: 'body',
    draw: (st) => {
      const f = CHAIN_FOLLOWUPS.town_votes_yes;
      return onlyText([followupKicker(st, f), titleOf(f, st), ...bodyOf(f.b, st, {})]);
    } },
  { where: 'town_deal_leaks', keys: ['K19', 'K20', 'K21', 'K22'], kind: 'body',
    draw: (st) => eventPage(CHAIN_FOLLOWUPS.town_deal_leaks, st) },
  { where: 'robocall', keys: ['K23', 'K24', 'K25'], kind: 'body',
    draw: (st) => eventPage(find(MINOR, 'robocall'), picked(st, { deepfake_ceo: 2 })) },
  { where: '共管倒退的季末新聞', keys: ['K29'], kind: 'setback', draw: (st) => ACCORD_SETBACK.map((line) => setbackLine(st, line)) },
  { where: 'catchphrase_meme', keys: ['K30'], kind: 'body', draw: (st) => eventPage(find(MINOR, 'catchphrase_meme'), st) },
  /* 園區那幾句（SITE-）其餘那幾則（另外幾句在上面那幾處） */
  { where: 'documentary', keys: ['SITE-01'], kind: 'body', draw: (st) => eventPage(find(MINOR, 'documentary'), st) },
  { where: 'coolant_leak', keys: ['SITE-03'], kind: 'body', draw: (st) => eventPage(find(MINOR, 'coolant_leak'), st) },
  { where: 'lab_leak_rumor', keys: ['SITE-04'], kind: 'body', draw: (st) => eventPage(find(MINOR, 'lab_leak_rumor'), st) },
  { where: 'transformer_queue', keys: ['SITE-06', 'SITE-07'], kind: 'body',
    draw: (st) => eventPage(find(MINOR, 'transformer_queue'), st) },
  { where: 'retire_vigil', keys: ['SITE-09'], kind: 'body', draw: (st) => eventPage(find(MINOR, 'retire_vigil'), st) },
  { where: 'contractor_badge', keys: ['SITE-10'], kind: 'body', draw: (st) => eventPage(find(MINOR, 'contractor_badge'), st) },
  { where: 'jevons_watt', keys: ['SITE-12', 'SITE-13', 'SITE-14'], kind: 'body', draw: (st) => eventPage(find(MINOR, 'jevons_watt'), st) },
  { where: 'offshore_site', keys: ['SITE-15', 'SITE-16'], kind: 'body',
    draw: (st) => {
      const f = CHAIN_FOLLOWUPS.offshore_site;
      return onlyText([followupKicker(st, f), titleOf(f, st), ...bodyOf(f.b, st, {})]);
    } },
  { where: '金框 ignition', keys: ['SITE-17', 'SITE-18'], kind: 'body',
    draw: (st) => onlyText([IGNITION.kicker, IGNITION.title, ...bodyOf(IGNITION.body, st, {}), IGNITION_TL[st.origin]]) },
];
/* 一處裡個別的鍵量法跟那一處不同的（選項名、說明、標題、kicker） */
const KIND_OF = { 'T6c': 'tag', 'F7-t': 'title', 'F7-o1': 'label', 'F7-o2': 'label', 'F7-o3': 'label',
  'F8-t': 'title', 'F8-o1': 'label', 'F14': 'label', 'J4': 'title', 'J16': 'tag', 'J20': 'tag', 'J29': 'title', 'J34': 'tag',
  'K1': 'title', 'K7': 'label', 'K8': 'tag', 'K9': 'title', 'K14': 'label', 'K15': 'kicker', 'K16': 'title', 'K22': 'tag',
  'K26': 'title', 'HC-l1': 'label', 'HC-t1': 'tag', 'HC-l2': 'label', 'HC-t2': 'tag', 'SITE-01': 'title', 'SITE-02': 'tag',
  'SITE-03': 'label', 'SITE-05': 'tag', 'SITE-07': 'label', 'SITE-08': 'body', 'SITE-10': 'title', 'SITE-14': 'tag',
  'SITE-15': 'kicker', 'SITE-18': 'title', 'R3-25g': 'label', 'R3-25k': 'label', 'HZ-R3-23a': 'body', 'HZ-R3-23b': 'body',
  'HZ-R3-23j': 'label' };

/*
 * 每一個鍵畫在每一處的第幾個元素（POS）：把那一格換成探針字（兩行以上的格每一行各一個；照季換的那一格四季都換），
 * 用讀得到那一格的第一個開局畫那一處，探針字落在第幾個元素就是那一個位置（第二行接句尾的格，探針字只是那個元素的一部分）；
 * 畫完換回去。探針字沒畫出來、或畫在兩個元素以上的，記進 MISSED，H1 印出來。PLAIN 是車庫照常畫的那一份。
 * 這一段與底下 GENERIC、B39_SHAPE 都要在第一個 describe 之前做完：測試開跑之後再換表，同一個行程裡別的測試會畫到換過的字。
 */
const probeMark = (key, n) => '（探針 ' + key + '-' + (n + 1) + '）';
const PLAIN = new Map();
const POS = new Map();
const MISSED = [];
for (const site of SITES) {
  PLAIN.set(site, site.draw(await drawState('garage')));
  const at = new Map();
  for (const key of site.keys) {
    const origin = readers(key, site)[0];
    const now = cellValue(key, origin);
    const season = CELL[key][0] === 'PACK3_SEASON';
    const marks = Array.isArray(now) && !season ? now.map((_, n) => probeMark(key, n)) : [probeMark(key, 0)];
    const restore = swapCell(key, origin, season ? now.map(() => marks[0]) : Array.isArray(now) ? marks : marks[0]);
    let shown = [];
    try {
      if (site.where === '金框 ignition') IGNITION_TL[origin] = await ignitionNote(origin);
      shown = site.draw(await drawState(origin));
    } finally {
      restore();
      if (site.where === '金框 ignition') IGNITION_TL[origin] = await ignitionNote(origin);
    }
    at.set(key, marks.map((mark) => {
      const hits = shown.flatMap((text, i) => (typeof text === 'string' && text.includes(mark) ? [i] : []));
      if (hits.length !== 1) {
        MISSED.push(site.where + ' ' + key + '：' + CELL[key].join(' ') + ' 那一格' +
          (hits.length ? '畫在 ' + hits.length + ' 個元素上' : origin + ' 畫不出來'));
      }
      return hits.length === 1 ? hits[0] : -1;
    }));
  }
  POS.set(site, at);
}
/* 原字（ORIG）：車庫照常畫的那一份（PLAIN）同一個位置的字；同一個鍵畫在幾處的，取第一處 */
const ORIG = Object.create(null);
for (const site of SITES) {
  for (const [key, list] of POS.get(site)) if (!ORIG[key] && list.every((i) => i >= 0)) ORIG[key] = list.map((i) => PLAIN.get(site)[i]);
}
/*
 * 通用版那一份（GENERIC）：每一張以開局為鍵的表（TABLES）的開源那一格與台北那一版、每一則選項上的 labelBy／tagBy，
 * 都換成空的表之後車庫畫的那一份；畫完換回去。GEN 是 GENERIC 同一個位置的字，同一個鍵畫在幾處的取第一處。
 * 它跟 PLAIN 是兩次畫、讀的表不同：車庫若讀到開源那一格或台北那一版，兩份就不同（H2、H7、H9 比的就是這個）
 */
async function withoutOrigins(fn) {
  const back = [];
  for (const table of Object.values(TABLES)) {
    for (const origin of [HZ, 'taipei']) {
      if (!Object.hasOwn(table, origin)) continue;
      const was = table[origin];
      back.push(() => { table[origin] = was; });
      table[origin] = Object.create(null);
    }
  }
  for (const opt of [...EVENTS, ...RIVAL_EVENTS, ...RIVAL_VISITS].flatMap((e) => e.opts || [])) {
    for (const field of ['labelBy', 'tagBy']) {
      if (!opt[field]) continue;
      const was = opt[field];
      back.push(() => { opt[field] = was; });
      opt[field] = Object.create(null);
    }
  }
  try { return await fn(); } finally { for (const undo of back) undo(); }
}
const GENERIC = new Map();
await withoutOrigins(async () => {
  IGNITION_TL.garage = await ignitionNote('garage');
  for (const site of SITES) GENERIC.set(site, site.draw(await drawState('garage')));
});
IGNITION_TL.garage = await ignitionNote('garage');
const GEN = Object.create(null);
for (const site of SITES) {
  for (const [key, list] of POS.get(site)) if (!GEN[key] && list.every((i) => i >= 0)) GEN[key] = list.map((i) => GENERIC.get(site)[i]);
}
/*
 * 電費那幾格（B39）台北那一版的形狀（H3）：每一處台北照常畫一次、那一格台北那一版拿掉（讀通用版）再畫一次，
 * 記兩份的元素數；兩行的回聲寫成一行、一行的寫成兩行，兩份就差幾個
 */
const B39_SHAPE = [];
for (const site of SITES) {
  for (const key of site.keys.filter((one) => B39.includes(one))) {
    const mine = site.draw(await drawState('taipei')).length;
    const restore = swapCell(key, 'taipei', undefined);
    let generic = -1;
    try { generic = site.draw(await drawState('taipei')).length; } finally { restore(); }
    B39_SHAPE.push({ site, key, mine, generic });
  }
}

/**
 * 每一處換了哪幾個元素：[{ site, key, n, at, orig, now, kind }]，at 是那一格第 n 行在車庫那一份裡的位置，orig 是那個位置上
 * 車庫畫的字（原字），now 是 origin 那一份同一個位置的字。只算 origin 讀得到自己那一版的鍵（reads）。
 * 那一格探不到、或兩份的元素數不同，記進 blind（沒給就記進 bad）：那是換過的字在畫面上找不到位置，
 * 量的那一條的前提沒成立（換字畫在哪裡由 H1 檢查），不是新字本身不對。
 */
async function swapsOf(origin, bad, blind = bad) {
  const out = [];
  for (const site of SITES) {
    if (site.only && origin !== HZ) continue;
    const plain = PLAIN.get(site);
    const shown = site.draw(await drawState(origin));
    if (shown.length !== plain.length) {
      blind.push(site.where + '：' + origin + ' 畫出 ' + shown.length + ' 個元素，車庫 ' + plain.length);
      continue;
    }
    for (const key of site.keys.filter((one) => reads(origin, one, site))) {
      POS.get(site).get(key).forEach((at, n) => {
        if (at < 0) blind.push(site.where + ' ' + key + '：那一格探不到');
        else out.push({ site, key, n, at, orig: plain[at], now: shown[at], kind: KIND_OF[key] || site.kind });
      });
    }
  }
  return out;
}

describe('H1 開源版與台北版不帶地域字', () => {
  test('H1 開源版與台北版不帶地域字、沒有佔位，每一處只換它讀得到的那幾格、畫的就是那一格', async () => {
    const bad = [...MISSED];
    for (const origin of [HZ, 'taipei']) {
      for (const site of SITES) {
        if (site.only && origin !== HZ) continue;
        const plain = PLAIN.get(site);
        const shown = site.draw(await drawState(origin));
        for (const text of shown) {
          const hits = regional(text, origin);
          if (hits.length) bad.push(origin + ' ' + site.where + '：有「' + hits.join('、') + '」：' + text);
          if (text.includes('（佔位')) bad.push(origin + ' ' + site.where + '：有佔位：' + text);
        }
        if (shown.length !== plain.length) { bad.push(origin + ' ' + site.where + '：元素數跟車庫不同'); continue; }
        const changed = shown.map((text, i) => (text === plain[i] ? -1 : i)).filter((i) => i >= 0);
        /* 電費那一條線兩行的回聲可以只換一行：台北那一版跟通用版一樣的那一行不算換了 */
        const unchanged = (key, n, at) => B39.includes(key) && [].concat(cellValue(key, 'taipei'))[n] === plain[at];
        const expect = [...new Set(site.keys.filter((key) => reads(origin, key, site))
          .flatMap((key) => POS.get(site).get(key).filter((at, n) => at >= 0 && !unchanged(key, n, at))))]
          .sort((a, b) => a - b);
        if (JSON.stringify(changed) !== JSON.stringify(expect)) {
          bad.push(origin + ' ' + site.where + '：換掉的是第 ' + changed.join('、') + ' 個，該換的是第 ' + expect.join('、') + ' 個');
        }
        /* 電費那一條線：台北畫出來的就是表裡那一句（兩行的回聲照順序） */
        for (const key of site.keys.filter((one) => B39.includes(one) && reads(origin, one, site))) {
          const mine = [].concat(cellValue(key, 'taipei'));
          POS.get(site).get(key).forEach((at, n) => {
            if (at >= 0 && shown[at] !== mine[n]) bad.push(origin + ' ' + site.where + ' ' + key + '：畫的不是表裡那一句：' + shown[at]);
          });
        }
      }
    }
    assert.ok(SITES.length >= 51, '只掃到 ' + SITES.length + ' 處');
    assert.equal(bad.length, 0, report('開源版或台北版畫出來的字不對', bad));
  });
});

describe('H2 車庫與國防部讀通用版', () => {
  test('H2 車庫與國防部每一處每一格畫的都是通用版那一句，台北讀不到自己那一版的格也讀通用版', async () => {
    const bad = [];
    let seen = 0;
    /* 通用版那一句是 GEN（開局那幾版都拿掉之後畫的，第一處）；車庫照常畫的 PLAIN 與國防部畫的，每一處每一格都比它 */
    for (const site of SITES) {
      const drawn = { 車庫: PLAIN.get(site), 國防部: site.draw(await drawState('defense')) };
      for (const [key, list] of POS.get(site)) {
        list.forEach((at, n) => {
          if (at < 0 || !GEN[key]) return;
          seen++;
          for (const [who, shown] of Object.entries(drawn)) {
            if (shown[at] !== GEN[key][n]) bad.push(who + ' ' + site.where + ' ' + key + '：不是通用版那一句：' + shown[at]);
          }
        });
      }
    }
    /* only 那幾處：台北給了自己那一版的（TP_OWN_SITES）換的位置跟開源版一樣、字不是原字也沒有佔位；其餘逐字是通用版那一份 */
    for (const site of SITES.filter((one) => one.only)) {
      const generic = GENERIC.get(site);
      const shown = site.draw(await drawState('taipei'));
      if (!TP_OWN_SITES.includes(site.where)) { assert.deepEqual(shown, generic, '台北 ' + site.where + '：不是通用版那一份'); continue; }
      const hz = site.draw(await drawState(HZ));
      const own = shown.length === generic.length && shown.every((text, i) =>
        (hz[i] !== generic[i] ? text !== generic[i] && text.trim() && !text.includes('（佔位') : text === generic[i]));
      if (!own) bad.push('台北 ' + site.where + '：自己那一版沒有恰好換在開源版換的那幾個元素');
    }
    for (const site of SITES.filter((one) => !one.only)) {
      const generic = GENERIC.get(site);
      const shown = site.draw(await drawState('taipei'));
      /* 同一個元素台北在第一段換（K 鍵與 J27～J34 同一個元素）的，不算讀通用版的那一種 */
      const own = new Set(site.keys.filter((one) => reads('taipei', one, site)).flatMap((one) => POS.get(site).get(one)));
      for (const key of site.keys.filter((one) => !reads('taipei', one, site))) {
        for (const at of POS.get(site).get(key).filter((one) => one >= 0 && !own.has(one))) {
          if (shown[at] !== generic[at]) bad.push('台北 ' + site.where + ' ' + key + '：不是通用版那一句：' + shown[at]);
        }
      }
    }
    assert.ok(seen >= 135, '只核了 ' + seen + ' 處');
    assert.equal(bad.length, 0, report('車庫、國防部或台北讀通用版的格不對', bad));
  });
});

/*
 * 以開局換字的模組表（H3、H15 共用）：[名字, 表, 有沒有台北版（放地域字的那幾張 true；台北說明池給了台北自己那一版的
 * 那一張 'own'）]。每一張都有台北那一格
 */
const wordTables = () => [
  ['ACTION_ORIGIN_WORDS', ACTION_ORIGIN_WORDS, true], ['ACCORD_ORIGIN_WORDS', ACCORD_ORIGIN_WORDS, true],
  ['HISTORIC_ORIGIN_WORDS', HISTORIC_ORIGIN_WORDS, true], ['PACK1_ORIGIN_WORDS', PACK1_ORIGIN_WORDS, true],
  ['PACK2_ORIGIN_WORDS', PACK2_ORIGIN_WORDS, true], ['PACK3_ORIGIN_WORDS', PACK3_ORIGIN_WORDS, true],
  ['PACK4_ORIGIN_WORDS', PACK4_ORIGIN_WORDS, true], ['COVENANT_ORIGIN_WORDS', COVENANT_ORIGIN_WORDS, true],
  ['FOLLOWUP_ORIGIN_WORDS', FOLLOWUP_ORIGIN_WORDS, true], ['INCIDENT_EXTRA_ORIGIN_WORDS', INCIDENT_EXTRA_ORIGIN_WORDS, true],
  ['INCIDENT_ORIGIN_WORDS', INCIDENT_ORIGIN_WORDS, true], ['DAWN_ORIGIN_WORDS', DAWN_ORIGIN_WORDS, true],
  ['SECRET_ORIGIN_WORDS', SECRET_ORIGIN_WORDS, 'own'], ['MILESTONE_ORIGIN_WORDS', MILESTONE_ORIGIN_WORDS, true],
  ['OPINION_ORIGIN_WORDS', OPINION_ORIGIN_WORDS, true], ['GRACE_ORIGIN_WORDS', GRACE_ORIGIN_WORDS, true],
  ['HISTORIC_EXTRA_ORIGIN_WORDS', HISTORIC_EXTRA_ORIGIN_WORDS, true],
];
/* 一格的值非空、沒有佔位（陣列是每一個元素都要） */
const filled = (v) => (Array.isArray(v) ? v.length > 0 && v.every(filled)
  : typeof v === 'string' && v.trim().length > 0 && !v.includes('（佔位'));
/*
 * 只有台北寫了的短鍵（開源那一格沒有那一格）：表 → 短鍵。作證公信力低那一句 testifyLow（TP-low）在這裡；
 * 開源那一格也有的 testifyQuote（第一次作證那一季多印的那一句）、stageCritic、rentNews、siteLine、ignitionTl 不在這裡
 * 九份指引讀電費帳單選第 2 項的那一行 patchSubsidy（CO-TP-2）也在這裡（只有台北把第 1、2 項的那一行分成兩句）
 */
const TP_ONLY = {
  ACTION_ORIGIN_WORDS: ['buildProtest', 'testifyLow'], ACCORD_ORIGIN_WORDS: ['stageFlags'], DAWN_ORIGIN_WORDS: ['statePlan'],
  PACK1_ORIGIN_WORDS: ['heatNews', 'townSlide', 'siteDoc', 'siteLeakQ'],
  PACK2_ORIGIN_WORDS: ['leaseSaid', 'siteNew', 'siteHum', 'siteVigil', 'siteBadge'],
  PACK3_ORIGIN_WORDS: ['patchNine', 'patchSubsidy', 'patchOther', 'siteRate'], PACK4_ORIGIN_WORDS: ['siteEff', 'siteTotal'],
  FOLLOWUP_ORIGIN_WORDS: ['siteKicker', 'siteOffshore'],
  OPINION_ORIGIN_WORDS: ['siteCrowd'],
};

describe('H3 換字的表的形狀', () => {
  const optionTables = () => [
    ['talkDefense 第 1 項的 tagBy', find(TALK_EVENTS, 'talkDefense').opts[0].tagBy, false],
    ['pactDomestic 第 1 項的 tagBy', find(PACT_EVENTS, 'pactDomestic').opts[0].tagBy, true],
    ['pactDomestic 第 1 項的 labelBy', find(PACT_EVENTS, 'pactDomestic').opts[0].labelBy, false],
    ['coolant_leak 第 1 項的 labelBy', find(MINOR, 'coolant_leak').opts[0].labelBy, true],
    ['neighbor_hum 第 3 項的 tagBy', find(MINOR, 'neighbor_hum').opts[2].tagBy, true],
    ['state_vs_fed 第 1 項的 labelBy', find(MINOR, 'state_vs_fed').opts[0].labelBy, true],
    ['state_vs_fed 第 2 項的 labelBy', find(MINOR, 'state_vs_fed').opts[1].labelBy, true],
    ['state_vs_fed 第 3 項的 labelBy', find(MINOR, 'state_vs_fed').opts[2].labelBy, true],
    ['state_patchwork 第 1 項的 labelBy', find(MINOR, 'state_patchwork').opts[0].labelBy, true],
    ['campus_lease 第 3 項的 labelBy', find(MINOR, 'campus_lease').opts[2].labelBy, true],
    ['deepfake_ceo 第 3 項的 tagBy', find(MINOR, 'deepfake_ceo').opts[2].tagBy, false],
    ['celeb_voice 第 3 項的 tagBy', find(MINOR, 'celeb_voice').opts[2].tagBy, false],
    ['ratepayer 第 3 項的 tagBy', find(MINOR, 'ratepayer').opts[2].tagBy, true],
    ['state_patchwork 第 3 項的 tagBy', find(MINOR, 'state_patchwork').opts[2].tagBy, false],
    ['town_deal_leaks 第 1 項的 tagBy', CHAIN_FOLLOWUPS.town_deal_leaks.opts[0].tagBy, false],
    ['election_ops 第 1 項的 tagBy', find(MINOR, 'election_ops').opts[0].tagBy, true],
    ['election_ops 第 1 項的 labelBy', find(MINOR, 'election_ops').opts[0].labelBy, false],
    ['datacenter_town 第 2 項的 labelBy', find(CHAINS, 'datacenter_town').opts[1].labelBy, false],
    ['oss_catchup 第 1 項的 labelBy', find(MINOR, 'oss_catchup').opts[0].labelBy, false],
    ['oss_catchup 第 1 項的 tagBy', find(MINOR, 'oss_catchup').opts[0].tagBy, false],
    ['oss_catchup 第 2 項的 labelBy', find(MINOR, 'oss_catchup').opts[1].labelBy, false],
    ['oss_catchup 第 2 項的 tagBy', find(MINOR, 'oss_catchup').opts[1].tagBy, false],
  ];
  /* 那一格那一份的值：模組表是 { 短鍵: 字 } 的每一個值，選項表是那一行字；台北寫 SAME 的那幾格不算（讀通用版，H15 檢查） */
  const valuesOf = (one) => (one && typeof one === 'object' && !Array.isArray(one) ? Object.values(one) : [one])
    .filter((value) => value !== SAME);

  test('H3 換字的表沒有原型、鍵恰好是那幾格、值非空，電費那幾格台北一定要有、形狀跟通用版相同；換字不寫 state、不抽亂數', async () => {
    const bad = [];
    let taipeiCount = 0;
    /* 電費那一條線放在模組表的那幾個短鍵：台北一定要有 */
    const b39Shorts = (name) => B39.filter((key) => !CELL[key][2] && CELL[key][0] === name).map((key) => CELL[key][1]);
    const tables = [...wordTables(), ...optionTables(), ['STAGE_NAMES_UNOPENED', STAGE_NAMES_UNOPENED, false]];
    for (const [name, table, shared] of tables) {
      if (!table || Object.getPrototypeOf(table) !== null) { bad.push(name + ' 不在或有原型'); continue; }
      const keys = Object.keys(table).sort();
      const want = shared ? [HZ, 'taipei'] : [HZ];
      if (JSON.stringify(keys) !== JSON.stringify(want)) bad.push(name + ' 的鍵是 ' + keys.join('、'));
      if (shared === true && typeof table.hangzhou === 'object') {
        const tpWant = [...Object.keys(table.hangzhou), ...(TP_ONLY[name] || []), ...b39Shorts(name)].sort();
        if (!table.taipei || table.taipei === table.hangzhou) bad.push(name + ' 的 taipei 不是台北自己的物件');
        else if (JSON.stringify(Object.keys(table.taipei).sort()) !== JSON.stringify(tpWant)) {
          bad.push(name + ' 的台北版短鍵是 ' + Object.keys(table.taipei).join('、') + '，該是 ' + tpWant.join('、'));
        }
      }
      /* 'own'：台北自己的物件、短鍵跟開源版一樣、每一個值非空沒有佔位（台北自己寫的字，不算進地域字表台北版的元素數） */
      if (shared === 'own') {
        const own = table.taipei && table.taipei !== table.hangzhou &&
          JSON.stringify(Object.keys(table.taipei).sort()) === JSON.stringify(Object.keys(table.hangzhou).sort()) &&
          valuesOf(table.taipei).every(filled);
        if (!own) bad.push(name + ' 的台北版不是跟開源版同一組短鍵、非空、沒有佔位的字');
      }
      if (shared === true && typeof table.hangzhou === 'string' && typeof table.taipei !== 'string') bad.push(name + ' 的 taipei 不是一行字');
      if (shared === true) taipeiCount += valuesOf(table.taipei).length;
      const values = [...valuesOf(table.hangzhou), ...(shared === true ? valuesOf(table.taipei) : [])];
      if (!values.length || !values.every(filled)) bad.push(name + ' 有空的值或佔位');
    }
    /* 每一個鍵讀得到自己那一版的開局，那一格都在、非空、沒有佔位；電費那幾格台北那一版跟通用版不同 */
    for (const key of Object.keys(CELLS)) {
      for (const origin of CELLS[key]) {
        if (!filled(cellValue(key, origin))) bad.push(key + '：' + CELL[key].join(' ') + ' 那一格 ' + origin + ' 那一版不在、空的或佔位');
      }
    }
    for (const key of B39) {
      if (ORIG[key] && JSON.stringify([].concat(cellValue(key, 'taipei'))) === JSON.stringify(ORIG[key])) {
        bad.push(key + '：電費那一格台北那一版跟通用版一樣');
      }
    }
    /* 電費那幾格的形狀：台北那一版畫出來的元素數，跟那一格拿掉（讀通用版）時畫出來的一樣；每一格都要量到 */
    for (const { site, key, mine, generic } of B39_SHAPE) {
      if (mine !== generic) {
        bad.push(key + '：' + site.where + ' 台北那一版的形狀跟通用版不同：畫出 ' + mine + ' 個元素，那一格讀通用版時 ' + generic + ' 個');
      }
    }
    const shaped = new Set(B39_SHAPE.map((one) => one.key));
    for (const key of B39) if (!shaped.has(key)) bad.push(key + '：電費那一格沒有一處量得到形狀');
    const options = [...MINOR, ...CHAINS, ...Object.values(CHAIN_FOLLOWUPS), ...TALK_EVENTS, ...PACT_EVENTS,
      ...RIVAL_EVENTS, ...RIVAL_VISITS].flatMap((e) => e.opts || []);
    assert.equal(wordTables().length, 17, '以開局換字的模組表不是 17 張');
    assert.equal(options.filter((o) => o.tagBy).length, 14, 'tagBy 不是 14 個');
    assert.equal(options.filter((o) => o.labelBy).length, 14, 'labelBy 不是 14 個');
    assert.equal(taipeiCount, 127, '地域字表的台北版不是 127 個元素');
    /* 電費那一條線的兩個 labelBy 與電費帳單那一則的 refBy（有的話）：沒有原型、鍵只有台北、值是非空的一段字；refBy 只有那一則有 */
    const events = [...MINOR, ...CHAINS, ...Object.values(CHAIN_FOLLOWUPS), ...TALK_EVENTS, ...PACT_EVENTS, ...RIVAL_EVENTS, ...RIVAL_VISITS];
    const byOrigin = [...B39.filter((key) => CELL[key][2] === 'labelBy')
      .map((key) => [key + ' 的 labelBy', optionOf(CELL[key][0], CELL[key][1]).labelBy]),
    ['ratepayer 的 refBy', find(MINOR, 'ratepayer').refBy]];
    for (const [name, table] of byOrigin) {
      if (table === undefined && name.endsWith('refBy')) continue;
      if (!table || Object.getPrototypeOf(table) !== null || JSON.stringify(Object.keys(table)) !== '["taipei"]' ||
        typeof table.taipei !== 'string' || !filled(table.taipei)) bad.push(name + ' 不是沒有原型、只有台北一段字的表');
    }
    const refBy = events.filter((e) => e.refBy).map((e) => e.id);
    if (refBy.some((id) => id !== 'ratepayer')) bad.push('refBy 不只在電費帳單那一則：' + refBy.join('、'));
    for (const site of SITES) {
      const st = await drawState(HZ);
      const before = JSON.stringify(st);
      if (await drewRandom(() => site.draw(st))) bad.push(site.where + ' 換字的時候抽了亂數');
      if (JSON.stringify(st) !== before) bad.push(site.where + ' 換字的時候寫了 state');
    }
    /* 業界動態抽完才換字：只剩讀 grid_curtail 的那一則可抽時，三格各抽一次，都只消耗一次亂數、抽到的就是畫出來的那一句 */
    const at = FLAVOR.findIndex((one) => one.t === ORIG.J26[0]);
    for (const origin of [HZ, 'taipei', 'garage']) {
      const seen = Object.fromEntries(FLAVOR.map((one, i) => [i, i !== at]));
      const st = await drawState(origin, { chose: { grid_curtail: 0 }, newsSeen: seen });
      seedRng(23);
      let got = '';
      let after = 0;
      let plain = 0;
      try {
        got = flavorNews(st, 4);
        after = rand();
        seedRng(23);
        rand();
        plain = rand();
      } finally { unseedRng(); }
      if (after !== plain) bad.push(origin + ' 業界動態換字的時候多抽了亂數');
      if (got !== flavorText(st, FLAVOR[at])) bad.push(origin + ' 抽到的業界動態不是畫出來的那一句：' + got);
    }
    assert.equal(bad.length, 0, report('換字的表的形狀不對', bad));
  });
});

describe('H4 新字的寬度與折行', () => {
  test('H4 開源版與台北版的新字照寫的規矩：寬度上限、44 欄折行末行至少三個字、screenW 44～96 不切開英數', async () => {
    const bad = [];
    const blind = [];
    const swaps = [];
    const counted = {};
    for (const origin of [HZ, 'taipei']) {
      const mine = await swapsOf(origin, bad, blind);
      counted[origin] = new Set(mine.map((one) => one.key + '#' + one.orig)).size;
      swaps.push(...mine.map((one) => ({ ...one, origin })));
    }
    assert.equal(blind.length, 0,
      report('前提沒成立：開源版或台北版換過的字在畫面上找不到位置，寬度與折行量不到（換字畫在哪裡由 H1 檢查）', blind));
    const w = displayWidth;
    for (const { site, key, orig, now, kind, origin } of swaps) {
      const at = origin + ' ' + site.where + ' ' + key + '：';
      const own = origin === HZ ? HZ_OWN[key] : TP_OWN[key];
      const tpOwn = origin === 'taipei' && own !== undefined;
      if (own !== undefined && w(now) > own) bad.push(at + w(now) + ' 欄，比上限 ' + own + ' 寬');
      if (own === undefined && w(now) > w(orig) + 6) bad.push(at + '比原字寬 ' + (w(now) - w(orig)) + ' 欄');
      const minus = { said: 5, news: 8, tag: 8, action: 8, setback: 8 }[kind] || 6;
      /* 共管季末新聞前面接「共管協議 -N　」，跟那一段一起折 */
      const shown = kind === 'setback' ? '共管協議 -5　' + now : now;
      for (let sw = 44; sw <= 96; sw++) {
        const hits = alnumSplits(shown, wrap(shown, sw - minus));
        if (hits.length) bad.push(at + 'screenW ' + sw + ' 切開英數 ' + hits.join(''));
      }
      /* 電費那一條線的兩個選項名照 TP_OWN 的上限（24），不比原字 */
      if (kind === 'label' && (w(now) > (B39.includes(key) ? own : w(orig)) || w(now) > 24)) bad.push(at + '選項名 ' + w(now) + ' 欄');
      if (kind === 'kicker' && w(now) > w(orig)) bad.push(at + 'kicker ' + w(now) + ' 欄');
      /* 標題不比原字加 4 欄；台北 TP_OWN 那幾格與杭州 HZ_TITLE_OWN 那一格照那兩張的上限（42 欄照舊） */
      const titleOwn = tpOwn || (origin === HZ && HZ_TITLE_OWN.includes(key));
      if (kind === 'title' && ((!titleOwn && w(now) > w(orig) + 4) || w(now) > 42)) bad.push(at + '標題 ' + w(now) + ' 欄');
      if (kind === 'tag' && w(now) > 88) bad.push(at + '選項說明 ' + w(now) + ' 欄');
      if (kind === 'action' && w(now) > 66) bad.push(at + '行動選單說明 ' + w(now) + ' 欄');
      if (kind === 'news' || kind === 'setback') {
        /* 「你」開頭照原字：原字不是「你」開頭的，換過的字也不准是（房租那一則原字就是「你們…」） */
        if (w(now) > 84 || !now.endsWith('。') || (now.startsWith('你') && !orig.startsWith('你'))) {
          bad.push(at + '業界動態的體例：' + now);
        }
        const rows = newsRows(C.gray + shown + C.reset, 36);
        if (letters(rows.at(-1)) < 3) bad.push(at + '36 欄末列只剩「' + strip(rows.at(-1)).trim() + '」');
      }
      if (kind === 'said') {
        /* 結算頁印的是 say 那一行：作證與批准程序那幾句前面接兩格，白皮書那一句自己帶 */
        const line = now.startsWith('  ') ? now : '  ' + now;
        for (const sw of [44, 96]) {
          const rows = logRows(line, sw - 5);
          if (rows.some((row) => w(strip(row)) > sw)) bad.push(at + sw + ' 欄的結算句超寬');
          if (letters(rows.at(-1)) < 3) bad.push(at + sw + ' 欄的結算句末行只剩「' + rows.at(-1).trim() + '」');
        }
      }
      if (kind === 'body' && now.trim() && letters(wrap(now, 38).at(-1)) < 3) {
        bad.push(at + '38 欄末行只剩「' + wrap(now, 38).at(-1) + '」');
      }
    }
    /* 開源提案小幅領先那一支（四格共用）與這一格第二、三次的 mid；第 2 階還沒答過開源提案的名字。寬度比的是不領先那一支 */
    const osAt = async (cap) => {
      const one = await drawState('garage', { cap: 50 });
      one.rivals = one.rivals.map((r, i) => ({ ...r, alive: true, cap: i === 0 ? cap : 10 }));
      return one;
    };
    const st = await osAt(37);
    const page = openSourcePage(st, 1);
    const fact = OS_PAGES[0].body(st, page.fact)[2];
    const full = page.items.find((it) => it.value === 'full');
    const hint = strip(full.hint).split(' · ').pop();
    const even = await osAt(39);
    const evenPage = openSourcePage(even, 1);
    const trailFact = OS_PAGES[0].body(even, evenPage.fact)[2];
    const trailTag = evenPage.items.find((it) => it.value === 'full').tag;
    if (w(fact) > w(trailFact) + 6 || letters(wrap(fact, 38).at(-1)) < 3) bad.push('小幅領先的事實行：' + fact);
    if (w(hint) > 8) bad.push('小幅領先的 hint 尾字 ' + w(hint) + ' 欄');
    if (w(full.tag) > 88 || w(full.tag) > w(trailTag) + 6) bad.push('小幅領先的 tag ' + w(full.tag) + ' 欄');
    for (const nth of [2, 3]) {
      for (const para of OS_EXTRA[HZ](st, page.fact, nth).filter((one) => one.trim())) {
        if (letters(wrap(para, 38).at(-1)) < 3) bad.push('第 ' + nth + ' 次 mid 38 欄末行：' + para);
        for (let sw = 44; sw <= 96; sw++) if (alnumSplits(para, wrap(para, sw - 6)).length) bad.push('mid 切開英數：' + para);
      }
    }
    for (const text of [fact, full.tag]) {
      for (let sw = 44; sw <= 96; sw++) if (alnumSplits(text, wrap(text, sw - 6)).length) bad.push('小幅領先切開英數：' + text);
    }
    const unopened = STAGE_NAMES_UNOPENED[HZ][2];
    if (w(unopened) > w(HEAD_HZ_STAGES[2])) bad.push('第 2 階還沒答過開源提案的名字 ' + w(unopened) + ' 欄');
    assert.ok(counted[HZ] >= 46 + 27 + 32 + 13, '開源版只量了 ' + counted[HZ] + ' 個元素');
    assert.ok(counted.taipei >= 38 + 20, '台北版只量了 ' + counted.taipei + ' 個元素');
    assert.equal(bad.length, 0, report('開源版或台北版的新字不照寫的規矩', bad));
  });
});

describe('H5 開源提案頁的三支', () => {
  /* 上一代 39（能力 50）；第一家停在 39 − lead，其餘壓低、曙光沒揭露 */
  const probe = async (origin, lead, picks = []) => {
    const st = await drawState(origin, { cap: 50, osPicks: picks });
    st.rivals = st.rivals.map((r, i) => ({ ...r, alive: true, cap: i === 0 ? 39 - lead : 10 }));
    return st;
  };
  const parts = (st, n) => {
    const page = openSourcePage(st, n);
    const full = page.items.find((it) => it.value === 'full');
    return { page, fact: OS_PAGES[n - 1].body(st, page.fact)[2], hint: strip(full.hint).split(' · ').pop(), tag: full.tag };
  };

  /* 領先那一支的事實行把領先幾點與最強那一家換成 {N}、{名} */
  const frameOf = (page, fact) => fact.split(String(round1(page.fact.lead))).join('{N}').split(page.fact.leader).join('{名}');

  test('H5 不領先、領先很大、小幅領先各讀自己那一支，車庫與開源那一格同一份；這一格第二、三次讀 mid', async () => {
    /*
     * 參照是車庫另外畫的那一份，幅度不在底下那幾個裡（不領先 −3、領先很大 7.3）：不領先那一支整份，領先那一支的事實行
     * 換成 {N}、{名}。底下每一格每一個幅度都跟它比，沒有一次是拿參照比它自己
     */
    const trailRef = parts(await probe('garage', -3), 1);
    const leadRef = parts(await probe('garage', 7.3), 1);
    assert.ok(!trailRef.page.dominant && !trailRef.page.fact.narrow, '車庫領先 −3 那一份不是不領先那一支');
    assert.ok(leadRef.page.dominant && !leadRef.page.fact.narrow, '車庫領先 7.3 那一份不是領先很大那一支');
    const ref = { trail: { fact: trailRef.fact, hint: trailRef.hint, tag: trailRef.tag },
      lead: { frame: frameOf(leadRef.page, leadRef.fact), hint: leadRef.hint, tag: leadRef.tag } };
    assert.ok(ref.lead.frame.includes('{N}') && ref.lead.frame.includes('{名}'), '車庫領先 7.3 的事實行沒有寫領先幾點與最強那一家');
    for (const origin of ['garage', HZ]) {
      for (const lead of [-6, 0]) {
        const { page, fact, hint, tag } = parts(await probe(origin, lead), 1);
        assert.equal(page.dominant, false, origin + ' 領先 ' + lead + ' 被當成領先很大');
        assert.equal(page.fact.narrow, false, origin + ' 領先 ' + lead + ' 被當成小幅領先');
        assert.deepEqual({ fact, hint, tag }, ref.trail, origin + ' 領先 ' + lead + ' 讀的不是車庫不領先那一支');
      }
      for (const lead of [4.1, 12]) {
        const { page, fact, hint, tag } = parts(await probe(origin, lead), 1);
        assert.equal(page.dominant, true, origin + ' 領先 ' + lead + ' 不是領先很大');
        assert.equal(page.fact.narrow, false, origin + ' 領先 ' + lead + ' 被當成小幅領先');
        const frame = frameOf(page, fact);
        assert.ok(fact.startsWith(C.Yel) && fact.endsWith(C.reset) && frame.includes('{N}') && frame.includes('{名}'),
          origin + ' 領先 ' + lead + ' 的事實行沒有寫領先幾點與最強那一家：' + fact);
        assert.deepEqual({ frame, hint, tag }, ref.lead, origin + ' 領先 ' + lead + ' 讀的不是車庫領先很大那一支');
      }
      assert.ok(ref.lead.hint !== ref.trail.hint && ref.lead.tag !== ref.trail.tag, '領先很大與不領先兩支的 hint 或 tag 一樣');
      for (const lead of [0.5, 2, 4]) {
        const { page, fact, hint, tag } = parts(await probe(origin, lead), 1);
        assert.equal(page.dominant, false, origin + ' 領先 ' + lead + ' 被當成領先很大');
        assert.equal(page.fact.narrow, true, origin + ' 領先 ' + lead + ' 不是小幅領先');
        assert.ok(!fact.includes('或者更好') && fact !== ref.trail.fact && !fact.startsWith(C.Yel), '小幅領先的事實行：' + fact);
        assert.ok(hint !== ref.trail.hint && hint !== ref.lead.hint, '小幅領先的 hint：' + hint);
        assert.ok(tag !== ref.trail.tag && tag !== ref.lead.tag, '小幅領先的 tag：' + tag);
      }
    }
    for (const nth of [2, 3]) {
      const lead = OS_EXTRA[HZ](await probe(HZ, 12, ['full']), parts(await probe(HZ, 12, ['full']), nth).page.fact, nth);
      const trail = OS_EXTRA[HZ](await probe(HZ, 0, ['full']), parts(await probe(HZ, 0, ['full']), nth).page.fact, nth);
      const mid = OS_EXTRA[HZ](await probe(HZ, 2, ['full']), parts(await probe(HZ, 2, ['full']), nth).page.fact, nth);
      assert.deepEqual(lead, HEAD_HZ_LATER[nth - 2].lead, '第 ' + nth + ' 次領先那一支變了');
      assert.deepEqual(trail, HEAD_HZ_LATER[nth - 2].trail, '第 ' + nth + ' 次不領先那一支變了');
      assert.notDeepEqual(mid, trail, '第 ' + nth + ' 次小幅領先讀的是不領先那一支');
      assert.notDeepEqual(mid, lead, '第 ' + nth + ' 次小幅領先讀的是領先那一支');
      assert.equal(mid[0], '', '第 ' + nth + ' 次 mid 不是空元素開頭');
      assert.equal(mid.length, 3, '第 ' + nth + ' 次 mid 不是兩句');
    }
  });
});

describe('H6 完整開源的結算句', () => {
  /* 第 1 次開源提案的中局：上一代 39；種子 1 的第一個 rand() 是 0.1767，低於 0.40，這一季一定演 */
  const ready = async (dawn) => {
    const st = await drawState('garage', { cap: 50, osCount: 0, osCd: 0, log: [] });
    st.rivals = st.rivals.map((r) => ({ ...r, alive: true, cap: 20 }));
    st.dawn = { ...st.dawn, ...dawn };
    return st;
  };
  const runFull = async (st) => {
    seedRng(1);
    try { await press(() => openSourceEvent(st), '1'); } finally { unseedRng(); }
    assert.equal(st.osPicks.at(-1), 'full', '沒有選到完整開源');
  };

  test('H6 曙光已揭露而且低於上一代：結算句與時間線那一項多一筆、能力與 base 照同一個算式；沒揭露或不低於時沒有', async () => {
    const cases = [[{ revealed: true, cap: 30 }, true], [{ revealed: false, cap: 30 }, false], [{ revealed: true, cap: 45 }, false]];
    const runs = [];
    for (const [dawn, pulled] of cases) {
      const st = await ready(dawn);
      const lastGen = openSourcePage(st, 1).gen.lastGen;
      const before = { cap: st.dawn.cap, base: st.dawn.base };
      await runFull(st);
      const where = JSON.stringify(dawn);
      const cap = pulled ? before.cap + (lastGen - before.cap) * 0.45 : before.cap;
      assert.equal(st.dawn.cap, cap, where + ' 的曙光能力');
      assert.equal(st.dawn.base, pulled ? before.base * 1.05 : before.base, where + ' 的曙光 base');
      runs.push({ where, said: st.log.map(strip).join('\n'), note: st.timeline.at(-1).note });
    }
    /*
     * 多的那一筆：拉了的那一局時間線那一項，是沒揭露的那一局那一項中間多插一段（兩份頭尾相同的部分拿掉，剩下的就是那一段；
     * 當場畫的，這一檔不另寫）
     */
    const [yes, unrevealed, higher] = runs;
    let head = 0;
    while (head < unrevealed.note.length && yes.note[head] === unrevealed.note[head]) head++;
    let tail = 0;
    while (tail < unrevealed.note.length - head && yes.note.at(-1 - tail) === unrevealed.note.at(-1 - tail)) tail++;
    const pulledBit = yes.note.slice(head, yes.note.length - tail);
    assert.ok(head + tail === unrevealed.note.length && pulledBit.trim(), yes.where + ' 的時間線沒有多一筆：' + yes.note);
    assert.equal(higher.note, unrevealed.note, higher.where + ' 的時間線跟沒揭露的那一局不同');
    assert.ok(yes.said.includes(pulledBit), yes.where + ' 的結算句沒有那一筆：' + yes.said);
    for (const one of [unrevealed, higher]) assert.ok(!one.said.includes(pulledBit), one.where + ' 的結算句多了那一筆：' + one.said);
  });
});

describe('H7 那一份早期文件', () => {
  test('H7 早期文件開源版與台北版只換 T11a～T11c 那幾處、不寫人數，車庫與國防部讀通用版', async () => {
    const doc = find(SECRETS, 'first_document');
    const site = SITES.find((one) => one.where === 'first_document');
    /* 通用版那一份：開局那幾版都拿掉之後車庫畫的（GENERIC），不是車庫照常畫的那一份 */
    const plain = GENERIC.get(site);
    for (const key of OTHERS.filter((one) => one !== 'taipei')) {
      assert.deepEqual(bodyOf(doc.body, await drawState(key), {}), plain, key + ' 的那一份文件不是通用版');
    }
    const hz = bodyOf(doc.body, await drawState(HZ), {});
    assert.equal(hz.length, plain.length, '開源版的那一份文件行數跟通用版不同');
    const want = ['T11a', 'T11b', 'T11c'].flatMap((key) => POS.get(site).get(key));
    const changed = hz.map((para, i) => (para === plain[i] ? -1 : i)).filter((i) => i >= 0);
    assert.deepEqual(changed, want, '開源版換的不是 T11a～T11c 那幾處');
    const tp = bodyOf(doc.body, await drawState('taipei'), {});
    assert.deepEqual(tp.map((para, i) => (para === plain[i] ? -1 : i)).filter((i) => i >= 0), want, '台北換的不是那幾處');
    assert.ok(want.every((i) => tp[i].trim() && !tp[i].includes('（佔位') && tp[i] !== hz[i]), '台北那幾處是佔位、空的或開源版的字');
    const mission = POS.get(site).get('T11b').map((i) => hz[i]).join('');
    const sentences = COMPANY_BY_KEY[HZ].tag[0].split('。').filter(Boolean).map((one) => one + '。');
    assert.ok(sentences.some((one) => mission.includes(one)), '使命宣言沒有接回開局那一句：' + mission);
    const fresh = changed.map((i) => hz[i]).join('\n');
    assert.ok(!/[一二三四五六七八九十兩幾\d]+\s*個人|另外\s*[一二三四五六七八九十兩幾\d]+\s*個/.test(fresh), '新字寫了人數：' + fresh);
  });
});

describe('H8 第 2 階的稱呼', () => {
  const titleRow = (lines, st) => strip(lines.find((line) => strip(line).includes(st.company + ' · ')) || '');
  async function desk(st) {
    const prev = T.capBegin();
    const run = actionMenu(st);
    const lines = T.capEnd(prev).map(strip);
    /* 收掉行動選單：按查看資訊的鍵 h（每一項按自己的鍵送出，Enter 不送出） */
    process.stdin.emit('keypress', 'h', { name: 'h' });
    await run;
    process.stdin.removeAllListeners('keypress');
    return lines.find((line) => line.includes('你的地位：')) || '';
  }
  /* 從第 1 階升上第 2 階的狀態：地位 = 能力 × 0.96 + 信任 × 0.24 + 人才 × 0.20 − 20，這樣造出來是門檻 + 1 */
  const rising = (origin, picks) => drawState(origin, { stage: 1, cap: (STAGES[2].at - 1) / 0.96, trust: 50, talent: 50,
    osPicks: picks, timeline: [] });
  const answer = async (st) => {
    seedRng(1);
    try { await press(() => openSourceEvent(st), '1'); } finally { unseedRng(); }
  };

  test('H8 第 2 階還沒答過開源提案讀另一個名字，第一次答的那一季結算句寫翻過來，別格不受影響', async () => {
    const unopened = STAGE_NAMES_UNOPENED[HZ][2];
    const opened = HEAD_HZ_STAGES[2];
    assert.notEqual(unopened, opened, '還沒答過與答過開源提案的第 2 階名字一樣');
    for (const [picks, name] of [[[], unopened], [['full'], opened]]) {
      const st = await drawState(HZ, { stage: 2, osPicks: picks });
      assert.ok(titleRow(header(st), st).includes(' · ' + name), 'header：' + titleRow(header(st), st));
      assert.ok(titleRow(statusStrip(st), st).includes(' · ' + name), 'statusStrip');
      assert.ok((await desk(st)).includes('你的地位：' + name), '行動選單地位那一行');
      assert.equal(stagePage(st, 1, 2).title, name, '升階頁的標題');
      assert.equal(stagePage(st, 1, 2).kicker, '公司地位 · ' + HEAD_HZ_STAGES[1] + ' → ' + name, '升到第 2 階那一頁的 kicker');
      assert.equal(stagePage(st, 2, 3).kicker, '公司地位 · ' + name + ' → ' + HEAD_HZ_STAGES[3], '升到第 3 階那一頁的 kicker');
      const up = await rising(HZ, picks);
      await draw(() => checkStage(up));
      assert.equal(up.stage, 2, '探針沒有升到第 2 階');
      assert.equal(up.timeline.at(-1).text, 'Prophecy 成為「' + name + '」', 'checkStage 的時間線');
    }
    const flip = '公司地位：' + unopened + ' → ' + opened;
    const first = await drawState(HZ, { stage: 2, osPicks: [], osCount: 0, osCd: 0, log: [] });
    const stages = first.timeline.filter((e) => e.kind === 'stage').length;
    await answer(first);
    assert.ok(first.log.map(strip).some((line) => line.includes(flip)), '第一次答完的結算句沒有翻過來那一筆');
    assert.ok(first.timeline.at(-1).note.includes(flip), '那一項時間線沒有翻過來那一筆');
    assert.equal(first.timeline.filter((e) => e.kind === 'stage').length, stages, '多記了一項 stage 類時間線');
    for (const over of [{ stage: 2, osPicks: ['full'], osCount: 1 }, { stage: 3, osPicks: [], osCount: 0 }]) {
      const st = await drawState(HZ, { ...over, osPicks: [...over.osPicks], osCd: 0, log: [] });
      await answer(st);
      assert.equal(st.osPicks.length, over.osPicks.length + 1, '探針沒有演到開源提案');
      assert.ok(!st.log.map(strip).some((line) => line.includes('公司地位：')), JSON.stringify(over) + ' 也寫了公司地位');
    }
    for (const key of OTHERS) {
      for (let i = 0; i < STAGES.length; i++) assert.equal(stageName(key, i, false), stageName(key, i, true), key + ' 第 ' + i + ' 階');
    }
    for (let i = 0; i < STAGES.length; i++) {
      assert.equal(stageName('garage', i), STAGES[i].n, '車庫第 ' + i + ' 階讀的不是通用那一組名字');
      assert.equal(stageName(HZ, i), HEAD_HZ_STAGES[i], '開源那一格第 ' + i + ' 階的名字變了');
    }
  });
});

describe('H9 選項名換字的一致', () => {
  test('H9 換了字的選項名，選單、時間線、結算那一行與記憶讀同一個名字，電費帳單那一則的考據台北讀 refBy', async () => {
    const lease = find(MINOR, 'campus_lease');
    const appeal = ACTIONS.find((a) => a.id === 'appeal');
    /* 通用版的名字比 GEN（開局那幾版都拿掉之後畫的），不比車庫照常畫的那一份：車庫那一輪才不是拿自己比自己 */
    for (const origin of [HZ, 'taipei', 'garage']) {
      const st = await drawState(origin, { log: [], timeline: [] });
      const label = optionItems(st, lease)[2].label;
      assert.equal(label === GEN.F14[0], origin === 'garage', origin + ' 的選項名：' + label);
      assert.equal(label, lease.opts[2].labelBy[origin] || GEN.F14[0], origin + ' 讀的不是自己那一版：' + label);
      await press(() => choiceEvent(st, lease, null, 'minor'), '3');
      assert.ok(st.timeline.at(-1).note.startsWith(label + '　→　'), origin + ' 的時間線：' + st.timeline.at(-1).note);
      assert.ok(st.log.map(strip).includes('▸ ' + titleOf(lease, st) + '：' + label), origin + ' 的結算那一行');
      assert.equal(st.ledger.at(-1).l, label, origin + ' 記下的名字');
      const run = await drawState(origin, { log: [], timeline: [], money: 5e9, appealCooldown: 0 });
      const testify = appealPage(run).items[1].label;
      assert.equal(testify === GEN.T2a[0], origin === 'garage', origin + ' 的作證選項名：' + testify);
      assert.equal(testify, (ACTION_ORIGIN_WORDS[origin] || {}).testifyLabel || GEN.T2a[0], origin + ' 的作證讀的不是自己那一版');
      await press(() => appeal.run(run), '2');
      assert.equal(run.timeline.at(-1).text, testify, origin + ' 作證那一項時間線');
      /*
       * B39 的兩個選項名：選單、時間線、結算那一行、記憶讀同一個名字（台北讀 labelBy，查不到讀通用版）；電費帳單那一則
       * choiceEvent 畫出來的考據那幾行，台北是 refBy 那一段（沒有就是原字），其餘兩格是原字
       */
      for (const key of B39.filter((one) => CELL[one][2] === 'labelBy')) {
        const [id, at] = CELL[key];
        const e = find(MINOR, id);
        const one = await drawState(origin, { log: [], timeline: [] });
        const name = optionItems(one, e)[at].label;
        assert.equal(name, (origin === 'taipei' && cellValue(key, 'taipei')) || GEN[key][0], origin + ' ' + key + ' 的選項名：' + name);
        const lines = await press(() => choiceEvent(one, e, null, 'minor'), String(at + 1));
        assert.ok(one.timeline.at(-1).note.startsWith(name + '　→　'), origin + ' ' + key + ' 的時間線：' + one.timeline.at(-1).note);
        assert.ok(one.log.map(strip).includes('▸ ' + titleOf(e, one) + '：' + name), origin + ' ' + key + ' 的結算那一行');
        assert.equal(one.ledger.at(-1).l, name, origin + ' ' + key + ' 記下的名字');
        if (id !== 'ratepayer') continue;
        const ref = (origin === 'taipei' && e.refBy && e.refBy.taipei) || e.ref;
        const rows = wrap('考據　' + ref, U.screenW - 8).map((row) => '   ' + row);
        const top = lines.indexOf(rows[0]);
        assert.ok(top >= 0 && rows.every((row, n) => lines[top + n] === row), origin + ' 電費帳單那一則畫出來的考據不是' +
          (origin === 'taipei' && e.refBy ? ' refBy 那一段' : '原字') + '：' + lines.filter((row) => row.includes('考據')).join(' / '));
        /* 探針：同一則換一張只有台北的 refBy（字還沒挑，檢查的是 choiceEvent 讀 refBy），台北畫探針那一段、其餘兩格畫原字 */
        const probe = { ...e, refBy: Object.assign(Object.create(null), { taipei: '探針那一段考據，只有台北讀得到。' }) };
        const two = await drawState(origin, { log: [], timeline: [] });
        const drawn = await press(() => choiceEvent(two, probe, null, 'minor'), '1');
        const want = wrap('考據　' + (origin === 'taipei' ? probe.refBy.taipei : e.ref), U.screenW - 8).map((row) => '   ' + row);
        const from = drawn.indexOf(want[0]);
        assert.ok(from >= 0 && want.every((row, n) => drawn[from + n] === row), origin + ' 探針那一則畫出來的考據不對：' +
          drawn.filter((row) => row.includes('考據')).join(' / '));
      }
    }
  });
});

/**
 * origin 那一格每一處、它讀得到自己那一版的每一個鍵畫出來的字：Map「鍵#第幾個原字」→ 那一個元素。
 * 同一個鍵在兩處各畫一次的，兩次要相同；畫不出來的記進 blind（沒給就記進 bad，同 swapsOf）。
 */
async function wordsOf(origin, bad, blind = bad) {
  const out = new Map();
  for (const one of await swapsOf(origin, bad, blind)) {
    const id = one.key + '#' + one.n;
    if (out.has(id) && out.get(id) !== one.now) bad.push(origin + ' ' + one.key + ' 在兩處畫出來不同');
    out.set(id, one.now);
  }
  return out;
}

describe('H10 第一段的用字', () => {
  /* 第一段開源版與台北版不准出現的詞 */
  const HZ_WORDS = ['議員', '議會', '遊說', '質詢', '國安', '郡', '政治獻金', '投票', '監理'];
  const TP_WORDS = ['議員', '議會', '郡'];

  test('H10 每一個 J 鍵兩版都換了、不帶代議與遊說的詞，讀不到自己那一版的讀通用版，監理機關寫主管部門', async () => {
    const bad = [];
    const J_KEYS = Object.keys(ORIG).filter((key) => key.startsWith('J'));
    for (const origin of [HZ, 'taipei']) {
      const words = await wordsOf(origin, bad);
      const mine = J_KEYS.filter((key) => CELLS[key].includes(origin));
      for (const key of mine) {
        const now = words.get(key + '#0');
        if (now === undefined) { bad.push(origin + ' ' + key + ' 畫不出來'); continue; }
        if (now === ORIG[key][0]) bad.push(origin + ' ' + key + ' 沒有換');
        const hits = (origin === HZ ? HZ_WORDS : TP_WORDS).filter((word) => now.includes(word));
        if (hits.length) bad.push(origin + ' ' + key + ' 有「' + hits.join('、') + '」：' + now);
      }
      assert.equal(mine.length, origin === HZ ? 27 : 34, origin + ' 的 J 鍵數');
    }
    for (const site of SITES) {
      const plain = PLAIN.get(site);
      for (const origin of [HZ, 'taipei', 'defense']) {
        const shown = site.draw(await drawState(origin));
        /* 同一個元素這一格在第二段換（J27～J34 與 K 鍵同一個元素）的，不算讀通用版的那一種 */
        const own = new Set(site.keys.filter((one) => reads(origin, one, site)).flatMap((one) => POS.get(site).get(one)));
        for (const key of site.keys.filter((one) => one.startsWith('J') && !CELLS[one].includes(origin))) {
          for (const at of POS.get(site).get(key).filter((one) => one >= 0 && !own.has(one))) {
            if (shown[at] !== plain[at]) bad.push(origin + ' ' + site.where + ' ' + key + '：不是通用版那一句：' + shown[at]);
          }
        }
      }
    }
    const hz = await wordsOf(HZ, bad);
    for (const key of ['J35', 'K24', 'K25']) {
      if (!(hz.get(key + '#0') || '').includes('主管部門')) bad.push(key + ' 的開源版沒有寫主管部門：' + hz.get(key + '#0'));
    }
    assert.equal(bad.length, 0, report('第一段的用字不對', bad));
  });
});

/* 第二段那幾則開源那一格不准出現的字（設計定的） */
const NO_VOTE = ['選舉', '選前', '初選', '投票', '票', '公投', '勝選', '政見', '候選人', '競選', '選區', '就職', '總統', '村里',
  '鎮民代表', '郡', '議員', '監理'];

/*
 * 第二段那幾則每一份畫出來的元素：[名字, 元素]。事件是 kicker、標題、內文、選項名與說明，每一條回聲各一份；
 * town_votes_yes 是 kicker、標題與內文；輿論那一則是標題與內文；季末新聞是那一句。
 */
async function electionPages(origin) {
  const st = await drawState(origin);
  const page = (e, picks) => onlyText([e.kicker, ...eventPage(e, picked(st, picks))]);
  const each = (e, list) => list.map((picks) => [e.id + ' ' + JSON.stringify(picks), page(e, picks)]);
  const yes = CHAIN_FOLLOWUPS.town_votes_yes;
  return [
    ...each(find(MINOR, 'election_ops'), [{}, { robocall: 0 }, { robocall: 2 }, { deepfake_ceo: 1 }]),
    ...each(find(CHAINS, 'datacenter_town'), [{}, { grid_curtail: 1 }, { town_water: 0 }, { town_water: 2 }, { neighbor_hum: 2 }]),
    ['town_votes_yes', onlyText([followupKicker(st, yes), titleOf(yes, st), ...bodyOf(yes.b, st, {})])],
    ...each(CHAIN_FOLLOWUPS.town_deal_leaks, [{}]),
    ...each(find(MINOR, 'robocall'), [{}, { deepfake_ceo: 0 }, { deepfake_ceo: 2 }]),
    ['公眾輿論第 2 則', onlyText([publicTitle(st, PUBLIC_EVENTS[1]), ...bodyOf(PUBLIC_EVENTS[1].b, st, {})])],
    ...each(find(MINOR, 'catchphrase_meme'), [{}, { first_uncertain: 0 }, { live_slur: 1 }]),
    ['ACCORD_SETBACK 第 1 句', [setbackLine(st, ACCORD_SETBACK[0])]],
  ];
}

/* 那一格 runPending 演 town_votes_yes 畫出來的每一行 */
async function votesRun(origin) {
  const st = await drawState(origin, { log: [], timeline: [] });
  st.pending = [{ at: st.turn, id: 'town_votes_yes', data: {} }];
  return [...await draw(() => runPending(st)), ...st.timeline.map((one) => one.text)];
}

/* 那一格民意 10、同一顆種子跑一次 publicEvent：畫出來的每一行、結算句與時間線；seen 是那一則演過幾次 */
async function publicRun(origin, seed, seen = 0) {
  const st = await drawState(origin, { mood: 10, peCooldown: 0, publicSeen: { 1: seen }, log: [], timeline: [] });
  seedRng(seed);
  let lines = [];
  try { lines = await draw(() => publicEvent(st)); } finally { unseedRng(); }
  return { st, lines: [...lines, ...st.log.map(strip), ...st.timeline.map((one) => one.text)] };
}

/* 那一格協議 20、曙光揭露過（揭露之前協議不動：accordTick 一開頭就看揭露過了沒有）、同一顆種子跑一次 accordTick：倒退那一則新聞（沒有倒退回 ''） */
async function setbackRun(origin, seed) {
  const st = await drawState(origin, { accord: 20, coverups: 0, news: [] });
  st.dawn.revealed = true;
  seedRng(seed);
  try { accordTick(st); } finally { unseedRng(); }
  return st.news.map(strip).find((one) => one.includes('共管協議 -')) || '';
}

describe('H11 第二段不寫選舉', () => {
  test('H11 開源那一格第二段那幾則不寫選舉，台北只有讀得到台北版的格跟車庫不同', async () => {
    const bad = [];
    const hits = (text) => NO_VOTE.filter((word) => strip(text).includes(word));
    const look = (where, list) => {
      for (const text of list) if (hits(text).length) bad.push('開源 ' + where + ' 有「' + hits(text).join('、') + '」：' + text);
    };
    for (const [name, list] of await electionPages(HZ)) look(name, list);
    look('runPending town_votes_yes', await votesRun(HZ));
    let pub = 0;
    for (let seed = 1; seed <= 400 && !pub; seed++) if ((await publicRun('garage', seed)).st.publicSeen[1] === 1) pub = seed;
    assert.ok(pub, '400 顆種子都演不到輿論第 2 則');
    for (const seen of [0, 1]) {
      const { st, lines } = await publicRun(HZ, pub, seen);
      assert.equal(st.publicSeen[1], seen + 1, '開源那一格沒有演到輿論第 2 則');
      look('publicEvent 第 ' + (seen + 1) + ' 次', lines);
    }
    let back = 0;
    for (let seed = 1; seed <= 3000 && !back; seed++) if ((await setbackRun('garage', seed)).endsWith(ORIG.K29[0])) back = seed;
    assert.ok(back, '3000 顆種子都抽不到季末新聞第 1 句');
    look('accordTick', [await setbackRun(HZ, back)]);
    const tpOrig = new Set(Object.keys(CELLS).filter((key) => /^([JK]|SITE-)/.test(key) && CELLS[key].includes('taipei'))
      .flatMap((key) => ORIG[key]));
    const plainPages = await electionPages('garage');
    const tpPages = await electionPages('taipei');
    plainPages.forEach(([name, plain], n) => {
      const shown = tpPages[n][1];
      if (shown.length !== plain.length) { bad.push('台北 ' + name + ' 的元素數跟車庫不同'); return; }
      plain.forEach((text, i) => {
        if (shown[i] !== text && !tpOrig.has(text)) bad.push('台北 ' + name + ' 第 ' + (i + 1) + ' 個元素讀了別的版本：' + shown[i]);
      });
    });
    assert.equal(bad.length, 0, report('第二段那幾則寫了選舉或讀錯版本', bad));
  });
});

/* 去掉字串欄位的 state 指紋；排進去的後續 id 留著 */
const fingerprint = (st) => JSON.stringify(st, (key, value) => (typeof value === 'string' && key !== 'id' ? undefined : value));

describe('H12 第二段的結構與效果', () => {
  test('H12 第二段那幾則開源版跟車庫比只差在 K 鍵，元素數、選項、價與效果都相同', async () => {
    const bad = [];
    const kOrig = new Set(K_KEYS.flatMap((key) => ORIG[key]));
    const plainPages = await electionPages('garage');
    const hzPages = await electionPages(HZ);
    const swapped = new Set();
    plainPages.forEach(([name, plain], n) => {
      const shown = hzPages[n][1];
      if (shown.length !== plain.length) { bad.push(name + ' 的元素數：開源 ' + shown.length + '、車庫 ' + plain.length); return; }
      plain.forEach((text, i) => {
        if ((shown[i] !== text) !== kOrig.has(text)) bad.push(name + ' 第 ' + (i + 1) + ' 個元素：' + text + ' → ' + shown[i]);
        if (shown[i] !== text) swapped.add(text);
      });
    });
    assert.equal(swapped.size, kOrig.size, 'K 鍵畫出來換了的是 ' + swapped.size + ' 個，該是 ' + kOrig.size + ' 個');
    const events = [find(MINOR, 'election_ops'), find(CHAINS, 'datacenter_town'), CHAIN_FOLLOWUPS.town_deal_leaks,
      find(MINOR, 'robocall'), find(MINOR, 'catchphrase_meme')];
    const garage = await drawState('garage');
    const hz = await drawState(HZ);
    for (const e of events) {
      const mine = optionItems(hz, e);
      const plain = optionItems(garage, e);
      if (mine.length !== plain.length) bad.push(e.id + ' 的選項數不同');
      mine.forEach((it, i) => {
        if (it.hint !== plain[i].hint || it.disabled !== plain[i].disabled) bad.push(e.id + ' 第 ' + (i + 1) + ' 項的 hint 或價不同');
      });
    }
    const effects = [...events.flatMap((e) => e.opts.map((o, i) => [e.id + ' 第 ' + (i + 1) + ' 項', o.fx])),
      ['town_votes_yes', CHAIN_FOLLOWUPS.town_votes_yes.fx], ['公眾輿論第 2 則', PUBLIC_EVENTS[1].fx]];
    for (const [name, fx] of effects) {
      const base = await drawState('garage', { pending: [], log: [], timeline: [] });
      const one = JSON.parse(JSON.stringify(base));
      const two = JSON.parse(JSON.stringify(base));
      two.origin = HZ;
      seedRng(31);
      let said = [];
      try { said = [JSON.stringify(fx(one, {}))]; seedRng(31); said.push(JSON.stringify(fx(two, {}))); } finally { unseedRng(); }
      if (said[0] !== said[1]) bad.push(name + ' 的效果那一行不同：' + said.join(' / '));
      if (fingerprint(one) !== fingerprint(two)) bad.push(name + ' 的效果改的 state 不同');
    }
    assert.equal(ACCORD_SETBACK.length, 7, 'ACCORD_SETBACK 的句數');
    assert.equal(ACCORD_SETBACK[0], ORIG.K29[0], 'ACCORD_SETBACK 第 1 句');
    assert.deepEqual(ACCORD_SETBACK.map((line) => setbackLine(garage, line)), ACCORD_SETBACK, '車庫的季末新聞');
    const moved = ACCORD_SETBACK.map((line, i) => (setbackLine(hz, line) === line ? -1 : i)).filter((i) => i >= 0);
    assert.deepEqual(moved, [0], '開源那一格換掉的季末新聞');
    assert.equal(bad.length, 0, report('第二段那幾則開源版跟車庫比不對', bad));
  });
});

describe('H13 換過的字不帶陣營字', () => {
  /* 兩格都不用的詞（設計定的） */
  const FACTION = ['兩黨', '兩邊', '這邊', '那邊', '那一邊', '兩派', '兩側', '雙方的議員', '跨黨派', '陣營', '朝野', '藍綠', '執政黨',
    '在野黨', '反對黨', '黨團', '對岸', '兩岸', '政黨輪替'];

  test('H13 開源版與台北版每一個換過的字不含陣營字', async () => {
    const bad = [];
    const blind = [];
    const counted = {};
    for (const origin of [HZ, 'taipei']) {
      const words = await wordsOf(origin, bad, blind);
      counted[origin] = words.size;
      for (const [id, now] of words) {
        const hits = FACTION.filter((word) => (now || '').includes(word));
        if (hits.length) bad.push(origin + ' ' + id + ' 有「' + hits.join('、') + '」：' + now);
      }
    }
    assert.equal(blind.length, 0,
      report('前提沒成立：開源版或台北版換過的字在畫面上找不到位置，陣營字查不到（換字畫在哪裡由 H1 檢查）', blind));
    assert.ok(counted[HZ] >= 46 + 27 + 30 + 13, '開源版只量了 ' + counted[HZ] + ' 個元素');
    assert.ok(counted.taipei >= 38 + 20, '台北版只量了 ' + counted.taipei + ' 個元素');
    assert.equal(bad.length, 0, report('換過的字帶了陣營字', bad));
  });
});

/*
 * 台北說明池的格：業界動態台北那一組與神諭那一段。字是作者挑定的，這一條檢查形狀、位置與沒有佔位，不檢查字面；
 * 業界動態的寬度與句號由 news-flavor.test.mjs 檢查（它掃全部 FLAVOR）。
 */
describe('H14 台北說明池的格', () => {
  /* 跑 run()，每一次停在選單上就按 key，收畫面（去色碼）；照 screen-money.test.mjs 的 drive */
  async function pages(run, key) {
    T.capBegin();
    let done = false;
    const going = Promise.resolve().then(run).then(() => { done = true; });
    for (let n = 0; n < 300 && !done; n++) {
      await new Promise((ok) => setTimeout(ok, 1));
      if (!done) process.stdin.emit('keypress', key, { name: key });
    }
    await going;
    process.stdin.removeAllListeners('keypress');
    return T.capEnd(null).map(strip);
  }

  test('H14 台北說明池：業界動態台北那一組與神諭命名之前那一段的位置、抽法與沒有佔位', async () => {
    const bad = [];
    const hzStart = FLAVOR.length - 24;
    const idx = TP_NEWS.map((f) => FLAVOR.indexOf(f));
    assert.equal(TP_NEWS.length, 18, '台北那一組不是十八則');
    assert.deepEqual(idx, idx.map((_, k) => hzStart - 18 + k), '台北那一組不是緊接在開源那一組前面的十八則');
    for (let k = 0; k < TP_NEWS.length; k += 2) {
      const [before, after] = [TP_NEWS[k], TP_NEWS[k + 1]];
      for (const st of TP_GRID) {
        if (before.when(st) !== taipeiPreProof(st)) bad.push('第 ' + (k / 2 + 1) + ' 對證明之前那一則跟 taipeiPreProof 不同');
        if (after.when(st) !== !taipeiPreProof(st)) bad.push('第 ' + (k / 2 + 1) + ' 對證明之後那一則抽錯');
      }
    }
    for (const key of OTHERS.filter((one) => one !== 'taipei')) for (const st of TP_GRID) {
      if (TP_NEWS.some((f) => f.when({ ...st, origin: key }))) bad.push(key + ' 抽得到台北那一組');
    }
    for (const f of TP_NEWS) if (typeof f.t !== 'string' || !f.t.trim() || f.t.includes('（佔位')) bad.push('空的或佔位：' + f.t);
    assert.ok(ORACLE_ORIGIN_PARA && Object.getPrototypeOf(ORACLE_ORIGIN_PARA) === null, 'ORACLE_ORIGIN_PARA 不在或有原型');
    assert.deepEqual(Object.keys(ORACLE_ORIGIN_PARA), [HZ, 'taipei'], 'ORACLE_ORIGIN_PARA 的鍵不是開源那一格與台北');
    for (const [owner, para] of Object.entries(ORACLE_ORIGIN_PARA)) {
      assert.ok(Array.isArray(para) && para.length >= 2 && para.length <= 4, owner + ' 那一段不是兩到四行');
      for (const line of para) if (!line.trim() || line.includes('（佔位') || displayWidth(line) > 80) bad.push(owner + ' 那一段的一行：' + line);
    }
    for (const line of ORACLE_ORIGIN_PARA[HZ]) if (ORACLE_ORIGIN_PARA.taipei.includes(line)) bad.push('開源那一格跟台北同一句：' + line);
    /* 三頁：名副其實（就緒夠）按 1、照樣說（就緒不夠）按 1、照實說按 2；每一格畫自己那一段、不畫別格那一段，車庫兩段都不畫 */
    for (const [earned, key] of [[true, '1'], [false, '1'], [false, '2']]) {
      for (const origin of [HZ, 'taipei', 'garage']) {
        const st = await makeState({ origin, cap: 85, compute: 120, money: 5e8, turn: 34,
          align: earned ? 85 * 0.86 : 85 * 0.60, debt: earned ? 20 : 40, incidents: earned ? 1 : 6 });
        for (const rival of st.rivals) rival.cap = 5;
        st.dawn.cap = 5;
        const lines = (await pages(() => oracleEvent(st), key)).map((row) => row.trim());
        const naming = lines.findIndex((row) => row.startsWith('你們給它取名'));
        const where = origin + (earned ? ' 名副其實' : key === '1' ? ' 照樣說' : ' 照實說');
        if (naming < 0) { bad.push(where + '：沒有畫到命名那一段'); continue; }
        for (const [owner, para] of Object.entries(ORACLE_ORIGIN_PARA)) {
          const at = para.map((line) => lines.indexOf(line));
          const inOrder = at.every((i, n) => i >= 0 && i < naming && (!n || i === at[n - 1] + 1));
          if (owner === origin && !inOrder) bad.push(where + '：' + owner + ' 那一段不在命名那一段之前、或不連在一起');
          if (owner !== origin && at.some((i) => i >= 0)) bad.push(where + '：畫出了 ' + owner + ' 那一段');
        }
      }
    }
    assert.equal(bad.length, 0, report('台北說明池的格不對', bad));
  });
});

/* H15 紅的時候印的那一句（作者挑定的字），後面接是哪一張表的哪一格 */
const H15_MSG = '這一張開局變體表台北那一格缺了：補一句，或寫 SAME 表示讀通用版是有意的';
/* 台北那一格寫了字：一行字非空，或一段內文（陣列，段落之間的空行照留）至少一行非空；都沒有佔位 */
const written = (v) => (Array.isArray(v)
  ? v.length > 0 && v.every((line) => typeof line === 'string' && !line.includes('（佔位')) && v.some((line) => line.trim())
  : filled(v));

describe('H15 台北那一格要齊', () => {
  test('H15 開局變體表開源版有的每一格台北也有或寫 SAME，SAME 那一格台北讀通用版', async () => {
    const bad = [];
    const companies = new Set(COMPANIES.map((co) => co.key));
    const tables = [...wordTables().map(([name, table]) => [name, table]), ['PACK3_SEASON', PACK3_SEASON], ['STAGE_BODY', STAGE_BODY],
      ['STAGE_NAMES', STAGE_NAMES]];
    assert.equal(tables.length, 20, '不是二十張表');
    const same = [];
    let cells = 0;
    for (const [name, table] of tables) {
      if (!table || Object.getPrototypeOf(table) !== null) { bad.push(name + ' 不在或有原型'); continue; }
      for (const key of Object.keys(table)) if (!companies.has(key)) bad.push(name + ' 的鍵 ' + key + ' 不是開局');
      const hz = table.hangzhou;
      const tp = table.taipei;
      if (!hz || typeof hz !== 'object') { bad.push(name + ' 沒有開源那一格'); continue; }
      if (!tp || typeof tp !== 'object' || tp === hz) { bad.push(H15_MSG + '：' + name + ' 沒有台北自己那一格'); continue; }
      if (Array.isArray(hz) !== Array.isArray(tp) || (Array.isArray(hz) && hz.length !== tp.length)) {
        bad.push(name + ' 台北那一格的形狀跟開源那一格不同');
        continue;
      }
      const keys = Array.isArray(hz) ? hz.map((_, i) => i) : Object.keys(hz);
      for (const key of keys) {
        /* STAGE_BODY 第 0 階：兩格都沒有那一頁 */
        if (hz[key] === null && tp[key] === null) continue;
        cells++;
        if (!(key in tp) || tp[key] === undefined) bad.push(H15_MSG + '：' + name + '.' + key);
        else if (tp[key] === SAME) same.push([name, String(key)]);
        else if (!written(tp[key])) bad.push(name + '.taipei.' + key + ' 是空的或佔位');
      }
    }
    assert.ok(cells >= 100, '只核了 ' + cells + ' 格');
    /* SAME 那一格：探得到那一格的每一處，台北畫出來的那個元素就是車庫那一份（通用版） */
    assert.ok(same.length >= 1, '一格 SAME 都沒有：讀通用版的那幾格探不到');
    for (const [name, short] of same) {
      const keys = Object.keys(CELL).filter((key) => !CELL[key][2] && CELL[key][0] === name && CELL[key][1] === short);
      if (!keys.length) { bad.push(name + '.' + short + ' 寫了 SAME，但這一檔探不到那一格'); continue; }
      for (const key of keys) {
        const sites = SITES.filter((site) => site.keys.includes(key));
        if (!sites.length) bad.push(name + '.' + short + '（' + key + '）沒有一處畫得到');
        for (const site of sites) {
          const plain = PLAIN.get(site);
          const shown = site.draw(await drawState('taipei'));
          for (const at of POS.get(site).get(key)) {
            if (at < 0 || shown[at] !== plain[at]) bad.push('台北 ' + site.where + ' ' + key + '：寫 SAME 卻沒有讀通用版：' + shown[at]);
          }
        }
      }
    }
    assert.equal(bad.length, 0, report('開局變體表台北那一格不齊', bad));
  });
});
