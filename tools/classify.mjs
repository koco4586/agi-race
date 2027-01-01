/*
 * 原始碼逐字元分類器 —— 掃描與改名的共用底座。
 *
 * 為什麼需要它：src/ 有六千多行是內容（中文敘事字串與資料欄位），任何行比對式或
 * 純 regex 的掃描都會被它們誤判。`b: ['他說：「先做出來，再談安全。」']` 裡有逗號、
 * 冒號、括號與 if/for 這些字，但它一行程式碼都不是；反過來，`W` `r1` `C.r`
 * 這種兩三個字元的識別字，也會在敘事裡到處誤中。
 *
 * 所以先做一次字元分類，再在挖空之後的**骨架**上判。
 * test/contract/ 底下有七個測試檔建立在它上面（style、core-layer、section-refs、
 * display-names、dawn-names、milestone-list，以及它自己的 classify.test.mjs）。
 *
 * 它不是 parser。正規表示式字面值用「前一個字元能不能結束一個運算式」的通行
 * 啟發法判斷；它列出的都是真的，它沒列出不代表沒有。
 * 分類器自己的測試在 test/contract/classify.test.mjs。
 */
const LF = String.fromCharCode(10);

/*
 * 逐字元把原始碼標成「程式碼 / 字串內容 / 註解」，回傳兩個跟原始碼等長的字串：
 *   code —— 字串內容與註解換成空白，換行原位保留（行號與欄位都對得上原始碼）
 *   kind —— 每個字元一個標記：c=程式碼 s=字串內容 m=註解，換行位置放換行
 *
 * 樣板字串裡的內插目前在 src/ 一處都沒有（classify.test.mjs 有一條測試檢查），
 * 所以整段當字串內容處理；哪天有人寫了，內插裡的程式碼會被當成內容跳過 ——
 * 是漏報，不是誤報。
 */
export function classify(src) {
  const code = new Array(src.length);
  const kind = new Array(src.length);
  const put = (i, ch, k) => { code[i] = ch; kind[i] = ch === LF ? LF : k; };
  let prev = '';                     // 前一個非空白的程式碼字元（判斷正規表示式用）
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '/' && d === '*') {
      const j = src.indexOf('*/', i + 2);
      const end = j < 0 ? src.length : j + 2;
      for (; i < end; i++) put(i, src[i] === LF ? LF : ' ', 'm');
      continue;
    }
    if (c === '/' && d === '/') {
      let j = src.indexOf(LF, i);
      if (j < 0) j = src.length;
      for (; i < j; i++) put(i, ' ', 'm');
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      put(i, c, 'c'); i++;
      while (i < src.length && src[i] !== c) {
        if (src[i] === '\\') { put(i, ' ', 's'); i++; if (i < src.length) { put(i, ' ', 's'); i++; } continue; }
        put(i, src[i] === LF ? LF : ' ', 's'); i++;
      }
      if (i < src.length) { put(i, c, 'c'); i++; }
      prev = c;
      continue;
    }
    /* 正規表示式字面值：只有在「前一個字元不能結束一個運算式」的時候，/ 才是開頭。
       a / b 的前面是識別字或 ) 或 ]，所以除法不會被誤判。 */
    if (c === '/' && (prev === '' || '(,=:[!&|?{};+-*%~^<>'.includes(prev))) {
      put(i, '/', 'c'); i++;
      let inClass = false;
      while (i < src.length && src[i] !== LF) {
        const ch = src[i];
        if (ch === '\\') { put(i, ' ', 's'); i++; if (i < src.length) { put(i, ' ', 's'); i++; } continue; }
        if (ch === '[') inClass = true;
        else if (ch === ']') inClass = false;
        else if (ch === '/' && !inClass) break;
        put(i, ' ', 's'); i++;
      }
      if (i < src.length && src[i] === '/') { put(i, '/', 'c'); i++; }
      while (i < src.length && /[a-z]/.test(src[i])) { put(i, ' ', 's'); i++; }
      prev = '/';
      continue;
    }
    put(i, c, 'c');
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return { code: code.join(''), kind: kind.join('') };
}
