<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from '../../i18n'

const props = defineProps<{ from: string; to: string }>()
const { t } = useI18n()

/** 原值太長時截斷，預覽只需要看得出是哪個值 */
const MAX = 40
const original = computed(() => (props.from.length > MAX ? `${props.from.slice(0, MAX)}…` : props.from))
</script>

<template>
  <p class="mt-1 truncate font-mono text-[11px] text-fg-muted">
    <span class="font-sans">{{ t('replace.preview') }}：</span>
    <del class="rounded-sm bg-danger/10 text-danger">{{ original }}</del>
    →
    <ins class="rounded-sm bg-highlight text-fg no-underline">{{ to }}</ins>
  </p>
</template>
