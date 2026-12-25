// The search box at the top is also a calculator: "64 * 1.5k" shows the result in place of search matches.
// It understands + - * / ^ ( ), x for times, k m b t amounts, and percentages like "5m - 1.25%".
const calculator = (() => {
  const SUFFIXES = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 };
  const SIGNS = { x: '*', '×': '*', '·': '*', '÷': '/', ':': '/', '−': '-', '–': '-', '**': '^' };
  const TOKEN = /\s*(?:(\d[\d.,]*|\.\d+)([kmbt](?![a-z]))?|(\*\*|[-+*/^()%x×·÷:−–]))/iy;

  function amount(digits, suffix) {
    let plain = digits;
    if (/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(digits)) plain = digits.replaceAll(',', '');
    else if (/^\d+,\d+$/.test(digits)) plain = digits.replace(',', '.'); // 1,5 as many countries write 1.5
    return /^(\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) * (SUFFIXES[suffix?.toLowerCase()] ?? 1) : NaN;
  }

  // The numbers and signs in the text, or null if anything else is in it.
  function tokenize(text) {
    const tokens = [];
    TOKEN.lastIndex = 0;
    while (TOKEN.lastIndex < text.length) {
      const match = TOKEN.exec(text);
      if (!match) return null;
      const [, digits, suffix, sign] = match;
      const token = sign ? SIGNS[sign.toLowerCase()] ?? sign : amount(digits, suffix);
      if (Number.isNaN(token)) return null;
      tokens.push(token);
    }
    return tokens;
  }

  // Returns null if the text is not a calculation, so that it is searched for instead.
  function calculate(text) {
    text = text.trim();
    if (text.length > 200) return null;
    const forced = text.startsWith('=');
    const tokens = tokenize(forced ? text.slice(1) : text);
    if (!tokens || !tokens.some((token) => typeof token === 'number')) return null;
    if (!forced && !tokens.some((token) => typeof token === 'string' && !'()'.includes(token))) return null;
    // While typing, "64 *" still shows the result so far.
    while (typeof tokens.at(-1) === 'string' && '+-*/^('.includes(tokens.at(-1))) tokens.pop();

    let at = 0;
    const take = (signs) => (typeof tokens[at] === 'string' && signs.includes(tokens[at]) ? tokens[at++] : null);

    function sum() {
      let value = product();
      for (let sign; (sign = take('+-'));) {
        const start = at;
        let next = product();
        // "5m - 2%" takes 2% off the 5m.
        if (at === start + 2 && tokens[start + 1] === '%') next *= value;
        value += sign === '+' ? next : -next;
      }
      return value;
    }
    function product() {
      let value = signed();
      for (let sign; (sign = take('*/'));) value = sign === '*' ? value * signed() : value / signed();
      return value;
    }
    function signed() {
      const sign = take('+-');
      if (sign) return sign === '-' ? -signed() : signed();
      const base = single();
      return take('^') ? base ** signed() : base;
    }
    function single() {
      let value;
      if (take('(')) {
        value = sum();
        if (!take(')') && at < tokens.length) throw new SyntaxError('Missing )');
      } else {
        value = tokens[at++];
        if (typeof value !== 'number') throw new SyntaxError('Missing number');
      }
      while (take('%')) value /= 100;
      return value;
    }

    try {
      const value = sum();
      return at === tokens.length ? value : null;
    } catch (error) {
      if (error instanceof SyntaxError) return null;
      throw error;
    }
  }

  function format(value, options) {
    const digits = Math.abs(value) < 1 ? { maximumSignificantDigits: 6 } : { maximumFractionDigits: 4 };
    return (value || 0).toLocaleString('en-US', { ...digits, ...options }); // || 0 turns -0 into 0
  }

  let result = null;
  const search = v7Q.oninput;
  const searchKeys = v7Q.onkeydown;

  function show(hint) {
    const known = Number.isFinite(result);
    const row = known ? btn('', use, 'calc-result') : el('div', 'calc-result');
    const short = known && Math.abs(result) >= 1e4
      ? `${format(result, { notation: 'compact', maximumFractionDigits: 2 })} · ` : '';
    row.append(
      el('span', 'calc-sign', '='),
      el('strong', '', known ? format(result) : 'No result'),
      el('small', '', known ? short + hint : 'Divided by zero, or too large'),
    );
    v7Matches.replaceChildren(row);
  }

  // Copies the result and leaves it in the search box, to go on calculating with it.
  async function use(event) {
    event?.stopPropagation(); // A click on a search match empties the search box.
    const text = format(result, { useGrouping: false });
    v7Q.value = text;
    v7Q.focus();
    let hint = 'Copied';
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      hint = 'Could not copy';
    }
    if (v7Q.value === text && result !== null) show(hint);
  }

  v7Q.oninput = () => {
    result = calculate(v7Q.value);
    if (result === null) search();
    else show('Enter to copy');
  };
  v7Q.onkeydown = (event) => {
    if (result === null) return searchKeys(event);
    if (event.key === 'Enter') {
      event.preventDefault();
      if (Number.isFinite(result)) use();
    } else if (event.key === 'Escape') {
      result = null;
      searchKeys(event);
    }
  };
  v7Q.placeholder = 'Search items, skills, mobs… or calculate 64 * 1.5k';

  // A single amount like "1.5m" counts too with this one.
  return { amount: (text) => calculate(`=${text.trim().replace(/^=/, '')}`) };
})();
