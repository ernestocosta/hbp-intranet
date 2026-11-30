import pool, { query } from "../config/database.js";
import { recordAccess } from "../services/logService.js";
import { validarMV, isMvConfigured } from "../services/mvAuthService.js";
import { isAdmin } from "./documentController.js";
import path from "path";
import { contentDisposition } from "../utils/contentDisposition.js";
import fs from "fs";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

// Tempo que o acesso MV à Escala fica liberado na sessão (minutos)
const ESCALA_MV_TTL_MIN = parseInt(process.env.ESCALA_MV_SESSION_MIN || "30", 10);

// Limite de tentativas de login MV (por IP + usuário)
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;
const loginAttempts = new Map();

const UPLOAD_ROLES = ["admin", "secretaria"];

// ─── Helpers ────────────────────────────────────────────────

function clientIp(req) {
  const fwd = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return fwd || req.socket?.remoteAddress || "";
}

function getMvSession(req) {
  const mv = req.session?.escalaMv;
  if (!mv) return null;
  if (Date.now() > mv.expiresAt) {
    delete req.session.escalaMv;
    return null;
  }
  return mv;
}

async function logEscala(req, action, extra = {}) {
  try {
    const user = req.session?.user;
    const mv = extra.mv || getMvSession(req);
    await query(
      `INSERT INTO escala_access_logs
         (action, cd_usuario_mv, nm_usuario_mv, intranet_user_id, intranet_username,
          document_id, document_name, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        action,
        String(extra.cdUsuario ?? mv?.cdUsuario ?? "").slice(0, 60),
        String(extra.nome ?? mv?.nome ?? "").slice(0, 200),
        user?.id || null,
        user?.username || "",
        extra.documentId || null,
        String(extra.documentName || "").slice(0, 300),
        clientIp(req).slice(0, 80),
        String(req.headers["user-agent"] || ""),
      ]
    );
  } catch (err) {
    console.error("[Escala] Falha ao gravar log:", err.message);
  }
}

async function getEscalaFolder() {
  const result = await query(
    `SELECT id, name, department, is_locked FROM folders WHERE system_key = 'escala' LIMIT 1`
  );
  return result.rows[0] || null;
}

function isRealPdf(filePath) {
  try {
    const fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(5);
    fs.readSync(fd, buf, 0, 5, 0);
    fs.closeSync(fd);
    return buf.toString("ascii") === "%PDF-";
  } catch {
    return false;
  }
}

function removeFile(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    /* ignora */
  }
}

function mvPublic(mv) {
  if (!mv) return null;
  return { cdUsuario: mv.cdUsuario, nome: mv.nome, expiresAt: mv.expiresAt };
}

// ─── Middleware: exige login MV válido para a Escala ────────

export function requireEscalaMv(req, res, next) {
  const mv = getMvSession(req);
  if (!mv) {
    return res.status(401).json({
      error: "Informe seu usuário e senha do MV para acessar a Escala",
      code: "ESCALA_MV_REQUIRED",
    });
  }
  next();
}

// ─── Login MV ───────────────────────────────────────────────

// GET /api/public/escala/mv/status
export function mvStatus(req, res) {
  return res.json({ mv: mvPublic(getMvSession(req)), configured: isMvConfigured() });
}

// POST /api/public/escala/mv/login  { usuario, senha }  (site público, sem login da intranet)
export async function mvLogin(req, res) {
  const usuario = String(req.body?.usuario || "").trim().toUpperCase();
  const senha = String(req.body?.senha || "");

  if (!usuario || !senha) {
    return res.status(400).json({ error: "Informe usuário e senha do MV" });
  }

  const key = `${clientIp(req)}|${usuario}`;
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (entry && now - entry.start < LOGIN_WINDOW_MS && entry.count >= LOGIN_MAX_ATTEMPTS) {
    return res.status(429).json({ error: "Muitas tentativas. Aguarde 15 minutos e tente novamente." });
  }

  let mvUser;
  try {
    mvUser = await validarMV(usuario, senha);
  } catch (err) {
    console.error("[Escala] Erro ao validar no MV:", err.message);
    return res.status(503).json({ error: "Não foi possível validar no MV agora. Tente novamente ou contate o TI." });
  }

  if (!mvUser) {
    if (!entry || now - entry.start >= LOGIN_WINDOW_MS) {
      loginAttempts.set(key, { start: now, count: 1 });
    } else {
      entry.count++;
    }
    if (loginAttempts.size > 5000) {
      for (const [k, v] of loginAttempts) if (now - v.start > LOGIN_WINDOW_MS) loginAttempts.delete(k);
    }
    await logEscala(req, "login_falha", { cdUsuario: usuario, nome: "", mv: null });
    return res.status(401).json({ error: "Usuário ou senha do MV inválidos" });
  }

  loginAttempts.delete(key);

  const mv = {
    cdUsuario: String(mvUser.cdUsuario),
    nome: mvUser.nome,
    expiresAt: now + ESCALA_MV_TTL_MIN * 60 * 1000,
  };
  req.session.escalaMv = mv;

  await logEscala(req, "login", { mv });

  return res.json({ mv: mvPublic(mv) });
}

// POST /api/public/escala/mv/logout
export async function mvLogout(req, res) {
  const mv = getMvSession(req);
  if (mv) await logEscala(req, "logout", { mv });
  if (req.session) delete req.session.escalaMv;
  return res.json({ message: "Saiu da Escala" });
}

// ─── Documentos ─────────────────────────────────────────────

async function loadEscalaDocs() {
  const folder = await getEscalaFolder();
  if (!folder) return { folder: null, documents: [] };
  const docs = await query(
    `SELECT d.id, d.name, d.original_name, d.mime_type, d.file_size,
            d.created_at, d.updated_at,
            to_char(COALESCE(d.escala_ref, d.created_at), 'YYYY-MM') AS referencia,
            u.display_name AS uploaded_by_name
     FROM documents d
     LEFT JOIN users u ON d.uploaded_by = u.id
     WHERE d.folder_id = $1 AND d.archived_at IS NULL
     ORDER BY d.name`,
    [folder.id]
  );
  return { folder, documents: docs.rows };
}

// GET /api/public/escala — documentos da Escala no site público (exige login MV)
export async function getEscalaPublic(req, res) {
  try {
    const { folder, documents } = await loadEscalaDocs();
    if (!folder) return res.status(404).json({ error: "Pasta Escala não encontrada" });
    return res.json({
      folder: { id: folder.id, name: folder.name },
      documents: documents.map(({ uploaded_by_name, ...d }) => d),
      mv: mvPublic(getMvSession(req)),
    });
  } catch (err) {
    console.error("[Escala] Public list error:", err.message);
    return res.status(500).json({ error: "Erro ao carregar a Escala" });
  }
}

// GET /api/escala — painel (Secretaria / TI): documentos sem login MV
export async function getEscala(req, res) {
  try {
    const { folder, documents } = await loadEscalaDocs();
    if (!folder) return res.status(404).json({ error: "Pasta Escala não encontrada" });
    const user = req.session.user;
    return res.json({
      folder,
      documents,
      canDelete: UPLOAD_ROLES.includes(user?.role),
      canUpload: UPLOAD_ROLES.includes(user?.role),
    });
  } catch (err) {
    console.error("[Escala] List error:", err.message);
    return res.status(500).json({ error: "Erro ao carregar a Escala" });
  }
}

async function streamEscalaDocument(req, res, { log, activeOnly }) {
  const { id } = req.params;

  try {
    const folder = await getEscalaFolder();
    const result = await query(
      `SELECT id, original_name, mime_type, storage_path, folder_id, archived_at FROM documents WHERE id = $1`,
      [id]
    );
    const doc = result.rows[0];

    if (!doc || !folder || String(doc.folder_id) !== String(folder.id) || (activeOnly && doc.archived_at)) {
      return res.status(404).json({ error: "Documento não encontrado na Escala" });
    }

    const filePath = path.join(UPLOAD_DIR, doc.storage_path);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "Arquivo não encontrado no servidor" });
    }

    const inline = req.query.inline === "1";
    if (log) {
      await logEscala(req, inline ? "visualizacao" : "download", {
        documentId: doc.id,
        documentName: doc.original_name,
      });
    }

    res.setHeader("Content-Type", doc.mime_type || "application/pdf");
    res.setHeader("Content-Disposition", contentDisposition(inline ? "inline" : "attachment", doc.original_name));
    res.setHeader("Cache-Control", "no-store");

    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    console.error("[Escala] Download error:", err.message);
    return res.status(500).json({ error: "Erro ao baixar documento" });
  }
}

// GET /api/public/escala/documents/:id/download[?inline=1] — site público, exige login MV; registra no log
export function downloadEscalaPublic(req, res) {
  return streamEscalaDocument(req, res, { log: true, activeOnly: true });
}

// GET /api/escala/documents/:id/download[?inline=1] — painel (Secretaria / TI)
export function downloadEscalaPanel(req, res) {
  return streamEscalaDocument(req, res, { log: false });
}

// GET /api/escala/historico — escalas substituídas (arquivadas), por ano/mês
export async function getEscalaHistorico(req, res) {
  try {
    const folder = await getEscalaFolder();
    if (!folder) return res.json({ documents: [], canDelete: false });
    const r = await query(
      `SELECT d.id, d.name, d.original_name, d.file_size, d.created_at, d.archived_at,
              to_char(COALESCE(d.escala_ref, d.created_at), 'YYYY-MM') AS referencia,
              u.display_name AS uploaded_by_name
       FROM documents d
       LEFT JOIN users u ON d.uploaded_by = u.id
       WHERE d.folder_id = $1 AND d.archived_at IS NOT NULL
       ORDER BY COALESCE(d.escala_ref, d.created_at) DESC, d.name`,
      [folder.id]
    );
    return res.json({ documents: r.rows, canDelete: UPLOAD_ROLES.includes(req.session.user?.role) });
  } catch (err) {
    console.error("[Escala] Historico error:", err.message);
    return res.status(500).json({ error: "Erro ao carregar o histórico" });
  }
}

// POST /api/escala/upload — um ou mais PDFs (campo "files")
export async function uploadEscala(req, res) {
  const user = req.session.user;
  const files = req.files || [];

  if (files.length === 0) {
    return res.status(400).json({ error: "Nenhum arquivo PDF enviado" });
  }

  // Confere a assinatura real do arquivo (não confia só na extensão)
  const invalid = files.filter((f) => !isRealPdf(f.path));
  if (invalid.length > 0) {
    files.forEach((f) => removeFile(f.path));
    return res.status(400).json({
      error: `Arquivo(s) não são PDF válidos: ${invalid.map((f) => f.originalname).join(", ")}`,
    });
  }

  // Mês de referência (YYYY-MM) e se substitui a escala atual
  const referencia = String(req.body?.referencia || "").trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(referencia)) {
    files.forEach((f) => removeFile(f.path));
    return res.status(400).json({ error: "Informe o mês de referência da escala" });
  }
  const substituir = req.body?.substituir === "true";

  try {
    const folder = await getEscalaFolder();
    if (!folder) {
      files.forEach((f) => removeFile(f.path));
      return res.status(404).json({ error: "Pasta Escala não encontrada" });
    }

    const inserted = [];
    let arquivados = 0;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      // Substituição: a escala atual vai para o Histórico (mês/ano dela)
      if (substituir) {
        const arch = await client.query(
          `UPDATE documents
              SET archived_at = NOW(),
                  escala_ref = COALESCE(escala_ref, date_trunc('month', created_at)::date)
            WHERE folder_id = $1 AND archived_at IS NULL`,
          [folder.id]
        );
        arquivados = arch.rowCount;
      }

      for (const file of files) {
        const storagePath = path.relative(UPLOAD_DIR, file.path);
        const result = await client.query(
          `INSERT INTO documents (name, original_name, mime_type, file_size, storage_path, folder_id, department, is_public, uploaded_by, escala_ref)
           VALUES ($1, $2, 'application/pdf', $3, $4, $5, $6, FALSE, $7, $8::date)
           RETURNING id, name, original_name, file_size, created_at`,
          [file.originalname, file.originalname, file.size, storagePath, folder.id, folder.department, user.id, `${referencia}-01`]
        );
        inserted.push(result.rows[0]);
      }

      await client.query("COMMIT");
    } catch (txErr) {
      await client.query("ROLLBACK").catch(() => {});
      files.forEach((f) => removeFile(f.path));
      throw txErr;
    } finally {
      client.release();
    }

    if (substituir) {
      await recordAccess(user.id, user.username, "escala.substituicao", req, { arquivados, referencia });
      await logEscala(req, "substituicao", {
        documentName: `${arquivados} arquivo(s) movido(s) para o Histórico`,
      });
    }

    for (const doc of inserted) {
      await recordAccess(user.id, user.username, "escala.upload", req, {
        documentId: doc.id,
        fileName: doc.original_name,
        referencia,
      });
      await logEscala(req, "upload", { documentId: doc.id, documentName: doc.original_name });
    }

    return res.status(201).json({ uploaded: inserted.length, archived: arquivados, documents: inserted });
  } catch (err) {
    console.error("[Escala] Upload error:", err.message);
    return res.status(500).json({ error: "Erro ao salvar PDF(s) da Escala" });
  }
}

// ─── Log de acessos (painel da Secretaria) ──────────────────

const ACTIONS = ["login", "login_falha", "visualizacao", "download", "upload", "substituicao", "logout"];

function buildLogFilters(q) {
  const where = [];
  const params = [];

  if (q.de) {
    params.push(q.de);
    where.push(`l.created_at >= ($${params.length}::date AT TIME ZONE 'America/Belem')`);
  }
  if (q.ate) {
    params.push(q.ate);
    where.push(`l.created_at < (($${params.length}::date + 1) AT TIME ZONE 'America/Belem')`);
  }
  if (q.usuario) {
    params.push(`%${String(q.usuario).trim()}%`);
    where.push(`(l.cd_usuario_mv ILIKE $${params.length} OR l.nm_usuario_mv ILIKE $${params.length})`);
  }
  if (q.acao && ACTIONS.includes(q.acao)) {
    params.push(q.acao);
    where.push(`l.action = $${params.length}`);
  }

  return { clause: where.length ? `WHERE ${where.join(" AND ")}` : "", params };
}

function validDate(v) {
  return !v || /^\d{4}-\d{2}-\d{2}$/.test(String(v));
}

// GET /api/escala/acessos?de=YYYY-MM-DD&ate=YYYY-MM-DD&usuario=&acao=
export async function listAccessLogs(req, res) {
  if (!validDate(req.query.de) || !validDate(req.query.ate)) {
    return res.status(400).json({ error: "Data inválida" });
  }

  try {
    const { clause, params } = buildLogFilters(req.query);
    const result = await query(
      `SELECT l.id, l.action, l.cd_usuario_mv, l.nm_usuario_mv, l.intranet_username,
              l.document_name, l.ip_address, l.created_at
       FROM escala_access_logs l
       ${clause}
       ORDER BY l.created_at DESC
       LIMIT 1000`,
      params
    );

    const resumo = await query(
      `SELECT l.action, COUNT(*)::int AS total
       FROM escala_access_logs l
       ${clause}
       GROUP BY l.action`,
      params
    );

    return res.json({ logs: result.rows, resumo: resumo.rows });
  } catch (err) {
    console.error("[Escala] Logs error:", err.message);
    return res.status(500).json({ error: "Erro ao carregar acessos" });
  }
}

function csvCell(v) {
  const s = String(v ?? "");
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const ACTION_LABEL = {
  login: "Login",
  login_falha: "Login com falha",
  visualizacao: "Visualização",
  download: "Download",
  upload: "Envio",
  substituicao: "Substituição",
  logout: "Saída",
};

// GET /api/escala/acessos.csv — mesmos filtros; CSV com ; (abre direto no Excel)
export async function exportAccessLogsCsv(req, res) {
  if (!validDate(req.query.de) || !validDate(req.query.ate)) {
    return res.status(400).json({ error: "Data inválida" });
  }

  try {
    const { clause, params } = buildLogFilters(req.query);
    const result = await query(
      `SELECT to_char(l.created_at AT TIME ZONE 'America/Belem', 'DD/MM/YYYY HH24:MI:SS') AS data_hora,
              l.action, l.cd_usuario_mv, l.nm_usuario_mv, l.intranet_username,
              l.document_name, l.ip_address
       FROM escala_access_logs l
       ${clause}
       ORDER BY l.created_at DESC
       LIMIT 50000`,
      params
    );

    const header = ["Data/Hora", "Ação", "Usuário MV", "Nome MV", "Usuário Intranet", "Documento", "IP"];
    const lines = [header.join(";")];
    for (const r of result.rows) {
      lines.push(
        [
          r.data_hora,
          ACTION_LABEL[r.action] || r.action,
          r.cd_usuario_mv,
          r.nm_usuario_mv,
          r.intranet_username,
          r.document_name,
          r.ip_address,
        ]
          .map(csvCell)
          .join(";")
      );
    }

    const user = req.session.user;
    await recordAccess(user.id, user.username, "escala.export_logs", req, { linhas: result.rows.length });

    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="acessos-escala-${stamp}.csv"`);
    return res.send("\uFEFF" + lines.join("\r\n"));
  } catch (err) {
    console.error("[Escala] CSV error:", err.message);
    return res.status(500).json({ error: "Erro ao exportar acessos" });
  }
}
