# meus-veiculos

Aplicativo web instalável (PWA), mobile-first e offline-first para gestão pessoal de múltiplos veículos (motos e carros) na estrada.

## Stack (Fase 1)
- **Frontend / PWA:** Nuxt 4 (`app/`), Vue 3 (`<script setup lang="ts">`), TypeScript strict, Tailwind CSS v4, `@vite-pwa/nuxt`
- **Backend / Auth / DB / Storage:** Supabase (PostgreSQL + Auth + Storage privado com RLS)
- **Offline:** `IndexedDB` (`idb`) para fila de sincronização idempotente
- **OCR:** Google Gemini Flash via Nitro Server Route (`/api/ocr-abastecimento`)
- **Testes:** Vitest (`tests/fuelCalculations.test.ts`)

## Configuração
1. Copie `.env.example` para `.env` e preencha `NUXT_PUBLIC_SUPABASE_URL`, `NUXT_PUBLIC_SUPABASE_KEY` e `GEMINI_API_KEY`.
2. Instale as dependências:
   ```bash
   npm install
   ```

## Comandos
- `npm run dev` — servidor de desenvolvimento
- `npm run test` — testes unitários (`vitest run`)
- `npm run typecheck` — verificação TypeScript (`nuxt typecheck`)
- `npm run build` — build de produção + geração do Service Worker PWA

