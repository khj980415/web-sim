<template>
  <li class="rel" :class="['rel--' + rel.stage]">
    <button class="rel__who" type="button" @click="$emit('open', rel.id)">
      <PersonAvatar :avatar="rel.person.avatar" :size="52" bg="var(--paper-2)" />
      <span class="rel__text">
        <strong>{{ rel.name }}<span v-if="rel.isNew && rel.stage !== 'deceased'" class="tag">새로 만남</span></strong>
        <span>{{ rel.stageKo }} · {{ rel.mood }}</span>
      </span>
    </button>
    <div class="meter" role="img" :aria-label="`유대 ${rel.bond}`"><i :style="{ width: rel.bond + '%' }"></i></div>
    <p v-if="rel.stage === 'estranged'" class="rel__note">서운한 마음이 아직 남아 있어요.</p>
    <button v-if="canFocus" class="chip" type="button" :aria-pressed="rel.focus" :class="{ 'is-on': rel.focus }" @click="$emit('focus', rel.id)">{{ rel.focus ? '함께 보내는 중' : '함께 보내기' }}</button>
  </li>
</template>

<script>
import PersonAvatar from './PersonAvatar.vue'
export default {
  name: 'RelationItem',
  components: { PersonAvatar },
  props: { rel: { type: Object, required: true } },
  emits: ['open', 'focus'],
  computed: { canFocus() { return this.rel.stage !== 'estranged' && this.rel.stage !== 'deceased' } },
}
</script>
