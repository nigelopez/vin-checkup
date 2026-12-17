/**
 * NHTSA data layer. Every request goes straight from the visitor's browser to
 * the two public NHTSA services (both send CORS headers and need no key):
 *
 *   vpic.nhtsa.dot.gov  — vPIC: decodes a VIN into 150 specification fields
 *   api.nhtsa.gov       — recalls, consumer complaints and crash-test ratings,
 *                         all looked up by model year + make + model
 *
 * Nothing here touches the DOM. Functions resolve to plain objects and never
 * reject for "no data" — only for an aborted lookup.
 */

const VPIC = 'https://vpic.nhtsa.dot.gov/api/vehicles';
const NHTSA = 'https://api.nhtsa.gov';

const EMPTY_VALUES = new Set(['', 'not applicable', 'n/a', 'null', 'none']);

export class ApiError extends Error {
  constructor(message, { status = 0, url = '' } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.url = url;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * GET JSON with a timeout and one retry on network failures or 5xx/429.
 * The recalls and complaints endpoints answer "no match" with HTTP 400, so a
 * status listed in `emptyOn` resolves to null instead of throwing.
 */
export async function getJson(url, { signal, timeoutMs = 25000, retries = 1, emptyOn = [] } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
      if (emptyOn.includes(response.status)) return null;
      if (!response.ok) {
        const error = new ApiError(`NHTSA responded with ${response.status}`, { status: response.status, url });
        if (response.status >= 500 || response.status === 429) { lastError = error; }
        else throw error;
      } else {
        return await response.json();
      }
    } catch (error) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      if (error instanceof ApiError && error.status && error.status < 500 && error.status !== 429) throw error;
      lastError = error instanceof ApiError ? error : new ApiError(error?.name === 'AbortError' ? 'NHTSA took too long to respond' : 'Could not reach NHTSA', { url });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
    if (attempt < retries) await sleep(700 * (attempt + 1));
  }
  throw lastError;
}

/* ────────────────────────────── VIN decode (vPIC) ───────────────────────────── */

/** What each vPIC error code means for the person reading the report. */
const DECODE_NOTES = {
  1: 'NHTSA could not confirm the check digit for this VIN.',
  2: 'NHTSA corrected one character while decoding this VIN.',
  3: 'NHTSA corrected one character while decoding this VIN.',
  4: 'NHTSA found an error in one position of this VIN.',
  5: 'Some characters of this VIN don’t match what the manufacturer filed with NHTSA, so parts of the decode may be incomplete.',
  6: 'This VIN is incomplete.',
  7: 'The manufacturer code in this VIN isn’t registered with NHTSA for vehicles sold in the United States.',
  8: 'NHTSA has no detailed specification data for this VIN yet.',
  9: 'This VIN pattern is listed by NHTSA as a glider or kit vehicle.',
  10: 'This VIN belongs to an off-road vehicle, which is outside the standard VIN rules.',
  11: 'The model-year character in this VIN isn’t valid, so the decoded data may be inaccurate.',
  12: 'The model year could not be confirmed for this VIN.',
  14: 'The manufacturer did not file details for every character of this VIN, so some specifications are missing.',
  400: 'This VIN contains characters NHTSA does not expect in those positions.',
};

function cleanValue(value) {
  if (value === null || value === undefined) return '';
  const text = String(value).trim().replace(/\s+/g, ' ');
  return EMPTY_VALUES.has(text.toLowerCase()) ? '' : text;
}

/** Brand names NHTSA sends in capitals that shouldn't simply be title-cased. */
const MAKE_NAMES = {
  BMW: 'BMW', GMC: 'GMC', MINI: 'MINI', RAM: 'Ram', FIAT: 'FIAT', KIA: 'Kia', INFINITI: 'INFINITI',
  'MERCEDES-BENZ': 'Mercedes-Benz', 'LAND ROVER': 'Land Rover', 'ALFA ROMEO': 'Alfa Romeo',
  'ROLLS-ROYCE': 'Rolls-Royce', 'ASTON MARTIN': 'Aston Martin', MCLAREN: 'McLaren', 'HARLEY-DAVIDSON': 'Harley-Davidson',
  VOLKSWAGEN: 'Volkswagen', BYD: 'BYD', MG: 'MG', KTM: 'KTM', 'CAN-AM': 'Can-Am', 'AM GENERAL': 'AM General',
  'MERCEDES-MAYBACH': 'Mercedes-Maybach', DELOREAN: 'DeLorean', VINFAST: 'VinFast',
};

export function titleCase(text) {
  return String(text || '').toLowerCase().replace(/(^|[\s\-/(.,])([a-z])/g, (m, lead, ch) => lead + ch.toUpperCase());
}

export function formatMake(raw) {
  const key = String(raw || '').trim().toUpperCase();
  if (!key) return '';
  return MAKE_NAMES[key] || titleCase(key);
}

const CORPORATE_SUFFIX = /[\s,.]+(INC|INCORPORATED|LLC|LTD|LIMITED|CORP|CORPORATION|CO|COMPANY|MOTOR|GMBH|AG|USA)\.?$/;

/** "HARLEY-DAVIDSON MOTOR COMPANY, INC." → "Harley-Davidson": a readable stand-in when vPIC returns no Make. */
export function makerShortName(manufacturer) {
  let name = String(manufacturer || '').trim().toUpperCase();
  while (CORPORATE_SUFFIX.test(name)) name = name.replace(CORPORATE_SUFFIX, '');
  return formatMake(name.replace(/[\s,.]+$/, ''));
}

/** A plain word for the kind of vehicle, used in the title when vPIC returns no Model. */
const TYPE_WORDS = { MOTORCYCLE: 'motorcycle', TRAILER: 'trailer', BUS: 'bus', TRUCK: 'truck', 'INCOMPLETE VEHICLE': 'chassis', 'LOW SPEED VEHICLE (LSV)': 'low-speed vehicle', 'OFF ROAD VEHICLE': 'off-road vehicle' };

const US_STATE_FIX = /\b(Usa|Uk)\b/g;

/** "MARYSVILLE" + "OHIO" + "UNITED STATES (USA)" → "Marysville, Ohio, United States". */
export function formatPlant(fields) {
  const country = cleanValue(fields.PlantCountry).replace(/\s*\(.*?\)\s*/g, '').trim();
  const parts = [cleanValue(fields.PlantCity), cleanValue(fields.PlantState), country].filter(Boolean).map(titleCase);
  return parts.join(', ').replace(US_STATE_FIX, (m) => m.toUpperCase());
}

/**
 * Decode a VIN with vPIC.
 * @returns {Promise<{vin, status: 'ok'|'limited'|'unknown', year, make, makeRaw, model, series, trim,
 *   title, fields: Record<string,string>, raw: object, notes: string[], codes: number[], clean: boolean}>}
 */
export async function decodeVin(vin, { signal } = {}) {
  const url = `${VPIC}/decodevinvalues/${encodeURIComponent(vin)}?format=json`;
  const json = await getJson(url, { signal });
  const raw = json?.Results?.[0];
  if (!raw) throw new ApiError('NHTSA returned an empty decode', { url });

  const fields = {};
  for (const [key, value] of Object.entries(raw)) {
    const cleaned = cleanValue(value);
    if (cleaned) fields[key] = cleaned;
  }

  const codes = String(raw.ErrorCode || '').split(',').map((c) => parseInt(c, 10)).filter((c) => !Number.isNaN(c));
  const notes = [...new Set(codes.filter((c) => c !== 0).map((c) => DECODE_NOTES[c]).filter(Boolean))];

  const year = parseInt(fields.ModelYear, 10) || null;
  const makeRaw = fields.Make || '';
  // No Make on file (some motorcycles, trailers, small builders): show the manufacturer instead.
  const make = formatMake(makeRaw) || makerShortName(fields.Manufacturer);
  const model = fields.Model || '';
  const series = fields.Series || '';
  const trim = fields.Trim || '';

  let status = 'ok';
  if (!makeRaw && !fields.Manufacturer) status = 'unknown';
  else if (!makeRaw || !year || !model) status = 'limited';

  const kind = model ? '' : TYPE_WORDS[String(fields.VehicleType || '').toUpperCase()] || '';
  const title = [year, make, model || kind].filter(Boolean).join(' ') || 'Unrecognized vehicle';

  return {
    vin, status, year, make, makeRaw, model, series, trim, title, fields, raw, notes, codes,
    clean: codes.length > 0 && codes.every((c) => c === 0),
    source: url,
  };
}

/* ───────────────────────── Matching vPIC models to NHTSA's ──────────────────────
 * The recall, complaint and ratings databases name models their own way:
 * vPIC says "Silverado" (series "1500"), they say "SILVERADO 1500"; vPIC says
 * "F-150", complaints are filed under "F-150 SUPER CREW". A wrong name returns
 * nothing, so we fetch the list of names each database knows for the year and
 * make, and rank them against everything vPIC told us about the vehicle.
 */

const normalize = (text) => String(text || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const compact = (text) => normalize(text).replace(/ /g, '');

/** Words that describe this vehicle beyond its model name, for telling variants apart. */
export function contextTokens(vehicle) {
  const f = vehicle.fields || {};
  const tokens = new Set(normalize([vehicle.series, f.Series2, vehicle.trim, f.Trim2].join(' ')).split(' ').filter(Boolean));
  // Body style: only the words NHTSA uses in model names ("Sport Utility" must not match "… SPORT").
  const body = normalize(f.BodyClass);
  if (/CONVERTIBLE|CABRIOLET|ROADSTER/.test(body)) ['CONVERTIBLE', 'CABRIOLET', 'ROADSTER'].forEach((t) => tokens.add(t));
  if (/COUPE/.test(body)) tokens.add('COUPE');
  if (/WAGON/.test(body)) tokens.add('WAGON');
  if (/HATCHBACK/.test(body)) ['HATCHBACK', 'HB'].forEach((t) => tokens.add(t));
  if (/SEDAN/.test(body)) tokens.add('SEDAN');
  if (/CARGO VAN/.test(body)) ['CARGO', 'VAN'].forEach((t) => tokens.add(t));
  else if (/VAN/.test(body)) ['VAN', 'PASSENGER'].forEach((t) => tokens.add(t));
  const cab = normalize(f.BodyCabType);
  if (/CREW/.test(cab)) ['CREW', 'SUPER', 'SUPERCREW', 'CC', 'DOUBLE'].forEach((t) => tokens.add(t));
  else if (/EXTENDED|SUPER CAB|KING|ACCESS|QUAD/.test(cab)) ['EXTENDED', 'SUPERCAB', 'EC', 'EXT'].forEach((t) => tokens.add(t));
  else if (/REGULAR|STANDARD/.test(cab)) ['REGULAR', 'RC', 'STANDARD'].forEach((t) => tokens.add(t));
  const drive = normalize(f.DriveType);
  if (/4WD|AWD|4X4|ALL WHEEL/.test(drive)) ['AWD', '4WD', '4X4', 'XDRIVE', '4MATIC', 'QUATTRO'].forEach((t) => tokens.add(t));
  if (/4X2|2WD|RWD|REAR/.test(drive)) ['RWD', '2WD', '4X2'].forEach((t) => tokens.add(t));
  if (/FWD|FRONT/.test(drive)) ['FWD', '2WD'].forEach((t) => tokens.add(t));
  const ev = normalize(f.ElectrificationLevel);
  if (/BEV/.test(ev)) ['EV', 'BEV', 'ELECTRIC'].forEach((t) => tokens.add(t));
  if (/PHEV|PLUG/.test(ev)) ['PHEV', 'PLUG', 'IN', 'ENERGI', 'PRIME', 'HYBRID'].forEach((t) => tokens.add(t));
  else if (/HEV|HYBRID/.test(ev)) ['HYBRID', 'HEV'].forEach((t) => tokens.add(t));
  const doors = parseInt(f.Doors, 10);
  if (doors) [`${doors}`, 'DR', 'DOOR'].forEach((t) => tokens.add(t));
  const seats = parseInt(f.Seats, 10);
  if (seats) [`${seats}`, 'SEAT'].forEach((t) => tokens.add(t));
  return tokens;
}

/**
 * Rank a database's model names against a decoded vehicle.
 * @returns {Array<{name: string, score: number}>} best first, non-matches removed
 */
export function rankModelNames(names, vehicle) {
  const model = normalize(vehicle.model);
  if (!model) return [];
  const modelCompact = compact(vehicle.model);
  const series = normalize(vehicle.series);
  const withSeries = series ? [compact(`${model} ${series}`), compact(`${series} ${model}`)] : [];
  const context = contextTokens(vehicle);
  const ranked = [];

  for (const name of [...new Set(names.filter(Boolean))]) {
    // "RANGE ROVER SPORT (5 SEAT)": the words outside the brackets name the model,
    // the ones inside only describe a variant of it.
    const n = normalize(name.replace(/\(.*?\)/g, ' '));
    const c = n.replace(/ /g, '');
    const qualifiers = normalize((name.match(/\((.*?)\)/g) || []).join(' ')).split(' ').filter(Boolean);
    let score = 0;
    if (withSeries.includes(c)) score = 104;
    else if (c === modelCompact) score = 100;
    else if (n.startsWith(`${model} `)) {
      const rest = n.slice(model.length + 1).split(' ').filter(Boolean);
      const supported = rest.filter((t) => context.has(t)).length;
      const unsupported = rest.length - supported;
      // Every extra word backed by the VIN ("1500", "HYBRID", "SUPER CREW") beats the bare model name.
      score = unsupported === 0 ? 101 + Math.min(supported, 3) : 60 + supported * 8 - unsupported * 3;
    } else if (series && c === compact(series)) score = 72;
    else if (model.startsWith(`${n} `)) score = 50;
    else {
      const nameTokens = n.split(' ');
      if (model.split(' ').every((t) => nameTokens.includes(t))) score = 40;
    }
    if (score > 0) {
      const backed = qualifiers.filter((t) => context.has(t)).length;
      const contradicted = qualifiers.some((t) => /^\d+$/.test(t) && !context.has(t));
      ranked.push({ name, score: score + (contradicted ? -0.5 : backed * 0.1) });
    }
  }
  return ranked.sort((a, b) => b.score - a.score || a.name.length - b.name.length);
}

/** The names worth querying: the single best match, or the few that tie for it. */
export function pickModelNames(names, vehicle, max = 2) {
  const ranked = rankModelNames(names, vehicle);
  if (!ranked.length) return [];
  const top = ranked[0].score;
  return ranked.filter((r) => r.score === top).slice(0, max).map((r) => r.name);
}

/** Model names taken from vPIC's own wording: "Silverado 1500" (model + series), then "Silverado". */
export function directModelGuesses(vehicle) {
  const guesses = [];
  const series = String(vehicle.series || '').trim();
  if (series && series.length <= 10 && !/[\/,]/.test(series)) guesses.push(`${vehicle.model} ${series}`);
  guesses.push(vehicle.model);
  return [...new Set(guesses.filter(Boolean))];
}

/**
 * Some brands file recalls under the badge on the trunk rather than the model
 * line: a Mercedes "C-Class" with trim "C300d-4M" is recalled as "C300" / "C 300".
 */
export function trimModelGuesses(vehicle) {
  const m = /^([A-Z]{1,4})[\s-]?(\d{2,3})(?!\d)/.exec(String(vehicle.trim || '').toUpperCase().trim());
  return m ? [`${m[1]}${m[2]}`, `${m[1]} ${m[2]}`] : [];
}

const query = (params) => Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');

const modelListCache = new Map();

/**
 * The model names NHTSA's complaint database uses for a year and make. (The
 * endpoint takes an issueType but answers the same list for recalls.)
 */
function listComplaintModels(vehicle, signal) {
  const key = `${vehicle.year}|${vehicle.makeRaw}`;
  if (modelListCache.has(key)) return modelListCache.get(key);
  const fetchList = async (make) => {
    const json = await getJson(`${NHTSA}/products/vehicle/models?${query({ modelYear: vehicle.year, make, issueType: 'c', max: 500 })}`, { signal, emptyOn: [400, 404] });
    return (json?.results || []).map((r) => r.model).filter(Boolean);
  };
  const promise = (async () => {
    let make = vehicle.makeRaw;
    let models = await fetchList(make);
    if (!models.length) {
      // Same brand, different spelling ("MERCEDES-BENZ" vs "MERCEDES BENZ")?
      const json = await getJson(`${NHTSA}/products/vehicle/makes?${query({ modelYear: vehicle.year, issueType: 'c', max: 1000 })}`, { signal, emptyOn: [400, 404] });
      const wanted = compact(make);
      const alias = (json?.results || []).map((r) => r.make).find((m) => m && m !== make && compact(m) === wanted);
      if (alias) { make = alias; models = await fetchList(alias); }
    }
    return { make, models };
  })();
  modelListCache.set(key, promise);
  promise.catch(() => modelListCache.delete(key));
  return promise;
}

/**
 * Run a by-vehicle query (recalls or complaints), trying groups of model names
 * in order until one returns rows. Names inside a group are alternatives for
 * the same vehicle, so their rows are merged.
 * @param {(listed: string[]) => string[][]} planGroups builds the groups from the listed names
 */
async function queryByVehicle(vehicle, { path, idOf, planGroups, signal }) {
  let make = vehicle.makeRaw;
  let listed = [];
  try {
    const list = await listComplaintModels(vehicle, signal);
    make = list.make;
    listed = pickModelNames(list.models, vehicle);
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
  }

  const tried = new Set();
  let attempts = 0; let failures = 0;
  for (const group of planGroups(listed)) {
    const rows = new Map();
    const matched = [];
    for (const name of group) {
      const key = String(name || '').trim().toUpperCase();
      if (!key || tried.has(key)) continue;
      tried.add(key);
      attempts += 1;
      const url = `${NHTSA}/${path}?${query({ make, model: name, modelYear: vehicle.year })}`;
      try {
        const json = await getJson(url, { signal, emptyOn: [400, 404] });
        const results = json?.results || json?.Results || [];
        if (results.length) matched.push(name);
        for (const row of results) rows.set(idOf(row) ?? `row-${rows.size}`, row);
      } catch (error) {
        if (error?.name === 'AbortError') throw error;
        failures += 1;
      }
    }
    if (rows.size) return { rows: [...rows.values()], matched };
  }
  if (attempts > 0 && failures === attempts) throw new ApiError('NHTSA lookup failed');
  return { rows: [], matched: [] };
}

/** Both date styles NHTSA uses, to an ISO yyyy-mm-dd string ('' if unreadable). */
export function parseNhtsaDate(text, dayFirst) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(text || '').trim());
  if (!m) {
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(text || ''));
    return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : '';
  }
  let a = parseInt(m[1], 10);
  let b = parseInt(m[2], 10);
  let day; let month;
  if (a > 12 && b <= 12) { day = a; month = b; }
  else if (b > 12 && a <= 12) { day = b; month = a; }
  else if (dayFirst) { day = a; month = b; }
  else { day = b; month = a; }
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';
  return `${m[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/* ─────────────────────────────────── Recalls ────────────────────────────────── */

/** "FUEL SYSTEM, GASOLINE:DELIVERY:FUEL PUMP" → ["FUEL SYSTEM, GASOLINE", "DELIVERY", "FUEL PUMP"]. */
function splitComponent(text) {
  return String(text || '').split(':').map((part) => part.trim()).filter(Boolean);
}

function normalizeRecall(row) {
  return {
    campaign: row.NHTSACampaignNumber || '',
    date: parseNhtsaDate(row.ReportReceivedDate, true), // recalls: DD/MM/YYYY
    component: splitComponent(row.Component),
    summary: cleanValue(row.Summary),
    consequence: cleanValue(row.Consequence),
    remedy: cleanValue(row.Remedy),
    notes: cleanValue(row.Notes),
    manufacturer: cleanValue(row.Manufacturer),
    doNotDrive: row.parkIt === true,
    parkOutside: row.parkOutSide === true,
    overTheAir: row.overTheAirUpdate === true,
  };
}

/**
 * Safety recalls NHTSA has on file for this model year, make and model.
 * These are campaigns for the model line — NHTSA's public API cannot say
 * whether the repair was completed on one particular VIN.
 * @returns {Promise<{status: 'ok'|'none'|'unavailable', items: object[], matched: string[]}>}
 */
export async function fetchRecalls(vehicle, { signal } = {}) {
  if (!vehicle.year || !vehicle.makeRaw || !vehicle.model) return { status: 'unavailable', reason: 'vehicle', items: [], matched: [] };
  try {
    // The recall database follows the manufacturer's own model names, so vPIC's wording goes first.
    const { rows, matched } = await queryByVehicle(vehicle, {
      path: 'recalls/recallsByVehicle', idOf: (row) => row.NHTSACampaignNumber, signal,
      planGroups: (listed) => [...directModelGuesses(vehicle).map((name) => [name]), listed, trimModelGuesses(vehicle)],
    });
    const items = rows.map(normalizeRecall).sort((a, b) =>
      Number(b.doNotDrive) - Number(a.doNotDrive) || Number(b.parkOutside) - Number(a.parkOutside) || b.date.localeCompare(a.date));
    return { status: items.length ? 'ok' : 'none', items, matched };
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    return { status: 'unavailable', reason: 'network', items: [], matched: [] };
  }
}

/* ────────────────────────────────── Complaints ──────────────────────────────── */

function normalizeComplaint(row) {
  return {
    id: row.odiNumber,
    filed: parseNhtsaDate(row.dateComplaintFiled, false), // complaints: MM/DD/YYYY
    incident: parseNhtsaDate(row.dateOfIncident, false),
    // Areas are joined with a bare comma; a comma followed by a space is part of a name ("FUEL SYSTEM, GASOLINE").
    components: String(row.components || '').split(/,(?!\s)/).map((c) => c.trim()).filter(Boolean),
    summary: cleanValue(row.summary),
    crash: row.crash === true,
    fire: row.fire === true,
    injuries: Number(row.numberOfInjuries) || 0,
    deaths: Number(row.numberOfDeaths) || 0,
  };
}

/** Totals for the complaint summary and the by-component breakdown. */
export function summarizeComplaints(items) {
  const byComponent = new Map();
  let crashes = 0; let fires = 0; let injuries = 0; let deaths = 0;
  for (const item of items) {
    if (item.crash) crashes += 1;
    if (item.fire) fires += 1;
    injuries += item.injuries;
    deaths += item.deaths;
    for (const component of new Set(item.components.length ? item.components : ['UNKNOWN OR OTHER'])) {
      byComponent.set(component, (byComponent.get(component) || 0) + 1);
    }
  }
  const components = [...byComponent.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return { total: items.length, crashes, fires, injuries, deaths, components };
}

/**
 * Complaints owners have filed with NHTSA for this model year, make and model.
 * @returns {Promise<{status: 'ok'|'none'|'unavailable', items: object[], stats: object, matched: string[]}>}
 */
export async function fetchComplaints(vehicle, { signal } = {}) {
  const empty = { items: [], stats: summarizeComplaints([]), matched: [] };
  if (!vehicle.year || !vehicle.makeRaw || !vehicle.model) return { status: 'unavailable', reason: 'vehicle', ...empty };
  try {
    const { rows, matched } = await queryByVehicle(vehicle, {
      path: 'complaints/complaintsByVehicle', idOf: (row) => row.odiNumber, signal,
      planGroups: (listed) => [listed, ...directModelGuesses(vehicle).map((name) => [name])],
    });
    const items = rows.map(normalizeComplaint).sort((a, b) => b.filed.localeCompare(a.filed) || (b.id || 0) - (a.id || 0));
    return { status: items.length ? 'ok' : 'none', items, stats: summarizeComplaints(items), matched };
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    return { status: 'unavailable', reason: 'network', ...empty };
  }
}

/* ─────────────────────────────── Crash-test ratings ─────────────────────────── */

const stars = (value) => {
  const n = parseInt(value, 10);
  return n >= 1 && n <= 5 ? n : null;
};

function normalizeRating(row) {
  const feature = (value) => (cleanValue(value) && !/^not/i.test(value) ? cleanValue(value) : '');
  return {
    id: row.VehicleId,
    description: cleanValue(row.VehicleDescription),
    overall: stars(row.OverallRating),
    frontal: stars(row.OverallFrontCrashRating),
    frontalDriver: stars(row.FrontCrashDriversideRating),
    frontalPassenger: stars(row.FrontCrashPassengersideRating),
    side: stars(row.OverallSideCrashRating),
    sideDriver: stars(row.SideCrashDriversideRating),
    sidePassenger: stars(row.SideCrashPassengersideRating),
    sidePole: stars(row.SidePoleCrashRating),
    rollover: stars(row.RolloverRating),
    rolloverRisk: typeof row.RolloverPossibility === 'number' && row.RolloverPossibility > 0 ? row.RolloverPossibility : null,
    features: {
      stabilityControl: feature(row.NHTSAElectronicStabilityControl),
      forwardCollisionWarning: feature(row.NHTSAForwardCollisionWarning),
      laneDepartureWarning: feature(row.NHTSALaneDepartureWarning),
    },
    investigations: Number(row.InvestigationCount) || 0,
    photo: /^https:\/\/static\.nhtsa\.gov\//.test(row.FrontCrashPicture || '') ? row.FrontCrashPicture : '',
  };
}

const hasAnyStars = (r) => [r.overall, r.frontal, r.frontalDriver, r.frontalPassenger, r.side, r.sideDriver, r.sidePassenger, r.rollover].some((v) => v !== null);

/** Order the tested variants ("4 DR AWD", "PU/CC 4WD") by how well they fit this VIN. */
export function rankRatingVariants(variants, vehicle) {
  const f = vehicle.fields || {};
  const drive = normalize(f.DriveType);
  const awd = /4WD|AWD|4X4/.test(drive);
  const fwd = /FWD|FRONT/.test(drive);
  const rwd = /RWD|REAR|4X2/.test(drive);
  const doors = parseInt(f.Doors, 10) || 0;
  const cab = normalize(f.BodyCabType);
  const body = normalize(f.BodyClass);
  const score = (description) => {
    const d = ` ${normalize(description)} `;
    let s = 0;
    if (awd && /\s(AWD|4WD|4X4)\s/.test(d)) s += 4;
    if (!awd && drive && /\s(AWD|4WD|4X4)\s/.test(d)) s -= 3;
    if (fwd && /\sFWD\s/.test(d)) s += 4;
    if (rwd && /\s(RWD|2WD)\s/.test(d)) s += 3;
    if (doors && new RegExp(`\\s${doors}\\s?(DR|DOOR|HB)`).test(d)) s += 2;
    if (/CREW/.test(cab) && /\sPU CC\s/.test(d)) s += 3;
    if (/EXTENDED|SUPER CAB|QUAD|KING|ACCESS/.test(cab) && /\sPU EC\s/.test(d)) s += 3;
    if (/REGULAR/.test(cab) && /\sPU RC\s/.test(d)) s += 3;
    if (/CONVERTIBLE|CABRIO/.test(body) === /\s(C|CONV|CONVERTIBLE)\s/.test(d)) s += 1;
    if (/HATCHBACK/.test(body) && /\s(HB|\d HB)\s/.test(d)) s += 2;
    if (/SUV|SPORT UTILITY/.test(body) && /\sSUV\s/.test(d)) s += 1;
    if (/WAGON/.test(body) && /\s(SW|WAGON)\s/.test(d)) s += 2;
    return s;
  };
  return variants.map((v, index) => ({ ...v, fit: score(v.VehicleDescription || v.description), index }))
    .sort((a, b) => b.fit - a.fit || a.index - b.index);
}

/**
 * NHTSA 5-Star (NCAP) crash-test ratings for the closest tested variant.
 * @returns {Promise<{status: 'ok'|'unrated'|'unavailable', rating?: object, variants: object[], model?: string}>}
 */
export async function fetchSafetyRatings(vehicle, { signal } = {}) {
  if (!vehicle.year || !vehicle.makeRaw || !vehicle.model) return { status: 'unavailable', reason: 'vehicle', variants: [] };
  const base = `${NHTSA}/SafetyRatings/modelyear/${encodeURIComponent(vehicle.year)}/make/${encodeURIComponent(vehicle.makeRaw)}`;
  try {
    const list = await getJson(base, { signal, emptyOn: [400, 404] });
    const models = (list?.Results || []).map((r) => r.Model).filter(Boolean);
    const names = pickModelNames(models, vehicle, 1);
    if (!names.length) return { status: 'unrated', variants: [] };
    const variantsJson = await getJson(`${base}/model/${encodeURIComponent(names[0])}`, { signal, emptyOn: [400, 404] });
    const ranked = rankRatingVariants(variantsJson?.Results || [], vehicle);
    if (!ranked.length) return { status: 'unrated', variants: [], model: names[0] };

    // Take the best-fitting variant that was actually tested (some are listed but unrated).
    let rating = null;
    for (const variant of ranked.slice(0, 4)) {
      const detail = await getJson(`${NHTSA}/SafetyRatings/VehicleId/${encodeURIComponent(variant.VehicleId)}`, { signal, emptyOn: [400, 404] });
      const row = detail?.Results?.[0];
      if (!row) continue;
      const normalized = normalizeRating(row);
      if (!rating) rating = normalized;
      if (hasAnyStars(normalized)) { rating = normalized; break; }
    }
    const variants = ranked.map((v) => ({ id: v.VehicleId, description: cleanValue(v.VehicleDescription) }));
    if (!rating || !hasAnyStars(rating)) return { status: 'unrated', variants, model: names[0], rating: rating || undefined };
    return { status: 'ok', rating, variants, model: names[0] };
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    return { status: 'unavailable', reason: 'network', variants: [] };
  }
}

/** Ratings for one specific tested variant (used by the variant picker). */
export async function fetchRatingVariant(vehicleId, { signal } = {}) {
  const detail = await getJson(`${NHTSA}/SafetyRatings/VehicleId/${encodeURIComponent(vehicleId)}`, { signal, emptyOn: [400, 404] });
  const row = detail?.Results?.[0];
  return row ? normalizeRating(row) : null;
}

/** Deep links for checking this exact VIN at the source. */
export const nhtsaLinks = {
  recallsByVin: (vin) => `https://www.nhtsa.gov/recalls?vin=${encodeURIComponent(vin)}`,
  recallCampaign: (campaign) => `https://www.nhtsa.gov/recalls?nhtsaId=${encodeURIComponent(campaign)}`,
  vehiclePage: (vehicle) => `https://www.nhtsa.gov/vehicle/${encodeURIComponent(vehicle.year)}/${encodeURIComponent(vehicle.makeRaw)}/${encodeURIComponent(vehicle.model)}`,
};
