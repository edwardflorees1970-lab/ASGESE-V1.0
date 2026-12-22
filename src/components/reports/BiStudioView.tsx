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
import { EXECUTIVE_CHART, EXECUTIVE_CHART_COLORS } from "../../lib/designSystem";
import type { MonitorDetailRow } from "../../lib/analyticsReportsApi";
import {
  aggregateSeries,
  applyCrossFilter,
  BI_CHART_TYPES,
  BI_DIMENSIONS,
  BI_KPI_DEFINITIONS,
  BI_METRICS,
  buildPivotTable,
  computeBiKpis,
  dimensionLabel,
  dimensionShortLabel,
  formatBiMetricValue,
  isPercentMetric,
  metricLabel,
  type BiAggregatedItem,
  type BiChartType,
  type BiCrossFilter,
  type BiDimensionKey,
  type BiKpiKey,
  type BiMetricKey,
  type BiPivotConfig,
  type BiSortBy,
  type BiTopN,
  type BiWidgetConfig,
} from "../../lib/biPivotEngine";
import { ReportVisualActions, ReportVisualModal } from "./ReportCharts";

const COLORS = EXECUTIVE_CHART_COLORS;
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
}: {
  active?: boolean;
  payload?: Array<{ payload?: DisplayBiItem }>;
  metric: BiMetricKey;
  chartType: BiChartType;
}) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  return (
    <div className="dashboard-chart-tooltip min-w-48 rounded-xl border px-3 py-2.5 shadow-2xl">
      <div className="mb-1.5 text-xs font-semibold">{item.label}</div>
      {chartType === "bar_stacked" ? (
        <>
          <div className="flex items-center justify-between gap-4 text-xs">
            <span className="bi-muted">Finalizadas</span>
            <strong className="tabular-nums text-emerald-500">{numberFmt.format(item.finalizada)}</strong>
          </div>
          <div className="mt-1 flex items-center justify-between gap-4 text-xs">
            <span className="bi-muted">En proceso</span>
            <strong className="tabular-nums text-amber-500">{numberFmt.format(item.en_proceso)}</strong>
          </div>
          <div className="bi-divider mt-1.5 flex items-center justify-between gap-4 border-t pt-1.5 text-xs">
            <span className="bi-muted">Total</span>
            <strong className="tabular-nums">{numberFmt.format(item.total)}</strong>
          </div>
          <div className="mt-1 flex items-center justify-between gap-4 text-[11px]">
            <span className="bi-muted">Tasa de cierre</span>
            <strong className="tabular-nums">{pctFmt.format(item.completionRate)}%</strong>
          </div>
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
        </>
      )}
      <div className="mt-1.5 text-[10px] bi-muted">Clic para filtrar el lienzo</div>
    </div>
  );
}

function DynamicChartRenderer({
  data,
  widget,
  expanded = false,
  activeValue,
  onSelectCategory,
}: {
  data: DisplayBiItem[];
  widget: BiWidgetConfig;
  expanded?: boolean;
  activeValue: string | null;
  onSelectCategory: (label: string) => void;
}) {
  if (!data.length) return <EmptyChart />;

  const horizontal = widget.chartType === "bar_horizontal" || widget.chartType === "bar_stacked";
  const height =
    widget.chartType === "donut"
      ? expanded ? 430 : 300
      : widget.chartType === "line" || widget.chartType === "area"
        ? expanded ? 400 : 285
        : horizontal
          ? Math.min(expanded ? 860 : 540, Math.max(expanded ? 280 : 240, data.length * (expanded ? 42 : 34) + 74))
          : expanded ? 430 : 300;

  const handleItemClick = (entry: unknown) => {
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
      if (!payload || payload.percentage < 4.5) return null;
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
              innerRadius={expanded ? 74 : 46}
              outerRadius={expanded ? 148 : 94}
              paddingAngle={2}
              label={renderPieLabel}
              labelLine={false}
              onClick={handleItemClick}
              style={{ cursor: "pointer" }}
            >
              {data.map((item, idx) => (
                <Cell
                  key={`${item.label}-${idx}`}
                  fill={COLORS[idx % COLORS.length]}
                  fillOpacity={activeValue && activeValue !== item.label ? 0.3 : 1}
                  stroke={activeValue === item.label ? "#ffffff" : "transparent"}
                  strokeWidth={activeValue === item.label ? 2 : 0}
                />
              ))}
            </Pie>
            <Tooltip content={<BiChartTooltip metric={widget.metric} chartType={widget.chartType} />} />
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
          <LineChart data={data} margin={{ top: 24, right: 24, bottom: 48, left: 4 }}>
            <CartesianGrid stroke={EXECUTIVE_CHART.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="display" interval={0} angle={-28} textAnchor="end" height={58} tick={{ fill: CHART_TICK_COLOR, fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis domain={[0, (max: number) => Math.max(1, Math.ceil(max * 1.18))]} tick={{ fill: CHART_TICK_COLOR, fontSize: 10 }} axisLine={false} tickLine={false} />
            <Tooltip content={<BiChartTooltip metric={widget.metric} chartType={widget.chartType} />} />
            <Line
              isAnimationActive={false}
              type="monotone"
              dataKey="value"
              name={metricLabel(widget.metric)}
              stroke={EXECUTIVE_CHART.primary}
              strokeWidth={2.6}
              dot={{ r: 4.5, fill: EXECUTIVE_CHART.primary, strokeWidth: 2, stroke: "#ffffff", cursor: "pointer" }}
              activeDot={{ r: 6.5, onClick: (_event, payload) => handleItemClick(payload) }}
            >
              <LabelList dataKey="formattedValue" position="top" offset={10} fill={CHART_LABEL_COLOR} fontSize={10} />
            </Line>
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (widget.chartType === "area") {
    const gradientId = `biAreaGrad-${widget.id}`;
    return (
      <div style={{ height }} className="min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 24, right: 24, bottom: 48, left: 4 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={EXECUTIVE_CHART.primary} stopOpacity={0.34} />
                <stop offset="95%" stopColor={EXECUTIVE_CHART.primary} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={EXECUTIVE_CHART.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="display" interval={0} angle={-28} textAnchor="end" height={58} tick={{ fill: CHART_TICK_COLOR, fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis domain={[0, (max: number) => Math.max(1, Math.ceil(max * 1.18))]} tick={{ fill: CHART_TICK_COLOR, fontSize: 10 }} axisLine={false} tickLine={false} />
            <Tooltip content={<BiChartTooltip metric={widget.metric} chartType={widget.chartType} />} />
            <Area
              isAnimationActive={false}
              type="monotone"
              dataKey="value"
              name={metricLabel(widget.metric)}
              stroke={EXECUTIVE_CHART.primary}
              strokeWidth={2.4}
              fill={`url(#${gradientId})`}
              dot={{ r: 4, fill: EXECUTIVE_CHART.primary, strokeWidth: 1.5, stroke: "#ffffff", cursor: "pointer" }}
              activeDot={{ r: 6, onClick: (_event, payload) => handleItemClick(payload) }}
            >
              <LabelList dataKey="formattedValue" position="top" offset={10} fill={CHART_LABEL_COLOR} fontSize={10} />
            </Area>
          </AreaChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (widget.chartType === "bar_stacked") {
    return (
      <div style={{ height }} className="min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 16, right: expanded ? 48 : 40, bottom: 8, left: 10 }}>
            <CartesianGrid stroke={EXECUTIVE_CHART.grid} strokeDasharray="3 3" horizontal={false} vertical />
            <XAxis type="number" domain={[0, (max: number) => Math.max(1, Math.ceil(max * 1.2))]} tick={{ fill: CHART_TICK_COLOR, fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis type="category" dataKey="display" interval={0} width={expanded ? 195 : 138} tick={{ fill: CHART_LABEL_COLOR, fontSize: expanded ? 11.5 : 10 }} axisLine={false} tickLine={false} />
            <Tooltip content={<BiChartTooltip metric={widget.metric} chartType={widget.chartType} />} />
            <Legend wrapperStyle={{ fontSize: expanded ? 12 : 10.5 }} />
            <Bar isAnimationActive={false} stackId="status" dataKey="finalizada" name="Finalizada" fill={EXECUTIVE_CHART.secondary} maxBarSize={expanded ? 30 : 24} onClick={handleItemClick} style={{ cursor: "pointer" }}>
              {data.map((item, idx) => (
                <Cell key={`fin-${item.label}-${idx}`} fill={EXECUTIVE_CHART.secondary} fillOpacity={activeValue && activeValue !== item.label ? 0.3 : 1} />
              ))}
              <LabelList dataKey="totalIfFinalizedOnly" position="right" fill={CHART_LABEL_COLOR} fontSize={expanded ? 11 : 10} fontWeight={600} />
            </Bar>
            <Bar isAnimationActive={false} stackId="status" dataKey="en_proceso" name="En proceso" fill={EXECUTIVE_CHART.warning} radius={[0, 5, 5, 0]} maxBarSize={expanded ? 30 : 24} onClick={handleItemClick} style={{ cursor: "pointer" }}>
              {data.map((item, idx) => (
                <Cell key={`enp-${item.label}-${idx}`} fill={EXECUTIVE_CHART.warning} fillOpacity={activeValue && activeValue !== item.label ? 0.3 : 1} />
              ))}
              <LabelList dataKey="totalIfHasDraft" position="right" fill={CHART_LABEL_COLOR} fontSize={expanded ? 11 : 10} fontWeight={600} />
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
          margin={{ top: 24, right: horizontal ? (expanded ? 64 : 52) : 16, bottom: horizontal ? 8 : 66, left: horizontal ? 10 : 4 }}
        >
          <CartesianGrid stroke={EXECUTIVE_CHART.grid} strokeDasharray="3 3" horizontal={!horizontal} vertical={horizontal} />
          {horizontal ? (
            <>
              <XAxis type="number" domain={[0, (max: number) => Math.max(1, Math.ceil(max * 1.22))]} tick={{ fill: CHART_TICK_COLOR, fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="display" interval={0} width={expanded ? 195 : 138} tick={{ fill: CHART_LABEL_COLOR, fontSize: expanded ? 11.5 : 10 }} axisLine={false} tickLine={false} />
            </>
          ) : (
            <>
              <XAxis dataKey="display" interval={0} angle={-32} textAnchor="end" height={70} tick={{ fill: CHART_TICK_COLOR, fontSize: expanded ? 11 : 9.5 }} axisLine={false} tickLine={false} />
              <YAxis domain={[0, (max: number) => Math.max(1, Math.ceil(max * 1.2))]} tick={{ fill: CHART_TICK_COLOR, fontSize: 10 }} axisLine={false} tickLine={false} />
            </>
          )}
          <Tooltip content={<BiChartTooltip metric={widget.metric} chartType={widget.chartType} />} />
          <Bar
            isAnimationActive={false}
            dataKey="value"
            name={metricLabel(widget.metric)}
            fill={EXECUTIVE_CHART.primary}
            radius={horizontal ? [0, 5, 5, 0] : [5, 5, 0, 0]}
            maxBarSize={expanded ? 32 : 26}
            onClick={handleItemClick}
            style={{ cursor: "pointer" }}
          >
            {data.map((item, idx) => (
              <Cell
                key={`${item.label}-${idx}`}
                fill={activeValue === item.label ? EXECUTIVE_CHART.secondary : COLORS[idx % COLORS.length]}
                fillOpacity={activeValue && activeValue !== item.label ? 0.3 : 0.92}
              />
            ))}
            <LabelList dataKey="formattedValue" position={horizontal ? "right" : "top"} fill={CHART_LABEL_COLOR} fontSize={expanded ? 11 : 9.5} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function BiWidgetCard({
  widget,
  rows,
  crossFilter,
  onToggleCrossFilter,
  onUpdateWidget,
  onRemoveWidget,
  canRemove,
}: {
  widget: BiWidgetConfig;
  rows: MonitorDetailRow[];
  crossFilter: BiCrossFilter | null;
  onToggleCrossFilter: (dimension: BiDimensionKey, value: string) => void;
  onUpdateWidget: (id: string, patch: Partial<BiWidgetConfig>) => void;
  onRemoveWidget: (id: string) => void;
  canRemove: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [autoExport, setAutoExport] = useState(false);

  const series = useMemo<DisplayBiItem[]>(() => {
    const raw = aggregateSeries(rows, widget.dimension, widget.metric, widget.sortBy, widget.topN);
    return raw.map((item) => ({
      ...item,
      display: truncateLabel(item.label, 28),
      formattedValue: formatBiMetricValue(item.value, widget.metric),
      totalIfFinalizedOnly: item.en_proceso === 0 && item.total > 0 ? numberFmt.format(item.total) : "",
      totalIfHasDraft: item.en_proceso > 0 ? numberFmt.format(item.total) : "",
    }));
  }, [rows, widget.dimension, widget.metric, widget.sortBy, widget.topN]);

  const activeValue = crossFilter && crossFilter.dimension === widget.dimension ? crossFilter.value : null;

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
      <article className={`bi-widget-card rounded-2xl border p-4 sm:p-5 ${widget.span === "full" ? "xl:col-span-2" : ""}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-medium bi-muted">
            {dimensionShortLabel(widget.dimension)} · {metricLabel(widget.metric)} · {series.length} categorías
          </span>
          <div className="flex flex-wrap items-center gap-1.5 print:hidden">
            <button
              type="button"
              onClick={() => onUpdateWidget(widget.id, { span: widget.span === "full" ? "half" : "full" })}
              className="bi-chip-btn rounded-lg border px-2 py-1 text-[10px] font-semibold"
              title="Alternar ancho de tarjeta"
            >
              {widget.span === "full" ? "½ Ancho" : "Expandir"}
            </button>
            <ReportVisualActions
              onView={() => setExpanded(true)}
              onImage={() => { setAutoExport(true); setExpanded(true); }}
            />
            {canRemove && (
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
        <h3 className="mt-1.5 text-sm font-bold leading-snug tracking-tight sm:text-[15px]">
          {widget.title}
        </h3>

        <div className="bi-widget-controls mt-3 flex flex-wrap items-center gap-1.5 print:hidden">
          <select
            aria-label={`Dimensión de ${widget.title}`}
            value={widget.dimension}
            onChange={(event) => {
              const nextDim = event.target.value as BiDimensionKey;
              onUpdateWidget(widget.id, {
                dimension: nextDim,
                title: `${metricLabel(widget.metric)} por ${dimensionShortLabel(nextDim)}`,
              });
            }}
            className="bi-mini-select rounded-lg border px-2 py-1 text-[11px] font-medium"
          >
            {BI_DIMENSIONS.map((dim) => (
              <option key={dim.key} value={dim.key}>{dim.shortLabel}</option>
            ))}
          </select>

          <select
            aria-label={`Métrica de ${widget.title}`}
            value={widget.metric}
            onChange={(event) => {
              const nextMetric = event.target.value as BiMetricKey;
              onUpdateWidget(widget.id, {
                metric: nextMetric,
                title: `${metricLabel(nextMetric)} por ${dimensionShortLabel(widget.dimension)}`,
              });
            }}
            className="bi-mini-select rounded-lg border px-2 py-1 text-[11px] font-medium"
          >
            {BI_METRICS.map((m) => (
              <option key={m.key} value={m.key}>{m.shortLabel}</option>
            ))}
          </select>

          <div className="bi-chart-switcher inline-flex rounded-lg border p-0.5" role="group" aria-label="Tipo de gráfico">
            {BI_CHART_TYPES.map((ct) => (
              <button
                key={ct.key}
                type="button"
                aria-pressed={widget.chartType === ct.key}
                onClick={() => onUpdateWidget(widget.id, { chartType: ct.key })}
                className={`bi-chart-switch-btn rounded-md px-2 py-0.5 text-[10px] font-semibold transition ${widget.chartType === ct.key ? "is-active" : ""}`}
                title={ct.label}
              >
                {ct.shortLabel}
              </button>
            ))}
          </div>

          <select
            aria-label={`Límite de ${widget.title}`}
            value={widget.topN}
            onChange={(event) => onUpdateWidget(widget.id, { topN: event.target.value as BiTopN })}
            className="bi-mini-select ml-auto rounded-lg border px-2 py-1 text-[11px]"
          >
            <option value="all">Todos</option>
            <option value="5">Top 5</option>
            <option value="10">Top 10</option>
            <option value="15">Top 15</option>
            <option value="20">Top 20</option>
          </select>
        </div>

        <div data-export-expand="true" className="mt-3 max-h-[30rem] min-w-0 overflow-y-auto overflow-x-hidden">
          <DynamicChartRenderer
            data={series}
            widget={widget}
            activeValue={activeValue}
            onSelectCategory={(label) => onToggleCrossFilter(widget.dimension, label)}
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
            expanded
            activeValue={activeValue}
            onSelectCategory={(label) => onToggleCrossFilter(widget.dimension, label)}
          />
        </ReportVisualModal>
      )}
    </>
  );
}

export function BiStudioView({
  rows,
  visibleKpis,
  onChangeVisibleKpis,
  widgets,
  onChangeWidgets,
  pivotConfig,
  onChangePivotConfig,
  crossFilter,
  onChangeCrossFilter,
}: {
  rows: MonitorDetailRow[];
  visibleKpis: BiKpiKey[];
  onChangeVisibleKpis: (next: BiKpiKey[]) => void;
  widgets: BiWidgetConfig[];
  onChangeWidgets: (next: BiWidgetConfig[]) => void;
  pivotConfig: BiPivotConfig;
  onChangePivotConfig: (next: BiPivotConfig) => void;
  crossFilter: BiCrossFilter | null;
  onChangeCrossFilter: (next: BiCrossFilter | null) => void;
}) {
  const [showKpiEditor, setShowKpiEditor] = useState(false);
  const [showAddWidget, setShowAddWidget] = useState(false);
  const [pivotSearch, setPivotSearch] = useState("");
  const [pivotExpanded, setPivotExpanded] = useState(false);
  const [pivotAutoExport, setPivotAutoExport] = useState(false);

  const [draftDim, setDraftDim] = useState<BiDimensionKey>("monitoreo_name");
  const [draftMetric, setDraftMetric] = useState<BiMetricKey>("total");
  const [draftType, setDraftType] = useState<BiChartType>("bar_horizontal");
  const [draftSort, setDraftSort] = useState<BiSortBy>("desc");
  const [draftTopN, setDraftTopN] = useState<BiTopN>("10");
  const [draftTitle, setDraftTitle] = useState("");

  const effectiveRows = useMemo(() => applyCrossFilter(rows, crossFilter), [rows, crossFilter]);
  const kpis = useMemo(() => computeBiKpis(effectiveRows), [effectiveRows]);
  const pivot = useMemo(
    () => buildPivotTable(effectiveRows, pivotConfig.rowDimension, pivotConfig.colDimension, pivotConfig.metric),
    [effectiveRows, pivotConfig.rowDimension, pivotConfig.colDimension, pivotConfig.metric],
  );

  const filteredPivotRows = useMemo(() => {
    const q = pivotSearch.trim().toLocaleLowerCase("es");
    if (!q) return pivot.rowLabels;
    return pivot.rowLabels.filter((label) => label.toLocaleLowerCase("es").includes(q));
  }, [pivot.rowLabels, pivotSearch]);

  const toggleCrossFilter = (dimension: BiDimensionKey, value: string) => {
    if (crossFilter && crossFilter.dimension === dimension && crossFilter.value === value) {
      onChangeCrossFilter(null);
    } else {
      onChangeCrossFilter({ dimension, value });
    }
  };

  const toggleKpi = (key: BiKpiKey) => {
    if (visibleKpis.includes(key)) {
      if (visibleKpis.length <= 1) return;
      onChangeVisibleKpis(visibleKpis.filter((item) => item !== key));
    } else {
      onChangeVisibleKpis([...visibleKpis, key]);
    }
  };

  const addWidget = () => {
    const title = draftTitle.trim() || `${metricLabel(draftMetric)} por ${dimensionShortLabel(draftDim)}`;
    const nextWidget: BiWidgetConfig = {
      id: `w-${Date.now()}`,
      title,
      dimension: draftDim,
      metric: draftMetric,
      chartType: draftType,
      sortBy: draftSort,
      topN: draftTopN,
      span: draftType === "line" || draftType === "area" ? "full" : "half",
    };
    onChangeWidgets([...widgets, nextWidget]);
    setDraftTitle("");
    setShowAddWidget(false);
  };

  const updateWidget = (id: string, patch: Partial<BiWidgetConfig>) => {
    onChangeWidgets(widgets.map((w) => (w.id === id ? { ...w, ...patch } : w)));
  };

  const removeWidget = (id: string) => {
    if (widgets.length <= 1) return;
    onChangeWidgets(widgets.filter((w) => w.id !== id));
  };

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

  const renderPivotTableBody = (large: boolean) => (
    <div className={`bi-table-wrap overflow-auto rounded-xl border ${large ? "max-h-none" : "max-h-[28rem]"}`}>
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
                    onClick={() => toggleCrossFilter(pivot.rowDimension, rowLabel)}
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
    <div className="space-y-5">
      {/* Barra de estado de filtro cruzado interactivo */}
      <div className={`bi-crossfilter-bar flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${crossFilter ? "is-active" : ""}`}>
        <div className="flex flex-wrap items-center gap-2">
          <DashboardIcon name="filter" className="h-3.5 w-3.5 shrink-0 bi-accent-text" />
          {crossFilter ? (
            <>
              <span className="font-semibold">Filtro cruzado activo:</span>
              <span className="bi-crossfilter-pill inline-flex items-center gap-1.5 rounded-md px-2.5 py-0.5 font-bold">
                {dimensionShortLabel(crossFilter.dimension)} = {crossFilter.value}
              </span>
              <span className="bi-muted tabular-nums">
                ({numberFmt.format(effectiveRows.length)} de {numberFmt.format(rows.length)} fichas)
              </span>
            </>
          ) : (
            <span className="bi-muted">
              Interactividad activa: haz clic en cualquier barra, sector o fila de la tabla dinámica para cruzar el tablero en tiempo real.
            </span>
          )}
        </div>
        {crossFilter && (
          <button
            type="button"
            onClick={() => onChangeCrossFilter(null)}
            className="bi-chip-btn rounded-lg border px-2.5 py-1 text-[11px] font-semibold print:hidden"
          >
            Quitar filtro cruzado
          </button>
        )}
      </div>

      {/* Sección 1: Indicadores configurables */}
      <section aria-labelledby="bi-kpis-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="bi-kpis-heading" className="text-xs font-bold uppercase tracking-[0.12em] bi-accent-text">
              Indicadores clave seleccionados
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShowKpiEditor((open) => !open)}
            className="bi-chip-btn rounded-lg border px-2.5 py-1 text-[11px] font-semibold print:hidden"
          >
            {showKpiEditor ? "Listo" : `Personalizar indicadores (${visibleKpis.length}/${BI_KPI_DEFINITIONS.length})`}
          </button>
        </div>

        {showKpiEditor && (
          <div className="bi-drawer-box rounded-xl border p-3.5 print:hidden">
            <div className="text-xs font-semibold">Activa o desactiva las tarjetas de indicadores del reporte:</div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {BI_KPI_DEFINITIONS.map((def) => {
                const active = visibleKpis.includes(def.key);
                return (
                  <button
                    key={def.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleKpi(def.key)}
                    className={`bi-toggle-pill rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${active ? "is-active" : ""}`}
                  >
                    {active ? "✓ " : "+ "}{def.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 2xl:grid-cols-6">
          {visibleKpis.map((key) => {
            const def = BI_KPI_DEFINITIONS.find((item) => item.key === key);
            const info = kpiCardsData[key];
            if (!def) return null;
            return (
              <div key={key} className={`bi-kpi-card is-tone-${info.tone} rounded-2xl border p-4`}>
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] bi-muted">{def.label}</div>
                <div className="mt-2 text-2xl font-extrabold tracking-tight tabular-nums">{info.value}</div>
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

      {/* Sección 2: Lienzo dinámico de gráficos */}
      <section aria-labelledby="bi-canvas-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="bi-canvas-heading" className="text-xs font-bold uppercase tracking-[0.12em] bi-accent-text">
              Lienzo de visualizaciones interactivas ({widgets.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShowAddWidget((open) => !open)}
            className="bi-primary-pill rounded-lg px-3 py-1.5 text-xs font-bold transition print:hidden"
          >
            {showAddWidget ? "Cancelar" : "+ Agregar gráfico al lienzo"}
          </button>
        </div>

        {showAddWidget && (
          <div className="bi-drawer-box rounded-2xl border p-4 print:hidden">
            <div className="text-xs font-bold uppercase tracking-[0.09em] bi-accent-text">Nueva visualización personalizada</div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-[11px] font-semibold bi-muted">
                Título del gráfico (opcional)
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(event) => setDraftTitle(event.target.value)}
                  placeholder={`${metricLabel(draftMetric)} por ${dimensionShortLabel(draftDim)}`}
                  className="bi-field-input mt-1.5 h-9 w-full rounded-lg border px-2.5 text-xs"
                />
              </label>
              <label className="text-[11px] font-semibold bi-muted">
                Dimensión / Agrupación
                <select value={draftDim} onChange={(e) => setDraftDim(e.target.value as BiDimensionKey)} className="bi-field-input mt-1.5 h-9 w-full rounded-lg border px-2.5 text-xs">
                  {BI_DIMENSIONS.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
                </select>
              </label>
              <label className="text-[11px] font-semibold bi-muted">
                Indicador / Métrica
                <select value={draftMetric} onChange={(e) => setDraftMetric(e.target.value as BiMetricKey)} className="bi-field-input mt-1.5 h-9 w-full rounded-lg border px-2.5 text-xs">
                  {BI_METRICS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                </select>
              </label>
              <label className="text-[11px] font-semibold bi-muted">
                Tipo de gráfico
                <select value={draftType} onChange={(e) => setDraftType(e.target.value as BiChartType)} className="bi-field-input mt-1.5 h-9 w-full rounded-lg border px-2.5 text-xs">
                  {BI_CHART_TYPES.map((ct) => <option key={ct.key} value={ct.key}>{ct.label}</option>)}
                </select>
              </label>
              <label className="text-[11px] font-semibold bi-muted">
                Ordenamiento
                <select value={draftSort} onChange={(e) => setDraftSort(e.target.value as BiSortBy)} className="bi-field-input mt-1.5 h-9 w-full rounded-lg border px-2.5 text-xs">
                  <option value="desc">Mayor a menor</option>
                  <option value="asc">Menor a mayor</option>
                  <option value="label">Alfabético / Cronológico</option>
                </select>
              </label>
              <label className="text-[11px] font-semibold bi-muted">
                Límite de categorías
                <select value={draftTopN} onChange={(e) => setDraftTopN(e.target.value as BiTopN)} className="bi-field-input mt-1.5 h-9 w-full rounded-lg border px-2.5 text-xs">
                  <option value="all">Todas</option>
                  <option value="5">Top 5</option>
                  <option value="10">Top 10</option>
                  <option value="15">Top 15</option>
                  <option value="20">Top 20</option>
                </select>
              </label>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddWidget(false)} className="bi-chip-btn rounded-lg border px-3 py-1.5 text-xs font-semibold">
                Cancelar
              </button>
              <button type="button" onClick={addWidget} className="bi-primary-pill rounded-lg px-4 py-1.5 text-xs font-bold">
                Añadir al reporte
              </button>
            </div>
          </div>
        )}

        <div className="grid gap-4 xl:grid-cols-2">
          {widgets.map((widget) => (
            <BiWidgetCard
              key={widget.id}
              widget={widget}
              rows={effectiveRows}
              crossFilter={crossFilter}
              onToggleCrossFilter={toggleCrossFilter}
              onUpdateWidget={updateWidget}
              onRemoveWidget={removeWidget}
              canRemove={widgets.length > 1}
            />
          ))}
        </div>
      </section>

      {/* Sección 3: Tabla dinámica multidimensional (Pivot Table) */}
      <section aria-labelledby="bi-pivot-heading" className="bi-widget-card rounded-2xl border p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.12em] bi-accent-text">Matriz multidimensional</div>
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
          <input
            type="search"
            value={pivotSearch}
            onChange={(e) => setPivotSearch(e.target.value)}
            placeholder={`Filtrar ${dimensionShortLabel(pivot.rowDimension).toLowerCase()}...`}
            aria-label="Buscar en tabla dinámica"
            className="bi-field-input h-8 w-full max-w-xs rounded-lg border px-2.5 text-xs"
          />
          <span className="text-[11px] bi-muted">
            Excel, CSV y PDF exportan automáticamente esta tabla dinámica exacta.
          </span>
        </div>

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
    </div>
  );
}
