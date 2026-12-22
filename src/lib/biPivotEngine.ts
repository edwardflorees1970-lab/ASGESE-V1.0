import type { AnalyticsColumn, AnalyticsRow } from "./analyticsExport";
import type { AnalyticsReportFilters, MonitorDetailRow } from "./analyticsReportsApi";
import { EMPTY_REPORT_FILTERS } from "./analyticsReportsApi";

export type BiDimensionKey =
  | "monitor_name"
  | "rei"
  | "distrito"
  | "nivel"
  | "monitoreo_name"
  | "template_name"
  | "institucion_name"
  | "month"
  | "status";

export type BiMetricKey =
  | "total"
  | "finalizada"
  | "en_proceso"
  | "completion_rate"
  | "institutions"
  | "monitors";

export type BiChartType =
  | "bar_horizontal"
  | "bar_vertical"
  | "bar_stacked"
  | "donut"
  | "line"
  | "area";

export type BiSortBy = "desc" | "asc" | "label";
export type BiTopN = "all" | "5" | "10" | "15" | "20";

export type BiThemeId = "ugel_blue" | "emerald_mgmt" | "slate_exec" | "amber_alert";

export type BiThemePalette = {
  id: BiThemeId;
  name: string;
  accent: string;
  accentDark: string;
  colors: readonly string[];
  primary: string;
  secondary: string;
  warning: string;
};

export const BI_THEMES: BiThemePalette[] = [
  {
    id: "ugel_blue",
    name: "Azul UGEL",
    accent: "#185fa5",
    accentDark: "#38bdf8",
    colors: ["#185fa5", "#0ea5e9", "#0b9662", "#d97706", "#6366f1", "#dc2626", "#475569"],
    primary: "#185fa5",
    secondary: "#0b9662",
    warning: "#d97706",
  },
  {
    id: "emerald_mgmt",
    name: "Esmeralda Gestión",
    accent: "#059669",
    accentDark: "#34d399",
    colors: ["#059669", "#0d9488", "#0284c7", "#d97706", "#7c3aed", "#e11d48", "#475569"],
    primary: "#059669",
    secondary: "#0d9488",
    warning: "#d97706",
  },
  {
    id: "slate_exec",
    name: "Ejecutivo Pizarra",
    accent: "#334155",
    accentDark: "#94a3b8",
    colors: ["#334155", "#0284c7", "#4f46e5", "#059669", "#d97706", "#be123c", "#64748b"],
    primary: "#0284c7",
    secondary: "#059669",
    warning: "#d97706",
  },
  {
    id: "amber_alert",
    name: "Terracota y Ámbar",
    accent: "#c2410c",
    accentDark: "#fb923c",
    colors: ["#c2410c", "#d97706", "#0f766e", "#1d4ed8", "#7c3aed", "#be123c", "#57534e"],
    primary: "#c2410c",
    secondary: "#0f766e",
    warning: "#d97706",
  },
];

export function getBiTheme(id: BiThemeId): BiThemePalette {
  return BI_THEMES.find((theme) => theme.id === id) ?? BI_THEMES[0];
}

export type BiKpiKey =
  | "total_runs"
  | "finalized_runs"
  | "draft_runs"
  | "completion_rate"
  | "monitor_count"
  | "institution_count"
  | "avg_per_monitor";

export type BiCrossFilter = {
  dimension: BiDimensionKey;
  value: string;
};

export type BiSlicerState = {
  status: "" | "final" | "draft";
  nivel: string;
  distrito: string;
  month: string;
};

export const EMPTY_BI_SLICERS: BiSlicerState = {
  status: "",
  nivel: "",
  distrito: "",
  month: "",
};

export type BiWidgetConfig = {
  id: string;
  title: string;
  kind?: "dimension" | "question";
  questionKey?: string;
  dimension: BiDimensionKey;
  metric: BiMetricKey;
  chartType: BiChartType;
  sortBy: BiSortBy;
  topN: BiTopN;
  span?: "half" | "full";
  showLabels?: boolean;
};

export type BiPivotConfig = {
  rowDimension: BiDimensionKey;
  colDimension: BiDimensionKey | "none";
  metric: BiMetricKey;
  heatmap: boolean;
};

export type BiReportTemplate = {
  id: string;
  name: string;
  description: string;
  recommended?: boolean;
  highlights?: [string, string, string];
  builtIn?: boolean;
  updatedAt: string;
  themeId?: BiThemeId;
  filters: AnalyticsReportFilters;
  visibleKpis: BiKpiKey[];
  widgets: BiWidgetConfig[];
  pivot: BiPivotConfig;
};

export type BiAggregatedItem = {
  label: string;
  value: number;
  total: number;
  finalizada: number;
  en_proceso: number;
  completionRate: number;
  institutions: number;
  monitors: number;
  percentage: number;
};

export type BiKpiSummary = {
  total_runs: number;
  finalized_runs: number;
  draft_runs: number;
  completion_rate: number;
  monitor_count: number;
  institution_count: number;
  avg_per_monitor: number;
  unlinked_count: number;
};

export type BiPivotTable = {
  rowDimension: BiDimensionKey;
  colDimension: BiDimensionKey | "none";
  metric: BiMetricKey;
  rowLabels: string[];
  colLabels: string[];
  cells: Record<string, Record<string, number>>;
  rowTotals: Record<string, number>;
  colTotals: Record<string, number>;
  grandTotal: number;
  maxCellValue: number;
};

export type BiSmartNarrative = {
  headline: string;
  bullets: string[];
};

export const BI_DIMENSIONS: Array<{ key: BiDimensionKey; label: string; shortLabel: string; group: "Territorial" | "Operativo" | "Temporal" }> = [
  { key: "monitor_name", label: "Especialista / Monitor", shortLabel: "Especialista", group: "Operativo" },
  { key: "rei", label: "Red Educativa (REI)", shortLabel: "REI", group: "Territorial" },
  { key: "distrito", label: "Distrito", shortLabel: "Distrito", group: "Territorial" },
  { key: "nivel", label: "Nivel educativo", shortLabel: "Nivel", group: "Territorial" },
  { key: "institucion_name", label: "Institución educativa", shortLabel: "Institución", group: "Territorial" },
  { key: "monitoreo_name", label: "Monitoreo", shortLabel: "Monitoreo", group: "Operativo" },
  { key: "template_name", label: "Instrumento / Ficha", shortLabel: "Ficha", group: "Operativo" },
  { key: "status", label: "Estado de ficha", shortLabel: "Estado", group: "Operativo" },
  { key: "month", label: "Mes de registro", shortLabel: "Mes", group: "Temporal" },
];

export const BI_METRICS: Array<{ key: BiMetricKey; label: string; shortLabel: string; isPercent?: boolean }> = [
  { key: "total", label: "Total de fichas", shortLabel: "Total fichas" },
  { key: "finalizada", label: "Fichas finalizadas", shortLabel: "Finalizadas" },
  { key: "en_proceso", label: "Fichas en proceso", shortLabel: "En proceso" },
  { key: "completion_rate", label: "Tasa de cierre (%)", shortLabel: "% Cierre", isPercent: true },
  { key: "institutions", label: "Instituciones únicas", shortLabel: "IIEE únicas" },
  { key: "monitors", label: "Especialistas activos", shortLabel: "Especialistas" },
];

export const BI_CHART_TYPES: Array<{ key: BiChartType; label: string; shortLabel: string }> = [
  { key: "bar_horizontal", label: "Barras horizontales", shortLabel: "Barras H" },
  { key: "bar_vertical", label: "Barras verticales", shortLabel: "Barras V" },
  { key: "bar_stacked", label: "Apiladas por estado", shortLabel: "Apiladas" },
  { key: "donut", label: "Circular / Dona", shortLabel: "Dona" },
  { key: "line", label: "Línea de tendencia", shortLabel: "Línea" },
  { key: "area", label: "Área acumulada", shortLabel: "Área" },
];

export const BI_KPI_DEFINITIONS: Array<{ key: BiKpiKey; label: string; description: string }> = [
  { key: "total_runs", label: "Total de fichas", description: "Registros reales excluyendo pruebas" },
  { key: "finalized_runs", label: "Finalizadas", description: "Fichas cerradas y consolidadas" },
  { key: "draft_runs", label: "En proceso", description: "Registros abiertos pendientes de cierre" },
  { key: "completion_rate", label: "Tasa de cierre", description: "Porcentaje de fichas finalizadas" },
  { key: "monitor_count", label: "Especialistas activos", description: "Monitores con registro en el corte" },
  { key: "institution_count", label: "IIEE monitoreadas", description: "Instituciones educativas únicas" },
  { key: "avg_per_monitor", label: "Promedio por monitor", description: "Fichas promedio por especialista activo" },
];

export const BI_DEFAULT_PRESETS: BiReportTemplate[] = [
  {
    id: "preset-executive-overview",
    name: "Panorama institucional integral",
    description: "Vista completa para dirección y jefatura: cobertura territorial, evolución mensual y matriz REI × Nivel.",
    recommended: true,
    highlights: [
      "6 indicadores clave + resumen inteligente",
      "4 gráficos interactivos con filtro cruzado",
      "Tabla dinámica REI × Nivel lista para PDF",
    ],
    builtIn: true,
    updatedAt: "2026-08-01T00:00:00.000Z",
    themeId: "ugel_blue",
    filters: { ...EMPTY_REPORT_FILTERS },
    visibleKpis: ["total_runs", "finalized_runs", "draft_runs", "completion_rate", "monitor_count", "institution_count"],
    widgets: [
      { id: "w-distrito", title: "Cobertura por distrito (estado)", dimension: "distrito", metric: "total", chartType: "bar_stacked", sortBy: "desc", topN: "10", span: "half", showLabels: true },
      { id: "w-mes", title: "Tendencia mensual de registros", dimension: "month", metric: "total", chartType: "area", sortBy: "label", topN: "all", span: "half", showLabels: true },
      { id: "w-rei", title: "Avance por Red Educativa (REI)", dimension: "rei", metric: "total", chartType: "bar_horizontal", sortBy: "desc", topN: "15", span: "half", showLabels: true },
      { id: "w-nivel", title: "Distribución por nivel educativo", dimension: "nivel", metric: "total", chartType: "donut", sortBy: "desc", topN: "all", span: "half", showLabels: true },
    ],
    pivot: { rowDimension: "rei", colDimension: "nivel", metric: "total", heatmap: true },
  },
  {
    id: "preset-territorial-coverage",
    name: "Cobertura territorial y cierre",
    description: "Evalúa la tasa de cierre efectiva e instituciones cubiertas por distrito y estado.",
    highlights: [
      "Tasa de cierre (%) por distrito",
      "Instituciones únicas monitoreadas",
      "Tabla dinámica Distrito × Estado",
    ],
    builtIn: true,
    updatedAt: "2026-08-01T00:00:00.000Z",
    themeId: "emerald_mgmt",
    filters: { ...EMPTY_REPORT_FILTERS },
    visibleKpis: ["total_runs", "completion_rate", "institution_count", "draft_runs"],
    widgets: [
      { id: "w-dist-rate", title: "Tasa de cierre por distrito (%)", dimension: "distrito", metric: "completion_rate", chartType: "bar_vertical", sortBy: "desc", topN: "10", span: "half", showLabels: true },
      { id: "w-dist-iiee", title: "Instituciones únicas por distrito", dimension: "distrito", metric: "institutions", chartType: "donut", sortBy: "desc", topN: "10", span: "half", showLabels: true },
    ],
    pivot: { rowDimension: "distrito", colDimension: "status", metric: "total", heatmap: true },
  },
  {
    id: "preset-specialist-performance",
    name: "Desempeño por especialista",
    description: "Productividad, estado de cierre y carga operativa por especialista e instrumento.",
    highlights: [
      "Comparativo Finalizadas vs En proceso",
      "Carga por ficha / instrumento aplicado",
      "Matriz Especialista × Nivel educativo",
    ],
    builtIn: true,
    updatedAt: "2026-08-01T00:00:00.000Z",
    themeId: "slate_exec",
    filters: { ...EMPTY_REPORT_FILTERS },
    visibleKpis: ["total_runs", "finalized_runs", "draft_runs", "monitor_count", "avg_per_monitor"],
    widgets: [
      { id: "w-mon-stack", title: "Fichas por especialista (estado)", dimension: "monitor_name", metric: "total", chartType: "bar_stacked", sortBy: "desc", topN: "15", span: "half", showLabels: true },
      { id: "w-mon-ficha", title: "Aplicación por instrumento / ficha", dimension: "template_name", metric: "total", chartType: "bar_horizontal", sortBy: "desc", topN: "10", span: "half", showLabels: true },
    ],
    pivot: { rowDimension: "monitor_name", colDimension: "nivel", metric: "total", heatmap: true },
  },
  {
    id: "preset-monthly-monitoring",
    name: "Evolución de monitoreos y fichas",
    description: "Seguimiento temporal de campañas de monitoreo y comportamiento mensual de cierre.",
    highlights: [
      "Línea temporal de fichas finalizadas",
      "Volumen acumulado por monitoreo",
      "Matriz Monitoreo × Mes de registro",
    ],
    builtIn: true,
    updatedAt: "2026-08-01T00:00:00.000Z",
    themeId: "amber_alert",
    filters: { ...EMPTY_REPORT_FILTERS },
    visibleKpis: ["total_runs", "finalized_runs", "completion_rate", "institution_count"],
    widgets: [
      { id: "w-mes-line", title: "Evolución mensual de fichas finalizadas", dimension: "month", metric: "finalizada", chartType: "line", sortBy: "label", topN: "all", span: "full", showLabels: true },
      { id: "w-monitoreo-bar", title: "Volumen por monitoreo", dimension: "monitoreo_name", metric: "total", chartType: "bar_horizontal", sortBy: "desc", topN: "10", span: "half", showLabels: true },
      { id: "w-estado-donut", title: "Composición por estado", dimension: "status", metric: "total", chartType: "donut", sortBy: "desc", topN: "all", span: "half", showLabels: true },
    ],
    pivot: { rowDimension: "monitoreo_name", colDimension: "month", metric: "total", heatmap: true },
  },
];

export function dimensionLabel(key: BiDimensionKey | "none"): string {
  if (key === "none") return "Sin columnas";
  return BI_DIMENSIONS.find((item) => item.key === key)?.label ?? key;
}

export function dimensionShortLabel(key: BiDimensionKey | "none"): string {
  if (key === "none") return "Sin columnas";
  return BI_DIMENSIONS.find((item) => item.key === key)?.shortLabel ?? key;
}

export function metricLabel(key: BiMetricKey): string {
  return BI_METRICS.find((item) => item.key === key)?.label ?? key;
}

export function isPercentMetric(key: BiMetricKey): boolean {
  return key === "completion_rate";
}

export function formatBiMetricValue(value: number, metric: BiMetricKey): string {
  if (metric === "completion_rate") {
    return `${value.toLocaleString("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
  }
  return Math.round(value).toLocaleString("es-PE");
}

export function formatRelativeTime(date: Date, now: Date = new Date()): string {
  const diffSeconds = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 1000));
  if (diffSeconds < 45) return "Actualizado ahora";
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes === 1) return "Actualizado hace 1 min";
  if (diffMinutes < 60) return `Actualizado hace ${diffMinutes} min`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours === 1) return "Actualizado hace 1 h";
  if (diffHours < 24) return `Actualizado hace ${diffHours} h`;
  return `Actualizado el ${date.toLocaleDateString("es-PE")}`;
}

function cleanText(value: string | null | undefined, fallback: string): string {
  const trimmed = String(value ?? "").trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

function extractYearMonth(isoDate: string | null | undefined): string {
  if (!isoDate) return "Sin fecha";
  const match = /^(\d{4}-\d{2})/.exec(isoDate.trim());
  if (match) return match[1];
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return "Sin fecha";
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}`;
}

export function normalizeDimensionValue(row: MonitorDetailRow, dimension: BiDimensionKey): string {
  switch (dimension) {
    case "monitor_name":
      return cleanText(row.monitor_name, "Sin especialista");
    case "rei":
      return cleanText(row.rei, "Sin REI");
    case "distrito":
      return cleanText(row.distrito, "Sin distrito");
    case "nivel":
      return cleanText(row.nivel, "Sin nivel");
    case "monitoreo_name":
      return cleanText(row.monitoreo_name, "Sin monitoreo");
    case "template_name":
      return cleanText(row.template_name, "Sin ficha");
    case "institucion_name":
      return cleanText(row.institucion_name, "Sin institución");
    case "month":
      return extractYearMonth(row.registered_at);
    case "status":
      return row.status === "final" ? "Finalizada" : "En proceso";
  }
}

export function applySlicers(rows: MonitorDetailRow[], slicers: BiSlicerState): MonitorDetailRow[] {
  if (!slicers.status && !slicers.nivel && !slicers.distrito && !slicers.month) return rows;
  return rows.filter((row) => {
    if (slicers.status) {
      const isFinal = row.status === "final";
      if (slicers.status === "final" && !isFinal) return false;
      if (slicers.status === "draft" && isFinal) return false;
    }
    if (slicers.nivel && normalizeDimensionValue(row, "nivel") !== slicers.nivel) return false;
    if (slicers.distrito && normalizeDimensionValue(row, "distrito") !== slicers.distrito) return false;
    if (slicers.month && normalizeDimensionValue(row, "month") !== slicers.month) return false;
    return true;
  });
}

export function extractSlicerOptions(rows: MonitorDetailRow[]): {
  niveles: Array<{ value: string; count: number }>;
  distritos: Array<{ value: string; count: number }>;
  months: Array<{ value: string; count: number }>;
  statusCounts: { total: number; final: number; draft: number };
} {
  const nivelMap = new Map<string, number>();
  const distritoMap = new Map<string, number>();
  const monthMap = new Map<string, number>();
  let finalCount = 0;
  let draftCount = 0;

  for (const row of rows) {
    if (row.status === "final") finalCount += 1;
    else draftCount += 1;

    const nivel = normalizeDimensionValue(row, "nivel");
    nivelMap.set(nivel, (nivelMap.get(nivel) ?? 0) + 1);

    const distrito = normalizeDimensionValue(row, "distrito");
    distritoMap.set(distrito, (distritoMap.get(distrito) ?? 0) + 1);

    const month = normalizeDimensionValue(row, "month");
    monthMap.set(month, (monthMap.get(month) ?? 0) + 1);
  }

  const byCountDesc = (a: { value: string; count: number }, b: { value: string; count: number }) =>
    b.count - a.count || a.value.localeCompare(b.value, "es", { numeric: true });

  return {
    niveles: Array.from(nivelMap, ([value, count]) => ({ value, count })).sort(byCountDesc),
    distritos: Array.from(distritoMap, ([value, count]) => ({ value, count })).sort(byCountDesc),
    months: Array.from(monthMap, ([value, count]) => ({ value, count })).sort((a, b) => a.value.localeCompare(b.value)),
    statusCounts: { total: rows.length, final: finalCount, draft: draftCount },
  };
}

export function applyCrossFilter(rows: MonitorDetailRow[], crossFilter: BiCrossFilter | null): MonitorDetailRow[] {
  if (!crossFilter) return rows;
  return rows.filter((row) => normalizeDimensionValue(row, crossFilter.dimension) === crossFilter.value);
}

function institutionIdentity(row: MonitorDetailRow): string | null {
  const code = (row.codigo_modular ?? "").trim();
  if (code) return `cm:${code}`;
  const name = (row.institucion_name ?? "").trim();
  if (name && name.toLowerCase() !== "sin institución" && name.toLowerCase() !== "sin institucion") {
    return `ie:${name.toLowerCase()}`;
  }
  return null;
}

export function computeBiKpis(rows: MonitorDetailRow[]): BiKpiSummary {
  let finalized = 0;
  let draft = 0;
  let unlinked = 0;
  const monitors = new Set<string>();
  const institutions = new Set<string>();

  for (const row of rows) {
    if (row.status === "final") finalized += 1;
    else draft += 1;

    const monitor = (row.monitor_name ?? "").trim();
    if (monitor) monitors.add(monitor.toLowerCase());

    const instKey = institutionIdentity(row);
    if (instKey) institutions.add(instKey);
    else unlinked += 1;
  }

  const total = rows.length;
  const completionRate = total > 0 ? Number(((finalized * 100) / total).toFixed(1)) : 0;
  const avgPerMonitor = monitors.size > 0 ? Number((total / monitors.size).toFixed(1)) : 0;

  return {
    total_runs: total,
    finalized_runs: finalized,
    draft_runs: draft,
    completion_rate: completionRate,
    monitor_count: monitors.size,
    institution_count: institutions.size,
    avg_per_monitor: avgPerMonitor,
    unlinked_count: unlinked,
  };
}

type BucketStats = {
  total: number;
  finalizada: number;
  en_proceso: number;
  institutions: Set<string>;
  monitors: Set<string>;
};

function createBucket(): BucketStats {
  return { total: 0, finalizada: 0, en_proceso: 0, institutions: new Set(), monitors: new Set() };
}

function addRowToBucket(bucket: BucketStats, row: MonitorDetailRow) {
  bucket.total += 1;
  if (row.status === "final") bucket.finalizada += 1;
  else bucket.en_proceso += 1;
  const inst = institutionIdentity(row);
  if (inst) bucket.institutions.add(inst);
  const mon = (row.monitor_name ?? "").trim();
  if (mon) bucket.monitors.add(mon.toLowerCase());
}

function evaluateBucketMetric(bucket: BucketStats, metric: BiMetricKey): number {
  switch (metric) {
    case "total":
      return bucket.total;
    case "finalizada":
      return bucket.finalizada;
    case "en_proceso":
      return bucket.en_proceso;
    case "completion_rate":
      return bucket.total > 0 ? Number(((bucket.finalizada * 100) / bucket.total).toFixed(1)) : 0;
    case "institutions":
      return bucket.institutions.size;
    case "monitors":
      return bucket.monitors.size;
  }
}

export function aggregateSeries(
  rows: MonitorDetailRow[],
  dimension: BiDimensionKey,
  metric: BiMetricKey,
  sortBy: BiSortBy = "desc",
  topN: BiTopN = "all",
): BiAggregatedItem[] {
  const buckets = new Map<string, BucketStats>();
  for (const row of rows) {
    const key = normalizeDimensionValue(row, dimension);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = createBucket();
      buckets.set(key, bucket);
    }
    addRowToBucket(bucket, row);
  }

  const rawItems = Array.from(buckets.entries()).map(([label, stats]) => {
    const completionRate = stats.total > 0 ? Number(((stats.finalizada * 100) / stats.total).toFixed(1)) : 0;
    const value = evaluateBucketMetric(stats, metric);
    return {
      label,
      value,
      total: stats.total,
      finalizada: stats.finalizada,
      en_proceso: stats.en_proceso,
      completionRate,
      institutions: stats.institutions.size,
      monitors: stats.monitors.size,
      percentage: 0,
    };
  });

  const sumForShare = rawItems.reduce((acc, item) => acc + item.value, 0);
  const items = rawItems.map((item) => ({
    ...item,
    percentage: isPercentMetric(metric)
      ? item.value
      : sumForShare > 0
        ? Number(((item.value * 100) / sumForShare).toFixed(1))
        : 0,
  }));

  items.sort((a, b) => {
    if (sortBy === "label") return a.label.localeCompare(b.label, "es", { numeric: true });
    if (sortBy === "asc") return a.value - b.value || a.label.localeCompare(b.label, "es", { numeric: true });
    return b.value - a.value || a.label.localeCompare(b.label, "es", { numeric: true });
  });

  if (topN !== "all") {
    const limit = Number(topN);
    if (Number.isFinite(limit) && limit > 0) return items.slice(0, limit);
  }
  return items;
}

export function generateSmartNarrative(rows: MonitorDetailRow[], crossFilter: BiCrossFilter | null): BiSmartNarrative {
  const kpis = computeBiKpis(rows);
  if (kpis.total_runs === 0) {
    return {
      headline: "Sin registros en el corte seleccionado.",
      bullets: ["Ajusta los segmentadores o limpia los filtros activos para explorar los registros institucionales."],
    };
  }

  const num = new Intl.NumberFormat("es-PE");
  const pct = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const scopePrefix = crossFilter
    ? `En el subconjunto ${dimensionShortLabel(crossFilter.dimension)} = "${crossFilter.value}"`
    : "En el corte institucional activo";

  const headline = `${scopePrefix} se consolidan ${num.format(kpis.total_runs)} fichas en ${num.format(kpis.institution_count)} IIEE (${pct.format(kpis.completion_rate)}% de cierre efectivo).`;

  const bullets: string[] = [];

  const byDistrict = aggregateSeries(rows, "distrito", "total", "desc", "5").filter((item) => item.label !== "Sin distrito");
  if (byDistrict.length > 0) {
    const top = byDistrict[0];
    bullets.push(`Mayor concentración territorial: ${top.label} reúne ${num.format(top.total)} fichas (${pct.format(top.percentage)}% del corte) con ${pct.format(top.completionRate)}% de cierre.`);
  }

  const byRei = aggregateSeries(rows, "rei", "total", "desc", "5").filter((item) => item.label !== "Sin REI");
  if (byRei.length > 0) {
    const topRei = byRei[0];
    bullets.push(`Red Educativa líder: REI ${topRei.label} registra ${num.format(topRei.total)} fichas (${num.format(topRei.institutions)} IIEE únicas cubiertas).`);
  }

  if (kpis.draft_runs > 0) {
    const pendingRate = pct.format((kpis.draft_runs * 100) / kpis.total_runs);
    bullets.push(`Seguimiento pendiente: ${num.format(kpis.draft_runs)} fichas (${pendingRate}%) permanecen en proceso y requieren consolidación de cierre.`);
  } else {
    bullets.push("Cierre óptimo: el 100% de las fichas del corte activo se encuentran finalizadas.");
  }

  const byMonth = aggregateSeries(rows, "month", "total", "label", "all").filter((item) => item.label !== "Sin fecha");
  if (byMonth.length >= 2) {
    const peak = [...byMonth].sort((a, b) => b.total - a.total)[0];
    const latest = byMonth[byMonth.length - 1];
    bullets.push(`Comportamiento mensual: el pico se registró en ${peak.label} (${num.format(peak.total)} fichas); el último mes con actividad es ${latest.label} (${num.format(latest.total)}).`);
  }

  return { headline, bullets: bullets.slice(0, 3) };
}

export function buildPivotTable(
  rows: MonitorDetailRow[],
  rowDimension: BiDimensionKey,
  colDimension: BiDimensionKey | "none",
  metric: BiMetricKey,
): BiPivotTable {
  const effectiveCol = colDimension === rowDimension ? "none" : colDimension;
  const rowBuckets = new Map<string, BucketStats>();
  const colBuckets = new Map<string, BucketStats>();
  const cellBuckets = new Map<string, Map<string, BucketStats>>();
  const grandBucket = createBucket();

  for (const row of rows) {
    const rKey = normalizeDimensionValue(row, rowDimension);
    addRowToBucket(grandBucket, row);

    let rBucket = rowBuckets.get(rKey);
    if (!rBucket) {
      rBucket = createBucket();
      rowBuckets.set(rKey, rBucket);
    }
    addRowToBucket(rBucket, row);

    if (effectiveCol !== "none") {
      const cKey = normalizeDimensionValue(row, effectiveCol);
      let cBucket = colBuckets.get(cKey);
      if (!cBucket) {
        cBucket = createBucket();
        colBuckets.set(cKey, cBucket);
      }
      addRowToBucket(cBucket, row);

      let rowMap = cellBuckets.get(rKey);
      if (!rowMap) {
        rowMap = new Map();
        cellBuckets.set(rKey, rowMap);
      }
      let cell = rowMap.get(cKey);
      if (!cell) {
        cell = createBucket();
        rowMap.set(cKey, cell);
      }
      addRowToBucket(cell, row);
    }
  }

  const rowTotals: Record<string, number> = {};
  for (const [rKey, bucket] of rowBuckets.entries()) {
    rowTotals[rKey] = evaluateBucketMetric(bucket, metric);
  }

  const rowLabels = Array.from(rowBuckets.keys()).sort((a, b) => {
    if (rowDimension === "month" || rowDimension === "rei") {
      return a.localeCompare(b, "es", { numeric: true });
    }
    return (rowTotals[b] ?? 0) - (rowTotals[a] ?? 0) || a.localeCompare(b, "es", { numeric: true });
  });

  const colTotals: Record<string, number> = {};
  const colLabels = effectiveCol === "none"
    ? []
    : Array.from(colBuckets.keys()).sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  for (const cKey of colLabels) {
    const bucket = colBuckets.get(cKey);
    colTotals[cKey] = bucket ? evaluateBucketMetric(bucket, metric) : 0;
  }

  const cells: Record<string, Record<string, number>> = {};
  let maxCellValue = 0;

  for (const rKey of rowLabels) {
    cells[rKey] = {};
    if (effectiveCol === "none") {
      const val = rowTotals[rKey] ?? 0;
      if (val > maxCellValue) maxCellValue = val;
    } else {
      const rowMap = cellBuckets.get(rKey);
      for (const cKey of colLabels) {
        const bucket = rowMap?.get(cKey);
        const val = bucket ? evaluateBucketMetric(bucket, metric) : 0;
        cells[rKey][cKey] = val;
        if (val > maxCellValue) maxCellValue = val;
      }
    }
  }

  return {
    rowDimension,
    colDimension: effectiveCol,
    metric,
    rowLabels,
    colLabels,
    cells,
    rowTotals,
    colTotals,
    grandTotal: evaluateBucketMetric(grandBucket, metric),
    maxCellValue,
  };
}

export function buildPivotExportTable(pivot: BiPivotTable, reportName: string): {
  sheet: string;
  columns: AnalyticsColumn[];
  rows: AnalyticsRow[];
} {
  const isPct = isPercentMetric(pivot.metric);
  const valueKind: AnalyticsColumn["kind"] = isPct ? "percentage" : "integer";
  const normalizeExportNum = (val: number) => (isPct ? val / 100 : val);

  if (pivot.colDimension === "none") {
    const columns: AnalyticsColumn[] = [
      { key: "dimension", header: dimensionLabel(pivot.rowDimension), width: 38 },
      { key: "valor", header: metricLabel(pivot.metric), kind: valueKind, width: 20 },
    ];
    const rows: AnalyticsRow[] = pivot.rowLabels.map((label) => ({
      dimension: label,
      valor: normalizeExportNum(pivot.rowTotals[label] ?? 0),
    }));
    rows.push({
      dimension: "TOTAL GENERAL",
      valor: normalizeExportNum(pivot.grandTotal),
    });
    return { sheet: reportName.slice(0, 31) || "Tabla dinamica", columns, rows };
  }

  const columns: AnalyticsColumn[] = [
    { key: "dimension", header: dimensionLabel(pivot.rowDimension), width: 36 },
    ...pivot.colLabels.map((col, idx) => ({
      key: `col_${idx}`,
      header: col,
      kind: valueKind,
      width: 16,
    })),
    { key: "total", header: isPct ? "Promedio / Cierre" : "Total", kind: valueKind, width: 18 },
  ];

  const rows: AnalyticsRow[] = pivot.rowLabels.map((rLabel) => {
    const entry: AnalyticsRow = {
      dimension: rLabel,
      total: normalizeExportNum(pivot.rowTotals[rLabel] ?? 0),
    };
    pivot.colLabels.forEach((cLabel, idx) => {
      entry[`col_${idx}`] = normalizeExportNum(pivot.cells[rLabel]?.[cLabel] ?? 0);
    });
    return entry;
  });

  const totalRow: AnalyticsRow = {
    dimension: "TOTAL GENERAL",
    total: normalizeExportNum(pivot.grandTotal),
  };
  pivot.colLabels.forEach((cLabel, idx) => {
    totalRow[`col_${idx}`] = normalizeExportNum(pivot.colTotals[cLabel] ?? 0);
  });
  rows.push(totalRow);

  return { sheet: reportName.slice(0, 31) || "Tabla dinamica", columns, rows };
}

const STORAGE_PREFIX = "asgese_bi_templates_v1";

function storageKey(userId: string | null | undefined) {
  return `${STORAGE_PREFIX}:${userId || "anon"}`;
}

export function loadSavedBiTemplates(userId?: string | null): BiReportTemplate[] {
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is BiReportTemplate =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as BiReportTemplate).id === "string" &&
        typeof (item as BiReportTemplate).name === "string" &&
        Array.isArray((item as BiReportTemplate).widgets) &&
        typeof (item as BiReportTemplate).pivot === "object",
    );
  } catch {
    return [];
  }
}

export function saveBiTemplate(template: BiReportTemplate, userId?: string | null): BiReportTemplate[] {
  const existing = loadSavedBiTemplates(userId).filter((item) => item.id !== template.id);
  const next = [{ ...template, builtIn: false, updatedAt: new Date().toISOString() }, ...existing].slice(0, 20);
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(next));
  } catch {
    // Ignorar cuota llena en navegador
  }
  return next;
}

export function deleteBiTemplate(templateId: string, userId?: string | null): BiReportTemplate[] {
  const next = loadSavedBiTemplates(userId).filter((item) => item.id !== templateId);
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(next));
  } catch {
    // Ignorar error de almacenamiento
  }
  return next;
}
