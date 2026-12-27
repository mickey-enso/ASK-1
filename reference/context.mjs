// ASK/1 optional context experiment, tied to the loopback client in client.mjs.
// The trusted local UI selects fields and confirms the exact preview. Neither
// model output nor text received from the service can serve as confirmation.
import { randomUUID } from 'node:crypto';
import { discover } from './client.mjs';

export const contextKey = 'https://enso.bot/ask/context/1';

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function text(value, limit) {
  check(typeof value === 'string' && value.trim() && [...value].length <= limit &&
    !/[\p{Cc}\p{Cs}]/u.test(value), 'Invalid text, length or control character');
  return value;
}

function selection(items) {
  const count = Array.isArray(items) ? items.length : -1;
  check(Number.isInteger(count) && count >= 0 && count <= 8, 'Select at most eight details');
  const names = new Set();
  const result = [];
  for (let index = 0; index < count; index++) {
    const item = items[index];
    check(item && typeof item === 'object' && !Array.isArray(item) &&
      Reflect.ownKeys(item).length === 3 &&
      ['name', 'value', 'source'].every(key => Object.hasOwn(item, key)), 'Unexpected detail fields');
    const { name, value, source } = item;
    const key = text(name, 64).trim().normalize('NFC').toLowerCase();
    check(!names.has(key), 'Duplicate detail name');
    names.add(key);
    check(['conversation', 'preference', 'inference'].includes(source), 'Unknown source');
    result.push({name, value: text(value, 500), source});
  }
  return result;
}

// contextEndpoint is the precise endpoint with independently established
// extension support. A generic ASK discovery link is insufficient evidence.
export async function contextClient(resourceURL, {contextEndpoint} = {}) {
  const resource = new URL(resourceURL).href;
  const peer = await discover(resource);
  const destination = new URL(resource).origin + peer.endpoint;
  check(peer.card.modes.includes('read'), 'Read mode required');
  const pending = new WeakSet();

  function preview(goal, items = []) {
    const selected = selection(items);
    const body = {ask: '1', id: randomUUID(), mode: 'read', goal: text(goal, 2000)};
    if (selected.length) {
      check(contextEndpoint === destination, 'No verified context support at this destination');
      body.data = {[contextKey]: {items: selected}};
    }
    const json = JSON.stringify(body);
    check(Buffer.byteLength(json) <= 16384, 'Request too large');
    const review = Object.freeze({destination, json});
    pending.add(review);
    return review;
  }

  // Display both strings as plain text. Rebuild the preview after any edit.
  // Each accepted preview is consumed before I/O, including on network failure.
  async function send(review, {confirmed, confirmInferences} = {}) {
    check(pending.has(review), 'Expected an unused preview from this client');
    check(confirmed === true, 'Explicit confirmation required');
    const {goal, id, mode, data} = JSON.parse(review.json);
    if (data?.[contextKey].items.some(item => item.source === 'inference')) {
      check(confirmInferences === true, 'Separately confirm inferred details');
    }
    pending.delete(review);
    return peer.start(goal, {id, mode, data});
  }

  return Object.freeze({preview, send});
}
