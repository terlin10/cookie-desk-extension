import tailwindcss from '@tailwindcss/vite'
import Icons from 'unplugin-icons/vite'
import { defineConfig } from 'wxt'

export default defineConfig({
  srcDir: 'src',
  publicDir: 'public',
  outDir: 'dist',
  modules: ['@wxt-dev/module-vue'],
  vite: () => ({
    plugins: [tailwindcss(), Icons({ compiler: 'vue3' })],
  }),
  manifest: {
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    minimum_chrome_version: '119',
    permissions: ['cookies', 'storage', 'tabs'],
    host_permissions: ['<all_urls>'],
    action: {
      default_title: '__MSG_extName__',
    },
  },
})
