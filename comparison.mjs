// Compare only like-for-like results. Keep input order intact for other views.
export function rankedHotels(data) {
  return (data?.hotels ?? [])
    .filter(h => h?.currencyCode === 'KRW' &&
      Number.isFinite(h.price?.amountPerNight) && h.price.amountPerNight > 0)
    .sort((a, b) => a.price.amountPerNight - b.price.amountPerNight);
}

export function comparableMinimum(prices) {
  if (prices.some(p => p.pending)) return;
  const eligible = prices.filter(p => Number.isFinite(p.amount) && !p.missing?.length);
  if (eligible.length >= 2) return Math.min(...eligible.map(p => p.amount));
}

export const freshness = 5 * 60 * 1000;

// Each supplied local function runs in its own lane as lookup(code, signal, publish).
// It can publish intermediate values before returning its final value or promise.
// Results live only in this instance. There are no default data sources.
export function createComparison({
  codes, lookupFare, lookupHotels, onChange, limit = 2, now = () => performance.now()
}) {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('Invalid lane limit');
  const controller = new AbortController();
  const {signal} = controller;
  const lanes = Object.entries({flight: lookupFare, hotel: lookupHotels})
    .filter(([, lookup]) => typeof lookup === 'function')
    .map(([section, lookup]) => ({section, lookup, jobs: [], active: 0}));
  if (!lanes.length) throw new TypeError('Supply at least one local lookup');

  const entries = new Map();
  for (const code of codes) {
    const entry = {code, pending: 0, finishedAt: null};
    for (const {section} of lanes) entry[section] = {state: 'idle'};
    entries.set(code, entry);
  }
  let selected;
  const waiters = new Set();
  const isIdle = () => [...entries.values()].every(entry => !entry.pending);
  function notifyIdle() {
    if (!isIdle()) return;
    for (const resolve of waiters) resolve();
    waiters.clear();
  }
  function whenIdle() {
    return isIdle() ? Promise.resolve() : new Promise(resolve => waiters.add(resolve));
  }

  function queue(entry, refresh) {
    if (signal.aborted || entry.pending) return;
    if (entry.finishedAt !== null && (!refresh || now() - entry.finishedAt < freshness)) return;
    entry.finishedAt = null;
    entry.pending = lanes.length;
    for (const lane of lanes) {
      const result = entry[lane.section];
      result.state = 'waiting';
      result.old = result.data !== undefined;
      lane.jobs.push(entry);
    }
  }

  async function run(lane, entry) {
    const {section, lookup} = lane;
    const result = entry[section];
    let open = true;
    function publish(data) {
      if (!open || signal.aborted) return;
      Object.assign(result, {state: 'partial', data, old: false});
      onChange?.(entry, section);
    }
    try {
      result.state = 'loading';
      onChange?.(entry, section);
      if (signal.aborted) return;
      const data = await lookup(entry.code, signal, publish);
      if (signal.aborted) return;
      Object.assign(result, {state: 'done', data, old: false});
    } catch {
      if (signal.aborted) return;
      result.state = result.old ? 'previous' : result.data !== undefined ? 'partial' : 'error';
    } finally {
      open = false;
      lane.active--;
      if (!signal.aborted) {
        if (--entry.pending === 0) entry.finishedAt = now();
        pump(lane);
        notifyIdle();
        onChange?.(entry, section);
      }
    }
  }

  // Selecting an entry promotes queued work without interrupting active work.
  function pump(lane) {
    while (!signal.aborted && lane.active < limit && lane.jobs.length) {
      const index = lane.jobs.findIndex(entry => entry.code === selected);
      const [entry] = lane.jobs.splice(Math.max(index, 0), 1);
      lane.active++;
      void run(lane, entry);
    }
  }

  function select(code) {
    const entry = entries.get(code);
    if (!entry) throw new RangeError('Unknown comparison code');
    selected = code;
    queue(entry, true);
    lanes.forEach(pump);
    return entry;
  }
  function start(code = entries.keys().next().value, {refreshExpired = false} = {}) {
    if (!entries.has(code)) throw new RangeError('Unknown comparison code');
    for (const entry of entries.values()) queue(entry, refreshExpired);
    return select(code);
  }
  function stop() {
    controller.abort();
    for (const lane of lanes) lane.jobs.length = 0;
    for (const entry of entries.values()) {
      if (!entry.pending) continue;
      for (const {section} of lanes) {
        const result = entry[section];
        if (['waiting', 'loading', 'partial'].includes(result.state)) result.state = 'cancelled';
      }
      entry.pending = 0;
    }
    notifyIdle();
  }
  return {entries, start, select, stop, whenIdle};
}
