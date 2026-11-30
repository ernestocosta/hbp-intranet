import { useEffect } from "react";
import { Download, X } from "lucide-react";

// Visualizador de PDF na mesma aba (modal com iframe)
export default function PdfViewerModal({ url, downloadUrl, name, onClose }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  if (!url) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-6" onClick={onClose}>
      <div
        className="flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-lg bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-4 py-3">
          <div className="min-w-0 truncate font-semibold text-gray-900" title={name}>
            {name}
          </div>
          <div className="flex shrink-0 gap-2">
            {downloadUrl && (
              <a href={downloadUrl} className="btn-secondary btn-sm" title="Baixar">
                <Download className="h-4 w-4" />
                <span className="hidden sm:inline">Baixar</span>
              </a>
            )}
            <button type="button" onClick={onClose} className="btn-secondary btn-sm" title="Fechar">
              <X className="h-4 w-4" />
              <span className="hidden sm:inline">Fechar</span>
            </button>
          </div>
        </div>
        <iframe src={url} title={name} className="h-full w-full flex-1 border-0 bg-gray-100" />
      </div>
    </div>
  );
}
