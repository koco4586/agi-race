import { later, measuredLedger } from '../events.mjs';
import { grace } from '../grace.mjs';
import { chose, echo, markCount } from '../memory.mjs';

/* ═══════════ 兒童癌症聯盟 ═══════════
 * 一個沒有商業理由去做的決定。而有些人一直在看你會怎麼選。
 */
/**
 * 兒童癌症聯盟的聯名信：連鎖事件的第一頁，欄位同 CHAINS；registry.mjs 把它接在 CHAINS 後面。
 * 選了哪一項記在 state.cancerGift：無償是 2、成本價是 1、商業定價是 0，還沒遇到是 -1。
 */
export const CANCER_EVENT = {
  id: 'paed_onc',
  when: (state) => state.cap >= 34 && state.stage >= 2 && state.turn >= 11,
  w: 6,
  after: ['missing_child'],
  kicker: '連鎖事件 · 一封聯名信',
  t: '三十七個國家的兒童腫瘤醫師，聯名寫了一封信',
  b: (state) => [
    '兒童癌症佔所有癌症不到百分之一。因為市場太小，',
    '過去二十年，專門為兒童設計的新標靶藥只有個位數。',
    '',
    '大人用的藥被按體重縮小劑量給孩子用，副作用是終身的 ——',
    '生長遲緩、不孕、二次癌症。醫師們知道這件事，但沒有更好的選擇。',
    '',
    '信裡請求的東西很具體：無償使用你們的蛋白質設計模型，',
    '針對十四種兒童罕見腫瘤的融合基因做標靶設計。',
    '',
    '你的財務長算過了：這件事永遠不會回本。',
    ...echo(state, chose(state, 'missing_child') === 0,
      '',
      '以前也有人寫過信來要一件不會賺錢的事。那一次是一個父親，一封信，',
      '而你破了例。這一次是三十七個國家，一百四十位署名。'),
    ...echo(state, chose(state, 'missing_child') === 2,
      '',
      '以前也有人寫過信來要一件不會賺錢的事。那一次你回信說明了為什麼不行，',
      '那封信你自己寫的，寫了兩個小時。這一封不容易用同一種寫法回。'),
    ...echo(state, markCount(state, 'pay') >= 5,
      '',
      '財務長把過去幾年你自己吞下去的那些金額列成一張表，放在信的旁邊。',
      '他沒有說話。那張表的用意可以有兩種讀法，你不確定是哪一種。'),
  ],
  ref: '兒童癌症藥物研發的經濟障礙是公共衛生領域長期記錄的問題；AI 輔助標靶設計的基礎見 Jumper et al.《AlphaFold 2》(Nature, 2021) 與 Abramson et al.《AlphaFold 3》(Nature, 2024)。文中模型替十四種兒童罕見腫瘤的融合基因做標靶設計的能力為外推。',
  opts: [
    { label: '無償開放，並派團隊駐點', wage: true, good: true, hint: '$60M　信任 ++　董事會 −−',
      tag: '你把最好的三個結構生物學家調過去，為期兩年，不收一毛錢。',
      cost: 60,
      fx: (state) => {
        const was = { money: state.money, trust: state.trust, mood: state.mood, board: state.board,
          talent: state.talent };
        state.money -= 60; state.trust += 20; state.mood += 12; state.board -= 12; state.talent += 4;
        state.cancerGift = 2;
        grace(state, '把兒童腫瘤的標靶設計無償開放了兩年');
        later(state, 5, 'paed_onc_result', {});
        return measuredLedger(state, Object.keys(was), was);
      } },
    { label: '以成本價授權', wage: true, good: true, hint: '$15M　信任 +',
      tag: '不賺錢，但也不流血。法務說這是最平衡的做法。',
      cost: 15,
      fx: (state) => {
        const was = { money: state.money, trust: state.trust, mood: state.mood, board: state.board };
        state.money -= 15; state.trust += 8; state.mood += 4; state.board -= 4;
        state.cancerGift = 1;
        grace(state, '以成本價把模型授權給兒童腫瘤聯盟');
        later(state, 5, 'paed_onc_result', {});
        return measuredLedger(state, Object.keys(was), was);
      } },
    { label: '維持商業定價', hint: '資金 ++　信任 −−',
      tag: '你回信說，我們很樂意在標準授權條件下合作。',
      fx: (state) => {
        const was = { money: state.money, trust: state.trust, mood: state.mood, sins: state.sins, board: state.board };
        state.money += 85; state.trust -= 12; state.mood -= 8; state.sins += 1; state.board += 8;
        state.cancerGift = 0;
        return measuredLedger(state, Object.keys(was), was);
      } },
  ],
};

/**
 * 聯名信的後續：選無償或成本價，五季之後演，標題、內文與效果照 state.cancerGift 分兩種。
 * registry.mjs 把它併進 CHAIN_FOLLOWUPS。
 */
export const CANCER_FOLLOWUPS = {
  paed_onc_result: {
    kicker: '連鎖事件 · 那封信的五個季度之後',
    color: 'green',
    t: (state) => state.cancerGift >= 2 ? '第一個孩子出院了' : '進展比預期慢，但確實有進展',
    b: (state) => state.cancerGift >= 2 ? [
      '十四種腫瘤裡，有四種找到了可用的結合位點。其中一種進了臨床一期。',
      '',
      '第一個接受治療的是一個九歲的男孩，用的是專門為他那個融合基因設計的分子。',
      '十一個月後他出院了，而且他的生長曲線沒有偏離。',
      '',
      '這件事沒有出現在你們的財報上，因為它沒有產生任何營收。',
      '',
      '但那間醫院的走廊上掛了一張照片。照片裡是你們駐點的三位研究員，',
      '和一個戴著棒球帽的孩子。三位研究員你都認得，孩子你沒見過。',
      '',
      '那張照片後來被很多人轉發。轉發的人裡面，有一些你意想不到的人。',
    ] : [
      '成本價授權讓聯盟能夠負擔運算費用，十四種腫瘤裡有兩種有了進展。',
      '',
      '進度比全力投入的情境慢了大約兩年。醫師們沒有抱怨 ——',
      '他們在論文的致謝欄裡寫了你們公司的名字。',
      '',
      '你在某個晚上讀到那篇論文，看了很久那一行字。',
    ],
    ref: '兒童腫瘤的融合基因標靶治療是目前精準醫療的實際方向之一；蛋白質結構預測的基礎見 Jumper et al. (Nature, 2021)。文中的進展與時程為外推。',
    fx: (state) => {
      const was = { trust: state.trust, mood: state.mood, talent: state.talent };
      if (state.cancerGift >= 2) {
        state.cancerPhotoTurn = state.turn;
        state.trust += 14; state.mood += 10; state.talent += 6;
        return measuredLedger(state, Object.keys(was), was);
      }
      state.trust += 6; state.mood += 4;
      return measuredLedger(state, ['trust', 'mood'], was);
    },
  },
};
