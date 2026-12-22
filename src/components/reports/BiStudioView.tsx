import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DashboardIcon, EmptyChart } from "../dashboard/DashboardWidgets";
import { EXECUTIVE_CHART } from "../../lib/designSystem";
import type { MonitorDetailRow, QuestionDistribution } from "../../lib/analyticsReportsApi";
import {
  aggregateSeries,
  BI_DIMENSIONS,
  BI_KPI_DEFINITIONS,
  BI_METRICS,
  buildPivotTable,
  computeBiKpis,
  dimensionLabel,
  dimensionShortLabel,
  formatBiMetricValue,
  generateSmartNarrative,
  isPercentMetric,
  metricLabel,
  type BiAggregatedItem,
  type BiChartType,
  type BiCrossFilter,
  type BiDimensionKey,
  type BiKpiKey,
  type BiMetricKey,
  type BiPivotConfig,
  type BiThemePalette,
  type BiWidgetConfig,
} from "../../lib/biPivotEngine";
import { ReportVisualActions, ReportVisualModal } from "./ReportCharts";

const CHART_TICK_COLOR = "var(--report-chart-tick)";
const CHART_LABEL_COLOR = "var(--report-chart-label)";
const numberFmt = new Intl.NumberFormat("es-PE");
const pctFmt = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

type DisplayBiItem = BiAggregatedItem & {
  display: string;
  formattedValue: string;
  totalIfFinalizedOnly: string;
  totalIfHasDraft: string;
};

function truncateLabel(value: string, max = 28) {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function BiChartTooltip({
  active,
  payload,
  metric,
  chartType,
  isQuestion = false,
}: {
  active?: boolean;
  payload?: Array<{ payload?: DisplayBiItem }>;
  metric: BiMetricKey;
  chartType: BiChartType;
  isQuestion?: boolean;
}) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="dashboard-chart-tooltip min-w-48 rounded-xl border px-3 py-2.5 shadow-2xl">
      <div className="mb-1.5 text-xs font-semibold">{item.label}</div>
      {isQuestion ? (
        <>
          <div className="flex items-center justify-between gap-4 text-xs">
            <span className="bi-muted">Respuestas</span>
            <strong className="tabular-nums">{numberFmt.format(item.value)}</strong>
          </div>
          <div className="mt-1 flex items-center justify-between gap-4 text-xs">
            <span className="bi-muted">Porcentaje</span>
            <strong className="tabular-nums bi-accent-text">{pctFmt.format(item.percentage)}%</strong>
          </div>
        </>
      ) : chartType === "bar_stacked" ? (
        <>
          <div className="flex items-center justify-between gap-4 text-xs">
            <span className="bi-muted">Finalizadas</span>
            <strong className="tabular-nums bi-stat-success">{numberFmt.format(item.finalizada)}</strong>
          </div>
          <div className="mt-1 flex items-center justify-between gap-4 text-xs">
            <span className="bi-muted">En proceso</span>
            <strong className="tabular-nums bi-stat-warning">{numberFmt.format(item.en_proceso)}</strong>
          </div>
          <div className="bi-divider mt-1.5 flex items-center justify-between gap-4 border-t pt-1.5 text-xs">
            <span className="bi-muted">Total</span>
            <strong className="tabular-nums">{numberFmt.format(item.total)}</strong>
          </div>
          <div className="mt-1 flex items-center justify-between gap-4 text-[11px]">
            <span className="bi-muted">Tasa de cierre</span>
            <strong className="tabular-nums">{pctFmt.format(item.completionRate)}%</strong>
          </div>
          <div className="mt-1.5 text-[10px] bi-muted">Clic para aplicar filtro cruzado</div>
        </>
      ) : (
        <>
          <div className="flex items-center justify-between gap-4 text-xs">
            <span className="bi-muted">{metricLabel(metric)}</span>
            <strong className="tabular-nums">{formatBiMetricValue(item.value, metric)}</strong>
          </div>
          {!isPercentMetric(metric) && (
            <div className="mt-1 flex items-center justify-between gap-4 text-xs">
              <span className="bi-muted">Participación</span>
              <strong className="tabular-nums">{pctFmt.format(item.percentage)}%</strong>
            </div>
          )}
          <div className="bi-divider mt-1.5 flex items-center justify-between gap-4 border-t pt-1.5 text-[11px]">
            <span className="bi-muted">Finalizadas / En proceso</span>
            <span className="tabular-nums">
              {numberFmt.format(item.finalizada)} / {numberFmt.format(item.en_proceso)}
            </span>
          </div>
          <div className="mt-1.5 text-[10px] bi-muted">Clic para aplicar filtro cruzado</div>
        </>
      )}
    </div>
  );
}

function DynamicChartRenderer({
  data,
  widget,
  theme,
  expanded = false,
  activeValue,
  onSelectCategory,
}: {
  data: DisplayBiItem[];
  widget: BiWidgetConfig;
  theme: BiThemePalette;
  expanded?: boolean;
  activeValue: string | null;
  onSelectCategory?: (label: string) => void;
}) {
  if (!data.length) return <EmptyChart />;

  const isQuestion = widget.kind === "question";
  const showLabels = widget.showLabels !== false;
  const horizontal = widget.chartType === "bar_horizontal" || widget.chartType === "bar_stacked";
  const height =
    widget.chartType === "donut"
      ? expanded ? 430 : 285
      : widget.chartType === "line" || widget.chartType === "area"
        ? expanded ? 400 : 270
        : horizontal
          ? Math.min(expanded ? 860 : 520, Math.max(expanded ? 280 : 230, data.length * (expanded ? 42 : 33) + 68))
          : expanded ? 430 : 285;

  const handleItemClick = (entry: unknown) => {
    if (!onSelectCategory) return;
    const label = (entry as { label?: string; payload?: { label?: string } } | null)?.label
      ?? (entry as { payload?: { label?: string } } | null)?.payload?.label;
    if (label) onSelectCategory(label);
  };

  if (widget.chartType === "donut") {
    const renderPieLabel = ({
      cx = 0,
      cy = 0,
      midAngle = 0,
      innerRadius = 0,
      outerRadius = 0,
      payload,
    }: {
      cx?: number;
      cy?: number;
      midAngle?: number;
      innerRadius?: number;
      outerRadius?: number;
      payload?: DisplayBiItem;
    }) => {
      if (!showLabels || !payload || payload.percentage < 4.5) return null;
      const radius = innerRadius + (outerRadius - innerRadius) * 0.56;
      const radians = (-midAngle * Math.PI) / 180;
      const x = cx + radius * Math.cos(radians);
      const y = cy + radius * Math.sin(radians);
      return (
        <text x={x} y={y} fill="#ffffff" textAnchor="middle" dominantBaseline="central" fontSize={expanded ? 11 : 9.5} fontWeight={700}>
          <tspan x={x} dy="-0.35em">{payload.formattedValue}</tspan>
          <tspan x={x} dy="1.15em">{pctFmt.format(payload.percentage)}%</tspan>
        </text>
      );
    };

    return (
      <div style={{ height }} className="min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              isAnimationActive={false}
              data={data}
              dataKey="value"
              nameKey="label"
              cx="50%"
              cy="45%"
              innerRadius={expanded ? 74 : 44}
              outerRadius={expanded ? 148 : 90}
              paddingAngle={2}
              label={renderPieLabel}
              labelLine={false}
              onClick={handleItemClick}
              style={{ cursor: onSelectCategory ? "pointer" : "default" }}
            >
              {data.map((item, idx) => (
                <Cell
                  key={`${item.label}-${idx}`}
                  fill={theme.colors[idx % theme.colors.length]}
                  fillOpacity={activeValue && activeValue !== item.label ? 0.3 : 1}
                  stroke={activeValue === item.label ? "#ffffff" : "transparent"}
                  strokeWidth={activeValue === item.label ? 2 : 0}
                />
              ))}
            </Pie>
            <Tooltip content={<BiChartTooltip metric={widget.metric} chartType={widget.chartType} isQuestion={isQuestion} />} />
            <Legend
              formatter={(value) => <span style={{ color: "var(--app-text)" }}>{truncateLabel(String(value), expanded ? 32 : 22)}</span>}
              wrapperStyle={{ fontSize: expanded ? 12 : 11 }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (widget.chartType === "line") {
    return (
      <div style={{ height }} className="min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 24, right: 24, bottom: 46, left: 4 }}>
            <CartesianGrid stroke={EXECUTIVE_CHART.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="display" interval={0} angle={-28} textAnchor="end" height={56} tick={{ fill: CHART_TICK_COLOR, fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis domain={[0, (max: number) => Math.max(1, Math.ceil(max * 1.18))]} tick={{ fill: CHART_TICK_COLOR, fontSize: 10 }} axisLine={false} tickLine={false} />
            <Tooltip content={<BiChartTooltip metric={widget.metric} chartType={widget.chartType} isQuestion={isQuestion} />} />
            <Line
              isAnimationActive={false}
              type="monotone"
              dataKey="value"
              name={metricLabel(widget.metric)}
              stroke={theme.primary}
              strokeWidth={2.6}
              dot={{ r: 4.5, fill: theme.primary, strokeWidth: 2, stroke: "#ffffff", cursor: onSelectCategory ? "pointer" : "default" }}
              activeDot={{ r: 6.5, onClick: (_event, payload) => handleItemClick(payload) }}
            >
              {showLabels && <LabelList dataKey="formattedValue" position="top" offset={10} fill={CHART_LABEL_COLOR} fontSize={10} />}
            </Line>
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (widget.chartType === "area") {
    const gradientId = `biAreaGrad-${widget.id}-${theme.id}`;
    return (
      <div style={{ height }} className="min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 24, right: 24, bottom: 46, left: 4 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={theme.primary} stopOpacity={0.35} />
                <stop offset="95%" stopColor={theme.primary} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={EXECUTIVE_CHART.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="display" interval={0} angle={-28} textAnchor="end" height={56} tick={{ fill: CHART_TICK_COLOR, fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis domain={[0, (max: number) => Math.max(1, Math.ceil(max * 1.18))]} tick={{ fill: CHART_TICK_COLOR, fontSize: 10 }} axisLine={false} tickLine={false} />
            <Tooltip content={<BiChartTooltip metric={widget.metric} chartType={widget.chartType} isQuestion={isQuestion} />} />
            <Area
              isAnimationActive={false}
              type="monotone"
              dataKey="value"
              name={metricLabel(widget.metric)}
              stroke={theme.primary}
              strokeWidth={2.4}
              fill={`url(#${gradientId})`}
              dot={{ r: 4, fill: theme.primary, strokeWidth: 1.5, stroke: "#ffffff", cursor: onSelectCategory ? "pointer" : "default" }}
              activeDot={{ r: 6, onClick: (_event, payload) => handleItemClick(payload) }}
            >
              {showLabels && <LabelList dataKey="formattedValue" position="top" offset={10} fill={CHART_LABEL_COLOR} fontSize={10} />}
            </Area>
          </AreaChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (widget.chartType === "bar_stacked" && !isQuestion) {
    return (
      <div style={{ height }} className="min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 14, right: expanded ? 48 : 40, bottom: 8, left: 10 }}>
            <CartesianGrid stroke={EXECUTIVE_CHART.grid} strokeDasharray="3 3" horizontal={false} vertical />
            <XAxis type="number" domain={[0, (max: number) => Math.max(1, Math.ceil(max * 1.2))]} tick={{ fill: CHART_TICK_COLOR, fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="display" interval={0} width={expanded ? 195 : 138} tick={{ fill: CHART_LABEL_COLOR, fontSize: expanded ? 11.5 : 10 }} axisLine={false} tickLine={false} />
            <Tooltip content={<BiChartTooltip metric={widget.metric} chartType={widget.chartType} />} />
            <Legend
              formatter={(value) => <span style={{ color: "var(--app-text)" }}>{String(value)}</span>}
              wrapperStyle={{ fontSize: expanded ? 12 : 10.5 }}
            />
            <Bar isAnimationActive={false} stackId="status" dataKey="finalizada" name="Finalizada" fill={theme.secondary} maxBarSize={expanded ? 30 : 24} onClick={handleItemClick} style={{ cursor: onSelectCategory ? "pointer" : "default" }}>
              {data.map((item, idx) => (
                <Cell key={`fin-${item.label}-${idx}`} fill={theme.secondary} fillOpacity={activeValue && activeValue !== item.label ? 0.3 : 1} />
              ))}
              {showLabels && <LabelList dataKey="totalIfFinalizedOnly" position="right" fill={CHART_LABEL_COLOR} fontSize={expanded ? 11 : 10} fontWeight={600} />}
            </Bar>
            <Bar isAnimationActive={false} stackId="status" dataKey="en_proceso" name="En proceso" fill={theme.warning} radius={[0, 5, 5, 0]} maxBarSize={expanded ? 30 : 24} onClick={handleItemClick} style={{ cursor: onSelectCategory ? "pointer" : "default" }}>
              {data.map((item, idx) => (
                <Cell key={`enp-${item.label}-${idx}`} fill={theme.warning} fillOpacity={activeValue && activeValue !== item.label ? 0.3 : 1} />
              ))}
              {showLabels && <LabelList dataKey="totalIfHasDraft" position="right" fill={CHART_LABEL_COLOR} fontSize={expanded ? 11 : 10} fontWeight={600} />}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  return (
    <div style={{ height }} className="min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout={horizontal ? "vertical" : "horizontal"}
          margin={{ top: 24, right: horizontal ? (expanded ? 74 : 58) : 16, bottom: horizontal ? 8 : 64, left: horizontal ? 10 : 4 }}
        >
          <CartesianGrid stroke={EXECUTIVE_CHART.grid} strokeDasharray="3 3" horizontal={!horizontal} vertical={horizontal} />
          {horizontal ? (
            <>
              <XAxis type="number" domain={[0, (max: number) => Math.max(1, Math.ceil(max * 1.24))]} tick={{ fill: CHART_TICK_COLOR, fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="display" interval={0} width={expanded ? 195 : 138} tick={{ fill: CHART_LABEL_COLOR, fontSize: expanded ? 11.5 : 10 }} axisLine={false} tickLine={false} />
            </>
          ) : (
            <>
              <XAxis dataKey="display" interval={0} angle={-30} textAnchor="end" height={68} tick={{ fill: CHART_TICK_COLOR, fontSize: expanded ? 11 : 9.5 }} axisLine={false} tickLine={false} />
              <YAxis domain={[0, (max: number) => Math.max(1, Math.ceil(max * 1.22))]} tick={{ fill: CHART_TICK_COLOR, fontSize: 10 }} axisLine={false} tickLine={false} />
            </>
          )}
          <Tooltip content={<BiChartTooltip metric={widget.metric} chartType={widget.chartType} isQuestion={isQuestion} />} />
          <Bar
            isAnimationActive={false}
            dataKey="value"
            name={isQuestion ? "Respuestas" : metricLabel(widget.metric)}
            fill={theme.primary}
            radius={horizontal ? [0, 5, 5, 0] : [5, 5, 0, 0]}
            maxBarSize={expanded ? 32 : 25}
            onClick={handleItemClick}
            style={{ cursor: onSelectCategory ? "pointer" : "default" }}
          >
            {data.map((item, idx) => (
              <Cell
                key={`${item.label}-${idx}`}
                fill={activeValue === item.label ? theme.secondary : theme.colors[idx % theme.colors.length]}
                fillOpacity={activeValue && activeValue !== item.label ? 0.3 : 0.92}
              />
            ))}
            {showLabels && <LabelList dataKey="formattedValue" position={horizontal ? "right" : "top"} fill={CHART_LABEL_COLOR} fontSize={expanded ? 11 : 9.5} />}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function BiCanvasCard({
  widget,
  rows,
  questions,
  theme,
  selected,
  presentationMode,
  crossFilter,
  onSelectWidget,
  onToggleCrossFilter,
  onRemoveWidget,
  canRemove,
}: {
  widget: BiWidgetConfig;
  rows: MonitorDetailRow[];
  questions: QuestionDistribution[];
  theme: BiThemePalette;
  selected: boolean;
  presentationMode: boolean;
  crossFilter: BiCrossFilter | null;
  onSelectWidget: () => void;
  onToggleCrossFilter: (dimension: BiDimensionKey, value: string) => void;
  onRemoveWidget: (id: string) => void;
  canRemove: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [autoExport, setAutoExport] = useState(false);

  const isQuestion = widget.kind === "question";
  const matchedQuestion = useMemo(() => {
    if (!isQuestion) return undefined;
    return questions.find((q) => `${q.question_id}::${q.axis}` === widget.questionKey) ?? questions[0];
  }, [isQuestion, questions, widget.questionKey]);

  const series = useMemo<DisplayBiItem[]>(() => {
    if (isQuestion) {
      if (!matchedQuestion) return [];
      return matchedQuestion.distribution.map((item) => ({
        label: item.label,
        value: item.value,
        total: item.value,
        finalizada: item.value,
        en_proceso: 0,
        completionRate: 100,
        institutions: 0,
        monitors: 0,
        percentage: item.percentage,
        display: truncateLabel(item.label, 28),
        formattedValue: `${numberFmt.format(item.value)} (${pctFmt.format(item.percentage)}%)`,
        totalIfFinalizedOnly: "",
        totalIfHasDraft: "",
      }));
    }
    const raw = aggregateSeries(rows, widget.dimension, widget.metric, widget.sortBy, widget.topN);
    return raw.map((item) => ({
      ...item,
      display: truncateLabel(item.label, 28),
      formattedValue: formatBiMetricValue(item.value, widget.metric),
      totalIfFinalizedOnly: item.en_proceso === 0 && item.total > 0 ? numberFmt.format(item.total) : "",
      totalIfHasDraft: item.en_proceso > 0 ? numberFmt.format(item.total) : "",
    }));
  }, [isQuestion, matchedQuestion, rows, widget.dimension, widget.metric, widget.sortBy, widget.topN]);

  const activeValue = !isQuestion && crossFilter && crossFilter.dimension === widget.dimension ? crossFilter.value : null;

  const detailsGrid = (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {series.map((item, idx) => (
        <div key={`${item.label}-${idx}`} className="bi-detail-tile rounded-xl border p-3 text-xs">
          <div className="truncate bi-muted" title={item.label}>{item.label}</div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <strong className="text-base tabular-nums">{item.formattedValue}</strong>
            <span className="text-[11px] font-semibold bi-accent-text tabular-nums">{pctFmt.format(item.percentage)}%</span>
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <>
      <article
        className={`bi-widget-card bi-canvas-card group rounded-2xl border p-4 sm:p-5 ${widget.span === "full" ? "xl:col-span-2" : ""} ${selected && !presentationMode ? "is-selected" : ""}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium bi-muted">
            {isQuestion ? (
              <span className="bi-field-badge is-question rounded px-1.5 py-0.5 text-[10px] font-bold">Variable</span>
            ) : (
              <span>{dimensionShortLabel(widget.dimension)}</span>
            )}
            <span>·</span>
            <span>{isQuestion ? `${matchedQuestion?.total ?? 0} resp.` : metricLabel(widget.metric)}</span>
            {selected && !presentationMode && (
              <span className="bi-selected-pill rounded-md px-1.5 py-0.5 text-[10px] font-bold print:hidden">
                Editando
              </span>
            )}
          </div>

          <div className="bi-card-actions flex shrink-0 items-center gap-1 print:hidden">
            {!presentationMode && (
              <button
                type="button"
                onClick={onSelectWidget}
                className="bi-chip-btn rounded-lg border px-2 py-1 text-[10px] font-semibold"
                title="Configurar gráfico en el panel derecho"
              >
                Editar
              </button>
            )}
            <ReportVisualActions
              onView={() => setExpanded(true)}
              onImage={() => { setAutoExport(true); setExpanded(true); }}
            />
            {!presentationMode && canRemove && (
              <button
                type="button"
                onClick={() => onRemoveWidget(widget.id)}
                aria-label={`Quitar visualización ${widget.title}`}
                className="bi-chip-btn bi-chip-danger rounded-lg border px-2 py-1 text-[11px] font-bold"
                title="Quitar gráfico"
              >
                ×
              </button>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onSelectWidget}
          disabled={presentationMode}
          className="mt-1.5 block w-full text-left focus:outline-none disabled:cursor-default"
        >
          <h3 className="text-sm font-bold leading-snug tracking-tight sm:text-[15px]">
            {widget.title}
          </h3>
        </button>

        <div data-export-expand="true" className="mt-3 max-h-[29rem] min-w-0 overflow-y-auto overflow-x-hidden">
          <DynamicChartRenderer
            data={series}
            widget={widget}
            theme={theme}
            activeValue={activeValue}
            onSelectCategory={isQuestion ? undefined : (label) => onToggleCrossFilter(widget.dimension, label)}
          />
        </div>
      </article>

      {expanded && (
        <ReportVisualModal
          title={widget.title}
          wide={series.length > 8}
          autoExport={autoExport}
          onAutoExported={() => setAutoExport(false)}
          onClose={() => { setExpanded(false); setAutoExport(false); }}
          details={detailsGrid}
        >
          <DynamicChartRenderer
            data={series}
            widget={widget}
            theme={theme}
            expanded
            activeValue={activeValue}
            onSelectCategory={isQuestion ? undefined : (label) => onToggleCrossFilter(widget.dimension, label)}
          />
        </ReportVisualModal>
      )}
    </>
  );
}

export function BiStudioView({
  rows,
  questions,
  theme,
  visibleKpis,
  showNarrative,
  widgets,
  selectedWidgetId,
  presentationMode,
  crossFilter,
  onSelectWidget,
  onToggleCrossFilter,
  onRemoveWidget,
  onOpenKpiConfig,
  onOpenPivotSheet,
}: {
  rows: MonitorDetailRow[];
  questions: QuestionDistribution[];
  theme: BiThemePalette;
  visibleKpis: BiKpiKey[];
  showNarrative: boolean;
  widgets: BiWidgetConfig[];
  selectedWidgetId: string | null;
  presentationMode: boolean;
  crossFilter: BiCrossFilter | null;
  onSelectWidget: (id: string) => void;
  onToggleCrossFilter: (dimension: BiDimensionKey, value: string) => void;
  onRemoveWidget: (id: string) => void;
  onOpenKpiConfig: () => void;
  onOpenPivotSheet: () => void;
}) {
  const kpis = useMemo(() => computeBiKpis(rows), [rows]);
  const narrative = useMemo(() => generateSmartNarrative(rows, crossFilter), [rows, crossFilter]);

  const kpiCardsData: Record<BiKpiKey, { value: string; detail: string; tone: "default" | "emerald" | "amber" | "blue"; progress?: number }> = {
    total_runs: { value: numberFmt.format(kpis.total_runs), detail: "Fichas reales en el corte activo", tone: "blue" },
    finalized_runs: { value: numberFmt.format(kpis.finalized_runs), detail: `${pctFmt.format(kpis.completion_rate)}% del total`, tone: "emerald", progress: kpis.completion_rate },
    draft_runs: { value: numberFmt.format(kpis.draft_runs), detail: "Registros abiertos en proceso", tone: "amber" },
    completion_rate: { value: `${pctFmt.format(kpis.completion_rate)}%`, detail: "Cumplimiento de cierre efectivo", tone: "emerald", progress: kpis.completion_rate },
    monitor_count: { value: numberFmt.format(kpis.monitor_count), detail: "Especialistas con actividad", tone: "blue" },
    institution_count: {
      value: numberFmt.format(kpis.institution_count),
      detail: kpis.unlinked_count > 0 ? `${kpis.unlinked_count} registros sin código modular` : "Cobertura de IIEE vinculadas",
      tone: "default",
    },
    avg_per_monitor: { value: pctFmt.format(kpis.avg_per_monitor), detail: "Fichas promedio por especialista", tone: "default" },
  };

  return (
    <div className="space-y-4">
      {/* Smart Narrative — Resumen ejecutivo inteligente */}
      {showNarrative && (
        <section aria-label="Resumen ejecutivo inteligente" className="bi-narrative-card rounded-2xl border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="bi-narrative-badge rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.12em]">
                Resumen inteligente
              </span>
              <span className="text-[11px] bi-muted">Hallazgos calculados en vivo sobre el corte activo</span>
            </div>
            {!presentationMode && (
              <button
                type="button"
                onClick={onOpenPivotSheet}
                className="text-[11px] font-bold bi-accent-text hover:underline print:hidden"
              >
                Abrir Tabla dinámica →
              </button>
            )}
          </div>
          <p className="mt-2 text-sm font-bold leading-snug">{narrative.headline}</p>
          <ul className="mt-2 grid gap-1.5 sm:grid-cols-3">
            {narrative.bullets.map((bullet, idx) => (
              <li key={idx} className="bi-narrative-bullet rounded-xl border px-3 py-2 text-xs leading-5">
                {bullet}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Tira de KPIs */}
      <section aria-labelledby="bi-kpis-heading" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 id="bi-kpis-heading" className="text-[11px] font-extrabold uppercase tracking-[0.12em] bi-accent-text">
            Indicadores institucionales
          </h2>
          {!presentationMode && (
            <button
              type="button"
              onClick={onOpenKpiConfig}
              className="text-[11px] font-semibold bi-muted hover:underline print:hidden"
            >
              Configurar KPIs ({visibleKpis.length}/{BI_KPI_DEFINITIONS.length})
            </button>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 2xl:grid-cols-6">
          {visibleKpis.map((key) => {
            const def = BI_KPI_DEFINITIONS.find((item) => item.key === key);
            const info = kpiCardsData[key];
            if (!def) return null;
            return (
              <div key={key} className={`bi-kpi-card is-tone-${info.tone} rounded-2xl border p-4`}>
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] bi-muted">{def.label}</div>
                <div className="mt-1.5 text-2xl font-extrabold tracking-tight tabular-nums">{info.value}</div>
                <div className="mt-1 text-[11px] leading-4 bi-muted">{info.detail}</div>
                {typeof info.progress === "number" && (
                  <div className="bi-kpi-bar mt-2.5 h-1.5 w-full overflow-hidden rounded-full">
                    <div
                      className="bi-kpi-bar-fill h-full rounded-full transition-all"
                      style={{ width: `${Math.min(100, Math.max(0, info.progress))}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Lienzo de visualizaciones interactivas */}
      <section aria-label="Lienzo de visualizaciones interactivas" className="grid gap-4 xl:grid-cols-2">
        {widgets.map((widget) => (
          <BiCanvasCard
            key={widget.id}
            widget={widget}
            rows={rows}
            questions={questions}
            theme={theme}
            selected={selectedWidgetId === widget.id}
            presentationMode={presentationMode}
            crossFilter={crossFilter}
            onSelectWidget={() => onSelectWidget(widget.id)}
            onToggleCrossFilter={onToggleCrossFilter}
            onRemoveWidget={onRemoveWidget}
            canRemove={widgets.length > 1}
          />
        ))}
      </section>
    </div>
  );
}

export function BiPivotSheetView({
  rows,
  pivotConfig,
  onChangePivotConfig,
  crossFilter,
  onToggleCrossFilter,
  presentationMode,
}: {
  rows: MonitorDetailRow[];
  pivotConfig: BiPivotConfig;
  onChangePivotConfig: (next: BiPivotConfig) => void;
  crossFilter: BiCrossFilter | null;
  onToggleCrossFilter: (dimension: BiDimensionKey, value: string) => void;
  presentationMode: boolean;
}) {
  const [pivotSearch, setPivotSearch] = useState("");
  const [pivotExpanded, setPivotExpanded] = useState(false);
  const [pivotAutoExport, setPivotAutoExport] = useState(false);

  const pivot = useMemo(
    () => buildPivotTable(rows, pivotConfig.rowDimension, pivotConfig.colDimension, pivotConfig.metric),
    [rows, pivotConfig.rowDimension, pivotConfig.colDimension, pivotConfig.metric],
  );

  const filteredPivotRows = useMemo(() => {
    const q = pivotSearch.trim().toLocaleLowerCase("es");
    if (!q) return pivot.rowLabels;
    return pivot.rowLabels.filter((label) => label.toLocaleLowerCase("es").includes(q));
  }, [pivot.rowLabels, pivotSearch]);

  const renderPivotTableBody = (large: boolean) => (
    <div className={`bi-table-wrap overflow-auto rounded-xl border ${large ? "max-h-none" : "max-h-[34rem]"}`}>
      <table className="bi-pivot-table w-full min-w-[560px] border-collapse text-left text-xs">
        <thead>
          <tr>
            <th className="bi-pivot-th is-sticky-col px-3 py-2.5">{dimensionLabel(pivot.rowDimension)}</th>
            {pivot.colDimension === "none" ? (
              <th className="bi-pivot-th px-3 py-2.5 text-right">{metricLabel(pivot.metric)}</th>
            ) : (
              <>
                {pivot.colLabels.map((col) => (
                  <th key={col} className="bi-pivot-th whitespace-nowrap px-3 py-2.5 text-right">{col}</th>
                ))}
                <th className="bi-pivot-th is-total-col whitespace-nowrap px-3 py-2.5 text-right">
                  {isPercentMetric(pivot.metric) ? "Cierre" : "Total"}
                </th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {filteredPivotRows.map((rowLabel) => {
            const isSelected = crossFilter?.dimension === pivot.rowDimension && crossFilter.value === rowLabel;
            const totalVal = pivot.rowTotals[rowLabel] ?? 0;
            return (
              <tr key={rowLabel} className={`bi-pivot-tr ${isSelected ? "is-selected" : ""}`}>
                <td className="bi-pivot-td is-sticky-col px-3 py-2 font-medium">
                  <button
                    type="button"
                    onClick={() => onToggleCrossFilter(pivot.rowDimension, rowLabel)}
                    className="bi-pivot-row-btn max-w-[18rem] truncate text-left hover:underline"
                    title={`${rowLabel} — clic para aplicar filtro cruzado`}
                  >
                    {rowLabel}
                  </button>
                </td>
                {pivot.colDimension === "none" ? (
                  <td
                    className="bi-pivot-td px-3 py-2 text-right font-semibold tabular-nums"
                    style={
                      pivotConfig.heatmap && pivot.maxCellValue > 0 && totalVal > 0
                        ? { backgroundColor: `color-mix(in srgb, var(--bi-accent) ${Math.round(8 + (totalVal / pivot.maxCellValue) * 28)}%, transparent)` }
                        : undefined
                    }
                  >
                    {formatBiMetricValue(totalVal, pivot.metric)}
                  </td>
                ) : (
                  <>
                    {pivot.colLabels.map((colLabel) => {
                      const val = pivot.cells[rowLabel]?.[colLabel] ?? 0;
                      const heatRatio = pivot.maxCellValue > 0 ? val / pivot.maxCellValue : 0;
                      return (
                        <td
                          key={colLabel}
                          className="bi-pivot-td px-3 py-2 text-right tabular-nums"
                          style={
                            pivotConfig.heatmap && val > 0
                              ? { backgroundColor: `color-mix(in srgb, var(--bi-accent) ${Math.round(8 + heatRatio * 30)}%, transparent)` }
                              : undefined
                          }
                        >
                          {val === 0 ? <span className="bi-zero">0</span> : formatBiMetricValue(val, pivot.metric)}
                        </td>
                      );
                    })}
                    <td className="bi-pivot-td is-total-col px-3 py-2 text-right font-bold tabular-nums">
                      {formatBiMetricValue(totalVal, pivot.metric)}
                    </td>
                  </>
                )}
              </tr>
            );
          })}
          {!filteredPivotRows.length && (
            <tr>
              <td colSpan={Math.max(2, pivot.colLabels.length + 2)} className="px-4 py-8 text-center text-xs bi-muted">
                No hay coincidencias con el término de búsqueda.
              </td>
            </tr>
          )}
        </tbody>
        {filteredPivotRows.length > 0 && (
          <tfoot>
            <tr className="bi-pivot-total-row">
              <td className="bi-pivot-td is-sticky-col px-3 py-2.5 font-bold">TOTAL GENERAL</td>
              {pivot.colDimension === "none" ? (
                <td className="bi-pivot-td px-3 py-2.5 text-right font-extrabold tabular-nums">
                  {formatBiMetricValue(pivot.grandTotal, pivot.metric)}
                </td>
              ) : (
                <>
                  {pivot.colLabels.map((colLabel) => (
                    <td key={colLabel} className="bi-pivot-td px-3 py-2.5 text-right font-bold tabular-nums">
                      {formatBiMetricValue(pivot.colTotals[colLabel] ?? 0, pivot.metric)}
                    </td>
                  ))}
                  <td className="bi-pivot-td is-total-col px-3 py-2.5 text-right font-extrabold tabular-nums">
                    {formatBiMetricValue(pivot.grandTotal, pivot.metric)}
                  </td>
                </>
              )}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );

  return (
    <>
      <section aria-labelledby="bi-pivot-heading" className="bi-widget-card rounded-2xl border p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-[0.12em] bi-accent-text">Matriz multidimensional</div>
            <h2 id="bi-pivot-heading" className="mt-0.5 text-base font-bold tracking-tight">
              Tabla dinámica configurable
            </h2>
            <p className="mt-0.5 text-xs bi-muted">
              Cruce de <strong>{dimensionShortLabel(pivot.rowDimension)}</strong>
              {pivot.colDimension !== "none" ? <> × <strong>{dimensionShortLabel(pivot.colDimension)}</strong></> : null}
              {" "}según <strong>{metricLabel(pivot.metric)}</strong> ({pivot.rowLabels.length} filas).
            </p>
          </div>
          <ReportVisualActions
            onView={() => setPivotExpanded(true)}
            onImage={() => { setPivotAutoExport(true); setPivotExpanded(true); }}
          />
        </div>

        {!presentationMode && (
          <>
            <div className="bi-pivot-wells mt-4 grid gap-2.5 rounded-xl border p-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_auto] print:hidden">
              <label className="text-[11px] font-semibold bi-muted">
                Dimensión en Filas
                <select
                  value={pivotConfig.rowDimension}
                  onChange={(e) => onChangePivotConfig({ ...pivotConfig, rowDimension: e.target.value as BiDimensionKey })}
                  className="bi-field-input mt-1 h-9 w-full rounded-lg border px-2.5 text-xs font-medium"
                >
                  {BI_DIMENSIONS.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
                </select>
              </label>

              <label className="text-[11px] font-semibold bi-muted">
                Dimensión en Columnas
                <select
                  value={pivotConfig.colDimension}
                  onChange={(e) => onChangePivotConfig({ ...pivotConfig, colDimension: e.target.value as BiDimensionKey | "none" })}
                  className="bi-field-input mt-1 h-9 w-full rounded-lg border px-2.5 text-xs font-medium"
                >
                  <option value="none">Sin columnas (resumen simple)</option>
                  {BI_DIMENSIONS.filter((d) => d.key !== pivotConfig.rowDimension).map((d) => (
                    <option key={d.key} value={d.key}>{d.label}</option>
                  ))}
                </select>
              </label>

              <label className="text-[11px] font-semibold bi-muted">
                Criterio / Valor de celda
                <select
                  value={pivotConfig.metric}
                  onChange={(e) => onChangePivotConfig({ ...pivotConfig, metric: e.target.value as BiMetricKey })}
                  className="bi-field-input mt-1 h-9 w-full rounded-lg border px-2.5 text-xs font-medium"
                >
                  {BI_METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                </select>
              </label>

              <div className="flex flex-wrap items-end gap-1.5">
                {pivotConfig.colDimension !== "none" && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangePivotConfig({
                        ...pivotConfig,
                        rowDimension: pivotConfig.colDimension as BiDimensionKey,
                        colDimension: pivotConfig.rowDimension,
                      })
                    }
                    className="bi-chip-btn h-9 rounded-lg border px-2.5 text-xs font-semibold"
                    title="Intercambiar filas y columnas"
                  >
                    ⇄ Invertir
                  </button>
                )}
                <button
                  type="button"
                  aria-pressed={pivotConfig.heatmap}
                  onClick={() => onChangePivotConfig({ ...pivotConfig, heatmap: !pivotConfig.heatmap })}
                  className={`bi-toggle-pill h-9 rounded-lg border px-2.5 text-xs font-semibold ${pivotConfig.heatmap ? "is-active" : ""}`}
                >
                  Mapa de calor
                </button>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
              <div className="relative w-full max-w-xs">
                <DashboardIcon name="search" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 bi-muted" />
                <input
                  type="text"
                  value={pivotSearch}
                  onChange={(e) => setPivotSearch(e.target.value)}
                  placeholder={`Buscar ${dimensionShortLabel(pivot.rowDimension).toLowerCase()}...`}
                  aria-label="Buscar en tabla dinámica"
                  className="bi-field-input h-9 w-full rounded-lg border pl-8 pr-8 text-xs"
                />
                {pivotSearch && (
                  <button
                    type="button"
                    onClick={() => setPivotSearch("")}
                    aria-label="Limpiar búsqueda en tabla dinámica"
                    className="absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-xs font-bold bi-muted"
                  >
                    ×
                  </button>
                )}
              </div>
              <span className="text-[11px] bi-muted">
                Clic en una fila aplica filtro cruzado · Exportable desde «Exportar ▾» en Excel, CSV y PDF.
              </span>
            </div>
          </>
        )}

        <div className="mt-3">{renderPivotTableBody(false)}</div>
      </section>

      {pivotExpanded && (
        <ReportVisualModal
          title={`Tabla dinámica · ${dimensionShortLabel(pivot.rowDimension)}${pivot.colDimension !== "none" ? ` × ${dimensionShortLabel(pivot.colDimension)}` : ""}`}
          wide
          autoExport={pivotAutoExport}
          onAutoExported={() => setPivotAutoExport(false)}
          onClose={() => { setPivotExpanded(false); setPivotAutoExport(false); }}
        >
          {renderPivotTableBody(true)}
        </ReportVisualModal>
      )}
    </>
  );
}
