import { query } from "../config/database.js";
import { recordAccess } from "../services/logService.js";
import path from "path";
import { contentDisposition } from "../utils/contentDisposition.js";
import fs from "fs";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

// Perfis com gestão completa de documentos e pastas (criar/excluir)
function canManageAll(user) {
  return ["admin", "qualidade", "rh", "secretaria"].includes(user?.role);
}

// Só o TI (admin) exclui pastas protegidas e os documentos dentro delas
export function isAdmin(user) {
  return user?.role === "admin";
}

// Pasta é protegida se ela OU qualquer pasta acima dela tiver is_locked = TRUE
export async function isFolderProtected(folderId) {
  if (!folderId) return false;
  const result = await query(
    `WITH RECURSIVE up AS (
       SELECT id, parent_id, is_locked FROM folders WHERE id = $1
       UNION ALL
       SELECT f.id, f.parent_id, f.is_locked FROM folders f JOIN up ON f.id = up.parent_id
     )
     SELECT EXISTS (SELECT 1 FROM up WHERE is_locked = TRUE) AS protected`,
    [folderId]
  );
  return Boolean(result.rows[0]?.protected);
}

// Pasta não pode ser excluída se ela, um ancestral ou uma subpasta for protegida
async function folderTreeHasLock(folderId) {
  if (await isFolderProtected(folderId)) return true;
  const result = await query(
    `WITH RECURSIVE down AS (
       SELECT id, is_locked FROM folders WHERE id = $1
       UNION ALL
       SELECT f.id, f.is_locked FROM folders f JOIN down d ON f.parent_id = d.id
     )
     SELECT EXISTS (SELECT 1 FROM down WHERE is_locked = TRUE) AS locked`,
    [folderId]
  );
  return Boolean(result.rows[0]?.locked);
}

const LOCKED_TREE_CTE = `WITH RECURSIVE locked AS (
       SELECT id FROM folders WHERE is_locked = TRUE
       UNION ALL
       SELECT f.id FROM folders f JOIN locked l ON f.parent_id = l.id
     )`;

// Documentos de pastas protegidas (Escala) só são acessados pela página Escala (login MV)
const NOT_LOCKED = `(d.folder_id IS NULL OR d.folder_id NOT IN (SELECT id FROM locked))`;

function removeUploadedFile(file) {
  try {
    if (file?.path && fs.existsSync(file.path)) fs.unlinkSync(file.path);
  } catch {
    /* ignora */
  }
}

// 🔥 ROTA PÚBLICA — lista apenas documentos com is_public = TRUE (sem autenticação)
export async function listDocumentsPublic(req, res) {
  try {
    const result = await query(
      `${LOCKED_TREE_CTE}
       SELECT d.id, d.name, d.original_name, d.mime_type, d.file_size,
              d.department, d.is_public, d.created_at, d.updated_at,
              f.name AS folder_name, f.id AS folder_id,
              u.display_name AS uploaded_by_name
       FROM documents d
       LEFT JOIN folders f ON d.folder_id = f.id
       LEFT JOIN users u ON d.uploaded_by = u.id
       WHERE d.is_public = TRUE AND ${NOT_LOCKED}
       ORDER BY d.updated_at DESC`
    );

    return res.json(result.rows);
  } catch (err) {
    console.error("[Docs] Public list error:", err.message);
    return res.status(500).json({ error: "Erro ao listar documentos públicos" });
  }
}

export async function listDocuments(req, res) {
  try {
    const user = req.session.user;
    let filterClause;
    const params = [];

    if (canManageAll(user)) {
      filterClause = "1=1";
    } else {
      filterClause = `(d.is_public = TRUE OR d.department = $1 OR d.department = 'Geral')`;
      params.push(user.department);
    }

    const result = await query(
      `${LOCKED_TREE_CTE}
       SELECT d.id, d.name, d.original_name, d.mime_type, d.file_size,
              d.department, d.is_public, d.created_at, d.updated_at,
              f.name AS folder_name, f.id AS folder_id,
              u.display_name AS uploaded_by_name
       FROM documents d
       LEFT JOIN folders f ON d.folder_id = f.id
       LEFT JOIN users u ON d.uploaded_by = u.id
       WHERE ${filterClause} AND ${NOT_LOCKED}
       ORDER BY d.updated_at DESC`,
      params
    );

    return res.json(result.rows);
  } catch (err) {
    console.error("[Docs] List error:", err.message);
    return res.status(500).json({ error: "Erro ao listar documentos" });
  }
}

export async function uploadDocument(req, res) {
  const user = req.session.user;

  if (!canManageAll(user)) {
    removeUploadedFile(req.file);
    return res.status(403).json({ error: "Sem permissão para enviar documentos" });
  }

  if (!req.file) {
    return res.status(400).json({ error: "Nenhum arquivo enviado" });
  }

  const { folder_id, department, is_public } = req.body;
  const file = req.file;

  try {
    // Pastas protegidas (ex.: Escala): envio somente pela página Escala
    if (folder_id && (await isFolderProtected(folder_id))) {
      removeUploadedFile(file);
      return res.status(400).json({ error: "Envie os PDFs da Escala pela página Escala" });
    }

    const storagePath = path.relative(UPLOAD_DIR, file.path);

    const result = await query(
      `INSERT INTO documents (name, original_name, mime_type, file_size, storage_path, folder_id, department, is_public, uploaded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        file.originalname,
        file.originalname,
        file.mimetype,
        file.size,
        storagePath,
        folder_id || null,
        department || "Geral",
        is_public === "true" || is_public === true,
        user.id,
      ]
    );

    await recordAccess(user.id, user.username, "document.upload", req, {
      documentId: result.rows[0].id,
      fileName: file.originalname,
    });

    return res.status(201).json(result.rows[0]);
  } catch (err) {
    removeUploadedFile(file);
    console.error("[Docs] Upload error:", err.message);
    return res.status(500).json({ error: "Erro ao salvar documento" });
  }
}

// 🔥 Download público para documentos marcados como is_public
// Download privado para documentos internos (exige sessão)
// ?inline=1 abre o arquivo no navegador (útil para PDF) em vez de baixar
export async function downloadDocument(req, res) {
  const { id } = req.params;

  try {
    const result = await query(
      `SELECT d.*, f.name AS folder_name
       FROM documents d
       LEFT JOIN folders f ON d.folder_id = f.id
       WHERE d.id = $1`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Documento não encontrado" });
    }

    const doc = result.rows[0];
    const user = req.session?.user;

    // Documentos de pasta protegida (Escala): só pela página Escala, com login MV
    if (await isFolderProtected(doc.folder_id)) {
      return res.status(403).json({
        error: "Este documento só pode ser acessado pela página Escala (login MV)",
        code: "ESCALA_USE_PAGE",
      });
    }

    // Se o documento NÃO é público, exigir autenticação
    if (!doc.is_public) {
      if (!user) {
        return res.status(401).json({ error: "Autenticação necessária" });
      }

      if (!canManageAll(user) && doc.department !== user.department && doc.department !== "Geral") {
        return res.status(403).json({ error: "Acesso negado a este documento" });
      }
    }

    const filePath = path.join(UPLOAD_DIR, doc.storage_path);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "Arquivo não encontrado no servidor" });
    }

    if (user) {
      await recordAccess(user.id, user.username, "document.download", req, {
        documentId: id,
      });
    }

    const inline = req.query.inline === "1";
    res.setHeader("Content-Type", doc.mime_type);
    res.setHeader("Content-Disposition", contentDisposition(inline ? "inline" : "attachment", doc.original_name));

    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    console.error("[Docs] Download error:", err.message);
    return res.status(500).json({ error: "Erro ao baixar documento" });
  }
}

export async function deleteDocument(req, res) {
  const user = req.session.user;

  if (!canManageAll(user)) {
    return res.status(403).json({ error: "Sem permissão para excluir documentos" });
  }

  const { id } = req.params;

  try {
    const found = await query(`SELECT folder_id FROM documents WHERE id = $1`, [id]);

    if (found.rows.length === 0) {
      return res.status(404).json({ error: "Documento não encontrado" });
    }

    // Documentos em pasta protegida (Escala): TI e Secretaria excluem; a pasta em si só o TI
    if (!["admin", "secretaria"].includes(user?.role) && (await isFolderProtected(found.rows[0].folder_id))) {
      return res.status(403).json({ error: "Somente o TI ou a Secretaria podem excluir documentos desta pasta" });
    }

    const result = await query(
      `DELETE FROM documents WHERE id = $1 RETURNING storage_path, original_name`,
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Documento não encontrado" });
    }

    const filePath = path.join(UPLOAD_DIR, result.rows[0].storage_path);

    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    await recordAccess(user.id, user.username, "document.delete", req, {
      documentId: id,
      fileName: result.rows[0].original_name,
    });

    return res.json({ message: "Documento excluído" });
  } catch (err) {
    console.error("[Docs] Delete error:", err.message);
    return res.status(500).json({ error: "Erro ao excluir documento" });
  }
}

export async function listFoldersPublic(req, res) {
  try {
    const result = await query(
      `SELECT id, name, department, parent_id, is_locked, system_key, created_at FROM folders ORDER BY name`
    );
    return res.json(result.rows);
  } catch (err) {
    console.error("[Docs] Public folder list error:", err.message);
    return res.status(500).json({ error: "Erro ao listar pastas públicas" });
  }
}

export async function listFolders(req, res) {
  try {
    const result = await query(
      `SELECT id, name, department, parent_id, is_locked, system_key, created_at
       FROM folders ORDER BY name`
    );
    return res.json(result.rows);
  } catch (err) {
    console.error("[Docs] Folder list error:", err.message);
    return res.status(500).json({ error: "Erro ao listar pastas" });
  }
}

export async function createFolder(req, res) {
  const user = req.session.user;

  // Admin (TI), Qualidade, RH e Secretaria podem criar pastas raiz (setores) e subpastas
  if (!canManageAll(user)) {
    return res.status(403).json({ error: "Sem permissão para criar pasta" });
  }

  const { name, department, parent_id } = req.body;

  if (!name?.trim()) {
    return res.status(400).json({ error: "Nome da pasta é obrigatório" });
  }

  try {
    const result = await query(
      `INSERT INTO folders (name, department, parent_id, created_by)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [name.trim(), department || "Geral", parent_id || null, user.id]
    );

    await recordAccess(user.id, user.username, "folder.create", req, {
      folderId: result.rows[0].id,
      folderName: result.rows[0].name,
    });

    return res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error("[Docs] Folder create error:", err.message);
    return res.status(500).json({ error: "Erro ao criar pasta" });
  }
}

export async function deleteFolder(req, res) {
  const user = req.session.user;

  // Admin (TI), Qualidade, RH e Secretaria podem excluir pastas (exceto protegidas)
  if (!canManageAll(user)) {
    return res.status(403).json({ error: "Sem permissão para excluir pastas" });
  }

  const { id } = req.params;

  try {
    const exists = await query(`SELECT id FROM folders WHERE id = $1`, [id]);

    if (exists.rows.length === 0) {
      return res.status(404).json({ error: "Pasta não encontrada" });
    }

    // Pastas protegidas (ex.: Escala): somente o TI exclui
    if (!isAdmin(user) && (await folderTreeHasLock(id))) {
      return res.status(403).json({ error: "Pasta protegida — somente o TI pode excluí-la" });
    }

    // documents.folder_id é ON DELETE SET NULL (não CASCADE), então os documentos
    // desta pasta e de TODAS as subpastas são removidos explicitamente aqui
    const docs = await query(
      `WITH RECURSIVE tree AS (
         SELECT id FROM folders WHERE id = $1
         UNION ALL
         SELECT f.id FROM folders f JOIN tree t ON f.parent_id = t.id
       )
       DELETE FROM documents
       WHERE folder_id IN (SELECT id FROM tree)
       RETURNING storage_path`,
      [id]
    );

    // O CASCADE em folders.parent_id cuida das subpastas
    const result = await query(
      `DELETE FROM folders WHERE id = $1 RETURNING name`, [id]
    );

    for (const doc of docs.rows) {
      if (!doc.storage_path) continue;
      const filePath = path.join(UPLOAD_DIR, doc.storage_path);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    }

    const folderName = result.rows[0]?.name || "";

    await recordAccess(user.id, user.username, "folder.delete", req, {
      folderId: id,
      folderName,
      documentsRemoved: docs.rows.length,
    });

    return res.json({ message: `Pasta "${folderName}" excluída` });
  } catch (err) {
    console.error("[Docs] Folder delete error:", err.message);
    return res.status(500).json({ error: "Erro ao excluir pasta" });
  }
}
