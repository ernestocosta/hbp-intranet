// Content-Disposition com nome em UTF-8 (RFC 5987/6266)
// filename="..." = versão ASCII (navegadores antigos); filename*=UTF-8''... = nome real com acentos
export function contentDisposition(type, filename) {
  const name = String(filename || "arquivo");
  const ascii = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\]/g, "_");
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}
