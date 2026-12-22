import { useMemo, useState } from "react";
import { DashboardPanel, KpiCard } from "../dashboard/DashboardWidgets";
import type { QuestionResultsReport } from "../../lib/analyticsReportsApi";
import { BarSeriesPanel, PieSeriesPanel, QuestionsConsolidatedPanel, ResponseMatrixTable } from "./ReportCharts";

const format = new Intl.NumberFormat("es-PE");
const pctFormat = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function QuestionResultsReportView({ report }: { report: QuestionResultsReport }) {
  const [selectedKey, setSelectedKey] = useState<string>("");
  const [questionSearch, setQuestionSearch] = useState("");
  const [visualMode, setVisualMode] = useState<"donut" | "bar" | "table">("donut");

  const filteredQuestions = useMemo(() => {
    const q = questionSearch.trim().toLocaleLowerCase("es");
    if (!q) return report.questions;
    return report.questions.filter(
      (item) =>
        item.question_text.toLocaleLowerCase("es").includes(q) ||
        item.axis.toLocaleLowerCase("es").includes(q) ||
        String(item.question_order).includes(q),
    );
  }, [questionSearch, report.questions]);

  const primary = useMemo(() => {
    if (!report.questions.length) return undefined;
    return (
      report.questions.find((item) => `${item.question_id}::${item.axis}` === selectedKey) ??
      filteredQuestions[0] ??
      report.questions[0]
    );
  }, [filteredQuestions, report.questions, selectedKey]);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard label="Fichas consideradas" value={format.format(report.kpis.run_count)} detail="Registros reales según filtros" icon="activity" />
        <KpiCard label="Preguntas analizadas" value={format.format(report.kpis.question_count)} detail="Variables con respuesta válida" icon="target" tone="cyan" />
        <KpiCard label="Respuestas válidas" value={format.format(report.kpis.answer_count)} detail="Base única; opción múltiple no duplica" icon="check" tone="cyan" />
      </div>

      {report.questions.length > 0 && primary && (
        <section className="bi-widget-card rounded-2xl border p-4 sm:p-5">
          <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-bold uppercase tracking-[0.12em] bi-accent-text">Explorador interactivo de variables</div>
              <h2 className="mt-0.5 text-base font-bold tracking-tight">Selección de pregunta y criterio visual</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={questionSearch}
                onChange={(event) => setQuestionSearch(event.target.value)}
                placeholder="Buscar pregunta o ítem..."
                aria-label="Buscar pregunta o ítem"
                className="bi-field-input h-9 w-52 rounded-lg border px-2.5 text-xs"
              />
              <div className="bi-chart-switcher inline-flex rounded-lg border p-0.5" role="group" aria-label="Tipo de vista de pregunta">
                <button type="button" aria-pressed={visualMode === "donut"} onClick={() => setVisualMode("donut")} className={`bi-chart-switch-btn rounded-md px-2.5 py-1 text-[11px] font-semibold ${visualMode === "donut" ? "is-active" : ""}`}>Circular</button>
                <button type="button" aria-pressed={visualMode === "bar"} onClick={() => setVisualMode("bar")} className={`bi-chart-switch-btn rounded-md px-2.5 py-1 text-[11px] font-semibold ${visualMode === "bar" ? "is-active" : ""}`}>Barras</button>
                <button type="button" aria-pressed={visualMode === "table"} onClick={() => setVisualMode("table")} className={`bi-chart-switch-btn rounded-md px-2.5 py-1 text-[11px] font-semibold ${visualMode === "table" ? "is-active" : ""}`}>Frecuencias</button>
              </div>
            </div>
          </div>

          <div className="mt-3 print:hidden">
            <label className="text-[11px] font-semibold bi-muted">
              Pregunta / Variable activa ({filteredQuestions.length} disponibles)
              <select
                value={`${primary.question_id}::${primary.axis}`}
                onChange={(event) => setSelectedKey(event.target.value)}
                className="bi-field-input mt-1 h-10 w-full rounded-xl border px-3 text-xs font-medium"
              >
                {filteredQuestions.map((q) => (
                  <option key={`${q.question_id}::${q.axis}`} value={`${q.question_id}::${q.axis}`}>
                    Ítem {q.question_order} ({q.axis}) — {q.question_text}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1.35fr]">
            <DashboardPanel title={`Ítem ${primary.question_order} · ${primary.axis}`} description={`Tipo: ${primary.question_type} · Base: ${format.format(primary.total)} respuestas`}>
              <div className="bi-drawer-box mt-4 rounded-xl border p-4 text-sm leading-6">{primary.question_text}</div>
              <div className="mt-3 space-y-2">
                {primary.distribution.map((item) => (
                  <div key={item.label} className="bi-detail-tile rounded-xl border px-3 py-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{item.label}</span>
                      <span className="font-bold tabular-nums">
                        {format.format(item.value)} <span className="bi-accent-text">({pctFormat.format(item.percentage)}%)</span>
                      </span>
                    </div>
                    <div className="bi-kpi-bar mt-1.5 h-1.5 w-full overflow-hidden rounded-full">
                      <div className="bi-kpi-bar-fill h-full rounded-full" style={{ width: `${Math.min(100, item.percentage)}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </DashboardPanel>

            {visualMode === "donut" && (
              <PieSeriesPanel title="Distribución porcentual de respuestas" description={`${format.format(primary.total)} respuestas válidas`} data={primary.distribution} />
            )}
            {visualMode === "bar" && (
              <BarSeriesPanel title="Comparativo por alternativa" description={`${format.format(primary.total)} respuestas válidas`} data={primary.distribution} horizontal />
            )}
            {visualMode === "table" && (
              <DashboardPanel title="Tabla de frecuencias por alternativa" description={`Base: ${format.format(primary.total)} respuestas válidas`}>
                <div className="bi-table-wrap mt-4 overflow-auto rounded-xl border">
                  <table className="bi-pivot-table w-full text-left text-xs">
                    <thead>
                      <tr>
                        <th className="bi-pivot-th px-3 py-2.5">Alternativa / Respuesta</th>
                        <th className="bi-pivot-th px-3 py-2.5 text-right">Cantidad</th>
                        <th className="bi-pivot-th px-3 py-2.5 text-right">Porcentaje</th>
                      </tr>
                    </thead>
                    <tbody>
                      {primary.distribution.map((item) => (
                        <tr key={item.label} className="bi-pivot-tr">
                          <td className="bi-pivot-td px-3 py-2 font-medium">{item.label}</td>
                          <td className="bi-pivot-td px-3 py-2 text-right font-semibold tabular-nums">{format.format(item.value)}</td>
                          <td className="bi-pivot-td px-3 py-2 text-right font-bold bi-accent-text tabular-nums">{pctFormat.format(item.percentage)}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </DashboardPanel>
            )}
          </div>
        </section>
      )}

      <QuestionsConsolidatedPanel questions={filteredQuestions} />

      <div className="grid gap-4 lg:grid-cols-2">
        {filteredQuestions.slice(0, 12).map((question) => (
          <BarSeriesPanel key={`${question.question_id}-${question.axis}`} title={`Ítem ${question.question_order}: ${question.question_text}`} description={`Dimensión: ${question.axis} · Base: ${question.total}`} data={question.distribution} horizontal={false} limit={12} />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <ResponseMatrixTable title="Matriz de resultados por institución" rows={report.by_institution} />
        <ResponseMatrixTable title="Matriz de resultados por REI" rows={report.by_rei} />
        <ResponseMatrixTable title="Matriz de resultados por distrito" rows={report.by_district} />
        <ResponseMatrixTable title="Matriz de resultados por nivel" rows={report.by_level} />
      </div>
    </div>
  );
}
