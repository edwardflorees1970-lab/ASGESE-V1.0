import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { useAuth } from "../app/AuthProvider";
import { useAppConfig } from "../app/AppConfigProvider";
import { roleLabel } from "../lib/roles";
import { DashboardSelect, SearchableFilter } from "../components/dashboard/DashboardWidgets";
import { SkeletonCards } from "../components/Skeleton";

type MonitoreoRow = {
  id: string;
  codigo: string;
  nombre: string;
  anio: number;
  fecha_inicio: string;
  fecha_fin: string;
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

function cls(...xs: Array<string | false | null | undefined>) {
  return xs.filter(Boolean).join(" ");
}

function fmtDate(iso: string) {
  try {
    return new Intl.DateTimeFormat("es-PE", { dateStyle: "medium" }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function AssignmentIcon({ type = "assign" }: { type?: "assign" | "users" | "calendar" }) {
  if (type === "users") return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20M9.5 10.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM17 8h4M19 6v4" /></svg>;
  if (type === "calendar") return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M6 3v3M18 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1Z" /></svg>;
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM3 21v-2a6 6 0 0 1 10.5-4M17 12v8M13 16h8" /></svg>;
}

export function AsignacionesPage() {
  const { canManageModule } = useAuth();
  const { isTestMode } = useAppConfig();
  const canManageAssignments = canManageModule("asignaciones");
  const now = new Date();
  const [year, setYear] = useState(String(now.getFullYear()));
  const [years, setYears] = useState<string[]>([]);
  const [monitoreos, setMonitoreos] = useState<MonitoreoRow[]>([]);
  const [monitoreoId, setMonitoreoId] = useState<string>("");

  const [users, setUsers] = useState<ProfileRow[]>([]);
  const [assignments, setAssignments] = useState<Record<string, boolean>>({});
  // Meta de fichas por usuario (vacio = sin meta). Con alguna meta definida, solo suben quienes tengan meta.
  const [metas, setMetas] = useState<Record<string, number>>({});
  const [metaDrafts, setMetaDrafts] = useState<Record<string, string>>({});
  const [roles, setRoles] = useState<Array<{ code: string; name: string }>>([]);
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [roleAssignments, setRoleAssignments] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [toast, setToast] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  // Years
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
      const { data, error } = await supabase
        .from("monitoreo_catalog")
        .select("id, codigo, nombre, anio, fecha_inicio, fecha_fin")
        .eq("anio", Number(year))
        .eq("is_test", isTestMode)
        .order("nombre", { ascending: true });
      if (!alive) return;
      if (error) {
        setToast({ type: "err", msg: error.message });
        return;
      }
      const list = (data ?? []) as MonitoreoRow[];
      setMonitoreos(list);
      setMonitoreoId((current) => current && list.some((m) => m.id === current) ? current : list[0]?.id || "");
    })();
    return () => {
      alive = false;
    };
  }, [year, isTestMode]);

  // Usuarios
  useEffect(() => {
    let alive = true;
    (async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, role, nombres, apellido_paterno, apellido_materno, correo, email")
        .order("apellido_paterno", { ascending: true });
      if (!alive) return;
      if (error) {
        setToast({ type: "err", msg: error.message });
        return;
      }
      setUsers((data ?? []) as ProfileRow[]);
      const { data: roleData } = await supabase.from("app_role").select("code,name").eq("is_active", true).order("name");
      setRoles((roleData ?? []) as Array<{ code: string; name: string }>);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Asignaciones por monitoreo
  useEffect(() => {
    if (!monitoreoId) return;
    let alive = true;
    (async () => {
      setLoading(true);
      const [{ data, error }, roleResult] = await Promise.all([supabase
        .from("monitoreo_asignacion")
        .select("id, monitoreo_id, user_id, meta_fichas")
        .eq("monitoreo_id", monitoreoId), supabase.from("monitoreo_role_asignacion").select("role_code").eq("monitoreo_id", monitoreoId)]);
      if (!alive) return;
      if (error) {
        setToast({ type: "err", msg: error.message });
        setLoading(false);
        return;
      }
      const map: Record<string, boolean> = {};
      const metaMap: Record<string, number> = {};
      (data ?? []).forEach((r: any) => {
        map[r.user_id] = true;
        if (r.meta_fichas != null) metaMap[r.user_id] = r.meta_fichas;
      });
      setAssignments(map);
      setMetas(metaMap);
      setMetaDrafts({});
      setRoleAssignments(Object.fromEntries((roleResult.data ?? []).map((row: any) => [row.role_code, true])));
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [monitoreoId]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    const byRole = roleFilter === "ALL" ? users : users.filter((u) => u.role === roleFilter);
    if (!term) return byRole;
    return byRole.filter((u) => {
      const full = [
        u.apellido_paterno,
        u.apellido_materno,
        u.nombres,
        u.correo,
        u.email,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return full.includes(term);
    });
  }, [users, q, roleFilter]);

  const toggleRoleAssignment = async (roleCode: string) => {
    if (!canManageAssignments || !monitoreoId) return;
    setSaving(`role:${roleCode}`);
    const assigned = !roleAssignments[roleCode];
    const { error } = await supabase.rpc("set_monitoreo_role_assignment", { p_monitoreo_id: monitoreoId, p_role_code: roleCode, p_assigned: assigned });
    if (error) setToast({ type: "err", msg: error.message });
    else {
      setRoleAssignments((value) => ({ ...value, [roleCode]: assigned }));
      const { data } = await supabase.from("monitoreo_asignacion").select("user_id, meta_fichas").eq("monitoreo_id", monitoreoId);
      setAssignments(Object.fromEntries((data ?? []).map((row: any) => [row.user_id, true])));
      setMetas(Object.fromEntries((data ?? []).filter((row: any) => row.meta_fichas != null).map((row: any) => [row.user_id, row.meta_fichas])));
      setToast({ type: "ok", msg: assigned ? "Rol asignado al monitoreo." : "Asignacion por rol retirada." });
    }
    setSaving(null);
  };

  const saveMeta = async (u: ProfileRow) => {
    if (!canManageAssignments || !monitoreoId) return;
    const raw = (metaDrafts[u.id] ?? "").trim();
    const current = metas[u.id];
    if (raw === "" && current == null) return;
    const value = raw === "" ? null : Number(raw);
    if (value !== null && (!Number.isInteger(value) || value < 0 || value > 100000)) {
      setToast({ type: "err", msg: "La meta debe ser un número entero de 0 en adelante." });
      return;
    }
    if (value === (current ?? null)) {
      setMetaDrafts((prev) => {
        const next = { ...prev };
        delete next[u.id];
        return next;
      });
      return;
    }
    setSaving(`meta:${u.id}`);
    const { error } = await supabase
      .from("monitoreo_asignacion")
      .update({ meta_fichas: value })
      .eq("monitoreo_id", monitoreoId)
      .eq("user_id", u.id);
    if (error) setToast({ type: "err", msg: error.message });
    else {
      setMetas((prev) => {
        const next = { ...prev };
        if (value === null) delete next[u.id];
        else next[u.id] = value;
        return next;
      });
      setMetaDrafts((prev) => {
        const next = { ...prev };
        delete next[u.id];
        return next;
      });
      setToast({ type: "ok", msg: value === null ? "Meta retirada." : "Meta guardada." });
    }
    setSaving(null);
  };

  const toggleAssign = async (u: ProfileRow) => {
    if (!canManageAssignments) return;
    if (!monitoreoId) return;
    setSaving(u.id);
    try {
      if (assignments[u.id]) {
        const { error } = await supabase
          .from("monitoreo_asignacion")
          .delete()
          .eq("monitoreo_id", monitoreoId)
          .eq("user_id", u.id);
        if (error) throw new Error(error.message);
        setAssignments((prev) => {
          const next = { ...prev };
          delete next[u.id];
          return next;
        });
        setMetas((prev) => {
          const next = { ...prev };
          delete next[u.id];
          return next;
        });
      } else {
        const { error } = await supabase.from("monitoreo_asignacion").insert({
          monitoreo_id: monitoreoId,
          user_id: u.id,
        });
        if (error) throw new Error(error.message);
        setAssignments((prev) => ({ ...prev, [u.id]: true }));
      }
    } catch (e: any) {
      setToast({ type: "err", msg: e?.message || "No se pudo actualizar." });
    } finally {
      setSaving(null);
    }
  };

  const metaEntries = Object.values(metas);
  const metaTotal = metaEntries.reduce((sum, n) => sum + n, 0);
  const hasMetas = metaEntries.length > 0;
  const selected = monitoreos.find((m) => m.id === monitoreoId);
  const yearOptions = useMemo(
    () => (years.length ? years : [year]).map((item) => ({ value: item, label: item })),
    [year, years]
  );
  const monitoreoOptions = useMemo(
    () => monitoreos.map((item) => ({ value: item.id, label: item.nombre })),
    [monitoreos]
  );

  return (
    <div className="assignments-page space-y-5 text-white">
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

      <header className="assignments-hero rounded-2xl border p-4 sm:p-5">
        <div className="assignments-hero-layout grid items-center gap-4">
          <div className="flex min-w-0 items-center gap-3"><div className="assignments-hero-icon"><AssignmentIcon /></div><div><div className="assignments-eyebrow">Gestión de acceso</div><h1 className="text-2xl font-bold tracking-tight sm:text-[1.7rem]">Asignaciones</h1><p className="mt-1 text-sm text-[var(--app-muted)]">Asigna usuarios a monitoreos activos por periodo de vigencia.</p></div></div>
          <div className="assignments-kpis grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="assignments-kpi"><span>Usuarios</span><strong>{filtered.length}</strong></div>
            <div className="assignments-kpi is-success"><span>Asignados</span><strong>{filtered.filter((user) => assignments[user.id]).length}</strong></div>
            <div className="assignments-kpi is-pending"><span>Disponibles</span><strong>{filtered.filter((user) => !assignments[user.id]).length}</strong></div>
            <div className="assignments-kpi"><span>Meta total</span><strong>{hasMetas ? metaTotal : "—"}</strong></div>
          </div>
        </div>
      </header>

      <section className="assignments-panel assignments-controls rounded-2xl border p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <DashboardSelect label="Año" value={year} options={yearOptions} onChange={setYear} />

        <div className="min-w-0 sm:col-span-2">
          <SearchableFilter
            label="Monitoreo"
            value={monitoreoId}
            options={monitoreoOptions}
            allLabel="Selecciona un monitoreo"
            includeAll={false}
            onChange={setMonitoreoId}
            placeholder="Buscar monitoreo..."
          />
        </div>
      </div>

      {selected && (
        <div className="assignments-period mt-3 flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold">
          <AssignmentIcon type="calendar" />
          Vigencia: {fmtDate(selected.fecha_inicio)} → {fmtDate(selected.fecha_fin)}
        </div>
      )}
      </section>

      {hasMetas && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-[var(--app-text)]">
          Este monitoreo tiene metas por especialista: solo pueden subir fichas los usuarios con meta asignada. Quien sube más que su meta
          lo puede hacer; esas fichas se marcan como excedente.
        </div>
      )}

      <section className="assignments-panel rounded-2xl border p-4 sm:p-5">
        <div className="assignments-eyebrow">Asignacion masiva</div>
        <div className="mt-1 text-sm font-bold text-[var(--app-text)]">Asignar un rol completo</div>
        <p className="mt-1 text-xs text-[var(--app-muted)]">Incluye a los usuarios actuales del rol sin reemplazar asignaciones manuales.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{roles.map((role) => { const assigned = Boolean(roleAssignments[role.code]); return <button key={role.code} type="button" disabled={!canManageAssignments || saving === `role:${role.code}`} onClick={() => toggleRoleAssignment(role.code)} className={cls("rounded-xl border px-3 py-2 text-left text-sm", assigned ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-100" : "border-white/10 bg-white/5 text-[var(--app-text)]")}><div className="font-semibold">{role.name}</div><div className="text-xs opacity-70">{saving === `role:${role.code}` ? "Actualizando..." : assigned ? "Rol asignado" : "Asignar rol"}</div></button>; })}</div>
      </section>

      <section className="assignments-panel rounded-2xl border p-4 sm:p-5">
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5"><div className="assignments-section-icon"><AssignmentIcon type="users" /></div><div><div className="assignments-eyebrow">Directorio</div><div className="text-sm font-bold">Usuarios</div><p className="mt-0.5 text-xs text-[var(--app-muted)]">Asigna usuarios uno por uno a este monitoreo y define cuántas fichas debe subir cada uno.</p></div></div>
          <div className="flex w-full gap-2 sm:max-w-xl"><select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="dashboard-control rounded-xl border px-3 py-2 text-sm"><option value="ALL">Todos los roles</option>{roles.map((role) => <option key={role.code} value={role.code}>{role.name}</option>)}</select><input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar usuario..."
            className="dashboard-control min-w-0 flex-1 rounded-xl border px-3 py-2 outline-none placeholder:text-white/30"
          /></div>
        </div>

        {loading ? (
          <div className="grid gap-2 md:grid-cols-2">
            <SkeletonCards count={4} />
          </div>
        ) : (
          <div className="grid gap-2 md:grid-cols-2">
            {filtered.map((u) => {
              const name =
                [u.apellido_paterno, u.apellido_materno, u.nombres]
                  .filter(Boolean)
                  .join(" ")
                  .trim() ||
                u.correo ||
                u.email ||
                "Usuario";
              const assigned = !!assignments[u.id];
              return (
                <div
                  key={u.id}
                  className={cls("assignment-user-card flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5", assigned && "is-assigned")}
                >
                  <div>
                    <div className="text-sm font-semibold text-[var(--app-text)]">{name}</div>
                    <div className="text-xs text-[var(--app-muted)]">{u.correo || u.email}</div>
                    <div className="mt-1 text-[10px] uppercase tracking-wide text-[var(--app-muted-2)]">{roles.find((role) => role.code === u.role)?.name || roleLabel(u.role)}</div>
                  </div>
                  {assigned && (
                    <label className="ml-auto flex flex-col items-end text-[10px] uppercase tracking-wide text-[var(--app-muted-2)]">
                      Meta de fichas
                      <input
                        type="number"
                        min={0}
                        inputMode="numeric"
                        disabled={!canManageAssignments || saving === `meta:${u.id}`}
                        placeholder="Sin meta"
                        value={metaDrafts[u.id] ?? (metas[u.id] != null ? String(metas[u.id]) : "")}
                        onChange={(e) => setMetaDrafts((prev) => ({ ...prev, [u.id]: e.target.value }))}
                        onBlur={() => saveMeta(u)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                        }}
                        className="dashboard-control mt-1 w-24 rounded-lg border px-2 py-1 text-right text-sm normal-case tracking-normal"
                      />
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleAssign(u)}
                    disabled={!canManageAssignments || saving === u.id}
                    className={cls(
                      "badge-interactive rounded-lg px-3 py-1.5 text-xs",
                      assigned
                        ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-100 badge-green"
                        : "border badge-info"
                    )}
                  >
                    {saving === u.id ? "..." : assigned ? "Asignado" : canManageAssignments ? "Asignar" : "Solo lectura"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
