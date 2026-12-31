import test from 'node:test'
import assert from 'node:assert/strict'
import {buildSample, categories, periods} from './sample.mjs'
import {adapt, quote, readPicks, savePicks, storageKey} from './family-data.mjs'
import {roomOccupancy, syncRooms} from './occupancy.mjs'
import {stayLabel} from './stay.mjs'
import {parseQuoteAmount, quoteComparison} from './quote-compare.mjs'

const cities = () => adapt(buildSample())
const roundTrip = value => JSON.parse(JSON.stringify(value))

test('예시 6곳과 일정 3개의 기본 구성 및 첫 견적', () => {
  const data = buildSample()
  assert.deepEqual(data.allocation, [2])
  assert.deepEqual(categories, ['왕복 항공', '숙박', '식비', '현지 교통', '관광'])
  assert.deepEqual(data.dates.map(([id]) => id), [1, 2, 3])
  assert.deepEqual(data.trips.map(t => t.code), ['haeon', 'soldam', 'dalpo', 'onyu', 'nuri', 'saebom'])
  const list = adapt(data)
  for (const city of list) {
    assert.equal(city.photo, 'images/' + city.code + '.svg')
    assert.equal(city.days.length, 3)
    assert.ok(city.days.every(day => typeof day === 'string' && day.length))
    assert.deepEqual(Object.keys(city.plans), ['1', '2', '3'])
  }
  const first = quote(list, 0, 1, {}, {})
  assert.deepEqual(first.v, [256000, 216000, 156000, 32000, 54000])
  assert.equal(first.total, 714000)
  assert.equal(first.a.time, '10:40')
  assert.equal(first.r.title, '해온 마을 여관')
})

test('1~8명, 가능한 모든 객실 수와 여행지·일정·항공·숙소 선택 3,888건', () => {
  let checked = 0, fallback = 0
  const base = cities()
  for (let people = 1; people <= 8; people++) {
    for (let count = 1; count <= people; count++) {
      const data = buildSample(people, count)
      const {allocation} = data
      assert.equal(allocation.length, count)
      assert.equal(allocation.reduce((a, b) => a + b, 0), people)
      assert.ok(allocation.every(n => n >= 1 && Number.isInteger(n)))
      assert.ok(allocation.every((n, i) => !i || allocation[i - 1] >= n))
      assert.ok(allocation[0] - allocation.at(-1) <= 1)
      const list = adapt(data)
      for (const [i, city] of list.entries()) {
        for (const [date] of periods) {
          const {rooms, airs} = city.plans[date]
          const reference = base[i].plans[date]
          const key = i + '-' + date
          assert.equal(rooms.length, 3)
          assert.equal(airs.length, 2)
          assert.ok(rooms[0].price < rooms[1].price && rooms[1].price < rooms[2].price)
          for (const [flight, air] of airs.entries()) {
            const late = flight === 1
            assert.deepEqual(air.arrivalOrder, late ? [1, 2] : [0, 1, 2])
            assert.deepEqual(air.arrivals.map(a => a.closed), [late, false, false])
            assert.equal(quote(list, i, date, {}, {[key]: flight}).idx, late ? 1 : 0)
            for (let requested = 0; requested < rooms.length; requested++) {
              const context = [people, count, city.code, date, flight, requested].join('/')
              const selected = late && requested === 0 ? 1 : requested
              const q = quote(list, i, date, {[key]: requested}, {[key]: flight})
              assert.equal(q.idx, selected, context)
              assert.equal(q.r, rooms[selected], context)
              assert.equal(q.a, air, context)
              assert.equal(q.r.rooms, count, context)
              assert.equal(q.r.beds, people, context)
              assert.equal(q.r.currencyCode, 'KRW', context)
              const perPerson = reference.airs[flight].costs[selected].map(value => value / 2)
              const surcharge = Math.max(0, Math.ceil(people / count) - 2) * 22000
              const stay = count * (reference.rooms[selected].price + 2 * surcharge)
              const expected = perPerson.map((value, j) => j === 1 ? stay : value * people)
              assert.deepEqual(q.v, expected, context)
              assert.equal(q.total, expected.reduce((a, b) => a + b, 0), context)
              assert.equal(q.v[0], air.price, context)
              assert.equal(q.v[1], q.r.price, context)
              if (requested !== selected) fallback++
              checked++
            }
          }
        }
      }
    }
  }
  assert.equal(checked, 3888)
  assert.equal(fallback, 648)
})

test('늦은 밤에는 입실 가능한 첫 숙소로 전환하고 오전으로 돌아오면 원래 선택을 유지한다', () => {
  const list = cities()
  const chosen = {'0-1': 0}
  const late = quote(list, 0, 1, chosen, {'0-1': 1})
  assert.equal(late.a.time, '23:20')
  assert.equal(late.r.title, '해온 파크 호텔')
  assert.deepEqual(late.v, [180000, 278000, 132000, 44000, 54000])
  assert.equal(late.total, 688000)
  assert.deepEqual(chosen, {'0-1': 0})
  assert.equal(quote(list, 0, 1, chosen, {}).idx, 0)
  assert.equal(quote(list, 0, 1, {'0-1': 2}, {'0-1': 1}).idx, 2)
})

test('입실 불가 또는 일정 차단 시 합계와 변경 견적을 표시하지 않는다', () => {
  const list = cities()
  const air = list[0].plans[1].airs[1]
  air.arrivals.forEach(a => { a.closed = true })
  air.arrivalOrder = []
  const blocked = quote(list, 0, 1, {}, {'0-1': 1})
  assert.equal(blocked.r, undefined)
  assert.equal(blocked.total, null)
  assert.equal(quoteComparison(blocked, [10000]), null)
  list[0].plans[2].reason = '선택 불가'
  const unavailable = quote(list, 0, 2, {}, {})
  assert.equal(unavailable.reason, '선택 불가')
  assert.equal(unavailable.total, null)
  assert.equal(unavailable.v, undefined)
})

test('이미 선택한 여행비에 영향을 주지 않는 항목별 변경과 원래 비용 복원', () => {
  const originalQuote = quote(cities(), 0, 1, {}, {})
  const before = [...originalQuote.v]
  const custom = [300000, null, 140000, undefined, 43000]
  const result = quoteComparison(originalQuote, custom)
  assert.deepEqual(result.original, before)
  assert.deepEqual(result.values, [300000, 216000, 140000, 32000, 43000])
  assert.equal(result.delta, 17000)
  assert.equal(result.total, 731000)
  assert.deepEqual(originalQuote.v, before)
  assert.equal(originalQuote.total, 714000)
  assert.equal(quoteComparison(originalQuote, [100000]).delta, -156000)
  assert.deepEqual(quoteComparison(originalQuote), {
    original: before, values: before, delta: 0, total: 714000
  })
})

test('변경 금액은 빈칸, 올바른 양의 원화 금액, 잘못된 입력을 구분한다', () => {
  for (const value of ['', '  ', '\t']) assert.equal(parseQuoteAmount(value), null)
  for (const [value, amount] of [['1', 1], [' 1,000 ', 1000], ['12,345,678', 12345678],
    ['99999999', 99999999], ['99,999,999', 99999999]]) {
    assert.equal(parseQuoteAmount(value), amount)
  }
  for (const value of ['0', '01', '-5', '1.5', '1e4', '1,01', '1234,000', '1,000원',
    '100000000', '100,000,000', '1 000', '1,000,']) {
    assert.ok(Number.isNaN(parseQuoteAmount(value)), value)
  }
})

test('예시 전용 저장값은 날짜와 여행지별 수동 선택, 자동 배정, 단위와 비교 순서를 복원한다', () => {
  assert.equal(storageKey, 'tripdesk.example.v1')
  const list = cities()
  const selection = {
    date: 3, ci: 5, per: true, picks: [5, 0, 3],
    chosen: {'0-1': 2, '5-3': 1}, airChoices: {'0-2': 1, '5-3': 1}
  }
  const saved = roundTrip(savePicks(list, selection))
  assert.deepEqual(saved.picks['0-1'], [-1, 1])
  assert.equal(saved.d, 2)
  const restored = readPicks(list, saved)
  assert.deepEqual(restored.chosen, selection.chosen)
  assert.deepEqual(restored.airChoices, {...selection.airChoices, '0-1': 0})
  assert.deepEqual(savePicks(list, restored), saved)
  for (const [i] of list.entries()) {
    for (const [date] of periods) {
      const before = quote(list, i, date, selection.chosen, selection.airChoices)
      const after = quote(list, i, date, restored.chosen, restored.airChoices)
      assert.deepEqual(after, before)
    }
  }
  const empty = {...selection, picks: [], per: false, chosen: {}, airChoices: {}}
  assert.deepEqual(readPicks(list, roundTrip(savePicks(list, empty))), empty)
})

test('저장값 누락, 유효하지 않은 인덱스와 다른 버전의 선택은 안전하게 제외한다', () => {
  const list = cities()
  const defaults = {date: 1, ci: 0, per: false, picks: [0, 1], chosen: {}, airChoices: {}}
  for (const raw of [undefined, null, false, 'invalid', {}]) {
    assert.deepEqual(readPicks(list, raw), defaults)
  }
  const state = savePicks(list, {...defaults, chosen: {'0-1': 2}, airChoices: {'0-1': 1}})
  const badRooms = readPicks(list, {...state, roomVersion: 'other'})
  assert.deepEqual(badRooms.chosen, {})
  assert.deepEqual(badRooms.airChoices, {'0-1': 1})
  const badFlights = readPicks(list, {...state, flightVersion: 'other'})
  assert.deepEqual(badFlights.chosen, {'0-1': 2})
  assert.deepEqual(badFlights.airChoices, {})
  const invalid = {
    ...state, d: -1, c: 6, unit: '1', comparison: [5, 5, 7, '2', -1, 0, 3, 2],
    picks: {'0-0': [3, 2], '0-1': [-1, 0.5], '0-2': '1', '9-0': [1, 1]}
  }
  assert.deepEqual(readPicks(list, invalid), {...defaults, picks: [5, 0, 3]})
})

test('빈 일정, 중복 날짜와 항공·숙박 비용이 맞지 않는 예시는 거부한다', () => {
  const data = buildSample()
  for (const dates of [[], [[1, 'A'], [1, 'B']]]) {
    assert.throws(() => adapt({...data, dates}), /일정 확인 필요/)
  }
  for (const change of [
    row => { row.rooms = [] },
    row => { row.air[0].costs.pop() },
    row => { row.air[0].costs[0].pop() },
    row => { row.air[0].price++ },
    row => { row.rooms[0].price++ },
    row => { row.air[1].costs[2][3] = -1 },
    row => { row.air[1].costs[2][4] = 1.5 },
    row => { row.air[1].costs[2][2] = Number.MAX_SAFE_INTEGER + 1 }
  ]) {
    const sample = buildSample()
    change(sample.cities[5][2])
    assert.throws(() => adapt(sample), /여행비 항목 불일치/)
  }
})

test('불가능한 객실 배정과 예시 인원 제한을 검증한다', () => {
  for (const pair of [[0, 1], [2, 3], [2, 0], [-1, 1], [1.5, 1], [4, 2.5],
    [Number.MAX_SAFE_INTEGER + 1, 2], [NaN, 1], ['2', 1]]) {
    assert.equal(roomOccupancy(...pair), null)
    assert.throws(() => buildSample(...pair), /객실 배정을 확인하세요/)
  }
  assert.throws(() => buildSample(9, 2), /객실 배정을 확인하세요/)
  assert.deepEqual(roomOccupancy(8, 3), [3, 3, 2])
})

test('인원이 바뀌면 객실 선택과 한글 배정 안내를 함께 갱신한다', t => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'Option')
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'Option', previous)
    else delete globalThis.Option
  })
  globalThis.Option = class {
    constructor(text, value) { Object.assign(this, {text, value}) }
  }
  const select = {
    value: '4', dataset: {},
    replaceChildren(...items) { this.options = items; this.value = items[0].value }
  }
  syncRooms(select, 8)
  assert.equal(select.value, '4')
  assert.equal(select.options.length, 8)
  assert.equal(select.options[0].text, '객실 1개 · 성인 8명')
  assert.equal(select.options[2].text, '객실 3개 · 3명 + 3명 + 2명')
  assert.equal(select.options[3].text, '객실 4개 · 각 2명')
  assert.equal(select.options[4].text, '객실 5개 · 2명씩 3실, 1명씩 2실')
  syncRooms(select, 0)
  assert.equal(select.disabled, true)
  assert.equal(select.options[0].text, '출발 인원을 입력하세요')
  syncRooms(select, 6)
  assert.equal(select.disabled, false)
  assert.equal(select.value, '4')
  syncRooms(select, 2)
  assert.equal(select.value, '2')
})

test('숙박 안내에는 객실·침실·침대 수와 여러 구간의 중복 없는 범위를 표시한다', () => {
  assert.equal(stayLabel(null), '')
  assert.equal(stayLabel({}), '')
  assert.equal(stayLabel({rooms: 2, beds: 4}), '2실 · 침대 4개')
  assert.equal(stayLabel({bedrooms: 2, rooms: 1, beds: 3}), '침실 2개 · 침대 3개')
  const parts = [{rooms: 2, beds: 10}, {rooms: 1, beds: 3}, {rooms: 2, beds: 3}]
  assert.equal(stayLabel({parts}), '1~2실 · 침대 3~10개')
  assert.equal(stayLabel({parts: [...parts, {rooms: 1}]}), '1~2실')
})
