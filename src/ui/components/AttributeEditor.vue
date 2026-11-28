<script setup lang="ts">
import { computed } from 'vue'
import { cookieSize, effectiveSameSite } from '../../core/cookie'
import type { CookiePatch, CookieView } from '../../core/workbench'
import { useI18n } from '../../i18n'

const props = defineProps<{ view: CookieView }>()
const emit = defineEmits<{ edit: [patch: CookiePatch]; submit: [] }>()
const { t } = useI18n()

const c = computed(() => props.view.withPendingEdit)
const DEFAULT_LIFETIME = 30 * 24 * 60 * 60 * 1000

/** datetime-local 使用本地時間、精確到分鐘的字串。 */
function toLocalInput(ms: number): string {
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function onSessionChange(e: Event) {
  const session = (e.target as HTMLInputElement).checked
  emit('edit', { expires: session ? null : Date.now() + DEFAULT_LIFETIME })
}

function onExpiresInput(e: Event) {
  const ms = new Date((e.target as HTMLInputElement).value).getTime()
  if (!Number.isNaN(ms)) emit('edit', { expires: ms })
}

const text = (field: 'domain' | 'path') => (e: Event) => emit('edit', { [field]: (e.target as HTMLInputElement).value })
const flag = (field: 'httpOnly' | 'secure' | 'hostOnly') => (e: Event) =>
  emit('edit', { [field]: (e.target as HTMLInputElement).checked })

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
      @input="text('domain')($event)"
      @keydown.enter.prevent="!$event.isComposing && emit('submit')"
    />

    <label :for="`${view.identity}-path`" class="text-fg-muted">{{ t('attr.path') }}</label>
    <input
      :id="`${view.identity}-path`"
      :class="input"
      :value="c.path"
      spellcheck="false"
      @input="text('path')($event)"
      @keydown.enter.prevent="!$event.isComposing && emit('submit')"
    />

    <span class="text-fg-muted">{{ t('attr.expires') }}</span>
    <div class="flex min-w-0 items-center gap-3">
      <label class="flex shrink-0 items-center gap-1.5">
        <input type="checkbox" class="accent-accent" :checked="c.expires === null" @change="onSessionChange" />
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
      @change="emit('edit', { sameSite: ($event.target as HTMLSelectElement).value as 'Lax' | 'Strict' | 'None' })"
    >
      <option value="Lax">Lax</option>
      <option value="Strict">Strict</option>
      <option value="None">None</option>
    </select>

    <span class="text-fg-muted">{{ t('attr.flags') }}</span>
    <div class="flex flex-wrap gap-x-4 gap-y-1">
      <label class="flex items-center gap-1.5">
        <input type="checkbox" class="accent-accent" :checked="c.httpOnly" @change="flag('httpOnly')($event)" />HttpOnly
      </label>
      <label class="flex items-center gap-1.5">
        <input type="checkbox" class="accent-accent" :checked="c.secure" @change="flag('secure')($event)" />Secure
      </label>
      <label class="flex items-center gap-1.5">
        <input type="checkbox" class="accent-accent" :checked="c.hostOnly" @change="flag('hostOnly')($event)" />HostOnly
      </label>
      <label class="flex items-center gap-1.5 text-fg-muted" :title="t('attr.partitionedHint')">
        <input type="checkbox" class="accent-accent" :checked="c.partitioned" disabled />Partitioned
      </label>
    </div>

    <span class="text-fg-muted">{{ t('attr.size') }}</span>
    <span class="font-mono text-fg-muted">{{ t('attr.sizeValue', { bytes: cookieSize(c) }) }}</span>
  </div>
</template>
