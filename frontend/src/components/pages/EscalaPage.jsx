import { useEffect, useState } from "react";
import {
  CalendarDays,
  Upload,
  FileText,
  Download,
  Eye,
  Trash2,
  Lock,
  Archive,
  ChevronRight,
  RefreshCw,
  CheckCircle2,
  FileSpreadsheet,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import PageHeader from "@/components/ui/PageHeader";
import PdfViewerModal from "@/components/escala/PdfViewerModal";

function formatDate(value) {
  if (!value) return "";
  try {
    return new Date(value).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "";
  }
}

function formatSize(bytes) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function daysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const p = (v) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

// "2026-10" → "Outubro/2026"
function refLabel(ref) {
  const [ano, mes] = String(ref || "").split("-");
  const nome = MESES[Number(mes) - 1];
  return nome ? `${nome}/${ano}` : "";
}

// Envio com barra de progresso (arquivos grandes, até 2GB por envio)
function uploadWithProgress(formData, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", api.escala.uploadUrl());
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      let data = {};
      try {
        data = JSON.parse(xhr.responseText || "{}");
      } catch {
        data = {};
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else if (xhr.status === 413) reject(new Error("Envio maior que o limite do servidor (2GB por envio)"));
      else reject(new Error(data.error || `Erro ${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error("Falha de conexão durante o envio"));
    xhr.send(formData);
  });
}

function currentMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const ACTION_INFO = {
  login: { label: "Login", cls: "bg-green-100 text-green-700" },
  login_falha: { label: "Login com falha", cls: "bg-red-100 text-red-700" },
  visualizacao: { label: "Visualização", cls: "bg-blue-100 text-blue-700" },
  download: { label: "Download", cls: "bg-indigo-100 text-indigo-700" },
  upload: { label: "Envio", cls: "bg-amber-100 text-amber-800" },
  substituicao: { label: "Substituição", cls: "bg-purple-100 text-purple-700" },
  logout: { label: "Saída", cls: "bg-gray-100 text-gray-600" },
};

// ─────────────────────────────────────────────────────────────
// Aba de acessos (Secretaria / TI)
// ─────────────────────────────────────────────────────────────
function AccessLogsTab() {
  const [filters, setFilters] = useState({ de: daysAgo(7), ate: today(), usuario: "", acao: "" });
  const [logs, setLogs] = useState([]);
  const [resumo, setResumo] = useState([]);
  const [loading, setLoading] = useState(true);

  const cleanParams = () =>
    Object.fromEntries(Object.entries(filters).filter(([, v]) => String(v || "").trim() !== ""));

  const load = () => {
    setLoading(true);
    api.escala
      .acessos(cleanParams())
      .then((res) => {
        setLogs(res.logs || []);
        setResumo(res.resumo || []);
      })
      .catch((err) => toast.error(err.message || "Erro ao carregar acessos"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const total = (acao) => resumo.find((r) => r.action === acao)?.total || 0;
  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ["login", "Logins"],
          ["visualizacao", "Visualizações"],
          ["download", "Downloads"],
          ["login_falha", "Falhas de login"],
        ].map(([k, label]) => (
          <div key={k} className="card p-4">
            <div className="text-xs text-gray-500">{label}</div>
            <div className="text-2xl font-semibold text-gray-900">{total(k)}</div>
          </div>
        ))}
      </div>

      <form
        className="card grid gap-3 p-4 sm:grid-cols-5 sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          load();
        }}
      >
        <div>
          <label className="label">De</label>
          <input type="date" value={filters.de} onChange={set("de")} className="input-field" />
        </div>
        <div>
          <label className="label">Até</label>
          <input type="date" value={filters.ate} onChange={set("ate")} className="input-field" />
        </div>
        <div>
          <label className="label">Usuário / nome</label>
          <input value={filters.usuario} onChange={set("usuario")} className="input-field" placeholder="Ex: JSILVA" />
        </div>
        <div>
          <label className="label">Ação</label>
          <select value={filters.acao} onChange={set("acao")} className="input-field">
            <option value="">Todas</option>
            {Object.entries(ACTION_INFO).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <button type="submit" className="btn-primary flex-1 justify-center">
            <Search className="h-4 w-4" /> Filtrar
          </button>
          <a
            href={api.escala.acessosCsvUrl(cleanParams())}
            className="btn-secondary"
            title="Exportar CSV (Excel)"
          >
            <FileSpreadsheet className="h-4 w-4" />
          </a>
        </div>
      </form>

      <div className="card overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-10">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand-500 border-t-transparent" />
          </div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center text-sm text-gray-400">Nenhum acesso no período</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="px-4 py-3">Data / Hora</th>
                  <th className="px-4 py-3">Ação</th>
                  <th className="px-4 py-3">Usuário MV</th>
                  <th className="px-4 py-3">Nome</th>
                  <th className="px-4 py-3">Documento</th>
                  <th className="px-4 py-3">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {logs.map((l) => {
                  const info = ACTION_INFO[l.action] || { label: l.action, cls: "bg-gray-100 text-gray-600" };
                  return (
                    <tr key={l.id} className="hover:bg-gray-50">
                      <td className="whitespace-nowrap px-4 py-2.5 text-gray-700">{formatDate(l.created_at)}</td>
                      <td className="px-4 py-2.5">
                        <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${info.cls}`}>{info.label}</span>
                      </td>
                      <td className="px-4 py-2.5 font-medium text-gray-900">{l.cd_usuario_mv || "—"}</td>
                      <td className="px-4 py-2.5 text-gray-700">
                        {l.nm_usuario_mv || (l.intranet_username ? `${l.intranet_username} (painel)` : "—")}
                      </td>
                      <td className="max-w-xs truncate px-4 py-2.5 text-gray-700" title={l.document_name}>
                        {l.document_name || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-xs text-gray-400">{l.ip_address}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {logs.length >= 1000 && (
        <p className="text-xs text-gray-400">Mostrando os 1000 mais recentes. Use os filtros ou exporte o CSV.</p>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Histórico: escalas substituídas, organizadas por ano → mês
// ─────────────────────────────────────────────────────────────
function HistoryView({ onView }) {
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [canDelete, setCanDelete] = useState(false);
  const [openYears, setOpenYears] = useState({});

  const load = () => {
    setLoading(true);
    api.escala
      .historico()
      .then((res) => {
        const list = res.documents || [];
        setDocs(list);
        setCanDelete(Boolean(res.canDelete));
        const firstYear = list[0]?.referencia?.slice(0, 4);
        if (firstYear) setOpenYears((o) => (Object.keys(o).length ? o : { [firstYear]: true }));
      })
      .catch((err) => toast.error(err.message || "Erro ao carregar o histórico"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const handleDelete = async (doc) => {
    if (!confirm(`Excluir "${doc.name || doc.original_name}" do histórico? Esta ação não pode ser desfeita.`)) return;
    try {
      await api.documents.delete(doc.id);
      toast.success("Documento excluído");
      load();
    } catch (err) {
      toast.error(err.message || "Erro ao excluir documento");
    }
  };

  // { "2026": { "10": [docs] } }
  const grouped = {};
  for (const d of docs) {
    const [ano, mes] = String(d.referencia || "").split("-");
    if (!ano || !mes) continue;
    grouped[ano] = grouped[ano] || {};
    grouped[ano][mes] = grouped[ano][mes] || [];
    grouped[ano][mes].push(d);
  }
  const anos = Object.keys(grouped).sort((a, b) => b.localeCompare(a));

  if (loading) {
    return (
      <div className="flex justify-center py-10">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand-500 border-t-transparent" />
      </div>
    );
  }

  if (anos.length === 0) {
    return (
      <div className="card p-8 text-center text-sm text-gray-400">
        Nenhuma escala no histórico ainda. Quando você enviar uma nova escala marcando “Substituir escala atual”,
        a escala anterior aparece aqui, organizada por ano e mês.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {anos.map((ano) => {
        const meses = Object.keys(grouped[ano]).sort((a, b) => b.localeCompare(a));
        const total = meses.reduce((n, m) => n + grouped[ano][m].length, 0);
        const isOpen = Boolean(openYears[ano]);
        return (
          <div key={ano} className="card overflow-hidden">
            <button
              type="button"
              onClick={() => setOpenYears((o) => ({ ...o, [ano]: !o[ano] }))}
              className="flex w-full items-center gap-3 bg-[#3b5f6b] px-4 py-3 text-left font-semibold text-white hover:bg-[#2f4f59]"
            >
              <ChevronRight className={`h-4 w-4 transition ${isOpen ? "rotate-90" : ""}`} />
              <Archive className="h-4 w-4" />
              <span className="flex-1">{ano}</span>
              <span className="text-xs font-normal text-white/70">
                {total} {total === 1 ? "arquivo" : "arquivos"}
              </span>
            </button>

            {isOpen && (
              <div className="divide-y divide-gray-100">
                {meses.map((mes) => (
                  <div key={mes}>
                    <div className="bg-gray-50 px-4 py-2 text-sm font-semibold text-gray-700">
                      {MESES[Number(mes) - 1]} · {grouped[ano][mes].length}{" "}
                      {grouped[ano][mes].length === 1 ? "arquivo" : "arquivos"}
                    </div>
                    {grouped[ano][mes].map((doc) => (
                      <div key={doc.id} className="flex items-center gap-4 px-4 py-3">
                        <FileText className="h-5 w-5 shrink-0 text-gray-400" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-gray-900">{doc.name || doc.original_name}</div>
                          <div className="text-xs text-gray-400">
                            Enviado em {formatDate(doc.created_at)} · Substituído em {formatDate(doc.archived_at)}
                          </div>
                        </div>
                        <div className="flex shrink-0 gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onView({
                                url: api.escala.downloadUrl(doc.id, true),
                                downloadUrl: api.escala.downloadUrl(doc.id),
                                name: doc.name || doc.original_name,
                              })
                            }
                            className="btn-secondary btn-sm"
                            title="Visualizar"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <a href={api.escala.downloadUrl(doc.id)} className="btn-secondary btn-sm" title="Baixar">
                            <Download className="h-4 w-4" />
                          </a>
                          {canDelete && (
                            <button
                              className="btn-secondary btn-sm text-red-600 hover:bg-red-50"
                              title="Excluir"
                              onClick={() => handleDelete(doc)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Página do painel (Secretaria / TI) — sem login MV.
// O login MV é pedido no site público (Documentos → Escala).
// ─────────────────────────────────────────────────────────────
export default function EscalaPage({ view = "docs" }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const tab = view;
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selected, setSelected] = useState([]);
  const [viewer, setViewer] = useState(null);
  const [referencia, setReferencia] = useState(currentMonth());
  const [substituir, setSubstituir] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState(null);

  const loadData = () => {
    setLoading(true);
    api.escala
      .get()
      .then((res) => setData(res))
      .catch((err) => toast.error(err.message || "Erro ao carregar a Escala"))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const closeUpload = () => {
    setUploadOpen(false);
    setSelected([]);
    setSubstituir(false);
    setReferencia(currentMonth());
  };

  const handleFiles = (e) => {
    const files = Array.from(e.target.files || []);
    const notPdf = files.filter((f) => !f.name.toLowerCase().endsWith(".pdf"));
    if (notPdf.length > 0) {
      toast.error(`Somente PDF é permitido: ${notPdf.map((f) => f.name).join(", ")}`);
      e.target.value = "";
      setSelected([]);
      return;
    }
    if (files.length > 100) {
      toast.error("Envie no máximo 100 PDFs por vez");
      e.target.value = "";
      setSelected([]);
      return;
    }
    setSelected(files);
  };

  const handleUpload = async (e) => {
    e.preventDefault();
    if (selected.length === 0) {
      toast.error("Selecione pelo menos um PDF");
      return;
    }

    if (!/^\d{4}-\d{2}$/.test(referencia)) {
      toast.error("Informe o mês de referência da escala");
      return;
    }

    if (
      substituir &&
      !confirm(
        `Substituir a escala atual?\n\nTodas as escalas que estão no sistema agora (${data?.documents?.length || 0} arquivo(s)) vão para o Histórico, no ano/mês de cada uma, e as novas passam a valer como ${refLabel(referencia)}.`
      )
    )
      return;

    const formData = new FormData();
    selected.forEach((f) => formData.append("files", f));
    formData.append("referencia", referencia);
    formData.append("substituir", substituir ? "true" : "false");

    const refUsada = referencia;
    const substituiu = substituir;

    setUploading(true);
    setProgress(0);
    setResult(null);
    try {
      const res = await uploadWithProgress(formData, setProgress);
      // Fecha a tela de envio e mostra o resultado na página
      setUploading(false);
      closeUpload();
      setResult({
        uploaded: res.uploaded || 0,
        archived: res.archived || 0,
        referencia: refUsada,
        substituiu,
      });
      toast.success(substituiu ? "Escala substituída com sucesso" : "PDF(s) enviado(s) com sucesso");
      loadData();
    } catch (err) {
      toast.error(err.message || "Erro ao enviar PDF");
    } finally {
      setUploading(false);
      setProgress(0);
    }
  };

  const handleDelete = async (doc) => {
    if (!confirm(`Excluir "${doc.name || doc.original_name}"? Esta ação não pode ser desfeita.`)) return;
    try {
      await api.documents.delete(doc.id);
      toast.success("Documento excluído");
      loadData();
    } catch (err) {
      toast.error(err.message || "Erro ao excluir documento");
    }
  };

  return (
    <div>
      <PageHeader
        title={tab === "logs" ? "Logs da Escala" : tab === "historico" ? "Histórico de Escalas" : "Escala"}
        description={
          tab === "logs"
            ? "Quem entrou, visualizou e baixou pelo site público"
            : tab === "historico"
              ? "Escalas substituídas, organizadas por ano e mês"
              : "Escala atual publicada no site"
        }
        icon={CalendarDays}
        action={
          data?.canUpload && tab === "docs" ? (
            <button className="btn-primary" onClick={() => setUploadOpen(true)} disabled={!data?.folder}>
              <Upload className="h-4 w-4" /> Enviar PDF
            </button>
          ) : null
        }
      />

      {result && tab === "docs" && (
        <div className="mb-4 flex items-start gap-3 rounded-lg border-2 border-green-500 bg-green-50 p-4">
          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-green-600" />
          <div className="flex-1 text-sm text-green-900">
            <div className="text-base font-semibold">
              {result.substituiu
                ? `Escala substituída — agora vale ${refLabel(result.referencia)}`
                : `Escala de ${refLabel(result.referencia)} enviada`}
            </div>
            <div className="mt-0.5">
              {result.uploaded} PDF(s) publicado(s) no site
              {result.substituiu
                ? ` · ${result.archived} escala(s) anterior(es) movida(s) para o Histórico`
                : ""}
              .
            </div>
          </div>
          <button
            type="button"
            onClick={() => setResult(null)}
            className="rounded-md p-1 text-green-700 hover:bg-green-100"
            title="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {tab === "logs" ? (
        <AccessLogsTab />
      ) : tab === "historico" ? (
        <HistoryView onView={setViewer} />
      ) : (
        <>
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Os PDFs aparecem no site público (Documentos → Escala) e só abrem com usuário e senha do MV.
              Somente PDF. A pasta Escala só pode ser excluída pelo TI.
            </span>
          </div>

          {loading && !data ? (
            <div className="flex justify-center py-10">
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand-500 border-t-transparent" />
            </div>
          ) : !data?.folder ? (
            <div className="card p-8 text-center text-gray-400">Pasta Escala não encontrada. Contate o TI.</div>
          ) : (
            <div className="card">
              <div className="card-header flex items-center justify-between font-semibold text-gray-700">
                <span>Escala atual</span>
                <span className="text-xs font-normal text-gray-400">
                  {data.documents.length} {data.documents.length === 1 ? "arquivo" : "arquivos"}
                </span>
              </div>

              {data.documents.length === 0 ? (
                <div className="p-8 text-center text-sm text-gray-400">
                  Nenhum PDF enviado ainda.
                  {data.canUpload && (
                    <button className="ml-2 text-brand-600 underline" onClick={() => setUploadOpen(true)}>
                      Enviar primeiro PDF
                    </button>
                  )}
                </div>
              ) : (
                <div className="divide-y divide-gray-100">
                  {data.documents.map((doc) => (
                    <div key={doc.id} className="flex items-center gap-4 p-4">
                      <FileText className="h-5 w-5 shrink-0 text-red-600" />

                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium text-gray-900">{doc.name || doc.original_name}</div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-gray-400">
                          {doc.referencia && (
                            <span className="font-medium text-brand-700">{refLabel(doc.referencia)}</span>
                          )}
                          <span>{formatDate(doc.created_at)}</span>
                          {doc.uploaded_by_name && <span>• {doc.uploaded_by_name}</span>}
                          {doc.file_size ? <span>• {formatSize(doc.file_size)}</span> : null}
                        </div>
                      </div>

                      <div className="flex shrink-0 gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setViewer({
                              url: api.escala.downloadUrl(doc.id, true),
                              downloadUrl: api.escala.downloadUrl(doc.id),
                              name: doc.name || doc.original_name,
                            })
                          }
                          className="btn-secondary btn-sm"
                          title="Visualizar"
                        >
                          <Eye className="h-4 w-4" />
                          <span className="hidden sm:inline">Visualizar</span>
                        </button>
                        <a href={api.escala.downloadUrl(doc.id)} className="btn-secondary btn-sm" title="Baixar">
                          <Download className="h-4 w-4" />
                        </a>
                        {data.canDelete && (
                          <button
                            className="btn-secondary btn-sm text-red-600 hover:bg-red-50"
                            title="Excluir"
                            onClick={() => handleDelete(doc)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {viewer && <PdfViewerModal {...viewer} onClose={() => setViewer(null)} />}

      {/* ── Modal: Enviar PDF ── */}
      {uploadOpen && (
        <div className="modal-overlay" onClick={() => !uploading && closeUpload()}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900">Enviar PDF para a Escala</h3>
              <button onClick={closeUpload} className="rounded-md p-1 hover:bg-gray-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleUpload} className="space-y-4">
              <div>
                <label className="label">Arquivo(s) PDF</label>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  multiple
                  required
                  onChange={handleFiles}
                  className="input-field"
                />
                <p className="mt-1 text-xs text-gray-500">Somente PDF • até 100 arquivos e 2GB por envio</p>
              </div>

              <div>
                <label className="label">Mês de referência da escala</label>
                <input
                  type="month"
                  value={referencia}
                  onChange={(e) => setReferencia(e.target.value)}
                  required
                  className="input-field"
                />
              </div>

              <label
                className={`flex cursor-pointer items-start gap-3 rounded-lg border-2 p-3 transition ${
                  substituir ? "border-red-500 bg-red-50" : "border-amber-300 bg-amber-50"
                }`}
              >
                <input
                  type="checkbox"
                  checked={substituir}
                  onChange={(e) => setSubstituir(e.target.checked)}
                  className="mt-0.5 h-5 w-5 accent-red-600"
                />
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-bold text-red-700">
                    <RefreshCw className="h-4 w-4" /> Substituir escala atual
                  </div>
                  <p className="mt-0.5 text-xs text-gray-700">
                    Marque quando for trocar a escala. As {data?.documents?.length || 0} escala(s) que estão no sistema
                    agora vão para o <strong>Histórico</strong>, guardadas no ano e mês de cada uma. As novas ficam como{" "}
                    <strong>{refLabel(referencia) || "—"}</strong>.
                  </p>
                </div>
              </label>

              {selected.length > 0 && (
                <ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-gray-200 bg-gray-50 p-2 text-sm">
                  {selected.map((f) => (
                    <li key={f.name + f.size} className="flex items-center justify-between gap-2">
                      <span className="truncate text-gray-700">{f.name}</span>
                      <span className="shrink-0 text-xs text-gray-400">{formatSize(f.size)}</span>
                    </li>
                  ))}
                </ul>
              )}

              {uploading && (
                <div>
                  <div className="mb-1 flex justify-between text-xs text-gray-600">
                    <span>{progress < 100 ? "Enviando arquivos…" : "Processando no servidor…"}</span>
                    <span>{progress}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-gray-200">
                    <div className="h-full bg-brand-600 transition-all" style={{ width: `${progress}%` }} />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button type="button" className="btn-secondary" onClick={closeUpload} disabled={uploading}>
                  Cancelar
                </button>
                <button
                  type="submit"
                  className={substituir ? "btn-primary bg-red-600 hover:bg-red-700" : "btn-primary"}
                  disabled={uploading}
                >
                  {uploading ? "Enviando…" : substituir ? "Substituir e enviar" : "Enviar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
