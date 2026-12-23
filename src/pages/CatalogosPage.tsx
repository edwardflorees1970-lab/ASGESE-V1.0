import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { ConfirmDialog } from "../components/ConfirmDialog";

const catalogs = [
  ["cat_nivel", "Niveles"],
  ["cat_modalidad", "Modalidades"],
  ["cat_ugel", "UGEL"],
  ["cat_distrito", "Distritos"],
  ["cat_departamento", "Departamentos"],
  ["cat_provincia", "Provincias"],
  ["cat_dre", "DRE"],
] as const;

type CatalogKey = (typeof catalogs)[number][0];
type Row = { id: string; nombre: string };

export function CatalogosPage() {
  const [table, setTable] = useState<CatalogKey>("cat_nivel");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<Row | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Row | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const load = async (target: CatalogKey = table) => {
    setLoading(true);
    const { data, error } = await supabase.from(target).select("id,nombre").order("nombre");
    setLoading(false);
    if (error) {
      setNotice({ type: "err", text: error.message });
      return;
    }
    setRows((data ?? []) as Row[]);
  };

  useEffect(() => {
    void load(table);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("es");
    if (!q) return rows;
    return rows.filter((row) => row.nombre.toLocaleLowerCase("es").includes(q));
  }, [rows, search]);

  const activeLabel = catalogs.find(([code]) => code === table)?.[1] ?? "Catálogo";

  const save = async () => {
    const clean = name.trim();
    if (!clean || saving) return;
    setSaving(true);
    setNotice(null);
    const result = editing
      ? await supabase.from(table).update({ nombre: clean }).eq("id", editing.id)
      : await supabase.from(table).insert({ nombre: clean });
    setSaving(false);
    if (result.error) {
      setNotice({ type: "err", text: result.error.message });
      return;
    }
    setName("");
    setEditing(null);
    setNotice({ type: "ok", text: editing ? "Valor actualizado correctamente." : "Valor agregado al catálogo." });
    await load(table);
  };

  const confirmRemove = async () => {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    setNotice(null);
    const { error } = await supabase.from(table).delete().eq("id", pendingDelete.id);
    setDeleting(false);
    if (error) {
      setNotice({ type: "err", text: "No se puede eliminar porque está en uso o no tienes permiso: " + error.message });
      setPendingDelete(null);
      return;
    }
    setNotice({ type: "ok", text: `Se eliminó "${pendingDelete.nombre}".` });
    setPendingDelete(null);
    await load(table);
  };

  return (
    <div className="space-y-5">
      <header className="agebre-surface rounded-2xl border p-5">
        <div className="text-xs font-bold uppercase tracking-widest text-[var(--app-accent)]">Administración</div>
        <h1 className="mt-1 text-2xl font-bold text-[var(--app-text)]">Catálogos</h1>
        <p className="mt-1 text-sm text-[var(--app-muted)]">Gestión centralizada de valores usados por instituciones y formularios.</p>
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

      <div className="grid gap-5 lg:grid-cols-[18rem_1fr]">
        <aside className="agebre-surface rounded-2xl border p-3">
          <div className="mb-2 px-2 text-[11px] font-bold uppercase tracking-wider text-[var(--app-muted)]">Catálogos del sistema</div>
          {catalogs.map(([code, label]) => (
            <button
              key={code}
              type="button"
              aria-pressed={table === code}
              onClick={() => {
                setTable(code);
                setEditing(null);
                setName("");
                setSearch("");
                setNotice(null);
              }}
              className={`mb-1 min-h-[40px] w-full rounded-xl px-3 py-2 text-left text-sm font-semibold transition ${
                table === code
                  ? "executive-primary-action"
                  : "text-[var(--app-text)] hover:bg-[var(--app-surface-2)]"
              }`}
            >
              {label}
            </button>
          ))}
        </aside>

        <section className="agebre-surface rounded-2xl border p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[var(--app-text)]">{activeLabel}</h2>
              <p className="text-xs text-[var(--app-muted)]">{rows.length} registro(s) en este catálogo</p>
            </div>
            <div className="relative w-full sm:w-64">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Buscar en ${activeLabel.toLowerCase()}...`}
                aria-label={`Buscar en ${activeLabel}`}
                className="dashboard-control h-10 w-full rounded-xl border pl-3 pr-8 text-xs"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2 top-1/2 -translate-y-1/2 px-1 text-xs font-bold text-[var(--app-muted)]"
                >
                  ×
                </button>
              )}
            </div>
          </div>

          <form
            className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <label className="block flex-1">
              <span className="mb-1.5 block text-xs font-semibold text-[var(--app-text)]">
                {editing ? `Editando valor en ${activeLabel}` : `Nuevo valor para ${activeLabel}`}
              </span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Escribe el nombre del valor..."
                className="dashboard-control h-11 w-full rounded-xl border px-3 text-sm"
              />
            </label>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={saving || !name.trim()}
                className="executive-primary-action h-11 rounded-xl px-5 text-sm font-semibold disabled:opacity-50"
              >
                {saving ? "Guardando..." : editing ? "Guardar cambio" : "Agregar"}
              </button>
              {editing && (
                <button
                  type="button"
                  onClick={() => { setEditing(null); setName(""); }}
                  className="h-11 rounded-xl border border-[var(--app-border)] px-4 text-sm font-semibold text-[var(--app-text)] hover:bg-[var(--app-surface-2)]"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>

          <div className="mt-4 divide-y divide-[var(--app-border)]">
            {loading ? (
              <div className="py-8 text-center text-sm text-[var(--app-muted)]">Cargando valores de {activeLabel}...</div>
            ) : !filteredRows.length ? (
              <div className="py-8 text-center text-sm text-[var(--app-muted)]">
                {search ? "No se encontraron valores con esa búsqueda." : "Aún no hay valores registrados en este catálogo."}
              </div>
            ) : (
              filteredRows.map((row) => (
                <div key={row.id} className="flex items-center gap-2 py-2.5">
                  <span className="flex-1 text-sm font-medium text-[var(--app-text)]">{row.nombre}</span>
                  <button
                    type="button"
                    onClick={() => { setEditing(row); setName(row.nombre); }}
                    className="min-h-[38px] rounded-lg border border-[var(--app-border)] px-3 py-1.5 text-xs font-semibold text-[var(--app-text)] hover:bg-[var(--app-surface-2)]"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(row)}
                    className="min-h-[38px] rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-[var(--app-danger)] hover:bg-red-500/15"
                  >
                    Eliminar
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Eliminar valor de catálogo"
        description={`¿Deseas eliminar "${pendingDelete?.nombre ?? ""}" de ${activeLabel}? Esta acción no se puede deshacer.`}
        confirmText="Eliminar"
        cancelText="Cancelar"
        variant="danger"
        busy={deleting}
        onConfirm={() => void confirmRemove()}
        onClose={() => setPendingDelete(null)}
      />
    </div>
  );
}
