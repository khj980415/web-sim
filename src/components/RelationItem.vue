<template>
  <li class="person" :class="['is-' + rel.stage, { 'is-focus': rel.focus }]">
    <button class="person__who" type="button" @click="$emit('open', rel.id)">
      <PersonAvatar :avatar="rel.person.avatar" :size="40" bg="var(--surface-2)" />
      <span class="person__text">
        <span class="person__name">{{ rel.name }}<span v-if="rel.isNew && rel.stage !== 'deceased'" class="tag">새로 만남</span></span>
        <span class="person__meta">{{ meta }}</span>
      </span>
    </button>
    <span v-if="showBond" class="bond" role="img" :aria-label="`유대 ${rel.bond}`"><i :style="{ width: rel.bond + '%' }"></i></span>
    <button v-if="canFocus" class="focus" type="button" :aria-pressed="rel.focus" :aria-label="`${rel.name}와 함께 보내기`" @click="$emit('focus', rel.id)">함께</button>
  </li>
</template>

<script>
import PersonAvatar from './PersonAvatar.vue'
export default {
  name: 'RelationItem',
  components: { PersonAvatar },
  props: { rel: { type: Object, required: true } },
  emits: ['open', 'focus'],
  computed: {
    canFocus() { return this.rel.stage !== 'estranged' && this.rel.stage !== 'deceased' },
    showBond() { return this.rel.stage !== 'deceased' },
    meta() {
      const taken = this.rel.person.taken ? `, ${this.rel.person.taken.label}` : ''
      return this.baseMeta + taken
    },
    baseMeta() {
      if (this.rel.stage === 'estranged') return `${this.rel.person.age}세, 서운한 마음이 남아 있음`
      if (this.rel.stage === 'deceased') return `${this.rel.person.age}세에 떠남`
      return this.rel.fixed && !['lover', 'spouse'].includes(this.rel.stage)
        ? `${this.rel.stageKo}, ${this.rel.person.age}세, ${this.rel.mood}`   // 이웃 묶음에서는 단계도 보여 준다
        : `${this.rel.person.age}세, ${this.rel.mood}`
    },
  },
}
</script>
