import { inject, onScopeDispose, shallowRef, type InjectionKey } from 'vue'
import type { Workbench } from '../core/workbench'

export const WORKBENCH: InjectionKey<Workbench> = Symbol('workbench')

/** 把核心的狀態接成 Vue 的 reactive 來源；UI 只讀狀態、呼叫指令。 */
export function useWorkbench() {
  const workbench = inject(WORKBENCH)
  if (!workbench) throw new Error('Workbench 尚未 provide')
  const state = shallowRef(workbench.getState())
  const unsubscribe = workbench.subscribe((s) => (state.value = s))
  onScopeDispose(unsubscribe)
  return { workbench, state }
}

/** 語言與主題設定的 reactive 來源，給設定 popover 使用 */
export function usePreferences() {
  const { workbench } = useWorkbench()
  const preferences = shallowRef(workbench.getPreferences())
  const unsubscribe = workbench.subscribePreferences((p) => (preferences.value = p))
  onScopeDispose(unsubscribe)
  return { workbench, preferences }
}
