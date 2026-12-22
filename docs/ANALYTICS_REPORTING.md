# Módulo de Reportes Institucionales Personalizados (ASGESE BI)

## 1. Propósito y alcance funcional

El módulo **Reportes personalizados** (`/app/reportes-analiticos`, permiso `reportes_analiticos`) integra dentro del Sistema de Supervisión **ASGESE — UGEL 06** un estudio analítico dinámico con capacidades inspiradas en Power BI, permitiendo a directivos, jefes de área y especialistas construir reportes institucionales a medida directamente sobre la base de datos en producción.

### Capacidades funcionales implementadas

1. **Constructor BI (Lienzo dinámico):**
   - **Indicadores configurables (KPIs):** activación y desactivación dinámica de 7 métricas clave (*Total de fichas, Finalizadas, En proceso, Tasa de cierre %, Especialistas activos, IIEE monitoreadas, Promedio por monitor*).
   - **Lienzo de visualizaciones interactivas:** creación, edición en vivo, cambio de ancho y eliminación de gráficos combinando 9 dimensiones (*Especialista/Monitor, REI, Distrito, Nivel educativo, Institución educativa, Monitoreo, Ficha/Instrumento, Estado, Mes de registro*), 6 métricas (*Total, Finalizadas, En proceso, % Cierre, IIEE únicas, Especialistas*) y 6 tipos de gráfico (*Barras horizontales, Barras verticales, Barras apiladas por estado, Circular/Dona, Línea de tendencia y Área acumulada*), con ordenamiento y Top-N.
   - **Filtro cruzado interactivo (Cross-filtering):** hacer clic en cualquier barra, sector o fila de la tabla dinámica filtra en tiempo real todos los KPIs, visualizaciones y la matriz del lienzo.
   - **Tabla dinámica multidimensional (Pivot Table):** cruce configurable de cualquier dimensión en **Filas** × cualquier dimensión en **Columnas** × cualquier **Criterio/Métrica**, con inversión rápida de ejes (`⇄`), mapa de calor condicional, buscador en vivo y fila/columna de totales generales.
   - **Biblioteca de plantillas:** 4 plantillas institucionales preconfiguradas + guardado, carga y eliminación de diseños personalizados por usuario.
2. **Preguntas y variables:**
   - Explorador interactivo con buscador y selector de pregunta/variable, alternador visual (*Circular / Barras / Tabla de frecuencias*), consolidado de resultados y matrices por institución, REI, distrito y nivel.
3. **Tablero ejecutivo:**
   - KPIs consolidados, alertas automáticas de monitores que requieren atención (*sin actividad* o *sin cierre*) y comparativos apilados por especialista, REI, distrito y mes.
4. **Detalle operativo:**
   - Matrices cruzadas por monitor/REI × nivel, buscador en vivo, selector de columnas visibles y paginación sobre el detalle institucional.
5. **Exportación e impresión oficial:**
   - **Excel (`.xlsx`)** con tipado nativo (enteros, porcentajes, fechas) y autofiltro.
   - **CSV (`.csv`)** en UTF-8 con BOM compatible con Excel.
   - **PDF oficial (`.pdf`)** en formato A4 horizontal con encabezado institucional `ASGESE · UGEL 06`, criterios aplicados, KPIs seleccionados, tabla dinámica o detalle y paginación.
   - **Impresión directa (`Imprimir`)** con hoja de estilos `@media print` optimizada para A4 horizontal y membrete oficial.
   - **Imagen PNG** independiente con detalle completo para cualquier gráfico, matriz o tabla dinámica.

---

## 2. Arquitectura técnica

### Integración con base de datos y seguridad

Power BI continúa leyendo mediante el pooler. El módulo web **no expone credenciales externas**: consume exclusivamente RPCs de Supabase con la sesión autenticada del usuario, respetando las políticas **RLS** y la exclusión en servidor de registros de prueba (`is_test = false`).

La migración `2026-08-01_analytics_reporting.sql` provee:

- relación normalizada de cada ficha con institución y monitoreo;
- vistas `analytics_run_fact` y `analytics_answer_fact` con `security_invoker`;
- índices por dimensiones territoriales, fechas, preguntas y respuestas;
- RPCs: `report_filter_options`, `report_executive_summary`, `report_monitor_detail` y `report_question_results`;
- límite de 15 segundos por consulta analítica y control de volumen (máximo 20 000 filas en exportación detallada).

### Componentes frontend

- `src/pages/AnalyticsReportsPage.tsx`: orquestador del estudio BI, barra de comandos, gestión de plantillas, exportación oficial e impresión.
- `src/lib/biPivotEngine.ts`: motor puro y determinístico de normalización de dimensiones, cálculo de KPIs, filtro cruzado, agregación de series, generación de tabla dinámica 2D, serialización de exportaciones y persistencia local de plantillas.
- `src/components/reports/BiStudioView.tsx`: lienzo interactivo de KPIs configurables, constructor de visualizaciones Recharts y tabla dinámica con mapa de calor.
- `src/components/reports/ReportFilterPanel.tsx`: panel lateral colapsable de filtros y criterios con pie de acción fijo sin solapamiento.
- `src/components/reports/QuestionResultsReportView.tsx`: explorador interactivo de preguntas, variables y matrices de respuesta.
- `src/components/reports/ExecutiveReportView.tsx` y `src/components/reports/MonitorDetailReportView.tsx`: vistas ejecutiva y operativa con selector de columnas.
- `src/components/reports/ReportCharts.tsx`: biblioteca compartida de gráficos Recharts, modales ampliados y exportación PNG.
- `src/lib/analyticsReportPdf.ts` y `src/lib/analyticsReportExport.ts`: generación de documentos oficiales PDF, Excel y CSV.

---

## 3. Reglas de integridad de datos

- `is_test = false` se aplica en servidor dentro de la vista base y no puede desactivarse desde la interfaz.
- Se excluye el estado técnico `borrador`; las fichas activas se clasifican en `Finalizada` (`final`) y `En proceso` (`draft`).
- Dimensiones vacías o sin asignar se normalizan de forma explícita (`Sin REI`, `Sin distrito`, `Sin dato`) evitando ejes en blanco.
- Sí/No se calcula sobre respuestas válidas; Sí/No con nivel separa respuesta y nivel como ejes independientes.
- En opción múltiple el denominador es el número de fichas que respondieron (la suma de alternativas puede superar 100 %).
- El acceso al módulo exige confirmación de confidencialidad (`DataAccessConsentDialog`, aviso `ASGESE-DATA-EXPORT-2026-08`).

---

## 4. Verificación y pruebas

### Pruebas automatizadas

- `src/lib/biPivotEngine.test.ts`: normalización de dimensiones, KPIs institucionales, agregación de series, filtro cruzado y exportación de tablas dinámicas.
- `src/lib/analyticsReportExport.test.ts`: generación de columnas y filas tipadas para reportes ejecutivos, de preguntas y de detalle.
- `npm run check`: ejecuta verificación de tipos (`tsc -b`), análisis estático (`eslint --max-warnings 9`), cobertura de pruebas (`vitest --coverage`) y compilación de producción (`vite build`).

### Consultas SQL de control en Supabase

```sql
select public.report_filter_options('{}'::jsonb);
select public.report_executive_summary('{}'::jsonb);
select public.report_monitor_detail('{"year":"2026"}'::jsonb, 10, 0);
select public.report_question_results('{"year":"2026"}'::jsonb);
```
