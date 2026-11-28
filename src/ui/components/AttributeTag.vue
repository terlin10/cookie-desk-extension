<script setup lang="ts">
import { computed } from 'vue'
import type { AttributeTag } from '../../core/workbench'
import { useI18n } from '../../i18n'

const props = defineProps<{ tag: AttributeTag }>()
const { t, formatExpiry, formatDateTime } = useI18n()

const FLAG_LABELS = {
  httpOnly: 'attr.httpOnly',
  secure: 'attr.secure',
  partitioned: 'attr.partitioned',
  hostOnly: 'attr.hostOnly',
} as const

const label = computed(() => {
  const tag = props.tag
  switch (tag.kind) {
    case 'domain':
      return tag.value
    case 'path':
      return t('tag.path', { path: tag.value })
    case 'expires':
      return formatExpiry(tag.expiry)
    case 'sameSite':
      return t('tag.sameSite', { value: tag.value })
    case 'size':
      return t('tag.size', { bytes: tag.bytes })
    default:
      return t(FLAG_LABELS[tag.kind])
  }
})

const hint = computed(() => {
  const tag = props.tag
  if (tag.kind === 'expires') return tag.at === null ? t('tag.sessionHint') : t('tag.expiresAt', { date: formatDateTime(tag.at) })
  if (tag.kind === 'size') return t('tag.sizeHint')
  return undefined
})
</script>

<template>
  <button
    type="button"
    :title="hint ? `${hint}\n${t('tag.editHint')}` : t('tag.editHint')"
    class="inline-flex h-5 cursor-pointer items-center rounded px-1.5 text-[11px] hover:ring-1 hover:ring-accent/50 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
    :class="tag.emphasis ? 'bg-accent-soft text-accent-fg' : 'bg-tag text-tag-fg'"
  >
    {{ label }}
  </button>
</template>
