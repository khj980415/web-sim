<template>
  <svg class="avatar" viewBox="0 0 100 100" :width="size" :height="size" role="img" :aria-label="label || null" :aria-hidden="label ? null : 'true'">
    <rect width="100" height="100" :fill="bg" />
    <g :transform="frame">
      <!-- 몸 -->
      <g :transform="bodyT">
        <path d="M17 100 C17 81 31 72 50 72 C69 72 83 81 83 100 Z" :fill="cloth" />
        <path d="M43.5 58 L56.5 58 L56.5 73 C53.5 77 46.5 77 43.5 73 Z" :fill="skinShade" />
        <template v-if="isBaby">
          <path d="M40 73 C44 79 56 79 60 73 L62 75 C57 82 43 82 38 75 Z" :fill="clothLight" />
        </template>
        <template v-else-if="avatar.collar === 0">
          <path d="M40 72.5 C44 78.5 56 78.5 60 72.5 L62.5 74.5 C57 82 43 82 37.5 74.5 Z" :fill="clothLight" />
        </template>
        <template v-else-if="avatar.collar === 1">
          <path d="M41.5 71.5 L50 80 L44 86 L36.5 75 Z" :fill="clothLight" />
          <path d="M58.5 71.5 L50 80 L56 86 L63.5 75 Z" :fill="clothLight" />
        </template>
        <template v-else-if="avatar.collar === 2">
          <path d="M42 72 L50 84 L58 72 Z" :fill="clothLight" />
          <path d="M44.5 72 L50 80 L55.5 72 Z" :fill="skinShade" />
        </template>
        <template v-else>
          <path d="M48 77 L52 77 L52 100 L48 100 Z" :fill="clothDark" />
          <path d="M40 72.5 C44 78.5 56 78.5 60 72.5 L62.5 74.5 C57 82 43 82 37.5 74.5 Z" :fill="clothLight" />
        </template>
      </g>

      <!-- 머리 -->
      <g :transform="headT">
        <path v-if="back" :d="back" :fill="hair" />
        <circle v-if="hairKey === 'F2'" cx="50" cy="12" r="9" :fill="hair" />
        <ellipse cx="30.5" cy="44" rx="3.6" ry="5" :fill="skin" />
        <ellipse cx="69.5" cy="44" rx="3.6" ry="5" :fill="skin" />
        <ellipse cx="30.8" cy="44.5" rx="1.6" ry="2.6" :fill="skinShade" />
        <ellipse cx="69.2" cy="44.5" rx="1.6" ry="2.6" :fill="skinShade" />
        <path :d="face" :fill="skin" />

        <!-- 볼, 코, 입 -->
        <ellipse cx="38" cy="51.5" rx="3.8" ry="2.3" :fill="blush" />
        <ellipse cx="62" cy="51.5" rx="3.8" ry="2.3" :fill="blush" />
        <ellipse cx="50" cy="50" rx="1.7" ry="1.2" :fill="skinShade" />
        <path d="M45.5 55 C47 58.6 53 58.6 54.5 55 C52 56.2 48 56.2 45.5 55 Z" :fill="mouth" />

        <!-- 눈 -->
        <template v-if="isElder">
          <path d="M37.5 44.5 C39.2 40.6 44.8 40.6 46.5 44.5 C44.8 43 39.2 43 37.5 44.5 Z" :fill="eyeDark" />
          <path d="M53.5 44.5 C55.2 40.6 60.8 40.6 62.5 44.5 C60.8 43 55.2 43 53.5 44.5 Z" :fill="eyeDark" />
        </template>
        <template v-else>
          <ellipse cx="42" cy="43.6" :rx="isBaby ? 4.5 : 3.9" :ry="isBaby ? 4.8 : 4.5" fill="#FBF6EE" />
          <ellipse cx="58" cy="43.6" :rx="isBaby ? 4.5 : 3.9" :ry="isBaby ? 4.8 : 4.5" fill="#FBF6EE" />
          <ellipse cx="42" cy="43.5" :rx="isBaby ? 3.8 : 3.2" :ry="isBaby ? 4.2 : 3.9" :fill="eyeDark" />
          <ellipse cx="58" cy="43.5" :rx="isBaby ? 3.8 : 3.2" :ry="isBaby ? 4.2 : 3.9" :fill="eyeDark" />
          <ellipse cx="42" cy="44.6" rx="2" ry="2.2" :fill="avatar.eye" />
          <ellipse cx="58" cy="44.6" rx="2" ry="2.2" :fill="avatar.eye" />
          <circle cx="43.3" cy="42" r="1.25" fill="#fff" />
          <circle cx="59.3" cy="42" r="1.25" fill="#fff" />
        </template>

        <!-- 눈썹 -->
        <template v-if="!isBaby">
          <path d="M37 37.6 C39 35.4 43.4 35 46.4 36.3 C43.4 36.5 40.2 37.2 37.8 38.6 Z" :fill="brow" />
          <path d="M63 37.6 C61 35.4 56.6 35 53.6 36.3 C56.6 36.5 59.8 37.2 62.2 38.6 Z" :fill="brow" />
        </template>

        <!-- 앞머리와 머리 결의 밝은 면 -->
        <path :d="front" :fill="hair" />
        <path v-if="!isBaby" :d="sheen" :fill="hairLight" />
      </g>
    </g>
  </svg>
</template>

<script>
// 선, 그림자, 그라데이션 없이 면의 밝기 차이로만 그린 아바타.
// avatar: { hair, eye, skin, gender, life(baby|child|adult|elder), grey, hairStyle(0~3), cloth(0~7), collar(0~3) }
const CLOTH = ['#B98A8A', '#7E9276', '#8A9BB0', '#C9A15E', '#9C7FA0', '#6F8F8B', '#C48A6A', '#7D7A9C']
const FACE = 'M31 40 C31 25 40 18 50 18 C60 18 69 25 69 40 C69 55 61 65.5 50 65.5 C39 65.5 31 55 31 40 Z'
const BABY_FACE = 'M29 41 C29 25 39 18 50 18 C61 18 71 25 71 41 C71 56 62 65 50 65 C38 65 29 56 29 41 Z'

// 뒷머리(얼굴 뒤)와 앞머리(얼굴 위). 여성 F0~F3, 남성 M0~M3
const HAIR = {
  F0: { // 긴 생머리, 가운데 가르마
    back: 'M27 38 C27 20 38 13 50 13 C62 13 73 20 73 38 L75 77 C75 81 70 83 66 81 L62 60 L38 60 L34 81 C30 83 25 81 25 77 Z',
    front: 'M31 41 C30 26 38 17 50 17 C62 17 70 26 69 41 C66 32 60 26 52 24 L50 28 L48 24 C40 26 34 32 31 41 Z',
    sheen: 'M38 22 C42 19.5 46 19 49 19.5 L48 22 C44.5 22 41.5 22.8 38.8 24.2 Z',
  },
  F1: { // 단발, 일자 앞머리
    back: 'M27 38 C27 20 38 13 50 13 C62 13 73 20 73 38 L74 59 C74 63 70 65 66 63 L34 63 C30 65 26 63 26 59 Z',
    front: 'M30 35 C30 22 39 16 50 16 C61 16 70 22 70 35 C64 30.5 36 30.5 30 35 Z',
    sheen: 'M37 21 C42 18.6 50 18.2 55 19.2 C50 20.2 43 21 37.8 23 Z',
  },
  F2: { // 올림머리, 옆으로 넘긴 앞머리
    back: 'M28 38 C28 20 38 14 50 14 C62 14 72 20 72 38 Z',
    front: 'M31 39 C30 24 39 16 50 16 C62 16 70 24 69 37 C62 28.5 52 24.5 40 28.5 C36 30.5 33 34 31 39 Z',
    sheen: 'M44 19 C50 17.6 56 18.4 60 20.4 C55.5 20 50 20.2 45 21.4 Z',
  },
  F3: { // 웨이브 긴머리
    back: 'M26 36 C26 18 38 12 50 12 C62 12 74 18 74 36 C76 50 72 56 77 66 C79 74 72 80 66 76 L62 58 L38 58 L34 76 C28 80 21 74 23 66 C28 56 24 50 26 36 Z',
    front: 'M31 41 C29 24 39 15 51 15 C63 15 71 24 69 41 C67 31 62 25.5 56 24.5 C54 30 46 32 40 30 C36 32 33 35.5 31 41 Z',
    sheen: 'M40 20.5 C45 17.8 52 17.6 57 19.2 C52 19.6 46 20.6 41 22.6 Z',
  },
  M0: { // 짧은 머리
    back: 'M29 38 C29 21 39 15 50 15 C61 15 71 21 71 38 Z',
    front: 'M30 37 C29 22 39 15 50 15 C61 15 71 22 70 37 C68 30.5 64 27.5 58 26.5 C50 28.5 40 27.5 34 29.5 C32 31.5 31 34 30 37 Z',
    sheen: 'M40 18.8 C45 17 52 17 57 18.4 C52 19 46 19.8 41 21.4 Z',
  },
  M1: { // 옆 가르마
    back: 'M29 38 C29 21 39 14 50 14 C61 14 71 21 71 38 Z',
    front: 'M30 39 C29 22 39 14 51 14 C63 14 71 22 70 39 C69 31.5 66 27.5 62 25.5 C52 26.5 42 24.5 36 27.5 C33 30.5 31 34.5 30 39 Z',
    sheen: 'M50 17 C55 16 61 17 65 19.6 C60.5 19 55.5 18.8 51 19.6 Z',
  },
  M2: { // 곱슬 머리
    back: 'M28 38 C27 21 38 13 50 13 C62 13 73 21 72 38 Z',
    front: 'M28.5 39 C25 31 28 22.5 34 19.5 C36 13.5 44 11 50 13 C56 10 64 13 66.5 19.5 C72.5 22.5 75.5 31 71.5 39 C70 32 66 28.5 60 28.5 C55 30.5 45 30.5 40 28.5 C34 28.5 30 32 28.5 39 Z',
    sheen: 'M38 18.5 C41 15.5 46 14.6 49 15.6 C46 16.6 42 18 39 20.6 Z',
  },
  M3: { // 목덜미까지 오는 머리
    back: 'M28 38 C28 20 38 14 50 14 C62 14 72 20 72 38 L72 55 C70 59 66 59 64 55 L36 55 C34 59 30 59 28 55 Z',
    front: 'M30 41 C28 24 38 14 50 14 C62 14 72 24 70 41 C68 32.5 64 27.5 57 25.5 C50 30.5 42 31.5 36 29.5 C33 32.5 31 35.5 30 41 Z',
    sheen: 'M41 18.6 C46 16.8 53 16.8 58 18.4 C53 19 47 19.8 42 21.6 Z',
  },
  BABY: {
    back: null,
    front: 'M45 19.5 C45 13 52 11 55.5 14.5 C52 14.2 50 16.4 50.5 20 C48.5 18.6 46.5 18.6 45 19.5 Z',
    sheen: '',
  },
}

const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const toHex = (rgb) => '#' + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
const mix = (a, b, t) => { const x = hexToRgb(a); const y = hexToRgb(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)) }

export default {
  name: 'PersonAvatar',
  props: { avatar: { type: Object, required: true }, size: { type: Number, default: 64 }, label: { type: String, default: '' }, bg: { type: String, default: 'transparent' } },
  computed: {
    life() { return this.avatar.life },
    isBaby() { return this.life === 'baby' },
    isElder() { return this.life === 'elder' },
    // 아기와 아이는 몸에 비해 머리가 크다
    frame() { return this.isBaby ? 'translate(13 16) scale(.74)' : this.life === 'child' ? 'translate(6 9) scale(.88)' : '' },
    bodyT() { return this.isBaby ? 'translate(50 100) scale(.82) translate(-50 -100)' : '' },
    headT() { return this.isBaby ? 'translate(50 44) scale(1.14) translate(-50 -44)' : this.life === 'child' ? 'translate(50 44) scale(1.06) translate(-50 -44)' : '' },
    hairKey() {
      if (this.isBaby) return 'BABY'
      return (this.avatar.gender === 'F' ? 'F' : 'M') + ((this.avatar.hairStyle ?? 0) % 4)
    },
    back() { return HAIR[this.hairKey].back },
    front() { return HAIR[this.hairKey].front },
    sheen() { return HAIR[this.hairKey].sheen },
    face() { return this.isBaby ? BABY_FACE : FACE },
    skin() { return this.avatar.skin },
    skinShade() { return mix(this.avatar.skin, '#5A3426', 0.22) },
    blush() { return mix(this.avatar.skin, '#E07A7A', 0.38) },
    mouth() { return mix(this.avatar.skin, '#9E3F3F', 0.62) },
    hair() { return this.avatar.hair },
    hairLight() { return mix(this.avatar.hair, '#FFFFFF', 0.2) },
    brow() { return this.avatar.grey ? mix(this.avatar.hair, '#6E6862', 0.45) : mix(this.avatar.hair, '#000000', 0.18) },
    eyeDark() { return mix(this.avatar.eye, '#1E1712', 0.7) },
    cloth() { return this.isBaby ? '#E6D6B8' : CLOTH[(this.avatar.cloth ?? (this.avatar.gender === 'F' ? 0 : 1)) % CLOTH.length] },
    clothLight() { return mix(this.cloth, '#FFFFFF', 0.35) },
    clothDark() { return mix(this.cloth, '#000000', 0.18) },
  },
}
</script>
