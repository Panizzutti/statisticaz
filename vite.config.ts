import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    fs: {
      deny: [
        '**/Statisticaz/**',
        '**/sandbox/**',
        '**/local-projects/**',
        '**/todo/**',
        '**/count-distributions-desmos/**',
        '**/.git/**',
        '**/.env*',
        '**/*.{crt,pem}',
      ],
    },
  },
  test: { include: ['src/**/*.test.ts'] },
  build: { chunkSizeWarningLimit: 1024 },
})
