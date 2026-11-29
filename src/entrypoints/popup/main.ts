import { createApp } from 'vue'
import '../../assets/main.css'
import { createWorkbench } from '../../core/workbench'
import { systemClock } from '../../core/ports'
import { chromeCookieStore } from '../../platform/chrome-cookie-store'
import { getActiveTabQuery } from '../../platform/active-tab'
import { chromeSettingsStorage } from '../../platform/chrome-settings-storage'
import { applyPreferences } from '../../ui/preferences'
import { WORKBENCH } from '../../ui/use-workbench'
import App from '../../ui/App.vue'

const workbench = createWorkbench({
  cookieStore: chromeCookieStore,
  clock: systemClock,
  storage: chromeSettingsStorage,
  browserLanguage: navigator.language,
})

workbench.subscribePreferences(applyPreferences)
getActiveTabQuery().then((query) => workbench.load(query))

// 先套用語言與主題再顯示，避免一打開就閃過錯的語言或明暗
void workbench.loadPreferences().then(() => createApp(App).provide(WORKBENCH, workbench).mount('#app'))
