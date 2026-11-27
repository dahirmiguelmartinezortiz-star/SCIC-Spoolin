# SCIC — Sistema de Carga Inteligente de Calificaciones Parciales

> **Consultora:** Spoolin — *"Orden en la entrada, velocidad en cada proceso."*  
> **Cliente Institucional:** Tecnológico Nacional de México (TecNM) Campus Matehuala  
> **Asignatura:** Fundamentos de Ingeniería de Software (`SCC-1007`) — Grupo 5to "A"  
> **Docente:** Ing. Jesús Alberto Garza Ortega  
> **Consultor Líder:** Dahir Miguel Martínez Ortiz (`24660179`)

---

## 🌐 Acceso al Prototipo Funcional

* **Aplicación Web en Vivo (GitHub Pages):** [https://dahirmiguelmartinezortiz-star.github.io/SCIC-Spoolin/](https://dahirmiguelmartinezortiz-star.github.io/SCIC-Spoolin/)
* **Repositorio Oficial:** [https://github.com/dahirmiguelmartinezortiz-star/SCIC-Spoolin](https://github.com/dahirmiguelmartinezortiz-star/SCIC-Spoolin)

---

## 📋 Descripción del Proyecto

Durante los tres cortes parciales del semestre (semanas 6, 12 y 18), el registro de calificaciones en el TecNM Campus Matehuala implica doble captura manual (listas aisladas en papel/Excel $\rightarrow$ entrega física en Jefatura $\rightarrow$ transcripción alumno por alumno al SII), consumiendo **~45 minutos por grupo** (**562.5 horas-docente por semestre** en 250 grupos).

**SCIC** actúa como una arquitectura puente ligera y no invasiva entre las hojas de trabajo habituales del docente y el Sistema Integral de Información (SII):

1. **Entrada sin fricción:** Acepta listas en formato Excel (`.xlsx`), PDF o fotografía (`.jpg`/`.png`).
2. **Extracción y pre-validación (`Human-in-the-Loop`):** Estructura los registros en JSON y resalta visualmente celdas con baja confianza OCR (`< 90 %`) o fuera de rango (`0–100`) en **Lima Ácida (`#CCFF00`)** antes de permitir el envío.
3. **Orquestación y notificación multicanal (`n8n` + `Gmail`):** Al confirmar el acta con un clic, genera el lote estructurado para el SII y envía simultáneamente el acuse de cumplimiento a Jefatura y la notificación individual a cada estudiante.

---

## 🏗️ Arquitectura y Estructura del Repositorio

```text
SCIC-Spoolin/
├── index.html                  # Interfaz Web UI (Portal Docente, Jefatura, Estudiante y SUS)
├── styles.css                  # Sistema visual Spoolin (#000000, #FFFFFF, #1300EB, #CCFF00)
├── app.js                      # Lógica de lectura Excel/OCR, reglas TecNM y conexión Webhook
├── workflow_scic_n8n.json      # Flujo exportado de automatización en n8n (Webhook + Gmail)
├── assets/                     # Identidad gráfica institucional de Spoolin
├── data/
│   └── [Datos_Simulados]5to_IngSistemas_Sistemas Operativos.xlsx
└── docs/                       # Entregables formales del proyecto (Registro y E1–E4)
    ├── 24660179_Registro_Spoolin.pdf
    ├── 24660179_E1_Spoolin.pdf
    ├── 24660179_E2_Spoolin.pdf
    ├── 24660179_E3_Spoolin.pdf
    └── 24660179_E4_Spoolin.pdf
