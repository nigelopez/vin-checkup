/**
 * Auto insurance quote form — the rules.
 *
 * The questions and their order, the validation, and the way the final partner
 * link is filled in. Nothing here touches the page, so all of it is unit-tested
 * (tests/quote.test.mjs). assets/js/quote.js draws the screens.
 *
 * Two kinds of answer are never asked for:
 *   - year, make and model, when the VIN already gave them (they are "locked");
 *   - anything picked in the head-start tiles on the report, which arrives
 *     already answered and can still be edited.
 */

export const VEHICLE_KEYS = ['vehicleYear', 'vehicleMake', 'vehicleModel'];
const DOB_PARTS = ['Month', 'Day', 'Year'];

const options = (...pairs) => pairs.map((pair) => (Array.isArray(pair) ? { value: pair[0], label: pair[1] } : { value: pair, label: pair }));

export const STATES = options(
  ['AL', 'Alabama'], ['AK', 'Alaska'], ['AZ', 'Arizona'], ['AR', 'Arkansas'], ['CA', 'California'], ['CO', 'Colorado'],
  ['CT', 'Connecticut'], ['DE', 'Delaware'], ['DC', 'District of Columbia'], ['FL', 'Florida'], ['GA', 'Georgia'],
  ['HI', 'Hawaii'], ['ID', 'Idaho'], ['IL', 'Illinois'], ['IN', 'Indiana'], ['IA', 'Iowa'], ['KS', 'Kansas'],
  ['KY', 'Kentucky'], ['LA', 'Louisiana'], ['ME', 'Maine'], ['MD', 'Maryland'], ['MA', 'Massachusetts'],
  ['MI', 'Michigan'], ['MN', 'Minnesota'], ['MS', 'Mississippi'], ['MO', 'Missouri'], ['MT', 'Montana'],
  ['NE', 'Nebraska'], ['NV', 'Nevada'], ['NH', 'New Hampshire'], ['NJ', 'New Jersey'], ['NM', 'New Mexico'],
  ['NY', 'New York'], ['NC', 'North Carolina'], ['ND', 'North Dakota'], ['OH', 'Ohio'], ['OK', 'Oklahoma'],
  ['OR', 'Oregon'], ['PA', 'Pennsylvania'], ['RI', 'Rhode Island'], ['SC', 'South Carolina'], ['SD', 'South Dakota'],
  ['TN', 'Tennessee'], ['TX', 'Texas'], ['UT', 'Utah'], ['VT', 'Vermont'], ['VA', 'Virginia'], ['WA', 'Washington'],
  ['WV', 'West Virginia'], ['WI', 'Wisconsin'], ['WY', 'Wyoming'],
);

/** Every answer the form can hold: its type and whether it must be given. */
export const FIELDS = {
  zipcode: { label: 'ZIP code', type: 'zip', required: true },
  vehicleYear: { label: 'Vehicle year', type: 'text', required: true },
  vehicleMake: { label: 'Vehicle make', type: 'text', required: true },
  vehicleModel: { label: 'Vehicle model', type: 'text', required: true },
  secondVehicle: { label: 'Second vehicle', type: 'boolean', required: false },
  vehicle2Year: { label: 'Second vehicle year', type: 'text', required: false },
  vehicle2Make: { label: 'Second vehicle make', type: 'text', required: false },
  vehicle2Model: { label: 'Second vehicle model', type: 'text', required: false },
  insured: { label: 'Currently insured', type: 'boolean', required: true },
  currentInsurer: {
    label: 'Current insurer', type: 'choice', required: false,
    options: options('Allstate', 'Farmers', 'GEICO', 'Liberty Mutual', 'Nationwide', 'Progressive', 'State Farm', 'Travelers', 'USAA', 'Other'),
  },
  homeowner: { label: 'Homeowner', type: 'boolean', required: true },
  incidents: {
    label: 'At-fault accident or DUI in the last 3 years', type: 'choice', required: true,
    options: options(['none', 'No, clean record'], ['accident', 'An at-fault accident'], ['dui', 'A DUI'], ['both', 'Both']),
  },
  married: { label: 'Married', type: 'boolean', required: false },
  vehicles: { label: 'Vehicles in household', type: 'choice', required: false, options: options(['1', '1'], ['2', '2'], ['3', '3 or more']) },
  military: { label: 'Military member or veteran (you or spouse)', type: 'boolean', required: false },
  dob: { label: 'Date of birth', type: 'dob', required: true },
  gender: { label: 'Gender', type: 'choice', required: true, options: options('Male', 'Female') },
  firstname: { label: 'First name', type: 'text', required: true },
  lastname: { label: 'Last name', type: 'text', required: true },
  address: { label: 'Street address', type: 'text', required: false },
  city: { label: 'City', type: 'text', required: false },
  state: { label: 'State', type: 'choice', required: true, options: STATES },
  email: { label: 'Email', type: 'email', required: true },
  phone: { label: 'Phone', type: 'tel', required: false },
};

function vehicleScreens(slot) {
  const prefix = slot === 1 ? 'vehicle' : 'vehicle2';
  const onlyIf = slot === 1 ? undefined : (answers) => answers.secondVehicle === 'yes';
  const kicker = slot === 1 ? 'Your vehicle' : 'Second vehicle';
  const tag = slot === 1 ? 'Vehicle' : '2nd vehicle';
  return [
    { id: `${prefix}Year`, key: `${prefix}Year`, kicker, title: slot === 1 ? 'What year is your vehicle?' : 'What year is your second vehicle?', ui: 'years', onlyIf, label: `${tag} year`, invalidates: [`${prefix}Model`] },
    { id: `${prefix}Make`, key: `${prefix}Make`, kicker, title: 'And the make?', ui: 'makes', onlyIf, label: `${tag} make`, invalidates: [`${prefix}Model`] },
    { id: `${prefix}Model`, key: `${prefix}Model`, kicker, title: 'Which model?', ui: 'models', slot, onlyIf, label: `${tag} model` },
  ];
}

/** One entry per screen, in the order they are asked. `onlyIf` hides a screen that does not apply. */
export const FLOW = [
  { id: 'zipcode', key: 'zipcode', kicker: 'Let’s get started', title: 'What’s your ZIP code?', hint: 'Rates are set by location, so we start here. Takes about two minutes end to end.', ui: 'zip', label: 'ZIP code' },
  ...vehicleScreens(1),
  { id: 'secondVehicle', key: 'secondVehicle', kicker: 'Your vehicle', title: 'Add a second vehicle?', hint: 'Multi-car policies are usually cheaper — insurers discount up to 25%.', ui: 'yesno', yesLabel: 'Yes, add one', noLabel: 'No, just one', label: 'Second vehicle', invalidates: ['vehicle2Year', 'vehicle2Make', 'vehicle2Model'] },
  ...vehicleScreens(2),
  { id: 'insured', key: 'insured', kicker: 'Coverage today', title: 'Are you currently insured?', ui: 'yesno', label: 'Currently insured', invalidates: ['currentInsurer'] },
  { id: 'currentInsurer', key: 'currentInsurer', kicker: 'Coverage today', title: 'Who is your current insurer?', ui: 'choice', onlyIf: (answers) => answers.insured === 'yes', label: 'Current insurer' },
  { id: 'homeowner', key: 'homeowner', kicker: 'About you', title: 'Do you own your home?', hint: 'Homeowners can bundle policies for an extra discount.', ui: 'yesno', label: 'Homeowner' },
  { id: 'incidents', key: 'incidents', kicker: 'Driving record', title: 'Any at-fault accidents or a DUI in the last 3 years?', hint: 'Be accurate — it only changes which insurers we match you with.', ui: 'choice', wide: true, label: 'Driving record' },
  { id: 'married', key: 'married', kicker: 'About you', title: 'Are you married?', ui: 'yesno', label: 'Married' },
  { id: 'vehicles', key: 'vehicles', kicker: 'About you', title: 'How many vehicles are in your household?', ui: 'choice', label: 'Vehicles in household' },
  { id: 'military', key: 'military', kicker: 'About you', title: 'Are you or your spouse an active or honorably discharged member of the US military?', hint: 'Some insurers quote only military families, and they are often the cheapest.', ui: 'yesno', label: 'Military' },
  { id: 'dob', key: 'dob', kicker: 'About you', title: 'What is your date of birth?', ui: 'dob', label: 'Date of birth' },
  { id: 'gender', key: 'gender', kicker: 'About you', title: 'Gender, as shown on your license?', ui: 'choice', label: 'Gender' },
  { id: 'name', keys: ['firstname', 'lastname'], kicker: 'Almost there', title: 'What’s your name?', ui: 'name', label: 'Name', join: ' ' },
  { id: 'address', keys: ['address', 'city', 'state'], kicker: 'Almost there', title: 'Where is the vehicle garaged?', hint: 'Insurers rate by garaging address. Street address is optional.', ui: 'address', label: 'Address' },
  { id: 'email', key: 'email', kicker: 'Almost there', title: 'Where should we send your matches?', ui: 'email', label: 'Email' },
  { id: 'phone', key: 'phone', kicker: 'Last step', title: 'Best phone number for your quotes', hint: 'Only used if an insurer needs to confirm details. You can skip this.', ui: 'tel', label: 'Phone' },
];

export const keysOf = (step) => step.keys || [step.key];

/** How a stored value reads back to the visitor: "yes" → "Yes", "CA" → "California". */
export function optionLabel(key, value) {
  const field = FIELDS[key];
  if (field?.type === 'boolean') return value === 'yes' ? 'Yes' : 'No';
  return field?.options?.find((option) => option.value === value)?.label ?? value;
}

export const stateName = (code) => optionLabel('state', code);

/* ─────────────────────────────── Offline validators ─────────────────────────── */

function decodeBitmap(base64) {
  try {
    const binary = atob(base64 || '');
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return new Uint8Array(0);
  }
}

/**
 * ZIP and phone checks from the shipped data set (assets/data/quiz-validation.json):
 * a bitmap of every existing 5-digit ZIP, ZIP prefix → state, and the assigned
 * US area codes. With no data they fall back to format checks only.
 */
export function createValidators(validation = {}) {
  const zipBits = decodeBitmap(validation.zipBitmap);
  const zip3 = validation.zip3 || {};
  const areaCodes = new Set((validation.areaCodes || []).map(String));

  function zipExists(zip) {
    if (!/^\d{5}$/.test(zip)) return false;
    if (!zipBits.length) return true;
    const n = Number(zip);
    return Boolean(zipBits[n >> 3] & (1 << (n & 7)));
  }

  /** The states a ZIP's 3-digit prefix serves (usually one). */
  const zipStates = (zip) => zip3[String(zip).slice(0, 3)] || [];

  /** Length, area-code and exchange rules, the fictional 555-01xx block and repeated digits. */
  function checkPhone(raw) {
    let digits = String(raw || '').replace(/\D/g, '');
    if (digits.length === 11 && digits[0] === '1') digits = digits.slice(1);
    if (digits.length !== 10) return { ok: false, message: 'Please enter a 10-digit US phone number.' };
    const area = digits.slice(0, 3);
    const exchange = digits.slice(3, 6);
    const line = digits.slice(6);
    const formatted = `${area}-${exchange}-${line}`;
    const nxx = (part) => part[0] >= '2' && part[0] <= '9' && part.slice(1) !== '11';
    if (/^(\d)\1{9}$/.test(digits)) return { ok: false, message: 'That phone number is not valid.' };
    if (!nxx(area)) return { ok: false, message: `The area code ${area} is not a valid US area code.` };
    if (areaCodes.size && !areaCodes.has(area)) return { ok: false, message: `The area code ${area} is not an assigned US area code.` };
    if (!nxx(exchange)) return { ok: false, message: `That phone number is not valid (${formatted}).` };
    if (exchange === '555' && /^01\d\d$/.test(line)) return { ok: false, message: 'That looks like a fictional 555 number.' };
    return { ok: true, digits, formatted };
  }

  return { zipExists, zipStates, checkPhone };
}

export const isEmail = (value) => value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export function daysInMonth(month, year) {
  if (!month) return 31;
  if (month === 2) return !year || (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/* ─────────────────────────────── Vehicle data set ───────────────────────────── */

const loose = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** A make from the pick list, matched loosely: "MERCEDES-BENZ" finds "Mercedes-Benz". */
export function findMake(vehicles, name) {
  const wanted = loose(name);
  return wanted ? (vehicles?.makes || []).find((make) => loose(make.n) === wanted) || null : null;
}

/** Models sold under a make in a given year; every model of the make when the year matches none. */
export function modelsFor(vehicles, makeName, year) {
  const make = findMake(vehicles, makeName);
  if (!make) return [];
  const y = Number.parseInt(year, 10);
  const inYear = Number.isNaN(y) ? [] : make.m.filter(([, from, to]) => from <= y && y <= to).map(([name]) => name);
  return inYear.length ? inYear : make.m.map(([name]) => name);
}

/**
 * The answers a decoded VIN already settles. Only the parts NHTSA returned are
 * included, so a partly decoded VIN still gets asked for what is missing.
 * Names are taken from the pick list when they match, so they read the same
 * as an answer picked by hand.
 */
export function vehicleAnswers(vehicle, vehicles) {
  const out = {};
  if (!vehicle) return out;
  if (/^\d{4}$/.test(String(vehicle.year || ''))) out.vehicleYear = String(vehicle.year);
  const make = findMake(vehicles, vehicle.makeRaw) || findMake(vehicles, vehicle.make);
  if (make || vehicle.make) out.vehicleMake = make ? make.n : String(vehicle.make);
  if (vehicle.model) {
    const listed = make ? make.m.map(([name]) => name).find((name) => loose(name) === loose(vehicle.model)) : null;
    out.vehicleModel = listed || String(vehicle.model);
  }
  return out;
}

/* ──────────────────────────────────── The flow ──────────────────────────────── */

/**
 * The state of one visitor's form: what has been answered, which screen is
 * next, and what the summary shows.
 */
export function createFlow({ zipStates = () => [] } = {}) {
  const answers = {};          // key → the value that goes into the partner link
  const shown = {};            // key → how the answer reads in "Your answers"
  const locked = new Set();    // keys settled by the VIN: never asked, never edited
  let cursor = 0;              // index into FLOW; FLOW.length is the confirm step
  let finished = false;

  const clearKey = (key) => {
    delete answers[key];
    delete shown[key];
    if (FIELDS[key]?.type === 'dob') DOB_PARTS.forEach((part) => delete answers[key + part]);
  };

  const active = () => FLOW.filter((step) => !step.onlyIf || step.onlyIf(answers));
  const isLocked = (step) => keysOf(step).every((key) => locked.has(key));
  /** The screens this visitor is actually asked. */
  const questions = () => active().filter((step) => !isLocked(step));
  /** Answered = something was entered and every required key of the screen has a value. */
  const isAnswered = (step) => {
    const keys = keysOf(step);
    return keys.some((key) => key in shown) && keys.every((key) => key in shown || !FIELDS[key]?.required);
  };

  /** After a screen: the next unanswered one, else an earlier unanswered one, else confirm. */
  function cursorAfter(step) {
    const list = active();
    const from = list.indexOf(step);
    const next = [...list.slice(from + 1), ...list.slice(0, Math.max(from, 0))].find((s) => !isAnswered(s));
    return next ? FLOW.indexOf(next) : FLOW.length;
  }

  /** The screen to show, or null when it is time to confirm. */
  function step() {
    while (cursor < FLOW.length && FLOW[cursor].onlyIf && !FLOW[cursor].onlyIf(answers)) cursor++;
    return cursor < FLOW.length ? FLOW[cursor] : null;
  }

  function commit(current, values, labels = {}) {
    let changed = Object.keys(values).some((key) => answers[key] !== values[key]);
    for (const key of keysOf(current)) {
      if (FIELDS[key]?.type === 'dob') continue;
      if (!(key in values) && key in answers) { changed = true; clearKey(key); }
    }
    Object.assign(answers, values);
    for (const key of keysOf(current)) {
      if (labels[key] != null) shown[key] = labels[key];
      else if (values[key] != null) shown[key] = optionLabel(key, values[key]);
    }
    // A changed answer forgets what depended on it: make → model, "not insured" → insurer…
    if (changed) (current.invalidates || []).forEach(clearKey);
    if (changed && values.zipcode && answers.state) {
      const states = zipStates(values.zipcode);
      if (states.length && !states.includes(answers.state)) clearKey('state');
    }
    if (changed) finished = false;
    cursor = cursorAfter(current);
  }

  function skip(current) {
    keysOf(current).forEach((key) => { clearKey(key); shown[key] = 'Skipped'; });
    (current.invalidates || []).forEach(clearKey);
    finished = false;
    cursor = cursorAfter(current);
  }

  function jumpTo(target) {
    if (!FLOW.includes(target) || isLocked(target)) return false;
    cursor = FLOW.indexOf(target);
    return true;
  }

  /** One screen back among the questions actually asked. */
  function back() {
    const list = questions();
    const current = step();
    const previous = list[(current ? list.indexOf(current) : list.length) - 1];
    if (previous) cursor = FLOW.indexOf(previous);
    return Boolean(previous);
  }

  /** Go to the first screen that still needs an answer (confirm when none does). */
  function resume() {
    const open = active().find((s) => !isAnswered(s));
    cursor = open ? FLOW.indexOf(open) : FLOW.length;
  }

  /**
   * Set one single-key answer from outside the form (the head-start tiles).
   * An empty value clears it. Returns true when something changed.
   */
  function set(key, value) {
    const owner = FLOW.find((s) => s.key === key);
    if (!owner || locked.has(key)) return false;
    const empty = value === undefined || value === null || value === '';
    if (empty ? !(key in answers) : answers[key] === value) return false;
    clearKey(key);
    if (!empty) { answers[key] = value; shown[key] = optionLabel(key, value); }
    (owner.invalidates || []).forEach(clearKey);
    finished = false;
    return true;
  }

  /**
   * Fill in and lock what the VIN settles. Whatever it does not settle is asked
   * as usual; a different vehicle also forgets a model typed for the last one.
   */
  function setVehicle(values = {}) {
    let changed = false;
    for (const key of VEHICLE_KEYS) {
      const value = values[key];
      if (value) {
        if (answers[key] !== value || !locked.has(key)) changed = true;
        answers[key] = value; shown[key] = value; locked.add(key);
      } else if (locked.has(key)) {
        locked.delete(key); clearKey(key); changed = true;
      }
    }
    if (changed) {
      VEHICLE_KEYS.filter((key) => !locked.has(key)).forEach(clearKey);
      finished = false;
    }
    return changed;
  }

  const summary = () => questions().filter(isAnswered).map((s) => ({
    step: s,
    label: s.label,
    text: keysOf(s).map((key) => shown[key]).filter(Boolean).join(s.join || ', '),
  }));

  function progress() {
    const list = questions();
    const done = list.filter(isAnswered).length;
    // The confirm step counts as one more, so the bar is not full until the end.
    return { total: list.length, done, pct: finished ? 100 : Math.max(3, Math.round((done / (list.length + 1)) * 100)) };
  }

  return {
    answers, shown,
    get finished() { return finished; },
    finish() { finished = true; },
    reopen() { finished = false; cursor = FLOW.length; },
    isLockedKey: (key) => locked.has(key),
    active, questions, isAnswered, isLocked, step, commit, skip, jumpTo, back, resume, set, setVehicle, summary, progress,
  };
}

/* ─────────────────────────────── The partner link ───────────────────────────── */

const TRACKING_KEY = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const MAX_TRACKING_PARAMS = 20;

/**
 * The landing page's query parameters (clkid, utm_*, sub ids…) reduced to safe,
 * bounded pairs, so a partner link can carry the traffic source's click ID.
 * The VIN is left out: it is only passed on if the link template asks for {vin}.
 */
export function sanitizeTracking(entries) {
  const out = {};
  for (const [key, value] of entries || []) {
    if (Object.keys(out).length >= MAX_TRACKING_PARAMS) break;
    if (key === 'vin' || !TRACKING_KEY.test(key) || typeof value !== 'string') continue;
    const trimmed = value.trim().slice(0, 200);
    if (trimmed) out[key] = trimmed;
  }
  return out;
}

/** The traffic source's own click ID when the visitor arrived with one, else a fresh one. */
export function resolveClickId(tracking, generate) {
  return tracking?.clkid && /^[A-Za-z0-9._~-]{1,100}$/.test(tracking.clkid) ? tracking.clkid : generate();
}

/** Answers as the partner expects them: trimmed, e-mail in lower case, two-digit birth month and day. */
export function linkValues(answers) {
  const out = {};
  for (const [key, raw] of Object.entries(answers || {})) {
    const value = String(raw ?? '').trim();
    if (value) out[key] = value;
  }
  if (out.email) out.email = out.email.toLowerCase();
  for (const key of ['dobMonth', 'dobDay']) if (out[key]) out[key] = out[key].padStart(2, '0');
  return out;
}

/** Replaces {key} with the URL-encoded value; unknown keys become empty, never a literal "{zipcode}". */
export function fillUrlTemplate(template, values) {
  return String(template || '').replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g, (match, key) => encodeURIComponent(values[key] ?? ''));
}

/**
 * The configured offers with their links filled in. Tracking parameters come
 * first, the visitor's answers win on a name clash, and the click ID is last.
 */
export function resolveOffers(offers, { answers, tracking = {}, clickId = '', vin = '' } = {}) {
  const values = { ...tracking, ...(vin ? { vin } : {}), ...linkValues(answers), clkid: clickId };
  return (offers || [])
    .filter((offer) => offer && offer.enabled !== false && offer.urlTemplate)
    .map((offer) => ({
      id: offer.id, name: offer.name, logoUrl: offer.logoUrl || '', blurb: offer.blurb || '', ctaLabel: offer.ctaLabel || 'See my rates',
      url: fillUrlTemplate(offer.urlTemplate, values),
    }))
    .filter((offer) => /^https?:\/\//i.test(offer.url));
}
