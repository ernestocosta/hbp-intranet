-- ============================================================
-- Intranet HBP — Rascunhos da Ata de Reunião (017)
-- Atas (modelo FOR_ASQL.01) escritas em Comissões Hospitalares;
-- o rascunho fica aqui até ser finalizado em PDF na subpasta.
-- (O server.js também aplica isto automaticamente no startup.)
-- ============================================================

CREATE TABLE IF NOT EXISTS comissoes_atas_rascunhos (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  titulo VARCHAR(200) NOT NULL DEFAULT '',
  folder_id UUID REFERENCES folders(id) ON DELETE SET NULL,
  dados JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_atas_rascunhos_updated ON comissoes_atas_rascunhos (updated_at DESC);
