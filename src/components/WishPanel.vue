<template>
  <section class="block" aria-labelledby="h-wish">
    <h2 id="h-wish" class="block__title">마음속 소원 <span class="count">{{ view.active.length }}/{{ view.max }}</span></h2>
    <p v-if="!view.active.length" class="note">지금은 품은 소원이 없어요. 살다 보면 문득 떠오를 거예요.</p>
    <ul class="wishes">
      <li v-for="w in view.active" :key="w.id" class="wish">
        <p class="wish__label">{{ w.label }}</p>
        <p class="wish__desc">{{ w.desc }}</p>
        <div v-if="w.progress" class="wish__bar" role="progressbar" :aria-valuenow="w.progress.now" aria-valuemin="0" :aria-valuemax="w.progress.target" :aria-label="w.label + ' 진행'">
          <i :style="{ width: (w.progress.now / w.progress.target) * 100 + '%' }"></i>
        </div>
        <p class="wish__meta">
          <template v-if="w.progress">{{ w.progress.now }}/{{ w.progress.target }} · </template>
          <template v-if="w.reward">이루면 {{ w.reward }} · </template>
          {{ w.yearsLeft > 0 ? `${w.yearsLeft}년쯤 품을 수 있어요` : '곧 흐려질 것 같아요' }}
        </p>
        <button class="link wish__drop" type="button" :disabled="busy" @click="$emit('drop', w.id)">내려놓기</button>
      </li>
    </ul>
    <details v-if="view.done.length" class="wish__done">
      <summary class="note">이룬 소원 {{ view.done.length }}개</summary>
      <ol class="wish__done-list">
        <li v-for="d in view.done" :key="d.id + d.day"><span>{{ d.label }}</span><span class="count">{{ d.age }}세</span></li>
      </ol>
    </details>
  </section>
</template>

<script>
export default {
  name: 'WishPanel',
  props: { view: { type: Object, required: true }, busy: Boolean },
  emits: ['drop'],
}
</script>
