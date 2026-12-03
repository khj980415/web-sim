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
const COND_KEYS = ['short', 'bond', 'peak', 'mood', 'romance', 'noPartner']
const FLAG_RE = /^flag:[A-Za-z0-9_]+$/   // "flag:promised": true  → 관계에 promised 표식이 있는가
const NAME_RE = /^[A-Za-z0-9_]+$/
const RULES = ['similar', 'higher', 'min']
const MILESTONE_EFFECTS = ['marry']
export const HOOKS = ['contact', 'marry', 'birth', 'independent', 'estranged', 'reconciled', 'meet', 'parted', 'adopt']
const EFFECT_KEYS = ['short', 'bond', 'setFlag', 'clearFlag', 'next', 'afterDays']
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
      if (k === 'short' || k === 'bond') { if (!isNum(v)) errs.push(`${w}.${k}: 숫자여야 합니다`) }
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
    if (e.weight !== undefined && !(isNum(e.weight) && e.weight > 0)) errs.push(`${w}: weight는 0보다 큰 숫자여야 합니다`)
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
  })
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
