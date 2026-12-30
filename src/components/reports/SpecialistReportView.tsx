import { useEffect, useMemo, useState } from "react";
import { DashboardIcon } from "../dashboard/DashboardWidgets";
import type {
  AnalyticsReportFilters,
  MonitorDetailRow,
  QuestionDistribution,
  ReportFilterOptions,
} from "../../lib/analyticsReportsApi";
import { loadQuestionStructureMeta, loadRunAlertAnswers } from "../../lib/specialistReportApi";
import {
  buildSpecialistReport,
  interpretQuestionDistribution,
  type EditableNarrativeDraft,
  type QuestionAssessmentLevel,
  type QuestionStructureMeta,
  type RunAlertAnswer,
  type SpecialistMetaRow,
} from "../../lib/specialistReportBuilder";
import {
  exportSpecialistReportExcel,
  exportSpecialistReportPdf,
  exportSpecialistReportWord,
} from "../../lib/specialistReportExport";

const numFmt = new Intl.NumberFormat("es-PE");
const pctFmt = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dateFmt = new Intl.DateTimeFormat("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" });

function complianceToneClass(pct: number | null): string {
  if (pct === null) return "bi-muted";
  if (pct >= 80) return "text-[var(--app-success)]";
  if (pct >= 50) return "text-[var(--app-warning)]";
  return "text-[var(--app-danger)]";
}

function complianceBarStyle(pct: number | null): { width: string; background: string } {
  const safe = Math.max(0, Math.min(100, pct ?? 0));
  const color =
    pct === null
      ? "var(--app-muted)"
      : pct >= 80
        ? "var(--app-success)"
        : pct >= 50
          ? "var(--app-warning)"
          : "var(--app-danger)";
  return { width: `${safe}%`, background: color };
}

export function SpecialistReportView({
  rows,
  questions,
  metaRows,
  options,
  filters,
  appliedFilters,
  loading = false,
  scopeSummary,
  userId,
  userName,
  userRoleLabel,
  canSeeAll,
  onQuickFilterChange,
  onNotify,
}: {
  rows: MonitorDetailRow[];
  questions: QuestionDistribution[];
  metaRows: SpecialistMetaRow[];
  options: ReportFilterOptions;
  filters: AnalyticsReportFilters;
  appliedFilters: AnalyticsReportFilters;
  loading?: boolean;
  scopeSummary: string;
  userId: string | null;
  userName: string;
  userRoleLabel: string;
  canSeeAll: boolean;
  onQuickFilterChange: (patch: Partial<AnalyticsReportFilters>) => void;
  onNotify: (message: string) => void;
}) {
  // Enriquecimiento en vivo: secciones reales de cada ficha + alertas nominales por IE
  const [questionMeta, setQuestionMeta] = useState<Record<string, QuestionStructureMeta>>({});
  const [alertAnswers, setAlertAnswers] = useState<RunAlertAnswer[]>([]);
  const [enriching, setEnriching] = useState(false);

  const runIdsKey = useMemo(() => rows.map((r) => r.run_id).join(","), [rows]);
  const questionIdsKey = useMemo(() => questions.map((q) => `${q.question_id}:${q.total}`).join(","), [questions]);

  useEffect(() => {
    if (!rows.length || !questions.length) {
      setQuestionMeta({});
      setAlertAnswers([]);
      setEnriching(false);
      return;
    }
    const controller = new AbortController();
    setEnriching(true);

    const questionIds = Array.from(new Set(questions.map((q) => q.question_id)));
    const preliminary = questions.map((q) => interpretQuestionDistribution(q));
    const alertQuestions = preliminary
      .filter((q) => q.assessment === "critico" || q.assessment === "moderado")
      .map((q) => ({ questionId: q.questionId, isInverse: q.isInverse }));
    const runIds = rows.map((r) => r.run_id);

    void Promise.all([
      loadQuestionStructureMeta(questionIds, controller.signal),
      loadRunAlertAnswers({ runIds, alertQuestions, signal: controller.signal }),
    ])
      .then(([meta, alerts]) => {
        if (controller.signal.aborted) return;
        setQuestionMeta(meta);
        setAlertAnswers(alerts);
      })
      .finally(() => {
        if (!controller.signal.aborted) setEnriching(false);
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runIdsKey, questionIdsKey]);

  // Usar appliedFilters (que coincide con rows/questions ya cargados) para evitar desfasajes transitorios
  const selectedMonitorOption = useMemo(
    () => options.monitors.find((m) => m.value === appliedFilters.monitor_id),
    [options.monitors, appliedFilters.monitor_id],
  );
  const selectedMonitoringOption = useMemo(
    () => options.monitorings.find((m) => m.value === appliedFilters.monitoreo_id),
    [options.monitorings, appliedFilters.monitoreo_id],
  );

  const ownMonitorOption = useMemo(() => {
    if (!userId) return undefined;
    return options.monitors.find((m) => m.value === userId);
  }, [options.monitors, userId]);

  const effectiveSpecialistName = selectedMonitorOption?.label || (!canSeeAll ? userName : "Equipo de Supervisión ASGESE");
  const effectiveSpecialistRole = selectedMonitorOption ? "Especialista de Supervisión — ASGESE" : userRoleLabel || "ASGESE · UGEL 06";

  const filteredMetaRows = useMemo(() => {
    return metaRows.filter((row) => {
      if (appliedFilters.monitoreo_id && row.monitoreo_id !== appliedFilters.monitoreo_id) return false;
      if (appliedFilters.monitor_id && row.user_id !== appliedFilters.monitor_id) return false;
      if (!canSeeAll && userId && row.user_id !== userId) return false;
      return true;
    });
  }, [metaRows, appliedFilters.monitoreo_id, appliedFilters.monitor_id, canSeeAll, userId]);

  const report = useMemo(
    () =>
      buildSpecialistReport({
        rows,
        questions,
        metaRows: filteredMetaRows,
        questionMeta,
        alertAnswers,
        specialistLabel: selectedMonitorOption?.label || (!canSeeAll ? userName : undefined),
      }),
    [rows, questions, filteredMetaRows, questionMeta, alertAnswers, selectedMonitorOption, canSeeAll, userName],
  );

  const [reportNumber, setReportNumber] = useState("");
  const [reportTitle, setReportTitle] = useState("Informe de Resultados de Supervisión y Gestión del Servicio Educativo");
  const [recipient, setRecipient] = useState("Jefatura del Área de Supervisión y Gestión del Servicio Educativo (ASGESE)");
  const [specialistField, setSpecialistField] = useState(effectiveSpecialistName);
  const [roleField, setRoleField] = useState(effectiveSpecialistRole);

  const [narrative, setNarrative] = useState<EditableNarrativeDraft>(report.defaultNarrative);
  const [narrativeEdited, setNarrativeEdited] = useState(false);

  const [includeQuestions, setIncludeQuestions] = useState(true);
  const [includeInstitutionAlerts, setIncludeInstitutionAlerts] = useState(true);
  const [includeAnnex, setIncludeAnnex] = useState(true);

  // Filtros de sección V (Preguntas)
  const [questionFilter, setQuestionFilter] = useState<"all" | QuestionAssessmentLevel>("all");
  const [sectionFilter, setSectionFilter] = useState<string>("all");
  const [questionQuery, setQuestionQuery] = useState("");

  // Filtros de sección IV (Alertas territoriales)
  const [territorialTab, setTerritorialTab] = useState<"district" | "level" | "rei">("district");

  // Filtros de sección VI (IIEE con alertas)
  const [alertQuestionFilter, setAlertQuestionFilter] = useState<string>("all");
  const [alertDistrictFilter, setAlertDistrictFilter] = useState<string>("all");
  const [alertOnlyCritical, setAlertOnlyCritical] = useState(false);
  const [alertSearch, setAlertSearch] = useState("");
  const [showAllAlertRows, setShowAllAlertRows] = useState(false);

  const [busyFormat, setBusyFormat] = useState<"pdf" | "doc" | "xlsx" | null>(null);
  const [exportErr, setExportErr] = useState<string | null>(null);

  useEffect(() => {
    setSpecialistField(effectiveSpecialistName);
    setRoleField(effectiveSpecialistRole);
  }, [effectiveSpecialistName, effectiveSpecialistRole]);

  useEffect(() => {
    if (selectedMonitoringOption) {
      setReportTitle(`Informe de Resultados — ${selectedMonitoringOption.label}`);
    } else {
      setReportTitle("Informe de Resultados de Supervisión y Gestión del Servicio Educativo");
    }
  }, [selectedMonitoringOption]);

  useEffect(() => {
    if (!narrativeEdited) {
      setNarrative(report.defaultNarrative);
    }
  }, [narrativeEdited, report.defaultNarrative]);

  const indexedQuestions = useMemo(
    () => report.questionInsights.map((item, idx) => ({ item, seq: idx + 1 })),
    [report.questionInsights],
  );

  const availableSections = useMemo(
    () => Array.from(new Set(report.questionInsights.map((q) => q.sectionTitle))),
    [report.questionInsights],
  );

  const filteredQuestions = useMemo(() => {
    const q = questionQuery.trim().toLocaleLowerCase("es");
    return indexedQuestions.filter(({ item, seq }) => {
      if (questionFilter !== "all" && item.assessment !== questionFilter) return false;
      if (sectionFilter !== "all" && item.sectionTitle !== sectionFilter) return false;
      if (!q) return true;
      return (
        item.questionText.toLocaleLowerCase("es").includes(q) ||
        item.sectionTitle.toLocaleLowerCase("es").includes(q) ||
        item.interpretation.toLocaleLowerCase("es").includes(q) ||
        String(seq).includes(q)
      );
    });
  }, [indexedQuestions, questionFilter, sectionFilter, questionQuery]);

  const questionCounts = useMemo(
    () => ({
      all: report.questionInsights.length,
      favorable: report.questionInsights.filter((q) => q.assessment === "favorable").length,
      moderado: report.questionInsights.filter((q) => q.assessment === "moderado").length,
      critico: report.questionInsights.filter((q) => q.assessment === "critico").length,
      informativo: report.questionInsights.filter((q) => q.assessment === "informativo").length,
    }),
    [report.questionInsights],
  );

  // Opciones para filtrar la tabla nominal de IIEE con alertas por pregunta específica
  const alertQuestionOptions = useMemo(() => {
    const counts = new Map<string, { seq: number; text: string; assessment: "critico" | "moderado"; count: number }>();
    for (const ie of report.contentAnalysis.institutionAlerts) {
      for (const a of ie.alerts) {
        const cur = counts.get(a.questionId);
        if (cur) cur.count += 1;
        else counts.set(a.questionId, { seq: a.seq, text: a.questionText, assessment: a.assessment, count: 1 });
      }
    }
    return Array.from(counts.entries())
      .map(([questionId, v]) => ({ questionId, ...v }))
      .sort((a, b) => (a.assessment === "critico" ? 0 : 1) - (b.assessment === "critico" ? 0 : 1) || b.count - a.count || a.seq - b.seq);
  }, [report.contentAnalysis.institutionAlerts]);

  const alertDistrictOptions = useMemo(
    () => Array.from(new Set(report.contentAnalysis.institutionAlerts.map((ie) => ie.distrito))).sort((a, b) => a.localeCompare(b, "es")),
    [report.contentAnalysis.institutionAlerts],
  );

  const filteredInstitutionAlerts = useMemo(() => {
    const q = alertSearch.trim().toLocaleLowerCase("es");
    return report.contentAnalysis.institutionAlerts.filter((ie) => {
      if (alertOnlyCritical && ie.criticalCount === 0) return false;
      if (alertDistrictFilter !== "all" && ie.distrito !== alertDistrictFilter) return false;
      if (alertQuestionFilter !== "all" && !ie.alerts.some((a) => a.questionId === alertQuestionFilter)) return false;
      if (!q) return true;
      return (
        ie.institucionName.toLocaleLowerCase("es").includes(q) ||
        ie.codigoModular.toLocaleLowerCase("es").includes(q) ||
        ie.distrito.toLocaleLowerCase("es").includes(q) ||
        ie.rei.toLocaleLowerCase("es").includes(q)
      );
    });
  }, [report.contentAnalysis.institutionAlerts, alertOnlyCritical, alertDistrictFilter, alertQuestionFilter, alertSearch]);

  const territorialRows = useMemo(() => {
    if (territorialTab === "level") return report.contentAnalysis.territorialAlerts.byLevel;
    if (territorialTab === "rei") return report.contentAnalysis.territorialAlerts.byRei;
    return report.contentAnalysis.territorialAlerts.byDistrict;
  }, [territorialTab, report.contentAnalysis.territorialAlerts]);

  const complianceByTemplateName = useMemo(() => {
    const map = new Map<string, number | null>();
    for (const item of report.contentAnalysis.byTemplateContent) {
      map.set(item.templateName, item.complianceAvgPct);
    }
    return map;
  }, [report.contentAnalysis.byTemplateContent]);

  const runExport = async (format: "pdf" | "doc" | "xlsx") => {
    setBusyFormat(format);
    setExportErr(null);
    const payload = {
      report,
      metadata: {
        reportNumber,
        reportTitle,
        recipient,
        specialistName: specialistField.trim() || userName,
        specialistRole: roleField.trim() || userRoleLabel,
        scopeSummary,
        generatedAt: new Date(),
      },
      narrative,
      includeQuestions,
      includeInstitutionAlerts,
      includeAnnex,
    };
    try {
      if (format === "pdf") await exportSpecialistReportPdf(payload);
      else if (format === "doc") exportSpecialistReportWord(payload);
      else await exportSpecialistReportExcel(payload);
      onNotify(
        format === "pdf"
          ? "Informe oficial en PDF (A4) descargado."
          : format === "doc"
            ? "Informe editable en Word (.doc) descargado."
            : "Libro Excel multi-hoja (.xlsx) descargado.",
      );
    } catch (err) {
      setExportErr(err instanceof Error ? err.message : "No se pudo generar el informe.");
    } finally {
      setBusyFormat(null);
    }
  };

  const assessmentBadgeClass = (level: QuestionAssessmentLevel) => {
    if (level === "favorable") return "bg-emerald-500/15 text-[var(--app-success)] border-emerald-500/30";
    if (level === "moderado") return "bg-amber-500/15 text-[var(--app-warning)] border-amber-500/30";
    if (level === "critico") return "bg-red-500/15 text-[var(--app-danger)] border-red-500/30";
    return "bg-[var(--app-surface-2)] bi-muted border-[var(--app-border)]";
  };

  const { contentAnalysis } = report;
  const multipleTemplates = contentAnalysis.byTemplateContent.length > 1;

  return (
    <div className="space-y-5">
      {/* 1. Barra de alcance rápido + Descarga multiformato */}
      <section className="bi-widget-card rounded-2xl border p-4 sm:p-5 print:hidden">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="bi-narrative-badge rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.12em]">
                Informe Técnico de Gestión
              </span>
              {enriching && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold bi-accent-text">
                  <span className="bi-spinner h-3 w-3 animate-spin rounded-full border-2 border-t-transparent" />
                  Analizando bloques de ficha y alertas por IE...
                </span>
              )}
            </div>
            <h2 className="mt-1.5 text-lg font-extrabold tracking-tight">
              Generador de Informe del Especialista ASGESE
            </h2>
            <p className="mt-0.5 text-xs bi-muted">
              Consolida avances operativos, cumplimiento de meta, índice de cumplimiento por ficha y sección, fortalezas vs. brechas, alertas nominales por IE y anexo listo para UGEL 06.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading || enriching || busyFormat !== null || report.summary.totalRuns === 0}
              onClick={() => void runExport("pdf")}
              className="bi-generate-action inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition disabled:opacity-45"
            >
              <span>{busyFormat === "pdf" ? "Generando PDF..." : "Descargar PDF oficial (A4)"}</span>
            </button>
            <button
              type="button"
              disabled={loading || enriching || busyFormat !== null || report.summary.totalRuns === 0}
              onClick={() => void runExport("doc")}
              className="bi-toolbar-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition disabled:opacity-45"
              title="Descarga un archivo editable compatible con Microsoft Word"
            >
              <span>{busyFormat === "doc" ? "Generando Word..." : "Word editable (.doc)"}</span>
            </button>
            <button
              type="button"
              disabled={loading || enriching || busyFormat !== null || report.summary.totalRuns === 0}
              onClick={() => void runExport("xlsx")}
              className="bi-toolbar-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition disabled:opacity-45"
              title="Descarga un libro Excel con 7 hojas (Resumen, Monitoreos, Fichas y Bloques, Cobertura, Preguntas, IIEE con Alertas, Detalle IIEE)"
            >
              <span>{busyFormat === "xlsx" ? "Generando Excel..." : "Excel multi-hoja (.xlsx)"}</span>
            </button>
            <button
              type="button"
              disabled={loading || report.summary.totalRuns === 0}
              onClick={() => window.print()}
              className="bi-chip-btn inline-flex min-h-[40px] items-center rounded-xl border px-3 py-2 text-xs font-semibold disabled:opacity-45"
            >
              Imprimir
            </button>
          </div>
        </div>

        {/* Selectores rápidos de Especialista, Monitoreo y Ficha */}
        <div className="bi-drawer-box mt-4 grid gap-3 rounded-xl border p-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-[11px] font-semibold bi-muted">
            Especialista / Responsable
            <select
              value={filters.monitor_id}
              onChange={(e) => onQuickFilterChange({ monitor_id: e.target.value })}
              className="bi-field-input mt-1 h-9 w-full rounded-lg border px-2.5 text-xs font-medium"
            >
              <option value="">{canSeeAll ? "Toda el área ASGESE (consolidado)" : "Todos mis registros visibles"}</option>
              {options.monitors.map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
          </label>

          <label className="block text-[11px] font-semibold bi-muted">
            Monitoreo a informar
            <select
              value={filters.monitoreo_id}
              onChange={(e) => onQuickFilterChange({ monitoreo_id: e.target.value })}
              className="bi-field-input mt-1 h-9 w-full rounded-lg border px-2.5 text-xs font-medium"
            >
              <option value="">Todos los monitoreos</option>
              {options.monitorings.map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
          </label>

          <label className="block text-[11px] font-semibold bi-muted">
            Ficha / Instrumento
            <select
              value={filters.template_id}
              onChange={(e) => onQuickFilterChange({ template_id: e.target.value })}
              className="bi-field-input mt-1 h-9 w-full rounded-lg border px-2.5 text-xs font-medium"
            >
              <option value="">Todas las fichas</option>
              {options.templates.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </label>

          <div className="flex flex-col justify-end gap-1.5">
            {ownMonitorOption && filters.monitor_id !== ownMonitorOption.value ? (
              <button
                type="button"
                onClick={() => onQuickFilterChange({ monitor_id: ownMonitorOption.value })}
                className="bi-toggle-pill is-active h-9 w-full rounded-lg border px-3 text-xs font-bold"
              >
                Filtrar solo mis avances
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs">
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
                  <input
                    type="checkbox"
                    checked={includeQuestions}
                    onChange={(e) => setIncludeQuestions(e.target.checked)}
                    className="h-4 w-4 accent-[var(--bi-accent)]"
                  />
                  <span>Preguntas ({report.questionInsights.length})</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
                  <input
                    type="checkbox"
                    checked={includeInstitutionAlerts}
                    onChange={(e) => setIncludeInstitutionAlerts(e.target.checked)}
                    className="h-4 w-4 accent-[var(--bi-accent)]"
                  />
                  <span>IIEE alertas ({contentAnalysis.institutionAlerts.length})</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
                  <input
                    type="checkbox"
                    checked={includeAnnex}
                    onChange={(e) => setIncludeAnnex(e.target.checked)}
                    className="h-4 w-4 accent-[var(--bi-accent)]"
                  />
                  <span>Anexo ({report.detailRows.length})</span>
                </label>
              </div>
            )}
          </div>
        </div>

        {ownMonitorOption && filters.monitor_id !== ownMonitorOption.value && (
          <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
              <input
                type="checkbox"
                checked={includeQuestions}
                onChange={(e) => setIncludeQuestions(e.target.checked)}
                className="h-4 w-4 accent-[var(--bi-accent)]"
              />
              <span>Incluir preguntas ({report.questionInsights.length})</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
              <input
                type="checkbox"
                checked={includeInstitutionAlerts}
                onChange={(e) => setIncludeInstitutionAlerts(e.target.checked)}
                className="h-4 w-4 accent-[var(--bi-accent)]"
              />
              <span>Incluir IIEE con observaciones ({contentAnalysis.institutionAlerts.length})</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
              <input
                type="checkbox"
                checked={includeAnnex}
                onChange={(e) => setIncludeAnnex(e.target.checked)}
                className="h-4 w-4 accent-[var(--bi-accent)]"
              />
              <span>Incluir anexo de IIEE ({report.detailRows.length})</span>
            </label>
          </div>
        )}

        {exportErr && (
          <div role="alert" className="mt-3 rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs font-semibold text-[var(--app-danger)]">
            {exportErr}
          </div>
        )}
      </section>

      {/* 2. Datos formales de cabecera del documento (editables) */}
      <section className="bi-widget-card rounded-2xl border p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold uppercase tracking-[0.12em] bi-accent-text">
            Datos del encabezado oficial
          </h3>
          <span className="text-[11px] bi-muted">Estos campos se imprimen en el membrete del PDF y del documento Word.</span>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-[11px] font-semibold bi-muted">
            Título / Asunto del informe
            <input
              type="text"
              value={reportTitle}
              onChange={(e) => setReportTitle(e.target.value)}
              className="bi-field-input mt-1 h-9 w-full rounded-lg border px-2.5 text-xs font-semibold"
            />
          </label>
          <label className="block text-[11px] font-semibold bi-muted">
            N.° de Informe (opcional)
            <input
              type="text"
              value={reportNumber}
              onChange={(e) => setReportNumber(e.target.value)}
              placeholder={`Ej. INFORME N.° 045-${new Date().getFullYear()}-UGEL.06/ASGESE`}
              className="bi-field-input mt-1 h-9 w-full rounded-lg border px-2.5 text-xs font-medium"
            />
          </label>
          <label className="block text-[11px] font-semibold bi-muted">
            Dirigido a (Destinatario)
            <input
              type="text"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              className="bi-field-input mt-1 h-9 w-full rounded-lg border px-2.5 text-xs font-normal"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-[11px] font-semibold bi-muted">
              De (Especialista)
              <input
                type="text"
                value={specialistField}
                onChange={(e) => setSpecialistField(e.target.value)}
                className="bi-field-input mt-1 h-9 w-full rounded-lg border px-2.5 text-xs font-normal"
              />
            </label>
            <label className="block text-[11px] font-semibold bi-muted">
              Cargo / Área
              <input
                type="text"
                value={roleField}
                onChange={(e) => setRoleField(e.target.value)}
                className="bi-field-input mt-1 h-9 w-full rounded-lg border px-2.5 text-xs font-normal"
              />
            </label>
          </div>
        </div>
      </section>

      {/* 3. Sección I: KPIs Operativos + Índice de Cumplimiento del Contenido */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold uppercase tracking-[0.12em] bi-accent-text">
            I. Avance operativo, cumplimiento de meta e índice de resultados
          </h3>
          <span className="text-xs bi-muted">Periodo ejecutado: <strong>{report.summary.dateRangeLabel}</strong></span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <div className="bi-kpi-card is-tone-blue rounded-2xl border p-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] bi-muted">Fichas aplicadas</div>
            <div className="mt-1.5 text-2xl font-extrabold tabular-nums">{numFmt.format(report.summary.totalRuns)}</div>
            <div className="mt-1 text-[11px] bi-muted">
              {numFmt.format(report.summary.uniqueMonitorings)} monitoreo(s) · {numFmt.format(report.summary.uniqueTemplates)} ficha(s)
            </div>
          </div>
          <div className="bi-kpi-card is-tone-emerald rounded-2xl border p-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] bi-muted">Finalizadas</div>
            <div className="mt-1.5 text-2xl font-extrabold tabular-nums">{numFmt.format(report.summary.finalizedRuns)}</div>
            <div className="mt-1 text-[11px] bi-muted">{pctFmt.format(report.summary.completionRate)}% de cierre</div>
            <div className="bi-kpi-bar mt-2 h-1.5 w-full overflow-hidden rounded-full">
              <div className="bi-kpi-bar-fill h-full rounded-full" style={{ width: `${Math.min(100, report.summary.completionRate)}%` }} />
            </div>
          </div>
          <div className="bi-kpi-card is-tone-amber rounded-2xl border p-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] bi-muted">En proceso</div>
            <div className="mt-1.5 text-2xl font-extrabold tabular-nums">{numFmt.format(report.summary.draftRuns)}</div>
            <div className="mt-1 text-[11px] bi-muted">Pendientes de cierre</div>
          </div>
          <div className="bi-kpi-card is-tone-blue rounded-2xl border p-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] bi-muted">IIEE cubiertas</div>
            <div className="mt-1.5 text-2xl font-extrabold tabular-nums">{numFmt.format(report.summary.uniqueInstitutions)}</div>
            <div className="mt-1 text-[11px] bi-muted">{report.summary.uniqueDistricts} distrito(s) · {report.summary.uniqueReis} REI</div>
          </div>
          <div className="bi-kpi-card is-tone-emerald rounded-2xl border p-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] bi-muted">Cumplimiento de meta</div>
            <div className="mt-1.5 text-2xl font-extrabold tabular-nums">
              {report.summary.goalProgressPct !== null ? `${pctFmt.format(report.summary.goalProgressPct)}%` : "—"}
            </div>
            <div className="mt-1 text-[11px] bi-muted">
              {report.summary.goalTotal !== null
                ? `Meta: ${numFmt.format(report.summary.goalTotal)} · Faltan ${numFmt.format(report.summary.goalRemaining ?? 0)}`
                : "Sin meta asignada"}
            </div>
            {report.summary.goalProgressPct !== null && (
              <div className="bi-kpi-bar mt-2 h-1.5 w-full overflow-hidden rounded-full">
                <div className="bi-kpi-bar-fill h-full rounded-full" style={{ width: `${Math.min(100, report.summary.goalProgressPct)}%` }} />
              </div>
            )}
          </div>
          <div className="bi-kpi-card is-tone-blue rounded-2xl border p-4">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] bi-muted">Cumplimiento fichas</div>
            <div className={`mt-1.5 text-2xl font-extrabold tabular-nums ${complianceToneClass(contentAnalysis.overallCompliancePct)}`}>
              {contentAnalysis.overallCompliancePct !== null ? `${pctFmt.format(contentAnalysis.overallCompliancePct)}%` : "—"}
            </div>
            <div className="mt-1 text-[11px] bi-muted">
              {contentAnalysis.favorableCount} logros · {contentAnalysis.criticalCount} brechas
            </div>
            {contentAnalysis.overallCompliancePct !== null && (
              <div className="bi-kpi-bar mt-2 h-1.5 w-full overflow-hidden rounded-full">
                <div className="h-full rounded-full" style={complianceBarStyle(contentAnalysis.overallCompliancePct)} />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4. Sección II y III (Avance por Monitoreo y por Ficha) */}
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="bi-widget-card rounded-2xl border p-4 sm:p-5">
          <h3 className="text-xs font-extrabold uppercase tracking-[0.12em] bi-accent-text">
            II. Resultados por Monitoreo ({report.byMonitoring.length})
          </h3>
          <div className="bi-table-wrap mt-3 overflow-auto rounded-xl border">
            <table className="bi-pivot-table w-full min-w-[520px] text-left text-xs">
              <thead>
                <tr>
                  <th className="bi-pivot-th px-3 py-2">Monitoreo</th>
                  <th className="bi-pivot-th px-2.5 py-2 text-right">Total</th>
                  <th className="bi-pivot-th px-2.5 py-2 text-right">Final.</th>
                  <th className="bi-pivot-th px-2.5 py-2 text-right">Proc.</th>
                  <th className="bi-pivot-th px-2.5 py-2 text-right">% Cierre</th>
                  <th className="bi-pivot-th px-2.5 py-2 text-right">IIEE</th>
                  <th className="bi-pivot-th px-2.5 py-2 text-right">Meta</th>
                </tr>
              </thead>
              <tbody>
                {report.byMonitoring.map((m) => (
                  <tr key={m.monitoreo} className="bi-pivot-tr">
                    <td className="bi-pivot-td px-3 py-2">
                      <div className="font-semibold">{m.monitoreo}</div>
                      <div className="text-[10px] bi-muted">{m.firstDate} – {m.lastDate}</div>
                    </td>
                    <td className="bi-pivot-td px-2.5 py-2 text-right font-bold tabular-nums">{numFmt.format(m.total)}</td>
                    <td className="bi-pivot-td px-2.5 py-2 text-right bi-stat-success tabular-nums">{numFmt.format(m.finalizadas)}</td>
                    <td className="bi-pivot-td px-2.5 py-2 text-right bi-stat-warning tabular-nums">{numFmt.format(m.enProceso)}</td>
                    <td className="bi-pivot-td px-2.5 py-2 text-right font-bold tabular-nums">{pctFmt.format(m.cierrePct)}%</td>
                    <td className="bi-pivot-td px-2.5 py-2 text-right tabular-nums">{numFmt.format(m.instituciones)}</td>
                    <td className="bi-pivot-td px-2.5 py-2 text-right tabular-nums">
                      {m.metaFichas !== null ? `${numFmt.format(m.metaFichas)} (${pctFmt.format(m.metaCumplimientoPct ?? 0)}%)` : "—"}
                    </td>
                  </tr>
                ))}
                {!report.byMonitoring.length && (
                  <tr><td colSpan={7} className="px-4 py-6 text-center bi-muted">Sin monitoreos en el corte actual.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bi-widget-card rounded-2xl border p-4 sm:p-5">
          <h3 className="text-xs font-extrabold uppercase tracking-[0.12em] bi-accent-text">
            III. Resultados por Ficha / Instrumento ({report.byTemplate.length})
          </h3>
          <div className="bi-table-wrap mt-3 overflow-auto rounded-xl border">
            <table className="bi-pivot-table w-full min-w-[500px] text-left text-xs">
              <thead>
                <tr>
                  <th className="bi-pivot-th px-3 py-2">Instrumento / Ficha</th>
                  <th className="bi-pivot-th px-2.5 py-2 text-right">Total</th>
                  <th className="bi-pivot-th px-2.5 py-2 text-right">Final.</th>
                  <th className="bi-pivot-th px-2.5 py-2 text-right">% Cierre</th>
                  <th className="bi-pivot-th px-2.5 py-2 text-right">IIEE</th>
                  <th className="bi-pivot-th px-2.5 py-2 text-right">% Cumpl.</th>
                </tr>
              </thead>
              <tbody>
                {report.byTemplate.map((t) => {
                  const comp = complianceByTemplateName.get(t.ficha) ?? null;
                  return (
                    <tr key={`${t.monitoreo}-${t.ficha}`} className="bi-pivot-tr">
                      <td className="bi-pivot-td px-3 py-2">
                        <div className="font-semibold">{t.ficha}</div>
                        <div className="text-[10px] bi-muted">{t.monitoreo}</div>
                      </td>
                      <td className="bi-pivot-td px-2.5 py-2 text-right font-bold tabular-nums">{numFmt.format(t.total)}</td>
                      <td className="bi-pivot-td px-2.5 py-2 text-right bi-stat-success tabular-nums">{numFmt.format(t.finalizadas)}</td>
                      <td className="bi-pivot-td px-2.5 py-2 text-right font-bold tabular-nums">{pctFmt.format(t.cierrePct)}%</td>
                      <td className="bi-pivot-td px-2.5 py-2 text-right tabular-nums">{numFmt.format(t.instituciones)}</td>
                      <td className={`bi-pivot-td px-2.5 py-2 text-right font-extrabold tabular-nums ${complianceToneClass(comp)}`}>
                        {comp !== null ? `${pctFmt.format(comp)}%` : "—"}
                      </td>
                    </tr>
                  );
                })}
                {!report.byTemplate.length && (
                  <tr><td colSpan={6} className="px-4 py-6 text-center bi-muted">Sin fichas en el corte actual.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* 4b. Análisis profundo del contenido de cada Ficha: Bloques/Secciones + Top 5 Fortalezas vs Top 5 Brechas */}
      {contentAnalysis.byTemplateContent.length > 0 && (
        <section className="bi-widget-card rounded-2xl border p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-[0.12em] bi-accent-text">
                III-B. Desempeño del contenido por Ficha y Bloque Temático
              </h3>
              <p className="mt-0.5 text-xs bi-muted">
                Evalúa qué tan bien cumplieron las IIEE en cada sección de la ficha (excluyendo ítems puramente contextuales) y destaca las 5 mayores fortalezas frente a las 5 brechas más urgentes.
              </p>
            </div>
            {contentAnalysis.overallCompliancePct !== null && (
              <span className="bi-drawer-box rounded-xl border px-3 py-1.5 text-xs font-bold tabular-nums">
                Índice global:{" "}
                <strong className={complianceToneClass(contentAnalysis.overallCompliancePct)}>
                  {pctFmt.format(contentAnalysis.overallCompliancePct)}%
                </strong>
              </span>
            )}
          </div>

          {contentAnalysis.byTemplateContent.map((tpl) => (
            <div key={tpl.templateName} className="bi-drawer-box rounded-xl border p-3.5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--bi-border)] pb-2.5">
                <div className="min-w-0">
                  <div className="text-xs font-extrabold">{tpl.templateName}</div>
                  <div className="mt-0.5 text-[11px] bi-muted">
                    {tpl.evaluableQuestions} ítems evaluables ({tpl.favorableCount} logro/sin alerta · {tpl.moderateCount} moderado · {tpl.criticalCount} brecha/alerta{tpl.contextualCount > 0 ? ` · ${tpl.contextualCount} contextual` : ""})
                  </div>
                </div>
                {tpl.complianceAvgPct !== null && (
                  <span className={`rounded-full border px-3 py-1 text-xs font-extrabold tabular-nums ${assessmentBadgeClass(tpl.complianceAvgPct >= 80 ? "favorable" : tpl.complianceAvgPct >= 50 ? "moderado" : "critico")}`}>
                    Cumplimiento promedio: {pctFmt.format(tpl.complianceAvgPct)}%
                  </span>
                )}
              </div>

              {/* Barras de cumplimiento por sección/bloque real de la ficha */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-[0.08em] bi-muted">
                  Cumplimiento por sección / bloque de la ficha ({tpl.sections.length})
                </div>
                <div className="grid gap-2.5 md:grid-cols-2">
                  {tpl.sections.map((sec) => (
                    <div key={`${sec.templateName}::${sec.sectionTitle}`} className="bi-detail-tile rounded-xl border p-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold leading-snug">{sec.sectionTitle}</span>
                        <span className={`shrink-0 font-extrabold tabular-nums ${complianceToneClass(sec.complianceAvgPct)}`}>
                          {sec.complianceAvgPct !== null ? `${pctFmt.format(sec.complianceAvgPct)}%` : "Contextual"}
                        </span>
                      </div>
                      <div className="bi-kpi-bar mt-1.5 h-2 w-full overflow-hidden rounded-full">
                        <div className="h-full rounded-full transition-all" style={complianceBarStyle(sec.complianceAvgPct)} />
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] bi-muted tabular-nums">
                        <span>{sec.totalQuestions} ítem(s)</span>
                        <span className="text-[var(--app-success)] font-semibold">{sec.favorableCount} logro</span>
                        {sec.moderateCount > 0 && <span className="text-[var(--app-warning)] font-semibold">{sec.moderateCount} moderado</span>}
                        {sec.criticalCount > 0 && <span className="text-[var(--app-danger)] font-semibold">{sec.criticalCount} brecha</span>}
                        {sec.contextualCount > 0 && <span>{sec.contextualCount} contextual</span>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Top 5 Fortalezas vs Top 5 Brechas Prioritarias */}
              <div className="grid gap-3 lg:grid-cols-2">
                <div className="bi-detail-tile rounded-xl border p-3">
                  <div className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[var(--app-success)]">
                    Top {tpl.topStrengths.length} Fortalezas verificadas
                  </div>
                  <ul className="mt-2 space-y-2 text-xs">
                    {tpl.topStrengths.map((q) => (
                      <li key={q.key} className="flex items-start justify-between gap-2 border-b border-[var(--bi-border)] pb-1.5 last:border-0 last:pb-0">
                        <span className="leading-snug">
                          <strong>N.° {q.seq}:</strong> {q.questionText}
                        </span>
                        <span className="shrink-0 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-extrabold text-[var(--app-success)] tabular-nums">
                          {pctFmt.format(q.favorablePct ?? 0)}%
                        </span>
                      </li>
                    ))}
                    {!tpl.topStrengths.length && <li className="text-[11px] bi-muted">Sin ítems con logro alto en este corte.</li>}
                  </ul>
                </div>

                <div className="bi-detail-tile rounded-xl border p-3">
                  <div className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-[var(--app-danger)]">
                    Top {tpl.topGaps.length} Brechas / Alertas prioritarias
                  </div>
                  <ul className="mt-2 space-y-2 text-xs">
                    {tpl.topGaps.map((q) => (
                      <li key={q.key} className="flex items-start justify-between gap-2 border-b border-[var(--bi-border)] pb-1.5 last:border-0 last:pb-0">
                        <span className="leading-snug">
                          <strong>N.° {q.seq}:</strong> {q.questionText}
                        </span>
                        <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-extrabold tabular-nums ${q.assessment === "critico" ? "bg-red-500/15 text-[var(--app-danger)]" : "bg-amber-500/15 text-[var(--app-warning)]"}`}>
                          {pctFmt.format(q.favorablePct ?? 0)}%
                        </span>
                      </li>
                    ))}
                    {!tpl.topGaps.length && <li className="text-[11px] bi-muted">Sin brechas críticas ni moderadas detectadas.</li>}
                  </ul>
                </div>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* 5. Sección IV: Cobertura Territorial y Comparativa Territorial de Alertas */}
      <section className="bi-widget-card rounded-2xl border p-4 sm:p-5 space-y-4">
        <h3 className="text-xs font-extrabold uppercase tracking-[0.12em] bi-accent-text">
          IV. Cobertura territorial, evolución mensual y concentración de observaciones
        </h3>
        <div className="grid gap-4 md:grid-cols-3">
          {[
            { title: "Por Distrito", items: report.byDistrict.slice(0, 8) },
            { title: "Por Nivel Educativo", items: report.byLevel.slice(0, 8) },
            { title: "Por Mes de registro", items: report.byMonth.slice(0, 8) },
          ].map((block) => (
            <div key={block.title} className="bi-drawer-box rounded-xl border p-3">
              <div className="text-xs font-bold">{block.title}</div>
              <div className="mt-2.5 space-y-2">
                {block.items.map((item) => (
                  <div key={item.label} className="text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium" title={item.label}>{item.label}</span>
                      <span className="shrink-0 tabular-nums">
                        <strong>{numFmt.format(item.total)}</strong>{" "}
                        <span className="bi-muted">({pctFmt.format(item.cierrePct)}%)</span>
                      </span>
                    </div>
                    <div className="bi-kpi-bar mt-1 h-1.5 w-full overflow-hidden rounded-full">
                      <div className="bi-kpi-bar-fill h-full rounded-full" style={{ width: `${Math.min(100, item.sharePct)}%` }} />
                    </div>
                  </div>
                ))}
                {!block.items.length && <div className="text-[11px] bi-muted">Sin datos.</div>}
              </div>
            </div>
          ))}
        </div>

        {/* Cruce territorial de observaciones/alertas */}
        {contentAnalysis.institutionAlerts.length > 0 && (
          <div className="bi-drawer-box rounded-xl border p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold">Concentración de observaciones críticas por territorio y nivel</div>
                <div className="text-[11px] bi-muted">Permite priorizar distritos, niveles o REI donde se acumulan más hallazgos.</div>
              </div>
              <div className="bi-chart-switcher inline-flex rounded-lg border p-0.5 print:hidden">
                {(
                  [
                    ["district", "Por Distrito"],
                    ["level", "Por Nivel"],
                    ["rei", "Por REI"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={territorialTab === key}
                    onClick={() => setTerritorialTab(key)}
                    className={`bi-chart-switch-btn rounded-md px-2.5 py-1 text-[10px] font-bold ${territorialTab === key ? "is-active" : ""}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="bi-table-wrap mt-2.5 max-h-64 overflow-auto rounded-lg border">
              <table className="bi-pivot-table w-full min-w-[520px] text-left text-xs">
                <thead>
                  <tr>
                    <th className="bi-pivot-th px-3 py-2">{territorialTab === "district" ? "Distrito" : territorialTab === "level" ? "Nivel Educativo" : "REI"}</th>
                    <th className="bi-pivot-th px-2.5 py-2 text-right">Fichas</th>
                    <th className="bi-pivot-th px-2.5 py-2 text-right">Con alerta crít.</th>
                    <th className="bi-pivot-th px-2.5 py-2 text-right">% Con alerta</th>
                    <th className="bi-pivot-th px-2.5 py-2 text-right">Obs. críticas</th>
                    <th className="bi-pivot-th px-2.5 py-2 text-right">Obs. moderadas</th>
                    <th className="bi-pivot-th px-2.5 py-2 text-right">Prom. obs./IE</th>
                  </tr>
                </thead>
                <tbody>
                  {territorialRows.map((row) => (
                    <tr key={row.label} className="bi-pivot-tr">
                      <td className="bi-pivot-td px-3 py-2 font-semibold">{row.label}</td>
                      <td className="bi-pivot-td px-2.5 py-2 text-right tabular-nums">{numFmt.format(row.totalRuns)}</td>
                      <td className="bi-pivot-td px-2.5 py-2 text-right font-bold text-[var(--app-danger)] tabular-nums">{numFmt.format(row.runsWithCritical)}</td>
                      <td className="bi-pivot-td px-2.5 py-2 text-right font-semibold tabular-nums">{pctFmt.format(row.pctWithCritical)}%</td>
                      <td className="bi-pivot-td px-2.5 py-2 text-right tabular-nums">{numFmt.format(row.totalCriticalAlerts)}</td>
                      <td className="bi-pivot-td px-2.5 py-2 text-right tabular-nums">{numFmt.format(row.totalModerateAlerts)}</td>
                      <td className="bi-pivot-td px-2.5 py-2 text-right font-bold tabular-nums">{pctFmt.format(row.avgAlertsPerRun)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* 6. Sección V: Resultados por Preguntas con Interpretación Automática */}
      {includeQuestions && (
        <section className="bi-widget-card rounded-2xl border p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-[0.12em] bi-accent-text">
                V. Análisis e interpretación automática por pregunta ({report.questionInsights.length})
              </h3>
              <p className="mt-0.5 text-xs bi-muted">
                Ordenado por sección real de cada ficha. Clasifica desempeño (Logro/Sin alerta ≥80%, Moderado 50–79%, Brecha &lt;50%, Contextual).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              {availableSections.length > 1 && (
                <select
                  aria-label="Filtrar por sección de la ficha"
                  value={sectionFilter}
                  onChange={(e) => setSectionFilter(e.target.value)}
                  className="bi-field-input h-8 max-w-56 rounded-lg border px-2 text-xs"
                >
                  <option value="all">Todas las secciones ({availableSections.length})</option>
                  {availableSections.map((sec) => (
                    <option key={sec} value={sec}>{sec}</option>
                  ))}
                </select>
              )}
              <div className="relative w-52">
                <DashboardIcon name="search" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 bi-muted" />
                <input
                  type="text"
                  value={questionQuery}
                  onChange={(e) => setQuestionQuery(e.target.value)}
                  placeholder="Buscar ítem o pregunta..."
                  aria-label="Buscar pregunta en el informe"
                  className="bi-field-input h-8 w-full rounded-lg border pl-8 pr-7 text-xs"
                />
                {questionQuery && (
                  <button type="button" onClick={() => setQuestionQuery("")} aria-label="Limpiar búsqueda" className="absolute right-1.5 top-1/2 -translate-y-1/2 px-1 text-xs font-bold bi-muted">×</button>
                )}
              </div>
              <div className="bi-chart-switcher inline-flex flex-wrap rounded-lg border p-0.5">
                {(
                  [
                    ["all", `Todas (${questionCounts.all})`],
                    ["favorable", `Logro / Sin alerta (${questionCounts.favorable})`],
                    ["moderado", `Moderado (${questionCounts.moderado})`],
                    ["critico", `Brecha (${questionCounts.critico})`],
                    ...(questionCounts.informativo > 0 ? ([["informativo", `Contextual (${questionCounts.informativo})`]] as const) : []),
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={questionFilter === key}
                    onClick={() => setQuestionFilter(key)}
                    className={`bi-chart-switch-btn rounded-md px-2 py-1 text-[10px] font-bold ${questionFilter === key ? "is-active" : ""}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-3 max-h-[34rem] space-y-2.5 overflow-y-auto pr-1 print:max-h-none print:overflow-visible">
            {filteredQuestions.map(({ item: q, seq }) => {
              const axisNorm = q.axis.trim().toLocaleLowerCase("es");
              const showAxis = Boolean(axisNorm && axisNorm !== "respuesta" && axisNorm !== "general");
              return (
                <article key={q.key} className="bi-drawer-box rounded-xl border p-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.06em] bi-accent-text">
                        <span>{q.sectionTitle}</span>
                        {multipleTemplates && <span className="bi-muted">· {q.templateName}</span>}
                      </div>
                      <div className="mt-0.5 text-xs font-bold">
                        N.° {seq}: {q.questionText}
                      </div>
                      <div className="mt-0.5 text-[11px] bi-muted">
                        {showAxis ? `Eje: ${q.axis} · ` : ""}Base: {numFmt.format(q.totalResponses)} respuestas válidas
                      </div>
                    </div>
                    <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${assessmentBadgeClass(q.assessment)}`}>
                      {q.assessmentLabel}
                    </span>
                  </div>

                  <div className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {q.distribution.slice(0, 6).map((d) => (
                      <div key={d.label} className="bi-detail-tile rounded-lg border px-2.5 py-1.5 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-medium" title={d.label}>{d.label}</span>
                          <span className="shrink-0 font-bold tabular-nums">
                            {numFmt.format(d.value)} <span className="bi-accent-text">({pctFmt.format(d.percentage)}%)</span>
                          </span>
                        </div>
                        <div className="bi-kpi-bar mt-1 h-1.5 w-full overflow-hidden rounded-full">
                          <div className="bi-kpi-bar-fill h-full rounded-full" style={{ width: `${Math.min(100, d.percentage)}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>

                  <p className="mt-2.5 text-xs leading-5">
                    <strong className="bi-accent-text">Interpretación: </strong>
                    {q.interpretation}
                  </p>
                </article>
              );
            })}
            {!filteredQuestions.length && (
              <div className="rounded-xl border border-dashed py-8 text-center text-xs bi-muted">
                No hay preguntas que coincidan con el filtro seleccionado.
              </div>
            )}
          </div>
        </section>
      )}

      {/* 7. Sección VI (NUEVA): Listado Nominal de IIEE con Alertas / Observaciones */}
      {includeInstitutionAlerts && (
        <section className="bi-widget-card rounded-2xl border p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-[0.12em] bi-accent-text">
                VI. IIEE focalizadas con observaciones para seguimiento ({numFmt.format(filteredInstitutionAlerts.length)} de {numFmt.format(contentAnalysis.institutionAlerts.length)})
              </h3>
              <p className="mt-0.5 text-xs bi-muted">
                Identifica nominalmente qué instituciones educativas presentaron incumplimientos o alertas en la ficha, ordenadas de mayor a menor prioridad para oficios y visitas de verificación.
              </p>
            </div>
          </div>

          <div className="bi-drawer-box mt-3 grid gap-2.5 rounded-xl border p-3 sm:grid-cols-2 lg:grid-cols-4 print:hidden">
            <label className="block text-[11px] font-semibold bi-muted lg:col-span-2">
              Filtrar por observación específica
              <select
                value={alertQuestionFilter}
                onChange={(e) => { setAlertQuestionFilter(e.target.value); setShowAllAlertRows(false); }}
                className="bi-field-input mt-1 h-8 w-full rounded-lg border px-2 text-xs font-normal"
              >
                <option value="all">Todas las observaciones ({alertQuestionOptions.length} ítems)</option>
                {alertQuestionOptions.map((opt) => (
                  <option key={opt.questionId} value={opt.questionId}>
                    N.° {opt.seq} ({opt.count} IIEE · {opt.assessment === "critico" ? "Crítica" : "Moderada"}): {opt.text.slice(0, 75)}{opt.text.length > 75 ? "…" : ""}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-[11px] font-semibold bi-muted">
              Distrito
              <select
                value={alertDistrictFilter}
                onChange={(e) => { setAlertDistrictFilter(e.target.value); setShowAllAlertRows(false); }}
                className="bi-field-input mt-1 h-8 w-full rounded-lg border px-2 text-xs font-normal"
              >
                <option value="all">Todos los distritos</option>
                {alertDistrictOptions.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </label>

            <div className="flex flex-col justify-between gap-1.5">
              <label className="block text-[11px] font-semibold bi-muted">
                Buscar IE / Cód. Modular
                <input
                  type="text"
                  value={alertSearch}
                  onChange={(e) => setAlertSearch(e.target.value)}
                  placeholder="Ej. 1236, Ate, 0691881..."
                  className="bi-field-input mt-1 h-8 w-full rounded-lg border px-2.5 text-xs font-normal"
                />
              </label>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs print:hidden">
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
              <input
                type="checkbox"
                checked={alertOnlyCritical}
                onChange={(e) => setAlertOnlyCritical(e.target.checked)}
                className="h-4 w-4 accent-[var(--bi-accent)]"
              />
              <span>Mostrar solo IIEE con alertas críticas ({report.summary.runsWithCriticalAlerts})</span>
            </label>
            {(alertQuestionFilter !== "all" || alertDistrictFilter !== "all" || alertSearch || alertOnlyCritical) && (
              <button
                type="button"
                onClick={() => {
                  setAlertQuestionFilter("all");
                  setAlertDistrictFilter("all");
                  setAlertSearch("");
                  setAlertOnlyCritical(false);
                }}
                className="text-xs font-semibold underline underline-offset-4 bi-accent-text"
              >
                Limpiar filtros de IIEE
              </button>
            )}
          </div>

          <div className="bi-table-wrap mt-3 overflow-auto rounded-xl border">
            <table className="bi-pivot-table w-full min-w-[700px] text-left text-xs">
              <thead>
                <tr>
                  <th className="bi-pivot-th px-2.5 py-2">Institución Educativa</th>
                  <th className="bi-pivot-th px-2.5 py-2">Cód. Mod.</th>
                  <th className="bi-pivot-th px-2.5 py-2">Distrito / REI</th>
                  <th className="bi-pivot-th px-2.5 py-2 text-center">Crít.</th>
                  <th className="bi-pivot-th px-2.5 py-2 text-center">Mod.</th>
                  <th className="bi-pivot-th px-2.5 py-2">Observaciones prioritarias detectadas</th>
                </tr>
              </thead>
              <tbody>
                {(showAllAlertRows ? filteredInstitutionAlerts : filteredInstitutionAlerts.slice(0, 20)).map((ie) => (
                  <tr key={ie.runId} className="bi-pivot-tr">
                    <td className="bi-pivot-td px-2.5 py-2">
                      <div className="font-semibold">{ie.institucionName}</div>
                      <div className="text-[10px] bi-muted">{ie.nivel} · {dateFmt.format(new Date(ie.registeredAt))}</div>
                    </td>
                    <td className="bi-pivot-td px-2.5 py-2 tabular-nums">{ie.codigoModular}</td>
                    <td className="bi-pivot-td px-2.5 py-2">
                      <div>{ie.distrito}</div>
                      <div className="text-[10px] bi-muted">REI {ie.rei}</div>
                    </td>
                    <td className="bi-pivot-td px-2.5 py-2 text-center">
                      <span className={`inline-block min-w-[1.6rem] rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${ie.criticalCount > 0 ? "bg-red-500/15 text-[var(--app-danger)]" : "bi-muted"}`}>
                        {ie.criticalCount}
                      </span>
                    </td>
                    <td className="bi-pivot-td px-2.5 py-2 text-center">
                      <span className={`inline-block min-w-[1.6rem] rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${ie.moderateCount > 0 ? "bg-amber-500/15 text-[var(--app-warning)]" : "bi-muted"}`}>
                        {ie.moderateCount}
                      </span>
                    </td>
                    <td className="bi-pivot-td px-2.5 py-2">
                      <div className="space-y-1">
                        {ie.alerts.slice(0, 3).map((a) => (
                          <div key={a.questionId} className="text-[11px] leading-snug">
                            <span className={`mr-1 inline-block rounded px-1 text-[9px] font-bold uppercase ${a.assessment === "critico" ? "bg-red-500/15 text-[var(--app-danger)]" : "bg-amber-500/15 text-[var(--app-warning)]"}`}>
                              N.° {a.seq}
                            </span>
                            <span>{a.questionText.length > 90 ? `${a.questionText.slice(0, 89)}…` : a.questionText}</span>
                          </div>
                        ))}
                        {ie.alerts.length > 3 && (
                          <div className="text-[10px] font-semibold bi-muted">
                            + {ie.alerts.length - 3} observación(es) adicional(es) (ver completo en Excel/Word)
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {!filteredInstitutionAlerts.length && (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center bi-muted">
                      {enriching
                        ? "Cargando observaciones nominales por IE..."
                        : "No se encontraron instituciones educativas con alertas para los criterios seleccionados."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {filteredInstitutionAlerts.length > 20 && (
            <div className="mt-2.5 flex justify-center print:hidden">
              <button
                type="button"
                onClick={() => setShowAllAlertRows((v) => !v)}
                className="bi-chip-btn rounded-lg border px-3 py-1.5 text-xs font-semibold"
              >
                {showAllAlertRows
                  ? "Mostrar solo las primeras 20 IIEE"
                  : `Ver todas las ${numFmt.format(filteredInstitutionAlerts.length)} IIEE con observaciones`}
              </button>
            </div>
          )}
        </section>
      )}

      {/* 8. Sección VII: Interpretación Cualitativa, Logros, Dificultades y Recomendaciones (Editable) */}
      <section className="bi-widget-card rounded-2xl border p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-[0.12em] bi-accent-text">
              VII. Interpretación cualitativa, logros, dificultades y recomendaciones
            </h3>
            <p className="mt-0.5 text-xs bi-muted">
              El sistema pre-redacta este bloque integrando tus avances operativos, el índice de cumplimiento de la ficha, los bloques más fuertes/débiles y las IIEE focalizadas; puedes editarlo libremente antes de descargar.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setNarrative(report.defaultNarrative);
              setNarrativeEdited(false);
              onNotify("Redacción regenerada desde los datos actuales.");
            }}
            className="bi-chip-btn rounded-lg border px-3 py-1.5 text-xs font-semibold print:hidden"
          >
            Regenerar redacción automática
          </button>
        </div>

        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <label className="block text-[11px] font-bold bi-muted lg:col-span-2">
            Resumen e interpretación general
            <textarea
              rows={3}
              value={narrative.resumenGeneral}
              onChange={(e) => { setNarrative((c) => ({ ...c, resumenGeneral: e.target.value })); setNarrativeEdited(true); }}
              className="bi-field-input mt-1 w-full rounded-xl border p-3 text-xs font-normal leading-5"
            />
          </label>
          <label className="block text-[11px] font-bold bi-muted">
            Principales logros alcanzados
            <textarea
              rows={5}
              value={narrative.logros}
              onChange={(e) => { setNarrative((c) => ({ ...c, logros: e.target.value })); setNarrativeEdited(true); }}
              className="bi-field-input mt-1 w-full rounded-xl border p-3 text-xs font-normal leading-5"
            />
          </label>
          <label className="block text-[11px] font-bold bi-muted">
            Dificultades y brechas identificadas
            <textarea
              rows={5}
              value={narrative.dificultades}
              onChange={(e) => { setNarrative((c) => ({ ...c, dificultades: e.target.value })); setNarrativeEdited(true); }}
              className="bi-field-input mt-1 w-full rounded-xl border p-3 text-xs font-normal leading-5"
            />
          </label>
          <label className="block text-[11px] font-bold bi-muted lg:col-span-2">
            Recomendaciones y compromisos de mejora
            <textarea
              rows={4}
              value={narrative.recomendaciones}
              onChange={(e) => { setNarrative((c) => ({ ...c, recomendaciones: e.target.value })); setNarrativeEdited(true); }}
              className="bi-field-input mt-1 w-full rounded-xl border p-3 text-xs font-normal leading-5"
            />
          </label>
        </div>
      </section>

      {/* 9. Sección VIII: Vista previa del Anexo de IIEE Monitoreadas */}
      {includeAnnex && (
        <section className="bi-widget-card rounded-2xl border p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold uppercase tracking-[0.12em] bi-accent-text">
              VIII. Anexo — Instituciones educativas monitoreadas ({numFmt.format(report.detailRows.length)})
            </h3>
            <span className="text-[11px] bi-muted">
              Vista previa de los primeros {Math.min(15, report.detailRows.length)} registros (el PDF/Word/Excel incluye los {numFmt.format(report.detailRows.length)} completos).
            </span>
          </div>
          <div className="bi-table-wrap mt-3 overflow-auto rounded-xl border">
            <table className="bi-pivot-table w-full min-w-[660px] text-left text-xs">
              <thead>
                <tr>
                  <th className="bi-pivot-th px-2.5 py-2">Fecha</th>
                  <th className="bi-pivot-th px-2.5 py-2">Cód. Mod.</th>
                  <th className="bi-pivot-th px-2.5 py-2">Institución Educativa</th>
                  <th className="bi-pivot-th px-2.5 py-2">Nivel</th>
                  <th className="bi-pivot-th px-2.5 py-2">REI</th>
                  <th className="bi-pivot-th px-2.5 py-2">Distrito</th>
                  <th className="bi-pivot-th px-2.5 py-2">Ficha</th>
                  <th className="bi-pivot-th px-2.5 py-2">Estado</th>
                </tr>
              </thead>
              <tbody>
                {report.detailRows.slice(0, 15).map((r) => (
                  <tr key={r.run_id} className="bi-pivot-tr">
                    <td className="bi-pivot-td whitespace-nowrap px-2.5 py-2 tabular-nums">
                      {dateFmt.format(new Date(r.registered_at))}
                    </td>
                    <td className="bi-pivot-td px-2.5 py-2 tabular-nums">{r.codigo_modular ?? "—"}</td>
                    <td className="bi-pivot-td max-w-64 truncate px-2.5 py-2 font-medium" title={r.institucion_name}>{r.institucion_name || "Sin institución"}</td>
                    <td className="bi-pivot-td px-2.5 py-2">{r.nivel || "—"}</td>
                    <td className="bi-pivot-td px-2.5 py-2">{r.rei?.trim() || "Sin REI"}</td>
                    <td className="bi-pivot-td px-2.5 py-2">{r.distrito || "—"}</td>
                    <td className="bi-pivot-td max-w-52 truncate px-2.5 py-2" title={r.template_name}>{r.template_name}</td>
                    <td className="bi-pivot-td px-2.5 py-2">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${r.status === "final" ? "badge-green" : "badge-amber"}`}>
                        {r.status === "final" ? "Finalizada" : "En proceso"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
