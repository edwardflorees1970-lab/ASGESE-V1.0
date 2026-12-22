import { describe, expect, it } from "vitest";
import {
  aggregateSeries,
  applyCrossFilter,
  applySlicers,
  buildPivotExportTable,
  buildPivotTable,
  computeBiKpis,
  extractSlicerOptions,
  formatRelativeTime,
  generateSmartNarrative,
  normalizeDimensionValue,
} from "./biPivotEngine";
import type { MonitorDetailRow } from "./analyticsReportsApi";

const SAMPLE_ROWS: MonitorDetailRow[] = [
  {
    run_id: "1",
    registered_at: "2026-10-05T14:20:00Z",
    status: "final",
    monitor_name: "Ana Torres",
    monitoreo_name: "Monitoreo Inicio",
    template_name: "Ficha A",
    institucion_name: "IE 101",
    codigo_modular: "010101",
    codigo_local: "1001",
    rei: "01",
    nivel: "Primaria",
    distrito: "ATE",
  },
  {
    run_id: "2",
    registered_at: "2026-10-12T09:00:00Z",
    status: "draft",
    monitor_name: "Ana Torres",
    monitoreo_name: "Monitoreo Inicio",
    template_name: "Ficha A",
    institucion_name: "IE 102",
    codigo_modular: "010102",
    codigo_local: "1002",
    rei: "",
    nivel: "Secundaria",
    distrito: "ATE",
  },
  {
    run_id: "3",
    registered_at: "2026-11-02T11:30:00Z",
    status: "final",
    monitor_name: "Luis Quispe",
    monitoreo_name: "Monitoreo Cierre",
    template_name: "Ficha B",
    institucion_name: "IE 101",
    codigo_modular: "010101",
    codigo_local: "1001",
    rei: "02",
    nivel: "Primaria",
    distrito: "SANTA ANITA",
  },
];

describe("biPivotEngine", () => {
  it("normaliza valores vacios de REI y extrae mes YYYY-MM", () => {
    expect(normalizeDimensionValue(SAMPLE_ROWS[1], "rei")).toBe("Sin REI");
    expect(normalizeDimensionValue(SAMPLE_ROWS[0], "month")).toBe("2026-10");
    expect(normalizeDimensionValue(SAMPLE_ROWS[1], "status")).toBe("En proceso");
    expect(normalizeDimensionValue(SAMPLE_ROWS[0], "status")).toBe("Finalizada");
  });

  it("calcula KPIs institucionales con precision", () => {
    const kpis = computeBiKpis(SAMPLE_ROWS);
    expect(kpis).toEqual({
      total_runs: 3,
      finalized_runs: 2,
      draft_runs: 1,
      completion_rate: 66.7,
      monitor_count: 2,
      institution_count: 2,
      avg_per_monitor: 1.5,
      unlinked_count: 0,
    });
  });

  it("agrega series dinamicas con orden y porcentaje", () => {
    const byDistrict = aggregateSeries(SAMPLE_ROWS, "distrito", "total", "desc", "all");
    expect(byDistrict).toHaveLength(2);
    expect(byDistrict[0]).toMatchObject({
      label: "ATE",
      value: 2,
      finalizada: 1,
      en_proceso: 1,
      completionRate: 50,
      percentage: 66.7,
    });
    expect(byDistrict[1]).toMatchObject({
      label: "SANTA ANITA",
      value: 1,
      finalizada: 1,
      en_proceso: 0,
      completionRate: 100,
    });
  });

  it("aplica segmentadores en vivo y extrae opciones con conteo", () => {
    const opts = extractSlicerOptions(SAMPLE_ROWS);
    expect(opts.statusCounts).toEqual({ total: 3, final: 2, draft: 1 });
    expect(opts.distritos[0]).toEqual({ value: "ATE", count: 2 });

    const filtered = applySlicers(SAMPLE_ROWS, { status: "final", nivel: "Primaria", distrito: "", month: "" });
    expect(filtered).toHaveLength(2);
    expect(filtered.every((row) => row.status === "final" && row.nivel === "Primaria")).toBe(true);
  });

  it("aplica filtro cruzado interactivo", () => {
    const filtered = applyCrossFilter(SAMPLE_ROWS, { dimension: "distrito", value: "ATE" });
    expect(filtered).toHaveLength(2);
    expect(filtered.every((row) => row.distrito === "ATE")).toBe(true);
  });

  it("genera resumen inteligente (Smart Narrative) y tiempo relativo", () => {
    const narrative = generateSmartNarrative(SAMPLE_ROWS, null);
    expect(narrative.headline).toContain("3 fichas");
    expect(narrative.headline).toContain("66.7%");
    expect(narrative.bullets.length).toBeGreaterThanOrEqual(2);
    expect(narrative.bullets[0]).toContain("ATE");

    const now = new Date("2026-12-22T15:05:00Z");
    expect(formatRelativeTime(new Date("2026-12-22T15:04:40Z"), now)).toBe("Actualizado ahora");
    expect(formatRelativeTime(new Date("2026-12-22T15:00:00Z"), now)).toBe("Actualizado hace 5 min");
  });

  it("construye tabla dinamica 2D y tabla exportable para Excel/CSV", () => {
    const pivot = buildPivotTable(SAMPLE_ROWS, "distrito", "nivel", "total");
    expect(pivot.rowLabels).toEqual(["ATE", "SANTA ANITA"]);
    expect(pivot.colLabels).toEqual(["Primaria", "Secundaria"]);
    expect(pivot.cells.ATE.Primaria).toBe(1);
    expect(pivot.cells.ATE.Secundaria).toBe(1);
    expect(pivot.cells["SANTA ANITA"].Primaria).toBe(1);
    expect(pivot.cells["SANTA ANITA"].Secundaria).toBe(0);
    expect(pivot.grandTotal).toBe(3);

    const exported = buildPivotExportTable(pivot, "Cruce territorial");
    expect(exported.columns.map((col) => col.header)).toEqual(["Distrito", "Primaria", "Secundaria", "Total"]);
    expect(exported.rows).toHaveLength(3);
    expect(exported.rows[2]).toMatchObject({ dimension: "TOTAL GENERAL", col_0: 2, col_1: 1, total: 3 });
  });
});
