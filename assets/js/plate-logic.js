/**
 * Search by license plate — the rules.
 *
 * A plate and its state are sent to the relay (plate-api/ in the source
 * repository), which asks the plate-data provider for the VIN. From there the
 * normal free VIN check runs. Nothing here touches the page, so it is
 * unit-tested (tests/plate.test.mjs); assets/js/plate.js draws the form.
 */

import { US_STATES, stateNameOf } from './us-states.js';

export { US_STATES, stateNameOf };

export const PLATE_MIN = 2;
export const PLATE_MAX = 8;
const STATE_CODES = new Set(US_STATES.map(([code]) => code));

/** Uppercase letters and digits only, so "abc-1234" and "ABC 1234" are the same plate. */
export function normalizePlate(raw) {
  return String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, PLATE_MAX);
}

/** → { ok: true, plate, state } or { ok: false, field, title, message } */
export function validatePlate({ plate, state } = {}) {
  const clean = normalizePlate(plate);
  const code = String(state ?? '').trim().toUpperCase();
  if (!clean) return { ok: false, field: 'plate', title: 'Enter the plate number', message: 'Type the letters and numbers on the license plate. Spaces and dashes don’t matter.' };
  if (clean.length < PLATE_MIN) return { ok: false, field: 'plate', title: 'That plate looks too short', message: `US plates have ${PLATE_MIN} to ${PLATE_MAX} letters and numbers. Check the plate and try again.` };
  if (!STATE_CODES.has(code)) return { ok: false, field: 'state', title: 'Choose the state', message: 'Plates are only unique within a state, so we need the state that issued this one. It’s printed on the plate.' };
  return { ok: true, plate: clean, state: code };
}

/**
 * Where plate searches are sent. Empty means the feature is off and the tab
 * stays hidden. On a developer's own machine `devEndpoint` wins, so local work
 * uses the relay that `npm start` runs.
 */
export function resolveEndpoint(plateLookup = {}, hostname = '') {
  const local = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  return String((local && plateLookup?.devEndpoint) || plateLookup?.endpoint || '').trim();
}

export function plateRequestUrl(endpoint, { plate, state }, baseHref) {
  const url = new URL(endpoint, baseHref);
  url.searchParams.set('plate', plate);
  url.searchParams.set('state', state);
  return url.toString();
}

/** Turns the relay's answer into one of: found / none / error. */
export function readPlateResponse(status, body) {
  if (status === 200 && body && typeof body === 'object' && 'vin' in body) {
    return body.vin ? { kind: 'found', vin: String(body.vin).trim().toUpperCase() } : { kind: 'none' };
  }
  const code = typeof body?.error === 'string' ? body.error : (status === 429 ? 'rate_limited' : 'upstream_error');
  return { kind: 'error', code, retryAfter: Number(body?.retryAfter) || 0, scope: typeof body?.scope === 'string' ? body.scope : '' };
}

const waitText = (seconds) => {
  if (!seconds || seconds <= 0) return 'a moment';
  if (seconds < 90) return `${Math.max(5, Math.ceil(seconds / 5) * 5)} seconds`;
  if (seconds < 5400) return `${Math.round(seconds / 60)} minutes`;
  return 'a few hours';
};

/** The message shown under the plate field when a search doesn't end in a VIN. */
export function explainPlateResult(result, { plate = '', state = '' } = {}) {
  const where = stateNameOf(state) || state;
  const useVin = 'You can always search by the 17-character VIN instead.';
  if (result.kind === 'none') {
    return {
      title: `No vehicle on record for ${plate} in ${where}`,
      message: `Check the plate number and the state that issued it. Recent registrations and some states aren’t always covered. ${useVin}`,
    };
  }
  switch (result.code) {
    case 'invalid_plate':
      return { title: 'That plate can’t be searched', message: `US plates have ${PLATE_MIN} to ${PLATE_MAX} letters and numbers. Check the plate and try again.` };
    case 'invalid_state':
      return { title: 'Choose the state', message: 'Pick the state that issued the plate, then search again.' };
    case 'bad_vin':
      return { title: 'That plate isn’t matched to a VIN we can check', message: `The record for ${plate} in ${where} doesn’t hold a valid 17-character US VIN. Look for the VIN on the vehicle and search with that.` };
    case 'rate_limited':
      return result.scope === 'day'
        ? { title: 'That’s the limit for plate searches today', message: `Plate searches are limited per visitor. ${useVin} It has no limit.` }
        : { title: 'Too many plate searches at once', message: `Wait ${waitText(result.retryAfter)} and try again. ${useVin}` };
    case 'quota_exhausted':
      return { title: 'Plate search has reached its limit for now', message: `We’ve used up our plate lookups for the time being. ${useVin} It works as usual.` };
    case 'upstream_timeout':
    case 'timeout':
      return { title: 'The plate service took too long', message: `Try again: a repeat search is usually much quicker. ${useVin}` };
    default:
      return { title: 'Plate search isn’t available right now', message: `We couldn’t reach the plate service. Try again in a moment. ${useVin}` };
  }
}
