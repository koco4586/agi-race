import { ACTIONS } from './actions.mjs';
import { ENDINGS } from './endings.mjs';
import { CHAINS, MINOR } from './events/event-pack-1.mjs';
import { MINOR_EXTRA2 } from './events/event-pack-2.mjs';
import { MINOR_EXTRA3 } from './events/event-pack-3.mjs';
import { MINOR_EXTRA4 } from './events/event-pack-4.mjs';
import { CHAIN_FOLLOWUPS } from './events/followups.mjs';
import { INCIDENTS_EXTRA } from './events/incidents-extra.mjs';
import { RIVAL_FOLLOWUPS } from './events/rival-events.mjs';
import { HISTORICS, HIST_FOLLOWUPS } from './historics/historics-1.mjs';
import { HIST2_FOLLOWUPS, HISTORICS_EXTRA } from './historics/historics-2.mjs';
import { INCIDENTS } from './incidents.mjs';
import { LEGENDS_EXTRA } from './legends/legends-extra.mjs';
import { LEGENDS } from './legends/legends.mjs';
import { DEAN_FOLLOWUPS, REAL_LEGENDS, REF_PEOPLE } from './legends/real-people.mjs';
import { REFS } from './refs.mjs';
import { ROSTER, ROSTER_EXTRA } from './roster.mjs';
import { ACTION_ACCORD, ENDING_UNITED } from './storylines/accord.mjs';
import { CANCER_EVENT, CANCER_FOLLOWUPS } from './storylines/cancer.mjs';
import { ENDING_AUTHORITARIAN } from './storylines/dawn.mjs';
import { GIFT_CHAINS, GIFT_FOLLOWUPS } from './storylines/fate.mjs';
import { CHAIN_FOLLOWUPS_EXTRA } from './storylines/oracle.mjs';
import { ACTION_EXPORT } from './storylines/takeoff.mjs';

/* ═══════════ 組裝 ═══════════
 * 所有「把擴充內容併進主資料」的語句都在這裡，而且順序有意義：
 * REFS 的 splice 位置是固定的。
 */
ROSTER.push(...ROSTER_EXTRA);
LEGENDS.push(...LEGENDS_EXTRA);
LEGENDS.push(...REAL_LEGENDS);

MINOR.push(...MINOR_EXTRA2);
MINOR.push(...MINOR_EXTRA3);
MINOR.push(...MINOR_EXTRA4);
HISTORICS.push(...HISTORICS_EXTRA);
CHAINS.push(CANCER_EVENT);
CHAINS.push(...GIFT_CHAINS);
for (const k of [1, 2, 3]) INCIDENTS[k].push(...(INCIDENTS_EXTRA[k] || []));

Object.assign(CHAIN_FOLLOWUPS, CHAIN_FOLLOWUPS_EXTRA);
Object.assign(CHAIN_FOLLOWUPS, GIFT_FOLLOWUPS);
Object.assign(CHAIN_FOLLOWUPS, CANCER_FOLLOWUPS);
Object.assign(CHAIN_FOLLOWUPS, HIST_FOLLOWUPS);
Object.assign(CHAIN_FOLLOWUPS, HIST2_FOLLOWUPS);
Object.assign(CHAIN_FOLLOWUPS, DEAN_FOLLOWUPS);
Object.assign(CHAIN_FOLLOWUPS, RIVAL_FOLLOWUPS);

ACTIONS.push(ACTION_EXPORT);
ACTIONS.push(ACTION_ACCORD);
ENDINGS.UNITED = ENDING_UNITED;
ENDINGS.AUTHORITARIAN = ENDING_AUTHORITARIAN;
REFS.splice(1, 0, REF_PEOPLE);
