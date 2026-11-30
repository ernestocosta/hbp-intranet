import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import pool from "./config/database.js";
import apiRoutes from "./routes/api.js";
import fs from "fs";
import path from "path";

const app = express();
const PORT = parseInt(process.env.PORT || "3000", 10);
const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

async function ensureSchemaFixes() {
    await pool.query(`ALTER TABLE shortcuts ADD COLUMN IF NOT EXISTS icon_path VARCHAR(500) NOT NULL DEFAULT ''`);
  await pool.query(`ALTER TABLE documents ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT FALSE`);
  await pool.query(`ALTER TABLE documents ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_shortcuts_active ON shortcuts (active)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_documents_public ON documents (is_public)`);

  // ── Pastas protegidas (só o TI exclui) + pasta "Escala" (008) ──
  await pool.query(`ALTER TABLE folders ADD COLUMN IF NOT EXISTS is_locked BOOLEAN NOT NULL DEFAULT FALSE`);
  await pool.query(`ALTER TABLE folders ADD COLUMN IF NOT EXISTS system_key VARCHAR(50)`);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_folders_system_key ON folders (system_key)`);
  await pool.query(`
    INSERT INTO folders (name, department, parent_id, is_locked, system_key)
    VALUES ('Escala', 'Escala', NULL, TRUE, 'escala')
    ON CONFLICT (system_key) DO NOTHING
  `);

  // ── Log de acessos da Escala (009) ──
  await pool.query(`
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
    )
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_escala_logs_created ON escala_access_logs (created_at DESC)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_escala_logs_action ON escala_access_logs (action)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_escala_logs_mv ON escala_access_logs (cd_usuario_mv)`);

  // ── Histórico de escalas (010) ──
  await pool.query(`ALTER TABLE documents ADD COLUMN IF NOT EXISTS escala_ref DATE`);
  await pool.query(`ALTER TABLE documents ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_documents_folder_archived ON documents (folder_id, archived_at)`);

  // ── Log de acessos da pasta protegida de Comissões (011) ──
  await pool.query(`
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
    )
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_comissoes_logs_created ON comissoes_access_logs (created_at DESC)`);

  // ── Senha na pasta "Comissões Hospitalares" (016) ──
  await pool.query(`
    -- Arquivos da subpasta "Óbitos" (criada antes) vão para a "Comissão de Óbito..." de Comissões Hospitalares
    UPDATE documents
       SET folder_id = (
         SELECT f.id FROM folders f JOIN folders p ON p.id = f.parent_id
          WHERE p.name = 'Comissões Hospitalares' AND p.parent_id IS NULL AND f.name ILIKE 'Comissão de Óbito%'
          LIMIT 1
       )
     WHERE folder_id IN (SELECT id FROM folders WHERE system_key = 'comissoes_obitos')
       AND EXISTS (
         SELECT 1 FROM folders f JOIN folders p ON p.id = f.parent_id
          WHERE p.name = 'Comissões Hospitalares' AND p.parent_id IS NULL AND f.name ILIKE 'Comissão de Óbito%'
       )
  `);
  await pool.query(`
    -- Arquivos da raiz "Comissões" (criada antes) vão para a raiz de Comissões Hospitalares
    UPDATE documents
       SET folder_id = (SELECT id FROM folders WHERE name = 'Comissões Hospitalares' AND parent_id IS NULL LIMIT 1)
     WHERE folder_id IN (SELECT id FROM folders WHERE system_key = 'comissoes' AND parent_id IS NULL AND name = 'Comissões')
       AND EXISTS (SELECT 1 FROM folders WHERE name = 'Comissões Hospitalares' AND parent_id IS NULL)
  `);
  await pool.query(`
    -- Remove a pasta "Comissões" e a subpasta "Óbitos"
    DELETE FROM folders WHERE system_key = 'comissoes_obitos'
  `);
  await pool.query(`
    DELETE FROM folders WHERE system_key = 'comissoes' AND parent_id IS NULL AND name = 'Comissões'
  `);
  await pool.query(`
    -- Comissões Hospitalares passa a pedir login (Diretoria Técnica) ao clicar; anexo direto lá dentro
    UPDATE folders
       SET system_key = 'comissoes', is_locked = TRUE
     WHERE name = 'Comissões Hospitalares'
       AND parent_id IS NULL
       AND system_key IS NULL
       AND NOT EXISTS (SELECT 1 FROM folders x WHERE x.system_key = 'comissoes')
  `);

  // ── Rascunhos da Ata de Reunião (017) ──
  await pool.query(`
    CREATE TABLE IF NOT EXISTS comissoes_atas_rascunhos (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      titulo VARCHAR(200) NOT NULL DEFAULT '',
      folder_id UUID REFERENCES folders(id) ON DELETE SET NULL,
      dados JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_atas_rascunhos_updated ON comissoes_atas_rascunhos (updated_at DESC)
  `);

  // ── Subpastas padrão de cada comissão (018) ──
  await pool.query(`
    -- Cria em cada comissão (subpasta direta de Comissões Hospitalares) as subpastas padrão que faltarem
    INSERT INTO folders (name, department, parent_id)
    SELECT s.nome, c.department, c.id
      FROM folders c
      JOIN folders r ON r.id = c.parent_id AND r.system_key = 'comissoes' AND r.parent_id IS NULL
     CROSS JOIN (VALUES
       ('Regimento interno'),
       ('Ata digitalizada'),
       ('Indicadores'),
       ('Cronograma'),
       ('Relatório'),
       ('POPs')
     ) AS s(nome)
     WHERE NOT EXISTS (
       SELECT 1 FROM folders x WHERE x.parent_id = c.id AND lower(x.name) = lower(s.nome)
     )
  `);
}

async function ensureDemoUsers() {
  if (String(process.env.SEED_DEMO_USERS || "true").toLowerCase() === "false") return;
  await pool.query(`
    INSERT INTO users (username, display_name, email, department, job_title, groups, role, password_hash, is_ldap)
    VALUES
      ('admin', 'Carolina Ribeiro', 'carolina.ribeiro@exemplo.org.br', 'Tecnologia da Informação', 'Administradora de Sistemas', ARRAY['TI','Admins','Gestores'], 'admin', 'plain:admin123', FALSE),
      ('gestor', 'Rafael Monteiro', 'rafael.monteiro@exemplo.org.br', 'Recursos Humanos', 'Gerente de RH', ARRAY['RH','Gestores'], 'manager', 'plain:gestor123', FALSE),
      ('joao', 'João Silva', 'joao.silva@exemplo.org.br', 'Financeiro', 'Analista Financeiro', ARRAY['Financeiro'], 'user', 'plain:joao123', FALSE)
    ON CONFLICT (username) DO UPDATE SET
      display_name = EXCLUDED.display_name,
      email = EXCLUDED.email,
      department = EXCLUDED.department,
      job_title = EXCLUDED.job_title,
      groups = EXCLUDED.groups,
      role = EXCLUDED.role,
      password_hash = EXCLUDED.password_hash,
      is_ldap = EXCLUDED.is_ldap;
  `);
}

app.use(helmet({ contentSecurityPolicy: false }));

const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:8080,http://localhost:5173").split(",");
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
      cb(null, true);
    },
    credentials: true,
  })
);

app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true }));

const PgSession = connectPgSimple(session);
app.use(
  session({
    store: new PgSession({
      pool,
      tableName: "session",
      createTableIfMissing: true,
    }),
    name: "hbp.sid",
    secret: process.env.SESSION_SECRET || "troque-aqui",
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 8 * 60 * 60 * 1000,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production" && process.env.FORCE_HTTPS === "true",
      sameSite: "lax",
    },
  })
);

// 🔥 Servir uploads como arquivos estáticos (imagens de banners, blocos, etc.)
app.use("/uploads", express.static(path.resolve(UPLOAD_DIR)));

app.use("/api", apiRoutes);

app.get("/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.use((err, req, res, next) => {
  console.error("[Server] Error:", err.message);
  if (err instanceof SyntaxError && "body" in err) {
    return res.status(400).json({ error: "JSON malformado" });
  }
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: "Arquivo excede o limite de 2GB" });
  }
  res.status(500).json({ error: "Erro interno do servidor" });
});

ensureSchemaFixes()
  .then(() => ensureDemoUsers())
  .catch((err) => console.error("[Server] Falha ao preparar banco/usuários locais:", err.message))
  .finally(() => {
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`[Server] Intranet HBP running on port ${PORT}`);
    });
  });
