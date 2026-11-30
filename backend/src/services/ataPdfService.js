import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import PDFDocument from "pdfkit";

// ─────────────────────────────────────────────────────────────
// Gera o PDF da Ata de Reunião no modelo oficial FOR_ASQL.01
// (cabeçalho e rodapé do formulário em todas as páginas).
// ─────────────────────────────────────────────────────────────

const MODELO = {
  instituicao: "HOSPITAL BENEMÉRITA SOCIEDADE PORTUGUESA BENEFICENTE - PARÁ",
  tipo: "FORMULÁRIO",
  titulo: "ATA DE REUNIÃO",
  codigo: "FOR_ASQL.01",
  versao: "02",
  emissao: "14/07/2021",
  revisao: "14/07/2026",
  validade: "00",
  elaboracao: "Assessoria de Qualidade - ASQL",
  aprovacao: "Presidência - PRES",
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGO = path.resolve(__dirname, "../../assets/bp-logo.png");

const PAGE_W = 595.28; // A4
const PAGE_H = 841.89;
const M = 40; // margem lateral
const W = PAGE_W - M * 2;
const HEADER_TOP = 28;
const HEADER_H = 62;
const FOOTER_H = 34;
const FOOTER_TOP = PAGE_H - 28 - FOOTER_H;

function dataBr(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  return m ? m[3] + "/" + m[2] + "/" + m[1] : String(iso || "");
}

function desenharCabecalho(doc, pagina, total) {
  const y = HEADER_TOP;
  const c1 = 215; // instituição (com logo)
  const c3 = 120; // código / versão / página
  const c2 = W - c1 - c3;

  doc.save().lineWidth(0.8).strokeColor("#000");
  doc.rect(M, y, W, HEADER_H).stroke();
  doc.moveTo(M + c1, y).lineTo(M + c1, y + HEADER_H).stroke();
  doc.moveTo(M + c1 + c2, y).lineTo(M + c1 + c2, y + HEADER_H).stroke();
  doc.restore();

  let textoX = M + 6;
  let textoW = c1 - 12;
  if (fs.existsSync(LOGO)) {
    try {
      doc.image(LOGO, M + 6, y + 13, { fit: [62, 36], valign: "center" });
      textoX = M + 74;
      textoW = c1 - 80;
    } catch {
      /* logo inválido: segue só com o texto */
    }
  }
  doc.font("Helvetica-Bold").fontSize(8).fillColor("#000");
  const hInst = doc.heightOfString(MODELO.instituicao, { width: textoW, align: "center" });
  doc.text(MODELO.instituicao, textoX, y + (HEADER_H - hInst) / 2, { width: textoW, align: "center" });

  doc.font("Helvetica-Bold").fontSize(10);
  doc.text(MODELO.tipo, M + c1, y + 14, { width: c2, align: "center" });
  doc.fontSize(12).text(MODELO.titulo, M + c1, y + 32, { width: c2, align: "center" });

  doc.font("Helvetica").fontSize(8.5);
  const x3 = M + c1 + c2 + 6;
  doc.text("Código: " + MODELO.codigo, x3, y + 10, { width: c3 - 12 });
  doc.text("Versão: " + MODELO.versao, x3, y + 26, { width: c3 - 12 });
  doc.text("Página " + pagina + " / " + total, x3, y + 42, { width: c3 - 12 });
}

function desenharRodape(doc) {
  const y = FOOTER_TOP;
  const cols = [
    { w: 95, t: "Emissão: " + MODELO.emissao },
    { w: 110, t: "Últ. Revisão: " + MODELO.revisao },
    { w: 70, t: "Validade: " + MODELO.validade },
    { w: 120, t: "Elaboração/Revisão\n" + MODELO.elaboracao },
  ];
  cols.push({ w: W - cols.reduce((s, c) => s + c.w, 0), t: "Aprovação\n" + MODELO.aprovacao });

  doc.save().lineWidth(0.8).strokeColor("#000");
  doc.rect(M, y, W, FOOTER_H).stroke();
  let x = M;
  doc.font("Helvetica").fontSize(7.5).fillColor("#000");
  cols.forEach((c, i) => {
    if (i > 0) doc.moveTo(x, y).lineTo(x, y + FOOTER_H).stroke();
    const h = doc.heightOfString(c.t, { width: c.w - 8, align: "center" });
    doc.text(c.t, x + 4, y + (FOOTER_H - h) / 2, { width: c.w - 8, align: "center" });
    x += c.w;
  });
  doc.restore();
}

// Campo "RÓTULO:" com o texto escrito pelo usuário (quebra de página automática)
function campo(doc, rotulo, valor, { minAltura = 0 } = {}) {
  const texto = String(valor || "").trim();
  if (doc.y > FOOTER_TOP - 60) doc.addPage();
  doc.moveDown(0.6);
  doc.font("Helvetica-Bold").fontSize(10).fillColor("#000").text(rotulo, M, doc.y, { width: W });
  doc.moveDown(0.2);
  const inicio = doc.y;
  doc.font("Helvetica").fontSize(10).text(texto || " ", M, doc.y, { width: W, align: "justify" });
  if (doc.y - inicio < minAltura && doc.y + (minAltura - (doc.y - inicio)) < FOOTER_TOP - 20) {
    doc.y = inicio + minAltura;
  }
  const yLinha = doc.y + 3;
  doc.save().lineWidth(0.4).strokeColor("#999").moveTo(M, yLinha).lineTo(M + W, yLinha).stroke().restore();
  doc.y = yLinha + 2;
}

// Campos curtos lado a lado: LOCAL / DATA / HORÁRIO
function linhaInfo(doc, ata) {
  doc.moveDown(0.6);
  const y = doc.y;
  const itens = [
    { r: "LOCAL: ", v: ata.local, w: W * 0.5 },
    { r: "DATA: ", v: dataBr(ata.data), w: W * 0.22 },
    { r: "HORÁRIO: ", v: ata.horario, w: W * 0.28 },
  ];
  let x = M;
  let maxY = y;
  for (const it of itens) {
    doc.font("Helvetica-Bold").fontSize(10).text(it.r, x, y, { width: it.w - 8, continued: true });
    doc.font("Helvetica").text(String(it.v || "").trim() || " ");
    maxY = Math.max(maxY, doc.y);
    x += it.w;
  }
  doc.y = maxY + 3;
  doc.save().lineWidth(0.4).strokeColor("#999").moveTo(M, doc.y).lineTo(M + W, doc.y).stroke().restore();
  doc.y += 2;
}

// Tabela NOME | CARGO | SETOR (SIGLA) | ASSINATURA (assinatura à mão, depois de impresso)
function tabelaAssinaturas(doc, participantes) {
  const cols = [
    { k: "nome", t: "NOME", w: W * 0.32 },
    { k: "cargo", t: "CARGO", w: W * 0.22 },
    { k: "setor", t: "SETOR (SIGLA)", w: W * 0.16 },
    { k: "assinatura", t: "ASSINATURA", w: W * 0.3 },
  ];
  const linhas = participantes.length ? participantes : [];
  const vazias = Math.max(0, 6 - linhas.length);
  const todas = linhas.concat(Array.from({ length: vazias }, () => ({})));

  const cabecalho = () => {
    const y = doc.y;
    let x = M;
    doc.save().rect(M, y, W, 20).fillAndStroke("#e5e7eb", "#000").restore();
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#000");
    cols.forEach((c, i) => {
      if (i > 0) doc.save().lineWidth(0.8).moveTo(x, y).lineTo(x, y + 20).stroke().restore();
      doc.text(c.t, x + 4, y + 6, { width: c.w - 8, align: "center" });
      x += c.w;
    });
    doc.y = y + 20;
  };

  if (doc.y > FOOTER_TOP - 90) doc.addPage();
  doc.moveDown(0.8);
  cabecalho();

  doc.font("Helvetica").fontSize(9);
  for (const p of todas) {
    const alturas = cols.map((c) =>
      c.k === "assinatura" ? 0 : doc.heightOfString(String(p[c.k] || ""), { width: c.w - 8 })
    );
    const h = Math.max(26, Math.max(...alturas) + 12);
    if (doc.y + h > FOOTER_TOP - 10) {
      doc.addPage();
      cabecalho();
      doc.font("Helvetica").fontSize(9);
    }
    const y = doc.y;
    let x = M;
    doc.save().lineWidth(0.8).rect(M, y, W, h).stroke().restore();
    cols.forEach((c, i) => {
      if (i > 0) doc.save().lineWidth(0.8).moveTo(x, y).lineTo(x, y + h).stroke().restore();
      if (c.k !== "assinatura") {
        doc.text(String(p[c.k] || ""), x + 4, y + 6, { width: c.w - 8 });
      }
      x += c.w;
    });
    doc.y = y + h;
  }
}

export function gerarAtaPdf(ata, destino) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      bufferPages: true,
      margins: { top: HEADER_TOP + HEADER_H + 16, bottom: PAGE_H - FOOTER_TOP + 10, left: M, right: M },
      info: { Title: "Ata de Reunião - " + (ata.pauta || "").slice(0, 80), Author: "Intranet HBP" },
    });

    const out = fs.createWriteStream(destino);
    out.on("finish", resolve);
    out.on("error", reject);
    doc.on("error", reject);
    doc.pipe(out);

    campo(doc, "PAUTA DA REUNIÃO:", ata.pauta);
    linhaInfo(doc, ata);
    campo(doc, "SETORES PARTICIPANTES:", ata.setores);
    campo(doc, "DESENVOLVIMENTO:", ata.desenvolvimento, { minAltura: 120 });
    campo(doc, "DELIBERAÇÕES:", ata.deliberacoes, { minAltura: 60 });
    campo(doc, "PENDÊNCIAS:", ata.pendencias, { minAltura: 40 });
    tabelaAssinaturas(doc, ata.participantes || []);

    // Cabeçalho e rodapé em todas as páginas (margens zeradas para não abrir página nova)
    const range = doc.bufferedPageRange();
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(range.start + i);
      const margens = doc.page.margins;
      doc.page.margins = { top: 0, bottom: 0, left: 0, right: 0 };
      desenharCabecalho(doc, i + 1, range.count);
      desenharRodape(doc);
      doc.page.margins = margens;
    }

    doc.end();
  });
}
