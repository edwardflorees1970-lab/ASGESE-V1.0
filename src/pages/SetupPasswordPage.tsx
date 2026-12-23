import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../app/AuthProvider";
import { supabase } from "../lib/supabaseClient";
import { isStrongPassword } from "../lib/userImport";
import logoAgebreUrl from "../assets/escudo_peru.png";

export function SetupPasswordPage() {
  const { loading, user, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const rules = [
    { label: "Al menos 8 caracteres", ok: password.length >= 8 },
    { label: "Una letra mayúscula (A–Z)", ok: /[A-Z]/.test(password) },
    { label: "Una letra minúscula (a–z)", ok: /[a-z]/.test(password) },
    { label: "Un número (0–9)", ok: /\d/.test(password) },
    { label: "Un carácter especial (!@#...)", ok: /[^A-Za-z0-9]/.test(password) },
  ];
  const matches = confirmation.length > 0 && password === confirmation;
  const mismatch = confirmation.length > 0 && password !== confirmation;
  const canSubmit = !busy && isStrongPassword(password) && matches;

  const save = async () => {
    if (!isStrongPassword(password)) {
      setMessage("Completa todos los requisitos de seguridad de la contraseña.");
      return;
    }
    if (password !== confirmation) {
      setMessage("Las contraseñas no coinciden. Verifica ambos campos.");
      return;
    }
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setBusy(false);
      setMessage(error.message);
      return;
    }
    await refreshProfile();
    setBusy(false);
    navigate("/app", { replace: true });
  };

  return (
    <main className="agebre-app-shell grid min-h-screen place-items-center px-4 py-8">
      <section className="agebre-surface w-full max-w-md rounded-3xl border p-6 shadow-2xl">
        <div className="flex items-center gap-3">
          <div className="grid h-12 w-12 place-items-center rounded-xl border border-[var(--app-border)] bg-white shadow-xs">
            <img src={logoAgebreUrl} alt="Escudo institucional ASGESE" className="h-10 w-10 object-contain" />
          </div>
          <div>
            <div className="text-lg font-extrabold tracking-wide text-[var(--app-text)]">ASGESE</div>
            <div className="text-xs font-semibold uppercase tracking-widest text-[var(--app-muted)]">Seguridad de cuenta</div>
          </div>
        </div>

        <h1 className="mt-6 text-2xl font-bold text-[var(--app-text)]">Cambia tu contraseña temporal</h1>
        <p className="mt-2 text-sm text-[var(--app-muted)]">Antes de continuar, crea una contraseña personal que solo tú conozcas.</p>

        {loading ? (
          <div className="mt-6 text-sm text-[var(--app-muted)]">Validando sesión...</div>
        ) : !user ? (
          <div className="mt-6 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-[var(--app-text)]">
            Inicia sesión con el correo y la contraseña temporal entregados por el administrador.
            <div className="mt-3">
              <Link to="/login" className="font-semibold text-[var(--app-accent)] underline">Ir al inicio de sesión</Link>
            </div>
          </div>
        ) : (
          <form
            className="mt-6 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <div className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-2)] p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--app-muted)]">Requisitos de seguridad</div>
              <ul className="mt-2 space-y-1 text-xs">
                {rules.map((rule) => (
                  <li key={rule.label} className={`flex items-center gap-2 ${rule.ok ? "font-semibold text-[var(--app-success)]" : "text-[var(--app-muted)]"}`}>
                    <span aria-hidden="true">{rule.ok ? "✓" : "○"}</span>
                    <span>{rule.label}</span>
                  </li>
                ))}
              </ul>
            </div>

            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-[var(--app-text)]">Nueva contraseña</span>
              <div className="relative">
                <input
                  type={showPass ? "text" : "password"}
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => { setPassword(event.target.value); setMessage(""); }}
                  placeholder="Crea una contraseña segura"
                  className="dashboard-control h-11 w-full rounded-xl border pl-3.5 pr-16 text-sm outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-xs font-semibold text-[var(--app-accent)] hover:underline"
                >
                  {showPass ? "Ocultar" : "Ver"}
                </button>
              </div>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-[var(--app-text)]">Confirmar contraseña</span>
              <div className="relative">
                <input
                  type={showConfirm ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirmation}
                  onChange={(event) => { setConfirmation(event.target.value); setMessage(""); }}
                  placeholder="Repite la nueva contraseña"
                  aria-invalid={mismatch}
                  className={`dashboard-control h-11 w-full rounded-xl border pl-3.5 pr-16 text-sm outline-none ${mismatch ? "border-red-500" : matches ? "border-emerald-500" : ""}`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-xs font-semibold text-[var(--app-accent)] hover:underline"
                >
                  {showConfirm ? "Ocultar" : "Ver"}
                </button>
              </div>
              {mismatch && <p className="mt-1 text-xs font-semibold text-[var(--app-danger)]">Las contraseñas no coinciden.</p>}
              {matches && <p className="mt-1 text-xs font-semibold text-[var(--app-success)]">✓ Las contraseñas coinciden</p>}
            </label>

            {message && (
              <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-[var(--app-danger)]">
                {message}
              </div>
            )}

            <button
              type="submit"
              disabled={!canSubmit}
              className="executive-primary-action min-h-[44px] w-full rounded-xl px-4 py-3 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? "Guardando contraseña..." : "Guardar contraseña e ingresar"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
