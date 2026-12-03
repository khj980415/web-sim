<template>
  <main class="start">
    <section class="start__card">
      <h1 class="start__title">오래오래</h1>
      <p class="start__lead">끝이 없는 삶과 관계의 이야기. 사람을 만나고, 가족이 되고, 때로는 멀어지고, 다시 만나는 시간을 천천히 흘려 보냅니다.</p>

      <form v-if="newSlot" class="start__form" @submit.prevent="$emit('start', { slot: newSlot, name: name.trim() || '주인공', gender })">
        <p class="start__h">{{ newSlot }}번 칸에 새 이야기</p>
        <label class="field">
          <span class="field__label">이름</span>
          <input ref="name" v-model="name" class="field__input" type="text" maxlength="8" placeholder="주인공" autocomplete="off">
        </label>
        <fieldset class="field">
          <legend class="field__label">성별</legend>
          <div class="seg">
            <label class="seg__opt"><input v-model="gender" type="radio" value="F"><span>여성</span></label>
            <label class="seg__opt"><input v-model="gender" type="radio" value="M"><span>남성</span></label>
          </div>
        </fieldset>
        <div class="start__actions">
          <button class="btn btn--accent" type="submit">이야기 시작하기</button>
          <button class="btn btn--quiet" type="button" @click="newSlot = null">돌아가기</button>
        </div>
      </form>

      <template v-else>
        <h2 class="start__h">저장 칸</h2>
        <ul class="slots">
          <li v-for="s in slots" :key="s.n" class="slot" :class="{ 'is-empty': !s.summary }">
            <div class="slot__info">
              <p class="slot__name">{{ s.summary ? s.summary.name : '비어 있음' }}</p>
              <p class="slot__meta">{{ s.n }}번 칸<template v-if="s.summary">, {{ s.summary.year }}년째 {{ s.summary.month }}월<template v-if="s.summary.ended">, 끝난 이야기</template></template></p>
            </div>
            <div class="slot__actions">
              <template v-if="s.summary">
                <button class="btn btn--accent" type="button" @click="$emit('continue', s.n)">이어서 하기</button>
                <button class="btn btn--quiet" type="button" @click="$emit('export', s.n)">파일로 내보내기</button>
                <button class="btn btn--quiet" type="button" @click="remove(s)">지우기</button>
              </template>
              <button v-else class="btn" type="button" @click="openNew(s.n)">새 이야기</button>
              <label class="btn btn--quiet file">파일에서 불러오기<input type="file" accept="application/json,.json" @change="pick(s, $event)"></label>
            </div>
          </li>
        </ul>
        <p v-if="message" class="start__msg" role="status">{{ message }}</p>
      </template>
    </section>
  </main>
</template>

<script>
export default {
  name: 'StartScreen',
  props: { slots: { type: Array, required: true }, message: { type: String, default: '' } },
  emits: ['start', 'continue', 'export', 'delete', 'import'],
  data() { return { name: '', gender: 'F', newSlot: null } },
  methods: {
    openNew(n) { this.newSlot = n; this.$nextTick(() => this.$refs.name?.focus()) },
    remove(s) { if (confirm(`${s.n}번 칸의 "${s.summary.name}" 이야기를 지울까요? 되돌릴 수 없어요.`)) this.$emit('delete', s.n) },
    pick(s, e) {
      const file = e.target.files?.[0]
      e.target.value = ''
      if (!file) return
      if (s.summary && !confirm(`${s.n}번 칸의 "${s.summary.name}" 이야기를 파일 내용으로 덮어쓸까요?`)) return
      this.$emit('import', { slot: s.n, file })
    },
  },
}
</script>
