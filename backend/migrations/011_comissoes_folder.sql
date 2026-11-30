-- ============================================================
-- Intranet HBP — Log de acessos da pasta protegida de Comissões (011)
-- Pública, mas exige usuário/senha (Diretoria Técnica).
-- Depois de entrar, o usuário anexa arquivos direto na pasta.
-- Só o TI (admin) exclui a pasta e os arquivos dela.
-- (O server.js também aplica isto automaticamente no startup.)
-- ============================================================

-- (A pasta protegida "Comissões Hospitalares" é definida na 016)

CREATE TABLE IF NOT EXISTS comissoes_access_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  action VARCHAR(20) NOT NULL,
  intranet_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  intranet_username VARCHAR(120) NOT NULL DEFAULT '',
  document_id UUID,
  document_name VARCHAR(300) NOT NULL DEFAULT '',
  ip_address VARCHAR(80) NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comissoes_logs_created ON comissoes_access_logs (created_at DESC);
