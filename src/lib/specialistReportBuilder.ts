import type { MonitorDetailRow, QuestionDistribution } from "./analyticsReportsApi";
import { aggregateSeries, computeBiKpis, normalizeDimensionValue } from "./biPivotEngine";

export type SpecialistMetaRow = {
  monitoreo_id: string;
  monitoreo_name?: string;
  user_id: string;
  meta_fichas: number;
  subidas: number;
  finalizadas: number;
  excedentes: number;
};

export type MonitoringSummaryRow = {
  monitoreo: string;
  total: number;
  finalizadas: number;
  enProceso: number;
  cierrePct: number;
  instituciones: number;
  fichasDistintas: number;
  firstDate: string;
  lastDate: string;
  metaFichas: number | null;
  metaCumplimientoPct: number | null;
};

export type TemplateSummaryRow = {
  monitoreo: string;
  ficha: string;
  total: number;
  finalizadas: number;
  enProceso: number;
  cierrePct: number;
  instituciones: number;
};

export type CoverageSummaryRow = {
  label: string;
  total: number;
  finalizadas: number;
  enProceso: number;
  cierrePct: number;
  sharePct: number;
  instituciones: number;
};

export type QuestionAssessmentLevel = "favorable" | "moderado" | "critico" | "informativo";

export type QuestionInsightRow = {
  key: string;
  order: number;
  questionText: string;
  questionType: string;
  axis: string;
  totalResponses: number;
  distribution: Array<{ label: string; value: number; percentage: number }>;
  topOption: { label: string; value: number; percentage: number } | null;
  secondOption: { label: string; value: number; percentage: number } | null;
  assessment: QuestionAssessmentLevel;
  assessmentLabel: string;
  interpretation: string;
};

export type EditableNarrativeDraft = {
  resumenGeneral: string;
  logros: string;
  dificultades: string;
  recomendaciones: string;
};

export type SpecialistReportMetadata = {
  reportNumber: string;
  reportTitle: string;
  recipient: string;
  specialistName: string;
  specialistRole: string;
  scopeSummary: string;
  generatedAt: Date;
};

export type SpecialistMonitoringReport = {
  summary: {
    totalRuns: number;
    finalizedRuns: number;
    draftRuns: number;
    completionRate: number;
    uniqueInstitutions: number;
    uniqueMonitors: number;
    uniqueMonitorings: number;
    uniqueTemplates: number;
    uniqueDistricts: number;
    uniqueReis: number;
    unlinkedCount: number;
    goalTotal: number | null;
    goalProgressPct: number | null;
    goalRemaining: number | null;
    goalSurplus: number | null;
    dateRangeLabel: string;
  };
  byMonitoring: MonitoringSummaryRow[];
  byTemplate: TemplateSummaryRow[];
  byDistrict: CoverageSummaryRow[];
  byRei: CoverageSummaryRow[];
  byLevel: CoverageSummaryRow[];
  byMonth: CoverageSummaryRow[];
  bySpecialist: CoverageSummaryRow[];
  questionInsights: QuestionInsightRow[];
  defaultNarrative: EditableNarrativeDraft;
  detailRows: MonitorDetailRow[];
};

const numFmt = new Intl.NumberFormat("es-PE");
const pctFmt = new Intl.NumberFormat("es-PE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const shortDateFmt = new Intl.DateTimeFormat("es-PE", { day: "2-digit", month: "short", year: "numeric" });

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "—";
  return shortDateFmt.format(parsed);
}

function normalizeLookup(text: string | null | undefined): string {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es")
    .trim();
}

function institutionKey(row: MonitorDetailRow): string | null {
  const cm = (row.codigo_modular ?? "").trim();
  if (cm) return `cm:${cm}`;
  const name = normalizeLookup(row.institucion_name);
  if (name && name !== "sin institucion") return `ie:${name}`;
  return null;
}

function isPositiveOption(label: string): boolean {
  const norm = normalizeLookup(label);
  return (
    norm === "si" ||
    norm === "cumple" ||
    norm === "logrado" ||
    norm === "destacado" ||
    norm === "satisfactorio" ||
    norm === "adecuado" ||
    norm === "si cumple" ||
    norm.startsWith("si ") ||
    norm.startsWith("si,")
  );
}

function isNegativeOption(label: string): boolean {
  const norm = normalizeLookup(label);
  return (
    norm === "no" ||
    norm === "no cumple" ||
    norm === "en inicio" ||
    norm === "inicio" ||
    norm === "insatisfactorio" ||
    norm === "inadecuado" ||
    norm.startsWith("no ") ||
    norm.startsWith("no,")
  );
}

/**
 * Detecta preguntas contextuales o condicionales de caracterización de la IE
 * (p. ej. quiosco/cafetería, módulos prefabricados, alquileres, revalidaciones o
 * preguntas condicionales "en caso de no contar...") cuya respuesta "NO" no
 * constituye un incumplimiento ni brecha normativa.
 */
export function isContextualQuestion(questionText: string): boolean {
  const norm = normalizeLookup(questionText);
  if (!norm) return false;
  // Si pregunta específicamente por riesgo/no uso de módulos, es de polaridad inversa (no contextual)
  if (/\b(declarados?\s+en\s+riesgo|no\s+se\s+encuentran\s+en\s+uso)\b/.test(norm)) {
    return false;
  }
  return /\b(quiosco|kiosco|cafeteria|comedor\s+escolar|turno\s+tarde|turno\s+noche|residencia\s+estudiantil|en\s+caso\s+de\s+no\s+contar|alquilado\s+y\/o\s+concesionado|concesionado\s+parte\s+de\s+su\s+infraestructura|prueba\s+de\s+ubicacion|convalidacion|revalidacion|modulos?\s+prefabricados?)\b/.test(
    norm,
  );
}

/**
 * Detecta preguntas formuladas en sentido inverso (donde responder "NO" representa
 * ausencia de problema/déficit y, por tanto, un resultado favorable).
 */
export function isInversePolarityQuestion(questionText: string): boolean {
  const norm = normalizeLookup(questionText);
  if (!norm) return false;
  // Casos explícitos de alerta/problema aunque usen "cuenta con" o "presenta"
  if (
    /\b(ocupante\s+precario|judicializad[oa]s?|invadid[oa]s?|en\s+litigio|invasion\s+de|guardad[oa]s?\s+en\s+almacen\s+que\s+ya\s+deberian|hay\s+deficit|existe\s+deficit|existen\s+faltantes|presenta\s+deficit|excedentes?.*sin\s+reportar|sin\s+reportar\s+a\s+la\s+ugel|presenta\s+riesgo|riesgo\s+de\s+filtracion|riesgo\s+de\s+robo|en\s+mal\s+estado|sin\s+distribuir|sin\s+entregar|cobros?\s+indebidos?|condicionamiento\s+de\s+matricula|identifico\s+alguna\s+irregularidad|material\s+danado|zona\s+de\s+quebrada|huayco|no\s+recibieron\s+el\s+material|no\s+se\s+ha\s+distribuido|no\s+se\s+encuentran\s+en\s+uso|declarados?\s+en\s+riesgo|uso\s+inadecuado)\b/.test(
      norm,
    )
  ) {
    return true;
  }
  // Preguntas positivas que mencionan planes/protocolos de prevención o atención no son inversas
  if (/\b(cuenta con|tiene|implementa|aplica|ejecuta|plan de gestion|protocolo|comite de gestion|previene|atiende)\b/.test(norm)) {
    return false;
  }
  return /^(?:¿\s*)?(?:existen|existe|hay|presenta|presentan|se\s+presenta|se\s+presentan|se\s+registra|se\s+registran|se\s+evidencia|se\s+evidencian|se\s+observa|se\s+observan|se\s+detecta|se\s+detectan|ocurren|ocurrio)\b.*\b(deficit|faltantes?|guardad[oa]s?\s+en\s+almacen|sin\s+uso|inconvenientes?|problemas?|retrasos?|demoras?|deterioro|mal\s+estado|danad[oa]s?|incumplimientos?|inasistencias?|tardanzas?|deficiencias?|desabastecimiento|sobrecarga|ausencia\s+de|falta\s+de|riesgos?)\b/.test(
    norm,
  );
}

/** Identifica los ejes temáticos propios de supervisión ASGESE presentes en las preguntas evaluadas. */
function detectAsgeseDomains(questions: QuestionInsightRow[]): string[] {
  const found = new Set<string>();
  for (const q of questions) {
    const norm = normalizeLookup(q.questionText);
    if (/\b(jornada\s+laboral|asistencia|biometrico|director|docentes?|auxiliares|administrativos|funciones|tardanza|inasistencia|plaza)\b/.test(norm)) {
      found.add("cumplimiento de jornada laboral y funciones del personal");
    }
    if (/\b(pecosa|materiales?|almacen|cuadernos?\s+de\s+trabajo|textos|excedentes?|deficit|faltantes|distribucion)\b/.test(norm)) {
      found.add("dotación, PECOSA y uso oportuno de materiales educativos");
    }
    if (/\b(local|infraestructura|filtracion|robo|ocupante\s+precario|judicializad|invadid|servicios?\s+basicos?|mobiliario|mantenimiento|seguridad|riesgo)\b/.test(norm)) {
      found.add("condiciones operativas, seguridad y saneamiento del local escolar");
    }
    if (/\b(apafa|conei|instrumentos?\s+de\s+gestion|pat\b|pei\b|ri\b|quiosco|cafeteria|matricula|recursos?\s+propios|libro\s+de\s+caja)\b/.test(norm)) {
      found.add("gestión institucional, normativa y órganos de participación (APAFA/CONEI)");
    }
  }
  return Array.from(found);
}

function shortenQuestionText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(" ");
  const safeCut = lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${safeCut.trimEnd()}…`;
}

function formatQuestionRef(item: QuestionInsightRow, seqIndex?: number, maxLen = 58): string {
  const axisClean =
    item.axis && normalizeLookup(item.axis) !== "respuesta" && normalizeLookup(item.axis) !== "general"
      ? `${item.axis} · `
      : "";
  const numLabel = seqIndex !== undefined ? `N.° ${seqIndex}` : `Ítem ${item.order}`;
  return `${axisClean}${numLabel} ("${shortenQuestionText(item.questionText, maxLen)}")`;
}

export function interpretQuestionDistribution(question: QuestionDistribution): QuestionInsightRow {
  const sorted = [...question.distribution].sort((a, b) => b.percentage - a.percentage || b.value - a.value);
  const topOption = sorted[0] ?? null;
  const secondOption = sorted[1] ?? null;

  if (!topOption || question.total <= 0) {
    return {
      key: `${question.question_id}::${question.axis}`,
      order: question.question_order,
      questionText: question.question_text,
      questionType: question.question_type,
      axis: question.axis,
      totalResponses: 0,
      distribution: sorted,
      topOption: null,
      secondOption: null,
      assessment: "informativo",
      assessmentLabel: "Sin datos",
      interpretation: "No se registraron respuestas válidas para este ítem en el corte evaluado.",
    };
  }

  const positive = sorted.find((opt) => isPositiveOption(opt.label));
  const negative = sorted.find((opt) => isNegativeOption(opt.label));
  const isYesNoLike = Boolean((positive && negative) || ((positive || negative) && sorted.length <= 3));
  const contextual = isYesNoLike && isContextualQuestion(question.question_text);
  const inverse = isYesNoLike && !contextual && isInversePolarityQuestion(question.question_text);

  let assessment: QuestionAssessmentLevel = "informativo";
  let assessmentLabel = "Descriptivo";
  let interpretation = "";

  if (contextual) {
    assessment = "informativo";
    assessmentLabel = "Dato contextual";
    interpretation = secondOption
      ? `Caracterización del servicio en las IIEE supervisadas: el ${pctFmt.format(topOption.percentage)}% (${numFmt.format(topOption.value)} de ${numFmt.format(question.total)}) registró "${topOption.label}" y el ${pctFmt.format(secondOption.percentage)}% (${numFmt.format(secondOption.value)}) registró "${secondOption.label}" (ítem informativo, no representa brecha normativa).`
      : `Caracterización registrada: el ${pctFmt.format(topOption.percentage)}% (${numFmt.format(topOption.value)}) corresponde a "${topOption.label}".`;
  } else if (isYesNoLike && inverse) {
    const noCount = negative ? negative.value : Math.max(0, question.total - (positive?.value ?? 0));
    const noPct = negative ? negative.percentage : Math.max(0, Number((100 - (positive?.percentage ?? 0)).toFixed(1)));
    const yesCount = positive ? positive.value : Math.max(0, question.total - noCount);
    const yesPct = positive ? positive.percentage : Math.max(0, Number((100 - noPct).toFixed(1)));
    const noLabel = negative?.label ?? "NO";
    const yesLabel = positive?.label ?? "SI";

    if (noPct >= 80) {
      assessment = "favorable";
      assessmentLabel = "Sin alerta";
      interpretation =
        yesCount > 0
          ? `Resultado favorable: el ${pctFmt.format(noPct)}% (${numFmt.format(noCount)} de ${numFmt.format(question.total)}) respondió "${noLabel}" (sin incidencia/déficit), frente a un ${pctFmt.format(yesPct)}% (${numFmt.format(yesCount)}) que reportó "${yesLabel}" para verificación puntual.`
          : `Sin alertas reportadas: el 100,0% (${numFmt.format(noCount)}) respondió "${noLabel}" en este indicador operativo.`;
    } else if (noPct >= 50) {
      assessment = "moderado";
      assessmentLabel = "Alerta moderada";
      interpretation = `Alerta moderada: el ${pctFmt.format(yesPct)}% (${numFmt.format(yesCount)} de ${numFmt.format(question.total)}) reportó "${yesLabel}" en este indicador de riesgo/déficit, mientras el ${pctFmt.format(noPct)}% (${numFmt.format(noCount)}) respondió "${noLabel}"; requiere seguimiento preventivo y levantamiento de observaciones.`;
    } else {
      assessment = "critico";
      assessmentLabel = "Alerta prioritaria";
      interpretation = `Situación crítica detectada: el ${pctFmt.format(yesPct)}% (${numFmt.format(yesCount)} de ${numFmt.format(question.total)}) reportó "${yesLabel}" en este indicador de déficit/incidencia (solo ${pctFmt.format(noPct)}% respondió "${noLabel}"); se recomienda medida correctiva prioritaria.`;
    }
  } else if (isYesNoLike && positive) {
    const posPct = positive.percentage;
    const negPct = negative ? negative.percentage : Math.max(0, Number((100 - posPct).toFixed(1)));
    const negCount = negative ? negative.value : Math.max(0, question.total - positive.value);

    if (posPct >= 80) {
      assessment = "favorable";
      assessmentLabel = "Logro alto";
      interpretation =
        negCount > 0
          ? `Resultado favorable: el ${pctFmt.format(posPct)}% (${numFmt.format(positive.value)} de ${numFmt.format(question.total)}) respondió "${positive.label}", evidenciando cumplimiento mayoritario; resta verificar y regularizar el ${pctFmt.format(negPct)}% (${numFmt.format(negCount)}).`
          : `Cumplimiento pleno: el 100,0% (${numFmt.format(positive.value)}) respondió "${positive.label}" en este indicador de gestión del servicio educativo.`;
    } else if (posPct >= 50) {
      assessment = "moderado";
      assessmentLabel = "Avance moderado";
      interpretation = `Cumplimiento intermedio: el ${pctFmt.format(posPct)}% (${numFmt.format(positive.value)}) respondió "${positive.label}", pero persiste una brecha del ${pctFmt.format(negPct)}% (${numFmt.format(negCount)}) que requiere seguimiento y asistencia técnica en gestión del servicio educativo.`;
    } else {
      assessment = "critico";
      assessmentLabel = "Brecha prioritaria";
      interpretation = `Aspecto crítico por atender: solo el ${pctFmt.format(posPct)}% (${numFmt.format(positive.value)}) alcanzó "${positive.label}" frente a un ${pctFmt.format(negPct)}% (${numFmt.format(negCount)}) sin cumplimiento; se recomienda acción correctiva prioritaria y seguimiento al levantamiento de observaciones.`;
    }
  } else {
    const hasHighConcentration = topOption.percentage >= 65;
    assessment = hasHighConcentration ? "favorable" : "informativo";
    assessmentLabel = hasHighConcentration ? "Tendencia marcada" : "Distribución mixta";
    interpretation = secondOption
      ? `Predomina "${topOption.label}" con ${pctFmt.format(topOption.percentage)}% (${numFmt.format(topOption.value)} resp.), seguido de "${secondOption.label}" con ${pctFmt.format(secondOption.percentage)}% (${numFmt.format(secondOption.value)} resp.) sobre ${numFmt.format(question.total)} respuestas válidas.`
      : `El ${pctFmt.format(topOption.percentage)}% (${numFmt.format(topOption.value)} resp.) corresponde a "${topOption.label}".`;
  }

  return {
    key: `${question.question_id}::${question.axis}`,
    order: question.question_order,
    questionText: question.question_text,
    questionType: question.question_type,
    axis: question.axis,
    totalResponses: question.total,
    distribution: sorted,
    topOption,
    secondOption,
    assessment,
    assessmentLabel,
    interpretation,
  };
}

function toCoverageRows(rows: MonitorDetailRow[], dimension: "distrito" | "rei" | "nivel" | "month" | "monitor_name"): CoverageSummaryRow[] {
  const sortBy = dimension === "month" || dimension === "rei" ? "label" : "desc";
  return aggregateSeries(rows, dimension, "total", sortBy, "all").map((item) => ({
    label: item.label,
    total: item.total,
    finalizadas: item.finalizada,
    enProceso: item.en_proceso,
    cierrePct: item.completionRate,
    sharePct: item.percentage,
    instituciones: item.institutions,
  }));
}

export function buildSpecialistReport(params: {
  rows: MonitorDetailRow[];
  questions: QuestionDistribution[];
  metaRows?: SpecialistMetaRow[];
  specialistLabel?: string;
}): SpecialistMonitoringReport {
  const { rows, questions, metaRows = [], specialistLabel } = params;
  const kpis = computeBiKpis(rows);

  // Rango temporal real de las fichas
  let minTs = Number.POSITIVE_INFINITY;
  let maxTs = Number.NEGATIVE_INFINITY;
  let minIso = "";
  let maxIso = "";
  for (const row of rows) {
    const ts = new Date(row.registered_at).getTime();
    if (!Number.isNaN(ts)) {
      if (ts < minTs) { minTs = ts; minIso = row.registered_at; }
      if (ts > maxTs) { maxTs = ts; maxIso = row.registered_at; }
    }
  }
  const dateRangeLabel =
    minIso && maxIso
      ? minIso.slice(0, 10) === maxIso.slice(0, 10)
        ? formatShortDate(minIso)
        : `${formatShortDate(minIso)} – ${formatShortDate(maxIso)}`
      : "Sin registros en el corte";

  // Mapa de metas por nombre normalizado de monitoreo
  const metaByMonitoringName = new Map<string, number>();
  let goalTotalAccumulator = 0;
  let hasGoal = false;
  for (const m of metaRows) {
    if (m.meta_fichas > 0) {
      hasGoal = true;
      goalTotalAccumulator += m.meta_fichas;
      if (m.monitoreo_name) {
        const key = normalizeLookup(m.monitoreo_name);
        metaByMonitoringName.set(key, (metaByMonitoringName.get(key) ?? 0) + m.meta_fichas);
      }
    }
  }

  // Agrupación por Monitoreo
  type MonAcc = {
    monitoreo: string;
    total: number;
    finalizadas: number;
    enProceso: number;
    instituciones: Set<string>;
    fichas: Set<string>;
    minTs: number;
    maxTs: number;
    minIso: string;
    maxIso: string;
  };
  const monMap = new Map<string, MonAcc>();
  type TplAcc = {
    monitoreo: string;
    ficha: string;
    total: number;
    finalizadas: number;
    enProceso: number;
    instituciones: Set<string>;
  };
  const tplMap = new Map<string, TplAcc>();

  for (const row of rows) {
    const mon = normalizeDimensionValue(row, "monitoreo_name");
    const ficha = normalizeDimensionValue(row, "template_name");
    const ie = institutionKey(row);
    const ts = new Date(row.registered_at).getTime();

    let mAcc = monMap.get(mon);
    if (!mAcc) {
      mAcc = {
        monitoreo: mon,
        total: 0,
        finalizadas: 0,
        enProceso: 0,
        instituciones: new Set(),
        fichas: new Set(),
        minTs: Number.POSITIVE_INFINITY,
        maxTs: Number.NEGATIVE_INFINITY,
        minIso: "",
        maxIso: "",
      };
      monMap.set(mon, mAcc);
    }
    mAcc.total += 1;
    if (row.status === "final") mAcc.finalizadas += 1;
    else mAcc.enProceso += 1;
    if (ie) mAcc.instituciones.add(ie);
    mAcc.fichas.add(ficha);
    if (!Number.isNaN(ts)) {
      if (ts < mAcc.minTs) { mAcc.minTs = ts; mAcc.minIso = row.registered_at; }
      if (ts > mAcc.maxTs) { mAcc.maxTs = ts; mAcc.maxIso = row.registered_at; }
    }

    const tplKey = `${mon}::${ficha}`;
    let tAcc = tplMap.get(tplKey);
    if (!tAcc) {
      tAcc = { monitoreo: mon, ficha, total: 0, finalizadas: 0, enProceso: 0, instituciones: new Set() };
      tplMap.set(tplKey, tAcc);
    }
    tAcc.total += 1;
    if (row.status === "final") tAcc.finalizadas += 1;
    else tAcc.enProceso += 1;
    if (ie) tAcc.instituciones.add(ie);
  }

  const byMonitoring: MonitoringSummaryRow[] = Array.from(monMap.values())
    .map((m) => {
      const meta = metaByMonitoringName.get(normalizeLookup(m.monitoreo)) ?? null;
      return {
        monitoreo: m.monitoreo,
        total: m.total,
        finalizadas: m.finalizadas,
        enProceso: m.enProceso,
        cierrePct: m.total > 0 ? Number(((m.finalizadas * 100) / m.total).toFixed(1)) : 0,
        instituciones: m.instituciones.size,
        fichasDistintas: m.fichas.size,
        firstDate: formatShortDate(m.minIso),
        lastDate: formatShortDate(m.maxIso),
        metaFichas: meta,
        metaCumplimientoPct: meta && meta > 0 ? Number(((m.finalizadas * 100) / meta).toFixed(1)) : null,
      };
    })
    .sort((a, b) => b.total - a.total || a.monitoreo.localeCompare(b.monitoreo, "es"));

  const byTemplate: TemplateSummaryRow[] = Array.from(tplMap.values())
    .map((t) => ({
      monitoreo: t.monitoreo,
      ficha: t.ficha,
      total: t.total,
      finalizadas: t.finalizadas,
      enProceso: t.enProceso,
      cierrePct: t.total > 0 ? Number(((t.finalizadas * 100) / t.total).toFixed(1)) : 0,
      instituciones: t.instituciones.size,
    }))
    .sort((a, b) => b.total - a.total || a.ficha.localeCompare(b.ficha, "es"));

  const byDistrict = toCoverageRows(rows, "distrito");
  const byRei = toCoverageRows(rows, "rei");
  const byLevel = toCoverageRows(rows, "nivel");
  const byMonth = toCoverageRows(rows, "month");
  const bySpecialist = toCoverageRows(rows, "monitor_name");

  const questionInsights = questions
    .map(interpretQuestionDistribution)
    .sort((a, b) => a.order - b.order || a.axis.localeCompare(b.axis, "es"));

  const goalTotal = hasGoal ? goalTotalAccumulator : null;
  const goalProgressPct = goalTotal && goalTotal > 0 ? Number(((kpis.finalized_runs * 100) / goalTotal).toFixed(1)) : null;
  const goalRemaining = goalTotal !== null ? Math.max(0, goalTotal - kpis.finalized_runs) : null;
  const goalSurplus = goalTotal !== null ? Math.max(0, kpis.finalized_runs - goalTotal) : null;

  const summary = {
    totalRuns: kpis.total_runs,
    finalizedRuns: kpis.finalized_runs,
    draftRuns: kpis.draft_runs,
    completionRate: kpis.completion_rate,
    uniqueInstitutions: kpis.institution_count,
    uniqueMonitors: kpis.monitor_count,
    uniqueMonitorings: byMonitoring.length,
    uniqueTemplates: byTemplate.length,
    uniqueDistricts: byDistrict.filter((d) => d.label !== "Sin distrito").length,
    uniqueReis: byRei.filter((r) => r.label !== "Sin REI").length,
    unlinkedCount: kpis.unlinked_count,
    goalTotal,
    goalProgressPct,
    goalRemaining,
    goalSurplus,
    dateRangeLabel,
  };

  const defaultNarrative = draftQualitativeNarrative({
    summary,
    byMonitoring,
    byDistrict,
    byRei,
    questionInsights,
    specialistLabel,
  });

  return {
    summary,
    byMonitoring,
    byTemplate,
    byDistrict,
    byRei,
    byLevel,
    byMonth,
    bySpecialist,
    questionInsights,
    defaultNarrative,
    detailRows: rows,
  };
}

function draftQualitativeNarrative(input: {
  summary: SpecialistMonitoringReport["summary"];
  byMonitoring: MonitoringSummaryRow[];
  byDistrict: CoverageSummaryRow[];
  byRei: CoverageSummaryRow[];
  questionInsights: QuestionInsightRow[];
  specialistLabel?: string;
}): EditableNarrativeDraft {
  const { summary, byMonitoring, byDistrict, byRei, questionInsights, specialistLabel } = input;
  if (summary.totalRuns === 0) {
    return {
      resumenGeneral: "No se registran fichas aplicadas en el periodo y criterios seleccionados.",
      logros: "• Sin registros para evaluar en el corte actual.",
      dificultades: "• Verificar los filtros de monitoreo, periodo o especialista seleccionados.",
      recomendaciones: "• Ampliar el periodo o seleccionar el monitoreo correspondiente antes de emitir el informe.",
    };
  }

  const actor = specialistLabel ? `a cargo de ${specialistLabel}` : "del Área de Supervisión y Gestión del Servicio Educativo (ASGESE)";
  const domains = detectAsgeseDomains(questionInsights);
  const domainsSentence =
    domains.length > 0
      ? ` La supervisión abarcó aspectos clave de gestión del servicio educativo como ${domains.slice(0, 3).join(", ")}.`
      : " La supervisión estuvo orientada a verificar las condiciones operativas, administrativas y normativas del servicio educativo.";
  const metaSentence =
    summary.goalTotal !== null && summary.goalProgressPct !== null
      ? ` Respecto a la meta asignada de ${numFmt.format(summary.goalTotal)} fichas, se alcanzó un cumplimiento del ${pctFmt.format(summary.goalProgressPct)}% (${summary.goalRemaining ? `pendientes ${numFmt.format(summary.goalRemaining)} fichas para completar la meta` : "meta alcanzada en su totalidad"}).`
      : "";

  const resumenGeneral = `Durante el periodo ${summary.dateRangeLabel}, las acciones de supervisión y gestión del servicio educativo ${actor} registraron un total de ${numFmt.format(summary.totalRuns)} fichas aplicadas en ${numFmt.format(summary.uniqueInstitutions)} instituciones educativas (${numFmt.format(summary.uniqueMonitorings)} monitoreo(s) y ${numFmt.format(summary.uniqueTemplates)} instrumento(s)), logrando ${numFmt.format(summary.finalizedRuns)} fichas finalizadas (${pctFmt.format(summary.completionRate)}% de cierre efectivo) y ${numFmt.format(summary.draftRuns)} en proceso.${domainsSentence}${metaSentence}`;

  const indexedInsights = questionInsights.map((q, idx) => ({ q, seq: idx + 1 }));

  const logrosList: string[] = [];
  if (summary.completionRate >= 75) {
    logrosList.push(`• Alto nivel de consolidación operativa: ${pctFmt.format(summary.completionRate)}% de las fichas de supervisión registradas (${numFmt.format(summary.finalizedRuns)}) se encuentran finalizadas y validadas en plataforma.`);
  }
  const topDistrict = byDistrict.find((d) => d.label !== "Sin distrito");
  if (topDistrict) {
    logrosList.push(`• Cobertura territorial destacada en ${topDistrict.label} con ${numFmt.format(topDistrict.total)} fichas aplicadas en ${numFmt.format(topDistrict.instituciones)} IIEE (${pctFmt.format(topDistrict.sharePct)}% del total).`);
  }
  const topMon = byMonitoring[0];
  if (topMon) {
    logrosList.push(`• Mayor despliegue en "${topMon.monitoreo}" con ${numFmt.format(topMon.total)} fichas (${pctFmt.format(topMon.cierrePct)}% de cierre) cubriendo ${numFmt.format(topMon.instituciones)} IIEE.`);
  }
  const strongItems = indexedInsights.filter(({ q }) => q.assessment === "favorable" && q.topOption).slice(0, 2);
  for (const { q, seq } of strongItems) {
    logrosList.push(`• Fortaleza verificada en ${formatQuestionRef(q, seq, 86)}: ${pctFmt.format(q.topOption!.percentage)}% en "${q.topOption!.label}".`);
  }
  if (!logrosList.length) {
    logrosList.push(`• Ejecución de ${numFmt.format(summary.totalRuns)} visitas de supervisión distribuidas en ${numFmt.format(summary.uniqueReis || 1)} REI y ${numFmt.format(summary.uniqueDistricts || 1)} distrito(s).`);
  }

  const dificultadesList: string[] = [];
  if (summary.draftRuns > 0) {
    dificultadesList.push(`• Se mantienen ${numFmt.format(summary.draftRuns)} fichas en estado "En proceso" (${pctFmt.format((summary.draftRuns * 100) / summary.totalRuns)}%), pendientes de verificación final y cierre en el sistema ASGESE.`);
  }
  if (summary.goalRemaining && summary.goalRemaining > 0) {
    dificultadesList.push(`• Brecha cuantitativa de ${numFmt.format(summary.goalRemaining)} fichas finalizadas para completar el 100% de la meta asignada (${numFmt.format(summary.goalTotal ?? 0)} fichas).`);
  }
  const criticalItems = indexedInsights.filter(({ q }) => q.assessment === "critico" || q.assessment === "moderado").slice(0, 3);
  for (const { q, seq } of criticalItems) {
    dificultadesList.push(`• Observación identificada en ${formatQuestionRef(q, seq, 82)}: ${q.interpretation}`);
  }
  if (summary.unlinkedCount > 0) {
    dificultadesList.push(`• ${numFmt.format(summary.unlinkedCount)} registro(s) requieren validación de código modular de la institución educativa.`);
  }
  if (!dificultadesList.length) {
    dificultadesList.push("• No se registraron observaciones críticas ni fichas pendientes de cierre en el corte evaluado.");
  }

  const recomendacionesList: string[] = [];
  if (summary.draftRuns > 0) {
    recomendacionesList.push(
      summary.draftRuns === 1
        ? "• Priorizar la revisión y el cierre oficial de la ficha de supervisión que permanece en proceso antes del corte de gestión."
        : `• Priorizar la revisión y el cierre oficial de las ${numFmt.format(summary.draftRuns)} fichas de supervisión que permanecen en proceso antes del corte de gestión.`,
    );
  }
  if (criticalItems.length > 0) {
    recomendacionesList.push(`• Programar seguimiento al levantamiento de observaciones y asistencia técnica en gestión del servicio educativo en los aspectos con menor cumplimiento: ${criticalItems.map(({ q, seq }) => formatQuestionRef(q, seq, 86)).join("; ")}.`);
  }
  const topRei = byRei.find((r) => r.label !== "Sin REI");
  recomendacionesList.push(
    topRei
      ? `• Socializar los resultados y actas de supervisión con los directivos de las IIEE monitoreadas (priorizando REI ${topRei.label} y distritos con mayor carga) para verificar el cumplimiento normativo y la mejora de las condiciones operativas.`
      : "• Socializar los resultados y actas de supervisión con los directivos de las IIEE monitoreadas para dar seguimiento a las medidas correctivas y compromisos operativos asumidos.",
  );
  if (summary.goalRemaining && summary.goalRemaining > 0) {
    recomendacionesList.push(`• Reprogramar el cronograma de visitas de supervisión en campo para cubrir las ${numFmt.format(summary.goalRemaining)} fichas faltantes respecto a la meta asignada en ASGESE.`);
  }

  return {
    resumenGeneral,
    logros: logrosList.join("\n"),
    dificultades: dificultadesList.join("\n"),
    recomendaciones: recomendacionesList.join("\n"),
  };
}
