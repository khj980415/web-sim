// 저장 슬롯 (localStorage) 과 파일 내보내기/불러오기
// 슬롯마다 키 하나: oraora-slot-1 ~ oraora-slot-3. 값은 game.exportState() 그대로.
export const SLOT_COUNT = 3
const key = (n) => `oraora-slot-${n}`
const LEGACY_KEY = 'oraora-save-v1'

function read(k) { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } }

// 예전 단일 저장(oraora-save-v1)이 있으면 비어 있는 1번 슬롯으로 옮긴다
export function migrateLegacy() {
  try {
    const old = localStorage.getItem(LEGACY_KEY)
    if (old && !localStorage.getItem(key(1))) localStorage.setItem(key(1), old)
    if (old) localStorage.removeItem(LEGACY_KEY)
  } catch { /* 저장소를 못 쓰는 환경 */ }
}

// 저장 내용에서 화면에 보여 줄 요약을 뽑는다
export function summarize(state) {
  if (!state || !Array.isArray(state.people)) return null
  const p = state.people.find((x) => x.id === state.playerId)
  return {
    name: p?.name ?? '?',
    year: Math.floor((state.day ?? 0) / 365) + 1,
    month: Math.min(12, Math.floor(((state.day ?? 0) % 365) / 30.42) + 1),
    ended: !!state.ended,
  }
}

export function listSlots() {
  return Array.from({ length: SLOT_COUNT }, (_, i) => {
    const n = i + 1
    const state = read(key(n))
    return { n, summary: summarize(state) }
  })
}
export const loadSlot = (n) => read(key(n))
// 성공하면 true. 저장 공간이 꽉 차면 false
export function saveSlot(n, state) {
  try { localStorage.setItem(key(n), JSON.stringify(state)); return true } catch { return false }
}
export function deleteSlot(n) { try { localStorage.removeItem(key(n)) } catch { /* 저장소를 못 쓰는 환경 */ } }

export function downloadState(state) {
  const s = summarize(state)
  const blob = new Blob([JSON.stringify(state)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  // 한글 파일 이름은 브라우저에 따라 "download"로 바뀌는 경우가 있어서 영문으로 짓는다
  const stamp = new Date().toISOString().slice(0, 10)
  a.download = `oraora-year${s?.year ?? 1}-${stamp}.json`
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href) }, 1000)
}

// 파일을 읽어 저장 내용(객체)을 돌려준다. 형식이 틀리면 오류
export async function readStateFile(file) {
  const text = await file.text()
  let state
  try { state = JSON.parse(text) } catch { throw new Error('JSON 파일이 아닙니다') }
  if (!state || (state.v !== 1 && state.v !== 2) || !Array.isArray(state.people)) throw new Error('오래오래 저장 파일이 아닙니다')
  return state
}
