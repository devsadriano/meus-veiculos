# GEMINI.md — Meus Veículos (Diário de Bordo Multi-Veículo)

## 1. Visão Geral (PRD Enxuto)
Aplicativo web instalável (PWA), mobile-first e offline-first para gestão pessoal de múltiplos veículos (motos e carros), projetado para uso rápido na estrada (posto de gasolina, baixa conectividade e sol forte).

### Módulos e Fases de Execução
- **FASE 1 (FOCO ATUAL) — ⛽ Abastecer:** Login protegido, cadastro/seleção rápida de veículos, captura de foto dupla (bomba + painel), extração de dados via Gemini Flash, fila offline (`IndexedDB`), cálculo determinístico de consumo/custos por veículo e histórico desde 0 km.
- **FASE 2 (FUTURO) — 🗺️ Viagem:** Roadbook, check-in de paradas, checklists e vínculo de abastecimentos via `viagem_id`.
- **FASE 3 (FUTURO) — 🔧 Manutenção / Garantia:** Histórico de revisões/peças, alertas por marco fixo de garantia e controle por odômetro real de itens de desgaste.

> **Diretriz de Escopo:** Implementar apenas a **Fase 1** agora. Manter o schema compatível com múltiplos veículos e com as Fases 2 e 3, sem criar telas ou lógica prematura delas.

---

## 2. Stack Tecnológica
- **Frontend / PWA:** Nuxt 4 (estrutura `app/`), Vue 3 (`<script setup lang="ts">`), TypeScript (strict), Tailwind CSS, `@vite-pwa/nuxt`.
- **Backend / Auth / DB / Storage:** Supabase (PostgreSQL + Auth + Storage com RLS obrigatório).
- **Persistência Offline:** `IndexedDB` (via `idb`) para fila de sincronização e cache local.
- **OCR / Visão Computacional:** Google Gemini Flash via Nitro Server Route (`/api/ocr-abastecimento`) — nunca no client-side.
- **Deploy:** Vercel.

---

## 3. Regras de Negócio — Fase 1 (Multi-Veículo e Abastecimento)

### 3.1 Seleção de Veículo na Estrada
- Cada conta suporta múltiplos veículos (`moto` ou `carro`) na tabela `veiculos`.
- Salvar o último `veiculo_id` ativo no `localStorage` (com fallback para `is_default = true` no banco) para abrir pronto para uso no posto.
- Exibir seletor rápido no cabeçalho (ex.: `🏍️ IBEX 700 ▾`) para troca em um toque.
- **Atalho de Tanque Incompatível:** se `litros > capacidade_tanque_litros * 1.05`, alertar na tela de revisão e oferecer botão de troca rápida para outro veículo cadastrado cuja capacidade comporte a litragem lida (permitindo também confirmar manualmente caso o usuário insista).

### 3.2 Captura, EXIF e IA
1. Fluxo de câmera dupla: **Foto 1 (Bomba)** e **Foto 2 (Painel)**.
2. **EXIF antes da compressão:** extrair `data_hora` (e GPS, se disponível) da foto original antes de redimensionar/comprimir.
3. **Papel estrito da IA:** Gemini Flash extrai apenas JSON estruturado (`litros`, `preco_litro`, `valor_pago`, `odo_km`, `pressao_dianteiro`, `pressao_traseiro`). Todo cálculo matemático é 100% código local.
4. **Revisão humana:** tela de confirmação rápida com veículo selecionado em destaque antes de salvar.

### 3.3 Degradação Graciosa e Cálculos Determinísticos (Isolados por `veiculo_id`)
- **Tanque Cheio (padrão):** `tanque_cheio = true`.
- **Tanque Parcial:** se `tanque_cheio = false`, somar `litros` e `valor_pago` nos totais, não calcular média isolada e acumular os litros para consolidar a média real combinada no próximo abastecimento com `tanque_cheio = true` daquele mesmo `veiculo_id`.
- **Falta Foto do Painel:** nunca bloquear o registro. Salvar com `odo_km = null` e `falta_painel = true` (tag `⚠️ Falta Painel`). Consolidar o consumo no próximo abastecimento com `odo_km` válido. Ao editar e preencher o `odo_km` depois, recalcular automaticamente.
- **Veículo Inicial de Seed (CFMOTO IBEX 700 / 700MT ADV):** tanque 20,0 L (reserva 3,2 L), óleo SAE 10W-40 SJ JASO MA2 (2,4 L), pressão a frio 32,6 psi (dianteiro) / 36,2 psi (traseiro), vela CR8EI, fluido DOT4, arrefecimento OAT orgânico, histórico inicial (#1 a #8) a partir de 0 km.

---

## 4. Modelo de Dados (Supabase / PostgreSQL)

### Tabelas Ativas na Fase 1
- `veiculos`:
  - `id (uuid PK)`, `user_id (uuid NOT NULL)`, `tipo ('moto' | 'carro')`, `apelido (text)`, `marca (text)`, `modelo (text)`, `ano (integer nullable)`, `placa (text nullable)`
  - `capacidade_tanque_litros (numeric(5,2) NOT NULL)`, `reserva_litros (numeric(5,2) nullable)`
  - `pressao_dianteiro_psi (numeric(4,1) nullable)`, `pressao_traseiro_psi (numeric(4,1) nullable)`
  - `data_entrega (date nullable)`, `data_emissao_nf (date nullable)`
  - `modo_uso_severo (boolean default false)`, `is_default (boolean default false)`, `created_at`
- `abastecimentos`:
  - `id (uuid PK)`, `user_id (uuid NOT NULL)`, `veiculo_id (uuid NOT NULL REFERENCES veiculos(id) ON DELETE CASCADE)`, `viagem_id (uuid nullable)`
  - `data_hora (timestamptz NOT NULL)`, `odo_km (integer nullable)`
  - `litros (numeric(6,3) nullable)`, `preco_litro (numeric(6,3) nullable)`, `valor_pago (numeric(8,2) NOT NULL)` *(observação: `litros` e `preco_litro` aceitam `NULL` para suportar o marco inicial 0 km `#1`)*
  - `tanque_cheio (boolean default true)`, `falta_painel (boolean default false)`
  - `posto_nome (text nullable)`, `observacoes (text nullable)`
  - `foto_bomba_url (text nullable)`, `foto_painel_url (text nullable)`
  - `sync_status ('synced' | 'pending')`, `created_at`

### Tabelas Previstas (Fases 2 e 3 — referência estrutural, todas com `user_id` e `veiculo_id`)
- **Fase 2:** `viagens`, `paradas_viagem`, `checklists`.
- **Fase 3:** `manutencoes` e `planos_manutencao` (editáveis por veículo):
  - `tipo_regra`: `'marco_fixo'` (ex.: revisões CFMOTO 1k, 5k, 10k, 15k... com margem ±100 km na 1ª e ±500 km nas seguintes; 1ª em 3 meses ±9 dias da entrega e seguintes a cada **6 meses ±18 dias a partir da última revisão**) ou `'odometro_real'` (itens de desgaste: `odo_ultima_troca + intervalo_km`).
  - Redução de 50% nos itens severos (`▲`) quando `veiculos.modo_uso_severo = true`.
  - Odômetro atual do veículo = `GREATEST(MAX(abastecimentos.odo_km), MAX(manutencoes.odo_km))` filtrado por `veiculo_id`.

---

## 5. Design System (Mobile-First na Estrada + Desktop Adaptativo)
- **Tema:** Dark mode de alto contraste por padrão (legibilidade sob sol forte), com acento ciano/âmbar técnico.
- **Ergonomia Mobile (`< 1024px`):** layout focado em uma mão (`max-w-lg`), botões de ação primária com `min-h-[52px]`, seletor rápido de veículo no topo, `AccountDrawer` no canto superior direito e navegação inferior fixa (`BottomNav`) com 3 abas (`Abastecer`, `Viagem`, `Garagem`).
- **Modo Desktop (`≥ 1024px` / breakpoint `lg:`):** barra lateral fixa à esquerda (`AppSidebar`), área principal expandida até `max-w-6xl` em grids multi-coluna (`lg:grid-cols-2`, `lg:grid-cols-4`, `lg:grid-cols-12`) e colunas auxiliares `lg:sticky`, ocultando `BottomNav` e o botão sanduíche no desktop sem alterar o comportamento mobile.
- **Regra obrigatória de paridade (Mobile + Desktop):** toda nova funcionalidade, página ou item de menu **deve alimentar os dois modos** (Mobile e Desktop). Toda definição de rota/menu do app fica centralizada em `app/utils/appNavigation.ts` (fonte única consumida por `BottomNav.vue`, `AccountDrawer.vue` e `AppSidebar.vue`).
- **Feedback imediato:** status online/offline visível e contador de pendências na fila do `IndexedDB`.

