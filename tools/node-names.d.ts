/*
 * src/ 與進入點用到的 Node 的名字，給型別檢查看（tsconfig.json 的 include 帶著它）。遊戲不載入這一份。
 * 一律宣告成任意型別：這裡只要讓型別檢查知道有這個名字，用法對不對它不管。
 * src/ 多用了一個 Node 的名字，型別檢查會說找不到，就在這裡加一行，eslint.config.mjs 的 NODE_GLOBALS 沒有的話也加。
 */
declare const process: any;
declare const console: any;
declare const setTimeout: any;
declare const clearTimeout: any;
declare const performance: any;
declare module 'node:readline';
