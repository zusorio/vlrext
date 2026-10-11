<script setup lang="ts">
import AppIcon from "./AppIcon.vue";

defineProps<{
  label: string;
  icon: "settings" | "clipboard-preview" | "clipboard-fill";
}>();
const emit = defineEmits<{ click: [event: MouseEvent] }>();
</script>

<template>
  <button
    type="button"
    :aria-label="label"
    :title="label"
    class="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-[#364258] bg-transparent text-[#9eabbc] hover:border-[#53617a] hover:bg-[#1b2534] hover:text-[#eef2f7] disabled:cursor-not-allowed disabled:opacity-40"
    @click="emit('click', $event)"
  >
    <AppIcon :name="icon" />
  </button>
</template>
