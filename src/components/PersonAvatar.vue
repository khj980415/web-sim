<template>
  <svg class="avatar" :viewBox="'0 0 100 100'" :width="size" :height="size" role="img" :aria-label="label">
    <rect width="100" height="100" :fill="bg" />
    <g :transform="life === 'baby' ? 'translate(15 22) scale(.7)' : life === 'child' ? 'translate(7 11) scale(.85)' : ''">
      <path d="M14 100 C14 76 32 70 50 70 C68 70 86 76 86 100 Z" :fill="cloth" />
      <rect x="42" y="58" width="16" height="16" rx="6" :fill="skinShade" />
      <path v-if="long" d="M24 46 C20 74 26 82 34 84 L40 60 Z M76 46 C80 74 74 82 66 84 L60 60 Z" :fill="avatar.hair" />
      <ellipse cx="50" cy="44" rx="22" ry="25" :fill="avatar.skin" />
      <path :d="fringe" :fill="avatar.hair" />
      <circle cx="41" cy="46" r="3" :fill="avatar.eye" />
      <circle cx="59" cy="46" r="3" :fill="avatar.eye" />
      <path d="M44 58 Q50 62 56 58" fill="none" :stroke="skinShade" stroke-width="2.4" stroke-linecap="round" />
    </g>
  </svg>
</template>

<script>
export default {
  name: 'PersonAvatar',
  props: { avatar: { type: Object, required: true }, size: { type: Number, default: 64 }, label: { type: String, default: '' }, bg: { type: String, default: 'transparent' } },
  computed: {
    life() { return this.avatar.life },
    long() { return this.avatar.gender === 'F' && this.life !== 'baby' },
    cloth() { return this.avatar.gender === 'F' ? '#B98A8A' : '#7E9276' },
    skinShade() { return 'rgba(90, 55, 40, .35)' },
    fringe() {
      return this.avatar.gender === 'F'
        ? 'M27 44 C25 22 40 16 50 16 C62 16 76 24 73 44 C66 36 56 31 46 30 C38 31 31 36 27 44 Z'
        : 'M28 42 C26 22 38 17 50 17 C63 17 74 23 72 42 C68 34 62 30 54 28 C46 32 36 30 28 42 Z'
    },
  },
}
</script>
