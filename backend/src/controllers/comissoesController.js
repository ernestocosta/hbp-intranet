import crypto from "crypto";
import path from "path";
import { contentDisposition } from "../utils/contentDisposition.js";
import fs from "fs";
import { query } from "../config/database.js";

// ─────────────────────────────────────────────────────────────
// Pasta "Comissões" no site público
// Acesso por usuário/senha compartilhados (Diretoria Técnica).
// Depois de entrar, qualquer pessoa pode ver, baixar e anexar
// arquivos direto na pasta. Exclusão: somente o TI (admin).
// ─────────────────────────────────────────────────────────────

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

const COMISSOES_USUARIO = process.env.COMISSOES_USUARIO || "diretoria tecnica";
const COMISSOES_SENHA = process.env.COMISSOES_SENHA || "diretoria tecnica";

// Tempo que o acesso fica liberado na sessão (minutos)
const COMISSOES_TTL_MIN = parseInt(process.env.COMISSOES_SESSION_MIN || "60", 10);

// Limite de tentativas de login (por IP)
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;
const loginAttempts = new Map();

export const COMISSOES_EXTENSIONS = [
  ".pdf",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".ppt",
  ".pptx",
  ".odt",
  ".ods",
  ".odp",
  ".txt",
  ".csv",
  ".jpg",
  ".jpeg",
  ".png",
];

// ─── Helpers ────────────────────────────────────────────────

// "Diretoria Técnica", "diretoria tecnica", "DIRETORIATECNICA" → "diretoriatecnica"
function normalize(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, "");
}

function safeEqual(a, b) {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function clientIp(req) {
  const fwd = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return fwd || req.socket?.remoteAddress || "";
}

function getComissoesSession(req) {
  const s = req.session?.comissoes;
  if (!s) return null;
  if (Date.now() > s.expiresAt) {
    delete req.session.comissoes;
    return null;
  }
  return s;
}

function sessionPublic(s) {
  if (!s) return null;
  return { expiresAt: s.expiresAt };
}

function canDelete(req) {
  return req.session?.user?.role === "admin";
}

export async function logComissoes(req, action, extra = {}) {
  try {
    const user = req.session?.user;
    await query(
      `INSERT INTO comissoes_access_logs
         (action, intranet_user_id, intranet_username, document_id, document_name, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        action,
        user?.id || null,
        user?.username || "",
        extra.documentId || null,
        String(extra.documentName || "").slice(0, 300),
        clientIp(req).slice(0, 80),
        String(req.headers["user-agent"] || ""),
      ]
    );
  } catch (err) {
    console.error("[Comissoes] Falha ao gravar log:", err.message);
  }
}

// IDs da pasta Comissões e de todas as subpastas (ex.: Óbitos)
export async function getComissoesTreeIds() {
  const result = await query(
    `WITH RECURSIVE tree AS (
       SELECT id FROM folders WHERE system_key = 'comissoes'
       UNION ALL
       SELECT f.id FROM folders f JOIN tree t ON f.parent_id = t.id
     )
     SELECT id FROM tree`
  );
  return result.rows.map((r) => String(r.id));
}

// Pasta atual (?folder= / folder_id): raiz Comissões ou uma subpasta dela
export async function resolveFolder(folderId) {
  const root = await getComissoesFolder();
  if (!root) return { root: null, folder: null };
  if (!folderId || String(folderId) === String(root.id)) return { root, folder: root };
  const ids = await getComissoesTreeIds();
  if (!ids.includes(String(folderId))) return { root, folder: null };
  const r = await query(`SELECT id, name, department, parent_id FROM folders WHERE id = $1`, [folderId]);
  return { root, folder: r.rows[0] || null };
}

export async function getComissoesFolder() {
  const result = await query(
    `SELECT id, name, department FROM folders WHERE system_key = 'comissoes' LIMIT 1`
  );
  return result.rows[0] || null;
}

function removeFile(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    /* ignora */
  }
}

// ─── Middleware ─────────────────────────────────────────────

export function requireComissoes(req, res, next) {
  if (!getComissoesSession(req)) {
    req.files?.forEach((f) => removeFile(f.path));
    return res.status(401).json({
      error: "Informe usuário e senha para acessar a pasta Comissões",
      code: "COMISSOES_LOGIN_REQUIRED",
    });
  }
  next();
}

// ─── Login ──────────────────────────────────────────────────

// GET /api/public/comissoes/status
export function comissoesStatus(req, res) {
  return res.json({ session: sessionPublic(getComissoesSession(req)) });
}

// POST /api/public/comissoes/login { usuario, senha }
export async function comissoesLogin(req, res) {
  const usuario = normalize(req.body?.usuario);
  const senha = normalize(req.body?.senha);

  if (!usuario || !senha) {
    return res.status(400).json({ error: "Informe usuário e senha" });
  }

  const key = clientIp(req);
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (entry && now - entry.start < LOGIN_WINDOW_MS && entry.count >= LOGIN_MAX_ATTEMPTS) {
    return res.status(429).json({ error: "Muitas tentativas. Aguarde 15 minutos e tente novamente." });
  }

  const ok = safeEqual(usuario, normalize(COMISSOES_USUARIO)) && safeEqual(senha, normalize(COMISSOES_SENHA));

  if (!ok) {
    if (!entry || now - entry.start >= LOGIN_WINDOW_MS) {
      loginAttempts.set(key, { start: now, count: 1 });
    } else {
      entry.count++;
    }
    if (loginAttempts.size > 5000) {
      for (const [k, v] of loginAttempts) if (now - v.start > LOGIN_WINDOW_MS) loginAttempts.delete(k);
    }
    await logComissoes(req, "login_falha");
    return res.status(401).json({ error: "Usuário ou senha inválidos" });
  }

  loginAttempts.delete(key);

  const s = { expiresAt: now + COMISSOES_TTL_MIN * 60 * 1000 };
  req.session.comissoes = s;
  await logComissoes(req, "login");

  return res.json({ session: sessionPublic(s) });
}

// POST /api/public/comissoes/logout
export async function comissoesLogout(req, res) {
  if (getComissoesSession(req)) await logComissoes(req, "logout");
  if (req.session) delete req.session.comissoes;
  return res.json({ message: "Saiu da pasta Comissões" });
}

// ─── Documentos ─────────────────────────────────────────────

// GET /api/public/comissoes
export async function getComissoes(req, res) {
  try {
    const { root, folder } = await resolveFolder(req.query.folder);
    if (!root) return res.status(404).json({ error: "Pasta Comissões não encontrada" });
    if (!folder) return res.status(404).json({ error: "Subpasta não encontrada em Comissões" });

    const subfolders = await query(
      `SELECT id, name FROM folders WHERE parent_id = $1 ORDER BY name`,
      [folder.id]
    );

    const docs = await query(
      `SELECT id, name, original_name, mime_type, file_size, created_at, updated_at
         FROM documents
        WHERE folder_id = $1 AND archived_at IS NULL
        ORDER BY created_at DESC`,
      [folder.id]
    );

    return res.json({
      folder: {
        id: folder.id,
        name: folder.name,
        parent_id: folder.parent_id || null,
        isRoot: String(folder.id) === String(root.id),
      },
      subfolders: subfolders.rows,
      documents: docs.rows,
      session: sessionPublic(getComissoesSession(req)),
      canDelete: canDelete(req),
    });
  } catch (err) {
    console.error("[Comissoes] List error:", err.message);
    return res.status(500).json({ error: "Erro ao carregar a pasta Comissões" });
  }
}

// GET /api/public/comissoes/documents/:id/download[?inline=1]
export async function downloadComissoes(req, res) {
  const { id } = req.params;

  try {
    const ids = await getComissoesTreeIds();
    const result = await query(
      `SELECT id, original_name, mime_type, storage_path, folder_id FROM documents WHERE id = $1`,
      [id]
    );
    const doc = result.rows[0];

    if (!doc || !ids.includes(String(doc.folder_id))) {
      return res.status(404).json({ error: "Documento não encontrado na pasta Comissões" });
    }

    const filePath = path.join(UPLOAD_DIR, doc.storage_path);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "Arquivo não encontrado no servidor" });
    }

    const inline = req.query.inline === "1" && /pdf/i.test(doc.mime_type || "");
    await logComissoes(req, inline ? "visualizacao" : "download", {
      documentId: doc.id,
      documentName: doc.original_name,
    });

    res.setHeader("Content-Type", doc.mime_type || "application/octet-stream");
    res.setHeader("Content-Disposition", contentDisposition(inline ? "inline" : "attachment", doc.original_name));
    res.setHeader("Cache-Control", "no-store");

    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    console.error("[Comissoes] Download error:", err.message);
    return res.status(500).json({ error: "Erro ao baixar documento" });
  }
}

// POST /api/public/comissoes/upload — um ou mais arquivos (campo "files")
export async function uploadComissoes(req, res) {
  const files = req.files || [];

  if (files.length === 0) {
    return res.status(400).json({ error: "Nenhum arquivo enviado" });
  }

  try {
    const { root, folder } = await resolveFolder(req.body?.folder_id);
    // Anexo só dentro das subpastas (a raiz não recebe arquivos)
    if (folder && root && String(folder.id) === String(root.id)) {
      files.forEach((f) => removeFile(f.path));
      return res.status(400).json({ error: "Abra uma das subpastas para anexar os arquivos" });
    }
    if (!folder) {
      files.forEach((f) => removeFile(f.path));
      return res.status(404).json({ error: "Pasta não encontrada em Comissões" });
    }

    const userId = req.session?.user?.id || null;
    const inserted = [];

    for (const file of files) {
      const storagePath = path.relative(UPLOAD_DIR, file.path);
      try {
        const result = await query(
          `INSERT INTO documents (name, original_name, mime_type, file_size, storage_path, folder_id, department, is_public, uploaded_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, $8)
           RETURNING id, name, original_name, mime_type, file_size, created_at`,
          [
            file.originalname,
            file.originalname,
            file.mimetype || "application/octet-stream",
            file.size,
            storagePath,
            folder.id,
            folder.department,
            userId,
          ]
        );
        inserted.push(result.rows[0]);
        await logComissoes(req, "upload", {
          documentId: result.rows[0].id,
          documentName: file.originalname,
        });
      } catch (err) {
        removeFile(file.path);
        throw err;
      }
    }

    return res.status(201).json({ uploaded: inserted.length, documents: inserted });
  } catch (err) {
    console.error("[Comissoes] Upload error:", err.message);
    return res.status(500).json({ error: "Erro ao salvar arquivo(s) na pasta Comissões" });
  }
}

// DELETE /api/public/comissoes/documents/:id — somente TI (admin logado na intranet)
export async function deleteComissoes(req, res) {
  if (!canDelete(req)) {
    return res.status(403).json({ error: "Somente o TI pode excluir arquivos desta pasta" });
  }

  const { id } = req.params;

  try {
    const ids = await getComissoesTreeIds();
    if (ids.length === 0) return res.status(404).json({ error: "Pasta Comissões não encontrada" });

    const result = await query(
      `DELETE FROM documents WHERE id = $1 AND folder_id = ANY($2::uuid[]) RETURNING storage_path, original_name`,
      [id, ids]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Documento não encontrado na pasta Comissões" });
    }

    removeFile(path.join(UPLOAD_DIR, result.rows[0].storage_path));
    await logComissoes(req, "exclusao", { documentId: id, documentName: result.rows[0].original_name });

    return res.json({ message: "Arquivo excluído" });
  } catch (err) {
    console.error("[Comissoes] Delete error:", err.message);
    return res.status(500).json({ error: "Erro ao excluir arquivo" });
  }
}
