<template>
  <div class="sheet" @click.self="$emit('close')" @keydown.esc="$emit('close')">
    <section class="sheet__panel" role="dialog" aria-modal="true" :aria-labelledby="'sheet-title'" tabindex="-1" ref="panel">
      <button class="sheet__close btn" type="button" @click="$emit('close')">닫기</button>
      <header class="sheet__head">
        <PersonAvatar :avatar="person.avatar" :size="96" bg="var(--surface-2)" />
        <div>
          <h2 id="sheet-title" class="sheet__name">{{ person.name }}</h2>
          <p class="sheet__meta">{{ person.age }}세, {{ person.gen }}세대, {{ person.statusKo }}<template v-if="person.adopted">, 입양</template><template v-if="person.immortal">, 영생</template><template v-if="person.stageLabel">, {{ person.stageLabel }}</template></p>
          <p class="sheet__meta">{{ person.look }}</p>
        </div>
      </header>
      <h3 class="sheet__h">성격</h3>
      <ul class="traits">
        <li v-for="t in person.traits" :key="t.axis" class="traits__row">
          <span class="traits__name">{{ t.axis }}</span>
          <span class="traits__bar" aria-hidden="true"><i :class="t.value < 0 ? 'neg' : 'pos'" :style="barStyle(t.value)"></i></span>
          <span class="traits__val">{{ t.value > 0 ? '+' : '' }}{{ t.value }}<template v-if="person.inherited && person.inherited[t.axis]"> · {{ person.inherited[t.axis] }}에게서</template></span>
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
  props: { person: { type: Object, required: true }, log: { type: Array, default: () => [] } },
  emits: ['close'],
  mounted() { this.$refs.panel.focus() },
  methods: {
    barStyle(v) { return { width: `${Math.abs(v) * 5}%` } },
  },
}
</script>
