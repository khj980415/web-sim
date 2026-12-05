// 일기 정리(이달의 장면, 사소한 일 한 줄 요약)와 선택 결과·지연된 결과 테스트
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createGame } from '../src/engine/engine.js'
import { digestMonths, sceneScore, minorLine } from '../src/engine/diary.js'

const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'))
const make = (o = {}) => createGame({ events: load('events.json'), milestones: load('milestones.json'), npcs: load('npcs.json'), actions: load('actions.json'), economy: load('economy.json'), seed: 5, interactive: true, mode: 'slow', ...o })
// 대기 중인 선택을 모두 고르며 n턴 진행한다 (pickBy가 없으면 첫 선택지)
function play(g, n, pickBy = (p) => p.choices[0].id) {
  const results = []
  for (let i = 0; i < n; i++) {
    const r = g.advance()
    if (r.over) break
    while (g.snapshot().pending) results.push(g.choose(pickBy(g.snapshot().pending)))
  }
  return results
}
let id = 0
const ev = (o) => ({ id: ++id, when: '1년째 1월', text: '글', tone: 'calm', ...o })

test('sceneScore: 시점 장면 > 인물 전용 > 직접 고른 일상 > 그냥 일상, 알림 줄은 0', () => {
  const marry = sceneScore(ev({ kind: 'moment', hook: 'marry' }))
  const npc = sceneScore(ev({ kind: 'event', hook: 'contact', npc: true }))
  const asked = sceneScore(ev({ kind: 'event', hook: 'contact', asked: true }))
  const plain = sceneScore(ev({ kind: 'event', hook: 'contact' }))
  assert.ok(marry > npc && npc > asked && asked > plain)
  assert.equal(sceneScore(ev({ kind: 'relation' })), 0)
  assert.equal(sceneScore(ev({ kind: 'event', text: null })), 0)
})

test('digestMonths: 한 달에 장면은 많아야 2개, 사소한 일은 한 줄로 묶인다', () => {
  const entries = [
    ev({ kind: 'moment', hook: 'marry', partnerName: '이솔' }),
    ev({ kind: 'event', hook: 'contact', npc: true, partnerName: '하람' }),
    ev({ kind: 'event', hook: 'contact', asked: true, partnerName: '미라' }),
    ev({ kind: 'relation', text: '이솔과의 관계: 배우자' }),
    ev({ kind: 'event', minor: true, partnerName: '테오', tone: 'good' }),
    ev({ kind: 'event', minor: true, partnerName: '아이코', tone: 'bad' }),
    ev({ kind: 'event', minor: true, partnerName: '테오', tone: 'good' }),
    ev({ when: '1년째 2월', kind: 'event', minor: true, partnerName: '카이' }),
  ]
  const [jan, feb] = digestMonths(entries)
  assert.equal(jan.when, '1년째 1월')
  assert.deepEqual(jan.scenes.map((e) => e.hook ?? e.kind), ['marry', 'contact'])
  assert.equal(jan.scenes[1].partnerName, '하람')
  assert.equal(jan.lines.length, 2)   // 미라(두 번째 장면 기준 미달)와 관계 알림
  assert.equal(jan.minor.items.length, 3)
  assert.equal(jan.minor.text, '테오, 아이코와 자잘한 일 3가지. 즐거운 일 2, 껄끄러운 일 1.')
  assert.equal(feb.scenes.length, 0)
  assert.equal(feb.minor.text, '카이와 자잘한 일 1가지.')
})

test('digestMonths: 첫 만남 장면이 있으면 "처음 만났다" 알림은 뺀다', () => {
  const [m] = digestMonths([ev({ kind: 'meet', text: '카이를 처음 만났다' }), ev({ kind: 'moment', hook: 'meet', partnerName: '카이' })])
  assert.equal(m.lines.length + m.scenes.length, 1)
  assert.equal(m.scenes[0].hook, 'meet')
})

test('minorLine: 이름이 많으면 "외 N명", 조사도 맞춘다', () => {
  const items = ['아이코', '미라', '클로이', '카이', '레온'].map((n) => ev({ partnerName: n, tone: 'good' }))
  assert.equal(minorLine(items), '아이코, 미라, 클로이 외 2명과 자잘한 일 5가지. 즐거운 일 5.')
})

test('실제 플레이: 사소한 일이 접혀서 한 달에 보이는 줄이 크게 준다', () => {
  const g = make(); play(g, 52)
  const feed = g.logs.filter((e) => e.text).reverse()
  const months = digestMonths(feed)
  const visible = months.reduce((a, m) => a + m.scenes.length + m.lines.length + (m.minor ? 1 : 0), 0)
  assert.ok(months.length >= 20)
  assert.ok(visible / months.length < 7, `한 달에 보이는 줄 ${(visible / months.length).toFixed(1)}`)
  assert.ok(feed.length / months.length > visible / months.length * 1.5, '묶기 전보다 확실히 적어야 함')
  assert.ok(months.every((m) => m.scenes.length <= 2))
  assert.ok(months.some((m) => m.scenes.length), '장면이 있는 달이 있어야 함')
})

test('선택 결과: choose()가 "마음 +" 같은 표시를 돌려주고 일기에도 남는다', () => {
  const g = make()
  const fb = play(g, 30).filter(Boolean).flatMap((r) => r.feedback ?? [])
  assert.ok(fb.length > 0, '결과 표시가 하나는 있어야 함')
  assert.ok(fb.some((f) => /마음 [+−]/.test(f.text)))
  assert.ok(fb.every((f) => ['good', 'bad', 'calm'].includes(f.tone)))
  assert.ok(g.logs.some((e) => e.asked && e.feedback?.length))
})

test('지연된 결과: 직접 고른 선택의 later가 나중에 그 선택을 기억한 채 돌아온다', () => {
  // later가 붙은 선택지를 우선 고른다
  const laterIds = new Set(load('events.json').events.flatMap((e) => (e.choices ?? []).filter((c) => c.effects?.some((x) => x.later)).map((c) => c.id)))
  const g = make()
  play(g, 120, (p) => (p.choices.find((c) => laterIds.has(c.id)) ?? p.choices[0]).id)
  const echoes = g.logs.filter((e) => e.kind === 'echo')
  assert.ok(echoes.length > 0, '돌아온 결과가 있어야 함')
  for (const e of echoes) {
    assert.ok(e.from && e.from.when && e.from.text, '어느 선택의 결과인지 기억해야 함')
    assert.ok(e.day > 0 && e.partnerName)
  }
  // 고른 날보다 뒤에 나온다
  const chosen = g.logs.filter((e) => e.asked && laterIds.has(e.choiceId))
  assert.ok(chosen.length >= echoes.length)
})

test('지연된 결과: 자동으로 고른 일상 선택은 화면 플레이에서 결과를 남기지 않는다', () => {
  const g = make({ cfg: { CONTACT_ASK_TURN_CHANCE: 0 } })   // 일상 이벤트는 모두 자동 선택
  play(g, 80)
  const echoes = g.logs.filter((e) => e.kind === 'echo')
  assert.ok(echoes.every((e) => e.from?.asked), '직접 고른 선택에서만 와야 함')
})

test('지연된 결과는 저장/불러오기 뒤에도 이어진다', () => {
  const laterIds = new Set(load('events.json').events.flatMap((e) => (e.choices ?? []).filter((c) => c.effects?.some((x) => x.later)).map((c) => c.id)))
  const pickBy = (p) => (p.choices.find((c) => laterIds.has(c.id)) ?? p.choices[0]).id
  const a = make(); play(a, 60, pickBy)
  const b = make({ seed: 99 }); b.importState(a.exportState())
  play(a, 60, pickBy); play(b, 60, pickBy)
  assert.deepEqual(b.logs.filter((e) => e.kind === 'echo').map((e) => e.text), a.logs.filter((e) => e.kind === 'echo').map((e) => e.text))
})
