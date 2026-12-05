// 게임 데이터(JSON) 검증과 조건 평가. 파일 읽기/DOM 의존이 없는 순수 ESM 모듈이라
// Node 시뮬레이션, Vue(Vite), Phaser 3/4 어디서든 그대로 import해서 쓸 수 있다.
//
//   Node  : JSON.parse(readFileSync(...))  → validateEvents(...)
//   Vite  : import events from './data/events.json'  → validateEvents(events, ...)
//   Phaser: this.load.json('events', 'data/events.json') → validateEvents(this.cache.json.get('events'), ...)

const OPS = {
  gte: (a, b) => a >= b,
  gt: (a, b) => a > b,
  lte: (a, b) => a <= b,
  lt: (a, b) => a < b,
  eq: (a, b) => a === b,
}
// npc: 상대 주요 인물 id(npcs.json), kids: 함께 사는 어린 자녀 수, married: 주인공에게 배우자가 있는가, age: 주인공 나이, immortal: 주인공이 영생인가
// money: 주인공의 돈, employed: 일하는 중인가, job: 직업 id(economy.json), perf: 직장 평판
// taken: 상대가 마을의 다른 사람과 연애 중이거나 결혼했는가 (ties.json)
// stage: 상대와의 관계 단계(문자열), sameSex: 상대(상대가 없으면 배우자)가 주인공과 같은 성별인가, questOpen: 영생의 길 단서를 얻었는가
const COND_KEYS = ['short', 'bond', 'peak', 'mood', 'romance', 'noPartner', 'npc', 'kids', 'married', 'age', 'immortal', 'money', 'employed', 'job', 'perf', 'stage', 'sameSex', 'questOpen', 'taken']
const FLAG_RE = /^flag:[A-Za-z0-9_]+$/   // "flag:promised": true  → 관계에 promised 표식이 있는가
const NAME_RE = /^[A-Za-z0-9_]+$/
const RULES = ['similar', 'higher', 'min']
const MILESTONE_EFFECTS = ['marry']
export const HOOKS = ['contact', 'marry', 'birth', 'independent', 'estranged', 'reconciled', 'meet', 'parted', 'adopt', 'confessed', 'proposed', 'twins', 'work', 'life', 'broke', 'heir']
// stage: 관계 단계를 바꾼다 (lover/spouse/friend/estranged). contact: 그 사람과 일상 이벤트를 N번 더 겪는다. resent: 상대의 앙금 ±
// money: 주인공의 돈 ±, perf: 직장 평판 ± (승진에 쓰임)
const EFFECT_KEYS = ['short', 'bond', 'setFlag', 'clearFlag', 'next', 'afterDays', 'stage', 'contact', 'resent', 'money', 'perf', 'unlock', 'later']
const UNLOCKS = ['quest']   // unlock 효과로 열 수 있는 것: quest = 영생의 길 찾아 나서기
const STAGE_EFFECT = ['friend', 'lover', 'spouse', 'estranged']
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k)

// when 평가. 형태 세 가지:
//   객체  { bond: { gte: 48 }, romance: true, "flag:promised": true }  (모든 항목이 참이어야 함)
//   문자열 "troubled"  (events.json의 conditions에 이름 붙여 둔 조건)
//   배열  ["troubled", { bond: { gte: 20 } }]  (모두 만족해야 함)
export function matches(when, ctx, named = {}) {
  if (when === undefined || when === null) return true
  if (typeof when === 'string') return has(named, when) ? matches(named[when], ctx, named) : false
  if (Array.isArray(when)) return when.every((w) => matches(w, ctx, named))
  return Object.entries(when).every(([key, spec]) => {
    const v = FLAG_RE.test(key) ? ctx.flags?.[key.slice(5)] === true : ctx[key]
    if (spec !== null && typeof spec === 'object') return Object.entries(spec).every(([op, n]) => OPS[op](v, n))
    return v === spec
  })
}

// text가 문자열이면 그대로, 변형 목록이면 위에서부터 처음 맞는 글을 쓴다 (마지막은 기본 글).
export function pickText(text, ctx, named = {}) {
  if (typeof text === 'string') return text
  if (!Array.isArray(text)) return ''
  const hit = text.find((v) => matches(v.when, ctx, named))
  return hit ? hit.text : ''
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const isProb = (v) => isNum(v) && v > 0 && v <= 1

// plainOnly: 이름 붙인 조건 정의 안에서는 다른 이름/배열을 쓸 수 없다 (순환 방지)
// later: { afterDays, text, short?, bond?, money? } 몇 주~몇 달 뒤 그 사람과의 작은 장면으로 돌아오는 결과
const LATER_KEYS = ['afterDays', 'text', 'short', 'bond', 'money']
function checkLater(v, w, errs) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return errs.push(`${w}: 객체여야 합니다 { afterDays, text, short?, bond?, money? }`)
  for (const k of Object.keys(v)) if (!LATER_KEYS.includes(k)) errs.push(`${w}: 알 수 없는 키 "${k}" (사용 가능: ${LATER_KEYS.join(', ')})`)
  if (!(isNum(v.afterDays) && v.afterDays >= 1)) errs.push(`${w}.afterDays: 1 이상의 숫자여야 합니다`)
  const okText = (t) => typeof t === 'string' && t.trim().length > 0
  if (!(okText(v.text) || (Array.isArray(v.text) && v.text.length && v.text.every(okText)))) errs.push(`${w}.text: 글(문자열) 또는 글 목록이어야 합니다`)
  for (const k of ['short', 'bond', 'money']) if (k in v && !isNum(v[k])) errs.push(`${w}.${k}: 숫자여야 합니다`)
}

function checkWhen(when, where, errs, named = {}, plainOnly = false) {
  if (when === undefined) return
  if (typeof when === 'string') {
    if (plainOnly) return errs.push(`${where}: 이름 붙인 조건 안에서는 다른 조건 이름을 쓸 수 없습니다`)
    if (!has(named, when)) errs.push(`${where}: 정의되지 않은 조건 이름 "${when}" (정의된 이름: ${Object.keys(named).join(', ') || '없음'})`)
    return
  }
  if (Array.isArray(when)) {
    if (plainOnly) return errs.push(`${where}: 이름 붙인 조건 안에서는 배열을 쓸 수 없습니다`)
    return when.forEach((w, i) => checkWhen(w, `${where}[${i}]`, errs, named))
  }
  if (when === null || typeof when !== 'object') return errs.push(`${where}: 객체, 문자열(조건 이름), 배열 중 하나여야 합니다`)
  for (const [k, spec] of Object.entries(when)) {
    const flag = FLAG_RE.test(k)
    if (!flag && !COND_KEYS.includes(k)) { errs.push(`${where}: 알 수 없는 조건 키 "${k}" (사용 가능: ${COND_KEYS.join(', ')}, flag:이름)`); continue }
    if (flag) { if (typeof spec !== 'boolean') errs.push(`${where}.${k}: true 또는 false여야 합니다`); continue }
    if (spec !== null && typeof spec === 'object') {
      for (const [op, n] of Object.entries(spec)) {
        if (!has(OPS, op)) errs.push(`${where}.${k}: 알 수 없는 연산자 "${op}" (사용 가능: ${Object.keys(OPS).join(', ')})`)
        else if (!isNum(n)) errs.push(`${where}.${k}.${op}: 숫자여야 합니다`)
      }
    }
  }
}

function flagsIn(when, out) {
  if (!when || typeof when === 'string') return
  if (Array.isArray(when)) return when.forEach((w) => flagsIn(w, out))
  for (const k of Object.keys(when)) if (FLAG_RE.test(k)) out.add(k.slice(5))
}

function fail(file, errs) {
  if (errs.length) throw new Error(`${file} 검증 실패 (${errs.length}건):\n - ${errs.join('\n - ')}`)
}

function checkEffects(effects, where, errs, acc) {
  if (effects === undefined) return
  if (!Array.isArray(effects) || !effects.length) return errs.push(`${where}: effects는 비어 있지 않은 배열이어야 합니다`)
  effects.forEach((ef, i) => {
    const w = `${where}[${i}]`
    if (!ef || typeof ef !== 'object' || Array.isArray(ef) || !Object.keys(ef).length) return errs.push(`${w}: 효과 객체가 필요합니다`)
    for (const [k, v] of Object.entries(ef)) {
      if (!EFFECT_KEYS.includes(k)) { errs.push(`${w}: 알 수 없는 효과 "${k}" (사용 가능: ${EFFECT_KEYS.join(', ')})`); continue }
      if (['short', 'bond', 'resent', 'money', 'perf'].includes(k)) { if (!isNum(v)) errs.push(`${w}.${k}: 숫자여야 합니다`) }
      else if (k === 'contact') { if (!(Number.isInteger(v) && v >= 1 && v <= 5)) errs.push(`${w}.contact: 1~5 정수여야 합니다`) }
      else if (k === 'unlock') { if (!UNLOCKS.includes(v)) errs.push(`${w}.unlock: ${UNLOCKS.join(', ')} 중 하나여야 합니다`) }
      else if (k === 'stage') { if (!STAGE_EFFECT.includes(v)) errs.push(`${w}.stage: ${STAGE_EFFECT.join(', ')} 중 하나여야 합니다`) }
      else if (k === 'later') checkLater(v, `${w}.later`, errs)
      else if (k === 'afterDays') {
        if (!(isNum(v) && v >= 0)) errs.push(`${w}.afterDays: 0 이상의 숫자여야 합니다`)
        if (!('next' in ef)) errs.push(`${w}.afterDays: next와 같은 효과 안에서 써야 합니다`)
      }
      else if (typeof v !== 'string' || !NAME_RE.test(v)) errs.push(`${w}.${k}: 영문/숫자/_ 로 된 이름(문자열)이어야 합니다`)
      else if (k === 'setFlag') acc.set.add(v)
      else if (k === 'next') acc.next.push({ where: `${w}.next`, id: v })
    }
  })
}

function checkText(text, where, errs, named, acc) {
  if (text === undefined || typeof text === 'string') return
  if (!Array.isArray(text) || !text.length) return errs.push(`${where}: text는 문자열이거나 비어 있지 않은 변형 목록이어야 합니다`)
  text.forEach((v, i) => {
    const w = `${where}[${i}]`
    if (!v || typeof v.text !== 'string') return errs.push(`${w}: text(문자열)가 필요합니다`)
    checkWhen(v.when, `${w}.when`, errs, named)
    flagsIn(v.when, acc.used)
  })
  if (text[text.length - 1]?.when !== undefined) errs.push(`${where}: 마지막 변형에는 when이 없어야 합니다 (어느 조건에도 안 맞을 때 쓰는 기본 글)`)
}

export function validateEvents(data, { axes, stages }) {
  const errs = []
  if (!data || !Array.isArray(data.events)) throw new Error('events.json: "events" 배열이 없습니다')
  const named = data.conditions ?? {}
  const acc = { set: new Set(), used: new Set(), next: [] }
  if (named === null || typeof named !== 'object' || Array.isArray(named)) errs.push('conditions: 객체여야 합니다')
  else {
    for (const [name, def] of Object.entries(named)) {
      if (!NAME_RE.test(name)) errs.push(`conditions.${name}: 이름은 영문/숫자/_ 만 쓸 수 있습니다`)
      if (def === null || typeof def !== 'object' || Array.isArray(def)) errs.push(`conditions.${name}: 조건 객체여야 합니다`)
      else { checkWhen(def, `conditions.${name}`, errs, {}, true); flagsIn(def, acc.used) }
    }
  }
  const W = (when, where) => { checkWhen(when, where, errs, named); flagsIn(when, acc.used) }

  const seen = new Set()
  data.events.forEach((e, i) => {
    const w = `events[${i}]${e && e.id ? ` (${e.id})` : ''}`
    if (!e || typeof e.id !== 'string' || !e.id) return errs.push(`${w}: id(문자열)가 필요합니다`)
    if (seen.has(e.id)) errs.push(`${w}: id가 중복됩니다`)
    seen.add(e.id)

    const hook = e.hook ?? 'contact'
    if (!HOOKS.includes(hook)) errs.push(`${w}: 알 수 없는 hook "${e.hook}" (사용 가능: ${HOOKS.join(', ')})`)
    if (e.chainOnly !== undefined && (typeof e.chainOnly !== 'boolean' || hook !== 'contact')) errs.push(`${w}: chainOnly는 hook이 contact인 이벤트에서만 true/false로 쓸 수 있습니다`)
    if (e.base !== undefined && !isNum(e.base)) errs.push(`${w}: base는 숫자여야 합니다`)
    if (hook === 'contact' && !e.chainOnly && !(isNum(e.base) && e.base !== 0)) errs.push(`${w}: contact 이벤트는 0이 아닌 base가 필요합니다 (다른 이벤트에서 연결해서만 나오게 하려면 chainOnly: true)`)
    if (e.base || e.axes !== undefined || e.rule !== undefined) {
      if (!Array.isArray(e.axes) || !e.axes.length) errs.push(`${w}: axes는 비어 있지 않은 배열이어야 합니다`)
      else for (const a of e.axes) if (!axes.includes(a)) errs.push(`${w}: 알 수 없는 성격 축 "${a}" (사용 가능: ${axes.join(', ')})`)
      if (!RULES.includes(e.rule)) errs.push(`${w}: rule은 ${RULES.join(' / ')} 중 하나여야 합니다 (현재: ${e.rule})`)
    }
    if (e.minStage !== undefined && !stages.includes(e.minStage)) errs.push(`${w}: 알 수 없는 minStage "${e.minStage}" (사용 가능: ${stages.join(', ')})`)
    if (e.maxStage !== undefined && !stages.includes(e.maxStage)) errs.push(`${w}: 알 수 없는 maxStage "${e.maxStage}" (사용 가능: ${stages.join(', ')})`)
    if (e.minStage !== undefined && e.maxStage !== undefined && stages.indexOf(e.minStage) > stages.indexOf(e.maxStage)) errs.push(`${w}: minStage가 maxStage보다 뒤 단계입니다`)
    if (e.weight !== undefined && !(isNum(e.weight) && e.weight > 0)) errs.push(`${w}: weight는 0보다 큰 숫자여야 합니다`)
    if (e.npc !== undefined && (typeof e.npc !== 'string' || !NAME_RE.test(e.npc))) errs.push(`${w}: npc는 npcs.json의 id(영문/숫자/_)여야 합니다`)
    for (const k of ['once', 'ask']) if (e[k] !== undefined && typeof e[k] !== 'boolean') errs.push(`${w}: ${k}는 true/false여야 합니다`)
    checkText(e.text, `${w}.text`, errs, named, acc)
    W(e.when, `${w}.when`)
    checkEffects(e.effects, `${w}.effects`, errs, acc)

    if (e.choices !== undefined) {
      if (!Array.isArray(e.choices) || !e.choices.length) errs.push(`${w}.choices: 비어 있지 않은 배열이어야 합니다`)
      else {
        const cids = new Set()
        e.choices.forEach((c, j) => {
          const cw = `${w}.choices[${j}]${c && c.id ? ` (${c.id})` : ''}`
          if (!c || typeof c.id !== 'string' || !c.id) return errs.push(`${cw}: id(문자열)가 필요합니다`)
          if (cids.has(c.id)) errs.push(`${cw}: id가 중복됩니다`)
          cids.add(c.id)
          if (c.weight !== undefined && !(isNum(c.weight) && c.weight > 0)) errs.push(`${cw}: weight는 0보다 큰 숫자여야 합니다`)
          if (c.weightBy !== undefined) {
            if (!Array.isArray(c.weightBy)) errs.push(`${cw}.weightBy: 배열이어야 합니다`)
            else c.weightBy.forEach((wb, k) => {
              if (!axes.includes(wb?.axis)) errs.push(`${cw}.weightBy[${k}]: 알 수 없는 성격 축 "${wb?.axis}"`)
              if (!isNum(wb?.per)) errs.push(`${cw}.weightBy[${k}].per: 숫자여야 합니다`)
            })
          }
          checkText(c.text, `${cw}.text`, errs, named, acc)
          W(c.when, `${cw}.when`)
          checkEffects(c.effects, `${cw}.effects`, errs, acc)
        })
      }
    }
  })

  const ids = new Set(data.events.map((e) => e?.id))
  for (const n of acc.next) if (!ids.has(n.id)) errs.push(`${n.where}: id가 "${n.id}"인 이벤트가 없습니다`)
  const referenced = new Set(acc.next.map((n) => n.id))
  for (const e of data.events) if (e?.chainOnly && !referenced.has(e.id)) errs.push(`events (${e.id}): chainOnly인데 어떤 효과의 next로도 연결되지 않아 영원히 나오지 않습니다`)
  for (const f of acc.used) if (!acc.set.has(f)) errs.push(`flag "${f}": 조건에서 쓰이지만 어떤 효과에서도 setFlag되지 않습니다 (오타인지 확인하세요)`)

  const contact = data.events.filter((e) => (e?.hook ?? 'contact') === 'contact' && !e.chainOnly)
  if (!contact.some((e) => e.base > 0)) errs.push('좋은 일(base > 0)인 contact 이벤트가 하나도 없습니다')
  if (!contact.some((e) => e.base < 0)) errs.push('나쁜 일(base < 0)인 contact 이벤트가 하나도 없습니다')
  fail('events.json', errs)
  return { events: data.events, conditions: named }
}

function checkChain(chain, where, axes, errs, { needMinAge }) {
  if (!chain || !Array.isArray(chain.steps) || !chain.steps.length) return errs.push(`${where}: steps는 비어 있지 않은 배열이어야 합니다`)
  if (!(isNum(chain.setbackPerYear) && chain.setbackPerYear >= 0 && chain.setbackPerYear <= 1)) errs.push(`${where}.setbackPerYear: 0~1 숫자여야 합니다`)
  if (needMinAge && !isNum(chain.minAge)) errs.push(`${where}.minAge: 숫자여야 합니다`)
  if (chain.modifier !== undefined) {
    const m = chain.modifier
    if (!Array.isArray(m.axes) || !m.axes.length || m.axes.some((a) => !axes.includes(a))) errs.push(`${where}.modifier.axes: 유효한 성격 축 배열이어야 합니다`)
    if (!isNum(m.min) || !isNum(m.span)) errs.push(`${where}.modifier: min, span은 숫자여야 합니다`)
  }
  const ids = new Set()
  chain.steps.forEach((s, i) => {
    const w = `${where}.steps[${i}]`
    if (!s || typeof s.id !== 'string' || !s.id) return errs.push(`${w}: id(문자열)가 필요합니다`)
    if (ids.has(s.id)) errs.push(`${w}: id "${s.id}"가 중복됩니다`)
    ids.add(s.id)
    if (!(isNum(s.minDays) && s.minDays >= 0)) errs.push(`${w}: minDays는 0 이상의 숫자여야 합니다`)
    if (!isProb(s.chance)) errs.push(`${w}: chance는 0 초과 1 이하여야 합니다`)
    if (s.choices !== undefined) {
      if (!Array.isArray(s.choices) || !s.choices.length) errs.push(`${w}.choices: 비어 있지 않은 배열이어야 합니다`)
      else s.choices.forEach((c, k) => {
        const cw = `${w}.choices[${k}]`
        if (!c || typeof c.id !== 'string' || !NAME_RE.test(c.id)) errs.push(`${cw}: id(영문/숫자/_)가 필요합니다`)
        if (c.text !== undefined && typeof c.text !== 'string') errs.push(`${cw}.text: 문자열이어야 합니다`)
        if (c.chanceMul !== undefined && !(isNum(c.chanceMul) && c.chanceMul >= 0)) errs.push(`${cw}.chanceMul: 0 이상의 숫자여야 합니다`)
        if (c.setbackMul !== undefined && !(isNum(c.setbackMul) && c.setbackMul >= 0)) errs.push(`${cw}.setbackMul: 0 이상의 숫자여야 합니다`)
        if (c.abandon !== undefined && typeof c.abandon !== 'boolean') errs.push(`${cw}.abandon: true/false여야 합니다`)
        checkWeightBy(c.weightBy, cw, axes, errs)
      })
    }
  })
  if (chain.retryDays !== undefined && !(isNum(chain.retryDays) && chain.retryDays >= 0)) errs.push(`${where}.retryDays: 0 이상의 숫자여야 합니다`)
  if (chain.setbackOnFail !== undefined && !(isNum(chain.setbackOnFail) && chain.setbackOnFail >= 0 && chain.setbackOnFail <= 1)) errs.push(`${where}.setbackOnFail: 0~1 숫자여야 합니다`)
}

function checkWeightBy(list, where, axes, errs) {
  if (list === undefined) return
  if (!Array.isArray(list)) return errs.push(`${where}.weightBy: 배열이어야 합니다`)
  list.forEach((wb, k) => {
    if (!axes.includes(wb?.axis)) errs.push(`${where}.weightBy[${k}]: 알 수 없는 성격 축 "${wb?.axis}"`)
    if (!isNum(wb?.per)) errs.push(`${where}.weightBy[${k}].per: 숫자여야 합니다`)
  })
}

// ---------- data/npcs.json: 처음부터 마을에 사는 이웃 ----------
const HAIR_IDS = ['silver', 'black', 'brown', 'red', 'blonde']
const EYE_IDS = ['violet', 'brown', 'green', 'blue']
export function validateNpcs(data, { axes, stages }) {
  const errs = []
  if (!data || !Array.isArray(data.npcs)) throw new Error('npcs.json: "npcs" 배열이 없습니다')
  const ids = new Set()
  data.npcs.forEach((n, i) => {
    const w = `npcs[${i}]${n?.name ? ` (${n.name})` : ''}`
    if (!n || typeof n.id !== 'string' || !NAME_RE.test(n.id)) return errs.push(`${w}: id(영문/숫자/_)가 필요합니다`)
    if (ids.has(n.id)) errs.push(`${w}: id "${n.id}"가 중복됩니다`)
    ids.add(n.id)
    if (typeof n.name !== 'string' || !n.name) errs.push(`${w}: name이 필요합니다`)
    if (n.gender !== 'F' && n.gender !== 'M') errs.push(`${w}: gender는 F 또는 M`)
    if (!(Number.isInteger(n.age) && n.age >= 0 && n.age <= 120)) errs.push(`${w}: age는 0~120 정수`)
    if (typeof n.romance !== 'boolean') errs.push(`${w}: romance는 true/false`)
    for (const k of ['bio', 'tagline', 'speech', 'secret']) if (n[k] !== undefined && typeof n[k] !== 'string') errs.push(`${w}: ${k}는 문자열`)
    for (const k of ['likes', 'dislikes']) if (n[k] !== undefined && (!Array.isArray(n[k]) || n[k].some((x) => typeof x !== 'string'))) errs.push(`${w}: ${k}는 문자열 배열`)
    if (n.arrive !== undefined && n.arrive !== 'start' && n.arrive !== 'later') errs.push(`${w}: arrive는 start 또는 later`)
    if (!Array.isArray(n.hair) || n.hair.length !== 2 || n.hair.some((h) => !HAIR_IDS.includes(h))) errs.push(`${w}: hair는 [${HAIR_IDS.join('|')}] 두 개`)
    if (!Array.isArray(n.eye) || n.eye.length !== 2 || n.eye.some((h) => !EYE_IDS.includes(h))) errs.push(`${w}: eye는 [${EYE_IDS.join('|')}] 두 개`)
    if (!(isNum(n.skin) && n.skin >= 0 && n.skin <= 1)) errs.push(`${w}: skin은 0~1 숫자`)
    if (!n.traits || typeof n.traits !== 'object') errs.push(`${w}: traits가 필요합니다`)
    else for (const a of axes) if (!(Number.isInteger(n.traits[a]) && n.traits[a] >= -10 && n.traits[a] <= 10)) errs.push(`${w}.traits.${a}: -10~10 정수`)
    if (n.stage !== undefined && !['stranger', 'acquaintance', 'friend'].includes(n.stage)) errs.push(`${w}: stage는 stranger/acquaintance/friend`)
    if (n.bond !== undefined && !(isNum(n.bond) && n.bond >= 0 && n.bond <= 100)) errs.push(`${w}: bond는 0~100`)
  })
  fail('npcs.json', errs)
  return data
}

// ---------- data/actions.json: 플레이어가 고르는 행동 ----------
const CHANCE_KEYS = ['bond', 'mood', 'peak', 'resent', 'taken']
function checkChance(c, where, errs) {
  if (c === undefined || (isNum(c) && c >= 0 && c <= 1)) return
  if (!c || typeof c !== 'object' || !isNum(c.base)) return errs.push(`${where}: chance는 0~1 숫자이거나 { base, per, min, max }`)
  for (const [k, v] of Object.entries(c.per ?? {})) {
    if (!CHANCE_KEYS.includes(k)) errs.push(`${where}.per: 알 수 없는 키 "${k}" (사용 가능: ${CHANCE_KEYS.join(', ')})`)
    if (!isNum(v)) errs.push(`${where}.per.${k}: 숫자여야 합니다`)
  }
  for (const k of ['min', 'max']) if (c[k] !== undefined && !(isNum(c[k]) && c[k] >= 0 && c[k] <= 1)) errs.push(`${where}.${k}: 0~1 숫자`)
}
const SPECIAL_ACTIONS = ['questStart', 'convertStart', 'retire']
const isTextish = (t) => typeof t === 'string' || (Array.isArray(t) && t.length > 0 && t.every((x) => typeof x === 'string'))
export function validateActions(data, { axes, stages }) {
  const errs = []
  if (!data || !Array.isArray(data.person) || !Array.isArray(data.parenting)) throw new Error('actions.json: person, parenting 배열이 필요합니다')
  const pt = data.perTurn
  if (!pt || !Number.isInteger(pt.fast) || !Number.isInteger(pt.slow) || pt.fast < 1 || pt.slow < 1) errs.push('perTurn: { fast, slow } 1 이상의 정수')
  const ids = new Set()
  const acc = { set: new Set(), next: [] }
  for (const [list, kind] of [[data.person, 'person'], [data.self ?? [], 'self']]) list.forEach((a, i) => {
    const w = `${kind}[${i}]${a?.id ? ` (${a.id})` : ''}`
    if (!a || typeof a.id !== 'string' || !NAME_RE.test(a.id)) return errs.push(`${w}: id(영문/숫자/_)가 필요합니다`)
    if (ids.has(a.id)) errs.push(`${w}: id "${a.id}"가 중복됩니다`)
    ids.add(a.id)
    if (typeof a.label !== 'string' || !a.label) errs.push(`${w}: label이 필요합니다`)
    if (a.special !== undefined && !SPECIAL_ACTIONS.includes(a.special)) errs.push(`${w}.special: ${SPECIAL_ACTIONS.join(', ')} 중 하나`)
    if (kind === 'person' && (!Array.isArray(a.stages) || !a.stages.length || a.stages.some((s) => !stages.includes(s) && s !== 'estranged'))) errs.push(`${w}.stages: 관계 단계 배열`)
    if (a.cooldownDays !== undefined && !(isNum(a.cooldownDays) && a.cooldownDays >= 0)) errs.push(`${w}.cooldownDays: 0 이상의 숫자`)
    checkWhen(a.when, `${w}.when`, errs)
    checkChance(a.chance, `${w}.chance`, errs)
    if (a.cost !== undefined && !(isNum(a.cost) && a.cost >= 0)) errs.push(`${w}.cost: 0 이상의 숫자 (드는 돈)`)
    if (a.boost !== undefined && (typeof a.boost?.item !== 'string' || !isNum(a.boost?.add))) errs.push(`${w}.boost: { item: 상점 물건 id, add: 더해지는 확률 } (물건은 쓰면 사라진다)`)
    for (const r of ['success', 'fail']) {
      if (a[r] === undefined) continue
      if (a[r].text !== undefined && !isTextish(a[r].text)) errs.push(`${w}.${r}.text: 문자열 또는 문자열 배열(하나를 무작위로 씀)`)
      checkEffects(a[r].effects, `${w}.${r}.effects`, errs, acc)
    }
    if (!a.special && !a.success) errs.push(`${w}: success가 필요합니다`)
  })
  data.parenting.forEach((a, i) => {
    const w = `parenting[${i}]${a?.id ? ` (${a.id})` : ''}`
    if (!a || typeof a.id !== 'string' || !NAME_RE.test(a.id)) return errs.push(`${w}: id(영문/숫자/_)가 필요합니다`)
    if (ids.has(a.id)) errs.push(`${w}: id "${a.id}"가 중복됩니다`)
    ids.add(a.id)
    if (typeof a.label !== 'string' || !a.label) errs.push(`${w}: label이 필요합니다`)
    if (!a.traits || !Object.keys(a.traits).length) errs.push(`${w}: traits가 필요합니다`)
    else for (const [ax, v] of Object.entries(a.traits)) {
      if (!axes.includes(ax)) errs.push(`${w}.traits: 알 수 없는 성격 축 "${ax}"`)
      if (!(Number.isInteger(v) && v !== 0 && Math.abs(v) <= 3)) errs.push(`${w}.traits.${ax}: -3~3 정수(0 제외)`)
    }
    if (a.minAge !== undefined && !(isNum(a.minAge) && a.minAge >= 0)) errs.push(`${w}.minAge: 0 이상의 숫자`)
    if (a.text !== undefined && !isTextish(a.text)) errs.push(`${w}.text: 문자열 또는 문자열 배열(하나를 무작위로 씀)`)
  })
  fail('actions.json', errs)
  return data
}

export function validateMilestones(data, { axes, stages }) {
  const errs = []
  const rs = data?.relationStages
  if (!rs || !Array.isArray(rs.transitions) || !Array.isArray(rs.cooling) || !rs.breakup) throw new Error('milestones.json: relationStages(transitions, cooling, breakup)가 필요합니다')
  rs.transitions.forEach((t, i) => {
    const w = `relationStages.transitions[${i}]`
    if (!stages.includes(t.from)) errs.push(`${w}: 알 수 없는 from "${t.from}"`)
    if (!stages.includes(t.to)) errs.push(`${w}: 알 수 없는 to "${t.to}"`)
    if (t.chancePer30d !== undefined && !isProb(t.chancePer30d)) errs.push(`${w}: chancePer30d는 0 초과 1 이하여야 합니다`)
    if (t.hook !== undefined && !HOOKS.includes(t.hook)) errs.push(`${w}: 알 수 없는 hook "${t.hook}"`)
    if (t.effect !== undefined && !MILESTONE_EFFECTS.includes(t.effect)) errs.push(`${w}: 알 수 없는 effect "${t.effect}" (사용 가능: ${MILESTONE_EFFECTS.join(', ')})`)
    checkWhen(t.when, `${w}.when`, errs)
  })
  const fromSeen = new Set()
  for (const t of rs.transitions) {
    if (fromSeen.has(t.from)) errs.push(`relationStages.transitions: from "${t.from}"가 두 번 나옵니다 (단계당 하나만 허용)`)
    fromSeen.add(t.from)
  }
  rs.cooling.forEach((c, i) => {
    const w = `relationStages.cooling[${i}]`
    if (!stages.includes(c.from) || !stages.includes(c.to)) errs.push(`${w}: from/to는 유효한 단계여야 합니다`)
    checkWhen(c.when, `${w}.when`, errs)
  })
  const b = rs.breakup
  if (!isNum(b.minPeak) || !isNum(b.floor) || !(isNum(b.ratio) && b.ratio > 0 && b.ratio < 1)) errs.push('relationStages.breakup: minPeak, floor는 숫자, ratio는 0~1 사이여야 합니다')

  const im = data.immortality
  if (!im || !im.slots || !im.chains) throw new Error('milestones.json: immortality(slots, chains)가 필요합니다')
  for (const k of ['gen1', 'gen2']) if (!Number.isInteger(im.slots[k]) || im.slots[k] < 0) errs.push(`immortality.slots.${k}: 0 이상의 정수여야 합니다`)
  if (!(isNum(im.innateChance) && im.innateChance >= 0 && im.innateChance <= 1)) errs.push('immortality.innateChance: 0~1 숫자여야 합니다')
  checkChain(im.chains.quest, 'immortality.chains.quest', axes, errs, { needMinAge: true })
  checkChain(im.chains.convert, 'immortality.chains.convert', axes, errs, { needMinAge: false })

  // decisions(선택): 시뮬레이션이 플레이어에게 묻는 결정의 글
  for (const [k, d] of Object.entries(data.decisions ?? {})) {
    if (!d || (d.text !== undefined && typeof d.text !== 'string') || (d.choices !== undefined && (typeof d.choices !== 'object' || Object.values(d.choices).some((t) => typeof t !== 'string')))) errs.push(`decisions.${k}: { text, choices: { id: 글 } } 형태여야 합니다`)
  }

  // social(선택): 새 인물이 나타나고 떠나는 규칙
  const so = data.social
  if (so !== undefined) {
    if (!(Number.isInteger(so.maxActive) && so.maxActive >= 1)) errs.push('social.maxActive: 1 이상의 정수여야 합니다')
    if (!isProb(so.meetPer30d)) errs.push('social.meetPer30d: 0 초과 1 이하여야 합니다')
    if (!Array.isArray(so.names) || so.names.length < 4 || so.names.some((n) => typeof n !== 'string' || !n)) errs.push('social.names: 이름 문자열을 4개 이상 넣어 주세요')
    if (so.childNames !== undefined && (!Array.isArray(so.childNames) || so.childNames.length < 4 || so.childNames.some((n) => typeof n !== 'string' || !n))) errs.push('social.childNames: 이름 문자열을 4개 이상 넣어 주세요')
    if (!Array.isArray(so.drift)) errs.push('social.drift: 목록이어야 합니다')
    else so.drift.forEach((d, i) => {
      const w = `social.drift[${i}]`
      if (!stages.includes(d.stage) && d.stage !== 'estranged') errs.push(`${w}: stage는 관계 단계 또는 estranged여야 합니다`)
      if (!isProb(d.chancePer30d)) errs.push(`${w}: chancePer30d는 0 초과 1 이하여야 합니다`)
      if (d.minDays !== undefined && !(isNum(d.minDays) && d.minDays >= 0)) errs.push(`${w}: minDays는 0 이상의 숫자여야 합니다`)
      checkWhen(d.when, `${w}.when`, errs)
    })
  }
  fail('milestones.json', errs)
  return data
}

// ===================== economy.json: 직업, 상점, 생활비 =====================
const SHOP_CATS = ['gift', 'ring', 'self', 'home', 'kid']
export function validateEconomy(data, { axes }) {
  const errs = []
  if (!data || !Array.isArray(data.jobs) || !Array.isArray(data.shop)) throw new Error('economy.json: jobs, shop 배열이 필요합니다')
  for (const k of ['startMoney', 'livingPer30d', 'childPer30d', 'spouseIncomePer30d', 'lifeEventPer30d']) if (!isNum(data[k])) errs.push(`${k}: 숫자가 필요합니다`)
  if (data.lifestyleShare !== undefined && !(isNum(data.lifestyleShare) && data.lifestyleShare >= 0 && data.lifestyleShare < 1)) errs.push('lifestyleShare: 0~1 미만 숫자')
  const wk = data.work ?? {}
  for (const k of ['eventPer30d', 'contactPer30d', 'hardWorkBonus', 'promoteAfterDays', 'promotePer30d', 'perfPerLevel']) if (!isNum(wk[k])) errs.push(`work.${k}: 숫자가 필요합니다`)
  const checkTraits = (t, w) => { for (const [ax, v] of Object.entries(t ?? {})) {
    if (!axes.includes(ax)) errs.push(`${w}.traits: 알 수 없는 성격 축 "${ax}"`)
    if (!(Number.isInteger(v) && v !== 0 && Math.abs(v) <= 3)) errs.push(`${w}.traits.${ax}: -3~3 정수(0 제외)`)
  } }
  const ids = new Set()
  data.jobs.forEach((j, i) => {
    const w = `jobs[${i}]${j?.id ? ` (${j.id})` : ''}`
    if (!j || typeof j.id !== 'string' || !NAME_RE.test(j.id)) return errs.push(`${w}: id(영문/숫자/_)가 필요합니다`)
    if (ids.has(j.id)) errs.push(`${w}: id 중복`)
    ids.add(j.id)
    for (const k of ['label', 'place']) if (typeof j[k] !== 'string' || !j[k]) errs.push(`${w}.${k}: 문자열이 필요합니다`)
    if (!Array.isArray(j.levels) || !j.levels.length || j.levels.some((l) => typeof l?.title !== 'string' || !isNum(l?.pay))) errs.push(`${w}.levels: [{ title, pay }] 배열 (pay는 한 달 수입)`)
    if (!j.hire || !isNum(j.hire.base)) errs.push(`${w}.hire: { base, per: { 성격축: 숫자 } } (붙을 확률)`)
    else for (const ax of Object.keys(j.hire.per ?? {})) if (!axes.includes(ax)) errs.push(`${w}.hire.per: 알 수 없는 성격 축 "${ax}"`)
    if (j.npc !== undefined && (typeof j.npc !== 'string' || !NAME_RE.test(j.npc))) errs.push(`${w}.npc: npcs.json의 id`)
    if (j.minAge !== undefined && !isNum(j.minAge)) errs.push(`${w}.minAge: 숫자`)
    if (j.work !== undefined && !isTextish(j.work)) errs.push(`${w}.work: 문자열 또는 문자열 배열 ("열심히 일하기" 글)`)
  })
  const items = new Set()
  data.shop.forEach((it, i) => {
    const w = `shop[${i}]${it?.id ? ` (${it.id})` : ''}`
    if (!it || typeof it.id !== 'string' || !NAME_RE.test(it.id)) return errs.push(`${w}: id(영문/숫자/_)가 필요합니다`)
    if (items.has(it.id)) errs.push(`${w}: id 중복`)
    items.add(it.id)
    if (typeof it.label !== 'string' || !it.label) errs.push(`${w}.label: 문자열이 필요합니다`)
    if (!(isNum(it.price) && it.price >= 0)) errs.push(`${w}.price: 0 이상의 숫자`)
    if (!SHOP_CATS.includes(it.cat)) errs.push(`${w}.cat: ${SHOP_CATS.join(', ')} 중 하나`)
    for (const k of ['loved', 'hated']) if (it[k] !== undefined && (!Array.isArray(it[k]) || it[k].some((x) => typeof x !== 'string'))) errs.push(`${w}.${k}: npc id 배열`)
    if ((it.cat === 'self' || it.cat === 'kid') && !it.traits) errs.push(`${w}: ${it.cat} 물건은 traits가 필요합니다`)
    checkTraits(it.traits, w)
    if (it.cat === 'home' && !isNum(it.comfort)) errs.push(`${w}.comfort: 숫자 (집의 아늑함)`)
  })
  for (const k of ['loved', 'liked', 'hated']) if (!isTextish(data.giftTexts?.[k])) errs.push(`giftTexts.${k}: 문자열 배열`)
  fail('economy.json', errs)
  return data
}

// ===================== wishes.json: 인생 목표(소원) =====================
// when(떠오를 조건)과 goal(이루어지는 조건)은 events.json과 같은 형식이지만, 관계 하나가 아니라 주인공의 삶 전체를 본다
export const WISH_KEYS = ['age', 'married', 'partner', 'friends', 'bestBond', 'estranged', 'children', 'kids', 'grandkids', 'money', 'employed', 'jobLevel', 'comfort', 'secrets', 'immortal', 'questOpen']
const DID_RE = /^did:[A-Za-z0-9_]+$/   // "did:date": { gte: 3 } → 소원이 생긴 뒤로 데이트 신청에 3번 성공
export function validateWishes(data, { axes, counters = [] }) {
  const errs = []
  if (!data || !Array.isArray(data.wishes)) throw new Error('wishes.json: wishes 배열이 필요합니다')
  const st = data.settings ?? {}
  for (const k of ['maxActive', 'startCount']) if (!(Number.isInteger(st[k]) && st[k] >= 0)) errs.push(`settings.${k}: 0 이상의 정수`)
  if (!isProb(st.spawnPer30d)) errs.push('settings.spawnPer30d: 0 초과 1 이하')
  for (const k of ['expireDays', 'retryDays']) if (!(isNum(st[k]) && st[k] > 0)) errs.push(`settings.${k}: 0보다 큰 숫자 (일)`)
  const checkCond = (when, w) => {
    if (when === undefined) return
    if (when === null || typeof when !== 'object' || Array.isArray(when)) return errs.push(`${w}: 조건 객체여야 합니다`)
    for (const [k, spec] of Object.entries(when)) {
      if (DID_RE.test(k)) { if (!counters.includes(k.slice(4))) errs.push(`${w}: "${k}"의 행동을 모릅니다 (가능: ${counters.join(', ')})`) }
      else if (!WISH_KEYS.includes(k)) { errs.push(`${w}: 알 수 없는 조건 키 "${k}" (사용 가능: ${WISH_KEYS.join(', ')}, did:행동id)`); continue }
      if (spec !== null && typeof spec === 'object') {
        for (const [op, n] of Object.entries(spec)) {
          if (!has(OPS, op)) errs.push(`${w}.${k}: 알 수 없는 연산자 "${op}"`)
          else if (!isNum(n)) errs.push(`${w}.${k}.${op}: 숫자여야 합니다`)
        }
      } else if (typeof spec !== 'number' && typeof spec !== 'boolean') errs.push(`${w}.${k}: 숫자, true/false, 또는 { 연산자: 숫자 }`)
    }
  }
  const ids = new Set()
  data.wishes.forEach((x, i) => {
    const w = `wishes[${i}]${x?.id ? ` (${x.id})` : ''}`
    if (!x || typeof x.id !== 'string' || !NAME_RE.test(x.id)) return errs.push(`${w}: id(영문/숫자/_)가 필요합니다`)
    if (ids.has(x.id)) errs.push(`${w}: id 중복`)
    ids.add(x.id)
    for (const k of ['label', 'desc', 'doneText']) if (typeof x[k] !== 'string' || !x[k]) errs.push(`${w}.${k}: 문자열이 필요합니다`)
    if (!Array.isArray(x.age) || x.age.length !== 2 || !x.age.every(isNum) || x.age[0] > x.age[1]) errs.push(`${w}.age: [최소, 최대] 나이`)
    if (!x.goal || !Object.keys(x.goal).length) errs.push(`${w}.goal: 이루어지는 조건이 필요합니다`)
    checkCond(x.when, `${w}.when`)
    checkCond(x.goal, `${w}.goal`)
    if (x.weight !== undefined && !(isNum(x.weight) && x.weight > 0)) errs.push(`${w}.weight: 0보다 큰 숫자`)
    checkWeightBy(x.weightBy, w, axes, errs)
    if (x.expireDays !== undefined && !(isNum(x.expireDays) && x.expireDays > 0)) errs.push(`${w}.expireDays: 0보다 큰 숫자 (일)`)
    if (x.repeat !== undefined && typeof x.repeat !== 'boolean') errs.push(`${w}.repeat: true 또는 false`)
    const rw = x.reward ?? {}
    for (const k of Object.keys(rw)) if (!['money', 'traits'].includes(k)) errs.push(`${w}.reward: 알 수 없는 보상 "${k}" (money, traits)`)
    if (rw.money !== undefined && !isNum(rw.money)) errs.push(`${w}.reward.money: 숫자`)
    for (const [ax, v] of Object.entries(rw.traits ?? {})) {
      if (!axes.includes(ax)) errs.push(`${w}.reward.traits: 알 수 없는 성격 축 "${ax}"`)
      if (!(Number.isInteger(v) && v !== 0 && Math.abs(v) <= 3)) errs.push(`${w}.reward.traits.${ax}: -3~3 정수(0 제외)`)
    }
  })
  fail('wishes.json', errs)
  return data
}

// ties.json: 마을 인물끼리의 관계 (config 숫자, news 글, introduce 글, scenes 장면)
const TIE_NEWS = ['friend', 'fight', 'rival', 'makeUp', 'dating', 'married', 'breakup', 'divorce', 'widowed', 'stolen', 'introduced']
const TIE_STAGES = ['known', 'friend', 'rival', 'dating', 'married']
const TIE_SCENES = ['fight', 'wedding', 'heartbreak', 'jealousPartner', 'jealousAdmirer']
const TIE_FX = ['a', 'b', 'partner', 'tie', 'tieStage']
export function validateTies(data, { axes = ['사교성', '다정함', '계획성', '안정성', '호기심', '친밀욕구'] } = {}) {
  const errs = []
  if (!data || typeof data !== 'object') throw new Error('ties.json: 객체가 필요합니다')
  for (const [k, v] of Object.entries(data.config ?? {})) if (!isNum(v)) errs.push(`config.${k}: 숫자여야 합니다`)
  for (const k of TIE_NEWS) if (!isTextish(data.news?.[k])) errs.push(`news.${k}: 문자열 또는 문자열 배열이 필요합니다`)
  for (const k of ['success', 'spark', 'fail']) if (!isTextish(data.introduce?.[k])) errs.push(`introduce.${k}: 문자열 또는 문자열 배열이 필요합니다`)
  for (const name of TIE_SCENES) {
    const sc = data.scenes?.[name]
    const w = `scenes.${name}`
    if (!sc) { errs.push(`${w}: 장면이 필요합니다`); continue }
    for (const k of ['title', 'text']) if (typeof sc[k] !== 'string' || !sc[k]) errs.push(`${w}.${k}: 문자열이 필요합니다`)
    if (!Array.isArray(sc.choices) || sc.choices.length < 2) { errs.push(`${w}.choices: 선택지가 2개 이상 필요합니다`); continue }
    const ids = new Set()
    sc.choices.forEach((c, i) => {
      const cw = `${w}.choices[${i}]${c?.id ? ` (${c.id})` : ''}`
      if (!c || typeof c.id !== 'string' || !NAME_RE.test(c.id)) return errs.push(`${cw}: id(영문/숫자/_)가 필요합니다`)
      if (ids.has(c.id)) errs.push(`${cw}: id 중복`)
      ids.add(c.id)
      for (const k of ['text', 'result']) if (typeof c[k] !== 'string' || !c[k]) errs.push(`${cw}.${k}: 문자열이 필요합니다`)
      for (const [k, v] of Object.entries(c.effects ?? {})) {
        if (!TIE_FX.includes(k)) { errs.push(`${cw}.effects: 알 수 없는 키 "${k}" (사용 가능: ${TIE_FX.join(', ')})`); continue }
        if (k === 'tie' && !isNum(v)) errs.push(`${cw}.effects.tie: 숫자여야 합니다`)
        else if (k === 'tieStage' && !TIE_STAGES.includes(v)) errs.push(`${cw}.effects.tieStage: ${TIE_STAGES.join(', ')} 중 하나`)
        else if (['a', 'b', 'partner'].includes(k)) for (const [kk, vv] of Object.entries(v ?? {})) if (!['short', 'bond'].includes(kk) || !isNum(vv)) errs.push(`${cw}.effects.${k}.${kk}: short 또는 bond 숫자`)
      }
      ;(c.weightBy ?? []).forEach((wb, j) => {
        if (!axes.includes(wb?.axis)) errs.push(`${cw}.weightBy[${j}].axis: 알 수 없는 성격 축 "${wb?.axis}"`)
        if (!isNum(wb?.per)) errs.push(`${cw}.weightBy[${j}].per: 숫자여야 합니다`)
      })
    })
  }
  fail('ties.json', errs)
  return data
}
