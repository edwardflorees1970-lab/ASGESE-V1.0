import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import jsPDF from "jspdf";
import logoUrl from "../assets/ugel06_3.jpg";
import { useAuth } from "../app/AuthProvider";
import { supabase } from "../lib/supabaseClient";
import { canSeeAllRole, isAdminRole, roleLabel } from "../lib/roles";
import { useAppConfig } from "../app/AppConfigProvider";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { DataExportConsentDialog } from "../components/DataExportConsentDialog";
import { SignatureRequestModal } from "../components/SignatureRequestModal";
import { IconButton } from "../components/ui/IconButton";
import { normalizeHeaderConfig, type HeaderFieldDef } from "../lib/dynamicHeader";
import { groupMatrixCols, sectionRomanNumeral, buildTablaMatrizFlags } from "./GestionMonitoreos/helpers";
import {
  exportAnalyticsCsv,
  exportAnalyticsExcel,
  type AnalyticsColumn,
  type AnalyticsRow,
} from "../lib/analyticsExport";
import { deleteFormRunAtomic } from "../lib/formRunApi";
import { loadMonitoringRunCounts } from "../lib/monitoringRunCounts";

type RunRow = {
  id: string;
  status: string;
  created_by: string;
  created_at: string;
  updated_at?: string | null;
  is_test?: boolean | null;
  template_id?: string;
  institucion_educativa: string | null;
  docente: string | null;
  header_json?: Record<string, any> | null;
  footer_json?: Record<string, any> | null;
};

type ProfileRow = {
  id: string;
  role: "admin" | "user" | string;
  nombres: string | null;
  apellido_paterno: string | null;
  apellido_materno: string | null;
  correo: string | null;
  email: string | null;
};

type FichaRow = {
  id: string;
  codigo: string;
  monitoreo_id: string;
  titulo?: string | null;
  form_template_id?: string | null;
};

type TemplateRow = {
  id: string;
  titulo: string;
  codigo: string;
};

type MonitoreoRow = {
  id: string;
  codigo: string;
  nombre: string;
  anio: number;
  is_active: boolean;
  descripcion?: string | null;
  fecha_fin?: string | null;
};

type PendingExport =
  | { action: "report"; kind: "csv" | "xlsx"; label: string }
  | { action: "run_pdf"; kind: "pdf"; label: string; run: RunRow };

function cls(...xs: Array<string | false | null | undefined>) {
  return xs.filter(Boolean).join(" ");
}

function fmtDateShort(iso: string) {
  try {
    return new Intl.DateTimeFormat("es-PE", {
      dateStyle: "short",
      timeStyle: "short",
      timeZone: "America/Lima",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatDateOnly(date?: string | null) {
  if (!date) return "Sin fecha fin";
  const [y, m, d] = date.split("-");
  if (!y || !m || !d) return date;
  return `${d}/${m}/${y}`;
}

function daysFromTodayLocal(date?: string | null) {
  if (!date) return null;
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) return null;
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

function isMonitoreoExpiredLocal(date?: string | null) {
  const days = daysFromTodayLocal(date);
  return days !== null && days < 0;
}

function temporalLabel(date?: string | null) {
  const days = daysFromTodayLocal(date);
  if (days == null) return "Sin fecha de vencimiento";
  if (days < 0) return `Vencido hace ${Math.abs(days)} días`;
  if (days === 0) return "Vence hoy";
  return `Faltan ${days} días`;
}

function statusLabel(s: string) {
  if (s === "borrador") return "borrador";
  if (s === "draft") return "borrador";
  return s;
}

function IconEdit() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
      <path d="M3.5 13.5V16.5H6.5L15 8L12 5L3.5 13.5Z" />
      <path d="M11.5 5.5L14.5 8.5" />
    </svg>
  );
}

function IconTrash() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
      <path d="M4.5 6H15.5" />
      <path d="M7 6V4.5H13V6" />
      <path d="M6.5 6L7.2 15.5H12.8L13.5 6" />
    </svg>
  );
}

function IconPdf() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
      <path d="M6 2.5H11L15 6.5V17.5H6Z" />
      <path d="M11 2.5V6.5H15" />
      <path d="M7.5 13H12.5" />
      <path d="M7.5 10.5H11.5" />
    </svg>
  );
}

function IconEye() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
      <path d="M2.2 10C3.9 6.9 6.6 5.3 10 5.3C13.4 5.3 16.1 6.9 17.8 10C16.1 13.1 13.4 14.7 10 14.7C6.6 14.7 3.9 13.1 2.2 10Z" />
      <circle cx="10" cy="10" r="2.5" />
    </svg>
  );
}

function IconReport() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" aria-hidden="true">
      <path d="M5 19V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2Z" />
      <path d="M14 3v5h5" />
      <path d="M8.5 16v-3M12 16V9.5M15.5 16v-5" />
    </svg>
  );
}

function IconCalendar() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4" aria-hidden="true">
      <path d="M7 3v4M17 3v4M4 9h16" />
      <rect x="4" y="5" width="16" height="16" rx="2.5" />
    </svg>
  );
}

function IconArrow() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="agebre-action-icon h-4 w-4" aria-hidden="true">
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  );
}

function IconInfo() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 10.8v5" />
      <path d="M12 7.5h.01" />
    </svg>
  );
}

function IconSearch() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </svg>
  );
}

function IconClose() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function IconDownload() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4" aria-hidden="true">
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 20h14" />
    </svg>
  );
}

function IconFinalize() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
      <circle cx="10" cy="10" r="7" />
      <path d="M7 10.2L9.2 12.4L13.2 8.4" />
    </svg>
  );
}

function parseDateValue(value: unknown) {
  if (!value) return null;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseDateOnlyValue(value: unknown) {
  if (!value) return null;
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return parseDateValue(value);
  const [, year, month, day] = match;
  return new Date(Number(year), Number(month) - 1, Number(day), 12);
}

function jsonText(value: unknown) {
  if (value == null) return "";
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function answerPrimary(value: any) {
  if (!value || typeof value !== "object") return "";
  if (value.option != null && value.option !== "") return String(value.option);
  if (Array.isArray(value.options) && value.options.length) return value.options.join(" | ");
  if (value.yn != null && value.yn !== "") return String(value.yn);
  if (value.text != null && value.text !== "") return String(value.text);
  if (value.number != null && value.number !== "") return String(value.number);
  if (value.fileName != null && value.fileName !== "") return String(value.fileName);
  return "";
}

function IconSignature() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
      <path d="M3 15.5C4.5 13.5 5.5 16.5 7 14.5C8.5 12.5 8.5 16 10 14C11.5 12 11.8 15.5 13.5 13" />
      <path d="M13.5 9.5L16 7C16.6 6.4 16.6 5.4 16 4.8C15.4 4.2 14.4 4.2 13.8 4.8L11.3 7.3L10.7 9.8L13.5 9.5Z" />
    </svg>
  );
}

function IconDraft() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
      <path d="M4 10A6 6 0 1 0 6 5.5" />
      <path d="M4 4.5V7.5H7" />
    </svg>
  );
}

function ActionIconButton({
  title,
  onClick,
  children,
  danger = false,
  disabled = false,
}: {
  title: string;
  onClick: () => void;
  children: ReactNode;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <IconButton
      label={title}
      onClick={onClick}
      disabled={disabled}
      tone={danger ? "danger" : "neutral"}
      className={disabled ? "opacity-50" : undefined}
    >
      {children}
    </IconButton>
  );
}

function getCreatorName(creator?: ProfileRow) {
  return (
    [creator?.apellido_paterno, creator?.apellido_materno, creator?.nombres]
      .filter(Boolean)
      .join(" ")
      .trim() ||
    creator?.correo ||
    creator?.email ||
    "Usuario"
  );
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function toDataUrl(img: HTMLImageElement): string {
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.drawImage(img, 0, 0);
  return canvas.toDataURL("image/png");
}

function RunSummary({
  monitoreado,
  institucion,
}: {
  monitoreado: string;
  institucion: string;
}) {
  return (
    <div className="text-xs text-white/50 leading-4">
      <div>Monitoreado: {monitoreado}</div>
      <div>Institucion: {institucion}</div>
    </div>
  );
}

export function ReportesPage() {
  const nav = useNavigate();
  const { user, profile } = useAuth();
  const { isTestMode } = useAppConfig();
  const role = profile?.role;
  const isAdmin = isAdminRole(role);
  const canSeeAll = canSeeAllRole(role);
  const isResponsableCdd = role === "responsable_cdd";

  const now = new Date();
  const [year, setYear] = useState(String(now.getFullYear()));
  const [selectedFicha, setSelectedFicha] = useState("ALL");
  const [selectedMonitoreo, setSelectedMonitoreo] = useState("");
  const [status, setStatus] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [monitorQuery, setMonitorQuery] = useState("");
  const [colegioQuery, setColegioQuery] = useState("");
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [monitoreoSearch, setMonitoreoSearch] = useState("");
  const [monitoreoPageSize, setMonitoreoPageSize] = useState(10);
  const [monitoreoPage, setMonitoreoPage] = useState(1);

  const [years, setYears] = useState<string[]>([]);
  const [monitoreos, setMonitoreos] = useState<MonitoreoRow[]>([]);
  const [monitoreoRunCounts, setMonitoreoRunCounts] = useState<Record<string, number>>({});
  const [monitoreoFichas, setMonitoreoFichas] = useState<FichaRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<"csv" | "xlsx" | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "err"; msg: string } | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [confirmDeleteRun, setConfirmDeleteRun] = useState<RunRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null);
  const [previewPdfTitle, setPreviewPdfTitle] = useState("");
  const [reportMonitoreoModal, setReportMonitoreoModal] = useState<MonitoreoRow | null>(null);
  const [signatureModalRun, setSignatureModalRun] = useState<RunRow | null>(null);
  const [pendingExport, setPendingExport] = useState<PendingExport | null>(null);

  const [runs, setRuns] = useState<RunRow[]>([]);
  const [crossDeviceFlags, setCrossDeviceFlags] = useState<Set<string>>(new Set());
  const [profiles, setProfiles] = useState<Record<string, ProfileRow>>({});
  const [fichasByTemplate, setFichasByTemplate] = useState<Record<string, FichaRow>>({});
  const [templates, setTemplates] = useState<Record<string, TemplateRow>>({});
  const [monById, setMonById] = useState<Record<string, MonitoreoRow>>({});

  // Años disponibles
  useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await supabase
        .from("monitoreo_catalog")
        .select("anio")
        .order("anio", { ascending: false });
      if (!alive) return;
      const uniq = Array.from(new Set((data ?? []).map((x: any) => String(x.anio))));
      setYears(uniq);
      if (uniq.length) setYear((current) => uniq.includes(current) ? current : uniq[0]);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Monitoreos por año
  useEffect(() => {
    let alive = true;
    (async () => {
      let query = supabase
        .from("monitoreo_catalog")
        .select("id, codigo, nombre, anio, is_active, solicitud_id, descripcion, fecha_fin")
        .eq("anio", Number(year))
        .eq("is_active", true)
        .eq("is_test", isTestMode)
        .order("nombre", { ascending: true });

      if (isResponsableCdd && user?.id) {
        const [{ data: asigData }, { data: solData }] = await Promise.all([
          supabase
            .from("monitoreo_asignacion")
            .select("monitoreo_id")
            .eq("user_id", user.id),
          supabase
            .from("monitoreo_solicitud")
            .select("id")
            .eq("cdd", true),
        ]);

        const assignedIds = Array.from(new Set((asigData ?? []).map((r: any) => r.monitoreo_id).filter(Boolean)));
        const cddSolicitudIds = Array.from(new Set((solData ?? []).map((r: any) => r.id).filter(Boolean)));
        if (!assignedIds.length || !cddSolicitudIds.length) {
          if (!alive) return;
          setMonitoreos([]);
          if (selectedMonitoreo) setSelectedMonitoreo("");
          return;
        }
        query = query.in("id", assignedIds).in("solicitud_id", cddSolicitudIds);
      }

      const { data } = await query;
      if (!alive) return;
      setMonitoreos((data ?? []) as MonitoreoRow[]);
      if (selectedMonitoreo && !(data ?? []).some((m: any) => m.codigo === selectedMonitoreo)) {
        setSelectedMonitoreo("");
      }
    })();
    return () => {
      alive = false;
    };
  }, [year, selectedMonitoreo, isResponsableCdd, user?.id, isTestMode]);

  useEffect(() => {
    let alive = true;
    const ids = monitoreos.map((item) => item.id);
    if (!ids.length) {
      setMonitoreoRunCounts({});
      return;
    }
    loadMonitoringRunCounts(ids, isTestMode)
      .then((counts) => {
        if (alive) setMonitoreoRunCounts(counts);
      })
      .catch((cause) => {
        if (!alive) return;
        console.warn("No se pudieron cargar los conteos de fichas:", cause);
        setMonitoreoRunCounts({});
      });
    return () => {
      alive = false;
    };
  }, [monitoreos, isTestMode]);

  // Carga principal
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setLoading(true);
        setErr(null);

        if (!user?.id) {
          setRuns([]);
          setProfiles({});
          setFichasByTemplate({});
          setMonById({});
          setLoading(false);
          return;
        }
        if (!selectedMonitoreo) {
          setRuns([]);
          setProfiles({});
          setFichasByTemplate({});
          setTemplates({});
          setMonById({});
          setLoading(false);
          return;
        }

        const y = Number(year);
        const start = new Date(y, 0, 1);
        const end = new Date(y + 1, 0, 1);

        let templateIdsByMon: string[] | null = null;
        const mon = monitoreos.find((x) => x.codigo === selectedMonitoreo);
        if (mon?.id) {
          const { data: fichasData, error: fichasErr } = await supabase
            .from("ficha_catalog")
            .select("id, codigo, monitoreo_id, form_template_id")
            .eq("monitoreo_id", mon.id);
          if (fichasErr) throw new Error(fichasErr.message);
          const fichasRows = ((fichasData ?? []) as FichaRow[]).filter((f) =>
            selectedFicha === "ALL" ? true : f.form_template_id === selectedFicha
          );
          templateIdsByMon = fichasRows
            .map((f: any) => f.form_template_id)
            .filter(Boolean);
        } else {
          templateIdsByMon = [];
        }

        let roleUserIds: string[] | null = null;
        if (canSeeAll && roleFilter !== "ALL") {
          const { data: roleUsers, error: roleErr } = await supabase
            .from("profiles")
            .select("id, role")
            .eq("role", roleFilter);
          if (roleErr) throw new Error(roleErr.message);
          roleUserIds = (roleUsers ?? []).map((u: any) => u.id);
        }

        let formQuery = supabase
          .from("form_run")
          .select("id, status, created_by, created_at, updated_at, is_test, template_id, header_json, footer_json")
          .gte("created_at", start.toISOString())
          .lt("created_at", end.toISOString())
          .order("created_at", { ascending: false })
          .eq("is_test", isTestMode);

        if (!canSeeAll) {
          formQuery = formQuery.eq("created_by", user.id);
        } else if (roleUserIds) {
          if (!roleUserIds.length) {
            if (!alive) return;
            setRuns([]);
            setProfiles({});
            setFichasByTemplate({});
            setTemplates({});
            setMonById({});
            setLoading(false);
            return;
          }
          formQuery = formQuery.in("created_by", roleUserIds);
        }

        if (status === "ALL") {
          formQuery = formQuery.neq("status", "borrador");
        } else {
          formQuery = formQuery.eq("status", status);
        }

        if (templateIdsByMon) {
          if (!templateIdsByMon.length) {
            if (!alive) return;
            setRuns([]);
            setProfiles({});
            setFichasByTemplate({});
            setTemplates({});
            setMonById({});
            setLoading(false);
            return;
          }
          formQuery = formQuery.in("template_id", templateIdsByMon);
        }

        const { data: formData, error: formErr } = await formQuery;
        if (formErr) throw new Error(formErr.message);
        const dynRuns: RunRow[] = (formData ?? []).map((r: any) => ({
          id: r.id,
          status: r.status,
          created_by: r.created_by,
          created_at: r.created_at,
          updated_at: r.updated_at,
          is_test: r.is_test,
          template_id: r.template_id,
          institucion_educativa: r.header_json?.institucion ?? null,
          docente: r.header_json?.monitoreado ?? null,
          header_json: r.header_json ?? {},
          footer_json: r.footer_json ?? {},
        }));

        const runRows = [...dynRuns].sort((a, b) =>
          String(b.created_at).localeCompare(String(a.created_at))
        );
        if (!alive) return;
        setRuns(runRows);

        const templateIdSet = Array.from(new Set(dynRuns.map((r) => r.template_id).filter(Boolean) as string[]));
        if (templateIdSet.length) {
          const { data: tData, error: tErr } = await supabase
            .from("form_template")
            .select("id, titulo, codigo")
            .in("id", templateIdSet);
          if (tErr) throw new Error(tErr.message);
          const tMap: Record<string, TemplateRow> = {};
          (tData ?? []).forEach((t: any) => (tMap[t.id] = t));
          setTemplates(tMap);

          const { data: fTplData, error: fTplErr } = await supabase
            .from("ficha_catalog")
            .select("id, codigo, monitoreo_id, form_template_id")
            .in("form_template_id", templateIdSet);
          if (fTplErr) throw new Error(fTplErr.message);
          const fByTpl: Record<string, FichaRow> = {};
          (fTplData ?? []).forEach((f: any) => {
            if (f.form_template_id) fByTpl[f.form_template_id] = f;
          });
          setFichasByTemplate((prev) => ({ ...prev, ...fByTpl }));

          const monIdSet = Array.from(
            new Set((fTplData ?? []).map((f: any) => f.monitoreo_id))
          );
          if (monIdSet.length) {
            const { data: mData, error: mErr } = await supabase
              .from("monitoreo_catalog")
              .select("id, codigo, nombre, anio, is_active")
              .in("id", monIdSet);
            if (mErr) throw new Error(mErr.message);
            const mMap: Record<string, MonitoreoRow> = {};
            (mData ?? []).forEach((m: any) => (mMap[m.id] = m));
            setMonById((prev) => ({ ...prev, ...mMap }));
          }
        } else {
          setTemplates({});
        }

        const userIds = Array.from(new Set(runRows.map((r) => r.created_by)));
        if (userIds.length) {
          const { data: pData, error: pErr } = await supabase
            .from("profiles")
            .select("id, role, nombres, apellido_paterno, apellido_materno, correo, email")
            .in("id", userIds);
          if (pErr) throw new Error(pErr.message);
          const pMap: Record<string, ProfileRow> = {};
          (pData ?? []).forEach((p: any) => (pMap[p.id] = p));
          setProfiles(pMap);
        } else {
          setProfiles({});
        }
      } catch (e: any) {
        if (!alive) return;
        setErr(e?.message || "No se pudo cargar reportes.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [year, selectedFicha, selectedMonitoreo, status, roleFilter, monitoreos, user?.id, canSeeAll, isTestMode]);

  const runIdsKey = runs.map((r) => r.id).join(",");
  useEffect(() => {
    if (!runs.length) {
      setCrossDeviceFlags(new Set());
      return;
    }
    let alive = true;
    (async () => {
      const { data } = await supabase.rpc("firma_cross_device_flags", { p_run_ids: runs.map((r) => r.id) });
      if (!alive) return;
      setCrossDeviceFlags(new Set((data ?? []) as string[]));
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runIdsKey]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    return () => {
      if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl);
    };
  }, [previewPdfUrl]);

  const visibleRuns = useMemo(() => {
    const monitorTerm = monitorQuery.trim().toLowerCase();
    const colegioTerm = colegioQuery.trim().toLowerCase();
    return runs.filter((r) => {
      const creatorName = getCreatorName(profiles[r.created_by]).toLowerCase();
      const ieName = (r.institucion_educativa || "").toLowerCase();
      if (monitorTerm && !creatorName.includes(monitorTerm)) return false;
      if (colegioTerm && !ieName.includes(colegioTerm)) return false;
      return true;
    });
  }, [runs, profiles, monitorQuery, colegioQuery]);

  const totalPages = useMemo(
    () => Math.max(1, Math.ceil(visibleRuns.length / pageSize)),
    [visibleRuns.length, pageSize]
  );

  const pagedRuns = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return visibleRuns.slice(start, start + pageSize);
  }, [visibleRuns, currentPage, pageSize]);

  const pageStart = visibleRuns.length ? (currentPage - 1) * pageSize + 1 : 0;
  const pageEnd = Math.min(currentPage * pageSize, visibleRuns.length);

  useEffect(() => {
    setCurrentPage(1);
  }, [year, selectedFicha, selectedMonitoreo, status, roleFilter, monitorQuery, colegioQuery]);

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  const selectedMonitoreoRow = useMemo(
    () => monitoreos.find((m) => m.codigo === selectedMonitoreo) ?? null,
    [monitoreos, selectedMonitoreo]
  );

  const filteredMonitoreos = useMemo(() => {
    const term = monitoreoSearch.trim().toLowerCase();
    if (!term) return monitoreos;
    return monitoreos.filter((m) => m.nombre.toLowerCase().includes(term));
  }, [monitoreos, monitoreoSearch]);

  const monitoreoTotalPages = Math.max(1, Math.ceil(filteredMonitoreos.length / monitoreoPageSize));
  const monitoreoPageSafe = Math.min(monitoreoPage, monitoreoTotalPages);
  const monitoreoStart = filteredMonitoreos.length ? (monitoreoPageSafe - 1) * monitoreoPageSize + 1 : 0;
  const monitoreoEnd = Math.min(monitoreoPageSafe * monitoreoPageSize, filteredMonitoreos.length);
  const pagedMonitoreos = useMemo(() => {
    const start = (monitoreoPageSafe - 1) * monitoreoPageSize;
    return filteredMonitoreos.slice(start, start + monitoreoPageSize);
  }, [filteredMonitoreos, monitoreoPageSafe, monitoreoPageSize]);

  useEffect(() => {
    setMonitoreoPage(1);
  }, [monitoreoSearch, monitoreoPageSize, year, monitoreos.length]);

  useEffect(() => {
    let alive = true;
    (async () => {
      setSelectedFicha("ALL");
      setMonitoreoFichas([]);
      if (!selectedMonitoreoRow?.id) return;
      const { data, error } = await supabase
        .from("ficha_catalog")
        .select("id, codigo, monitoreo_id, form_template_id, titulo")
        .eq("monitoreo_id", selectedMonitoreoRow.id)
        .order("codigo", { ascending: true });
      if (!alive || error) return;
      setMonitoreoFichas(((data ?? []) as any[]).filter((f) => f.form_template_id) as FichaRow[]);
    })();
    return () => {
      alive = false;
    };
  }, [selectedMonitoreoRow?.id]);

  const enterReportes = (codigo: string) => {
    setSelectedMonitoreo(codigo);
    setCurrentPage(1);
  };

  const canEditOrDelete = (run: RunRow) => {
    if (isAdmin) return true;
    return run.created_by === user?.id;
  };

  const canChangeStatus = (run: RunRow) => {
    if (isAdmin) return true;
    return run.created_by === user?.id;
  };

  const buildRunPdf = async (run?: RunRow) => {
    if (!run?.template_id) {
      setToast({ type: "err", msg: "No se pudo resolver la ficha." });
      return null;
    }
    try {
      const fieldKey = (label: string) => label.toLowerCase().trim().replace(/\s+/g, "_");
      const normalizeExtraFields = (input: any) => {
        if (!Array.isArray(input)) return [] as Array<{ label: string; mode: "registro" | "elaboracion"; default_value?: string | null }>;
        return input
          .map((item: any) => {
            if (typeof item === "string") {
              const label = item.trim();
              return label ? { label, mode: "registro" as const, default_value: "" } : null;
            }
            if (!item || typeof item !== "object") return null;
            const label = String(item.label ?? "").trim();
            if (!label) return null;
            return {
              label,
              mode: item.mode === "elaboracion" ? "elaboracion" : "registro",
              default_value: item.default_value ?? "",
            };
          })
          .filter(Boolean) as Array<{ label: string; mode: "registro" | "elaboracion"; default_value?: string | null }>;
      };
      const [{ data: tpl }, { data: secRows }, { data: qRows }, { data: runRow }, { data: ansRows }] =
        await Promise.all([
          supabase
            .from("form_template")
            .select("id, titulo, codigo, subtitulo, header_config, footer_config")
            .eq("id", run.template_id)
            .maybeSingle(),
          supabase
            .from("form_section")
            .select("id, template_id, titulo, orden")
            .eq("template_id", run.template_id)
            .order("orden", { ascending: true }),
          supabase
            .from("form_question")
            .select("id, template_id, section_id, tipo, texto, subtitulo, orden, orden_in_section, config_json")
            .eq("template_id", run.template_id)
          .order("orden_in_section", { ascending: true })
          .order("orden", { ascending: true }),
          supabase
            .from("form_run")
            .select("id, header_json, footer_json, docente_firma_path, monitor_firma_path")
            .eq("id", run.id)
            .maybeSingle(),
          supabase
            .from("form_answer")
            .select("question_id, value_json")
            .eq("run_id", run.id),
        ]);

      if (!tpl || !runRow) {
        setToast({ type: "err", msg: "No se pudo cargar datos de la ficha." });
        return;
      }

      const answersMap: Record<string, any> = {};
      (ansRows ?? []).forEach((a: any) => {
        answersMap[a.question_id] = a.value_json;
      });

      const headerCfg = normalizeHeaderConfig(tpl.header_config ?? {});
      const footerCfg = tpl.footer_config ?? {};
      const defaultFooter = {
        observacion: true,
        compromiso: true,
        lugar: true,
        fecha: true,
        docente_nombre: true,
        docente_dni: true,
        monitor_nombre: true,
        monitor_dni: true,
        firmas: true,
      };
      const effectiveHeader = headerCfg;
      const effectiveFooter = { ...defaultFooter, ...(footerCfg || {}) };
      const headerRaw = runRow.header_json ?? {};
      const footerRaw = runRow.footer_json ?? {};
      const header = {
        institucion:
          headerRaw.institucion ??
          headerRaw.institucion_educativa ??
          headerRaw.ie ??
          "",
        codigo_modular: headerRaw.codigo_modular ?? headerRaw.cod_modular ?? "",
        codigo_local: headerRaw.codigo_local ?? headerRaw.cod_local ?? "",
        distrito: headerRaw.distrito ?? headerRaw.lugar ?? headerRaw.lugar_ie ?? "",
        rei: headerRaw.rei ?? "",
        monitor:
          headerRaw.monitor ??
          headerRaw.monitor_nombre ??
          headerRaw.director_monitor ??
          "",
        monitor_doc_tipo: headerRaw.monitor_doc_tipo ?? "",
        monitor_numero_doc: headerRaw.monitor_numero_doc ?? "",
        monitoreado:
          headerRaw.monitoreado ??
          headerRaw.docente ??
          headerRaw.docente_nombre ??
          "",
        monitoreado_doc_tipo: headerRaw.monitoreado_doc_tipo ?? "",
        monitoreado_numero_doc: headerRaw.monitoreado_numero_doc ?? "",
        monitoreado_cargo: headerRaw.monitoreado_cargo ?? "",
        monitoreado_telefono: headerRaw.monitoreado_telefono ?? "",
        monitoreado_correo: headerRaw.monitoreado_correo ?? "",
        condicion: headerRaw.condicion ?? headerRaw.condicion_docente ?? "",
        area: headerRaw.area ?? headerRaw.area_monitoreo ?? "",
        numero_visitas: headerRaw.numero_visitas ?? "",
        fecha_aplicacion: headerRaw.fecha_aplicacion ?? "",
        hora_inicio: headerRaw.hora_inicio ?? "",
        hora_fin: headerRaw.hora_fin ?? "",
        custom_values:
          headerRaw.custom_values && typeof headerRaw.custom_values === "object" ? headerRaw.custom_values : {},
      };
      const footer = {
        observacion:
          footerRaw.observacion ??
          footerRaw.observacion_general ??
          footerRaw.obs ??
          "",
        compromiso: footerRaw.compromiso ?? "",
        lugar: footerRaw.lugar ?? footerRaw.lugar_ie ?? "",
        fecha: footerRaw.fecha ?? "",
        docente_nombre:
          footerRaw.docente_nombre ??
          footerRaw.monitoreado ??
          footerRaw.docente ??
          "",
        docente_dni: footerRaw.docente_dni ?? "",
        monitor_nombre:
          footerRaw.monitor_nombre ??
          footerRaw.monitor ??
          "",
        monitor_dni: footerRaw.monitor_dni ?? "",
      };

      const doc = new jsPDF({ unit: "mm", format: "a4" });
      const M = 14;
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      let y = 18;
      const contentW = pageW - M * 2;
      const lineH = 5;
      const smallLineH = 4.2;

      // Pages after the first reserve a thin band at the top for a running
      // header (ficha code + institucion) drawn in the final per-page pass
      // below -- if loose printed sheets get separated, every page after
      // the cover still says which ficha it belongs to.
      const RUNNING_HEADER_TOP_Y = 24;
      const ensureSpace = (need: number) => {
        if (y + need > pageH - 14) {
          doc.addPage();
          y = RUNNING_HEADER_TOP_Y;
        }
      };

      const ACCENT: [number, number, number] = [0, 119, 182];
      const ACCENT_SOFT: [number, number, number] = [232, 244, 250];
      const ACCENT_DARK: [number, number, number] = [4, 61, 95];
      const BORDER_SOFT: [number, number, number] = [206, 224, 236];
      const CARD_FILL: [number, number, number] = [250, 252, 254];
      const TITLE_INK: [number, number, number] = [30, 34, 40];
      const META_INK: [number, number, number] = [100, 108, 118];
      const STATUS_YES_TEXT: [number, number, number] = [21, 111, 63];
      const STATUS_YES_BG: [number, number, number] = [223, 246, 231];
      const STATUS_NO_TEXT: [number, number, number] = [178, 34, 34];
      const STATUS_NO_BG: [number, number, number] = [252, 226, 226];
      const RADIUS = 1.6;

      const statusBadgeHeight = 5.4;
      const drawStatusBadge = (value: "SI" | "NO", x: number, yTop: number) => {
        const isYes = value === "SI";
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8.5);
        const label = isYes ? "SI" : "NO";
        const padX = 2.6;
        const w = doc.getTextWidth(label) + padX * 2;
        doc.setFillColor(...(isYes ? STATUS_YES_BG : STATUS_NO_BG));
        doc.roundedRect(x, yTop, w, statusBadgeHeight, 1.3, 1.3, "F");
        doc.setTextColor(...(isYes ? STATUS_YES_TEXT : STATUS_NO_TEXT));
        doc.text(label, x + padX, yTop + statusBadgeHeight - 1.8);
        doc.setTextColor(20);
        return w;
      };

      const drawSectionHeader = (title: string, noCount = 0) => {
        ensureSpace(10);
        doc.setFillColor(...ACCENT_SOFT);
        doc.setDrawColor(...BORDER_SOFT);
        doc.setLineWidth(0.2);
        doc.roundedRect(M, y - 2.5, contentW, 8, RADIUS, RADIUS, "FD");
        doc.setFillColor(...ACCENT);
        doc.roundedRect(M, y - 2.5, 2.2, 8, RADIUS, RADIUS, "F");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10);
        doc.setTextColor(...ACCENT_DARK);
        doc.text(title, M + 5, y + 2.5);
        if (noCount > 0) {
          const label = `${noCount} NO`;
          doc.setFontSize(8);
          const badgeW = doc.getTextWidth(label) + 5;
          const badgeX = M + contentW - badgeW - 3;
          doc.setFillColor(...STATUS_NO_BG);
          doc.roundedRect(badgeX, y - 1, badgeW, 5, 1.2, 1.2, "F");
          doc.setTextColor(...STATUS_NO_TEXT);
          doc.text(label, badgeX + badgeW / 2, y + 2.3, { align: "center" });
        }
        doc.setTextColor(20);
        y += 10;
        doc.setFont("helvetica", "normal");
        doc.setFontSize(10);
        doc.setLineWidth(0.2);
      };

      const drawKeyValueGrid = (pairs: Array<[string, string]>) => {
        if (!pairs.length) return;
        const cols = 2;
        const colW = contentW / cols;
        const rows = Math.ceil(pairs.length / cols);
        doc.setDrawColor(...BORDER_SOFT);
        doc.setLineWidth(0.15);
        for (let r = 0; r < rows; r += 1) {
          const rowPairs = Array.from({ length: cols }, (_, c) => pairs[r * cols + c]).filter(Boolean) as Array<
            [string, string]
          >;
          const valueLineCount = Math.max(
            1,
            ...rowPairs.map((pair) => splitSafe(pair[1] || "-", colW - 4).length)
          );
          const rowH = Math.max(10, 5 + valueLineCount * 4);
          ensureSpace(rowH + 1);
          for (let c = 0; c < cols; c += 1) {
            const idx = r * cols + c;
            const x = M + c * colW;
            const yCell = y;
            doc.setFillColor(...CARD_FILL);
            doc.roundedRect(x + 0.4, yCell, colW - 0.8, rowH, 1, 1, "FD");
            const pair = pairs[idx];
            if (!pair) continue;
            doc.setFontSize(8);
            doc.setTextColor(90);
            doc.text(pair[0], x + 2, yCell + 3.5);
            doc.setFontSize(9);
            doc.setTextColor(20);
            const valueLines = splitSafe(pair[1] || "-", colW - 4);
            doc.text(valueLines, x + 2, yCell + 7);
          }
          y += rowH;
        }
        doc.setTextColor(20);
        y += 4;
        doc.setFontSize(10);
      };
      const drawMatrixTable = (x: number, rows: string[], cols: string[], matrix: any[][]) => {
        if (!rows.length || !cols.length) return;
        const labelW = 30;
        const availW = pageW - x - M;
        const colW = Math.max(8, (availW - labelW) / cols.length);
        const rowH = 6;
        const groups = groupMatrixCols(cols);
        // jsPDF: doc.text() intercalado con doc.rect(..,"FD") a veces
        // corrompe el color de relleno del siguiente rect -> hay que
        // reafirmar setFillColor antes de CADA rect, no solo una vez.
        const fill = () => doc.setFillColor(...ACCENT_SOFT);
        doc.setFontSize(6.5);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(...ACCENT_DARK);
        ensureSpace(rowH * (rows.length + (groups ? 2 : 1)) + 2);
        doc.setDrawColor(...BORDER_SOFT);
        const tableTop = y;
        const tableStartPage = doc.getCurrentPageInfo().pageNumber;
        if (groups) {
          fill();
          doc.rect(x, y, labelW, rowH * 2, "FD");
          let gx = x + labelW;
          groups.forEach((g) => {
            const gw = colW * g.cols.length;
            if (g.group === null) {
              fill();
              doc.rect(gx, y, gw, rowH * 2, "FD");
              const lines = splitSafeForMatrix(g.cols[0], gw - 2);
              doc.text(lines, gx + gw / 2, y + rowH - (lines.length - 1) * 1, { align: "center" });
            } else {
              fill();
              doc.rect(gx, y, gw, rowH, "FD");
              doc.text(splitSafeForMatrix(g.group, gw - 2), gx + gw / 2, y + rowH / 2 + 1, { align: "center" });
            }
            gx += gw;
          });
          y += rowH;
          gx = x + labelW;
          groups.forEach((g) => {
            const gw = colW * g.cols.length;
            if (g.group === null) {
              gx += gw;
              return;
            }
            g.cols.forEach((label, li) => {
              const cx = gx + li * colW;
              fill();
              doc.rect(cx, y, colW, rowH, "FD");
              const lines = splitSafeForMatrix(label, colW - 2);
              doc.text(lines, cx + colW / 2, y + rowH / 2 - (lines.length - 1) * 1, { align: "center" });
            });
            gx += gw;
          });
          y += rowH;
        } else {
          fill();
          doc.rect(x, y, labelW, rowH, "FD");
          cols.forEach((col, j) => {
            fill();
            doc.rect(x + labelW + j * colW, y, colW, rowH, "FD");
            const lines = splitSafeForMatrix(col, colW - 2);
            doc.text(lines, x + labelW + j * colW + colW / 2, y + rowH / 2 - (lines.length - 1) * 1, {
              align: "center",
            });
          });
          y += rowH;
        }
        rows.forEach((row, i) => {
          const isTotalRow = /total/i.test(row);
          const rowFill: [number, number, number] = isTotalRow
            ? ACCENT_SOFT
            : i % 2 === 1
              ? CARD_FILL
              : [255, 255, 255];
          const labelLines = splitSafeForMatrix(row, labelW - 2);
          const thisRowH = labelLines.length > 1 ? rowH + 3.2 * (labelLines.length - 1) : rowH;
          ensureSpace(thisRowH + 2);
          doc.setFont("helvetica", isTotalRow ? "bold" : "normal");
          doc.setTextColor(...(isTotalRow ? ACCENT_DARK : TITLE_INK));
          doc.setFillColor(...rowFill);
          doc.rect(x, y, labelW, thisRowH, "FD");
          labelLines.forEach((line, li) => {
            doc.text(line, x + 1.5, y + 3.5 + li * 3.4);
          });
          cols.forEach((_col, j) => {
            doc.setFillColor(...rowFill);
            doc.rect(x + labelW + j * colW, y, colW, thisRowH, "FD");
            const cell = matrix?.[i]?.[j];
            doc.text(cell === undefined || cell === null || cell === "" ? "-" : String(cell), x + labelW + j * colW + colW / 2, y + thisRowH / 2 + 1, {
              align: "center",
            });
          });
          y += thisRowH;
        });
        // Only frame the table if it never crossed a page break -- drawing
        // a rect from tableTop (previous page's coordinates) to the current
        // y (this page's) after addPage() resets the canvas draws a stray
        // line unrelated to anything on the new page.
        if (doc.getCurrentPageInfo().pageNumber === tableStartPage) {
          doc.setDrawColor(...ACCENT);
          doc.setLineWidth(0.3);
          doc.roundedRect(x, tableTop, labelW + colW * cols.length, y - tableTop, RADIUS, RADIUS, "S");
          doc.setLineWidth(0.2);
        }
        doc.setFont("helvetica", "normal");
        doc.setTextColor(20);
        y += 3;
        doc.setFontSize(9);
      };
      const splitSafeForMatrix = (text: string, maxW: number): string[] => {
        const words = String(text ?? "").split(/\s+/).filter(Boolean);
        const out: string[] = [];
        let line = "";
        for (const w of words) {
          const trial = line ? `${line} ${w}` : w;
          if (doc.getTextWidth(trial) <= maxW || !line) {
            line = trial;
          } else {
            out.push(line);
            line = w;
          }
        }
        if (line) out.push(line);
        return out.length ? out.slice(0, 2) : ["-"];
      };
      const wrapParagraph = (raw: string, maxW: number, out: string[]) => {
        let line = "";
        const pushLine = () => {
          if (line) out.push(line);
          line = "";
        };
        const parts = raw.split(/(\s+)/);
        for (const part of parts) {
          if (!part) continue;
          const trial = `${line}${part}`;
          if (doc.getTextWidth(trial) <= maxW) {
            line = trial;
            continue;
          }
          if (doc.getTextWidth(part) > maxW) {
            pushLine();
            let chunk = "";
            for (const ch of part) {
              const next = chunk + ch;
              if (doc.getTextWidth(next) <= maxW) {
                chunk = next;
              } else {
                if (chunk) out.push(chunk);
                chunk = ch;
              }
            }
            line = chunk;
          } else {
            pushLine();
            line = part;
          }
        }
        pushLine();
      };
      // Text pulled from the DB (often pasted from Word) can carry literal
      // \r\n / \n characters. If those survive inside a single line, jsPDF's
      // doc.text() renders its own internal line break for them using its
      // default line-height -- vertical space our y += lh loop never
      // accounted for, so the next block lands on top of it. Split on real
      // line breaks first and wrap each paragraph on its own so every
      // rendered line is one we actually counted.
      const splitSafe = (text: string, maxW: number) => {
        const raw = String(text ?? "-").replace(/\r\n?/g, "\n");
        const out: string[] = [];
        raw.split("\n").forEach((paragraph) => wrapParagraph(paragraph, maxW, out));
        return out.length ? out : ["-"];
      };
      const drawWrappedLines = (lines: string[], x: number, lh: number) => {
        lines.forEach((ln) => {
          ensureSpace(lh + 1);
          doc.text(ln, x, y);
          y += lh;
        });
      };

      const bannerY = y - 8;
      let bannerH = 10;
      try {
        const img = await loadImage(logoUrl);
        const dataUrl = toDataUrl(img);
        if (dataUrl) {
          const ratio = img.width > 0 && img.height > 0 ? img.width / img.height : 1;
          const maxW = contentW;
          const maxH = 10;
          const scaledW = Math.min(maxW, maxH * ratio);
          const scaledH = scaledW / Math.max(ratio, 0.0001);
          const drawX = M + (contentW - scaledW) / 2;
          bannerH = scaledH;
          doc.addImage(dataUrl, "PNG", drawX, bannerY, scaledW, scaledH);
          doc.setDrawColor(192, 203, 220);
          doc.rect(drawX, bannerY, scaledW, scaledH, "S");
        }
      } catch {
        // ignore
      }
      y = bannerY + bannerH + 8;

      // The raw titulo often carries a trailing legal-citation parenthetical
      // ("... EN LA IE (RM N° 501-2025-MINEDU/ RM N°153-2023-MINEDU/ ...)")
      // glued onto the real title. Left inline it turns the title into a
      // 5-line wall of text where the citation crowds out the actual name
      // of the ficha. Split it off and render it as a small footnote line
      // instead so the real title reads in 2-3 lines.
      const rawTitle = tpl.titulo || "";
      const titleCitationMatch = /^(.*?)\s*(\([^()]*\))\s*$/.exec(rawTitle);
      const hasCitation =
        !!titleCitationMatch && /\bRM\b|N[°º]|MINEDU|-ED\b/i.test(titleCitationMatch[2]);
      const mainTitle = hasCitation ? titleCitationMatch![1].trim() : rawTitle;
      const titleCitation = hasCitation ? titleCitationMatch![2].trim() : "";

      // Measure title/subtitle lines up front so the title card's height
      // always matches the actual text -- a fixed box height made long
      // titles (4+ wrapped lines) spill out past the blue border.
      const titleMaxW = contentW - 8;
      const titleLineH = 5.4;
      const subLineH = 4.6;
      const citationLineH = 3.6;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      const titleLines = splitSafe(mainTitle, titleMaxW);
      let subLines: string[] = [];
      if (tpl.subtitulo) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(11);
        subLines = splitSafe(tpl.subtitulo, titleMaxW);
      }
      let citationLines: string[] = [];
      if (titleCitation) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        citationLines = splitSafe(titleCitation, titleMaxW);
      }
      const cardPad = 3.4;
      const titleCardH =
        cardPad * 2 +
        titleLines.length * titleLineH +
        (subLines.length ? subLines.length * subLineH : 0) +
        (citationLines.length ? citationLines.length * citationLineH + 1.5 : 0);
      ensureSpace(titleCardH + 6);

      const titleCardTop = y - cardPad;
      doc.setFillColor(...ACCENT_SOFT);
      doc.setDrawColor(...BORDER_SOFT);
      doc.setLineWidth(0.2);
      doc.roundedRect(M, titleCardTop, contentW, titleCardH, RADIUS, RADIUS, "FD");
      doc.setFillColor(...ACCENT);
      doc.roundedRect(M, titleCardTop, 2.2, titleCardH, RADIUS, RADIUS, "F");
      y += cardPad;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      doc.setTextColor(...ACCENT_DARK);
      drawWrappedLines(titleLines, M + 5, titleLineH);
      if (subLines.length) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(11);
        doc.setTextColor(60);
        drawWrappedLines(subLines, M + 5, subLineH);
      }
      if (citationLines.length) {
        y += 1.5;
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        doc.setTextColor(...META_INK);
        drawWrappedLines(citationLines, M + 5, citationLineH);
      }
      doc.setTextColor(20);
      y = titleCardTop + titleCardH + 6;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(120);
      doc.text(`Run: ${run.id}  |  Estado: ${run.status}  |  Fecha: ${fmtDateShort(run.created_at)}`, M + 1, y);
      doc.setTextColor(20);
      y += 7;

      // Executive summary: a quick SI/NO/compliance read before the reader
      // has to hunt through 10+ pages of individual answers to find it.
      {
        const yesNoQuestions = (qRows ?? []).filter(
          (q: any) => q.tipo === "yes_no" || q.tipo === "yes_no_nivel"
        );
        let siCount = 0;
        let noCount = 0;
        yesNoQuestions.forEach((q: any) => {
          const v = answersMap[q.id]?.yn;
          if (v === "SI") siCount += 1;
          else if (v === "NO") noCount += 1;
        });
        const totalEval = siCount + noCount;
        if (totalEval > 0) {
          const pctCumple = Math.round((siCount / totalEval) * 100);
          const summaryCardH = 24;
          ensureSpace(summaryCardH + 6);
          const cardTop = y;
          doc.setFillColor(...CARD_FILL);
          doc.setDrawColor(...BORDER_SOFT);
          doc.setLineWidth(0.2);
          doc.roundedRect(M, cardTop, contentW, summaryCardH, RADIUS, RADIUS, "FD");
          doc.setFont("helvetica", "bold");
          doc.setFontSize(7.5);
          doc.setTextColor(...META_INK);
          doc.text("RESUMEN EJECUTIVO", M + 5, cardTop + 6);

          const tiles: Array<{ value: string; label: string; color: [number, number, number] }> = [
            { value: `${pctCumple}%`, label: "Cumplimiento", color: ACCENT_DARK },
            { value: String(siCount), label: `Cumple (SI) de ${totalEval}`, color: STATUS_YES_TEXT },
            { value: String(noCount), label: "No cumple (NO)", color: STATUS_NO_TEXT },
          ];
          const tileW = contentW / tiles.length;
          tiles.forEach((tile, i) => {
            const cx = M + tileW * i + tileW / 2;
            doc.setFont("helvetica", "bold");
            doc.setFontSize(17);
            doc.setTextColor(...tile.color);
            doc.text(tile.value, cx, cardTop + 17, { align: "center" });
            doc.setFont("helvetica", "normal");
            doc.setFontSize(7.5);
            doc.setTextColor(...META_INK);
            doc.text(tile.label, cx, cardTop + 21.5, { align: "center" });
            if (i > 0) {
              doc.setDrawColor(...BORDER_SOFT);
              doc.line(M + tileW * i, cardTop + 4, M + tileW * i, cardTop + summaryCardH - 4);
            }
          });
          doc.setTextColor(20);
          y = cardTop + summaryCardH + 6;
        }
      }

      const headerPairs: Array<[string, string]> = [];
      if (effectiveHeader.institucion) headerPairs.push(["Institucion educativa", header.institucion ?? ""]);
      if (effectiveHeader.codigo_modular) headerPairs.push(["Codigo modular", header.codigo_modular ?? ""]);
      if (effectiveHeader.codigo_local) headerPairs.push(["Codigo local", header.codigo_local ?? ""]);
      if (effectiveHeader.distrito) headerPairs.push(["Distrito / Lugar", header.distrito ?? ""]);
      if (effectiveHeader.rei) headerPairs.push(["REI", header.rei ?? ""]);
      if (effectiveHeader.monitor) headerPairs.push(["Monitor", header.monitor ?? ""]);
      if (effectiveHeader.monitor_doc_tipo) headerPairs.push(["Tipo doc. monitor", header.monitor_doc_tipo ?? ""]);
      if (effectiveHeader.monitor_numero_doc) headerPairs.push(["Numero doc. monitor", header.monitor_numero_doc ?? ""]);
      if (effectiveHeader.monitoreado) headerPairs.push(["Monitoreado", header.monitoreado ?? ""]);
      if (effectiveHeader.monitoreado_doc_tipo) headerPairs.push(["Tipo doc. monitoreado", header.monitoreado_doc_tipo ?? ""]);
      if (effectiveHeader.monitoreado_numero_doc) headerPairs.push(["Numero doc. monitoreado", header.monitoreado_numero_doc ?? ""]);
      if (effectiveHeader.monitoreado_cargo) headerPairs.push(["Cargo monitoreado", header.monitoreado_cargo ?? ""]);
      if (effectiveHeader.monitoreado_telefono) headerPairs.push(["Telefono monitoreado", header.monitoreado_telefono ?? ""]);
      if (effectiveHeader.monitoreado_correo) headerPairs.push(["Correo monitoreado", header.monitoreado_correo ?? ""]);
      if (effectiveHeader.condicion)
        headerPairs.push(["Condicion del monitoreado", header.condicion ?? ""]);
      if (effectiveHeader.area) headerPairs.push(["Area", header.area ?? ""]);
      if (effectiveHeader.numero_visitas) headerPairs.push(["Numero de visitas a la IE", header.numero_visitas ?? ""]);
      if (effectiveHeader.fecha_aplicacion) headerPairs.push(["Fecha de aplicacion", header.fecha_aplicacion ?? ""]);
      if (effectiveHeader.hora_inicio) headerPairs.push(["Hora de inicio", header.hora_inicio ?? ""]);
      if (effectiveHeader.hora_fin) headerPairs.push(["Hora de fin", header.hora_fin ?? ""]);
      (effectiveHeader.custom_fields ?? []).forEach((field: HeaderFieldDef) => {
        headerPairs.push([field.label, header.custom_values?.[field.key] ?? ""]);
      });
      if (headerPairs.length) {
        drawSectionHeader("Encabezado");
        drawKeyValueGrid(headerPairs);
      }

      if (effectiveHeader.nivel_avance) {
        const info = Array.isArray(effectiveHeader?.nivel_avance_info) && effectiveHeader.nivel_avance_info.length
          ? effectiveHeader.nivel_avance_info
          : [
              { nivel: 1, descripcion: "Bajo" },
              { nivel: 2, descripcion: "Medio" },
              { nivel: 3, descripcion: "Alto" },
            ];
        const nivelPairs: Array<[string, string]> = info.map((x: any) => [
          `Nivel ${x.nivel}`,
          x.descripcion ?? "",
        ]);
        drawSectionHeader("Niveles de respuesta (Si)");
        drawKeyValueGrid(nivelPairs);
      }

      const tablaMatrizFlags = buildTablaMatrizFlags(secRows ?? [], qRows ?? []);

      // How many "NO" answers each section has, so both the index and each
      // section's own header can flag it up front instead of making the
      // reader scan every question to notice it.
      const sectionNoCounts: number[] = (secRows ?? []).map((s: any) =>
        (qRows ?? []).reduce((count: number, q: any) => {
          if (q.section_id !== s.id) return count;
          if (q.tipo !== "yes_no" && q.tipo !== "yes_no_nivel") return count;
          return answersMap[q.id]?.yn === "NO" ? count + 1 : count;
        }, 0)
      );

      // Section index: we don't know which page each section lands on until
      // we've drawn the whole document (page count depends on how much each
      // section wraps). So we draw the index list now with a placeholder in
      // place of the page number, remember exactly where each placeholder
      // sits (page + x/y), then -- once the real section pages are known --
      // paint over each placeholder and write the true number in the same
      // spot. No insertPage() juggling, and it survives the index itself
      // spanning more than one page.
      type IndexPlaceholder = { page: number; x: number; y: number; entryIndex: number };
      const indexEntryPages: number[] = [];
      const indexPlaceholders: IndexPlaceholder[] = [];
      if ((secRows ?? []).length > 1) {
        drawSectionHeader("Indice de secciones");
        const numW = 26;
        const rowGapY = 1.5;
        (secRows ?? []).forEach((s: any, sIndex: number) => {
          const numeral = sectionRomanNumeral(sIndex, tablaMatrizFlags);
          doc.setFont("helvetica", "bold");
          doc.setFontSize(9);
          const label = `${numeral}. ${s.titulo}`;
          const lines = splitSafe(label, contentW - numW - 4);
          const rowH = Math.max(6, lines.length * 4.4);
          ensureSpace(rowH + rowGapY + 2);
          const rowTop = y;
          doc.setTextColor(...TITLE_INK);
          drawWrappedLines(lines, M, 4.4);
          const placeholderY = rowTop + 3.5;
          doc.setFont("helvetica", "normal");
          doc.setFontSize(9);
          doc.setTextColor(...META_INK);
          doc.text("--", pageW - M, placeholderY, { align: "right" });
          if (sectionNoCounts[sIndex] > 0) {
            doc.setFont("helvetica", "bold");
            doc.setTextColor(...STATUS_NO_TEXT);
            doc.text(`${sectionNoCounts[sIndex]} NO`, pageW - M - numW, placeholderY, { align: "right" });
          }
          indexPlaceholders.push({
            page: doc.getCurrentPageInfo().pageNumber,
            x: pageW - M,
            y: placeholderY,
            entryIndex: sIndex,
          });
          doc.setDrawColor(...BORDER_SOFT);
          doc.setLineWidth(0.15);
          doc.line(M, y + rowGapY - 0.5, pageW - M, y + rowGapY - 0.5);
          y += rowGapY;
          doc.setTextColor(20);
        });
        y += 2;
      }

      (secRows ?? []).forEach((s: any, sIndex: number) => {
        drawSectionHeader(`${sectionRomanNumeral(sIndex, tablaMatrizFlags)}. ${s.titulo}`, sectionNoCounts[sIndex]);
        indexEntryPages[sIndex] = doc.getCurrentPageInfo().pageNumber;
        const sectionQuestions = (qRows ?? []).filter((q: any) => q.section_id === s.id);
        const seenSubtitulos = new Set<string>();
        let runCounter = 0;
        let prevSub: string | null = null;
        sectionQuestions.forEach((q: any) => {
          const curSub = q.subtitulo ?? null;
          runCounter = curSub === prevSub ? runCounter + 1 : 1;
          prevSub = curSub;
          const displayNum = runCounter;
          // Use stricter inner bounds for question text to avoid any right-edge clipping in long lines.
          const qInnerLeft = 8;
          const qInnerRight = 10;
          const qX = M + qInnerLeft;
          const qContentW = pageW - qX - (M + qInnerRight);
          const showSubtitulo = !!q.subtitulo && !seenSubtitulos.has(q.subtitulo);
          if (q.subtitulo) seenSubtitulos.add(q.subtitulo);

          // Pre-measure every line up front so the whole card reserves its
          // space in one ensureSpace() call. Drawing rect/text interleaved
          // across an addPage() mid-block is what produced the "letras
          // montadas" glitch: two lines landing on the same y after a page
          // break split a single question in half.
          doc.setFont("helvetica", "bold");
          doc.setFontSize(9);
          const subtituloLines = showSubtitulo ? splitSafe(q.subtitulo, qContentW - 1) : [];
          doc.setFontSize(10);
          const title = `${displayNum}. ${q.texto}`;
          const titleLines = splitSafe(title, qContentW - 1);

          const isMatrix = q.tipo === "tabla_matriz";
          const p = answersMap[q.id] ?? {};
          const statusValue: "SI" | "NO" | null =
            (q.tipo === "yes_no" || q.tipo === "yes_no_nivel") && (p.yn === "SI" || p.yn === "NO")
              ? p.yn
              : null;
          const parts: string[] = [];
          if (q.tipo === "yes_no" && !statusValue) parts.push(`Respuesta: ${p.yn ?? "-"}`);
          if (q.tipo === "yes_no_nivel") {
            const levelLabels = q.config_json?.levelLabels ?? [];
            const nivelLabel = p.nivel
              ? levelLabels.find((l: any) => l.value === p.nivel)?.label ?? p.nivel
              : "-";
            if (!statusValue) parts.push(`Respuesta: ${p.yn ?? "-"}`);
            parts.push(`Nivel: ${nivelLabel}`);
          }
          if (q.tipo === "opciones") {
            if (p.option) parts.push(`Opcion: ${p.option}`);
            if (p.options?.length) parts.push(`Opciones: ${p.options.join(", ")}`);
            if (!p.option && !p.options?.length) parts.push("Opciones: -");
          }
          if (q.tipo === "texto") parts.push(`Respuesta: ${p.text ?? "-"}`);
          if (q.tipo === "numero") parts.push(`Respuesta: ${p.number ?? "-"}`);
          if (q.tipo === "archivo_pdf") parts.push(`Archivo: ${p.fileName ?? "-"}`);
          if (q.config_json?.include_obs !== false) parts.push(`Observacion: ${p.obs ?? "-"}`);
          const extraFields = normalizeExtraFields(q.config_json?.extra_fields);
          extraFields.forEach((f) => {
            const val =
              f.mode === "elaboracion"
                ? f.default_value ?? ""
                : p?.extra?.[fieldKey(f.label)] ?? p?.extra?.[f.label] ?? "-";
            parts.push(`${f.label}: ${val || "-"}`);
          });
          doc.setFontSize(9);
          const detailLines = parts.length ? splitSafe(parts.join(" | "), qContentW - 1) : [];
          const badgeBlockH = statusValue ? statusBadgeHeight + 1.6 : 0;

          // Card holding subtitulo + title + status badge (+ detail, when there is no matrix below it).
          const cardPad = 2.4;
          const topBlockH =
            (subtituloLines.length ? subtituloLines.length * lineH + 2 : 0) +
            titleLines.length * lineH +
            (isMatrix ? badgeBlockH : badgeBlockH + detailLines.length * smallLineH);
          ensureSpace(topBlockH + cardPad * 2 + 4);

          const cardTop = y - 2;
          const cardH = topBlockH + cardPad * 2;
          doc.setFillColor(...CARD_FILL);
          doc.setDrawColor(...BORDER_SOFT);
          doc.setLineWidth(0.2);
          doc.roundedRect(M, cardTop, contentW, cardH, RADIUS, RADIUS, "FD");
          doc.setFillColor(...ACCENT);
          doc.roundedRect(M, cardTop, 1.6, cardH, RADIUS, RADIUS, "F");
          y += cardPad;

          if (subtituloLines.length) {
            doc.setFont("helvetica", "bold");
            doc.setFontSize(9);
            doc.setTextColor(...META_INK);
            drawWrappedLines(subtituloLines, qX, lineH);
            y += 2;
          }
          doc.setFont("helvetica", "bold");
          doc.setFontSize(10);
          doc.setTextColor(...TITLE_INK);
          drawWrappedLines(titleLines, qX, lineH);
          if (statusValue) {
            drawStatusBadge(statusValue, qX, y - 3.6);
            y += statusBadgeHeight + 1.6;
          }
          doc.setFont("helvetica", "normal");
          doc.setFontSize(9);
          doc.setTextColor(...META_INK);
          if (!isMatrix && detailLines.length) {
            drawWrappedLines(detailLines, qX, smallLineH);
          }
          doc.setTextColor(20);
          y = cardTop + cardH + 4;

          if (isMatrix) {
            const matrixRows: string[] = q.config_json?.rows ?? [];
            const matrixCols: string[] = q.config_json?.cols ?? [];
            const isBlankCell = (cell: any) =>
              cell === undefined || cell === null || String(cell).trim() === "" || String(cell).trim() === "-";
            const matrixIsEmpty =
              matrixRows.length > 0 &&
              matrixCols.length > 0 &&
              matrixRows.every((_r, i) => matrixCols.every((_c, j) => isBlankCell(p.matrix?.[i]?.[j])));
            if (matrixIsEmpty) {
              // A grid of dashes for every row/column tells the reader
              // nothing and costs a near-empty page. Collapse it to one
              // line instead.
              ensureSpace(smallLineH + 6);
              doc.setFont("helvetica", "italic");
              doc.setFontSize(9);
              doc.setTextColor(...META_INK);
              doc.text("Sin personal registrado en este nivel.", qX, y + 2);
              doc.setFont("helvetica", "normal");
              doc.setTextColor(20);
              y += smallLineH + 4;
            } else {
              drawMatrixTable(qX, matrixRows, matrixCols, p.matrix ?? []);
            }
            if (detailLines.length) {
              ensureSpace(detailLines.length * smallLineH + 2);
              doc.setFont("helvetica", "normal");
              doc.setFontSize(9);
              doc.setTextColor(...META_INK);
              drawWrappedLines(detailLines, qX, smallLineH);
              doc.setTextColor(20);
              y += 3;
            }
          }
        });
      });

      if (indexPlaceholders.length) {
        const lastContentPage = doc.getCurrentPageInfo().pageNumber;
        indexPlaceholders.forEach((ph) => {
          doc.setPage(ph.page);
          doc.setFillColor(255, 255, 255);
          doc.rect(ph.x - 12, ph.y - 3.2, 12, 4, "F");
          doc.setFont("helvetica", "normal");
          doc.setFontSize(9);
          doc.setTextColor(...META_INK);
          const realPage = indexEntryPages[ph.entryIndex];
          doc.text(realPage ? String(realPage) : "-", ph.x, ph.y, { align: "right" });
          doc.setTextColor(20);
        });
        doc.setPage(lastContentPage);
      }

      const footerPairs: Array<[string, string]> = [];
      if (effectiveFooter.observacion) footerPairs.push(["Observacion general", footer.observacion ?? ""]);
      if (effectiveFooter.compromiso) footerPairs.push(["Compromiso", footer.compromiso ?? ""]);
      if (effectiveFooter.lugar) footerPairs.push(["Lugar", footer.lugar ?? ""]);
      if (effectiveFooter.fecha) footerPairs.push(["Fecha", footer.fecha ?? ""]);
      if (effectiveFooter.docente_nombre) footerPairs.push(["Monitoreado", footer.docente_nombre ?? ""]);
      if (effectiveFooter.docente_dni) footerPairs.push(["DNI Monitoreado", footer.docente_dni ?? ""]);
      if (effectiveFooter.monitor_nombre) footerPairs.push(["Monitor", footer.monitor_nombre ?? ""]);
      if (effectiveFooter.monitor_dni) footerPairs.push(["DNI Monitor", footer.monitor_dni ?? ""]);
      if (footerPairs.length) {
        drawSectionHeader("Cierre");
        drawKeyValueGrid(footerPairs);
      }

      if (effectiveFooter.firmas) {
        const cardW = 76;
        const cardH = 36;
        const leftX = M;
        const rightX = pageW - M - cardW;
        ensureSpace(cardH + 4);

        const cardTopY = y;
        [leftX, rightX].forEach((cx) => {
          doc.setFillColor(...CARD_FILL);
          doc.setDrawColor(...BORDER_SOFT);
          doc.setLineWidth(0.2);
          doc.roundedRect(cx, cardTopY, cardW, cardH, RADIUS, RADIUS, "FD");
          doc.setFillColor(...ACCENT);
          doc.roundedRect(cx, cardTopY, 1.6, cardH, RADIUS, RADIUS, "F");
        });

        const innerX = 4;
        const sigLineY = cardTopY + 22;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        doc.setTextColor(...META_INK);
        doc.text("Firma docente monitoreado", leftX + innerX, cardTopY + 6);
        doc.text("Firma monitor", rightX + innerX, cardTopY + 6);

        const drawSignatureImage = async (path: string | null | undefined, x: number) => {
          if (!path) return;
          try {
            const { data: signedData, error: signedErr } = await supabase.storage
              .from("monitoreo-firmas")
              .createSignedUrl(path, 300);
            if (signedErr || !signedData?.signedUrl) return;
            // Se descarga como blob (en vez de <img>+canvas) para evitar que un
            // canvas "tainted" por CORS bloquee toDataURL en el origen de Storage.
            const res = await fetch(signedData.signedUrl);
            if (!res.ok) return;
            const blob = await res.blob();
            const [dataUrl, bitmap] = await Promise.all([
              new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result));
                reader.onerror = () => reject(reader.error);
                reader.readAsDataURL(blob);
              }),
              createImageBitmap(blob),
            ]);
            // Se ajusta al recuadro preservando la proporcion real de la imagen
            // (antes se forzaba a un tamano fijo y la firma salia deformada).
            const maxW = cardW - innerX * 2;
            const maxH = 13;
            const ratio = bitmap.width / bitmap.height;
            let w = maxW;
            let h = w / ratio;
            if (h > maxH) {
              h = maxH;
              w = h * ratio;
            }
            const drawX = x + innerX + (maxW - w) / 2;
            doc.addImage(dataUrl, "PNG", drawX, sigLineY - h, w, h);
          } catch {
            // sin firma digital disponible: se deja la linea en blanco para firmar a mano
          }
        };
        await drawSignatureImage(runRow.docente_firma_path, leftX);
        await drawSignatureImage(runRow.monitor_firma_path, rightX);

        doc.setDrawColor(...BORDER_SOFT);
        doc.line(leftX + innerX, sigLineY, leftX + cardW - innerX, sigLineY);
        doc.line(rightX + innerX, sigLineY, rightX + cardW - innerX, sigLineY);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(9);
        doc.setTextColor(...TITLE_INK);
        if (footer.docente_nombre) doc.text(String(footer.docente_nombre), leftX + innerX, sigLineY + 5);
        if (footer.monitor_nombre) doc.text(String(footer.monitor_nombre), rightX + innerX, sigLineY + 5);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(...META_INK);
        if (footer.docente_dni) doc.text(`DNI: ${footer.docente_dni}`, leftX + innerX, sigLineY + 9.5);
        if (footer.monitor_dni) doc.text(`DNI: ${footer.monitor_dni}`, rightX + innerX, sigLineY + 9.5);
        doc.setTextColor(20);
        y = cardTopY + cardH + 4;
      }

      const runningHeaderLeft = [tpl.codigo, header.institucion].filter(Boolean).join(" · ");
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      const runningHeaderRightMaxW = contentW * 0.55;
      let runningHeaderRight = mainTitle;
      if (doc.getTextWidth(runningHeaderRight) > runningHeaderRightMaxW) {
        while (runningHeaderRight.length > 1 && doc.getTextWidth(`${runningHeaderRight}...`) > runningHeaderRightMaxW) {
          runningHeaderRight = runningHeaderRight.slice(0, -1).trimEnd();
        }
        runningHeaderRight += "...";
      }
      const totalPages = doc.getNumberOfPages();
      for (let pno = 1; pno <= totalPages; pno += 1) {
        doc.setPage(pno);
        if (pno > 1 && runningHeaderLeft) {
          doc.setFont("helvetica", "bold");
          doc.setFontSize(8);
          doc.setTextColor(...META_INK);
          doc.text(runningHeaderLeft, M, 14);
          doc.setFont("helvetica", "normal");
          doc.text(runningHeaderRight, pageW - M, 14, { align: "right" });
          doc.setDrawColor(...BORDER_SOFT);
          doc.setLineWidth(0.2);
          doc.line(M, 17, pageW - M, 17);
          doc.setTextColor(20);
        }
        doc.setDrawColor(220);
        doc.line(M, pageH - 11, pageW - M, pageH - 11);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(90);
        doc.text("UGEL 06 - Sistema de Monitoreo", M, pageH - 7);
        doc.text(`Pag ${pno}/${totalPages}`, pageW - M - 18, pageH - 7);
        doc.setTextColor(20);
      }

      return { doc, tpl };
    } catch (e: any) {
      setToast({ type: "err", msg: e?.message || "No se pudo exportar PDF." });
      return null;
    }
  };

  const exportRunPdf = async (run?: RunRow) => {
    const built = await buildRunPdf(run);
    if (!built) return;
    built.doc.save(`ficha_${built.tpl.codigo || "ficha"}.pdf`);
  };

  const previewRunPdf = async (run?: RunRow) => {
    const built = await buildRunPdf(run);
    if (!built) return;
    const blob = built.doc.output("blob");
    const nextUrl = URL.createObjectURL(blob);
    setPreviewPdfUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextUrl;
    });
    setPreviewPdfTitle(built.tpl.titulo || built.tpl.codigo || "Vista previa");
  };

  const fetchExportRows = async (
    table: string,
    select: string,
    inColumn: string,
    values: string[]
  ) => {
    const result: any[] = [];
    const chunkSize = 100;
    const pageSize = 1000;
    for (let chunkStart = 0; chunkStart < values.length; chunkStart += chunkSize) {
      const chunk = values.slice(chunkStart, chunkStart + chunkSize);
      for (let pageStart = 0; ; pageStart += pageSize) {
        const { data, error } = await (supabase
          .from(table)
          .select(select)
          .in(inColumn, chunk)
          .range(pageStart, pageStart + pageSize - 1) as any);
        if (error) throw new Error(error.message);
        const page = data ?? [];
        result.push(...page);
        if (page.length < pageSize) break;
      }
    }
    return result;
  };

  const buildAnalyticsExport = async () => {
    const runIds = visibleRuns.map((run) => run.id);
    const templateIds = Array.from(
      new Set(visibleRuns.map((run) => run.template_id).filter(Boolean) as string[])
    );
    if (!runIds.length) return { columns: [] as AnalyticsColumn[], rows: [] as AnalyticsRow[] };

    setExportProgress(15);
    const [answers, questions, sections] = await Promise.all([
      fetchExportRows(
        "form_answer",
        "id, run_id, question_id, value_json, created_at, updated_at",
        "run_id",
        runIds
      ),
      templateIds.length
        ? fetchExportRows(
            "form_question",
            "id, template_id, section_id, tipo, texto, orden, orden_in_section, required, config_json",
            "template_id",
            templateIds
          )
        : Promise.resolve([]),
      templateIds.length
        ? fetchExportRows(
            "form_section",
            "id, template_id, titulo, orden",
            "template_id",
            templateIds
          )
        : Promise.resolve([]),
    ]);

    setExportProgress(55);
    const questionsById = new Map(questions.map((question: any) => [question.id, question]));
    const sectionsById = new Map(sections.map((section: any) => [section.id, section]));
    const answersByRun = new Map<string, any[]>();
    answers.forEach((answer: any) => {
      const current = answersByRun.get(answer.run_id) ?? [];
      current.push(answer);
      answersByRun.set(answer.run_id, current);
    });

    const columns: AnalyticsColumn[] = [
      { key: "run_id", header: "run_id", width: 38 },
      { key: "answer_id", header: "answer_id", width: 38 },
      { key: "monitoreo_id", header: "monitoreo_id", width: 38 },
      { key: "monitoreo_codigo", header: "monitoreo_codigo" },
      { key: "monitoreo_nombre", header: "monitoreo_nombre", width: 34 },
      { key: "monitoreo_anio", header: "monitoreo_anio", kind: "number" },
      { key: "ficha_id", header: "ficha_id", width: 38 },
      { key: "ficha_codigo", header: "ficha_codigo" },
      { key: "ficha_titulo", header: "ficha_titulo", width: 38 },
      { key: "template_id", header: "template_id", width: 38 },
      { key: "template_codigo", header: "template_codigo" },
      { key: "template_titulo", header: "template_titulo", width: 38 },
      { key: "run_status", header: "run_status" },
      { key: "is_test", header: "is_test", kind: "number" },
      { key: "run_created_at", header: "run_created_at", kind: "datetime", width: 21 },
      { key: "run_updated_at", header: "run_updated_at", kind: "datetime", width: 21 },
      { key: "creator_id", header: "creator_id", width: 38 },
      { key: "creator_name", header: "creator_name", width: 28 },
      { key: "creator_role", header: "creator_role" },
      { key: "creator_email", header: "creator_email", width: 28 },
      { key: "institucion_educativa", header: "institucion_educativa", width: 34 },
      { key: "codigo_modular", header: "codigo_modular" },
      { key: "codigo_local", header: "codigo_local" },
      { key: "distrito", header: "distrito" },
      { key: "rei", header: "rei" },
      { key: "monitor", header: "monitor", width: 28 },
      { key: "monitor_doc_tipo", header: "monitor_doc_tipo" },
      { key: "monitor_numero_doc", header: "monitor_numero_doc" },
      { key: "monitoreado", header: "monitoreado", width: 28 },
      { key: "monitoreado_doc_tipo", header: "monitoreado_doc_tipo" },
      { key: "monitoreado_numero_doc", header: "monitoreado_numero_doc" },
      { key: "monitoreado_cargo", header: "monitoreado_cargo" },
      { key: "monitoreado_telefono", header: "monitoreado_telefono" },
      { key: "monitoreado_correo", header: "monitoreado_correo", width: 28 },
      { key: "condicion", header: "condicion" },
      { key: "area", header: "area" },
      { key: "numero_visitas", header: "numero_visitas" },
      { key: "fecha_aplicacion", header: "fecha_aplicacion", kind: "date" },
      { key: "hora_inicio", header: "hora_inicio" },
      { key: "hora_fin", header: "hora_fin" },
      { key: "section_id", header: "section_id", width: 38 },
      { key: "seccion_orden", header: "seccion_orden", kind: "number" },
      { key: "seccion_titulo", header: "seccion_titulo", width: 32 },
      { key: "question_id", header: "question_id", width: 38 },
      { key: "orden_item", header: "orden_item", kind: "number" },
      { key: "orden_in_section", header: "orden_in_section", kind: "number" },
      { key: "pregunta_tipo", header: "pregunta_tipo" },
      { key: "pregunta", header: "pregunta", width: 45 },
      { key: "required", header: "required", kind: "boolean" },
      { key: "respuesta_principal", header: "respuesta_principal", width: 26 },
      { key: "respuesta_si_no", header: "respuesta_si_no" },
      { key: "respuesta_nivel", header: "respuesta_nivel" },
      { key: "respuesta_numero", header: "respuesta_numero", kind: "number" },
      { key: "respuesta_texto", header: "respuesta_texto", width: 36 },
      { key: "respuesta_opcion", header: "respuesta_opcion", width: 26 },
      { key: "respuesta_opciones", header: "respuesta_opciones", width: 34 },
      { key: "observacion", header: "observacion", width: 40 },
      { key: "archivo_nombre", header: "archivo_nombre" },
      { key: "answer_created_at", header: "answer_created_at", kind: "datetime", width: 21 },
      { key: "answer_updated_at", header: "answer_updated_at", kind: "datetime", width: 21 },
      { key: "header_json", header: "header_json", width: 45 },
      { key: "footer_json", header: "footer_json", width: 45 },
      { key: "question_config_json", header: "question_config_json", width: 45 },
      { key: "value_json", header: "value_json", width: 45 },
    ];

    const rows: AnalyticsRow[] = [];
    visibleRuns.forEach((run) => {
      const ficha = run.template_id ? fichasByTemplate[run.template_id] : null;
      const mon = ficha ? monById[ficha.monitoreo_id] : null;
      const template = run.template_id ? templates[run.template_id] : null;
      const creator = profiles[run.created_by];
      const header = run.header_json ?? {};
      const runAnswers = answersByRun.get(run.id) ?? [null];

      runAnswers.forEach((answer: any) => {
        const question = answer ? questionsById.get(answer.question_id) : null;
        const section = question?.section_id ? sectionsById.get(question.section_id) : null;
        const value = answer?.value_json ?? {};
        const numericAnswer =
          value?.number === "" || value?.number == null || Number.isNaN(Number(value.number))
            ? null
            : Number(value.number);

        rows.push({
          run_id: run.id,
          answer_id: answer?.id ?? null,
          monitoreo_id: mon?.id ?? ficha?.monitoreo_id ?? null,
          monitoreo_codigo: mon?.codigo ?? selectedMonitoreo,
          monitoreo_nombre: mon?.nombre ?? selectedMonitoreoRow?.nombre ?? "",
          monitoreo_anio: mon?.anio ?? Number(year),
          ficha_id: ficha?.id ?? null,
          ficha_codigo: ficha?.codigo ?? "",
          ficha_titulo: template?.titulo ?? ficha?.titulo ?? "",
          template_id: run.template_id ?? null,
          template_codigo: template?.codigo ?? "",
          template_titulo: template?.titulo ?? "",
          run_status: run.status,
          is_test: run.is_test ? 1 : 0,
          run_created_at: parseDateValue(run.created_at),
          run_updated_at: parseDateValue(run.updated_at),
          creator_id: run.created_by,
          creator_name: getCreatorName(creator),
          creator_role: roleLabel(creator?.role),
          creator_email: creator?.correo ?? creator?.email ?? "",
          institucion_educativa:
            header.institucion ?? header.institucion_educativa ?? header.ie ?? run.institucion_educativa ?? "",
          codigo_modular: header.codigo_modular ?? header.cod_modular ?? "",
          codigo_local: header.codigo_local ?? header.cod_local ?? "",
          distrito: header.distrito ?? header.lugar ?? header.lugar_ie ?? "",
          rei: header.rei ?? "",
          monitor: header.monitor ?? header.monitor_nombre ?? header.director_monitor ?? "",
          monitor_doc_tipo: header.monitor_doc_tipo ?? "",
          monitor_numero_doc: header.monitor_numero_doc ?? "",
          monitoreado:
            header.monitoreado ?? header.docente ?? header.docente_nombre ?? run.docente ?? "",
          monitoreado_doc_tipo: header.monitoreado_doc_tipo ?? "",
          monitoreado_numero_doc: header.monitoreado_numero_doc ?? "",
          monitoreado_cargo: header.monitoreado_cargo ?? "",
          monitoreado_telefono: header.monitoreado_telefono ?? "",
          monitoreado_correo: header.monitoreado_correo ?? "",
          condicion: header.condicion ?? header.condicion_docente ?? "",
          area: header.area ?? header.area_monitoreo ?? "",
          numero_visitas: header.numero_visitas ?? "",
          fecha_aplicacion: parseDateOnlyValue(header.fecha_aplicacion),
          hora_inicio: header.hora_inicio ?? "",
          hora_fin: header.hora_fin ?? "",
          section_id: section?.id ?? question?.section_id ?? null,
          seccion_orden: section?.orden ?? null,
          seccion_titulo: section?.titulo ?? "",
          question_id: question?.id ?? answer?.question_id ?? null,
          orden_item: question?.orden ?? null,
          orden_in_section: question?.orden_in_section ?? null,
          pregunta_tipo: question?.tipo ?? "",
          pregunta: question?.texto ?? "",
          required: question?.required ?? false,
          respuesta_principal: answerPrimary(value),
          respuesta_si_no: value?.yn ?? "",
          respuesta_nivel: value?.nivel ?? "",
          respuesta_numero: numericAnswer,
          respuesta_texto: value?.text ?? "",
          respuesta_opcion: value?.option ?? "",
          respuesta_opciones: Array.isArray(value?.options) ? value.options.join(" | ") : "",
          observacion: value?.obs ?? "",
          archivo_nombre: value?.fileName ?? "",
          answer_created_at: parseDateValue(answer?.created_at),
          answer_updated_at: parseDateValue(answer?.updated_at),
          header_json: jsonText(run.header_json),
          footer_json: jsonText(run.footer_json),
          question_config_json: jsonText(question?.config_json),
          value_json: jsonText(value),
        });
      });
    });

    setExportProgress(80);
    return { columns, rows };
  };

  const exportReport = async (format: "csv" | "xlsx") => {
    if (exporting || !visibleRuns.length) return;
    setExportMenuOpen(false);
    setExporting(format);
    setExportProgress(5);
    try {
      const { columns, rows } = await buildAnalyticsExport();
      const stamp = new Date().toISOString().slice(0, 10);
      const monCode = selectedMonitoreo || "monitoreo";
      const baseName = `reporte_analitico_${monCode}_${stamp}`;
      setExportProgress(90);
      if (format === "csv") {
        exportAnalyticsCsv(`${baseName}.csv`, columns, rows);
      } else {
        await exportAnalyticsExcel(`${baseName}.xlsx`, "Respuestas", columns, rows);
      }
      setExportProgress(100);
      setToast({
        type: "ok",
        msg: `${rows.length} fila(s) exportadas correctamente en ${format.toUpperCase()}.`,
      });
    } catch (e: any) {
      setToast({ type: "err", msg: e?.message || "No se pudo generar el archivo." });
    } finally {
      window.setTimeout(() => {
        setExporting(null);
        setExportProgress(0);
      }, 400);
    }
  };

  const exportedBy = [profile?.nombres, profile?.apellido_paterno, profile?.apellido_materno]
    .filter(Boolean)
    .join(" ")
    .trim() || profile?.correo || profile?.email || "Usuario autenticado";

  const acceptPendingExport = async () => {
    const requested = pendingExport;
    if (!requested) return;
    setPendingExport(null);
    if (requested.action === "report") {
      await exportReport(requested.kind);
      return;
    }
    await exportRunPdf(requested.run);
  };

  const handleEdit = (run: RunRow) => {
    const dynFicha = run.template_id ? fichasByTemplate[run.template_id] : null;
    const mon = dynFicha ? monById[dynFicha.monitoreo_id] : null;
    if (!dynFicha || !mon) {
      setToast({ type: "err", msg: "No se pudo resolver la ficha." });
      return;
    }
    nav(
      `/app/monitoreo/${mon.codigo}/ficha/${dynFicha.codigo}?runId=${run.id}&mid=${encodeURIComponent(
        dynFicha.monitoreo_id
      )}&returnTo=reportes`
    );
  };

  const updateStatus = async (run: RunRow, next: "draft" | "final") => {
    if (!canChangeStatus(run)) return;
    const { error } = await supabase.from("form_run").update({ status: next }).eq("id", run.id);
    if (error) {
      setToast({ type: "err", msg: error.message });
      return;
    }
    setToast({ type: "ok", msg: `Estado actualizado a ${next}.` });
    setRuns((prev) => prev.map((r) => (r.id === run.id ? { ...r, status: next } : r)));
  };

  const deleteRun = async () => {
    if (!confirmDeleteRun || !canEditOrDelete(confirmDeleteRun)) return;
    setDeleteBusy(true);
    const run = confirmDeleteRun;
    try {
      await deleteFormRunAtomic(run.id);
    } catch (deleteError) {
      setToast({ type: "err", msg: deleteError instanceof Error ? deleteError.message : "No se pudo eliminar." });
      setDeleteBusy(false);
      return;
    }
    setToast({ type: "ok", msg: "Registro eliminado." });
    setRuns((prev) => prev.filter((r) => r.id !== run.id));
    setDeleteBusy(false);
    setConfirmDeleteOpen(false);
    setConfirmDeleteRun(null);
  };

  return (
    <div className="reports-page text-white">
      {toast && (
        <div className="fixed right-4 top-20 z-50">
          <div
            role="status"
            className={cls(
              "rounded-xl border px-4 py-3 text-sm font-medium shadow-xl backdrop-blur",
              toast.type === "ok"
                ? "border-emerald-500/35 bg-[var(--app-surface)] text-[var(--app-success)]"
                : "border-red-500/35 bg-[var(--app-surface)] text-[var(--app-danger)]"
            )}
          >
            {toast.msg}
          </div>
        </div>
      )}

      <header className="reports-hero rounded-2xl border p-4 sm:p-5">
        <div className="reports-hero-layout grid items-center gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="reports-hero-icon shrink-0"><IconReport /></div>
            <div className="min-w-0">
              <div className="reports-eyebrow">Inteligencia operativa</div>
              <h1 className="text-2xl font-bold tracking-tight sm:text-[1.7rem]">Reportes y Resultados</h1>
              <p className="mt-1 text-sm text-[var(--app-muted)]">
                {selectedMonitoreo ? "Consulta, administra y exporta los registros del monitoreo." : "Selecciona un monitoreo para consultar sus registros y resultados."}
              </p>
            </div>
          </div>
          <div className="reports-kpis grid grid-cols-3 gap-2">
            <div className="reports-kpi"><span>{selectedMonitoreo ? "Registros" : "Monitoreos"}</span><strong>{selectedMonitoreo ? visibleRuns.length : filteredMonitoreos.length}</strong></div>
            <div className="reports-kpi is-success"><span>{selectedMonitoreo ? "Finalizados" : "Disponibles"}</span><strong>{selectedMonitoreo ? visibleRuns.filter((run) => run.status === "final").length : filteredMonitoreos.filter((item) => item.is_active && !isMonitoreoExpiredLocal(item.fecha_fin)).length}</strong></div>
            <div className="reports-kpi is-warning"><span>{selectedMonitoreo ? "Borradores" : "Vencidos"}</span><strong>{selectedMonitoreo ? visibleRuns.filter((run) => run.status !== "final").length : filteredMonitoreos.filter((item) => isMonitoreoExpiredLocal(item.fecha_fin)).length}</strong></div>
          </div>
          <div className="relative flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setExportMenuOpen((open) => !open)}
            disabled={loading || exporting !== null || visibleRuns.length === 0}
            className={cls(
              "reports-export-button inline-flex min-w-44 items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition",
              loading || exporting !== null || visibleRuns.length === 0
                ? "border-white/10 text-white/30"
                : "border-white/10 bg-white/10 text-white/90 hover:bg-white/15"
            )}
          >
            <IconDownload />
            {exporting ? "Generando archivo..." : "Exportar datos"}
          </button>
          {exportMenuOpen && !exporting && (
            <div className="reports-export-menu absolute right-0 top-full z-30 mt-2 w-60 overflow-hidden rounded-xl border p-1.5 shadow-2xl">
              <button
                type="button"
                onClick={() => {
                  setExportMenuOpen(false);
                  setPendingExport({ action: "report", kind: "csv", label: "Reporte consolidado en CSV" });
                }}
                className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-white/10"
              >
                <span className="tone-text-green mt-0.5"><IconDownload /></span>
                <span>
                  <span className="block text-sm font-medium text-white">Exportar CSV</span>
                  <span className="block text-xs text-white/50">UTF-8 con BOM para Excel y BI</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setExportMenuOpen(false);
                  setPendingExport({ action: "report", kind: "xlsx", label: "Reporte consolidado en Excel" });
                }}
                className="flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-white/10"
              >
                <span className="tone-text-blue mt-0.5"><IconReport /></span>
                <span>
                  <span className="block text-sm font-medium text-white">Exportar Excel (.xlsx)</span>
                  <span className="block text-xs text-white/50">Tipos, filtros y encabezado congelado</span>
                </span>
              </button>
            </div>
          )}
          </div>
        </div>
      </header>

      {exporting && (
        <div className="reports-progress mt-3 rounded-xl border px-4 py-3">
          <div className="tone-text-blue flex items-center justify-between gap-3 text-xs">
            <span>Generando archivo analítico...</span>
            <span>{exportProgress}%</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{ width: `${exportProgress}%`, background: "var(--app-accent)" }}
            />
          </div>
        </div>
      )}

      {!selectedMonitoreo && (
        <div className="mt-5">
          <div className="reports-panel reports-toolbar rounded-2xl border p-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="flex items-start gap-3">
              <div className="reports-section-icon flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border">
                <IconReport />
              </div>
              <div>
                <div className="text-sm font-semibold">Selecciona un monitoreo</div>
                <div className="mt-1 text-xs text-[var(--app-muted)]">
                  Primero elige el monitoreo y luego verás sus reportes y resultados.
                </div>
              </div>
              </div>
              <div className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto">
                <div className="relative min-w-0 flex-1 lg:w-72">
                  <span className="reports-search-icon pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
                    <IconSearch />
                  </span>
                  <input
                    value={monitoreoSearch}
                    onChange={(e) => setMonitoreoSearch(e.target.value)}
                    placeholder="Buscar monitoreo..."
                    className="reports-control w-full rounded-xl border py-2.5 pl-9 pr-3 text-sm outline-none"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-[var(--app-muted)]">
                  Mostrar:
                  <select
                    value={String(monitoreoPageSize)}
                    onChange={(e) => setMonitoreoPageSize(Number(e.target.value))}
                    className="reports-control rounded-xl border px-3 py-2.5 text-sm outline-none"
                  >
                    <option value="10">10</option>
                    <option value="20">20</option>
                    <option value="50">50</option>
                  </select>
                </label>
              </div>
            </div>
          </div>

          <div className="reports-monitor-grid mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {monitoreos.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-white/60 sm:col-span-2 xl:col-span-3">
                No hay monitoreos disponibles para el año seleccionado.
              </div>
            ) : filteredMonitoreos.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-white/60 sm:col-span-2 xl:col-span-3">
                No se encontraron monitoreos.
              </div>
            ) : (
              pagedMonitoreos.map((m) => {
                const expired = isMonitoreoExpiredLocal(m.fecha_fin);
                const locked = !m.is_active;
                const disabled = locked;
                return (
                  <div
                    key={m.codigo}
                    className={cls(
                      "reports-monitor-card agebre-uniform-card flex h-[250px] w-full min-w-0 flex-col overflow-hidden rounded-2xl border p-5 text-left",
                      disabled ? "is-disabled opacity-80" : ""
                    )}
                  >
                    <div className="mb-4 flex h-10 shrink-0 items-start justify-between gap-3">
                      <div className="reports-card-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border">
                        <IconReport />
                      </div>
                      {locked ? (
                        <span className="reports-status-badge is-locked inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none">
                          <span className="h-1.5 w-1.5 rounded-full bg-current" />
                          Bloqueado
                        </span>
                      ) : expired ? (
                        <span className="reports-status-badge is-expired inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none">
                          <span className="h-1.5 w-1.5 rounded-full bg-current" />
                          Vencido
                        </span>
                      ) : (
                        <span className="reports-status-badge is-available inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none">
                          <span className="h-1.5 w-1.5 rounded-full bg-current" />
                          Disponible
                        </span>
                      )}
                    </div>

                    <h2 className="agebre-card-title h-12 shrink-0 text-base font-bold leading-[1.35] tracking-tight text-[var(--app-text)]">
                      {m.nombre}
                    </h2>

                    <div className="flex flex-1 flex-col pt-4">
                      <div className="reports-monitor-meta flex min-h-5 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 text-xs text-[var(--app-muted)]">
                        <span className="flex min-w-0 items-center gap-2">
                          <IconCalendar />
                          <span className="truncate">Vence: {formatDateOnly(m.fecha_fin)}</span>
                        </span>
                        <span className="reports-run-count inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-1 font-semibold">
                          <IconReport />
                          {monitoreoRunCounts[m.id] ?? 0} fichas
                        </span>
                      </div>
                    </div>

                    <div className="mt-auto grid shrink-0 grid-cols-2 gap-2 pt-4">
                      <button
                        type="button"
                        onClick={() => setReportMonitoreoModal(m)}
                        className="reports-secondary-action inline-flex h-9 min-w-0 w-full items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-semibold transition"
                      >
                        <IconEye />
                        Ver más
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => enterReportes(m.codigo)}
                        aria-label={`Ingresar a reportes de ${m.nombre}`}
                        className={cls(
                          "inline-flex h-9 min-w-0 w-full items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-semibold transition",
                          disabled
                            ? "cursor-not-allowed border-white/10 bg-black/20 text-white/45"
                            : "executive-primary-action"
                        )}
                      >
                        Ingresar
                        <IconArrow />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          {filteredMonitoreos.length > 0 && (
            <div className="reports-pagination mt-4 flex flex-col gap-3 rounded-2xl border px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
              <div>
                Mostrando {monitoreoStart}-{monitoreoEnd} de {filteredMonitoreos.length} monitoreos
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={monitoreoPageSafe <= 1}
                  onClick={() => setMonitoreoPage((p) => Math.max(1, p - 1))}
                  className={cls(
                    "rounded-xl border px-3 py-2 text-xs transition",
                    monitoreoPageSafe <= 1
                      ? "border-white/10 text-white/30"
                      : "border-white/10 bg-white/10 text-white/85 hover:bg-white/15"
                  )}
                >
                  Anterior
                </button>
                <span className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-white/75">
                  {monitoreoPageSafe} / {monitoreoTotalPages}
                </span>
                <button
                  type="button"
                  disabled={monitoreoPageSafe >= monitoreoTotalPages}
                  onClick={() => setMonitoreoPage((p) => Math.min(monitoreoTotalPages, p + 1))}
                  className={cls(
                    "rounded-xl border px-3 py-2 text-xs transition",
                    monitoreoPageSafe >= monitoreoTotalPages
                      ? "border-white/10 text-white/30"
                      : "border-white/10 bg-white/10 text-white/85 hover:bg-white/15"
                  )}
                >
                  Siguiente
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {reportMonitoreoModal && (
        <div className="agebre-modal-overlay fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="agebre-modal-content w-full max-w-3xl overflow-hidden rounded-3xl border border-white/10 bg-zinc-950 shadow-2xl shadow-black/40">
            <div className="border-b border-white/10 bg-white/[0.03] p-4 sm:p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-black/25 text-white/80">
                    <IconReport />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium uppercase tracking-[0.18em] text-white/45">Reportes</div>
                    <h2 className="agebre-modal-title mt-1 max-h-[78px] text-lg font-bold leading-[1.3] text-white sm:text-xl">
                      {reportMonitoreoModal.nombre}
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  title="Cerrar"
                  aria-label="Cerrar"
                  onClick={() => setReportMonitoreoModal(null)}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white/70 transition hover:border-white/20 hover:bg-white/10 hover:text-white"
                >
                  <IconClose />
                </button>
              </div>
            </div>

            <div className="space-y-4 p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-2">
                {!reportMonitoreoModal.is_active ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-100">
                    <span className="h-2 w-2 rounded-full bg-current" />
                    Bloqueado
                  </span>
                ) : isMonitoreoExpiredLocal(reportMonitoreoModal.fecha_fin) ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-100">
                    <span className="h-2 w-2 rounded-full bg-current" />
                    Vencido
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-100">
                    <span className="h-2 w-2 rounded-full bg-current" />
                    Disponible
                  </span>
                )}
                <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white/65">
                  <IconCalendar />
                  <span>Vence: {formatDateOnly(reportMonitoreoModal.fecha_fin)}</span>
                </div>
                <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white/65">
                  {temporalLabel(reportMonitoreoModal.fecha_fin)}
                </div>
              </div>

              {!reportMonitoreoModal.is_active && (
                <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
                  Este monitoreo está bloqueado para reportes.
                </div>
              )}

              <section className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-white/45">
                  <IconInfo />
                  Detalle
                </div>
                <div className="max-h-[34vh] overflow-y-auto whitespace-pre-wrap pr-1 text-sm leading-6 text-white/75">
                  {reportMonitoreoModal.descripcion || `Monitoreo ${reportMonitoreoModal.codigo} - Año ${reportMonitoreoModal.anio}.`}
                </div>
              </section>

              <div className="flex flex-col gap-2 border-t border-white/10 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setReportMonitoreoModal(null)}
                  className="inline-flex h-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 px-4 text-sm font-medium text-white/75 transition hover:border-white/20 hover:bg-white/10 hover:text-white"
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  disabled={!reportMonitoreoModal.is_active}
                  onClick={() => {
                    if (!reportMonitoreoModal.is_active) return;
                    enterReportes(reportMonitoreoModal.codigo);
                    setReportMonitoreoModal(null);
                  }}
                  className={cls(
                    "inline-flex h-10 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold transition",
                    reportMonitoreoModal.is_active
                      ? "executive-primary-action"
                      : "cursor-not-allowed border-white/10 bg-white/5 text-white/40"
                  )}
                >
                  Ingresar a reportes
                  <IconArrow />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedMonitoreo && (
        <div className="reports-panel reports-current mt-5 flex items-center justify-between rounded-2xl border px-4 py-3">
          <div className="text-sm">
            Monitoreo actual: <span className="font-semibold">{selectedMonitoreoRow?.nombre || selectedMonitoreo}</span>
          </div>
          <button
            type="button"
            onClick={() => setSelectedMonitoreo("")}
            className="reports-secondary-action rounded-lg border px-3 py-1.5 text-xs font-semibold"
          >
            Cambiar monitoreo
          </button>
        </div>
      )}

      {/* Filtros */}
      {selectedMonitoreo && <div className="reports-panel reports-filters mt-5 rounded-2xl border p-4">
        <div className="mb-3 flex items-center gap-2.5"><div className="reports-section-icon flex h-9 w-9 items-center justify-center rounded-xl border"><IconSearch /></div><div><div className="reports-eyebrow">Segmentación</div><div className="text-sm font-bold">Filtros del reporte</div></div></div>
        <div className="reports-filter-grid grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
          <label className="block">
            <div className="mb-2 text-xs font-medium text-white/70">Año</div>
            <select
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="reports-control w-full rounded-xl border px-3 py-2.5 text-sm outline-none"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
              {!years.length && <option value={year}>{year}</option>}
            </select>
          </label>

          <label className="block">
            <div className="mb-2 text-xs font-medium text-white/70">Ficha</div>
            <select
              value={selectedFicha}
              onChange={(e) => setSelectedFicha(e.target.value)}
              className="reports-control w-full rounded-xl border px-3 py-2.5 text-sm outline-none"
            >
              <option value="ALL">Todas las fichas</option>
              {monitoreoFichas.map((f) => (
                <option key={f.id} value={f.form_template_id ?? ""}>
                  {f.titulo || f.codigo}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <div className="mb-2 text-xs font-medium text-white/70">Estado</div>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="reports-control w-full rounded-xl border px-3 py-2.5 text-sm outline-none"
            >
              <option value="ALL">Todos</option>
              <option value="draft">En proceso</option>
              <option value="final">Finalizada</option>
            </select>
          </label>

          {canSeeAll && (
            <label className="block">
              <div className="mb-2 text-xs font-medium text-white/70">Rol creador</div>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="reports-control w-full rounded-xl border px-3 py-2.5 text-sm outline-none"
              >
                <option value="ALL">Todos</option>
                <option value="admin">Administrador</option>
                <option value="jefe_area">Jefe de área</option>
                <option value="director">Director(a)</option>
                <option value="responsable_cdd">Responsable CdD</option>
                <option value="user">Usuario</option>
              </select>
            </label>
          )}

          <label className="block">
            <div className="mb-2 text-xs font-medium text-white/70">Buscar monitor</div>
            <input
              value={monitorQuery}
              onChange={(e) => setMonitorQuery(e.target.value)}
              placeholder="Nombre del monitor"
              className="reports-control w-full rounded-xl border px-3 py-2.5 text-sm outline-none"
            />
          </label>

          <label className="block">
            <div className="mb-2 text-xs font-medium text-white/70">Buscar colegio</div>
            <input
              value={colegioQuery}
              onChange={(e) => setColegioQuery(e.target.value)}
              placeholder="Nombre de la IE"
              className="reports-control w-full rounded-xl border px-3 py-2.5 text-sm outline-none"
            />
          </label>

          <div className="flex flex-col justify-end gap-1.5">
            <div className="text-xs font-medium text-[var(--app-muted)]">
              {loading ? "Cargando..." : `${visibleRuns.length} resultado(s)`}
            </div>
            {(selectedFicha !== "ALL" || status !== "ALL" || roleFilter !== "ALL" || monitorQuery.trim() !== "" || colegioQuery.trim() !== "") && (
              <button
                type="button"
                onClick={() => {
                  setSelectedFicha("ALL");
                  setStatus("ALL");
                  setRoleFilter("ALL");
                  setMonitorQuery("");
                  setColegioQuery("");
                }}
                className="w-fit text-xs font-semibold text-[var(--app-accent)] underline underline-offset-4"
              >
                Limpiar filtros
              </button>
            )}
          </div>

          <label className="block">
            <div className="mb-2 text-xs font-medium text-white/70">Mostrar</div>
            <select
              value={String(pageSize)}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="reports-control w-full rounded-xl border px-3 py-2.5 text-sm outline-none"
            >
              <option value="10">10</option>
              <option value="20">20</option>
              <option value="50">50</option>
            </select>
          </label>
        </div>
      </div>}

      {selectedMonitoreo && err && (
        <div className="mt-4 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-100">
          {err}
        </div>
      )}

      {/* Lista mobile */}
      {selectedMonitoreo && <div className="mt-5 space-y-3 md:hidden">
        {loading ? (
          <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-6 text-sm text-white/60">
            Cargando...
          </div>
        ) : visibleRuns.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-6 text-sm text-white/60">
            Sin registros.
          </div>
        ) : (
          pagedRuns.map((r) => {
            const ficha = r.template_id ? fichasByTemplate[r.template_id] : null;
            const mon = ficha ? monById[ficha.monitoreo_id] : null;
            const fichaCodigo = r.template_id ? templates[r.template_id]?.codigo || "-" : "-";
            const creator = profiles[r.created_by];
            const statusText = statusLabel(r.status);
            const creatorName = getCreatorName(creator);

            const monitoreado = r.docente?.trim() || "-";
            const institucion = r.institucion_educativa?.trim() || "-";
            const firmaSospechosa = crossDeviceFlags.has(r.id);

            return (
              <div
                key={r.id}
                className={cls(
                  "reports-panel reports-run-card rounded-2xl border p-4",
                  firmaSospechosa && "border-red-500/50 bg-red-500/[0.06]"
                )}
              >
                {firmaSospechosa && (
                  <div className="mb-2 flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-1 text-[11px] font-semibold text-red-200" title="Docente y monitor firmaron desde el mismo celular. Revise las fotos de verificación en Firmas.">
                    ⚠ Posible suplantación: mismas firmas desde un solo celular
                  </div>
                )}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{mon?.nombre || "Monitoreo"}</div>
                    <div className="text-xs text-white/60">Ficha: {fichaCodigo}</div>
                  </div>
                  {canChangeStatus(r) ? (
                    <button
                      type="button"
                      title={r.status === "final" ? "Pasar a borrador" : "Finalizar ficha"}
                      onClick={() => updateStatus(r, r.status === "final" ? "draft" : "final")}
                      className={cls(
                        "badge-interactive rounded-lg border px-2 py-1 text-xs",
                        statusText === "final"
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-100 badge-green"
                          : "border-white/10 bg-white/5 badge-muted"
                      )}
                    >
                      {statusText}
                    </button>
                  ) : (
                    <div
                      className={cls(
                        "rounded-lg border px-2 py-1 text-xs",
                        statusText === "final"
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-100 badge-green"
                          : "border-white/10 bg-white/5 badge-muted"
                      )}
                    >
                      {statusText}
                    </div>
                  )}
                </div>
                <div className="mt-1 truncate text-xs text-white/50">{fmtDateShort(r.created_at)}</div>
                <div className="mt-2 text-xs text-white/60">
                  {canSeeAll && <div>Por: {creatorName}</div>}
                  <RunSummary monitoreado={monitoreado} institucion={institucion} />
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <ActionIconButton title="Vista previa" onClick={() => previewRunPdf(r)}>
                    <IconEye />
                  </ActionIconButton>
                  {canEditOrDelete(r) && (
                    <ActionIconButton title="Editar" onClick={() => handleEdit(r)} disabled={!canEditOrDelete(r)}>
                      <IconEdit />
                    </ActionIconButton>
                  )}
                  <ActionIconButton title="Exportar PDF" onClick={() => setPendingExport({ action: "run_pdf", kind: "pdf", label: "Ficha individual en PDF", run: r })}>
                    <IconPdf />
                  </ActionIconButton>
                  {canEditOrDelete(r) && (
                    <ActionIconButton title="Firmas" onClick={() => setSignatureModalRun(r)}>
                      <IconSignature />
                    </ActionIconButton>
                  )}
                  {canChangeStatus(r) && (
                    <ActionIconButton
                      title={r.status === "final" ? "Pasar a borrador" : "Finalizar"}
                      onClick={() => updateStatus(r, r.status === "final" ? "draft" : "final")}
                      disabled={!canChangeStatus(r)}
                    >
                      {r.status === "final" ? <IconDraft /> : <IconFinalize />}
                    </ActionIconButton>
                  )}
                  {canEditOrDelete(r) && (
                    <ActionIconButton
                      title="Eliminar"
                      onClick={() => {
                        setConfirmDeleteRun(r);
                        setConfirmDeleteOpen(true);
                      }}
                      disabled={!canEditOrDelete(r)}
                      danger
                    >
                      <IconTrash />
                    </ActionIconButton>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>}

      {selectedMonitoreo && !loading && visibleRuns.length > 0 && (
        <div className="mt-3 flex flex-col gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/70 md:hidden">
          <div>
            Mostrando {pageStart}-{pageEnd} de {visibleRuns.length}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              className={cls(
                "rounded-lg border px-2 py-1",
                currentPage <= 1 ? "border-white/10 text-white/30" : "border-white/10 bg-white/10 text-white/90 hover:bg-white/15"
              )}
            >
              Anterior
            </button>
            <span>
              Pagina {currentPage} de {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              className={cls(
                "rounded-lg border px-2 py-1",
                currentPage >= totalPages
                  ? "border-white/10 text-white/30"
                  : "border-white/10 bg-white/10 text-white/90 hover:bg-white/15"
              )}
            >
              Siguiente
            </button>
          </div>
        </div>
      )}

      {/* Tabla desktop */}
      {selectedMonitoreo && <div className="reports-panel reports-table-panel mt-5 hidden overflow-hidden rounded-2xl border md:block">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="text-sm text-white/70">
            Total: <span className="text-white">{visibleRuns.length}</span>
          </div>
          {!loading && visibleRuns.length > 0 && (
            <div className="flex items-center gap-2 text-xs text-white/70">
              <span>
                Mostrando {pageStart}-{pageEnd}
              </span>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1}
                className={cls(
                  "rounded-lg border px-2 py-1",
                  currentPage <= 1 ? "border-white/10 text-white/30" : "border-white/10 bg-white/10 text-white/90 hover:bg-white/15"
                )}
              >
                Anterior
              </button>
              <span>
                Pagina {currentPage} de {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages}
                className={cls(
                  "rounded-lg border px-2 py-1",
                  currentPage >= totalPages
                    ? "border-white/10 text-white/30"
                    : "border-white/10 bg-white/10 text-white/90 hover:bg-white/15"
                )}
              >
                Siguiente
              </button>
            </div>
          )}
        </div>
        <div className="w-full overflow-x-auto">
          <table className="reports-table min-w-[820px] w-full">
            <thead>
              <tr className="text-left text-xs text-white/60">
                <th className="px-4 py-3">Monitoreo / Ficha</th>
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3 w-80">{canSeeAll ? "Creador / Resumen" : "Resumen"}</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td className="px-4 py-6 text-sm text-white/60" colSpan={5}>
                    Cargando...
                  </td>
                </tr>
              ) : visibleRuns.length === 0 ? (
                <tr>
                  <td className="px-4 py-6 text-sm text-white/60" colSpan={5}>
                    Sin registros.
                  </td>
                </tr>
              ) : (
                pagedRuns.map((r) => {
                  const ficha = r.template_id ? fichasByTemplate[r.template_id] : null;
                  const mon = ficha ? monById[ficha.monitoreo_id] : null;
                  const fichaCodigo = r.template_id ? templates[r.template_id]?.codigo || "-" : "-";
                  const creator = profiles[r.created_by];
                  const statusText = statusLabel(r.status);
                  const creatorName = getCreatorName(creator);
                  const monitoreado = r.docente?.trim() || "-";
                  const institucion = r.institucion_educativa?.trim() || "-";
                  const firmaSospechosa = crossDeviceFlags.has(r.id);

                  return (
                    <tr key={r.id} className={cls("border-t border-white/10 text-sm", firmaSospechosa && "bg-red-500/[0.06]")}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-white/90">{mon?.nombre || "-"}</div>
                        <div className="text-xs text-white/60">Ficha: {fichaCodigo}</div>
                        {firmaSospechosa && (
                          <div className="mt-1 inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-red-200" title="Docente y monitor firmaron desde el mismo celular. Revise las fotos de verificación en Firmas.">
                            ⚠ Posible suplantación
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-white/70">{fmtDateShort(r.created_at)}</td>
                      <td className="px-4 py-3 align-top">
                        {canSeeAll && <div className="mb-1 text-xs text-white/70">Por: {creatorName}</div>}
                        <RunSummary monitoreado={monitoreado} institucion={institucion} />
                      </td>
                      <td className="px-4 py-3">
                        {canChangeStatus(r) ? (
                          <button
                            type="button"
                            title={r.status === "final" ? "Pasar a borrador" : "Finalizar ficha"}
                            onClick={() => updateStatus(r, r.status === "final" ? "draft" : "final")}
                            className={cls(
                              "badge-interactive rounded-lg border px-2 py-1 text-xs",
                              statusText === "final"
                                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-100 badge-green"
                                : "border-white/10 bg-white/5 badge-muted"
                            )}
                          >
                            {statusText}
                          </button>
                        ) : (
                          <span
                            className={cls(
                              "rounded-lg border px-2 py-1 text-xs",
                              statusText === "final"
                                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-100 badge-green"
                                : "border-white/10 bg-white/5 badge-muted"
                            )}
                          >
                            {statusText}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          <ActionIconButton title="Vista previa" onClick={() => previewRunPdf(r)}>
                            <IconEye />
                          </ActionIconButton>
                          {canEditOrDelete(r) && (
                            <ActionIconButton title="Editar" onClick={() => handleEdit(r)} disabled={!canEditOrDelete(r)}>
                              <IconEdit />
                            </ActionIconButton>
                          )}
                          <ActionIconButton title="Exportar PDF" onClick={() => setPendingExport({ action: "run_pdf", kind: "pdf", label: "Ficha individual en PDF", run: r })}>
                            <IconPdf />
                          </ActionIconButton>
                          {canEditOrDelete(r) && (
                            <ActionIconButton title="Firmas" onClick={() => setSignatureModalRun(r)}>
                              <IconSignature />
                            </ActionIconButton>
                          )}
                          {canChangeStatus(r) && (
                            <ActionIconButton
                              title={r.status === "final" ? "Pasar a borrador" : "Finalizar"}
                              onClick={() =>
                                updateStatus(
                                  r,
                                  r.status === "final" ? "draft" : "final"
                                )
                              }
                              disabled={!canChangeStatus(r)}
                            >
                              {r.status === "final" ? <IconDraft /> : <IconFinalize />}
                            </ActionIconButton>
                          )}
                          {canEditOrDelete(r) && (
                            <ActionIconButton
                              title="Eliminar"
                              onClick={() => {
                                setConfirmDeleteRun(r);
                                setConfirmDeleteOpen(true);
                              }}
                              disabled={!canEditOrDelete(r)}
                              danger
                            >
                              <IconTrash />
                            </ActionIconButton>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>}

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Eliminar registro"
        description="¿Seguro que deseas eliminar este registro? Esta acción no se puede deshacer."
        confirmText="Eliminar"
        cancelText="Cancelar"
        variant="danger"
        busy={deleteBusy}
        onClose={() => !deleteBusy && setConfirmDeleteOpen(false)}
        onConfirm={deleteRun}
      />
      <SignatureRequestModal
        run={signatureModalRun}
        onClose={() => setSignatureModalRun(null)}
      />
      <DataExportConsentDialog
        open={pendingExport !== null}
        exportKind={pendingExport?.kind ?? "pdf"}
        exportLabel={pendingExport?.label ?? "Exportación de información"}
        exportedBy={exportedBy}
        context={{
          monitoring_code: selectedMonitoreo || null,
          run_id: pendingExport?.action === "run_pdf" ? pendingExport.run.id : null,
        }}
        onClose={() => setPendingExport(null)}
        onAccepted={acceptPendingExport}
      />
      {previewPdfUrl && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4">
          <div className="flex h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-white/10 bg-slate-950 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-white/10 px-4 py-3">
              <div className="min-w-0 flex-1 pr-2">
                <div className="truncate text-sm font-semibold text-white">Vista previa</div>
                <div
                  className="mt-0.5 text-xs text-white/60"
                  style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}
                >
                  {previewPdfTitle}
                </div>
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  className="shrink-0 whitespace-nowrap rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/80"
                  onClick={() => window.open(previewPdfUrl, "_blank", "noopener,noreferrer")}
                >
                  Abrir aparte
                </button>
                <button
                  type="button"
                  className="shrink-0 whitespace-nowrap rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/80"
                  onClick={() => {
                    URL.revokeObjectURL(previewPdfUrl);
                    setPreviewPdfUrl(null);
                    setPreviewPdfTitle("");
                  }}
                >
                  Cerrar
                </button>
              </div>
            </div>
            <iframe
              title="Vista previa PDF"
              src={`${previewPdfUrl}#toolbar=0&navpanes=0`}
              className="min-h-0 flex-1 bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
}





