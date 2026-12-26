import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

const htmlBypass = (req: { headers: { accept?: string } }) => {
  if (req.headers.accept?.includes('text/html')) {
    return '/index.html'
  }
}

const proxyConfig = {
  // `/auth/callback` e `/auth/link` são rotas da SPA (redirects do OAuth).
  '/auth': {
    target: 'http://localhost:3000',
    bypass: htmlBypass,
  },
  '/users': {
    target: 'http://localhost:3000',
    bypass: htmlBypass,
  },
  '/fiscal-notes': {
    target: 'http://localhost:3000',
    bypass: htmlBypass,
  },
  '/transactions': {
    target: 'http://localhost:3000',
    bypass: htmlBypass,
  },
  '/accounts': {
    target: 'http://localhost:3000',
    bypass: htmlBypass,
  },
  '/account-templates': {
    target: 'http://localhost:3000',
    bypass: htmlBypass,
  },
  '/categories': {
    target: 'http://localhost:3000',
    bypass: htmlBypass,
  },
  '/budgets': {
    target: 'http://localhost:3000',
    bypass: htmlBypass,
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    host: true,
    port: 3001,
    fs: {
      allow: [
        '..',
        '/home/daniel/projects/personal-finance-app/personal-finance-frontend',
      ],
    },
    proxy: proxyConfig,
  },
  preview: {
    host: true,
    port: 4173,
    proxy: proxyConfig,
  },
})
