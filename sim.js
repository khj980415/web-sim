// 관계 · 유전 · 가계도 시뮬레이션 (CLI). 엔진은 src/engine/engine.js, 데이터는 data/*.json
// 실행: node sim.js [seed] [years] [fast|slow]     예) node sim.js 1 60 fast
//   EVENTS=1  이벤트와 선택을 모두 출력   DEBUG=1  관계 수치 출력   PLAYER_GENDER=M  남성 주인공
import { readFileSync } from 'node:fs'
import { createGame } from './src/engine/engine.js'

const SEED = Number(process.argv[2] ?? 1)
const YEARS = Number(process.argv[3] ?? 60)
const MODE = process.argv[4] ?? 'fast'
const load = (f) => JSON.parse(readFileSync(new URL(`./data/${f}`, import.meta.url), 'utf8'))
const VERBOSE = process.env.EVENTS === '1'

const game = createGame({
  events: load('events.json'), milestones: load('milestones.json'), npcs: load('npcs.json'), actions: load('actions.json'), economy: load('economy.json'), wishes: load('wishes.json'), ties: load('ties.json'), seed: SEED, mode: MODE,
  playerGender: process.env.PLAYER_GENDER ?? 'F',
  onLog: (e) => { if (!e.verboseOnly || VERBOSE) console.log(e.line) },
})
for (const l of game.headerLines(YEARS)) console.log(l)

const END = YEARS * 365
let nextReport = 5 * 365
while (game.day < END && !game.over) {
  game.advance()
  if (game.day >= nextReport) {
    console.log(game.progressLine())
    if (process.env.DEBUG) console.log(game.debugLine())
    nextReport += 5 * 365
  }
}
for (const l of game.reportLines()) console.log(l)
