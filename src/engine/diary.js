// 일기 정리: 한 달에 적힌 글을 "이달의 장면"(큰 일 1~2개), 보통 줄, 사소한 일 한 줄 요약으로 나눈다.
// 엔진의 logs 항목을 그대로 받는 순수 함수라서 Node 테스트와 Vue 화면이 같이 쓴다.

// 시점 장면(hook)마다 무게. 클수록 그 달의 장면으로 뽑히기 쉽다
const HOOK_SCORE = {
  marry: 100, birth: 95, twins: 98, adopt: 95, proposed: 90, confessed: 88,
  estranged: 80, reconciled: 80, independent: 78, broke: 50, meet: 42, work: 38, life: 36, parted: 30,
}
const SCENE_MIN = 40        // 이보다 가벼우면 장면으로 띄우지 않는다
const SECOND_SCENE_MIN = 60 // 두 번째 장면은 이만큼 무거울 때만

// 글 한 줄이 그 달의 장면이 될 만한 무게 (0이면 장면 후보 아님)
export function sceneScore(e) {
  if (!e || !e.text) return 0
  if (e.kind === 'echo') return 52
  if (e.kind !== 'event' && e.kind !== 'moment') return 0
  let s = e.kind === 'moment' ? HOOK_SCORE[e.hook] ?? 45 : 10
  if (e.kind === 'event') {
    if (e.npc) s = 70
    else if (e.from) s = 56
    else if (e.asked) s = 45
  }
  if (e.choiceText) s += 3                      // 선택이 들어간 장면이 조금 더 이야기답다
  if (e.tone === 'bad') s += 2
  return s
}

const joinNames = (names, max = 3) => {
  if (!names.length) return ''
  const head = names.slice(0, max).join(', ')
  return names.length > max ? `${head} 외 ${names.length - max}명` : head
}

// 사소한 일 묶음을 한 줄로: "아이코, 미라, 클로이 외 2명과 자잘한 일 7가지. 즐거운 일 5, 껄끄러운 일 2."
export function minorLine(items) {
  const names = [...new Set(items.map((e) => e.partnerName).filter(Boolean))]
  const good = items.filter((e) => e.tone === 'good').length
  const bad = items.filter((e) => e.tone === 'bad').length
  const who = names.length ? `${joinNames(names)}와(과) ` : ''
  const mood = [good && `즐거운 일 ${good}`, bad && `껄끄러운 일 ${bad}`].filter(Boolean).join(', ')
  const josa = (s) => s.replace(/([가-힣])와\(과\)/g, (m, ch) => { const c = ch.charCodeAt(0) - 0xAC00; return ch + (c % 28 ? '과' : '와') }).replace(/(\d)명와\(과\)/g, '$1명과')
  return josa(`${who}자잘한 일 ${items.length}가지${mood ? `. ${mood}` : ''}.`)
}

// entries: 화면에 보이는 순서 그대로 (보통 최근 것이 위). 같은 when끼리 한 달로 묶는다.
// 돌려주는 값: [{ when, scenes: [...], lines: [...], minor: { items, text } | null }]
export function digestMonths(entries) {
  const months = []
  for (const e of entries) {
    if (!e.text) continue
    const last = months[months.length - 1]
    if (last && last.when === e.when) last.all.push(e)
    else months.push({ when: e.when, all: [e] })
  }
  return months.map(({ when, all }) => {
    // 첫 만남 장면이 있으면 "○○를 처음 만났다" 같은 짧은 알림은 겹치므로 뺀다
    const metNames = new Set(all.filter((e) => e.hook === 'meet' && e.partnerName).map((e) => e.partnerName))
    const shown = all.filter((e) => !(e.kind === 'meet' && [...metNames].some((n) => e.text.startsWith(n))))
    const minorItems = shown.filter((e) => e.minor)
    const rest = shown.filter((e) => !e.minor)
    const ranked = rest.map((e) => ({ e, s: sceneScore(e) })).filter((x) => x.s >= SCENE_MIN).sort((a, b) => b.s - a.s)
    const picked = ranked.slice(0, 2).filter((x, i) => i === 0 || x.s >= SECOND_SCENE_MIN).map((x) => x.e)
    const sceneSet = new Set(picked)
    return {
      when,
      scenes: rest.filter((e) => sceneSet.has(e)),   // 원래 순서 유지
      lines: rest.filter((e) => !sceneSet.has(e)),
      minor: minorItems.length ? { items: minorItems, text: minorLine(minorItems) } : null,
    }
  })
}
