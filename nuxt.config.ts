import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'

const nodeEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  ssr: false,
  spaLoadingTemplate: false,
  nitro: {
    prerender: {
      routes: ['/'],
      crawlLinks: false,
    },
  },
  devtools: { enabled: true },
  typescript: {
    strict: true,
    typeCheck: false,
  },
  css: ['~/assets/css/main.css'],
  modules: ['@nuxtjs/supabase', '@vite-pwa/nuxt'],
  vite: {
    plugins: [tailwindcss()],
  },
  runtimeConfig: {
    geminiApiKey: nodeEnv?.GEMINI_API_KEY || '',
    cronSecret: nodeEnv?.CRON_SECRET || '',
    vapidPrivateKey: nodeEnv?.VAPID_PRIVATE_KEY || '',
    vapidSubject: nodeEnv?.VAPID_SUBJECT || 'mailto:contato@meusveiculos.app',
    public: {
      vapidPublicKey:
        nodeEnv?.NUXT_PUBLIC_VAPID_PUBLIC_KEY || nodeEnv?.VAPID_PUBLIC_KEY || '',
      pixKey: nodeEnv?.NUXT_PUBLIC_PIX_KEY || '',
      pixName: nodeEnv?.NUXT_PUBLIC_PIX_NAME || 'MEUS VEICULOS',
      pixCity: nodeEnv?.NUXT_PUBLIC_PIX_CITY || 'BRASIL',
      pixTxid: nodeEnv?.NUXT_PUBLIC_PIX_TXID || 'MEUSVEICULOS',
      supportWhatsapp: nodeEnv?.NUXT_PUBLIC_SUPPORT_WHATSAPP || '',
    },
  },
  app: {
    head: {
      htmlAttrs: {
        lang: 'pt-BR',
        class: 'dark',
      },
      bodyAttrs: {
        class: 'bg-slate-950 text-slate-50',
      },
      title: 'Meus Veículos — Diário de Bordo',
      meta: [
        {
          name: 'viewport',
          content: 'width=device-width, initial-scale=1, viewport-fit=cover',
        },
        {
          name: 'theme-color',
          content: '#020617',
        },
        {
          name: 'apple-mobile-web-app-capable',
          content: 'yes',
        },
        {
          name: 'apple-mobile-web-app-status-bar-style',
          content: 'black-translucent',
        },
        {
          name: 'description',
          content: 'Diário de bordo multi-veículo offline-first para abastecimentos e gestão na estrada.',
        },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' },
      ],
    },
  },
  supabase: {
    types: '~/types/database.types.ts',
    redirect: false,
    cookieOptions: {
      maxAge: 60 * 60 * 24 * 30,
    },
    redirectOptions: {
      login: '/login',
      callback: '/confirm',
      exclude: ['/bem-vindo', '/login', '/confirm'],
      saveRedirectToCookie: true,
    },
  },
  pwa: {
    registerType: 'autoUpdate',
    manifest: {
      name: 'Meus Veículos — Diário de Bordo',
      short_name: 'Meus Veículos',
      description: 'Gestão rápida de abastecimentos e consumo multi-veículo na estrada',
      lang: 'pt-BR',
      theme_color: '#020617',
      background_color: '#020617',
      display: 'standalone',
      orientation: 'portrait',
      start_url: '/',
      scope: '/',
      icons: [
        {
          src: 'pwa-192x192.png',
          sizes: '192x192',
          type: 'image/png',
        },
        {
          src: 'pwa-512x512.png',
          sizes: '512x512',
          type: 'image/png',
        },
        {
          src: 'pwa-512x512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any maskable',
        },
      ],
    },
    generateSW: {
      globPatterns: ['**/*.{js,css,html,png,svg,ico,woff2}'],
      navigateFallback: '/',
      navigateFallbackDenylist: [/^\/api\//, /^\/confirm/],
      cleanupOutdatedCaches: true,
    },
    client: {
      installPrompt: true,
    },
    devOptions: {
      enabled: false,
    },
  },
  hooks: {
    'nitro:init'(nitro) {
      nitro.hooks.hook('compiled', () => {
        const publicDir = nitro.options.output.publicDir
        const pushSwPath = resolve(nitro.options.rootDir, 'public/push-sw.js')
        if (!existsSync(pushSwPath)) {
          return
        }
        const pushSwContent = readFileSync(pushSwPath, 'utf-8')
        const marker = '// [meus-veiculos:push-sw]'
        for (const swFile of ['sw.js', 'sw-classic.js', 'sw-module.js']) {
          const swPath = resolve(publicDir, swFile)
          if (!existsSync(swPath)) {
            continue
          }
          const current = readFileSync(swPath, 'utf-8')
          if (!current.includes(marker)) {
            writeFileSync(swPath, `${current}\n${marker}\n${pushSwContent}\n`, 'utf-8')
          }
        }
      })
    },
  },
})

