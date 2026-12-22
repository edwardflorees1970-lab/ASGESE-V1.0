import type { AnalyticsColumn, AnalyticsRow } from "./analyticsExport";
import type { AnalyticsReportType, ExecutiveReport, MonitorDetailReport, QuestionResultsReport } from "./analyticsReportsApi";
import { analyticsReportExportTable } from "./analyticsReportExport";

type AnalyticsReport = ExecutiveReport | MonitorDetailReport | QuestionResultsReport;

function reportTitle(type: AnalyticsReportType) {
  if (type === "monitor") return "Detalle por monitor y fichas";
  if (type === "results") return "Resultados por preguntas y variables";
  return "Indicadores generales";
}

function cellText(value: unknown, kind?: string) {
  if (value == null) return "";
  if (value instanceof Date) return value.toLocaleString("es-PE");
  if (kind === "percentage" && typeof value === "number") return `${(value * 100).toLocaleString("es-PE", { maximumFractionDigits: 2 })}%`;
  if (typeof value === "number") return value.toLocaleString("es-PE", { maximumFractionDigits: 8 });
  return String(value);
}

function kpis(reportType: AnalyticsReportType, report: AnalyticsReport) {
  if (reportType === "executive") {
    const data = (report as ExecutiveReport).kpis;
    return [["Total de fichas", data.total_runs], ["Finalizadas", data.finalized_runs], ["En proceso", data.draft_runs], ["Monitores", data.monitor_count], ["Instituciones", data.institution_count]];
  }
  if (reportType === "monitor") {
    const data = (report as MonitorDetailReport).kpis;
    return [["Fichas registradas", data.total_runs], ["Monitores", data.monitor_count], ["Instituciones", data.institution_count]];
  }
  const data = (report as QuestionResultsReport).kpis;
  return [["Fichas consideradas", data.run_count], ["Preguntas", data.question_count], ["Respuestas", data.answer_count]];
}

async function renderOfficialPdf(options: {
  filename: string;
  title: string;
  filters: string;
  exportedBy: string;
  generatedAt: Date;
  kpiPairs: Array<[string, string]>;
  columns: AnalyticsColumn[];
  rows: AnalyticsRow[];
  dense?: boolean;
}) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const document = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
  const pageWidth = document.internal.pageSize.getWidth();
  const pageHeight = document.internal.pageSize.getHeight();
  const generatedText = options.generatedAt.toLocaleString("es-PE");

  const drawFrame = () => {
    document.setFillColor(12, 28, 52);
    document.rect(0, 0, pageWidth, 25, "F");
    document.setFillColor(14, 134, 173);
    document.rect(0, 25, pageWidth, 1.1, "F");
    document.setTextColor(255, 255, 255);
    document.setFont("helvetica", "bold");
    document.setFontSize(12.5);
    document.text(`ASGESE · UGEL 06 · ${options.title}`, 10, 9.2);
    document.setFont("helvetica", "normal");
    document.setFontSize(7.5);
    document.setTextColor(208, 224, 240);
    document.text(`Criterios y filtros: ${options.filters}`, 10, 15.2, { maxWidth: pageWidth - 20 });
    document.text(`Emitido por: ${options.exportedBy} · Fecha de corte: ${generatedText}`, 10, 21.2);
    document.setDrawColor(210, 220, 230);
    document.line(10, pageHeight - 10, pageWidth - 10, pageHeight - 10);
    document.setTextColor(80, 95, 110);
    document.setFontSize(7);
    document.text("Sistema de Supervisión ASGESE · Módulo de Reportes Institucionales Personalizados · Propietario UGEL 06", 10, pageHeight - 5);
    document.text(`Página ${document.getCurrentPageInfo().pageNumber}`, pageWidth - 10, pageHeight - 5, { align: "right" });
  };

  autoTable(document, {
    startY: 30,
    head: [options.kpiPairs.map(([label]) => label)],
    body: [options.kpiPairs.map(([, value]) => value)],
    theme: "grid",
    styles: { fontSize: 8.2, halign: "center", cellPadding: 2.2 },
    headStyles: { fillColor: [20, 52, 84], textColor: 255 },
    margin: { left: 10, right: 10, top: 28, bottom: 13 },
    didDrawPage: drawFrame,
  });

  const summaryEnd = (document as typeof document & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 44;
  autoTable(document, {
    startY: summaryEnd + 4,
    head: [options.columns.map((column) => column.header)],
    body: options.rows.map((row) => options.columns.map((column) => cellText(row[column.key], column.kind))),
    theme: "striped",
    styles: { fontSize: options.dense ? 5.8 : 7, cellPadding: 1.4, overflow: "linebreak", valign: "middle" },
    headStyles: { fillColor: [20, 52, 84], textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [241, 245, 249] },
    margin: { left: 8, right: 8, top: 28, bottom: 13 },
    rowPageBreak: "avoid",
    horizontalPageBreak: true,
    horizontalPageBreakRepeat: 0,
    didDrawPage: drawFrame,
  });

  document.save(options.filename);
}

export async function exportAnalyticsPdf(options: {
  filename: string;
  reportType: AnalyticsReportType;
  report: AnalyticsReport;
  filters: string;
  exportedBy: string;
  generatedAt: Date;
  customTitle?: string;
}) {
  const table = analyticsReportExportTable(options.reportType, options.report);
  const kpiPairs: Array<[string, string]> = kpis(options.reportType, options.report).map(([label, value]) => [
    String(label),
    Number(value).toLocaleString("es-PE"),
  ]);
  await renderOfficialPdf({
    filename: options.filename,
    title: options.customTitle?.trim() || reportTitle(options.reportType),
    filters: options.filters,
    exportedBy: options.exportedBy,
    generatedAt: options.generatedAt,
    kpiPairs,
    columns: table.columns,
    rows: table.rows,
    dense: options.reportType === "monitor",
  });
}

export async function exportCustomBiPdf(options: {
  filename: string;
  title: string;
  filters: string;
  exportedBy: string;
  generatedAt: Date;
  kpiPairs: Array<[string, string]>;
  columns: AnalyticsColumn[];
  rows: AnalyticsRow[];
  narrative?: { headline: string; bullets: string[] };
}) {
  const enrichedFilters = options.narrative?.headline
    ? `${options.filters} | Síntesis: ${options.narrative.headline}`
    : options.filters;
  await renderOfficialPdf({
    ...options,
    filters: enrichedFilters,
    dense: options.columns.length > 8,
  });
}
