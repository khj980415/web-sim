<template>
  <div class="sheet" @click.self="$emit('close')" @keydown.esc="$emit('close')">
    <section ref="panel" class="sheet__panel" role="dialog" aria-modal="true" aria-labelledby="job-title" tabindex="-1">
      <button class="sheet__close btn" type="button" @click="$emit('close')">닫기</button>
      <h2 id="job-title" class="sheet__name">일자리</h2>
      <p class="sheet__meta">지원하는 데 시간이 한 번 들어요. 떨어지면 두 달 뒤에 다시 지원할 수 있어요. 가게 주인이 있는 일터에서는 그 사람과 자주 마주쳐요.</p>
      <div v-if="view.job" class="shop__item shop__item--current">
        <div>
          <p class="shop__name">지금: {{ view.job.place }} {{ view.job.title }} ({{ view.job.level }}/{{ view.job.levels }}직급)</p>
          <p class="note">한 달 {{ fmt(view.job.pay) }}<template v-if="view.job.npcName">, 함께 일하는 사람: {{ view.job.npcName }}</template></p>
        </div>
        <button class="btn btn--quiet" type="button" @click="$emit('quit')">그만두기</button>
      </div>
      <ul class="shop">
        <li v-for="j in others" :key="j.id" class="shop__item">
          <div>
            <p class="shop__name">{{ j.place }} <span class="count">{{ j.title }}</span></p>
            <p class="note">{{ j.desc }}</p>
            <p class="note">한 달 {{ fmt(j.pay) }}부터, 최고 {{ fmt(j.top) }}<template v-if="j.npcName"> · {{ j.npcName }}의 가게</template></p>
          </div>
          <button class="btn" type="button" :disabled="!j.ok" :title="j.reason || ''" @click="$emit('apply', j.id)">
            <span>{{ j.ok ? '지원하기' : j.reason }}</span><span v-if="j.ok" class="act__sub">{{ j.odds }}</span>
          </button>
        </li>
      </ul>
      <p v-if="result" class="sheet__result" :class="result.success ? 'is-good' : 'is-bad'" role="status">{{ result.text }}</p>
    </section>
  </div>
</template>

<script>
export default {
  name: 'JobSheet',
  props: { view: { type: Object, required: true }, result: { type: Object, default: null } },
  emits: ['close', 'apply', 'quit'],
  computed: { others() { return this.view.jobs.filter((j) => !j.current) } },
  mounted() { this.$refs.panel.focus() },
  methods: { fmt(n) { return `${n.toLocaleString('ko-KR')}${this.view.unit}` } },
}
</script>
