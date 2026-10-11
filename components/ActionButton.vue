<script setup lang="ts">
withDefaults(
  defineProps<{
    variant?: "primary" | "secondary";
    size?: "default" | "compact";
  }>(),
  { variant: "secondary", size: "default" },
);

const variants = {
  primary: "bg-[#ff4655] font-[650] text-white enabled:hover:bg-[#ff5b68]",
  secondary:
    "bg-[#273244] font-semibold text-[#e5eaf0] enabled:hover:bg-[#344258]",
};
const sizes = {
  default: "rounded-md px-3.5 py-[9px]",
  compact: "rounded-[7px] px-2.5 py-[7px]",
};
</script>

<template>
  <button
    :class="[
      'cursor-pointer whitespace-nowrap border-0 disabled:cursor-not-allowed disabled:opacity-45',
      variants[variant],
      sizes[size],
    ]"
  >
    <slot />
  </button>
</template>
