// 마을 인물끼리의 관계 (data/ties.json)
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createGame } from '../src/engine/engine.js'
import { validateTies } from '../src/engine/game-data.js'

const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'))
const base = { events: load('events.json'), milestones: load('milestones.json'), npcs: load('npcs.json'), actions: load('actions.json'), economy: load('economy.json') }
const make = (o = {}) => createGame({ ...base, ties: load('ties.json'), seed: 3, ...o })
const tiesWith = (config) => { const t = load('ties.json'); Object.assign(t.config, config); return t }
// 저장 상태를 고쳐서 원하는 장면을 만든다: 이름으로 찾은 사람과 주인공의 관계를 바꾼다
function withRels(g, changes, extra = (s) => s) {
  const s = g.exportState()
  for (const [name, o] of Object.entries(changes)) {
    const p = s.people.find((x) => x.name === name)
    const r = s.rels.find((x) => x.b === p.id)
    Object.assign(r, o)
  }
  g.importState(extra(s))
  return s
}
const idOf = (g, name) => g.snapshot().relations.find((r) => r.name === name).id

test('ties.json 검증: 지금 데이터는 통과하고, 틀린 효과 키는 알려 준다', () => {
  assert.doesNotThrow(() => validateTies(load('ties.json')))
  const bad = load('ties.json')
  bad.scenes.fight.choices[0].effects.oops = 1
  assert.throws(() => validateTies(bad), /scenes\.fight\.choices\[0\] \(mediate\)\.effects: 알 수 없는 키 "oops"/)
  const noNews = load('ties.json'); delete noNews.news.dating
  assert.throws(() => validateTies(noNews), /news\.dating/)
})

test('ties.json이 없으면 예전처럼 돌아간다 (마을 관계 없음)', () => {
  const g = createGame({ ...base, seed: 3 })
  for (let i = 0; i < 200; i++) g.advance()
  const s = g.snapshot()
  assert.ok(s.relations.every((r) => r.person.ties.length === 0 && r.intros.length === 0))
  assert.ok(!g.logs.some((e) => e.kind === 'town'))
})

test('시간이 흐르면 마을 사람들끼리 친구가 되고, 다투고, 사귀고, 결혼한다', () => {
  const seen = new Set()
  for (const seed of [1, 2, 3, 4]) {
    const g = make({ seed })
    for (let i = 0; i < 30 * 12 && !g.over; i++) g.advance()
    for (const e of g.logs) if (e.kind === 'town') seen.add(e.townKind)
    for (const r of g.snapshot().relations) for (const t of r.person.ties) seen.add(`stage:${t.stage}`)
  }
  for (const k of ['friend', 'fight', 'dating', 'married']) assert.ok(seen.has(k), `${k} 소식이 한 번은 나와야 함 (본 것: ${[...seen].join(', ')})`)
})

test('마을 소식은 일기를 뒤덮지 않는다 (40년 자동, 한 해 평균 6줄 이하)', () => {
  for (const seed of [1, 2, 5]) {
    const g = make({ seed, mode: 'slow' })
    for (let i = 0; i < 40 * 26 && !g.over; i++) g.advance()
    const years = Math.max(1, g.day / 365)
    const town = g.logs.filter((e) => (e.kind === 'town' || (e.kind === 'moment' && e.personIds)) && e.text && !e.minor).length
    assert.ok(town / years <= 6, `seed ${seed}: 한 해 ${(town / years).toFixed(1)}줄`)
  }
})

test('연애 중이거나 결혼한 사람은 한 명하고만 (마을 커플이 겹치지 않음)', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const g = make({ seed })
    for (let i = 0; i < 25 * 12 && !g.over; i++) {
      g.advance()
      const s = g.snapshot()
      const partnerId = s.relations.find((r) => r.stage === 'lover' || r.stage === 'spouse')?.id
      for (const r of s.relations) {
        const couples = r.person.ties.filter((t) => t.stage === 'dating' || t.stage === 'married')
        assert.ok(couples.length <= 1, `seed ${seed}: ${r.name}의 연인이 여럿 (${couples.map((t) => t.name).join(', ')})`)
        if (r.id === partnerId) assert.equal(couples.length, 0, `seed ${seed}: 내 연인 ${r.name}이 다른 사람과 연애 중`)
      }
    }
  }
})

test('interactive: 친한 두 사람이 다투면 선택 카드가 나오고, 고른 대로 관계가 바뀐다', () => {
  const g = make({ interactive: true, ties: tiesWith({ fightPer30d: 50, sceneCooldownDays: 0, meetPer30d: 0, introducedPer30d: 0, jealousAdmirerPer30d: 0, jealousPartnerPer30d: 0 }) })
  const friend = { stage: 'friend', bond: 40, peak: 40, short: 0 }
  withRels(g, { 하람: friend, 이솔: friend }, (s) => {
    const a = s.people.find((p) => p.name === '하람').id, b = s.people.find((p) => p.name === '이솔').id
    s.ties = [{ a, b, aff: 20, stage: 'friend', since: 0, compat: 0.5, romance: false }]
    return s
  })
  let pend = null
  for (let i = 0; i < 20 && !pend; i++) { if (g.advance().blocked) { const p = g.snapshot().pending; if (p.key === 'tie') pend = p; else g.choose(p.choices[0].id) } }
  assert.ok(pend, '다툼 장면이 나와야 함')
  assert.match(pend.text, /하람과 이솔이 크게 다퉜다/)
  assert.deepEqual(pend.choices.map((c) => c.id), ['mediate', 'side_a', 'side_b', 'stay_out'])
  const before = Object.fromEntries(g.snapshot().relations.map((r) => [r.name, r.short]))
  g.choose('side_a')
  const after = Object.fromEntries(g.snapshot().relations.map((r) => [r.name, r.short]))
  assert.ok(after['하람'] > before['하람'], '편을 들어 준 사람은 기분이 좋아짐')
  assert.ok(after['이솔'] < before['이솔'], '반대편은 서운해함')
  assert.ok(g.logs.some((e) => e.choiceId === 'side_a' && /하람의 편을 들었다/.test(e.choiceText)))
})

test('소개해 주기: 친구 두 명을 이어 주면 둘 사이가 생기고, 같은 사람에게는 한동안 다시 못 한다', () => {
  const g = make({ interactive: true })
  const friend = { stage: 'friend', bond: 40, peak: 40, short: 0 }
  withRels(g, { 하람: friend, 미라: friend, 아이코: friend })
  const haram = idOf(g, '하람'), mira = idOf(g, '미라')
  const view = () => g.snapshot().relations.find((r) => r.id === haram)
  const opt = view().intros.find((o) => o.id === mira)
  assert.ok(opt && opt.ok, '하람의 카드에 미라를 소개할 수 있어야 함')
  assert.throws(() => g.act('introduce', haram, idOf(g, '테오')), /소개해 줄 수 없는/)
  const ap = g.snapshot().ap.left
  const res = g.act('introduce', haram, mira)
  assert.equal(typeof res.text, 'string')
  assert.equal(g.snapshot().ap.left, ap - 1)
  const tie = view().person.ties.find((t) => t.id === mira)
  assert.ok(tie, '하람과 미라 사이가 생겨야 함')
  const again = view().intros.find((o) => o.id === idOf(g, '아이코'))
  assert.ok(again && !again.ok && /다시 소개/.test(again.reason), '쿨다운 동안은 막힘')
})

test('마을에서 연애 중인 사람: 먼저 고백해 오지 않고, 내가 사로잡으면 원래 연인과 헤어진다', () => {
  const g = make({ interactive: true })
  const ids = {}
  withRels(g, { 하람: { stage: 'friend', bond: 60, peak: 60, short: 20, romance: true } }, (s) => {
    for (const n of ['하람', '이솔']) ids[n] = s.people.find((p) => p.name === n).id
    s.ties = [{ a: ids.하람, b: ids.이솔, aff: 80, stage: 'dating', since: 0, compat: 0.7, romance: true }]
    return s
  })
  const rel = () => g.snapshot().relations.find((r) => r.id === ids.하람)
  assert.deepEqual(rel().person.taken, { name: '이솔', stage: 'dating', stageKo: '연애 중', label: '이솔과 연애 중' })
  const conf = rel().actions.find((a) => a.id === 'confess')
  assert.ok(conf, '고백은 할 수 있음 (다만 어렵다)')
  // 사로잡는 장면: 고백이 성공할 때까지 시도한다 (쿨다운은 저장을 고쳐서 넘긴다)
  for (let i = 0; i < 60 && rel().stage === 'friend'; i++) {
    withRels(g, { 하람: { cool: {}, short: 30 } })
    try { g.act('confess', ids.하람) } catch { g.advance() }
    while (g.snapshot().pending) g.choose(g.snapshot().pending.choices[0].id)
  }
  assert.equal(rel().stage, 'lover')
  assert.equal(rel().person.taken, null, '이솔과는 헤어짐')
  assert.equal(rel().person.ties.find((t) => t.id === ids.이솔).stage, 'rival')
  assert.ok(g.logs.some((e) => e.townKind === 'stolen'))
})

test('저장 후 불러오면 마을 관계도 그대로 이어진다', () => {
  const play = (g, n) => { for (let i = 0; i < n; i++) { const r = g.advance(); if (r.blocked) g.choose(g.snapshot().pending.choices[0].id) } }
  const a = make({ interactive: true, seed: 11 }); play(a, 300)
  const saved = a.exportState()
  assert.ok(saved.ties.length > 0, '저장에 마을 관계가 들어 있어야 함')
  const b = make({ interactive: true, seed: 1 }); b.importState(saved)
  play(a, 200); play(b, 200)
  assert.deepEqual(b.snapshot(), a.snapshot())
})
