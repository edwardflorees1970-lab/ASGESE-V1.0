import escudoPeruUrl from "../assets/escudo_peru.png";
import logoUgelUrl from "../assets/logo_ugel.png";
import type {
  CoverageSummaryRow,
  EditableNarrativeDraft,
  SectionComplianceRow,
  SpecialistMonitoringReport,
  SpecialistReportMetadata,
  TerritorialAlertRow,
} from "./specialistReportBuilder";

const numFmt = new Intl.NumberFormat("es-PE");
const pctFmt = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dateShortFmt = new Intl.DateTimeFormat("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" });
const ROMANS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

export type SpecialistExportOptions = {
  report: SpecialistMonitoringReport;
  metadata: SpecialistReportMetadata;
  narrative: EditableNarrativeDraft;
  includeQuestions: boolean;
  includeInstitutionAlerts?: boolean;
  includeAnnex: boolean;
};

function safeFilename(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase()
    .slice(0, 48);
}

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function multilineToHtml(text: string): string {
  return escapeHtml(text.trim() || "—").replace(/\r?\n/g, "<br/>");
}

function formatIsoDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "—";
  return dateShortFmt.format(parsed);
}

type LoadedImageAsset = {
  dataUrl: string;
  ratio: number;
};

async function loadImageAsset(assetUrl: string, fallbackRatio: number): Promise<LoadedImageAsset | null> {
  try {
    const response = await fetch(assetUrl);
    if (!response.ok) return null;
    const blob = await response.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.onerror = () => reject(new Error("No se pudo leer la imagen institucional."));
      reader.readAsDataURL(blob);
    });
    const ratio = await new Promise<number>((resolve) => {
      const img = new Image();
      img.onload = () =>
        resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : fallbackRatio);
      img.onerror = () => resolve(fallbackRatio);
      img.src = dataUrl;
    });
    return { dataUrl, ratio };
  } catch {
    return null;
  }
}

function isGenericAxis(axis: string): boolean {
  const norm = axis.trim().toLocaleLowerCase("es");
  return !norm || norm === "respuesta" || norm === "general";
}

function buildBaseFilename(metadata: SpecialistReportMetadata): string {
  const date = metadata.generatedAt.toISOString().slice(0, 10);
  const cleanNumber = metadata.reportNumber.replace(/_+/g, "").trim();
  const hasRealNumber = /\d{1,4}\s*-\s*20\d{2}/.test(cleanNumber);
  const baseLabel = hasRealNumber ? cleanNumber : `informe_${metadata.specialistName || metadata.reportTitle}`;
  const slug = safeFilename(baseLabel) || "informe_monitoreo";
  return `asgese_${slug}_${date}`;
}

function makeRomanCounter() {
  let idx = 0;
  return () => ROMANS[idx++] ?? String(idx);
}

function complianceRgb(pct: number | null): [number, number, number] {
  if (pct === null) return [148, 163, 184];
  if (pct >= 80) return [11, 150, 98];
  if (pct >= 50) return [217, 119, 6];
  return [220, 38, 38];
}

/* ============================================================================
   1. EXPORTACIÓN PDF OFICIAL COMPLETO (A4 VERTICAL — INFORME TÉCNICO UGEL 06)
   ============================================================================ */
export async function exportSpecialistReportPdf(options: SpecialistExportOptions): Promise<void> {
  const {
    report,
    metadata,
    narrative,
    includeQuestions,
    includeInstitutionAlerts = true,
    includeAnnex,
  } = options;
  const [{ jsPDF }, { default: autoTable }, escudoAsset, ugelAsset] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    loadImageAsset(escudoPeruUrl, 128 / 165),
    loadImageAsset(logoUgelUrl, 494 / 110),
  ]);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const M = 14;
  const contentW = pageW - M * 2;
  const generatedStr = metadata.generatedAt.toLocaleString("es-PE");
  const cleanReportNumber = metadata.reportNumber.trim();
  const footerDocLabel = cleanReportNumber || "Informe Técnico ASGESE";
  const nextRoman = makeRomanCounter();

  const getLastY = () => (doc as typeof doc & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 36;

  const drawHeaderFooter = () => {
    // Franja superior institucional MINEDU · DRELM · UGEL 06 · ASGESE
    doc.setFillColor(12, 34, 66);
    doc.rect(0, 0, pageW, 25, "F");
    doc.setFillColor(24, 128, 184);
    doc.rect(0, 25, pageW, 1.2, "F");

    // Escudo del Perú con relación de aspecto exacta (sin deformación)
    if (escudoAsset) {
      try {
        const boxW = 14.5;
        const boxH = 18;
        const boxX = M;
        const boxY = 3.5;
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(boxX, boxY, boxW, boxH, 1.8, 1.8, "F");
        const maxImgW = boxW - 2.4;
        const maxImgH = boxH - 2.4;
        const drawH = Math.min(maxImgH, maxImgW / escudoAsset.ratio);
        const drawW = drawH * escudoAsset.ratio;
        const imgX = boxX + (boxW - drawW) / 2;
        const imgY = boxY + (boxH - drawH) / 2;
        doc.addImage(escudoAsset.dataUrl, "PNG", imgX, imgY, drawW, drawH);
      } catch {
        // Ignorar fallo de imagen
      }
    }

    // Marca UGEL 06 a la derecha con relación de aspecto exacta
    if (ugelAsset) {
      try {
        const pillW = 26;
        const pillH = 8.4;
        const pillX = pageW - M - pillW;
        const pillY = 8.3;
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(pillX, pillY, pillW, pillH, 1.6, 1.6, "F");
        const maxImgW = pillW - 3.6;
        const maxImgH = pillH - 2.6;
        const drawH = Math.min(maxImgH, maxImgW / ugelAsset.ratio);
        const drawW = drawH * ugelAsset.ratio;
        const imgX = pillX + (pillW - drawW) / 2;
        const imgY = pillY + (pillH - drawH) / 2;
        doc.addImage(ugelAsset.dataUrl, "PNG", imgX, imgY, drawW, drawH);
      } catch {
        // Ignorar fallo de imagen
      }
    }

    const textX = escudoAsset ? M + 18 : M;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.2);
    doc.setTextColor(147, 197, 253);
    doc.text("MINISTERIO DE EDUCACIÓN · DIRECCIÓN REGIONAL DE EDUCACIÓN DE LIMA METROPOLITANA", textX, 6.8);
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(9.6);
    doc.text("UNIDAD DE GESTIÓN EDUCATIVA LOCAL N.° 06 — ATE", textX, 11.7);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.8);
    doc.setTextColor(219, 234, 254);
    doc.text("Área de Supervisión y Gestión del Servicio Educativo (ASGESE)", textX, 16.4);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.8);
    doc.setTextColor(191, 214, 238);
    doc.text(`Supervisión y Gestión del Servicio Educativo · Emitido: ${generatedStr}`, textX, 21.0);

    // Pie de página
    doc.setDrawColor(210, 220, 232);
    doc.line(M, pageH - 12, pageW - M, pageH - 12);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(90, 106, 122);
    doc.text(`${footerDocLabel} · ${metadata.specialistName}`, M, pageH - 7, { maxWidth: contentW - 28 });
  };

  let cursorY = 32;
  const ensureSpace = (neededMm: number) => {
    if (cursorY + neededMm > pageH - 18) {
      doc.addPage();
      drawHeaderFooter();
      cursorY = 32;
    }
  };

  const drawSectionHeading = (numeral: string, title: string) => {
    ensureSpace(14);
    doc.setFillColor(235, 243, 251);
    doc.roundedRect(M, cursorY, contentW, 7.5, 1.5, 1.5, "F");
    doc.setFillColor(24, 95, 165);
    doc.rect(M, cursorY, 2.2, 7.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.3);
    doc.setTextColor(15, 42, 76);
    doc.text(`${numeral}. ${title}`, M + 5, cursorY + 5.1);
    cursorY += 10.5;
  };

  const drawParagraph = (text: string, fontSize = 8.4) => {
    const clean = text.trim() || "—";
    doc.setFont("helvetica", "normal");
    doc.setFontSize(fontSize);
    doc.setTextColor(30, 41, 59);
    const lines = doc.splitTextToSize(clean, contentW) as string[];
    const lineHeight = fontSize * 0.48;
    for (const line of lines) {
      ensureSpace(lineHeight + 2);
      doc.text(line, M, cursorY);
      cursorY += lineHeight;
    }
    cursorY += 2.5;
  };

  const drawVectorBars = (title: string, items: CoverageSummaryRow[], maxItems = 8) => {
    const slice = items.slice(0, maxItems);
    if (!slice.length) return;
    ensureSpace(12 + slice.length * 6.5);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.2);
    doc.setTextColor(30, 58, 95);
    doc.text(title, M, cursorY);
    cursorY += 4.5;

    const maxVal = Math.max(1, ...slice.map((i) => i.total));
    const labelW = 46;
    const barMaxW = contentW - labelW - 38;

    for (const item of slice) {
      ensureSpace(7);
      const cleanLabel = item.label.length > 26 ? `${item.label.slice(0, 25)}…` : item.label;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.4);
      doc.setTextColor(30, 41, 59);
      doc.text(cleanLabel, M, cursorY + 3.2);

      doc.setFillColor(232, 238, 245);
      doc.roundedRect(M + labelW, cursorY, barMaxW, 4.2, 1, 1, "F");

      const totalBarW = Math.max(1.5, (item.total / maxVal) * barMaxW);
      const finBarW = item.total > 0 ? (item.finalizadas / item.total) * totalBarW : 0;
      if (finBarW > 0) {
        doc.setFillColor(11, 150, 98);
        doc.roundedRect(M + labelW, cursorY, finBarW, 4.2, 1, 1, "F");
      }
      if (item.enProceso > 0) {
        doc.setFillColor(217, 119, 6);
        doc.rect(M + labelW + finBarW, cursorY, Math.max(0.8, totalBarW - finBarW), 4.2, "F");
      }

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.2);
      doc.setTextColor(15, 23, 42);
      doc.text(
        `${numFmt.format(item.total)} (${pctFmt.format(item.cierrePct)}% cierre)`,
        M + labelW + barMaxW + 2.5,
        cursorY + 3.2,
      );
      cursorY += 6;
    }
    cursorY += 3;
  };

  const drawSectionComplianceBars = (title: string, sections: SectionComplianceRow[]) => {
    if (!sections.length) return;
    ensureSpace(12 + Math.min(sections.length, 6) * 6.5);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.2);
    doc.setTextColor(30, 58, 95);
    doc.text(title, M, cursorY);
    cursorY += 4.5;

    const labelW = 66;
    const barMaxW = contentW - labelW - 44;

    for (const sec of sections) {
      ensureSpace(7.5);
      const cleanLabel = sec.sectionTitle.length > 39 ? `${sec.sectionTitle.slice(0, 38)}…` : sec.sectionTitle;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.1);
      doc.setTextColor(30, 41, 59);
      doc.text(cleanLabel, M, cursorY + 3.2);

      doc.setFillColor(232, 238, 245);
      doc.roundedRect(M + labelW, cursorY, barMaxW, 4.2, 1, 1, "F");

      const pct = sec.complianceAvgPct ?? 0;
      const fillW = Math.max(sec.complianceAvgPct !== null ? 1.5 : 0, (Math.min(100, pct) / 100) * barMaxW);
      const [r, g, b] = complianceRgb(sec.complianceAvgPct);
      if (fillW > 0) {
        doc.setFillColor(r, g, b);
        doc.roundedRect(M + labelW, cursorY, fillW, 4.2, 1, 1, "F");
      }

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(15, 23, 42);
      const rightText =
        sec.complianceAvgPct !== null
          ? `${pctFmt.format(sec.complianceAvgPct)}% (${sec.favorableCount}L / ${sec.criticalCount}B)`
          : `Contextual (${sec.totalQuestions})`;
      doc.text(rightText, M + labelW + barMaxW + 2.5, cursorY + 3.2);
      cursorY += 6.2;
    }
    cursorY += 3;
  };

  // Dibujar encabezado de página 1
  drawHeaderFooter();

  // Título y tabla de cabecera formal del informe
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.8);
  doc.setTextColor(12, 34, 66);
  doc.text(metadata.reportTitle.toUpperCase() || "INFORME DE RESULTADOS DE SUPERVISIÓN ASGESE", pageW / 2, cursorY, {
    align: "center",
    maxWidth: contentW,
  });
  cursorY += 5.5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(24, 95, 165);
  doc.text(cleanReportNumber || `INFORME N.° ______ -${metadata.generatedAt.getFullYear()}-UGEL.06/ASGESE`, pageW / 2, cursorY, {
    align: "center",
  });
  cursorY += 5;

  autoTable(doc, {
    startY: cursorY,
    body: [
      ["PARA", metadata.recipient || "Jefatura del Área de Supervisión y Gestión del Servicio Educativo — ASGESE"],
      ["DE", `${metadata.specialistName}${metadata.specialistRole ? ` · ${metadata.specialistRole}` : ""}`],
      ["PERIODO DE EJECUCIÓN", report.summary.dateRangeLabel],
      ["CRITERIOS / ALCANCE", metadata.scopeSummary || "Todos los registros de producción"],
    ],
    theme: "grid",
    styles: { fontSize: 7.8, cellPadding: 2, textColor: [30, 41, 59] },
    columnStyles: {
      0: { cellWidth: 42, fontStyle: "bold", fillColor: [241, 245, 249], textColor: [15, 42, 76] },
      1: { cellWidth: contentW - 42 },
    },
    rowPageBreak: "avoid",
    margin: { left: M, right: M, top: 29, bottom: 16 },
    didDrawPage: drawHeaderFooter,
  });
  cursorY = getLastY() + 6;

  // I. Resumen Ejecutivo, Avance Operativo e Índice de Cumplimiento
  drawSectionHeading(nextRoman(), "RESUMEN EJECUTIVO, AVANCE OPERATIVO E ÍNDICE DE RESULTADOS");
  const kpiHead = ["Fichas", "Finalizadas", "En proc.", "% Cierre", "IIEE"];
  const kpiBody = [
    numFmt.format(report.summary.totalRuns),
    numFmt.format(report.summary.finalizedRuns),
    numFmt.format(report.summary.draftRuns),
    `${pctFmt.format(report.summary.completionRate)}%`,
    numFmt.format(report.summary.uniqueInstitutions),
  ];
  if (report.summary.goalTotal !== null && report.summary.goalProgressPct !== null) {
    kpiHead.push("Meta", "% Meta");
    kpiBody.push(numFmt.format(report.summary.goalTotal), `${pctFmt.format(report.summary.goalProgressPct)}%`);
  }
  if (report.contentAnalysis.overallCompliancePct !== null) {
    kpiHead.push("% Cumpl. ficha");
    kpiBody.push(`${pctFmt.format(report.contentAnalysis.overallCompliancePct)}%`);
  }

  autoTable(doc, {
    startY: cursorY,
    head: [kpiHead],
    body: [kpiBody],
    theme: "grid",
    styles: { fontSize: 8.2, halign: "center", cellPadding: 2.3, fontStyle: "bold" },
    headStyles: { fillColor: [20, 52, 84], textColor: 255, fontSize: 7.3 },
    rowPageBreak: "avoid",
    margin: { left: M, right: M, top: 29, bottom: 16 },
    didDrawPage: drawHeaderFooter,
  });
  cursorY = getLastY() + 5;
  drawParagraph(narrative.resumenGeneral);

  // II. Resultados por Monitoreo
  if (report.byMonitoring.length > 0) {
    drawSectionHeading(nextRoman(), "RESULTADOS POR MONITOREO");
    autoTable(doc, {
      startY: cursorY,
      head: [["Monitoreo", "Periodo", "Total", "Final.", "Proc.", "% Cierre", "IIEE", "Meta", "% Meta"]],
      body: report.byMonitoring.map((row) => [
        row.monitoreo,
        `${row.firstDate} – ${row.lastDate}`,
        numFmt.format(row.total),
        numFmt.format(row.finalizadas),
        numFmt.format(row.enProceso),
        `${pctFmt.format(row.cierrePct)}%`,
        numFmt.format(row.instituciones),
        row.metaFichas !== null ? numFmt.format(row.metaFichas) : "—",
        row.metaCumplimientoPct !== null ? `${pctFmt.format(row.metaCumplimientoPct)}%` : "—",
      ]),
      theme: "striped",
      styles: { fontSize: 7.1, cellPadding: 1.8, overflow: "linebreak" },
      headStyles: { fillColor: [20, 52, 84], textColor: 255, fontStyle: "bold" },
      columnStyles: {
        2: { halign: "right" },
        3: { halign: "right" },
        4: { halign: "right" },
        5: { halign: "right", fontStyle: "bold" },
        6: { halign: "right" },
        7: { halign: "right" },
        8: { halign: "right", fontStyle: "bold" },
      },
      rowPageBreak: "avoid",
      margin: { left: M, right: M, top: 29, bottom: 16 },
      didDrawPage: drawHeaderFooter,
    });
    cursorY = getLastY() + 6;
  }

  // III. Resultados Operativos y de Contenido por Ficha / Bloque Temático
  const compByTemplate = new Map(report.contentAnalysis.byTemplateContent.map((t) => [t.templateName, t.complianceAvgPct]));
  if (report.byTemplate.length > 0 || report.contentAnalysis.byTemplateContent.length > 0) {
    drawSectionHeading(nextRoman(), "RESULTADOS OPERATIVOS Y DESEMPEÑO POR FICHA Y BLOQUE TEMÁTICO");
    if (report.byTemplate.length > 0) {
      autoTable(doc, {
        startY: cursorY,
        head: [["Instrumento / Ficha", "Monitoreo", "Total", "Final.", "Proc.", "% Cierre", "IIEE", "% Cumpl."]],
        body: report.byTemplate.map((row) => {
          const comp = compByTemplate.get(row.ficha) ?? null;
          return [
            row.ficha,
            row.monitoreo,
            numFmt.format(row.total),
            numFmt.format(row.finalizadas),
            numFmt.format(row.enProceso),
            `${pctFmt.format(row.cierrePct)}%`,
            numFmt.format(row.instituciones),
            comp !== null ? `${pctFmt.format(comp)}%` : "—",
          ];
        }),
        theme: "striped",
        styles: { fontSize: 7.1, cellPadding: 1.8, overflow: "linebreak" },
        headStyles: { fillColor: [20, 52, 84], textColor: 255, fontStyle: "bold" },
        columnStyles: {
          2: { halign: "right" },
          3: { halign: "right" },
          4: { halign: "right" },
          5: { halign: "right", fontStyle: "bold" },
          6: { halign: "right" },
          7: { halign: "right", fontStyle: "bold" },
        },
        rowPageBreak: "avoid",
        margin: { left: M, right: M, top: 29, bottom: 16 },
        didDrawPage: drawHeaderFooter,
      });
      cursorY = getLastY() + 5;
    }

    // Por cada ficha: barras de cumplimiento por sección + Top 5 fortalezas vs brechas
    for (const tpl of report.contentAnalysis.byTemplateContent) {
      const tplLabel =
        report.contentAnalysis.byTemplateContent.length > 1
          ? `Cumplimiento por sección — ${tpl.templateName.slice(0, 68)}${tpl.templateName.length > 68 ? "…" : ""} (L=Logro, B=Brecha)`
          : "Cumplimiento promedio por bloque / sección de la ficha (L=Logro/Sin alerta · B=Brecha/Alerta)";
      drawSectionComplianceBars(tplLabel, tpl.sections);

      const maxRows = Math.max(tpl.topStrengths.length, tpl.topGaps.length);
      if (maxRows > 0) {
        const pairBody = Array.from({ length: maxRows }, (_, idx) => {
          const s = tpl.topStrengths[idx];
          const g = tpl.topGaps[idx];
          return [
            s ? `N.° ${s.seq} (${pctFmt.format(s.favorablePct ?? 0)}%): ${s.questionText}` : "—",
            g ? `N.° ${g.seq} (${pctFmt.format(g.favorablePct ?? 0)}%): ${g.questionText}` : "—",
          ];
        });
        autoTable(doc, {
          startY: cursorY,
          head: [["Top 5 Fortalezas verificadas (% cumplimiento favorable)", "Top 5 Brechas / Alertas prioritarias (% cumplimiento favorable)"]],
          body: pairBody,
          theme: "grid",
          styles: { fontSize: 6.9, cellPadding: 1.8, overflow: "linebreak", valign: "top" },
          headStyles: { fillColor: [20, 52, 84], textColor: 255, fontStyle: "bold" },
          columnStyles: {
            0: { cellWidth: contentW / 2, fillColor: [240, 253, 244] },
            1: { cellWidth: contentW / 2, fillColor: [254, 242, 242] },
          },
          rowPageBreak: "avoid",
          margin: { left: M, right: M, top: 29, bottom: 16 },
          didDrawPage: drawHeaderFooter,
        });
        cursorY = getLastY() + 6;
      }
    }
  }

  // IV. Cobertura Territorial y Concentración de Observaciones
  drawSectionHeading(nextRoman(), "COBERTURA TERRITORIAL Y CONCENTRACIÓN DE OBSERVACIONES");
  drawVectorBars("Distribución por Distrito (Verde: Finalizadas · Ámbar: En proceso)", report.byDistrict, 8);
  drawVectorBars("Distribución por Nivel Educativo", report.byLevel, 6);

  if (report.contentAnalysis.institutionAlerts.length > 0 && report.contentAnalysis.territorialAlerts.byDistrict.length > 0) {
    ensureSpace(14);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.1);
    doc.setTextColor(30, 58, 95);
    doc.text("Concentración de observaciones críticas por Distrito", M, cursorY);
    cursorY += 3.5;
    autoTable(doc, {
      startY: cursorY,
      head: [["Distrito", "Fichas", "Con alerta crít.", "% Con alerta", "Obs. críticas", "Obs. moderadas", "Prom. obs./IE"]],
      body: report.contentAnalysis.territorialAlerts.byDistrict.map((row) => [
        row.label,
        numFmt.format(row.totalRuns),
        numFmt.format(row.runsWithCritical),
        `${pctFmt.format(row.pctWithCritical)}%`,
        numFmt.format(row.totalCriticalAlerts),
        numFmt.format(row.totalModerateAlerts),
        pctFmt.format(row.avgAlertsPerRun),
      ]),
      theme: "striped",
      styles: { fontSize: 7.1, cellPadding: 1.7 },
      headStyles: { fillColor: [20, 52, 84], textColor: 255 },
      columnStyles: {
        1: { halign: "right" },
        2: { halign: "right", fontStyle: "bold" },
        3: { halign: "right" },
        4: { halign: "right" },
        5: { halign: "right" },
        6: { halign: "right", fontStyle: "bold" },
      },
      rowPageBreak: "avoid",
      margin: { left: M, right: M, top: 29, bottom: 16 },
      didDrawPage: drawHeaderFooter,
    });
    cursorY = getLastY() + 6;
  }

  if (report.byRei.length > 0) {
    autoTable(doc, {
      startY: cursorY,
      head: [["Red Educativa (REI)", "Total", "Finalizadas", "En proceso", "% Cierre", "IIEE únicas", "% del corte"]],
      body: report.byRei.map((row) => [
        row.label,
        numFmt.format(row.total),
        numFmt.format(row.finalizadas),
        numFmt.format(row.enProceso),
        `${pctFmt.format(row.cierrePct)}%`,
        numFmt.format(row.instituciones),
        `${pctFmt.format(row.sharePct)}%`,
      ]),
      theme: "striped",
      styles: { fontSize: 7.2, cellPadding: 1.7 },
      headStyles: { fillColor: [20, 52, 84], textColor: 255 },
      columnStyles: {
        1: { halign: "right" },
        2: { halign: "right" },
        3: { halign: "right" },
        4: { halign: "right", fontStyle: "bold" },
        5: { halign: "right" },
        6: { halign: "right" },
      },
      rowPageBreak: "avoid",
      margin: { left: M, right: M, top: 29, bottom: 16 },
      didDrawPage: drawHeaderFooter,
    });
    cursorY = getLastY() + 6;
  }

  // V. Resultados por Preguntas e Interpretación (ordenados por sección real de la ficha)
  if (includeQuestions && report.questionInsights.length > 0) {
    drawSectionHeading(nextRoman(), "ANÁLISIS E INTERPRETACIÓN DE RESULTADOS POR PREGUNTA");
    autoTable(doc, {
      startY: cursorY,
      head: [["N.°", "Pregunta / Aspecto supervisado", "Respuestas y Porcentajes", "Evaluación e Interpretación"]],
      body: report.questionInsights.map((q, idx) => [
        `${idx + 1}`,
        `${q.questionText}\n[${q.sectionTitle}${isGenericAxis(q.axis) ? "" : ` · ${q.axis}`} · Base: ${numFmt.format(q.totalResponses)} resp.]`,
        q.distribution.map((d) => `${d.label}: ${numFmt.format(d.value)} (${pctFmt.format(d.percentage)}%)`).join("\n"),
        `${q.assessmentLabel.toUpperCase()}\n${q.interpretation}`,
      ]),
      theme: "grid",
      styles: { fontSize: 6.8, cellPadding: 1.8, overflow: "linebreak", valign: "top" },
      headStyles: { fillColor: [20, 52, 84], textColor: 255, fontStyle: "bold" },
      columnStyles: {
        0: { cellWidth: 10, halign: "center", fontStyle: "bold" },
        1: { cellWidth: 63 },
        2: { cellWidth: 41 },
        3: { cellWidth: contentW - 114 },
      },
      didParseCell: (hookData) => {
        if (hookData.section === "body" && hookData.column.index === 3) {
          const item = report.questionInsights[hookData.row.index];
          if (item?.assessment === "favorable") hookData.cell.styles.fillColor = [240, 253, 244];
          else if (item?.assessment === "moderado") hookData.cell.styles.fillColor = [255, 251, 235];
          else if (item?.assessment === "critico") hookData.cell.styles.fillColor = [254, 242, 242];
        }
      },
      rowPageBreak: "avoid",
      margin: { left: M, right: M, top: 29, bottom: 16 },
      didDrawPage: drawHeaderFooter,
    });
    cursorY = getLastY() + 6;
  }

  // VI. IIEE Focalizadas con Observaciones Prioritarias
  if (includeInstitutionAlerts && report.contentAnalysis.institutionAlerts.length > 0) {
    const alertList = report.contentAnalysis.institutionAlerts;
    drawSectionHeading(
      nextRoman(),
      `IIEE FOCALIZADAS CON OBSERVACIONES PARA SEGUIMIENTO (${numFmt.format(alertList.length)})`,
    );
    drawParagraph(
      `Se priorizan las instituciones educativas según la cantidad de observaciones críticas y moderadas detectadas en la ficha (el libro Excel incluye el desglose completo por cada ítem).`,
      7.4,
    );
    autoTable(doc, {
      startY: cursorY,
      head: [["N.°", "Cód. Mod.", "Institución Educativa", "Distrito / REI", "Crít.", "Mod.", "Observaciones prioritarias"]],
      body: alertList.map((ie, idx) => {
        const preview = ie.alerts
          .slice(0, 4)
          .map((a) => `• N.° ${a.seq}: ${a.questionText.length > 68 ? `${a.questionText.slice(0, 67)}…` : a.questionText}`)
          .join("\n");
        const extra = ie.alerts.length > 4 ? `\n(+ ${ie.alerts.length - 4} observación(es) adicional(es))` : "";
        return [
          String(idx + 1),
          ie.codigoModular,
          `${ie.institucionName}\n(${ie.nivel})`,
          `${ie.distrito}\nREI ${ie.rei}`,
          String(ie.criticalCount),
          String(ie.moderateCount),
          `${preview}${extra}`,
        ];
      }),
      theme: "grid",
      styles: { fontSize: 6.5, cellPadding: 1.5, overflow: "linebreak", valign: "top" },
      headStyles: { fillColor: [20, 52, 84], textColor: 255, fontStyle: "bold" },
      columnStyles: {
        0: { cellWidth: 8, halign: "center" },
        1: { cellWidth: 15 },
        2: { cellWidth: 38 },
        3: { cellWidth: 22 },
        4: { cellWidth: 10, halign: "center", fontStyle: "bold" },
        5: { cellWidth: 10, halign: "center" },
        6: { cellWidth: contentW - 103 },
      },
      didParseCell: (hookData) => {
        if (hookData.section === "body" && hookData.column.index === 4) {
          const ie = alertList[hookData.row.index];
          if (ie && ie.criticalCount > 0) hookData.cell.styles.fillColor = [254, 242, 242];
        }
      },
      rowPageBreak: "avoid",
      margin: { left: M, right: M, top: 29, bottom: 16 },
      didDrawPage: drawHeaderFooter,
    });
    cursorY = getLastY() + 6;
  }

  // VII. Logros, Dificultades y Recomendaciones
  drawSectionHeading(nextRoman(), "LOGROS, DIFICULTADES Y RECOMENDACIONES");

  const drawSubBlock = (subTitle: string, bodyText: string) => {
    ensureSpace(14);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(24, 95, 165);
    doc.text(subTitle, M, cursorY);
    cursorY += 4.2;
    drawParagraph(bodyText, 8.2);
  };

  drawSubBlock("Principales logros alcanzados", narrative.logros);
  drawSubBlock("Dificultades y brechas identificadas", narrative.dificultades);
  drawSubBlock("Recomendaciones y acciones de mejora", narrative.recomendaciones);

  // VIII. Anexo — IIEE monitoreadas
  if (includeAnnex && report.detailRows.length > 0) {
    drawSectionHeading(nextRoman(), `ANEXO: RELACIÓN DE INSTITUCIONES EDUCATIVAS MONITOREADAS (${numFmt.format(report.detailRows.length)})`);
    const singleTemplate = report.byTemplate.length === 1 ? report.byTemplate[0].ficha : null;
    if (singleTemplate) {
      drawParagraph(`Instrumento aplicado en los registros del anexo: ${singleTemplate}`, 7.2);
    }
    const annexHead = singleTemplate
      ? [["N.°", "Fecha", "Cód. Mod.", "Institución Educativa", "Nivel", "REI", "Distrito", "Estado"]]
      : [["N.°", "Fecha", "Cód. Mod.", "Institución Educativa", "Nivel", "REI", "Distrito", "Ficha", "Estado"]];
    const annexBody = report.detailRows.map((row, idx) => {
      const base = [
        String(idx + 1),
        formatIsoDate(row.registered_at),
        row.codigo_modular ?? "—",
        row.institucion_name || "Sin institución",
        row.nivel || "—",
        row.rei?.trim() || "Sin REI",
        row.distrito || "—",
      ];
      if (!singleTemplate) {
        const shortTpl = (row.template_name || "—").length > 42 ? `${(row.template_name || "").slice(0, 41)}…` : row.template_name || "—";
        base.push(shortTpl);
      }
      base.push(row.status === "final" ? "Finalizada" : "En proceso");
      return base;
    });
    autoTable(doc, {
      startY: cursorY,
      head: annexHead,
      body: annexBody,
      theme: "striped",
      styles: { fontSize: 6.7, cellPadding: 1.5, overflow: "linebreak" },
      headStyles: { fillColor: [20, 52, 84], textColor: 255, fontStyle: "bold" },
      columnStyles: singleTemplate
        ? {
            0: { cellWidth: 9, halign: "center" },
            1: { cellWidth: 17 },
            2: { cellWidth: 16 },
            4: { cellWidth: 24 },
            5: { cellWidth: 10, halign: "center" },
            6: { cellWidth: 24 },
            7: { cellWidth: 18, halign: "center" },
          }
        : {
            0: { cellWidth: 8, halign: "center" },
            1: { cellWidth: 16 },
            2: { cellWidth: 15 },
          },
      rowPageBreak: "avoid",
      margin: { left: M, right: M, top: 29, bottom: 16 },
      didDrawPage: drawHeaderFooter,
    });
    cursorY = getLastY() + 8;
  }

  // Bloque oficial de firma
  ensureSpace(30);
  cursorY += 10;
  const sigW = 76;
  const sigX = (pageW - sigW) / 2;
  doc.setDrawColor(51, 65, 85);
  doc.line(sigX, cursorY, sigX + sigW, cursorY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(metadata.specialistName, pageW / 2, cursorY + 4.8, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  doc.text(metadata.specialistRole || "Especialista de Supervisión — ASGESE", pageW / 2, cursorY + 9, { align: "center" });
  doc.text("UGEL N.° 06 — ATE", pageW / 2, cursorY + 13, { align: "center" });

  // Numeración "Página X de Y" en todas las páginas
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(90, 106, 122);
    doc.text(`Página ${p} de ${totalPages}`, pageW - M, pageH - 7, { align: "right" });
  }

  doc.save(`${buildBaseFilename(metadata)}.pdf`);
}

/* ============================================================================
   2. EXPORTACIÓN WORD EDITABLE (.DOC — COMPATIBLE 100% MICROSOFT WORD)
   ============================================================================ */
export function exportSpecialistReportWord(options: SpecialistExportOptions): void {
  const {
    report,
    metadata,
    narrative,
    includeQuestions,
    includeInstitutionAlerts = true,
    includeAnnex,
  } = options;
  const generatedStr = metadata.generatedAt.toLocaleString("es-PE");
  const nextRoman = makeRomanCounter();

  const coverageTable = (title: string, rows: CoverageSummaryRow[], colLabel: string) => {
    if (!rows.length) return "";
    return `
      <h3>${escapeHtml(title)}</h3>
      <table>
        <thead>
          <tr>
            <th>${escapeHtml(colLabel)}</th>
            <th class="num">Total</th>
            <th class="num">Finalizadas</th>
            <th class="num">En proceso</th>
            <th class="num">% Cierre</th>
            <th class="num">IIEE únicas</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (r) => `
            <tr>
              <td>${escapeHtml(r.label)}</td>
              <td class="num">${numFmt.format(r.total)}</td>
              <td class="num">${numFmt.format(r.finalizadas)}</td>
              <td class="num">${numFmt.format(r.enProceso)}</td>
              <td class="num"><strong>${pctFmt.format(r.cierrePct)}%</strong></td>
              <td class="num">${numFmt.format(r.instituciones)}</td>
            </tr>`,
            )
            .join("")}
        </tbody>
      </table>
    `;
  };

  const territorialAlertsHtml = (title: string, rows: TerritorialAlertRow[], colLabel: string) => {
    if (!rows.length) return "";
    return `
      <h3>${escapeHtml(title)}</h3>
      <table>
        <thead>
          <tr>
            <th>${escapeHtml(colLabel)}</th>
            <th class="num">Fichas</th>
            <th class="num">Con alerta crít.</th>
            <th class="num">% Con alerta</th>
            <th class="num">Obs. críticas</th>
            <th class="num">Obs. moderadas</th>
            <th class="num">Prom. obs./IE</th>
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (r) => `
            <tr>
              <td>${escapeHtml(r.label)}</td>
              <td class="num">${numFmt.format(r.totalRuns)}</td>
              <td class="num"><strong>${numFmt.format(r.runsWithCritical)}</strong></td>
              <td class="num">${pctFmt.format(r.pctWithCritical)}%</td>
              <td class="num">${numFmt.format(r.totalCriticalAlerts)}</td>
              <td class="num">${numFmt.format(r.totalModerateAlerts)}</td>
              <td class="num"><strong>${pctFmt.format(r.avgAlertsPerRun)}</strong></td>
            </tr>`,
            )
            .join("")}
        </tbody>
      </table>
    `;
  };

  const compByTemplate = new Map(report.contentAnalysis.byTemplateContent.map((t) => [t.templateName, t.complianceAvgPct]));

  const secI = nextRoman();
  const secII = nextRoman();
  const secIII = nextRoman();

  const templateContentHtml = report.contentAnalysis.byTemplateContent
    .map((tpl) => {
      const maxPairs = Math.max(tpl.topStrengths.length, tpl.topGaps.length);
      const pairsRows = Array.from({ length: maxPairs }, (_, idx) => {
        const s = tpl.topStrengths[idx];
        const g = tpl.topGaps[idx];
        return `
          <tr>
            <td style="background:#f0fdf4;">${s ? `<strong>N.° ${s.seq} (${pctFmt.format(s.favorablePct ?? 0)}%):</strong> ${escapeHtml(s.questionText)}` : "—"}</td>
            <td style="background:#fef2f2;">${g ? `<strong>N.° ${g.seq} (${pctFmt.format(g.favorablePct ?? 0)}%):</strong> ${escapeHtml(g.questionText)}` : "—"}</td>
          </tr>`;
      }).join("");
      return `
        <h3>Desempeño por bloque / sección — ${escapeHtml(tpl.templateName)}${tpl.complianceAvgPct !== null ? ` (Promedio: ${pctFmt.format(tpl.complianceAvgPct)}%)` : ""}</h3>
        <table>
          <thead>
            <tr>
              <th>Sección / Bloque temático</th>
              <th class="num">Ítems</th>
              <th class="num">% Cumplimiento</th>
              <th class="num">Logro / Sin alerta</th>
              <th class="num">Moderado</th>
              <th class="num">Brecha / Alerta</th>
            </tr>
          </thead>
          <tbody>
            ${tpl.sections
              .map(
                (sec) => `
              <tr>
                <td>${escapeHtml(sec.sectionTitle)}</td>
                <td class="num">${sec.totalQuestions}</td>
                <td class="num"><strong>${sec.complianceAvgPct !== null ? `${pctFmt.format(sec.complianceAvgPct)}%` : "Contextual"}</strong></td>
                <td class="num">${sec.favorableCount}</td>
                <td class="num">${sec.moderateCount}</td>
                <td class="num">${sec.criticalCount}</td>
              </tr>`,
              )
              .join("")}
          </tbody>
        </table>
        ${
          maxPairs > 0
            ? `
        <table>
          <thead>
            <tr>
              <th style="width:50%;">Top 5 Fortalezas verificadas</th>
              <th style="width:50%;">Top 5 Brechas / Alertas prioritarias</th>
            </tr>
          </thead>
          <tbody>${pairsRows}</tbody>
        </table>`
            : ""
        }
      `;
    })
    .join("");

  const secIV = nextRoman();

  const questionsHtml =
    includeQuestions && report.questionInsights.length > 0
      ? `
      <h2>${nextRoman()}. ANÁLISIS E INTERPRETACIÓN DE RESULTADOS POR PREGUNTA</h2>
      <table>
        <thead>
          <tr>
            <th style="width:6%;">N.°</th>
            <th style="width:32%;">Pregunta / Aspecto supervisado</th>
            <th style="width:24%;">Resultados (%)</th>
            <th style="width:38%;">Interpretación</th>
          </tr>
        </thead>
        <tbody>
          ${report.questionInsights
            .map(
              (q, idx) => `
            <tr>
              <td class="num"><strong>${idx + 1}</strong></td>
              <td>${escapeHtml(q.questionText)}<br/><span class="muted">${escapeHtml(q.sectionTitle)}${isGenericAxis(q.axis) ? "" : ` · ${escapeHtml(q.axis)}`} · Base: ${numFmt.format(q.totalResponses)} resp.</span></td>
              <td>${q.distribution.map((d) => `${escapeHtml(d.label)}: <strong>${numFmt.format(d.value)}</strong> (${pctFmt.format(d.percentage)}%)`).join("<br/>")}</td>
              <td><strong>${escapeHtml(q.assessmentLabel)}:</strong> ${escapeHtml(q.interpretation)}</td>
            </tr>`,
            )
            .join("")}
        </tbody>
      </table>`
      : "";

  const alertsHtml =
    includeInstitutionAlerts && report.contentAnalysis.institutionAlerts.length > 0
      ? `
      <h2>${nextRoman()}. IIEE FOCALIZADAS CON OBSERVACIONES PARA SEGUIMIENTO (${numFmt.format(report.contentAnalysis.institutionAlerts.length)})</h2>
      <table>
        <thead>
          <tr>
            <th>N.°</th>
            <th>Cód. Mod.</th>
            <th>Institución Educativa</th>
            <th>Nivel</th>
            <th>Distrito / REI</th>
            <th class="num">Crít.</th>
            <th class="num">Mod.</th>
            <th>Observaciones detectadas</th>
          </tr>
        </thead>
        <tbody>
          ${report.contentAnalysis.institutionAlerts
            .map(
              (ie, idx) => `
            <tr>
              <td class="num">${idx + 1}</td>
              <td>${escapeHtml(ie.codigoModular)}</td>
              <td><strong>${escapeHtml(ie.institucionName)}</strong></td>
              <td>${escapeHtml(ie.nivel)}</td>
              <td>${escapeHtml(ie.distrito)} · REI ${escapeHtml(ie.rei)}</td>
              <td class="num"><strong>${ie.criticalCount}</strong></td>
              <td class="num">${ie.moderateCount}</td>
              <td>${ie.alerts.map((a) => `• <strong>N.° ${a.seq}:</strong> ${escapeHtml(a.questionText)}`).join("<br/>")}</td>
            </tr>`,
            )
            .join("")}
        </tbody>
      </table>`
      : "";

  const qualNumeral = nextRoman();

  const annexHtml =
    includeAnnex && report.detailRows.length > 0
      ? `
      <h2>${nextRoman()}. ANEXO: INSTITUCIONES EDUCATIVAS MONITOREADAS (${numFmt.format(report.detailRows.length)})</h2>
      <table>
        <thead>
          <tr>
            <th>N.°</th>
            <th>Fecha</th>
            <th>Cód. Modular</th>
            <th>Institución Educativa</th>
            <th>Nivel</th>
            <th>REI</th>
            <th>Distrito</th>
            <th>Ficha</th>
            <th>Estado</th>
          </tr>
        </thead>
        <tbody>
          ${report.detailRows
            .map(
              (r, i) => `
            <tr>
              <td class="num">${i + 1}</td>
              <td>${escapeHtml(formatIsoDate(r.registered_at))}</td>
              <td>${escapeHtml(r.codigo_modular ?? "—")}</td>
              <td>${escapeHtml(r.institucion_name || "Sin institución")}</td>
              <td>${escapeHtml(r.nivel || "—")}</td>
              <td>${escapeHtml(r.rei?.trim() || "Sin REI")}</td>
              <td>${escapeHtml(r.distrito || "—")}</td>
              <td>${escapeHtml(r.template_name || "—")}</td>
              <td>${r.status === "final" ? "Finalizada" : "En proceso"}</td>
            </tr>`,
            )
            .join("")}
        </tbody>
      </table>`
      : "";

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="es-PE">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(metadata.reportTitle)}</title>
  <style>
    @page { size: A4 portrait; margin: 18mm 16mm; }
    body { font-family: Calibri, Arial, sans-serif; color: #0f172a; font-size: 10pt; line-height: 1.42; }
    .banner { background: #0c2242; color: #ffffff; padding: 12px 16px; border-bottom: 4px solid #1880b8; margin-bottom: 14px; }
    .banner .org { font-size: 11pt; font-weight: bold; }
    .banner .sub { font-size: 8.5pt; color: #cde0f5; margin-top: 2px; }
    h1 { text-align: center; font-size: 13pt; color: #0c2242; margin: 8px 0 4px 0; text-transform: uppercase; }
    .doc-num { text-align: center; font-size: 10pt; font-weight: bold; color: #185fa5; margin-bottom: 10px; }
    h2 { font-size: 10.5pt; color: #0f2a4c; background: #ebf3fb; border-left: 4px solid #185fa5; padding: 5px 8px; margin: 16px 0 8px 0; }
    h3 { font-size: 9.5pt; color: #185fa5; margin: 10px 0 4px 0; }
    table { width: 100%; border-collapse: collapse; margin: 6px 0 12px 0; font-size: 8.5pt; }
    th { background: #143454; color: #ffffff; font-weight: bold; padding: 5px 6px; border: 1px solid #cbd5e1; text-align: left; }
    td { padding: 4px 6px; border: 1px solid #cbd5e1; vertical-align: top; }
    tr:nth-child(even) td { background: #f8fafc; }
    .meta-table td.label { width: 26%; font-weight: bold; background: #f1f5f9; color: #0f2a4c; }
    .kpi-table th, .kpi-table td { text-align: center; }
    .kpi-table td { font-size: 11pt; font-weight: bold; color: #0c2242; }
    .num { text-align: right; }
    .muted { color: #64748b; font-size: 8pt; }
    .sig { margin-top: 44px; text-align: center; }
    .sig-line { width: 240px; border-top: 1px solid #334155; margin: 0 auto 6px auto; }
  </style>
</head>
<body>
  <div class="banner">
    <div class="sub" style="letter-spacing:0.6px;text-transform:uppercase;">Ministerio de Educación · Dirección Regional de Educación de Lima Metropolitana</div>
    <div class="org" style="margin-top:2px;">UNIDAD DE GESTIÓN EDUCATIVA LOCAL N.° 06 — ATE</div>
    <div class="sub">Área de Supervisión y Gestión del Servicio Educativo (ASGESE) · Emitido: ${escapeHtml(generatedStr)}</div>
  </div>

  <h1>${escapeHtml(metadata.reportTitle)}</h1>
  <div class="doc-num">${escapeHtml(metadata.reportNumber.trim() || `INFORME N.° ______ -${metadata.generatedAt.getFullYear()}-UGEL.06/ASGESE`)}</div>

  <table class="meta-table">
    <tr><td class="label">PARA</td><td>${escapeHtml(metadata.recipient)}</td></tr>
    <tr><td class="label">DE</td><td>${escapeHtml(metadata.specialistName)}${metadata.specialistRole ? ` · ${escapeHtml(metadata.specialistRole)}` : ""}</td></tr>
    <tr><td class="label">PERIODO DE EJECUCIÓN</td><td>${escapeHtml(report.summary.dateRangeLabel)}</td></tr>
    <tr><td class="label">CRITERIOS / ALCANCE</td><td>${escapeHtml(metadata.scopeSummary)}</td></tr>
  </table>

  <h2>${secI}. RESUMEN EJECUTIVO, AVANCE OPERATIVO E ÍNDICE DE RESULTADOS</h2>
  <table class="kpi-table">
    <thead>
      <tr>
        <th>Fichas aplicadas</th>
        <th>Finalizadas</th>
        <th>En proceso</th>
        <th>% Cierre</th>
        <th>IIEE cubiertas</th>
        ${report.summary.goalTotal !== null ? "<th>Meta asignada</th><th>% Meta</th>" : ""}
        ${report.contentAnalysis.overallCompliancePct !== null ? "<th>% Cumpl. ficha</th>" : ""}
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>${numFmt.format(report.summary.totalRuns)}</td>
        <td>${numFmt.format(report.summary.finalizedRuns)}</td>
        <td>${numFmt.format(report.summary.draftRuns)}</td>
        <td>${pctFmt.format(report.summary.completionRate)}%</td>
        <td>${numFmt.format(report.summary.uniqueInstitutions)}</td>
        ${
          report.summary.goalTotal !== null && report.summary.goalProgressPct !== null
            ? `<td>${numFmt.format(report.summary.goalTotal)}</td><td>${pctFmt.format(report.summary.goalProgressPct)}%</td>`
            : ""
        }
        ${report.contentAnalysis.overallCompliancePct !== null ? `<td>${pctFmt.format(report.contentAnalysis.overallCompliancePct)}%</td>` : ""}
      </tr>
    </tbody>
  </table>
  <p>${multilineToHtml(narrative.resumenGeneral)}</p>

  <h2>${secII}. RESULTADOS POR MONITOREO</h2>
  <table>
    <thead>
      <tr>
        <th>Monitoreo</th>
        <th>Periodo</th>
        <th class="num">Total</th>
        <th class="num">Finalizadas</th>
        <th class="num">En proceso</th>
        <th class="num">% Cierre</th>
        <th class="num">IIEE</th>
        <th class="num">Meta</th>
        <th class="num">% Meta</th>
      </tr>
    </thead>
    <tbody>
      ${report.byMonitoring
        .map(
          (row) => `
        <tr>
          <td>${escapeHtml(row.monitoreo)}</td>
          <td>${escapeHtml(row.firstDate)} – ${escapeHtml(row.lastDate)}</td>
          <td class="num">${numFmt.format(row.total)}</td>
          <td class="num">${numFmt.format(row.finalizadas)}</td>
          <td class="num">${numFmt.format(row.enProceso)}</td>
          <td class="num"><strong>${pctFmt.format(row.cierrePct)}%</strong></td>
          <td class="num">${numFmt.format(row.instituciones)}</td>
          <td class="num">${row.metaFichas !== null ? numFmt.format(row.metaFichas) : "—"}</td>
          <td class="num">${row.metaCumplimientoPct !== null ? `<strong>${pctFmt.format(row.metaCumplimientoPct)}%</strong>` : "—"}</td>
        </tr>`,
        )
        .join("")}
    </tbody>
  </table>

  <h2>${secIII}. RESULTADOS OPERATIVOS Y DESEMPEÑO POR FICHA Y BLOQUE TEMÁTICO</h2>
  <table>
    <thead>
      <tr>
        <th>Instrumento / Ficha</th>
        <th>Monitoreo</th>
        <th class="num">Total</th>
        <th class="num">Finalizadas</th>
        <th class="num">En proceso</th>
        <th class="num">% Cierre</th>
        <th class="num">IIEE</th>
        <th class="num">% Cumpl.</th>
      </tr>
    </thead>
    <tbody>
      ${report.byTemplate
        .map((row) => {
          const comp = compByTemplate.get(row.ficha) ?? null;
          return `
        <tr>
          <td>${escapeHtml(row.ficha)}</td>
          <td>${escapeHtml(row.monitoreo)}</td>
          <td class="num">${numFmt.format(row.total)}</td>
          <td class="num">${numFmt.format(row.finalizadas)}</td>
          <td class="num">${numFmt.format(row.enProceso)}</td>
          <td class="num"><strong>${pctFmt.format(row.cierrePct)}%</strong></td>
          <td class="num">${numFmt.format(row.instituciones)}</td>
          <td class="num"><strong>${comp !== null ? `${pctFmt.format(comp)}%` : "—"}</strong></td>
        </tr>`;
        })
        .join("")}
    </tbody>
  </table>
  ${templateContentHtml}

  <h2>${secIV}. COBERTURA TERRITORIAL Y CONCENTRACIÓN DE OBSERVACIONES</h2>
  ${coverageTable("Distribución por Distrito", report.byDistrict, "Distrito")}
  ${coverageTable("Distribución por Nivel Educativo", report.byLevel, "Nivel educativo")}
  ${coverageTable("Distribución por Red Educativa (REI)", report.byRei, "REI")}
  ${report.contentAnalysis.institutionAlerts.length > 0 ? territorialAlertsHtml("Concentración de observaciones críticas por Distrito", report.contentAnalysis.territorialAlerts.byDistrict, "Distrito") : ""}

  ${questionsHtml}
  ${alertsHtml}

  <h2>${qualNumeral}. LOGROS, DIFICULTADES Y RECOMENDACIONES</h2>
  <h3>Principales logros alcanzados</h3>
  <p>${multilineToHtml(narrative.logros)}</p>
  <h3>Dificultades y brechas identificadas</h3>
  <p>${multilineToHtml(narrative.dificultades)}</p>
  <h3>Recomendaciones y acciones de mejora</h3>
  <p>${multilineToHtml(narrative.recomendaciones)}</p>

  ${annexHtml}

  <div class="sig">
    <div class="sig-line"></div>
    <strong>${escapeHtml(metadata.specialistName)}</strong><br/>
    <span class="muted">${escapeHtml(metadata.specialistRole || "Especialista de Supervisión — ASGESE")} · UGEL N.° 06 — ATE</span>
  </div>
</body>
</html>`;

  const blob = new Blob(["\uFEFF", html], { type: "application/msword;charset=utf-8" });
  downloadBlob(`${buildBaseFilename(metadata)}.doc`, blob);
}

/* ============================================================================
   3. EXPORTACIÓN EXCEL CONSOLIDADO MULTI-HOJA (.XLSX — EXCELJS)
   ============================================================================ */
export async function exportSpecialistReportExcel(options: SpecialistExportOptions): Promise<void> {
  const {
    report,
    metadata,
    narrative,
    includeQuestions,
    includeInstitutionAlerts = true,
    includeAnnex,
  } = options;
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = metadata.specialistName;
  wb.created = metadata.generatedAt;

  const styleHeaderRow = (ws: ReturnType<typeof wb.addWorksheet>, rowNum: number) => {
    const row = ws.getRow(rowNum);
    row.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF143454" } };
    row.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    row.height = 22;
  };

  // Hoja 1: Resumen y Narrativa
  const wsSummary = wb.addWorksheet("1. Resumen");
  wsSummary.columns = [{ width: 34 }, { width: 78 }];
  wsSummary.addRow(["UGEL N.° 06 — ASGESE", metadata.reportTitle]);
  wsSummary.getRow(1).font = { bold: true, size: 13, color: { argb: "FF0C2242" } };
  wsSummary.addRow(["N.° de Informe", metadata.reportNumber || "—"]);
  wsSummary.addRow(["Para", metadata.recipient]);
  wsSummary.addRow(["Especialista / Responsable", `${metadata.specialistName} (${metadata.specialistRole})`]);
  wsSummary.addRow(["Periodo de ejecución", report.summary.dateRangeLabel]);
  wsSummary.addRow(["Alcance / Filtros", metadata.scopeSummary]);
  wsSummary.addRow(["Emitido", metadata.generatedAt.toLocaleString("es-PE")]);
  wsSummary.addRow([]);

  wsSummary.addRow(["Indicador", "Valor"]);
  styleHeaderRow(wsSummary, wsSummary.rowCount);
  wsSummary.addRow(["Total fichas aplicadas", report.summary.totalRuns]);
  wsSummary.addRow(["Fichas finalizadas", report.summary.finalizedRuns]);
  wsSummary.addRow(["Fichas en proceso", report.summary.draftRuns]);
  const cierreRow = wsSummary.addRow(["Tasa de cierre (%)", report.summary.completionRate / 100]);
  cierreRow.getCell(2).numFmt = "0.0%";
  wsSummary.addRow(["Instituciones educativas únicas", report.summary.uniqueInstitutions]);
  if (report.summary.goalTotal !== null && report.summary.goalProgressPct !== null) {
    wsSummary.addRow(["Meta asignada", report.summary.goalTotal]);
    const metaPctRow = wsSummary.addRow(["Cumplimiento de meta (%)", report.summary.goalProgressPct / 100]);
    metaPctRow.getCell(2).numFmt = "0.0%";
  }
  if (report.contentAnalysis.overallCompliancePct !== null) {
    const compRow = wsSummary.addRow([
      "Índice promedio de cumplimiento de fichas (%)",
      report.contentAnalysis.overallCompliancePct / 100,
    ]);
    compRow.getCell(2).numFmt = "0.0%";
  }
  wsSummary.addRow(["IIEE con alertas prioritarias", report.summary.runsWithCriticalAlerts]);

  wsSummary.addRow([]);
  wsSummary.addRow(["Sección cualitativa", "Contenido"]);
  styleHeaderRow(wsSummary, wsSummary.rowCount);
  const addWrap = (label: string, text: string) => {
    const r = wsSummary.addRow([label, text]);
    r.getCell(1).font = { bold: true };
    r.getCell(2).alignment = { wrapText: true, vertical: "top" };
  };
  addWrap("Resumen general", narrative.resumenGeneral);
  addWrap("Logros alcanzados", narrative.logros);
  addWrap("Dificultades y brechas", narrative.dificultades);
  addWrap("Recomendaciones", narrative.recomendaciones);

  // Hoja 2: Por Monitoreo
  const wsMon = wb.addWorksheet("2. Por Monitoreo");
  wsMon.columns = [
    { header: "Monitoreo", width: 42 },
    { header: "Inicio", width: 15 },
    { header: "Último registro", width: 16 },
    { header: "Total fichas", width: 14 },
    { header: "Finalizadas", width: 14 },
    { header: "En proceso", width: 14 },
    { header: "% Cierre", width: 14 },
    { header: "IIEE únicas", width: 14 },
    { header: "Meta asignada", width: 15 },
    { header: "% Meta", width: 14 },
  ];
  styleHeaderRow(wsMon, 1);
  report.byMonitoring.forEach((m) => {
    const row = wsMon.addRow([
      m.monitoreo,
      m.firstDate,
      m.lastDate,
      m.total,
      m.finalizadas,
      m.enProceso,
      m.cierrePct / 100,
      m.instituciones,
      m.metaFichas ?? "",
      m.metaCumplimientoPct !== null ? m.metaCumplimientoPct / 100 : "",
    ]);
    row.getCell(7).numFmt = "0.0%";
    if (m.metaCumplimientoPct !== null) row.getCell(10).numFmt = "0.0%";
  });
  wsMon.autoFilter = "A1:J1";

  // Hoja 3: Por Ficha y Bloques Temáticos
  const compByTemplate = new Map(report.contentAnalysis.byTemplateContent.map((t) => [t.templateName, t.complianceAvgPct]));
  const wsTpl = wb.addWorksheet("3. Fichas y Bloques");
  wsTpl.columns = [
    { header: "Instrumento / Ficha", width: 44 },
    { header: "Monitoreo / Bloque", width: 38 },
    { header: "Total", width: 14 },
    { header: "Finalizadas / Logro", width: 18 },
    { header: "En proc. / Moderado", width: 18 },
    { header: "% Cierre / Brecha", width: 18 },
    { header: "IIEE / Evaluables", width: 16 },
    { header: "% Cumplimiento", width: 16 },
  ];
  styleHeaderRow(wsTpl, 1);
  report.byTemplate.forEach((t) => {
    const comp = compByTemplate.get(t.ficha) ?? null;
    const row = wsTpl.addRow([
      t.ficha,
      t.monitoreo,
      t.total,
      t.finalizadas,
      t.enProceso,
      t.cierrePct / 100,
      t.instituciones,
      comp !== null ? comp / 100 : "",
    ]);
    row.getCell(6).numFmt = "0.0%";
    if (comp !== null) row.getCell(8).numFmt = "0.0%";
  });

  if (report.contentAnalysis.bySection.length > 0) {
    wsTpl.addRow([]);
    const secHeadRow = wsTpl.addRow([
      "Ficha",
      "Sección / Bloque temático",
      "Total ítems",
      "Logro / Sin alerta",
      "Moderado",
      "Brecha / Alerta",
      "Evaluables",
      "% Cumplimiento",
    ]);
    styleHeaderRow(wsTpl, secHeadRow.number);
    report.contentAnalysis.bySection.forEach((s) => {
      const row = wsTpl.addRow([
        s.templateName,
        s.sectionTitle,
        s.totalQuestions,
        s.favorableCount,
        s.moderateCount,
        s.criticalCount,
        s.evaluableQuestions,
        s.complianceAvgPct !== null ? s.complianceAvgPct / 100 : "",
      ]);
      if (s.complianceAvgPct !== null) row.getCell(8).numFmt = "0.0%";
    });
  }

  // Hoja 4: Cobertura Territorial y Alertas
  const wsCov = wb.addWorksheet("4. Cobertura");
  wsCov.columns = [
    { header: "Dimensión", width: 18 },
    { header: "Categoría", width: 30 },
    { header: "Total fichas", width: 14 },
    { header: "Finalizadas", width: 14 },
    { header: "En proceso", width: 14 },
    { header: "% Cierre", width: 14 },
    { header: "IIEE únicas", width: 14 },
    { header: "% del corte", width: 14 },
  ];
  styleHeaderRow(wsCov, 1);
  const appendCoverage = (dim: string, items: CoverageSummaryRow[]) => {
    items.forEach((item) => {
      const row = wsCov.addRow([
        dim,
        item.label,
        item.total,
        item.finalizadas,
        item.enProceso,
        item.cierrePct / 100,
        item.instituciones,
        item.sharePct / 100,
      ]);
      row.getCell(6).numFmt = "0.0%";
      row.getCell(8).numFmt = "0.0%";
    });
  };
  appendCoverage("Distrito", report.byDistrict);
  appendCoverage("Nivel", report.byLevel);
  appendCoverage("REI", report.byRei);
  appendCoverage("Mes", report.byMonth);
  wsCov.autoFilter = "A1:H1";

  // Hoja 5: Preguntas e Interpretación
  if (includeQuestions && report.questionInsights.length > 0) {
    const wsQ = wb.addWorksheet("5. Preguntas");
    wsQ.columns = [
      { header: "N.°", width: 7 },
      { header: "Sección / Bloque", width: 32 },
      { header: "Pregunta / Aspecto supervisado", width: 50 },
      { header: "Alternativa", width: 22 },
      { header: "Cantidad", width: 12 },
      { header: "Porcentaje", width: 14 },
      { header: "Evaluación", width: 18 },
      { header: "Interpretación automática", width: 62 },
    ];
    styleHeaderRow(wsQ, 1);
    report.questionInsights.forEach((q, qIdx) => {
      q.distribution.forEach((d, idx) => {
        const row = wsQ.addRow([
          qIdx + 1,
          q.sectionTitle,
          q.questionText,
          d.label,
          d.value,
          d.percentage / 100,
          idx === 0 ? q.assessmentLabel : "",
          idx === 0 ? q.interpretation : "",
        ]);
        row.getCell(6).numFmt = "0.0%";
      });
    });
    wsQ.autoFilter = "A1:H1";
  }

  // Hoja 6: IIEE con Alertas (Listado Nominal para Seguimiento / Oficios)
  if (includeInstitutionAlerts && report.contentAnalysis.institutionAlerts.length > 0) {
    const wsAlerts = wb.addWorksheet("6. IIEE con Alertas");
    wsAlerts.columns = [
      { header: "N.°", width: 7 },
      { header: "Cód. Modular", width: 15 },
      { header: "Institución Educativa", width: 40 },
      { header: "Nivel", width: 18 },
      { header: "Distrito", width: 18 },
      { header: "REI", width: 10 },
      { header: "Especialista", width: 28 },
      { header: "Alertas críticas", width: 15 },
      { header: "Alertas moderadas", width: 16 },
      { header: "Total alertas", width: 14 },
      { header: "Detalle completo de observaciones", width: 72 },
    ];
    styleHeaderRow(wsAlerts, 1);
    report.contentAnalysis.institutionAlerts.forEach((ie, idx) => {
      const row = wsAlerts.addRow([
        idx + 1,
        ie.codigoModular,
        ie.institucionName,
        ie.nivel,
        ie.distrito,
        ie.rei,
        ie.monitorName,
        ie.criticalCount,
        ie.moderateCount,
        ie.totalAlerts,
        ie.alerts.map((a) => `[${a.assessment === "critico" ? "CRÍTICA" : "MODERADA"}] N.° ${a.seq}: ${a.questionText}`).join("\n"),
      ]);
      row.getCell(11).alignment = { wrapText: true, vertical: "top" };
    });
    wsAlerts.autoFilter = "A1:K1";
  }

  // Hoja 7: Detalle Completo de IIEE Monitoreadas
  if (includeAnnex && report.detailRows.length > 0) {
    const wsDet = wb.addWorksheet("7. Detalle IIEE");
    wsDet.columns = [
      { header: "Fecha", width: 14 },
      { header: "Especialista", width: 30 },
      { header: "Cód. Modular", width: 15 },
      { header: "Institución Educativa", width: 42 },
      { header: "Nivel", width: 18 },
      { header: "REI", width: 10 },
      { header: "Distrito", width: 18 },
      { header: "Monitoreo", width: 36 },
      { header: "Ficha", width: 36 },
      { header: "Estado", width: 14 },
    ];
    styleHeaderRow(wsDet, 1);
    report.detailRows.forEach((r) => {
      wsDet.addRow([
        formatIsoDate(r.registered_at),
        r.monitor_name || "Sin nombre",
        r.codigo_modular ?? "—",
        r.institucion_name || "Sin institución",
        r.nivel || "—",
        r.rei?.trim() || "Sin REI",
        r.distrito || "—",
        r.monitoreo_name || "—",
        r.template_name || "—",
        r.status === "final" ? "Finalizada" : "En proceso",
      ]);
    });
    wsDet.autoFilter = "A1:J1";
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  downloadBlob(`${buildBaseFilename(metadata)}.xlsx`, blob);
}
