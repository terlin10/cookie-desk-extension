import { createApp } from 'vue'
import '../../assets/main.css'
import { createWorkbench } from '../../core/workbench'
import { systemClock } from '../../core/ports'
import { chromeCookieStore } from '../../platform/chrome-cookie-store'
import { getActiveTabQuery } from '../../platform/active-tab'
import { WORKBENCH } from '../../ui/use-workbench'
import App from '../../ui/App.vue'

const workbench = createWorkbench({ cookieStore: chromeCookieStore, clock: systemClock })

createApp(App).provide(WORKBENCH, workbench).mount('#app')

getActiveTabQuery().then((query) => workbench.load(query))
