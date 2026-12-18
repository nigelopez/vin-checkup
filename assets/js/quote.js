/**
 * Auto insurance quote form — the screens.
 *
 * The full comparison quiz, opened from the insurance block on the report as a
 * page-sized dialog: one question per screen, a running list of answers that
 * can each be edited, a consent step, then the matched offer with its link
 * already filled in. The rules live in quote-logic.js; the partner link and the
 * consent wording live in CONFIG.insuranceQuiz.
 *
 * Nothing the visitor types leaves the browser from here: the answers only
 * travel inside the partner link, when the visitor opens it. Analytics events
 * carry the name of the screen, never an answer.
 *
 * This module is loaded on demand, the first time the form is opened.
 */

import { CONFIG } from './config.js';
import { $, $$, esc, icon, track, barcodeSvg, prefersReducedMotion } from './ui.js';
import { enhanceSelect } from './picker.js';
import {
  FIELDS, FLOW, STATES, VEHICLE_KEYS, keysOf, optionLabel, stateName, createFlow, createValidators, isEmail, daysInMonth,
  modelsFor, vehicleAnswers, sanitizeTracking, resolveClickId, resolveOffers,
} from './quote-logic.js';

const dialog = $('#quote-dialog');
const stage = $('#quote-stage');
const bar = $('#quote-progress-bar');
const progressText = $('#quote-progress-text');
const vehicleEl = $('#quote-for');
const answersEl = $('#quote-answers');
const summaryEl = $('#quote-summary');

const DATA = {
  vehicles: new URL('../data/quiz-vehicles.json', import.meta.url),
  validation: new URL('../data/quiz-validation.json', import.meta.url),
};
/** Answers the report's head-start tiles share with the form. */
const QUICK_KEYS = ['insured', 'homeowner', 'secondVehicle'];
const TILE_ICONS = { insured: ['shield-check', 'shield-x'], homeowner: ['home', 'key'], secondVehicle: ['cars', 'car'] };
/** Screens made of a few text fields read better in a narrower column. */
const NARROW = new Set(['zip', 'email', 'tel', 'name', 'dob', 'address']);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

let ready;                 // resolves once the two data sets are in
let vehicles = { years: [], makes: [] };
let validators = createValidators();
let flow = null;
let vehicle = null;        // the decoded vehicle the quote is for
let tracking = {};
let clickId = '';
let hooks = { onAnswer() {}, onState() {} };
let lastOptions = null;

/* ─────────────────────────────────── Loading ────────────────────────────────── */

async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}`);
  return response.json();
}

function prepare() {
  ready ??= Promise.all([getJson(DATA.vehicles), getJson(DATA.validation)]).then(([vehicleData, validationData]) => {
    vehicles = vehicleData;
    validators = createValidators(validationData);
    flow = createFlow({ zipStates: validators.zipStates });
  }).catch((error) => { ready = undefined; throw error; });
  return ready;
}

function randomId() {
  if (crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '');
  return [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/* ─────────────────────────────────── Chrome ─────────────────────────────────── */

const quoteState = () => ({ started: Boolean(flow) && flow.summary().length > 0, finished: Boolean(flow?.finished) });

function vehicleName() {
  return [vehicle?.year, vehicle?.make, vehicle?.model].filter(Boolean).join(' ');
}

function paintVehicle() {
  const known = [['vehicleYear', 'year'], ['vehicleMake', 'make'], ['vehicleModel', 'model']].filter(([key]) => flow.isLockedKey(key)).map(([, word]) => word);
  const list = known.length > 1 ? `${known.slice(0, -1).join(', ')} and ${known[known.length - 1]}` : known[0];
  vehicleEl.innerHTML = `
    <span class="quote-for-label">Quote for</span>
    <strong class="quote-for-name">${esc(vehicleName() || 'Your vehicle')}</strong>
    ${vehicle?.vin ? `<span class="quote-for-vin mono" translate="no">VIN ${esc(vehicle.vin)}</span>${barcodeSvg(vehicle.vin)}` : ''}
    ${known.length ? `<p class="quote-for-note">${icon('check')}<span>${esc(list[0].toUpperCase() + list.slice(1))} filled in from your VIN, so we don’t ask.</span></p>` : ''}`;
}

function paintAnswers() {
  const rows = flow.summary();
  answersEl.hidden = rows.length === 0;
  $('#quote-answers-count').textContent = rows.length;
  summaryEl.innerHTML = rows.map((row) => `
    <li>
      <span class="quote-answer-k">${esc(row.label)}</span>
      <span class="quote-answer-v">${esc(row.text)}</span>
      ${flow.finished ? '' : `<button class="quote-answer-edit" type="button" data-edit="${esc(row.step.id)}" aria-label="Edit ${esc(row.label)}">Edit</button>`}
    </li>`).join('');
}

function paintChrome() {
  const { total, done, pct } = flow.progress();
  bar.style.width = `${pct}%`;
  dialog.classList.toggle('is-finished', flow.finished);
  progressText.textContent = flow.finished ? 'All done' : done >= total ? 'Final step' : `${pct}% complete`;
  paintVehicle();
  paintAnswers();
  hooks.onState(quoteState());
}

/* ─────────────────────────────── Screen building ────────────────────────────── */

function tiles(parent, items, onPick, { cls = '', center = false, selected } = {}) {
  const grid = document.createElement('div');
  grid.className = `q-tiles${cls ? ` ${cls}` : ''}`;
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-labelledby', 'q-title');
  grid.innerHTML = items.map((item, index) => `
    <button class="q-tile${center ? ' q-tile--center' : ''}" type="button" data-index="${index}" aria-pressed="${selected != null && selected === item.value}">
      ${item.icon ? `<span class="q-tile-icon">${icon(item.icon)}</span>` : ''}<span>${esc(item.label)}</span>
    </button>`).join('');
  let picked = false;
  grid.addEventListener('click', (event) => {
    const tile = event.target.closest('.q-tile');
    if (!tile || picked) return;
    picked = true;
    $$('.q-tile', grid).forEach((other) => other.setAttribute('aria-pressed', String(other === tile)));
    const item = items[Number(tile.dataset.index)];
    // A beat to show the choice landing before the next screen comes in.
    setTimeout(() => onPick(item.value, item.label), prefersReducedMotion() ? 0 : 140);
  });
  parent.appendChild(grid);
  return grid;
}

/** A form whose Continue button sits in the screen's nav row. `onSubmit` returns an error message, or nothing. */
function stepForm(body, nav, onSubmit, submitLabel = 'Continue') {
  const form = document.createElement('form');
  form.className = 'q-form';
  form.id = 'q-form';
  form.noValidate = true;
  const error = document.createElement('p');
  error.className = 'q-error';
  error.setAttribute('role', 'alert');
  body.appendChild(form);
  nav.insertAdjacentHTML('beforeend', `<button class="btn btn--gold btn--lg q-next" type="submit" form="q-form"><span>${esc(submitLabel)}</span>${icon('arrow')}</button>`);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    error.textContent = onSubmit() || '';
  });
  // The message goes away as soon as the visitor starts correcting the field.
  const clear = () => { error.textContent = ''; };
  form.addEventListener('input', clear);
  form.addEventListener('change', clear);
  return { form, error };
}

function field(label, control) {
  return `<div class="q-field"><label for="${control.id}">${esc(label)}</label>${control.html}</div>`;
}

function textInput(name, { type = 'text', placeholder = '', autocomplete = 'off', inputmode = '', maxlength = 120, value = '', cls = '' } = {}) {
  const id = `q-${name}`;
  return {
    id,
    html: `<input class="q-input${cls ? ` ${cls}` : ''}" id="${id}" name="${name}" type="${type}" placeholder="${esc(placeholder)}" autocomplete="${autocomplete}"${inputmode ? ` inputmode="${inputmode}"` : ''} maxlength="${maxlength}" value="${esc(value)}" aria-describedby="q-title">`,
  };
}

function selectInput(name, placeholder, items, { autocomplete = 'off', value = '' } = {}) {
  const id = `q-${name}`;
  return {
    id,
    html: `<select class="q-select" id="${id}" name="${name}" autocomplete="${autocomplete}" aria-describedby="q-title">
      <option value=""${value ? '' : ' selected'}>${esc(placeholder)}</option>
      ${items.map((item) => `<option value="${esc(item.value)}"${String(item.value) === String(value) ? ' selected' : ''}>${esc(item.label)}</option>`).join('')}
    </select>`,
  };
}

function invalid(control, message) {
  control.setAttribute('aria-invalid', 'true');
  control.addEventListener('input', () => control.removeAttribute('aria-invalid'), { once: true });
  control.focus();
  return message;
}

function skipButton(nav, step) {
  const button = document.createElement('button');
  button.className = 'q-skip link-btn';
  button.type = 'button';
  button.textContent = 'Skip this question';
  button.addEventListener('click', () => { flow.skip(step); syncQuick(step); advance(step); });
  nav.insertBefore(button, $('.q-next', nav));
}

/** Tell the report's head-start tiles when one of their answers was changed in the form. */
function syncQuick(step) {
  for (const key of keysOf(step)) if (QUICK_KEYS.includes(key)) hooks.onAnswer(key, flow.answers[key]);
}

function commit(step, values, labels) {
  flow.commit(step, values, labels);
  syncQuick(step);
  advance(step);
}

function advance(step) {
  track('quiz_step', { step: step.id });
  render();
}

const zipLabel = (zip) => {
  const states = validators.zipStates(zip).map(stateName).join(' / ');
  return states ? `${zip} · ${states}` : zip;
};

/* ─────────────────────────────────── Screens ────────────────────────────────── */

const SCREENS = {
  zip(step, body, nav) {
    const { form, error } = stepForm(body, nav, () => {
      const value = input.value.trim();
      if (!/^\d{5}$/.test(value)) return invalid(input, 'Please enter a 5-digit US ZIP code.');
      if (!validators.zipExists(value)) return invalid(input, `We don’t recognize ${value} as a US ZIP code. Please check it.`);
      commit(step, { zipcode: value }, { zipcode: zipLabel(value) });
      return '';
    });
    form.innerHTML = `
      <div class="q-zip">
        <label class="q-zip-tab" for="q-zipcode">ZIP</label>
        <input class="q-input mono" id="q-zipcode" name="zipcode" type="text" inputmode="numeric" maxlength="5" autocomplete="postal-code" placeholder="00000" aria-describedby="q-title q-zip-hint">
      </div>
      <p class="q-zip-hint" id="q-zip-hint"></p>`;
    form.appendChild(error);
    const input = $('input', form);
    const hint = $('.q-zip-hint', form);
    const paint = () => {
      const value = input.value.replace(/\D/g, '').slice(0, 5);
      if (value !== input.value) input.value = value;
      const states = value.length === 5 && validators.zipExists(value) ? validators.zipStates(value) : [];
      hint.innerHTML = states.length ? `${icon('check')}<span>${esc(states.map(stateName).join(' / '))}</span>` : '';
    };
    input.addEventListener('input', paint);
    if (flow.answers.zipcode) { input.value = flow.answers.zipcode; paint(); }
  },

  years(step, body) {
    const items = [...vehicles.years.map((year) => ({ value: String(year), label: String(year) })), { value: 'older', label: 'Older' }];
    tiles(body, items, (value, label) => commit(step, { [step.key]: value }, { [step.key]: label }), { cls: 'q-tiles--years', center: true, selected: flow.answers[step.key] });
  },

  makes(step, body) {
    body.innerHTML = `<div class="q-search">${icon('search')}<input class="q-input" type="search" placeholder="Search makes…" aria-label="Search makes" autocomplete="off"></div><div></div>`;
    const search = $('input', body);
    const holder = body.lastElementChild;
    const all = vehicles.makes.map((make) => ({ value: make.n, label: make.n }));
    const pick = (value, label) => commit(step, { [step.key]: value }, { [step.key]: label });
    const draw = (query) => {
      holder.innerHTML = '';
      const list = query ? all.filter((make) => { const name = make.label.toLowerCase(); return name.startsWith(query) || name.includes(` ${query}`); }) : all;
      tiles(holder, [...list, { value: 'Other', label: 'Other / not listed' }], pick, { center: true, selected: flow.answers[step.key] });
    };
    search.addEventListener('input', () => draw(search.value.trim().toLowerCase()));
    draw('');
  },

  models(step, body, nav) {
    const prefix = step.slot === 1 ? 'vehicle' : 'vehicle2';
    const make = flow.answers[`${prefix}Make`];
    const listed = make && make !== 'Other' ? modelsFor(vehicles, make, flow.answers[`${prefix}Year`]) : [];
    let current = flow.answers[step.key] || '';

    const freeText = () => {
      const control = textInput(step.key, { placeholder: 'e.g. Camry', maxlength: 60, value: current });
      const { form, error } = stepForm(body, nav, () => {
        const value = input.value.trim();
        if (!value) return invalid(input, 'Please enter the model.');
        commit(step, { [step.key]: value }, {});
        return '';
      });
      form.innerHTML = field('Model', control);
      form.appendChild(error);
      const input = $('input', form);
      return input;
    };

    // No list for this make, or the saved answer was typed in: show the text field.
    if (!listed.length || (current && !listed.includes(current))) { freeText(); return; }
    const holder = document.createElement('div');
    body.appendChild(holder);
    tiles(holder, [...listed.map((model) => ({ value: model, label: model })), { value: '__other', label: 'Other / not listed' }], (value, label) => {
      if (value === '__other') { holder.remove(); current = ''; freeText().focus(); return; }
      commit(step, { [step.key]: value }, { [step.key]: label });
    }, { center: true, selected: current });
  },

  yesno(step, body, nav) {
    const [yesIcon, noIcon] = TILE_ICONS[step.key] || ['check', 'x'];
    tiles(body, [
      { value: 'yes', label: step.yesLabel || 'Yes', icon: yesIcon },
      { value: 'no', label: step.noLabel || 'No', icon: noIcon },
    ], (value) => commit(step, { [step.key]: value }, {}), { cls: 'q-tiles--wide', selected: flow.answers[step.key] });
    if (!FIELDS[step.key].required) skipButton(nav, step);
  },

  choice(step, body, nav) {
    const fieldDef = FIELDS[step.key];
    tiles(body, fieldDef.options, (value, label) => commit(step, { [step.key]: value }, { [step.key]: label }), { cls: step.wide ? 'q-tiles--wide' : '', selected: flow.answers[step.key] });
    if (!fieldDef.required) skipButton(nav, step);
  },

  dob(step, body, nav) {
    // Three selects. The day list follows the chosen month and year, so an
    // impossible date can never be picked.
    const now = new Date().getFullYear();
    const years = Array.from({ length: 85 }, (unused, i) => ({ value: String(now - 16 - i), label: String(now - 16 - i) }));
    const saved = { month: flow.answers.dobMonth || '', day: flow.answers.dobDay || '', year: flow.answers.dobYear || '' };
    const { form, error } = stepForm(body, nav, () => {
      const mm = Number(month.value), dd = Number(day.value), yy = Number(year.value);
      if (!mm) return invalid(month, 'Please choose your birth month.');
      if (!dd) return invalid(day, 'Please choose the day.');
      if (!yy) return invalid(year, 'Please choose your birth year.');
      if (dd > daysInMonth(mm, yy)) return invalid(day, `That day does not exist in ${MONTHS[mm - 1]} ${yy}.`);
      commit(step, { dobMonth: String(mm), dobDay: String(dd), dobYear: String(yy) }, { dob: `${MONTHS[mm - 1]} ${dd}, ${yy}` });
      return '';
    });
    form.innerHTML = `<div class="q-row q-row--dob">
      ${field('Month', selectInput('dobMonth', 'Month', MONTHS.map((name, i) => ({ value: String(i + 1), label: name })), { autocomplete: 'bday-month', value: saved.month }))}
      ${field('Day', selectInput('dobDay', 'Day', [], { autocomplete: 'bday-day' }))}
      ${field('Year', selectInput('dobYear', 'Year', years, { autocomplete: 'bday-year', value: saved.year }))}
    </div>`;
    form.appendChild(error);
    const [month, day, year] = $$('select', form);
    const rebuildDays = (keep) => {
      const max = daysInMonth(Number(month.value), Number(year.value));
      const wanted = Number(keep ?? day.value) || 0;
      while (day.options.length > 1) day.remove(1);
      for (let d = 1; d <= max; d++) day.add(new Option(String(d), String(d)));
      day.value = wanted && wanted <= max ? String(wanted) : '';
    };
    month.addEventListener('change', () => rebuildDays());
    year.addEventListener('change', () => rebuildDays());
    for (const control of [month, day, year]) control.addEventListener('change', () => control.removeAttribute('aria-invalid'));
    rebuildDays(saved.day);
    for (const control of [month, day, year]) enhanceSelect(control);
  },

  name(step, body, nav) {
    const { form, error } = stepForm(body, nav, () => {
      if (!first.value.trim()) return invalid(first, 'Please enter your first name.');
      if (!last.value.trim()) return invalid(last, 'Please enter your last name.');
      const values = { firstname: first.value.trim(), lastname: last.value.trim() };
      commit(step, values, values);
      return '';
    });
    form.innerHTML = `<div class="q-row">
      ${field('First name', textInput('firstname', { placeholder: 'First name', autocomplete: 'given-name', maxlength: 60, value: flow.answers.firstname }))}
      ${field('Last name', textInput('lastname', { placeholder: 'Last name', autocomplete: 'family-name', maxlength: 60, value: flow.answers.lastname }))}
    </div>`;
    form.appendChild(error);
    const [first, last] = $$('input', form);
  },

  address(step, body, nav) {
    // The state follows the ZIP code; choosing a different one is an error, not a silent override.
    const zipStateList = flow.answers.zipcode ? validators.zipStates(flow.answers.zipcode) : [];
    const preset = flow.answers.state || (zipStateList.length === 1 ? zipStateList[0] : '');
    const { form, error } = stepForm(body, nav, () => {
      if (!state.value) return invalid(state, 'Please choose your state.');
      if (zipStateList.length && !zipStateList.includes(state.value)) {
        return invalid(state, `ZIP code ${flow.answers.zipcode} is in ${zipStateList.map(stateName).join(' / ')}, but you chose ${stateName(state.value)}. Please correct one of them.`);
      }
      const values = {}, labels = {};
      if (street.value.trim()) { values.address = street.value.trim(); labels.address = values.address; }
      if (city.value.trim()) { values.city = city.value.trim(); labels.city = values.city; }
      values.state = state.value; labels.state = optionLabel('state', state.value);
      commit(step, values, labels);
      return '';
    });
    form.innerHTML = `
      ${field('Street address (optional)', textInput('address', { placeholder: 'Street address', autocomplete: 'street-address', value: flow.answers.address }))}
      <div class="q-row">
        ${field('City', textInput('city', { placeholder: 'City', autocomplete: 'address-level2', maxlength: 80, value: flow.answers.city }))}
        ${field('State', selectInput('state', 'Select state', STATES, { autocomplete: 'address-level1', value: preset }))}
      </div>`;
    form.appendChild(error);
    const [street, city] = $$('input', form);
    const state = $('select', form);
    state.addEventListener('change', () => state.removeAttribute('aria-invalid'));
    enhanceSelect(state, { showValue: true });
  },

  email(step, body, nav) {
    const { form, error } = stepForm(body, nav, () => {
      const value = input.value.trim();
      if (!isEmail(value)) return invalid(input, 'That email address does not look right.');
      commit(step, { email: value }, {});
      return '';
    });
    form.innerHTML = field('Email address', textInput('email', { type: 'email', placeholder: 'you@example.com', autocomplete: 'email', inputmode: 'email', value: flow.answers.email }));
    form.appendChild(error);
    const input = $('input', form);
  },

  tel(step, body, nav) {
    const { form, error } = stepForm(body, nav, () => {
      const check = validators.checkPhone(input.value);
      if (!check.ok) return invalid(input, check.message);
      commit(step, { phone: check.formatted }, {});
      return '';
    });
    form.innerHTML = field('Phone number', textInput('phone', { type: 'tel', placeholder: '(555) 555-5555', autocomplete: 'tel', inputmode: 'tel', maxlength: 20 }));
    form.appendChild(error);
    const input = $('input', form);
    // Reads as (305) 555-0199 while it is typed.
    const format = () => {
      let digits = input.value.replace(/\D/g, '');
      if (digits.length === 11 && digits[0] === '1') digits = digits.slice(1);
      digits = digits.slice(0, 10);
      input.value = digits.length > 6 ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : digits.length > 3 ? `(${digits.slice(0, 3)}) ${digits.slice(3)}` : digits;
    };
    input.addEventListener('input', format);
    if (flow.answers.phone) { input.value = flow.answers.phone; format(); }
    if (!FIELDS.phone.required) skipButton(nav, step);
  },
};

/** What a partly decoded VIN gave us, said on the vehicle screens that are still asked. */
function vehicleHint(step) {
  if (!VEHICLE_KEYS.includes(step.key)) return '';
  const known = [flow.isLockedKey('vehicleYear') && flow.answers.vehicleYear, flow.isLockedKey('vehicleMake') && flow.answers.vehicleMake].filter(Boolean);
  return known.length ? `Your VIN gave us ${known.join(' ')}, but not the ${step.label.replace('Vehicle ', '')}.` : '';
}

function renderStep(step) {
  const list = flow.questions();
  const n = list.indexOf(step) + 1;
  const hint = step.hint || vehicleHint(step);
  stage.innerHTML = `
    <div class="q-step${NARROW.has(step.ui) ? ' q-step--narrow' : ''}" data-step="${esc(step.id)}">
      <div class="q-meta"><span class="eyebrow"><b>${String(n).padStart(2, '0')}</b>${esc(step.kicker)}</span><span class="q-count">Question ${n} of ${list.length}</span></div>
      <h2 class="q-title" id="q-title" tabindex="-1">${esc(step.title)}</h2>
      ${hint ? `<p class="q-hint">${esc(hint)}</p>` : ''}
      <div class="q-body"></div>
      <div class="q-nav">${n > 1 ? `<button class="q-back link-btn" type="button" data-back>${icon('arrow')}Back</button>` : ''}</div>
    </div>`;
  SCREENS[step.ui](step, $('.q-body', stage), $('.q-nav', stage));
}

function consentText() {
  return String(CONFIG.insuranceQuiz.consentText || '').replaceAll('{brand}', CONFIG.brand);
}

function renderConsent() {
  const consent = consentText();
  const zip = flow.answers.zipcode;
  stage.innerHTML = `
    <div class="q-step" data-step="confirm">
      <div class="q-meta"><span class="eyebrow"><b>${icon('check')}</b>Final step</span><span class="q-count">Review &amp; confirm</span></div>
      <h2 class="q-title" id="q-title" tabindex="-1">Ready to see your matches?</h2>
      <p class="q-hint">We’ll match you with insurers quoting drivers in ${esc(zip || 'your area')} and fill in your details on their quote form. Your answers are listed on this page — choose Edit on any of them to change it.</p>
      <form class="q-form" id="q-form" novalidate>
        ${consent ? `<p class="q-consent">${esc(consent)}</p>` : ''}
      </form>
      <div class="q-nav">
        <button class="q-back link-btn" type="button" data-back>${icon('arrow')}Back</button>
        <button class="btn btn--gold btn--lg q-next" type="submit" form="q-form"><span>${consent ? 'I agree — show my matches' : 'Show my matches'}</span>${icon('arrow')}</button>
      </div>
    </div>`;
  $('#q-form', stage).addEventListener('submit', (event) => {
    event.preventDefault();
    flow.finish();
    track('quiz_complete', { questions: flow.questions().length });
    render();
  });
}

function monogram(name) {
  return String(name || '').split(/\s+/).filter((word) => /^[A-Za-z0-9]/.test(word)).map((word) => word[0]).join('').slice(0, 3).toUpperCase();
}

function renderResults() {
  const offers = resolveOffers(CONFIG.insuranceQuiz.offers, { answers: flow.answers, tracking, clickId, vin: vehicle?.vin });
  const zip = flow.answers.zipcode;
  const many = offers.length > 1;
  const head = offers.length
    ? `<h2 class="q-title" id="q-title" tabindex="-1">${many ? 'Your matches are ready' : 'Your match is ready'}</h2>
       <p class="q-hint">${many ? 'These partners quote' : 'This partner quotes'} drivers in ${esc(zip || 'your area')}. Your details are already filled in on ${many ? 'each' : 'the'} quote form, which opens in a new tab.</p>`
    : `<h2 class="q-title" id="q-title" tabindex="-1">Thanks — that’s everything</h2>
       <p class="q-hint">No insurance partner is connected to this form yet, so there is no quote to open.</p>`;
  stage.innerHTML = `
    <div class="q-step" data-step="results">
      <div class="q-meta"><span class="eyebrow"><b>${icon('check')}</b>All done</span><span class="q-count">${offers.length} ${many || !offers.length ? 'matches' : 'match'}</span></div>
      ${head}
      <div class="q-offers">
        ${offers.map((offer, index) => `
        <article class="q-offer${index === 0 ? ' is-top' : ''}">
          <span class="badge badge--warn q-offer-flag">${icon('star')}${index === 0 && many ? 'Top match' : 'Your match'}</span>
          <div class="q-offer-logo">${offer.logoUrl ? `<img src="${esc(offer.logoUrl)}" alt="">` : `<span>${esc(monogram(offer.name))}</span>`}</div>
          <div class="q-offer-copy"><h3>${esc(offer.name || 'Offer')}</h3>${offer.blurb ? `<p>${esc(offer.blurb)}</p>` : ''}</div>
          <a class="btn btn--gold btn--lg q-offer-cta" href="${esc(offer.url)}" target="_blank" rel="noopener nofollow sponsored" data-offer="${esc(offer.id)}"><span>${esc(offer.ctaLabel)}</span>${icon('external')}</a>
        </article>`).join('')}
      </div>
      <p class="q-disclosure">${esc(CONFIG.brand)} is compensated by partners when you request a quote. This is not an insurance quote or a guarantee of coverage.</p>
      <div class="q-nav">
        <button class="q-back link-btn" type="button" data-close-dialog>${icon('arrow')}Back to the VIN report</button>
        <button class="q-skip link-btn" type="button" data-reopen>Change my answers</button>
      </div>
    </div>`;
}

function renderMessage(title, text, retry = false) {
  stage.innerHTML = `
    <div class="q-step q-step--narrow">
      <div class="q-meta"><span class="eyebrow">Insurance quote</span></div>
      <h2 class="q-title" id="q-title" tabindex="-1">${esc(title)}</h2>
      ${text ? `<p class="q-hint">${esc(text)}</p>` : ''}
      ${retry ? `<div class="q-nav"><button class="btn btn--gold btn--lg q-next" type="button" data-retry-quote><span>Try again</span>${icon('arrow')}</button></div>` : ''}
    </div>`;
}

/** Draw whatever comes next, then put focus where the visitor continues. */
function render() {
  paintChrome();
  if (flow.finished) renderResults();
  else {
    const step = flow.step();
    if (step) renderStep(step); else renderConsent();
  }
  dialog.scrollTo({ top: 0 });
  // On a keyboard the first field takes focus so typing can start at once; the
  // field points at the question as its description. Otherwise the question does.
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const control = coarse ? null : $('.q-body input, .q-body select', stage);
  (control || $('#q-title', stage))?.focus({ preventScroll: true });
}

/* ───────────────────────────── Opening and closing ──────────────────────────── */

stage.addEventListener('click', (event) => {
  if (event.target.closest('[data-back]')) { flow.back(); render(); return; }
  if (event.target.closest('[data-reopen]')) { flow.reopen(); render(); return; }
  if (event.target.closest('[data-retry-quote]')) { openQuote(lastOptions); return; }
  const offer = event.target.closest('[data-offer]');
  if (offer) track('quiz_offer_click', { offer: offer.dataset.offer });
});

summaryEl.addEventListener('click', (event) => {
  const edit = event.target.closest('[data-edit]');
  const step = edit && FLOW.find((s) => s.id === edit.dataset.edit);
  if (step && flow.jumpTo(step)) render();
});

// The browser's Back button closes the form instead of leaving the report.
dialog.addEventListener('close', () => {
  if (history.state?.quote) history.back();
  if (flow) hooks.onState(quoteState());
});
window.addEventListener('popstate', () => {
  if (history.state?.quote) { if (!dialog.open && lastOptions) openQuote(lastOptions); }
  else if (dialog.open) dialog.close();
});

function applyOptions({ vehicle: nextVehicle, answers = {} }) {
  vehicle = nextVehicle || null;
  flow.setVehicle(vehicleAnswers(vehicle, vehicles));
  for (const key of QUICK_KEYS) flow.set(key, answers[key]);
}

/**
 * Open the form for a decoded vehicle.
 * @param {{vehicle: object, answers?: Record<string, string>, landingSearch?: string,
 *          onAnswer?: (key: string, value?: string) => void,
 *          onState?: (state: {started: boolean, finished: boolean}) => void}} options
 */
export async function openQuote(options) {
  lastOptions = options;
  hooks = { onAnswer: options.onAnswer || (() => {}), onState: options.onState || (() => {}) };
  if (!dialog.open) dialog.showModal();
  if (!history.state?.quote) history.pushState({ ...(history.state || {}), quote: true }, '');
  if (!flow) renderMessage('Getting the form ready…');
  try {
    await prepare();
  } catch {
    renderMessage('The form didn’t load', 'Check your connection and try again.', true);
    return;
  }
  if (!clickId) {
    tracking = sanitizeTracking(new URLSearchParams(options.landingSearch || ''));
    clickId = resolveClickId(tracking, randomId);
  }
  applyOptions(options);
  if (!flow.finished) flow.resume();
  render();
}

/** Keep the form in step when another VIN is decoded while it is closed. */
export function setQuoteVehicle(nextVehicle) {
  if (!flow || !lastOptions) return;
  lastOptions = { ...lastOptions, vehicle: nextVehicle };
  vehicle = nextVehicle || null;
  flow.setVehicle(vehicleAnswers(vehicle, vehicles));
  hooks.onState(quoteState());
}
