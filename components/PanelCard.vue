<script setup lang="ts">
withDefaults(defineProps<{ padding?: "default" | "compact" }>(), {
  padding: "default",
});
</script>

<template>
  <section
    :class="[
      'rounded-xl border border-[#2b3445] bg-[#151e2b]',
      padding === 'compact' ? 'p-2.5' : 'p-5',
    ]"
  >
    <slot />
  </section>
</template>
