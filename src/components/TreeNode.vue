<template>
  <li class="tree__item">
    <button class="tree__person" type="button" :class="{ 'is-gone': node.status === 'deceased' || node.status === 'departed' }" @click="$emit('open', node.id)">
      <PersonAvatar :avatar="node.avatar" :size="32" bg="var(--surface-2)" />
      <span class="tree__text">
        <strong>{{ node.name }}</strong>
        <span>{{ node.age }}세, {{ node.statusKo }}<template v-if="node.immortal">, 영생</template><template v-if="node.heir">, 앞 세대 주인공</template></span>
      </span>
    </button>
    <ul v-if="node.children.length" class="tree__list">
      <TreeNode v-for="c in node.children" :key="c.id" :node="c" @open="$emit('open', $event)" />
    </ul>
  </li>
</template>

<script>
import PersonAvatar from './PersonAvatar.vue'
export default { name: 'TreeNode', components: { PersonAvatar }, props: { node: { type: Object, required: true } }, emits: ['open'] }
</script>
