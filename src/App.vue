<template>
  <StartScreen v-if="phase === 'start'" :has-save="hasSave" @start="startNew" @continue="loadSave" />
  <div v-else class="app">
    <!-- 왼쪽: 나, 시간, 가계도 -->
    <aside class="pane pane--left" aria-label="나와 가족">
      <p class="brand">오래오래</p>

      <section class="me" aria-labelledby="h-me">
        <h2 id="h-me" class="sr-only">나</h2>
        <PersonAvatar :avatar="snap.player.avatar" :size="64" bg="var(--surface-2)" />
        <div class="me__body">
          <p class="me__name">{{ snap.player.name }}</p>
          <p class="me__meta">{{ snap.player.age }}세<template v-if="snap.player.immortal">, 영생</template></p>
          <button class="link" type="button" @click="open(snap.player.id)">성격과 기록</button>
        </div>
      </section>
      <p v-if="snap.pregnant" class="note">새로운 소식을 기다리고 있어요.</p>

      <section class="block" aria-labelledby="h-time">
        <h2 id="h-time" class="block__title">시간</h2>
        <div class="time">
          <button class="btn btn--accent" type="button" :disabled="snap.over" :aria-pressed="playing" @click="togglePlay">{{ playing ? '멈추기' : '흐르게 두기' }}</button>
          <button class="btn" type="button" :disabled="!!snap.pending || snap.over || playing" @click="step">한 턴</button>
        </div>
        <div class="seg" role="radiogroup" aria-label="흐름 속도">
          <label class="seg__opt"><input type="radio" name="mode" value="slow" :checked="snap.mode === 'slow'" @change="setMode('slow')"><span>천천히 (2주)</span></label>
          <label class="seg__opt"><input type="radio" name="mode" value="fast" :checked="snap.mode === 'fast'" @change="setMode('fast')"><span>빠르게 (한 달)</span></label>
        </div>
        <p v-if="playing && snap.pending" class="note">선택을 기다리는 중이에요. 고르면 다시 흘러가요.</p>
      </section>

      <section class="block" aria-labelledby="h-tree">
        <h2 id="h-tree" class="block__title">가계도</h2>
        <ul class="tree"><TreeNode :node="snap.tree" @open="open" /></ul>
      </section>
    </aside>

    <!-- 가운데: 일기 -->
    <main class="pane pane--main" aria-labelledby="h-date">
      <header class="dateline">
        <h1 id="h-date" class="dateline__date">{{ snap.year }}년째 {{ snap.month }}월</h1>
        <span class="dateline__season" :class="'is-' + snap.season">{{ snap.seasonKo }}</span>
      </header>

      <div v-if="snap.over" class="ask ask--end">
        <p class="ask__title">이야기가 조용히 마무리되었어요</p>
        <p class="ask__text">{{ snap.player.name }}의 시간은 여기까지예요. 남은 가족과 기록은 가계도에서 볼 수 있어요.</p>
        <button class="btn btn--accent" type="button" @click="restart">새 이야기 시작하기</button>
      </div>

      <div v-if="snap.pending" class="ask" aria-live="polite">
        <p class="ask__title">{{ snap.pending.title }}</p>
        <p class="ask__text">{{ snap.pending.text || '어떻게 할까요?' }}</p>
        <div class="ask__choices">
          <button v-for="c in snap.pending.choices" :key="c.id" class="choice" type="button" @click="choose(c.id)">{{ c.text || c.id }}</button>
        </div>
      </div>

      <label class="toggle"><input v-model="showMinor" type="checkbox"><span>사소한 일상도 보기</span></label>

      <div class="diary">
        <section v-for="g in feedGroups" :key="g.when" class="diary__month">
          <h2 class="diary__when">{{ g.when }}</h2>
          <ol class="diary__list">
            <li v-for="e in g.items" :key="e.id" class="line" :class="['is-' + e.tone, { 'is-moment': e.kind === 'moment' }]">
              {{ e.choiceText ? e.text + ' ' + e.choiceText : e.text }}
            </li>
          </ol>
        </section>
        <button v-if="visibleFeed.length > shownFeed.length" class="btn btn--quiet" type="button" @click="feedLimit += 60">이전 기록 더 보기</button>
        <p v-if="!visibleFeed.length" class="empty">아직 적힌 일이 없어요. 시간을 흘려 보세요.</p>
      </div>
    </main>

    <!-- 오른쪽: 사람들 -->
    <aside class="pane pane--right" aria-labelledby="h-people">
      <h2 id="h-people" class="people__title">곁에 있는 사람 <span class="count">{{ activeCount }}</span></h2>
      <p class="people__hint">"함께"를 켠 사람과 더 자주 만나요. 대신 다른 사람과 보내는 시간은 줄어요.</p>
      <details v-for="grp in relGroups" :key="grp.key" class="group" :open="grp.open">
        <summary class="group__head"><span>{{ grp.label }}</span><span class="count">{{ grp.items.length }}</span></summary>
        <ul class="people">
          <RelationItem v-for="r in grp.items" :key="r.id" :rel="r" @open="open" @focus="focus" />
        </ul>
      </details>
    </aside>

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
// 사람 목록 묶음: 단계별로 나누고, 사람이 많은 묶음(지인, 새로 만난 사람)은 처음에 접어 둔다
const GROUPS = [
  { key: 'close', label: '연인과 배우자', stages: ['spouse', 'lover'], open: true },
  { key: 'friend', label: '친구', stages: ['friend'], open: true },
  { key: 'acq', label: '지인', stages: ['acquaintance'], open: false },
  { key: 'new', label: '새로 만난 사람', stages: ['stranger'], open: false },
  { key: 'far', label: '멀어진 사이', stages: ['estranged'], open: false },
  { key: 'gone', label: '세상을 떠난 사람', stages: ['deceased'], open: false },
]

export default {
  name: 'App',
  components: { StartScreen, PersonAvatar, RelationItem, TreeNode, PersonSheet },
  data() {
    return { phase: 'start', game: null, snap: null, feed: [], playing: false, timer: null, showMinor: false, feedLimit: 60, sheetId: null, hasSave: !!readSave() }
  },
  computed: {
    visibleFeed() { return this.showMinor ? this.feed : this.feed.filter((e) => !e.minor) },
    shownFeed() { return this.visibleFeed.slice(0, this.feedLimit) },
    // 같은 달에 적힌 글을 한 묶음으로
    feedGroups() {
      const out = []
      for (const e of this.shownFeed) {
        const last = out[out.length - 1]
        if (last && last.when === e.when) last.items.push(e)
        else out.push({ when: e.when, items: [e] })
      }
      return out
    },
    relGroups() {
      return GROUPS.map((g) => ({ ...g, items: this.snap.relations.filter((r) => g.stages.includes(r.stage)) })).filter((g) => g.items.length)
    },
    activeCount() { return this.snap.relations.filter((r) => r.stage !== 'deceased').length },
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
      this.feed = this.game.logs.filter((e) => e.text).slice(-400).reverse()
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
