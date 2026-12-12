import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'
import { rewriteApiHealthPath } from './src/lib/healthProxy.js'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8080',
        rewrite: rewriteApiHealthPath,
      },
      '/actuator': 'http://127.0.0.1:8080',
      '/v3': 'http://127.0.0.1:8080',
      '/swagger-ui': 'http://127.0.0.1:8080',
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    restoreMocks: true,
  },
})
