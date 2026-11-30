import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Stamps each build with a version: baked into the app and written to dist/version.json.
// UPDATE_ROLES (set by deploy.ps1 -Roles) lists the roles that should see the update bar; empty = everyone.
function appVersion() {
  const version = Date.now().toString()
  const roles = (process.env.UPDATE_ROLES || '')
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean)
  return {
    name: 'app-version',
    config: () => ({ define: { __APP_VERSION__: JSON.stringify(version) } }),
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version, roles }) })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), appVersion()],
})