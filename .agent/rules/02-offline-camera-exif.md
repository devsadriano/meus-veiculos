# Regra 02 — Offline-First, Câmera e EXIF

- **Ordem Obrigatória do Pipeline de Imagem:**
  1. Ler arquivo original da câmera/galeria.
  2. Extrair metadados EXIF (`DateTimeOriginal` e GPS) **antes** de qualquer manipulação (ex.: `exifr`). Se não houver EXIF, usar `new Date()`.
  3. Redimensionar/comprimir via Canvas (máx. 1280px no lado maior, JPEG qualidade 0.78) antes de enviar à API ou ao Storage.
- **Fila Offline (`IndexedDB`):** Se `navigator.onLine === false` ou a requisição falhar por rede/timeout, salvar o payload (incluindo `veiculo_id`) + blobs comprimidos na fila do `IndexedDB` com `sync_status: 'pending'` e exibir feedback claro ao usuário.
- **Sincronização Idempotente:** Gerar `id` no cliente via `crypto.randomUUID()` para impedir duplicação em retentativas de sync.
- **Degradação Graciosa:** Permitir salvar o abastecimento sem foto do painel (`odo_km = null`, `falta_painel = true`) ou com preenchimento 100% manual se o OCR falhar ou estiver offline.

