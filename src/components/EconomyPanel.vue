<template>
  <section class="block" aria-labelledby="h-money">
    <h2 id="h-money" class="block__title">일과 돈</h2>
    <div class="wallet">
      <p class="wallet__money" :class="{ 'is-debt': view.money < 0 }">{{ fmt(view.money) }}</p>
      <p class="note">한 달에 {{ view.net >= 0 ? '+' : '' }}{{ fmt(view.net) }} <span class="count">(수입 {{ fmt(view.income) }}, 생활비 {{ fmt(view.cost) }})</span></p>
    </div>
    <p v-if="view.job" class="note">
      <strong>{{ view.job.place }}</strong> {{ view.job.title }}, 한 달 {{ fmt(view.job.pay) }}
      <template v-if="view.job.next"><br>다음 직급: {{ view.job.next }} (평판 {{ view.job.perf }})</template>
    </p>
    <p v-else class="note note--warn">지금은 일이 없어요. 일자리를 찾아보세요.</p>
    <div class="acts">
      <button v-if="view.job" class="act" type="button" :disabled="busy || !!view.workReason" :title="view.workReason || ''" @click="$emit('act', 'work')">
        <span>열심히 일하기</span><span class="act__sub">{{ view.workReason || `평판과 수당 +` }}</span>
      </button>
      <button class="act" type="button" :disabled="busy" @click="$emit('jobs')"><span>{{ view.job ? '다른 일자리' : '일자리 찾기' }}</span></button>
      <button class="act" type="button" :disabled="busy" @click="$emit('shop')"><span>상점</span><span v-if="giftCount" class="act__sub">선물 {{ giftCount }}개 있음</span></button>
    </div>
  </section>
</template>

<script>
export default {
  name: 'EconomyPanel',
  props: { view: { type: Object, required: true }, busy: Boolean },
  emits: ['act', 'jobs', 'shop'],
  computed: { giftCount() { return this.view.inventory.reduce((a, it) => a + it.count, 0) } },
  methods: { fmt(n) { return `${n.toLocaleString('ko-KR')}${this.view.unit}` } },
}
</script>
