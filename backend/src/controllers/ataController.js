import path from "path";
import fs from "fs";
import { v4 as uuidv4 } from "uuid";
import { query } from "../config/database.js";
import { getComissoesFolder, resolveFolder, logComissoes } from "./comissoesController.js";
import { gerarAtaPdf } from "../services/ataPdfService.js";

// ─────────────────────────────────────────────────────────────
// Ata de Reunião (modelo FOR_ASQL.01) escrita direto na intranet,
// dentro de Comissões Hospitalares. Rascunhos + PDF final salvo
// na subpasta escolhida.
// ─────────────────────────────────────────────────────────────

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

const LIMITES = {
  pauta: 2000,
  local: 300,
  data: 10,
  horario: 60,
  setores: 2000,
  desenvolvimento: 50000,
  deliberacoes: 20000,
  pendencias: 20000,
};

function limparAta(dados) {
  const src = dados && typeof dados === "object" ? dados : {};
  const ata = {};
  for (const [k, max] of Object.entries(LIMITES)) ata[k] = String(src[k] ?? "").slice(0, max);
  if (ata.data && !/^\d{4}-\d{2}-\d{2}$/.test(ata.data)) ata.data = "";
  const parts = Array.isArray(src.participantes) ? src.participantes : [];
  ata.participantes = parts.slice(0, 80).map((p) => ({
    nome: String(p?.nome ?? "").slice(0, 120),
    cargo: String(p?.cargo ?? "").slice(0, 80),
    setor: String(p?.setor ?? "").slice(0, 40),
  }));
  return ata;
}

function tituloAta(ata) {
  return ata.pauta.replace(/\s+/g, " ").trim().slice(0, 150) || "Ata sem pauta";
}

function nomeArquivo(ata) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ata.data);
  const data = m ? m[3] + "-" + m[2] + "-" + m[1] : "sem data";
  const pauta = ata.pauta
    .replace(/\s+/g, " ")
    .replace(/[\\/:*?"<>|]/g, "")
    .trim()
    .slice(0, 70);
  return "Ata de Reunião - " + data + (pauta ? " - " + pauta : "") + ".pdf";
}

// Destino precisa ser uma subpasta de Comissões Hospitalares (a raiz não recebe arquivos)
async function pastaDestino(folderId) {
  if (!folderId) return null;
  const { root, folder } = await resolveFolder(folderId);
  if (!root || !folder || String(folder.id) === String(root.id)) return null;
  return folder;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function erro(res, err, msg) {
  console.error("[Ata]", msg, err?.message || err);
  return res.status(500).json({ error: msg });
}

// GET /api/public/comissoes/pastas — subpastas (com caminho) para escolher onde salvar
export async function listarPastas(req, res) {
  try {
    const root = await getComissoesFolder();
    if (!root) return res.json({ pastas: [] });
    const r = await query(
      "WITH RECURSIVE tree AS (" +
        " SELECT id, parent_id, name::text AS caminho FROM folders WHERE parent_id = $1" +
        " UNION ALL" +
        " SELECT f.id, f.parent_id, t.caminho || ' / ' || f.name FROM folders f JOIN tree t ON f.parent_id = t.id" +
        ") SELECT id, caminho FROM tree ORDER BY caminho",
      [root.id]
    );
    return res.json({ pastas: r.rows });
  } catch (err) {
    return erro(res, err, "Erro ao listar as subpastas");
  }
}

// GET /api/public/comissoes/atas/rascunhos
export async function listarRascunhos(req, res) {
  try {
    const r = await query(
      "SELECT r.id, r.titulo, r.folder_id, r.created_at, r.updated_at, f.name AS pasta" +
        " FROM comissoes_atas_rascunhos r LEFT JOIN folders f ON f.id = r.folder_id" +
        " ORDER BY r.updated_at DESC LIMIT 200"
    );
    return res.json({ rascunhos: r.rows });
  } catch (err) {
    return erro(res, err, "Erro ao listar os rascunhos");
  }
}

// GET /api/public/comissoes/atas/rascunhos/:id
export async function obterRascunho(req, res) {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: "Rascunho não encontrado" });
  try {
    const r = await query(
      "SELECT id, titulo, folder_id, dados, updated_at FROM comissoes_atas_rascunhos WHERE id = $1",
      [req.params.id]
    );
    if (!r.rows[0]) return res.status(404).json({ error: "Rascunho não encontrado" });
    return res.json({ rascunho: r.rows[0] });
  } catch (err) {
    return erro(res, err, "Erro ao abrir o rascunho");
  }
}

// POST /api/public/comissoes/atas/rascunhos  (novo)
// PUT  /api/public/comissoes/atas/rascunhos/:id  (atualiza)
export async function salvarRascunho(req, res) {
  try {
    const ata = limparAta(req.body?.dados);
    const pasta = await pastaDestino(req.body?.folder_id);
    const folderId = pasta ? pasta.id : null;
    const titulo = tituloAta(ata);
    let r;

    if (req.params.id) {
      if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: "Rascunho não encontrado" });
      r = await query(
        "UPDATE comissoes_atas_rascunhos SET titulo = $2, folder_id = $3, dados = $4, updated_at = NOW()" +
          " WHERE id = $1 RETURNING id, titulo, folder_id, updated_at",
        [req.params.id, titulo, folderId, JSON.stringify(ata)]
      );
      if (!r.rows[0]) return res.status(404).json({ error: "Rascunho não encontrado" });
    } else {
      r = await query(
        "INSERT INTO comissoes_atas_rascunhos (titulo, folder_id, dados) VALUES ($1, $2, $3)" +
          " RETURNING id, titulo, folder_id, updated_at",
        [titulo, folderId, JSON.stringify(ata)]
      );
    }

    await logComissoes(req, "rascunho_ata", { documentName: titulo });
    return res.json({ rascunho: r.rows[0] });
  } catch (err) {
    return erro(res, err, "Erro ao salvar o rascunho");
  }
}

// DELETE /api/public/comissoes/atas/rascunhos/:id
export async function excluirRascunho(req, res) {
  if (!UUID_RE.test(req.params.id)) return res.status(404).json({ error: "Rascunho não encontrado" });
  try {
    const r = await query("DELETE FROM comissoes_atas_rascunhos WHERE id = $1 RETURNING titulo", [req.params.id]);
    if (!r.rows[0]) return res.status(404).json({ error: "Rascunho não encontrado" });
    await logComissoes(req, "rascunho_excluido", { documentName: r.rows[0].titulo });
    return res.json({ message: "Rascunho excluído" });
  } catch (err) {
    return erro(res, err, "Erro ao excluir o rascunho");
  }
}

// POST /api/public/comissoes/atas/finalizar { dados, folder_id, rascunho_id? }
// Gera o PDF no modelo FOR_ASQL.01 e salva na subpasta escolhida
export async function finalizarAta(req, res) {
  const ata = limparAta(req.body?.dados);

  if (!ata.pauta.trim()) return res.status(400).json({ error: "Preencha a pauta da reunião" });
  if (!ata.data) return res.status(400).json({ error: "Preencha a data da reunião" });

  let filePath = null;
  try {
    const pasta = await pastaDestino(req.body?.folder_id);
    if (!pasta) return res.status(400).json({ error: "Escolha a subpasta onde a ata será salva" });

    const storageName = uuidv4() + ".pdf";
    filePath = path.join(UPLOAD_DIR, storageName);
    await gerarAtaPdf(ata, filePath);
    const size = fs.statSync(filePath).size;
    const nome = nomeArquivo(ata);

    const r = await query(
      "INSERT INTO documents (name, original_name, mime_type, file_size, storage_path, folder_id, department, is_public, uploaded_by)" +
        " VALUES ($1, $2, 'application/pdf', $3, $4, $5, $6, FALSE, $7)" +
        " RETURNING id, name, original_name, mime_type, file_size, created_at",
      [nome, nome, size, storageName, pasta.id, pasta.department, req.session?.user?.id || null]
    );

    if (UUID_RE.test(String(req.body?.rascunho_id || ""))) {
      await query("DELETE FROM comissoes_atas_rascunhos WHERE id = $1", [req.body.rascunho_id]).catch(() => {});
    }

    await logComissoes(req, "ata_finalizada", { documentId: r.rows[0].id, documentName: nome });
    return res.status(201).json({ document: r.rows[0], pasta: { id: pasta.id, name: pasta.name } });
  } catch (err) {
    if (filePath) {
      try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } catch {
        /* ignora */
      }
    }
    return erro(res, err, "Erro ao gerar o PDF da ata");
  }
}
