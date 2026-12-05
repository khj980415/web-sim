// 실행: node --test tests/game-data.test.mjs tests/engine.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { matches, pickText, validateEvents, validateMilestones, validateEconomy, validateWishes } from '../src/engine/game-data.js'

const AXES = ['사교성', '다정함', '계획성', '안정성', '호기심', '친밀욕구']
const STAGES = ['stranger', 'acquaintance', 'friend', 'lover', 'spouse']
const env = { axes: AXES, stages: STAGES }
const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'))
const errorOf = (fn) => { try { fn(); return '' } catch (e) { return e.message } }
const base = { base: 1, axes: ['사교성'], rule: 'similar' }

test('실제 데이터 파일은 검증을 통과한다', () => {
  const ed = validateEvents(load('events.json'), env)
  assert.ok(ed.events.length > 14)
  validateMilestones(load('milestones.json'), env)
})

test('matches: 연산자와 생략', () => {
  assert.equal(matches(undefined, {}), true)
  assert.equal(matches({ bond: { gte: 48 } }, { bond: 48 }), true)
  assert.equal(matches({ bond: { gt: 48 } }, { bond: 48 }), false)
  assert.equal(matches({ bond: { gte: 10, lt: 20 }, romance: true }, { bond: 15, romance: true }), true)
  assert.equal(matches({ bond: { gte: 10, lt: 20 }, romance: true }, { bond: 25, romance: true }), false)
})

test('matches: flag 키는 관계 표식을 본다 (없으면 false)', () => {
  assert.equal(matches({ 'flag:promised': true }, { flags: { promised: true } }), true)
  assert.equal(matches({ 'flag:promised': true }, { flags: {} }), false)
  assert.equal(matches({ 'flag:promised': false }, { flags: {} }), true)
  assert.equal(matches({ 'flag:promised': false }, {}), true)
})

test('matches: 이름 붙인 조건과 배열(AND)', () => {
  const named = { troubled: { short: { lt: -8 } } }
  assert.equal(matches('troubled', { short: -10 }, named), true)
  assert.equal(matches('troubled', { short: 0 }, named), false)
  assert.equal(matches('없는이름', { short: -10 }, named), false)
  assert.equal(matches(['troubled', { bond: { gte: 20 } }], { short: -10, bond: 30 }, named), true)
  assert.equal(matches(['troubled', { bond: { gte: 20 } }], { short: -10, bond: 5 }, named), false)
  assert.equal(matches('toString', {}, named), false)
})

test('pickText: 문자열, 변형 목록은 처음 맞는 글, 마지막은 기본 글', () => {
  assert.equal(pickText('안녕', {}), '안녕')
  const v = [{ when: { bond: { gte: 80 } }, text: 'A' }, { when: { bond: { gte: 40 } }, text: 'B' }, { text: 'C' }]
  assert.equal(pickText(v, { bond: 90 }), 'A')
  assert.equal(pickText(v, { bond: 50 }), 'B')
  assert.equal(pickText(v, { bond: 5 }), 'C')
  assert.equal(pickText(undefined, {}), '')
})

test('검증: 정의되지 않은 조건 이름', () => {
  const d = load('events.json'); d.events.push({ id: 'x', ...base, when: 'nope' })
  assert.match(errorOf(() => validateEvents(d, env)), /정의되지 않은 조건 이름 "nope"/)
})

test('검증: 이름 붙인 조건 안에서 다른 이름을 쓰면 오류', () => {
  const d = load('events.json'); d.conditions.loop = 'troubled'
  assert.match(errorOf(() => validateEvents(d, env)), /conditions\.loop: 조건 객체여야 합니다/)
})

test('검증: 글 변형의 마지막에 when이 있으면 오류', () => {
  const d = load('events.json'); d.events.push({ id: 'x', ...base, text: [{ when: { bond: { gte: 1 } }, text: 'a' }] })
  assert.match(errorOf(() => validateEvents(d, env)), /마지막 변형에는 when이 없어야/)
})

test('검증: 설정되지 않은 flag를 조건에 쓰면 오류 (오타 방지)', () => {
  const d = load('events.json'); d.events.push({ id: 'x', ...base, when: { 'flag:promisd': true } })
  assert.match(errorOf(() => validateEvents(d, env)), /flag "promisd".*setFlag되지 않습니다/)
})

test('검증: next가 없는 이벤트를 가리키면 오류', () => {
  const d = load('events.json'); d.events.push({ id: 'x', ...base, effects: [{ next: 'ghost' }] })
  assert.match(errorOf(() => validateEvents(d, env)), /id가 "ghost"인 이벤트가 없습니다/)
})

test('검증: 어디서도 연결되지 않는 chainOnly는 오류', () => {
  const d = load('events.json'); d.events.push({ id: 'lonely', chainOnly: true, text: '' })
  assert.match(errorOf(() => validateEvents(d, env)), /lonely.*chainOnly/)
})

test('검증: 알 수 없는 hook, 효과, 선택지 id 중복', () => {
  let d = load('events.json'); d.events.push({ id: 'x', hook: 'wedding', text: '' })
  assert.match(errorOf(() => validateEvents(d, env)), /알 수 없는 hook "wedding"/)
  d = load('events.json'); d.events.push({ id: 'x', hook: 'birth', effects: [{ shrt: 3 }] })
  assert.match(errorOf(() => validateEvents(d, env)), /알 수 없는 효과 "shrt"/)
  d = load('events.json'); d.events.push({ id: 'x', hook: 'birth', choices: [{ id: 'a' }, { id: 'a' }] })
  assert.match(errorOf(() => validateEvents(d, env)), /choices\[1\] \(a\): id가 중복/)
})

test('검증: contact 이벤트는 base가 필요하고 weightBy 축을 확인한다', () => {
  let d = load('events.json'); d.events.push({ id: 'x', text: '' })
  assert.match(errorOf(() => validateEvents(d, env)), /0이 아닌 base가 필요/)
  d = load('events.json'); d.events.push({ id: 'x', hook: 'birth', choices: [{ id: 'a', weightBy: [{ axis: '용기', per: 1 }] }] })
  assert.match(errorOf(() => validateEvents(d, env)), /알 수 없는 성격 축 "용기"/)
})

test('검증(마일스톤): 확률 범위와 슬롯', () => {
  const m = load('milestones.json'); m.immortality.chains.quest.steps[0].chance = 0
  assert.match(errorOf(() => validateMilestones(m, env)), /chance는 0 초과 1 이하/)
})

test('검증: afterDays는 next와 함께, 0 이상의 숫자', () => {
  let d = load('events.json'); d.events.push({ id: 'x', hook: 'birth', effects: [{ afterDays: 30 }] })
  assert.match(errorOf(() => validateEvents(d, env)), /afterDays: next와 같은 효과 안에서/)
  d = load('events.json'); d.events.push({ id: 'x', hook: 'birth', effects: [{ next: 'chat', afterDays: -5 }] })
  assert.match(errorOf(() => validateEvents(d, env)), /afterDays: 0 이상의 숫자/)
})

test('검증: economy.json (직업, 상점)', () => {
  const ok = validateEconomy(load('economy.json'), env)
  assert.ok(ok.jobs.length >= 10 && ok.shop.length >= 20)
  let d = load('economy.json'); d.shop[0].cat = 'food'
  assert.throws(() => validateEconomy(d, env), /cat/)
  d = load('economy.json'); d.jobs[0].levels = []
  assert.throws(() => validateEconomy(d, env), /levels/)
  d = load('economy.json'); d.shop.find((x) => x.cat === 'self').traits = { 용기: 1 }
  assert.throws(() => validateEconomy(d, env), /알 수 없는 성격 축/)
})

test('검증: wishes.json', () => {
  const counters = ['talk', 'date', 'parenting', 'work', 'give_loved', 'self_item', 'heart_talk', 'reconcile']
  validateWishes(load('wishes.json'), { axes: AXES, counters })
  let d = load('wishes.json'); d.wishes[0].goal = { friendz: { gte: 3 } }
  assert.match(errorOf(() => validateWishes(d, { axes: AXES, counters })), /알 수 없는 조건 키 "friendz"/)
  d = load('wishes.json'); d.wishes[0].goal = { 'did:dance': { gte: 1 } }
  assert.match(errorOf(() => validateWishes(d, { axes: AXES, counters })), /did:dance/)
  d = load('wishes.json'); d.wishes[0].reward = { traits: { 용기: 1 } }
  assert.match(errorOf(() => validateWishes(d, { axes: AXES, counters })), /알 수 없는 성격 축 "용기"/)
  d = load('wishes.json'); d.wishes[1].id = d.wishes[0].id
  assert.match(errorOf(() => validateWishes(d, { axes: AXES, counters })), /id 중복/)
})

test('검증: later(지연된 결과)는 afterDays와 글이 필요하고 모르는 키는 오류', () => {
  const withLater = (later) => { const d = load('events.json'); d.events.push({ id: 'x', hook: 'birth', effects: [{ later }] }); return errorOf(() => validateEvents(d, env)) }
  assert.equal(withLater({ afterDays: 30, text: '{name}이(가) 찾아왔다.', short: 2 }), '')
  assert.equal(withLater({ afterDays: 30, text: ['하나', '둘'] }), '')
  assert.match(withLater({ text: '글' }), /later\.afterDays: 1 이상의 숫자/)
  assert.match(withLater({ afterDays: 30 }), /later\.text: 글/)
  assert.match(withLater({ afterDays: 30, text: '글', stage: 'lover' }), /알 수 없는 키 "stage"/)
  assert.match(withLater({ afterDays: 30, text: '글', short: '많이' }), /later\.short: 숫자/)
})
