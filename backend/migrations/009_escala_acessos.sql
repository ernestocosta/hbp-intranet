-- ============================================================
-- Intranet HBP — Log de acessos da pasta Escala (009)
-- Registra login MV (sucesso/falha), visualização, download e upload.
-- (O server.js também aplica isto automaticamente no startup.)
-- ============================================================

CREATE TABLE IF NOT EXISTS escala_access_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  action VARCHAR(20) NOT NULL,
  cd_usuario_mv VARCHAR(60) NOT NULL DEFAULT '',
  nm_usuario_mv VARCHAR(200) NOT NULL DEFAULT '',
  intranet_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  intranet_username VARCHAR(120) NOT NULL DEFAULT '',
  document_id UUID,
  document_name VARCHAR(300) NOT NULL DEFAULT '',
  ip_address VARCHAR(80) NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_escala_logs_created ON escala_access_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_escala_logs_action ON escala_access_logs (action);
CREATE INDEX IF NOT EXISTS idx_escala_logs_mv ON escala_access_logs (cd_usuario_mv);
