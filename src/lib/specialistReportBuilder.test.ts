import { describe, expect, it } from "vitest";
import {
  buildSpecialistReport,
  interpretQuestionDistribution,
  isContextualQuestion,
  isInversePolarityQuestion,
} from "./specialistReportBuilder";
import type { MonitorDetailRow, QuestionDistribution } from "./analyticsReportsApi";

const ROWS: MonitorDetailRow[] = [
  {
    run_id: "r1",
    registered_at: "2026-10-05T10:00:00Z",
    status: "final",
    monitor_name: "ROXANA CHOQUEPATA",
    monitoreo_name: "Supervisión Cumplimiento Jornada Laboral",
    template_name: "Ficha Condiciones Operativas y Jornada Laboral",
    institucion_name: "IE 101",
    codigo_modular: "010101",
    codigo_local: "1001",
    rei: "01",
    nivel: "Primaria",
    distrito: "ATE",
  },
  {
    run_id: "r2",
    registered_at: "2026-10-18T15:30:00Z",
    status: "draft",
    monitor_name: "ROXANA CHOQUEPATA",
    monitoreo_name: "Supervisión Cumplimiento Jornada Laboral",
    template_name: "Ficha Condiciones Operativas y Jornada Laboral",
    institucion_name: "IE 102",
    codigo_modular: "010102",
    codigo_local: "1002",
    rei: "01",
    nivel: "Secundaria",
    distrito: "ATE",
  },
  {
    run_id: "r3",
    registered_at: "2026-11-04T09:15:00Z",
    status: "final",
    monitor_name: "ROXANA CHOQUEPATA",
    monitoreo_name: "Supervisión Saneamiento y Materiales",
    template_name: "Ficha PECOSA y Almacén",
    institucion_name: "IE 103",
    codigo_modular: "010103",
    codigo_local: "1003",
    rei: "02",
    nivel: "Primaria",
    distrito: "SANTA ANITA",
  },
];

const QUESTIONS: QuestionDistribution[] = [
  {
    question_id: "q1",
    question_text: "¿Cuenta con el PECOSA de entrega de materiales de la UGEL?",
    question_type: "yes_no",
    question_order: 1,
    axis: "respuesta",
    total: 10,
    distribution: [
      { label: "SI", value: 9, percentage: 90 },
      { label: "NO", value: 1, percentage: 10 },
    ],
  },
  {
    question_id: "q2",
    question_text: "¿La Institución Educativa cuenta actualmente con Consejo Directivo de APAFA vigente?",
    question_type: "yes_no",
    question_order: 2,
    axis: "respuesta",
    total: 10,
    distribution: [
      { label: "SI", value: 3, percentage: 30 },
      { label: "NO", value: 7, percentage: 70 },
    ],
  },
];

describe("specialistReportBuilder", () => {
  it("interpreta preguntas Si/No clasificando logro alto y brecha prioritaria con lenguaje ASGESE", () => {
    const high = interpretQuestionDistribution(QUESTIONS[0]);
    expect(high.assessment).toBe("favorable");
    expect(high.assessmentLabel).toBe("Logro alto");
    expect(high.interpretation).toContain("90");

    const critical = interpretQuestionDistribution(QUESTIONS[1]);
    expect(critical.assessment).toBe("critico");
    expect(critical.assessmentLabel).toBe("Brecha prioritaria");
    expect(critical.interpretation).toContain("30");
    expect(critical.interpretation).toContain("levantamiento de observaciones");
  });

  it("consolida avances por monitoreo, ficha, meta y borrador cualitativo ASGESE", () => {
    const report = buildSpecialistReport({
      rows: ROWS,
      questions: QUESTIONS,
      metaRows: [
        {
          monitoreo_id: "m1",
          monitoreo_name: "Supervisión Cumplimiento Jornada Laboral",
          user_id: "u1",
          meta_fichas: 4,
          subidas: 2,
          finalizadas: 1,
          excedentes: 0,
        },
      ],
      specialistLabel: "ROXANA CHOQUEPATA",
    });

    expect(report.summary.totalRuns).toBe(3);
    expect(report.summary.finalizedRuns).toBe(2);
    expect(report.summary.draftRuns).toBe(1);
    expect(report.summary.goalTotal).toBe(4);
    expect(report.summary.goalProgressPct).toBe(50);
    expect(report.summary.goalRemaining).toBe(2);

    expect(report.byMonitoring).toHaveLength(2);
    expect(report.byMonitoring[0]).toMatchObject({
      monitoreo: "Supervisión Cumplimiento Jornada Laboral",
      total: 2,
      finalizadas: 1,
      enProceso: 1,
      metaFichas: 4,
      metaCumplimientoPct: 25,
    });
    expect(report.byTemplate).toHaveLength(2);
    expect(report.questionInsights).toHaveLength(2);
    expect(report.defaultNarrative.resumenGeneral).toContain("ROXANA CHOQUEPATA");
    expect(report.defaultNarrative.resumenGeneral).toContain("gestión del servicio educativo");
    expect(report.defaultNarrative.logros).toContain("PECOSA");
    expect(report.defaultNarrative.dificultades).toContain("APAFA");
    expect(report.defaultNarrative.recomendaciones).toContain("APAFA");
  });

  it("reconoce preguntas de polaridad inversa y preguntas contextuales (quiosco/cafetería) sin marcar brechas falsas", () => {
    expect(isInversePolarityQuestion("¿Existen materiales guardados en almacén que ya deberían estar en uso?")).toBe(true);
    expect(isInversePolarityQuestion("¿Hay déficit (faltantes) de mobiliario escolar?")).toBe(true);
    expect(isInversePolarityQuestion("Hay excedentes de materiales sin reportar a la UGEL")).toBe(true);
    expect(isInversePolarityQuestion("El local presenta riesgo de filtración o robo")).toBe(true);
    expect(isInversePolarityQuestion("La IE cuenta con personal ocupante precario judicializado (), invadido () o concesionado ().")).toBe(true);
    expect(isInversePolarityQuestion("¿Durante la recepción del material identificó alguna irregularidad?")).toBe(true);
    expect(isInversePolarityQuestion("Los docentes no recibieron el material de enseñanza")).toBe(true);
    expect(isInversePolarityQuestion("No se ha distribuido el material de limpieza")).toBe(true);
    expect(isInversePolarityQuestion("Uso inadecuado de los materiales recibidos")).toBe(true);
    expect(isInversePolarityQuestion("¿La IE se encuentra ubicada en zona de quebrada y/o huayco?")).toBe(true);
    expect(isInversePolarityQuestion("¿Cuántos módulos prefabricados no se encuentran en Uso o declarados en riesgo?")).toBe(true);
    expect(isInversePolarityQuestion("¿Cuenta con plan de gestión del riesgo de desastres actualizado?")).toBe(false);
    expect(isContextualQuestion("La IE cuenta con quiosco () y/o cafetería () en funcionamiento")).toBe(true);
    expect(isContextualQuestion("¿La IE cuenta con módulos prefabricados?")).toBe(true);
    expect(isContextualQuestion("¿Cuántos módulos prefabricados no se encuentran en Uso o declarados en riesgo?")).toBe(false);
    expect(isContextualQuestion("¿En caso de NO contar con APAFA vigente ¿la IE implementó acciones de contingencia?")).toBe(true);

    const noStoredMaterials = interpretQuestionDistribution({
      question_id: "q-inv-1",
      question_text: "¿Existen materiales guardados en almacén que ya deberían estar en uso?",
      question_type: "yes_no",
      question_order: 3,
      axis: "respuesta",
      total: 100,
      distribution: [
        { label: "NO", value: 92, percentage: 92 },
        { label: "SI", value: 8, percentage: 8 },
      ],
    });
    expect(noStoredMaterials.assessment).toBe("favorable");
    expect(noStoredMaterials.assessmentLabel).toBe("Sin alerta");

    const highDeficit = interpretQuestionDistribution({
      question_id: "q-inv-2",
      question_text: "¿Hay déficit (faltantes) de carpetas en las aulas?",
      question_type: "yes_no",
      question_order: 4,
      axis: "respuesta",
      total: 50,
      distribution: [
        { label: "SI", value: 35, percentage: 70 },
        { label: "NO", value: 15, percentage: 30 },
      ],
    });
    expect(highDeficit.assessment).toBe("critico");
    expect(highDeficit.assessmentLabel).toBe("Alerta prioritaria");

    const kioskItem = interpretQuestionDistribution({
      question_id: "q-ctx-1",
      question_text: "La IE cuenta con quiosco () y/o cafetería () en funcionamiento",
      question_type: "yes_no",
      question_order: 1,
      axis: "respuesta",
      total: 100,
      distribution: [
        { label: "NO", value: 85, percentage: 85 },
        { label: "SI", value: 15, percentage: 15 },
      ],
    });
    expect(kioskItem.assessment).toBe("informativo");
    expect(kioskItem.assessmentLabel).toBe("Dato contextual");
  });

  it("diferencia ítems repetidos con el mismo número en recomendaciones usando numeración secuencial y texto de pregunta", () => {
    const duplicateOrderQuestions: QuestionDistribution[] = [
      {
        question_id: "qa",
        question_text: "¿Cuenta con Consejo Directivo de APAFA vigente?",
        question_type: "yes_no",
        question_order: 1,
        axis: "respuesta",
        total: 20,
        distribution: [
          { label: "SI", value: 4, percentage: 20 },
          { label: "NO", value: 16, percentage: 80 },
        ],
      },
      {
        question_id: "qb",
        question_text: "¿Registra actas del CONEI actualizadas?",
        question_type: "yes_no",
        question_order: 1,
        axis: "respuesta",
        total: 20,
        distribution: [
          { label: "SI", value: 5, percentage: 25 },
          { label: "NO", value: 15, percentage: 75 },
        ],
      },
    ];

    const report = buildSpecialistReport({ rows: ROWS, questions: duplicateOrderQuestions });
    expect(report.defaultNarrative.recomendaciones).not.toContain("(Ítem 1, Ítem 1)");
    expect(report.defaultNarrative.recomendaciones).toContain("N.° 1");
    expect(report.defaultNarrative.recomendaciones).toContain("N.° 2");
    expect(report.defaultNarrative.recomendaciones).toContain("APAFA");
    expect(report.defaultNarrative.recomendaciones).toContain("CONEI");
  });

  it("calcula índice de cumplimiento por ficha/sección, Top fortalezas vs brechas y listado nominal de IIEE con alertas", () => {
    const report = buildSpecialistReport({
      rows: ROWS,
      questions: [
        ...QUESTIONS,
        {
          question_id: "q3",
          question_text: "Existen materiales guardados en almacén que ya deberían estar en uso",
          question_type: "yes_no",
          question_order: 3,
          axis: "respuesta",
          total: 10,
          distribution: [
            { label: "SI", value: 6, percentage: 60 },
            { label: "NO", value: 4, percentage: 40 },
          ],
        },
      ],
      questionMeta: {
        q1: {
          questionId: "q1",
          templateId: "t1",
          templateName: "Ficha Condiciones Operativas y Jornada Laboral",
          sectionId: "s1",
          sectionTitle: "II. Recepción y Uso de Materiales",
          sectionOrder: 2,
          questionOrder: 1,
          globalOrder: 10,
        },
        q2: {
          questionId: "q2",
          templateId: "t1",
          templateName: "Ficha Condiciones Operativas y Jornada Laboral",
          sectionId: "s2",
          sectionTitle: "I. Instrumentos de Gestión y APAFA",
          sectionOrder: 1,
          questionOrder: 1,
          globalOrder: 1,
        },
        q3: {
          questionId: "q3",
          templateId: "t1",
          templateName: "Ficha Condiciones Operativas y Jornada Laboral",
          sectionId: "s1",
          sectionTitle: "II. Recepción y Uso de Materiales",
          sectionOrder: 2,
          questionOrder: 2,
          globalOrder: 11,
        },
      },
      alertAnswers: [
        { run_id: "r1", question_id: "q2", response_value: "NO" },
        { run_id: "r1", question_id: "q3", response_value: "SI" },
        { run_id: "r2", question_id: "q2", response_value: "NO" },
      ],
    });

    // Cumplimiento promedio: (90 + 30 + 40) / 3 = 53.3%
    expect(report.contentAnalysis.overallCompliancePct).toBe(53.3);
    expect(report.contentAnalysis.hasRealSections).toBe(true);
    expect(report.contentAnalysis.bySection).toHaveLength(2);
    // Ordenado por sectionOrder (s2=1 primero, s1=2 segundo)
    expect(report.contentAnalysis.bySection[0].sectionTitle).toBe("I. Instrumentos de Gestión y APAFA");
    expect(report.contentAnalysis.bySection[0].complianceAvgPct).toBe(30);
    expect(report.contentAnalysis.bySection[1].sectionTitle).toBe("II. Recepción y Uso de Materiales");
    expect(report.contentAnalysis.bySection[1].complianceAvgPct).toBe(65);

    expect(report.contentAnalysis.topStrengths).toHaveLength(1);
    expect(report.contentAnalysis.topGaps).toHaveLength(2);

    // IE r1 tiene 2 alertas críticas (q2=NO y q3=SI), IE r2 tiene 1 alerta crítica (q2=NO)
    expect(report.contentAnalysis.institutionAlerts).toHaveLength(2);
    expect(report.contentAnalysis.institutionAlerts[0]).toMatchObject({
      runId: "r1",
      institucionName: "IE 101",
      criticalCount: 2,
      totalAlerts: 2,
    });
    expect(report.contentAnalysis.institutionAlerts[1]).toMatchObject({
      runId: "r2",
      institucionName: "IE 102",
      criticalCount: 1,
    });
    expect(report.summary.runsWithCriticalAlerts).toBe(2);
    expect(report.contentAnalysis.territorialAlerts.byDistrict[0]).toMatchObject({
      label: "ATE",
      runsWithCritical: 2,
      totalCriticalAlerts: 3,
    });
  });
});
