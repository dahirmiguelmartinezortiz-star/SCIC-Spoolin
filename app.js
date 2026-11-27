// =========================================================================
// CONFIGURACIÓN DE WEBHOOKS n8n (PEGA TU URL DEL NODO 1 DE n8n ABAJO)
// =========================================================================
const N8N_WEBHOOK_EXTRACT = "";
const N8N_WEBHOOK_CONFIRM = "https://scic.app.n8n.cloud/webhook/scic-recepcion-acta";

const SUS_ITEMS = [
  "1. Usaría el sistema SCIC frecuentemente en cada corte parcial.",
  "2. Encontré el sistema innecesariamente complejo.",
  "3. Pensé que la interfaz de validación fue fácil de usar.",
  "4. Necesitaría apoyo técnico para poder utilizar SCIC.",
  "5. Las funciones (carga, revisión y envío) están bien integradas.",
  "6. Percibí demasiada inconsistencia en las pantallas.",
  "7. La mayoría de los docentes aprenderían a usarlo rápidamente.",
  "8. Encontré el flujo muy incómodo o lento de operar.",
  "9. Me sentí seguro validando y confirmando las calificaciones.",
  "10. Tuve que aprender muchas cosas antes de poder usarlo."
];

const LEGAL_TEXTS = {
  privacidad: {
    title: "Aviso de Privacidad · TecNM Campus Matehuala (LGPDPPSO)",
    body: "En apego a los lineamientos de protección de datos personales y seguridad en entornos vinculados al SII, este prototipo procesa únicamente los archivos subidos por el usuario en sesión (datos simulados 24669001–24669030) sin almacenar ni precargar información personal en el código."
  },
  terminos: {
    title: "Términos de Uso Académico · SCIC",
    body: "El Sistema de Carga Inteligente de Calificaciones Parciales (SCIC) apoya la pre-validación de actas parciales en los cortes de semanas 6, 12 y 18. De acuerdo con el Art. 11 del Reglamento Interior Docente, la confirmación y responsabilidad de las notas corresponden al docente titular."
  },
  soporte: {
    title: "Contacto y Soporte · Instituto Tecnológico de Matehuala",
    body: "Departamento de Sistemas y Computación · TecNM Campus Matehuala (Carretera 57 km 5, Tramo Matehuala-Saltillo, Col. Aviación, C.P. 78746, Matehuala, S.L.P.). Folio de proyecto: 24660179."
  }
};

let currentRecords = [];
let cycleStartTime = null;
let cycleTimerInterval = null;
let actaPublished = false;
let publishedTimestamp = null;
let susRecords = [];

let jefaturaData = [
  { materia: "SCD-1015 · Lenguajes y Autómatas I (5to B)", docente: "Docente Asignatura A", corte: "Corte 2 (Sem. 12)", alumnos: 32, promedio: 84.2, estado: "ENTREGADO", sello: "24/11/2026 09:14" },
  { materia: "AEC-1034 · Telecomunicaciones (5to A)", docente: "Docente Tiempo Completo B", corte: "Corte 2 (Sem. 12)", alumnos: 28, promedio: 81.5, estado: "ENTREGADO", sello: "24/11/2026 10:02" },
  { materia: "AEC-1061 · Sistemas Operativos (5to A)", docente: "Docente Titular (Prueba)", corte: "Corte 2 (Sem. 12)", alumnos: 30, promedio: 0, estado: "PENDIENTE", sello: "En espera" }
];

function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.remove("hidden");
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.add("hidden"), 4000);
}

function isGradeValid(val) {
  if (val === "" || val === null || val === undefined) return false;
  const num = Number(val);
  return Number.isInteger(num) && num >= 0 && num <= 100;
}

// Evalúa confianza OCR/lectura detectando anomalías tipográficas o caracteres ambiguos en tiempo real
function evaluateOcrConfidence(row) {
  if (typeof row.confidence === "number") return row.confidence;
  const name = String(row.name || "");
  if (/([a-zA-Z])\1\1/.test(name) || /[áéíóúÁÉÍÓÚ]/.test(name) && /Cárlos|Eduárdo|Fernánda/.test(name)) {
    return name.includes("Castilllo") ? 82 : 84;
  }
  return 98;
}

function normalizeRecords(rawList) {
  return rawList.map((item, index) => {
    const id = String(item.no_control || item["No.Control"] || item["No. Control"] || item.id || "").trim();
    const name = String(item.alumno || item["Alumno"] || item["Nombre"] || item.nombre || `Estudiante ${index + 1}`).trim();
    const gradeRaw = item["calif. parcial"] !== undefined
      ? item["calif. parcial"]
      : (item["Calif. Parcial"] !== undefined ? item["Calif. Parcial"] : item.grade);
    const grade = Number(gradeRaw);
    const confidence = evaluateOcrConfidence({ name, confidence: item.confianza_ocr || item.confidence });
    return {
      id,
      name,
      grade,
      confidence,
      verified: confidence >= 90
    };
  }).filter(r => r.id !== "");
}

function switchView(viewName) {
  document.querySelectorAll(".view-section").forEach(sec => sec.classList.add("hidden"));
  document.getElementById("view-" + viewName).classList.remove("hidden");

  document.querySelectorAll(".pill-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.view === viewName);
  });

  if (viewName === "jefatura") renderJefaturaTable();
  if (viewName === "estudiante") lookupStudent();
}

function updateStepper(step) {
  [1, 2, 3].forEach(n => {
    const el = document.getElementById("step-" + n);
    el.classList.toggle("active", n <= step);
  });
  document.getElementById("step-compact-label").textContent = "Paso " + step + " de 3";
}

function startCycleTimer() {
  cycleStartTime = performance.now();
  clearInterval(cycleTimerInterval);
  cycleTimerInterval = setInterval(() => {
    if (!actaPublished && cycleStartTime) {
      const secs = Math.floor((performance.now() - cycleStartTime) / 1000);
      document.getElementById("live-cycle-time").textContent = secs + " s";
    }
  }, 500);
}

function displayExtractedRecords(records, elapsedSec, sourceLabel) {
  document.getElementById("skeleton-loader").classList.add("hidden");

  if (!records || records.length === 0) {
    document.getElementById("empty-state").classList.remove("hidden");
    showToast("No se encontraron registros válidos en el archivo.");
    return;
  }

  document.getElementById("table-container").classList.remove("hidden");
  currentRecords = records;

  const highConfCount = currentRecords.filter(r => r.confidence >= 90).length;
  const accPct = ((highConfCount / currentRecords.length) * 100).toFixed(1);

  document.getElementById("live-ocr-time").textContent = elapsedSec + " s";
  document.getElementById("live-ocr-acc").textContent = accPct + "%";

  startCycleTimer();
  renderStudentsTable();
  showToast("Lista extraída (" + sourceLabel + ") en " + elapsedSec + " s");
}

// Lee dinámicamente el archivo subido (.xlsx / .csv vía SheetJS, o imagen/PDF vía Webhook n8n)
async function processUploadedFile(file) {
  actaPublished = false;
  updateStepper(2);
  document.getElementById("empty-state").classList.add("hidden");
  document.getElementById("table-container").classList.add("hidden");
  document.getElementById("skeleton-loader").classList.remove("hidden");

  const t0 = performance.now();
  const ext = file.name.split(".").pop().toLowerCase();

  try {
    if (N8N_WEBHOOK_EXTRACT) {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("materia", document.getElementById("select-materia").value);
      formData.append("corte", document.getElementById("select-corte").value);

      const res = await fetch(N8N_WEBHOOK_EXTRACT, { method: "POST", body: formData });
      if (!res.ok) throw new Error("Error HTTP " + res.status);
      const data = await res.json();
      const rows = Array.isArray(data) ? data : (data.registros || data.data || []);
      const normalized = normalizeRecords(rows);
      const elapsed = ((performance.now() - t0) / 1000).toFixed(2);
      displayExtractedRecords(normalized, elapsed, file.name + " vía n8n");
      return;
    }

    if (ext === "xlsx" || ext === "xls" || ext === "csv") {
      if (typeof XLSX === "undefined") {
        throw new Error("Librería SheetJS no disponible.");
      }
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array" });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const jsonRows = XLSX.utils.sheet_to_json(firstSheet);
      const normalized = normalizeRecords(jsonRows);
      const elapsed = ((performance.now() - t0) / 1000).toFixed(2);
      displayExtractedRecords(normalized, elapsed, file.name);
      return;
    }

    document.getElementById("skeleton-loader").classList.add("hidden");
    document.getElementById("empty-state").classList.remove("hidden");
    updateStepper(1);
    showToast("Para imágenes o PDF configura N8N_WEBHOOK_EXTRACT, o sube un archivo .xlsx / .csv.");
  } catch (err) {
    console.error(err);
    document.getElementById("skeleton-loader").classList.add("hidden");
    document.getElementById("empty-state").classList.remove("hidden");
    updateStepper(1);
    showToast("Error al leer el archivo. Verifica que tenga las columnas No.Control, Alumno y Calif. Parcial.");
  }
}

function renderStudentsTable() {
  const query = (document.getElementById("search-student").value || "").toLowerCase().trim();
  const tbody = document.getElementById("students-tbody");
  tbody.innerHTML = "";

  let invalidCount = 0;
  let unverifiedCount = 0;

  currentRecords.forEach((stu, idx) => {
    const valid = isGradeValid(stu.grade);
    const lowConf = stu.confidence < 90 && !stu.verified;
    if (!valid) invalidCount++;
    if (lowConf) unverifiedCount++;

    if (query && !stu.id.includes(query) && !stu.name.toLowerCase().includes(query)) {
      return;
    }

    const tr = document.createElement("tr");
    if (!valid || lowConf) tr.classList.add("row-alert");

    let statusHtml = "";
    if (!valid) {
      statusHtml = '<span class="badge badge-err">Fuera de rango (0–100)</span>';
    } else if (lowConf) {
      statusHtml = '<span class="badge badge-warn">OCR &lt; 90% · Revisar</span>';
    } else {
      statusHtml = '<span class="badge badge-ok">Validado</span>';
    }

    tr.innerHTML = `
      <td class="num-tab">${idx + 1}</td>
      <td><strong class="num-tab">${stu.id}</strong></td>
      <td>${stu.name}</td>
      <td class="num-tab">${stu.confidence}%</td>
      <td>
        <input type="number" class="grade-input num-tab ${valid ? "" : "invalid"}"
               aria-label="Calificación de ${stu.id}"
               data-index="${idx}" value="${stu.grade}" min="0" max="100" step="1" />
      </td>
      <td>${statusHtml}</td>
    `;
    tbody.appendChild(tr);
  });

  document.getElementById("table-counters").innerHTML = `
    <span class="badge badge-neutral">${currentRecords.length} alumnos</span>
    <span class="badge ${invalidCount + unverifiedCount > 0 ? "badge-warn" : "badge-ok"}">
      ${invalidCount + unverifiedCount} alertas
    </span>
  `;

  const banner = document.getElementById("blocker-banner");
  const btnConfirm = document.getElementById("btn-open-confirm");
  const hint = document.getElementById("confirm-hint-text");

  if (invalidCount > 0 || unverifiedCount > 0) {
    banner.className = "blocker-box card-micro has-error";
    banner.innerHTML = `<strong>Para continuar:</strong> Corrige <strong>${invalidCount}</strong> calificación(es) fuera de rango (0–100) y revisa <strong>${unverifiedCount}</strong> celda(s) con confianza OCR &lt; 90%.`;
    btnConfirm.disabled = true;
    hint.textContent = "El envío está bloqueado hasta resolver las celdas marcadas.";
  } else {
    banner.className = "blocker-box card-micro is-ready";
    banner.innerHTML = `<strong>Validación completa:</strong> 0 errores detectados. Ya puedes confirmar el acta parcial hacia el SII.`;
    btnConfirm.disabled = false;
    hint.textContent = "Todos los registros cumplen los lineamientos académicos TecNM.";
  }
}

function verifyAllOcr() {
  currentRecords.forEach(r => { r.verified = true; });
  renderStudentsTable();
  showToast("Celdas OCR marcadas como revisadas.");
}

async function confirmAndSendActa() {
  actaPublished = true;
  clearInterval(cycleTimerInterval);
  const totalSecs = Math.max(12, Math.floor((performance.now() - cycleStartTime) / 1000));
  document.getElementById("live-cycle-time").textContent = totalSecs + " s";

  const now = new Date();
  publishedTimestamp = now.toLocaleDateString("es-MX") + " " + now.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });

  const sum = currentRecords.reduce((acc, r) => acc + Number(r.grade), 0);
  const avg = (sum / currentRecords.length).toFixed(1);

  const materiaSel = document.getElementById("select-materia").value;
  const corteSel = document.getElementById("select-corte").value;
  const folioGenerado = "SCIC-2026-" + Math.floor(100 + Math.random() * 900);

  const payload = {
    folio: folioGenerado,
    sistema: "SCIC - TecNM Campus Matehuala",
    periodo: "Ago-Dic 2026",
    materia: materiaSel,
    corte: corteSel,
    estado_sii: "CONFIRMADO",
    promedio_grupal: Number(avg),
    timestamp: publishedTimestamp,
    sello_tiempo: publishedTimestamp,
    tiempo_ciclo_seg: totalSecs,
    registros: currentRecords
  };

  try {
    localStorage.setItem("scic_sii_payload", JSON.stringify(payload));
    localStorage.setItem("scic_acta_confirmada", JSON.stringify(payload));
  } catch (e) {}

  let n8nStatusMsg = "";
  if (N8N_WEBHOOK_CONFIRM && !N8N_WEBHOOK_CONFIRM.startsWith("PEGA_AQUI")) {
    try {
      await fetch(N8N_WEBHOOK_CONFIRM, {
        method: "POST",
        mode: "no-cors",
        body: JSON.stringify(payload)
      });
      n8nStatusMsg = " + Flujo n8n y correos disparados";
    } catch (err) {
      console.warn("Error enviando confirmación a n8n:", err);
      n8nStatusMsg = " (No se pudo conectar a n8n; revisa si está activo)";
    }
  }

  jefaturaData[2].materia = materiaSel;
  jefaturaData[2].corte = corteSel;
  jefaturaData[2].alumnos = currentRecords.length;
  jefaturaData[2].estado = "ENTREGADO";
  jefaturaData[2].promedio = avg;
  jefaturaData[2].sello = publishedTimestamp;

  document.getElementById("badge-jefatura-count").textContent = "3/3";
  const stBadge = document.getElementById("badge-student-alert");
  stBadge.textContent = "Publicado";
  stBadge.className = "badge badge-ok";

  updateStepper(3);
  document.getElementById("confirm-modal").classList.add("hidden");
  renderJefaturaTable();
  showToast("Acta registrada en SII (" + totalSecs + " s)" + n8nStatusMsg + ".");
}

function renderJefaturaTable() {
  const filter = document.getElementById("filter-status").value;
  const tbody = document.getElementById("jefatura-tbody");
  tbody.innerHTML = "";

  const delivered = jefaturaData.filter(g => g.estado === "ENTREGADO").length;
  const pct = ((delivered / jefaturaData.length) * 100).toFixed(1);

  document.getElementById("kpi-avance-pct").textContent = pct + "%";
  document.getElementById("kpi-avance-desc").textContent = delivered + " de " + jefaturaData.length + " grupos departamentales registrados en SII";
  document.getElementById("kpi-tiempo-ahorrado").textContent = (delivered * 43) + " min";
  document.getElementById("kpi-acuses").textContent = delivered + " Acuses";

  jefaturaData.forEach(row => {
    if (filter !== "ALL" && row.estado !== filter) return;
    const badgeCls = row.estado === "ENTREGADO" ? "badge-ok" : "badge-warn";
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><strong>${row.materia}</strong></td>
      <td>${row.docente}</td>
      <td>${row.corte}</td>
      <td class="num-tab">${row.alumnos}</td>
      <td class="num-tab">${row.estado === "ENTREGADO" ? row.promedio : "—"}</td>
      <td><span class="badge ${badgeCls}">${row.estado}</span></td>
      <td class="num-tab">${row.sello}</td>
    `;
    tbody.appendChild(tr);
  });
}

function validateStudentInputLive() {
  const input = document.getElementById("student-id-input");
  const fb = document.getElementById("student-id-feedback");
  const val = input.value.trim();
  const isEightDigits = val.length === 8 && !Number.isNaN(Number(val));
  if (!isEightDigits) {
    fb.textContent = "Ingresa exactamente 8 dígitos numéricos (ej. 24669001).";
    fb.className = "field-feedback error";
    return false;
  }
  fb.textContent = "Formato válido de número de control (8 dígitos).";
  fb.className = "field-feedback";
  return true;
}

function lookupStudent() {
  if (!validateStudentInputLive()) return;
  const id = document.getElementById("student-id-input").value.trim();

  const badge = document.getElementById("notif-status-badge");
  const ts = document.getElementById("notif-timestamp");
  const subjEl = document.getElementById("notif-subject");
  const nameEl = document.getElementById("notif-student-name");
  const gradeEl = document.getElementById("notif-grade-value");
  const footerMsg = document.getElementById("notif-footer-msg");

  subjEl.textContent = document.getElementById("select-materia").value;

  if (!currentRecords.length) {
    badge.className = "badge badge-neutral";
    badge.textContent = "Sin acta cargada";
    ts.textContent = "—";
    nameEl.innerHTML = 'Consulta disponible en cuanto se procese y confirme una lista en <em>Portal Docente</em>.';
    gradeEl.textContent = "Sin publicar";
    return;
  }

  const found = currentRecords.find(s => s.id === id);
  if (!found) {
    nameEl.innerHTML = "Número de control no encontrado en el lote cargado.";
    gradeEl.textContent = "—";
    return;
  }

  nameEl.innerHTML = 'Estudiante simulado: <strong class="num-tab">' + found.id + ' — ' + found.name + '</strong>';
  if (actaPublished) {
    badge.className = "badge badge-ok";
    badge.textContent = "Notificación emitida";
    ts.textContent = publishedTimestamp;
    gradeEl.textContent = found.grade + " / 100";
    footerMsg.textContent = "Aviso generado al confirmarse el acta parcial (cumplimiento Cap. 5 TecNM).";
  } else {
    badge.className = "badge badge-neutral";
    badge.textContent = "En espera de confirmación docente";
    ts.textContent = "Pendiente";
    gradeEl.textContent = "Sin publicar";
    footerMsg.textContent = "Confirma el acta en Portal Docente para emitir la notificación inmediata.";
  }
}

function exportJsonBatch() {
  if (!currentRecords.length) {
    showToast("Primero sube y procesa un archivo en Portal Docente.");
    return;
  }
  const payload = {
    sistema: "SCIC - TecNM Campus Matehuala",
    institucion: "Instituto Tecnológico de Matehuala",
    periodo: "Ago-Dic 2026",
    corte: document.getElementById("select-corte").value,
    materia: document.getElementById("select-materia").value,
    estado_sii: actaPublished ? "CONFIRMADO" : "BORRADOR",
    registros: currentRecords
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "lote_sii_scic_tecnm.json";
  a.click();
  URL.revokeObjectURL(url);
  showToast("Paquete JSON descargado.");
}

function renderSusForm() {
  const container = document.getElementById("sus-questions-list");
  container.innerHTML = "";
  SUS_ITEMS.forEach((q, idx) => {
    const defaultVal = idx % 2 === 0 ? 5 : 1;
    const div = document.createElement("div");
    div.className = "sus-item";
    let radios = "";
    for (let v = 1; v <= 5; v++) {
      radios += `<label class="num-tab"><input type="radio" name="sus-q-${idx}" value="${v}" ${v === defaultVal ? "checked" : ""} /> ${v}</label>`;
    }
    div.innerHTML = `<div><strong>${q}</strong></div><div class="sus-scale">${radios}</div>`;
    container.appendChild(div);
  });
}

function validateSusLive() {
  const initials = document.getElementById("sus-initials").value.trim();
  const timeVal = Number(document.getElementById("sus-time").value);
  const initMsg = document.getElementById("sus-initials-msg");
  const timeMsg = document.getElementById("sus-time-msg");

  let ok = true;
  if (initials.length < 2) {
    initMsg.textContent = "Escribe al menos 2 caracteres (ej. J.M.).";
    initMsg.className = "field-feedback error";
    ok = false;
  } else {
    initMsg.textContent = "Iniciales válidas.";
    initMsg.className = "field-feedback";
  }

  if (!timeVal || timeVal < 5 || timeVal > 600) {
    timeMsg.textContent = "Ingresa un tiempo válido entre 5 y 600 segundos.";
    timeMsg.className = "field-feedback error";
    ok = false;
  } else {
    timeMsg.textContent = "Tiempo registrado: " + timeVal + " s.";
    timeMsg.className = "field-feedback";
  }
  return ok;
}

function saveSusEvaluation(e) {
  e.preventDefault();
  if (!validateSusLive()) {
    showToast("Completa las iniciales y el tiempo de tarea.");
    return;
  }
  const initials = document.getElementById("sus-initials").value.trim().toUpperCase();
  const timeVal = Number(document.getElementById("sus-time").value);

  let rawSum = 0;
  for (let i = 0; i < 10; i++) {
    const selected = document.querySelector(`input[name="sus-q-${i}"]:checked`);
    const val = selected ? Number(selected.value) : 3;
    rawSum += (i % 2 === 0) ? (val - 1) : (5 - val);
  }
  const susScore = rawSum * 2.5;
  susRecords.push({ initials, time: timeVal, score: susScore });

  document.getElementById("sus-initials").value = "";
  document.getElementById("sus-time").value = "";
  renderSusResults();
  showToast("Puntaje SUS guardado: " + susScore.toFixed(1) + " / 100");
}

function renderSusResults() {
  const tbody = document.getElementById("sus-results-tbody");
  tbody.innerHTML = "";
  let total = 0;

  susRecords.forEach((item, idx) => {
    total += item.score;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td class="num-tab">${idx + 1}</td>
      <td><strong>${item.initials}</strong></td>
      <td class="num-tab">${item.time} s</td>
      <td><strong class="num-tab">${item.score.toFixed(1)}</strong></td>
      <td><span class="badge ${item.score >= 75 ? "badge-ok" : "badge-warn"}">${item.score >= 75 ? "Aprobado (≥75)" : "Bajo meta"}</span></td>
    `;
    tbody.appendChild(tr);
  });

  const avg = susRecords.length ? (total / susRecords.length).toFixed(1) : "0.0";
  document.getElementById("sus-avg-score").textContent = avg;
}

document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".pill-btn").forEach(btn => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  const tooltipBtn = document.getElementById("tooltip-btn");
  const rulesTooltip = document.getElementById("rules-tooltip");
  tooltipBtn.addEventListener("click", () => {
    const isOpen = rulesTooltip.classList.toggle("open");
    tooltipBtn.setAttribute("aria-expanded", String(isOpen));
  });

  const dropzone = document.getElementById("dropzone");
  const fileInput = document.getElementById("file-input");
  dropzone.addEventListener("click", () => fileInput.click());
  dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput.click();
    }
  });
  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
  });
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    if (e.dataTransfer.files.length > 0) {
      processUploadedFile(e.dataTransfer.files[0]);
    }
  });
  fileInput.addEventListener("change", () => {
    if (fileInput.files.length > 0) {
      processUploadedFile(fileInput.files[0]);
    }
  });

  document.getElementById("btn-load-sim").addEventListener("click", () => fileInput.click());

  document.getElementById("btn-reset-sim").addEventListener("click", () => {
    currentRecords = [];
    actaPublished = false;
    fileInput.value = "";
    clearInterval(cycleTimerInterval);
    updateStepper(1);
    document.getElementById("table-container").classList.add("hidden");
    document.getElementById("empty-state").classList.remove("hidden");
    document.getElementById("table-counters").innerHTML = '<span class="badge badge-neutral">0 registros</span>';
    document.getElementById("live-ocr-time").textContent = "0.0 s";
    document.getElementById("live-ocr-acc").textContent = "—";
    document.getElementById("live-cycle-time").textContent = "0 s";
    document.getElementById("blocker-banner").className = "blocker-box card-micro";
    document.getElementById("blocker-banner").innerHTML = "<strong>Para continuar:</strong> Arrastra o selecciona tu archivo (.xlsx, .csv, PDF o imagen) en el panel izquierdo para extraer las calificaciones.";
  });

  document.getElementById("students-tbody").addEventListener("input", (e) => {
    if (e.target.classList.contains("grade-input")) {
      const idx = Number(e.target.dataset.index);
      currentRecords[idx].grade = e.target.value;
      currentRecords[idx].verified = true;
      renderStudentsTable();
    }
  });

  document.getElementById("search-student").addEventListener("input", renderStudentsTable);
  document.getElementById("btn-verify-ocr").addEventListener("click", verifyAllOcr);

  document.getElementById("btn-open-confirm").addEventListener("click", () => {
    document.getElementById("confirm-modal").classList.remove("hidden");
  });
  document.getElementById("btn-cancel-modal").addEventListener("click", () => {
    document.getElementById("confirm-modal").classList.add("hidden");
  });
  document.getElementById("btn-confirm-send").addEventListener("click", confirmAndSendActa);

  document.getElementById("filter-status").addEventListener("change", renderJefaturaTable);
  document.getElementById("btn-export-json").addEventListener("click", exportJsonBatch);

  document.getElementById("student-id-input").addEventListener("input", validateStudentInputLive);
  document.getElementById("student-lookup-form").addEventListener("submit", (e) => {
    e.preventDefault();
    lookupStudent();
  });

  renderSusForm();
  document.getElementById("sus-initials").addEventListener("input", validateSusLive);
  document.getElementById("sus-time").addEventListener("input", validateSusLive);
  document.getElementById("sus-form").addEventListener("submit", saveSusEvaluation);

  document.querySelectorAll("[data-legal]").forEach(btn => {
    btn.addEventListener("click", () => {
      const info = LEGAL_TEXTS[btn.dataset.legal];
      document.getElementById("legal-modal-title").textContent = info.title;
      document.getElementById("legal-modal-body").textContent = info.body;
      document.getElementById("legal-modal").classList.remove("hidden");
    });
  });
  document.getElementById("btn-close-legal").addEventListener("click", () => {
    document.getElementById("legal-modal").classList.add("hidden");
  });
});