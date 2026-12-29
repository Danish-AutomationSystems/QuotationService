import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  // AmplifyTools is local tooling with thousands of files; keep Vite out of it.
  server: { watch: { ignored: ['**/AmplifyTools/**'] } },
  optimizeDeps: { entries: ['index.html'] },
  test: { include: ['src/**/*.test.ts'] },
})
