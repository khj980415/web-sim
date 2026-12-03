import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createGame } from '../src/engine/engine.js'

const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'))
const make = (o = {}) => createGame({ events: load('events.json'), milestones: load('milestones.json'), seed: 3, ...o })

test('같은 시드는 같은 결과 (자동 모드)', () => {
  const run = () => { const g = make(); for (let i = 0; i < 300; i++) g.advance(); return JSON.stringify(g.snapshot()) }
  assert.equal(run(), run())
})

test('snapshot은 순수 JSON이다', () => {
  const g = make(); for (let i = 0; i < 40; i++) g.advance()
  const s = g.snapshot()
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s)
  assert.ok(['spring', 'summer', 'autumn', 'winter'].includes(s.season))
})

test('interactive: 선택이 나오면 시간이 멈추고, 고르면 다시 흐른다', () => {
  const g = make({ interactive: true }); let blocked = null
  for (let i = 0; i < 3000 && !blocked; i++) { const r = g.advance(); if (r.blocked) blocked = g.snapshot().pending; if (r.over) break }
  assert.ok(blocked, '선택이 한 번은 나와야 함')
  const day = g.day
  assert.equal(g.advance().blocked, true)
  assert.equal(g.day, day)
  assert.throws(() => g.choose('없는선택'), /선택지/)
  g.choose(blocked.choices[0].id)
  assert.equal(g.advance().over, false)
})

test('저장 후 불러오면 같은 미래가 이어진다', () => {
  const play = (g, n) => { for (let i = 0; i < n; i++) { const r = g.advance(); if (r.blocked) g.choose(g.snapshot().pending.choices[0].id) } }
  const a = make({ interactive: true }); play(a, 200)
  const saved = a.exportState()
  const b = make({ interactive: true, seed: 99 }); b.importState(saved)
  play(a, 200); play(b, 200)
  assert.deepEqual(b.snapshot(), a.snapshot())
})

test('포커스는 관계 id가 있어야 하고 다시 누르면 풀린다', () => {
  const g = make(); const id = g.snapshot().relations[0].id
  g.setFocus(id); assert.equal(g.snapshot().focusId, id)
  g.setFocus(id); assert.equal(g.snapshot().focusId, null)
  assert.throws(() => g.setFocus(9999), /관계가 없는/)
})

test('새 인물이 나타나고, 가까워지지 못한 사람은 떠난다 (목록 인원은 상한을 넘지 않음)', () => {
  const ms = load('milestones.json')
  const g = make(); let maxShown = 0
  for (let i = 0; i < 12 * 30; i++) { g.advance(); maxShown = Math.max(maxShown, g.snapshot().relations.filter((r) => r.stage !== 'deceased').length) }
  const s = g.snapshot()
  assert.ok(s.stats.met > 0, '새로 만난 사람이 있어야 함')
  assert.ok(s.stats.parted > 0, '멀어진 사람이 있어야 함')
  assert.ok(maxShown <= ms.social.maxActive, `곁에 있는 사람 ${maxShown}명 > 상한 ${ms.social.maxActive}`)
})

test('출생 밸런스: 40년 동안 평균 아이 수(출산+입양)가 1명 이상', () => {
  let kids = 0
  for (let seed = 1; seed <= 12; seed++) {
    const g = make({ seed, playerGender: seed % 2 ? 'F' : 'M' })
    while (g.day < 40 * 365 && !g.over) g.advance()
    const st = g.snapshot().stats; kids += st.births + (st.adopted ?? 0)
  }
  assert.ok(kids / 12 >= 1, `평균 ${kids / 12}명`)
})

test('수백 년을 흘려도 오래전에 멀어진 남은 정리되어 저장이 커지지 않는다', () => {
  const g = make({ mode: 'slow' })
  while (g.day < 150 * 365 && !g.over) g.advance()
  const st = g.exportState()
  assert.ok(st.people.length < 150, `people ${st.people.length}`)
  assert.ok(JSON.stringify(st).length < 1.5e6)
})
