import {
  APP_VERSION,
  activeItems,
  assertImportCompatible,
  buildDaySummary,
  buildDocumentPackage,
  buildDocumentXlsx,
  buildManagementReport,
  cleanedCycleState,
  composeEventDetails,
  computeAlerts,
  createVault,
  decryptEnvelope,
  eventMatchesSearch,
  FIAP_CAUSES,
  FIAP_PROVIDENCES,
  encryptStateWithSession,
  formatDate,
  gradeTrends,
  isValidDriveClientId,
  MAX_ENVELOPE_BYTES,
  mergeStates,
  normalizeDocumentConfig,
  normalizeState,
  normalizeStudentFiap,
  nowIso,
  recoverVaultEnvelope,
  registerDocumentGeneration,
  resolveConflict,
  rotateVaultCredentials,
  seedFictionalState,
  studentMatchesSearch,
  synchronizeVault,
  todayIso,
  touchState,
  uid,
  unlockVaultEnvelope,
  validateVaultEnvelope,
  vaultCode,
  vaultEnvelopeDiagnostic,
  welcomingTemplate
} from "./core.js?v=0.2.9";

const VAULT_KEY = "tutoriaPeiPrototipoVaultV1";
const DRIVE_CONFIG_KEY = "tutoriaPeiDriveClientId";
const DRIVE_PAIRING_KEY = "tutoriaPeiDrivePairingV1";
const DRIVE_FILE_NAME = "tutoria-pei-cofre.json";
const AUTO_LOCK_MS = 5 * 60 * 1000;
const AUTO_LOCK_WARNING_MS = 4 * 60 * 1000;
const OPERATION_TIMEOUT_MS = 120 * 1000;
const TOKEN_TIMEOUT_MS = 60 * 1000;

const viewTitles = {
  painel: "Painel do tutor",
  tutorados: "Tutorados",
  presenca: "Presença na tutoria",
  registros: "Registros e linha do tempo",
  documentos: "Documentos de acompanhamento",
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
let autoLockWarningTimer = null;
let driveAccessToken = null;
let reportStudentId = null;
let syncInProgress = false;
let syncGeneration = 0;
let lastKnownLocalEnvelope = localStorage.getItem(VAULT_KEY);
let pendingRotation = null;
let suppressLockBroadcast = false;
const vaultChannel = "BroadcastChannel" in window ? new BroadcastChannel("tutoria-pei-cofre") : null;
let fiapEditorStudentId = null;
let fiapEditorDirty = false;
let fiapConfigDirty = false;

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

function zeroSession(session) {
  if (session?.rawDataKey instanceof Uint8Array) session.rawDataKey.fill(0);
}

function writeLocalEnvelope(envelope) {
  const serialized = JSON.stringify(envelope);
  localStorage.setItem(VAULT_KEY, serialized);
  lastKnownLocalEnvelope = serialized;
  return serialized;
}

function assertMutationAllowed() {
  if (syncInProgress) {
    throw new Error("Sincronização em andamento. Aguarde terminar para editar, importar, limpar ou apagar. Nenhuma edição foi salva nesta tentativa.");
  }
  const current = localStorage.getItem(VAULT_KEY);
  if (state && lastKnownLocalEnvelope !== null && current !== lastKnownLocalEnvelope) {
    lockVault("O cofre foi alterado em outra aba ou janela. Esta aba foi bloqueada para não sobrescrever nada. Reabra o cofre para ver a versão mais recente.");
    throw new Error("O cofre foi alterado em outra aba. Reabra o cofre antes de editar.");
  }
}

function stampCycleRecords() {
  if (!state?.cycleEpoch?.id) return;
  for (const collection of ["students", "events", "attendance", "grades", "conflicts"]) {
    for (const item of state[collection] || []) {
      if (!item.cycleEpochId) item.cycleEpochId = state.cycleEpoch.id;
    }
  }
}

function confirmClientIdChange(clientId) {
  const pairing = readDrivePairing();
  if (!pairing?.clientId || pairing.clientId === clientId) return true;
  return window.confirm(
    "Atenção: este Client ID é diferente do Client ID pareado com este cofre. Trocar pode apontar para outro espaço de dados do Google e criar ou baixar outro cofre. Só continue se você trocou o aplicativo OAuth de propósito e conferiu a conta pessoal. Continuar com o novo Client ID?"
  );
}

function clearDocumentControls() {
  const defaults = {
    "#docModel": "acompanhamento",
    "#docScope": "individual",
    "#docFormat": "pdf",
    "#docRecipient": "gestao",
    "#docThroughTerm": "5"
  };
  Object.entries(defaults).forEach(([selector, value]) => {
    const element = $(selector);
    if (element) element.value = value;
  });
  $$("[data-doc-block]").forEach((input) => { input.checked = false; });
  const phone = $("#docGuardianPhone");
  if (phone) phone.checked = false;
}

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

function setMainPasswordVisibility(visible) {
  const input = $("#vaultPassword");
  if (input) input.type = visible ? "text" : "password";
  const toggle = $("#showVaultPasswordButton");
  if (toggle) {
    toggle.setAttribute("aria-pressed", visible ? "true" : "false");
    toggle.textContent = visible ? "Ocultar senha" : "Mostrar senha";
  }
}

function localVaultDiagnosticText() {
  const raw = localStorage.getItem(VAULT_KEY);
  if (!raw) return "";
  try {
    const diagnostic = vaultEnvelopeDiagnostic(JSON.parse(raw));
    const updated = diagnostic.updatedAt
      ? new Date(diagnostic.updatedAt).toLocaleString("pt-BR")
      : "data não registrada";
    return ` Diagnóstico sem segredo: cofre ${diagnostic.code}, envelope v${diagnostic.version ?? "?"}, revisão ${diagnostic.revision ?? "?"}, atualizado em ${updated}, estrutura ${diagnostic.valid ? "íntegra" : "incompleta"}.`;
  } catch {
    return " Diagnóstico sem segredo: a cópia local não pôde ser lida como envelope válido.";
  }
}

function guideDriveEntryAfterLocalPasswordFailure(error) {
  const message = "A senha digitada não abriu a cópia guardada neste aparelho. Confira com Mostrar senha, incluindo maiúsculas e acentos. Se você digitou a senha atual usada no outro aparelho, esta cópia local pode estar desatualizada: use Entrar com cofre existente do Drive com a mesma senha, sem criar cofre e sem redefinir a senha outra vez."
    + localVaultDiagnosticText();
  setLockMessage(message);
  document.querySelector(".drive-entry-box")?.classList.add("is-guided");
  $("#enterDriveVaultButton")?.focus();
  return message;
}

function setDriveRecoveryPasswordVisibility(prefix, visible) {
  [`#${prefix}NewPassword`, `#${prefix}NewPasswordConfirm`].forEach((selector) => {
    const element = $(selector);
    if (element) element.type = visible ? "text" : "password";
  });
  const toggle = $(`#${prefix}ShowPasswords`);
  if (toggle) {
    toggle.setAttribute("aria-pressed", visible ? "true" : "false");
    toggle.textContent = visible ? "Ocultar senhas" : "Mostrar senhas";
  }
}

function updateDriveRecoveryPasswordMatch(prefix) {
  const password = $(`#${prefix}NewPassword`)?.value || "";
  const confirmation = $(`#${prefix}NewPasswordConfirm`)?.value || "";
  const status = $(`#${prefix}PasswordMatch`);
  if (!status) return;
  status.classList.remove("is-match", "is-mismatch");
  if (!password || !confirmation) {
    status.textContent = "Aguardando confirmação da nova senha.";
  } else if (password === confirmation) {
    status.textContent = "As senhas conferem.";
    status.classList.add("is-match");
  } else {
    status.textContent = "As senhas ainda não conferem. Use Mostrar senhas para conferir os dois campos.";
    status.classList.add("is-mismatch");
  }
}

function clearDriveRecoveryFields({ clearMessages = true } = {}) {
  [
    "#driveRecoveryKey", "#driveNewPassword", "#driveNewPasswordConfirm",
    "#lockDriveRecoveryKey", "#lockDriveNewPassword", "#lockDriveNewPasswordConfirm"
  ].forEach((selector) => {
    const element = $(selector);
    if (element) element.value = "";
  });
  setDriveRecoveryPasswordVisibility("drive", false);
  setDriveRecoveryPasswordVisibility("lockDrive", false);
  updateDriveRecoveryPasswordMatch("drive");
  updateDriveRecoveryPasswordMatch("lockDrive");
  if (clearMessages) {
    ["#driveRecoveryMessage", "#lockDriveRecoveryMessage"].forEach((selector) => {
      const element = $(selector);
      if (element) element.textContent = "";
    });
  }
}

function hideDriveRecoveryPanels() {
  setDriveRecoveryPasswordVisibility("drive", false);
  setDriveRecoveryPasswordVisibility("lockDrive", false);
  const panel = $("#driveRecoveryPanel");
  if (panel) panel.hidden = true;
  const lockPanel = $("#lockDriveRecoveryPanel");
  if (lockPanel) lockPanel.hidden = true;
  const toggle = $("#showLockDriveRecoveryButton");
  if (toggle) toggle.setAttribute("aria-expanded", "false");
}

function showDriveRecoveryPanel() {
  const panel = $("#driveRecoveryPanel");
  if (!panel) return;
  panel.hidden = false;
  $("#driveRecoveryKey")?.focus();
}

function clearDriveUnifyFields({ clearMessage = true } = {}) {
  const key = $("#driveUnifyRecoveryKey");
  if (key) key.value = "";
  const confirm = $("#driveUnifyConfirmCheck");
  if (confirm) confirm.checked = false;
  if (clearMessage) {
    const message = $("#driveUnifyMessage");
    if (message) message.textContent = "";
  }
}

function hideDriveUnifyPanel() {
  const panel = $("#driveUnifyPanel");
  if (panel) panel.hidden = true;
}

function showDriveUnifyPanel() {
  const panel = $("#driveUnifyPanel");
  if (!panel) return;
  const recoveryPanel = $("#driveRecoveryPanel");
  if (recoveryPanel) recoveryPanel.hidden = true;
  panel.hidden = false;
  $("#driveUnifyRecoveryKey")?.focus();
}

function isDriveIdentityError(error) {
  return error?.code === "vault-identity-mismatch" || error?.code === "paired-namespace-mismatch";
}

function showLockDriveRecoveryPanel() {
  const panel = $("#lockDriveRecoveryPanel");
  if (!panel) return;
  panel.hidden = false;
  $("#showLockDriveRecoveryButton")?.setAttribute("aria-expanded", "true");
  $("#lockDriveRecoveryKey")?.focus();
}

function driveRecoveryValidationError(message, fieldSelector) {
  const error = new Error(message);
  error.validationField = fieldSelector;
  return error;
}

function readDriveRecoveryInput(prefix) {
  const recoveryKey = $(`#${prefix}RecoveryKey`)?.value.trim() || "";
  const newPassword = $(`#${prefix}NewPassword`)?.value || "";
  const confirmation = $(`#${prefix}NewPasswordConfirm`)?.value || "";
  if (!recoveryKey) {
    throw driveRecoveryValidationError(
      "Digite a chave de recuperação anotada fora dos aparelhos. Nada foi enviado.",
      `#${prefix}RecoveryKey`
    );
  }
  if (!newPassword || newPassword.length < 8) {
    throw driveRecoveryValidationError(
      "Defina uma nova senha com pelo menos 8 caracteres. Nada foi enviado.",
      `#${prefix}NewPassword`
    );
  }
  if (newPassword !== confirmation) {
    throw driveRecoveryValidationError(
      "A confirmação da nova senha não confere. Use Mostrar senhas para conferir os dois campos e corrija só a confirmação. A chave foi mantida e nada foi enviado.",
      `#${prefix}NewPasswordConfirm`
    );
  }
  return { recoveryKey, newPassword };
}

function readDrivePairing() {
  try {
    const parsed = JSON.parse(localStorage.getItem(DRIVE_PAIRING_KEY) || "null");
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function saveDrivePairing(clientId, vaultId) {
  localStorage.setItem(DRIVE_CONFIG_KEY, clientId);
  localStorage.setItem(DRIVE_PAIRING_KEY, JSON.stringify({
    clientId,
    vaultId,
    pairedAt: nowIso(),
    appVersion: APP_VERSION
  }));
  const lockInput = $("#lockDriveClientId");
  const driveInput = $("#driveClientId");
  if (lockInput) lockInput.value = clientId;
  if (driveInput) driveInput.value = clientId;
}

function hasLocalVault() {
  return Boolean(localStorage.getItem(VAULT_KEY));
}

function refreshLockScreenState() {
  const exists = hasLocalVault();
  const pairing = readDrivePairing();
  const savedClientId = localStorage.getItem(DRIVE_CONFIG_KEY) || pairing?.clientId || "";
  $("#lockDriveClientId").value = savedClientId;
  $("#localVaultStatus").textContent = exists
    ? "Já existe um cofre neste aparelho. Abra com a senha única ou, se esta cópia estiver desatualizada, entre pelo cofre do Drive com a senha atual para atualizar este aparelho sem trocar a senha." + localVaultDiagnosticText()
    : "Ainda não existe cofre neste aparelho. Se o cofre já foi criado no outro aparelho, entre pelo Drive com a mesma senha. Só crie demonstração se este for o primeiro aparelho.";
  $("#unlockButton").textContent = exists
    ? "Abrir cofre deste aparelho"
    : "Criar cofre de demonstração neste aparelho";
  $("#vaultFormHelp").textContent = exists
    ? "Abrir cofre deste aparelho usa a cópia guardada neste navegador. Se ela estiver desatualizada, a senha atual do outro aparelho pode não abrir esta cópia: nesse caso, entre pelo Drive com a mesma senha, sem recuperação e sem redefinir."
    : "Criar demonstração gera uma chave de recuperação nova. No segundo aparelho, não crie outra: entre pelo cofre existente do Drive com a mesma senha para manter a mesma chave.";
}

function hasPendingSync() {
  if (!state) return false;
  if (!state.lastSyncAt || state.lastSyncRevision === null || state.lastSyncRevision === undefined) return true;
  return Number(state.revision || 1) !== Number(state.lastSyncRevision);
}

function syncStatusText() {
  if (syncInProgress) return "Sincronizando com o Drive pessoal...";
  if (!state?.lastSyncAt) return "Ainda não sincronizado com o Drive";
  if (hasPendingSync()) return "Alterações neste aparelho ainda não enviadas";
  return `Sincronizado em ${new Date(state.lastSyncAt).toLocaleString("pt-BR")}`;
}

function resetAutoLock() {
  if (!state) return;
  window.clearTimeout(autoLockTimer);
  window.clearTimeout(autoLockWarningTimer);
  $("#autoLockWarning").hidden = true;
  autoLockWarningTimer = window.setTimeout(() => {
    if (!state) return;
    $("#autoLockWarning").hidden = false;
  }, AUTO_LOCK_WARNING_MS);
  autoLockTimer = window.setTimeout(() => {
    lockVault(syncInProgress
      ? "Cofre bloqueado por inatividade e sincronização cancelada nesta aba. Confira a sincronização ao reabrir."
      : "Cofre bloqueado por inatividade. Diálogos e textos legíveis foram limpos da tela.");
  }, AUTO_LOCK_MS);
}

function clearSensitiveDom() {
  $$("dialog").forEach((dialog) => {
    if (dialog.open) dialog.close();
  });
  [
    "#statsGrid",
    "#alertsList",
    "#nextStepsList",
    "#studentsGrid",
    "#attendanceList",
    "#eventsList",
    "#conflictsList",
    "#detailContent",
    "#reportPreview",
    "#reportEventOptions",
    "#docPreview",
    "#docHistory",
    "#fiapCausesEditor",
    "#fiapProvidencesEditor",
    "#printArea"
  ].forEach((selector) => {
    const element = $(selector);
    if (element) element.innerHTML = "";
  });
  [
    "#studentSearch", "#eventSearch", "#daySummaryText",
    "#fiapSchoolName", "#fiapTutorName", "#fiapSubjectsEF", "#fiapSubjectsEM",
    "#fiapNumber", "#fiapFinalConcept", "#fiapObservations"
  ].forEach((selector) => {
    const element = $(selector);
    if (element) element.value = "";
  });
  ["#studentForm", "#eventForm", "#gradeForm"].forEach((selector) => {
    const form = $(selector);
    if (form) form.reset();
  });
  $("#detailTitle").textContent = "Tutorado";
  $("#reportTitle").textContent = "Prévia seletiva do resumo";
  $("#toast").textContent = "";
  $("#toast").classList.remove("show");
  setDriveMessage("");
  clearDriveRecoveryFields();
  clearDriveUnifyFields();
  hideDriveRecoveryPanels();
  hideDriveUnifyPanel();
  const docMessage = $("#docMessage");
  if (docMessage) docMessage.textContent = "";
  ["#fiapConfigMessage", "#fiapMessage"].forEach((selector) => {
    const element = $(selector);
    if (element) element.textContent = "";
  });
  fiapEditorStudentId = null;
  fiapEditorDirty = false;
  fiapConfigDirty = false;
  const archiveMessage = $("#archiveMessage");
  if (archiveMessage) archiveMessage.textContent = "";
  ["#classFilter", "#eventStudent", "#gradeStudent", "#docStudent", "#fiapStudent"].forEach((selector) => {
    const element = $(selector);
    if (element) element.innerHTML = "";
  });
  ["#vaultCode", "#vaultRevision", "#syncPendingStatus", "#lastBackup", "#lastSync", "#conflictCount", "#syncStatus", "#recoveryStatus"].forEach((selector) => {
    const element = $(selector);
    if (element) element.textContent = "-";
  });
  const driveClientId = $("#driveClientId");
  if (driveClientId) driveClientId.value = "";
  clearDocumentControls();
  clearRotationFields();
}

function clearRotationFields() {
  ["#rotationNewPassword", "#rotationNewPasswordConfirm"].forEach((selector) => {
    const element = $(selector);
    if (element) {
      element.value = "";
      element.type = "password";
    }
  });
  const keyOutput = $("#rotationKeyOutput");
  if (keyOutput) keyOutput.textContent = "";
  const savedCheck = $("#rotationSavedCheck");
  if (savedCheck) savedCheck.checked = false;
  const confirmButton = $("#confirmRotationButton");
  if (confirmButton) confirmButton.disabled = true;
  const panel = $("#rotationConfirmPanel");
  if (panel) panel.hidden = true;
  const message = $("#rotationMessage");
  if (message) message.textContent = "";
}

function lockVault(message = "Cofre bloqueado.") {
  syncGeneration += 1;
  if (vaultChannel && !suppressLockBroadcast) vaultChannel.postMessage({ type: "lock" });
  zeroSession(vaultSession);
  zeroSession(pendingVaultCreation?.session);
  zeroSession(pendingRotation?.session);
  state = null;
  vaultPassword = null;
  vaultSession = null;
  pendingVaultCreation = null;
  pendingRotation = null;
  hasChangesToday = false;
  archiveDownloaded = false;
  selectedStudentId = null;
  reportStudentId = null;
  copiedConflicts.clear();
  driveAccessToken = null;
  window.clearTimeout(autoLockTimer);
  window.clearTimeout(autoLockWarningTimer);
  clearSensitiveDom();
  $("#autoLockWarning").hidden = true;
  $("#appShell").hidden = true;
  $("#lockScreen").hidden = false;
  $("#vaultForm").hidden = false;
  $("#recoveryForm").hidden = true;
  $("#recoveryCreatePanel").hidden = true;
  $("#recoveryKeyOutput").textContent = "";
  $("#recoverySavedCheck").checked = false;
  $("#confirmRecoveryButton").disabled = true;
  $("#vaultPassword").value = "";
  setMainPasswordVisibility(false);
  document.querySelector(".drive-entry-box")?.classList.remove("is-guided");
  $("#recoveryKeyInput").value = "";
  $("#recoveryNewPassword").value = "";
  clearDriveRecoveryFields();
  clearDriveUnifyFields();
  hideDriveRecoveryPanels();
  hideDriveUnifyPanel();
  refreshLockScreenState();
  setLockMessage(message);
  $("#vaultPassword").focus();
  return true;
}

async function persistState({ touch = true } = {}) {
  if (!state || !vaultSession) throw new Error("Cofre bloqueado.");
  assertMutationAllowed();
  stampCycleRecords();
  if (touch) {
    touchState(state);
    hasChangesToday = true;
  }
  const envelope = await encryptStateWithSession(vaultSession, state);
  vaultPassword = vaultSession.password;
  writeLocalEnvelope(envelope);
  renderVaultInfo();
  renderEndDayButton();
  resetAutoLock();
  return envelope;
}

function enterApp(message) {
  setMainPasswordVisibility(false);
  document.querySelector(".drive-entry-box")?.classList.remove("is-guided");
  $("#lockScreen").hidden = true;
  $("#appShell").hidden = false;
  $("#attendanceDate").value = todayIso();
  $("#driveClientId").value = localStorage.getItem(DRIVE_CONFIG_KEY) || readDrivePairing()?.clientId || "";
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
    pendingVaultCreation = { ...created, state: created.state };
    $("#vaultForm").hidden = true;
    $("#recoveryForm").hidden = true;
    $("#recoveryCreatePanel").hidden = false;
    $("#recoveryKeyOutput").textContent = created.recoveryKey;
    $("#recoverySavedCheck").checked = false;
    $("#confirmRecoveryButton").disabled = true;
    setLockMessage("Cofre criado em memória. Confirme a anotação da chave para salvar e entrar.");
    return;
  }
  validateVaultEnvelope(JSON.parse(raw), { byteLength: new Blob([raw]).size });
  const envelope = JSON.parse(raw);
  const unlocked = await unlockVaultEnvelope(password, envelope);
  lastKnownLocalEnvelope = raw;
  state = normalizeState(unlocked.state);
  vaultSession = unlocked.session;
  vaultPassword = unlocked.session.password || password;
  enterApp("Cofre aberto.");
}

async function confirmPendingVaultCreation() {
  if (!pendingVaultCreation || !$("#recoverySavedCheck").checked) return;
  state = pendingVaultCreation.state;
  vaultSession = pendingVaultCreation.session;
  vaultPassword = vaultSession.password;
  writeLocalEnvelope(pendingVaultCreation.envelope);
  pendingVaultCreation = null;
  $("#recoveryKeyOutput").textContent = "";
  hasChangesToday = true;
  enterApp("Cofre de demonstração criado com chave de recuperação.");
}

async function recoverVault(recoveryKey, newPassword) {
  const raw = localStorage.getItem(VAULT_KEY);
  if (!raw) throw new Error("Ainda não existe cofre neste aparelho para recuperar.");
  if (!newPassword || newPassword.length < 8) throw new Error("A nova senha precisa ter pelo menos 8 caracteres.");
  validateVaultEnvelope(JSON.parse(raw), { byteLength: new Blob([raw]).size });
  const envelope = JSON.parse(raw);
  const recovered = await recoverVaultEnvelope(recoveryKey, envelope);
  state = normalizeState(recovered.state);
  vaultSession = recovered.session;
  const updatedEnvelope = await encryptStateWithSession(vaultSession, state, { newPassword });
  vaultPassword = newPassword;
  writeLocalEnvelope(updatedEnvelope);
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
  renderFiapControls();
  renderDocuments();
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
  const query = $("#studentSearch").value.trim();
  const classFilter = $("#classFilter").value;
  const filtered = students().filter((student) => {
    return studentMatchesSearch(student, query) && (!classFilter || student.className === classFilter);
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
        <p><strong>FIAP:</strong> ${escapeHtml(student.fiap?.stage === "EM" ? "Ensino Médio" : "Ensino Fundamental")}${student.fiap?.number ? ` · número ${escapeHtml(student.fiap.number)}` : ""}</p>
        <p><strong>Último registro:</strong> ${lastEvent ? `${escapeHtml(eventTypeLabels[lastEvent.type] || lastEvent.type)} em ${formatDate(lastEvent.date)}` : "nenhum registro ainda"}</p>
        <div class="student-actions">
          <button class="button primary small" type="button" data-open-student="${escapeHtml(student.id)}">Abrir ficha</button>
          <button class="button secondary small" type="button" data-edit-student="${escapeHtml(student.id)}">Editar</button>
          <button class="button secondary small" type="button" data-new-event-for="${escapeHtml(student.id)}">Novo registro</button>
          <button class="button ghost small" type="button" data-edit-fiap="${escapeHtml(student.id)}">Editar FIAP</button>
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
  const query = $("#eventSearch").value.trim();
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
  const docStudent = $("#docStudent");
  if (docStudent) {
    const current = docStudent.value;
    docStudent.innerHTML = options;
    if (students().some((student) => student.id === current)) docStudent.value = current;
  }
}

function renderVaultInfo() {
  if (!state) return;
  $("#vaultCode").textContent = state.vaultId ? vaultCode(state.vaultId) : "será definido na primeira sincronização";
  $("#vaultRevision").textContent = String(state.revision || 1);
  $("#syncPendingStatus").textContent = syncStatusText();
  $("#lastBackup").textContent = state.lastBackupAt ? new Date(state.lastBackupAt).toLocaleString("pt-BR") : "ainda não feito";
  $("#lastSync").textContent = state.lastSyncAt ? new Date(state.lastSyncAt).toLocaleString("pt-BR") : "ainda não sincronizado";
  $("#conflictCount").textContent = String(state.conflicts?.length || 0);
  $("#syncStatus").textContent = `${syncStatusText()} · Cofre ${state.vaultId ? vaultCode(state.vaultId) : "sem código ainda"}`;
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
  $("#studentFiapStage").value = student?.fiap?.stage || "EF";
  $("#studentFiapNumber").value = student?.fiap?.number || "";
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
    fiap: normalizeStudentFiap({
      ...(existing?.fiap || {}),
      stage: $("#studentFiapStage").value,
      number: $("#studentFiapNumber").value.trim()
    }, { className: $("#studentClass").value.trim() }),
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
      <button class="button ghost small" type="button" data-edit-fiap="${escapeHtml(student.id)}">Editar FIAP</button>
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
      ${detailBox("FIAP", `${student.fiap?.stage === "EM" ? "Ensino Médio" : "Ensino Fundamental"} · número ${student.fiap?.number || "não informado"}\nConceito final: ${student.fiap?.finalConcept || "não registrado"}\nObservações: ${student.fiap?.observations || "não registradas"}`)}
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
  return {
    blocks,
    eventIds,
    includeGuardianPhone: Boolean(blocks.guardian && $("#reportGuardianPhone").checked)
  };
}

function reportHtml(report) {
  if (!report) return `<div class="empty-state">Tutorado não encontrado.</div>`;
  const guardian = report.guardian ? `
    <h2>Responsável e contato</h2>
    <p><strong>${escapeHtml(report.guardian.name || "Não informado")}</strong>${report.guardian.relation ? ` (${escapeHtml(report.guardian.relation)})` : ""}</p>
    ${report.guardian.phone ? `<p>${escapeHtml(report.guardian.phone)}</p>` : ""}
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
        ${event.legacyDetailsExcluded ? `<p><strong>Detalhe legado não incluído:</strong> revise e converta para fato, relato e próximo passo antes de compartilhar.</p>` : ""}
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
  $$("[data-report-block]").forEach((input) => { input.checked = false; });
  $("#reportGuardianPhone").checked = false;
  const shareable = activeItems(state.events)
    .filter((event) => event.studentId === student.id && event.visibility === "compartilhavel")
    .sort((a, b) => b.date.localeCompare(a.date));
  $("#reportEventOptions").innerHTML = shareable.length ? shareable.map((event) => {
    const legacyOnly = !(event.fact || event.report || event.nextStep) && Boolean(event.details || event.legacyDetails);
    return `
    <label class="check-row">
      <input type="checkbox" data-report-event="${escapeHtml(event.id)}" ${legacyOnly ? "disabled" : ""}>
      <span><strong>${escapeHtml(event.title)}</strong><small>${formatDate(event.date)} · ${escapeHtml(eventTypeLabels[event.type] || event.type)}${legacyOnly ? " · detalhe legado não entra, revisar antes de compartilhar" : ""}</small></span>
    </label>
  `;
  }).join("") : `<div class="empty-state">Nenhum registro marcado como compartilhável.</div>`;
  renderReportPreview();
  if (!$("#reportDialog").open) $("#reportDialog").showModal();
}

function printSelectedReport() {
  if (!reportStudentId) return;
  const report = buildManagementReport(state, reportStudentId, reportOptionsFromDialog());
  $("#printArea").innerHTML = reportHtml(report);
  window.print();
}


function fiapMarksEditorHtml(kind, items, marks) {
  return items.map((text, index) => {
    const code = kind === "causes" ? String(index + 1) : String.fromCharCode(65 + index);
    const selected = marks?.[code] || [];
    return `
      <fieldset class="fiap-mark-row">
        <legend><strong>${escapeHtml(code)}.</strong> ${escapeHtml(text)}</legend>
        <div class="fiap-term-checks" aria-label="Bimestres marcados para o item ${escapeHtml(code)}">
          ${[1, 2, 3, 4].map((term) => `
            <label><input type="checkbox" data-fiap-${kind}="${escapeHtml(code)}" data-fiap-term="${term}" ${selected.includes(term) ? "checked" : ""}> ${term}ºB</label>
          `).join("")}
        </div>
      </fieldset>
    `;
  }).join("");
}

function populateFiapEditor(student) {
  if (!student) return;
  const fiap = normalizeStudentFiap(student.fiap, student);
  fiapEditorStudentId = student.id;
  fiapEditorDirty = false;
  $("#fiapStudent").value = student.id;
  $("#fiapStage").value = fiap.stage;
  $("#fiapNumber").value = fiap.number;
  $("#fiapFinalConcept").value = fiap.finalConcept;
  $("#fiapObservations").value = fiap.observations;
  $("#fiapCausesEditor").innerHTML = fiapMarksEditorHtml("causes", FIAP_CAUSES, fiap.causes);
  $("#fiapProvidencesEditor").innerHTML = fiapMarksEditorHtml("providences", FIAP_PROVIDENCES, fiap.providences);
}

function renderFiapControls() {
  if (!state || !$("#fiapStudent")) return;
  const config = normalizeDocumentConfig(state.documentConfig);
  if (!fiapConfigDirty) {
    $("#fiapSchoolName").value = config.schoolName;
    $("#fiapTutorName").value = config.tutorName;
    $("#fiapSubjectsEF").value = config.subjectsEF.join("\n");
    $("#fiapSubjectsEM").value = config.subjectsEM.join("\n");
  }
  const current = $("#fiapStudent").value || fiapEditorStudentId;
  $("#fiapStudent").innerHTML = students().map((student) =>
    `<option value="${escapeHtml(student.id)}">${escapeHtml(student.name)} · ${escapeHtml(student.className)}</option>`
  ).join("");
  const selected = students().find((student) => student.id === current) || students()[0];
  if (!selected) return;
  $("#fiapStudent").value = selected.id;
  if (fiapEditorStudentId !== selected.id || !fiapEditorDirty) populateFiapEditor(selected);
}

function collectFiapMarks(kind) {
  const marks = {};
  $$(`[data-fiap-${kind}]:checked`).forEach((input) => {
    const code = input.dataset[`fiap${kind === "causes" ? "Causes" : "Providences"}`];
    if (!marks[code]) marks[code] = [];
    marks[code].push(Number(input.dataset.fiapTerm));
  });
  return marks;
}

async function saveFiapConfig() {
  if (!state) return;
  state.documentConfig = normalizeDocumentConfig({
    schoolName: $("#fiapSchoolName").value,
    tutorName: $("#fiapTutorName").value,
    subjectsEF: $("#fiapSubjectsEF").value,
    subjectsEM: $("#fiapSubjectsEM").value,
    updatedAt: nowIso()
  });
  fiapConfigDirty = false;
  await persistState();
  renderAll();
  $("#fiapConfigMessage").textContent = "Configuração da FIAP salva no cofre cifrado.";
  showToast("Configuração da FIAP salva.");
}

async function saveFiap() {
  if (!state) return;
  const student = studentById($("#fiapStudent").value);
  if (!student) return;
  student.fiap = normalizeStudentFiap({
    stage: $("#fiapStage").value,
    number: $("#fiapNumber").value,
    finalConcept: $("#fiapFinalConcept").value,
    observations: $("#fiapObservations").value,
    causes: collectFiapMarks("causes"),
    providences: collectFiapMarks("providences")
  }, student);
  student.updatedAt = nowIso();
  fiapEditorDirty = false;
  await persistState();
  renderAll();
  $("#fiapMessage").textContent = `FIAP de ${student.name} salva no cofre cifrado.`;
  showToast("FIAP salva no cofre.");
}

function openFiapEditor(studentId) {
  const student = studentById(studentId);
  if (!student) return;
  $("#detailDialog").close();
  switchView("documentos");
  populateFiapEditor(student);
  $("#fiapEditorTitle").scrollIntoView({ behavior: "smooth", block: "start" });
  $("#fiapStage").focus();
}

function documentOptionsFromControls() {
  const blocks = {};
  $$("[data-doc-block]").forEach((input) => {
    blocks[input.dataset.docBlock] = input.checked;
  });
  return {
    model: $("#docModel").value,
    scope: $("#docScope").value,
    studentId: $("#docStudent").value,
    format: $("#docFormat").value,
    recipient: $("#docRecipient").value,
    throughTerm: Number($("#docThroughTerm").value),
    blocks,
    includeGuardianPhone: Boolean(blocks.guardian && $("#docGuardianPhone").checked)
  };
}

function documentTermLabel(throughTerm) {
  return throughTerm === 5 ? "ano completo, com 5º conceito" : `até o ${throughTerm}º bimestre`;
}

function documentChangesText(changes) {
  if (changes.isInitial) return `Primeira geração deste recorte, com ${changes.newItems} itens incluídos.`;
  const parts = [];
  if (changes.newItems) parts.push(`${changes.newItems} itens novos`);
  if (changes.changedItems) parts.push(`${changes.changedItems} itens alterados`);
  if (changes.removedItems) parts.push(`${changes.removedItems} itens removidos do recorte`);
  return parts.length ? `${parts.join(", ")} desde a versão anterior comparável.` : "Nenhuma novidade desde a versão anterior comparável.";
}

function renderDocuments() {
  if (!state || !$("#docPreview")) return;
  const currentStudent = $("#docStudent").value;
  $("#docStudent").innerHTML = students().map((student) =>
    `<option value="${escapeHtml(student.id)}">${escapeHtml(student.name)} · ${escapeHtml(student.className)}</option>`
  ).join("");
  if (students().some((student) => student.id === currentStudent)) $("#docStudent").value = currentStudent;
  $("#docStudent").disabled = $("#docScope").value !== "individual";
  const isFiapModel = $("#docModel").value === "fiap";
  $$("[data-doc-block]").forEach((input) => { input.disabled = isFiapModel; });
  $("#docGuardianPhone").disabled = isFiapModel || !document.querySelector('[data-doc-block="guardian"]').checked;
  if ($("#docGuardianPhone").disabled) $("#docGuardianPhone").checked = false;
  $("#generateDocumentButton").textContent = $("#docFormat").value === "xlsx"
    ? "Gerar planilha XLSX"
    : "Gerar PDF e abrir impressão";
  try {
    const documentPackage = buildDocumentPackage(state, documentOptionsFromControls());
    const recipient = documentPackage.recipient === "tutor" ? "Tutor, versão de trabalho" : "Gestão, versão filtrada";
    const scope = documentPackage.scope === "individual"
      ? `Individual: ${documentPackage.students[0].name}`
      : "Todos os tutorados";
    const model = documentPackage.model === "fiap" ? "FIAP A4 paisagem" : "Acompanhamento acumulativo";
    $("#docPreview").innerHTML = `
      <div class="document-version-card">
        <span>Próxima versão</span>
        <strong>v${escapeHtml(documentPackage.version)}</strong>
        <small>${documentPackage.previousVersion ? `Anterior comparável: v${escapeHtml(documentPackage.previousVersion)}` : "Sem geração anterior deste recorte"}</small>
      </div>
      <dl class="definition-list">
        <div><dt>Modelo</dt><dd>${escapeHtml(model)}</dd></div>
        <div><dt>Escola</dt><dd>${escapeHtml(documentPackage.documentConfig.schoolName)}</dd></div>
        <div><dt>Tutor</dt><dd>${escapeHtml(documentPackage.documentConfig.tutorName)}</dd></div>
        <div><dt>Escopo</dt><dd>${escapeHtml(scope)}</dd></div>
        <div><dt>Destinatário</dt><dd>${escapeHtml(recipient)}</dd></div>
        <div><dt>Notas</dt><dd>${escapeHtml(documentTermLabel(documentPackage.throughTerm))}</dd></div>
        <div><dt>Arquivo</dt><dd>${escapeHtml(documentPackage.fileName)}</dd></div>
      </dl>
      <div class="document-counts">
        <span><strong>${escapeHtml(documentPackage.counts.students)}</strong> tutorados</span>
        <span><strong>${escapeHtml(documentPackage.counts.attendance)}</strong> presenças</span>
        <span><strong>${escapeHtml(documentPackage.counts.grades)}</strong> notas e conceitos</span>
        <span><strong>${escapeHtml(documentPackage.counts.events)}</strong> registros</span>
        <span><strong>${escapeHtml(documentPackage.counts.collective)}</strong> FE 2</span>
        <span><strong>${escapeHtml(documentPackage.counts.openActions)}</strong> ações em aberto</span>
        <span><strong>${escapeHtml(documentPackage.counts.fiap)}</strong> FIAP</span>
        <span><strong>${escapeHtml(documentPackage.counts.fiapMarks)}</strong> marcações FIAP</span>
      </div>
      <p><strong>Novidades:</strong> ${escapeHtml(documentChangesText(documentPackage.changes))}</p>
      <p class="document-warning">${documentPackage.recipient === "gestao"
        ? "Arquivo legível e filtrado para a gestão. Confira a prévia antes de compartilhar. Endereço, restritos, observações, leitura do tutor e details legado ficam fora. Telefone só entra com opt-in."
        : "Arquivo legível de trabalho do tutor. Os blocos selecionados podem conter endereço, observações, registros restritos e leitura do tutor. Guarde com o mesmo cuidado do cofre."}</p>
    `;
  } catch (error) {
    $("#docPreview").innerHTML = `<div class="empty-state">${escapeHtml(error.message)}</div>`;
  }
  const history = [...(state.exportHistory || [])].reverse().slice(0, 12);
  $("#docHistory").innerHTML = history.length ? history.map((generation) => `
    <article class="document-history-item">
      <strong>v${escapeHtml(generation.version)} · ${generation.model === "fiap" ? "FIAP" : "Acompanhamento"} · ${generation.format === "xlsx" ? "XLSX" : "PDF"} · ${generation.recipient === "tutor" ? "Tutor" : "Gestão"}</strong>
      <span>${escapeHtml(new Date(generation.generatedAt).toLocaleString("pt-BR"))} · ${generation.scope === "individual" ? escapeHtml(generation.studentName || "Individual") : "Todos"} · ${escapeHtml(documentTermLabel(generation.throughTerm))}</span>
      <small>${escapeHtml(generation.fileName || "")}${generation.previousVersion ? ` · anterior comparável v${escapeHtml(generation.previousVersion)}` : ""}</small>
    </article>
  `).join("") : `<div class="empty-state">Nenhuma geração registrada ainda. A primeira será a v1.</div>`;
}

function documentEventHtml(event, { collective = false } = {}) {
  return `
    <article class="document-event">
      <h4>${escapeHtml(event.title || "Registro sem título")} · ${formatDate(event.date)}</h4>
      <p class="document-meta">${escapeHtml(eventTypeLabels[event.type] || event.type)} · ${escapeHtml(statusLabels[event.status] || event.status || "sem situação")}${collective && event.studentName ? ` · relacionado a ${escapeHtml(event.studentName)}` : ""}</p>
      ${event.fact ? `<p><strong>Fato observado:</strong> ${escapeHtml(event.fact)}</p>` : ""}
      ${event.report ? `<p><strong>Relato:</strong> ${escapeHtml(event.report)}</p>` : ""}
      ${event.tutorReading ? `<p><strong>Leitura do tutor, interpretação:</strong> ${escapeHtml(event.tutorReading)}</p>` : ""}
      ${event.nextStep ? `<p><strong>Próximo passo ou combinado:</strong> ${escapeHtml(event.nextStep)}</p>` : ""}
      ${event.legacyDetails ? `<p><strong>Detalhe legado, somente tutor:</strong> ${escapeHtml(event.legacyDetails)}</p>` : ""}
      ${event.dueDate ? `<p><strong>Prazo ou retorno:</strong> ${formatDate(event.dueDate)}</p>` : ""}
    </article>
  `;
}

function documentGradesHtml(student) {
  if (!student.gradeMatrix.length) return `<p>Nenhuma nota ou conceito no período selecionado.</p>`;
  const trends = student.acompanhamento?.trends || [];
  return `
    <div class="document-table-wrap">
      <table class="document-table">
        <thead><tr><th>Componente</th><th>1º bim.</th><th>2º bim.</th><th>3º bim.</th><th>4º bim.</th><th>5º conceito</th><th>Faltas</th></tr></thead>
        <tbody>${student.gradeMatrix.map((row) => `
          <tr>
            <th>${escapeHtml(row.subject)}</th>
            ${[1, 2, 3, 4, 5].map((term) => `<td>${row.terms[term] === null ? "-" : escapeHtml(Number(row.terms[term]).toLocaleString("pt-BR"))}</td>`).join("")}
            <td>${[1, 2, 3, 4, 5].map((term) => row.absences[term] === null ? "-" : escapeHtml(row.absences[term])).join(" · ")}</td>
          </tr>
        `).join("")}</tbody>
      </table>
    </div>
    ${trends.length ? `<p><strong>Tendência entre bimestres vizinhos:</strong> ${trends.map((trend) => `${escapeHtml(trend.subject)} ${escapeHtml(trend.label.toLowerCase())} de ${escapeHtml(trend.previousTerm)} para ${escapeHtml(trend.currentTerm)}`).join("; ")}. O 5º conceito não entra nessa comparação.</p>` : ""}
  `;
}

function documentStudentHtml(student, documentPackage) {
  const guardian = student.guardian ? `
    <h3>Responsável e contato</h3>
    <p><strong>${escapeHtml(student.guardian.name || "Não informado")}</strong>${student.guardian.relation ? ` (${escapeHtml(student.guardian.relation)})` : ""}</p>
    <p>Canal que mais funciona: ${escapeHtml(student.guardian.preferredChannel || "não informado")}</p>
    ${student.guardian.phone ? `<p>Telefone: ${escapeHtml(student.guardian.phone)}${student.guardian.phoneUpdatedAt ? `, atualizado em ${formatDate(student.guardian.phoneUpdatedAt)}` : ""}</p>` : ""}
    ${student.guardian.email ? `<p>E-mail: ${escapeHtml(student.guardian.email)}</p>` : ""}
    ${student.guardian.emergencyContact ? `<p>Emergência: ${escapeHtml(student.guardian.emergencyContact)}</p>` : ""}
  ` : "";
  const fe1 = student.fe1 ? `
    <h3>FE 1: ficha individual</h3>
    <dl class="document-definition">
      <div><dt>Sonho</dt><dd>${escapeHtml(student.fe1.dream || "Não registrado.")}</dd></div>
      <div><dt>Projeto de Vida</dt><dd>${escapeHtml(student.fe1.lifeProject || "Não registrado.")}</dd></div>
      <div><dt>Virtudes e habilidades</dt><dd>${escapeHtml(student.fe1.strengths || "Não registrado.")}</dd></div>
      <div><dt>Pontos de atenção</dt><dd>${escapeHtml(student.fe1.attentionPoints || "Não registrado.")}</dd></div>
      <div><dt>Protagonismo Juvenil</dt><dd>${escapeHtml(student.fe1.protagonism || "Não registrado.")}</dd></div>
      <div><dt>Plano de cuidado</dt><dd>${escapeHtml(student.fe1.carePlan || "Não registrado.")}</dd></div>
      ${student.fe1.birthDate ? `<div><dt>Nascimento</dt><dd>${formatDate(student.fe1.birthDate)}</dd></div>` : ""}
      ${student.fe1.address ? `<div><dt>Endereço restrito</dt><dd>${escapeHtml(student.fe1.address)}</dd></div>` : ""}
      ${student.fe1.notes ? `<div><dt>Observações restritas</dt><dd>${escapeHtml(student.fe1.notes)}</dd></div>` : ""}
    </dl>
  ` : "";
  const acompanhamento = student.acompanhamento ? `
    <h3>Acompanhamento</h3>
    <p>Presença na tutoria: ${escapeHtml(student.acompanhamento.attendanceCounts.presente)} presentes, ${escapeHtml(student.acompanhamento.attendanceCounts.falta)} faltas e ${escapeHtml(student.acompanhamento.attendanceCounts.justificada)} justificadas. Registros positivos permitidos: ${escapeHtml(student.acompanhamento.positives)}.</p>
    ${student.acompanhamento.openActions.length ? `
      <h4>Ações e combinados em aberto</h4>
      ${student.acompanhamento.openActions.map((event) => documentEventHtml(event)).join("")}
    ` : `<p>Nenhuma ação permitida em aberto neste recorte.</p>`}
  ` : "";
  const attendance = documentPackage.blocks.attendance ? `
    <h3>Frequência na tutoria</h3>
    ${student.attendance.length ? `<ul>${student.attendance.map((item) => `<li>${formatDate(item.date)}: ${escapeHtml(statusLabels[item.status] || item.status || "sem marca")}${item.note ? `, ${escapeHtml(item.note)}` : ""}</li>`).join("")}</ul>` : `<p>Nenhuma presença registrada.</p>`}
  ` : "";
  const grades = documentPackage.blocks.grades ? `
    <h3>Notas dos bimestres e 5º conceito</h3>
    ${documentGradesHtml(student)}
  ` : "";
  const events = documentPackage.blocks.events ? `
    <h3>Registros ${documentPackage.recipient === "gestao" ? "compartilháveis" : "do tutor"}</h3>
    ${student.events.length ? student.events.map((event) => documentEventHtml(event)).join("") : `<p>Nenhum registro permitido neste recorte.</p>`}
  ` : "";
  return `
    <section class="document-student">
      <h2>${escapeHtml(student.name)} · ${escapeHtml(student.className)}</h2>
      ${guardian}${fe1}${acompanhamento}${attendance}${grades}${events}
    </section>
  `;
}


function fiapMarkCell(item, term) {
  return item.terms.includes(term) ? "X" : "";
}

function fiapPageHtml(student, documentPackage) {
  const fiap = student.fiap;
  if (!fiap) return "";
  return `
    <section class="fiap-page" aria-label="FIAP de ${escapeHtml(student.name)}">
      <header class="fiap-header">
        <div>
          <p class="fiap-school">${escapeHtml(fiap.schoolName)}</p>
          <h1>FIAP: Ficha de Avaliação Individual do Aluno</h1>
        </div>
        <div class="fiap-stage">${escapeHtml(fiap.stageLabel)}</div>
      </header>
      <div class="fiap-identification">
        <span><strong>Estudante:</strong> ${escapeHtml(student.name)}</span>
        <span><strong>Turma/série:</strong> ${escapeHtml(student.className)}</span>
        <span><strong>Número:</strong> ${escapeHtml(fiap.number || "-")}</span>
        <span><strong>Tutor:</strong> ${escapeHtml(fiap.tutorName)}</span>
      </div>
      <div class="fiap-halves">
        <section class="fiap-left">
          <table class="fiap-table fiap-grades">
            <thead><tr><th>Disciplina</th><th>1ºB</th><th>2ºB</th><th>3ºB</th><th>4ºB</th><th class="fiap-final-column">5º conceito</th></tr></thead>
            <tbody>${fiap.subjects.map((row) => `
              <tr>
                <th>${escapeHtml(row.subject)}</th>
                ${[1, 2, 3, 4].map((term) => `<td>${row.terms[term] === null ? "" : escapeHtml(Number(row.terms[term]).toLocaleString("pt-BR"))}</td>`).join("")}
                <td class="fiap-final-column">${row.terms[5] === null ? "" : escapeHtml(Number(row.terms[5]).toLocaleString("pt-BR"))}</td>
              </tr>
            `).join("")}</tbody>
          </table>
          <div class="fiap-final-concept"><strong>Conceito final:</strong> ${escapeHtml(fiap.finalConcept || "")}</div>
          <div class="fiap-observations"><strong>Observações:</strong> ${escapeHtml(fiap.observations || "")}</div>
          <div class="fiap-signatures">
            <span>Assinatura do tutor</span>
            <span>Assinatura do responsável</span>
          </div>
        </section>
        <section class="fiap-right">
          <table class="fiap-table fiap-marks">
            <thead><tr><th>Causas prováveis</th><th>1ºB</th><th>2ºB</th><th>3ºB</th><th>4ºB</th></tr></thead>
            <tbody>${fiap.causeItems.map((item) => `
              <tr><th><strong>${escapeHtml(item.code)}.</strong> ${escapeHtml(item.text)}</th>${[1, 2, 3, 4].map((term) => `<td>${fiapMarkCell(item, term)}</td>`).join("")}</tr>
            `).join("")}</tbody>
          </table>
          <table class="fiap-table fiap-marks">
            <thead><tr><th>Providências</th><th>1ºB</th><th>2ºB</th><th>3ºB</th><th>4ºB</th></tr></thead>
            <tbody>${fiap.providenceItems.map((item) => `
              <tr><th><strong>${escapeHtml(item.code)}.</strong> ${escapeHtml(item.text)}</th>${[1, 2, 3, 4].map((term) => `<td>${fiapMarkCell(item, term)}</td>`).join("")}</tr>
            `).join("")}</tbody>
          </table>
        </section>
      </div>
      <footer class="fiap-footer">Tutoria PEI v${escapeHtml(APP_VERSION)} · geração v${escapeHtml(documentPackage.version)} · ${escapeHtml(documentPackage.fileName)} · dados fictícios neste protótipo</footer>
    </section>
  `;
}

function fiapPdfHtml(documentPackage) {
  return `<article class="fiap-print">${documentPackage.students.map((student) => fiapPageHtml(student, documentPackage)).join("")}</article>`;
}

function documentPdfHtml(documentPackage) {
  if (documentPackage.model === "fiap") return fiapPdfHtml(documentPackage);
  const recipient = documentPackage.recipient === "tutor" ? "Tutor, versão de trabalho" : "Gestão escolar, versão filtrada";
  const scope = documentPackage.scope === "individual"
    ? `Individual: ${documentPackage.students[0].name}`
    : "Todos os tutorados";
  const summary = documentPackage.scope === "todos" ? `
    <section class="document-summary">
      <h2>Resumo geral</h2>
      <p>Turmas: ${escapeHtml(documentPackage.summary.classes.join(", ") || "não informadas")}.</p>
      <p>${escapeHtml(documentPackage.counts.students)} tutorados, ${escapeHtml(documentPackage.counts.openActions)} ações em aberto, ${escapeHtml(documentPackage.summary.attendancePresent)} presenças, ${escapeHtml(documentPackage.summary.attendanceAbsent)} faltas e ${escapeHtml(documentPackage.summary.attendanceJustified)} justificadas na tutoria.</p>
      <div class="document-table-wrap">
        <table class="document-table">
          <thead><tr><th>Tutorado</th><th>Turma</th><th>Presenças</th><th>Faltas</th><th>Ações abertas</th></tr></thead>
          <tbody>${documentPackage.students.map((student) => `
            <tr><th>${escapeHtml(student.name)}</th><td>${escapeHtml(student.className)}</td><td>${escapeHtml(student.acompanhamento?.attendanceCounts.presente ?? "-")}</td><td>${escapeHtml(student.acompanhamento?.attendanceCounts.falta ?? "-")}</td><td>${escapeHtml(student.acompanhamento?.openActions.length ?? "-")}</td></tr>
          `).join("")}</tbody>
        </table>
      </div>
    </section>
  ` : "";
  const collective = documentPackage.blocks.collective ? `
    <section class="document-collective">
      <h2>FE 2: tutoria coletiva</h2>
      ${documentPackage.collective.length
        ? documentPackage.collective.map((event) => documentEventHtml(event, { collective: true })).join("")
        : `<p>Nenhum registro coletivo permitido neste recorte.</p>`}
    </section>
  ` : "";
  return `
    <article class="document-print">
      <header class="document-cover">
        <p class="document-eyebrow">Tutoria PEI · documento de acompanhamento</p>
        <h1>${documentPackage.scope === "individual" ? escapeHtml(documentPackage.students[0].name) : "Acompanhamento dos tutorados"}</h1>
        <dl class="document-definition">
          <div><dt>Versão da geração</dt><dd>v${escapeHtml(documentPackage.version)}</dd></div>
          <div><dt>Gerado em</dt><dd>${escapeHtml(new Date(documentPackage.generatedAt).toLocaleString("pt-BR"))}</dd></div>
          <div><dt>Escopo</dt><dd>${escapeHtml(scope)}</dd></div>
          <div><dt>Destinatário</dt><dd>${escapeHtml(recipient)}</dd></div>
          <div><dt>Notas</dt><dd>${escapeHtml(documentTermLabel(documentPackage.throughTerm))}</dd></div>
          <div><dt>Versão anterior comparável</dt><dd>${documentPackage.previousVersion ? `v${escapeHtml(documentPackage.previousVersion)}` : "nenhuma, primeira geração deste recorte"}</dd></div>
        </dl>
        <p><strong>Novidades:</strong> ${escapeHtml(documentChangesText(documentPackage.changes))}</p>
        <p class="confidential">${documentPackage.recipient === "gestao"
          ? "Documento selecionado pelo tutor para comunicação com a gestão escolar. Não contém base completa, endereço, registros restritos, observações do tutor, leitura do tutor nem details legado. Telefone só entra com opt-in separado."
          : "Versão de trabalho do tutor. Pode conter informações completas dos blocos selecionados, inclusive restritas. Guarde com o mesmo cuidado do cofre."} Protótipo com dados fictícios. Ferramenta pessoal do tutor, não é documento oficial da SEDUC.</p>
      </header>
      ${summary}
      ${documentPackage.students.map((student) => documentStudentHtml(student, documentPackage)).join("")}
      ${collective}
      ${documentPackage.blocks.fiap ? documentPackage.students.map((student) => fiapPageHtml(student, documentPackage)).join("") : ""}
      <footer class="document-footer">Tutoria PEI v${escapeHtml(APP_VERSION)} · geração v${escapeHtml(documentPackage.version)} · ${escapeHtml(documentPackage.fileName)}</footer>
    </article>
  `;
}

function downloadBytes(bytes, filename, type) {
  const blob = new Blob([bytes], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function generateDocument() {
  if (!state) return;
  const button = $("#generateDocumentButton");
  button.disabled = true;
  $("#docMessage").textContent = "Gerando e registrando a nova versão no cofre...";
  try {
    const documentPackage = buildDocumentPackage(state, documentOptionsFromControls());
    const registered = registerDocumentGeneration(state, documentPackage);
    state = registered.state;
    await persistState();
    if (documentPackage.format === "xlsx") {
      downloadBytes(
        buildDocumentXlsx(documentPackage),
        documentPackage.fileName,
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      );
      $("#docMessage").textContent = `Planilha v${documentPackage.version} gerada: ${documentPackage.fileName}. Confira o arquivo antes de compartilhar.`;
      showToast(`Planilha v${documentPackage.version} gerada.`);
    } else {
      $("#printArea").innerHTML = documentPdfHtml(documentPackage);
      $("#docMessage").textContent = `PDF v${documentPackage.version} preparado. Na janela de impressão, escolha salvar em PDF e confira o nome ${documentPackage.fileName}.`;
      showToast(`Documento v${documentPackage.version} pronto para imprimir ou salvar em PDF.`);
      window.setTimeout(() => window.print(), 80);
    }
    renderDocuments();
  } catch (error) {
    $("#docMessage").textContent = error.message || "Não foi possível gerar o documento.";
  } finally {
    button.disabled = false;
    resetAutoLock();
  }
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
  assertMutationAllowed();
  if (file.size > MAX_ENVELOPE_BYTES) {
    throw new Error("Backup grande demais para importar com segurança. Confira se escolheu o arquivo certo. Nada foi importado.");
  }
  const text = await file.text();
  const envelope = JSON.parse(text);
  validateVaultEnvelope(envelope, { byteLength: file.size });
  const imported = normalizeState(await decryptEnvelope(vaultPassword, envelope));
  assertImportCompatible(state, imported);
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
    const timeout = window.setTimeout(() => {
      reject(new Error("O login do Google demorou demais para carregar. Confira a conexão e tente novamente."));
    }, 20000);
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => {
      window.clearTimeout(timeout);
      resolve();
    };
    script.onerror = () => {
      window.clearTimeout(timeout);
      reject(new Error("Não foi possível carregar o login do Google. Confira a conexão e tente novamente."));
    };
    document.head.appendChild(script);
  });
}

async function requestDriveToken(clientId, { selectAccount = false } = {}) {
  await loadGoogleIdentityScript();
  return new Promise((resolve, reject) => {
    let settled = false;
    const timeout = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error("O login do Google demorou demais e a operação foi cancelada nesta aba. Nada foi confirmado como sincronizado."));
    }, TOKEN_TIMEOUT_MS);
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      fn(value);
    };
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: "https://www.googleapis.com/auth/drive.appdata",
      callback: (response) => {
        if (response.error) {
          finish(reject, new Error("O Google não autorizou o acesso à pasta de dados do aplicativo. Confira a conta pessoal e tente novamente."));
          return;
        }
        if (!response.access_token) {
          finish(reject, new Error("O Google não devolveu autorização válida. Tente novamente e escolha sua conta pessoal."));
          return;
        }
        if (response.scope && !response.scope.includes("drive.appdata")) {
          finish(reject, new Error("A permissão da pasta de dados do aplicativo não foi concedida. Nada foi sincronizado."));
          return;
        }
        finish(resolve, response.access_token);
      },
      error_callback: () => finish(reject, new Error("Login do Google cancelado ou bloqueado. Nada foi sincronizado."))
    });
    tokenClient.requestAccessToken({ prompt: selectAccount ? "select_account" : "" });
  });
}

function driveHttpError(status) {
  if (status === 401) return new Error("A autorização do Google expirou. Sincronize novamente e escolha sua conta pessoal.");
  if (status === 403) return new Error("O Google recusou o acesso à pasta de dados do aplicativo. Confira a conta pessoal, o Client ID e a permissão concedida.");
  if (status === 404) return new Error("O arquivo do cofre não foi encontrado no Drive autorizado. Nada foi sobrescrito.");
  if (status === 429) return new Error("O Google pediu para aguardar antes de novas tentativas. Espere alguns minutos e sincronize novamente.");
  if (status >= 500) return new Error("O Google Drive está indisponível agora. Suas alterações continuam neste aparelho e pendentes de envio.");
  return new Error(`O Google Drive recusou a operação com código ${status}. Nada foi confirmado como sincronizado.`);
}

async function driveFetch(path, options = {}) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(`https://www.googleapis.com${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${driveAccessToken}`,
        ...(options.headers || {})
      }
    });
    if (!response.ok) throw driveHttpError(response.status);
    return response;
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("A comunicação com o Google Drive demorou demais. Suas alterações continuam neste aparelho e pendentes de envio.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

function createDriveAdapter() {
  return {
    async listFiles() {
      const query = encodeURIComponent(`name='${DRIVE_FILE_NAME}' and trashed=false`);
      const fields = encodeURIComponent("files(id,name,modifiedTime,size,version,appProperties)");
      const response = await driveFetch(`/drive/v3/files?spaces=appDataFolder&q=${query}&fields=${fields}&pageSize=10`);
      const data = await response.json();
      return Array.isArray(data.files) ? data.files : [];
    },
    async download(file) {
      if (Number(file.size) > MAX_ENVELOPE_BYTES) {
        throw new Error("O arquivo do cofre no Drive é grande demais para abrir com segurança. Nada foi baixado nem enviado.");
      }
      const response = await driveFetch(`/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`);
      const blob = await response.blob();
      if (blob.size > MAX_ENVELOPE_BYTES) {
        throw new Error("O arquivo do cofre no Drive é grande demais para abrir com segurança. Nada foi enviado.");
      }
      const envelope = JSON.parse(await blob.text());
      validateVaultEnvelope(envelope, { byteLength: blob.size });
      return envelope;
    },
    async upload(envelope, file, metadata = {}) {
      const driveMetadata = {
        name: DRIVE_FILE_NAME,
        appProperties: {
          app: "tutoria-pei",
          vaultId: metadata.vaultId || envelope.vaultId || "",
          appVersion: metadata.appVersion || APP_VERSION
        },
        ...(file ? {} : { parents: ["appDataFolder"] })
      };
      const boundary = `tutoria-pei-${uid("limite")}`;
      const body = [
        `--${boundary}`,
        "Content-Type: application/json; charset=UTF-8",
        "",
        JSON.stringify(driveMetadata),
        `--${boundary}`,
        "Content-Type: application/json",
        "",
        JSON.stringify(envelope),
        `--${boundary}--`
      ].join("\r\n");
      const path = file
        ? `/upload/drive/v3/files/${encodeURIComponent(file.id)}?uploadType=multipart&fields=id,name,modifiedTime,size,version,appProperties`
        : "/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,size,version,appProperties";
      const response = await driveFetch(path, {
        method: file ? "PATCH" : "POST",
        headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
        body
      });
      return response.json().catch(() => null);
    }
  };
}

function setSyncBusy(busy) {
  syncInProgress = busy;
  $$("#appShell button, #appShell input, #appShell select, #appShell textarea").forEach((element) => {
    if (element.id === "lockButton") return;
    element.disabled = busy;
  });
  if (!busy && state) {
    renderAll();
  }
  const syncButton = $("#syncDriveButton");
  if (syncButton) {
    syncButton.disabled = busy;
    syncButton.setAttribute("aria-busy", busy ? "true" : "false");
    syncButton.textContent = busy ? "Sincronizando..." : "Sincronizar agora";
  }
  const entryButton = $("#enterDriveVaultButton");
  if (entryButton) {
    entryButton.disabled = busy;
    entryButton.setAttribute("aria-busy", busy ? "true" : "false");
    entryButton.textContent = busy ? "Entrando pelo Drive..." : "Entrar com cofre existente do Drive";
  }
  const saveButton = $("#saveDriveConfigButton");
  if (saveButton) saveButton.disabled = busy;
  const recoverButton = $("#recoverDriveButton");
  if (recoverButton) {
    recoverButton.disabled = busy;
    recoverButton.setAttribute("aria-busy", busy ? "true" : "false");
    recoverButton.textContent = busy
      ? "Recuperando e sincronizando..."
      : "Recuperar cofre do Drive e sincronizar";
  }
  const enterRecoveryButton = $("#enterDriveRecoveryButton");
  if (enterRecoveryButton) {
    enterRecoveryButton.disabled = busy;
    enterRecoveryButton.setAttribute("aria-busy", busy ? "true" : "false");
    enterRecoveryButton.textContent = busy
      ? "Recuperando cofre do Drive..."
      : "Recuperar cofre do Drive e entrar";
  }
  const showRecoveryButton = $("#showLockDriveRecoveryButton");
  if (showRecoveryButton) showRecoveryButton.disabled = busy;
  const unifyButton = $("#unifyDriveButton");
  if (unifyButton) {
    unifyButton.disabled = busy;
    unifyButton.setAttribute("aria-busy", busy ? "true" : "false");
    unifyButton.textContent = busy ? "Unificando cofres..." : "Unificar mantendo este aparelho";
  }
  ["#driveUnifyRecoveryKey", "#driveUnifyConfirmCheck"].forEach((selector) => {
    const element = $(selector);
    if (element) element.disabled = busy;
  });
  if (state) renderVaultInfo();
}

function syncPhaseMessage(phase) {
  const messages = {
    listando: "Conferindo se existe um único cofre no Drive pessoal...",
    baixando: "Baixando o cofre cifrado do Drive...",
    recuperando: "Conferindo a chave de recuperação no cofre do Drive...",
    "conferindo-posse": "Conferindo a chave do outro aparelho na cópia do Drive...",
    unificando: "Mantendo o cofre deste aparelho e preparando a substituição da cópia do Drive...",
    "substituindo-rotacao": "Substituindo a cópia do Drive pelas novas chaves, sem mesclar a cópia antiga...",
    mesclando: "Mesclando registros sem apagar versões divergentes...",
    "conferindo-versao": "Conferindo se o Drive mudou durante a sincronização...",
    enviando: "Enviando somente o cofre cifrado...",
    conferindo: "Conferindo o arquivo único no Drive..."
  };
  return messages[phase] || "Sincronizando o cofre cifrado...";
}

async function runDriveVaultOperation({ mode, clientId, password = null, recoveryKey = null, newPassword = null }) {
  if (syncInProgress) throw new Error("Já existe uma sincronização em andamento. Aguarde terminar.");
  if (!isValidDriveClientId(clientId)) {
    throw new Error("Client ID inválido. Cole o identificador terminado em apps.googleusercontent.com, sem enviar segredo nenhum.");
  }
  const generation = syncGeneration;
  const startState = state;
  const startRevision = state?.revision || null;
  const pairing = readDrivePairing();
  const pairedVaultId = pairing?.clientId === clientId ? pairing.vaultId || null : null;
  setSyncBusy(true);
  try {
    const operation = (async () => {
      driveAccessToken = await requestDriveToken(clientId, {
        selectAccount: mode === "entry" || mode === "unify-local" || !pairedVaultId
      });
      let localRevisionFloor = null;
      try {
        const rawLocal = localStorage.getItem(VAULT_KEY);
        if (rawLocal) localRevisionFloor = vaultEnvelopeDiagnostic(JSON.parse(rawLocal)).revision;
      } catch { localRevisionFloor = null; }
      return synchronizeVault({
        mode,
        localState: ["sync", "unify-local", "rotate-replace"].includes(mode) ? state : null,
        localSession: ["sync", "unify-local", "rotate-replace"].includes(mode) ? vaultSession : null,
        password,
        recoveryKey,
        newPassword,
        pairedVaultId,
        localRevisionFloor: mode === "entry" ? localRevisionFloor : null,
        drive: createDriveAdapter(),
        onPhase: (phase) => {
          const message = syncPhaseMessage(phase);
          if (mode === "entry") setLockMessage(message);
          else setDriveMessage(message);
        }
      });
    })();
    let timeoutId = null;
    const result = await Promise.race([
      operation,
      new Promise((_, reject) => {
        timeoutId = window.setTimeout(() => reject(new Error(
          "A operação com o Drive passou do prazo absoluto e foi cancelada nesta aba. Nada foi gravado localmente a partir dela. Confira a sincronização ao tentar de novo."
        )), OPERATION_TIMEOUT_MS);
      })
    ]).finally(() => window.clearTimeout(timeoutId));
    if (generation !== syncGeneration) {
      zeroSession(result.session);
      throw new Error("A operação foi interrompida pelo bloqueio do cofre. Abra novamente e confira a sincronização.");
    }
    let finalState = result.state;
    let finalEnvelope = result.envelope;
    let localEditsPreserved = false;
    if (mode === "sync" && startState && state && (state !== startState || state.revision !== startRevision)) {
      finalState = mergeStates(state, result.state);
      finalState.lastSyncAt = result.state.lastSyncAt;
      finalState.lastSyncRevision = null;
      finalEnvelope = await encryptStateWithSession(result.session, finalState);
      localEditsPreserved = true;
    }
    try {
      writeLocalEnvelope(finalEnvelope);
    } catch {
      throw new Error("O Drive foi conferido, mas este navegador não conseguiu guardar o cofre local. Libere espaço, abra a ferramenta e sincronize novamente antes de editar.");
    }
    state = finalState;
    vaultSession = result.session;
    vaultPassword = newPassword || password;
    result.state = finalState;
    result.envelope = finalEnvelope;
    result.localEditsPreserved = localEditsPreserved;
    saveDrivePairing(clientId, result.state.vaultId);
    hasChangesToday = true;
    archiveDownloaded = false;
    return result;
  } finally {
    driveAccessToken = null;
    setSyncBusy(false);
    if (state) resetAutoLock();
  }
}

async function enterDriveVault() {
  const password = $("#vaultPassword").value;
  const clientId = $("#lockDriveClientId").value.trim();
  if (!password || password.length < 8) {
    setLockMessage("Digite a senha atual e única do cofre, a mesma usada no outro aparelho. Entrar pelo Drive não troca a senha.");
    $("#vaultPassword").focus();
    return;
  }
  if (!isValidDriveClientId(clientId)) {
    setLockMessage("Client ID inválido. Cole o mesmo identificador usado no primeiro aparelho.");
    $("#lockDriveClientId").focus();
    return;
  }
  if (!confirmClientIdChange(clientId)) return;
  if (hasLocalVault()) {
    const confirmed = window.confirm(
      "Entrar pelo cofre do Drive atualizará este aparelho com o cofre único e substituirá a cópia local desatualizada. A senha não será trocada e o arquivo do Drive não será apagado. Se este aparelho tiver alterações fictícias ainda não sincronizadas, elas serão descartadas. Continuar?"
    );
    if (!confirmed) return;
  }
  setLockMessage("Abrindo o Google para escolher sua conta pessoal...");
  try {
    const result = await runDriveVaultOperation({ mode: "entry", clientId, password });
    $("#vaultPassword").value = "";
    enterApp(`Cofre do Drive aberto neste aparelho. Código ${vaultCode(result.state.vaultId)}.`);
    setDriveMessage(`Entrada concluída pelo cofre existente. Código ${vaultCode(result.state.vaultId)}. A senha única foi mantida, sem redefinição, e nenhuma demonstração nova foi criada.`);
  } catch (error) {
    console.error(error);
    setLockMessage(error.message || "Não foi possível entrar pelo cofre do Drive.");
    if (error.code === "remote-password-mismatch") showLockDriveRecoveryPanel();
  }
}

async function enterDriveVaultWithRecovery() {
  const clientId = $("#lockDriveClientId").value.trim();
  if (!isValidDriveClientId(clientId)) {
    setLockMessage("Client ID inválido. Cole o mesmo identificador usado no primeiro aparelho.");
    $("#lockDriveClientId").focus();
    return;
  }
  let recoveryInput;
  try {
    recoveryInput = readDriveRecoveryInput("lockDrive");
  } catch (error) {
    $("#lockDriveRecoveryMessage").textContent = error.message;
    if (error.validationField) $(error.validationField)?.focus();
    return;
  }
  if (hasLocalVault()) {
    const confirmed = window.confirm(
      "Recuperar e entrar pelo cofre do Drive substituirá o cofre de demonstração guardado neste navegador. Isso não apaga o arquivo do Drive. Se este aparelho tiver alterações fictícias ainda não sincronizadas, elas serão descartadas. Continuar?"
    );
    if (!confirmed) {
      clearDriveRecoveryFields();
      return;
    }
  }
  setLockMessage("Abrindo o Google para escolher sua conta pessoal...");
  try {
    const result = await runDriveVaultOperation({
      mode: "entry",
      clientId,
      recoveryKey: recoveryInput.recoveryKey,
      newPassword: recoveryInput.newPassword
    });
    $("#vaultPassword").value = "";
    hideDriveRecoveryPanels();
    enterApp(`Cofre do Drive recuperado neste aparelho. Código ${vaultCode(result.state.vaultId)}.`);
    setDriveMessage(`Recuperação concluída. A nova senha agora é a senha única de todos os aparelhos e a mesma chave de recuperação continua válida. Código ${vaultCode(result.state.vaultId)}. No outro aparelho, entre pelo Drive com a nova senha, sem usar recuperação outra vez.`);
  } catch (error) {
    console.error(error);
    setLockMessage(error.message || "Não foi possível recuperar o cofre do Drive.");
    $("#lockDriveRecoveryMessage").textContent = error.message || "Não foi possível recuperar o cofre do Drive.";
    showLockDriveRecoveryPanel();
  } finally {
    clearDriveRecoveryFields({ clearMessages: false });
  }
}

async function syncWithDrive() {
  if (!state || !vaultSession || !vaultPassword) {
    setDriveMessage("Abra o cofre antes de sincronizar.");
    return;
  }
  const clientId = $("#driveClientId").value.trim();
  if (!isValidDriveClientId(clientId)) {
    setDriveMessage("Client ID inválido. Cole o identificador terminado em apps.googleusercontent.com. A configuração anterior não foi apagada.");
    $("#driveClientId").focus();
    return;
  }
  if (!confirmClientIdChange(clientId)) {
    setDriveMessage("Troca de Client ID cancelada. Nada foi sincronizado.");
    return;
  }
  setDriveMessage("Abrindo login do Google e sincronizando o cofre cifrado...");
  try {
    const result = await runDriveVaultOperation({ mode: "sync", clientId, password: vaultPassword });
    renderAll();
    const summary = result.summary;
    setDriveMessage(
      `Sincronização concluída e conferida. Cofre ${vaultCode(result.state.vaultId)}: ${summary.students} tutorados, ${summary.events} registros e ${summary.conflicts} conflitos preservados.`
    );
    showToast("Drive pessoal sincronizado e conferido.");
  } catch (error) {
    console.error(error);
    renderAll();
    setDriveMessage(error.message || "Não foi possível sincronizar com o Drive. Suas alterações continuam neste aparelho.");
    if (error.code === "remote-password-mismatch") showDriveRecoveryPanel();
    if (isDriveIdentityError(error)) showDriveUnifyPanel();
  }
}

async function recoverDriveAndSync() {
  if (!state || !vaultSession || !vaultPassword) {
    setDriveMessage("Abra o cofre antes de recuperar a cópia do Drive.");
    return;
  }
  const clientId = $("#driveClientId").value.trim();
  if (!isValidDriveClientId(clientId)) {
    showDriveRecoveryPanel();
    setDriveMessage("Client ID inválido. Cole o identificador terminado em apps.googleusercontent.com. A configuração anterior não foi apagada.");
    $("#driveClientId").focus();
    return;
  }
  let recoveryInput;
  try {
    recoveryInput = readDriveRecoveryInput("drive");
  } catch (error) {
    showDriveRecoveryPanel();
    $("#driveRecoveryMessage").textContent = error.message;
    if (error.validationField) $(error.validationField)?.focus();
    return;
  }
  setDriveMessage("Abrindo login do Google para recuperar e sincronizar o cofre cifrado...");
  try {
    const result = await runDriveVaultOperation({
      mode: "sync",
      clientId,
      password: vaultPassword,
      recoveryKey: recoveryInput.recoveryKey,
      newPassword: recoveryInput.newPassword
    });
    hideDriveRecoveryPanels();
    renderAll();
    const summary = result.summary;
    setDriveMessage(
      `Recuperação e sincronização concluídas e conferidas. A nova senha agora é a senha única de todos os aparelhos e a mesma chave de recuperação continua válida. No outro aparelho, entre pelo Drive com a nova senha, sem usar recuperação outra vez. Cofre ${vaultCode(result.state.vaultId)}: ${summary.students} tutorados, ${summary.events} registros e ${summary.conflicts} conflitos preservados.`
    );
    showToast("Cofre do Drive recuperado e sincronizado.");
  } catch (error) {
    console.error(error);
    renderAll();
    setDriveMessage(error.message || "Não foi possível recuperar o cofre do Drive. Suas alterações continuam neste aparelho.");
    $("#driveRecoveryMessage").textContent = error.message || "Não foi possível recuperar o cofre do Drive.";
    if (isDriveIdentityError(error)) showDriveUnifyPanel();
    else showDriveRecoveryPanel();
  } finally {
    clearDriveRecoveryFields({ clearMessages: false });
  }
}

async function unifyDriveVaults() {
  if (!state || !vaultSession || !vaultPassword) {
    setDriveMessage("Abra o cofre deste aparelho antes de unificar.");
    return;
  }
  showDriveUnifyPanel();
  const clientId = $("#driveClientId").value.trim();
  if (!isValidDriveClientId(clientId)) {
    $("#driveUnifyMessage").textContent = "Client ID inválido. Cole o identificador terminado em apps.googleusercontent.com. A chave foi mantida e nada foi enviado.";
    $("#driveClientId").focus();
    return;
  }
  const recoveryKey = $("#driveUnifyRecoveryKey").value.trim();
  if (!recoveryKey) {
    $("#driveUnifyMessage").textContent = "Digite a chave de recuperação do outro aparelho para provar que a cópia do Drive é sua. Nada foi enviado.";
    $("#driveUnifyRecoveryKey").focus();
    return;
  }
  if (!$("#driveUnifyConfirmCheck").checked) {
    $("#driveUnifyMessage").textContent = "Confirme a substituição da cópia do Drive pelo cofre deste aparelho. A chave foi mantida e nada foi enviado.";
    $("#driveUnifyConfirmCheck").focus();
    return;
  }
  const confirmed = window.confirm(
    "Unificar mantendo este aparelho substituirá a cópia do Drive pelo cofre deste aparelho. Registros que só existem na cópia remota não serão mesclados. A senha e a chave de recuperação deste aparelho continuarão valendo. Continuar?"
  );
  if (!confirmed) {
    clearDriveUnifyFields();
    $("#driveUnifyMessage").textContent = "Unificação cancelada. Nada foi enviado.";
    return;
  }
  setDriveMessage("Abrindo login do Google para conferir a posse e unificar os cofres...");
  try {
    const result = await runDriveVaultOperation({
      mode: "unify-local",
      clientId,
      password: vaultPassword,
      recoveryKey
    });
    clearDriveUnifyFields();
    hideDriveUnifyPanel();
    hideDriveRecoveryPanels();
    renderAll();
    const summary = result.summary;
    setDriveMessage(
      `Unificação concluída e conferida. Cofre mantido: ${vaultCode(result.state.vaultId)}: ${summary.students} tutorados, ${summary.events} registros e ${summary.conflicts} conflitos preservados. No outro aparelho, entre pelo cofre existente do Drive, sem criar chave nova.`
    );
    showToast("Cofres unificados mantendo este aparelho.");
  } catch (error) {
    console.error(error);
    renderAll();
    setDriveMessage(error.message || "Não foi possível unificar os cofres. O cofre deste aparelho continua intacto.");
    showDriveUnifyPanel();
    $("#driveUnifyMessage").textContent = error.message || "Não foi possível unificar os cofres. Nada foi confirmado como enviado.";
  } finally {
    clearDriveUnifyFields({ clearMessage: false });
  }
}

async function prepareRotation() {
  if (!state || !vaultSession) return;
  try {
    assertMutationAllowed();
  } catch (error) {
    $("#rotationMessage").textContent = error.message;
    return;
  }
  const newPassword = $("#rotationNewPassword").value;
  const confirmation = $("#rotationNewPasswordConfirm").value;
  if (!newPassword || newPassword.length < 12) {
    $("#rotationMessage").textContent = "Defina uma frase longa nova, com pelo menos 12 caracteres, diferente da senha comprometida.";
    $("#rotationNewPassword").focus();
    return;
  }
  if (newPassword !== confirmation) {
    $("#rotationMessage").textContent = "A confirmação da nova senha não confere. Nada foi alterado.";
    $("#rotationNewPasswordConfirm").focus();
    return;
  }
  if (newPassword === vaultPassword) {
    $("#rotationMessage").textContent = "A nova senha precisa ser diferente da atual para a rotação após comprometimento.";
    $("#rotationNewPassword").focus();
    return;
  }
  const confirmed = window.confirm(
    "Rotacionar chaves após comprometimento gera nova chave de dados e nova chave de recuperação, recifra este cofre e substitui a cópia do Drive. Backups antigos continuam legíveis por quem tinha a senha ou a chave antiga: apague backups antigos depois. Continuar?"
  );
  if (!confirmed) return;
  zeroSession(pendingRotation?.session);
  pendingRotation = await rotateVaultCredentials(state, newPassword);
  $("#rotationKeyOutput").textContent = pendingRotation.recoveryKey;
  $("#rotationSavedCheck").checked = false;
  $("#confirmRotationButton").disabled = true;
  $("#rotationConfirmPanel").hidden = false;
  $("#rotationMessage").textContent = "Nova chave gerada em memória. Anote fora dos aparelhos e confirme para concluir a rotação e substituir a cópia do Drive.";
}

async function confirmRotation() {
  if (!pendingRotation || !$("#rotationSavedCheck").checked) return;
  const rotated = pendingRotation;
  pendingRotation = null;
  zeroSession(vaultSession);
  state = rotated.state;
  vaultSession = rotated.session;
  vaultPassword = rotated.session.password;
  writeLocalEnvelope(rotated.envelope);
  clearRotationFields();
  renderAll();
  const clientId = $("#driveClientId").value.trim();
  if (!isValidDriveClientId(clientId) || !confirmClientIdChange(clientId)) {
    setDriveMessage("Rotação concluída neste aparelho. Sincronize o quanto antes para substituir a cópia do Drive e apague backups antigos. Cópias antigas continuam legíveis por quem tinha a credencial antiga.");
    showToast("Chaves rotacionadas neste aparelho. Falta substituir a cópia do Drive.");
    return;
  }
  try {
    const result = await runDriveVaultOperation({
      mode: "rotate-replace",
      clientId,
      password: vaultPassword
    });
    renderAll();
    setDriveMessage(`Rotação concluída e cópia do Drive substituída. Cofre ${vaultCode(result.state.vaultId)}. Apague backups antigos: cópias antigas continuam legíveis por quem tinha a senha ou a chave antiga. No outro aparelho, entre pelo Drive com a nova senha e a nova chave anotada.`);
    showToast("Chaves rotacionadas e Drive substituído.");
  } catch (error) {
    console.error(error);
    renderAll();
    setDriveMessage(`${error.message || "Não foi possível substituir a cópia do Drive."} A rotação já vale neste aparelho: sincronize o quanto antes e apague backups antigos.`);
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
      if (hasLocalVault() && /Senha incorreta ou cofre danificado/.test(error.message || "")) {
        guideDriveEntryAfterLocalPasswordFailure(error);
      } else {
        setLockMessage(error.message);
      }
    } finally {
      $("#unlockButton").disabled = false;
    }
  });

  $("#showVaultPasswordButton").addEventListener("click", (event) => {
    setMainPasswordVisibility(event.currentTarget.getAttribute("aria-pressed") !== "true");
  });
  $("#enterDriveVaultButton").addEventListener("click", enterDriveVault);
  $("#showLockDriveRecoveryButton").addEventListener("click", () => {
    const panel = $("#lockDriveRecoveryPanel");
    if (panel.hidden) showLockDriveRecoveryPanel();
    else {
      clearDriveRecoveryFields();
      hideDriveRecoveryPanels();
    }
  });
  $("#enterDriveRecoveryButton").addEventListener("click", enterDriveVaultWithRecovery);
  ["drive", "lockDrive"].forEach((prefix) => {
    $(`#${prefix}ShowPasswords`)?.addEventListener("click", (event) => {
      const visible = event.currentTarget.getAttribute("aria-pressed") !== "true";
      setDriveRecoveryPasswordVisibility(prefix, visible);
    });
    [`#${prefix}NewPassword`, `#${prefix}NewPasswordConfirm`].forEach((selector) => {
      $(selector)?.addEventListener("input", () => updateDriveRecoveryPasswordMatch(prefix));
    });
    updateDriveRecoveryPasswordMatch(prefix);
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
    zeroSession(pendingVaultCreation?.session);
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
      $("#recoveryKeyInput").value = "";
      $("#recoveryNewPassword").value = "";
      $("#recoverButton").disabled = false;
    }
  });
  $$(".nav-button").forEach((button) => button.addEventListener("click", () => switchView(button.dataset.view)));
  $("#continueUnlockedButton").addEventListener("click", () => {
    resetAutoLock();
    showToast("Cofre continuará aberto por mais 5 minutos de uso.");
  });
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
  ["#docModel", "#docScope", "#docStudent", "#docFormat", "#docRecipient", "#docThroughTerm", "#docGuardianPhone"].forEach((selector) => {
    $(selector).addEventListener("change", renderDocuments);
  });
  $$("[data-doc-block]").forEach((input) => input.addEventListener("change", renderDocuments));
  $("#generateDocumentButton").addEventListener("click", generateDocument);
  $("#saveFiapConfigButton").addEventListener("click", saveFiapConfig);
  $("#saveFiapButton").addEventListener("click", saveFiap);
  $("#fiapStudent").addEventListener("change", () => {
    const student = studentById($("#fiapStudent").value);
    if (student) populateFiapEditor(student);
  });
  ["#fiapSchoolName", "#fiapTutorName", "#fiapSubjectsEF", "#fiapSubjectsEM"].forEach((selector) => {
    $(selector).addEventListener("input", () => { fiapConfigDirty = true; });
  });
  ["#fiapStage", "#fiapNumber", "#fiapFinalConcept", "#fiapObservations"].forEach((selector) => {
    $(selector).addEventListener("input", () => { fiapEditorDirty = true; });
    $(selector).addEventListener("change", () => { fiapEditorDirty = true; });
  });
  document.addEventListener("change", (event) => {
    if (event.target.matches?.("[data-fiap-causes], [data-fiap-providences]")) fiapEditorDirty = true;
  });
  $("#exportBackupButton").addEventListener("click", exportBackup);
  $("#archiveCycleButton").addEventListener("click", archiveCycle);
  $("#archiveSavedCheck").addEventListener("change", renderVaultInfo);
  $("#clearCycleButton").addEventListener("click", clearCycle);
  $("#createRecoveryButton").addEventListener("click", createRecoveryForCurrentVault);
  $("#prepareRotationButton")?.addEventListener("click", prepareRotation);
  $("#rotationSavedCheck")?.addEventListener("change", (event) => {
    $("#confirmRotationButton").disabled = !event.target.checked;
  });
  $("#confirmRotationButton")?.addEventListener("click", confirmRotation);
  $("#cancelRotationButton")?.addEventListener("click", () => {
    zeroSession(pendingRotation?.session);
    pendingRotation = null;
    clearRotationFields();
    $("#rotationMessage").textContent = "Rotação cancelada antes de concluir. Nada foi alterado.";
  });
  $("#rotationShowPasswords")?.addEventListener("click", (event) => {
    const visible = event.currentTarget.getAttribute("aria-pressed") !== "true";
    event.currentTarget.setAttribute("aria-pressed", visible ? "true" : "false");
    event.currentTarget.textContent = visible ? "Ocultar senhas" : "Mostrar senhas";
    ["#rotationNewPassword", "#rotationNewPasswordConfirm"].forEach((selector) => {
      $(selector).type = visible ? "text" : "password";
    });
  });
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
    const clientId = $("#driveClientId").value.trim();
    if (!isValidDriveClientId(clientId)) {
      setDriveMessage("Client ID inválido. A configuração anterior foi mantida.");
      $("#driveClientId").focus();
      return;
    }
    if (!confirmClientIdChange(clientId)) {
      setDriveMessage("Troca de Client ID cancelada. A configuração pareada foi mantida.");
      return;
    }
    localStorage.setItem(DRIVE_CONFIG_KEY, clientId);
    $("#lockDriveClientId").value = clientId;
    setDriveMessage("Configuração salva neste aparelho. O Client ID não é senha e não abre o cofre.");
  });
  $("#syncDriveButton").addEventListener("click", syncWithDrive);
  $("#recoverDriveButton").addEventListener("click", recoverDriveAndSync);
  $("#unifyDriveButton").addEventListener("click", unifyDriveVaults);
  $("#resetDemoButton").addEventListener("click", () => {
    if (syncInProgress) {
      showToast("Aguarde a sincronização terminar antes de apagar a demonstração.");
      return;
    }
    const confirmed = window.confirm("Apagar o cofre fictício deste navegador e o pareamento local? Isso não apaga backup exportado nem arquivo no Drive.");
    if (!confirmed) return;
    localStorage.removeItem(VAULT_KEY);
    lastKnownLocalEnvelope = null;
    localStorage.removeItem(DRIVE_PAIRING_KEY);
    lockVault("Cofre de demonstração apagado neste navegador. Entre pelo Drive ou crie uma nova demonstração.");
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

    const editFiap = event.target.closest("[data-edit-fiap]");
    if (editFiap) openFiapEditor(editFiap.dataset.editFiap);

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
  window.addEventListener("storage", (event) => {
    if (event.key !== VAULT_KEY) return;
    if (event.newValue === lastKnownLocalEnvelope) return;
    lastKnownLocalEnvelope = event.newValue;
    if (state) {
      suppressLockBroadcast = true;
      lockVault("O cofre foi alterado em outra aba ou janela. Esta aba foi bloqueada para não sobrescrever nada. Reabra o cofre para ver a versão mais recente.");
      suppressLockBroadcast = false;
    }
  });
  if (vaultChannel) {
    vaultChannel.onmessage = (event) => {
      if (event.data?.type === "lock" && state) {
        suppressLockBroadcast = true;
        lockVault("Cofre bloqueado em outra aba. Esta aba também foi bloqueada.");
        suppressLockBroadcast = false;
      }
    };
  }
}

bindEvents();
refreshLockScreenState();

if ("serviceWorker" in navigator && location.protocol.startsWith("http") && !window.__TUTORIA_PEI_SINGLE_FILE__) {
  navigator.serviceWorker.register("./sw.js").catch((error) => {
    console.warn("Tutoria PEI: service worker não registrado. O uso online e local continua disponível, sem instalação offline.", error);
  });
}
