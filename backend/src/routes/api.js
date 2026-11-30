import { Router } from "express";
import multer from "multer";
import path from "path";
import { v4 as uuidv4 } from "uuid";

import { requireAuth, requireRole } from "../middleware/auth.js";

import { login, logout, currentUser } from "../controllers/authController.js";

import {
  listNotices,
  createNotice,
  updateNotice,
  deleteNotice,
} from "../controllers/noticeController.js";

import {
  listDocuments,
  listDocumentsPublic,
  uploadDocument,
  downloadDocument,
  deleteDocument,
  listFolders,
  listFoldersPublic,
  createFolder,
  deleteFolder,
} from "../controllers/documentController.js";

import {
  requireEscalaMv,
  mvStatus,
  mvLogin,
  mvLogout,
  getEscalaPublic,
  getEscala,
  getEscalaHistorico,
  uploadEscala,
  downloadEscalaPublic,
  downloadEscalaPanel,
  listAccessLogs,
  exportAccessLogsCsv,
} from "../controllers/escalaController.js";

import {
  requireComissoes,
  comissoesStatus,
  comissoesLogin,
  comissoesLogout,
  getComissoes,
  downloadComissoes,
  uploadComissoes,
  deleteComissoes,
  COMISSOES_EXTENSIONS,
} from "../controllers/comissoesController.js";

import {
  listarPastas,
  listarRascunhos,
  obterRascunho,
  salvarRascunho,
  excluirRascunho,
  finalizarAta,
} from "../controllers/ataController.js";

import {
  listDirectoryPublic,
  listDirectory,
  createMember,
  updateMember,
  deleteMember,
} from "../controllers/directoryController.js";

import { dashboardStats, getAccessLogs } from "../controllers/adminController.js";

import {
  listIndicatorsPublic,
  listIndicators,
  createIndicator,
  updateIndicator,
  deleteIndicator,
  reorderIndicators,
} from "../controllers/indicatorController.js";

import {
  listBannersPublic,
  listBanners,
  createBanner,
  updateBanner,
  deleteBanner,

  listShortcutsPublic,
  listShortcuts,
  createShortcut,
  updateShortcut,
  deleteShortcut,
  reorderShortcuts,

  listBlocksPublic,
  listBlocks,
  createBlock,
  updateBlock,
  deleteBlock,
  reorderBlocks,

  listChartsPublic,
  listCharts,
  createChart,
  updateChart,
  deleteChart,
  reorderCharts,
} from "../controllers/cmsController.js";

import {
  listMissionPublic,
  listMission,
  createMissionItem,
  updateMissionItem,
  deleteMissionItem,
  reorderMission,
} from "../controllers/missionController.js";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

// O multer (busboy) lê o nome do arquivo como Latin1, o que gera "Ã§Ã£o" no lugar de "ção".
// Converte para UTF-8 antes de salvar (só quando a conversão é válida).
function fixFileName(file) {
  const name = String(file.originalname || "");
  if (!/[\u0080-\u00ff]/.test(name) || /[^\u0000-\u00ff]/.test(name)) return;
  const utf8 = Buffer.from(name, "latin1").toString("utf8");
  if (!utf8.includes("\uFFFD")) file.originalname = utf8;
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => cb(null, `${uuidv4()}${path.extname(file.originalname)}`),
});

const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    fixFileName(file);
    const blocked = [".exe", ".bat", ".cmd", ".sh", ".ps1"];
    const ext = path.extname(file.originalname).toLowerCase();
    if (blocked.includes(ext)) return cb(new Error("Tipo de arquivo não permitido"));
    cb(null, true);
  },
});

// Upload exclusivo de PDF (página Escala) — até 100 arquivos / 2GB por envio
const uploadPdf = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 * 1024, files: 100 },
  fileFilter: (req, file, cb) => {
    fixFileName(file);
    const ext = path.extname(file.originalname).toLowerCase();
    const isPdf = ext === ".pdf" && /pdf/i.test(file.mimetype || "");
    if (!isPdf) return cb(new Error(`Somente PDF é permitido (${file.originalname})`));
    cb(null, true);
  },
});

// Converte erros do multer em 400/413 com mensagem amigável
function handlePdfUpload(req, res, next) {
  uploadPdf.array("files", 100)(req, res, (err) => {
    if (!err) return next();
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ error: "Arquivo excede o limite de 2GB" });
    }
    if (err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE") {
      return res.status(400).json({ error: "Envie no máximo 100 PDFs por vez" });
    }
    return res.status(400).json({ error: err.message || "Falha no upload" });
  });
}

// Upload da pasta Comissões (site público, login Diretoria Técnica) — até 50 arquivos / 500MB cada
const uploadComissoesFiles = multer({
  storage,
  limits: { fileSize: 500 * 1024 * 1024, files: 50 },
  fileFilter: (req, file, cb) => {
    fixFileName(file);
    const ext = path.extname(file.originalname).toLowerCase();
    if (!COMISSOES_EXTENSIONS.includes(ext)) {
      return cb(new Error(`Tipo de arquivo não permitido (${file.originalname})`));
    }
    cb(null, true);
  },
});

function handleComissoesUpload(req, res, next) {
  uploadComissoesFiles.array("files", 50)(req, res, (err) => {
    if (!err) return next();
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ error: "Arquivo excede o limite de 500MB" });
    }
    if (err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE") {
      return res.status(400).json({ error: "Envie no máximo 50 arquivos por vez" });
    }
    return res.status(400).json({ error: err.message || "Falha no upload" });
  });
}

const router = Router();

router.post("/auth/login", login);
router.post("/auth/logout", logout);
router.get("/auth/me", currentUser);

router.get("/notices", requireAuth, listNotices);
router.post("/notices", requireAuth, requireRole("admin", "manager"), createNotice);
router.put("/notices/:id", requireAuth, requireRole("admin", "manager"), updateNotice);
router.delete("/notices/:id", requireAuth, requireRole("admin", "manager"), deleteNotice);

router.get("/documents", requireAuth, listDocuments);
router.get("/documents/public", listDocumentsPublic);
router.post("/documents/upload", requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), upload.single("file"), uploadDocument);
router.get("/documents/:id/download", downloadDocument);
router.delete("/documents/:id", requireAuth, requireRole("admin", "qualidade", "rh", "secretaria"), deleteDocument);

router.get("/folders/public", listFoldersPublic);
router.get("/folders", requireAuth, listFolders);
router.post("/folders", requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), createFolder);
router.delete("/folders/:id", requireAuth, requireRole("admin", "qualidade", "rh", "secretaria"), deleteFolder);

// ── Escala — site público (sem login da intranet; exige usuário/senha do MV) ──
router.get("/public/escala/mv/status", mvStatus);
router.post("/public/escala/mv/login", mvLogin);
router.post("/public/escala/mv/logout", mvLogout);
router.get("/public/escala", requireEscalaMv, getEscalaPublic);
router.get("/public/escala/documents/:id/download", requireEscalaMv, downloadEscalaPublic);

// ── Escala — painel (Secretaria envia PDFs e vê acessos; só o TI exclui) ──
router.get("/escala", requireAuth, requireRole("admin", "secretaria"), getEscala);
router.get("/escala/historico", requireAuth, requireRole("admin", "secretaria"), getEscalaHistorico);
router.get("/escala/documents/:id/download", requireAuth, requireRole("admin", "secretaria"), downloadEscalaPanel);
router.post("/escala/upload", requireAuth, requireRole("admin", "secretaria"), handlePdfUpload, uploadEscala);
router.get("/escala/acessos", requireAuth, requireRole("admin", "secretaria"), listAccessLogs);
router.get("/escala/acessos.csv", requireAuth, requireRole("admin", "secretaria"), exportAccessLogsCsv);

// ── Comissões — site público (login Diretoria Técnica; anexa direto na pasta; só o TI exclui) ──
router.get("/public/comissoes/status", comissoesStatus);
router.post("/public/comissoes/login", comissoesLogin);
router.post("/public/comissoes/logout", comissoesLogout);
router.get("/public/comissoes", requireComissoes, getComissoes);
router.get("/public/comissoes/documents/:id/download", requireComissoes, downloadComissoes);
router.post("/public/comissoes/upload", requireComissoes, handleComissoesUpload, uploadComissoes);
router.delete("/public/comissoes/documents/:id", requireAuth, requireRole("admin"), deleteComissoes);

// ── Comissões — Ata de Reunião (FOR_ASQL.01) escrita na intranet: rascunho + PDF na subpasta ──
router.get("/public/comissoes/pastas", requireComissoes, listarPastas);
router.get("/public/comissoes/atas/rascunhos", requireComissoes, listarRascunhos);
router.get("/public/comissoes/atas/rascunhos/:id", requireComissoes, obterRascunho);
router.post("/public/comissoes/atas/rascunhos", requireComissoes, salvarRascunho);
router.put("/public/comissoes/atas/rascunhos/:id", requireComissoes, salvarRascunho);
router.delete("/public/comissoes/atas/rascunhos/:id", requireComissoes, excluirRascunho);
router.post("/public/comissoes/atas/finalizar", requireComissoes, finalizarAta);

router.get("/directory/public", listDirectoryPublic);
router.get("/directory", requireAuth, listDirectory);
router.post("/directory", requireAuth, requireRole("admin", "manager", "rh", "qualidade", "secretaria"), upload.single("photo"), createMember);
router.put("/directory/:id", requireAuth, requireRole("admin", "manager", "rh", "qualidade", "secretaria"), upload.single("photo"), updateMember);
router.delete("/directory/:id", requireAuth, requireRole("admin", "manager", "rh", "qualidade", "secretaria"), deleteMember);

router.get("/dashboard/stats", requireAuth, dashboardStats);
router.get("/admin/logs", requireAuth, requireRole("admin", "manager"), getAccessLogs);

// ── Públicos ──────────────────────────────────────────────────
router.get("/public/banners",    listBannersPublic);
router.get("/public/shortcuts",  listShortcutsPublic);
router.get("/public/blocks",     listBlocksPublic);
router.get("/public/charts",     listChartsPublic);
router.get("/public/indicators", listIndicatorsPublic);
router.get("/public/mission",    listMissionPublic);   // ← NOVO

// ── CMS — Indicadores ────────────────────────────────────────
router.get("/cms/indicators",          requireAuth, requireRole("admin", "manager"), listIndicators);
router.post("/cms/indicators",         requireAuth, requireRole("admin", "manager"), createIndicator);
router.put("/cms/indicators/reorder",  requireAuth, requireRole("admin", "manager"), reorderIndicators);
router.put("/cms/indicators/:id",      requireAuth, requireRole("admin", "manager"), updateIndicator);
router.delete("/cms/indicators/:id",   requireAuth, requireRole("admin", "manager"), deleteIndicator);

// ── CMS — Banners ────────────────────────────────────────────
router.get("/cms/banners",     requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), listBanners);
router.post("/cms/banners",    requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), upload.single("image"), createBanner);
router.put("/cms/banners/:id", requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), upload.single("image"), updateBanner);
router.delete("/cms/banners/:id", requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), deleteBanner);

// ── CMS — Atalhos ─────────────────────────────────────────────
router.get("/cms/shortcuts",          requireAuth, requireRole("admin", "manager"), listShortcuts);
router.post("/cms/shortcuts",         requireAuth, requireRole("admin", "manager"), upload.single("icon_file"), createShortcut);
router.put("/cms/shortcuts/reorder",  requireAuth, requireRole("admin", "manager"), reorderShortcuts);
router.put("/cms/shortcuts/:id",      requireAuth, requireRole("admin", "manager"), upload.single("icon_file"), updateShortcut);
router.delete("/cms/shortcuts/:id",   requireAuth, requireRole("admin", "manager"), deleteShortcut);

// ── CMS — Blocos (Quem Somos) ─────────────────────────────────
router.get("/cms/blocks",         requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), listBlocks);
router.post("/cms/blocks",        requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), upload.single("image"), createBlock);
router.put("/cms/blocks/reorder", requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), reorderBlocks);
router.put("/cms/blocks/:id",     requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), upload.single("image"), updateBlock);
router.delete("/cms/blocks/:id",  requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), deleteBlock);

// ── CMS — Gráficos (Quem Somos) ───────────────────────────────
router.get("/cms/charts",         requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), listCharts);
router.post("/cms/charts",        requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), createChart);
router.put("/cms/charts/reorder", requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), reorderCharts);
router.put("/cms/charts/:id",     requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), updateChart);
router.delete("/cms/charts/:id",  requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), deleteChart);

// ── CMS — Missão & Visão ──────────────────────────────────────
router.get("/cms/mission",          requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), listMission);
router.post("/cms/mission",         requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), createMissionItem);
router.put("/cms/mission/reorder",  requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), reorderMission);
router.put("/cms/mission/:id",      requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), updateMissionItem);
router.delete("/cms/mission/:id",   requireAuth, requireRole("admin", "manager", "qualidade", "rh", "secretaria"), deleteMissionItem);

export default router;
