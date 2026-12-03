<template>
  <div class="sheet" @click.self="$emit('close')" @keydown.esc="$emit('close')">
    <section ref="panel" class="sheet__panel" role="dialog" aria-modal="true" aria-labelledby="shop-title" tabindex="-1">
      <button class="sheet__close btn" type="button" @click="$emit('close')">닫기</button>
      <h2 id="shop-title" class="sheet__name">상점</h2>
      <p class="sheet__meta">통장 {{ fmt(view.money) }}. 사는 데는 시간이 들지 않아요. 선물은 인물 카드에서 줄 수 있어요.</p>
      <div class="seg shop__tabs" role="tablist">
        <button v-for="c in cats" :key="c.key" class="seg__btn" type="button" role="tab" :aria-selected="cat === c.key" @click="cat = c.key">{{ c.label }}</button>
      </div>
      <p class="note">{{ catNote }}</p>
      <ul class="shop">
        <li v-for="it in items" :key="it.id" class="shop__item">
          <div>
            <p class="shop__name">{{ it.label }}<span v-if="it.have" class="count"> · {{ it.have }}개 있음</span></p>
            <p class="note">{{ it.desc }}<template v-if="it.forChild"> ({{ it.forChild }}에게)</template></p>
          </div>
          <button class="btn" type="button" :disabled="!it.ok" :title="it.reason || ''" @click="$emit('buy', it.id)">{{ it.reason && it.reason !== '돈이 모자라요' ? it.reason : fmt(it.price) }}</button>
        </li>
      </ul>
      <p v-if="result" class="sheet__result" :class="result.success ? 'is-good' : 'is-bad'" role="status">{{ result.text }}</p>
    </section>
  </div>
</template>

<script>
const CATS = [
  { key: 'gift', label: '선물', note: '사람마다 좋아하는 것과 싫어하는 것이 달라요. 잘 아는 사이면 카드에 힌트가 보여요.' },
  { key: 'ring', label: '반지', note: '청혼할 때 가지고 있으면 성공 가능성이 높아져요. 쓰면 사라져요.' },
  { key: 'self', label: '나를 위해', note: '배우고 경험하면 내 성격이 조금 바뀌어요.' },
  { key: 'home', label: '집', note: '집이 아늑해지면 함께 사는 사람의 기분이 조금씩 좋아져요.' },
  { key: 'kid', label: '아이', note: '양육 중인 아이의 성격이 조금 바뀌어요.' },
]
export default {
  name: 'ShopSheet',
  props: { view: { type: Object, required: true }, result: { type: Object, default: null } },
  emits: ['close', 'buy'],
  data() { return { cat: 'gift', cats: CATS } },
  computed: {
    items() { return this.view.shop.filter((it) => it.cat === this.cat) },
    catNote() { return CATS.find((c) => c.key === this.cat).note },
  },
  mounted() { this.$refs.panel.focus() },
  methods: { fmt(n) { return `${n.toLocaleString('ko-KR')}${this.view.unit}` } },
}
</script>
