import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Allowed preview hosts come from the environment of this process, not from a tracked file.
const allowedHosts = (process.env.ASTRA_ALLOWED_HOSTS || '')
  .split(',')
  .map((h) => h.trim())
  .filter(Boolean)

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 3001,
    strictPort: true,
    allowedHosts,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8000', changeOrigin: true },
    },
  },
})
