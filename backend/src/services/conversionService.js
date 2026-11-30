import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs";
import path from "path";
import os from "os";
import { randomUUID } from "crypto";

const execFileAsync = promisify(execFile);

// Extensões que o navegador NÃO consegue renderizar em <iframe> e por isso
// precisam ser convertidas pra PDF antes de servir com Content-Disposition: inline.
const CONVERTIBLE_EXTENSIONS = new Set([
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".ppt",
  ".pptx",
  ".odt",
  ".ods",
  ".odp",
  ".rtf",
]);

export function isConvertibleToPdf(extension) {
  return CONVERTIBLE_EXTENSIONS.has((extension || "").toLowerCase());
}

// Converte um arquivo de escritório para PDF usando o LibreOffice headless
// instalado na imagem Docker do backend (apk add libreoffice no Dockerfile).
// Cada chamada usa um perfil de usuário temporário isolado
// (-env:UserInstallation) pra evitar o erro de "lock" do LibreOffice quando
// duas conversões rodam ao mesmo tempo (dois usuários visualizando docs
// diferentes ao mesmo tempo, por exemplo).
export async function convertToPdf(inputPath, outputDir) {
  await fs.promises.mkdir(outputDir, { recursive: true });

  const profileDir = path.join(os.tmpdir(), `lo_profile_${randomUUID()}`);

  try {
    await execFileAsync(
      "soffice",
      [
        "--headless",
        "--norestore",
        "--nolockcheck",
        "--nodefault",
        `-env:UserInstallation=file://${profileDir}`,
        "--convert-to",
        "pdf",
        "--outdir",
        outputDir,
        inputPath,
      ],
      { timeout: 60000 }
    );
  } finally {
    // Limpa o perfil temporário (best-effort, não deve travar o fluxo)
    fs.promises.rm(profileDir, { recursive: true, force: true }).catch(() => {});
  }

  const baseName = path.basename(inputPath, path.extname(inputPath));
  const generatedPath = path.join(outputDir, `${baseName}.pdf`);

  if (!fs.existsSync(generatedPath)) {
    throw new Error("LibreOffice não gerou o PDF esperado para: " + inputPath);
  }

  return generatedPath;
}
