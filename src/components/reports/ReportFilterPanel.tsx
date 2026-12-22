import { DashboardIcon, DashboardSelect, SearchableFilter } from "../dashboard/DashboardWidgets";
import type { IconName } from "../dashboard/DashboardWidgets";
import type {
  AnalyticsReportFilters,
  ReportFilterOptions,
  ReportOption,
} from "../../lib/analyticsReportsApi";

export type ReportWorkspaceMode = "studio" | "results" | "executive" | "monitor";

const MONTH_OPTIONS: ReportOption[] = [
  { value: "", label: "Todos los meses" },
  ...["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"]
    .map((label, index) => ({ value: String(index + 1), label })),
];

const STATUS_OPTIONS: ReportOption[] = [
  { value: "", label: "Todos los estados" },
  { value: "draft", label: "Registrada / en proceso" },
  { value: "final", label: "Finalizada" },
];

function optionsWithAll(options: ReportOption[], allLabel: string) {
  return [{ value: "", label: allLabel }, ...options];
}

function countActiveFilters(filters: AnalyticsReportFilters): number {
  return Object.values(filters).filter((value) => value.trim() !== "").length;
}

function FilterSection({
  icon,
  title,
  hint,
  children,
}: {
  icon: IconName;
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="report-filter-section">
      <div className="report-filter-section-head">
        <DashboardIcon name={icon} className="h-3.5 w-3.5" />
        <span>{title}</span>
        {hint && <span className="report-filter-section-hint">{hint}</span>}
      </div>
      <div className="mt-2 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1">{children}</div>
    </div>
  );
}

export function ReportFilterPanel({
  reportType,
  reportTypeInfo,
  filters,
  options,
  loading,
  hasPendingChanges = false,
  onChange,
  onGenerate,
  onReset,
}: {
  reportType: ReportWorkspaceMode;
  reportTypeInfo?: { title: string; description: string };
  filters: AnalyticsReportFilters;
  options: ReportFilterOptions;
  loading: boolean;
  hasPendingChanges?: boolean;
  onChange: (patch: Partial<AnalyticsReportFilters>) => void;
  onGenerate: () => void;
  onReset: () => void;
}) {
  const searchableValue = (value: string) => value || "ALL";
  const searchableChange = (key: keyof AnalyticsReportFilters) => (value: string) => onChange({ [key]: value === "ALL" ? "" : value });
  const activeCount = countActiveFilters(filters);

  return (
    <aside aria-label="Panel de criterios y filtros" className="report-filter-panel bi-filter-panel flex flex-col overflow-hidden rounded-2xl border">
      <div className="bi-filter-header flex items-start justify-between gap-3 border-b px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-sm font-bold">
            <DashboardIcon name="filter" className="h-4 w-4 bi-accent-text" />
            <span>Filtros y criterios</span>
            {activeCount > 0 && (
              <span className="bi-count-badge rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums">
                {activeCount}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] bi-muted">Datos reales de producción (sin fichas TEST).</p>
        </div>
        <button
          type="button"
          onClick={onReset}
          disabled={activeCount === 0}
          className="report-filter-reset bi-chip-btn shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-semibold disabled:opacity-40"
        >
          Limpiar
        </button>
      </div>

      <div className="bi-filter-scroll flex-1 space-y-3 p-4">
        {reportTypeInfo && (
          <div className="report-filter-guide flex items-start gap-2.5 rounded-xl border">
            <DashboardIcon name="trend" className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0 text-xs leading-5">
              <strong className="block">{reportTypeInfo.title}</strong>
              <span className="bi-muted">{reportTypeInfo.description}</span>
            </div>
          </div>
        )}

        <div className="report-filter-sections">
          <FilterSection icon="calendar" title="Periodo de corte">
            <DashboardSelect icon="calendar" label="Año" value={filters.year} options={optionsWithAll(options.years, "Todos los años")} onChange={(value) => onChange({ year: value })} />
            <DashboardSelect icon="calendar" label="Mes" value={filters.month} options={MONTH_OPTIONS} onChange={(value) => onChange({ month: value })} />
          </FilterSection>

          <FilterSection icon="target" title="Instrumento y variables">
            <SearchableFilter label="Monitoreo" value={searchableValue(filters.monitoreo_id)} options={options.monitorings} allLabel="Todos los monitoreos" placeholder="Buscar monitoreo..." onChange={searchableChange("monitoreo_id")} />
            <DashboardSelect icon="target" label="Ficha" value={filters.template_id} options={optionsWithAll(options.templates, "Todas las fichas")} onChange={(value) => onChange({ template_id: value, question_id: "", response: "" })} />
            {reportType === "results" && (
              <>
                <SearchableFilter label="Pregunta" value={searchableValue(filters.question_id)} options={options.questions} allLabel="Todas las preguntas" placeholder="Buscar pregunta..." onChange={searchableChange("question_id")} />
                <DashboardSelect icon="check" label="Respuesta" value={filters.response} options={optionsWithAll(options.responses, "Todas las respuestas")} onChange={(value) => onChange({ response: value })} />
              </>
            )}
          </FilterSection>

          <FilterSection icon="people" title="Dimensiones territoriales">
            <DashboardSelect icon="activity" label="Nivel educativo" value={filters.nivel} options={optionsWithAll(options.levels, "Todos los niveles")} onChange={(value) => onChange({ nivel: value })} />
            <DashboardSelect icon="people" label="REI" value={filters.rei} options={optionsWithAll(options.reis, "Todas las REI")} onChange={(value) => onChange({ rei: value })} />
            <DashboardSelect icon="target" label="Distrito" value={filters.distrito} options={optionsWithAll(options.districts, "Todos los distritos")} onChange={(value) => onChange({ distrito: value })} />
            <div className="sm:col-span-2 lg:col-span-1">
              <SearchableFilter label="Especialista / Monitor" value={searchableValue(filters.monitor_id)} options={options.monitors} allLabel="Todos los especialistas" placeholder="Buscar especialista..." onChange={searchableChange("monitor_id")} />
            </div>
          </FilterSection>
        </div>

        <details className="report-filter-advanced bi-drawer-box rounded-xl border p-3">
          <summary className="cursor-pointer text-xs font-semibold">
            Criterios avanzados <span className="bi-muted font-normal">· institución, estado, fechas</span>
          </summary>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
            <SearchableFilter label="Institución educativa" value={searchableValue(filters.institucion_id)} options={options.institutions} allLabel="Todas las instituciones" placeholder="Buscar institución..." onChange={searchableChange("institucion_id")} />
            <DashboardSelect icon="check" label="Estado de ficha" value={filters.status} options={STATUS_OPTIONS} onChange={(value) => onChange({ status: value })} />
            <label className="text-[11px] font-semibold uppercase tracking-[0.09em] bi-muted">
              Fecha desde
              <input type="date" value={filters.date_from} onChange={(event) => onChange({ date_from: event.target.value })} className="dashboard-control mt-1.5 h-10 w-full rounded-xl border px-3 text-sm outline-none" />
            </label>
            <label className="text-[11px] font-semibold uppercase tracking-[0.09em] bi-muted">
              Fecha hasta
              <input type="date" value={filters.date_to} min={filters.date_from || undefined} onChange={(event) => onChange({ date_to: event.target.value })} className="dashboard-control mt-1.5 h-10 w-full rounded-xl border px-3 text-sm outline-none" />
            </label>
          </div>
        </details>
      </div>

      <div className="bi-filter-footer border-t p-3.5">
        <button
          type="button"
          disabled={loading}
          onClick={onGenerate}
          className="bi-generate-action flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition disabled:cursor-wait disabled:opacity-60"
        >
          <DashboardIcon name={loading ? "clock" : "trend"} className="h-4 w-4" />
          {loading ? "Consultando datos..." : hasPendingChanges ? "Aplicar filtros y actualizar" : "Actualizar reporte"}
        </button>
      </div>
    </aside>
  );
}
