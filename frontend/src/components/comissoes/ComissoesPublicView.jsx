import { useEffect, useRef, useState } from "react";
import { FileText, Download, Eye, KeyRound, LogOut, Upload, Trash2, FolderOpen, ArrowLeft, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import PdfViewerModal from "@/components/escala/PdfViewerModal";
import AtaEditor from "@/components/comissoes/AtaEditor";

// ─────────────────────────────────────────────────────────────
// Pasta Comissões no site público: pede usuário/senha
// (Diretoria Técnica), lista os arquivos e permite anexar
// direto na pasta. Exclusão só para o TI.
// ─────────────────────────────────────────────────────────────

const ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.txt,.csv,.jpg,.jpeg,.png";

function formatDate(value) {
  if (!value) return "";
  try {
    return new Date(value).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function formatTime(ms) {
  try {
    return new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function formatSize(bytes) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isPdf(d) {
  return /pdf/i.test(d.mime_type || "") || /\.pdf$/i.test(d.original_name || "");
}

function LoginCard({ onSuccess, folderName }) {
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.comissoes.login(usuario, senha);
      setSenha("");
      toast.success("Acesso liberado");
      onSuccess(res.session);
    } catch (err) {
      toast.error(err.message || "Falha no login");
      setSenha("");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-sm">
      <div className="card p-6">
        <div className="mb-5 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-brand-50">
            <KeyRound className="h-6 w-6 text-brand-600" />
          </div>
          <h3 className="text-lg font-semibold text-gray-900">Acesso restrito</h3>
          <p className="mt-1 text-sm text-gray-500">
            Informe o usuário e a senha para acessar a pasta <strong>{folderName}</strong>.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" autoComplete="off">
          <div>
            <label className="label">Usuário</label>
            <input
              value={usuario}
              onChange={(e) => setUsuario(e.target.value)}
              required
              maxLength={60}
              autoFocus
              className="input-field"
            />
          </div>
          <div>
            <label className="label">Senha</label>
            <input
              type="password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              required
              maxLength={60}
              className="input-field"
              autoComplete="new-password"
            />
          </div>
          <button type="submit" className="btn-primary w-full justify-center" disabled={loading}>
            {loading ? "Validando…" : "Entrar"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function ComissoesPublicView({ folderName = "Comissões" }) {
  const [session, setSession] = useState(null);
  const [checking, setChecking] = useState(true);
  const [docs, setDocs] = useState([]);
  const [canDelete, setCanDelete] = useState(false);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [viewer, setViewer] = useState(null);
  const [folderId, setFolderId] = useState(null);
  const [info, setInfo] = useState(null);
  const [subfolders, setSubfolders] = useState([]);
  const [rascunhos, setRascunhos] = useState([]);
  const [editor, setEditor] = useState(null);
  const inputRef = useRef(null);

  const expire = () => {
    setSession(null);
    setDocs([]);
    toast.info("Sua sessão expirou. Entre novamente.");
  };

  const handleError = (err, fallback) => {
    if (err?.code === "COMISSOES_LOGIN_REQUIRED") expire();
    else toast.error(err?.message || fallback);
  };

  const loadDocs = () => {
    setLoading(true);
    api.comissoes
      .get(folderId)
      .then((res) => {
        setDocs(res.documents || []);
        setSubfolders(res.subfolders || []);
        setInfo(res.folder || null);
        setCanDelete(Boolean(res.canDelete));
      })
      .catch((err) => handleError(err, "Erro ao carregar a pasta"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    api.comissoes
      .status()
      .then((res) => setSession(res.session))
      .catch(() => setSession(null))
      .finally(() => setChecking(false));
  }, []);

  useEffect(() => {
    if (session) loadDocs();
  }, [Boolean(session), folderId]);

  const loadRascunhos = () => {
    api.comissoes.atas
      .listar()
      .then((res) => setRascunhos(res.rascunhos || []))
      .catch(() => setRascunhos([]));
  };

  useEffect(() => {
    if (session) loadRascunhos();
  }, [Boolean(session)]);

  const openFolder = (id) => {
    setDocs([]);
    setSubfolders([]);
    setFolderId(id);
  };

  useEffect(() => {
    if (!session?.expiresAt) return;
    const ms = session.expiresAt - Date.now();
    if (ms <= 0) {
      setSession(null);
      return;
    }
    const t = setTimeout(expire, ms);
    return () => clearTimeout(t);
  }, [session?.expiresAt]);

  const handleLogout = async () => {
    try {
      await api.comissoes.logout();
    } catch {
      /* ignora */
    }
    setSession(null);
    setDocs([]);
    setFolderId(null);
  };

  const uploadFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    if (!info || info.isRoot) {
      toast.info("Abra uma das subpastas para anexar arquivos.");
      return;
    }

    const fd = new FormData();
    if (folderId) fd.append("folder_id", folderId);
    files.forEach((f) => fd.append("files", f));

    setUploading(true);
    try {
      const res = await api.comissoes.upload(fd);
      toast.success(`${res.uploaded} arquivo(s) anexado(s)`);
      loadDocs();
    } catch (err) {
      handleError(err, "Erro ao anexar arquivo(s)");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleDelete = async (d) => {
    if (!window.confirm(`Excluir "${d.name || d.original_name}"?`)) return;
    try {
      await api.comissoes.delete(d.id);
      toast.success("Arquivo excluído");
      loadDocs();
    } catch (err) {
      handleError(err, "Erro ao excluir arquivo");
    }
  };

  const handleDeleteRascunho = async (r) => {
    if (!window.confirm('Excluir o rascunho "' + r.titulo + '"?')) return;
    try {
      await api.comissoes.atas.excluir(r.id);
      toast.success("Rascunho excluído");
      loadRascunhos();
    } catch (err) {
      handleError(err, "Erro ao excluir o rascunho");
    }
  };

  if (checking) {
    return (
      <div className="flex justify-center py-12">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand-500 border-t-transparent" />
      </div>
    );
  }

  if (!session) return <LoginCard folderName={folderName} onSuccess={(s) => setSession(s)} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-brand-50 px-4 py-3 text-sm text-brand-700">
        <span className="flex items-center gap-2">
          <KeyRound className="h-4 w-4" />
          Acesso liberado · expira às {formatTime(session.expiresAt)}
        </span>
        <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setEditor({})}
          className="inline-flex items-center gap-1.5 rounded-md bg-brand-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-600"
        >
          <Plus className="h-3.5 w-3.5" /> Nova ata
        </button>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
        >
          <LogOut className="h-3.5 w-3.5" /> Sair
        </button>
        </div>
      </div>

      {info && !info.isRoot && (
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-lg font-semibold text-gray-900">
            <FolderOpen className="h-5 w-5 text-brand-600" />
            {folderName} / {info.name}
          </h3>
          <button type="button" onClick={() => openFolder(info.parent_id)} className="btn-secondary btn-sm">
            <ArrowLeft className="h-4 w-4" /> Voltar
          </button>
        </div>
      )}

      {rascunhos.length > 0 && (
        <div className="card">
          <div className="card-header text-sm font-semibold text-gray-700">Atas em rascunho</div>
          <div className="divide-y divide-gray-100">
            {rascunhos.map((r) => (
              <div key={r.id} className="flex items-center gap-3 px-4 py-3">
                <Pencil className="h-4 w-4 shrink-0 text-amber-600" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-gray-900" title={r.titulo}>
                    {r.titulo}
                  </div>
                  <div className="text-xs text-gray-400">
                    {r.pasta ? r.pasta + " · " : ""}atualizado em {formatDate(r.updated_at)}
                  </div>
                </div>
                <button type="button" onClick={() => setEditor({ rascunhoId: r.id })} className="btn-secondary btn-sm">
                  Continuar
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteRascunho(r)}
                  className="btn-secondary btn-sm text-red-600"
                  title="Excluir rascunho"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {subfolders.length > 0 && (
        <div className="grid gap-4 md:grid-cols-3">
          {subfolders.map((f) => (
            <button
              type="button"
              key={f.id}
              onClick={() => openFolder(f.id)}
              className="flex items-center gap-3 rounded-xl bg-[#465f6b] p-5 text-left font-semibold text-white shadow-sm transition hover:bg-[#3d535d] focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <FolderOpen className="h-5 w-5 shrink-0" />
              <span className="truncate">{f.name}</span>
            </button>
          ))}
        </div>
      )}

      {info && !info.isRoot ? (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (!uploading) uploadFiles(e.dataTransfer.files);
        }}
        className={`flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
          dragOver ? "border-brand-500 bg-brand-50" : "border-gray-300 bg-white"
        }`}
      >
        <Upload className="h-8 w-8 text-brand-600" />
        <p className="text-sm text-gray-600">
          Arraste os arquivos aqui ou clique em <strong>Anexar arquivos</strong>
          {info?.name ? (
            <>
              {" "}· pasta <strong>{info.name}</strong>
            </>
          ) : null}
        </p>
        <p className="text-xs text-gray-400">PDF, Word, Excel, PowerPoint, imagens · até 50 arquivos por vez</p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => uploadFiles(e.target.files)}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="btn-primary"
          disabled={uploading}
        >
          <Upload className="h-4 w-4" />
          {uploading ? "Enviando…" : "Anexar arquivos"}
        </button>
      </div>
      ) : (
        <div className="rounded-lg border border-dashed border-gray-300 bg-white p-4 text-center text-sm text-gray-500">
          Abra uma das subpastas para anexar arquivos.
        </div>
      )}

      {loading && docs.length === 0 ? (
        <div className="flex justify-center py-12">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand-500 border-t-transparent" />
        </div>
      ) : docs.length === 0 ? (
        <div className="card p-8 text-center text-gray-400">Nenhum arquivo nesta pasta ainda.</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {docs.map((d) => (
            <div key={d.id} className="card flex items-center gap-4 p-4">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-md ${
                  isPdf(d) ? "bg-red-50 text-red-600" : "bg-brand-50 text-brand-600"
                }`}
              >
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-gray-900" title={d.name || d.original_name}>
                  {d.name || d.original_name}
                </div>
                <div className="text-xs text-gray-400">
                  {formatDate(d.created_at)} · {formatSize(d.file_size)}
                </div>
              </div>
              <div className="flex shrink-0 gap-2">
                {isPdf(d) && (
                  <button
                    type="button"
                    onClick={() =>
                      setViewer({
                        url: api.comissoes.downloadUrl(d.id, true),
                        downloadUrl: api.comissoes.downloadUrl(d.id),
                        name: d.name || d.original_name,
                      })
                    }
                    className="btn-secondary btn-sm"
                    title="Visualizar"
                  >
                    <Eye className="h-4 w-4" />
                  </button>
                )}
                <a href={api.comissoes.downloadUrl(d.id)} className="btn-secondary btn-sm" title="Baixar">
                  <Download className="h-4 w-4" />
                </a>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => handleDelete(d)}
                    className="btn-secondary btn-sm text-red-600"
                    title="Excluir (TI)"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {viewer && <PdfViewerModal {...viewer} onClose={() => setViewer(null)} />}

      {editor && (
        <AtaEditor
          rascunhoId={editor.rascunhoId}
          defaultFolderId={info && !info.isRoot ? info.id : ""}
          onClose={() => setEditor(null)}
          onSaved={(r) => {
            loadRascunhos();
            if (r?.tipo === "final") loadDocs();
          }}
        />
      )}
    </div>
  );
}
