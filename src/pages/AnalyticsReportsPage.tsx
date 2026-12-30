import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DashboardIcon } from "../components/dashboard/DashboardWidgets";
import { BiInspectorPanel, type BiInspectorTab, type BiSheetId } from "../components/reports/BiInspectorPanel";
import { BiPivotSheetView, BiStudioView } from "../components/reports/BiStudioView";
import { SpecialistReportView } from "../components/reports/SpecialistReportView";
import { ExecutiveReportView } from "../components/reports/ExecutiveReportView";
import { MonitorDetailReportView } from "../components/reports/MonitorDetailReportView";
import { QuestionResultsReportView } from "../components/reports/QuestionResultsReportView";
import { supabase } from "../lib/supabaseClient";
import { canSeeAllRole, roleLabel } from "../lib/roles";
import type { SpecialistMetaRow } from "../lib/specialistReportBuilder";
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
  type QuestionDistribution,
  type QuestionResultsReport,
  type ReportFilterOptions,
} from "../lib/analyticsReportsApi";
import {
  applyCrossFilter,
  applySlicers,
  BI_DEFAULT_PRESETS,
  BI_KPI_DEFINITIONS,
  BI_THEMES,
  buildPivotExportTable,
  buildPivotTable,
  computeBiKpis,
  deleteBiTemplate,
  dimensionShortLabel,
  EMPTY_BI_SLICERS,
  extractSlicerOptions,
  formatRelativeTime,
  generateSmartNarrative,
  getBiTheme,
  loadSavedBiTemplates,
  metricLabel,
  saveBiTemplate,
  type BiChartType,
  type BiCrossFilter,
  type BiDimensionKey,
  type BiKpiKey,
  type BiPivotConfig,
  type BiReportTemplate,
  type BiSlicerState,
  type BiThemeId,
  type BiWidgetConfig,
} from "../lib/biPivotEngine";
import { analyticsReportExportTable } from "../lib/analyticsReportExport";
import { exportAnalyticsCsv, exportAnalyticsExcel } from "../lib/analyticsExport";
import { captureTelemetry } from "../lib/telemetry";
import { useAuth } from "../app/AuthProvider";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DataAccessConsentDialog } from "../components/DataAccessConsentDialog";

const EMPTY_OPTIONS: ReportFilterOptions = {
  years: [], monitorings: [], templates: [], monitors: [], institutions: [], reis: [], levels: [], districts: [], questions: [], responses: [],
};
const PAGE_SIZE = 100;
const CONSENT_SESSION_KEY = "asgese_bi_consent_v1";

const SHEETS: Array<{ id: BiSheetId; label: string; icon: "trend" | "check" | "filter" | "target" | "activity" | "people" }> = [
  { id: "studio", label: "Constructor BI", icon: "trend" },
  { id: "informe", label: "Informe de monitoreo", icon: "check" },
  { id: "pivot", label: "Tabla dinámica", icon: "filter" },
  { id: "results", label: "Preguntas y variables", icon: "target" },
  { id: "executive", label: "Tablero ejecutivo", icon: "activity" },
  { id: "monitor", label: "Detalle operativo", icon: "people" },
];

type GeneratedReport =
  | { mode: "studio"; rows: MonitorDetailRow[]; totalRows: number; executive: ExecutiveReport; questions: QuestionDistribution[] }
  | { mode: "monitor"; data: MonitorDetailReport }
  | { mode: "results"; data: QuestionResultsReport }
  | { mode: "executive"; data: ExecutiveReport };

function safeSlug(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase()
    .slice(0, 40);
}

function reportFilename(sheet: BiSheetId, customName: string) {
  const date = new Date().toISOString().slice(0, 10);
  const slug = safeSlug(customName) || sheet;
  return `asgese_${slug}_${date}`;
}

function readConsentSession(): boolean {
  try {
    return window.sessionStorage.getItem(CONSENT_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function AnalyticsReportsPage() {
  const { profile, user } = useAuth();
  const navigate = useNavigate();
  const [accessGranted, setAccessGranted] = useState<boolean>(() => readConsentSession());

  const initialPreset = BI_DEFAULT_PRESETS[0];
  const [activeSheet, setActiveSheet] = useState<BiSheetId>("studio");
  const [reportTitle, setReportTitle] = useState<string>(initialPreset.name);
  const [activePresetId, setActivePresetId] = useState<string>(initialPreset.id);
  const [themeId, setThemeId] = useState<BiThemeId>(initialPreset.themeId ?? "ugel_blue");
  const [savedTemplates, setSavedTemplates] = useState<BiReportTemplate[]>([]);
  const [pendingDeleteTemplate, setPendingDeleteTemplate] = useState<BiReportTemplate | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<BiInspectorTab>("visuals");
  const [presentationMode, setPresentationMode] = useState(false);
  const [showTemplatesModal, setShowTemplatesModal] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);

  const [visibleKpis, setVisibleKpis] = useState<BiKpiKey[]>(initialPreset.visibleKpis);
  const [showNarrative, setShowNarrative] = useState(true);
  const [widgets, setWidgets] = useState<BiWidgetConfig[]>(initialPreset.widgets);
  const [selectedWidgetId, setSelectedWidgetId] = useState<string | null>(initialPreset.widgets[0]?.id ?? null);
  const [pivotConfig, setPivotConfig] = useState<BiPivotConfig>(initialPreset.pivot);
  const [slicers, setSlicers] = useState<BiSlicerState>({ ...EMPTY_BI_SLICERS });
  const [crossFilter, setCrossFilter] = useState<BiCrossFilter | null>(null);

  const [filters, setFilters] = useState<AnalyticsReportFilters>({ ...EMPTY_REPORT_FILTERS });
  const [appliedFilters, setAppliedFilters] = useState<AnalyticsReportFilters>({ ...EMPTY_REPORT_FILTERS });
  const [options, setOptions] = useState<ReportFilterOptions>(EMPTY_OPTIONS);
  const [metaRows, setMetaRows] = useState<SpecialistMetaRow[]>([]);
  const [generated, setGenerated] = useState<GeneratedReport | null>(null);
  const [page, setPage] = useState(0);
  const [loadingStep, setLoadingStep] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [exportingStep, setExportingStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  const requestRef = useRef<AbortController | null>(null);
  const initialAutoLoadedRef = useRef(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  const optionYear = filters.year;
  const optionMonth = filters.month;
  const optionMonitoreoId = filters.monitoreo_id;
  const optionTemplateId = filters.template_id;
  const optionQuestionId = filters.question_id;

  const userId = user?.id ?? profile?.id ?? null;
  const canSeeAll = canSeeAllRole(profile?.role);
  const userRoleDisplay = roleLabel(profile?.role);
  const userDisplayName = [profile?.nombres, profile?.apellido_paterno, profile?.apellido_materno]
    .filter(Boolean)
    .join(" ")
    .trim() || profile?.correo || profile?.email || user?.email || "Usuario autenticado";

  const activeTheme = useMemo(() => getBiTheme(themeId), [themeId]);

  const activeDbFilterCount = useMemo(
    () => Object.values(filters).filter((value) => value.trim() !== "").length,
    [filters],
  );

  const hasPendingFilterChanges = useMemo(
    () => JSON.stringify(filters) !== JSON.stringify(appliedFilters),
    [filters, appliedFilters],
  );

  const studioRows = useMemo(
    () => (generated?.mode === "studio" ? generated.rows : []),
    [generated],
  );

  const studioQuestions = useMemo(
    () => (generated?.mode === "studio" ? generated.questions : generated?.mode === "results" ? generated.data.questions : []),
    [generated],
  );

  const slicerOptions = useMemo(() => extractSlicerOptions(studioRows), [studioRows]);
  const slicedRows = useMemo(() => applySlicers(studioRows, slicers), [studioRows, slicers]);
  const effectiveStudioRows = useMemo(() => applyCrossFilter(slicedRows, crossFilter), [slicedRows, crossFilter]);

  const notify = useCallback((message: string) => {
    setStatusToast(message);
    window.setTimeout(() => setStatusToast((current) => (current === message ? null : current)), 3500);
  }, []);

  useEffect(() => {
    setSavedTemplates(loadSavedBiTemplates(userId));
  }, [userId]);

  useEffect(() => {
    const interval = window.setInterval(() => setNowTick(new Date()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!showExportMenu) return;
    const handleOutside = (event: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setShowExportMenu(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowExportMenu(false);
    };
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [showExportMenu]);

  useEffect(() => {
    if (!accessGranted) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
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
        });
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [accessGranted, optionYear, optionMonth, optionMonitoreoId, optionTemplateId, optionQuestionId]);

  useEffect(() => {
    if (!accessGranted) return;
    let alive = true;
    void (async () => {
      const { data, error: metaErr } = await supabase
        .from("monitoreo_meta_avance")
        .select("monitoreo_id, user_id, meta_fichas, subidas, finalizadas, excedentes");
      if (!alive || metaErr || !data) return;
      const monNameById = new Map(options.monitorings.map((m) => [m.value, m.label]));
      setMetaRows(
        (data as Array<Record<string, unknown>>).map((row) => {
          const monId = String(row.monitoreo_id ?? "");
          return {
            monitoreo_id: monId,
            monitoreo_name: monNameById.get(monId),
            user_id: String(row.user_id ?? ""),
            meta_fichas: Number(row.meta_fichas ?? 0),
            subidas: Number(row.subidas ?? 0),
            finalizadas: Number(row.finalizadas ?? 0),
            excedentes: Number(row.excedentes ?? 0),
          };
        }),
      );
    })();
    return () => { alive = false; };
  }, [accessGranted, options.monitorings]);

  useEffect(() => () => requestRef.current?.abort(), []);

  const executeQuery = useCallback(async (
    sheet: BiSheetId,
    queryFilters: AnalyticsReportFilters,
    nextPage = 0,
    pageOnly = false,
  ) => {
    if (queryFilters.date_from && queryFilters.date_to && queryFilters.date_from > queryFilters.date_to) {
      setError("La fecha «Hasta» debe ser igual o posterior a la fecha «Desde».");
      return;
    }
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    setLoadingStep("1/3 · Consultando base de datos institucional...");
    setError(null);
    try {
      const needsStudioDataset = sheet === "studio" || sheet === "pivot" || sheet === "informe";
      if (needsStudioDataset) {
        const [detail, executive, questionRes] = await Promise.all([
          loadFullMonitorDetailReport(queryFilters, 20_000),
          loadExecutiveReport(queryFilters, controller.signal),
          loadQuestionResultsReport(queryFilters, controller.signal).catch(() => null),
        ]);
        if (controller.signal.aborted) return;
        setLoadingStep("2/3 · Calculando modelo analítico e indicadores...");
        setGenerated({
          mode: "studio",
          rows: detail.rows,
          totalRows: detail.total_rows,
          executive,
          questions: questionRes?.questions ?? [],
        });
        setCrossFilter(null);
        setSlicers({ ...EMPTY_BI_SLICERS });
        setPage(0);
      } else if (sheet === "monitor") {
        const data = await loadMonitorDetailReport(queryFilters, nextPage, PAGE_SIZE, controller.signal);
        setGenerated({ mode: "monitor", data });
        setPage(nextPage);
      } else if (sheet === "results") {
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
      setNowTick(new Date());
    } catch (reportError) {
      if (controller.signal.aborted) return;
      const message = reportError instanceof Error ? reportError.message : "No se pudo generar el reporte.";
      setError(message);
      void captureTelemetry("analytics_report_failed", message, "error", { reportType: sheet });
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setLoadingStep(null);
      }
    }
  }, []);

  useEffect(() => {
    if (!accessGranted || initialAutoLoadedRef.current) return;
    initialAutoLoadedRef.current = true;
    void executeQuery("studio", filters, 0);
  }, [accessGranted, executeQuery, filters]);

  const changeSheet = (nextSheet: BiSheetId) => {
    const alreadyHasStudioData =
      (nextSheet === "studio" || nextSheet === "pivot" || nextSheet === "informe") &&
      generated?.mode === "studio" &&
      !hasPendingFilterChanges;

    setActiveSheet(nextSheet);
    if (nextSheet === "informe") setInspectorOpen(false);
    if (alreadyHasStudioData) return;

    const nextFilters = nextSheet === "results" ? filters : { ...filters, question_id: "", response: "" };
    setFilters(nextFilters);
    setError(null);
    setPage(0);
    void executeQuery(nextSheet, nextFilters, 0);
  };

  const selectedWidget = useMemo(
    () => widgets.find((w) => w.id === selectedWidgetId) ?? widgets[0] ?? null,
    [widgets, selectedWidgetId],
  );
  const selectedIndex = useMemo(
    () => (selectedWidget ? widgets.findIndex((w) => w.id === selectedWidget.id) : -1),
    [widgets, selectedWidget],
  );

  const openInspectorOn = (tab: BiInspectorTab) => {
    setInspectorTab(tab);
    setInspectorOpen(true);
    setMobileSheetOpen(true);
  };

  const handleToggleKpi = (key: BiKpiKey) => {
    setVisibleKpis((current) => {
      if (current.includes(key)) {
        if (current.length <= 1) return current;
        return current.filter((item) => item !== key);
      }
      return [...current, key];
    });
  };

  const handleUpdateWidget = (id: string, patch: Partial<BiWidgetConfig>) => {
    setWidgets((current) => current.map((w) => (w.id === id ? { ...w, ...patch } : w)));
  };

  const handleAddDimensionWidget = (dimension: BiDimensionKey, chartType: BiChartType = "bar_horizontal") => {
    const nextWidget: BiWidgetConfig = {
      id: `w-${Date.now()}`,
      kind: "dimension",
      title: `${metricLabel("total")} por ${dimensionShortLabel(dimension)}`,
      dimension,
      metric: "total",
      chartType,
      sortBy: dimension === "month" ? "label" : "desc",
      topN: "10",
      span: chartType === "line" || chartType === "area" ? "full" : "half",
      showLabels: true,
    };
    setWidgets((current) => [...current, nextWidget]);
    setSelectedWidgetId(nextWidget.id);
    if (activeSheet !== "studio") changeSheet("studio");
    openInspectorOn("visuals");
    notify(`Visual añadido: "${nextWidget.title}"`);
  };

  const handleAddQuestionWidget = (question: QuestionDistribution) => {
    const key = `${question.question_id}::${question.axis}`;
    const nextWidget: BiWidgetConfig = {
      id: `wq-${Date.now()}`,
      kind: "question",
      questionKey: key,
      title: `Ítem ${question.question_order}: ${question.question_text}`,
      dimension: "distrito",
      metric: "total",
      chartType: question.distribution.length <= 4 ? "donut" : "bar_horizontal",
      sortBy: "desc",
      topN: "all",
      span: "half",
      showLabels: true,
    };
    setWidgets((current) => [...current, nextWidget]);
    setSelectedWidgetId(nextWidget.id);
    if (activeSheet !== "studio") changeSheet("studio");
    openInspectorOn("visuals");
    notify(`Variable añadida al lienzo: Ítem ${question.question_order}`);
  };

  const handleDuplicateWidget = (id: string) => {
    const source = widgets.find((w) => w.id === id);
    if (!source) return;
    const copy: BiWidgetConfig = { ...source, id: `w-${Date.now()}`, title: `${source.title} (copia)` };
    setWidgets((current) => [...current, copy]);
    setSelectedWidgetId(copy.id);
    notify("Visual duplicado en el lienzo.");
  };

  const handleMoveWidget = (id: string, delta: -1 | 1) => {
    setWidgets((current) => {
      const idx = current.findIndex((w) => w.id === id);
      const target = idx + delta;
      if (idx < 0 || target < 0 || target >= current.length) return current;
      const copy = [...current];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleRemoveWidget = (id: string) => {
    if (widgets.length <= 1) return;
    setWidgets((current) => {
      const next = current.filter((w) => w.id !== id);
      if (selectedWidgetId === id) setSelectedWidgetId(next[0]?.id ?? null);
      return next;
    });
  };

  const handleToggleCrossFilter = (dimension: BiDimensionKey, value: string) => {
    setCrossFilter((current) =>
      current && current.dimension === dimension && current.value === value ? null : { dimension, value },
    );
  };

  const applyTemplate = (template: BiReportTemplate) => {
    setActivePresetId(template.id);
    setReportTitle(template.name);
    setThemeId(template.themeId ?? "ugel_blue");
    setVisibleKpis([...template.visibleKpis]);
    const clonedWidgets = template.widgets.map((w) => ({ ...w }));
    setWidgets(clonedWidgets);
    setSelectedWidgetId(clonedWidgets[0]?.id ?? null);
    setPivotConfig({ ...template.pivot });
    setCrossFilter(null);
    setSlicers({ ...EMPTY_BI_SLICERS });
    const nextFilters = { ...EMPTY_REPORT_FILTERS, ...template.filters };
    setFilters(nextFilters);
    setActiveSheet("studio");
    setShowTemplatesModal(false);
    notify(`Plantilla cargada: "${template.name}"`);
    void executeQuery("studio", nextFilters, 0);
  };

  const handleSaveTemplate = () => {
    const cleanName = reportTitle.trim() || `Reporte personalizado ${new Date().toLocaleDateString("es-PE")}`;
    const existingCustom = savedTemplates.find((item) => item.id === activePresetId && !item.builtIn);
    const id = existingCustom ? existingCustom.id : `tpl-${Date.now()}`;
    const nextTemplate: BiReportTemplate = {
      id,
      name: cleanName,
      description: `${widgets.length} visuales · Tabla dinámica ${dimensionShortLabel(pivotConfig.rowDimension)}${pivotConfig.colDimension !== "none" ? ` × ${dimensionShortLabel(pivotConfig.colDimension)}` : ""}`,
      updatedAt: new Date().toISOString(),
      themeId,
      filters: { ...appliedFilters },
      visibleKpis: [...visibleKpis],
      widgets: widgets.map((w) => ({ ...w })),
      pivot: { ...pivotConfig },
    };
    const updated = saveBiTemplate(nextTemplate, userId);
    setSavedTemplates(updated);
    setActivePresetId(id);
    setReportTitle(cleanName);
    setShowExportMenu(false);
    notify(`Diseño guardado en Mis plantillas: "${cleanName}"`);
  };

  const confirmDeleteTemplate = () => {
    if (!pendingDeleteTemplate) return;
    const updated = deleteBiTemplate(pendingDeleteTemplate.id, userId);
    setSavedTemplates(updated);
    if (activePresetId === pendingDeleteTemplate.id) setActivePresetId("");
    notify(`Plantilla eliminada: "${pendingDeleteTemplate.name}"`);
    setPendingDeleteTemplate(null);
  };

  // Chips removibles activos (Video 7 & 11): filtros de BD + Slicers + Cross-filter
  const activeChips = useMemo(() => {
    const chips: Array<{ id: string; label: string; onRemove: () => void }> = [];
    const resolve = (list: { value: string; label: string }[], value: string) => list.find((i) => i.value === value)?.label ?? value;

    const removeDbKey = (key: keyof AnalyticsReportFilters) => {
      const next = { ...filters, [key]: "" };
      setFilters(next);
      void executeQuery(activeSheet, next, 0);
    };

    if (appliedFilters.year) chips.push({ id: "db-year", label: `Año: ${appliedFilters.year}`, onRemove: () => removeDbKey("year") });
    if (appliedFilters.month) chips.push({ id: "db-month", label: `Mes BD: ${appliedFilters.month}`, onRemove: () => removeDbKey("month") });
    if (appliedFilters.monitoreo_id) chips.push({ id: "db-mon", label: `Monitoreo: ${resolve(options.monitorings, appliedFilters.monitoreo_id)}`, onRemove: () => removeDbKey("monitoreo_id") });
    if (appliedFilters.template_id) chips.push({ id: "db-tpl", label: `Ficha: ${resolve(options.templates, appliedFilters.template_id)}`, onRemove: () => removeDbKey("template_id") });
    if (appliedFilters.distrito) chips.push({ id: "db-dist", label: `Distrito BD: ${appliedFilters.distrito}`, onRemove: () => removeDbKey("distrito") });
    if (appliedFilters.rei) chips.push({ id: "db-rei", label: `REI: ${appliedFilters.rei}`, onRemove: () => removeDbKey("rei") });
    if (appliedFilters.nivel) chips.push({ id: "db-niv", label: `Nivel BD: ${appliedFilters.nivel}`, onRemove: () => removeDbKey("nivel") });
    if (appliedFilters.monitor_id) chips.push({ id: "db-esp", label: `Especialista: ${resolve(options.monitors, appliedFilters.monitor_id)}`, onRemove: () => removeDbKey("monitor_id") });
    if (appliedFilters.institucion_id) chips.push({ id: "db-ie", label: `IIEE: ${resolve(options.institutions, appliedFilters.institucion_id)}`, onRemove: () => removeDbKey("institucion_id") });
    if (appliedFilters.status) chips.push({ id: "db-st", label: `Estado BD: ${appliedFilters.status === "final" ? "Finalizada" : "En proceso"}`, onRemove: () => removeDbKey("status") });
    if (appliedFilters.date_from || appliedFilters.date_to) {
      chips.push({
        id: "db-dates",
        label: `Fechas: ${appliedFilters.date_from || "…"} → ${appliedFilters.date_to || "…"}`,
        onRemove: () => {
          const next = { ...filters, date_from: "", date_to: "" };
          setFilters(next);
          void executeQuery(activeSheet, next, 0);
        },
      });
    }

    if (slicers.status) chips.push({ id: "sl-status", label: `Estado: ${slicers.status === "final" ? "Finalizada" : "En proceso"}`, onRemove: () => setSlicers((s) => ({ ...s, status: "" })) });
    if (slicers.nivel) chips.push({ id: "sl-nivel", label: `Nivel: ${slicers.nivel}`, onRemove: () => setSlicers((s) => ({ ...s, nivel: "" })) });
    if (slicers.distrito) chips.push({ id: "sl-distrito", label: `Distrito: ${slicers.distrito}`, onRemove: () => setSlicers((s) => ({ ...s, distrito: "" })) });
    if (slicers.month) chips.push({ id: "sl-month", label: `Mes: ${slicers.month}`, onRemove: () => setSlicers((s) => ({ ...s, month: "" })) });

    if (crossFilter) {
      chips.push({
        id: "cf",
        label: `Filtro cruzado: ${dimensionShortLabel(crossFilter.dimension)} = ${crossFilter.value}`,
        onRemove: () => setCrossFilter(null),
      });
    }
    return chips;
  }, [activeSheet, appliedFilters, crossFilter, executeQuery, filters, options, slicers]);

  const activeFiltersSummary = useMemo(() => {
    const parts: string[] = [reportFilterSummary(appliedFilters, options)];
    if (slicers.status) parts.push(`Estado: ${slicers.status === "final" ? "Finalizada" : "En proceso"}`);
    if (slicers.nivel) parts.push(`Nivel: ${slicers.nivel}`);
    if (slicers.distrito) parts.push(`Distrito: ${slicers.distrito}`);
    if (slicers.month) parts.push(`Mes: ${slicers.month}`);
    if (crossFilter) parts.push(`Filtro cruzado: ${dimensionShortLabel(crossFilter.dimension)} = ${crossFilter.value}`);
    return parts.join(" · ");
  }, [appliedFilters, crossFilter, options, slicers]);

  const clearAllFilters = () => {
    const empty = { ...EMPTY_REPORT_FILTERS };
    setFilters(empty);
    setSlicers({ ...EMPTY_BI_SLICERS });
    setCrossFilter(null);
    setError(null);
    void executeQuery(activeSheet, empty, 0);
  };

  const exportReport = async (format: "csv" | "xlsx" | "pdf") => {
    if (!generated) return;
    setShowExportMenu(false);
    setExportingStep(`1/2 · Preparando datos para ${format.toUpperCase()}...`);
    try {
      const base = reportFilename(activeSheet, reportTitle);
      if (generated.mode === "studio") {
        const pivot = buildPivotTable(effectiveStudioRows, pivotConfig.rowDimension, pivotConfig.colDimension, pivotConfig.metric);
        const table = buildPivotExportTable(pivot, reportTitle);
        setExportingStep(`2/2 · Generando archivo oficial ${format.toUpperCase()}...`);
        if (format === "pdf") {
          const kpis = computeBiKpis(effectiveStudioRows);
          const narrative = generateSmartNarrative(effectiveStudioRows, crossFilter);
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
            narrative,
          });
        } else if (format === "csv") {
          exportAnalyticsCsv(`${base}.csv`, table.columns, table.rows);
        } else {
          await exportAnalyticsExcel(`${base}.xlsx`, table.sheet, table.columns, table.rows);
        }
        notify(`Archivo ${format.toUpperCase()} generado correctamente.`);
        return;
      }

      const exportData = generated.mode === "monitor"
        ? await loadFullMonitorDetailReport(appliedFilters)
        : generated.data;

      setExportingStep(`2/2 · Generando archivo oficial ${format.toUpperCase()}...`);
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
      notify(`Archivo ${format.toUpperCase()} generado correctamente.`);
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "No se pudo exportar el reporte.");
    } finally {
      setExportingStep(null);
    }
  };

  if (!accessGranted) {
    return (
      <div className="analytics-reports analytics-access-gate bi-studio-page min-w-0 pb-8" data-bi-theme={themeId}>
        <div className="analytics-access-preview" aria-hidden="true">
          <header className="bi-ribbon-bar rounded-2xl border p-4 sm:p-5">
            <span className="bi-studio-badge rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.14em]">ASGESE BI Studio</span>
            <h1 className="mt-2 text-xl font-extrabold tracking-tight sm:text-2xl">Reportes institucionales personalizados</h1>
            <p className="mt-1 text-xs bi-muted">Acceso protegido a indicadores, variables, gráficos dinámicos y tablas multidimensionales.</p>
          </header>
          <div className="bi-dot-canvas mt-4 grid min-h-[24rem] place-items-center rounded-2xl border border-dashed">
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
          onAccepted={() => {
            try { window.sessionStorage.setItem(CONSENT_SESSION_KEY, "1"); } catch { /* noop */ }
            setAccessGranted(true);
          }}
        />
      </div>
    );
  }

  const currentCount =
    generated?.mode === "studio"
      ? effectiveStudioRows.length
      : generated?.mode === "executive"
        ? generated.data.kpis.total_runs
        : generated?.mode === "monitor"
          ? generated.data.total_rows
          : generated?.mode === "results"
            ? generated.data.kpis.run_count
            : null;

  const isStudioSheet = activeSheet === "studio" || activeSheet === "pivot" || activeSheet === "informe";

  return (
    <div
      className={`analytics-reports bi-studio-page min-w-0 space-y-3 pb-6 ${presentationMode ? "is-presentation" : ""}`}
      data-bi-theme={themeId}
    >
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

      {/* Flotante minimalista para salir de Modo Presentación */}
      {presentationMode && (
        <div className="flex items-center justify-between gap-3 rounded-xl border bi-context-strip px-4 py-2 print:hidden">
          <div className="flex items-center gap-2 text-xs">
            <span className="bi-studio-badge rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.12em]">Presentación</span>
            <strong className="truncate">{reportTitle}</strong>
            {lastUpdated && <span className="bi-muted">· {formatRelativeTime(lastUpdated, nowTick)}</span>}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => window.print()} className="bi-chip-btn rounded-lg border px-2.5 py-1.5 text-xs font-semibold">
              Imprimir A4
            </button>
            <button type="button" onClick={() => setPresentationMode(false)} className="bi-primary-pill rounded-lg px-3 py-1.5 text-xs font-bold">
              Salir de presentación
            </button>
          </div>
        </div>
      )}

      {/* 1. Ribbon compacta de 1 fila estilo Power BI (Principios #1, #2, #6) */}
      {!presentationMode && (
        <header className="bi-ribbon-bar rounded-2xl border px-3.5 py-2.5 sm:px-4 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {/* Identidad + título editable con ícono de edición explícito */}
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className="bi-studio-badge shrink-0 rounded-md px-2 py-1 text-[10px] font-extrabold uppercase tracking-[0.13em]">
                ASGESE BI
              </span>
              <div className="relative min-w-0 flex-1 max-w-md">
                <label htmlFor="bi-report-title" className="sr-only">Título del reporte personalizado</label>
                <input
                  id="bi-report-title"
                  type="text"
                  value={reportTitle}
                  onChange={(event) => setReportTitle(event.target.value)}
                  placeholder="Nombre del reporte institucional..."
                  className="bi-title-input w-full truncate rounded-lg border border-transparent bg-transparent py-1 pl-2 pr-7 text-base font-extrabold tracking-tight transition sm:text-lg"
                />
                <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs bi-muted" aria-hidden="true">✎</span>
              </div>
              {lastUpdated && (
                <span className="hidden text-[11px] bi-muted xl:inline-block">
                  · {formatRelativeTime(lastUpdated, nowTick)}
                </span>
              )}
            </div>

            {/* Controles consolidados + 1 único CTA primario sólido */}
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Selector de paleta del reporte (4 temas BI) */}
              <div className="bi-theme-swatches hidden items-center gap-1 rounded-xl border px-2 py-1.5 sm:flex" role="group" aria-label="Paleta visual del reporte">
                {BI_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    aria-label={`Tema ${t.name}`}
                    aria-pressed={themeId === t.id}
                    title={`Paleta: ${t.name}`}
                    onClick={() => setThemeId(t.id)}
                    className={`bi-swatch-dot h-4 w-4 rounded-full transition ${themeId === t.id ? "is-active" : ""}`}
                    style={{ backgroundColor: t.accent }}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={() => changeSheet("informe")}
                className={`bi-toolbar-btn rounded-xl border px-2.5 py-2 text-xs font-bold transition ${activeSheet === "informe" ? "is-active" : ""}`}
                title="Abrir generador de Informe Técnico de Monitoreo en PDF, Word y Excel"
              >
                Informe oficial
              </button>

              <button
                type="button"
                onClick={() => setShowTemplatesModal(true)}
                className="bi-toolbar-btn rounded-xl border px-2.5 py-2 text-xs font-semibold transition"
              >
                Plantillas ({BI_DEFAULT_PRESETS.length + savedTemplates.length})
              </button>

              {/* Menú consolidado Exportar e Imprimir en 1 tap (Video 8 / Principio #6) */}
              <div ref={exportMenuRef} className="relative">
                <button
                  type="button"
                  disabled={!generated || Boolean(exportingStep)}
                  aria-expanded={showExportMenu}
                  onClick={() => setShowExportMenu((open) => !open)}
                  className="bi-toolbar-btn inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition disabled:opacity-45"
                >
                  <span>{exportingStep ? "Exportando..." : "Exportar"}</span>
                  <span aria-hidden="true" className="text-[10px]">▾</span>
                </button>

                {showExportMenu && (
                  <div role="menu" className="bi-export-menu absolute right-0 top-full z-40 mt-1.5 w-64 rounded-xl border p-1.5 shadow-2xl">
                    <div className="px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.11em] bi-muted">
                      Salida oficial ({isStudioSheet ? "Tabla dinámica activa" : "Vista actual"})
                    </div>
                    <button type="button" role="menuitem" onClick={() => void exportReport("xlsx")} className="bi-export-item flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-semibold">
                      <span>Excel nativo (.xlsx)</span>
                      <span className="text-[10px] bi-stat-success">XLSX</span>
                    </button>
                    <button type="button" role="menuitem" onClick={() => void exportReport("csv")} className="bi-export-item flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-semibold">
                      <span>Datos planos (.csv)</span>
                      <span className="text-[10px] bi-accent-text">CSV</span>
                    </button>
                    <button type="button" role="menuitem" onClick={() => void exportReport("pdf")} className="bi-export-item flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-semibold">
                      <span>Informe oficial A4 (.pdf)</span>
                      <span className="text-[10px] text-red-500">PDF</span>
                    </button>
                    <button type="button" role="menuitem" onClick={() => { setShowExportMenu(false); window.print(); }} className="bi-export-item flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-semibold">
                      <span>Imprimir reporte A4</span>
                      <span className="text-[10px] bi-muted">Ctrl+P</span>
                    </button>
                    <button type="button" role="menuitem" onClick={() => { setShowExportMenu(false); changeSheet("informe"); }} className="bi-export-item flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-bold">
                      <span>Informe completo (PDF / Word / Excel)</span>
                      <span className="text-[10px] bi-accent-text">DOC</span>
                    </button>
                    <div className="bi-divider my-1 border-t" />
                    <button type="button" role="menuitem" onClick={handleSaveTemplate} className="bi-export-item flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-semibold">
                      <span>Guardar diseño en Mis plantillas</span>
                      <span className="text-[10px] bi-accent-text">★</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setPresentationMode(true)}
                className="bi-toolbar-btn hidden rounded-xl border px-2.5 py-2 text-xs font-semibold transition md:inline-flex"
                title="Ocultar paneles de edición para proyectar el informe"
              >
                Presentar
              </button>

              <button
                type="button"
                onClick={() => {
                  if (window.innerWidth < 1024) setMobileSheetOpen((open) => !open);
                  else setInspectorOpen((open) => !open);
                }}
                className={`bi-toolbar-btn rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${inspectorOpen ? "is-active" : ""}`}
                title="Mostrar u ocultar el panel lateral derecho de Power BI"
              >
                Panel BI
              </button>

              {/* Único CTA primario sólido (Principio #2) */}
              <button
                type="button"
                onClick={() => handleAddDimensionWidget("monitoreo_name", "bar_horizontal")}
                className="bi-generate-action inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition"
              >
                <span>+ Nuevo visual</span>
              </button>
            </div>
          </div>
        </header>
      )}

      {/* 2. Franja de Segmentadores interactivos en vivo (Slicers estilo Power BI) */}
      {!presentationMode && (
        <div className="bi-slicer-strip flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2 print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            {isStudioSheet && generated?.mode === "studio" && (
              <>
                <div className="bi-chart-switcher inline-flex rounded-xl border p-0.5" role="group" aria-label="Segmentador de estado">
                  <button
                    type="button"
                    aria-pressed={slicers.status === ""}
                    onClick={() => setSlicers((s) => ({ ...s, status: "" }))}
                    className={`bi-chart-switch-btn rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${slicers.status === "" ? "is-active" : ""}`}
                  >
                    Todas ({slicerOptions.statusCounts.total})
                  </button>
                  <button
                    type="button"
                    aria-pressed={slicers.status === "final"}
                    onClick={() => setSlicers((s) => ({ ...s, status: "final" }))}
                    className={`bi-chart-switch-btn rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${slicers.status === "final" ? "is-active" : ""}`}
                  >
                    Finalizadas ({slicerOptions.statusCounts.final})
                  </button>
                  <button
                    type="button"
                    aria-pressed={slicers.status === "draft"}
                    onClick={() => setSlicers((s) => ({ ...s, status: "draft" }))}
                    className={`bi-chart-switch-btn rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${slicers.status === "draft" ? "is-active" : ""}`}
                  >
                    En proceso ({slicerOptions.statusCounts.draft})
                  </button>
                </div>

                <select
                  aria-label="Segmentador de nivel educativo"
                  value={slicers.nivel}
                  onChange={(e) => setSlicers((s) => ({ ...s, nivel: e.target.value }))}
                  className="bi-slicer-select h-8 rounded-xl border px-2.5 text-xs font-semibold"
                >
                  <option value="">Nivel: Todos</option>
                  {slicerOptions.niveles.map((item) => (
                    <option key={item.value} value={item.value}>Nivel: {item.value} ({item.count})</option>
                  ))}
                </select>

                <select
                  aria-label="Segmentador de distrito"
                  value={slicers.distrito}
                  onChange={(e) => setSlicers((s) => ({ ...s, distrito: e.target.value }))}
                  className="bi-slicer-select h-8 rounded-xl border px-2.5 text-xs font-semibold"
                >
                  <option value="">Distrito: Todos</option>
                  {slicerOptions.distritos.map((item) => (
                    <option key={item.value} value={item.value}>{item.value} ({item.count})</option>
                  ))}
                </select>

                <select
                  aria-label="Segmentador de mes"
                  value={slicers.month}
                  onChange={(e) => setSlicers((s) => ({ ...s, month: e.target.value }))}
                  className="bi-slicer-select h-8 rounded-xl border px-2.5 text-xs font-semibold"
                >
                  <option value="">Mes: Todos</option>
                  {slicerOptions.months.map((item) => (
                    <option key={item.value} value={item.value}>{item.value} ({item.count})</option>
                  ))}
                </select>
              </>
            )}

            <button
              type="button"
              onClick={() => openInspectorOn("filters")}
              className={`bi-chip-btn inline-flex h-8 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${activeDbFilterCount > 0 ? "bi-has-active" : ""}`}
            >
              <DashboardIcon name="filter" className="h-3.5 w-3.5" />
              <span>Filtros BD</span>
              {activeDbFilterCount > 0 && (
                <span className="bi-count-badge rounded-full px-1.5 text-[10px] font-bold tabular-nums">{activeDbFilterCount}</span>
              )}
            </button>
          </div>

          {currentCount !== null && (
            <div className="text-xs font-semibold bi-muted tabular-nums">
              Mostrando <strong className="bi-accent-text">{currentCount.toLocaleString("es-PE")}</strong> fichas
            </div>
          )}
        </div>
      )}

      {/* 3. Chips removibles de filtros activos (Videos 7 y 11) */}
      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 print:hidden" aria-label="Filtros activos">
          {activeChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={chip.onRemove}
              className="bi-active-chip inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition"
              title="Quitar este filtro"
            >
              <span>{chip.label}</span>
              <span aria-hidden="true" className="text-sm leading-none">×</span>
            </button>
          ))}
          <button
            type="button"
            onClick={clearAllFilters}
            className="px-2 py-1 text-xs font-semibold underline underline-offset-4 bi-muted hover:opacity-100"
          >
            Limpiar todo
          </button>
        </div>
      )}

      {/* 4. Stepper de estado visible ("El silencio = error" — Video 2) */}
      {(loadingStep || exportingStep) && (
        <div role="status" className="bi-progress-stepper flex items-center gap-3 rounded-xl border px-4 py-2.5 text-xs font-semibold print:hidden">
          <span className="bi-spinner h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-t-transparent" />
          <span>{exportingStep ?? loadingStep}</span>
        </div>
      )}

      {statusToast && (
        <div role="status" className="bi-status-toast rounded-xl border px-4 py-2 text-xs font-semibold print:hidden">
          ✓ {statusToast}
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-red-400/35 bg-red-500/10 px-4 py-3 text-xs font-semibold text-red-600 dark:text-red-200">
          {error}
        </div>
      )}

      {/* 5. Espacio de trabajo principal: Lienzo con cuadrícula de puntos + Panel DERECHO acoplable */}
      <div className={`grid min-w-0 gap-4 ${inspectorOpen && !presentationMode ? "lg:grid-cols-[minmax(0,1fr)_312px]" : "grid-cols-1"}`}>
        <main
          className={`bi-dot-canvas min-w-0 rounded-2xl border p-3.5 transition-opacity sm:p-5 ${loading && generated ? "opacity-60" : ""}`}
          aria-live="polite"
          aria-busy={loading}
        >
          {loading && !generated && (
            <div className="grid min-h-[26rem] place-items-center">
              <div className="text-center text-sm bi-muted">
                <span className="bi-spinner mx-auto mb-3 block h-8 w-8 animate-spin rounded-full border-2 border-t-transparent" />
                {loadingStep ?? "Construyendo modelo analítico institucional..."}
              </div>
            </div>
          )}

          {activeSheet === "studio" && generated?.mode === "studio" && (
            <BiStudioView
              rows={effectiveStudioRows}
              questions={studioQuestions}
              theme={activeTheme}
              visibleKpis={visibleKpis}
              showNarrative={showNarrative}
              widgets={widgets}
              selectedWidgetId={selectedWidget?.id ?? null}
              presentationMode={presentationMode}
              crossFilter={crossFilter}
              onSelectWidget={(id) => {
                setSelectedWidgetId(id);
                setInspectorTab("visuals");
                if (!inspectorOpen) setInspectorOpen(true);
              }}
              onToggleCrossFilter={handleToggleCrossFilter}
              onRemoveWidget={handleRemoveWidget}
              onOpenKpiConfig={() => openInspectorOn("visuals")}
              onOpenPivotSheet={() => changeSheet("pivot")}
            />
          )}

          {activeSheet === "informe" && generated?.mode === "studio" && (
            <SpecialistReportView
              rows={effectiveStudioRows}
              questions={studioQuestions}
              metaRows={metaRows}
              options={options}
              filters={filters}
              appliedFilters={appliedFilters}
              loading={loading}
              scopeSummary={activeFiltersSummary}
              userId={userId}
              userName={userDisplayName}
              userRoleLabel={userRoleDisplay}
              canSeeAll={canSeeAll}
              onQuickFilterChange={(patch) => {
                const nextFilters = { ...filters, ...patch };
                setFilters(nextFilters);
                void executeQuery("informe", nextFilters, 0);
              }}
              onNotify={notify}
            />
          )}

          {activeSheet === "pivot" && generated?.mode === "studio" && (
            <BiPivotSheetView
              rows={effectiveStudioRows}
              pivotConfig={pivotConfig}
              onChangePivotConfig={setPivotConfig}
              crossFilter={crossFilter}
              onToggleCrossFilter={handleToggleCrossFilter}
              presentationMode={presentationMode}
            />
          )}

          {activeSheet === "results" && generated?.mode === "results" && (
            <QuestionResultsReportView report={generated.data} />
          )}

          {activeSheet === "executive" && generated?.mode === "executive" && (
            <ExecutiveReportView report={generated.data} />
          )}

          {activeSheet === "monitor" && generated?.mode === "monitor" && (
            <MonitorDetailReportView
              report={generated.data}
              page={page}
              pageSize={PAGE_SIZE}
              onPageChange={(next) => void executeQuery("monitor", appliedFilters, next, true)}
            />
          )}
        </main>

        {/* Panel derecho acoplable en escritorio (>= lg) */}
        {inspectorOpen && !presentationMode && (
          <div className="hidden print:hidden lg:sticky lg:top-3 lg:block lg:h-[calc(100dvh-260px)] lg:min-h-[420px] lg:self-start">
            <BiInspectorPanel
              activeTab={inspectorTab}
              onChangeTab={setInspectorTab}
              activeSheet={activeSheet}
              selectedWidget={selectedWidget}
              widgetsCount={widgets.length}
              selectedIndex={selectedIndex}
              visibleKpis={visibleKpis}
              showNarrative={showNarrative}
              onToggleNarrative={() => setShowNarrative((v) => !v)}
              onToggleKpi={handleToggleKpi}
              onUpdateWidget={handleUpdateWidget}
              onDuplicateWidget={handleDuplicateWidget}
              onMoveWidget={handleMoveWidget}
              onRemoveWidget={handleRemoveWidget}
              onAddDimensionWidget={handleAddDimensionWidget}
              onAddQuestionWidget={handleAddQuestionWidget}
              pivotConfig={pivotConfig}
              onChangePivotConfig={setPivotConfig}
              questions={studioQuestions}
              loadingQuestions={loading && !studioQuestions.length}
              filters={filters}
              options={options}
              activeDbFilterCount={activeDbFilterCount}
              hasPendingFilters={hasPendingFilterChanges}
              resultCount={currentCount}
              loading={loading}
              onChangeFilters={(patch) => setFilters((c) => ({ ...c, ...patch }))}
              onApplyFilters={() => void executeQuery(activeSheet, filters, 0)}
              onResetFilters={clearAllFilters}
            />
          </div>
        )}
      </div>

      {/* Bottom Sheet móvil (< lg) para Panel BI (Videos 9 y 11) */}
      {mobileSheetOpen && !presentationMode && (
        <div className="fixed inset-0 z-50 flex items-end bg-slate-950/60 backdrop-blur-sm lg:hidden print:hidden">
          <div className="h-[82dvh] w-full overflow-hidden rounded-t-3xl">
            <BiInspectorPanel
              activeTab={inspectorTab}
              onChangeTab={setInspectorTab}
              activeSheet={activeSheet}
              selectedWidget={selectedWidget}
              widgetsCount={widgets.length}
              selectedIndex={selectedIndex}
              visibleKpis={visibleKpis}
              showNarrative={showNarrative}
              onToggleNarrative={() => setShowNarrative((v) => !v)}
              onToggleKpi={handleToggleKpi}
              onUpdateWidget={handleUpdateWidget}
              onDuplicateWidget={handleDuplicateWidget}
              onMoveWidget={handleMoveWidget}
              onRemoveWidget={handleRemoveWidget}
              onAddDimensionWidget={(dim, ct) => { handleAddDimensionWidget(dim, ct); setMobileSheetOpen(false); }}
              onAddQuestionWidget={(q) => { handleAddQuestionWidget(q); setMobileSheetOpen(false); }}
              pivotConfig={pivotConfig}
              onChangePivotConfig={setPivotConfig}
              questions={studioQuestions}
              loadingQuestions={loading && !studioQuestions.length}
              filters={filters}
              options={options}
              activeDbFilterCount={activeDbFilterCount}
              hasPendingFilters={hasPendingFilterChanges}
              resultCount={currentCount}
              loading={loading}
              onChangeFilters={(patch) => setFilters((c) => ({ ...c, ...patch }))}
              onApplyFilters={() => {
                setMobileSheetOpen(false);
                void executeQuery(activeSheet, filters, 0);
              }}
              onResetFilters={() => {
                setMobileSheetOpen(false);
                clearAllFilters();
              }}
              onCloseMobile={() => setMobileSheetOpen(false)}
            />
          </div>
        </div>
      )}

      {/* 6. Barra inferior de Hojas estilo Power BI Desktop / Excel (Principios #1, #9, #11) */}
      {!presentationMode && (
        <footer className="bi-sheet-bar sticky bottom-2 z-20 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-2.5 py-2 shadow-lg print:hidden">
          <nav aria-label="Hojas del estudio BI" className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {SHEETS.map((sheet) => {
              const active = activeSheet === sheet.id;
              return (
                <button
                  key={sheet.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => changeSheet(sheet.id)}
                  className={`bi-sheet-tab inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-bold transition ${active ? "is-active" : ""}`}
                >
                  <DashboardIcon name={sheet.icon} className="h-3.5 w-3.5" />
                  <span>{sheet.label}</span>
                </button>
              );
            })}
          </nav>
          <div className="hidden items-center gap-2 pr-1 text-[11px] font-semibold bi-muted md:flex tabular-nums">
            <span>{widgets.length} visuales</span>
            <span>·</span>
            <span>{activeTheme.name}</span>
          </div>
        </footer>
      )}

      {/* Modal de Biblioteca de Plantillas (Video 1: 1 Recomendada + 3 beneficios clave con check) */}
      {showTemplatesModal && (
        <div role="dialog" aria-modal="true" aria-label="Biblioteca de plantillas BI" className="fixed inset-0 z-50 grid place-items-center bg-slate-950/75 p-4 backdrop-blur-sm print:hidden">
          <div className="bi-widget-card max-h-[88dvh] w-full max-w-4xl overflow-y-auto rounded-2xl border p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="bi-eyebrow text-[11px] font-extrabold uppercase tracking-[0.14em]">Biblioteca de plantillas BI</span>
                <h2 className="mt-1 text-lg font-extrabold tracking-tight">Elige un punto de partida institucional</h2>
                <p className="mt-0.5 text-xs bi-muted">Puedes personalizar cualquier gráfico, indicador o filtro en cualquier momento.</p>
              </div>
              <button type="button" onClick={() => setShowTemplatesModal(false)} className="bi-chip-btn rounded-lg border px-3 py-1.5 text-xs font-semibold">
                Cerrar
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {BI_DEFAULT_PRESETS.map((preset) => (
                <article
                  key={preset.id}
                  className={`bi-template-card flex flex-col justify-between rounded-2xl border p-4 transition ${preset.recommended ? "is-recommended" : ""} ${activePresetId === preset.id ? "is-active" : ""}`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      {preset.recommended ? (
                        <span className="bi-studio-badge rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.1em]">
                          Recomendada
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold uppercase tracking-[0.1em] bi-muted">Institucional</span>
                      )}
                      <span className="text-[11px] bi-muted">{preset.widgets.length} visuales</span>
                    </div>
                    <h3 className="mt-2 text-sm font-extrabold">{preset.name}</h3>
                    <p className="mt-1 text-xs leading-5 bi-muted">{preset.description}</p>
                    {preset.highlights && (
                      <ul className="mt-3 space-y-1.5 text-xs">
                        {preset.highlights.map((item) => (
                          <li key={item} className="flex items-start gap-2">
                            <span className="bi-accent-text font-extrabold">✓</span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => applyTemplate(preset)}
                    className={`mt-4 w-full rounded-xl py-2 text-xs font-bold transition ${preset.recommended ? "bi-generate-action" : "bi-chip-btn border"}`}
                  >
                    Usar «{preset.name}»
                  </button>
                </article>
              ))}
            </div>

            {savedTemplates.length > 0 && (
              <div className="mt-5">
                <h3 className="text-xs font-extrabold uppercase tracking-[0.11em] bi-muted">
                  Mis diseños guardados ({savedTemplates.length})
                </h3>
                <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
                  {savedTemplates.map((tpl) => (
                    <div key={tpl.id} className={`bi-template-card flex items-center justify-between gap-3 rounded-xl border p-3 ${activePresetId === tpl.id ? "is-active" : ""}`}>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold">{tpl.name}</div>
                        <div className="mt-0.5 truncate text-[11px] bi-muted">{tpl.description}</div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button type="button" onClick={() => applyTemplate(tpl)} className="bi-chip-btn rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold">
                          Abrir
                        </button>
                        <button type="button" onClick={() => setPendingDeleteTemplate(tpl)} className="bi-chip-btn bi-chip-danger rounded-lg border px-2 py-1.5 text-[11px] font-semibold">
                          Eliminar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDeleteTemplate)}
        title="Eliminar plantilla guardada"
        description={`¿Deseas eliminar el diseño personalizado "${pendingDeleteTemplate?.name ?? ""}"? Esta acción no afecta los datos institucionales.`}
        confirmText="Eliminar plantilla"
        cancelText="Cancelar"
        variant="danger"
        onConfirm={confirmDeleteTemplate}
        onClose={() => setPendingDeleteTemplate(null)}
      />
    </div>
  );
}
