import test from 'node:test';
import assert from 'node:assert/strict';
import {comparableMinimum, createComparison, freshness, rankedHotels} from './comparison.mjs';

test('minimum requires settled, comparable results', () => {
  const results = [{amount: 2}, {amount: 1}, {amount: 0, missing: ['x']}];
  assert.equal(comparableMinimum(results), 1);
  assert.equal(comparableMinimum([...results, {pending: true}]), undefined);
  assert.equal(comparableMinimum([{amount: NaN}, ...results.slice(1)]), undefined);
});

test('hotel ranking filters invalid or mixed units without sorting the source', () => {
  const hotels = [2, 1, 0, -1, Infinity, 1].map((amountPerNight, index) => ({
    currencyCode: index === 5 ? 'other' : 'KRW', price: {amountPerNight}
  }));
  const [a, b] = hotels;
  assert.deepEqual(rankedHotels({hotels}), [b, a]);
  assert.equal(hotels[0], a);
  assert.deepEqual(rankedHotels(), []);
});

test('independent lanes share their limits across codes and promote the selected code', async () => {
  const calls = [];
  const gates = new Map();
  const local = lane => code => new Promise(resolve => {
    const id = lane + code;
    calls.push(id);
    gates.set(id, resolve);
  });
  const queue = createComparison({
    codes: ['a', 'b', 'c', 'd', 'a'], lookupFare: local('f'), lookupHotels: local('h')
  });
  queue.start('b');
  queue.select('d');
  queue.start('d');
  assert.deepEqual(calls, ['fb', 'fa', 'hb', 'ha']);
  gates.get('fa')('a');
  await Promise.resolve();
  assert.deepEqual(calls.slice(4), ['fd']);
  gates.get('hb')('b');
  await Promise.resolve();
  assert.deepEqual(calls.slice(5), ['hd']);
  gates.get('fb')('b');
  gates.get('ha')('a');
  await Promise.resolve();
  for (const id of ['fd', 'hd', 'fc', 'hc']) gates.get(id)(id);
  await queue.whenIdle();
  assert.equal(calls.length, 8);
  assert.equal(queue.entries.get('d').flight.data, 'fd');
  assert.equal(queue.entries.get('d').hotel.data, 'hd');
});

test('intermediate values settle, fresh selections reuse results and failed refreshes retain them', async () => {
  let tick = 0;
  let runs = 0;
  const states = [];
  const queue = createComparison({
    codes: ['a'], now: () => tick,
    lookupHotels(code, signal, publish) {
      if (++runs > 1) throw new Error();
      publish('first');
      return 'final';
    },
    onChange: entry => states.push(entry.hotel.state)
  });
  const entry = queue.start();
  await queue.whenIdle();
  assert.deepEqual(states, ['loading', 'partial', 'done']);
  queue.select('a');
  assert.equal(runs, 1);
  tick += freshness;
  queue.select('a');
  await queue.whenIdle();
  assert.equal(entry.hotel.state, 'previous');
  assert.equal(entry.hotel.data, 'final');
  assert.equal(entry.pending, 0);
});

test('stop cancels queued work and ignores late local results', async () => {
  let finish, publishLate, signal;
  const calls = [];
  const queue = createComparison({
    codes: ['a', 'b'], limit: 1,
    lookupFare(code, token, publish) {
      calls.push(code);
      signal = token;
      publishLate = publish;
      return new Promise(resolve => { finish = resolve; });
    }
  });
  const entry = queue.start();
  const idle = queue.whenIdle();
  queue.stop();
  assert.equal(signal.aborted, true);
  publishLate('ignored');
  finish('ignored');
  await idle;
  assert.deepEqual(calls, ['a']);
  assert.equal(entry.flight.state, 'cancelled');
  assert.equal(entry.flight.data, undefined);
});
