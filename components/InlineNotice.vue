<script setup lang="ts">
withDefaults(
  defineProps<{ tone?: "muted" | "success" | "error" | "warning" }>(),
  {
    tone: "muted",
  },
);

const tones = {
  muted: "text-[#aeb8c6]",
  success: "text-[#8ee6b4]",
  error: "text-[#ffb5bc]",
  warning: "text-[#ffe09a]",
};
</script>

<template>
  <p :class="['my-2 text-[12px]', tones[tone]]"><slot /></p>
</template>
