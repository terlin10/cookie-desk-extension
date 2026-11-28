<script setup lang="ts">
import { computed } from 'vue'
import { effectiveSameSite, type SameSiteChoice } from '../../core/cookie'
import type { CookiePatch, CookieView } from '../../core/workbench'
import { useI18n } from '../../i18n'
import type { MessageKey } from '../../i18n/messages'
import { submitOnEnter } from '../keyboard'

const props = defineProps<{ view: CookieView }>()
const emit = defineEmits<{ edit: [patch: CookiePatch]; session: [session: boolean]; submit: [] }>()
const { t } = useI18n()

const c = computed(() => props.view.withPendingEdit)
const size = computed(() => props.view.tags.find((tag) => tag.kind === 'size')?.bytes ?? 0)
const onEnter = submitOnEnter(() => emit('submit'))

/** datetime-local 使用本地時間、精確到分鐘的字串。 */
function toLocalInput(ms: number): string {
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function onExpiresInput(e: Event) {
  const ms = new Date((e.target as HTMLInputElement).value).getTime()
  if (!Number.isNaN(ms)) emit('edit', { expires: ms })
}

const SAME_SITE_CHOICES: SameSiteChoice[] = ['Lax', 'Strict', 'None']
const FLAGS = [
  { field: 'httpOnly', label: 'attr.httpOnly' },
  { field: 'secure', label: 'attr.secure' },
  { field: 'hostOnly', label: 'attr.hostOnly' },
] as const satisfies readonly { field: keyof CookiePatch; label: MessageKey }[]

const input =
  'h-7 min-w-0 rounded-md border border-line bg-surface-muted px-2 font-mono text-[12px] outline-none focus:border-accent focus:ring-1 focus:ring-accent'
</script>

<template>
  <div class="grid grid-cols-[84px_1fr] items-center gap-x-3 gap-y-2 text-[12px]">
    <label :for="`${view.identity}-domain`" class="text-fg-muted">{{ t('attr.domain') }}</label>
    <input
      :id="`${view.identity}-domain`"
      :class="input"
      :value="c.domain"
      spellcheck="false"
      @input="emit('edit', { domain: ($event.target as HTMLInputElement).value })"
      @keydown.enter="onEnter"
    />

    <label :for="`${view.identity}-path`" class="text-fg-muted">{{ t('attr.path') }}</label>
    <input
      :id="`${view.identity}-path`"
      :class="input"
      :value="c.path"
      spellcheck="false"
      @input="emit('edit', { path: ($event.target as HTMLInputElement).value })"
      @keydown.enter="onEnter"
    />

    <span class="text-fg-muted">{{ t('attr.expires') }}</span>
    <div class="flex min-w-0 items-center gap-3">
      <label class="flex shrink-0 items-center gap-1.5">
        <input
          type="checkbox"
          class="accent-accent"
          :checked="c.expires === null"
          @change="emit('session', ($event.target as HTMLInputElement).checked)"
        />
        {{ t('attr.session') }}
      </label>
      <input
        v-if="c.expires !== null"
        type="datetime-local"
        :aria-label="t('attr.expires')"
        :class="input"
        class="flex-1"
        :value="toLocalInput(c.expires)"
        @input="onExpiresInput"
      />
    </div>

    <label :for="`${view.identity}-samesite`" class="text-fg-muted">{{ t('attr.sameSite') }}</label>
    <select
      :id="`${view.identity}-samesite`"
      :class="input"
      class="font-sans"
      :value="effectiveSameSite(c.sameSite)"
      @change="emit('edit', { sameSite: ($event.target as HTMLSelectElement).value as SameSiteChoice })"
    >
      <option v-for="choice in SAME_SITE_CHOICES" :key="choice" :value="choice">{{ choice }}</option>
    </select>

    <span class="text-fg-muted">{{ t('attr.flags') }}</span>
    <div class="flex flex-wrap gap-x-4 gap-y-1">
      <label v-for="f in FLAGS" :key="f.field" class="flex items-center gap-1.5">
        <input
          type="checkbox"
          class="accent-accent"
          :checked="c[f.field]"
          @change="emit('edit', { [f.field]: ($event.target as HTMLInputElement).checked })"
        />{{ t(f.label) }}
      </label>
      <label class="flex items-center gap-1.5 text-fg-muted" :title="t('attr.partitionedHint')">
        <input type="checkbox" class="accent-accent" :checked="c.partitioned" disabled />{{ t('attr.partitioned') }}
      </label>
    </div>

    <span class="text-fg-muted">{{ t('attr.size') }}</span>
    <span class="font-mono text-fg-muted">{{ t('attr.sizeValue', { bytes: size }) }}</span>
  </div>
</template>
