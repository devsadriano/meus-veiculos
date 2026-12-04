# Regra 03 — Banco de Dados e Segurança RLS (Supabase)

- **RLS Obrigatório em Todas as Tabelas:** Nenhuma tabela pode existir sem `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` e políticas explícitas de `SELECT`, `INSERT`, `UPDATE` e `DELETE` restritas a `auth.uid() = user_id`.
- **Isolamento Multi-Veículo:** Todas as tabelas de eventos (`abastecimentos`, `manutencoes`, `planos_manutencao`, `viagens`) devem possuir `veiculo_id` obrigatório (`REFERENCES veiculos(id) ON DELETE CASCADE`) e índices compostos `(user_id, veiculo_id, ...)`.
- **Storage Privado:** Buckets de fotos devem ser privados, prefixados por `${user_id}/${veiculo_id}/...` com políticas validando o dono da pasta.
- **Tipagem e Migrations:** Centralizar tipos em `app/types/database.types.ts` (sem `any`) e manter SQL idempotente em `supabase/migrations/` e `supabase/seed.sql`.

