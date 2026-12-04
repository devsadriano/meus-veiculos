# Regra 04 — Padrões Nuxt 4, TypeScript e UI Mobile

- **Vue 3 Composition API:** Usar exclusivamente `<script setup lang="ts">`, props/emits tipados e composables reutilizáveis em `app/composables/` (`useActiveVehicle.ts`, `useFuelQueue.ts`, `useFuelStats.ts`, `useImageExif.ts`).
- **Separação de Responsabilidades:** Componentes em `app/components/` cuidam apenas de apresentação e interação; matemática e validações ficam em `app/utils/` e acesso a dados em `app/composables/`.
- **Mobile-First na Estrada:**
  - Alvos de toque com mínimo de `48px–52px` de altura.
  - Teclado numérico (`inputmode="decimal"` / `inputmode="numeric"`) nos campos de litros, preço, valor e odômetro.
  - Exibir o veículo ativo de forma clara no topo e na revisão do lançamento; manter alto contraste nos badges (`⚠️ Falta Painel`, `Tanque Parcial`, `Offline`).
- **Performance:** Evitar bibliotecas pesadas sem justificativa; priorizar Tailwind CSS puro e componentes leves.

