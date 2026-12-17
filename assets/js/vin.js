/**
 * VIN rules for the North American 17-character standard (49 CFR Part 565).
 * Everything here runs offline — no network — so the search box can validate
 * and explain a VIN while it is being typed.
 */

export const VIN_LENGTH = 17;

/** Letters I, O and Q are never used in a VIN (too easy to confuse with 1 and 0). */
const VALID_CHARS = /^[A-HJ-NPR-Z0-9]+$/;

const TRANSLITERATION = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8,
  J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
  S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
};

const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

/** Model-year codes for position 10, in order. One cycle is 30 years. */
const YEAR_CODES = 'ABCDEFGHJKLMNPRSTVWXY123456789';

/** The six parts of a VIN, as 0-based [from, to) ranges. */
export const VIN_SEGMENTS = [
  { key: 'wmi', from: 0, to: 3, label: 'Maker', title: 'World Manufacturer Identifier', help: 'Country of origin and the manufacturer.' },
  { key: 'vds', from: 3, to: 8, label: 'Vehicle attributes', title: 'Vehicle Descriptor Section', help: 'Model, body style, engine and restraint system.' },
  { key: 'check', from: 8, to: 9, label: 'Check', title: 'Check digit', help: 'A calculated digit that catches typos and invalid VINs.' },
  { key: 'year', from: 9, to: 10, label: 'Year', title: 'Model year', help: 'A letter or number that stands for the model year.' },
  { key: 'plant', from: 10, to: 11, label: 'Plant', title: 'Assembly plant', help: 'The factory where the vehicle was built.' },
  { key: 'serial', from: 11, to: 17, label: 'Serial number', title: 'Production sequence', help: 'The unique serial number of this vehicle.' },
];

/** Uppercase and strip everything that is not a letter or digit (spaces, dashes, dots). */
export function cleanVin(raw) {
  return String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Clean a VIN as typed and swap the three letters a VIN can never contain for
 * the digits they are mistaken for. Returns the swaps so the UI can say so.
 */
export function normalizeVin(raw) {
  const cleaned = cleanVin(raw);
  const swaps = [];
  let vin = '';
  for (const ch of cleaned) {
    if (ch === 'I') { vin += '1'; swaps.push({ from: 'I', to: '1' }); }
    else if (ch === 'O') { vin += '0'; swaps.push({ from: 'O', to: '0' }); }
    else if (ch === 'Q') { vin += '0'; swaps.push({ from: 'Q', to: '0' }); }
    else vin += ch;
  }
  return { vin, swaps };
}

function charValue(ch) {
  if (ch >= '0' && ch <= '9') return ch.charCodeAt(0) - 48;
  const v = TRANSLITERATION[ch];
  return v === undefined ? NaN : v;
}

/** The check digit a 17-character VIN should carry in position 9, or null if it cannot be computed. */
export function computeCheckDigit(vin) {
  if (typeof vin !== 'string' || vin.length !== VIN_LENGTH) return null;
  let sum = 0;
  for (let i = 0; i < VIN_LENGTH; i++) {
    const v = charValue(vin[i]);
    if (Number.isNaN(v)) return null;
    sum += v * WEIGHTS[i];
  }
  const remainder = sum % 11;
  return remainder === 10 ? 'X' : String(remainder);
}

export function hasValidCheckDigit(vin) {
  const expected = computeCheckDigit(vin);
  return expected !== null && vin[8] === expected;
}

/**
 * Validate a cleaned VIN.
 * @returns {{ok: boolean, code: 'ok'|'empty'|'too_short'|'too_long'|'invalid_chars'|'check_digit',
 *            title?: string, message?: string, positions?: number[], expected?: string, lookalikes?: object[]}}
 */
export function validateVin(vin) {
  if (!vin) {
    return { ok: false, code: 'empty', title: 'Enter a VIN', message: 'Type or paste the 17-character VIN to run a free check.' };
  }
  if (!VALID_CHARS.test(vin)) {
    const positions = [];
    for (let i = 0; i < vin.length; i++) if (!VALID_CHARS.test(vin[i])) positions.push(i);
    return {
      ok: false, code: 'invalid_chars', positions,
      title: 'That character can’t be in a VIN',
      message: 'VINs use digits and capital letters only, and never the letters I, O or Q.',
    };
  }
  if (vin.length < VIN_LENGTH) {
    const missing = VIN_LENGTH - vin.length;
    return {
      ok: false, code: 'too_short',
      title: `${missing} more character${missing === 1 ? '' : 's'} needed`,
      message: `A US VIN is exactly 17 characters — you’ve entered ${vin.length}. Vehicles built before 1981 used shorter numbers this tool can’t decode.`,
    };
  }
  if (vin.length > VIN_LENGTH) {
    return {
      ok: false, code: 'too_long',
      title: 'Too many characters',
      message: `A US VIN is exactly 17 characters — you’ve entered ${vin.length}. Check for a doubled character.`,
    };
  }
  const expected = computeCheckDigit(vin);
  if (vin[8] !== expected) {
    return {
      ok: false, code: 'check_digit', positions: [8], expected,
      lookalikes: lookalikeCharacters(vin),
      title: 'This VIN doesn’t pass the check-digit test',
      message: 'Every US VIN carries a built-in check digit, and this one doesn’t add up — almost always a mistyped character. Compare it with the VIN on the vehicle or title.',
    };
  }
  return { ok: true, code: 'ok' };
}

/** Pairs that are routinely misread for one another on plates, titles and photos. */
const LOOKALIKES = { S: '5', 5: 'S', B: '8', 8: 'B', Z: '2', 2: 'Z', G: '6', 6: 'G', D: '0', 0: 'D', U: 'V', V: 'U' };

/**
 * Characters in a VIN that are easy to misread, so a failed check digit comes
 * with somewhere to look. We deliberately do not guess a "corrected" VIN: one
 * guess in eleven passes the check digit by chance and would decode a
 * different vehicle.
 * @returns {Array<{position: number, char: string, mistakenFor: string}>} position is 1-based
 */
export function lookalikeCharacters(vin) {
  const out = [];
  for (let i = 0; i < (vin || '').length; i++) {
    if (i === 8) continue;
    const other = LOOKALIKES[vin[i]];
    if (other) out.push({ position: i + 1, char: vin[i], mistakenFor: other });
  }
  return out;
}

/**
 * Model year from position 10. Codes repeat every 30 years; for passenger cars
 * and light trucks position 7 tells the cycles apart (a digit: 1980–2009, a
 * letter: 2010–2039). Heavier vehicles don't follow that rule, so the decoded
 * year from NHTSA always wins — this is only the instant, offline estimate.
 */
export function modelYearFromVin(vin, now = new Date()) {
  if (typeof vin !== 'string' || vin.length < 10) return null;
  const index = YEAR_CODES.indexOf(vin[9]);
  if (index < 0) return null;
  const early = 1980 + index;
  const late = 2010 + index;
  const maxYear = now.getFullYear() + 1;
  if (late > maxYear) return early;
  if (vin.length >= 7 && /[0-9]/.test(vin[6])) return early < 1981 ? late : early;
  return late;
}

const REGIONS = [
  [/^[A-H]/, 'Africa'], [/^[J-R]/, 'Asia'], [/^[S-Z]/, 'Europe'],
  [/^[1-5]/, 'North America'], [/^[67]/, 'Oceania'], [/^[89]/, 'South America'],
];

/** First characters that name a country on their own. */
const COUNTRY_BY_FIRST_CHAR = {
  1: 'United States', 4: 'United States', 5: 'United States',
  2: 'Canada', J: 'Japan', L: 'China', W: 'Germany',
};

/** Where the manufacturer's identifier is registered, by the first two characters. */
const COUNTRY_BY_PREFIX = [
  [/^7[F-Z0-9]/, 'United States'], [/^3[A-W]/, 'Mexico'],
  [/^K[L-R]/, 'South Korea'],
  [/^M[A-E]/, 'India'], [/^M[F-K]/, 'Indonesia'], [/^M[L-R]/, 'Thailand'],
  [/^N[L-R]/, 'Türkiye'], [/^R[F-G]/, 'Taiwan'], [/^R[L-M]/, 'Vietnam'],
  [/^S[A-M]/, 'United Kingdom'], [/^S[N-T]/, 'Germany'], [/^S[U-Z]/, 'Poland'],
  [/^T[A-H]/, 'Switzerland'], [/^T[J-P]/, 'Czechia'], [/^T[R-V]/, 'Hungary'],
  [/^U[U-Z]/, 'Romania'], [/^U[5-7]/, 'Slovakia'],
  [/^V[A-E]/, 'Austria'], [/^V[F-R]/, 'France'], [/^V[S-W]/, 'Spain'],
  [/^X[L-R]/, 'Netherlands'],
  [/^Y[A-E]/, 'Belgium'], [/^Y[F-K]/, 'Finland'], [/^Y[S-W]/, 'Sweden'],
  [/^Z[A-U]/, 'Italy'],
  [/^6[A-W]/, 'Australia'], [/^7[A-E]/, 'New Zealand'],
  [/^8[A-E]/, 'Argentina'], [/^9[A-E3-9]/, 'Brazil'],
  [/^A[A-H]/, 'South Africa'],
];

/** Country (when known) and world region encoded in the first characters of a VIN. */
export function originFromVin(vin) {
  if (typeof vin !== 'string' || vin.length < 1 || !VALID_CHARS.test(vin[0])) return null;
  const region = (REGIONS.find(([re]) => re.test(vin)) || [])[1] || null;
  let country = COUNTRY_BY_FIRST_CHAR[vin[0]] || null;
  if (!country && vin.length >= 2) country = (COUNTRY_BY_PREFIX.find(([re]) => re.test(vin)) || [])[1] || null;
  if (!region && !country) return null;
  // 7F–70 were reassigned from Oceania to the United States.
  return { region: country === 'United States' ? 'North America' : region, country };
}

/**
 * Live status of each character slot for the 17-cell VIN strip.
 * @returns {Array<{char: string, segment: string, state: 'empty'|'filled'|'invalid'|'valid'|'wrong'}>}
 */
export function describeSlots(vin) {
  const complete = vin.length === VIN_LENGTH && VALID_CHARS.test(vin);
  const checkOk = complete && hasValidCheckDigit(vin);
  const slots = [];
  for (let i = 0; i < VIN_LENGTH; i++) {
    const segment = VIN_SEGMENTS.find((s) => i >= s.from && i < s.to).key;
    const char = vin[i] || '';
    let state = 'empty';
    if (char) state = VALID_CHARS.test(char) ? 'filled' : 'invalid';
    if (complete && i === 8) state = checkOk ? 'valid' : 'wrong';
    slots.push({ char, segment, state });
  }
  return slots;
}

/** "1HGCM 82633 A004352"-style grouping that is easier to read back and compare. */
export function formatVinForDisplay(vin) {
  if (typeof vin !== 'string' || vin.length !== VIN_LENGTH) return vin || '';
  return `${vin.slice(0, 3)} ${vin.slice(3, 9)} ${vin.slice(9, 11)} ${vin.slice(11)}`;
}

/* ───────────────────────────── Code 39 barcode ──────────────────────────────
   The symbology printed on door-jamb VIN labels. Every character is five bars
   and four spaces; two bars and one space are wide. The bars spell a digit in
   a 2-of-5 code and the position of the wide space picks one of four rows.   */

const CODE39_ROWS = ['1234567890', 'ABCDEFGHIJ', 'KLMNOPQRST', 'UVWXYZ-. *'];
const CODE39_WIDE_SPACE = [1, 2, 3, 0];
const CODE39_BARS = ['10001', '01001', '11000', '00101', '10100', '01100', '00011', '10010', '01010', '00110'];

/** Nine widths for one character: bar, space, bar … bar. 1 = narrow, `wide` = wide. */
function code39Character(char, wide) {
  const row = CODE39_ROWS.findIndex((chars) => chars.includes(char));
  if (row < 0) return null;
  const bars = CODE39_BARS[CODE39_ROWS[row].indexOf(char)];
  const widths = [];
  for (let i = 0; i < 5; i += 1) {
    widths.push(bars[i] === '1' ? wide : 1);
    if (i < 4) widths.push(CODE39_WIDE_SPACE[row] === i ? wide : 1);
  }
  return widths;
}

/**
 * Bars for `text` framed by the start/stop character, as { x, width } in
 * narrow-bar units, plus the total width. Returns null if a character can't
 * be encoded.
 */
export function code39(text, wide = 3) {
  const bars = [];
  let x = 0;
  for (const char of `*${String(text || '').toUpperCase()}*`) {
    const widths = code39Character(char, wide);
    if (!widths) return null;
    widths.forEach((width, index) => {
      if (index % 2 === 0) bars.push({ x, width });
      x += width;
    });
    x += 1; // gap between characters
  }
  return { bars, width: x - 1 };
}
