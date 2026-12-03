<template>
  <StartScreen v-if="phase === 'start'" :has-save="hasSave" @start="startNew" @continue="loadSave" />
  <div v-else class="shell">
    <header class="top">
      <div class="top__title">
        <h1 class="top__name">오래오래</h1>
        <p class="top__date">{{ snap.year }}년째 {{ snap.month }}월 <span class="season" :class="'season--' + snap.season">{{ snap.seasonKo }}</span></p>
      </div>
      <div class="controls" role="group" aria-label="시간 흐름">
        <button class="btn btn--primary" type="button" :disabled="!!snap.pending || snap.over" @click="step">한 턴 보내기</button>
        <button class="btn" type="button" :disabled="snap.over" :aria-pressed="playing" @click="togglePlay">{{ playing ? '잠시 멈추기' : '계속 흐르게 하기' }}</button>
        <div class="seg" role="radiogroup" aria-label="흐름 속도">
          <label class="seg__opt"><input type="radio" name="mode" value="slow" :checked="snap.mode === 'slow'" @change="setMode('slow')"><span>천천히</span></label>
          <label class="seg__opt"><input type="radio" name="mode" value="fast" :checked="snap.mode === 'fast'" @change="setMode('fast')"><span>빠르게</span></label>
        </div>
      </div>
    </header>

    <main class="board">
      <section class="journal" aria-labelledby="h-journal">
        <h2 id="h-journal" class="h2">일기장</h2>

        <div v-if="snap.over" class="card card--end">
          <h3 class="card__title">이야기가 조용히 마무리되었어요</h3>
          <p>{{ snap.player.name }}의 시간은 여기까지예요. 곁에 남은 가족과 기록은 가계도에서 볼 수 있어요.</p>
          <button class="btn btn--primary" type="button" @click="restart">새 이야기 시작하기</button>
        </div>

        <div v-if="snap.pending" class="card card--ask" aria-live="polite">
          <h3 class="card__title">{{ snap.pending.title }}</h3>
          <p v-if="playing" class="card__hint">고르고 나면 시간이 다시 흘러가요.</p>
          <p class="card__text">{{ snap.pending.text || '어떻게 할까요?' }}</p>
          <div class="choices">
            <button v-for="c in snap.pending.choices" :key="c.id" class="choice" type="button" @click="choose(c.id)">{{ c.text || c.id }}</button>
          </div>
        </div>

        <label class="toggle"><input v-model="showMinor" type="checkbox"><span>사소한 일상도 함께 보기</span></label>

        <ol class="feed">
          <li v-for="e in shownFeed" :key="e.id" class="entry" :class="['entry--' + e.tone, { 'entry--moment': e.kind === 'moment' }]">
            <p class="entry__when">{{ e.when }}</p>
            <p class="entry__text">{{ e.choiceText ? e.text + ' ' + e.choiceText : e.text }}</p>
          </li>
          <li v-if="visibleFeed.length > shownFeed.length" class="entry entry--more"><button class="btn" type="button" @click="feedLimit += 40">이전 이야기 더 보기</button></li>
          <li v-if="!visibleFeed.length" class="entry entry--calm"><p class="entry__text">아직 별다른 일이 없어요. 시간을 보내 보세요.</p></li>
        </ol>
      </section>

      <aside class="side">
        <section class="card" aria-labelledby="h-me">
          <h2 id="h-me" class="h2">나</h2>
          <div class="me">
            <PersonAvatar :avatar="snap.player.avatar" :size="88" bg="var(--paper-2)" />
            <div>
              <p class="me__name">{{ snap.player.name }}</p>
              <p class="me__meta">{{ snap.player.age }}세<template v-if="snap.player.immortal"> · 영생</template></p>
              <button class="link" type="button" @click="open(snap.player.id)">성격과 기록 보기</button>
            </div>
          </div>
          <p v-if="snap.pregnant" class="me__note">새로운 소식을 기다리고 있어요.</p>
        </section>

        <section class="card" aria-labelledby="h-rel">
          <h2 id="h-rel" class="h2">곁에 있는 사람들</h2>
          <ul class="rels">
            <RelationItem v-for="r in snap.relations" :key="r.id" :rel="r" @open="open" @focus="focus" />
          </ul>
        </section>

        <section class="card" aria-labelledby="h-tree">
          <h2 id="h-tree" class="h2">가계도</h2>
          <ul class="tree"><TreeNode :node="snap.tree" @open="open" /></ul>
        </section>
      </aside>
    </main>

    <PersonSheet v-if="sheetPerson" :person="sheetPerson" :log="sheetLog" @close="sheetId = null" />
  </div>
</template>

<script>
import { markRaw } from 'vue'
import events from '../data/events.json'
import milestones from '../data/milestones.json'
import { createGame } from './engine/engine.js'
import StartScreen from './components/StartScreen.vue'
import PersonAvatar from './components/PersonAvatar.vue'
import RelationItem from './components/RelationItem.vue'
import TreeNode from './components/TreeNode.vue'
import PersonSheet from './components/PersonSheet.vue'

const SAVE_KEY = 'oraora-save-v1'
const readSave = () => { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) } catch { return null } }

export default {
  name: 'App',
  components: { StartScreen, PersonAvatar, RelationItem, TreeNode, PersonSheet },
  data() {
    return { phase: 'start', game: null, snap: null, feed: [], playing: false, timer: null, showMinor: false, feedLimit: 30, sheetId: null, hasSave: !!readSave() }
  },
  computed: {
    visibleFeed() { return this.showMinor ? this.feed : this.feed.filter((e) => !e.minor) },
    shownFeed() { return this.visibleFeed.slice(0, this.feedLimit) },
    sheetPerson() {
      if (this.sheetId == null || !this.snap) return null
      const find = (n) => (n.id === this.sheetId ? n : n.children.map(find).find(Boolean))
      return find(this.snap.tree) ?? this.snap.relations.map((r) => r.person).find((p) => p.id === this.sheetId) ?? null
    },
    sheetLog() { return this.sheetId == null || !this.game ? [] : this.game.personLog(this.sheetId) },
  },
  beforeUnmount() { this.stop() },
  methods: {
    make(opts) { return markRaw(createGame({ events, milestones, interactive: true, ...opts })) },
    attach(game) { this.game = game; this.phase = 'play'; this.refresh() },
    startNew({ name, gender }) { this.attach(this.make({ seed: Math.floor(Math.random() * 1e9), playerName: name, playerGender: gender, mode: 'slow' })); this.persist() },
    loadSave() {
      const s = readSave()
      if (!s) return
      const g = this.make({ seed: s.seed })
      g.importState(s)
      this.attach(g)
    },
    restart() { this.stop(); try { localStorage.removeItem(SAVE_KEY) } catch { /* 저장소를 못 쓰는 환경 */ } this.hasSave = false; this.game = null; this.phase = 'start' },
    refresh() {
      this.snap = this.game.snapshot()
      this.feed = this.game.logs.filter((e) => e.text).slice(-240).reverse()
    },
    persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.game.exportState())); this.hasSave = true } catch { /* 저장소를 못 쓰는 환경 */ } },
    step() {
      if (this.snap.pending || this.snap.over) return   // 선택을 기다리는 동안은 시간이 멈춘다 (자동 흐름은 켜진 채로 둔다)
      const r = this.game.advance()
      this.refresh()
      if (r.over) this.stop()
      this.persist()
    },
    togglePlay() {
      if (this.playing) return this.stop()
      this.playing = true
      this.timer = setInterval(() => this.step(), this.snap.mode === 'fast' ? 450 : 800)
    },
    stop() { this.playing = false; clearInterval(this.timer); this.timer = null },
    choose(id) { this.game.choose(id); this.refresh(); this.persist() },
    setMode(m) { this.game.setMode(m); this.refresh(); if (this.playing) { this.stop(); this.togglePlay() } },
    focus(id) { this.game.setFocus(id); this.refresh() },
    open(id) { this.sheetId = id },
  },
}
</script>
