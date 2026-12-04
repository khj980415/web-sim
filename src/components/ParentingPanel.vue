<template>
  <section class="block" aria-labelledby="h-parent">
    <h2 id="h-parent" class="block__title">양육</h2>
    <div v-if="view.kids.length > 1" class="kids" role="radiogroup" aria-label="양육할 아이">
      <button v-for="k in view.kids" :key="k.id" class="kid" type="button" role="radio" :aria-checked="k.id === view.child.id" @click="$emit('pick', k.id)">{{ k.name }} {{ k.age }}세</button>
    </div>
    <div class="parent">
      <PersonAvatar :avatar="view.child.avatar" :size="52" bg="var(--surface-2)" />
      <div>
        <button class="parent__name link" type="button" @click="$emit('open', view.child.id)">{{ view.child.name }}</button>
        <p class="note">{{ view.child.age }}세, {{ view.child.stageLabel }}<template v-if="view.care">, 함께한 시간 {{ view.care }}번</template></p>
      </div>
    </div>
    <ul class="mini-traits" aria-label="성격">
      <li v-for="t in view.child.traits" :key="t.axis"><span>{{ t.axis }}</span><span class="mini-bar" aria-hidden="true"><i :class="t.value < 0 ? 'neg' : 'pos'" :style="{ width: Math.abs(t.value) * 5 + '%' }"></i></span><span class="mini-val">{{ t.value > 0 ? '+' : '' }}{{ t.value }}</span></li>
    </ul>
    <div class="acts">
      <button v-for="a in view.actions" :key="a.id" class="act" type="button" :disabled="!a.ok || busy" :title="a.reason || ''" @click="$emit('act', a.id, view.child.id)">{{ a.label }}</button>
    </div>
  </section>
</template>

<script>
import PersonAvatar from './PersonAvatar.vue'
export default {
  name: 'ParentingPanel',
  components: { PersonAvatar },
  props: { view: { type: Object, required: true }, busy: Boolean },
  emits: ['act', 'pick', 'open'],
}
</script>
