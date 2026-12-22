import { useMemo, useState } from "react";
import { DashboardPanel, KpiCard } from "../dashboard/DashboardWidgets";
import type { MonitorDetailReport, MonitorDetailRow, SeriesItem } from "../../lib/analyticsReportsApi";
import { BarSeriesPanel, CrossMatrixTable, ReportVisualActions, ReportVisualModal } from "./ReportCharts";

const format = new Intl.NumberFormat("es-PE");
const dateFormatter = new Intl.DateTimeFormat("es-PE", { dateStyle: "short", timeStyle: "short" });

type ColumnKey =
  | "registered_at"
  | "monitor_name"
  | "institucion_name"
  | "rei"
  | "nivel"
  | "codigo_modular"
  | "codigo_local"
  | "distrito"
  | "monitoreo_name"
  | "template_name"
  | "status";

const ALL_COLUMNS: Array<{ key: ColumnKey; label: string }> = [
  { key: "registered_at", label: "Fecha" },
  { key: "monitor_name", label: "Monitor" },
  { key: "institucion_name", label: "Institución" },
  { key: "rei", label: "REI" },
  { key: "nivel", label: "Nivel" },
  { key: "codigo_modular", label: "Cód. modular" },
  { key: "codigo_local", label: "Cód. local" },
  { key: "distrito", label: "Distrito" },
  { key: "monitoreo_name", label: "Monitoreo" },
  { key: "template_name", label: "Ficha" },
  { key: "status", label: "Estado" },
];

export function MonitorDetailReportView({ report, page, pageSize, onPageChange }: {
  report: MonitorDetailReport;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
}) {
  const [search, setSearch] = useState("");
  const [showColumnPicker, setShowColumnPicker] = useState(false);
  const [visibleCols, setVisibleCols] = useState<ColumnKey[]>(ALL_COLUMNS.map((c) => c.key));

  const monthSeries = useMemo<SeriesItem[]>(() => {
    const totals = new Map<string, number>();
    report.monitor_month.forEach((item) => totals.set(item.period ?? "Sin fecha", (totals.get(item.period ?? "Sin fecha") ?? 0) + Number(item.value)));
    return Array.from(totals, ([label, value]) => ({ label, value })).sort((a, b) => a.label.localeCompare(b.label));
  }, [report.monitor_month]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("es");
    if (!q) return report.rows;
    return report.rows.filter((row) =>
      [row.monitor_name, row.institucion_name, row.rei, row.nivel, row.distrito, row.codigo_modular, row.monitoreo_name, row.template_name]
        .filter(Boolean)
        .some((field) => String(field).toLocaleLowerCase("es").includes(q)),
    );
  }, [report.rows, search]);

  const activeColumns = useMemo(
    () => ALL_COLUMNS.filter((col) => visibleCols.includes(col.key)),
    [visibleCols],
  );

  const toggleColumn = (key: ColumnKey) => {
    setVisibleCols((current) => {
      if (current.includes(key)) {
        if (current.length <= 2) return current;
        return current.filter((item) => item !== key);
      }
      return [...current, key];
    });
  };

  const renderCell = (row: MonitorDetailRow, key: ColumnKey, large: boolean) => {
    switch (key) {
      case "registered_at":
        return <span className="whitespace-nowrap tabular-nums">{dateFormatter.format(new Date(row.registered_at))}</span>;
      case "monitor_name":
        return <span className={large ? "whitespace-normal" : "block max-w-56 truncate"} title={row.monitor_name}>{row.monitor_name || "Sin nombre"}</span>;
      case "institucion_name":
        return <span className={large ? "whitespace-normal" : "block max-w-72 truncate"} title={row.institucion_name}>{row.institucion_name || "Sin institución"}</span>;
      case "rei":
        return row.rei?.trim() || "Sin REI";
      case "nivel":
        return row.nivel?.trim() || "Sin nivel";
      case "codigo_modular":
        return <span className="tabular-nums">{row.codigo_modular ?? "—"}</span>;
      case "codigo_local":
        return <span className="tabular-nums">{row.codigo_local ?? "—"}</span>;
      case "distrito":
        return row.distrito?.trim() || "Sin distrito";
      case "monitoreo_name":
        return <span className={large ? "whitespace-normal" : "block max-w-64 truncate"} title={row.monitoreo_name}>{row.monitoreo_name ?? "—"}</span>;
      case "template_name":
        return <span className={large ? "whitespace-normal" : "block max-w-64 truncate"} title={row.template_name}>{row.template_name}</span>;
      case "status":
        return (
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${row.status === "final" ? "badge-green" : "badge-amber"}`}>
            {row.status === "final" ? "Finalizada" : "En proceso"}
          </span>
        );
    }
  };

  const pages = Math.max(1, Math.ceil(report.total_rows / pageSize));
  const [tableExpanded, setTableExpanded] = useState(false);
  const [tableAutoExport, setTableAutoExport] = useState(false);

  const table = (large: boolean) => (
    <div className={`bi-table-wrap overflow-auto rounded-xl border ${large ? "flex justify-center" : "max-h-[34rem]"}`}>
      <table className={`bi-pivot-table ${large ? "w-max min-w-[920px] max-w-[1280px] table-auto" : "w-full min-w-[920px]"} text-left text-[11px] sm:text-xs`}>
        <thead>
          <tr>
            {activeColumns.map((col) => (
              <th key={col.key} className="bi-pivot-th whitespace-nowrap px-3 py-2.5">{col.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filteredRows.map((row) => (
            <tr key={row.run_id} className="bi-pivot-tr">
              {activeColumns.map((col) => (
                <td key={col.key} className="bi-pivot-td px-3 py-2">{renderCell(row, col.key, large)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard label="Fichas registradas" value={format.format(report.kpis.total_runs)} detail="Sin registros de prueba" icon="activity" />
        <KpiCard label="Monitores con registros" value={format.format(report.kpis.monitor_count)} detail="Según los filtros aplicados" icon="people" tone="cyan" />
        <KpiCard label="Instituciones monitoreadas" value={format.format(report.kpis.institution_count)} detail="Instituciones únicas vinculadas" icon="target" tone="cyan" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <CrossMatrixTable title="Recuento de fichas por monitor y nivel" rows={report.monitor_level} rowKey="monitor" />
        <CrossMatrixTable title="Recuento de fichas por REI y nivel" rows={report.rei_level} rowKey="rei" />
      </div>
      <BarSeriesPanel title="Fichas por mes de registro" data={monthSeries} horizontal={false} />
      <DashboardPanel
        title="Instituciones monitoreadas (Detalle operativo)"
        description={`${format.format(report.total_rows)} registros encontrados · Mostrando ${format.format(filteredRows.length)} en esta página`}
        action={<ReportVisualActions onView={() => setTableExpanded(true)} onImage={() => { setTableAutoExport(true); setTableExpanded(true); }} />}
      >
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar institución, especialista, código modular, distrito..."
            aria-label="Buscar en tabla de instituciones"
            className="bi-field-input h-9 w-full max-w-sm rounded-lg border px-3 text-xs"
          />
          <button
            type="button"
            onClick={() => setShowColumnPicker((open) => !open)}
            className="bi-chip-btn rounded-lg border px-3 py-1.5 text-xs font-semibold"
          >
            Columnas visibles ({visibleCols.length}/{ALL_COLUMNS.length})
          </button>
        </div>

        {showColumnPicker && (
          <div className="bi-drawer-box mt-2.5 flex flex-wrap gap-1.5 rounded-xl border p-3 print:hidden">
            {ALL_COLUMNS.map((col) => {
              const active = visibleCols.includes(col.key);
              return (
                <button
                  key={col.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleColumn(col.key)}
                  className={`bi-toggle-pill rounded-lg border px-2.5 py-1 text-[11px] font-medium ${active ? "is-active" : ""}`}
                >
                  {active ? "✓ " : "+ "}{col.label}
                </button>
              );
            })}
          </div>
        )}

        <div className="mt-3">{table(false)}</div>
        <div className="mt-4 flex items-center justify-between gap-3 text-xs bi-muted print:hidden">
          <span className="tabular-nums">Página {page + 1} de {pages}</span>
          <div className="flex gap-2">
            <button type="button" disabled={page === 0} onClick={() => onPageChange(page - 1)} className="bi-chip-btn rounded-lg border px-3 py-1.5 font-semibold disabled:opacity-40">Anterior</button>
            <button type="button" disabled={page + 1 >= pages} onClick={() => onPageChange(page + 1)} className="bi-chip-btn rounded-lg border px-3 py-1.5 font-semibold disabled:opacity-40">Siguiente</button>
          </div>
        </div>
      </DashboardPanel>
      {tableExpanded && <ReportVisualModal title="Instituciones monitoreadas" wide autoExport={tableAutoExport} onAutoExported={() => setTableAutoExport(false)} onClose={() => { setTableExpanded(false); setTableAutoExport(false); }}>{table(true)}</ReportVisualModal>}
    </div>
  );
}
