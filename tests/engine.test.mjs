import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createGame } from '../src/engine/engine.js'

const load = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'))
const make = (o = {}) => createGame({ events: load('events.json'), milestones: load('milestones.json'), npcs: load('npcs.json'), actions: load('actions.json'), economy: load('economy.json'),  wishes: load('wishes.json'), ties: load('ties.json'), seed: 3, ...o })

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
  for (let i = 0; i < 12 * 30; i++) { g.advance(); maxShown = Math.max(maxShown, g.snapshot().relations.filter((r) => r.stage !== 'deceased' && !r.fixed).length) }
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

// 선택을 모두 첫 번째로 고르며 n턴 진행
// 기다리는 선택이 있으면 모두 첫 번째로 고른다 (행동이 만남을 만들면 인물 장면이 뜰 수 있다)
const settle = (g) => { while (g.snapshot().pending) g.choose(g.snapshot().pending.choices[0].id) }
const play = (g, n) => { for (let i = 0; i < n && !g.over; i++) { const r = g.advance(); if (r.blocked) g.choose(g.snapshot().pending.choices[0].id) } }

test('주요 인물: 처음엔 arrive start만 있고, 나머지는 차례로 찾아오며, 떠나지 않는다', () => {
  const npcs = load('npcs.json').npcs
  const g = make({ interactive: true })
  assert.equal(g.snapshot().relations.filter((r) => r.fixed).length, npcs.filter((n) => (n.arrive ?? 'start') === 'start').length)
  play(g, 600)
  const s = g.snapshot()
  const fixed = s.relations.filter((r) => r.fixed)
  assert.ok(fixed.every((r) => r.stage !== 'gone'))
  assert.equal(fixed.length, npcs.length, '이웃은 목록에서 빠지지 않음 (세상을 떠나도 남음)')
})

test('행동: 한 턴에 쓸 수 있는 횟수가 있고, 쓰면 줄고, 턴이 지나면 다시 찬다', () => {
  const g = make({ interactive: true, mode: 'fast' })
  const s = g.snapshot()
  assert.equal(s.ap.left, 3)
  const target = s.relations.find((r) => r.actions.some((a) => a.id === 'talk'))
  g.act('talk', target.id); settle(g)
  assert.equal(g.snapshot().ap.left, 2)
  g.act('talk', target.id); settle(g); g.act('talk', target.id); settle(g)
  assert.throws(() => g.act('talk', target.id), /모두 썼습니다/)
  play(g, 1)
  assert.equal(g.snapshot().ap.left, 3)
})

test('행동: 조건이 안 맞으면 목록에 없고, 억지로 하면 오류', () => {
  const g = make({ interactive: true })
  const stranger = g.snapshot().relations.find((r) => r.stage === 'stranger')
  assert.ok(!stranger.actions.some((a) => a.id === 'propose'))
  assert.throws(() => g.act('propose', stranger.id), /할 수 없는/)
  assert.throws(() => g.act('없는행동', stranger.id), /알 수 없는 행동/)
})

test('고백 성공은 연인이 되고, 청혼 성공은 배우자가 된다 (stage 효과)', () => {
  // 여러 시드에서 친구가 된 사람에게 고백·청혼을 계속 시도해 본다
  let lover = false, spouse = false
  for (let seed = 1; seed <= 12 && !spouse; seed++) {
    const g = make({ interactive: true, seed })
    for (let t = 0; t < 900 && !spouse && !g.over; t++) {
      const s = g.snapshot()
      const r = s.pending ? null : s.relations.find((x) => x.actions.some((a) => a.ok && (a.id === 'confess' || a.id === 'propose')))
      if (r) {
        const a = r.actions.find((x) => x.ok && (x.id === 'confess' || x.id === 'propose'))
        g.act(a.id, r.id)
        const now = g.snapshot().relations.find((x) => x.id === r.id)?.stage
        if (now === 'lover') lover = true
        if (now === 'spouse') spouse = true
      }
      play(g, 1)
    }
  }
  assert.ok(lover, '고백 성공이 한 번은 있어야 함')
  assert.ok(spouse, '청혼 성공이 한 번은 있어야 함')
})

test('영생의 길: 직접 시작하고, 단계마다 방법을 고르는 결정이 나온다', () => {
  const g0 = make({ interactive: true })
  assert.ok(!g0.snapshot().selfActions.some((a) => a.id === 'quest'), '단서가 없으면 영생의 길은 보이지 않음')
  // 단서(unlock)를 얻은 상태로 만든다
  const st = g0.exportState()
  st.people.find((p) => p.id === st.playerId).unlocks = { quest: true }
  const g = make({ interactive: true }); g.importState(st)
  assert.ok(g.snapshot().selfActions.find((a) => a.id === 'quest' && !a.ok), '나이가 어리면 아직 못 함')
  let seen = null
  for (let i = 0; i < 2000 && !g.over && !seen; i++) {
    const s = g.snapshot()
    if (!s.pending && s.selfActions.some((a) => a.id === 'quest' && a.ok)) g.act('quest', s.player.id)
    const r = g.advance()
    if (r.blocked) {
      const p = g.snapshot().pending
      if (p.type === 'decision' && p.key === 'quest') seen = p
      else g.choose(p.choices[0].id)
    }
  }
  assert.ok(seen, '영생의 길 결정이 나와야 함')
  assert.deepEqual(seen.choices.map((c) => c.id), ['bold', 'careful', 'quit'])
  // 결정 대기 중에 저장/불러오기해도 같은 결정이 남아 있다
  const b = make({ interactive: true, seed: 77 }); b.importState(g.exportState())
  assert.deepEqual(b.snapshot().pending, g.snapshot().pending)
  g.choose('quit')
  assert.equal(g.snapshot().player.quest, null)
})

test('양육: 아이가 있으면 양육 행동으로 성격이 바뀐다', () => {
  let done = false
  for (let seed = 1; seed <= 20 && !done; seed++) {
    const g = make({ interactive: true, seed })
    for (let i = 0; i < 1500 && !g.over && !g.snapshot().parenting; i++) play(g, 1)
    const pv = g.snapshot().parenting
    if (!pv) continue
    const before = JSON.stringify(pv.child.traits)
    for (let k = 0; k < 10; k++) {
      const s = g.snapshot()
      if (!s.parenting) break
      while (g.snapshot().ap.left > 0 && !g.snapshot().pending) g.act('read', s.parenting.child.id)
      play(g, 1)
    }
    const after = g.snapshot().parenting
    if (after && JSON.stringify(after.child.traits) !== before) done = true
  }
  assert.ok(done, '양육으로 성격이 바뀐 아이가 있어야 함')
})

test('v1 저장(예전 형식)도 불러올 수 있다', () => {
  const g = make({ interactive: true }); play(g, 50)
  const s = g.exportState(); s.v = 1; delete s.actionPoints; delete s.parentFocusId
  for (const q of s.pending) delete q.type
  const b = make({ interactive: true }); b.importState(s)
  assert.equal(b.snapshot().day, g.snapshot().day)
})

test('쌍둥이: 한 번에 둘이 태어나고, 서로를 쌍둥이로 안다', () => {
  let seen = false
  for (let seed = 1; seed <= 10 && !seen; seed++) {
    const g = make({ seed, cfg: { TWIN_CHANCE: 1 } })
    while (!g.over && g.day < 40 * 365 && !g.snapshot().stats.twins) g.advance()
    const s = g.snapshot()
    if (!s.stats.twins) continue
    const kids = s.tree.children.filter((c) => c.twin)
    assert.ok(kids.length >= 2)
    const a = kids[0], b = kids.find((k) => k.name === a.twin)
    assert.ok(b && b.twin === a.name, '서로를 가리킨다')
    if (a.identical) { assert.equal(a.gender, b.gender); assert.equal(a.look, b.look) }
    seen = true
  }
  assert.ok(seen, '쌍둥이 확률 1이면 쌍둥이가 태어나야 함')
})

test('주요 인물 전용 이벤트는 그 사람에게만, once는 한 번만 나온다', () => {
  const npcOf = new Map(load('events.json').events.filter((e) => e.npc).map((e) => [e.id, e.npc]))
  const once = new Set(load('events.json').events.filter((e) => e.once).map((e) => e.id))
  const seen = {}
  for (let seed = 1; seed <= 4; seed++) {
    const names = new Map(load('npcs.json').npcs.map((n) => [n.name, n.id]))
    const g = make({ seed, onLog: (e) => {
      if (!e.eventId || !npcOf.has(e.eventId)) return
      assert.equal(names.get(e.partnerName), npcOf.get(e.eventId), `${e.eventId}가 다른 사람(${e.partnerName})에게 나옴`)
      const k = `${seed}:${e.eventId}`
      if (once.has(e.eventId)) assert.ok(!seen[k], `${e.eventId}가 두 번 나옴`)
      seen[k] = true
    } })
    while (!g.over && g.day < 20 * 365) g.advance()
  }
  assert.ok(Object.keys(seen).length > 20, '전용 이벤트가 충분히 나와야 함')
})

test('비밀: 처음엔 가려져 있고, 전용 이벤트나 깊은 유대로 알게 된다', () => {
  const g = make()
  const first = g.snapshot().relations.filter((r) => r.fixed)
  assert.ok(first.every((r) => r.person.hasSecret && r.person.secret === null))
  while (!g.over && g.day < 25 * 365) g.advance()
  const known = g.snapshot().relations.filter((r) => r.person.secret)
  assert.ok(known.length > 0)
  assert.ok(known.every((r) => !r.person.secret.includes('{me}')), '자리표시자가 남지 않음')
})

test('질문 빈도: 일상 이벤트는 한 턴에 많아야 한 번만 묻는다', () => {
  const special = new Set(load('events.json').events.filter((e) => e.npc || e.ask || (e.hook ?? 'contact') !== 'contact').map((e) => e.id))
  const g = make({ interactive: true, mode: 'slow', cfg: { CONTACT_ASK_TURN_CHANCE: 1 } })
  for (let t = 0; t < 300 && !g.over; t++) {
    g.advance()
    let everyday = 0
    while (g.snapshot().pending) {
      const p = g.snapshot().pending
      if (p.type === 'event' && !special.has(p.eventId)) everyday++
      g.choose(p.choices[0].id)
    }
    assert.ok(everyday <= 1, `한 턴에 일상 질문 ${everyday}번`)
  }
})

test('경제: 일자리에 붙으면 월급이 들어오고, 그만둘 수 있다', () => {
  const g = make({ interactive: true, mode: 'fast', cfg: {} })
  const e0 = g.snapshot().economy
  assert.equal(e0.money, load('economy.json').startMoney)
  assert.equal(e0.job, null)
  let hired = false
  for (let t = 0; t < 40 && !hired; t++) {
    const j = g.snapshot().economy.jobs.find((x) => x.ok)
    if (j && !g.snapshot().pending) hired = g.act('apply', null, j.id).success
    play(g, 1)
  }
  assert.ok(hired, '언젠가는 붙어야 함')
  settle(g)
  const e1 = g.snapshot().economy
  assert.ok(e1.job && e1.income >= e1.job.pay)
  g.act('quit')
  assert.equal(g.snapshot().economy.job, null)
})

test('경제: 사면 돈이 줄고, 선물은 주면 사라지며 취향에 따라 반응이 다르다', () => {
  const g = make({ interactive: true })
  const mira = g.snapshot().relations.find((r) => r.name === '미라')
  const m0 = g.snapshot().economy.money
  g.act('buy', null, 'freesia'); g.act('buy', null, 'fakeflowers')
  assert.equal(g.snapshot().economy.money, m0 - 3 - 2)
  assert.equal(g.snapshot().relations.find((r) => r.id === mira.id).gifts.length, 2)
  const loved = g.act('give', mira.id, 'freesia'); settle(g)
  const hated = g.act('give', mira.id, 'fakeflowers'); settle(g)
  assert.equal(loved.success, true)
  assert.equal(hated.success, false)
  assert.equal(g.snapshot().economy.inventory.length, 0)
  assert.throws(() => g.act('give', mira.id, 'freesia'), /가지고 있지 않은/)
})

test('경제: 돈이 모자라면 못 사고, 반지는 청혼에 쓰면 사라진다', () => {
  const g = make({ interactive: true, cfg: {} })
  assert.ok(!g.snapshot().economy.shop.find((x) => x.id === 'house').ok, '집은 처음엔 못 삼')
  assert.throws(() => g.act('buy', null, 'house'), /모자라요/)
  g.act('buy', null, 'ring')
  assert.equal(g.snapshot().economy.inventory.find((x) => x.id === 'ring').count, 1)
  // 연인이 생길 때까지 흘려 보고 청혼
  for (let t = 0; t < 3000 && !g.over; t++) {
    const s = g.snapshot()
    const r = !s.pending && s.relations.find((x) => x.actions.some((a) => a.id === 'propose' && a.ok))
    if (r) {
      assert.match(r.actions.find((a) => a.id === 'propose').odds, /반지 사용/)
      g.act('propose', r.id)
      assert.ok(!g.snapshot().economy.inventory.some((x) => x.id === 'ring'), '쓰면 사라짐')
      return
    }
    play(g, 1)
  }
  assert.fail('청혼할 기회가 와야 함')
})

test('경제: 자동 진행에서도 돈이 오가고 돈 이벤트가 일어난다', () => {
  let moneyEvents = 0
  const g = make({ seed: 5, onLog: (e) => { if (e.hook === 'life' || e.hook === 'work') moneyEvents++ } })
  while (!g.over && g.day < 15 * 365) g.advance()
  const e = g.snapshot().economy
  assert.ok(e.job, '봇은 일을 구함')
  assert.notEqual(e.money, load('economy.json').startMoney)
  assert.ok(moneyEvents > 5)
})

// ---------- 인생 목표 (소원) ----------
const wishData = (wishes, settings = {}) => ({ settings: { maxActive: 3, spawnPer30d: 0.12, startCount: 1, expireDays: 3650, retryDays: 365, ...settings }, wishes })
const W = (o) => ({ label: '테스트 소원', desc: '설명', doneText: '이루었다', age: [0, 200], ...o })

test('소원: 시작할 때 품고 있고, 화면 데이터에 나온다', () => {
  const g = make({ interactive: true })
  const w = g.snapshot().wishes
  assert.equal(w.active.length, load('wishes.json').settings.startCount)
  assert.ok(w.active.every((a) => a.label && a.desc && a.yearsLeft > 0))
  assert.deepEqual(w.done, [])
})

test('소원: 떠오르면 품을지 묻고, 품으면 목록에 들어간다', () => {
  const g = make({ interactive: true, wishes: wishData([W({ id: 'a', goal: { 'did:work': { gte: 99 } } }), W({ id: 'b', goal: { 'did:work': { gte: 99 } } })], { spawnPer30d: 1 }) })
  let card = null
  for (let i = 0; i < 200 && !card; i++) {
    const r = g.advance()
    if (r.blocked) { const p = g.snapshot().pending; if (p.key === 'wish') card = p; else g.choose(p.choices[0].id) }
  }
  assert.ok(card, '소원 카드가 나와야 함')
  assert.match(card.title, /마음속 소원/)
  g.choose('keep')
  assert.equal(g.snapshot().wishes.active.length, 2)
})

test('소원: 이루면 기록과 보상이 남는다', () => {
  const g = make({ wishes: wishData([W({ id: 'rich', when: { money: { lt: 400 } }, goal: { money: { gte: 400 } }, reward: { traits: { 계획성: 1 } } })], { spawnPer30d: 0.01 }) })
  const before = g.snapshot().player.traits.find((t) => t.axis === '계획성').value
  assert.deepEqual(g.snapshot().wishes.active.map((w) => w.id), ['rich'])
  assert.deepEqual(g.snapshot().wishes.active[0].progress, { now: 300, target: 400 })
  for (let i = 0; i < 600 && !g.snapshot().wishes.done.length; i++) g.advance()
  const s = g.snapshot()
  assert.equal(s.wishes.done[0].id, 'rich')
  assert.equal(s.wishes.active.length, 0)
  assert.equal(s.stats.wishes, 1)
  assert.equal(s.player.traits.find((t) => t.axis === '계획성').value, Math.min(10, before + 1))
  assert.ok(g.logs.some((e) => e.kind === 'wish' && e.tone === 'good'))
  assert.ok(g.personLog(s.player.id).some((l) => l.type === 'wish' && /이룸/.test(l.text)))
})

test('소원: did 조건은 소원이 생긴 뒤의 행동만 센다', () => {
  const g = make({ interactive: true, wishes: wishData([W({ id: 'talk2', goal: { 'did:talk': { gte: 2 } } })]) })
  const talkable = () => g.snapshot().relations.find((r) => r.actions.some((a) => a.id === 'talk' && a.ok))
  let done = false
  for (let i = 0; i < 400 && !done; i++) {
    const r = talkable()
    if (r && g.snapshot().ap.left > 0 && !g.snapshot().pending) g.act('talk', r.id)
    done = g.snapshot().wishes.done.length > 0
    if (!done) { const a = g.advance(); if (a.blocked) g.choose(g.snapshot().pending.choices[0].id) }
  }
  assert.ok(done, '안부를 두 번 성공하면 이루어져야 함')
})

test('소원: 기간이 지나면 흐려지고, 내려놓을 수도 있다', () => {
  const never = { 'did:work': { gte: 99 } }
  const g = make({ wishes: wishData([W({ id: 'short', goal: never, expireDays: 60 })], { spawnPer30d: 0.001 }) })
  for (let i = 0; i < 4; i++) g.advance()
  assert.equal(g.snapshot().wishes.active.length, 0)
  assert.ok(g.logs.some((e) => e.kind === 'wish' && /흐려졌다/.test(e.text)))

  const h = make({ wishes: wishData([W({ id: 'x', goal: never })]) })
  assert.throws(() => h.dropWish('없는소원'), /품고 있는 소원이 아닙니다/)
  h.dropWish('x')
  assert.equal(h.snapshot().wishes.active.length, 0)
})

test('소원: 저장 후 불러와도 품은 소원과 행동 횟수가 이어진다', () => {
  const a = make({ interactive: true }); for (let i = 0; i < 60; i++) { const r = a.advance(); if (r.blocked) a.choose(a.snapshot().pending.choices[0].id) }
  const b = make({ interactive: true, seed: 7 }); b.importState(a.exportState())
  assert.deepEqual(b.snapshot().wishes, a.snapshot().wishes)
  const old = a.exportState(); for (const p of old.people) { delete p.wishes; delete p.counts }   // 소원이 생기기 전 저장
  const c = make({ interactive: true }); c.importState(old)
  assert.deepEqual(c.snapshot().wishes.active, [])
})

// ---------- 후계자 플레이 ----------
// 저장 상태를 고쳐서 "곧 세상을 떠날 주인공 + 어른이 된 자녀"를 만든다
function heirSetup(o = {}) {
  const g0 = make({ interactive: true }); play(g0, 24); settle(g0)
  const st = g0.exportState()
  const me = st.people.find((p) => p.id === st.playerId)
  me.born = st.day - (o.age ?? 110) * 365
  me.money = 1000
  if (o.immortal) me.immortal = true
  const kid = (name, age, extra = {}) => {
    const p = { id: st.nextId++, name, born: st.day - age * 365, frozenDays: 0, immortal: false, genes: me.genes, traits: { ...me.traits }, inherited: null, gender: 'F', innate: false, quest: null, conv: null, gen: 2, parents: [me.id], status: 'independent', married: false, kids: 0, log: [], stageLabel: null, ...extra }
    st.people.push(p); return p
  }
  const heir = o.noKids ? null : kid('이음', 30, o.heir ?? {})
  const live = st.rels.filter((r) => ['acquaintance', 'friend', 'stranger'].includes(r.stage))
  const friend = live[0], foe = live[1]
  Object.assign(friend, { stage: 'friend', bond: 50, peak: 50 })
  Object.assign(foe, { stage: 'estranged', bond: 10, peak: 60, resent: { [me.id]: 40, [foe.b]: 50 } })
  return { st, me, heir, friendId: friend.b, foeId: foe.b, kid }
}
const untilSuccession = (g) => {
  for (let i = 0; i < 400 && !g.over; i++) {
    const p = g.snapshot().pending
    if (p?.key === 'succession') return p
    if (p) g.choose(p.choices[0].id); else g.advance()
  }
  return null
}

test('후계자: 주인공이 떠나면 어른이 된 자녀를 골라 이어 가고, 인연·원한·유산을 물려받는다', () => {
  const { st, me, heir, friendId, foeId } = heirSetup()
  const g = make({ interactive: true, seed: 5 }); g.importState(st)
  const card = untilSuccession(g)
  assert.ok(card, '뒤를 이을 사람을 묻는 카드가 나와야 함')
  assert.equal(g.over, false)
  assert.deepEqual(card.choices.map((c) => c.id), [`heir_${heir.id}`, 'end'])
  // 고르기 전에 저장/불러오기해도 같은 카드가 남는다
  const b = make({ interactive: true, seed: 9 }); b.importState(g.exportState())
  assert.deepEqual(b.snapshot().pending, g.snapshot().pending)

  g.choose(`heir_${heir.id}`)
  const s = g.snapshot()
  assert.equal(s.player.id, heir.id)
  assert.equal(s.generation, 2)
  assert.deepEqual(s.lineage, [me.name, '이음'])
  assert.equal(s.tree.id, me.id, '가계도는 처음 주인공부터')
  const friend = s.relations.find((r) => r.id === friendId)
  assert.ok(friend && friend.bond < 50 && friend.bond >= 20, `물려받은 인연은 줄어든 유대로 이어진다 (${friend?.bond})`)
  const foe = s.relations.find((r) => r.id === foeId)
  assert.equal(foe.stage, 'estranged', '원한도 물려받는다')
  assert.ok(foe.resent > 0 && foe.resent <= 30)
  assert.ok(s.economy.money >= 900, `유산 (${s.economy.money})`)
  assert.equal(g.advance().over, false)
  assert.ok(g.personLog(heir.id).some((l) => l.type === 'heir'))
})

test('후계자: 어른이 된 자녀가 없거나 마치기로 하면 이야기가 끝난다', () => {
  const a = heirSetup({ noKids: true })
  const g = make({ interactive: true }); g.importState(a.st)
  assert.equal(untilSuccession(g), null)
  assert.equal(g.over, true)

  const b = heirSetup()
  const h = make({ interactive: true }); h.importState(b.st)
  untilSuccession(h)
  h.choose('end')
  assert.equal(h.over, true)
  assert.equal(h.snapshot().player.id, b.me.id)
})

test('후계자: 따로 살며 결혼한 자녀는 배우자와 어린 아이들을 데리고 온다', () => {
  const { st, heir, kid } = heirSetup({ heir: { married: true, kids: 1 } })
  const gc = kid('손주', 5, { gen: 3, parents: [heir.id] })
  const g = make({ interactive: true }); g.importState(st)
  untilSuccession(g)
  g.choose(`heir_${heir.id}`)
  const s = g.snapshot()
  const sp = s.relations.find((r) => r.stage === 'spouse')
  assert.ok(sp, '배우자가 생긴다')
  const c = s.tree.children.find((x) => x.id === heir.id).children.find((x) => x.id === gc.id)
  assert.equal(c.status, 'resident', '어린 아이는 함께 산다')
  assert.ok(c.parents.includes(sp.id))
})

test('후계자: 영생자는 스스로 물러나며 뒤를 넘길 수 있고, 그만둘 수도 있다', () => {
  const { st, me, heir } = heirSetup({ age: 40, immortal: true })
  const g = make({ interactive: true }); g.importState(st)
  const retire = g.snapshot().selfActions.find((a) => a.id === 'retire')
  assert.ok(retire?.ok, '물러나기 행동이 보인다')
  const ap = g.snapshot().ap.left
  g.act('retire', me.id)
  assert.deepEqual(g.snapshot().pending.choices.map((c) => c.id), [`heir_${heir.id}`, 'stay'])
  g.choose('stay')
  assert.equal(g.snapshot().ap.left, ap, '그만두면 시간을 돌려받는다')
  g.act('retire', me.id)
  g.choose(`heir_${heir.id}`)
  const s = g.snapshot()
  assert.equal(s.player.id, heir.id)
  const old = s.tree
  assert.equal(old.status, 'departed')
  assert.equal(old.statusKo, '세상 뒤편')
  assert.equal(old.immortal, true)
})

test('후계자: 자동 진행에서는 알아서 이어 간다', () => {
  const { st, heir } = heirSetup()
  const g = make({ seed: 4 }); g.importState(st)
  for (let i = 0; i < 300 && g.snapshot().generation === 1; i++) g.advance()
  assert.equal(g.snapshot().player.id, heir.id)
  assert.equal(g.over, false)
})

test('후계자: 여러 세대를 이어 가도 저장이 커지지 않는다', () => {
  // 세대가 바뀌는지는 난수에 달려 있어서(기능이 늘면 같은 시드라도 흐름이 달라진다) 세대가 바뀐 시드를 찾아서 본다
  let found = null
  for (let seed = 1; seed <= 12 && !found; seed++) {
    const g = make({ seed, mode: 'fast' })
    while (g.day < 250 * 365 && !g.over) g.advance()
    if (g.snapshot().generation >= 2) found = g
  }
  assert.ok(found, '250년 안에 세대가 바뀐 시드가 하나는 있어야 함')
  const st = found.exportState()
  assert.ok(st.people.length < 150, `people ${st.people.length}`)
})
