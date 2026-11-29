<script setup lang="ts">
import IconLock from '~icons/lucide/lock'
import type { ValueDecoding } from '../../core/workbench'
import { useI18n } from '../../i18n'

defineProps<{ decoding: ValueDecoding | null }>()
const { t, formatRelative, formatDateTime } = useI18n()

const block =
  'max-h-60 overflow-auto rounded-md border border-line bg-surface-muted px-2 py-1.5 font-mono text-[11px] break-all whitespace-pre-wrap'
</script>

<template>
  <div class="text-[12px]">
    <p v-if="!decoding" class="py-2 text-center text-fg-muted">{{ t('decode.none') }}</p>
    <template v-else>
      <p class="mb-1.5 inline-flex items-center gap-1 text-[11px] text-fg-muted">
        <IconLock class="size-3" />{{ t('decode.readOnly') }}
      </p>
      <template v-if="decoding.format === 'jwt'">
        <ul v-if="decoding.times.length" class="mb-2 space-y-0.5">
          <li v-for="time in decoding.times" :key="time.claim" class="flex flex-wrap items-baseline gap-x-2">
            <span class="w-7 font-mono text-fg-muted">{{ time.claim }}</span>
            <span>{{ formatDateTime(time.at) }}</span>
            <span :class="time.claim === 'exp' && decoding.expired ? 'text-danger' : 'text-fg-muted'">
              {{ formatRelative(time.relative) }}<template v-if="time.claim === 'exp' && decoding.expired">
                · {{ t('decode.expired') }}</template
              >
            </span>
          </li>
        </ul>
        <h4 class="mb-0.5 text-[11px] font-medium text-fg-muted">{{ t('decode.header') }}</h4>
        <pre :class="[block, 'mb-2']">{{ decoding.header }}</pre>
        <h4 class="mb-0.5 text-[11px] font-medium text-fg-muted">{{ t('decode.payload') }}</h4>
        <pre :class="block">{{ decoding.payload }}</pre>
      </template>
      <pre v-else :class="block">{{ decoding.text }}</pre>
    </template>
  </div>
</template>

