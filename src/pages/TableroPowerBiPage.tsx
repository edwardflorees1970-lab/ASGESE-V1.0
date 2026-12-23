import { useState } from "react";

// Informe de Power BI incrustado. La direccion se puede cambiar con VITE_POWERBI_REPORT_URL.
const DEFAULT_REPORT_URL =
  "https://app.powerbi.com/view?r=eyJrIjoiNjdiMTE1ZGYtZmM0My00NzExLTkxZDEtYjg5MmJkZTA1YjllIiwidCI6Ijk4MjAxZmVmLWQ5ZjYtNGU2OC04NGY1LWMyNzA1MDc0ZTM0MiIsImMiOjR9";

export function TableroPowerBiPage() {
  const configured = (import.meta.env.VITE_POWERBI_REPORT_URL as string | undefined)?.trim();
  const reportUrl = configured || DEFAULT_REPORT_URL;
  const [loaded, setLoaded] = useState(false);

  return (
    <div className="dashboard-shell min-w-0 pb-6 text-white">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <span className="dashboard-tone-blue rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.13em]">
            Power BI
          </span>
          <h1 className="mt-3 text-2xl font-semibold tracking-[-0.035em] text-[var(--app-text)] sm:text-3xl">Tablero Power BI</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-[var(--app-muted)]">
            Avance de fichas y metas por especialista, asistencia del personal y respuestas, con datos en vivo.
          </p>
        </div>
        <a
          href={reportUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="executive-primary-action inline-flex min-h-[40px] items-center rounded-xl px-4 py-2 text-xs font-semibold transition"
        >
          Abrir en pantalla completa
        </a>
      </header>

      <section className="dashboard-panel relative mt-5 overflow-hidden rounded-2xl p-2 sm:p-3" aria-label="Tablero Power BI">
        {!loaded && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[var(--app-surface)]/90 text-sm text-[var(--app-muted)] backdrop-blur-xs">
            <span className="h-7 w-7 animate-spin rounded-full border-2 border-[var(--app-accent)] border-t-transparent" />
            <span>Cargando tablero interactivo de Power BI...</span>
          </div>
        )}
        <div className="min-h-[65dvh] w-full md:min-h-0" style={{ aspectRatio: "1024 / 612" }}>
          <iframe
            title="Tablero ASGESE en Power BI"
            src={reportUrl}
            onLoad={() => setLoaded(true)}
            className="h-full min-h-[65dvh] w-full rounded-xl border-0 md:min-h-0"
            allowFullScreen
            loading="lazy"
            referrerPolicy="no-referrer"
            sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms"
          />
        </div>
      </section>
    </div>
  );
}
