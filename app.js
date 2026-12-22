import {
  activeItems,
  buildDaySummary,
  buildManagementReport,
  cleanedCycleState,
  composeEventDetails,
  computeAlerts,
  createVault,
  decryptEnvelope,
  encryptState,
  eventMatchesSearch,
  encryptStateWithSession,
  formatDate,
  gradeTrends,
  mergeStates,
  normalizeState,
  nowIso,
  recoverVaultEnvelope,
  resolveConflict,
  seedFictionalState,
  todayIso,
  touchState,
  uid,
  unlockVaultEnvelope,
  welcomingTemplate
} from "./core.js?v=0.2.2";

const VAULT_KEY = "tutoriaPeiPrototipoVaultV1";
const DRIVE_CONFIG_KEY = "tutoriaPeiDriveClientId";
const DRIVE_FILE_NAME = "tutoria-pei-cofre.json";
const AUTO_LOCK_MS = 5 * 60 * 1000;

const viewTitles = {
  painel: "Painel do tutor",
  tutorados: "Tutorados",
  presenca: "Presença na tutoria",
  registros: "Registros e linha do tempo",
  cofre: "Cofre e Drive pessoal"
};

const eventTypeLabels = {
  "tutoria-individual": "Tutoria individual",
  "tutoria-coletiva": "Tutoria coletiva",
  conversa: "Conversa",
  ocorrencia: "Ocorrência",
  "contato-responsavel": "Contato com responsável",
  convocacao: "Convocação",
  reuniao: "Reunião",
  "busca-ativa": "Busca ativa",
  encaminhamento: "Encaminhamento",
  positivo: "Positivo e valorização"
};

const statusLabels = {
  concluido: "Concluído",
  aberto: "Aberto",
  agendado: "Agendado",
  "aguardando-retorno": "Aguardando retorno",
  presente: "Presente",
  falta: "Falta",
  justificada: "Justificada"
};

let state = null;
let vaultPassword = null;
let vaultSession = null;
let pendingVaultCreation = null;
let hasChangesToday = false;
let archiveDownloaded = false;
const copiedConflicts = new Set();
let currentView = "painel";
let selectedStudentId = null;
let autoLockTimer = null;
let driveAccessToken = null;
let reportStudentId = null;

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function initials(name = "?") {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "?";
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 3400);
}

function setLockMessage(message = "") {
  $("#lockMessage").textContent = message;
}

function setDriveMessage(message = "") {
  $("#driveMessage").textContent = message;
}

function resetAutoLock() {
  if (!state) return;
  window.clearTimeout(autoLockTimer);
  autoLockTimer = window.setTimeout(() => {
    lockVault("Cofre bloqueado por inatividade.");
  }, AUTO_LOCK_MS);
}

function lockVault(message = "Cofre bloqueado.") {
  state = null;
  vaultPassword = null;
  vaultSession = null;
  pendingVaultCreation = null;
  hasChangesToday = false;
  archiveDownloaded = false;
  copiedConflicts.clear();
  driveAccessToken = null;
  window.clearTimeout(autoLockTimer);
  $("#appShell").hidden = true;
  $("#lockScreen").hidden = false;
  $("#vaultForm").hidden = false;
  $("#recoveryForm").hidden = true;
  $("#recoveryCreatePanel").hidden = true;
  $("#recoveryKeyOutput").textContent = "";
  $("#recoverySavedCheck").checked = false;
  $("#confirmRecoveryButton").disabled = true;
  $("#vaultPassword").value = "";
  $("#recoveryKeyInput").value = "";
  $("#recoveryNewPassword").value = "";
  setLockMessage(message);
  $("#vaultPassword").focus();
}

async function persistState({ touch = true } = {}) {
  if (!state || !vaultSession) throw new Error("Cofre bloqueado.");
  if (touch) {
    touchState(state);
    hasChangesToday = true;
  }
  const envelope = await encryptStateWithSession(vaultSession, state);
  vaultPassword = vaultSession.password;
  localStorage.setItem(VAULT_KEY, JSON.stringify(envelope));
  renderVaultInfo();
  renderEndDayButton();
  resetAutoLock();
  return envelope;
}

function enterApp(message) {
  $("#lockScreen").hidden = true;
  $("#appShell").hidden = false;
  $("#attendanceDate").value = todayIso();
  $("#driveClientId").value = localStorage.getItem(DRIVE_CONFIG_KEY) || "";
  hasChangesToday = String(state.updatedAt || "").slice(0, 10) === todayIso() || hasChangesToday;
  archiveDownloaded = false;
  renderAll();
  resetAutoLock();
  if (message) showToast(message);
}

async function unlockVault(password) {
  const raw = localStorage.getItem(VAULT_KEY);
  if (!raw) {
    const fictionalState = seedFictionalState();
    const created = await createVault(password, fictionalState);
    pendingVaultCreation = { ...created, state: fictionalState };
    $("#vaultForm").hidden = true;
    $("#recoveryForm").hidden = true;
    $("#recoveryCreatePanel").hidden = false;
    $("#recoveryKeyOutput").textContent = created.recoveryKey;
    $("#recoverySavedCheck").checked = false;
    $("#confirmRecoveryButton").disabled = true;
    setLockMessage("Cofre criado em memória. Confirme a anotação da chave para salvar e entrar.");
    return;
  }
  const envelope = JSON.parse(raw);
  const unlocked = await unlockVaultEnvelope(password, envelope);
  state = normalizeState(unlocked.state);
  vaultSession = unlocked.session;
  vaultPassword = password;
  enterApp("Cofre aberto.");
}

async function confirmPendingVaultCreation() {
  if (!pendingVaultCreation || !$("#recoverySavedCheck").checked) return;
  state = pendingVaultCreation.state;
  vaultSession = pendingVaultCreation.session;
  vaultPassword = vaultSession.password;
  localStorage.setItem(VAULT_KEY, JSON.stringify(pendingVaultCreation.envelope));
  pendingVaultCreation = null;
  $("#recoveryKeyOutput").textContent = "";
  hasChangesToday = true;
  enterApp("Cofre de demonstração criado com chave de recuperação.");
}

async function recoverVault(recoveryKey, newPassword) {
  const raw = localStorage.getItem(VAULT_KEY);
  if (!raw) throw new Error("Ainda não existe cofre neste aparelho para recuperar.");
  if (!newPassword || newPassword.length < 8) throw new Error("A nova senha precisa ter pelo menos 8 caracteres.");
  const envelope = JSON.parse(raw);
  const recovered = await recoverVaultEnvelope(recoveryKey, envelope);
  state = normalizeState(recovered.state);
  vaultSession = recovered.session;
  const updatedEnvelope = await encryptStateWithSession(vaultSession, state, { newPassword });
  vaultPassword = newPassword;
  localStorage.setItem(VAULT_KEY, JSON.stringify(updatedEnvelope));
  hasChangesToday = true;
  enterApp("Acesso recuperado e nova senha definida.");
}

async function createRecoveryForCurrentVault() {
  if (!state || !vaultSession || vaultSession.hasRecovery) return;
  const created = await createVault(vaultPassword, state);
  pendingVaultCreation = { ...created, state };
  $("#appShell").hidden = true;
  $("#lockScreen").hidden = false;
  $("#vaultForm").hidden = true;
  $("#recoveryForm").hidden = true;
  $("#recoveryCreatePanel").hidden = false;
  $("#recoveryKeyOutput").textContent = created.recoveryKey;
  $("#recoverySavedCheck").checked = false;
  $("#confirmRecoveryButton").disabled = true;
  setLockMessage("Nova chave gerada. Confirme a anotação para ativar a recuperação neste cofre.");
}

function renderEndDayButton() {
  const button = $("#endDayButton");
  if (button) button.hidden = !state || !hasChangesToday;
}

async function copyTextWithFallback(text, { lockAfterFallback = false } = {}) {
  try {
    if (!navigator.clipboard?.writeText) throw new Error("Clipboard indisponível");
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    $("#daySummaryText").value = text;
    if (!$("#daySummaryDialog").open) $("#daySummaryDialog").showModal();
    $("#daySummaryText").focus();
    $("#daySummaryText").select();
    return false;
  }
}

async function endDay() {
  if (!state) return;
  const summary = buildDaySummary(state);
  const copied = await copyTextWithFallback(summary, { lockAfterFallback: true });
  if (copied) {
    lockVault("Dia encerrado. Resumo de pendências copiado e cofre bloqueado.");
  }
}

function students() {
  return activeItems(state?.students || []).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

function studentById(id) {
  return students().find((student) => student.id === id);
}

function switchView(view) {
  currentView = view;
  $$(".nav-button").forEach((button) => button.classList.toggle("active", button.dataset.view === view));
  $$(".view").forEach((section) => section.classList.toggle("active", section.id === `view-${view}`));
  $("#viewTitle").textContent = viewTitles[view];
  resetAutoLock();
}

function renderAll() {
  if (!state) return;
  renderDashboard();
  renderClassFilter();
  renderStudents();
  renderAttendance();
  renderEvents();
  renderStudentSelects();
  renderVaultInfo();
  renderConflicts();
  renderEndDayButton();
}

function renderDashboard() {
  const alerts = computeAlerts(state);
  const openEvents = activeItems(state.events).filter((event) => ["aberto", "agendado", "aguardando-retorno"].includes(event.status));
  const presentToday = activeItems(state.attendance).filter((item) => item.date === todayIso() && item.status === "presente").length;
  const stats = [
    ["Tutorados fictícios", students().length, "Base limpa de demonstração para 2027"],
    ["Alertas de cuidado", alerts.length, "Tarefas para o tutor, sem rótulo do aluno"],
    ["Ações em aberto", openEvents.length, "Combinados, reuniões e retornos"],
    ["Presenças hoje", presentToday, "Registros de tutoria do dia"]
  ];
  $("#statsGrid").innerHTML = stats.map(([label, value, note]) => `
    <article class="stat-card">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}</strong>
      <small>${escapeHtml(note)}</small>
    </article>
  `).join("");

  $("#alertsList").innerHTML = alerts.length ? alerts.map((alert) => `
    <article class="alert-card ${escapeHtml(alert.level)}">
      <div class="card-meta"><span class="chip ${alert.level === "alta" ? "restrito" : alert.level === "baixa" ? "compartilhavel" : "aberto"}">${alert.level === "alta" ? "Prioridade" : alert.level === "baixa" ? "Valorizar" : "Acompanhar"}</span></div>
      <h4>${escapeHtml(alert.title)}</h4>
      <p>${escapeHtml(alert.message)}</p>
      ${alert.studentId ? `<div class="student-actions"><button class="button secondary small" type="button" data-open-student="${escapeHtml(alert.studentId)}">Abrir ficha</button></div>` : ""}
    </article>
  `).join("") : `<div class="empty-state">Nenhum alerta agora. Presença em dia, combinados revisados e backup recente.</div>`;

  const nextSteps = openEvents
    .sort((a, b) => (a.dueDate || a.date).localeCompare(b.dueDate || b.date))
    .slice(0, 6);
  $("#nextStepsList").innerHTML = nextSteps.length ? nextSteps.map((event) => eventCard(event, { compact: true })).join("") : `<div class="empty-state">Nenhum próximo passo em aberto.</div>`;
}

function renderClassFilter() {
  const select = $("#classFilter");
  const current = select.value;
  const classes = [...new Set(students().map((student) => student.className).filter(Boolean))].sort();
  select.innerHTML = `<option value="">Todas</option>${classes.map((item) => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`).join("")}`;
  select.value = classes.includes(current) ? current : "";
}

function renderStudents() {
  const query = $("#studentSearch").value.trim().toLowerCase();
  const classFilter = $("#classFilter").value;
  const filtered = students().filter((student) => {
    const haystack = `${student.name} ${student.className} ${student.guardianName}`.toLowerCase();
    return (!query || haystack.includes(query)) && (!classFilter || student.className === classFilter);
  });
  $("#studentsGrid").innerHTML = filtered.length ? filtered.map((student) => {
    const lastEvent = activeItems(state.events)
      .filter((event) => event.studentId === student.id)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    return `
      <article class="student-card">
        <div class="student-head">
          <div class="avatar" aria-hidden="true">${escapeHtml(initials(student.name))}</div>
          <div>
            <h3>${escapeHtml(student.name)}</h3>
            <p>${escapeHtml(student.className)} · Responsável: ${escapeHtml(student.guardianName || "não informado")}</p>
          </div>
        </div>
        <p class="dream"><strong>Sonho:</strong> ${escapeHtml(student.dream || "Ainda não registrado.")}</p>
        <p><strong>Projeto de Vida:</strong> ${escapeHtml(student.lifeProject || "Ainda não registrado.")}</p>
        <p><strong>Canal da família:</strong> ${escapeHtml(student.guardianPreferredChannel || "não informado")}${student.guardianPhoneUpdatedAt ? ` · telefone atualizado em ${formatDate(student.guardianPhoneUpdatedAt)}` : ""}</p>
        <p><strong>Último registro:</strong> ${lastEvent ? `${escapeHtml(eventTypeLabels[lastEvent.type] || lastEvent.type)} em ${formatDate(lastEvent.date)}` : "nenhum registro ainda"}</p>
        <div class="student-actions">
          <button class="button primary small" type="button" data-open-student="${escapeHtml(student.id)}">Abrir ficha</button>
          <button class="button secondary small" type="button" data-edit-student="${escapeHtml(student.id)}">Editar</button>
          <button class="button secondary small" type="button" data-new-event-for="${escapeHtml(student.id)}">Novo registro</button>
          <button class="button ghost small" type="button" data-management-summary="${escapeHtml(student.id)}">Resumo para gestão</button>
        </div>
      </article>
    `;
  }).join("") : `<div class="empty-state">Nenhum tutorado encontrado com esse filtro.</div>`;
}

function renderAttendance() {
  const date = $("#attendanceDate").value || todayIso();
  $("#attendanceList").innerHTML = students().map((student) => {
    const record = activeItems(state.attendance).find((item) => item.studentId === student.id && item.date === date);
    const status = record?.status || "";
    return `
      <article class="attendance-row">
        <div class="attendance-main">
          <div>
            <h4>${escapeHtml(student.name)}</h4>
            <p>${escapeHtml(student.className)}${status ? ` · ${escapeHtml(statusLabels[status] || status)}` : " · sem marca de presença"}</p>
          </div>
          <div class="segmented" role="group" aria-label="Presença de ${escapeHtml(student.name)}">
            ${["presente", "falta", "justificada"].map((option) => `
              <button type="button" class="${option} ${status === option ? "selected" : ""}" data-attendance-student="${escapeHtml(student.id)}" data-attendance-status="${option}">
                ${statusLabels[option]}
              </button>
            `).join("")}
          </div>
        </div>
        <div class="attendance-note-row">
          <label>
            <span>Nota curta observável, opcional</span>
            <input type="text" maxlength="180" value="${escapeHtml(record?.note || "")}" placeholder="Ex.: participou pouco hoje, pediu para conversar" data-attendance-note="${escapeHtml(student.id)}">
          </label>
          <button class="button secondary small" type="button" data-save-attendance-note="${escapeHtml(student.id)}">Salvar nota</button>
        </div>
      </article>
    `;
  }).join("");
}

function eventStructuredHtml(event) {
  const sections = [
    ["Fato observado", event.fact],
    ["Relato", event.report],
    ["Leitura do tutor, interpretação", event.tutorReading],
    ["Próximo passo ou combinado", event.nextStep]
  ].filter(([, text]) => String(text || "").trim());
  if (!sections.length) return `<p>${escapeHtml(event.details || "Sem detalhe registrado.")}</p>`;
  return `<div class="event-sections">${sections.map(([label, text]) => `
    <section class="${label.startsWith("Leitura") ? "interpretation" : ""}">
      <strong>${escapeHtml(label)}</strong>
      <p>${escapeHtml(text)}</p>
    </section>
  `).join("")}</div>`;
}

function eventCard(event, { compact = false } = {}) {
  const student = studentById(event.studentId);
  return `
    <article class="timeline-card">
      <div class="card-meta">
        <span class="chip">${escapeHtml(eventTypeLabels[event.type] || event.type)}</span>
        <span class="chip ${escapeHtml(event.status)}">${escapeHtml(statusLabels[event.status] || event.status)}</span>
        <span class="chip ${escapeHtml(event.visibility)}">${event.visibility === "compartilhavel" ? "Resumo para gestão" : "Restrito"}</span>
        <span class="chip">${formatDate(event.date)}</span>
      </div>
      <h4>${escapeHtml(event.title)}</h4>
      <p><strong>${escapeHtml(student?.name || "Tutorado removido")}</strong>${event.dueDate ? ` · prazo ${formatDate(event.dueDate)}` : ""}</p>
      ${compact ? "" : eventStructuredHtml(event)}
      ${student ? `<div class="student-actions"><button class="button ghost small" type="button" data-open-student="${escapeHtml(student.id)}">Abrir ficha</button></div>` : ""}
    </article>
  `;
}

function renderEvents() {
  const type = $("#eventTypeFilter").value;
  const query = $("#eventSearch").value.trim().toLowerCase();
  const events = activeItems(state.events)
    .filter((event) => !type || event.type === type)
    .filter((event) => {
      if (!query) return true;
      const student = studentById(event.studentId);
      return eventMatchesSearch(event, query, student?.name || "", state.conflicts);
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  $("#eventsList").innerHTML = events.length ? events.map((event) => eventCard(event)).join("") : `<div class="empty-state">Nenhum registro encontrado.</div>`;
}

function renderStudentSelects() {
  const options = students().map((student) => `<option value="${escapeHtml(student.id)}">${escapeHtml(student.name)} · ${escapeHtml(student.className)}</option>`).join("");
  $("#eventStudent").innerHTML = options;
  $("#gradeStudent").innerHTML = options;
}

function renderVaultInfo() {
  if (!state) return;
  $("#vaultRevision").textContent = String(state.revision || 1);
  $("#lastBackup").textContent = state.lastBackupAt ? new Date(state.lastBackupAt).toLocaleString("pt-BR") : "ainda não feito";
  $("#lastSync").textContent = state.lastSyncAt ? new Date(state.lastSyncAt).toLocaleString("pt-BR") : "ainda não sincronizado";
  $("#conflictCount").textContent = String(state.conflicts?.length || 0);
  $("#syncStatus").textContent = state.lastSyncAt
    ? `Sincronizado em ${new Date(state.lastSyncAt).toLocaleString("pt-BR")}`
    : "Cofre aberto neste aparelho";
  const recoveryStatus = $("#recoveryStatus");
  if (recoveryStatus) {
    recoveryStatus.textContent = vaultSession?.hasRecovery
      ? "Este cofre tem chave de recuperação ativa. Ela deve estar anotada fora do celular e do laptop."
      : "Este cofre antigo ainda não tem chave de recuperação. Crie uma antes de qualquer uso real.";
  }
  const createRecoveryButton = $("#createRecoveryButton");
  if (createRecoveryButton) createRecoveryButton.hidden = Boolean(vaultSession?.hasRecovery);
  const archiveSavedCheck = $("#archiveSavedCheck");
  if (archiveSavedCheck) archiveSavedCheck.disabled = !archiveDownloaded;
  const clearCycleButton = $("#clearCycleButton");
  if (clearCycleButton) clearCycleButton.disabled = !(archiveDownloaded && archiveSavedCheck?.checked);
}

function openStudentForm(student = null) {
  $("#studentFormTitle").textContent = student ? "Editar tutorado fictício" : "Novo tutorado fictício";
  $("#studentId").value = student?.id || "";
  $("#studentName").value = student?.name || "";
  $("#studentClass").value = student?.className || "";
  $("#studentBirthDate").value = student?.birthDate || "";
  $("#guardianName").value = student?.guardianName || "";
  $("#guardianRelation").value = student?.guardianRelation || "";
  $("#guardianPhone").value = student?.guardianPhone || "";
  $("#guardianPreferredChannel").value = student?.guardianPreferredChannel || "";
  $("#guardianPhoneUpdatedAt").value = student?.guardianPhoneUpdatedAt || "";
  $("#guardianEmail").value = student?.guardianEmail || "";
  $("#emergencyContact").value = student?.emergencyContact || "";
  $("#studentAddress").value = student?.address || "";
  $("#studentDream").value = student?.dream || "";
  $("#studentLifeProject").value = student?.lifeProject || "";
  $("#studentStrengths").value = student?.strengths || "";
  $("#studentAttention").value = student?.attentionPoints || "";
  $("#studentProtagonism").value = student?.protagonism || "";
  $("#studentCarePlan").value = student?.carePlan || "";
  $("#studentNotes").value = student?.notes || "";
  $("#studentDialog").showModal();
}

async function saveStudent(event) {
  event.preventDefault();
  const id = $("#studentId").value || uid("aluno-ficticio");
  const existing = state.students.find((student) => student.id === id);
  const now = nowIso();
  const student = {
    ...(existing || {}),
    id,
    name: $("#studentName").value.trim(),
    className: $("#studentClass").value.trim(),
    birthDate: $("#studentBirthDate").value,
    guardianName: $("#guardianName").value.trim(),
    guardianRelation: $("#guardianRelation").value.trim(),
    guardianPhone: $("#guardianPhone").value.trim(),
    guardianPreferredChannel: $("#guardianPreferredChannel").value,
    guardianPhoneUpdatedAt: $("#guardianPhoneUpdatedAt").value,
    guardianEmail: $("#guardianEmail").value.trim(),
    emergencyContact: $("#emergencyContact").value.trim(),
    address: $("#studentAddress").value.trim(),
    dream: $("#studentDream").value.trim(),
    lifeProject: $("#studentLifeProject").value.trim(),
    strengths: $("#studentStrengths").value.trim(),
    attentionPoints: $("#studentAttention").value.trim(),
    protagonism: $("#studentProtagonism").value.trim(),
    carePlan: $("#studentCarePlan").value.trim(),
    notes: $("#studentNotes").value.trim(),
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    deletedAt: null
  };
  if (existing) Object.assign(existing, student);
  else state.students.push(student);
  await persistState();
  $("#studentDialog").close();
  renderAll();
  showToast("Ficha salva no cofre cifrado.");
}

function openEventForm(studentId = null) {
  renderStudentSelects();
  if (studentId) $("#eventStudent").value = studentId;
  $("#eventDate").value = todayIso();
  $("#eventDueDate").value = "";
  $("#eventTitle").value = "";
  $("#eventFact").value = "";
  $("#eventReport").value = "";
  $("#eventTutorReading").value = "";
  $("#eventNextStep").value = "";
  updateTemplateButton();
  $("#eventDialog").showModal();
}

function updateTemplateButton() {
  const button = $("#insertTemplateButton");
  if (button) button.disabled = !welcomingTemplate($("#eventType").value);
}

function insertWelcomingTemplate() {
  const template = welcomingTemplate($("#eventType").value);
  if (!template) return;
  const fields = [
    ["#eventTitle", template.title],
    ["#eventFact", template.fact],
    ["#eventReport", template.report],
    ["#eventTutorReading", template.tutorReading],
    ["#eventNextStep", template.nextStep]
  ];
  const hasContent = fields.some(([selector]) => $(selector).value.trim());
  if (hasContent && !window.confirm("Substituir o conteúdo atual pela estrutura acolhedora editável?")) return;
  for (const [selector, value] of fields) $(selector).value = value;
  $("#eventFact").focus();
  showToast("Estrutura acolhedora inserida para edição. Nada foi enviado.");
}

async function saveEvent(event) {
  event.preventDefault();
  const now = nowIso();
  const structured = {
    fact: $("#eventFact").value.trim(),
    report: $("#eventReport").value.trim(),
    tutorReading: $("#eventTutorReading").value.trim(),
    nextStep: $("#eventNextStep").value.trim()
  };
  if (!Object.values(structured).some(Boolean)) {
    showToast("Preencha pelo menos um campo do registro: fato, relato, leitura ou próximo passo.");
    return;
  }
  state.events.push({
    id: uid("evento"),
    studentId: $("#eventStudent").value,
    type: $("#eventType").value,
    date: $("#eventDate").value,
    title: $("#eventTitle").value.trim(),
    ...structured,
    details: composeEventDetails(structured),
    visibility: $("#eventVisibility").value,
    status: $("#eventStatus").value,
    dueDate: $("#eventDueDate").value,
    createdAt: now,
    updatedAt: now,
    deletedAt: null
  });
  await persistState();
  $("#eventDialog").close();
  renderAll();
  showToast("Registro salvo na linha do tempo.");
}

function openGradeForm(studentId = null) {
  renderStudentSelects();
  if (studentId) $("#gradeStudent").value = studentId;
  $("#gradeDialog").showModal();
}

async function saveGrade(event) {
  event.preventDefault();
  const now = nowIso();
  state.grades.push({
    id: uid("nota"),
    studentId: $("#gradeStudent").value,
    subject: $("#gradeSubject").value.trim(),
    term: $("#gradeTerm").value,
    score: Number($("#gradeScore").value),
    absences: Number($("#gradeAbsences").value || 0),
    note: $("#gradeNote").value.trim(),
    createdAt: now,
    updatedAt: now,
    deletedAt: null
  });
  await persistState();
  $("#gradeDialog").close();
  renderAll();
  if (selectedStudentId) openStudentDetail(selectedStudentId, { keepOpen: true });
  showToast("Nota e frequência salvas.");
}

async function setAttendance(studentId, status) {
  const date = $("#attendanceDate").value || todayIso();
  const now = nowIso();
  let record = state.attendance.find((item) => item.studentId === studentId && item.date === date && !item.deletedAt);
  if (!record) {
    record = { id: uid("presenca"), studentId, date, status, note: "", createdAt: now, updatedAt: now, deletedAt: null };
    state.attendance.push(record);
  } else {
    record.status = status;
    record.updatedAt = now;
  }
  await persistState();
  renderAll();
  showToast(`Presença marcada: ${statusLabels[status]}.`);
}

async function saveAttendanceNote(studentId) {
  const date = $("#attendanceDate").value || todayIso();
  const input = document.querySelector(`[data-attendance-note="${CSS.escape(studentId)}"]`);
  const note = input?.value.trim().slice(0, 180) || "";
  const now = nowIso();
  let record = state.attendance.find((item) => item.studentId === studentId && item.date === date && !item.deletedAt);
  if (!record) {
    record = { id: uid("presenca"), studentId, date, status: "", note, createdAt: now, updatedAt: now, deletedAt: null };
    state.attendance.push(record);
  } else {
    record.note = note;
    record.updatedAt = now;
  }
  await persistState();
  renderAll();
  showToast(note ? "Nota observável salva na presença." : "Nota observável removida.");
}

function detailBox(title, text) {
  return `<article class="detail-box"><h4>${escapeHtml(title)}</h4><p>${escapeHtml(text || "Não registrado.")}</p></article>`;
}

function openStudentDetail(studentId, { keepOpen = false } = {}) {
  const student = studentById(studentId);
  if (!student) return;
  selectedStudentId = studentId;
  $("#detailTitle").textContent = `${student.name} · ${student.className}`;
  const events = activeItems(state.events)
    .filter((event) => event.studentId === student.id)
    .sort((a, b) => b.date.localeCompare(a.date));
  const grades = activeItems(state.grades)
    .filter((grade) => grade.studentId === student.id)
    .sort((a, b) => a.subject.localeCompare(b.subject, "pt-BR") || a.term.localeCompare(b.term, "pt-BR"));
  const trends = gradeTrends(grades);
  const attendance = activeItems(state.attendance)
    .filter((item) => item.studentId === student.id)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 8);

  $("#detailContent").innerHTML = `
    <div class="student-actions">
      <button class="button primary small" type="button" data-edit-student="${escapeHtml(student.id)}">Editar ficha</button>
      <button class="button secondary small" type="button" data-new-event-for="${escapeHtml(student.id)}">Novo registro</button>
      <button class="button secondary small" type="button" data-new-grade-for="${escapeHtml(student.id)}">Nota e frequência</button>
      <button class="button ghost small" type="button" data-management-summary="${escapeHtml(student.id)}">Resumo para gestão</button>
    </div>
    <div class="detail-grid">
      ${detailBox("Responsável e contato", `${student.guardianName || "Não informado"} (${student.guardianRelation || "vínculo não informado"})\n${student.guardianPhone || "Telefone não informado"}\nCanal que mais funciona: ${student.guardianPreferredChannel || "não informado"}\nTelefone atualizado em: ${student.guardianPhoneUpdatedAt ? formatDate(student.guardianPhoneUpdatedAt) : "não informado"}\n${student.guardianEmail || "E-mail não informado"}\nEmergência: ${student.emergencyContact || "não informada"}`)}
      ${detailBox("Endereço restrito", student.address)}
      ${detailBox("Sonho", student.dream)}
      ${detailBox("Projeto de Vida", student.lifeProject)}
      ${detailBox("Virtudes e habilidades", student.strengths)}
      ${detailBox("Pontos de atenção", student.attentionPoints)}
      ${detailBox("Protagonismo Juvenil", student.protagonism)}
      ${detailBox("Plano de cuidado", student.carePlan)}
      ${detailBox("Observações restritas", student.notes)}
      ${detailBox("Nascimento", student.birthDate ? formatDate(student.birthDate) : "Não registrado")}
    </div>
    <section class="detail-section">
      <h4>Notas, frequência e tendência por componente</h4>
      ${trends.length ? `<div class="trend-list">${trends.map((trend) => `
        <article class="trend-card ${escapeHtml(trend.direction)}">
          <strong>${escapeHtml(trend.symbol)} ${escapeHtml(trend.subject)}: ${escapeHtml(trend.label)}</strong>
          <span>${escapeHtml(trend.previousTerm)} ${Number(trend.previousScore).toLocaleString("pt-BR")} para ${escapeHtml(trend.currentTerm)} ${Number(trend.currentScore).toLocaleString("pt-BR")} (${trend.delta > 0 ? "+" : ""}${Number(trend.delta).toLocaleString("pt-BR")})</span>
          <small>Tendência descritiva entre bimestres vizinhos, sem nota de risco e sem explicar causa.</small>
        </article>
      `).join("")}</div>` : `<div class="empty-state">Ainda não há dois bimestres vizinhos comparáveis por componente.</div>`}
      <div class="timeline-list">
        ${grades.length ? grades.map((grade) => `
          <article class="timeline-card">
            <div class="card-meta"><span class="chip">${escapeHtml(grade.term)}</span><span class="chip">${escapeHtml(grade.absences)} faltas</span></div>
            <h4>${escapeHtml(grade.subject)}: ${Number(grade.score).toLocaleString("pt-BR")}</h4>
            <p>${escapeHtml(grade.note || "Sem observação.")}</p>
          </article>
        `).join("") : `<div class="empty-state">Nenhuma nota registrada.</div>`}
      </div>
    </section>
    <section class="detail-section">
      <h4>Presença recente na tutoria</h4>
      <div class="timeline-list">
        ${attendance.length ? attendance.map((item) => `
          <article class="timeline-card">
            <div class="card-meta"><span class="chip">${formatDate(item.date)}</span><span class="chip">${escapeHtml(statusLabels[item.status] || "Sem marca de presença")}</span></div>
            <p>${escapeHtml(item.note || "Sem observação.")}</p>
          </article>
        `).join("") : `<div class="empty-state">Nenhuma presença registrada.</div>`}
      </div>
    </section>
    <section class="detail-section">
      <h4>Linha do tempo</h4>
      <div class="timeline-list">
        ${events.length ? events.map((event) => eventCard(event)).join("") : `<div class="empty-state">Nenhum registro na linha do tempo.</div>`}
      </div>
    </section>
  `;
  if (!$("#detailDialog").open) $("#detailDialog").showModal();
}

function reportOptionsFromDialog() {
  const blocks = {};
  $$("[data-report-block]").forEach((input) => {
    blocks[input.dataset.reportBlock] = input.checked;
  });
  const eventIds = $$("[data-report-event]:checked").map((input) => input.dataset.reportEvent);
  return { blocks, eventIds };
}

function reportHtml(report) {
  if (!report) return `<div class="empty-state">Tutorado não encontrado.</div>`;
  const guardian = report.guardian ? `
    <h2>Responsável e contato</h2>
    <p><strong>${escapeHtml(report.guardian.name || "Não informado")}</strong>${report.guardian.relation ? ` (${escapeHtml(report.guardian.relation)})` : ""}</p>
    <p>${escapeHtml(report.guardian.phone || "Telefone não informado")}</p>
    <p>Canal que mais funciona: ${escapeHtml(report.guardian.preferredChannel || "não informado")}${report.guardian.phoneUpdatedAt ? ` · telefone atualizado em ${formatDate(report.guardian.phoneUpdatedAt)}` : ""}</p>
  ` : "";
  const lifeProject = report.lifeProject !== null ? `
    <h2>Projeto de Vida</h2>
    <p>${escapeHtml(report.lifeProject || "Não registrado.")}</p>
  ` : "";
  const protagonism = report.protagonism !== null ? `
    <h2>Protagonismo Juvenil</h2>
    <p>${escapeHtml(report.protagonism || "Não registrado.")}</p>
  ` : "";
  const grades = report.blocks.grades ? `
    <h2>Notas, faltas e tendência</h2>
    ${report.trends.length ? `<ul>${report.trends.map((trend) => `<li>${escapeHtml(trend.symbol)} ${escapeHtml(trend.subject)}: ${escapeHtml(trend.label.toLowerCase())} de ${Number(trend.previousScore).toLocaleString("pt-BR")} no ${escapeHtml(trend.previousTerm)} para ${Number(trend.currentScore).toLocaleString("pt-BR")} no ${escapeHtml(trend.currentTerm)}.</li>`).join("")}</ul>` : "<p>Sem tendência comparável entre bimestres vizinhos.</p>"}
    ${report.grades.length ? `<ul>${report.grades.map((grade) => `<li>${escapeHtml(grade.subject)} (${escapeHtml(grade.term)}): ${Number(grade.score).toLocaleString("pt-BR")}, ${escapeHtml(grade.absences)} faltas.</li>`).join("")}</ul>` : "<p>Nenhuma nota registrada.</p>"}
  ` : "";
  const events = report.blocks.events ? `
    <h2>Registros compartilháveis selecionados</h2>
    ${report.events.length ? report.events.map((event) => `
      <article>
        <h3>${escapeHtml(event.title)} · ${formatDate(event.date)}</h3>
        ${event.fact ? `<p><strong>Fato observado:</strong> ${escapeHtml(event.fact)}</p>` : ""}
        ${event.report ? `<p><strong>Relato:</strong> ${escapeHtml(event.report)}</p>` : ""}
        ${event.nextStep ? `<p><strong>Próximo passo ou combinado:</strong> ${escapeHtml(event.nextStep)}</p>` : ""}
        ${event.details ? `<p>${escapeHtml(event.details)}</p>` : ""}
      </article>
    `).join("") : "<p>Nenhum registro compartilhável selecionado.</p>"}
  ` : "";
  return `
    <h1>Resumo para gestão escolar</h1>
    <p><strong>Tutorado:</strong> ${escapeHtml(report.student.name)} · ${escapeHtml(report.student.className)}</p>
    <p class="confidential">Documento selecionado pelo tutor para comunicação com a gestão escolar. Não contém a base completa, registros restritos, endereço, observações do tutor nem leitura do tutor. Protótipo com dados fictícios.</p>
    ${guardian}${lifeProject}${protagonism}${grades}${events}
  `;
}

function renderReportPreview() {
  if (!reportStudentId) return;
  const report = buildManagementReport(state, reportStudentId, reportOptionsFromDialog());
  $("#reportPreview").innerHTML = reportHtml(report);
}

function openManagementSummary(studentId) {
  const student = studentById(studentId);
  if (!student) return;
  reportStudentId = studentId;
  $("#reportTitle").textContent = `Prévia seletiva: ${student.name}`;
  $$("[data-report-block]").forEach((input) => { input.checked = true; });
  const shareable = activeItems(state.events)
    .filter((event) => event.studentId === student.id && event.visibility === "compartilhavel")
    .sort((a, b) => b.date.localeCompare(a.date));
  $("#reportEventOptions").innerHTML = shareable.length ? shareable.map((event) => `
    <label class="check-row">
      <input type="checkbox" data-report-event="${escapeHtml(event.id)}" checked>
      <span><strong>${escapeHtml(event.title)}</strong><small>${formatDate(event.date)} · ${escapeHtml(eventTypeLabels[event.type] || event.type)}</small></span>
    </label>
  `).join("") : `<div class="empty-state">Nenhum registro marcado como compartilhável.</div>`;
  renderReportPreview();
  if (!$("#reportDialog").open) $("#reportDialog").showModal();
}

function printSelectedReport() {
  if (!reportStudentId) return;
  const report = buildManagementReport(state, reportStudentId, reportOptionsFromDialog());
  $("#printArea").innerHTML = reportHtml(report);
  window.print();
}

const conflictCollectionLabels = {
  students: "Ficha do tutorado",
  events: "Registro",
  attendance: "Presença",
  grades: "Nota e frequência"
};

function conflictRecordSummary(collection, record) {
  if (!record) return "Registro não encontrado.";
  if (collection === "students") {
    return [
      ["Nome", record.name],
      ["Turma", record.className],
      ["Responsável", record.guardianName],
      ["Telefone", record.guardianPhone],
      ["Canal da família", record.guardianPreferredChannel],
      ["Projeto de Vida", record.lifeProject],
      ["Pontos de atenção", record.attentionPoints],
      ["Plano de cuidado", record.carePlan],
      ["Observações restritas", record.notes]
    ];
  }
  if (collection === "events") {
    return [
      ["Título", record.title],
      ["Data", record.date ? formatDate(record.date) : ""],
      ["Tipo", eventTypeLabels[record.type] || record.type],
      ["Fato observado", record.fact],
      ["Relato", record.report],
      ["Leitura do tutor, interpretação", record.tutorReading],
      ["Próximo passo", record.nextStep],
      ["Detalhe legado", record.fact || record.report || record.nextStep ? "" : record.details]
    ];
  }
  if (collection === "grades") {
    return [
      ["Componente", record.subject],
      ["Bimestre", record.term],
      ["Nota", record.score],
      ["Faltas", record.absences],
      ["Observação", record.note]
    ];
  }
  return [
    ["Data", record.date ? formatDate(record.date) : ""],
    ["Situação", statusLabels[record.status] || record.status],
    ["Observação", record.note]
  ];
}

function conflictVersionHtml(title, collection, record) {
  const rows = conflictRecordSummary(collection, record)
    .filter(([, value]) => String(value ?? "").trim())
    .map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`)
    .join("");
  return `
    <article class="conflict-version">
      <h4>${escapeHtml(title)}</h4>
      <p class="field-help">Atualizada em ${record?.updatedAt ? new Date(record.updatedAt).toLocaleString("pt-BR") : "data não informada"}</p>
      <dl>${rows || "<div><dt>Conteúdo</dt><dd>Sem campos legíveis.</dd></div>"}</dl>
    </article>
  `;
}

function renderConflicts() {
  const list = $("#conflictsList");
  if (!list || !state) return;
  const conflicts = state.conflicts || [];
  list.innerHTML = conflicts.length ? conflicts.map((conflict) => {
    const active = (state[conflict.collection] || []).find((item) => item.id === conflict.recordId);
    return `
      <article class="conflict-card">
        <div class="card-meta">
          <span class="chip aberto">${escapeHtml(conflictCollectionLabels[conflict.collection] || conflict.collection)}</span>
          <span class="chip">${conflict.detectedAt ? new Date(conflict.detectedAt).toLocaleString("pt-BR") : "conflito preservado"}</span>
        </div>
        <p>${escapeHtml(conflict.message || "Versões diferentes do mesmo registro foram preservadas para revisão.")}</p>
        <div class="conflict-compare">
          ${conflictVersionHtml("Versão local", conflict.collection, active)}
          ${conflictVersionHtml("Versão recebida", conflict.collection, conflict.preservedVersion)}
        </div>
        <div class="student-actions">
          <button class="button ghost small" type="button" data-copy-conflict="${escapeHtml(conflict.id)}">Copiar trecho recebido</button>
          <button class="button secondary small" type="button" data-resolve-conflict="${escapeHtml(conflict.id)}" data-conflict-action="keep-active">Manter versão local</button>
          <button class="button secondary small" type="button" data-resolve-conflict="${escapeHtml(conflict.id)}" data-conflict-action="use-preserved">Manter versão recebida</button>
          <button class="button primary small" type="button" data-resolve-conflict="${escapeHtml(conflict.id)}" data-conflict-action="merge-texts">Unir textos</button>
          <button class="button danger small" type="button" data-resolve-conflict="${escapeHtml(conflict.id)}" data-conflict-action="discard-after-copy" ${copiedConflicts.has(conflict.id) ? "" : "disabled"}>Descartar conflito após copiar o trecho</button>
        </div>
        <p class="field-help">Para descartar, copie primeiro o trecho recebido. Unir textos combina campos textuais conhecidos sem apagar a versão local.</p>
      </article>
    `;
  }).join("") : `<div class="empty-state">Nenhum conflito preservado. Se celular e laptop editarem o mesmo registro antes de sincronizar, a comparação aparece aqui.</div>`;
}

async function handleConflictAction(conflictId, action) {
  if (action === "discard-after-copy") {
    if (!copiedConflicts.has(conflictId)) {
      showToast("Copie o trecho recebido antes de descartar o conflito.");
      return;
    }
    if (!window.confirm("Descartar este conflito mantendo a versão local? O trecho copiado continuará onde você o colou.")) return;
  }
  state = resolveConflict(state, conflictId, action);
  copiedConflicts.delete(conflictId);
  await persistState();
  renderAll();
  showToast("Conflito resolvido e cofre atualizado.");
}

function conflictCopyText(conflict) {
  const rows = conflictRecordSummary(conflict.collection, conflict.preservedVersion)
    .filter(([, value]) => String(value ?? "").trim())
    .map(([label, value]) => `${label}: ${value}`);
  return [
    `Trecho recebido preservado, ${conflictCollectionLabels[conflict.collection] || conflict.collection}`,
    ...rows
  ].join("\n");
}

async function copyConflict(conflictId) {
  const conflict = (state.conflicts || []).find((item) => item.id === conflictId);
  if (!conflict) return;
  const text = conflictCopyText(conflict);
  const copied = await copyTextWithFallback(text);
  if (copied) {
    copiedConflicts.add(conflictId);
    renderConflicts();
    showToast("Trecho recebido copiado. Agora o descarte está liberado.");
  } else {
    copiedConflicts.add(conflictId);
    renderConflicts();
    showToast("Resumo legível aberto para cópia manual. Confira antes de descartar.");
  }
}

function downloadEnvelope(envelope, filename) {
  const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

async function archiveCycle() {
  state.lastBackupAt = nowIso();
  const envelope = await persistState();
  downloadEnvelope(envelope, "tutoria-pei-2027-arquivo.json");
  archiveDownloaded = true;
  $("#archiveSavedCheck").checked = false;
  renderAll();
  $("#archiveMessage").textContent = "Arquivo cifrado gerado. Confirme que salvou para liberar a limpeza da base ativa.";
  showToast("Arquivo do ciclo gerado. Confirme onde ele foi salvo.");
}

async function clearCycle() {
  if (!archiveDownloaded || !$("#archiveSavedCheck").checked) {
    showToast("Baixe o arquivo do ciclo e confirme que ele foi salvo antes de limpar.");
    return;
  }
  const confirmed = window.confirm("Limpar tutorados, registros, presença, notas e conflitos da base ativa? O arquivo tutoria-pei-2027-arquivo.json já baixado não será apagado.");
  if (!confirmed) return;
  state = cleanedCycleState(state);
  archiveDownloaded = false;
  $("#archiveSavedCheck").checked = false;
  await persistState({ touch: false });
  hasChangesToday = true;
  renderAll();
  $("#archiveMessage").textContent = "Base ativa limpa para o próximo ciclo. O arquivo cifrado baixado permanece onde você o salvou.";
  showToast("Base ativa limpa. Arquivo do ciclo preservado fora da ferramenta.");
}

async function exportBackup() {
  state.lastBackupAt = nowIso();
  const envelope = await persistState();
  const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `tutoria-pei-cofre-cifrado-${todayIso()}.json`;
  link.click();
  URL.revokeObjectURL(url);
  renderAll();
  showToast("Backup cifrado exportado. Guarde no seu Drive pessoal.");
}

async function importBackup(file) {
  if (!file) return;
  const text = await file.text();
  const envelope = JSON.parse(text);
  const imported = normalizeState(await decryptEnvelope(vaultPassword, envelope));
  const confirmed = window.confirm("Importar este backup e mesclar com o cofre atual? Registros diferentes do mesmo item serão preservados como conflito para revisão.");
  if (!confirmed) return;
  state = mergeStates(state, imported);
  state.lastBackupAt = nowIso();
  await persistState({ touch: false });
  renderAll();
  showToast("Backup importado e mesclado no cofre.");
}

function loadGoogleIdentityScript() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = resolve;
    script.onerror = () => reject(new Error("Não foi possível carregar o login do Google."));
    document.head.appendChild(script);
  });
}

async function requestDriveToken(clientId) {
  await loadGoogleIdentityScript();
  return new Promise((resolve, reject) => {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: "https://www.googleapis.com/auth/drive.appdata",
      callback: (response) => {
        if (response.error) reject(new Error(response.error_description || response.error));
        else resolve(response.access_token);
      },
      error_callback: (error) => reject(new Error(error?.message || "Login do Google cancelado."))
    });
    tokenClient.requestAccessToken({ prompt: "consent" });
  });
}

async function driveFetch(path, options = {}) {
  const response = await fetch(`https://www.googleapis.com${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${driveAccessToken}`,
      ...(options.headers || {})
    }
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Google Drive respondeu ${response.status}: ${text.slice(0, 220)}`);
  }
  return response;
}

async function findDriveVaultFile() {
  const query = encodeURIComponent(`name='${DRIVE_FILE_NAME}' and trashed=false`);
  const response = await driveFetch(`/drive/v3/files?spaces=appDataFolder&q=${query}&fields=files(id,name,modifiedTime,size)`);
  const data = await response.json();
  return data.files?.[0] || null;
}

async function downloadDriveVault(fileId) {
  const response = await driveFetch(`/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`);
  return response.json();
}

async function uploadDriveVault(envelope, fileId = null) {
  const metadata = fileId ? { name: DRIVE_FILE_NAME } : { name: DRIVE_FILE_NAME, parents: ["appDataFolder"] };
  const boundary = `tutoria-pei-${Date.now()}`;
  const body = [
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    JSON.stringify(metadata),
    `--${boundary}`,
    "Content-Type: application/json",
    "",
    JSON.stringify(envelope),
    `--${boundary}--`
  ].join("\r\n");
  const path = fileId
    ? `/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=multipart`
    : "/upload/drive/v3/files?uploadType=multipart";
  await driveFetch(path, {
    method: fileId ? "PATCH" : "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body
  });
}

async function syncWithDrive() {
  const clientId = $("#driveClientId").value.trim();
  if (!clientId) {
    setDriveMessage("Informe o Client ID OAuth da sua conta pessoal para ligar a sincronização automática. Enquanto isso, use o backup cifrado exportado.");
    return;
  }
  localStorage.setItem(DRIVE_CONFIG_KEY, clientId);
  setDriveMessage("Abrindo login do Google e sincronizando o cofre cifrado...");
  try {
    driveAccessToken = await requestDriveToken(clientId);
    const remoteFile = await findDriveVaultFile();
    if (remoteFile) {
      const remoteEnvelope = await downloadDriveVault(remoteFile.id);
      const remoteState = normalizeState(await decryptEnvelope(vaultPassword, remoteEnvelope));
      state = mergeStates(state, remoteState);
    }
    const envelope = await encryptStateWithSession(vaultSession, state);
    await uploadDriveVault(envelope, remoteFile?.id || null);
    state.lastSyncAt = nowIso();
    state.lastBackupAt = state.lastSyncAt;
    await persistState({ touch: false });
    renderAll();
    setDriveMessage("Sincronização concluída. O Drive recebeu somente o cofre cifrado.");
    showToast("Drive pessoal sincronizado.");
  } catch (error) {
    console.error(error);
    setDriveMessage(error.message || "Não foi possível sincronizar com o Drive.");
  }
}

function bindEvents() {
  $("#vaultForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = $("#vaultPassword").value;
    $("#unlockButton").disabled = true;
    setLockMessage("Abrindo o cofre...");
    try {
      await unlockVault(password);
      setLockMessage("");
    } catch (error) {
      setLockMessage(error.message);
    } finally {
      $("#unlockButton").disabled = false;
    }
  });

  $("#showRecoveryButton").addEventListener("click", () => {
    $("#vaultForm").hidden = true;
    $("#recoveryCreatePanel").hidden = true;
    $("#recoveryForm").hidden = false;
    $("#recoveryKeyInput").focus();
  });
  $("#cancelRecoveryButton").addEventListener("click", () => {
    $("#recoveryForm").hidden = true;
    $("#vaultForm").hidden = false;
    $("#vaultPassword").focus();
  });
  $("#recoverySavedCheck").addEventListener("change", (event) => {
    $("#confirmRecoveryButton").disabled = !event.target.checked;
  });
  $("#confirmRecoveryButton").addEventListener("click", confirmPendingVaultCreation);
  $("#cancelRecoveryCreateButton").addEventListener("click", () => {
    pendingVaultCreation = null;
    lockVault("Criação cancelada. Nenhum cofre novo foi salvo.");
  });
  $("#recoveryForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("#recoverButton").disabled = true;
    $("#recoveryMessage").textContent = "Verificando a chave e definindo a nova senha...";
    try {
      await recoverVault($("#recoveryKeyInput").value, $("#recoveryNewPassword").value);
      $("#recoveryMessage").textContent = "";
    } catch (error) {
      $("#recoveryMessage").textContent = error.message;
    } finally {
      $("#recoverButton").disabled = false;
    }
  });
  $$(".nav-button").forEach((button) => button.addEventListener("click", () => switchView(button.dataset.view)));
  $("#endDayButton").addEventListener("click", endDay);
  $("#lockButton").addEventListener("click", () => lockVault());
  $("#copyDaySummaryButton").addEventListener("click", async () => {
    const copied = await copyTextWithFallback($("#daySummaryText").value);
    if (copied) {
      $("#daySummaryDialog").close();
      lockVault("Dia encerrado. Resumo de pendências copiado e cofre bloqueado.");
    }
  });
  $("#closeDaySummaryLockButton").addEventListener("click", () => {
    $("#daySummaryDialog").close();
    lockVault("Dia encerrado e cofre bloqueado.");
  });
  $("#newStudentButton").addEventListener("click", () => openStudentForm());
  $("#newEventButton").addEventListener("click", () => openEventForm());
  $("#studentForm").addEventListener("submit", saveStudent);
  $("#eventForm").addEventListener("submit", saveEvent);
  $("#gradeForm").addEventListener("submit", saveGrade);
  $("#studentSearch").addEventListener("input", renderStudents);
  $("#classFilter").addEventListener("change", renderStudents);
  $("#attendanceDate").addEventListener("change", renderAttendance);
  $("#eventTypeFilter").addEventListener("change", renderEvents);
  $("#eventType").addEventListener("change", updateTemplateButton);
  $("#insertTemplateButton").addEventListener("click", insertWelcomingTemplate);
  $("#eventSearch").addEventListener("input", renderEvents);
  $("#reportDialog").addEventListener("change", renderReportPreview);
  $("#printReportButton").addEventListener("click", printSelectedReport);
  $("#exportBackupButton").addEventListener("click", exportBackup);
  $("#archiveCycleButton").addEventListener("click", archiveCycle);
  $("#archiveSavedCheck").addEventListener("change", renderVaultInfo);
  $("#clearCycleButton").addEventListener("click", clearCycle);
  $("#createRecoveryButton").addEventListener("click", createRecoveryForCurrentVault);
  $("#importBackupInput").addEventListener("change", async (event) => {
    try {
      await importBackup(event.target.files[0]);
    } catch (error) {
      showToast(error.message || "Não foi possível importar o backup.");
    } finally {
      event.target.value = "";
    }
  });
  $("#saveDriveConfigButton").addEventListener("click", () => {
    localStorage.setItem(DRIVE_CONFIG_KEY, $("#driveClientId").value.trim());
    setDriveMessage("Configuração salva neste aparelho. O Client ID não é senha e não abre o cofre.");
  });
  $("#syncDriveButton").addEventListener("click", syncWithDrive);
  $("#resetDemoButton").addEventListener("click", () => {
    const confirmed = window.confirm("Apagar o cofre fictício deste navegador? Isso não apaga backup exportado nem arquivo no Drive.");
    if (!confirmed) return;
    localStorage.removeItem(VAULT_KEY);
    lockVault("Cofre de demonstração apagado. Crie uma nova senha para recomeçar.");
  });

  document.addEventListener("click", async (event) => {
    const close = event.target.closest("[data-close-dialog]");
    if (close) close.closest("dialog")?.close();

    const openStudent = event.target.closest("[data-open-student]");
    if (openStudent) openStudentDetail(openStudent.dataset.openStudent);

    const editStudent = event.target.closest("[data-edit-student]");
    if (editStudent) {
      $("#detailDialog").close();
      openStudentForm(studentById(editStudent.dataset.editStudent));
    }

    const newEvent = event.target.closest("[data-new-event-for]");
    if (newEvent) {
      $("#detailDialog").close();
      openEventForm(newEvent.dataset.newEventFor);
    }

    const newGrade = event.target.closest("[data-new-grade-for]");
    if (newGrade) openGradeForm(newGrade.dataset.newGradeFor);

    const summary = event.target.closest("[data-management-summary]");
    if (summary) openManagementSummary(summary.dataset.managementSummary);

    const copyConflictButton = event.target.closest("[data-copy-conflict]");
    if (copyConflictButton) await copyConflict(copyConflictButton.dataset.copyConflict);

    const conflictButton = event.target.closest("[data-resolve-conflict]");
    if (conflictButton) await handleConflictAction(conflictButton.dataset.resolveConflict, conflictButton.dataset.conflictAction);

    const attendanceNote = event.target.closest("[data-save-attendance-note]");
    if (attendanceNote) await saveAttendanceNote(attendanceNote.dataset.saveAttendanceNote);

    const attendance = event.target.closest("[data-attendance-student]");
    if (attendance) await setAttendance(attendance.dataset.attendanceStudent, attendance.dataset.attendanceStatus);
  });

  document.addEventListener("keydown", async (event) => {
    if (event.key === "Enter" && event.target.matches?.("[data-attendance-note]")) {
      event.preventDefault();
      await saveAttendanceNote(event.target.dataset.attendanceNote);
    }
  });
  ["pointerdown", "keydown", "input"].forEach((eventName) => {
    document.addEventListener(eventName, resetAutoLock, { passive: true });
  });
}

bindEvents();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("./sw.js").catch((error) => {
    console.warn("Tutoria PEI: service worker não registrado. O uso online e local continua disponível, sem instalação offline.", error);
  });
}
