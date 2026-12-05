<template>
  <StartScreen v-if="phase === 'start'" :slots="slots" :message="message" @start="startNew" @continue="loadSave" @export="exportSlot" @delete="removeSlot" @import="importSlot" />
  <div v-else class="app">
    <!-- 왼쪽: 나, 시간, 가계도 -->
    <aside class="pane pane--left" aria-label="나와 가족">
      <p class="brand">오래오래</p>

      <section class="me" aria-labelledby="h-me">
        <h2 id="h-me" class="sr-only">나</h2>
        <PersonAvatar :avatar="snap.player.avatar" :size="64" bg="var(--surface-2)" />
        <div class="me__body">
          <p class="me__name">{{ snap.player.name }}</p>
          <p class="me__meta">{{ snap.player.age }}세<template v-if="snap.player.immortal">, 영생</template><template v-if="snap.generation > 1">, {{ snap.generation }}대째</template></p>
          <p v-if="snap.generation > 1" class="me__lineage">{{ snap.lineage.join(' → ') }}</p>
          <button class="link" type="button" @click="open(snap.player.id)">성격과 기록</button>
        </div>
      </section>
      <p v-if="snap.pregnant" class="note">새로운 소식을 기다리고 있어요.</p>
      <p v-if="snap.player.quest" class="note">영생의 길 {{ snap.player.quest.stage }}/{{ snap.player.quest.total }}단계를 걷는 중</p>
      <div v-for="a in snap.selfActions" :key="a.id" class="quest-card" :class="{ 'is-locked': !a.ok }">
        <p class="quest-card__h">{{ a.id === 'retire' ? '🌫️' : '📜' }} {{ a.label }}</p>
        <p v-if="a.desc" class="quest-card__desc">{{ a.desc }}</p>
        <p v-if="a.reason" class="quest-card__lock" role="note">{{ a.reason }}</p>
        <button v-else class="btn btn--accent quest-card__go" type="button" :disabled="!!snap.pending" @click="doAct(a.id, snap.player.id)">떠나기</button>
      </div>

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
        <p class="note">이번 {{ snap.mode === 'fast' ? '달' : '2주' }}에 할 수 있는 일 <strong>{{ snap.ap.left }}</strong>/{{ snap.ap.max }}번. 사람 이름을 누르면 할 수 있는 일이 보여요.</p>
        <p v-if="playing && snap.pending" class="note">선택을 기다리는 중이에요. 고르면 다시 흘러가요.</p>
      </section>

      <WishPanel v-if="snap.wishes" :view="snap.wishes" :busy="!!snap.pending" @drop="dropWish" />

      <EconomyPanel v-if="snap.economy" :view="snap.economy" :busy="!!snap.pending" @act="doAct" @jobs="openPane('jobs')" @shop="openPane('shop')" />

      <ParentingPanel v-if="snap.parenting" :view="snap.parenting" :busy="!!snap.pending" @act="doAct" @pick="pickChild" @open="open" />

      <section class="block" aria-labelledby="h-tree">
        <h2 id="h-tree" class="block__title">가계도</h2>
        <ul class="tree"><TreeNode :node="snap.tree" @open="open" /></ul>
      </section>

      <section class="block" aria-labelledby="h-save">
        <h2 id="h-save" class="block__title">저장 ({{ slot }}번 칸, 자동 저장)</h2>
        <p v-if="message" class="note note--warn" role="status">{{ message }}</p>
        <div class="time">
          <button class="btn" type="button" @click="downloadState(game.exportState())">파일로 내보내기</button>
          <button class="btn btn--quiet" type="button" @click="toStart">처음 화면</button>
        </div>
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
        <p class="ask__text">{{ snap.player.name }}의 시간은 여기까지예요. 뒤를 이을 어른이 된 자녀가 없거나, 여기서 마치기로 했어요. 남은 가족과 기록은 가계도에서 볼 수 있어요.</p>
        <button class="btn btn--accent" type="button" @click="restart">새 이야기 시작하기</button>
      </div>

      <div v-if="snap.pending" class="ask" aria-live="polite">
        <p class="ask__title">{{ snap.pending.title }}</p>
        <p class="ask__text">{{ snap.pending.text || '어떻게 할까요?' }}</p>
        <div class="ask__choices">
          <button v-for="c in snap.pending.choices" :key="c.id" class="choice" type="button" @click="choose(c.id)">{{ c.text || c.id }}</button>
        </div>
      </div>

      <p v-if="lastFeedback" class="result-note" role="status">
        <span class="result-note__h">방금 고른 결과</span>
        <span v-for="(f, i) in lastFeedback" :key="i" class="chip" :class="'is-' + f.tone">{{ f.text }}</span>
      </p>

      <div class="diary">
        <section v-for="g in feedGroups" :key="g.when" class="diary__month">
          <h2 class="diary__when">{{ g.when }}</h2>
          <ol class="diary__list">
            <li v-for="e in g.items" :key="e.id" class="line" :class="['is-' + e.tone, { 'is-moment': e.kind === 'moment', 'is-wish': e.kind === 'wish' && e.tone === 'good' }]">
              {{ e.choiceText ? e.text + ' ' + e.choiceText : e.text }}
            </li>
          </ol>
        <section v-for="m in shownMonths" :key="m.when" class="diary__month">
          <h2 class="diary__when">{{ m.when }}</h2>
          <div class="diary__body">
            <article v-for="e in m.scenes" :key="e.id" class="scene" :class="'is-' + e.tone">
              <p class="scene__label">이달의 장면<template v-if="e.partnerName"> · {{ e.partnerName }}</template></p>
              <p v-if="e.from" class="from">{{ fromText(e.from) }}</p>
              <p class="scene__text">{{ e.text }}</p>
              <p v-if="e.choiceText" class="scene__choice">{{ e.choiceText }}</p>
              <p v-if="e.feedback && e.feedback.length" class="chips"><span v-for="(f, i) in e.feedback" :key="i" class="chip" :class="'is-' + f.tone">{{ f.text }}</span></p>
            </article>
            <ol class="diary__list">
              <li v-for="e in m.lines" :key="e.id" class="line" :class="['is-' + e.tone, { 'is-moment': e.kind === 'moment', 'is-echo': e.kind === 'echo' }]">
                <span v-if="e.from" class="from">{{ fromText(e.from) }}</span>
                {{ e.choiceText ? e.text + ' ' + e.choiceText : e.text }}
                <span v-if="e.feedback && e.feedback.length" class="chips"><span v-for="(f, i) in e.feedback" :key="i" class="chip" :class="'is-' + f.tone">{{ f.text }}</span></span>
              </li>
              <li v-if="m.minor" class="line line--minor">
                <details>
                  <summary>{{ m.minor.text }}</summary>
                  <ol class="minor-list">
                    <li v-for="e in m.minor.items" :key="e.id" :class="'is-' + e.tone">{{ e.choiceText ? e.text + ' ' + e.choiceText : e.text }}</li>
                  </ol>
                </details>
              </li>
            </ol>
          </div>
        </section>
        <button v-if="months.length > shownMonths.length" class="btn btn--quiet" type="button" @click="monthLimit += 12">이전 기록 더 보기</button>
        <p v-if="!months.length" class="empty">아직 적힌 일이 없어요. 시간을 흘려 보세요.</p>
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

    <ShopSheet v-if="pane === 'shop' && snap.economy" :view="snap.economy" :result="actResult" @buy="(id) => doAct('buy', null, id)" @close="closePane" />
    <JobSheet v-if="pane === 'jobs' && snap.economy" :view="snap.economy" :result="actResult" @apply="(id) => doAct('apply', null, id)" @quit="doAct('quit')" @close="closePane" />
    <PersonSheet v-if="sheetPerson" :person="sheetPerson" :log="sheetLog" :rel="sheetRel" :actions="sheetActions" :gifts="sheetRel ? sheetRel.gifts || [] : []" :intros="sheetRel ? sheetRel.intros || [] : []" :ap="snap.ap" :result="actResult" :busy="!!snap.pending" @act="doAct" @close="closeSheet" />
  </div>
</template>

<script>
import { markRaw } from 'vue'
import events from '../data/events.json'
import milestones from '../data/milestones.json'
import npcs from '../data/npcs.json'
import actions from '../data/actions.json'
import economy from '../data/economy.json'
import wishes from '../data/wishes.json'
import ties from '../data/ties.json'
import { migrateLegacy, listSlots, loadSlot, saveSlot, deleteSlot, downloadState, readStateFile } from './saves.js'
import ParentingPanel from './components/ParentingPanel.vue'
import { createGame } from './engine/engine.js'
import { digestMonths } from './engine/diary.js'
import StartScreen from './components/StartScreen.vue'
import PersonAvatar from './components/PersonAvatar.vue'
import RelationItem from './components/RelationItem.vue'
import TreeNode from './components/TreeNode.vue'
import PersonSheet from './components/PersonSheet.vue'
import EconomyPanel from './components/EconomyPanel.vue'
import ShopSheet from './components/ShopSheet.vue'
import JobSheet from './components/JobSheet.vue'
import WishPanel from './components/WishPanel.vue'

// 사람 목록 묶음: 단계별로 나누고, 사람이 많은 묶음(지인, 새로 만난 사람)은 처음에 접어 둔다
const GROUPS = [
  { key: 'close', label: '연인과 배우자', stages: ['spouse', 'lover'], open: true },
  { key: 'kin', label: '가족', kin: true, open: true },
  { key: 'neighbor', label: '이웃', neighbor: true, open: true },
  { key: 'friend', label: '친구', stages: ['friend'], open: true },
  { key: 'acq', label: '지인', stages: ['acquaintance'], open: false },
  { key: 'new', label: '새로 만난 사람', stages: ['stranger'], open: false },
  { key: 'far', label: '멀어진 사이', stages: ['estranged'], open: false },
  { key: 'gone', label: '세상을 떠난 사람', stages: ['deceased'], open: false },
]

export default {
  name: 'App',
  components: { StartScreen, PersonAvatar, RelationItem, TreeNode, PersonSheet, ParentingPanel, EconomyPanel, ShopSheet, JobSheet, WishPanel },
  data() {
    migrateLegacy()
    return { phase: 'start', game: null, snap: null, feed: [], playing: false, timer: null, monthLimit: 12, lastFeedback: null, feedbackTimer: null, sheetId: null, slot: 1, slots: listSlots(), message: '', actResult: null, pane: null }
  },
  computed: {
    // 같은 달에 적힌 글을 한 묶음으로: 이달의 장면 1~2개, 보통 줄, 사소한 일 한 줄 요약
    months() { return digestMonths(this.feed) },
    shownMonths() { return this.months.slice(0, this.monthLimit) },
    // 이웃은 연인·배우자가 아니면 "이웃" 묶음에, 나머지는 단계별 묶음에
    relGroups() {
      const inGroup = (g, r) => (g.kin ? !!r.kin : r.kin ? false : g.neighbor ? r.fixed && !['spouse', 'lover'].includes(r.stage) : g.stages.includes(r.stage) && (!r.fixed || g.key === 'close'))
      return GROUPS.map((g) => ({ ...g, items: this.snap.relations.filter((r) => inGroup(g, r)) })).filter((g) => g.items.length)
    },
    sheetRel() { return this.sheetId == null ? null : this.snap.relations.find((r) => r.id === this.sheetId) ?? null },
    sheetActions() {
      if (this.sheetId == null) return []
      if (this.sheetId === this.snap.player.id) return this.snap.selfActions
      return this.sheetRel?.actions ?? []
    },
    activeCount() { return this.snap.relations.filter((r) => r.stage !== 'deceased').length },
    sheetPerson() {
      if (this.sheetId == null || !this.snap) return null
      const find = (n) => (n.id === this.sheetId ? n : n.children.map(find).find(Boolean))
      return find(this.snap.tree) ?? this.snap.relations.map((r) => r.person).find((p) => p.id === this.sheetId) ?? null
    },
    sheetLog() { return this.sheetId == null || !this.game ? [] : this.game.personLog(this.sheetId) },
  },
  beforeUnmount() { this.stop(); clearTimeout(this.feedbackTimer) },
  methods: {
    downloadState,
    make(opts) { return markRaw(createGame({ events, milestones, npcs, actions, economy, ties, interactive: true, ...opts })) },
    attach(game, slot) { this.game = game; this.slot = slot; this.message = ''; this.phase = 'play'; this.refresh() },
    startNew({ slot, name, gender }) { this.attach(this.make({ seed: Math.floor(Math.random() * 1e9), playerName: name, playerGender: gender, mode: 'slow' }), slot); this.persist() },
    loadSave(n) {
      const s = loadSlot(n)
      if (!s) return
      try {
        const g = this.make({ seed: s.seed })
        g.importState(s)
        this.attach(g, n)
      } catch (e) { this.message = `${n}번 칸을 불러오지 못했어요: ${e.message}` }
    },
    exportSlot(n) { const s = loadSlot(n); if (s) downloadState(s) },
    removeSlot(n) { deleteSlot(n); this.slots = listSlots() },
    async importSlot({ slot, file }) {
      try {
        const state = await readStateFile(file)
        this.make({ seed: state.seed }).importState(state)   // 불러올 수 있는지 먼저 확인
        if (!saveSlot(slot, state)) throw new Error('브라우저 저장 공간이 부족해요')
        this.message = `${slot}번 칸에 불러왔어요.`
      } catch (e) { this.message = `불러오지 못했어요: ${e.message}` }
      this.slots = listSlots()
    },
    toStart() { this.stop(); this.persist(); this.game = null; this.sheetId = null; this.slots = listSlots(); this.phase = 'start' },
    restart() { this.stop(); deleteSlot(this.slot); this.game = null; this.slots = listSlots(); this.phase = 'start' },
    refresh() {
      this.snap = this.game.snapshot()
      this.feed = this.game.logs.filter((e) => e.text).slice(-400).reverse()
    },
    persist() {
      if (!this.game) return
      if (!saveSlot(this.slot, this.game.exportState())) this.message = '브라우저 저장 공간이 부족해서 자동 저장을 못 했어요. 파일로 내보내 두세요.'
    },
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
    choose(id) {
      const r = this.game.choose(id)
      this.showFeedback(r?.feedback)
      this.refresh(); this.persist()
    },
    // 고른 직후 몇 초 동안 결과를 보여 준다 (일기에도 같은 표시가 남는다)
    showFeedback(list) {
      clearTimeout(this.feedbackTimer)
      this.lastFeedback = list?.length ? list : null
      if (this.lastFeedback) this.feedbackTimer = setTimeout(() => { this.lastFeedback = null }, 6000)
    },
    fromText(f) {
      const t = (f.text ?? '').trim()
      const short = t.length > 28 ? t.slice(0, 27) + '…' : t
      return short ? `${f.when}에 고른 일: "${short}"` : `${f.when}의 일이 이어졌다`
    },
    setMode(m) { this.game.setMode(m); this.refresh(); if (this.playing) { this.stop(); this.togglePlay() } },
    focus(id) { this.game.setFocus(id); this.refresh() },
    open(id) { this.sheetId = id; this.actResult = null },
    closeSheet() { this.sheetId = null; this.actResult = null },
    openPane(p) { this.pane = p; this.actResult = null },
    closePane() { this.pane = null; this.actResult = null },
    doAct(id, targetId, arg) {
      try {
        const r = this.game.act(id, targetId ?? this.snap.player.id, arg)
        this.actResult = r.text ? { success: r.success, text: r.text } : null
      } catch (e) { this.actResult = { success: false, text: e.message } }
      this.refresh()
      this.persist()
    },
    dropWish(id) {
      try { this.game.dropWish(id) } catch (e) { this.message = e.message }
      this.refresh()
      this.persist()
    },
    pickChild(id) { this.game.setParentFocus(id); this.refresh() },
  },
}
</script>
