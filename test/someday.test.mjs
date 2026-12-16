// Some day: items with no date yet (due null). Made-up items only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseRecord, serialize, view, addChange, moveChange, apply, inverse, commitMessage, dayOf, emptyRecord, RecordError,
} from '../site/core.js';
import { run, parseAddArgs, addedLine, alreadyLine, listText } from '../skill/today.mjs';

const T = '2026-11-07';
const NOW = Date.UTC(2026, 10, 7, 15);
const item = (id, text, due) => ({ id, text, due, created: T, done: false, updatedAt: NOW, by: 'app' });
const rec = (...items) => ({ version: 1, items });

function memStore(record) {
  let text = record ? serialize(record) : null, sha = 's0';
  return {
    get record() { return JSON.parse(text); },
    async read() { return text === null ? null : { text, sha }; },
    async write(t, s) { text = t; sha = sha + '+'; return sha; },
  };
}

test('a Some day item has due null, and the file reads back', () => {
  const c = addChange('clean the garage', 'someday', { today: T, now: NOW });
  assert.equal(c.item.due, null);
  const r = apply(emptyRecord(), c);
  assert.deepEqual(parseRecord(serialize(r)).items[0].due, null);
});

test('a missing or bad due is still refused', () => {
  assert.throws(() => parseRecord(JSON.stringify(rec({ id: 'a', text: 'x' }))), RecordError);
  assert.throws(() => parseRecord(JSON.stringify(rec({ id: 'a', text: 'x', due: 'someday' }))), RecordError);
});

test('Some day is its own list and never rolls', () => {
  const r = rec(item('a', 'today one', T), item('b', 'garage', null), item('c', 'tomorrow one', '2026-11-08'));
  const later = view(r, '2026-12-25');
  assert.deepEqual(later.someday.map((i) => i.id), ['b']);
  assert.equal(later.someday[0].rolledLabel, '');
  assert.deepEqual(later.today.map((i) => i.id), ['a', 'c']);
  assert.equal(dayOf(r.items[1], T), 'someday');
});

test('the default move brings Some day in to Today; a named move goes there', () => {
  const r = rec(item('b', 'garage', null), item('a', 'call', T));
  assert.equal(moveChange(r, 'b', T).due, T);
  assert.equal(moveChange(r, 'a', T).due, '2026-11-08');
  const c = moveChange(r, 'a', T, 'someday');
  assert.equal(c.due, null);
  const moved = apply(r, c);
  assert.equal(apply(moved, inverse(r, c)).items[1].due, T, 'Undo puts it back');
});

test('commit messages name Some day', () => {
  const r = rec(item('a', 'call', T), item('b', 'garage', null));
  assert.equal(commitMessage(addChange('garage', 'someday', { today: T }), r, T), 'Add for some day: garage');
  assert.equal(commitMessage(moveChange(r, 'a', T, 'someday'), r, T), 'Move to some day: call');
  assert.equal(commitMessage(moveChange(r, 'b', T), r, T), 'Move to today: garage');
});

test('/today helper: --someday, replies and the list', async () => {
  assert.deepEqual(parseAddArgs(['--someday', 'x']), [{ day: 'someday', text: 'x' }]);
  assert.equal(addedLine([{ text: 'call', due: T }, { text: 'garage', due: null }], T), 'Added to Today: call. Some day: garage.');
  assert.equal(addedLine([{ text: 'garage', due: null }], T), 'Added to Some day: garage.');
  assert.equal(alreadyLine([{ text: 'garage', due: null }], T), 'Already on Some day: garage.');
  assert.equal(listText(rec(item('a', 'call', T)), T), '**Today**\n1. call\n**Tomorrow**\nNothing planned.', 'Some day hides when empty');
  assert.match(listText(rec(item('b', 'garage', null)), T), /\*\*Some day\*\*\n1\. garage$/);

  const store = memStore(rec(item('a', 'call', T)));
  assert.equal(await run(['add', '--someday', 'clean the garage'], { store, today: T, now: NOW }), 'Added to Some day: clean the garage.');
  const id = store.record.items[1].id;
  assert.equal(JSON.parse(await run(['list', '--json'], { store, today: T })).someday[0].id, id);
  assert.equal(await run(['move', id], { store, today: T, now: NOW }), 'Moved to Today: clean the garage.');
  assert.equal(await run(['move', 'a', 'someday'], { store, today: T, now: NOW }), 'Moved to Some day: call.');
  assert.equal(store.record.items[0].due, null);
  await assert.rejects(run(['move', 'a', 'sunday'], { store, today: T, now: NOW }), RecordError);
});
