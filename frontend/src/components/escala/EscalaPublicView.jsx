import { useEffect, useState } from "react";
import { FileText, Download, Eye, KeyRound, LogOut } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import PdfViewerModal from "@/components/escala/PdfViewerModal";

// ─────────────────────────────────────────────────────────────
// Pasta Escala no site público: pede usuário/senha do MV,
// lista os PDFs e registra quem visualizou/baixou.
// ─────────────────────────────────────────────────────────────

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

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

function refLabel(ref) {
  const [ano, mes] = String(ref || "").split("-");
  const nome = MESES[Number(mes) - 1];
  return nome ? `${nome}/${ano}` : "";
}

function MvLoginCard({ onSuccess }) {
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.escala.public.mvLogin(usuario, senha);
      setSenha("");
      toast.success(`Bem-vindo(a), ${res.mv?.nome || usuario}`);
      onSuccess(res.mv);
    } catch (err) {
      toast.error(err.message || "Falha no login MV");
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
            Entre com seu usuário e senha do <strong>MV</strong> para ver a Escala. Todos os acessos e
            downloads são registrados.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" autoComplete="off">
          <div>
            <label className="label">Usuário MV</label>
            <input
              value={usuario}
              onChange={(e) => setUsuario(e.target.value.toUpperCase())}
              required
              maxLength={30}
              autoFocus
              className="input-field uppercase"
              placeholder="Ex: F000123"
            />
          </div>
          <div>
            <label className="label">Senha MV</label>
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
            {loading ? "Validando no MV…" : "Entrar"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default function EscalaPublicView() {
  const [mv, setMv] = useState(null);
  const [checking, setChecking] = useState(true);
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [viewer, setViewer] = useState(null);

  const expire = () => {
    setMv(null);
    setDocs([]);
    toast.info("Sua sessão da Escala expirou. Entre novamente.");
  };

  const loadDocs = () => {
    setLoading(true);
    api.escala.public
      .get()
      .then((res) => setDocs(res.documents || []))
      .catch((err) => {
        if (err?.code === "ESCALA_MV_REQUIRED") expire();
        else toast.error(err.message || "Erro ao carregar a Escala");
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    api.escala.public
      .mvStatus()
      .then((res) => setMv(res.mv))
      .catch(() => setMv(null))
      .finally(() => setChecking(false));
  }, []);

  useEffect(() => {
    if (mv) loadDocs();
  }, [mv?.cdUsuario]);

  useEffect(() => {
    if (!mv?.expiresAt) return;
    const ms = mv.expiresAt - Date.now();
    if (ms <= 0) {
      setMv(null);
      return;
    }
    const t = setTimeout(expire, ms);
    return () => clearTimeout(t);
  }, [mv?.expiresAt]);

  const handleLogout = async () => {
    try {
      await api.escala.public.mvLogout();
    } catch {
      /* ignora */
    }
    setMv(null);
    setDocs([]);
  };

  if (checking) {
    return (
      <div className="flex justify-center py-12">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand-500 border-t-transparent" />
      </div>
    );
  }

  if (!mv) return <MvLoginCard onSuccess={(m) => setMv(m)} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-brand-50 px-4 py-3 text-sm text-brand-700">
        <span className="flex items-center gap-2">
          <KeyRound className="h-4 w-4" />
          Conectado como <strong>{mv.nome}</strong> ({mv.cdUsuario}) · expira às {formatTime(mv.expiresAt)}
        </span>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
        >
          <LogOut className="h-3.5 w-3.5" /> Sair
        </button>
      </div>

      {loading && docs.length === 0 ? (
        <div className="flex justify-center py-12">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand-500 border-t-transparent" />
        </div>
      ) : docs.length === 0 ? (
        <div className="card p-8 text-center text-gray-400">Nenhuma escala disponível no momento.</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {docs.map((d) => (
            <div key={d.id} className="card flex items-center gap-4 p-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-md bg-red-50 text-red-600">
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-gray-900">{d.name || d.original_name}</div>
                <div className="text-xs text-gray-400">
                  {d.referencia ? `${refLabel(d.referencia)} · ` : ""}
                  {formatDate(d.created_at)} · {formatSize(d.file_size)}
                </div>
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setViewer({
                      url: api.escala.public.downloadUrl(d.id, true),
                      downloadUrl: api.escala.public.downloadUrl(d.id),
                      name: d.name || d.original_name,
                    })
                  }
                  className="btn-secondary btn-sm"
                  title="Visualizar"
                >
                  <Eye className="h-4 w-4" />
                </button>
                <a href={api.escala.public.downloadUrl(d.id)} className="btn-secondary btn-sm" title="Baixar">
                  <Download className="h-4 w-4" />
                </a>
              </div>
            </div>
          ))}
        </div>
      )}

      {viewer && <PdfViewerModal {...viewer} onClose={() => setViewer(null)} />}
    </div>
  );
}
