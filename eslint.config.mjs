/*
 * ESLint 的設定：維護時跑的靜態檢查。npm run lint 跑它，一鍵檢查（tools/check.mjs）的 ESLint 那一項跑同一個指令；
 * npm test 不跑。拿掉或改鬆二那一塊的規則，那一項的體檢會不過。
 * 玩遊戲用不到它：src/ 與 agi-race.mjs 一個套件都不 import，ESLint 只在 package.json 的 devDependencies。
 *
 * 分兩塊：
 *   一、四區（src/、test/、tools/、agi-race.mjs）都開：寫錯了不一定會當掉的那一類（打錯的全域、重複的鍵、
 *       沒有人讀的名字、永遠成立的條件……）。現在都是 0 處；以後多一處，這一項就失敗。
 *   二、只掃 src/：風格規則裡 ESLint 檢查得了的那幾條，範圍跟留在 style.test.mjs 的手寫規則一樣。
 * R 開頭的是風格規則的編號；哪一條在這裡、哪一條留在手寫，對照在 MAINTENANCE.md。
 *
 * 每一條規則都是一處都不准有：任何一個檔多一處，exit code 1。eslint-suppressions.json 是記數檔
 * （每個檔、每條規則一個數），現在是空的；它記的比實際多，exit code 2，
 * 照 ESLint 印的那一句跑 npm run lint -- --prune-suppressions。規則一律是 error：記數檔只記 error。
 * 規則用 ESLint 內建的，只多一個外掛：import 的順序交給 eslint-plugin-simple-import-sort。
 */
import simpleImportSort from 'eslint-plugin-simple-import-sort';

const NODE_GLOBALS = {
  process: 'readonly',
  console: 'readonly',
  setTimeout: 'readonly',
  clearTimeout: 'readonly',
  setImmediate: 'readonly',
  URL: 'readonly',
  performance: 'readonly',
  structuredClone: 'readonly',
};

/* 一、四區都開、照預設的選項 */
const RECOMMENDED = [
  'constructor-super', 'for-direction', 'getter-return', 'no-async-promise-executor', 'no-case-declarations',
  'no-class-assign', 'no-compare-neg-zero', 'no-cond-assign', 'no-const-assign', 'no-constant-binary-expression',
  'no-debugger', 'no-delete-var', 'no-dupe-args', 'no-dupe-class-members', 'no-dupe-else-if',
  'no-dupe-keys', 'no-duplicate-case', 'no-empty', 'no-empty-character-class', 'no-empty-pattern',
  'no-empty-static-block', 'no-ex-assign', 'no-extra-boolean-cast', 'no-fallthrough', 'no-func-assign',
  'no-global-assign', 'no-import-assign', 'no-invalid-regexp', 'no-loss-of-precision', 'no-misleading-character-class',
  'no-new-native-nonconstructor', 'no-nonoctal-decimal-escape', 'no-obj-calls', 'no-octal', 'no-prototype-builtins',
  'no-redeclare', 'no-regex-spaces', 'no-self-assign', 'no-setter-return', 'no-shadow-restricted-names',
  'no-sparse-arrays', 'no-this-before-super', 'no-unassigned-vars', 'no-undef', 'no-unexpected-multiline',
  'no-unreachable', 'no-unsafe-finally', 'no-unsafe-negation', 'no-unsafe-optional-chaining', 'no-unused-labels',
  'no-unused-private-class-members', 'no-useless-backreference', 'no-useless-catch', 'no-with', 'preserve-caught-error',
  'require-yield', 'use-isnan', 'valid-typeof',
];
const EXTRA = [
  'prefer-const', 'array-callback-return', 'no-template-curly-in-string', 'no-unused-expressions',
  'no-self-compare', 'no-useless-return',
];

/* 二、R2 與 R4 共用 no-restricted-syntax，靠訊息分；只看頂層的 export 宣告，跟手寫的一樣 */
const UPPER = '/^[A-Z][A-Z0-9_]*$/';
const TYPED = '/(Str|Dict|List|Arr|Num|Obj)$/';
const RESTRICTED = [
  { selector: `Program > ExportNamedDeclaration > FunctionDeclaration[id.name=${UPPER}]`,
    message: 'R2: 大寫的名字留給值，要呼叫的匯出用小駝峰' },
  { selector: `Program > ExportNamedDeclaration > VariableDeclaration > VariableDeclarator[id.name=${UPPER}][init.type=/^(ArrowFunctionExpression|FunctionExpression)$/]`,
    message: 'R2: 大寫的名字留給值，要呼叫的匯出用小駝峰' },
  { selector: `Program > ExportNamedDeclaration > :matches(FunctionDeclaration, ClassDeclaration)[id.name=${TYPED}]`,
    message: 'R4: 名字裡不要放型別' },
  { selector: `Program > ExportNamedDeclaration > VariableDeclaration > VariableDeclarator[id.name=${TYPED}]`,
    message: 'R4: 名字裡不要放型別' },
];

export default [
  /* .claude/ 與 _backup/ 是只留在本機的資料夾，裡面可能有整棵的副本，掃進來會把副本的違規算成新的；
     .gitignore 只忽略 .claude/ 底下本機的設定檔，所以這兩個資料夾由 ESLint 自己整個不掃 */
  { ignores: ['.claude/', '_backup/'] },
  {
    files: ['src/**/*.mjs', 'test/**/*.mjs', 'tools/**/*.mjs', 'agi-race.mjs'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: NODE_GLOBALS },
    /* 用不到的 eslint-disable 註解也算錯：不然關掉的那一處修好了，註解還留著把下一個錯蓋掉 */
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      ...Object.fromEntries(RECOMMENDED.map((rule) => [rule, 'error'])),
      ...Object.fromEntries(EXTRA.map((rule) => [rule, 'error'])),
      /* R20：宣告了、import 了卻沒有人讀的名字。參數不算：回呼的形狀是固定的，沒用到的參數是常態 */
      'no-unused-vars': ['error', { args: 'none' }],
      /* R20：條件是常數的 if、迴圈與三元，等於整段死碼或永遠成立 */
      'no-constant-condition': 'error',
      /* 全形空白是畫面上的字：註解、樣板字串、正則與字串裡的都不算，其餘的地方一個都不准有 */
      'no-irregular-whitespace': ['error', { skipComments: true, skipTemplates: true, skipRegExps: true }],
      /* 只報同一層裡先用後宣告的（載入時就丟錯）；函式裡讀外層後面才宣告的，叫到的時候已經有了 */
      'no-use-before-define': ['error', { functions: false, classes: false, variables: false }],
    },
  },
  {
    files: ['src/**/*.mjs'],
    plugins: { 'simple-import-sort': simpleImportSort },
    rules: {
      /* R2 大寫匯出不可以是函式、R4 匯出的名字不以型別結尾 */
      'no-restricted-syntax': ['error', ...RESTRICTED],
      /* R3 單字元的名字只准白名單那六個：i j k 計數、e 例外、f 檔案、C 色碼表；屬性名不算 */
      'id-length': ['error', { min: 2, exceptions: ['i', 'j', 'k', 'e', 'f', 'C'], properties: 'never' }],
      /* R7 內層的名字不准蓋掉外層同名的，import 進來的與外層的區域名字都算。hoist 設成 all，外層宣告在後面的也報；
         預設的 functions 只在後面那一個是 function 宣告時才報 */
      'no-shadow': ['error', { hoist: 'all' }],
      /* R12 一個函式的判斷點不超過 40：ESLint 從 1 起算，所以 max 是 41；巢狀的函式各算各的 */
      complexity: ['error', { max: 41 }],
      /* R18 import 的路徑與大括號內的名字都照字母排、不分大小寫，node: 與 src/ 的模組之間空一行。用外掛的預設、
         不給選項；順序錯了跑 npm run lint -- --fix。排序不只是整齊：ESM 的模組照 import 的書寫順序求值，而 src/ 有一個
         循環群組，自己排的順序等於一個沒有人記得的約定。求值順序會不會炸，由 modules.test.mjs 的
         「每一個模組都能單獨當進入點載入」檢查 */
      'simple-import-sort/imports': 'error',
      /* R21 用 === 與 !==：== null 也會報，要「null 或 undefined」就寫 ?? */
      eqeqeq: ['error', 'always'],
      /* R21 不用 var */
      'no-var': 'error',
    },
  },
];
