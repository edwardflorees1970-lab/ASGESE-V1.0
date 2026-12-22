import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DashboardIcon } from "../components/dashboard/DashboardWidgets";
import { ReportFilterPanel, type ReportWorkspaceMode } from "../components/reports/ReportFilterPanel";
import { BiStudioView } from "../components/reports/BiStudioView";
import { ExecutiveReportView } from "../components/reports/ExecutiveReportView";
import { MonitorDetailReportView } from "../components/reports/MonitorDetailReportView";
import { QuestionResultsReportView } from "../components/reports/QuestionResultsReportView";
import {
  EMPTY_REPORT_FILTERS,
  loadExecutiveReport,
  loadFullMonitorDetailReport,
  loadMonitorDetailReport,
  loadQuestionResultsReport,
  loadReportFilterOptions,
  reportFilterSummary,
  type AnalyticsReportFilters,
  type ExecutiveReport,
  type MonitorDetailReport,
  type MonitorDetailRow,
  type QuestionResultsReport,
  type ReportFilterOptions,
} from "../lib/analyticsReportsApi";
import {
  applyCrossFilter,
  BI_DEFAULT_PRESETS,
  BI_KPI_DEFINITIONS,
  buildPivotExportTable,
  buildPivotTable,
  computeBiKpis,
  deleteBiTemplate,
  dimensionShortLabel,
  loadSavedBiTemplates,
  saveBiTemplate,
  type BiCrossFilter,
  type BiKpiKey,
  type BiPivotConfig,
  type BiReportTemplate,
  type BiWidgetConfig,
} from "../lib/biPivotEngine";
import { analyticsReportExportTable } from "../lib/analyticsReportExport";
import { exportAnalyticsCsv, exportAnalyticsExcel } from "../lib/analyticsExport";
import { captureTelemetry } from "../lib/telemetry";
import { useAuth } from "../app/AuthProvider";
import { IconButton } from "../components/ui/IconButton";
import { DataAccessConsentDialog } from "../components/DataAccessConsentDialog";

const EMPTY_OPTIONS: ReportFilterOptions = {
  years: [], monitorings: [], templates: [], monitors: [], institutions: [], reis: [], levels: [], districts: [], questions: [], responses: [],
};
const PAGE_SIZE = 100;

const WORKSPACE_MODES: Array<{
  mode: ReportWorkspaceMode;
  title: string;
  shortTitle: string;
  description: string;
  icon: "trend" | "target" | "activity" | "people";
}> = [
  {
    mode: "studio",
    title: "Constructor BI",
    shortTitle: "Constructor BI",
    description: "Lienzo dinámico, indicadores configurables, filtro cruzado y tabla dinámica multidimensional.",
    icon: "trend",
  },
  {
    mode: "results",
    title: "Preguntas y variables",
    shortTitle: "Preguntas y variables",
    description: "Distribución de respuestas, porcentajes por alternativa y matrices por institución, REI y distrito.",
    icon: "target",
  },
  {
    mode: "executive",
    title: "Tablero ejecutivo",
    shortTitle: "Tablero ejecutivo",
    description: "Indicadores globales de avance, alertas de seguimiento a especialistas y cobertura territorial.",
    icon: "activity",
  },
  {
    mode: "monitor",
    title: "Detalle operativo",
    shortTitle: "Detalle operativo",
    description: "Listado paginado de fichas, columnas configurables y matrices cruzadas por monitor y REI.",
    icon: "people",
  },
];

type GeneratedReport =
  | { mode: "studio"; rows: MonitorDetailRow[]; totalRows: number; executive: ExecutiveReport }
  | { mode: "monitor"; data: MonitorDetailReport }
  | { mode: "results"; data: QuestionResultsReport }
  | { mode: "executive"; data: ExecutiveReport };

function ExportFileIcon({ format }: { format: "XLSX" | "CSV" | "PDF" }) {
  return (
    <svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 2.8h8l4 4V21H6z" />
      <path d="M14 3v5h5" />
      <path d="M8.2 16.5h7.6" />
      <text x="12" y="14" textAnchor="middle" fill="currentColor" stroke="none" fontSize={format === "XLSX" ? "4.6" : "5.2"} fontWeight="800">{format}</text>
    </svg>
  );
}

function PrintIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 9V3h12v6" />
      <rect x="4" y="9" width="16" height="8" rx="2" />
      <path d="M7 14h10v7H7z" />
    </svg>
  );
}

function safeSlug(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase()
    .slice(0, 40);
}

function reportFilename(mode: ReportWorkspaceMode, customName: string) {
  const date = new Date().toISOString().slice(0, 10);
  const slug = safeSlug(customName) || mode;
  return `asgese_${slug}_${date}`;
}

export function AnalyticsReportsPage() {
  const { profile, user } = useAuth();
  const navigate = useNavigate();
  const [accessGranted, setAccessGranted] = useState(false);

  const initialPreset = BI_DEFAULT_PRESETS[0];
  const [workspaceMode, setWorkspaceMode] = useState<ReportWorkspaceMode>("studio");
  const [reportTitle, setReportTitle] = useState<string>(initialPreset.name);
  const [activePresetId, setActivePresetId] = useState<string>(initialPreset.id);
  const [savedTemplates, setSavedTemplates] = useState<BiReportTemplate[]>([]);
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);
  const [showFiltersPanel, setShowFiltersPanel] = useState(true);
  const [showTemplatesDrawer, setShowTemplatesDrawer] = useState(false);

  const [visibleKpis, setVisibleKpis] = useState<BiKpiKey[]>(initialPreset.visibleKpis);
  const [widgets, setWidgets] = useState<BiWidgetConfig[]>(initialPreset.widgets);
  const [pivotConfig, setPivotConfig] = useState<BiPivotConfig>(initialPreset.pivot);
  const [crossFilter, setCrossFilter] = useState<BiCrossFilter | null>(null);

  const [filters, setFilters] = useState<AnalyticsReportFilters>({ ...EMPTY_REPORT_FILTERS });
  const [appliedFilters, setAppliedFilters] = useState<AnalyticsReportFilters>({ ...EMPTY_REPORT_FILTERS });
  const [options, setOptions] = useState<ReportFilterOptions>(EMPTY_OPTIONS);
  const [generated, setGenerated] = useState<GeneratedReport | null>(null);
  const [page, setPage] = useState(0);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const initialAutoLoadedRef = useRef(false);

  const optionYear = filters.year;
  const optionMonth = filters.month;
  const optionMonitoreoId = filters.monitoreo_id;
  const optionTemplateId = filters.template_id;
  const optionQuestionId = filters.question_id;

  const userId = user?.id ?? profile?.id ?? null;
  const userDisplayName = [profile?.nombres, profile?.apellido_paterno, profile?.apellido_materno]
    .filter(Boolean)
    .join(" ")
    .trim() || profile?.correo || profile?.email || user?.email || "Usuario autenticado";

  const hasPendingFilterChanges = useMemo(
    () => JSON.stringify(filters) !== JSON.stringify(appliedFilters),
    [filters, appliedFilters],
  );

  useEffect(() => {
    setSavedTemplates(loadSavedBiTemplates(userId));
  }, [userId]);

  useEffect(() => {
    if (!accessGranted) {
      setLoadingOptions(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoadingOptions(true);
      const optionFilters = {
        ...EMPTY_REPORT_FILTERS,
        year: optionYear,
        month: optionMonth,
        monitoreo_id: optionMonitoreoId,
        template_id: optionTemplateId,
        question_id: optionQuestionId,
      };
      void loadReportFilterOptions(optionFilters, controller.signal)
        .then((next) => setOptions(next ?? EMPTY_OPTIONS))
        .catch((loadError: unknown) => {
          if (!controller.signal.aborted) setError(loadError instanceof Error ? loadError.message : "No se pudieron cargar los filtros.");
        })
        .finally(() => { if (!controller.signal.aborted) setLoadingOptions(false); });
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [accessGranted, optionYear, optionMonth, optionMonitoreoId, optionTemplateId, optionQuestionId]);

  useEffect(() => () => requestRef.current?.abort(), []);

  const executeQuery = useCallback(async (
    mode: ReportWorkspaceMode,
    queryFilters: AnalyticsReportFilters,
    nextPage = 0,
    pageOnly = false,
  ) => {
    if (queryFilters.date_from && queryFilters.date_to && queryFilters.date_from > queryFilters.date_to) {
      setError("La fecha inicial no puede ser posterior a la fecha final.");
      return;
    }
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      if (mode === "studio") {
        const [detail, executive] = await Promise.all([
          loadFullMonitorDetailReport(queryFilters, 20_000),
          loadExecutiveReport(queryFilters, controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setGenerated({ mode: "studio", rows: detail.rows, totalRows: detail.total_rows, executive });
        setCrossFilter(null);
        setPage(0);
      } else if (mode === "monitor") {
        const data = await loadMonitorDetailReport(queryFilters, nextPage, PAGE_SIZE, controller.signal);
        setGenerated({ mode: "monitor", data });
        setPage(nextPage);
      } else if (mode === "results") {
        const data = await loadQuestionResultsReport(queryFilters, controller.signal);
        setGenerated({ mode: "results", data });
        setPage(0);
      } else {
        const data = await loadExecutiveReport(queryFilters, controller.signal);
        setGenerated({ mode: "executive", data });
        setPage(0);
      }
      if (!pageOnly) setAppliedFilters({ ...queryFilters });
      setLastUpdated(new Date());
    } catch (reportError) {
      if (controller.signal.aborted) return;
      const message = reportError instanceof Error ? reportError.message : "No se pudo generar el reporte.";
      setError(message);
      void captureTelemetry("analytics_report_failed", message, "error", { reportType: mode });
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!accessGranted || initialAutoLoadedRef.current) return;
    initialAutoLoadedRef.current = true;
    void executeQuery("studio", filters, 0);
  }, [accessGranted, executeQuery, filters]);

  const patchFilters = (patch: Partial<AnalyticsReportFilters>) => {
    setFilters((current) => ({ ...current, ...patch }));
  };

  const changeWorkspaceMode = (nextMode: ReportWorkspaceMode) => {
    if (nextMode === workspaceMode && generated?.mode === nextMode) return;
    const nextFilters = nextMode === "results" ? filters : { ...filters, question_id: "", response: "" };
    setWorkspaceMode(nextMode);
    setFilters(nextFilters);
    setError(null);
    setPage(0);
    void executeQuery(nextMode, nextFilters, 0);
  };

  const applyTemplate = (template: BiReportTemplate) => {
    setActivePresetId(template.id);
    setReportTitle(template.name);
    setVisibleKpis([...template.visibleKpis]);
    setWidgets(template.widgets.map((w) => ({ ...w })));
    setPivotConfig({ ...template.pivot });
    setCrossFilter(null);
    const nextFilters = { ...EMPTY_REPORT_FILTERS, ...template.filters };
    setFilters(nextFilters);
    setWorkspaceMode("studio");
    setShowTemplatesDrawer(false);
    setTemplateNotice(`Plantilla cargada: "${template.name}"`);
    window.setTimeout(() => setTemplateNotice(null), 3500);
    void executeQuery("studio", nextFilters, 0);
  };

  const handleSaveTemplate = () => {
    const cleanName = reportTitle.trim() || `Reporte personalizado ${new Date().toLocaleDateString("es-PE")}`;
    const existingCustom = savedTemplates.find((item) => item.id === activePresetId && !item.builtIn);
    const id = existingCustom ? existingCustom.id : `tpl-${Date.now()}`;
    const nextTemplate: BiReportTemplate = {
      id,
      name: cleanName,
      description: `${widgets.length} visualizaciones · Tabla dinámica (${dimensionShortLabel(pivotConfig.rowDimension)}${pivotConfig.colDimension !== "none" ? ` × ${dimensionShortLabel(pivotConfig.colDimension)}` : ""})`,
      updatedAt: new Date().toISOString(),
      filters: { ...appliedFilters },
      visibleKpis: [...visibleKpis],
      widgets: widgets.map((w) => ({ ...w })),
      pivot: { ...pivotConfig },
    };
    const updated = saveBiTemplate(nextTemplate, userId);
    setSavedTemplates(updated);
    setActivePresetId(id);
    setReportTitle(cleanName);
    setTemplateNotice(`Reporte guardado en Mis plantillas: "${cleanName}"`);
    window.setTimeout(() => setTemplateNotice(null), 3500);
  };

  const handleDeleteTemplate = (templateId: string) => {
    const updated = deleteBiTemplate(templateId, userId);
    setSavedTemplates(updated);
    if (activePresetId === templateId) setActivePresetId("");
  };

  const activeFiltersSummary = useMemo(() => {
    const base = reportFilterSummary(appliedFilters, options);
    if (crossFilter && workspaceMode === "studio") {
      return `${base} · Filtro cruzado: ${dimensionShortLabel(crossFilter.dimension)} = ${crossFilter.value}`;
    }
    return base;
  }, [appliedFilters, crossFilter, options, workspaceMode]);

  const exportReport = async (format: "csv" | "xlsx" | "pdf") => {
    if (!generated) return;
    setExporting(true);
    try {
      const base = reportFilename(generated.mode, reportTitle);
      if (generated.mode === "studio") {
        const effectiveRows = applyCrossFilter(generated.rows, crossFilter);
        const pivot = buildPivotTable(effectiveRows, pivotConfig.rowDimension, pivotConfig.colDimension, pivotConfig.metric);
        const table = buildPivotExportTable(pivot, reportTitle);
        if (format === "pdf") {
          const kpis = computeBiKpis(effectiveRows);
          const kpiMap: Record<BiKpiKey, string> = {
            total_runs: kpis.total_runs.toLocaleString("es-PE"),
            finalized_runs: kpis.finalized_runs.toLocaleString("es-PE"),
            draft_runs: kpis.draft_runs.toLocaleString("es-PE"),
            completion_rate: `${kpis.completion_rate.toLocaleString("es-PE", { maximumFractionDigits: 1 })}%`,
            monitor_count: kpis.monitor_count.toLocaleString("es-PE"),
            institution_count: kpis.institution_count.toLocaleString("es-PE"),
            avg_per_monitor: kpis.avg_per_monitor.toLocaleString("es-PE", { maximumFractionDigits: 1 }),
          };
          const kpiPairs: Array<[string, string]> = visibleKpis.map((key) => [
            BI_KPI_DEFINITIONS.find((d) => d.key === key)?.label ?? key,
            kpiMap[key],
          ]);
          const { exportCustomBiPdf } = await import("../lib/analyticsReportPdf");
          await exportCustomBiPdf({
            filename: `${base}.pdf`,
            title: reportTitle.trim() || "Reporte Institucional Personalizado",
            filters: activeFiltersSummary,
            exportedBy: userDisplayName,
            generatedAt: new Date(),
            kpiPairs,
            columns: table.columns,
            rows: table.rows,
          });
        } else if (format === "csv") {
          exportAnalyticsCsv(`${base}.csv`, table.columns, table.rows);
        } else {
          await exportAnalyticsExcel(`${base}.xlsx`, table.sheet, table.columns, table.rows);
        }
        return;
      }

      const exportData = generated.mode === "monitor"
        ? await loadFullMonitorDetailReport(appliedFilters)
        : generated.data;

      if (format === "pdf") {
        const { exportAnalyticsPdf } = await import("../lib/analyticsReportPdf");
        await exportAnalyticsPdf({
          filename: `${base}.pdf`,
          reportType: generated.mode,
          report: exportData,
          filters: activeFiltersSummary,
          exportedBy: userDisplayName,
          generatedAt: new Date(),
          customTitle: reportTitle,
        });
      } else {
        const table = analyticsReportExportTable(generated.mode, exportData);
        if (format === "csv") exportAnalyticsCsv(`${base}.csv`, table.columns, table.rows);
        else await exportAnalyticsExcel(`${base}.xlsx`, table.sheet, table.columns, table.rows);
      }
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "No se pudo exportar el reporte.");
    } finally {
      setExporting(false);
    }
  };

  if (!accessGranted) {
    return (
      <div className="analytics-reports analytics-access-gate bi-studio-page min-w-0 pb-8">
        <div className="analytics-access-preview" aria-hidden="true">
          <header className="bi-studio-topbar rounded-2xl border p-5 sm:p-6">
            <div className="bi-eyebrow text-[11px] font-bold uppercase tracking-[0.16em]">ASGESE BI · Inteligencia Institucional UGEL 06</div>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">Reportes institucionales personalizados</h1>
            <p className="mt-1.5 max-w-3xl text-sm leading-6 bi-muted">Acceso protegido al constructor dinámico de indicadores, gráficos interactivos, tablas dinámicas y exportaciones oficiales.</p>
          </header>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {WORKSPACE_MODES.map((item) => (
              <div key={item.mode} className="bi-widget-card rounded-2xl border p-4">
                <strong className="block text-sm">{item.title}</strong>
                <span className="mt-1 block text-xs bi-muted">Contenido protegido</span>
              </div>
            ))}
          </div>
          <div className="analytics-access-placeholder mt-5 grid min-h-[20rem] place-items-center rounded-2xl border border-dashed">
            <div className="text-center">
              <DashboardIcon name="target" className="mx-auto h-10 w-10 bi-accent-text" />
              <strong className="mt-3 block text-sm">Información institucional protegida</strong>
            </div>
          </div>
        </div>
        <DataAccessConsentDialog
          open
          userName={userDisplayName}
          onLeave={() => navigate("/app", { replace: true })}
          onAccepted={() => setAccessGranted(true)}
        />
      </div>
    );
  }

  const currentModeInfo = WORKSPACE_MODES.find((item) => item.mode === workspaceMode);

  return (
    <div className="analytics-reports bi-studio-page min-w-0 space-y-4 pb-8">
      {/* Encabezado oficial exclusivo para impresión A4 */}
      <div className="hidden border-b-2 border-slate-900 pb-3 print:block">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.14em]">UGEL 06 · Sistema de Supervisión ASGESE</div>
            <h1 className="mt-1 text-xl font-extrabold">{reportTitle || "Reporte Institucional Personalizado"}</h1>
            <p className="mt-1 text-xs">Criterios aplicados: {activeFiltersSummary}</p>
          </div>
          <div className="text-right text-[10px]">
            <div><strong>Emitido por:</strong> {userDisplayName}</div>
            {lastUpdated && <div><strong>Fecha de corte:</strong> {lastUpdated.toLocaleString("es-PE")}</div>}
          </div>
        </div>
      </div>

      {/* Barra de estudio BI (Command Bar) */}
      <header className="bi-studio-topbar rounded-2xl border p-4 sm:p-5 print:hidden">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="bi-studio-badge rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.14em]">
                ASGESE BI Studio
              </span>
              <span className="text-[11px] font-semibold bi-muted">
                Módulo de Reportes Institucionales Personalizados · UGEL 06
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label htmlFor="bi-report-title" className="sr-only">Nombre del reporte personalizado</label>
              <input
                id="bi-report-title"
                type="text"
                value={reportTitle}
                onChange={(event) => setReportTitle(event.target.value)}
                placeholder="Nombre del reporte institucional..."
                className="bi-title-input min-w-0 flex-1 rounded-xl border border-transparent bg-transparent px-2 py-1 text-xl font-extrabold tracking-tight transition sm:text-2xl"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowTemplatesDrawer((open) => !open)}
              className={`bi-toolbar-btn rounded-xl border px-3 py-2 text-xs font-semibold transition ${showTemplatesDrawer ? "is-active" : ""}`}
            >
              Plantillas ({BI_DEFAULT_PRESETS.length + savedTemplates.length})
            </button>
            <button
              type="button"
              onClick={handleSaveTemplate}
              className="bi-toolbar-btn rounded-xl border px-3 py-2 text-xs font-semibold transition"
              title="Guardar esta configuración de indicadores, gráficos y tabla dinámica"
            >
              Guardar diseño
            </button>

            <span className="bi-toolbar-sep hidden h-6 w-px sm:inline-block" aria-hidden="true" />

            <IconButton label="Exportar Excel" disabled={!generated || exporting} onClick={() => void exportReport("xlsx")} className="analytics-export-action is-excel disabled:opacity-40">
              <ExportFileIcon format="XLSX" />
              <span>Excel</span>
            </IconButton>
            <IconButton label="Exportar CSV" disabled={!generated || exporting} onClick={() => void exportReport("csv")} className="analytics-export-action is-csv disabled:opacity-40">
              <ExportFileIcon format="CSV" />
              <span>CSV</span>
            </IconButton>
            <IconButton label="Exportar PDF oficial" disabled={!generated || exporting} onClick={() => void exportReport("pdf")} tone="danger" className="analytics-export-action is-pdf disabled:opacity-40">
              <ExportFileIcon format="PDF" />
              <span>PDF</span>
            </IconButton>
            <IconButton label="Imprimir reporte oficial" disabled={!generated} onClick={() => window.print()} className="analytics-export-action is-print disabled:opacity-40">
              <PrintIcon />
              <span>Imprimir</span>
            </IconButton>
          </div>
        </div>

        {/* Cinta de espacios de trabajo + toggle de panel lateral */}
        <div className="bi-ribbon mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-3.5">
          <nav aria-label="Vistas del módulo de reportes" className="bi-mode-tabs flex flex-wrap gap-1.5">
            {WORKSPACE_MODES.map((item) => {
              const active = workspaceMode === item.mode;
              return (
                <button
                  key={item.mode}
                  type="button"
                  aria-pressed={active}
                  onClick={() => changeWorkspaceMode(item.mode)}
                  className={`bi-mode-tab inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition ${active ? "is-active" : ""}`}
                >
                  <DashboardIcon name={item.icon} className="h-3.5 w-3.5" />
                  <span>{item.shortTitle}</span>
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setShowFiltersPanel((open) => !open)}
            className="bi-chip-btn inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold"
          >
            <DashboardIcon name="filter" className="h-3.5 w-3.5" />
            <span>{showFiltersPanel ? "Ocultar panel de filtros" : "Mostrar panel de filtros"}</span>
          </button>
        </div>

        {/* Galería desplegable de plantillas institucionales y personalizadas */}
        {showTemplatesDrawer && (
          <div className="bi-drawer-box mt-3.5 rounded-xl border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold uppercase tracking-[0.1em] bi-accent-text">Biblioteca de plantillas BI</div>
                <p className="text-xs bi-muted">Selecciona una plantilla institucional o carga uno de tus reportes guardados.</p>
              </div>
              <button type="button" onClick={() => setShowTemplatesDrawer(false)} className="bi-chip-btn rounded-lg border px-2.5 py-1 text-xs font-semibold">Cerrar</button>
            </div>

            <div className="mt-3 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
              {BI_DEFAULT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyTemplate(preset)}
                  className={`bi-template-card rounded-xl border p-3 text-left transition ${activePresetId === preset.id ? "is-active" : ""}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-[0.1em] bi-accent-text">Institucional</span>
                    <span className="text-[10px] bi-muted">{preset.widgets.length} gráficos</span>
                  </div>
                  <div className="mt-1 text-xs font-bold">{preset.name}</div>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-4 bi-muted">{preset.description}</p>
                </button>
              ))}
            </div>

            {savedTemplates.length > 0 && (
              <div className="mt-4">
                <div className="text-[11px] font-bold uppercase tracking-[0.1em] bi-muted">Mis reportes guardados ({savedTemplates.length})</div>
                <div className="mt-2 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
                  {savedTemplates.map((tpl) => (
                    <div key={tpl.id} className={`bi-template-card flex flex-col justify-between rounded-xl border p-3 ${activePresetId === tpl.id ? "is-active" : ""}`}>
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-emerald-500">Guardado</span>
                          <button
                            type="button"
                            onClick={() => handleDeleteTemplate(tpl.id)}
                            className="text-[11px] font-semibold text-red-400 hover:underline"
                          >
                            Eliminar
                          </button>
                        </div>
                        <div className="mt-1 text-xs font-bold">{tpl.name}</div>
                        <p className="mt-1 text-[11px] leading-4 bi-muted">{tpl.description}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => applyTemplate(tpl)}
                        className="bi-chip-btn mt-2.5 w-full rounded-lg border py-1.5 text-[11px] font-semibold"
                      >
                        Abrir plantilla
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </header>

      {templateNotice && (
        <div role="status" className="bi-status-toast rounded-xl border px-4 py-2.5 text-xs font-semibold print:hidden">
          {templateNotice}
        </div>
      )}

      {/* Área de trabajo principal: Panel de filtros + Lienzo BI */}
      <div className={`grid min-w-0 gap-5 ${showFiltersPanel ? "lg:grid-cols-[290px_minmax(0,1fr)] xl:grid-cols-[305px_minmax(0,1fr)]" : "grid-cols-1"}`}>
        {showFiltersPanel && (
          <div className="print:hidden lg:sticky lg:top-3 lg:self-start">
            <ReportFilterPanel
              reportType={workspaceMode}
              reportTypeInfo={currentModeInfo ? { title: currentModeInfo.title, description: currentModeInfo.description } : undefined}
              filters={filters}
              options={options}
              loading={loading || loadingOptions}
              hasPendingChanges={hasPendingFilterChanges}
              onChange={patchFilters}
              onGenerate={() => void executeQuery(workspaceMode, filters, 0)}
              onReset={() => {
                const empty = { ...EMPTY_REPORT_FILTERS };
                setFilters(empty);
                setCrossFilter(null);
                setError(null);
                void executeQuery(workspaceMode, empty, 0);
              }}
            />
          </div>
        )}

        <main className="min-w-0 space-y-4" aria-live="polite" aria-busy={loading}>
          {error && (
            <div role="alert" className="rounded-2xl border border-red-400/35 bg-red-500/10 p-4 text-sm text-red-500 dark:text-red-200">
              {error}
            </div>
          )}

          {generated && (
            <div className="report-applied-summary bi-context-strip flex flex-col gap-1 rounded-xl border px-4 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between print:hidden">
              <div className="min-w-0 truncate">
                <strong className="mr-1.5">Corte activo:</strong>
                <span className="bi-muted">{activeFiltersSummary}</span>
              </div>
              {lastUpdated && (
                <time dateTime={lastUpdated.toISOString()} className="shrink-0 tabular-nums bi-muted">
                  Actualizado: {lastUpdated.toLocaleString("es-PE")}
                </time>
              )}
            </div>
          )}

          {loading && !generated && (
            <div className="bi-widget-card grid min-h-[28rem] place-items-center rounded-2xl border">
              <div className="text-center text-sm bi-muted">
                <span className="bi-spinner mx-auto mb-3 block h-8 w-8 animate-spin rounded-full border-2 border-t-transparent" />
                Consultando base de datos institucional y construyendo modelo analítico...
              </div>
            </div>
          )}

          {generated?.mode === "studio" && (
            <BiStudioView
              rows={generated.rows}
              visibleKpis={visibleKpis}
              onChangeVisibleKpis={setVisibleKpis}
              widgets={widgets}
              onChangeWidgets={setWidgets}
              pivotConfig={pivotConfig}
              onChangePivotConfig={setPivotConfig}
              crossFilter={crossFilter}
              onChangeCrossFilter={setCrossFilter}
            />
          )}

          {generated?.mode === "executive" && <ExecutiveReportView report={generated.data} />}

          {generated?.mode === "monitor" && (
            <MonitorDetailReportView
              report={generated.data}
              page={page}
              pageSize={PAGE_SIZE}
              onPageChange={(next) => void executeQuery("monitor", appliedFilters, next, true)}
            />
          )}

          {generated?.mode === "results" && <QuestionResultsReportView report={generated.data} />}
        </main>
      </div>
    </div>
  );
}
