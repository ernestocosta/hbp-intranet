-- ============================================================
-- Intranet HBP — Pasta protegida "Escala" (008)
-- Pastas com is_locked = TRUE só podem ser excluídas pelo TI (admin),
-- assim como os documentos dentro delas.
-- (O server.js também aplica isto automaticamente no startup.)
-- ============================================================

ALTER TABLE folders ADD COLUMN IF NOT EXISTS is_locked BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE folders ADD COLUMN IF NOT EXISTS system_key VARCHAR(50);

CREATE UNIQUE INDEX IF NOT EXISTS idx_folders_system_key ON folders (system_key);

INSERT INTO folders (name, department, parent_id, is_locked, system_key)
VALUES ('Escala', 'Escala', NULL, TRUE, 'escala')
ON CONFLICT (system_key) DO NOTHING;
