import { supabase } from "./supabaseClient";
import type { QuestionStructureMeta, RunAlertAnswer } from "./specialistReportBuilder";

const CHUNK_SIZE = 120;
const PAGE_SIZE = 1000;
const MAX_ALERT_ROWS = 25_000;

const NORMAL_ALERT_VALUES = ["NO", "No", "no", "NO CUMPLE", "No cumple", "no cumple"];
const INVERSE_ALERT_VALUES = ["SI", "Sí", "Si", "si", "SÍ"];

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Carga la estructura real de las preguntas (ficha y sección a la que pertenecen)
 * directamente desde `form_question`, `form_section` y `form_template`.
 */
export async function loadQuestionStructureMeta(
  questionIds: string[],
  signal?: AbortSignal,
): Promise<Record<string, QuestionStructureMeta>> {
  const uniqueIds = Array.from(new Set(questionIds.filter(Boolean)));
  if (!uniqueIds.length) return {};

  try {
    type RawQuestion = {
      id: string;
      template_id: string | null;
      section_id: string | null;
      orden: number | null;
      orden_in_section: number | null;
    };
    const questions: RawQuestion[] = [];
    for (const batch of chunkArray(uniqueIds, CHUNK_SIZE)) {
      if (signal?.aborted) return {};
      const query = supabase
        .from("form_question")
        .select("id, template_id, section_id, orden, orden_in_section")
        .in("id", batch);
      const { data, error } = signal ? await query.abortSignal(signal) : await query;
      if (error || !data) continue;
      questions.push(...(data as RawQuestion[]));
    }
    if (!questions.length || signal?.aborted) return {};

    const templateIds = Array.from(
      new Set(questions.map((q) => q.template_id).filter((id): id is string => Boolean(id))),
    );
    const sectionIds = Array.from(
      new Set(questions.map((q) => q.section_id).filter((id): id is string => Boolean(id))),
    );

    const [templatesRes, sectionsRes] = await Promise.all([
      templateIds.length
        ? (() => {
            const q = supabase.from("form_template").select("id, titulo").in("id", templateIds);
            return signal ? q.abortSignal(signal) : q;
          })()
        : Promise.resolve({ data: [], error: null }),
      sectionIds.length
        ? (() => {
            const q = supabase.from("form_section").select("id, template_id, titulo, orden").in("id", sectionIds);
            return signal ? q.abortSignal(signal) : q;
          })()
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (signal?.aborted) return {};

    const templateById = new Map<string, string>();
    for (const row of (templatesRes.data ?? []) as Array<{ id: string; titulo: string | null }>) {
      if (row.id) templateById.set(row.id, (row.titulo ?? "").trim() || "Instrumento aplicado");
    }

    const sectionById = new Map<string, { title: string; order: number }>();
    for (const row of (sectionsRes.data ?? []) as Array<{ id: string; titulo: string | null; orden: number | null }>) {
      if (row.id) {
        sectionById.set(row.id, {
          title: (row.titulo ?? "").trim() || "Sección general",
          order: Number.isFinite(row.orden) ? Number(row.orden) : 999,
        });
      }
    }

    const out: Record<string, QuestionStructureMeta> = {};
    for (const q of questions) {
      const section = q.section_id ? sectionById.get(q.section_id) : undefined;
      out[q.id] = {
        questionId: q.id,
        templateId: q.template_id ?? "",
        templateName: (q.template_id ? templateById.get(q.template_id) : undefined) ?? "Instrumento aplicado",
        sectionId: q.section_id ?? null,
        sectionTitle: section?.title ?? "Sección general",
        sectionOrder: section?.order ?? 999,
        questionOrder: Number.isFinite(q.orden_in_section)
          ? Number(q.orden_in_section)
          : Number.isFinite(q.orden)
            ? Number(q.orden)
            : 999,
        globalOrder: Number.isFinite(q.orden) ? Number(q.orden) : 999,
      };
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Consulta en `form_answer` (tabla con RLS para usuarios autenticados e índice
 * `(question_id, run_id)`) las respuestas no conformes / con alerta de los ítems
 * clasificados como críticos o moderados.
 */
export async function loadRunAlertAnswers(params: {
  runIds: string[];
  alertQuestions: Array<{ questionId: string; isInverse: boolean }>;
  signal?: AbortSignal;
}): Promise<RunAlertAnswer[]> {
  const { runIds, alertQuestions, signal } = params;
  const uniqueRuns = Array.from(new Set(runIds.filter(Boolean)));
  if (!uniqueRuns.length || !alertQuestions.length) return [];

  const inverseByQuestionId = new Map<string, boolean>();
  for (const q of alertQuestions) {
    if (q.questionId) inverseByQuestionId.set(q.questionId, q.isInverse);
  }
  const allQuestionIds = Array.from(inverseByQuestionId.keys());
  if (!allQuestionIds.length) return [];

  const normalSet = new Set(NORMAL_ALERT_VALUES.map((v) => v.toLocaleLowerCase("es")));
  const inverseSet = new Set(INVERSE_ALERT_VALUES.map((v) => v.toLocaleLowerCase("es")));

  const results: RunAlertAnswer[] = [];

  try {
    // Dividimos por lotes pequeños de runs para mantener respuestas compactas y paginación estable
    for (const runBatch of chunkArray(uniqueRuns, 80)) {
      if (signal?.aborted || results.length >= MAX_ALERT_ROWS) break;
      for (let offset = 0; results.length < MAX_ALERT_ROWS; offset += PAGE_SIZE) {
        if (signal?.aborted) break;
        const query = supabase
          .from("form_answer")
          .select("run_id, question_id, value_json")
          .in("run_id", runBatch)
          .in("question_id", allQuestionIds)
          .order("run_id", { ascending: true })
          .order("question_id", { ascending: true })
          .range(offset, offset + PAGE_SIZE - 1);
        const { data, error } = signal ? await query.abortSignal(signal) : await query;
        if (error || !data) break;
        const rows = data as Array<{
          run_id: string | null;
          question_id: string | null;
          value_json: Record<string, unknown> | null;
        }>;
        for (const r of rows) {
          if (!r.run_id || !r.question_id || !r.value_json) continue;
          const rawVal = String(r.value_json.yn ?? r.value_json.option ?? "").trim();
          if (!rawVal) continue;
          const isInverse = inverseByQuestionId.get(r.question_id) ?? false;
          const norm = rawVal.toLocaleLowerCase("es");
          const matchesAlert = isInverse ? inverseSet.has(norm) : normalSet.has(norm);
          if (matchesAlert) {
            results.push({
              run_id: r.run_id,
              question_id: r.question_id,
              response_value: rawVal,
            });
          }
        }
        if (rows.length < PAGE_SIZE) break;
      }
    }
    return results;
  } catch {
    return [];
  }
}
