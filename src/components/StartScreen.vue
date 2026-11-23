<template>
  <main class="start">
    <section class="start__card">
      <h1 class="start__title">오래오래</h1>
      <p class="start__lead">끝이 없는 삶과 관계의 이야기. 사람을 만나고, 가족이 되고, 때로는 멀어지고, 다시 만나는 시간을 천천히 흘려 보냅니다.</p>
      <form class="start__form" @submit.prevent="$emit('start', { name: name.trim() || '주인공', gender })">
        <label class="field">
          <span class="field__label">이름</span>
          <input v-model="name" class="field__input" type="text" maxlength="8" placeholder="주인공" autocomplete="off">
        </label>
        <fieldset class="field">
          <legend class="field__label">성별</legend>
          <div class="seg">
            <label class="seg__opt"><input v-model="gender" type="radio" value="F"><span>여성</span></label>
            <label class="seg__opt"><input v-model="gender" type="radio" value="M"><span>남성</span></label>
          </div>
        </fieldset>
        <div class="start__actions">
          <button class="btn btn--primary" type="submit">이야기 시작하기</button>
          <button v-if="hasSave" class="btn" type="button" @click="$emit('continue')">이어서 하기</button>
        </div>
      </form>
    </section>
  </main>
</template>

<script>
export default {
  name: 'StartScreen',
  props: { hasSave: Boolean },
  emits: ['start', 'continue'],
  data() { return { name: '', gender: 'F' } },
}
</script>
