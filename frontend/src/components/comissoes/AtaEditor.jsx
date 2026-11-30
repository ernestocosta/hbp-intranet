import { useEffect, useState } from "react";
import { X, Save, FileText, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";

// ─────────────────────────────────────────────────────────────
// Ata de Reunião (modelo FOR_ASQL.01) escrita direto na intranet.
// Salva rascunho para continuar depois; ao finalizar gera o PDF
// no modelo oficial e salva na subpasta escolhida.
// ─────────────────────────────────────────────────────────────

const PARTICIPANTE = { nome: "", cargo: "", setor: "" };

const VAZIA = {
  pauta: "",
  local: "",
  data: "",
  horario: "",
  setores: "",
  desenvolvimento: "",
  deliberacoes: "",
  pendencias: "",
  participantes: [PARTICIPANTE],
};

function hoje() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function hora(valor) {
  if (!valor) return "";
  try {
    return new Date(valor).toLocaleString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function Campo({ label, children, dica }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-gray-700">{label}</label>
      {children}
      {dica && <p className="mt-1 text-xs text-gray-400">{dica}</p>}
    </div>
  );
}

export default function AtaEditor({ rascunhoId, defaultFolderId, onClose, onSaved }) {
  const [ata, setAta] = useState({ ...VAZIA, data: hoje() });
  const [folderId, setFolderId] = useState(defaultFolderId || "");
  const [pastas, setPastas] = useState([]);
  const [draftId, setDraftId] = useState(rascunhoId || null);
  const [loading, setLoading] = useState(Boolean(rascunhoId));
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState(null);

  useEffect(() => {
    api.comissoes
      .pastas()
      .then((r) => setPastas(r.pastas || []))
      .catch(() => setPastas([]));
  }, []);

  useEffect(() => {
    if (!rascunhoId) return;
    api.comissoes.atas
      .obter(rascunhoId)
      .then((r) => {
        const d = r.rascunho?.dados || {};
        setAta({
          ...VAZIA,
          ...d,
          participantes: d.participantes?.length ? d.participantes : VAZIA.participantes,
        });
        if (r.rascunho?.folder_id) setFolderId(r.rascunho.folder_id);
        setSavedAt(r.rascunho?.updated_at || null);
      })
      .catch((err) => {
        toast.error(err.message || "Erro ao abrir o rascunho");
        onClose();
      })
      .finally(() => setLoading(false));
  }, [rascunhoId]);

  // Avisa antes de fechar/recarregar a aba com alterações não salvas
  useEffect(() => {
    const aviso = (e) => {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [dirty]);

  // Trava o scroll da página de fundo
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  const set = (campo) => (e) => {
    const valor = e.target.value;
    setAta((a) => ({ ...a, [campo]: valor }));
    setDirty(true);
  };

  const setParticipante = (i, campo, valor) => {
    setAta((a) => ({
      ...a,
      participantes: a.participantes.map((p, j) => (j === i ? { ...p, [campo]: valor } : p)),
    }));
    setDirty(true);
  };

  const addParticipante = () => {
    setAta((a) => ({ ...a, participantes: [...a.participantes, { ...PARTICIPANTE }] }));
    setDirty(true);
  };

  const delParticipante = (i) => {
    setAta((a) => ({ ...a, participantes: a.participantes.filter((_, j) => j !== i) }));
    setDirty(true);
  };

  const payload = () => ({
    dados: {
      ...ata,
      participantes: ata.participantes.filter((p) => p.nome.trim() || p.cargo.trim() || p.setor.trim()),
    },
    folder_id: folderId || null,
  });

  const salvarRascunho = async () => {
    setSaving(true);
    try {
      const r = await api.comissoes.atas.salvar(draftId, payload());
      setDraftId(r.rascunho.id);
      setSavedAt(r.rascunho.updated_at);
      setDirty(false);
      toast.success("Rascunho salvo");
      onSaved?.({ tipo: "rascunho" });
    } catch (err) {
      toast.error(err.message || "Erro ao salvar o rascunho");
    } finally {
      setSaving(false);
    }
  };

  const finalizar = async () => {
    if (!ata.pauta.trim()) return toast.error("Preencha a pauta da reunião");
    if (!ata.data) return toast.error("Preencha a data da reunião");
    if (!folderId) return toast.error("Escolha a subpasta onde a ata será salva");

    const pasta = pastas.find((p) => String(p.id) === String(folderId));
    const ok = window.confirm(
      'Finalizar a ata e salvar o PDF em "' +
        (pasta?.caminho || "subpasta escolhida") +
        '"?\n\nDepois de finalizada ela não pode mais ser editada.'
    );
    if (!ok) return;

    setSaving(true);
    try {
      const r = await api.comissoes.atas.finalizar({ ...payload(), rascunho_id: draftId });
      setDirty(false);
      toast.success("Ata salva em " + (r.pasta?.name || "subpasta"));
      onSaved?.({ tipo: "final", folderId, document: r.document });
      onClose();
    } catch (err) {
      toast.error(err.message || "Erro ao gerar a ata");
    } finally {
      setSaving(false);
    }
  };

  const fechar = () => {
    if (dirty && !window.confirm("Há alterações não salvas. Sair mesmo assim?")) return;
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 p-2 sm:p-6">
      <div className="mx-auto flex max-w-4xl flex-col rounded-lg bg-white shadow-xl">
        {/* Cabeçalho no padrão do formulário FOR_ASQL.01 */}
        <div className="flex items-start gap-3 border-b border-gray-200 p-4">
          <div className="grid flex-1 grid-cols-1 overflow-hidden rounded-md border border-gray-300 text-center sm:grid-cols-3">
            <div className="flex items-center justify-center border-b border-gray-300 p-2 text-[11px] font-bold text-gray-800 sm:border-b-0 sm:border-r">
              HOSPITAL BENEMÉRITA SOCIEDADE PORTUGUESA BENEFICENTE - PARÁ
            </div>
            <div className="border-b border-gray-300 p-2 sm:border-b-0 sm:border-r">
              <div className="text-xs font-bold text-gray-700">FORMULÁRIO</div>
              <div className="text-base font-bold text-gray-900">ATA DE REUNIÃO</div>
            </div>
            <div className="p-2 text-left text-xs text-gray-700 sm:pl-3">
              <div>Código: FOR_ASQL.01</div>
              <div>Versão: 02</div>
            </div>
          </div>
          <button type="button" onClick={fechar} className="btn-secondary btn-sm" title="Fechar">
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-brand-500 border-t-transparent" />
          </div>
        ) : (
          <div className="space-y-5 p-4 sm:p-6">
            <Campo label="Pauta da reunião *">
              <textarea value={ata.pauta} onChange={set("pauta")} rows={2} maxLength={2000} className="input-field resize-y" />
            </Campo>

            <div className="grid gap-4 sm:grid-cols-3">
              <Campo label="Local">
                <input value={ata.local} onChange={set("local")} maxLength={300} className="input-field" />
              </Campo>
              <Campo label="Data *">
                <input type="date" value={ata.data} onChange={set("data")} className="input-field" />
              </Campo>
              <Campo label="Horário">
                <input
                  value={ata.horario}
                  onChange={set("horario")}
                  maxLength={60}
                  className="input-field"
                  placeholder="Ex: 14h às 15h30"
                />
              </Campo>
            </div>

            <Campo label="Setores participantes">
              <textarea value={ata.setores} onChange={set("setores")} rows={2} maxLength={2000} className="input-field resize-y" />
            </Campo>

            <Campo label="Desenvolvimento">
              <textarea
                value={ata.desenvolvimento}
                onChange={set("desenvolvimento")}
                rows={12}
                maxLength={50000}
                className="input-field resize-y"
              />
            </Campo>

            <Campo label="Deliberações">
              <textarea
                value={ata.deliberacoes}
                onChange={set("deliberacoes")}
                rows={5}
                maxLength={20000}
                className="input-field resize-y"
              />
            </Campo>

            <Campo label="Pendências">
              <textarea
                value={ata.pendencias}
                onChange={set("pendencias")}
                rows={4}
                maxLength={20000}
                className="input-field resize-y"
              />
            </Campo>

            <Campo label="Participantes" dica="A assinatura é feita à mão, na via impressa do PDF.">
              <div className="space-y-2">
                {ata.participantes.map((p, i) => (
                  <div key={i} className="grid grid-cols-1 gap-2 rounded-md border border-gray-200 p-2 sm:grid-cols-[1fr_1fr_8rem_auto]">
                    <input
                      value={p.nome}
                      onChange={(e) => setParticipante(i, "nome", e.target.value)}
                      maxLength={120}
                      className="input-field"
                      placeholder="Nome"
                    />
                    <input
                      value={p.cargo}
                      onChange={(e) => setParticipante(i, "cargo", e.target.value)}
                      maxLength={80}
                      className="input-field"
                      placeholder="Cargo"
                    />
                    <input
                      value={p.setor}
                      onChange={(e) => setParticipante(i, "setor", e.target.value.toUpperCase())}
                      maxLength={40}
                      className="input-field uppercase"
                      placeholder="Setor (sigla)"
                    />
                    <button
                      type="button"
                      onClick={() => delParticipante(i)}
                      className="btn-secondary btn-sm text-red-600"
                      title="Remover"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
                <button type="button" onClick={addParticipante} className="btn-secondary btn-sm">
                  <Plus className="h-4 w-4" /> Adicionar participante
                </button>
              </div>
            </Campo>

            <Campo label="Salvar em *" dica="Subpasta de Comissões Hospitalares onde o PDF da ata vai ficar.">
              <select
                value={folderId}
                onChange={(e) => {
                  setFolderId(e.target.value);
                  setDirty(true);
                }}
                className="input-field"
              >
                <option value="">Escolha a subpasta…</option>
                {pastas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.caminho}
                  </option>
                ))}
              </select>
            </Campo>
          </div>
        )}

        <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 rounded-b-lg border-t border-gray-200 bg-gray-50 px-4 py-3">
          <span className="text-xs text-gray-500">
            {dirty ? "Alterações não salvas" : savedAt ? "Rascunho salvo em " + hora(savedAt) : "Nova ata"}
          </span>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={fechar} className="btn-secondary btn-sm" disabled={saving}>
              Cancelar
            </button>
            <button type="button" onClick={salvarRascunho} className="btn-secondary btn-sm" disabled={saving || loading}>
              <Save className="h-4 w-4" /> Salvar rascunho
            </button>
            <button type="button" onClick={finalizar} className="btn-primary btn-sm" disabled={saving || loading}>
              <FileText className="h-4 w-4" /> {saving ? "Salvando…" : "Finalizar e salvar PDF"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
