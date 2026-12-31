import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const BUILD_ID = `${Date.now()}`
const BUILT_AT = new Date().toISOString()

function versionJsonPlugin() {
  return {
    name: 'anbin-version-json',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify(
          {
            version: BUILD_ID,
            builtAt: BUILT_AT,
          },
          null,
          2
        ),
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), versionJsonPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify(BUILD_ID),
    __APP_BUILT_AT__: JSON.stringify(BUILT_AT),
  },
  server: {
    port: 5173,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('node_modules/react') ||
            id.includes('node_modules/react-dom') ||
            id.includes('node_modules/react-router')
          ) {
            return 'react-vendor'
          }
        },
      },
    },
  },
})
