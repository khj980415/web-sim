<template>
  <div class="sheet" @click.self="$emit('close')" @keydown.esc="$emit('close')">
    <section ref="panel" class="sheet__panel" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabindex="-1">
      <button class="sheet__close btn" type="button" @click="$emit('close')">닫기</button>
      <header class="sheet__head">
        <PersonAvatar :avatar="person.avatar" :size="88" bg="var(--surface-2)" />
        <div>
          <h2 id="sheet-title" class="sheet__name">{{ person.name }}</h2>
          <p class="sheet__meta">{{ person.age }}세, {{ person.gen }}세대, {{ rel ? rel.stageKo : person.statusKo }}<template v-if="person.fixed">, 이웃</template><template v-if="person.adopted">, 입양</template><template v-if="person.immortal">, 영생</template><template v-if="person.stageLabel">, {{ person.stageLabel }}</template></p>
          <p class="sheet__meta">{{ person.look }}</p>
        </div>
      </header>
      <p v-if="person.tagline" class="sheet__tagline">{{ person.tagline }}</p>
      <p v-if="person.bio" class="sheet__bio">{{ person.bio }}</p>
      <blockquote v-if="person.speech" class="sheet__speech">“{{ person.speech }}”</blockquote>
      <dl v-if="person.likes && person.likes.length" class="sheet__likes">
        <div><dt>좋아하는 것</dt><dd>{{ person.likes.join(', ') }}</dd></div>
        <div v-if="person.dislikes.length"><dt>싫어하는 것</dt><dd>{{ person.dislikes.join(', ') }}</dd></div>
      </dl>
      <div v-if="person.hasSecret" class="sheet__secret" :class="{ 'is-known': person.secret }">
        <span class="sheet__secret-h">비밀</span>
        <p v-if="person.secret">{{ person.secret }}</p>
        <p v-else class="sheet__secret-lock">아직 모른다. 더 가까워지면 알게 될지도.</p>
      </div>
      <template v-if="person.ties && person.ties.length">
        <h3 class="sheet__h">마을 사람들과</h3>
        <ul class="ties">
          <li v-for="t in person.ties" :key="t.id" class="ties__item" :class="'is-' + t.stage"><span>{{ t.name }}</span><span class="ties__stage">{{ t.stageKo }}</span></li>
        </ul>
      </template>
      <p v-if="person.twin" class="note">{{ person.identical ? '일란성 ' : '' }}쌍둥이: {{ person.twin }}</p>
      <p v-if="person.quest" class="note">영생의 길 {{ person.quest.stage }}/{{ person.quest.total }}단계</p>
      <p v-if="person.conv" class="note">전환 의식 {{ person.conv.stage }}/{{ person.conv.total }}단계</p>

      <template v-if="actions.length">
        <h3 class="sheet__h">할 수 있는 일 <span class="count">이번에 {{ ap.left }}번 더</span></h3>
        <div class="acts">
          <button v-for="a in actions" :key="a.id" class="act" type="button" :disabled="!a.ok || busy" @click="$emit('act', a.id, person.id)">
            <span>{{ a.label }}</span>
            <span v-if="a.reason || a.odds" class="act__sub">{{ a.reason || a.odds }}</span>
          </button>
        </div>
        <template v-if="gifts.length">
          <h3 class="sheet__h">선물 주기</h3>
          <div class="acts">
            <button v-for="g in gifts" :key="g.id" class="act" type="button" :disabled="!g.ok || busy" @click="$emit('act', 'give', person.id, g.id)">
              <span>{{ g.label }} <span class="count">{{ g.count }}</span></span>
              <span v-if="g.reason || g.hint" class="act__sub">{{ g.reason || g.hint }}</span>
            </button>
          </div>
        </template>
        <template v-if="intros.length">
          <h3 class="sheet__h">소개해 주기</h3>
          <p v-if="introBlocked" class="note">{{ introBlocked }}</p>
          <div v-else class="acts">
            <button v-for="o in intros" :key="o.id" class="act" type="button" :disabled="!o.ok || busy" @click="$emit('act', 'introduce', person.id, o.id)">
              <span>{{ o.name }}</span>
              <span v-if="o.reason" class="act__sub">{{ o.reason }}</span>
            </button>
          </div>
        </template>
        <p v-if="result" class="sheet__result" :class="result.success ? 'is-good' : 'is-bad'" role="status">{{ result.text }}</p>
      </template>

      <h3 class="sheet__h">성격</h3>
      <ul class="traits">
        <li v-for="t in person.traits" :key="t.axis" class="traits__row">
          <span class="traits__name">{{ t.axis }}</span>
          <span class="traits__bar" aria-hidden="true"><i :class="t.value < 0 ? 'neg' : 'pos'" :style="barStyle(t.value)"></i></span>
          <span class="traits__val">{{ t.value > 0 ? '+' : '' }}{{ t.value }}<template v-if="person.inherited && person.inherited[t.axis]">, {{ person.inherited[t.axis] }}에게서</template></span>
        </li>
      </ul>
      <h3 class="sheet__h">살아온 이야기</h3>
      <ol class="lifelog">
        <li v-for="(l, i) in log" :key="i"><span class="lifelog__when">{{ l.when }}</span><span>{{ l.text }}</span></li>
        <li v-if="!log.length" class="lifelog__empty">아직 기록이 없어요.</li>
      </ol>
    </section>
  </div>
</template>

<script>
import PersonAvatar from './PersonAvatar.vue'
export default {
  name: 'PersonSheet',
  components: { PersonAvatar },
  props: {
    person: { type: Object, required: true }, log: { type: Array, default: () => [] },
    rel: { type: Object, default: null }, actions: { type: Array, default: () => [] }, gifts: { type: Array, default: () => [] }, intros: { type: Array, default: () => [] },
    ap: { type: Object, default: () => ({ left: 0, max: 0 }) }, result: { type: Object, default: null }, busy: Boolean,
  },
  emits: ['close', 'act'],
  mounted() { this.$refs.panel.focus() },
  computed: {
    // 쿨다운이나 남은 시간 때문에 모두 막혔으면 이름을 늘어놓지 않고 이유만 한 줄로
    introBlocked() { return this.intros.length && this.intros.every((o) => !o.ok) ? this.intros[0].reason : null },
  },
  methods: {
    barStyle(v) { return { width: `${Math.abs(v) * 5}%` } },
  },
}
</script>
