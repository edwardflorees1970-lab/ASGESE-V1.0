import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";

type Role = { code: string; name: string; description: string | null; is_system: boolean; is_active: boolean };
type Module = { code: string; name: string; sort_order: number };
type Permission = { module_code: string; can_view: boolean; can_manage: boolean };

const slug = (value: string) =>
  value
    .trim()
    .toLocaleLowerCase("es")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 50);

export function RolesPermisosPage() {
  const [roles, setRoles] = useState<Role[]>([]);
  const [modules, setModules] = useState<Module[]>([]);
  const [selected, setSelected] = useState("");
  const [permissions, setPermissions] = useState<Record<string, Permission>>({});
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [savingModule, setSavingModule] = useState<string | null>(null);
  const [savedModule, setSavedModule] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const load = async () => {
    setLoading(true);
    const [roleRes, moduleRes] = await Promise.all([
      supabase.from("app_role").select("code,name,description,is_system,is_active").order("name"),
      supabase.from("app_module").select("code,name,sort_order").eq("is_active", true).order("sort_order"),
    ]);
    setLoading(false);
    if (roleRes.error || moduleRes.error) {
      throw new Error(roleRes.error?.message || moduleRes.error?.message);
    }
    const nextRoles = (roleRes.data ?? []) as Role[];
    setRoles(nextRoles);
    setModules(((moduleRes.data ?? []) as Module[]).filter((m) => m.code !== "indicadores_cdd"));
    setSelected((current) => current || nextRoles[0]?.code || "");
  };

  useEffect(() => {
    void (async () => {
      try {
        await load();
      } catch (e) {
        setNotice({ type: "err", text: e instanceof Error ? e.message : "No se pudo cargar la configuración." });
      }
    })();
  }, []);

  useEffect(() => {
    if (!selected) return;
    supabase
      .from("role_module_permission")
      .select("module_code,can_view,can_manage")
      .eq("role_code", selected)
      .then(({ data, error }) => {
        if (error) {
          setNotice({ type: "err", text: error.message });
          return;
        }
        setPermissions(Object.fromEntries(((data ?? []) as Permission[]).map((row) => [row.module_code, row])));
      });
  }, [selected]);

  const selectedRole = useMemo(() => roles.find((role) => role.code === selected), [roles, selected]);

  const createRole = async () => {
    const code = slug(name);
    if (code.length < 2) {
      setNotice({ type: "err", text: "Ingresa un nombre de rol válido (mínimo 2 caracteres)." });
      return;
    }
    setCreating(true);
    setNotice(null);
    const { error } = await supabase
      .from("app_role")
      .insert({ code, name: name.trim(), description: description.trim() || null });
    setCreating(false);
    if (error) {
      setNotice({ type: "err", text: error.message });
      return;
    }
    setName("");
    setDescription("");
    setNotice({ type: "ok", text: "Rol creado correctamente." });
    await load();
    setSelected(code);
  };

  const setPermission = async (moduleCode: string, field: "can_view" | "can_manage", checked: boolean) => {
    const current = permissions[moduleCode] ?? { module_code: moduleCode, can_view: false, can_manage: false };
    const next = { ...current, [field]: checked };
    if (field === "can_manage" && checked) next.can_view = true;
    if (field === "can_view" && !checked) next.can_manage = false;
    setSavingModule(moduleCode);
    setNotice(null);
    const { error } = await supabase
      .from("role_module_permission")
      .upsert({ role_code: selected, module_code: moduleCode, can_view: next.can_view, can_manage: next.can_manage });
    setSavingModule(null);
    if (error) {
      setNotice({ type: "err", text: error.message });
      return;
    }
    setPermissions((value) => ({ ...value, [moduleCode]: next }));
    setSavedModule(moduleCode);
    window.setTimeout(() => setSavedModule((cur) => (cur === moduleCode ? null : cur)), 2000);
  };

  const toggleRole = async () => {
    if (!selectedRole || selectedRole.is_system) return;
    setNotice(null);
    const { error } = await supabase
      .from("app_role")
      .update({ is_active: !selectedRole.is_active, updated_at: new Date().toISOString() })
      .eq("code", selectedRole.code);
    if (error) {
      setNotice({ type: "err", text: error.message });
      return;
    }
    setNotice({ type: "ok", text: selectedRole.is_active ? "Rol desactivado." : "Rol activado." });
    await load();
  };

  return (
    <div className="space-y-5">
      <header className="agebre-surface rounded-2xl border p-5">
        <div className="text-xs font-bold uppercase tracking-widest text-[var(--app-accent)]">Administración</div>
        <h1 className="mt-1 text-2xl font-bold text-[var(--app-text)]">Roles y permisos</h1>
        <p className="mt-1 text-sm text-[var(--app-muted)]">Crea roles y define los módulos que pueden ver o gestionar.</p>
      </header>

      {notice && (
        <div
          role={notice.type === "err" ? "alert" : "status"}
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            notice.type === "err"
              ? "border-red-500/35 bg-red-500/10 text-[var(--app-danger)]"
              : "border-emerald-500/35 bg-emerald-500/10 text-[var(--app-success)]"
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[22rem_1fr]">
        <section className="agebre-surface rounded-2xl border p-4">
          <h2 className="font-bold text-[var(--app-text)]">Roles del sistema</h2>
          <div className="mt-3 space-y-2">
            {loading ? (
              <div className="py-4 text-xs text-[var(--app-muted)]">Cargando roles...</div>
            ) : (
              roles.map((role) => (
                <button
                  key={role.code}
                  type="button"
                  aria-pressed={selected === role.code}
                  onClick={() => setSelected(role.code)}
                  className={`w-full rounded-xl border px-3 py-2.5 text-left text-sm transition ${
                    selected === role.code
                      ? "border-[var(--app-accent)] bg-[color-mix(in_srgb,var(--app-accent)_12%,var(--app-surface))]"
                      : "border-[var(--app-border)] bg-[var(--app-surface-2)] hover:border-[var(--app-accent)]"
                  }`}
                >
                  <div className="font-semibold text-[var(--app-text)]">{role.name}</div>
                  <div className="text-xs text-[var(--app-muted)]">
                    {role.is_active ? "Activo" : "Inactivo"}
                    {role.is_system ? " · Sistema" : ""}
                  </div>
                </button>
              ))
            )}
          </div>

          <form
            className="mt-5 space-y-3 border-t border-[var(--app-border)] pt-4"
            onSubmit={(event) => {
              event.preventDefault();
              void createRole();
            }}
          >
            <div className="text-sm font-bold text-[var(--app-text)]">Nuevo rol</div>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[var(--app-text)]">Nombre del rol</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Coordinador territorial"
                className="dashboard-control h-10 w-full rounded-xl border px-3 text-sm"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[var(--app-text)]">Descripción opcional</span>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe el alcance del rol..."
                rows={2}
                className="dashboard-control w-full rounded-xl border px-3 py-2 text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={creating || name.trim().length < 2}
              className="executive-primary-action min-h-[42px] w-full rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50"
            >
              {creating ? "Creando rol..." : "Crear rol"}
            </button>
          </form>
        </section>

        <section className="agebre-surface rounded-2xl border p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-[var(--app-text)]">{selectedRole?.name || "Permisos por módulo"}</h2>
              <p className="text-xs text-[var(--app-muted)]">Ver controla el acceso; gestionar habilita operaciones de escritura.</p>
            </div>
            {selectedRole && !selectedRole.is_system && (
              <button
                type="button"
                onClick={() => void toggleRole()}
                className="min-h-[38px] rounded-xl border border-[var(--app-border)] px-3 py-1.5 text-xs font-semibold text-[var(--app-text)] hover:bg-[var(--app-surface-2)]"
              >
                {selectedRole.is_active ? "Desactivar rol" : "Activar rol"}
              </button>
            )}
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--app-border)] text-left text-xs uppercase tracking-wider text-[var(--app-muted)]">
                  <th className="py-2.5">Módulo</th>
                  <th className="w-24 text-center">Ver</th>
                  <th className="w-28 text-center">Gestionar</th>
                  <th className="w-28 text-right">Estado</th>
                </tr>
              </thead>
              <tbody>
                {modules.map((module) => {
                  const p = permissions[module.code];
                  const isSaving = savingModule === module.code;
                  const isSaved = savedModule === module.code;
                  return (
                    <tr key={module.code} className="border-b border-[var(--app-border)]">
                      <td className="py-3 font-medium text-[var(--app-text)]">{module.name}</td>
                      <td className="text-center">
                        <button
                          type="button"
                          role="switch"
                          aria-label={`Ver ${module.name}`}
                          aria-checked={Boolean(p?.can_view)}
                          disabled={isSaving}
                          onClick={() => void setPermission(module.code, "can_view", !p?.can_view)}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition disabled:opacity-50 ${
                            p?.can_view
                              ? "border-[var(--app-accent-strong)] bg-[var(--app-accent)]"
                              : "border-[var(--app-border)] bg-[var(--app-surface-3)]"
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                              p?.can_view ? "translate-x-5" : "translate-x-1"
                            }`}
                          />
                        </button>
                      </td>
                      <td className="text-center">
                        <button
                          type="button"
                          role="switch"
                          aria-label={`Gestionar ${module.name}`}
                          aria-checked={Boolean(p?.can_manage)}
                          disabled={isSaving}
                          onClick={() => void setPermission(module.code, "can_manage", !p?.can_manage)}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition disabled:opacity-50 ${
                            p?.can_manage
                              ? "border-[var(--app-accent-strong)] bg-[var(--app-accent)]"
                              : "border-[var(--app-border)] bg-[var(--app-surface-3)]"
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
                              p?.can_manage ? "translate-x-5" : "translate-x-1"
                            }`}
                          />
                        </button>
                      </td>
                      <td className="text-right text-xs">
                        {isSaving ? (
                          <span className="text-[var(--app-muted)]">Guardando...</span>
                        ) : isSaved ? (
                          <span className="font-semibold text-[var(--app-success)]">✓ Guardado</span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
