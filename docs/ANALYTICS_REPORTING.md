# Módulo de Reportes Institucionales Personalizados (ASGESE BI Studio)

## 1. Propósito y alcance funcional

El módulo **Reportes BI** (`/app/reportes-analiticos`, permiso `reportes_analiticos`) integra dentro del Sistema de Supervisión **ASGESE — UGEL 06** un estudio analítico interactivo con arquitectura inspirada en **Power BI Desktop**, diseñado bajo principios de usabilidad UX/UI orientados a baja carga cognitiva, visibilidad continua del estado y toma de decisiones ejecutivas sobre datos reales de producción.

### Capacidades funcionales implementadas

1. **Arquitectura de Estudio Power BI Desktop:**
   - **Ribbon compacta de 1 fila:** título editable con indicador explícito (`✎`), marca temporal relativa (*"Actualizado hace unos segundos"*), selector de **4 paletas visuales en vivo** (*Azul UGEL, Esmeralda Gestión, Ejecutivo Pizarra, Terracota y Ámbar*), galería de **Plantillas** (con plantilla recomendada y beneficios verificables), menú consolidado **`Exportar ▾`**, **`Modo Presentación`** a pantalla completa limpia y botón primario **`+ Nuevo visual`**.
   - **Segmentadores en vivo (*Slicers*) + Chips removibles:** franja interactiva sobre el lienzo (*Estado, Nivel educativo, Distrito, Mes*) con recálculo instantáneo en memoria y fila de chips activos (`×`) con borrado granular o total.
   - **Lienzo con cuadrícula de puntos (*dot-grid canvas*):** selección visual de gráficos activos, Resumen Ejecutivo Inteligente (*Smart Narrative*) recalculado en tiempo real, tira de 7 indicadores KPI configurables y tarjetas limpias sin sobrecarga de controles.
   - **Panel lateral DERECHO acoplable** (Bottom Sheet deslizable en móvil/tablet):
     - **`Visuales`:** galería de 6 íconos gráficos (*Barras H, Barras V, Apiladas, Dona, Línea, Área*), inspector de propiedades del visual activo (dimensión o pregunta de ficha, métrica, orden, Top N, ancho, etiquetas, mover `← / →`, duplicar y quitar) y selector de KPIs/Narrativa.
     - **`Campos`:** explorador jerárquico de **Indicadores (`Σ`)**, **Dimensiones (`⊞`)** y **Preguntas/Variables de fichas (`?`)** con inserción directa al lienzo en 1 clic.
     - **`Filtros`:** acordeón colapsable con vista previa del valor seleccionado por sección, fechas `Desde / Hasta` lado a lado con **validación en línea** y botón inferior con conteo en vivo (**`Ver N fichas`**).
   - **Barra inferior de Hojas (Power BI / Excel):** 6 hojas especializadas (`Constructor BI`, `Informe de monitoreo`, `Tabla dinámica`, `Preguntas y variables`, `Tablero ejecutivo`, `Detalle operativo`).
2. **Generador de Informe Técnico del Especialista (`Informe de monitoreo`):**
   - Selectores rápidos de **Especialista / Responsable** (con atajo *"Filtrar solo mis avances"*), **Monitoreo** y **Ficha / Instrumento**.
   - Encabezado formal editable (`N.° de Informe`, `Asunto`, `Destinatario`, `Especialista`, `Cargo / Área`).
   - Consolidado real de **Avance operativo y Cumplimiento de meta** (integrado con `monitoreo_meta_avance`), **Resultados por Monitoreo**, **Desempeño del contenido por Ficha y Bloque Temático** (índice de cumplimiento promedio por ficha y por sección real de `form_section`, Top 5 Fortalezas vs. Top 5 Brechas Prioritarias), **Cobertura territorial y concentración de observaciones por Distrito/Nivel/REI**, **Análisis con interpretación automática por pregunta** (*Logro alto / Sin alerta / Avance moderado / Brecha prioritaria / Dato contextual*, reconociendo polaridad inversa y preguntas contextuales) y **Listado nominal focalizado de IIEE con observaciones** (filtrable por pregunta, distrito y criticidad).
   - Sección editable de **Interpretación general, Logros, Dificultades y Recomendaciones** pre-redactada desde los datos reales + **Anexo compacto de IIEE monitoreadas**.
   - Descarga directa en **PDF oficial A4 vertical** (con Escudo del Perú, marca UGEL 06 y membrete `MINEDU · DRELM · UGEL 06 · ASGESE`, barras vectoriales y bloque de firma), **Word editable (`.doc`)** y **Excel consolidado multi-hoja (`.xlsx`, hasta 7 pestañas incluyendo `6. IIEE con Alertas`)**.
3. **Exportación e impresión oficial:**
   - **Excel (`.xlsx`)** con tipado nativo (enteros, porcentajes, fechas) y autofiltro.
   - **CSV (`.csv`)** en UTF-8 con BOM.
   - **PDF oficial (`.pdf`)** en A4 horizontal con membrete `ASGESE · UGEL 06`, síntesis ejecutiva (*Smart Narrative*), criterios aplicados, KPIs seleccionados, tabla dinámica o detalle y paginación.
   - **Impresión directa (`Imprimir reporte A4`)** con hoja `@media print` y encabezado institucional.
   - **Imagen PNG** independiente con vista ampliada y detalle numérico para cada visualización o tabla.

---

## 2. Arquitectura técnica

### Integración con base de datos y seguridad

Power BI continúa leyendo mediante el pooler. El módulo web **no expone credenciales externas**: consume exclusivamente RPCs de Supabase con la sesión autenticada del usuario, respetando las políticas **RLS** y excluyendo en servidor los registros de prueba (`is_test = false`).

La migración `2026-08-01_analytics_reporting.sql` provee:

- relación normalizada de cada ficha con institución y monitoreo;
- vistas `analytics_run_fact` y `analytics_answer_fact` con `security_invoker`;
- índices por dimensiones territoriales, fechas, preguntas y respuestas;
- RPCs: `report_filter_options`, `report_executive_summary`, `report_monitor_detail` y `report_question_results`;
- límite de 15 segundos por consulta analítica y control de volumen (máximo 20 000 filas en exportación detallada).

### Componentes frontend

- `src/pages/AnalyticsReportsPage.tsx`: orquestador del estudio BI, Ribbon, Slicers, chips activos, stepper de progreso, barra de hojas inferior, Modo Presentación, plantillas y salida oficial.
- `src/lib/biPivotEngine.ts`: motor puro de normalización de dimensiones, paletas BI, Slicers, *Smart Narrative*, cálculo de KPIs, filtro cruzado, agregación de series, tabla dinámica 2D, exportación y persistencia local de plantillas.
- `src/components/reports/BiInspectorPanel.tsx`: panel derecho acoplable estilo Power BI (`Visuales`, `Campos`, `Filtros` en acordeón con validación inline) y Bottom Sheet móvil.
- `src/components/reports/BiStudioView.tsx`: lienzo con cuadrícula de puntos, *Smart Narrative*, tarjetas seleccionables (dimensiones + preguntas/variables) y hoja dedicada `BiPivotSheetView` con mapa de calor.
- `src/components/reports/QuestionResultsReportView.tsx`, `ExecutiveReportView.tsx`, `MonitorDetailReportView.tsx` y `ReportCharts.tsx`: hojas analíticas especializadas con soporte completo claro/oscuro.
- `src/lib/specialistReportApi.ts`, `src/lib/specialistReportBuilder.ts` y `src/lib/specialistReportExport.ts`: consulta de estructura real de fichas/secciones (`form_section`/`form_question`) y alertas por IE (`form_answer`), motor de consolidación e interpretación ASGESE y exportadores PDF A4 vertical, Word `.doc` y Excel multi-hoja `.xlsx`.
- `src/components/reports/SpecialistReportView.tsx`: vista interactiva de edición y descarga del Informe de Monitoreo del Especialista.
- `src/lib/analyticsReportPdf.ts` y `src/lib/analyticsReportExport.ts`: exportación oficial a PDF, Excel y CSV.

---

## 3. Reglas de integridad de datos

- `is_test = false` se aplica en servidor dentro de la vista base y no puede desactivarse desde el frontend.
- Se excluye el estado técnico `borrador`; los reportes distinguen `Finalizada` (`final`) y `En proceso` (`draft`).
- Dimensiones vacías o sin asignar se normalizan explícitamente (`Sin REI`, `Sin distrito`, `Sin dato`).
- Sí/No se calcula sobre respuestas válidas; Sí/No con nivel separa respuesta y nivel como ejes independientes; opción múltiple usa el número de fichas que respondieron como denominador.
- El acceso exige confirmación de confidencialidad (`DataAccessConsentDialog`, aviso `ASGESE-DATA-EXPORT-2026-08`) registrada por sesión.

---

## 4. Verificación y pruebas

### Pruebas automatizadas

- `src/lib/biPivotEngine.test.ts`: normalización, KPIs, series, Slicers en vivo, filtro cruzado, *Smart Narrative*, tiempo relativo y exportación de tabla dinámica 2D.
- `src/lib/analyticsReportExport.test.ts`: exportación tipada para vistas ejecutivas, de preguntas y operativas.
- `npm run check`: validación de tipos (`tsc -b`), análisis estático (`eslint`), pruebas (`vitest`) y compilación (`vite build`).
