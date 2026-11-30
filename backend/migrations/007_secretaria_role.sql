-- ============================================================
-- Intranet HBP — Perfil Secretaria (007)
-- Adiciona o perfil "secretaria" (login via AD) à constraint de role
-- ============================================================

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('user', 'manager', 'admin', 'qualidade', 'rh', 'secretaria'));
