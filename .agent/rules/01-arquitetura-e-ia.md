# Regra 01 — Fronteira entre Código Local e IA

- **Custo Zero para Matemática:** Nunca delegar à IA cálculos de distância, média km/L, custo/km, consolidação de tanques parciais ou alertas de manutenção. Implementar toda a lógica em funções puras TypeScript em `app/utils/fuelCalculations.ts`, isoladas por `veiculo_id` e cobertas por testes unitários.
- **Uso Estrito do Gemini Flash:** Chamar a API do Gemini exclusivamente via Nitro Server Route (`/api/ocr-abastecimento`) com `responseMimeType: "application/json"` e schema rígido para extrair apenas os números visíveis nas fotos.
- **Segurança de Chaves:** Nunca expor `GEMINI_API_KEY` em `runtimeConfig.public` ou em componentes Vue. Toda rota `/api/*` deve validar o JWT do usuário autenticado no Supabase antes de acionar a IA.
- **Validação Dinâmica por Veículo:** Validar no código local se `litros > 0`, se `valor_pago` confere com `litros * preco_litro` (tolerância de R$ 0,10) e se `odo_km >= ultimo_odo_km` do mesmo `veiculo_id`. Caso `litros > veiculo.capacidade_tanque_litros * 1.05`, disparar aviso com atalho rápido para trocar o veículo do lançamento para outro compatível na garagem.

