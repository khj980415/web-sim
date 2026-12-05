import { matches, pickText, validateEvents, validateMilestones, validateNpcs, validateActions, validateEconomy, validateTies, validateWishes } from './game-data.js'

// engine.js — 생애 시뮬레이션 엔진 (관계 · 유전 · 가계도)
// Node(CLI)와 브라우저(Vue/Phaser)에서 모두 쓰도록 파일 읽기, DOM, console에 의존하지 않는다.
//   const game = createGame({ events, milestones, npcs, actions, seed, mode, playerGender, playerName, interactive, onLog })
//   game.act(행동id, 대상id)  플레이어 행동 (안부, 선물, 고백, 청혼, 화해, 양육, 영생의 길 …)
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
  PREGNANCY_CHANCE_PER_30D: 0.07,
  TWIN_CHANCE: 0.04,               // 임신이 쌍둥이일 확률 (그중 IDENTICAL_TWIN_SHARE는 일란성: 같은 성별·같은 외모)
  IDENTICAL_TWIN_SHARE: 1 / 3,
  ADULT_AGE: 18,
  CHILD_IMMORTAL_CHANCE: 0.6,      // (시뮬레이션용) 성인이 된 아이를 전환시킬 확률. 실제 게임에서는 플레이어의 선택
  PLAYER_GENDER: playerGender,                       // 'F' 또는 'M'
  QUEST_START_PER_YEAR: 0.08,      // (시뮬레이션용) 영생의 길을 찾기 시작할 연간 확률. 실제 게임에서는 플레이어가 시작
  CONVERT_START_PER_YEAR: 0.3,     // (시뮬레이션용) 영생자가 배우자 전환 의식을 시작할 연간 확률
  FERTILE_MIN: 19,                 // 임신 가능 나이 (영생자도 노화가 멈춘 나이가 이 범위면 계속 임신 가능)
  FERTILE_MAX: 50,
  CONTACT_BUDGET_PER_30D: 12,      // 한 달에 사람을 만날 수 있는 총 횟수. 곁에 사람이 많으면 한 사람당 만나는 횟수가 줄어든다
  ADOPT_CHANCE_PER_30D: 0.01,       // 아이를 낳을 수 없는 부부(동성, 가임 나이 밖)가 아이를 입양할 확률
  ADOPT_PLAN_MUL: 3,               // 입양을 알아보기로 정한 뒤(adoptPlan 표식)의 입양 확률 배수
  ADOPT_MAX_AGE: 60,               // 입양을 생각하는 부모의 나이 상한 (영생자는 멈춘 나이 기준)
  NPC_LOG_KEEP: 40,                // 가족이 아닌 사람의 생애 기록은 최근 N개만 남긴다 (저장 크기 관리)
  SIBLING_MIN_AGE: 6,              // 막내가 이 나이가 되어야 다음 아이를 가질 수 있다 (손이 많이 가는 시기에는 한 명씩)
  NPC_ASK_COOLDOWN_DAYS: 180,      // 상대가 먼저 고백/청혼한 뒤 다시 묻기까지
  CHILD_DRIFT_PER_30D: { auto: 0.5, interactive: 0.2 },
  CONTACT_ASK_TURN_CHANCE: 0.35,   // 일상 이벤트의 선택을 플레이어에게 묻는 턴의 비율 (묻는 턴에도 한 번만).
                                   // 나머지는 주인공 성격대로 골라 일기에 남긴다. 인물 전용·시점 이벤트는 항상 묻는다
  ARRIVAL_CHANCE_PER_30D: 0.07,    // 나중에 찾아오는 주요 인물(arrive: later)이 한 명 도착할 확률
  SUCCESSION: true,                // 주인공이 죽거나 영생자로 물러나면 자녀(없으면 손주)로 이어 간다. false면 예전처럼 끝난다
  HEIR_BOND_SHARE: 0.6,            // 물려받는 인연: 부모가 쌓은 유대 중 자녀에게 넘어가는 비율
  HEIR_RESENT_SHARE: 0.6,          // 물려받는 원한: 상대가 부모에게 품었던 앙금 중 자녀에게 넘어가는 비율
  HEIR_OWN_RESENT_SHARE: 0.3,      // 부모가 상대에게 품었던 앙금 중 자녀도 품게 되는 비율
  HEIR_PARENT_BOND: 55,            // 살아 있는 다른 부모와의 유대 (최소값)
  HEIR_ROMANCE_AGE_GAP: 12,        // 물려받은 인연이 연애 상대가 될 수 있는 최대 나이 차
  INHERIT_TAX: 0.1,                // 유산에서 빠지는 몫 (상속세와 장례 비용)
  SECRET_BOND: 70,                 // 이 유대에 이르면 주요 인물의 비밀을 알게 된다 (전용 이벤트로 먼저 알 수도 있다)   // 아이 성격이 저절로 바뀌는 확률 (직접 키울 때는 양육 행동이 더 큰 몫)
}
Object.assign(CFG, opts.cfg ?? {})   // 테스트나 실험에서 숫자 몇 개만 바꿀 때 (예: { TWIN_CHANCE: 1 })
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
const oneOf = (t) => (Array.isArray(t) ? t[Math.floor(rand() * t.length)] : t)   // 글 후보 목록이면 하나를 고른다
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
const KIND_BY_EMOJI = { '🌱': 'meet', '🍃': 'parted', '💬': 'relation', '🍂': 'cooled', '💔': 'loss', '🤝': 'reunion', '✨': 'immortal', '🧬': 'immortal', '📜': 'quest', '🤰': 'pregnancy', '👶': 'birth', '🍼': 'birth', '🚪': 'independent', '🧳': 'departed', '💍': 'married', '👨': 'family', '👑': 'heir', '🌫': 'immortal' }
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
  if ((p.status === 'npc' || p.status === 'departed') && !lineage.includes(p.id)) { if (p.log.length > CFG.NPC_LOG_KEEP) p.log.splice(0, p.log.length - CFG.NPC_LOG_KEEP) }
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
    ...(o.fixed ? { fixed: true, npcId: o.npcId, bio: o.bio ?? '' } : {}),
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
const NPCS = opts.npcs ? validateNpcs(opts.npcs, { axes: AXES, stages: STAGES }).npcs : null
const NPC_BY_ID = new Map((NPCS ?? []).map((n) => [n.id, n]))
for (const e of EVENTS) if (e.npc && NPCS && !NPC_BY_ID.has(e.npc)) throw new Error(`events.json: ${e.id}의 npc "${e.npc}"는 npcs.json에 없는 인물입니다`)
const ACT = opts.actions ? validateActions(opts.actions, { axes: AXES, stages: STAGES }) : { perTurn: { fast: 0, slow: 0 }, person: [], self: [], parenting: [] }
const ECO = opts.economy ? validateEconomy(opts.economy, { axes: AXES }) : null   // 없으면 돈과 직업 없이 돌아간다
const TD = opts.ties ? validateTies(opts.ties) : null   // 없으면 마을 인물끼리의 관계 없이 돌아간다
const ITEM_BY_ID = new Map((ECO?.shop ?? []).map((it) => [it.id, it]))
const JOB_BY_ID = new Map((ECO?.jobs ?? []).map((j) => [j.id, j]))
if (ECO && NPCS) {
  for (const j of ECO.jobs) if (j.npc && !NPC_BY_ID.has(j.npc)) throw new Error(`economy.json: 직업 ${j.id}의 npc "${j.npc}"는 npcs.json에 없는 인물입니다`)
  for (const it of ECO.shop) for (const id of [...(it.loved ?? []), ...(it.hated ?? [])]) if (!NPC_BY_ID.has(id)) throw new Error(`economy.json: 물건 ${it.id}의 "${id}"는 npcs.json에 없는 인물입니다`)
}
// 인생 목표(소원): data/wishes.json. 없으면 소원 없이 돌아간다
const WISH_COUNTERS = [...ACT.person.map((a) => a.id), 'parenting', 'work', 'give_loved', 'self_item']
const WD = opts.wishes ? validateWishes(opts.wishes, { axes: AXES, counters: WISH_COUNTERS }) : null
const WISH_BY_ID = new Map((WD?.wishes ?? []).map((w) => [w.id, w]))
for (const a of ACT.person) if (a.boost && ECO && !ITEM_BY_ID.has(a.boost.item)) throw new Error(`actions.json: ${a.id}.boost의 물건 "${a.boost.item}"이 economy.json 상점에 없습니다`)
const DECISIONS = MS.decisions ?? {}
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

const recentEv = []   // 최근에 나온 일상 이벤트 (같은 장면이 연달아 나오지 않게 가중치를 낮춘다)
let tone = 0   // 최근 정서 곡선 (-1 힘든 시기 ~ +1 좋은 시기). 감독 로직이 이벤트 가중치를 조절한다.
function pickEvent(r) {
  if (r.queued && day >= r.queued.due) {   // 이전 선택이 연결해 둔 다음 이벤트가 있고 때가 되었으면 먼저 나온다
    const next = EVENT_BY_ID.get(r.queued.id)
    r.queued = null
    if (next) return next
  }
  const si = STAGE_IDX[r.stage]
  const ctx = relCtx(r)
  const pool = EVENTS.filter((e) => (e.hook ?? 'contact') === 'contact' && !e.chainOnly && eligible(e, r, ctx) &&
    si >= STAGE_IDX[e.minStage ?? 'stranger'] && si <= STAGE_IDX[e.maxStage ?? 'spouse'])
  const weights = pool.map((e) =>
    (e.weight ?? 1) * (e.base < 0 ? CFG.NEG_WEIGHT : 1) * (recentEv.includes(e.id) ? 0.1 : 1) *
    clamp(e.base > 0 ? 1 - CFG.DIRECTOR * tone : 1 + CFG.DIRECTOR * tone, 0.3, 2.5))
  let t = rand() * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < pool.length; i++) { t -= weights[i]; if (t <= 0) return pool[i] }
  return pool[pool.length - 1]
}

// 인물 전용(npc) 이벤트는 그 사람에게만, 한 번만(once) 이벤트는 관계마다 한 번만 나온다
const eligible = (e, r, ctx) => (!e.npc || (r && other(r).npcId === e.npc)) && !(e.once && r?.seen?.[e.id]) && matches(e.when, ctx, NAMED)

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
function makeRel(a, b, o = {}) {
  const r = {
    a: a.id, b: b.id, since: day, short: 0, bond: 0, peak: 0, stage: 'stranger', romance: o.romance ?? chance(0.75), flags: {}, queued: null,
    compat: overallCompat(a, b), resent: { [a.id]: 0, [b.id]: 0 }, cool: {}, ...(o.fixed ? { fixed: true } : {}),
  }
  rels.push(r)
  return r
}

const stats = { met: 0, parted: 0, converted: 0, innate: 0, pos: 0, neg: 0, estranged: 0, reconciled: 0, births: 0, deaths: 0, immortal: 0, independent: 0 }

// ---------- 이벤트 실행: 조건 컨텍스트, 시점 훅, 선택지와 결과 ----------
function relCtx(r) {
  const common = {
    noPartner: !partnerRel(), married: !!player.married, kids: residentMinors().length, age: ageOf(player), immortal: !!player.immortal,
    money: player.money ?? 0, employed: !!player.job, job: player.job?.id ?? null, perf: player.job?.perf ?? 0,
    questOpen: !!player.unlocks?.quest,
  }
  const pr = r ?? partnerRel()
  common.sameSex = !!pr && other(pr).gender === player.gender
  return r
    ? { ...common, taken: !!(TIES && npcPartnerTie(other(r).id)), stage: r.stage, short: r.short, bond: r.bond, peak: r.peak, mood: r.short, romance: r.romance, flags: r.flags, resent: r.resent?.[other(r).id] ?? 0, npc: other(r).npcId ?? null }
    : { ...common, taken: false, stage: null, short: 0, bond: 0, peak: 0, mood: 0, romance: false, flags: {}, npc: null }
}
function pickWeighted(list, weightOf) {
  const ws = list.map(weightOf)
  let t = rand() * ws.reduce((a, b) => a + b, 0)
  for (let i = 0; i < list.length; i++) { t -= ws[i]; if (t <= 0) return list[i] }
  return list[list.length - 1]
}
const evStats = { chosen: 0 }
function applyEffects(effects, r) {
  for (const e of effects ?? []) {
    if (e.money !== undefined && ECO) player.money = Math.round((player.money ?? 0) + e.money)
    if (e.perf !== undefined && player.job) player.job.perf = clamp(player.job.perf + e.perf, -10, 30)
    if (e.unlock) unlock(e.unlock)
    if (!r) continue
    if (e.short !== undefined) r.short = clamp(r.short + e.short, -100, 100)
    if (e.bond !== undefined) r.bond = clamp(r.bond + e.bond, 0, 100)
    if (e.setFlag) r.flags[e.setFlag] = true
    if (e.clearFlag) delete r.flags[e.clearFlag]
    if (e.next) r.queued = { id: e.next, due: day + (e.afterDays ?? 0), from: curOrigin }
    // 지연된 결과는 플레이어가 직접 고른 선택에만 생긴다 (자동 시뮬레이션은 봇의 선택도 셈)
    if (e.later && (curOrigin?.asked || !interactive)) (r.echoes ??= []).push({ ...e.later, due: day + (e.later.afterDays ?? 30), from: curOrigin })
    if (e.resent !== undefined) { const id = other(r).id; r.resent[id] = clamp((r.resent[id] ?? 0) + e.resent, 0, 100) }
    if (e.stage) changeStage(r, e.stage)
    if (e.contact) for (let i = 0; i < e.contact; i++) if (r.stage !== 'estranged' && CONTACT_PER_30D[r.stage] !== undefined) contactOnce(r)
  }
}
const pendingQueue = []   // 플레이어의 선택을 기다리는 이벤트 (interactive 모드)
function renderText(text, r, extra = {}) {
  const t = (text ?? '')
    .replace(/\{name\}/g, r ? other(r).name : '')
    .replace(/\{me\}/g, player.name)
    .replace(/\{child\}/g, extra.child?.name ?? '')
    .replace(/\{twin\}/g, extra.twin?.name ?? '')
    .replace(/\{job\}/g, JOB_BY_ID.get(player.job?.id)?.place ?? '일터')
    .replace(/\{item\}/g, extra.item ?? '')
    .replace(/\{prev\}/g, extra.prev?.name ?? '')
  return fixJosa(t)
}
const moneySum = (effects) => (effects ?? []).reduce((a, e) => a + (e.money ?? 0), 0)
const shortSum = (effects) => (effects ?? []).reduce((a, e) => a + (e.short ?? 0), 0)
// 선택 결과를 짧은 말로: "아이코 마음 ++", "유대 +", "나중에 이어질 일" (숫자 대신 +/++/+++)
const marks = (v) => (v > 0 ? '+' : '−').repeat(Math.abs(v) <= 2 ? 1 : Math.abs(v) <= 5 ? 2 : 3)
function feedbackOf(effects, r) {
  const out = []
  const sum = (k) => (effects ?? []).reduce((a, e) => a + (e[k] ?? 0), 0)
  const s = sum('short'), b = sum('bond'), m = sum('money'), pf = sum('perf')
  if (r && s) out.push({ text: `${other(r).name} 마음 ${marks(s)}`, tone: s > 0 ? 'good' : 'bad' })
  if (r && b) out.push({ text: `유대 ${marks(b)}`, tone: b > 0 ? 'good' : 'bad' })
  if (ECO && m) out.push({ text: `${m > 0 ? '+' : ''}${m}${ECO.unit}`, tone: m > 0 ? 'good' : 'bad' })
  if (pf && player.job) out.push({ text: `평판 ${marks(pf)}`, tone: pf > 0 ? 'good' : 'bad' })
  for (const e of effects ?? []) {
    if (e.stage && STAGE_KO[e.stage]) out.push({ text: `관계: ${STAGE_KO[e.stage]}`, tone: e.stage === 'estranged' ? 'bad' : 'good' })
    if (e.setFlag === 'secret') out.push({ text: '비밀을 알게 됨', tone: 'calm' })
    if (e.unlock) out.push({ text: '새 단서', tone: 'calm' })
  }
  if ((effects ?? []).some((e) => e.next || e.later)) out.push({ text: '나중에 이어질 일', tone: 'calm', later: true })
  return out
}
let curOrigin = null   // 지금 처리 중인 선택 (next/later 효과가 "언제 무엇을 골라서"인지 기억해 둔다)
function logEvent(ev, r, picked, extra) {
  const ctx = relCtx(r)
  const body = renderText(pickText(ev.text, ctx, NAMED), r, extra)
  const pickedText = picked ? renderText(pickText(picked.text, ctx, NAMED), r, extra) : ''
  const hook = ev.hook ?? 'contact'
  const total = (extra.delta ?? 0) + shortSum(ev.effects) + shortSum(picked?.effects)
  const txt = pickedText || body
  const money = moneySum(ev.effects) + moneySum(picked?.effects)
  const mtag = ECO && money ? ` (${money > 0 ? '+' : ''}${money}${ECO.unit})` : ''
  const entry = emit({
    kind: hook === 'contact' ? 'event' : 'moment', verboseOnly: true,
    line: fixJosa(`[${fmt()}] 🎭 ${ev.id}${picked ? ` → ${picked.id}` : ''}${r ? ` (${other(r).name})` : ''}${txt ? `: ${txt}` : ''}`),
    eventId: ev.id, hook, partnerId: r ? other(r).id : null, partnerName: r ? other(r).name : null,
    text: picked ? body : body + mtag, choiceId: picked?.id ?? null, choiceText: picked ? pickedText + mtag : pickedText,
    tone: total > 1.5 ? 'good' : total < -1.5 ? 'bad' : 'calm',
    // 사소한 일: 플레이어가 고르지 않은 일상 이벤트. 화면에서는 한 달에 한 줄로 묶인다
    minor: hook === 'contact' && !extra.asked && !ev.npc && !extra.from,
    notable: hook !== 'contact' || !!picked,
    asked: !!extra.asked, npc: !!ev.npc, from: extra.from ?? null,
    feedback: picked ? feedbackOf(picked.effects, r) : [],
  })
  if (curOrigin && !curOrigin.text) curOrigin.text = pickedText || body
  return entry
}
// 이벤트 하나를 실행한다. 선택지가 있으면
//   - 자동 모드(기본): 주인공 성격에 따른 가중치로 하나를 고른다 (플레이어 대신 고르는 봇, 시뮬레이션과 CLI용)
//   - interactive: 대기열에 넣고 플레이어가 game.choose()로 고를 때까지 시간을 멈춘다
let asksLeft = 0   // 이번 턴에 더 물어볼 수 있는 일상 이벤트 수 (턴마다 다시 정한다)
function runEvent(ev, r, extra = {}) {
  const ctx = relCtx(r)
  if (ev.once && r) (r.seen ??= {})[ev.id] = true
  const outer = curOrigin   // contact 효과로 이벤트 안에서 다른 이벤트가 돌 수 있어서 바깥 선택을 되살린다
  curOrigin = { when: fmt(), eventId: ev.id, choiceId: null }
  applyEffects(ev.effects, r)
  const avail = (ev.choices ?? []).filter((c) => matches(c.when, ctx, NAMED))
  // 일상 이벤트는 한 턴에 MAX_CONTACT_ASKS_PER_TURN번까지만 묻는다. 인물 전용·시점 이벤트·ask:true는 항상 묻는다
  const everyday = (ev.hook ?? 'contact') === 'contact' && !ev.npc && !ev.ask
  if (avail.length && interactive && !(everyday && asksLeft <= 0)) {
    if (everyday) asksLeft--
    pendingQueue.push({ type: 'event', ev, r, avail, extra })
    curOrigin = outer
    return
  }
  let picked = null
  if (avail.length) {
    picked = pickWeighted(avail, (c) => (c.weight ?? 1) *
      (c.weightBy ?? []).reduce((m, wb) => m * Math.max(0.1, 1 + (wb.per * player.traits[wb.axis]) / 10), 1))
    curOrigin = { when: fmt(), eventId: ev.id, choiceId: picked.id }
    applyEffects(picked.effects, r)
    evStats.chosen++
  }
  logEvent(ev, r, picked, extra)
  curOrigin = outer
}
// 이름 붙은 시점(결혼, 출생, 독립, 단절, 재회)에 맞는 이벤트를 풀에서 하나 뽑아 실행한다 (CK3의 on_action 방식).
function fireHook(name, r, extra = {}) {
  const ctx = relCtx(r)
  let pool = EVENTS.filter((e) => e.hook === name && eligible(e, r, ctx))
  if (pool.some((e) => e.npc)) pool = pool.filter((e) => e.npc)   // 그 인물 전용 장면이 있으면 그것을 쓴다
  if (!pool.length) return false
  const ev = pickWeighted(pool, (e) => e.weight ?? 1)
  if (r && ev.base) r.short = clamp(r.short + eventDelta(ev, player, other(r)), -100, 100)
  runEvent(ev, r, extra)
  return true
}

// 일상 이벤트 한 번 (만나서 생기는 일)
function contactOnce(r) {
  const from = r.queued && day >= r.queued.due ? r.queued.from ?? null : null   // 예전 선택이 이어 준 장면이면 그 선택을 기억한다
  const ev = pickEvent(r)
  recentEv.push(ev.id); if (recentEv.length > 12) recentEv.shift()
  const d = eventDelta(ev, player, other(r))
  r.short = clamp(r.short + d, -100, 100)
  tone = clamp(tone * 0.9 + 0.1 * clamp(d / 8, -1, 1), -1, 1)
  if (d > 0) stats.pos++
  else if (d < 0) stats.neg++
  runEvent(ev, r, from ? { delta: d, from } : { delta: d })
}

// 지연된 결과(later): 예전에 고른 선택이 몇 주~몇 달 뒤에 작은 장면으로 돌아온다
function echoStep() {
  for (const r of rels) {
    if (!r.echoes?.length) continue
    const due = r.echoes.filter((x) => day >= x.due)
    if (!due.length) continue
    r.echoes = r.echoes.filter((x) => day < x.due)
    if (!r.echoes.length) delete r.echoes
    if (['estranged', 'gone', 'deceased'].includes(r.stage)) continue   // 사이가 끊어졌으면 돌아올 일도 없다
    for (const x of due) {
      const effects = ['short', 'bond', 'money'].filter((k) => x[k]).map((k) => ({ [k]: x[k] }))
      applyEffects(effects, r)
      const text = renderText(oneOf(x.text), r)
      const s = (x.short ?? 0) + (x.bond ?? 0) * 2
      emit({
        kind: 'echo', line: `[${fmt()}] 🔁 ${text}`, text, tone: s > 0 ? 'good' : s < 0 ? 'bad' : 'calm', notable: true,
        partnerId: other(r).id, partnerName: other(r).name, from: x.from ?? null, feedback: feedbackOf(effects, r),
      })
    }
  }
}

// 효과(stage)나 행동으로 관계 단계를 바꾼다: 고백 수락 → lover, 청혼 수락 → spouse, 헤어짐/화해 → friend, 단절 → estranged
function changeStage(r, to) {
  const B = other(r)
  if (r.stage === to || r.stage === 'deceased' || r.stage === 'gone') return
  if (to === 'lover' || to === 'spouse') {
    const pr = partnerRel()
    if (pr && pr !== r) return   // 이미 다른 연인/배우자가 있다
    if (TIES) stealFrom(B)        // 마을에서 다른 사람과 사귀던 사람이면 그 사람과는 헤어진다
  }
  if (to === 'friend' && r.stage === 'estranged') return reconcile(r, B)
  if (to === 'estranged') return estrange(r, B)
  if (to === 'friend' && (r.stage === 'lover' || r.stage === 'spouse')) {
    r.stage = 'friend'
    r.peak = r.bond
    say(`🍂 ${B.name}와(과) 연인에서 친구로 돌아갔다`)
    note(player, 'cooled', `${B.name}와(과) 친구로 돌아감`)
    note(B, 'cooled', `${player.name}와(과) 친구로 돌아감`)
    return
  }
  setStage(r, to)
  if (to === 'spouse') marry(r, B)
}

function marry(r, B) {
  player.spouses = [...(player.spouses ?? []), B.id]
  player.married = true
  B.gen = player.gen   // 배우자는 주인공과 같은 세대 (영생 슬롯 계산)
  fireHook('marry', r)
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
  for (let i = 0; i < k; i++) contactOnce(r)
  const intimate = r.stage === 'lover' || r.stage === 'spouse'
  const settle = r.short * CFG.SETTLE_PER_DAY * DT * (r.short > 0 ? 1 - r.bond / 160 : 1)   // 높을수록 더 오르기 어려움
  const drift = (r.compat - 0.62) * CFG.COMPAT_DRIFT * DT                                    // 궁합이 낮으면 서서히 멀어짐
  r.bond = clamp(r.bond + settle + drift - CFG.IDLE_DECAY_PER_DAY * DT * (intimate ? 0.3 : 1), 0, 100)
  const mood = r.short                       // 이번 턴의 분위기 (감쇠 전 값으로 단계 판정)
  r.short *= Math.pow(CFG.SHORT_KEEP_PER_DAY, DT)
  r.peak = Math.max(r.peak, r.bond)

  // 단계 진행: data/milestones.json의 relationStages.transitions
  const ctx = { bond: r.bond, short: r.short, peak: r.peak, mood, romance: r.romance, noPartner: !partnerRel(), flags: r.flags, taken: !!(TIES && npcPartnerTie(B.id)) }
  const tr = MS.relationStages.transitions.find((t) => t.from === r.stage && matches(t.when, ctx))
  if (tr && (tr.chancePer30d === undefined || chance(perTurn(tr.chancePer30d)))) {
    if (tr.hook) {
      // 상대가 먼저 다가온다 (고백/청혼). 결과는 선택지 효과의 stage가 정한다
      r.cool ??= {}
      if (day - (r.cool[tr.hook] ?? -1e9) >= CFG.NPC_ASK_COOLDOWN_DAYS) { r.cool[tr.hook] = day; fireHook(tr.hook, r) }
    } else {
      setStage(r, tr.to)
      if (tr.effect === 'marry') marry(r, B)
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
    } else if (r.fixed) r.peak = r.bond   // 이웃은 떠나지 않는다. 다시 처음부터
    else partWays(r)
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
    const kids = residentMinors()
    if (kids.length) askFamilySplit(kids, B)
    else if (pregnancy) pregnancy.splitPending = true
  }
}

// 갈라설 때 아이를 누가 키울지: 직접 플레이하면 묻고, 자동 시뮬레이션은 반반
function askFamilySplit(kids, ex) {
  decide({ key: 'familySplit', targetId: ex.id, data: { childIds: kids.map((c) => c.id) } }, () => (chance(0.5) ? 'keep' : 'send'))
}
function familySplit(kids, ex, keep) {
  for (const child of kids) {
    if (keep) {
      say(`   👨‍👧 아이(${child.name})를 데리고 있기로 했다`, `${child.name}은(는) 나와 함께 지내기로 했다`)
      note(child, 'family', `부모가 갈라섰고 ${player.name}와(과) 함께 지내기로 함`)
    } else {
      say(`   👨‍👧 아이(${child.name})를 ${ex.name}와(과) 함께 내보냈다`, `${child.name}은(는) ${ex.name}와(과) 함께 떠났다`)
      child.status = 'independent'
      child.immortal = false
      note(child, 'family', `부모가 갈라서며 ${ex.name}와(과) 함께 떠남`)
    }
  }
}

function estrangedStep(r, B) {
  for (const p of [player, B]) r.resent[p.id] *= Math.exp(-CFG.RESENT_DECAY_PER_DAY * DT * (0.5 + (p.traits.안정성 + 10) / 20))
  if (chance(perTurn(0.012))) for (const p of [player, B]) r.resent[p.id] = Math.max(0, r.resent[p.id] - 15)   // 심리 변화
  const worst = Math.max(...Object.values(r.resent))
  if (worst < CFG.RECONCILE_BELOW && chance(perTurn(CFG.RECONCILE_CHANCE_PER_30D))) reconcile(r, B)
}

function reconcile(r, B) {
  {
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
const residentMinors = () => [...people.values()].filter((p) => p.status === 'resident' && ageOf(p) < CFG.ADULT_AGE).sort((a, b) => b.born - a.born)
// 막내가 아직 어리면(SIBLING_MIN_AGE 미만) 다음 아이는 기다린다
const babyAtHome = () => residentMinors().some((c) => ageOf(c) < CFG.SIBLING_MIN_AGE)

// 영생은 "이벤트 연쇄를 끝까지 완료"했을 때만 얻는다. 부부 유대와는 무관하다.
// 단계마다 최소 소요 기간과 성공 확률이 있고, 실패하면 이전 단계로 물러날 수도 있다.
// 단계 정의는 data/milestones.json의 immortality.chains (quest = 영생을 얻는 길, convert = 영생자가 다른 사람을 전환시키는 의식)
const QUEST = MS.immortality.chains.quest
const CONVERT = MS.immortality.chains.convert

// 2세대 슬롯 사용량: 영생이거나 선천 영생 기질을 가진(아직 미성년) 직계 자녀
// 세대는 지금 주인공 기준: 1세대 = 주인공과 배우자, 2세대 = 주인공의 자녀 (후계자가 이어 받으면 한 세대씩 내려간다)
const gen2Slots = () => [...people.values()].filter((p) => p.gen === player.gen + 1 && (p.immortal || p.innate) && p.status !== 'deceased' && p.status !== 'departed').length
const gen1Slots = () => [...people.values()].filter((p) => p.gen === player.gen && p.immortal && p.status !== 'deceased' && p.status !== 'departed').length

function grantImmortal(p, how) {
  p.immortal = true
  stats.immortal++
  say(`✨ ${p.name}의 노화가 멈췄다 (${ageOf(p)}세, ${how})`)
  note(p, 'immortal', `영생 (${ageOf(p)}세에서 노화 동결, ${how})`)
}

// ---------- 결정: 직접 플레이하면 대기열에 넣고 묻는다, 자동 시뮬레이션은 봇이 바로 고른다 ----------
function decide(entry, botPick) {
  if (interactive) { pendingQueue.push({ type: 'decision', ...entry }); return }
  resolveDecision(entry, botPick())
}
const botWeight = (c) => (c.weight ?? 1) * (c.weightBy ?? []).reduce((m, wb) => m * Math.max(0.1, 1 + (wb.per * player.traits[wb.axis]) / 10), 1)
const chainOf = (key) => (key === 'quest' ? QUEST : CONVERT)
const chainState = (key, targetId) => (key === 'quest' ? player.quest : people.get(targetId)?.conv)
function stepChoices(chain, st) {
  const step = chain.steps[st.stage]
  return step.choices?.length ? step.choices : [{ id: 'go', text: '해 본다' }]
}

// 영생의 길(quest)과 전환 의식(convert): 단계마다 minDays가 지나면 방법을 고르고, 고른 방법에 따라 한 번 굴린다.
// 실패하면 setbackOnFail 확률로 한 단계 물러나고 retryDays 뒤에 다시 고른다.
function chainTick(key, target) {
  const chain = chainOf(key)
  const st = chainState(key, target.id)
  if (!st || st.asking) return
  st.days += DT
  const step = chain.steps[st.stage]
  if (st.days < step.minDays || day < (st.waitUntil ?? 0)) return
  st.asking = true
  const choices = stepChoices(chain, st)
  decide({ key, targetId: target.id }, () => pickWeighted(choices, botWeight).id)
}
function questMod() {
  const md = QUEST.modifier
  if (!md) return 1
  const axisSum = md.axes.reduce((s, a) => s + player.traits[a], 0)
  return md.min + md.span * ((axisSum + 10 * md.axes.length) / (20 * md.axes.length))
}
function resolveChain(key, target, choiceId) {
  const chain = chainOf(key)
  const st = chainState(key, target.id)
  if (!st) return
  st.asking = false
  const c = stepChoices(chain, st).find((x) => x.id === choiceId)
  const total = chain.steps.length
  const who = key === 'quest' ? '영생의 길' : `${target.name}의 전환 의식`
  if (c.abandon) {
    if (key === 'quest') player.quest = null
    else target.conv = null
    say(`📜 ${who}을(를) 그만두었다`, `${who}을(를) 그만두었다`)
    note(key === 'quest' ? player : target, key, `${who}을(를) 그만둠`)
    return
  }
  const p = clamp(chain.steps[st.stage].chance * (key === 'quest' ? questMod() : 1) * (c.chanceMul ?? 1), 0.02, 0.97)
  if (chance(p)) {
    st.stage++; st.days = 0; st.waitUntil = 0
    if (st.stage >= total) {
      if (key === 'quest') { player.quest = null; grantImmortal(player, '영생의 길을 끝까지 걸음') }
      else { target.conv = null; stats.converted++; grantImmortal(target, `${player.name}에게 전환`) }
      return
    }
    say(`📜 ${who} ${st.stage}/${total}단계 통과`)
    note(key === 'quest' ? player : target, key, `${who} ${st.stage}/${total}단계 통과`)
    return
  }
  st.waitUntil = day + (chain.retryDays ?? 90)
  if (st.stage > 0 && chance(clamp((chain.setbackOnFail ?? 0.3) * (c.setbackMul ?? 1), 0, 1))) {
    st.stage--; st.days = 0
    say(`📜 ${who}에서 한 단계 물러났다 (${st.stage}/${total})`)
    note(key === 'quest' ? player : target, key, `${who}에서 한 단계 후퇴`)
  } else say(`📜 ${who}: 이번에는 잘 되지 않았다. 다시 때를 기다린다`)
}

// 영생의 길은 처음부터 보이지 않는다. 이벤트의 unlock 효과(단서)를 얻어야 '찾아 나서기'가 생긴다.
function unlock(what) {
  player.unlocks ??= {}
  if (player.unlocks[what]) return
  player.unlocks[what] = true
  if (what === 'quest') {
    say(`📜 늙지 않는 사람들에 대한 단서를 얻었다`, '늙지 않는 사람들에 대한 단서를 얻었다. 마음만 먹으면 그 길을 찾아 나설 수 있다.', { kind: 'quest', notable: true })
    note(player, 'quest', '영생의 단서를 얻음')
  }
}
function startQuest() {
  player.quest = { stage: 0, days: 0 }
  say(`📜 ${player.name}이(가) 영생의 길을 찾기 시작했다`)
  note(player, 'quest', '영생의 길을 찾기 시작')
}
function canConvert(B) {
  return player.immortal && !B.immortal && !B.conv && gen1Slots() < SLOTS.gen1
}
function startConvert(B) {
  B.conv = { stage: 0, days: 0 }
  say(`🕯️ ${player.name}이(가) ${B.name}의 전환 의식을 시작했다`)
  note(B, 'convert', '전환 의식 시작')
}

// 직접 플레이할 때는 플레이어가 행동으로 시작한다. 자동 시뮬레이션은 연간 확률로 시작한다.
function questStep() {
  if (!player.immortal) {
    if (!player.quest) {
      if (!interactive && player.unlocks?.quest && ageOf(player) >= QUEST.minAge && chance(perTurnAnnual(CFG.QUEST_START_PER_YEAR))) startQuest()
      return
    }
    return chainTick('quest', player)
  }
  const r = partnerRel()
  if (!r || r.stage !== 'spouse') return
  const B = other(r)
  if (B.conv) return chainTick('convert', B)
  if (!interactive && canConvert(B) && chance(perTurnAnnual(CFG.CONVERT_START_PER_YEAR))) startConvert(B)
}

function pregnancyStep() {
  if (pregnancy) {
    if (day >= pregnancy.dueDay) giveBirth()
    return
  }
  const r = partnerRel()
  if (!r || r.stage !== 'spouse' || babyAtHome()) return
  const B = other(r)
  // 임신은 여성이 하고, 배우자가 이성일 때만 가능. 그렇지 않은 부부는 입양으로 가족을 꾸릴 수 있다
  const bearers = player.gender === B.gender ? [] : [player, B].filter((p) => p.gender === 'F' && ageOf(p) >= CFG.FERTILE_MIN && ageOf(p) <= CFG.FERTILE_MAX)
  if (!bearers.length) {
    // 입양을 알아보기로 한 부부(adoptPlan 표식)는 훨씬 빨리 아이를 맞이한다
    const k = r.flags.adoptPlan ? CFG.ADOPT_PLAN_MUL : 1
    if (Math.max(ageOf(player), ageOf(B)) <= CFG.ADOPT_MAX_AGE && chance(perTurn(CFG.ADOPT_CHANCE_PER_30D * k))) { delete r.flags.adoptPlan; adopt(r, B) }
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
    name: nextName(), born: day - (age * 365 + randInt(0, 364)), gen: player.gen + 1, parents: [player.id, B.id], status: 'resident',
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

function bornChild(bearer, o, twinOf = null) {
  const { traits, src } = inheritTraits(bearer, o)
  const identical = twinOf && chance(CFG.IDENTICAL_TWIN_SHARE)
  const child = makePerson({
    name: nextName(), born: day, gen: Math.max(bearer.gen, o.gen) + 1, parents: [bearer.id, o.id], status: 'resident',
    genes: identical ? json(twinOf.genes) : inheritGenes(bearer, o), traits, inherited: src,
    gender: identical ? twinOf.gender : chance(0.5) ? 'F' : 'M',
  })
  if (twinOf) { child.twin = twinOf.id; twinOf.twin = child.id; if (identical) child.identical = twinOf.identical = true }
  stats.births++
  return child
}
function giveBirth() {
  const { bearer, other: o, splitPending } = pregnancy
  const child = bornChild(bearer, o)
  const twin = chance(CFG.TWIN_CHANCE) ? bornChild(bearer, o, child) : null
  if (twin) stats.twins = (stats.twins ?? 0) + 1
  if ((bearer.immortal || o.immortal) && gen2Slots() < SLOTS.gen2 && chance(MS.immortality.innateChance)) {
    child.innate = true   // 아주 희박한 확률로 영생이 유전됨: 성인이 되는 순간 노화가 멈춘다
    stats.innate++
    say(`🧬 ${child.name}은(는) 영생의 기질을 타고났다 (성인이 되면 노화가 멈춘다)`)
    note(child, 'innate', '영생의 기질을 타고남')
  }
  pregnancy = null
  const kids = twin ? [child, twin] : [child]
  for (const c of kids) {
    const inh = AXES.filter((a) => c.inherited[a]).map((a) => `${a}←${c.inherited[a]}`).join(', ') || '없음'
    say(`👶 ${c.name}${g(c)} 출생 | ${look(c)} | 성격: ${traitStr(c)}`, twin ? null : `${c.name}이(가) 태어났다`, { personId: c.id })
    say(`   성격 유전: ${inh}`, null)
    note(c, 'born', `${bearer.name}와(과) ${o.name} 사이에서 ${twin ? (child.identical ? '일란성 쌍둥이로 ' : '쌍둥이로 ') : ''}태어남`)
    note(player, 'born', `${c.name} 출생`)
  }
  if (twin) say(`👶 쌍둥이 ${child.name}, ${twin.name}이(가) 태어났다${child.identical ? ' (일란성)' : ''}`, `쌍둥이 ${child.name}와(과) ${twin.name}이(가) 태어났다`, { personId: child.id })
  const pr = rels.find((x) => x.b === (bearer === player ? o : bearer).id) ?? null
  if (!(twin && fireHook('twins', pr, { child, twin }))) fireHook('birth', pr, { child })
  if (splitPending) askFamilySplit(kids, o === player ? bearer : o)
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
      if (chance(perTurn(interactive ? CFG.CHILD_DRIFT_PER_30D.interactive : CFG.CHILD_DRIFT_PER_30D.auto))) {   // 저절로 조금씩 바뀌는 성격
        const ax = pick(AXES)
        c.traits[ax] = clamp(c.traits[ax] + pick([-1, 1]), -10, 10)
      }
    } else if (!c.immortal && !c.asking) {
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
  if (player.immortal && gen2Slots() < SLOTS.gen2) {
    if (c.asking) return
    c.asking = true
    decide({ key: 'childImmortal', targetId: c.id }, () => (chance(CFG.CHILD_IMMORTAL_CHANCE) ? 'convert' : 'release'))
  } else {
    independence(c)
  }
}

function convertChild(c) {
  {
    c.immortal = true
    stats.immortal++
    stats.converted++
    say(`✨ 성인이 된 ${c.name}을(를) 전환시켰다 (2세대 슬롯 사용, ${ageOf(c)}세에서 노화 동결)`)
    note(c, 'immortal', `영생 (${ageOf(c)}세에서 노화 동결, ${player.name}에게 전환)`)
    note(player, 'immortal', `${c.name}을(를) 전환시킴`)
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
  const r = p === player ? null : rels.find((x) => x.a === p.id || x.b === p.id)   // 주인공은 모든 관계의 한쪽이라 찾지 않는다
  if (r) {
    if (r.stage === 'spouse') note(player, 'bereaved', `배우자 ${p.name} 사별`)
    r.prevStage = r.stage
    r.endedDay = day
    r.stage = 'deceased'
    if (focusId === p.id) focusId = null
  }
  for (const c of people.values()) if (c.parents.includes(p.id) && c.id !== p.id) note(c, 'bereaved', `${p.name} 사망 소식`)
  if (p === player) {
    if (CFG.SUCCESSION && heirCandidates(p).length) heirPending = 'death'
    else ended = true
  }
}

function lifeStep() {
  for (const p of [...people.values()]) {
    if (p.status === 'deceased' || p.status === 'departed') continue
    if (p.immortal) p.frozenDays += DT
    const age = ageOf(p)
    if (!p.immortal && age >= CFG.ADULT_AGE) {
      const q = age < 60 ? 0.0008 : 0.004 * Math.exp((age - 60) / 7.5)
      // q가 1을 넘으면(100세 이상) 턴당 확률이 NaN이 되어 아무도 죽지 않던 문제가 있어 1로 막는다
      if (chance(perTurnAnnual(Math.min(1, q)))) { die(p); if (ended || heirPending) return; continue }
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
    if (p.married && p.gen === player.gen + 1 && age >= 22 && age <= 42 && p.kids < 3 && chance(perTurnAnnual(0.18))) {
      p.kids++
      const ghost = { genes: randomGenes(), traits: randomTraits(), name: '배우자' }
      const { traits, src } = inheritTraits(p, ghost)
      const gc = makePerson({ name: nextName(), born: day, gen: p.gen + 1, parents: [p.id], status: 'independent', genes: inheritGenes(p, ghost), traits, inherited: src, gender: chance(0.5) ? 'F' : 'M' })
      note(gc, 'born', `${p.name}의 자녀로 태어남`)
      note(p, 'born', `${gc.name} 출생`)
      note(player, 'grandchild', `손주 ${gc.name} 출생 (${p.name}의 자녀)`)
      say(`🍼 손주 ${gc.name} 탄생 (${p.name}의 자녀) | ${look(gc)}`, `손주 ${gc.name}이(가) 태어났다 (${p.name}의 자녀)`, { personId: gc.id })
    }
  }
}

// ===================== 후계자 (세대 교체) =====================
// 주인공이 세상을 떠나거나 영생자로서 세상 뒤편으로 물러나면, 어른이 된 자녀(없으면 손주) 가운데 한 명으로 이어 간다.
// 부모가 쌓은 인연(유대의 일부), 원한(상대가 품은 앙금의 일부), 유산과 집안 살림을 물려받는다.
let heirPending = null      // 'death'이면 이번 턴 끝에 뒤를 이을 사람을 정한다
let rootId = null           // 가계도 맨 위 (처음 주인공)
const lineage = []          // 주인공이었던 사람들 (차례대로)
const KIN_KO = { parent: '부모', stepparent: '새 부모' }
const isAround = (c) => c.status === 'resident' || c.status === 'independent'

function heirCandidates(p) {
  const adult = (c) => isAround(c) && ageOf(c) >= CFG.ADULT_AGE
  const kids = [...people.values()].filter((c) => c.parents.includes(p.id) && c.id !== p.id)
  const direct = kids.filter(adult)
  if (direct.length) return direct.sort((a, b) => a.born - b.born)
  const kidIds = new Set(kids.map((c) => c.id))
  return [...people.values()].filter((c) => c.parents.some((id) => kidIds.has(id)) && adult(c)).sort((a, b) => a.born - b.born)
}
const heirsOf = (q) => (q.data?.candidateIds ?? []).map((id) => people.get(id)).filter((c) => c && isAround(c))
const heirRole = (c) => (c.parents.includes(player.id) ? (c.status === 'resident' ? '함께 사는 자녀' : '독립한 자녀') : '손주') + (c.immortal ? ', 영생' : '') + (c.married ? ', 기혼' : '')

function askSuccession(reason) {
  heirPending = null
  const cands = heirCandidates(player)
  if (!cands.length) { ended = true; return }
  if (reason === 'death') {
    // 주인공이 바뀌면 기다리던 다른 선택은 의미가 없어진다
    pendingQueue.length = 0
    for (const p of people.values()) { p.asking = false; if (p.quest) p.quest.asking = false; if (p.conv) p.conv.asking = false }
  }
  const bot = cands.find((c) => c.status === 'resident') ?? cands[0]   // 자동 진행: 함께 사는 자녀, 없으면 맏이
  decide({ key: 'succession', targetId: player.id, data: { reason, candidateIds: cands.map((c) => c.id) } }, () => `heir_${bot.id}`)
}

function resolveSuccession(q, choiceId) {
  const prev = people.get(q.targetId)
  if (choiceId === 'stay') { actionPoints++; return }   // 물러나기를 그만두면 쓴 시간을 돌려준다
  const h = heirsOf(q).find((c) => `heir_${c.id}` === choiceId)
  if (!h) {
    ended = true
    say(`🕯️ ${prev.name}의 이야기가 여기서 끝났다`, null)
    return
  }
  if (q.data.reason === 'retire') retire(prev)
  becomeHeir(prev, h)
}

// 영생자가 세상 뒤편으로 물러난다. 함께 시간을 멈춘 배우자는 같이 떠난다
function retire(p) {
  note(p, 'retired', `${ageOf(p)}세의 모습 그대로 세상 뒤편으로 물러남`)
  p.retired = true
  p.status = 'departed'
  p.lastSeenAge = ageOf(p)
  say(`🌫️ ${p.name}이(가) 늙지 않는 몸으로 세상 뒤편으로 물러났다`, `${p.name}은(는) 늙지 않는 몸 그대로 세상 뒤편으로 물러났다. 소식은 가끔 바람결에만 들려올 것이다.`, { kind: 'immortal' })
  const r = partnerRel()
  if (r?.stage === 'spouse' && other(r).immortal) {
    const B = other(r)
    note(B, 'retired', `${p.name}와(과) 함께 세상 뒤편으로 물러남`)
    B.retired = true
    B.status = 'departed'
    B.lastSeenAge = ageOf(B)
    r.prevStage = r.stage
    r.endedDay = day
    r.stage = 'gone'
    say(`🌫️ ${B.name}도 함께 떠났다`, `${B.name}도 그 곁을 따라 떠났다.`, { kind: 'immortal' })
  }
}

const bondAt = (to) => MS.relationStages.transitions.find((t) => t.to === to)?.when?.bond?.gte ?? 0
// 물려받은 유대에 맞는 단계 (원래 단계보다 높아지지 않고, 연인·배우자는 많아야 친구)
function stageForBond(bond, was) {
  const s = bond >= bondAt('friend') ? 'friend' : bond >= bondAt('acquaintance') ? 'acquaintance' : 'stranger'
  return STAGE_IDX[s] <= STAGE_IDX[was] ? s : was
}

function becomeHeir(prev, h) {
  const parentIds = new Set(h.parents)
  let kept = 0, grudges = 0, parentRel = null
  // 1. 부모의 인연과 원한을 물려받는다
  for (const r of rels) {
    const B = other(r)   // 아직 player는 prev
    const theirs = r.resent?.[B.id] ?? 0, mine = r.resent?.[prev.id] ?? 0
    const kin = parentIds.has(B.id) ? 'parent' : r.stage === 'spouse' ? 'stepparent' : null
    if (r.a === prev.id) r.a = h.id
    else r.b = h.id
    Object.assign(r, { flags: {}, queued: null, cool: {}, short: 0, compat: overallCompat(h, B), resent: { [h.id]: 0, [B.id]: 0 } })
    // 가족 표시는 바로 윗세대에만 (할머니·할아버지가 된 사람은 보통 인연으로 돌아간다)
    if (kin) { r.kin = kin; r.romance = false } else delete r.kin
    r.fixed = !!B.fixed || !!kin
    if (r.stage === 'gone' || r.stage === 'deceased') { r.prevStage = null; if (!kin) r.fixed = false; continue }   // 부모의 지난 인연은 목록에 남기지 않는다
    if (kin) {
      // 살아 있는 부모(또는 새 부모)는 가족으로 곁에 남는다. 부부 사이의 앙금은 자녀에게 넘어가지 않는다
      r.stage = 'friend'
      r.fixed = true
      r.bond = Math.max(kin === 'parent' ? CFG.HEIR_PARENT_BOND : bondAt('friend'), r.bond * CFG.HEIR_BOND_SHARE)
      if (kin === 'parent') parentRel = r
    } else if (r.stage === 'estranged') {
      r.resent = { [h.id]: mine * CFG.HEIR_OWN_RESENT_SHARE, [B.id]: theirs * CFG.HEIR_RESENT_SHARE }
      r.bond *= CFG.HEIR_BOND_SHARE
      grudges++
      note(B, 'grudge', `${prev.name}에 대한 앙금이 ${h.name}에게로 이어짐`)
    } else {
      const was = r.stage
      r.bond *= CFG.HEIR_BOND_SHARE
      r.stage = stageForBond(r.bond, was)
      r.romance = r.romance && was !== 'lover' && was !== 'spouse' && Math.abs(ageOf(B) - ageOf(h)) <= CFG.HEIR_ROMANCE_AGE_GAP
      if (r.stage !== 'stranger') kept++
    }
    r.peak = r.bond
  }
  // 2. 따로 살며 결혼한 자녀는 배우자와 아이들을 데리고 온다 (그동안은 요약 소식으로만 있었다)
  if (h.married && !h.spouses?.length) {
    const used = new Set([...people.values()].filter((p) => p.status !== 'deceased').map((p) => p.name))
    const free = SOCIAL.names.filter((n) => !used.has(n))
    const age = clamp(ageOf(h) + randInt(-4, 4), CFG.ADULT_AGE, 90)
    const S = makePerson({
      name: free.length ? pick(free) : pick(SOCIAL.names), born: day - (age * 365 + randInt(0, 364)), genes: randomGenes(), traits: randomTraits(),
      gender: chance(0.85) ? (h.gender === 'F' ? 'M' : 'F') : h.gender, gen: h.gen, status: 'npc',
    })
    const r = makeRel(h, S, { romance: true })
    r.stage = 'spouse'
    r.since = day - 5 * 365   // 오래전에 결혼한 사이 (화면에 "새로 만남"으로 뜨지 않게)
    r.bond = r.peak = randInt(50, 70)
    r.short = 5
    h.spouses = [S.id]
    note(S, 'married', `${h.name}의 배우자`)
    for (const c of people.values()) {
      if (!c.parents.includes(h.id) || c.status !== 'independent') continue
      if (c.parents.length === 1) c.parents.push(S.id)
      if (ageOf(c) < CFG.ADULT_AGE) c.status = 'resident'
    }
  }
  for (const c of people.values()) if (c.parents.includes(h.id) && c.status === 'independent' && ageOf(c) < CFG.ADULT_AGE) c.status = 'resident'
  // 3. 유산: 돈(빚은 물려받지 않는다), 물건, 집
  let estate = 0
  if (ECO) {
    ensureEcon(h)
    estate = Math.round(Math.max(0, prev.money ?? 0) * (1 - CFG.INHERIT_TAX))
    h.money = Math.round(h.money + estate)
    for (const [k, n] of Object.entries(prev.inv ?? {})) h.inv[k] = (h.inv[k] ?? 0) + n
    h.comfort = Math.max(h.comfort ?? 0, prev.comfort ?? 0)
    h.owned = [...new Set([...(h.owned ?? []), ...(prev.owned ?? [])])]
  }
  if (prev.unlocks?.quest || prev.immortal) (h.unlocks ??= {}).quest = true   // 부모가 남긴 단서
  if (pregnancy?.bearer === prev) pregnancy = null
  for (const p of people.values()) p.conv = null
  h.status = 'player'
  h.quest = null
  player = h
  ensureWishes(h)   // 이어 받은 사람은 자기 소원 목록으로 시작한다
  lineage.push(h.id)
  focusId = null
  parentFocusId = null
  tone = 0
  recentEv.length = 0
  stats.heirs = (stats.heirs ?? 0) + 1
  say(`👑 ${h.name}(${ageOf(h)}세)이(가) ${prev.name}의 뒤를 이었다 (${lineage.length}대째)`, `${h.name}이(가) ${prev.name}의 뒤를 이었다. 이제부터는 ${h.name}의 이야기다.`, { kind: 'heir', notable: true })
  const parts = [kept ? `${prev.name}을(를) 기억하는 사람 ${kept}명` : null, grudges ? `풀리지 않은 원한 ${grudges}건` : null, ECO && estate ? `유산 ${won(estate)}` : null].filter(Boolean)
  if (parts.length) say(`   물려받음: ${parts.join(', ')}`, `물려받은 것: ${parts.join(', ')}.`, { kind: 'heir', notable: true })
  if (ECO && (prev.money ?? 0) < 0) say(`   ${prev.name}의 빚(${won(-prev.money)})은 물려받지 않았다`, `${prev.name}이(가) 남긴 빚은 물려받지 않기로 했다.`, { kind: 'heir' })
  note(h, 'heir', `${ageOf(h)}세에 ${prev.name}의 뒤를 이음 (${lineage.length}대째)`)
  note(prev, 'heir', `${h.name}이(가) 뒤를 이음`)
  fireHook('heir', parentRel, { prev })
}

// ===================== 초기 설정 =====================
let player = makePerson({
  name: playerName, born: -(20 * 365 + randInt(0, 364)), genes: randomGenes(), traits: randomTraits(),
  gender: CFG.PLAYER_GENDER, gen: 1, status: 'player',
})
ensureEcon(player)
rootId = player.id
lineage.push(player.id)
const opposite = CFG.PLAYER_GENDER === 'F' ? 'M' : 'F'
let candidates = []
if (NPCS) {
  // data/npcs.json의 이웃: 처음부터 마을에 살고, 떠나지 않는다
  for (const n of NPCS.filter((x) => (x.arrive ?? 'start') === 'start')) {
    const B = makePerson({
      name: n.name, born: -(n.age * 365 + randInt(0, 364)), genes: { hair: [...n.hair], eye: [...n.eye], skin: n.skin }, traits: { ...n.traits },
      gender: n.gender, gen: 1, status: 'npc', fixed: true, npcId: n.id, bio: n.bio,
    })
    const r = makeRel(player, B, { fixed: true, romance: n.romance })
    r.stage = n.stage ?? 'stranger'
    r.bond = r.peak = n.bond ?? 3
    candidates.push(B)
  }
} else {
  // npcs.json 없이 만들면 예전 테스트용 구성: 이성 후보 2명 + 동성 후보 1명
  candidates = ['하람', '이솔', '나래'].map((n, i) =>
    makePerson({
      name: n, born: -(randInt(19, 24) * 365 + randInt(0, 364)), genes: randomGenes(), traits: randomTraits(),
      gender: i < 2 ? opposite : CFG.PLAYER_GENDER, gen: 1, status: 'npc',
    }))
  for (const c of candidates) makeRel(player, c)
}

// ===================== 새로운 만남 / 멀어짐 =====================
// 곁에 있는 사람은 고정이 아니다. 가끔 새 사람을 만나고, 가까워지지 못한 사람은 자연스럽게 떠난다.
// 규칙은 data/milestones.json의 social (maxActive, meetPer30d, names, drift)
const ACTIVE_STAGES = new Set(['stranger', 'acquaintance', 'friend', 'lover', 'spouse', 'estranged'])
const activeRels = () => rels.filter((r) => ACTIVE_STAGES.has(r.stage))

// 나중에 찾아오는 주요 인물: npcs.json 순서대로 한 명씩 마을에 온다. 와서는 이웃처럼 떠나지 않는다
function arrivalStep() {
  if (!NPCS) return
  const met = new Set([...people.values()].map((p) => p.npcId).filter(Boolean))
  const n = NPCS.find((x) => x.arrive === 'later' && !met.has(x.id))
  if (!n || !chance(perTurn(CFG.ARRIVAL_CHANCE_PER_30D))) return
  const B = makePerson({
    name: n.name, born: day - (n.age * 365 + randInt(0, 364)), genes: { hair: [...n.hair], eye: [...n.eye], skin: n.skin }, traits: { ...n.traits },
    gender: n.gender, gen: 1, status: 'npc', fixed: true, npcId: n.id, bio: n.bio,
  })
  const r = makeRel(player, B, { fixed: true, romance: n.romance })
  r.stage = n.stage ?? 'stranger'
  r.bond = r.peak = n.bond ?? 3
  r.short = 4
  stats.met++
  say(`🌱 ${B.name}이(가) 마을에 왔다 (${n.age}세)`)
  note(player, 'met', `${B.name}와(과) 처음 만남`)
  note(B, 'met', `마을에 옴, ${player.name}와(과) 처음 만남 (${n.age}세)`)
  fireHook('meet', r)
}

function meetSomeone(o = {}) {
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
  if (o.via) {
    const text = renderTie(oneOf(TIES.news.introduced), o.via, B)
    say(`🌱 ${text} (${age}세)`, text, { kind: 'meet', personIds: [o.via.id, B.id] })
    note(player, 'met', `${B.name}와(과) 처음 만남 (${o.via.name}의 소개)`)
    note(B, 'met', `${o.via.name}의 소개로 ${player.name}와(과) 처음 만남 (${age}세)`)
  } else {
    say(`🌱 ${B.name}을(를) 처음 만났다 (${age}세)`)
    note(player, 'met', `${B.name}와(과) 처음 만남`)
    note(B, 'met', `${player.name}와(과) 처음 만남 (${age}세)`)
  }
  fireHook('meet', r)
  return B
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
    if (B.id === focusId || r.fixed) continue   // 함께 시간을 보내는 사람과 이웃은 떠나지 않는다
    const rule = SOCIAL.drift.find((d) => d.stage === r.stage)
    if (!rule || day - (r.since ?? 0) < (rule.minDays ?? 0) || !matches(rule.when, relCtx(r), NAMED)) continue
    if (chance(perTurn(rule.chancePer30d))) partWays(r)
  }
  const n = activeRels().filter((r) => !r.fixed).length   // 이웃은 상한에 세지 않는다
  if (n >= SOCIAL.maxActive || !SOCIAL.meetPer30d) return
  const social = 0.6 + 0.8 * ((player.traits.사교성 + 10) / 20)   // 사교적일수록 자주 만난다
  const lonely = n <= 2 ? 1.8 : 1                                   // 곁에 사람이 적으면 더 자주
  const room = 1 - n / SOCIAL.maxActive                              // 상한에 가까울수록 새 만남이 줄어든다
  if (chance(perTurn(clamp(SOCIAL.meetPer30d * social * lonely * room, 0, 1)))) meetSomeone()
}

// ===================== 인생 목표 (소원, data/wishes.json) =====================
// 나이와 성격에 맞는 소원이 가끔 마음에 생긴다. 직접 플레이하면 품을지 묻고, 이루면 기록과 작은 보상이 남는다.
// 이루는 조건(goal)은 행동 하나가 아니라 삶의 상태(친구 수, 결혼, 아이, 돈, 직급 …)나 "소원이 생긴 뒤 해낸 행동 횟수"(did:)로 본다.
function ensureWishes(p) {
  if (!WD) return
  p.wishes ??= { active: [], done: [], retry: {} }
  p.counts ??= {}
}
const bump = (key) => { if (WD) player.counts[key] = (player.counts[key] ?? 0) + 1 }
const isMine = (c) => c.parents.includes(player.id)
// 소원 조건에서 쓰는 주인공의 삶 전체 상태 (game-data.js의 WISH_KEYS)
function lifeCtx() {
  const live = rels.filter((r) => ACTIVE_STAGES.has(r.stage) && r.stage !== 'estranged')
  const kids = [...people.values()].filter((c) => c.gen === 2 && isMine(c))
  const kidIds = new Set(kids.map((c) => c.id))
  return {
    age: ageOf(player), married: !!partnerRel() && partnerRel().stage === 'spouse', partner: !!partnerRel(),
    friends: live.filter((r) => ['friend', 'lover', 'spouse'].includes(r.stage)).length,
    bestBond: live.reduce((m, r) => Math.max(m, r.bond), 0),
    estranged: rels.filter((r) => r.stage === 'estranged').length,
    children: kids.length, kids: residentMinors().length,
    grandkids: [...people.values()].filter((c) => c.gen === 3 && c.parents.some((id) => kidIds.has(id))).length,
    money: player.money ?? 0, employed: !!player.job, jobLevel: player.job ? player.job.level + 1 : 0, comfort: player.comfort ?? 0,
    secrets: rels.filter((r) => NPC_BY_ID.get(other(r).npcId)?.secret && (r.flags?.secret || r.peak >= CFG.SECRET_BOND)).length,
    immortal: !!player.immortal, questOpen: !!player.unlocks?.quest,
  }
}
// did:행동 = 소원이 생긴 뒤로 늘어난 횟수
function wishCtx(entry, base) {
  const ctx = { ...base }
  for (const k of WISH_COUNTERS) ctx[`did:${k}`] = (player.counts[k] ?? 0) - (entry?.base?.[k] ?? player.counts[k] ?? 0)
  return ctx
}
const wishExpire = (w) => w.expireDays ?? WD.settings.expireDays
// 지금 떠오를 수 있는 소원: 나이와 조건이 맞고, 이미 품고 있거나 이루지 않았고(repeat 제외), 쉬는 중이 아니며, 벌써 이루어진 상태가 아닌 것
function wishCandidates() {
  const st = player.wishes
  const base = lifeCtx()
  const pend = new Set(pendingQueue.filter((q) => q.key === 'wish').map((q) => q.data.wishId))
  return WD.wishes.filter((w) => {
    if (base.age < w.age[0] || base.age > w.age[1]) return false
    if (st.active.some((a) => a.id === w.id) || pend.has(w.id)) return false
    if (!w.repeat && st.done.some((d) => d.id === w.id)) return false
    if (day < (st.retry[w.id] ?? -1e9) + WD.settings.retryDays) return false
    const ctx = wishCtx(null, base)
    return matches(w.when, ctx) && !matches(w.goal, ctx)
  })
}
function pickWish() {
  const pool = wishCandidates()
  return pool.length ? pickWeighted(pool, botWeight) : null
}
function addWish(w, log = true) {
  player.wishes.active.push({ id: w.id, since: day, base: { ...player.counts } })
  note(player, 'wish', `소원이 생김: ${w.label}`)
  if (log) emit({ kind: 'wish', line: `[${fmt()}] 🌠 소원: ${w.label}`, text: fixJosa(`마음속에 작은 소원이 생겼다. ${w.label}.`), tone: 'calm', notable: true })
}
function resolveWish(id, keep) {
  const w = WISH_BY_ID.get(id)
  if (!w) return
  if (keep && player.wishes.active.length < WD.settings.maxActive) addWish(w)
  else player.wishes.retry[id] = day   // 흘려보낸 소원은 retryDays 뒤에 다시 떠오를 수 있다
}
function fulfill(entry, w) {
  const st = player.wishes
  st.active = st.active.filter((a) => a !== entry)
  st.done.push({ id: w.id, day, when: fmt(), age: ageOf(player) })
  st.retry[w.id] = day
  stats.wishes = (stats.wishes ?? 0) + 1
  const rw = w.reward ?? {}
  if (rw.money && ECO) player.money = Math.round(player.money + rw.money)
  for (const [ax, d] of Object.entries(rw.traits ?? {})) player.traits[ax] = clamp(player.traits[ax] + d, -10, 10)
  const text = fixJosa(`소원을 이루었다. ${w.label}. ${w.doneText}`)
  emit({ kind: 'wish', line: `[${fmt()}] 🌟 소원 성취: ${w.label}${rewardText(w) ? ` (${rewardText(w)})` : ''}`, text, tone: 'good', notable: true, wishId: w.id, reward: rewardText(w) })
  note(player, 'wish', `소원을 이룸: ${w.label}`)
}
function fade(entry, w, why) {
  const st = player.wishes
  st.active = st.active.filter((a) => a !== entry)
  st.retry[w.id] = day
  emit({ kind: 'wish', line: `[${fmt()}] 🌫 소원 흐려짐: ${w.label}`, text: fixJosa(why), tone: 'calm', notable: false })
  note(player, 'wish', `소원이 흐려짐: ${w.label}`)
}
const rewardText = (w) => {
  const rw = w.reward ?? {}
  return [rw.money && ECO ? `+${won(rw.money)}` : null, ...Object.entries(rw.traits ?? {}).map(([ax, d]) => `${ax} ${d > 0 ? '+' : ''}${d}`)].filter(Boolean).join(', ')
}
// 난수를 쓰지 않는다: 행동이나 선택 직후에 불러도 시드 진행이 바뀌지 않는다
function checkWishes() {
  if (!WD || ended) return
  const base = lifeCtx()
  for (const entry of [...player.wishes.active]) {
    const w = WISH_BY_ID.get(entry.id)
    if (!w) { player.wishes.active = player.wishes.active.filter((a) => a !== entry); continue }   // 데이터에서 지운 소원
    if (matches(w.goal, wishCtx(entry, base))) fulfill(entry, w)
  }
}
function wishStep() {
  if (!WD) return
  checkWishes()
  const age = ageOf(player)
  for (const entry of [...player.wishes.active]) {
    const w = WISH_BY_ID.get(entry.id)
    if (age > w.age[1]) fade(entry, w, `${w.label}. 그 소원은 이제 마음속에서 조용히 내려놓았다.`)
    else if (day - entry.since > wishExpire(w)) fade(entry, w, `${w.label}. 오래 품었던 그 소원이 어느새 흐려졌다.`)
  }
  if (player.wishes.active.length >= WD.settings.maxActive || pendingQueue.some((q) => q.key === 'wish')) return
  if (!chance(perTurn(WD.settings.spawnPer30d))) return
  const w = pickWish()
  if (w) decide({ key: 'wish', targetId: player.id, data: { wishId: w.id } }, () => 'keep')
}
// 플레이어가 품고 있던 소원을 내려놓는다 (시간을 쓰지 않음)
function dropWish(id) {
  if (!WD) throw new Error('소원이 없는 게임입니다')
  const entry = player.wishes.active.find((a) => a.id === id)
  if (!entry) throw new Error('품고 있는 소원이 아닙니다')
  fade(entry, WISH_BY_ID.get(id), `${WISH_BY_ID.get(id).label}. 지금의 나에게는 맞지 않는 소원 같아 내려놓았다.`)
}
// 진행도: goal이 { 키: { gte: n } } 하나뿐이면 지금 값/목표를 보여 준다
function wishProgress(w, ctx) {
  const keys = Object.keys(w.goal)
  if (keys.length !== 1) return null
  const spec = w.goal[keys[0]]
  if (!spec || typeof spec !== 'object' || spec.gte === undefined) return null
  return { now: Math.max(0, Math.min(Math.round(ctx[keys[0]] ?? 0), spec.gte)), target: spec.gte }
}
function wishesView() {
  if (!WD) return null
  const base = lifeCtx()
  return {
    max: WD.settings.maxActive,
    active: player.wishes.active.map((a) => {
      const w = WISH_BY_ID.get(a.id)
      if (!w) return null
      const left = Math.min(wishExpire(w) - (day - a.since), (w.age[1] - ageOf(player) + 1) * 365)
      return { id: w.id, label: w.label, desc: w.desc, progress: wishProgress(w, wishCtx(a, base)), reward: rewardText(w) || null, yearsLeft: Math.max(0, Math.ceil(left / 365)) }
    }).filter(Boolean),
    done: player.wishes.done.map((d) => ({ ...d, label: WISH_BY_ID.get(d.id)?.label ?? d.id })).reverse(),
  }
}
// ===================== 마을 인물끼리의 관계 (data/ties.json) =====================
// 주인공이 끼지 않은 사이: 서로 알게 되고, 친구가 되고, 다투고, 사귀고, 결혼하고, 헤어진다.
// 주인공은 일기로 소식을 듣고, 가끔 장면(scenes)에 끼어든다. ties.json이 없으면 이 기능은 꺼진다.
const TIES = TD
const TC = TIES?.config ?? {}
let ties = []   // { a, b, aff(-100~100), stage: known|friend|rival|dating|married, since, compat, romance }
const TIE_KO = { known: '아는 사이', friend: '친구', rival: '앙숙', dating: '연애 중', married: '부부' }
const tieKey = (x, y) => (x < y ? `${x}:${y}` : `${y}:${x}`)
const tieOf = (x, y) => ties.find((t) => tieKey(t.a, t.b) === tieKey(x, y)) ?? null
const tieOther = (t, id) => people.get(t.a === id ? t.b : t.a)
const relWith = (id) => rels.find((r) => other(r).id === id && ACTIVE_STAGES.has(r.stage)) ?? null
// 마을 사람: 주인공과 이어진(멀어지거나 떠나지 않은) 성인 NPC
const townsfolk = () => rels.filter((r) => ACTIVE_STAGES.has(r.stage) && other(r).status === 'npc' && ageOf(other(r)) >= CFG.ADULT_AGE).map(other)
// 그 사람이 마을 안에서 연애 중이거나 결혼했나 (주인공의 연인·배우자는 따로 본다)
const npcPartnerTie = (id) => ties.find((t) => (t.a === id || t.b === id) && (t.stage === 'dating' || t.stage === 'married')) ?? null
const isPlayersPartner = (id) => { const pr = partnerRel(); return !!pr && other(pr).id === id }
const single = (p) => !npcPartnerTie(p.id) && !isPlayersPartner(p.id)
// 일기에는 내가 가깝게 지내는 사람(친구 이상)의 소식이나 마을의 큰 소식(연애, 결혼, 이별)만 남긴다. 나머지는 인물 기록에만
// 친구가 되거나 화해한 소식은 두 사람 모두와 가까울 때만, 다툼은 한 사람과만 가까워도 일기에 남는다
const BIG_NEWS = new Set(['dating', 'married', 'breakup', 'divorce', 'widowed', 'stolen'])
const BOTH_NEWS = new Set(['friend', 'makeUp'])
function townNews(kind, A, B, extra = {}) {
  const text = renderTie(oneOf(TIES.news[kind]), A, B)
  const heard = BIG_NEWS.has(kind) || (BOTH_NEWS.has(kind) ? knowsWell(A) && knowsWell(B) : knowsWell(A) || knowsWell(B))
  if (!heard) return text
  emit({ kind: 'town', line: `[${fmt()}] 🏘️ ${text}`, text, tone: ['fight', 'rival', 'breakup', 'divorce', 'widowed', 'stolen'].includes(kind) ? 'bad' : 'calm', notable: true, minor: kind === 'friend', townKind: kind, personIds: [A.id, B.id], ...extra })   // 친구가 된 소식은 '사소한 일상'으로
  return text
}
const renderTie = (text, A, B) => fixJosa((text ?? '').replace(/\{a\}/g, A?.name ?? '').replace(/\{b\}/g, B?.name ?? '').replace(/\{me\}/g, player.name))
function makeTie(A, B, o = {}) {
  const ageGap = Math.abs(ageOf(A) - ageOf(B))
  const t = { a: A.id, b: B.id, aff: o.aff ?? randInt(0, 10), stage: 'known', since: day, compat: overallCompat(A, B), romance: ageGap <= (TC.maxAgeGap ?? 12) && chance(TC.romanceChance ?? 0.6) }
  ties.push(t)
  note(A, 'tie', `${B.name}와(과) 알게 됨`)
  note(B, 'tie', `${A.name}와(과) 알게 됨`)
  return t
}
function setTie(t, stage, kind) {
  const A = people.get(t.a), B = people.get(t.b)
  t.stage = stage
  t.since = day
  if (kind) townNews(kind, A, B)
  const label = { friend: '친구가 됨', rival: '사이가 틀어짐', known: kind === 'makeUp' ? '화해함' : '헤어짐', dating: '사귀기 시작함', married: '결혼함' }[stage] ?? TIE_KO[stage]
  note(A, 'tie', `${B.name}와(과) ${label}`)
  note(B, 'tie', `${A.name}와(과) ${label}`)
  if (stage === 'married') { A.married = true; B.married = true }
}
// 장면: 직접 플레이하면 선택 카드로 묻고, 자동 시뮬레이션은 주인공 성격대로 고른다
let tieSceneAt = -1e9
function tieScene(scene, A, B) {
  if (!TIES.scenes[scene] || day - tieSceneAt < (TC.sceneCooldownDays ?? 120) || pendingQueue.some((q) => q.key === 'tie')) return false
  tieSceneAt = day
  const choices = TIES.scenes[scene].choices
  decide({ key: 'tie', targetId: A.id, data: { scene, a: A.id, b: B.id } }, () => pickWeighted(choices, botWeight).id)
  return true
}
function resolveTieScene(q, choiceId) {
  const sc = TIES.scenes[q.data.scene]
  const A = people.get(q.data.a), B = people.get(q.data.b)
  const c = sc?.choices.find((x) => x.id === choiceId)
  if (!c || !A || !B) return
  const fx = c.effects ?? {}
  const relFx = (p, e) => { const r = p && relWith(p.id); if (r && e) applyEffects([{ short: e.short ?? 0 }, { bond: e.bond ?? 0 }], r) }
  relFx(A, fx.a); relFx(B, fx.b)
  const pr = partnerRel(); if (pr && fx.partner) applyEffects([{ short: fx.partner.short ?? 0 }, { bond: fx.partner.bond ?? 0 }], pr)
  const t = tieOf(A.id, B.id)
  if (t) {
    if (fx.tie) t.aff = clamp(t.aff + fx.tie, -100, 100)
    if (fx.tieStage && t.stage !== fx.tieStage && t.stage !== 'married' && t.stage !== 'dating') setTie(t, fx.tieStage, null)   // 결과 글이 대신 말해 준다
  }
  const body = renderTie(sc.text, A, B)
  const result = renderTie(c.result, A, B)
  emit({ kind: 'moment', line: `[${fmt()}] 🏘️ ${q.data.scene} → ${c.id}: ${result}`, text: body, choiceId: c.id, choiceText: result, tone: 'calm', notable: true, personIds: [A.id, B.id] })
}
const knowsWell = (p) => { const r = relWith(p.id); return !!r && STAGE_IDX[r.stage] >= STAGE_IDX.friend }

function tieStep() {
  if (!TIES) return
  const k = DT / 30
  const town = townsfolk()
  const inTown = new Set(town.map((p) => p.id))
  // 떠나거나 세상을 떠난 사람과의 사이는 정리한다 (연인·부부였다면 남은 사람에게 기록)
  ties = ties.filter((t) => {
    if (inTown.has(t.a) && inTown.has(t.b)) return true
    const [A, B] = [people.get(t.a), people.get(t.b)]
    if (t.stage === 'married' || t.stage === 'dating') {
      const alive = [A, B].find((p) => p && inTown.has(p.id)), gone = alive === A ? B : A
      if (alive && gone?.status === 'deceased') { alive.married = false; note(alive, 'bereaved', `${gone.name} 사별`); townNews('widowed', alive, gone) }
      else if (alive) alive.married = false
    }
    return false
  })
  // 새로 알게 되는 사이
  if (town.length >= 2 && chance(perTurn(TC.meetPer30d ?? 0.5))) {
    const free = town.filter(hasTieRoom)
    const A = free.length ? pick(free) : null
    const cands = A ? free.filter((p) => p !== A && !tieOf(A.id, p.id)) : []
    if (cands.length) makeTie(A, pick(cands))
  }
  for (const t of [...ties]) {
    const A = people.get(t.a), B = people.get(t.b)
    if (!ties.includes(t)) continue
    // 궁합에 따라 서서히 가까워지거나 멀어진다
    t.aff = clamp(t.aff + ((t.compat - 0.55) * 8 + (rand() - 0.5) * 4) * k, -100, 100)
    if (t.stage === 'known' && t.aff >= (TC.friendAt ?? 30)) setTie(t, 'friend', 'friend')
    else if (t.stage === 'rival' && t.aff >= (TC.makeUpAbove ?? 5) && chance(perTurn(TC.makeUpPer30d ?? 0.08))) setTie(t, 'known', 'makeUp')
    else if (t.stage === 'friend' && t.romance && t.aff >= (TC.dateAt ?? 50) && single(A) && single(B) && chance(perTurn((TC.datePer30d ?? 0.08) * (t.spark ? 2 : 1)))) {
      setTie(t, 'dating', 'dating')
      heartbreak(A, B) || heartbreak(B, A)
    } else if (t.stage === 'dating' && t.aff >= (TC.marryAt ?? 70) && day - t.since >= (TC.marryAfterDays ?? 365) && chance(perTurn(TC.marryPer30d ?? 0.06))) {
      setTie(t, 'married', 'married')
      if (knowsWell(A) || knowsWell(B)) tieScene('wedding', A, B)
    } else if (t.stage === 'dating' && t.aff < (TC.breakupBelow ?? 22)) {
      setTie(t, chance(0.3) ? 'rival' : 'known', 'breakup'); A.married = B.married = false
    } else if (t.stage === 'married' && t.aff < (TC.divorceBelow ?? 5)) {
      setTie(t, 'known', 'divorce'); A.married = B.married = false
    }
  }
  fightStep()
  jealousyStep(town)
  introducedStep(town)
}
// 다툼은 마을 전체에서 가끔 한 번: 궁합이 나쁜 사이일수록 잘 걸린다
function fightStep() {
  const pool = ties.filter((t) => t.stage === 'known' || t.stage === 'friend' || t.stage === 'dating' || t.stage === 'married')
  if (!pool.length || !chance(perTurn(TC.fightPer30d ?? 0.15))) return
  const t = pickWeighted(pool, (x) => 0.3 + (1 - x.compat) * 2 + (x.aff < 0 ? 1 : 0))
  const A = people.get(t.a), B = people.get(t.b)
  t.aff = clamp(t.aff - randInt(10, 25), -100, 100)
  if (t.aff < (TC.rivalBelow ?? -15) && (t.stage === 'known' || t.stage === 'friend')) setTie(t, 'rival', 'rival')
  else townNews('fight', A, B)
  if (knowsWell(A) && knowsWell(B)) tieScene('fight', A, B)
}
// 내가 마음에 두던 사람이 다른 사람과 사귀기 시작했다 (주인공에게 연인이 없고, 친구 이상으로 가깝고, 유대가 높을 때)
function heartbreak(A, B) {
  const r = relWith(A.id)
  if (!r || !r.romance || r.stage !== 'friend' || r.bond < 35 || partnerRel()) return false
  return tieScene('heartbreak', A, B)
}
function jealousyStep(town) {
  const pr = partnerRel()
  if (!pr) return
  const P = other(pr)
  // 내 연인·배우자가 다른 사람과 부쩍 가까워졌다
  const close = ties.filter((t) => (t.a === P.id || t.b === P.id) && t.stage === 'friend' && t.romance && t.aff >= 55)
  if (close.length && chance(perTurn(TC.jealousPartnerPer30d ?? 0.025))) tieScene('jealousPartner', P, tieOther(pick(close), P.id))
  // 나를 마음에 두던 사람이 내 연인·배우자를 질투한다
  const admirers = rels.filter((r) => r !== pr && r.stage === 'friend' && r.romance && r.bond >= 45 && other(r).status === 'npc' && single(other(r)) && other(r).gender !== player.gender)
  if (admirers.length && chance(perTurn(TC.jealousAdmirerPer30d ?? 0.04))) {
    const X = other(pick(admirers))
    if (!inTownList(town, X)) return
    const t = tieOf(X.id, P.id) ?? makeTie(X, P)
    t.aff = clamp(t.aff - 15, -100, 100)
    if (t.aff < (TC.rivalBelow ?? -15) && t.stage !== 'rival') setTie(t, 'rival', 'rival')
    tieScene('jealousAdmirer', X, P)
  }
}
const inTownList = (town, p) => town.includes(p) || isPlayersPartner(p.id)
// 친구가 자기 친구를 소개해 준다: 새 사람이 친구의 친구로 들어온다
const hasTieRoom = (p) => ties.filter((t) => t.a === p.id || t.b === p.id).length < (TC.maxTiesPerPerson ?? 6)
function introducedStep(town) {
  const friends = town.filter((p) => { const r = relWith(p.id); return r && STAGE_IDX[r.stage] >= STAGE_IDX.friend && r.stage !== 'estranged' })
  const n = activeRels().filter((r) => !r.fixed).length
  if (!friends.length || n >= SOCIAL.maxActive || !SOCIAL.names?.length || !chance(perTurn(TC.introducedPer30d ?? 0.03))) return
  const hosts = friends.filter(hasTieRoom)   // 아는 사람이 이미 꽉 찬 친구는 소개해 주지 않는다
  if (!hosts.length) return
  const X = pick(hosts)
  const B = meetSomeone({ via: X })
  const t = makeTie(X, B, { aff: randInt(32, 45) })
  t.stage = 'friend'
  const r = relWith(B.id)
  if (r) { r.bond = Math.max(r.bond, randInt(6, 10)); r.short += 4 }
}
// 플레이어 행동: 두 사람을 소개해 준다 (둘 다 나와 친구 이상, 아직 서로 잘 모르는 사이)
function introOptions(r) {
  if (!TIES || !ACTIVE_STAGES.has(r.stage) || r.stage === 'estranged' || STAGE_IDX[r.stage] < STAGE_IDX.friend) return []
  const A = other(r)
  if (A.status !== 'npc' && !isPlayersPartner(A.id)) return []
  const left = (r.cool?.introduce ?? -1e9) + (TIES.introduce?.cooldownDays ?? 90) - day
  const reason = noTimeReason() ?? (left > 0 ? `${Math.max(1, Math.ceil(left / 30))}개월 뒤에 다시 소개할 수 있어요` : null)
  return rels.filter((x) => x !== r && ACTIVE_STAGES.has(x.stage) && x.stage !== 'estranged' && STAGE_IDX[x.stage] >= STAGE_IDX.friend && other(x).status === 'npc')
    .map(other).filter((B) => { const t = tieOf(A.id, B.id); return !t || (t.stage === 'known' && t.aff < (TC.friendAt ?? 30)) })
    .map((B) => ({ id: B.id, name: B.name, ok: !reason, reason }))
}
function introduce(targetId, otherId) {
  const r = rels.find((x) => other(x).id === targetId)
  const opt = r && introOptions(r).find((o) => o.id === otherId)
  if (!opt) throw new Error('지금은 소개해 줄 수 없는 사이예요')
  if (!opt.ok) throw new Error(opt.reason)
  actionPoints--
  ;(r.cool ??= {}).introduce = day
  const A = other(r), B = people.get(otherId)
  const t = tieOf(A.id, B.id) ?? makeTie(A, B)
  const good = chance(clamp(0.25 + t.compat * 0.8, 0.1, 0.95))
  let kind = 'fail'
  if (good) {
    t.aff = clamp(t.aff + randInt(18, 30), -100, 100)
    if (t.romance && single(A) && single(B) && A.gender !== B.gender && chance(0.4)) { t.spark = true; t.aff = clamp(t.aff + 15, -100, 100); kind = 'spark' } else kind = 'success'
    if (t.aff >= (TC.friendAt ?? 30) && t.stage === 'known') { t.stage = 'friend'; t.since = day; note(A, 'tie', `${B.name}와(과) 친구가 됨 (${player.name}의 소개)`); note(B, 'tie', `${A.name}와(과) 친구가 됨 (${player.name}의 소개)`) }
    for (const x of [r, relWith(B.id)]) if (x) applyEffects([{ short: 3 }], x)
  } else t.aff = clamp(t.aff - 5, -100, 100)
  const text = renderTie(oneOf(TIES.introduce[kind]), A, B)
  emit({ kind: 'action', line: `[${fmt()}] 🙋 introduce ${A.name}+${B.name} (${kind}): ${text}`, text, tone: good ? 'good' : 'bad', notable: true, partnerId: A.id, partnerName: A.name })
  return { success: good, text }
}
// 마을에서 연애 중인 사람을 주인공이 사로잡으면 원래 연인과는 헤어진다
function stealFrom(B) {
  const t = npcPartnerTie(B.id)
  if (!t) return
  const ex = tieOther(t, B.id)
  B.married = ex.married = false
  setTie(t, 'rival', null)
  townNews('stolen', B, ex)
  const rx = relWith(ex.id)
  if (rx) applyEffects([{ short: -15 }, { bond: -5 }], rx)
}
function tiesView(p) {
  if (!TIES) return []
  return ties.filter((t) => t.a === p.id || t.b === p.id).map((t) => ({ t, o: tieOther(t, p.id) })).filter(({ o }) => o)
    .sort((x, y) => ['married', 'dating', 'friend', 'rival', 'known'].indexOf(x.t.stage) - ['married', 'dating', 'friend', 'rival', 'known'].indexOf(y.t.stage))
    .map(({ t, o }) => ({ id: o.id, name: o.name, stage: t.stage, stageKo: TIE_KO[t.stage] }))
}
const takenBy = (p) => { const t = TIES && npcPartnerTie(p.id); return t ? { name: tieOther(t, p.id).name, stage: t.stage, stageKo: TIE_KO[t.stage], label: fixJosa(`${tieOther(t, p.id).name}와(과) ${TIE_KO[t.stage]}`) } : null }

// ===================== 한 턴 =====================
function turn() {
  day += DT
  actionPoints = apMax()
  asksLeft = interactive && chance(CFG.CONTACT_ASK_TURN_CHANCE) ? 1 : 0
  planContacts()
  for (const r of [...rels]) updateRel(r)
  echoStep()
  socialStep()
  tieStep()
  arrivalStep()
  questStep()
  pregnancyStep()
  economyStep()
  childStep()
  lifeStep()
  if (!ended) wishStep()
  if (heirPending) return askSuccession(heirPending)
  if (day % 365 < DT) compact()
}

// 오래전에 멀어지거나 세상을 떠난 "남"은 저장에서 지운다 (가족, 배우자였던 사람, 부모인 사람은 남김).
// 수백 년을 흘려도 저장 크기가 계속 커지지 않게 하려는 것. 선택 대기 중에는 건드리지 않는다.
const FORGET_AFTER_DAYS = 5 * 365
function compact() {
  if (pendingQueue.length) return
  const keep = new Set([player.id, ...(player.spouses ?? []), ...lineage])
  for (const p of people.values()) for (const id of p.parents) keep.add(id)
  if (pregnancy) { keep.add(pregnancy.bearer.id); keep.add(pregnancy.other.id) }
  for (let i = rels.length - 1; i >= 0; i--) {
    const r = rels[i]
    if ((r.stage !== 'gone' && r.stage !== 'deceased') || day - (r.endedDay ?? day) < FORGET_AFTER_DAYS) continue
    const B = other(r)
    if (keep.has(B.id) || B.gen !== 1 || B.fixed) continue
    rels.splice(i, 1)
    people.delete(B.id)
    ties = ties.filter((t) => t.a !== B.id && t.b !== B.id)
  }
  if (lineage.length > 1) pruneOldBranches()
}
// 세대가 여러 번 바뀌면 윗세대의 곁가지(예전 주인공의 형제, 그 자손)가 계속 쌓인다.
// 주인공의 직계 조상과 그 배우자는 남기고, 세상을 떠나거나 연락이 끊긴 지 오래된 곁가지는 잎부터 하나씩 지운다.
function pruneOldBranches() {
  const keep = new Set([player.id, ...lineage, ...(player.spouses ?? [])])
  for (const id of lineage) for (const pid of people.get(id)?.parents ?? []) keep.add(pid)
  for (const p of people.values()) if (p.status !== 'deceased' && p.status !== 'departed') for (const id of p.parents) keep.add(id)
  if (pregnancy) { keep.add(pregnancy.bearer.id); keep.add(pregnancy.other.id) }
  const hasKids = new Set([...people.values()].flatMap((p) => p.parents))
  for (const p of [...people.values()]) {
    if (keep.has(p.id) || hasKids.has(p.id) || (p.status !== 'deceased' && p.status !== 'departed')) continue
    if (day - (p.log.at(-1)?.day ?? 0) < FORGET_AFTER_DAYS) continue
    if (rels.some((r) => (r.a === p.id || r.b === p.id) && r.stage !== 'deceased' && r.stage !== 'gone')) continue
    for (let i = rels.length - 1; i >= 0; i--) if (rels[i].a === p.id || rels[i].b === p.id) rels.splice(i, 1)
    people.delete(p.id)
  }
}

// ===================== 결정 처리 =====================
const tpl = (text, v = {}) => fixJosa((text ?? '').replace(/\{name\}/g, v.name ?? '').replace(/\{me\}/g, player.name).replace(/\{child\}/g, v.child ?? ''))
function decisionChoices(q) {
  const target = people.get(q.targetId)
  const d = DECISIONS[q.key]?.choices ?? {}
  if (q.key === 'quest' || q.key === 'convert') {
    const st = target && chainState(q.key, q.targetId)
    if (!st) return [{ id: 'ok', text: '넘어간다' }]
    return stepChoices(chainOf(q.key), st).map((c) => ({ id: c.id, text: tpl(c.text ?? c.id, { name: target.name }) }))
  }
  if (q.key === 'childImmortal') {
    const out = []
    if (player.immortal && gen2Slots() < SLOTS.gen2) out.push({ id: 'convert', text: tpl(d.convert ?? '곁에 남아 달라고 부탁한다', { child: target.name }) })
    out.push({ id: 'release', text: tpl(d.release ?? '자기 길을 가도록 보내 준다', { child: target.name }) })
    return out
  }
  if (q.key === 'wish') return [{ id: 'keep', text: d.keep ?? '마음에 품어 둔다' }, { id: 'let', text: d.let ?? '지금은 흘려보낸다' }]
  if (q.key === 'tie') {
    const sc = TIES?.scenes[q.data.scene]
    return (sc?.choices ?? []).map((c) => ({ id: c.id, text: renderTie(c.text, people.get(q.data.a), people.get(q.data.b)) }))
  }
  if (q.key === 'succession') {
    const d2 = DECISIONS.succession?.choices ?? {}
    const out = heirsOf(q).map((c) => ({ id: `heir_${c.id}`, text: tpl(d2.pick ?? '{child}의 삶으로 이어 간다', { child: c.name }) + ` (${ageOf(c)}세, ${heirRole(c)})` }))
    out.push(q.data.reason === 'retire'
      ? { id: 'stay', text: tpl(d2.stay ?? '아직은 떠나지 않는다') }
      : { id: 'end', text: tpl(d2.end ?? '여기서 이야기를 마친다') })
    return out
  }
  if (q.key === 'familySplit') return [{ id: 'keep', text: tpl(d.keep ?? '아이는 내가 키운다', { name: target?.name }) }, { id: 'send', text: tpl(d.send ?? '함께 보낸다', { name: target?.name }) }]
  return [{ id: 'ok', text: '넘어간다' }]
}
function decisionInfo(q) {
  const target = people.get(q.targetId)
  if (q.key === 'quest' || q.key === 'convert') {
    const st = target && chainState(q.key, q.targetId)
    const chain = chainOf(q.key)
    const stepText = st ? chain.steps[st.stage].text : ''
    return { title: q.key === 'quest' ? `영생의 길 (${(st?.stage ?? 0) + 1}/${chain.steps.length}단계)` : `${target?.name}의 전환 의식`, text: tpl(stepText, { name: target?.name }) }
  }
  if (q.key === 'childImmortal') return { title: target.name, text: tpl(DECISIONS.childImmortal?.text ?? '{child}이(가) 어른이 되었다.', { child: target.name }) }
  if (q.key === 'wish') { const w = WISH_BY_ID.get(q.data?.wishId); return { title: `마음속 소원: ${w?.label ?? ''}`, text: tpl(w?.desc ?? '') } }
  if (q.key === 'tie') {
    const sc = TIES?.scenes[q.data.scene]
    const A = people.get(q.data.a), B = people.get(q.data.b)
    return { title: renderTie(sc?.title ?? '마을 소식', A, B), text: renderTie(sc?.text, A, B) }
  }
  if (q.key === 'succession') {
    const d2 = DECISIONS.succession ?? {}
    const prev = people.get(q.targetId)
    return { title: '이어 갈 사람', text: tpl(q.data.reason === 'retire' ? d2.retireText ?? '{name}은(는) 세상 뒤편으로 물러나려 한다. 누가 뒤를 이을까?' : d2.text ?? '{name}의 시간이 끝났다. 누가 뒤를 이을까?', { name: prev?.name }) }
  }
  if (q.key === 'familySplit') return { title: '가족', text: tpl(DECISIONS.familySplit?.text ?? '{name}와(과) 갈라서게 되었다.', { name: target?.name }) }
  return { title: '지금', text: '' }
}
function resolveDecision(q, choiceId) {
  const target = people.get(q.targetId)
  if (q.key === 'quest' || q.key === 'convert') return target && resolveChain(q.key, target, choiceId)
  if (q.key === 'childImmortal') {
    target.asking = false
    if (choiceId === 'convert' && player.immortal && gen2Slots() < SLOTS.gen2) convertChild(target)
    else independence(target)
    return
  }
  if (q.key === 'wish') return resolveWish(q.data?.wishId, choiceId === 'keep')
  if (q.key === 'tie') return resolveTieScene(q, choiceId)
  if (q.key === 'succession') return resolveSuccession(q, choiceId)
  if (q.key === 'familySplit') {
    const kids = q.data.childIds.map((id) => people.get(id)).filter((c) => c && c.status === 'resident')
    familySplit(kids, target, choiceId === 'keep')
  }
}

// ===================== 플레이어 행동 (data/actions.json) =====================
let actionPoints = ACT.perTurn[curMode] ?? 0
let parentFocusId = null
const apMax = () => ACT.perTurn[curMode] ?? 0
function chanceOf(spec, r) {
  if (spec === undefined) return 1
  if (typeof spec === 'number') return spec
  const ctx = relCtx(r)
  let p = spec.base
  for (const [k, v] of Object.entries(spec.per ?? {})) p += v * (ctx[k] ?? 0)
  return clamp(p, spec.min ?? 0, spec.max ?? 1)
}
const oddsWord = (p) => (p >= 1 ? null : p >= 0.75 ? '가능성 높음' : p >= 0.45 ? '해 볼 만함' : p >= 0.2 ? '어려워 보임' : '거의 어려움')
const noTimeReason = () => (actionPoints <= 0 ? '이번에는 더 할 시간이 없어요' : null)
function personActions(r) {
  if (!ACTIVE_STAGES.has(r.stage)) return []
  const B = other(r)
  const out = []
  for (const a of ACT.person) {
    if (!a.stages.includes(r.stage)) continue
    if (a.special === 'convertStart') { if (!canConvert(B)) continue }
    else if (!matches(a.when, relCtx(r), NAMED)) continue
    const left = a.cooldownDays ? (r.cool?.[a.id] ?? -1e9) + a.cooldownDays - day : 0
    const cost = ECO ? a.cost ?? 0 : 0
    const reason = noTimeReason() ?? (left > 0 ? `${Math.max(1, Math.ceil(left / 30))}개월 뒤에 다시 할 수 있어요` : cost > 0 && cost > player.money ? `돈이 모자라요 (${won(cost)})` : null)
    const boosted = ECO && a.boost && player.inv[a.boost.item] > 0
    const odds = a.special ? null : oddsWord(clamp(chanceOf(a.chance, r) + (boosted ? a.boost.add : 0), 0, 1))
    out.push({ id: a.id, label: a.label, ok: !reason, reason, odds: [odds, boosted ? `${ITEM_BY_ID.get(a.boost.item).label} 사용` : null, cost ? won(cost) : null].filter(Boolean).join(' · ') || null })
  }
  return out
}
function selfActions() {
  const out = []
  for (const a of ACT.self ?? []) {
    if (a.special === 'questStart') {
      if (player.immortal || player.quest || !player.unlocks?.quest) continue
      const reason = ageOf(player) < QUEST.minAge ? `${QUEST.minAge}세가 되면 떠날 수 있어요 (지금 ${ageOf(player)}세)` : noTimeReason()
      out.push({ id: a.id, label: a.label, ok: !reason, reason, desc: a.desc ?? null, special: true })
    } else if (a.special === 'retire') {
      if (!player.immortal || !CFG.SUCCESSION) continue
      const reason = heirCandidates(player).length ? noTimeReason() : '뒤를 이을 어른이 된 자녀가 없어요'
      out.push({ id: a.id, label: a.label, ok: !reason, reason, desc: a.desc ?? null, special: true })
    }
  }
  return out
}
function parentChild() {
  const kids = residentMinors()
  return kids.find((k) => k.id === parentFocusId) ?? kids[0] ?? null   // 기본은 막내
}
function parentingView() {
  const c = parentChild()
  if (!c) return null
  const age = ageOf(c)
  return {
    child: personView(c), care: c.care ?? 0,
    kids: residentMinors().map((k) => ({ id: k.id, name: k.name, age: ageOf(k) })),
    actions: ACT.parenting.map((a) => {
      const reason = noTimeReason() ?? (age < (a.minAge ?? 0) ? `${a.minAge}세부터 할 수 있어요` : null)
      return { id: a.id, label: a.label, ok: !reason, reason }
    }),
  }
}
const FREE_ACTS = new Set(['buy', 'quit'])   // 시간을 쓰지 않는 행동
function act(id, targetId, arg) {
  const res = actCore(id, targetId, arg)
  checkWishes()   // 행동으로 바로 이룬 소원은 그 자리에서 기록한다
  return res
}
function actCore(id, targetId, arg) {
  if (ended) throw new Error('이야기가 끝났습니다')
  if (pendingQueue.length) throw new Error('먼저 기다리는 선택을 골라 주세요')
  if (actionPoints <= 0 && !(ECO && FREE_ACTS.has(id))) throw new Error('이번 턴에 쓸 수 있는 행동을 모두 썼습니다')
  if (ECO && ['work', 'apply', 'quit', 'buy', 'give'].includes(id)) return econAct(id, targetId, arg)
  if (TIES && id === 'introduce') return introduce(targetId, arg)
  const pa = ACT.parenting.find((a) => a.id === id)
  if (pa) {
    const c = residentMinors().find((k) => k.id === targetId)
    if (!c) throw new Error('함께 사는 어린 자녀가 아닙니다')
    if (ageOf(c) < (pa.minAge ?? 0)) throw new Error(`${pa.minAge}세부터 할 수 있어요`)
    actionPoints--
    for (const [ax, d] of Object.entries(pa.traits)) if (chance(0.6)) c.traits[ax] = clamp(c.traits[ax] + d, -10, 10)
    c.care = (c.care ?? 0) + 1
    bump('parenting')
    const text = tpl(oneOf(pa.text) ?? `${c.name}: ${pa.label}`, { child: c.name })
    emit({ kind: 'parenting', line: `[${fmt()}] 🧸 ${text}`, text, tone: 'good', notable: true, personId: c.id })
    note(c, 'parenting', pa.label)
    return { success: true, text }
  }
  const sa = (ACT.self ?? []).find((a) => a.id === id)
  if (sa) {
    const av = selfActions().find((x) => x.id === id)
    if (!av) throw new Error('지금은 할 수 없는 행동입니다')
    if (!av.ok) throw new Error(av.reason)
    actionPoints--
    if (sa.special === 'questStart') startQuest()
    if (sa.special === 'retire') askSuccession('retire')
    return { success: true }
  }
  const a = ACT.person.find((x) => x.id === id)
  if (!a) throw new Error(`알 수 없는 행동 "${id}"`)
  const r = rels.find((x) => other(x).id === targetId)
  if (!r) throw new Error('관계가 없는 사람입니다')
  const av = personActions(r).find((x) => x.id === id)
  if (!av) throw new Error('지금은 할 수 없는 행동입니다')
  if (!av.ok) throw new Error(av.reason)
  actionPoints--
  r.cool ??= {}
  r.cool[id] = day
  if (a.special === 'convertStart') { startConvert(other(r)); return { success: true } }
  let add = 0
  if (ECO) {
    player.money -= a.cost ?? 0
    if (a.boost && player.inv[a.boost.item] > 0) { player.inv[a.boost.item]--; add = a.boost.add }   // 반지 같은 물건은 쓰면 사라진다
  }
  const ok = chance(clamp(chanceOf(a.chance, r) + add, 0, 1))
  if (ok) bump(a.id)
  const res = ok ? a.success : a.fail
  let text = ''
  if (res?.text) {
    text = renderText(oneOf(res.text), r)
    emit({ kind: 'action', line: `[${fmt()}] 🙋 ${a.id}${ok ? '' : ' (실패)'}: ${text}`, text, tone: ok ? 'good' : 'bad', notable: true, partnerId: other(r).id, partnerName: other(r).name })
  }
  applyEffects(res?.effects, r)
  return { success: ok, text }
}

// ===================== 돈, 직업, 상점 (data/economy.json) =====================
// 돈은 주인공 한 사람의 통장(player.money). 한 달마다 월급과 배우자 수입이 들어오고 생활비와 아이 양육비가 나간다.
function ensureEcon(p) {
  if (!ECO) return
  p.money ??= ECO.startMoney
  p.job ??= null
  p.inv ??= {}
  p.comfort ??= 0
  p.owned ??= []
  p.applyCool ??= {}
}
const won = (n) => `${Math.round(n)}${ECO.unit}`
const jobNpcRel = (j) => (j?.npc ? rels.find((r) => other(r).npcId === j.npc && ACTIVE_STAGES.has(r.stage) && r.stage !== 'estranged') ?? null : null)
const jobOpen = (j) => !j.npc || !!jobNpcRel(j)    // 가게 주인(주요 인물)이 마을에 있고 사이가 틀어지지 않아야 일자리가 보인다
const hireChance = (j) => clamp(j.hire.base + Object.entries(j.hire.per ?? {}).reduce((a, [ax, v]) => a + v * player.traits[ax], 0), 0.05, 0.95)
const curJob = () => (player.job ? JOB_BY_ID.get(player.job.id) : null)
const jobLevel = () => curJob().levels[player.job.level]
function monthlyFlow() {
  const pay = player.job ? jobLevel().pay : 0
  const spouse = partnerRel()?.stage === 'spouse' ? ECO.spouseIncomePer30d : 0
  // 버는 만큼 씀씀이도 커진다: 생활비를 넘는 수입의 lifestyleShare만큼이 생활비에 더해진다
  const cost = ECO.livingPer30d + ECO.childPer30d * residentMinors().length + (ECO.lifestyleShare ?? 0) * Math.max(0, pay + spouse - ECO.livingPer30d)
  return { pay, spouse, income: pay + spouse, cost }
}
function hire(j) {
  player.job = { id: j.id, level: 0, perf: 0, since: day, levelSince: day }
  say(`💼 ${j.place}에서 ${j.levels[0].title}(으)로 일하게 됐다 (한 달 ${won(j.levels[0].pay)})`, `${j.place}에서 ${j.levels[0].title}(으)로 일하게 됐다.`, { kind: 'job', tone: 'good' })
  note(player, 'job', `${j.place} ${j.levels[0].title}`)
}
function leaveJob(text) {
  const j = curJob()
  player.job = null
  emit({ kind: 'job', line: `[${fmt()}] 💼 ${text}`, text: fixJosa(text), tone: 'calm', notable: true })
  note(player, 'job', `${j.place}을(를) 그만둠`)
}
// 받는 사람의 취향: 주요 인물은 economy.json의 loved/hated, 그 밖의 사람은 사람마다 정해진 숨은 취향(난수를 쓰지 않음)
function tasteOf(B, it) {
  if (B.npcId) return it.loved?.includes(B.npcId) ? 'loved' : it.hated?.includes(B.npcId) ? 'hated' : 'liked'
  let h = 0
  for (const ch of `${B.id}:${it.id}`) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0
  h = (h ^ (h >>> 13)) % 10
  return h < 2 ? 'loved' : h < 3 ? 'hated' : 'liked'
}
function economyStep() {
  if (!ECO) return
  const k = DT / 30
  const f = monthlyFlow()
  player.money += (f.income - f.cost) * k
  if (!interactive && !player.job && ageOf(player) < 65 && chance(perTurn(0.4))) {   // 시뮬레이션 봇: 일자리를 찾아 지원한다
    const open = ECO.jobs.filter((j) => jobOpen(j) && ageOf(player) >= (j.minAge ?? 0))
    const j = open.length ? pick(open) : null
    if (j && chance(hireChance(j))) hire(j)
  }
  const j = curJob()
  if (j) {
    if (!jobOpen(j)) leaveJob(`${j.place} 사정으로 일을 그만두게 됐다.`)
    else {
      const wk = ECO.work
      player.job.perf = clamp(player.job.perf + 0.12 * k * (1 + player.traits.계획성 / 20), -10, 30)
      const lv = player.job.level
      if (lv + 1 < j.levels.length && day - player.job.levelSince >= wk.promoteAfterDays && player.job.perf >= wk.perfPerLevel * (lv + 1) && chance(perTurn(wk.promotePer30d))) {
        player.job.level++; player.job.levelSince = day
        const t = j.levels[player.job.level]
        say(`📈 ${j.place}에서 ${t.title}(으)로 올라갔다 (한 달 ${won(t.pay)})`, `${j.place}에서 ${t.title}(으)로 올라갔다. 월급이 ${won(t.pay)}이(가) 됐다.`, { kind: 'job', tone: 'good' })
        note(player, 'job', `${t.title}(으)로 승진`)
      }
      const r = jobNpcRel(j)
      if (r && chance(perTurn(wk.contactPer30d))) contactOnce(r)          // 같이 일하면 자주 마주친다
      if (chance(perTurn(wk.eventPer30d))) fireHook('work', r)
    }
  }
  if (chance(perTurn(ECO.lifeEventPer30d))) fireHook('life', null)
  const pr = partnerRel()
  if (pr && player.comfort) pr.short = clamp(pr.short + player.comfort * 0.4 * k, -100, 100)   // 아늑한 집은 함께 사는 사람의 기분을 조금씩 올린다
  if (pr && player.money < 0) pr.short = clamp(pr.short - 0.8 * k, -100, 100)                 // 빚이 있으면 집안 분위기가 조금씩 가라앉는다
  if (player.money < 0 && !player.broke) {
    player.broke = true
    if (!fireHook('broke', null)) say(`💸 통장 잔고가 바닥났다`, '통장 잔고가 바닥났다.', { kind: 'money', tone: 'bad' })
  } else if (player.money >= 0) player.broke = false
}
// 경제 행동: 열심히 일하기(시간 1), 지원하기(시간 1), 그만두기, 사기, 선물 주기(시간 1)
function econAct(id, targetId, arg) {
  if (id === 'work') {
    const j = curJob()
    if (!j) throw new Error('지금은 일이 없어요')
    actionPoints--
    player.job.perf = clamp(player.job.perf + 1, -10, 30)
    bump('work')
    const bonus = Math.round(jobLevel().pay * ECO.work.hardWorkBonus)
    player.money += bonus
    const text = fixJosa(renderText(oneOf(j.work) ?? '{job}에서 하루 종일 땀 흘려 일했다.', jobNpcRel(j)) + ` (+${won(bonus)})`)
    emit({ kind: 'job', line: `[${fmt()}] 💼 ${text}`, text, tone: 'good', notable: false })
    if (chance(0.3)) fireHook('work', jobNpcRel(j))
    return { success: true, text }
  }
  if (id === 'apply') {
    const j = JOB_BY_ID.get(arg)
    const v = jobsView().find((x) => x.id === arg)
    if (!j || !v) throw new Error('지금은 지원할 수 없는 일자리예요')
    if (!v.ok) throw new Error(v.reason)
    actionPoints--
    player.applyCool[j.id] = day
    if (!chance(hireChance(j))) {
      const text = fixJosa(`${j.place}에 지원했지만 이번엔 연락이 오지 않았다.`)
      emit({ kind: 'job', line: `[${fmt()}] 💼 ${text}`, text, tone: 'bad', notable: true })
      return { success: false, text }
    }
    if (player.job) leaveJob(`${curJob().place}을(를) 그만뒀다.`)
    hire(j)
    return { success: true, text: fixJosa(`${j.place}에서 ${j.levels[0].title}(으)로 일하게 됐다!`) }
  }
  if (id === 'quit') {
    if (!player.job) throw new Error('지금은 일이 없어요')
    const text = fixJosa(`${curJob().place}을(를) 그만뒀다.`)
    leaveJob(text)
    return { success: true, text }
  }
  if (id === 'buy') {
    const it = ITEM_BY_ID.get(arg)
    const v = shopView().find((x) => x.id === arg)
    if (!it || !v) throw new Error('없는 물건이에요')
    if (!v.ok) throw new Error(v.reason)
    player.money -= it.price
    let text = `${it.label}을(를) 샀다 (-${won(it.price)})`
    if (it.cat === 'gift' || it.cat === 'ring') player.inv[it.id] = (player.inv[it.id] ?? 0) + 1
    else if (it.cat === 'home') { player.owned.push(it.id); player.comfort += it.comfort; text += '. 집이 조금 더 아늑해졌다' }
    else {
      const who = it.cat === 'kid' ? parentChild() : player
      for (const [ax, d] of Object.entries(it.traits)) who.traits[ax] = clamp(who.traits[ax] + d, -10, 10)
      if (it.cat === 'kid') { who.care = (who.care ?? 0) + 1; note(who, 'parenting', it.label); text = `${who.name}에게 ${it.label} (-${won(it.price)})` }
      else { note(player, 'self', it.label); bump('self_item') }
    }
    text = fixJosa(text)
    emit({ kind: 'shop', line: `[${fmt()}] 🛍 ${text}`, text, tone: 'calm', notable: false })
    return { success: true, text }
  }
  if (id === 'give') {
    const it = ITEM_BY_ID.get(arg)
    const r = rels.find((x) => other(x).id === targetId)
    if (!it || !(player.inv[it.id] > 0)) throw new Error('가지고 있지 않은 물건이에요')
    if (!r || !ACTIVE_STAGES.has(r.stage) || r.stage === 'estranged') throw new Error('지금은 선물을 줄 수 없는 사이예요')
    actionPoints--
    player.inv[it.id]--
    const B = other(r)
    const taste = tasteOf(B, it)
    const appeal = it.appeal ?? 3
    applyEffects(taste === 'loved' ? [{ short: appeal * 2 + 4 }, { bond: 3 }] : taste === 'hated' ? [{ short: -(appeal + 3) }] : [{ short: appeal }, { bond: 1 }], r)
    ;(r.gifted ??= {})[it.id] = taste
    if (taste === 'loved') bump('give_loved')
    const text = renderText(oneOf(ECO.giftTexts[taste]), r, { item: it.label })
    emit({ kind: 'action', line: `[${fmt()}] 🎁 ${it.id} → ${B.name} (${taste}): ${text}`, text, tone: taste === 'hated' ? 'bad' : 'good', notable: true, partnerId: B.id, partnerName: B.name })
    return { success: taste !== 'hated', text }
  }
  return null
}
function jobsView() {
  return ECO.jobs.filter(jobOpen).map((j) => {
    const left = (player.applyCool[j.id] ?? -1e9) + 60 - day
    const cur = player.job?.id === j.id
    const reason = cur ? '지금 하는 일' : ageOf(player) < (j.minAge ?? 0) ? `${j.minAge}세부터 지원할 수 있어요` : left > 0 ? `${Math.ceil(left / 30)}개월 뒤에 다시 지원할 수 있어요` : noTimeReason()
    return { id: j.id, label: j.label, place: j.place, desc: j.desc ?? '', title: j.levels[0].title, pay: j.levels[0].pay, top: j.levels[j.levels.length - 1].pay, odds: oddsWord(hireChance(j)) ?? '확실함', ok: !reason, reason, current: cur, npcName: j.npc ? other(jobNpcRel(j)).name : null }
  })
}
function shopView() {
  const kid = parentChild()
  return ECO.shop.map((it) => {
    const owned = it.cat === 'home' && player.owned.includes(it.id)
    const reason = owned ? '이미 있어요' : it.cat === 'kid' && !kid ? '함께 사는 어린 자녀가 없어요' : player.money < it.price ? '돈이 모자라요' : null
    return { id: it.id, label: it.label, price: it.price, cat: it.cat, desc: it.desc ?? '', ok: !reason, reason, have: player.inv[it.id] ?? 0, forChild: it.cat === 'kid' && kid ? kid.name : null }
  })
}
// 인물 카드의 선물 목록: 가진 선물과, 알고 지낸 만큼의 취향 힌트
function giftsFor(r) {
  if (!ECO || !ACTIVE_STAGES.has(r.stage) || r.stage === 'estranged') return []
  const B = other(r)
  return Object.entries(player.inv).filter(([id, n]) => n > 0 && ITEM_BY_ID.get(id)?.cat === 'gift').map(([id, n]) => {
    const it = ITEM_BY_ID.get(id)
    const known = r.gifted?.[id] ?? (B.npcId && r.peak >= 30 ? tasteOf(B, it) : null)
    return { id, label: it.label, count: n, hint: known === 'loved' ? '좋아할 것 같다' : known === 'hated' ? '별로 안 좋아할 것 같다' : null, ok: !noTimeReason(), reason: noTimeReason() }
  })
}
function economyView() {
  if (!ECO) return null
  const f = monthlyFlow()
  const j = curJob()
  return {
    unit: ECO.unit, money: Math.round(player.money), ...f, net: f.income - f.cost, comfort: player.comfort,
    job: j ? {
      id: j.id, label: j.label, place: j.place, title: jobLevel().title, pay: jobLevel().pay, level: player.job.level + 1, levels: j.levels.length,
      perf: Math.round(player.job.perf), next: j.levels[player.job.level + 1]?.title ?? null, npcName: jobNpcRel(j) ? other(jobNpcRel(j)).name : null,
    } : null,
    workReason: noTimeReason(), jobs: jobsView(), shop: shopView(),
    inventory: Object.entries(player.inv).filter(([, n]) => n > 0).map(([id, n]) => ({ id, label: ITEM_BY_ID.get(id)?.label ?? id, count: n })),
  }
}
function setParentFocus(id) {
  if (!residentMinors().some((k) => k.id === id)) throw new Error('함께 사는 어린 자녀가 아닙니다')
  parentFocusId = id
}

// ===================== 화면용 데이터 (순수 JSON) =====================
const STATUS_KO = { player: '주인공', resident: '동거 가족', independent: '독립', deceased: '사망', departed: '연락 두절', npc: '지인' }
const HAIR_HEX = { silver: '#C9CCD6', black: '#2B2522', brown: '#6B4A35', red: '#A64B2A', blonde: '#D9B26A' }
const EYE_HEX = { violet: '#7B5EA7', brown: '#5A3A28', green: '#4F7A4A', blue: '#4A6F95' }
const mixHex = (a, b, t) => {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16)); const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16))
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('')
}
// 가계도에서 아이는 첫 번째 부모 밑에 그린다. 주인공이었던 사람(lineage) 밑에는 그 사람의 아이를 모두 그린다
const childrenOf = (p) => [...people.values()].filter((c) => c.parents.includes(p.id) && (c.parents[0] === p.id || lineage.includes(p.id))).sort((a, b) => a.born - b.born)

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
    id: p.id, name: p.name, gender: p.gender, age, gen: p.gen, status: p.status, statusKo: p.retired ? '세상 뒤편' : p.gen >= player.gen + 2 && p.status === 'independent' ? '손주 세대' : STATUS_KO[p.status], heir: lineage.includes(p.id) && p !== player,
    immortal: p.immortal, innate: p.innate, married: p.married, parents: [...p.parents], adopted: !!p.adopted,
    traits: AXES.map((a) => ({ axis: a, value: p.traits[a] + 0 })), inherited: p.inherited ? { ...p.inherited } : null,
    look: look(p), avatar: avatarOf(p), stageLabel: p.status === 'resident' ? stageLabel(ageOf(p)) : null,
    quest: p.quest ? { stage: p.quest.stage, total: QUEST.steps.length } : null,
    conv: p.conv ? { stage: p.conv.stage, total: CONVERT.steps.length } : null,
    fixed: !!p.fixed, bio: NPC_BY_ID.get(p.npcId)?.bio ?? p.bio ?? '', care: p.care ?? 0, twin: p.twin ? (people.get(p.twin)?.name ?? null) : null, identical: !!p.identical,
    ...profileOf(p), ties: tiesView(p), taken: takenBy(p),
  }
}
// 주요 인물(npcs.json)의 설정. 비밀은 전용 이벤트(flag:secret)로 알게 되거나 유대가 SECRET_BOND에 이르면 보인다
function profileOf(p) {
  const n = NPC_BY_ID.get(p.npcId)
  if (!n) return {}
  const r = rels.find((x) => x.b === p.id)
  const known = !!r && (r.flags?.secret || r.peak >= CFG.SECRET_BOND)
  return { tagline: n.tagline ?? '', speech: n.speech ?? '', likes: n.likes ?? [], dislikes: n.dislikes ?? [], secret: n.secret && known ? renderText(n.secret, null) : null, hasSecret: !!n.secret }
}
const moodOf = (s) => (s >= 12 ? '들떠 있음' : s >= 4 ? '좋음' : s > -4 ? '평온' : s > -12 ? '서먹함' : '냉랭함')
const VIEW_ORDER = ['spouse', 'lover', 'friend', 'acquaintance', 'stranger', 'estranged', 'deceased']
function relationsView() {
  // 멀어진 사람은 목록에서 빠지고, 세상을 떠난 사람은 연인·배우자였을 때만 남긴다
  const shown = rels.filter((r) => r.stage !== 'gone' && (r.stage !== 'deceased' || r.fixed || r.kin || r.prevStage === 'spouse' || r.prevStage === 'lover'))
  return shown.sort((x, y) => VIEW_ORDER.indexOf(x.stage) - VIEW_ORDER.indexOf(y.stage) || (x.since ?? 0) - (y.since ?? 0)).map((r) => {
    const B = other(r)
    return {
      id: B.id, name: B.name, stage: r.stage, stageKo: r.kin && r.stage !== 'estranged' && r.stage !== 'deceased' ? KIN_KO[r.kin] : STAGE_KO[r.stage], romance: r.romance, kin: r.kin ?? null,
      bond: Math.round(r.bond) + 0, short: Math.round(r.short) + 0, peak: Math.round(r.peak) + 0, mood: moodOf(r.short),
      resent: Math.round(r.resent?.[B.id] ?? 0), focus: focusId === B.id, person: personView(B), isNew: !r.fixed && day - (r.since ?? 0) < 120,
      fixed: !!r.fixed, actions: personActions(r), gifts: giftsFor(r), intros: introOptions(r),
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
  if (q.type === 'decision') return { type: 'decision', key: q.key, partnerId: null, partnerName: null, ...decisionInfo(q), choices: decisionChoices(q), count: pendingQueue.length }
  const ctx = relCtx(q.r)
  return {
    type: 'event', eventId: q.ev.id, hook: q.ev.hook ?? 'contact', partnerId: q.r ? other(q.r).id : null, partnerName: q.r ? other(q.r).name : null,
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
    player: personView(player), relations: relationsView(), tree: treeNode(people.get(rootId) ?? player),
    generation: lineage.length, lineage: lineage.map((id) => people.get(id)?.name ?? '?'),
    pending: pendingView(), stats: { ...stats },
    ap: { left: actionPoints, max: apMax() }, selfActions: selfActions(), parenting: parentingView(), interactive, economy: economyView(),
    wishes: wishesView(),
  }
}

// ===================== 조작 =====================
function choose(choiceId) {
  const q = pendingQueue[0]
  if (!q) throw new Error('대기 중인 선택이 없습니다')
  if (q.type === 'decision') {
    const list = decisionChoices(q)
    if (!list.some((c) => c.id === choiceId)) throw new Error(`선택지 "${choiceId}"가 없습니다 (가능: ${list.map((c) => c.id).join(', ')})`)
    pendingQueue.shift()
    evStats.chosen++
    resolveDecision(q, choiceId)
    checkWishes()
    return
  }
  const picked = q.avail.find((c) => c.id === choiceId)
  if (!picked) throw new Error(`선택지 "${choiceId}"가 없습니다 (가능: ${q.avail.map((c) => c.id).join(', ')})`)
  pendingQueue.shift()
  curOrigin = { when: fmt(), eventId: q.ev.id, choiceId: picked.id, asked: true }
  applyEffects(picked.effects, q.r)
  evStats.chosen++
  const entry = logEvent(q.ev, q.r, picked, { ...q.extra, asked: true })
  checkWishes()
  curOrigin = null
  return { feedback: entry.feedback }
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
    v: 2, seed: SEED, day, rngState, recentEv, actionPoints, parentFocusId, mode: curMode, tone, nextId, nameIdx, logSeq, ended, focusId, playerId: player.id, rootId, lineage,
    pregnancy: pregnancy ? { ...pregnancy, bearer: pregnancy.bearer.id, other: pregnancy.other.id } : null,
    people: [...people.values()], rels, ties, tieSceneAt, stats, evStats, logs: logs.map(({ line, ...e }) => e),   // line은 CLI 전용이라 저장하지 않는다
    pending: pendingQueue.map((q) => (q.type === 'decision'
      ? { type: 'decision', key: q.key, targetId: q.targetId, data: q.data ?? null }
      : { type: 'event', evId: q.ev.id, rel: q.r ? rels.indexOf(q.r) : -1, childId: q.extra?.child?.id ?? null, twinId: q.extra?.twin?.id ?? null, delta: q.extra?.delta ?? 0 })),
  })
}
function importState(s) {
  if (!s || (s.v !== 1 && s.v !== 2)) throw new Error('알 수 없는 저장 형식입니다')
  s = json(s)
  day = s.day; rngState = s.rngState; recentEv.length = 0; recentEv.push(...(s.recentEv ?? [])); tone = s.tone; nextId = s.nextId; nameIdx = s.nameIdx; logSeq = s.logSeq; ended = s.ended; focusId = s.focusId
  setMode(s.mode)
  actionPoints = s.actionPoints ?? apMax(); parentFocusId = s.parentFocusId ?? null
  people.clear(); for (const p of s.people) people.set(p.id, p)
  player = people.get(s.playerId)
  rootId = s.rootId ?? s.playerId; lineage.length = 0; lineage.push(...(s.lineage ?? [s.playerId])); heirPending = null
  ensureEcon(player)   // 경제가 생기기 전 저장도 불러올 수 있게
  ensureWishes(player)   // 소원이 생기기 전 저장도 불러올 수 있게
  rels.length = 0; rels.push(...s.rels.map((r) => ({ since: 0, ...r })))
  ties = s.ties ?? []; tieSceneAt = s.tieSceneAt ?? -1e9
  pregnancy = s.pregnancy ? { ...s.pregnancy, bearer: people.get(s.pregnancy.bearer), other: people.get(s.pregnancy.other) } : null
  Object.keys(stats).forEach((k) => delete stats[k]); Object.assign(stats, s.stats)
  Object.assign(evStats, s.evStats)
  logs.length = 0; logs.push(...s.logs)
  pendingQueue.length = 0
  for (const q of s.pending) {
    if (q.type === 'decision') { pendingQueue.push({ type: 'decision', key: q.key, targetId: q.targetId, data: q.data ?? undefined }); continue }
    const ev = EVENT_BY_ID.get(q.evId); const r = q.rel >= 0 ? rels[q.rel] : null
    const extra = { delta: q.delta, ...(q.childId ? { child: people.get(q.childId) } : {}), ...(q.twinId ? { twin: people.get(q.twinId) } : {}) }
    pendingQueue.push({ type: 'event', ev, r, extra, avail: (ev.choices ?? []).filter((c) => matches(c.when, relCtx(r), NAMED)) })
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
    const status = p.retired ? '세상 뒤편' : p.gen >= player.gen + 2 && p.status === 'independent' ? '손주 세대' : STATUS_KO[p.status]
    const ageNote = p.status === 'departed' ? `마지막 소식 ${age}세` : `${age}세`
    out.push(`${pad}${depth ? '└ ' : ''}${p.name}${g(p)} (${p.gen}세대 · ${status}${p.immortal ? ' · 영생' : ''}) ${ageNote} | ${look(p)}`)
    const inh = p.inherited ? ' | 유전: ' + (AXES.filter((a) => p.inherited[a]).map((a) => `${a}←${p.inherited[a]}`).join(', ') || '없음') : ''
    out.push(`${pad}   성격: ${traitStr(p)}${inh}`)
    for (const l of (p.gen >= 3 && !lineage.includes(p.id) ? p.log.slice(-3) : p.log)) out.push(`${pad}   · [${l.when}] ${l.text}`)
    for (const c of childrenOf(p)) printPerson(c, depth + 1)
  }
  printPerson(people.get(rootId) ?? player, 0)
  return out
}

// 시작할 때 품고 있는 소원 (묻지 않고 바로)
ensureWishes(player)
if (WD) for (let i = 0; i < WD.settings.startCount; i++) { const w = pickWish(); if (w) addWish(w, false) }

return {
  advance: advanceTurn, choose, act, dropWish, setParentFocus, setMode, setFocus, snapshot, personLog, exportState, importState,
  headerLines, progressLine, debugLine, reportLines,
  get day() { return day }, get over() { return ended }, get logs() { return logs }, get pendingCount() { return pendingQueue.length },
}
}
