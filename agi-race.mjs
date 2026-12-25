#!/usr/bin/env node
/*
 * 奇點競賽 (AGI Race)
 * 一款關於 AGI 競速、對齊與治理的 CLI 文字遊戲。
 *
 * 執行：            node agi-race.mjs
 * ASCII 相容模式：   node agi-race.mjs --ascii
 * 自動模擬（平衡）： node agi-race.mjs --sim 200 [--seed N] [--diff all]
 * 版面稽核：         node agi-race.mjs --audit
 * 版面預覽：         node agi-race.mjs --preview
 * 能力軸對照表：     node agi-race.mjs --levels
 *
 * 這個檔案只負責分派。所有內容與規則都在 src/ 底下；
 * 改哪裡、怎麼改見 MAINTENANCE.md，加內容見 ADDING-CONTENT.md。
 */
import { ARGV } from './src/core/util.mjs';
import { bye } from './src/core/term.mjs';
import { main } from './src/intro.mjs';
import { runAudit } from './src/audit.mjs';
import { runLevels } from './src/cap-axis.mjs';
import { runPreview } from './src/preview.mjs';
/* 把所有擴充內容併進主資料表。必須在任何一場遊戲開始之前發生。 */
import './src/registry.mjs';

if (ARGV.includes('--audit')) {
  runAudit().catch((e) => console.log('AUDIT ERROR:', e && e.stack ? e.stack : e));
} else if (ARGV.includes('--levels')) {
  runLevels();
} else if (ARGV.includes('--preview')) {
  runPreview().catch((err) => console.log('PREVIEW ERROR:', err && err.stack ? err.stack : err));
} else {
  main().catch((e) => { console.error(e); bye(1); });
}
