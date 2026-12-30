import { useMemo, useState } from "react";
import { DashboardIcon, DashboardSelect, SearchableFilter } from "../dashboard/DashboardWidgets";
import type {
  AnalyticsReportFilters,
  QuestionDistribution,
  ReportFilterOptions,
  ReportOption,
} from "../../lib/analyticsReportsApi";
import {
  BI_CHART_TYPES,
  BI_DIMENSIONS,
  BI_KPI_DEFINITIONS,
  BI_METRICS,
  dimensionShortLabel,
  metricLabel,
  type BiChartType,
  type BiDimensionKey,
  type BiKpiKey,
  type BiMetricKey,
  type BiPivotConfig,
  type BiSortBy,
  type BiTopN,
  type BiWidgetConfig,
} from "../../lib/biPivotEngine";

export type BiInspectorTab = "visuals" | "fields" | "filters";
export type BiSheetId = "studio" | "informe" | "pivot" | "results" | "executive" | "monitor";

const MONTH_OPTIONS: ReportOption[] = [
  { value: "", label: "Todos los meses" },
  ...["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"]
    .map((label, index) => ({ value: String(index + 1), label })),
];

const STATUS_OPTIONS: ReportOption[] = [
  { value: "", label: "Todos los estados" },
  { value: "draft", label: "En proceso" },
  { value: "final", label: "Finalizada" },
];

function optionsWithAll(options: ReportOption[], allLabel: string) {
  return [{ value: "", label: allLabel }, ...options];
}

function ChartTypeGlyph({ type }: { type: BiChartType }) {
  const common = {
    viewBox: "0 0 24 24",
    className: "h-5 w-5",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };
  switch (type) {
    case "bar_horizontal":
      return (
        <svg {...common}>
          <path d="M4 4v16" />
          <rect x="4" y="6" width="15" height="3.2" rx="1" fill="currentColor" opacity="0.85" stroke="none" />
          <rect x="4" y="10.8" width="10" height="3.2" rx="1" fill="currentColor" opacity="0.6" stroke="none" />
          <rect x="4" y="15.6" width="13" height="3.2" rx="1" fill="currentColor" opacity="0.4" stroke="none" />
        </svg>
      );
    case "bar_vertical":
      return (
        <svg {...common}>
          <path d="M3 20h18" />
          <rect x="5" y="10" width="3.5" height="10" rx="1" fill="currentColor" opacity="0.55" stroke="none" />
          <rect x="10.25" y="5" width="3.5" height="15" rx="1" fill="currentColor" opacity="0.9" stroke="none" />
          <rect x="15.5" y="13" width="3.5" height="7" rx="1" fill="currentColor" opacity="0.7" stroke="none" />
        </svg>
      );
    case "bar_stacked":
      return (
        <svg {...common}>
          <path d="M4 4v16" />
          <rect x="4" y="6" width="9" height="3.4" rx="0.8" fill="currentColor" opacity="0.9" stroke="none" />
          <rect x="13.5" y="6" width="6" height="3.4" rx="0.8" fill="#f59e0b" stroke="none" />
          <rect x="4" y="11" width="11" height="3.4" rx="0.8" fill="currentColor" opacity="0.9" stroke="none" />
          <rect x="15.5" y="11" width="3" height="3.4" rx="0.8" fill="#f59e0b" stroke="none" />
          <rect x="4" y="16" width="7" height="3.4" rx="0.8" fill="currentColor" opacity="0.9" stroke="none" />
          <rect x="11.5" y="16" width="5" height="3.4" rx="0.8" fill="#f59e0b" stroke="none" />
        </svg>
      );
    case "donut":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8" strokeWidth="3.5" opacity="0.28" />
          <path d="M12 4a8 8 0 0 1 7.6 10.5" strokeWidth="3.5" />
          <path d="M19.6 14.5A8 8 0 0 1 7 18.2" strokeWidth="3.5" opacity="0.65" />
        </svg>
      );
    case "line":
      return (
        <svg {...common}>
          <path d="M3 19h18" opacity="0.35" />
          <path d="M4 15.5 9 10.5 14 13.5 20 6.5" strokeWidth="2.1" />
          <circle cx="4" cy="15.5" r="1.5" fill="currentColor" />
          <circle cx="9" cy="10.5" r="1.5" fill="currentColor" />
          <circle cx="14" cy="13.5" r="1.5" fill="currentColor" />
          <circle cx="20" cy="6.5" r="1.5" fill="currentColor" />
        </svg>
      );
    case "area":
      return (
        <svg {...common}>
          <path d="M4 18V14l5-4.5 5 3 6-6.5V18Z" fill="currentColor" opacity="0.22" stroke="none" />
          <path d="M4 14l5-4.5 5 3 6-6.5" strokeWidth="2.1" />
          <path d="M3 18.5h18" opacity="0.4" />
        </svg>
      );
  }
}

function AccordionGroup({
  title,
  summaryValue,
  defaultOpen = false,
  children,
}: {
  title: string;
  summaryValue: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details open={defaultOpen} className="bi-accordion rounded-xl border">
      <summary className="bi-accordion-summary flex cursor-pointer items-center justify-between gap-2 px-3 py-2.5">
        <div className="min-w-0">
          <div className="text-xs font-bold">{title}</div>
          <div className="mt-0.5 truncate text-[11px] bi-muted">{summaryValue}</div>
        </div>
        <svg viewBox="0 0 20 20" className="bi-accordion-chevron h-4 w-4 shrink-0 bi-muted transition-transform" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="m5 7.5 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <div className="bi-accordion-body space-y-2.5 border-t px-3 pb-3 pt-2.5">{children}</div>
    </details>
  );
}

export function BiInspectorPanel({
  activeTab,
  onChangeTab,
  activeSheet,
  selectedWidget,
  widgetsCount,
  selectedIndex,
  visibleKpis,
  showNarrative,
  onToggleNarrative,
  onToggleKpi,
  onUpdateWidget,
  onDuplicateWidget,
  onMoveWidget,
  onRemoveWidget,
  onAddDimensionWidget,
  onAddQuestionWidget,
  pivotConfig,
  onChangePivotConfig,
  questions,
  loadingQuestions,
  filters,
  options,
  activeDbFilterCount,
  hasPendingFilters,
  resultCount,
  loading,
  onChangeFilters,
  onApplyFilters,
  onResetFilters,
  onCloseMobile,
}: {
  activeTab: BiInspectorTab;
  onChangeTab: (tab: BiInspectorTab) => void;
  activeSheet: BiSheetId;
  selectedWidget: BiWidgetConfig | null;
  widgetsCount: number;
  selectedIndex: number;
  visibleKpis: BiKpiKey[];
  showNarrative: boolean;
  onToggleNarrative: () => void;
  onToggleKpi: (key: BiKpiKey) => void;
  onUpdateWidget: (id: string, patch: Partial<BiWidgetConfig>) => void;
  onDuplicateWidget: (id: string) => void;
  onMoveWidget: (id: string, delta: -1 | 1) => void;
  onRemoveWidget: (id: string) => void;
  onAddDimensionWidget: (dimension: BiDimensionKey, chartType?: BiChartType) => void;
  onAddQuestionWidget: (question: QuestionDistribution) => void;
  pivotConfig: BiPivotConfig;
  onChangePivotConfig: (next: BiPivotConfig) => void;
  questions: QuestionDistribution[];
  loadingQuestions: boolean;
  filters: AnalyticsReportFilters;
  options: ReportFilterOptions;
  activeDbFilterCount: number;
  hasPendingFilters: boolean;
  resultCount: number | null;
  loading: boolean;
  onChangeFilters: (patch: Partial<AnalyticsReportFilters>) => void;
  onApplyFilters: () => void;
  onResetFilters: () => void;
  onCloseMobile?: () => void;
}) {
  const [fieldSearch, setFieldSearch] = useState("");

  const searchableValue = (value: string) => value || "ALL";
  const searchableChange = (key: keyof AnalyticsReportFilters) => (value: string) =>
    onChangeFilters({ [key]: value === "ALL" ? "" : value });

  const dateInvalid = Boolean(filters.date_from && filters.date_to && filters.date_from > filters.date_to);
  const dateValidPair = Boolean(filters.date_from && filters.date_to && filters.date_from <= filters.date_to);

  const resolveOption = (list: ReportOption[], val: string) => list.find((item) => item.value === val)?.label ?? val;

  const periodPreview = [
    filters.year ? `Año ${filters.year}` : "",
    filters.month ? resolveOption(MONTH_OPTIONS, filters.month) : "",
  ].filter(Boolean).join(" · ") || "Todos los periodos";

  const instrumentPreview = [
    filters.monitoreo_id ? resolveOption(options.monitorings, filters.monitoreo_id) : "",
    filters.template_id ? resolveOption(options.templates, filters.template_id) : "",
  ].filter(Boolean).join(" · ") || "Todos los monitoreos y fichas";

  const territoryPreview = [
    filters.distrito || "",
    filters.rei ? `REI ${filters.rei}` : "",
    filters.nivel || "",
    filters.monitor_id ? resolveOption(options.monitors, filters.monitor_id) : "",
    filters.institucion_id ? resolveOption(options.institutions, filters.institucion_id) : "",
  ].filter(Boolean).join(" · ") || "Toda la jurisdicción UGEL 06";

  const statusPreview = [
    filters.status ? resolveOption(STATUS_OPTIONS, filters.status) : "",
    filters.date_from || filters.date_to ? `${filters.date_from || "…"} → ${filters.date_to || "…"}` : "",
  ].filter(Boolean).join(" · ") || "Todos los estados y fechas";

  const filteredQuestions = useMemo(() => {
    const q = fieldSearch.trim().toLocaleLowerCase("es");
    if (!q) return questions.slice(0, 24);
    return questions.filter(
      (item) =>
        item.question_text.toLocaleLowerCase("es").includes(q) ||
        item.axis.toLocaleLowerCase("es").includes(q) ||
        String(item.question_order).includes(q),
    ).slice(0, 24);
  }, [fieldSearch, questions]);

  const filteredDimensions = useMemo(() => {
    const q = fieldSearch.trim().toLocaleLowerCase("es");
    if (!q) return BI_DIMENSIONS;
    return BI_DIMENSIONS.filter(
      (dim) => dim.label.toLocaleLowerCase("es").includes(q) || dim.group.toLocaleLowerCase("es").includes(q),
    );
  }, [fieldSearch]);

  const filteredMetrics = useMemo(() => {
    const q = fieldSearch.trim().toLocaleLowerCase("es");
    if (!q) return BI_METRICS;
    return BI_METRICS.filter((m) => m.label.toLocaleLowerCase("es").includes(q));
  }, [fieldSearch]);

  const isQuestionWidget = selectedWidget?.kind === "question";

  return (
    <aside aria-label="Panel de estudio Power BI" className="bi-inspector-panel flex h-full flex-col overflow-hidden rounded-2xl border">
      {/* Cabecera de pestañas del inspector */}
      <div className="bi-inspector-header flex items-center justify-between gap-2 border-b px-3 pt-2.5">
        <div role="tablist" aria-label="Herramientas del estudio BI" className="grid flex-1 grid-cols-3 gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "visuals"}
            onClick={() => onChangeTab("visuals")}
            className={`bi-inspector-tab flex flex-col items-center gap-0.5 rounded-t-lg border-b-2 px-2 pb-2 pt-1 text-[11px] font-bold transition ${activeTab === "visuals" ? "is-active" : ""}`}
          >
            <DashboardIcon name="trend" className="h-3.5 w-3.5" />
            <span>Visuales</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "fields"}
            onClick={() => onChangeTab("fields")}
            className={`bi-inspector-tab flex flex-col items-center gap-0.5 rounded-t-lg border-b-2 px-2 pb-2 pt-1 text-[11px] font-bold transition ${activeTab === "fields" ? "is-active" : ""}`}
          >
            <DashboardIcon name="target" className="h-3.5 w-3.5" />
            <span>Campos</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "filters"}
            onClick={() => onChangeTab("filters")}
            className={`bi-inspector-tab relative flex flex-col items-center gap-0.5 rounded-t-lg border-b-2 px-2 pb-2 pt-1 text-[11px] font-bold transition ${activeTab === "filters" ? "is-active" : ""}`}
          >
            <DashboardIcon name="filter" className="h-3.5 w-3.5" />
            <span>
              Filtros
              {activeDbFilterCount > 0 && (
                <span className="bi-count-badge ml-1 inline-flex rounded-full px-1.5 text-[9px] tabular-nums">
                  {activeDbFilterCount}
                </span>
              )}
            </span>
          </button>
        </div>

        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Cerrar panel de estudio"
            className="bi-chip-btn mb-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border text-sm font-bold lg:hidden"
          >
            ×
          </button>
        )}
      </div>

      {/* Contenido con scroll interno */}
      <div className="bi-inspector-body flex-1 space-y-4 overflow-y-auto p-3.5">
        {activeTab === "visuals" && (
          <>
            {/* Galería visual de íconos de gráficos */}
            <section>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[11px] font-extrabold uppercase tracking-[0.11em] bi-accent-text">
                  Tipo de visualización
                </h3>
                {selectedWidget && (
                  <span className="truncate text-[10px] font-semibold bi-muted">
                    {isQuestionWidget ? "Pregunta" : "Dimensión"}
                  </span>
                )}
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {BI_CHART_TYPES.map((ct) => {
                  const disabledForQuestion = isQuestionWidget && (ct.key === "bar_stacked" || ct.key === "line" || ct.key === "area");
                  const isCurrent = selectedWidget?.chartType === ct.key;
                  return (
                    <button
                      key={ct.key}
                      type="button"
                      disabled={disabledForQuestion}
                      aria-pressed={isCurrent}
                      onClick={() => {
                        if (selectedWidget) {
                          onUpdateWidget(selectedWidget.id, { chartType: ct.key });
                        } else {
                          onAddDimensionWidget("distrito", ct.key);
                        }
                      }}
                      title={disabledForQuestion ? "Disponible para dimensiones institucionales" : ct.label}
                      className={`bi-glyph-btn flex flex-col items-center justify-center gap-1 rounded-xl border px-1.5 py-2.5 text-[10px] font-semibold transition disabled:opacity-35 ${isCurrent ? "is-active" : ""}`}
                    >
                      <ChartTypeGlyph type={ct.key} />
                      <span className="truncate">{ct.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Propiedades del objeto seleccionado */}
            {selectedWidget ? (
              <section className="bi-drawer-box space-y-3 rounded-xl border p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-[0.1em] bi-accent-text">
                    Propiedades del visual
                  </span>
                  <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-300">
                    Activo
                  </span>
                </div>

                <div>
                  <label htmlFor="bi-prop-title" className="block text-[11px] font-semibold bi-muted">
                    Título del gráfico
                  </label>
                  <input
                    id="bi-prop-title"
                    type="text"
                    value={selectedWidget.title}
                    onChange={(event) => onUpdateWidget(selectedWidget.id, { title: event.target.value })}
                    className="bi-field-input mt-1 h-9 w-full rounded-lg border px-2.5 text-xs font-medium"
                  />
                </div>

                <div>
                  <span className="block text-[11px] font-semibold bi-muted">Origen del gráfico</span>
                  <div className="bi-chart-switcher mt-1 grid grid-cols-2 rounded-lg border p-0.5">
                    <button
                      type="button"
                      aria-pressed={!isQuestionWidget}
                      onClick={() =>
                        onUpdateWidget(selectedWidget.id, {
                          kind: "dimension",
                          title: `${metricLabel(selectedWidget.metric)} por ${dimensionShortLabel(selectedWidget.dimension)}`,
                        })
                      }
                      className={`bi-chart-switch-btn rounded-md py-1 text-[11px] font-semibold ${!isQuestionWidget ? "is-active" : ""}`}
                    >
                      Dimensión
                    </button>
                    <button
                      type="button"
                      aria-pressed={Boolean(isQuestionWidget)}
                      onClick={() => {
                        const firstQ = questions[0];
                        const nextChartType: BiChartType =
                          selectedWidget.chartType === "bar_horizontal" ||
                          selectedWidget.chartType === "bar_vertical" ||
                          selectedWidget.chartType === "donut"
                            ? selectedWidget.chartType
                            : "bar_horizontal";
                        onUpdateWidget(selectedWidget.id, {
                          kind: "question",
                          questionKey: selectedWidget.questionKey || (firstQ ? `${firstQ.question_id}::${firstQ.axis}` : ""),
                          chartType: nextChartType,
                          title: firstQ ? `Ítem ${firstQ.question_order}: ${firstQ.question_text}` : "Resultados por pregunta",
                        });
                      }}
                      className={`bi-chart-switch-btn rounded-md py-1 text-[11px] font-semibold ${isQuestionWidget ? "is-active" : ""}`}
                    >
                      Pregunta
                    </button>
                  </div>
                </div>

                {isQuestionWidget ? (
                  <div>
                    <label htmlFor="bi-prop-question" className="block text-[11px] font-semibold bi-muted">
                      Pregunta / Variable de ficha
                    </label>
                    <select
                      id="bi-prop-question"
                      value={selectedWidget.questionKey ?? ""}
                      onChange={(event) => {
                        const key = event.target.value;
                        const found = questions.find((q) => `${q.question_id}::${q.axis}` === key);
                        onUpdateWidget(selectedWidget.id, {
                          questionKey: key,
                          title: found ? `Ítem ${found.question_order}: ${found.question_text}` : selectedWidget.title,
                        });
                      }}
                      className="bi-field-input mt-1 h-9 w-full rounded-lg border px-2 text-xs font-medium"
                    >
                      {!questions.length && <option value="">{loadingQuestions ? "Cargando preguntas..." : "Sin preguntas en el corte"}</option>}
                      {questions.map((q) => (
                        <option key={`${q.question_id}::${q.axis}`} value={`${q.question_id}::${q.axis}`}>
                          Ítem {q.question_order} ({q.axis}) — {q.question_text.slice(0, 68)}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <>
                    <div>
                      <label htmlFor="bi-prop-dim" className="block text-[11px] font-semibold bi-muted">
                        Eje / Dimensión
                      </label>
                      <select
                        id="bi-prop-dim"
                        value={selectedWidget.dimension}
                        onChange={(event) => {
                          const nextDim = event.target.value as BiDimensionKey;
                          onUpdateWidget(selectedWidget.id, {
                            dimension: nextDim,
                            title: `${metricLabel(selectedWidget.metric)} por ${dimensionShortLabel(nextDim)}`,
                          });
                        }}
                        className="bi-field-input mt-1 h-9 w-full rounded-lg border px-2 text-xs font-medium"
                      >
                        {BI_DIMENSIONS.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
                      </select>
                    </div>

                    <div>
                      <label htmlFor="bi-prop-metric" className="block text-[11px] font-semibold bi-muted">
                        Valor / Indicador
                      </label>
                      <select
                        id="bi-prop-metric"
                        value={selectedWidget.metric}
                        onChange={(event) => {
                          const nextMetric = event.target.value as BiMetricKey;
                          onUpdateWidget(selectedWidget.id, {
                            metric: nextMetric,
                            title: `${metricLabel(nextMetric)} por ${dimensionShortLabel(selectedWidget.dimension)}`,
                          });
                        }}
                        className="bi-field-input mt-1 h-9 w-full rounded-lg border px-2 text-xs font-medium"
                      >
                        {BI_METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label htmlFor="bi-prop-sort" className="block text-[11px] font-semibold bi-muted">
                          Orden
                        </label>
                        <select
                          id="bi-prop-sort"
                          value={selectedWidget.sortBy}
                          onChange={(e) => onUpdateWidget(selectedWidget.id, { sortBy: e.target.value as BiSortBy })}
                          className="bi-field-input mt-1 h-9 w-full rounded-lg border px-2 text-xs"
                        >
                          <option value="desc">Mayor → Menor</option>
                          <option value="asc">Menor → Mayor</option>
                          <option value="label">Alfabético</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="bi-prop-topn" className="block text-[11px] font-semibold bi-muted">
                          Mostrar
                        </label>
                        <select
                          id="bi-prop-topn"
                          value={selectedWidget.topN}
                          onChange={(e) => onUpdateWidget(selectedWidget.id, { topN: e.target.value as BiTopN })}
                          className="bi-field-input mt-1 h-9 w-full rounded-lg border px-2 text-xs"
                        >
                          <option value="all">Todos</option>
                          <option value="5">Top 5</option>
                          <option value="10">Top 10</option>
                          <option value="15">Top 15</option>
                          <option value="20">Top 20</option>
                        </select>
                      </div>
                    </div>
                  </>
                )}

                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <button
                    type="button"
                    aria-pressed={selectedWidget.span === "full"}
                    onClick={() => onUpdateWidget(selectedWidget.id, { span: selectedWidget.span === "full" ? "half" : "full" })}
                    className={`bi-toggle-pill h-8 rounded-lg border text-[11px] font-semibold ${selectedWidget.span === "full" ? "is-active" : ""}`}
                  >
                    {selectedWidget.span === "full" ? "Ancho completo" : "½ Columna"}
                  </button>
                  <button
                    type="button"
                    aria-pressed={selectedWidget.showLabels !== false}
                    onClick={() => onUpdateWidget(selectedWidget.id, { showLabels: selectedWidget.showLabels === false })}
                    className={`bi-toggle-pill h-8 rounded-lg border text-[11px] font-semibold ${selectedWidget.showLabels !== false ? "is-active" : ""}`}
                  >
                    Etiquetas: {selectedWidget.showLabels !== false ? "Sí" : "No"}
                  </button>
                </div>

                <div className="bi-divider grid grid-cols-4 gap-1.5 border-t pt-2.5">
                  <button
                    type="button"
                    disabled={selectedIndex <= 0}
                    onClick={() => onMoveWidget(selectedWidget.id, -1)}
                    className="bi-chip-btn h-8 rounded-lg border text-[11px] font-bold disabled:opacity-35"
                    title="Mover antes"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    disabled={selectedIndex >= widgetsCount - 1}
                    onClick={() => onMoveWidget(selectedWidget.id, 1)}
                    className="bi-chip-btn h-8 rounded-lg border text-[11px] font-bold disabled:opacity-35"
                    title="Mover después"
                  >
                    →
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateWidget(selectedWidget.id)}
                    className="bi-chip-btn h-8 rounded-lg border text-[10px] font-semibold"
                    title="Duplicar visualización"
                  >
                    Duplicar
                  </button>
                  <button
                    type="button"
                    disabled={widgetsCount <= 1}
                    onClick={() => onRemoveWidget(selectedWidget.id)}
                    className="bi-chip-btn bi-chip-danger h-8 rounded-lg border text-[10px] font-semibold disabled:opacity-35"
                    title="Quitar del lienzo"
                  >
                    Quitar
                  </button>
                </div>
              </section>
            ) : (
              <div className="bi-drawer-box rounded-xl border p-3 text-xs bi-muted">
                Haz clic sobre cualquier gráfico del lienzo para editar sus propiedades aquí.
              </div>
            )}

            {/* Tarjetas KPI y Resumen inteligente */}
            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[11px] font-extrabold uppercase tracking-[0.11em] bi-accent-text">
                  KPIs y Narrativa ({visibleKpis.length}/{BI_KPI_DEFINITIONS.length})
                </h3>
              </div>
              <button
                type="button"
                aria-pressed={showNarrative}
                onClick={onToggleNarrative}
                className={`bi-toggle-pill flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold ${showNarrative ? "is-active" : ""}`}
              >
                <span>Resumen inteligente (Smart Narrative)</span>
                <span>{showNarrative ? "Activo" : "Oculto"}</span>
              </button>
              <div className="flex flex-wrap gap-1.5">
                {BI_KPI_DEFINITIONS.map((def) => {
                  const active = visibleKpis.includes(def.key);
                  return (
                    <button
                      key={def.key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onToggleKpi(def.key)}
                      className={`bi-toggle-pill rounded-lg border px-2 py-1 text-[11px] font-medium transition ${active ? "is-active" : ""}`}
                    >
                      {active ? "✓ " : "+ "}{def.label}
                    </button>
                  );
                })}
              </div>
            </section>
          </>
        )}

        {activeTab === "fields" && (
          <div className="space-y-4">
            {/* Buscador de campos con lupa a la izquierda y botón X */}
            <div className="relative">
              <DashboardIcon name="search" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 bi-muted" />
              <input
                type="text"
                value={fieldSearch}
                onChange={(event) => setFieldSearch(event.target.value)}
                placeholder="Buscar indicador, dimensión o pregunta..."
                aria-label="Buscar campo o variable"
                className="bi-field-input h-9 w-full rounded-xl border pl-8 pr-8 text-xs"
              />
              {fieldSearch && (
                <button
                  type="button"
                  onClick={() => setFieldSearch("")}
                  aria-label="Limpiar búsqueda de campos"
                  className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-xs font-bold bi-muted hover:bg-black/10"
                >
                  ×
                </button>
              )}
            </div>

            {/* Indicadores / Métricas (Σ) */}
            <section>
              <h3 className="text-[11px] font-extrabold uppercase tracking-[0.11em] bi-accent-text">
                Indicadores (Σ)
              </h3>
              <p className="mt-0.5 text-[11px] bi-muted">
                {activeSheet === "pivot" ? "Clic para asignar valor de celda en Tabla dinámica." : "Clic para aplicar al gráfico seleccionado."}
              </p>
              <div className="mt-2 space-y-1">
                {filteredMetrics.map((m) => {
                  const isUsed = activeSheet === "pivot" ? pivotConfig.metric === m.key : selectedWidget?.metric === m.key;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => {
                        if (activeSheet === "pivot") {
                          onChangePivotConfig({ ...pivotConfig, metric: m.key });
                        } else if (selectedWidget) {
                          onUpdateWidget(selectedWidget.id, {
                            kind: "dimension",
                            metric: m.key,
                            title: `${m.label} por ${dimensionShortLabel(selectedWidget.dimension)}`,
                          });
                        }
                      }}
                      className={`bi-field-row flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition ${isUsed ? "is-active" : ""}`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="bi-field-badge is-metric grid h-5 w-5 shrink-0 place-items-center rounded text-[11px] font-extrabold">Σ</span>
                        <span className="truncate">{m.label}</span>
                      </span>
                      {isUsed && <span className="text-[10px] font-bold bi-accent-text">En uso</span>}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Dimensiones (⊞) */}
            <section>
              <h3 className="text-[11px] font-extrabold uppercase tracking-[0.11em] bi-accent-text">
                Dimensiones (⊞)
              </h3>
              <p className="mt-0.5 text-[11px] bi-muted">
                Clic asigna al eje activo; «+» crea un nuevo gráfico en el lienzo.
              </p>
              <div className="mt-2 space-y-1">
                {filteredDimensions.map((dim) => {
                  const isUsed = activeSheet === "pivot"
                    ? pivotConfig.rowDimension === dim.key || pivotConfig.colDimension === dim.key
                    : selectedWidget?.kind !== "question" && selectedWidget?.dimension === dim.key;
                  return (
                    <div
                      key={dim.key}
                      className={`bi-field-row flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5 text-xs ${isUsed ? "is-active" : ""}`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (activeSheet === "pivot") {
                            onChangePivotConfig({ ...pivotConfig, rowDimension: dim.key });
                          } else if (selectedWidget) {
                            onUpdateWidget(selectedWidget.id, {
                              kind: "dimension",
                              dimension: dim.key,
                              title: `${metricLabel(selectedWidget.metric)} por ${dim.shortLabel}`,
                            });
                          }
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left font-medium"
                      >
                        <span className="bi-field-badge is-dim grid h-5 w-5 shrink-0 place-items-center rounded text-[11px] font-extrabold">⊞</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{dim.label}</span>
                          <span className="block text-[10px] bi-muted">{dim.group}</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddDimensionWidget(dim.key)}
                        aria-label={`Insertar gráfico de ${dim.label}`}
                        title={`Insertar nuevo gráfico de ${dim.label}`}
                        className="bi-chip-btn grid h-7 w-7 shrink-0 place-items-center rounded-md border text-xs font-bold"
                      >
                        +
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Preguntas / Variables de fichas (?) */}
            <section>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[11px] font-extrabold uppercase tracking-[0.11em] bi-accent-text">
                  Preguntas y variables (?)
                </h3>
                <span className="text-[10px] font-semibold bi-muted tabular-nums">
                  {loadingQuestions ? "…" : questions.length}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] bi-muted">
                Inserta el análisis de cualquier pregunta de ficha directamente en el Constructor BI.
              </p>
              <div className="mt-2 space-y-1.5">
                {loadingQuestions && (
                  <div className="rounded-xl border border-dashed px-3 py-3 text-xs bi-muted">
                    Cargando catálogo de preguntas...
                  </div>
                )}
                {!loadingQuestions && !filteredQuestions.length && (
                  <div className="rounded-xl border border-dashed px-3 py-3 text-xs bi-muted">
                    No hay preguntas disponibles para los filtros actuales.
                  </div>
                )}
                {filteredQuestions.map((q) => (
                  <div
                    key={`${q.question_id}::${q.axis}`}
                    className="bi-field-row flex items-start justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <span className="bi-field-badge is-question mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded text-[11px] font-extrabold">?</span>
                      <div className="min-w-0">
                        <div className="line-clamp-2 font-medium leading-4" title={q.question_text}>
                          Ítem {q.question_order}: {q.question_text}
                        </div>
                        <div className="mt-0.5 text-[10px] bi-muted">
                          {q.axis} · {q.total.toLocaleString("es-PE")} resp.
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAddQuestionWidget(q)}
                      aria-label={`Agregar pregunta ${q.question_order} al lienzo`}
                      title="Insertar esta pregunta en el lienzo BI"
                      className="bi-chip-btn grid h-7 w-7 shrink-0 place-items-center rounded-md border text-xs font-bold"
                    >
                      +
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {activeTab === "filters" && (
          <div className="space-y-2.5">
            <p className="text-[11px] leading-4 bi-muted">
              Consulta segura sobre base de datos institucional en producción (las fichas TEST se excluyen en servidor).
            </p>

            <AccordionGroup title="Periodo de corte" summaryValue={periodPreview} defaultOpen>
              <DashboardSelect icon="calendar" label="Año" value={filters.year} options={optionsWithAll(options.years, "Todos los años")} onChange={(value) => onChangeFilters({ year: value })} />
              <DashboardSelect icon="calendar" label="Mes" value={filters.month} options={MONTH_OPTIONS} onChange={(value) => onChangeFilters({ month: value })} />
            </AccordionGroup>

            <AccordionGroup title="Monitoreo e instrumento" summaryValue={instrumentPreview} defaultOpen={Boolean(filters.monitoreo_id || filters.template_id)}>
              <SearchableFilter label="Monitoreo" value={searchableValue(filters.monitoreo_id)} options={options.monitorings} allLabel="Todos los monitoreos" placeholder="Buscar monitoreo..." onChange={searchableChange("monitoreo_id")} />
              <DashboardSelect icon="target" label="Ficha / Instrumento" value={filters.template_id} options={optionsWithAll(options.templates, "Todas las fichas")} onChange={(value) => onChangeFilters({ template_id: value, question_id: "", response: "" })} />
              {activeSheet === "results" && (
                <>
                  <SearchableFilter label="Pregunta específica" value={searchableValue(filters.question_id)} options={options.questions} allLabel="Todas las preguntas" placeholder="Buscar pregunta..." onChange={searchableChange("question_id")} />
                  <DashboardSelect icon="check" label="Respuesta" value={filters.response} options={optionsWithAll(options.responses, "Todas las respuestas")} onChange={(value) => onChangeFilters({ response: value })} />
                </>
              )}
            </AccordionGroup>

            <AccordionGroup title="Territorio y especialista" summaryValue={territoryPreview} defaultOpen={Boolean(filters.distrito || filters.rei || filters.nivel || filters.monitor_id)}>
              <DashboardSelect icon="target" label="Distrito" value={filters.distrito} options={optionsWithAll(options.districts, "Todos los distritos")} onChange={(value) => onChangeFilters({ distrito: value })} />
              <DashboardSelect icon="people" label="REI" value={filters.rei} options={optionsWithAll(options.reis, "Todas las REI")} onChange={(value) => onChangeFilters({ rei: value })} />
              <DashboardSelect icon="activity" label="Nivel educativo" value={filters.nivel} options={optionsWithAll(options.levels, "Todos los niveles")} onChange={(value) => onChangeFilters({ nivel: value })} />
              <SearchableFilter label="Especialista / Monitor" value={searchableValue(filters.monitor_id)} options={options.monitors} allLabel="Todos los especialistas" placeholder="Buscar especialista..." onChange={searchableChange("monitor_id")} />
              <SearchableFilter label="Institución educativa" value={searchableValue(filters.institucion_id)} options={options.institutions} allLabel="Todas las instituciones" placeholder="Buscar institución..." onChange={searchableChange("institucion_id")} />
            </AccordionGroup>

            <AccordionGroup title="Estado y fechas exactas" summaryValue={statusPreview} defaultOpen={Boolean(filters.status || filters.date_from || filters.date_to)}>
              <DashboardSelect icon="check" label="Estado de ficha" value={filters.status} options={STATUS_OPTIONS} onChange={(value) => onChangeFilters({ status: value })} />
              {/* Ley de proximidad (Video 5): Desde y Hasta siempre juntos en 1 fila de 2 columnas */}
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[11px] font-semibold bi-muted">
                  Desde
                  <input
                    type="date"
                    value={filters.date_from}
                    onChange={(event) => onChangeFilters({ date_from: event.target.value })}
                    aria-invalid={dateInvalid}
                    className={`bi-field-input mt-1 h-9 w-full rounded-lg border px-2 text-xs ${dateInvalid ? "is-invalid" : dateValidPair ? "is-valid" : ""}`}
                  />
                </label>
                <label className="text-[11px] font-semibold bi-muted">
                  Hasta
                  <input
                    type="date"
                    value={filters.date_to}
                    onChange={(event) => onChangeFilters({ date_to: event.target.value })}
                    aria-invalid={dateInvalid}
                    className={`bi-field-input mt-1 h-9 w-full rounded-lg border px-2 text-xs ${dateInvalid ? "is-invalid" : dateValidPair ? "is-valid" : ""}`}
                  />
                </label>
              </div>
              {/* Validación en línea con solución (Video 10) */}
              {dateInvalid && (
                <p role="alert" className="text-[11px] font-semibold text-red-500 dark:text-red-300">
                  La fecha «Hasta» debe ser igual o posterior a {filters.date_from}.
                </p>
              )}
              {dateValidPair && (
                <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-300">
                  ✓ Rango de fechas válido
                </p>
              )}
            </AccordionGroup>
          </div>
        )}
      </div>

      {/* Pie fijo solo para la pestaña Filtros (Principio #2 y #11: Limpiar discreto + 1 CTA con conteo) */}
      {activeTab === "filters" && (
        <div className="bi-filter-footer flex items-center justify-between gap-2 border-t p-3">
          <button
            type="button"
            disabled={activeDbFilterCount === 0}
            onClick={onResetFilters}
            className="text-xs font-semibold underline underline-offset-4 bi-muted hover:opacity-100 disabled:no-underline disabled:opacity-35"
          >
            Limpiar
          </button>
          <button
            type="button"
            disabled={loading || dateInvalid}
            onClick={onApplyFilters}
            className="bi-generate-action flex flex-1 items-center justify-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50"
          >
            <DashboardIcon name={loading ? "clock" : "trend"} className="h-3.5 w-3.5" />
            {loading
              ? "Consultando BD..."
              : hasPendingFilters
                ? "Aplicar filtros de BD"
                : resultCount !== null
                  ? `Ver ${resultCount.toLocaleString("es-PE")} fichas`
                  : "Consultar reporte"}
          </button>
        </div>
      )}
    </aside>
  );
}
