import { matches, pickText, validateEvents, validateMilestones } from './game-data.js'

// engine.js — 생애 시뮬레이션 엔진 (관계 · 유전 · 가계도)
// Node(CLI)와 브라우저(Vue/Phaser)에서 모두 쓰도록 파일 읽기, DOM, console에 의존하지 않는다.
//   const game = createGame({ events, milestones, seed, mode, playerGender, playerName, interactive, onLog })
//   game.advance()   한 턴을 진행한다 (interactive이고 선택이 대기 중이면 { blocked: true })
//   game.choose(id)  대기 중인 선택지를 고른다
//   game.snapshot()  화면에 그릴 수 있는 현재 상태 (순수 JSON)
//   game.exportState() / game.importState(state)  저장과 불러오기
// 이벤트와 마일스톤은 호출하는 쪽이 JSON을 읽어서 넘겨 준다 (data/events.json, data/milestones.json).
export function createGame(opts) {
const { seed: SEED = 1, mode: MODE = 'fast', playerGender = 'F', playerName = '주인공', interactive = false, onLog = null } = opts

// ===================== 설정 (숫자만 바꿔서 느낌을 조절) =====================
const CFG = {
  MODES: { fast: 30, slow: 14 },   // 한 턴이 며칠인지
  DIRECTOR: 1.0,                   // 정서 곡선 감독 강도 (0이면 끔)
  NEG_WEIGHT: 0.75,                // 나쁜 사건의 기본 비중
  SHORT_KEEP_PER_DAY: 0.9,         // 단기 값이 하루 뒤에도 남는 비율
  SETTLE_PER_DAY: 0.0075,          // 단기 → 장기 침전 속도
  IDLE_DECAY_PER_DAY: 0.0008,      // 접촉이 없어도 서서히 줄어드는 유대
  COMPAT_DRIFT: 0.012,             // 전반적인 궁합이 유대에 주는 하루당 영향
  RESENT_DECAY_PER_DAY: 0.0015,    // 앙금이 줄어드는 속도
  RECONCILE_BELOW: 22,             // 앙금이 이 값 밑이어야 재회 가능
  RECONCILE_CHANCE_PER_30D: 0.10,
  INHERIT_CHANCE: 0.5,             // 성격 축 하나가 부모를 닮을 확률
  MUTATION: 0.02,                  // 외모 돌연변이 확률
  PREGNANCY_DAYS: 270,
  PREGNANCY_CHANCE_PER_30D: 0.10,
  ADULT_AGE: 18,
  CHILD_IMMORTAL_CHANCE: 0.6,      // (시뮬레이션용) 성인이 된 아이를 전환시킬 확률. 실제 게임에서는 플레이어의 선택
  PLAYER_GENDER: playerGender,                       // 'F' 또는 'M'
  QUEST_START_PER_YEAR: 0.08,      // (시뮬레이션용) 영생의 길을 찾기 시작할 연간 확률. 실제 게임에서는 플레이어가 시작
  CONVERT_START_PER_YEAR: 0.3,     // (시뮬레이션용) 영생자가 배우자 전환 의식을 시작할 연간 확률
  FERTILE_MIN: 19,                 // 임신 가능 나이 (영생자도 노화가 멈춘 나이가 이 범위면 계속 임신 가능)
  FERTILE_MAX: 50,
  CONTACT_BUDGET_PER_30D: 12,      // 한 달에 사람을 만날 수 있는 총 횟수. 곁에 사람이 많으면 한 사람당 만나는 횟수가 줄어든다
  ADOPT_CHANCE_PER_30D: 0.025,      // 아이를 낳을 수 없는 부부(동성, 가임 나이 밖)가 아이를 입양할 확률
  ADOPT_MAX_AGE: 60,               // 입양을 생각하는 부모의 나이 상한 (영생자는 멈춘 나이 기준)
  NPC_LOG_KEEP: 40,                // 가족이 아닌 사람의 생애 기록은 최근 N개만 남긴다 (저장 크기 관리)
}
let DT = CFG.MODES[MODE]
if (!DT) throw new Error('mode는 fast 또는 slow')
let curMode = MODE

// ===================== 난수 / 유틸 =====================
let rngState = SEED | 0
function rand() {
  rngState = (rngState + 0x6D2B79F5) | 0
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const chance = (p) => rand() < p
const pick = (arr) => arr[Math.floor(rand() * arr.length)]
const randInt = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1))
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const perTurn = (p30) => 1 - Math.pow(1 - p30, DT / 30)          // 30일 확률 → 턴당 확률
const perTurnAnnual = (q) => 1 - Math.pow(1 - q, DT / 365)       // 연간 확률 → 턴당 확률

// ===================== 시간 / 로그 =====================
let day = 0
const fmt = () => `${Math.floor(day / 365) + 1}년째 ${Math.min(12, Math.floor((day % 365) / 30.42) + 1)}월`

// "이솔와(과)" → "이솔과" 처럼 받침에 맞춰 조사를 고쳐 준다
const hasBatchim = (ch) => { const c = ch.charCodeAt(0); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 !== 0 }
const JOSA = { '와(과)': ['와', '과'], '이(가)': ['가', '이'], '은(는)': ['는', '은'], '을(를)': ['를', '을'], '(으)로': ['로', '으로'] }
const fixJosa = (s) => s.replace(/([가-힣]+)(와\(과\)|이\(가\)|은\(는\)|을\(를\)|\(으\)로)/g,
  (m, w, j) => {
    const last = w[w.length - 1]
    const ieung = j === '(으)로' && (last.charCodeAt(0) - 0xAC00) % 28 === 8   // ㄹ 받침은 "로"
    return w + JOSA[j][hasBatchim(last) && !ieung ? 1 : 0]
  })

const logs = []
let logSeq = 0
function emit(e) {
  const entry = { id: ++logSeq, day, when: fmt(), ...e }
  logs.push(entry)
  if (logs.length > 2000) logs.shift()
  onLog?.(entry)
  return entry
}
// 화면용 문장: 앞의 이모지와 숫자가 든 괄호(디버그 수치)를 떼어 낸다
const EMOJI_LEAD = /^[\p{Extended_Pictographic}\u200d\uFE0F\s]+/u
const cleanUi = (m) => m.replace(EMOJI_LEAD, '').replace(/\s*\([^)]*\d[^)]*\)/g, '').trim()
const KIND_BY_EMOJI = { '🌱': 'meet', '🍃': 'parted', '💬': 'relation', '🍂': 'cooled', '💔': 'loss', '🤝': 'reunion', '✨': 'immortal', '🧬': 'immortal', '📜': 'quest', '🤰': 'pregnancy', '👶': 'birth', '🍼': 'birth', '🚪': 'independent', '🧳': 'departed', '💍': 'married', '👨': 'family' }
const GOOD_KINDS = new Set(['meet', 'relation', 'reunion', 'immortal', 'pregnancy', 'birth', 'married'])
const BAD_KINDS = new Set(['loss', 'cooled', 'departed', 'death'])
const QUIET_KINDS = new Set(['quest', 'system'])
function kindOf(m) {
  const first = String.fromCodePoint(m.trimStart().codePointAt(0))
  if (first === '\u{1F56F}') return m.includes('세상을 떠났다') ? 'death' : 'quest'
  return KIND_BY_EMOJI[first] ?? 'system'
}
// say(문장, 화면용 문장?, 추가 정보?)  화면용 문장이 null이면 화면에는 내보내지 않는다
function say(m, ui, extra = {}) {
  const kind = extra.kind ?? kindOf(m)
  return emit({
    kind, line: `[${fmt()}] ${fixJosa(m)}`, text: ui === null ? null : fixJosa(ui ?? cleanUi(m)),
    tone: GOOD_KINDS.has(kind) ? 'good' : BAD_KINDS.has(kind) ? 'bad' : 'calm', notable: !QUIET_KINDS.has(kind), ...extra,
  })
}
const note = (p, type, text) => {
  p.log.push({ day, when: fmt(), type, text: fixJosa(text) })
  if (p.status === 'npc' || p.status === 'departed') { if (p.log.length > CFG.NPC_LOG_KEEP) p.log.splice(0, p.log.length - CFG.NPC_LOG_KEEP) }
}

// ===================== 성격 =====================
const AXES = ['사교성', '다정함', '계획성', '안정성', '호기심', '친밀욕구']
const randAxis = () => clamp(Math.round((rand() + rand() + rand() - 1.5) * 8), -10, 10)
const randomTraits = () => Object.fromEntries(AXES.map((a) => [a, randAxis()]))

function inheritTraits(m, f) {
  const traits = {}, src = {}
  for (const ax of AXES) {
    if (chance(CFG.INHERIT_CHANCE)) {
      const parent = pick([m, f])
      traits[ax] = clamp(parent.traits[ax] + randInt(-2, 2), -10, 10)
      src[ax] = parent.name ?? '?'
    } else {
      traits[ax] = randAxis()
      src[ax] = null
    }
  }
  return { traits, src }
}
const traitStr = (p) =>
  AXES.map((a) => [a, p.traits[a]]).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 3)
    .map(([a, v]) => `${a}${v > 0 ? '+' : ''}${v}`).join(' ')

// ===================== 외모 유전 =====================
const HAIR = ['silver', 'black', 'brown', 'red', 'blonde']   // 앞쪽이 우성 (silver는 돌연변이로만 생김)
const EYE = ['violet', 'brown', 'green', 'blue']
const HAIR_KO = { silver: '은발', black: '흑발', brown: '갈색 머리', red: '붉은 머리', blonde: '금발' }
const EYE_KO = { violet: '보랏빛 눈', brown: '갈색 눈', green: '녹색 눈', blue: '푸른 눈' }
const HAIR_POOL = ['black', 'black', 'black', 'black', 'brown', 'brown', 'brown', 'red', 'blonde', 'blonde']
const EYE_POOL = ['brown', 'brown', 'brown', 'brown', 'brown', 'green', 'green', 'blue', 'blue', 'blue']
const dominant = (alleles, order) => [...alleles].sort((x, y) => order.indexOf(x) - order.indexOf(y))[0]

const randomGenes = () => ({
  hair: [pick(HAIR_POOL), pick(HAIR_POOL)],
  eye: [pick(EYE_POOL), pick(EYE_POOL)],
  skin: clamp(rand() * 0.9 + 0.05, 0, 1),
})
function inheritGenes(m, f) {
  const g = {
    hair: [pick(m.genes.hair), pick(f.genes.hair)],
    eye: [pick(m.genes.eye), pick(f.genes.eye)],
    skin: clamp((m.genes.skin + f.genes.skin) / 2 + (rand() - 0.5) * 0.2, 0, 1),
  }
  if (chance(CFG.MUTATION)) g.hair[randInt(0, 1)] = 'silver'
  if (chance(CFG.MUTATION)) g.eye[randInt(0, 1)] = 'violet'
  return g
}

// ===================== 사람 =====================
const g = (p) => (p.gender === 'F' ? '♀' : '♂')
let nextId = 1
const people = new Map()
// 나이: (오늘 - 출생일 - 동결된 일수). 영생자는 매 턴 frozenDays가 늘어서 나이가 멈추고,
// 영생이 풀리면 frozenDays 증가가 멈춰서 "멈췄던 나이부터" 다시 늙기 시작한다.
const ageOf = (p) => Math.floor((day - p.born - p.frozenDays) / 365)
const lifeYears = (p) => Math.floor((day - p.born) / 365)

function look(p) {
  const age = p.diedAge ?? ageOf(p)
  let hair = HAIR_KO[dominant(p.genes.hair, HAIR)]
  if (age >= 70) hair = '백발'
  else if (age >= 55) hair = `희끗희끗한 ${hair}`
  const eye = EYE_KO[dominant(p.genes.eye, EYE)]
  const skin = ['매우 밝은', '밝은', '중간 톤의', '어두운', '짙은'][Math.min(4, Math.floor(p.genes.skin * 5))]
  return `${hair}, ${eye}, ${skin} 피부`
}

function makePerson(o) {
  const p = {
    id: nextId++, name: o.name, born: o.born, frozenDays: 0, immortal: false,
    genes: o.genes, traits: o.traits, inherited: o.inherited ?? null,
    gender: o.gender, innate: false, quest: null, conv: null, gen: o.gen ?? 1, parents: o.parents ?? [],
    status: o.status ?? 'npc', married: false, kids: 0, log: [], stageLabel: null,
  }
  people.set(p.id, p)
  return p
}

// ===================== 관계 =====================
const STAGES = ['stranger', 'acquaintance', 'friend', 'lover', 'spouse']
const STAGE_IDX = Object.fromEntries(STAGES.map((s, i) => [s, i]))
const STAGE_KO = { stranger: '처음 만난 사이', acquaintance: '지인', friend: '친구', lover: '연인', spouse: '배우자', estranged: '단절', deceased: '사별', gone: '멀어짐' }
const CONTACT_PER_30D = { stranger: 1.5, acquaintance: 2, friend: 2.5, lover: 3.5, spouse: 3.5 }

// 이벤트와 마일스톤은 JSON 데이터에서 읽고, 불러오는 즉시 검증한다 (오타가 있으면 어디가 틀렸는지 알려 준다).
const ED = validateEvents(opts.events, { axes: AXES, stages: STAGES })
const EVENTS = ED.events
const NAMED = ED.conditions                                   // 이름 붙인 조건 (events.json의 conditions)
const EVENT_BY_ID = new Map(EVENTS.map((e) => [e.id, e]))
const MS = validateMilestones(opts.milestones, { axes: AXES, stages: STAGES })
const SLOTS = MS.immortality.slots
const SOCIAL = MS.social ?? { maxActive: 3, meetPer30d: 0, names: [], drift: [] }   // social이 없으면 예전처럼 고정 인물만
const fit = (rule, a, b) =>
  rule === 'similar' ? 1 - Math.abs(a - b) / 20 :
  rule === 'higher' ? (a + b + 20) / 40 :
  (Math.min(a, b) + 10) / 20

function eventDelta(ev, A, B) {
  if (!ev.base) return 0   // base가 없는 이벤트(연결 이벤트, 시점 훅)는 효과(effects)와 선택지로만 영향을 준다
  const f =ev.axes.reduce((s, ax) => s + fit(ev.rule, A.traits[ax], B.traits[ax]), 0) / ev.axes.length
  const mult = ev.base > 0 ? 0.4 + 1.2 * f : 1.6 - 1.2 * f   // 궁합이 좋으면 좋은 일은 크고 나쁜 일은 작게
  return ev.base * mult
}

let tone = 0   // 최근 정서 곡선 (-1 힘든 시기 ~ +1 좋은 시기). 감독 로직이 이벤트 가중치를 조절한다.
function pickEvent(r) {
  if (r.queued && day >= r.queued.due) {   // 이전 선택이 연결해 둔 다음 이벤트가 있고 때가 되었으면 먼저 나온다
    const next = EVENT_BY_ID.get(r.queued.id)
    r.queued = null
    if (next) return next
  }
  const si = STAGE_IDX[r.stage]
  const ctx = relCtx(r)
  const pool = EVENTS.filter((e) => (e.hook ?? 'contact') === 'contact' && !e.chainOnly &&
    si >= STAGE_IDX[e.minStage ?? 'stranger'] && matches(e.when, ctx, NAMED))
  const weights = pool.map((e) =>
    (e.weight ?? 1) * (e.base < 0 ? CFG.NEG_WEIGHT : 1) *
    clamp(e.base > 0 ? 1 - CFG.DIRECTOR * tone : 1 + CFG.DIRECTOR * tone, 0.3, 2.5))
  let t = rand() * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < pool.length; i++) { t -= weights[i]; if (t <= 0) return pool[i] }
  return pool[pool.length - 1]
}

const rels = []
let focusId = null                    // 플레이어가 "함께 시간을 보내기로" 정한 사람 (없으면 모두에게 고르게)
const focusMul = (B) => (focusId == null ? 1 : B.id === focusId ? 1.8 : 0.6)
const other = (r) => people.get(r.a === player.id ? r.b : r.a)
// 시간 배분: 사람마다 만나고 싶은 횟수(단계·연인 유무·함께 보내기)를 구하고, 합이 예산을 넘으면 모두 같은 비율로 줄인다
// 연인·배우자는 예산에서 먼저 챙기고, 나머지 사람들이 남은 시간을 나눠 쓴다
const contactWant = (r, partner) => CONTACT_PER_30D[r.stage] * (partner && partner !== r ? 0.5 : 1) * focusMul(other(r))
let contactScale = 1
function planContacts() {
  const partner = partnerRel()
  const others = rels.filter((r) => r !== partner && CONTACT_PER_30D[r.stage] !== undefined).reduce((a, r) => a + contactWant(r, partner), 0)
  const left = Math.max(CFG.CONTACT_BUDGET_PER_30D * 0.4, CFG.CONTACT_BUDGET_PER_30D - (partner ? contactWant(partner, partner) : 0))
  contactScale = others > left ? left / others : 1
}
const partnerRel = () => rels.find((r) => r.stage === 'lover' || r.stage === 'spouse')
// 두 사람의 전반적인 궁합 (0~1). 낮으면 시간이 지날수록 서서히 멀어진다.
const HIGHER_AXES = ['다정함', '안정성']
function overallCompat(a, b) {
  const fs = AXES.map((ax) => fit(HIGHER_AXES.includes(ax) ? 'higher' : 'similar', a.traits[ax], b.traits[ax]))
  return fs.reduce((x, y) => x + y, 0) / fs.length
}
function makeRel(a, b) {
  const r = {
    a: a.id, b: b.id, since: day, short: 0, bond: 0, peak: 0, stage: 'stranger', romance: chance(0.75), flags: {}, queued: null,
    compat: overallCompat(a, b), resent: { [a.id]: 0, [b.id]: 0 },
  }
  rels.push(r)
  return r
}

const stats = { met: 0, parted: 0, converted: 0, innate: 0, pos: 0, neg: 0, estranged: 0, reconciled: 0, births: 0, deaths: 0, immortal: 0, independent: 0 }

// ---------- 이벤트 실행: 조건 컨텍스트, 시점 훅, 선택지와 결과 ----------
function relCtx(r) {
  return r
    ? { short: r.short, bond: r.bond, peak: r.peak, mood: r.short, romance: r.romance, noPartner: !partnerRel(), flags: r.flags }
    : { short: 0, bond: 0, peak: 0, mood: 0, romance: false, noPartner: !partnerRel(), flags: {} }
}
function pickWeighted(list, weightOf) {
  const ws = list.map(weightOf)
  let t = rand() * ws.reduce((a, b) => a + b, 0)
  for (let i = 0; i < list.length; i++) { t -= ws[i]; if (t <= 0) return list[i] }
  return list[list.length - 1]
}
const evStats = { chosen: 0 }
function applyEffects(effects, r) {
  if (!r) return
  for (const e of effects ?? []) {
    if (e.short !== undefined) r.short = clamp(r.short + e.short, -100, 100)
    if (e.bond !== undefined) r.bond = clamp(r.bond + e.bond, 0, 100)
    if (e.setFlag) r.flags[e.setFlag] = true
    if (e.clearFlag) delete r.flags[e.clearFlag]
    if (e.next) r.queued = { id: e.next, due: day + (e.afterDays ?? 0) }
  }
}
const pendingQueue = []   // 플레이어의 선택을 기다리는 이벤트 (interactive 모드)
function renderText(text, r, extra = {}) {
  const t = (text ?? '')
    .replace(/\{name\}/g, r ? other(r).name : '')
    .replace(/\{me\}/g, player.name)
    .replace(/\{child\}/g, extra.child?.name ?? '')
  return fixJosa(t)
}
const shortSum = (effects) => (effects ?? []).reduce((a, e) => a + (e.short ?? 0), 0)
function logEvent(ev, r, picked, extra) {
  const ctx = relCtx(r)
  const body = renderText(pickText(ev.text, ctx, NAMED), r, extra)
  const pickedText = picked ? renderText(pickText(picked.text, ctx, NAMED), r, extra) : ''
  const hook = ev.hook ?? 'contact'
  const total = (extra.delta ?? 0) + shortSum(ev.effects) + shortSum(picked?.effects)
  const txt = pickedText || body
  emit({
    kind: hook === 'contact' ? 'event' : 'moment', verboseOnly: true,
    line: fixJosa(`[${fmt()}] 🎭 ${ev.id}${picked ? ` → ${picked.id}` : ''}${r ? ` (${other(r).name})` : ''}${txt ? `: ${txt}` : ''}`),
    eventId: ev.id, hook, partnerId: r ? other(r).id : null, partnerName: r ? other(r).name : null,
    text: body, choiceId: picked?.id ?? null, choiceText: pickedText,
    tone: total > 1.5 ? 'good' : total < -1.5 ? 'bad' : 'calm',
    minor: hook === 'contact' && !picked && Math.abs(extra.delta ?? 0) < 6,
    notable: hook !== 'contact' || !!picked,
  })
}
// 이벤트 하나를 실행한다. 선택지가 있으면
//   - 자동 모드(기본): 주인공 성격에 따른 가중치로 하나를 고른다 (플레이어 대신 고르는 봇, 시뮬레이션과 CLI용)
//   - interactive: 대기열에 넣고 플레이어가 game.choose()로 고를 때까지 시간을 멈춘다
function runEvent(ev, r, extra = {}) {
  const ctx = relCtx(r)
  applyEffects(ev.effects, r)
  const avail = (ev.choices ?? []).filter((c) => matches(c.when, ctx, NAMED))
  if (avail.length && interactive) { pendingQueue.push({ ev, r, avail, extra }); return }
  let picked = null
  if (avail.length) {
    picked = pickWeighted(avail, (c) => (c.weight ?? 1) *
      (c.weightBy ?? []).reduce((m, wb) => m * Math.max(0.1, 1 + (wb.per * player.traits[wb.axis]) / 10), 1))
    applyEffects(picked.effects, r)
    evStats.chosen++
  }
  logEvent(ev, r, picked, extra)
}
// 이름 붙은 시점(결혼, 출생, 독립, 단절, 재회)에 맞는 이벤트를 풀에서 하나 뽑아 실행한다 (CK3의 on_action 방식).
function fireHook(name, r, extra = {}) {
  const ctx = relCtx(r)
  const pool = EVENTS.filter((e) => e.hook === name && matches(e.when, ctx, NAMED))
  if (!pool.length) return
  const ev = pickWeighted(pool, (e) => e.weight ?? 1)
  if (r && ev.base) r.short = clamp(r.short + eventDelta(ev, player, other(r)), -100, 100)
  runEvent(ev, r, extra)
}

function setStage(r, s) {
  r.stage = s
  if (STAGE_IDX[s] >= STAGE_IDX.friend) {
    const B = other(r)
    say(`💬 ${B.name}와(과)의 관계: ${STAGE_KO[s]}  (유대 ${r.bond.toFixed(0)})`)
    note(player, 'relation', `${B.name}: ${STAGE_KO[s]}`)
    note(B, 'relation', `주인공: ${STAGE_KO[s]}`)
  }
}

function updateRel(r) {
  const A = player, B = other(r)
  if (r.stage === 'deceased' || r.stage === 'gone') return
  if (r.stage === 'estranged') return estrangedStep(r, B)

  const partner = partnerRel()
  const rate = contactWant(r, partner) * (r === partner ? 1 : contactScale)
  const n = (rate * DT) / 30
  const k = Math.floor(n) + (chance(n % 1) ? 1 : 0)
  for (let i = 0; i < k; i++) {
    const ev = pickEvent(r)
    const d = eventDelta(ev, A, B)
    r.short = clamp(r.short + d, -100, 100)
    tone = clamp(tone * 0.9 + 0.1 * clamp(d / 8, -1, 1), -1, 1)
    if (d > 0) stats.pos++
    else if (d < 0) stats.neg++
    runEvent(ev, r, { delta: d })
  }
  const intimate = r.stage === 'lover' || r.stage === 'spouse'
  const settle = r.short * CFG.SETTLE_PER_DAY * DT * (r.short > 0 ? 1 - r.bond / 160 : 1)   // 높을수록 더 오르기 어려움
  const drift = (r.compat - 0.62) * CFG.COMPAT_DRIFT * DT                                    // 궁합이 낮으면 서서히 멀어짐
  r.bond = clamp(r.bond + settle + drift - CFG.IDLE_DECAY_PER_DAY * DT * (intimate ? 0.3 : 1), 0, 100)
  const mood = r.short                       // 이번 턴의 분위기 (감쇠 전 값으로 단계 판정)
  r.short *= Math.pow(CFG.SHORT_KEEP_PER_DAY, DT)
  r.peak = Math.max(r.peak, r.bond)

  // 단계 진행: data/milestones.json의 relationStages.transitions
  const ctx = { bond: r.bond, short: r.short, peak: r.peak, mood, romance: r.romance, noPartner: !partnerRel(), flags: r.flags }
  const tr = MS.relationStages.transitions.find((t) => t.from === r.stage && matches(t.when, ctx))
  if (tr && (tr.chancePer30d === undefined || chance(perTurn(tr.chancePer30d)))) {
    setStage(r, tr.to)
    if (tr.effect === 'marry') {
      player.spouses = [...(player.spouses ?? []), B.id]
      player.married = true
      fireHook('marry', r)
    }
  }

  // 식어버린 연인은 싸우지 않고도 자연스럽게 친구로 돌아간다 (파트너 슬롯이 비어 다른 사람과 이어질 수 있음)
  const cool = MS.relationStages.cooling.find((c) => c.from === r.stage && matches(c.when, ctx))
  if (cool) {
    r.stage = cool.to
    stats.cooled = (stats.cooled ?? 0) + 1
    say(`🍂 ${B.name}와(과) 자연스럽게 멀어져 ${STAGE_KO[cool.to]}(으)로 돌아갔다 (유대 ${r.bond.toFixed(0)})`)
    note(player, 'cooled', `${B.name}와(과) ${STAGE_KO[cool.to]}(으)로 돌아감`)
    note(B, 'cooled', `주인공과 ${STAGE_KO[cool.to]}(으)로 돌아감`)
    return
  }

  // 단절 판정: 최고 유대에 비해 크게 떨어지면 관계가 끊긴다
  const bk = MS.relationStages.breakup
  if (r.peak >= bk.minPeak && r.stage !== 'stranger' && r.bond < Math.max(bk.floor, r.peak * bk.ratio)) {
    // 다투고 틀어진 경우(분위기가 나쁨)나 연인·배우자는 단절, 그냥 소홀해진 친구·지인은 조용히 멀어진다
    if (mood < -3 || r.stage === 'lover' || r.stage === 'spouse') estrange(r, B)
    else if (r.stage === 'friend') {
      r.stage = 'acquaintance'
      r.peak = r.bond
      say(`🍂 ${B.name}와(과)는 예전만큼 가깝지 않다 (지인으로, 유대 ${r.bond.toFixed(0)})`)
      note(player, 'cooled', `${B.name}와(과) 지인으로 돌아감`)
    } else partWays(r)
  }
}

function estrange(r, B) {
  const prev = r.stage
  r.stage = 'estranged'
  B.conv = null   // 진행 중이던 전환 의식은 중단된다
  for (const p of [player, B]) r.resent[p.id] = clamp(r.peak * 0.8 * (1.2 - (p.traits.안정성 + 10) / 40), 5, 100)
  stats.estranged++
  say(`💔 ${B.name}와(과)의 관계가 끊어졌다 (직전: ${STAGE_KO[prev]}, 최고 유대 ${r.peak.toFixed(0)}, 앙금 ${r.resent[player.id].toFixed(0)}/${r.resent[B.id].toFixed(0)})`)
  note(player, 'estranged', `${B.name}와(과) 단절`)
  note(B, 'estranged', '주인공과 단절')
  fireHook('estranged', r)
  if (prev === 'spouse') {
    if (B.immortal) { B.immortal = false; note(B, 'immortal_end', '가족을 떠나며 영생이 풀림. 멈췄던 나이부터 다시 늙기 시작'); say(`   ${B.name}의 영생이 풀렸다`) }
    const child = residentMinor()
    if (child) familySplit(child, B)
    else if (pregnancy) pregnancy.splitPending = true
  }
}

function familySplit(child, ex) {
  if (chance(0.5)) {
    say(`   👨‍👧 아이(${child.name})를 데리고 있기로 했다`)
    note(child, 'family', `부모가 갈라섰고 주인공과 함께 지내기로 함`)
  } else {
    say(`   👨‍👧 아이(${child.name})를 ${ex.name}와(과) 함께 내보냈다`)
    child.status = 'independent'
    child.immortal = false
    note(child, 'family', `부모가 갈라서며 ${ex.name}와(과) 함께 떠남`)
  }
}

function estrangedStep(r, B) {
  for (const p of [player, B]) r.resent[p.id] *= Math.exp(-CFG.RESENT_DECAY_PER_DAY * DT * (0.5 + (p.traits.안정성 + 10) / 20))
  if (chance(perTurn(0.012))) for (const p of [player, B]) r.resent[p.id] = Math.max(0, r.resent[p.id] - 15)   // 심리 변화
  const worst = Math.max(...Object.values(r.resent))
  if (worst < CFG.RECONCILE_BELOW && chance(perTurn(CFG.RECONCILE_CHANCE_PER_30D))) {
    r.stage = 'friend'
    r.since = day
    r.bond = r.peak * 0.4
    r.peak = r.bond
    r.short = 0
    r.resent = { [player.id]: 0, [B.id]: 0 }
    stats.reconciled++
    say(`🤝 ${B.name}와(과) 다시 이어졌다 (친구로 재회, 유대 ${r.bond.toFixed(0)})`)
    note(player, 'reconciled', `${B.name}와(과) 재회`)
    note(B, 'reconciled', '주인공과 재회')
    fireHook('reconciled', r)
  }
}

// ===================== 영생 / 임신 / 양육 =====================
let pregnancy = null
let ended = false
const residentMinor = () => [...people.values()].find((p) => p.status === 'resident' && ageOf(p) < CFG.ADULT_AGE && p.status !== 'deceased')

// 영생은 "이벤트 연쇄를 끝까지 완료"했을 때만 얻는다. 부부 유대와는 무관하다.
// 단계마다 최소 소요 기간과 성공 확률이 있고, 실패하면 이전 단계로 물러날 수도 있다.
// 단계 정의는 data/milestones.json의 immortality.chains (quest = 영생을 얻는 길, convert = 영생자가 다른 사람을 전환시키는 의식)
const QUEST = MS.immortality.chains.quest
const CONVERT = MS.immortality.chains.convert

// 한 턴 진행: 'step'(다음 단계) / 'back'(한 단계 후퇴) / 'done'(완료) / null
function advance(chain, st, mod = 1) {
  st.days += DT
  const step = chain.steps[st.stage]
  if (st.days < step.minDays) return null
  if (chance(perTurn(clamp(step.chance * mod, 0, 1)))) {
    st.stage++; st.days = 0
    return st.stage >= chain.steps.length ? 'done' : 'step'
  }
  if (st.stage > 0 && chance(perTurnAnnual(chain.setbackPerYear))) { st.stage--; st.days = 0; return 'back' }
  return null
}

// 2세대 슬롯 사용량: 영생이거나 선천 영생 기질을 가진(아직 미성년) 직계 자녀
const gen2Slots = () => [...people.values()].filter((p) => p.gen === 2 && (p.immortal || p.innate) && p.status !== 'deceased').length

function grantImmortal(p, how) {
  p.immortal = true
  stats.immortal++
  say(`✨ ${p.name}의 노화가 멈췄다 (${ageOf(p)}세, ${how})`)
  note(p, 'immortal', `영생 (${ageOf(p)}세에서 노화 동결, ${how})`)
}

function questStep() {
  if (player.immortal) return convertStep()
  const q = player.quest
  if (!q) {
    if (ageOf(player) >= QUEST.minAge && chance(perTurnAnnual(CFG.QUEST_START_PER_YEAR))) {
      player.quest = { stage: 0, days: 0 }
      say(`📜 ${player.name}이(가) 영생의 길을 찾기 시작했다`)
      note(player, 'quest', '영생의 길을 찾기 시작')
    }
    return
  }
  // 성격 축에 따른 성공 확률 보정 (JSON의 modifier): 해당 축 합이 높을수록 min ~ min+span 사이에서 높아진다
  const md = QUEST.modifier
  const axisSum = md.axes.reduce((s, a) => s + player.traits[a], 0)
  const mod = md.min + md.span * ((axisSum + 10 * md.axes.length) / (20 * md.axes.length))
  const total = QUEST.steps.length
  const res = advance(QUEST, q, mod)
  if (res === 'step') { say(`📜 영생의 길 ${q.stage}/${total}단계 통과`); note(player, 'quest', `영생의 길 ${q.stage}/${total}단계 통과`) }
  else if (res === 'back') { say(`📜 영생의 길에서 한 단계 물러났다 (${q.stage}/${total})`); note(player, 'quest', '영생의 길에서 한 단계 후퇴') }
  else if (res === 'done') grantImmortal(player, '이벤트 연쇄를 끝까지 완료')
}

// 영생자가 배우자를 전환: 1세대 슬롯은 주인공 + 배우자 (최대 2명)
function convertStep() {
  const r = partnerRel()
  if (!r || r.stage !== 'spouse') return
  const B = other(r)
  if (B.immortal) return
  const slots = [...people.values()].filter((p) => p.gen === 1 && p.immortal && p.status !== 'deceased').length
  if (slots >= SLOTS.gen1) return
  if (!B.conv) {
    if (chance(perTurnAnnual(CFG.CONVERT_START_PER_YEAR))) {
      B.conv = { stage: 0, days: 0 }
      say(`🕯️ ${player.name}이(가) ${B.name}의 전환 의식을 시작했다`)
      note(B, 'convert', '전환 의식 시작')
    }
    return
  }
  const res = advance(CONVERT, B.conv)
  if (res === 'back') say(`🕯️ ${B.name}의 전환 의식이 한 단계 후퇴했다`)
  else if (res === 'done') { B.conv = null; stats.converted++; grantImmortal(B, `${player.name}에게 전환`) }
}

function pregnancyStep() {
  if (pregnancy) {
    if (day >= pregnancy.dueDay) giveBirth()
    return
  }
  const r = partnerRel()
  if (!r || r.stage !== 'spouse' || residentMinor()) return
  const B = other(r)
  // 임신은 여성이 하고, 배우자가 이성일 때만 가능. 그렇지 않은 부부는 입양으로 가족을 꾸릴 수 있다
  const bearers = player.gender === B.gender ? [] : [player, B].filter((p) => p.gender === 'F' && ageOf(p) >= CFG.FERTILE_MIN && ageOf(p) <= CFG.FERTILE_MAX)
  if (!bearers.length) {
    if (Math.max(ageOf(player), ageOf(B)) <= CFG.ADOPT_MAX_AGE && chance(perTurn(CFG.ADOPT_CHANCE_PER_30D))) adopt(r, B)
    return
  }
  if (!chance(perTurn(CFG.PREGNANCY_CHANCE_PER_30D))) return
  const bearer = pick(bearers)
  pregnancy = { dueDay: day + CFG.PREGNANCY_DAYS, bearer, other: bearer === player ? B : player, splitPending: false }
  say(`🤰 ${bearer.name}이(가) 임신했다`)
  note(player, 'pregnancy', '임신 소식')
}

const NAMES = SOCIAL.childNames?.length ? SOCIAL.childNames : ['서윤', '하준', '지아', '도윤', '수아', '민재', '유나', '시우', '채원', '예준', '다은', '지후', '소율', '태양', '하린', '라온']
let nameIdx = 0
// 차례대로 이름을 쓰되, 지금 살아 있는 사람과 겹치는 이름은 건너뛴다
function nextName() {
  const used = new Set([...people.values()].filter((p) => p.status !== 'deceased').map((p) => p.name))
  for (let i = 0; i < NAMES.length; i++) { const n = NAMES[nameIdx++ % NAMES.length]; if (!used.has(n)) return n }
  return NAMES[nameIdx++ % NAMES.length]
}

function adopt(r, B) {
  const age = randInt(0, 6)
  const child = makePerson({
    name: nextName(), born: day - (age * 365 + randInt(0, 364)), gen: 2, parents: [player.id, B.id], status: 'resident',
    genes: randomGenes(), traits: randomTraits(), gender: chance(0.5) ? 'F' : 'M',
  })
  child.adopted = true
  stats.adopted = (stats.adopted ?? 0) + 1
  say(`🏡 ${child.name}${g(child)}(${age}세)을(를) 가족으로 맞이했다 | ${look(child)}`, `${child.name}(${age}세)을(를) 가족으로 맞이했다`, { personId: child.id, kind: 'birth' })
  note(child, 'adopted', `${age}세에 ${player.name}와(과) ${B.name}의 가족이 됨`)
  note(player, 'adopted', `${child.name} 입양`)
  note(B, 'adopted', `${child.name} 입양`)
  fireHook('adopt', r, { child })
}

function giveBirth() {
  const { bearer, other: o, splitPending } = pregnancy
  const { traits, src } = inheritTraits(bearer, o)
  const child = makePerson({
    name: nextName(), born: day, gen: 2, parents: [bearer.id, o.id], status: 'resident',
    genes: inheritGenes(bearer, o), traits, inherited: src, gender: chance(0.5) ? 'F' : 'M',
  })
  stats.births++
  if ((bearer.immortal || o.immortal) && gen2Slots() < SLOTS.gen2 && chance(MS.immortality.innateChance)) {
    child.innate = true   // 아주 희박한 확률로 영생이 유전됨: 성인이 되는 순간 노화가 멈춘다
    stats.innate++
    say(`🧬 ${child.name}은(는) 영생의 기질을 타고났다 (성인이 되면 노화가 멈춘다)`)
    note(child, 'innate', '영생의 기질을 타고남')
  }
  pregnancy = null
  const inh = AXES.filter((a) => src[a]).map((a) => `${a}←${src[a]}`).join(', ') || '없음'
  say(`👶 ${child.name}${g(child)} 출생 | ${look(child)} | 성격: ${traitStr(child)}`, `${child.name}이(가) 태어났다`, { personId: child.id })
  say(`   성격 유전: ${inh}`, null)
  note(child, 'born', `${bearer.name}와(과) ${o.name} 사이에서 태어남`)
  note(player, 'born', `${child.name} 출생`)
  fireHook('birth', rels.find((x) => x.b === (bearer === player ? o : bearer).id) ?? null, { child })
  if (splitPending) familySplit(child, o === player ? bearer : o)
}

const stageLabel = (age) => (age < 3 ? '영아기' : age < 7 ? '유아기' : age < 13 ? '아동기' : age < CFG.ADULT_AGE ? '청소년기' : '성인')

function childStep() {
  for (const c of people.values()) {
    if (c.status !== 'resident') continue
    const age = ageOf(c)
    const label = stageLabel(age)
    if (c.stageLabel !== label) {
      if (c.stageLabel) note(c, 'growth', `${label} 시작 (${age}세)`)
      c.stageLabel = label
    }
    if (age < CFG.ADULT_AGE) {
      if (chance(perTurn(0.5))) {   // 양육 선택이 성격을 조금씩 바꿈
        const ax = pick(AXES)
        c.traits[ax] = clamp(c.traits[ax] + pick([-1, 1]), -10, 10)
      }
    } else if (!c.immortal) {
      comingOfAge(c)
    }
  }
}

function comingOfAge(c) {
  if (c.innate) {
    c.innate = false
    stats.immortal++
    c.immortal = true
    say(`🧬 성인이 된 ${c.name}의 노화가 멈췄다 (${ageOf(c)}세, 타고난 영생 기질)`)
    note(c, 'immortal', `영생 (${ageOf(c)}세에서 노화 동결, 타고난 기질)`)
    return
  }
  if (player.immortal && gen2Slots() < SLOTS.gen2 && chance(CFG.CHILD_IMMORTAL_CHANCE)) {
    c.immortal = true
    stats.immortal++
    stats.converted++
    say(`✨ 성인이 된 ${c.name}을(를) 전환시켰다 (2세대 슬롯 사용, ${ageOf(c)}세에서 노화 동결)`)
    note(c, 'immortal', `영생 (${ageOf(c)}세에서 노화 동결, ${player.name}에게 전환)`)
    note(player, 'immortal', `${c.name}을(를) 전환시킴`)
  } else {
    independence(c)
  }
}

function independence(c) {
  stats.independent++
  const wasImmortal = c.immortal
  c.status = 'independent'
  c.immortal = false
  say(`🚪 ${c.name}(${ageOf(c)}세)이(가) 독립했다${wasImmortal ? ' (영생이 풀리고 다시 늙기 시작)' : ''}`)
  note(c, 'independent', '성인이 되어 독립')
  note(player, 'independent', `${c.name} 독립`)
  fireHook('independent', partnerRel() ?? null, { child: c })
}

// ===================== 노년 / 사망 / 독립한 사람들의 삶 =====================
function die(p) {
  p.diedAge = ageOf(p)
  p.status = 'deceased'
  stats.deaths++
  say(`🕯️ ${p.name}이(가) ${p.diedAge}세로 세상을 떠났다`)
  note(p, 'died', `${p.diedAge}세에 사망`)
  const r = rels.find((x) => x.a === p.id || x.b === p.id)
  if (r) {
    if (r.stage === 'spouse') note(player, 'bereaved', `배우자 ${p.name} 사별`)
    r.prevStage = r.stage
    r.endedDay = day
    r.stage = 'deceased'
    if (focusId === p.id) focusId = null
  }
  for (const c of people.values()) if (c.parents.includes(p.id) && c.id !== p.id) note(c, 'bereaved', `${p.name} 사망 소식`)
  if (p === player) ended = true
}

function lifeStep() {
  for (const p of [...people.values()]) {
    if (p.status === 'deceased' || p.status === 'departed') continue
    if (p.immortal) p.frozenDays += DT
    const age = ageOf(p)
    if (!p.immortal && age >= CFG.ADULT_AGE) {
      const q = age < 60 ? 0.0008 : 0.004 * Math.exp((age - 60) / 7.5)
      if (chance(perTurnAnnual(q))) { die(p); if (ended) return; continue }
    }
    if (p.status !== 'independent' || p.gen < 2) continue
    // 독립한 사람은 상세 시뮬레이션 없이 요약 소식만 갱신한다
    if (age >= 25 && chance(perTurnAnnual(0.012))) {
      p.status = 'departed'
      p.lastSeenAge = age
      note(p, 'departed', `먼 곳으로 떠나 연락이 끊김 (${age}세)`)
      say(`🧳 ${p.name}이(가) 먼 곳으로 떠나 연락이 끊겼다`)
      continue
    }
    if (chance(perTurnAnnual(0.25))) note(p, 'news', `근황 소식 (${age}세)`)
    if (!p.married && age >= 22 && age <= 38 && chance(perTurnAnnual(0.12))) {
      p.married = true
      note(p, 'married', `${age}세에 결혼`)
      say(`💍 ${p.name}이(가) 결혼했다`)
    }
    if (p.married && p.gen === 2 && age >= 22 && age <= 42 && p.kids < 3 && chance(perTurnAnnual(0.18))) {
      p.kids++
      const ghost = { genes: randomGenes(), traits: randomTraits(), name: '배우자' }
      const { traits, src } = inheritTraits(p, ghost)
      const gc = makePerson({ name: nextName(), born: day, gen: 3, parents: [p.id], status: 'independent', genes: inheritGenes(p, ghost), traits, inherited: src, gender: chance(0.5) ? 'F' : 'M' })
      note(gc, 'born', `${p.name}의 자녀로 태어남`)
      note(p, 'born', `${gc.name} 출생`)
      note(player, 'grandchild', `손주 ${gc.name} 출생 (${p.name}의 자녀)`)
      say(`🍼 손주 ${gc.name} 탄생 (${p.name}의 자녀) | ${look(gc)}`, `손주 ${gc.name}이(가) 태어났다 (${p.name}의 자녀)`, { personId: gc.id })
    }
  }
}

// ===================== 초기 설정 =====================
let player = makePerson({
  name: playerName, born: -(20 * 365 + randInt(0, 364)), genes: randomGenes(), traits: randomTraits(),
  gender: CFG.PLAYER_GENDER, gen: 1, status: 'player',
})
const opposite = CFG.PLAYER_GENDER === 'F' ? 'M' : 'F'
// 테스트용 구성: 이성 후보 2명 + 동성 후보 1명 (동성 부부는 아이를 가질 수 없다)
const candidates = ['하람', '이솔', '나래'].map((n, i) =>
  makePerson({
    name: n, born: -(randInt(19, 24) * 365 + randInt(0, 364)), genes: randomGenes(), traits: randomTraits(),
    gender: i < 2 ? opposite : CFG.PLAYER_GENDER, gen: 1, status: 'npc',
  }))
for (const c of candidates) makeRel(player, c)

// ===================== 새로운 만남 / 멀어짐 =====================
// 곁에 있는 사람은 고정이 아니다. 가끔 새 사람을 만나고, 가까워지지 못한 사람은 자연스럽게 떠난다.
// 규칙은 data/milestones.json의 social (maxActive, meetPer30d, names, drift)
const ACTIVE_STAGES = new Set(['stranger', 'acquaintance', 'friend', 'lover', 'spouse', 'estranged'])
const activeRels = () => rels.filter((r) => ACTIVE_STAGES.has(r.stage))

function meetSomeone() {
  const used = new Set([...people.values()].filter((p) => p.status !== 'deceased').map((p) => p.name))
  const free = SOCIAL.names.filter((n) => !used.has(n))
  const name = free.length ? pick(free) : pick(SOCIAL.names)
  const age = clamp(ageOf(player) + randInt(-6, 6), CFG.ADULT_AGE, 80)
  const B = makePerson({
    name, born: day - (age * 365 + randInt(0, 364)), genes: randomGenes(), traits: randomTraits(),
    gender: chance(0.55) ? (player.gender === 'F' ? 'M' : 'F') : player.gender, gen: 1, status: 'npc',
  })
  const r = makeRel(player, B)
  r.bond = randInt(2, 6)
  r.short = randInt(2, 6)
  stats.met++
  say(`🌱 ${B.name}을(를) 처음 만났다 (${age}세)`)
  note(player, 'met', `${B.name}와(과) 처음 만남`)
  note(B, 'met', `${player.name}와(과) 처음 만남 (${age}세)`)
  fireHook('meet', r)
}

function partWays(r) {
  const B = other(r)
  r.prevStage = r.stage
  r.endedDay = day
  r.stage = 'gone'
  B.status = 'departed'
  B.lastSeenAge = ageOf(B)
  if (focusId === B.id) focusId = null
  stats.parted++
  say(`🍃 ${B.name}와(과)는 어느새 연락이 뜸해졌다 (직전: ${STAGE_KO[r.prevStage]})`, `${B.name}와(과)는 어느새 연락이 뜸해졌다`)
  note(player, 'parted', `${B.name}와(과) 멀어짐`)
  note(B, 'parted', `${player.name}와(과) 멀어져 소식이 끊김`)
  fireHook('parted', r)
}

function socialStep() {
  for (const r of activeRels()) {
    const B = other(r)
    if (B.id === focusId) continue   // 함께 시간을 보내는 사람은 떠나지 않는다
    const rule = SOCIAL.drift.find((d) => d.stage === r.stage)
    if (!rule || day - (r.since ?? 0) < (rule.minDays ?? 0) || !matches(rule.when, relCtx(r), NAMED)) continue
    if (chance(perTurn(rule.chancePer30d))) partWays(r)
  }
  const n = activeRels().length
  if (n >= SOCIAL.maxActive || !SOCIAL.meetPer30d) return
  const social = 0.6 + 0.8 * ((player.traits.사교성 + 10) / 20)   // 사교적일수록 자주 만난다
  const lonely = n <= 2 ? 1.8 : 1                                   // 곁에 사람이 적으면 더 자주
  const room = 1 - n / SOCIAL.maxActive                              // 상한에 가까울수록 새 만남이 줄어든다
  if (chance(perTurn(clamp(SOCIAL.meetPer30d * social * lonely * room, 0, 1)))) meetSomeone()
}

// ===================== 한 턴 =====================
function turn() {
  day += DT
  planContacts()
  for (const r of [...rels]) updateRel(r)
  socialStep()
  questStep()
  pregnancyStep()
  childStep()
  lifeStep()
  if (day % 365 < DT) compact()
}

// 오래전에 멀어지거나 세상을 떠난 "남"은 저장에서 지운다 (가족, 배우자였던 사람, 부모인 사람은 남김).
// 수백 년을 흘려도 저장 크기가 계속 커지지 않게 하려는 것. 선택 대기 중에는 건드리지 않는다.
const FORGET_AFTER_DAYS = 5 * 365
function compact() {
  if (pendingQueue.length) return
  const keep = new Set([player.id, ...(player.spouses ?? [])])
  for (const p of people.values()) for (const id of p.parents) keep.add(id)
  if (pregnancy) { keep.add(pregnancy.bearer.id); keep.add(pregnancy.other.id) }
  for (let i = rels.length - 1; i >= 0; i--) {
    const r = rels[i]
    if ((r.stage !== 'gone' && r.stage !== 'deceased') || day - (r.endedDay ?? day) < FORGET_AFTER_DAYS) continue
    const B = other(r)
    if (keep.has(B.id) || B.gen !== 1) continue
    rels.splice(i, 1)
    people.delete(B.id)
  }
}

// ===================== 화면용 데이터 (순수 JSON) =====================
const STATUS_KO = { player: '주인공', resident: '동거 가족', independent: '독립', deceased: '사망', departed: '연락 두절', npc: '지인' }
const HAIR_HEX = { silver: '#C9CCD6', black: '#2B2522', brown: '#6B4A35', red: '#A64B2A', blonde: '#D9B26A' }
const EYE_HEX = { violet: '#7B5EA7', brown: '#5A3A28', green: '#4F7A4A', blue: '#4A6F95' }
const mixHex = (a, b, t) => {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16)); const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16))
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('')
}
const childrenOf = (p) => [...people.values()].filter((c) => c.parents.includes(p.id) && c.parents[0] === p.id || (c.parents.includes(p.id) && p.id === player.id)).sort((a, b) => a.born - b.born)

// 사람마다 고정된 생김새 번호 (난수를 쓰지 않아서 시드 진행에 영향이 없다): 머리 모양, 옷 색, 옷깃
function styleOf(p) {
  let h = (Math.imul(p.id, 2654435761) ^ (p.born | 0)) >>> 0
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0
  h = (h ^ (h >>> 15)) >>> 0
  return { hairStyle: h % 4, cloth: (h >>> 4) % 8, collar: (h >>> 9) % 4 }
}
function avatarOf(p) {
  const age = p.diedAge ?? p.lastSeenAge ?? ageOf(p)
  let hair = HAIR_HEX[dominant(p.genes.hair, HAIR)]
  if (age >= 70) hair = '#E9E6E1'
  else if (age >= 55) hair = mixHex(hair, '#D8D5D0', 0.5)
  return {
    hair, eye: EYE_HEX[dominant(p.genes.eye, EYE)], skin: mixHex('#F7DFCB', '#8C5A3A', p.genes.skin),
    gender: p.gender, life: age < 3 ? 'baby' : age < CFG.ADULT_AGE ? 'child' : age >= 60 ? 'elder' : 'adult',
    grey: age >= 55, ...styleOf(p),
  }
}
function personView(p) {
  const age = p.diedAge ?? p.lastSeenAge ?? ageOf(p)
  return {
    id: p.id, name: p.name, gender: p.gender, age, gen: p.gen, status: p.status, statusKo: p.gen >= 3 && p.status === 'independent' ? '손주 세대' : STATUS_KO[p.status],
    immortal: p.immortal, innate: p.innate, married: p.married, parents: [...p.parents], adopted: !!p.adopted,
    traits: AXES.map((a) => ({ axis: a, value: p.traits[a] + 0 })), inherited: p.inherited ? { ...p.inherited } : null,
    look: look(p), avatar: avatarOf(p), stageLabel: p.status === 'resident' ? stageLabel(ageOf(p)) : null,
    quest: p.quest ? { stage: p.quest.stage, total: QUEST.steps.length } : null,
  }
}
const moodOf = (s) => (s >= 12 ? '들떠 있음' : s >= 4 ? '좋음' : s > -4 ? '평온' : s > -12 ? '서먹함' : '냉랭함')
const VIEW_ORDER = ['spouse', 'lover', 'friend', 'acquaintance', 'stranger', 'estranged', 'deceased']
function relationsView() {
  // 멀어진 사람은 목록에서 빠지고, 세상을 떠난 사람은 연인·배우자였을 때만 남긴다
  const shown = rels.filter((r) => r.stage !== 'gone' && (r.stage !== 'deceased' || r.prevStage === 'spouse' || r.prevStage === 'lover'))
  return shown.sort((x, y) => VIEW_ORDER.indexOf(x.stage) - VIEW_ORDER.indexOf(y.stage) || (x.since ?? 0) - (y.since ?? 0)).map((r) => {
    const B = other(r)
    return {
      id: B.id, name: B.name, stage: r.stage, stageKo: STAGE_KO[r.stage], romance: r.romance,
      bond: Math.round(r.bond) + 0, short: Math.round(r.short) + 0, peak: Math.round(r.peak) + 0, mood: moodOf(r.short),
      resent: Math.round(r.resent?.[B.id] ?? 0), focus: focusId === B.id, person: personView(B), isNew: day - (r.since ?? 0) < 120,
    }
  })
}
function treeNode(p) { return { ...personView(p), children: childrenOf(p).map(treeNode) } }
function seasonOf() {
  const m = Math.min(11, Math.floor((day % 365) / 30.42))
  const season = m >= 2 && m <= 4 ? 'spring' : m >= 5 && m <= 7 ? 'summer' : m >= 8 && m <= 10 ? 'autumn' : 'winter'
  return { season, seasonKo: { spring: '봄', summer: '여름', autumn: '가을', winter: '겨울' }[season] }
}
function pendingView() {
  const q = pendingQueue[0]
  if (!q) return null
  const ctx = relCtx(q.r)
  return {
    eventId: q.ev.id, hook: q.ev.hook ?? 'contact', partnerId: q.r ? other(q.r).id : null, partnerName: q.r ? other(q.r).name : null,
    title: q.r ? fixJosa(`${other(q.r).name}와(과)`) : '지금',
    text: renderText(pickText(q.ev.text, ctx, NAMED), q.r, q.extra),
    choices: q.avail.map((c) => ({ id: c.id, text: renderText(pickText(c.text, ctx, NAMED), q.r, q.extra) })),
    count: pendingQueue.length,
  }
}
function snapshot() {
  const yr = Math.floor(day / 365) + 1
  return {
    day, year: yr, month: Math.min(12, Math.floor((day % 365) / 30.42) + 1), label: fmt(), ...seasonOf(),
    mode: curMode, dt: DT, over: ended, focusId, pregnant: !!pregnancy,
    player: personView(player), relations: relationsView(), tree: treeNode(player),
    pending: pendingView(), stats: { ...stats },
  }
}

// ===================== 조작 =====================
function choose(choiceId) {
  const q = pendingQueue[0]
  if (!q) throw new Error('대기 중인 선택이 없습니다')
  const picked = q.avail.find((c) => c.id === choiceId)
  if (!picked) throw new Error(`선택지 "${choiceId}"가 없습니다 (가능: ${q.avail.map((c) => c.id).join(', ')})`)
  pendingQueue.shift()
  applyEffects(picked.effects, q.r)
  evStats.chosen++
  logEvent(q.ev, q.r, picked, q.extra)
}
function advanceTurn() {
  if (ended) return { over: true, blocked: false }
  if (pendingQueue.length) return { over: false, blocked: true }
  turn()
  return { over: ended, blocked: pendingQueue.length > 0 }
}
function setMode(m) {
  if (!CFG.MODES[m]) throw new Error('mode는 fast 또는 slow')
  curMode = m; DT = CFG.MODES[m]
}
function setFocus(id) {
  if (id == null) { focusId = null; return }
  if (!activeRels().some((r) => other(r).id === id)) throw new Error('관계가 없는 사람입니다')
  focusId = focusId === id ? null : id
}
const personLog = (id) => (people.get(id)?.log ?? []).map((l) => ({ ...l }))

// ===================== 저장 / 불러오기 =====================
const json = (v) => JSON.parse(JSON.stringify(v))
function exportState() {
  return json({
    v: 1, seed: SEED, day, rngState, mode: curMode, tone, nextId, nameIdx, logSeq, ended, focusId, playerId: player.id,
    pregnancy: pregnancy ? { ...pregnancy, bearer: pregnancy.bearer.id, other: pregnancy.other.id } : null,
    people: [...people.values()], rels, stats, evStats, logs: logs.map(({ line, ...e }) => e),   // line은 CLI 전용이라 저장하지 않는다
    pending: pendingQueue.map((q) => ({ evId: q.ev.id, rel: q.r ? rels.indexOf(q.r) : -1, childId: q.extra?.child?.id ?? null, delta: q.extra?.delta ?? 0 })),
  })
}
function importState(s) {
  if (!s || s.v !== 1) throw new Error('알 수 없는 저장 형식입니다')
  s = json(s)
  day = s.day; rngState = s.rngState; tone = s.tone; nextId = s.nextId; nameIdx = s.nameIdx; logSeq = s.logSeq; ended = s.ended; focusId = s.focusId
  setMode(s.mode)
  people.clear(); for (const p of s.people) people.set(p.id, p)
  player = people.get(s.playerId)
  rels.length = 0; rels.push(...s.rels.map((r) => ({ since: 0, ...r })))
  pregnancy = s.pregnancy ? { ...s.pregnancy, bearer: people.get(s.pregnancy.bearer), other: people.get(s.pregnancy.other) } : null
  Object.keys(stats).forEach((k) => delete stats[k]); Object.assign(stats, s.stats)
  Object.assign(evStats, s.evStats)
  logs.length = 0; logs.push(...s.logs)
  pendingQueue.length = 0
  for (const q of s.pending) {
    const ev = EVENT_BY_ID.get(q.evId); const r = q.rel >= 0 ? rels[q.rel] : null
    const extra = { delta: q.delta, ...(q.childId ? { child: people.get(q.childId) } : {}) }
    pendingQueue.push({ ev, r, extra, avail: (ev.choices ?? []).filter((c) => matches(c.when, relCtx(r), NAMED)) })
  }
}

// ===================== CLI용 글줄 (화면에서는 쓰지 않는다) =====================
const headerLines = (years) => [
  `=== 시뮬레이션 시작: seed=${SEED}, ${years}년, 모드=${MODE} (1턴=${DT}일) ===`,
  `주인공${g(player)}: ${traitStr(player)} | ${look(player)}`,
  ...candidates.map((c) => `후보 ${c.name}${g(c)}: ${traitStr(c)} | ${look(c)}`),
  '',
]
function progressLine() {
  const pr = partnerRel()
  return `── ${Math.floor(day / 365)}년 경과 | 주인공 ${ageOf(player)}세${player.immortal ? '(영생)' : ''} | ` +
    `${pr ? `${STAGE_KO[pr.stage]} ${other(pr).name} 유대${pr.bond.toFixed(0)}/단기${pr.short.toFixed(0)}` : '파트너 없음'} | 정서톤 ${tone.toFixed(2)}`
}
const debugLine = () => '   ' + rels.map((r) => `${other(r).name}:${STAGE_KO[r.stage]} 유대${r.bond.toFixed(1)} 단기${r.short.toFixed(1)} 최고${r.peak.toFixed(0)}`).join(' | ')
function reportLines() {
  const out = ['', '=== 종료 ===']
  out.push(`통계: 좋은 사건 ${stats.pos} / 나쁜 사건 ${stats.neg} | 단절 ${stats.estranged} | 재회 ${stats.reconciled} | 출생 ${stats.births} | 독립 ${stats.independent} | 영생 ${stats.immortal}명(전환 ${stats.converted}, 선천 ${stats.innate}) | 사망 ${stats.deaths}${evStats.chosen ? ` | 선택 ${evStats.chosen}` : ''}`)
  out.push('', '=== 가계도 ===')
  const spCount = {}
  for (const id of player.spouses ?? []) spCount[people.get(id).name] = (spCount[people.get(id).name] ?? 0) + 1
  const sp = Object.entries(spCount).map(([n, c]) => (c > 1 ? `${n}(${c}번 결혼)` : n))
  out.push(`배우자 이력: ${sp.length ? sp.join(', ') : '없음'}`)
  const printPerson = (p, depth) => {
    const pad = '  '.repeat(depth)
    const age = p.diedAge ?? p.lastSeenAge ?? ageOf(p)
    const status = p.gen >= 3 && p.status === 'independent' ? '손주 세대' : STATUS_KO[p.status]
    const ageNote = p.status === 'departed' ? `마지막 소식 ${age}세` : `${age}세`
    out.push(`${pad}${depth ? '└ ' : ''}${p.name}${g(p)} (${p.gen}세대 · ${status}${p.immortal ? ' · 영생' : ''}) ${ageNote} | ${look(p)}`)
    const inh = p.inherited ? ' | 유전: ' + (AXES.filter((a) => p.inherited[a]).map((a) => `${a}←${p.inherited[a]}`).join(', ') || '없음') : ''
    out.push(`${pad}   성격: ${traitStr(p)}${inh}`)
    for (const l of (p.gen >= 3 ? p.log.slice(-3) : p.log)) out.push(`${pad}   · [${l.when}] ${l.text}`)
    for (const c of childrenOf(p)) printPerson(c, depth + 1)
  }
  printPerson(player, 0)
  return out
}

return {
  advance: advanceTurn, choose, setMode, setFocus, snapshot, personLog, exportState, importState,
  headerLines, progressLine, debugLine, reportLines,
  get day() { return day }, get over() { return ended }, get logs() { return logs }, get pendingCount() { return pendingQueue.length },
}
}
