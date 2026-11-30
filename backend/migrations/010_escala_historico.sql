-- ============================================================
-- Intranet HBP — Histórico de escalas (010)
-- escala_ref: mês de referência da escala (1º dia do mês)
-- archived_at: preenchido quando a escala é substituída (vai para o Histórico)
-- (O server.js também aplica isto automaticamente no startup.)
-- ============================================================

ALTER TABLE documents ADD COLUMN IF NOT EXISTS escala_ref DATE;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_documents_folder_archived ON documents (folder_id, archived_at);
