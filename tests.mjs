import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  buildDaySummary,
  buildDocumentPackage,
  buildDocumentXlsx,
  buildManagementReport,
  activeItems,
  cleanedCycleState,
  composeEventDetails,
  computeAlerts,
  createVault,
  decryptEnvelope,
  encryptState,
  encryptStateWithSession,
  eventMatchesSearch,
  FIAP_CAUSES,
  FIAP_PROVIDENCES,
  FIAP_SUBJECTS_EF,
  FIAP_SUBJECTS_EM,
  formatDate,
  gradeTrends,
  isValidDriveClientId,
  mergeStates,
  normalizeState,
  recoverVaultEnvelope,
  registerDocumentGeneration,
  resolveConflict,
  seedFictionalState,
  studentMatchesSearch,
  synchronizeVault,
  normalizeVaultPassword,
  unlockVaultEnvelope,
  vaultCode,
  vaultEnvelopeDiagnostic,
  welcomingTemplate,
  assertImportCompatible,
  rotateVaultCredentials,
  validateVaultEnvelope,
  PBKDF2_ITERATIONS,
  MAX_ENVELOPE_BYTES
} from "./core.js";

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

await test("base fictícia nasce limpa de dados reais e com tutorados de exemplo", () => {
  const state = seedFictionalState();
  assert.equal(state.students.length, 4);
  assert.ok(state.students.every((student) => student.name.includes("Exemplo")));
  assert.ok(state.students.every((student) => student.guardianPhone.includes("90000")));
});

await test("alertas encontram faltas, convocação, combinado, nota e backup", () => {
  const state = seedFictionalState();
  const alerts = computeAlerts(state);
  const titles = alerts.map((alert) => alert.title);
  assert.ok(titles.includes("Faltas seguidas na tutoria"));
  assert.ok(titles.includes("Convocação sem retorno"));
  assert.ok(titles.includes("Combinado ou ação vencida"));
  assert.ok(titles.includes("Apoio acadêmico necessário"));
  assert.ok(titles.includes("Backup ainda não feito"));
  assert.ok(titles.includes("Valorização pendente"));
});

await test("cofre cifra, não expõe nome em texto legível e abre com a senha correta", async () => {
  const state = seedFictionalState();
  const envelope = await encryptState("senha-de-demonstracao", state);
  const serialized = JSON.stringify(envelope);
  assert.equal(envelope.format, "tutoria-pei-vault");
  assert.equal(envelope.version, 2);
  assert.ok(envelope.wraps.password);
  assert.ok(envelope.wraps.recovery);
  assert.ok(!serialized.includes("Marina Exemplo"));
  assert.ok(!serialized.includes("90000-0001"));
  const restored = await decryptEnvelope("senha-de-demonstracao", envelope);
  assert.equal(restored.students.length, state.students.length);
  assert.equal(restored.students[0].name, state.students[0].name);
});

await test("senha errada não abre o cofre", async () => {
  const envelope = await encryptState("senha-correta-123", seedFictionalState());
  await assert.rejects(
    () => decryptEnvelope("senha-errada-123", envelope),
    /Senha incorreta ou cofre danificado/
  );
});

await test("mesclagem preserva registro novo dos dois aparelhos", () => {
  const local = seedFictionalState();
  const remote = structuredClone(local);
  local.events.push({
    id: "evento-local",
    studentId: local.students[0].id,
    type: "conversa",
    date: "2027-02-10",
    title: "Registro do laptop",
    details: "Fictício",
    visibility: "restrito",
    status: "concluido",
    dueDate: "",
    createdAt: "2027-02-10T12:00:00.000Z",
    updatedAt: "2027-02-10T12:00:00.000Z",
    deletedAt: null
  });
  remote.events.push({
    id: "evento-remoto",
    studentId: remote.students[0].id,
    type: "conversa",
    date: "2027-02-11",
    title: "Registro do celular",
    details: "Fictício",
    visibility: "restrito",
    status: "concluido",
    dueDate: "",
    createdAt: "2027-02-11T12:00:00.000Z",
    updatedAt: "2027-02-11T12:00:00.000Z",
    deletedAt: null
  });
  const merged = mergeStates(local, remote);
  assert.ok(merged.events.some((event) => event.id === "evento-local"));
  assert.ok(merged.events.some((event) => event.id === "evento-remoto"));
});

await test("conflito do mesmo registro preserva a versão divergente", () => {
  const local = seedFictionalState();
  const remote = structuredClone(local);
  local.students[0].carePlan = "Plano editado no laptop";
  local.students[0].updatedAt = "2027-02-10T12:00:00.000Z";
  remote.students[0].carePlan = "Plano editado no celular";
  remote.students[0].updatedAt = "2027-02-11T12:00:00.000Z";
  const merged = mergeStates(local, remote);
  assert.equal(merged.students[0].carePlan, "Plano editado no celular");
  assert.equal(merged.conflicts.length, 2);
  assert.ok(merged.conflicts.some((conflict) => conflict.preservedVersion.carePlan === "Plano editado no laptop"));
});

await test("migração v0.1 preserva details legado e cria campos da v0.2", () => {
  const legacy = {
    schema: 1,
    students: [{ id: "aluno-legado", name: "Nome Exemplo", guardianPhone: "(11) 90000-0099" }],
    events: [{ id: "evento-legado", studentId: "aluno-legado", type: "conversa", date: "2027-02-01", title: "Legado", details: "Texto antigo preservado", visibility: "restrito", status: "concluido" }],
    attendance: [],
    grades: [],
    conflicts: []
  };
  const migrated = normalizeState(legacy);
  assert.equal(migrated.schema, 5);
  assert.deepEqual(migrated.exportHistory, []);
  assert.equal(migrated.students[0].guardianPreferredChannel, "");
  assert.equal(migrated.students[0].guardianPhoneUpdatedAt, "");
  assert.equal(migrated.events[0].details, "Texto antigo preservado");
  assert.equal(migrated.events[0].fact, "");
});

await test("registro estruturado separa fato, relato, interpretação e próximo passo", () => {
  const state = seedFictionalState();
  const event = state.events.find((item) => item.tutorReading);
  assert.ok(event.fact);
  assert.ok(event.report);
  assert.ok(event.nextStep);
  assert.match(event.details, /Fato observado:/);
  assert.match(event.details, /Relato:/);
  assert.match(event.details, /Leitura do tutor \(interpretação\):/);
  assert.match(event.details, /Próximo passo ou combinado:/);
  assert.equal(composeEventDetails({ details: "Somente legado" }), "Somente legado");
});

await test("alerta de valorização respeita registro positivo recente e antigo", () => {
  const state = seedFictionalState();
  const alerts = computeAlerts(state).filter((alert) => alert.title === "Valorização pendente");
  const names = alerts.map((alert) => alert.message);
  assert.ok(!names.some((message) => message.startsWith("Beatriz Exemplo")));
  assert.ok(names.some((message) => message.startsWith("Lucas Exemplo")));
  assert.ok(names.some((message) => message.startsWith("Marina Exemplo")));
  assert.ok(alerts.every((alert) => alert.level === "baixa"));
});

await test("relatório seletivo exclui restrito, endereço, observações e leitura do tutor", () => {
  const state = seedFictionalState();
  const student = state.students[1];
  const shareable = state.events.find((event) => event.studentId === student.id && event.visibility === "compartilhavel");
  const report = buildManagementReport(state, student.id, {
    blocks: { guardian: false, lifeProject: true, protagonism: false, grades: true, events: true },
    eventIds: [shareable.id]
  });
  const serialized = JSON.stringify(report);
  assert.equal(report.guardian, null);
  assert.equal(report.protagonism, null);
  assert.equal(report.events.length, 1);
  assert.ok(!serialized.includes(student.address));
  assert.ok(!serialized.includes(student.notes));
  assert.ok(!serialized.includes(shareable.tutorReading));
  assert.ok(!serialized.includes("tutorReading"));
  const none = buildManagementReport(state, student.id, { eventIds: [] });
  assert.equal(none.events.length, 0);
});

await test("canal familiar e data do telefone existem no cadastro fictício", () => {
  const state = seedFictionalState();
  assert.ok(state.students.every((student) => student.guardianPreferredChannel));
  assert.ok(state.students.every((student) => /^\d{4}-\d{2}-\d{2}$/.test(student.guardianPhoneUpdatedAt)));
  const closedByDefault = buildManagementReport(state, state.students[0].id);
  assert.equal(closedByDefault.guardian, null);
  assert.equal(closedByDefault.lifeProject, null);
  assert.equal(closedByDefault.protagonism, null);
  assert.equal(closedByDefault.grades.length, 0);
  assert.equal(closedByDefault.events.length, 0);
  const report = buildManagementReport(state, state.students[0].id, {
    blocks: { guardian: true }
  });
  assert.equal(report.guardian.preferredChannel, "WhatsApp áudio");
  assert.equal(report.guardian.phone, "");
  assert.equal(report.guardian.phoneUpdatedAt, "");
  const withPhone = buildManagementReport(state, state.students[0].id, {
    blocks: { guardian: true },
    includeGuardianPhone: true
  });
  assert.equal(withPhone.guardian.phone, "(11) 90000-0001");
  assert.equal(withPhone.guardian.phoneUpdatedAt, "2026-12-10");
});

await test("tendência compara somente bimestres vizinhos e não cria risco", () => {
  const grades = [
    { id: "g1", subject: "Matemática", term: "1º bimestre", score: 6, updatedAt: "2027-01-01" },
    { id: "g2", subject: "Matemática", term: "2º bimestre", score: 7, updatedAt: "2027-01-02" },
    { id: "g3", subject: "História", term: "1º bimestre", score: 8, updatedAt: "2027-01-01" },
    { id: "g4", subject: "História", term: "3º bimestre", score: 9, updatedAt: "2027-01-02" },
    { id: "g5", subject: "Ciências", term: "2º bimestre", score: 7, updatedAt: "2027-01-01" },
    { id: "g6", subject: "Ciências", term: "3º bimestre", score: 7.05, updatedAt: "2027-01-02" }
  ];
  const trends = gradeTrends(grades);
  assert.equal(trends.length, 2);
  assert.equal(trends.find((trend) => trend.subject === "Matemática").direction, "subiu");
  assert.equal(trends.find((trend) => trend.subject === "Ciências").direction, "manteve");
  assert.ok(!JSON.stringify(trends).toLowerCase().includes("risco"));
});

await test("resolução de conflito mantém, substitui e une textos", () => {
  const local = seedFictionalState();
  const remote = structuredClone(local);
  const eventId = local.events[0].id;
  local.events[0].fact = "Fato ativo";
  local.events[0].nextStep = "Passo ativo";
  local.events[0].updatedAt = "2027-02-10T12:00:00.000Z";
  remote.events[0].fact = "Fato preservado";
  remote.events[0].report = "Relato preservado";
  remote.events[0].updatedAt = "2027-02-11T12:00:00.000Z";
  const merged = mergeStates(local, remote);
  assert.equal(merged.conflicts.length, 2);
  const conflictId = merged.conflicts.find((conflict) => conflict.recordId === eventId).id;

  const kept = resolveConflict(merged, conflictId, "keep-active");
  assert.equal(kept.conflicts.length, 1);
  assert.equal(kept.events.find((event) => event.id === eventId).fact, "Fato preservado");

  const used = resolveConflict(merged, conflictId, "use-preserved");
  assert.equal(used.events.find((event) => event.id === eventId).fact, "Fato ativo");

  const united = resolveConflict(merged, conflictId, "merge-texts");
  const unitedEvent = united.events.find((event) => event.id === eventId);
  assert.match(unitedEvent.fact, /Fato preservado/);
  assert.match(unitedEvent.fact, /Versão recebida: Fato ativo/);
  assert.match(unitedEvent.details, /Fato observado:/);
  assert.equal(united.conflicts.length, 1);
});


await test("chave de recuperação abre o cofre e permite definir nova senha", async () => {
  const state = seedFictionalState();
  const created = await createVault("senha-antiga-123", state);
  assert.match(created.recoveryKey, /^TPEI-(?:[0-9A-Z]{4}-){8}[0-9A-Z]{2}$/);
  const serialized = JSON.stringify(created.envelope);
  assert.ok(!serialized.includes(created.recoveryKey));
  assert.ok(!serialized.includes("Marina Exemplo"));

  const recovered = await recoverVaultEnvelope(created.recoveryKey.toLowerCase(), created.envelope);
  assert.equal(recovered.state.students[0].name, "Marina Exemplo");
  const updatedEnvelope = await encryptStateWithSession(recovered.session, recovered.state, { newPassword: "senha-nova-456" });
  await assert.rejects(() => decryptEnvelope("senha-antiga-123", updatedEnvelope), /Senha incorreta/);
  const reopened = await decryptEnvelope("senha-nova-456", updatedEnvelope);
  assert.equal(reopened.students.length, 4);
  const recoveredAgain = await recoverVaultEnvelope(created.recoveryKey, updatedEnvelope);
  assert.equal(recoveredAgain.state.students[0].name, "Marina Exemplo");
  await assert.rejects(() => recoverVaultEnvelope("TPEI-0000-0000-0000-0000-0000-0000-0000-0000-00", updatedEnvelope), /Chave de recuperação/);
});

await test("cofre legado v0.1 e v0.2 continua abrindo com senha", async () => {
  const state = seedFictionalState();
  const legacy = await encryptState("senha-legada-123", state, Buffer.from("1234567890abcdef").toString("base64"));
  assert.equal(legacy.version, 1);
  const unlocked = await unlockVaultEnvelope("senha-legada-123", legacy);
  assert.equal(unlocked.session.kind, "legacy");
  assert.equal(unlocked.session.hasRecovery, false);
  assert.equal(unlocked.state.students[0].name, "Marina Exemplo");
  await assert.rejects(() => recoverVaultEnvelope("TPEI-0000-0000-0000-0000-0000-0000-0000-0000-00", legacy), /ainda não tem chave/);
});

await test("nota observável sem marca não quebra sequência de faltas nem cria etiqueta", () => {
  const state = seedFictionalState();
  const student = state.students[0];
  state.attendance.push({
    id: "presenca-nota",
    studentId: student.id,
    date: new Date().toISOString().slice(0, 10),
    status: "",
    note: "Pediu para conversar depois da tutoria.",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    deletedAt: null
  });
  const alerts = computeAlerts(state);
  assert.ok(alerts.some((alert) => alert.title === "Faltas seguidas na tutoria" && alert.studentId === student.id));
  assert.ok(!JSON.stringify(state.attendance.at(-1)).toLowerCase().includes("humor"));
});

await test("estrutura acolhedora é editável e resumo do dia lista pendências", () => {
  const template = welcomingTemplate("busca-ativa");
  assert.match(template.fact, /Ponto positivo recente/);
  assert.match(template.report, /Pergunta aberta/);
  assert.match(template.nextStep, /Combinado viável/);
  assert.equal(welcomingTemplate("conversa"), null);
  const summary = buildDaySummary(seedFictionalState());
  assert.match(summary, /Alertas de cuidado:/);
  assert.match(summary, /Combinados e retornos em aberto:/);
  assert.match(summary, /Conflitos para revisar:/);
});

await test("limpeza de ciclo preserva metadados mínimos e esvazia a base ativa", () => {
  const state = seedFictionalState();
  const clean = cleanedCycleState(state);
  assert.equal(clean.students.length, 0);
  assert.equal(clean.events.length, 0);
  assert.equal(clean.attendance.length, 0);
  assert.equal(clean.grades.length, 0);
  assert.equal(clean.conflicts.length, 0);
  assert.equal(clean.deviceId, state.deviceId);
  assert.ok(clean.lastBackupAt);
});

await test("descartar conflito após copiar mantém versão local", () => {
  const local = seedFictionalState();
  const remote = structuredClone(local);
  const eventId = local.events[0].id;
  local.events[0].fact = "Fato local";
  local.events[0].updatedAt = "2027-02-11T12:00:00.000Z";
  remote.events[0].fact = "Fato recebido";
  remote.events[0].updatedAt = "2027-02-10T12:00:00.000Z";
  const merged = mergeStates(local, remote);
  const conflictId = merged.conflicts.find((conflict) => conflict.recordId === eventId).id;
  const discarded = resolveConflict(merged, conflictId, "discard-after-copy");
  assert.equal(discarded.events.find((event) => event.id === eventId).fact, "Fato local");
  assert.ok(!discarded.conflicts.some((conflict) => conflict.id === conflictId));
});

await test("busca indexa quatro campos, details legado e conflito preservado não normalizado", () => {
  const externalEvent = {
    id: "evento-externo",
    studentId: "aluno-exemplo",
    title: "Registro externo",
    fact: "Chegou com a mochila molhada",
    report: "Disse que o ônibus atrasou",
    tutorReading: "Hipótese: rotina da manhã está apertada",
    nextStep: "Combinar saída dez minutos antes",
    details: "Texto legado de arquivo externo"
  };
  assert.ok(eventMatchesSearch(externalEvent, "mochila molhada"));
  assert.ok(eventMatchesSearch(externalEvent, "onibus atrasou"));
  assert.ok(eventMatchesSearch(externalEvent, "rotina da manha"));
  assert.ok(eventMatchesSearch(externalEvent, "dez minutos"));
  assert.ok(eventMatchesSearch(externalEvent, "arquivo externo"));

  const state = normalizeState({
    students: [],
    events: [{ ...externalEvent, fact: "Fato ativo", report: "", tutorReading: "", nextStep: "", details: "" }],
    attendance: [],
    grades: [],
    conflicts: [{
      id: "conflito-externo",
      collection: "events",
      recordId: "evento-externo",
      preservedVersion: {
        ...externalEvent,
        fact: "Trecho preservado da biblioteca",
        report: "",
        tutorReading: "",
        nextStep: "",
        details: ""
      }
    }]
  });
  assert.match(state.conflicts[0].preservedVersion.details, /Fato observado: Trecho preservado da biblioteca/);
  assert.ok(eventMatchesSearch(state.events[0], "biblioteca", "", state.conflicts));
  assert.ok(eventMatchesSearch(
    { id: "evento-externo", title: "Ativo", details: "" },
    "somente na versao preservada",
    "",
    [{
      collection: "events",
      recordId: "evento-externo",
      preservedVersion: { id: "evento-externo", fact: "Somente na versão preservada" }
    }]
  ));
});

await test("migração de cofre legado gera envelope com recuperação sem perder dados fictícios", async () => {
  const original = seedFictionalState();
  original.events[0].fact = "Fato fictício preservado na migração";
  const legacy = await encryptState(
    "senha-legada-456",
    original,
    Buffer.from("abcdefgh12345678").toString("base64")
  );
  const unlocked = await unlockVaultEnvelope("senha-legada-456", legacy);
  assert.equal(unlocked.session.kind, "legacy");
  assert.equal(unlocked.session.hasRecovery, false);

  const migrated = await createVault("senha-legada-456", unlocked.state);
  assert.equal(migrated.envelope.version, 2);
  assert.ok(migrated.envelope.wraps.password);
  assert.ok(migrated.envelope.wraps.recovery);
  const byPassword = await decryptEnvelope("senha-legada-456", migrated.envelope);
  assert.equal(byPassword.students[0].name, "Marina Exemplo");
  assert.equal(byPassword.events[0].fact, "Fato fictício preservado na migração");
  const byRecovery = await recoverVaultEnvelope(migrated.recoveryKey, migrated.envelope);
  assert.equal(byRecovery.state.students.length, original.students.length);
  assert.equal(byRecovery.state.events[0].fact, "Fato fictício preservado na migração");
});


await test("busca de tutorado e registro aceita termos, prefixo, ordem e sem acento", () => {
  const student = {
    name: "Teste Sync Laptop 2212",
    className: "TESTE",
    guardianName: "Responsável Exemplo"
  };
  assert.ok(studentMatchesSearch(student, "test sync"));
  assert.ok(studentMatchesSearch(student, "sync teste"));
  assert.ok(studentMatchesSearch(student, "responsavel exemplo"));
  assert.ok(!studentMatchesSearch(student, "teste celular"));
  assert.ok(eventMatchesSearch(
    { id: "evento-busca", title: "Ônibus atrasado", fact: "Chegou depois" },
    "atrasado onibus"
  ));
});

await test("relatório bloqueia details legado e data inválida não vira HTML", () => {
  const state = seedFictionalState();
  const student = state.students[0];
  state.events.push({
    id: "evento-legado-compartilhavel",
    studentId: student.id,
    type: "conversa",
    date: "2027-02-12",
    title: "Registro legado",
    fact: "",
    report: "",
    tutorReading: "Leitura restrita do tutor",
    nextStep: "",
    details: "Texto legado misto que não deve sair",
    visibility: "compartilhavel",
    status: "concluido",
    createdAt: "2027-02-12T12:00:00.000Z",
    updatedAt: "2027-02-12T12:00:00.000Z",
    deletedAt: null
  });
  const report = buildManagementReport(state, student.id, {
    blocks: { events: true },
    eventIds: ["evento-legado-compartilhavel"]
  });
  assert.equal(report.events[0].details, "");
  assert.equal(report.events[0].legacyDetailsExcluded, true);
  assert.ok(!JSON.stringify(report).includes("Texto legado misto"));
  assert.ok(!JSON.stringify(report).includes("Leitura restrita"));
  assert.equal(formatDate("<img src=x onerror=alert(1)>"), "data inválida");
});

await test("Client ID do Drive é validado sem aceitar segredo ou texto livre", () => {
  assert.ok(isValidDriveClientId("123456789012-abcDEF_123.apps.googleusercontent.com"));
  assert.ok(!isValidDriveClientId(""));
  assert.ok(!isValidDriveClientId("segredo"));
  assert.ok(!isValidDriveClientId("123456789012-abc.example.com"));
});

function fakeDrive(initialFiles = [], { onList = null, failUpload = false } = {}) {
  const drive = {
    files: structuredClone(initialFiles),
    uploads: 0,
    downloads: 0,
    lists: 0,
    async listFiles() {
      drive.lists += 1;
      if (onList) await onList(drive);
      return drive.files.map(({ envelope, ...metadata }) => structuredClone(metadata));
    },
    async download(file) {
      drive.downloads += 1;
      const found = drive.files.find((item) => item.id === file.id);
      if (!found) throw new Error("Arquivo falso não encontrado");
      return structuredClone(found.envelope);
    },
    async upload(envelope, file, metadata = {}) {
      drive.uploads += 1;
      if (failUpload) throw new Error("Falha simulada de upload");
      if (file) {
        const found = drive.files.find((item) => item.id === file.id);
        found.envelope = structuredClone(envelope);
        found.version = String(Number(found.version || 1) + 1);
        found.modifiedTime = new Date().toISOString();
        found.size = String(JSON.stringify(envelope).length);
        found.appProperties = { app: "tutoria-pei", vaultId: metadata.vaultId, appVersion: metadata.appVersion };
        const { envelope: ignored, ...result } = found;
        return structuredClone(result);
      }
      const created = {
        id: `arquivo-remoto-${drive.files.length + 1}`,
        name: "tutoria-pei-cofre.json",
        version: "1",
        modifiedTime: new Date().toISOString(),
        size: String(JSON.stringify(envelope).length),
        appProperties: { app: "tutoria-pei", vaultId: metadata.vaultId, appVersion: metadata.appVersion },
        envelope: structuredClone(envelope)
      };
      drive.files.push(created);
      const { envelope: ignored, ...result } = created;
      return structuredClone(result);
    }
  };
  return drive;
}

await test("segundo aparelho entra pelo Drive sem duplicar e mantém a mesma recuperação", async () => {
  const password = "senha-unica-123";
  const laptopState = seedFictionalState();
  laptopState.students.push({
    ...structuredClone(laptopState.students[0]),
    id: "marcador-laptop-2212",
    name: "Teste Sync Laptop 2212",
    className: "TESTE",
    createdAt: "2026-12-22T18:00:00.000Z",
    updatedAt: "2026-12-22T18:00:00.000Z",
    deletedAt: null
  });
  const laptop = await createVault(password, laptopState);
  const drive = fakeDrive();

  const firstSync = await synchronizeVault({
    mode: "sync",
    localState: laptop.state,
    localSession: laptop.session,
    password,
    drive
  });
  assert.equal(firstSync.action, "created");
  assert.equal(drive.files.length, 1);
  assert.equal(drive.files[0].appProperties.vaultId, laptop.state.vaultId);
  assert.equal(vaultCode(firstSync.state.vaultId), vaultCode(laptop.state.vaultId));

  const phoneEntry = await synchronizeVault({
    mode: "entry",
    password,
    drive
  });
  assert.equal(phoneEntry.state.vaultId, laptop.state.vaultId);
  assert.ok(phoneEntry.state.students.some((student) => student.name === "Teste Sync Laptop 2212"));
  assert.equal(phoneEntry.state.students.length, laptop.state.students.length);
  assert.equal(phoneEntry.state.events.length, laptop.state.events.length);
  assert.equal(phoneEntry.state.attendance.length, laptop.state.attendance.length);
  assert.equal(phoneEntry.state.grades.length, laptop.state.grades.length);
  const recoveredAfterEntry = await recoverVaultEnvelope(laptop.recoveryKey, drive.files[0].envelope);
  assert.equal(recoveredAfterEntry.state.vaultId, laptop.state.vaultId);

  const phoneState = structuredClone(phoneEntry.state);
  phoneState.events.push({
    id: "marcador-volta-celular",
    studentId: "marcador-laptop-2212",
    type: "conversa",
    date: "2026-12-22",
    title: "Marcador de volta do celular",
    fact: "Registro fictício criado no celular",
    report: "",
    tutorReading: "",
    nextStep: "",
    details: "",
    visibility: "restrito",
    status: "concluido",
    dueDate: "",
    createdAt: "2026-12-22T18:10:00.000Z",
    updatedAt: "2026-12-22T18:10:00.000Z",
    deletedAt: null
  });
  phoneState.revision += 1;
  const phoneSync = await synchronizeVault({
    mode: "sync",
    localState: phoneState,
    localSession: phoneEntry.session,
    password,
    pairedVaultId: laptop.state.vaultId,
    drive
  });
  assert.equal(phoneSync.state.lastSyncRevision, phoneSync.state.revision);

  const laptopReturn = await synchronizeVault({
    mode: "sync",
    localState: firstSync.state,
    localSession: firstSync.session,
    password,
    pairedVaultId: laptop.state.vaultId,
    drive
  });
  assert.ok(laptopReturn.state.events.some((event) => event.id === "marcador-volta-celular"));
  assert.equal(laptopReturn.state.students.length, laptop.state.students.length);
  assert.equal(laptopReturn.state.attendance.length, laptop.state.attendance.length);
  assert.equal(laptopReturn.state.grades.length, laptop.state.grades.length);
  const recoveredFinal = await recoverVaultEnvelope(laptop.recoveryKey, drive.files[0].envelope);
  assert.equal(recoveredFinal.state.vaultId, laptop.state.vaultId);
  assert.ok(recoveredFinal.state.events.some((event) => event.id === "marcador-volta-celular"));
});

await test("múltiplos arquivos, conta vazia pareada e senha errada param sem upload", async () => {
  const password = "senha-unica-456";
  const created = await createVault(password, seedFictionalState());
  const remoteFile = {
    id: "arquivo-1",
    name: "tutoria-pei-cofre.json",
    version: "1",
    modifiedTime: "2026-12-22T18:00:00.000Z",
    size: "100",
    appProperties: { vaultId: created.state.vaultId },
    envelope: created.envelope
  };

  const multiple = fakeDrive([remoteFile, { ...remoteFile, id: "arquivo-2" }]);
  await assert.rejects(
    () => synchronizeVault({ mode: "entry", password, drive: multiple }),
    /mais de um arquivo/
  );
  assert.equal(multiple.uploads, 0);

  const emptyPaired = fakeDrive();
  await assert.rejects(
    () => synchronizeVault({
      mode: "sync",
      localState: created.state,
      localSession: created.session,
      password,
      pairedVaultId: created.state.vaultId,
      drive: emptyPaired
    }),
    /outra conta Google/
  );
  assert.equal(emptyPaired.uploads, 0);
  assert.equal(emptyPaired.files.length, 0);

  const emptyEntry = fakeDrive();
  await assert.rejects(
    () => synchronizeVault({ mode: "entry", password, drive: emptyEntry }),
    /Nenhum cofre foi encontrado/
  );
  assert.equal(emptyEntry.uploads, 0);

  const wrongPassword = fakeDrive([remoteFile]);
  await assert.rejects(
    () => synchronizeVault({ mode: "entry", password: "senha-errada-456", drive: wrongPassword }),
    /senha deste aparelho não abriu/
  );
  assert.equal(wrongPassword.uploads, 0);
});

await test("identidade diferente não mistura bases nem sobrescreve o Drive", async () => {
  const password = "senha-identidade-123";
  const laptop = await createVault(password, seedFictionalState());
  const other = await createVault(password, seedFictionalState());
  assert.notEqual(laptop.state.vaultId, other.state.vaultId);
  assert.throws(() => mergeStates(laptop.state, other.state), /cofres diferentes/);
  const drive = fakeDrive([{
    id: "arquivo-laptop",
    name: "tutoria-pei-cofre.json",
    version: "1",
    modifiedTime: "2026-12-22T18:00:00.000Z",
    size: "100",
    appProperties: { vaultId: laptop.state.vaultId },
    envelope: laptop.envelope
  }]);
  await assert.rejects(
    () => synchronizeVault({
      mode: "sync",
      localState: other.state,
      localSession: other.session,
      password,
      drive
    }),
    /cofres diferentes/
  );
  assert.equal(drive.uploads, 0);
});

await test("falha parcial de upload não altera estado nem sessão locais", async () => {
  const password = "senha-falha-123";
  const laptop = await createVault(password, seedFictionalState());
  const drive = fakeDrive([{
    id: "arquivo-falha",
    name: "tutoria-pei-cofre.json",
    version: "1",
    modifiedTime: "2026-12-22T18:00:00.000Z",
    size: "100",
    appProperties: { vaultId: laptop.state.vaultId },
    envelope: laptop.envelope
  }], { failUpload: true });
  const localState = structuredClone(laptop.state);
  localState.events.push({
    id: "evento-pendente",
    studentId: localState.students[0].id,
    type: "conversa",
    date: "2026-12-22",
    title: "Pendente fictício",
    fact: "Ainda não enviado",
    report: "",
    tutorReading: "",
    nextStep: "",
    details: "",
    visibility: "restrito",
    status: "concluido",
    createdAt: "2026-12-22T18:20:00.000Z",
    updatedAt: "2026-12-22T18:20:00.000Z",
    deletedAt: null
  });
  localState.revision += 1;
  const before = structuredClone(localState);
  await assert.rejects(
    () => synchronizeVault({
      mode: "sync",
      localState,
      localSession: laptop.session,
      password,
      pairedVaultId: laptop.state.vaultId,
      drive
    }),
    /Falha simulada/
  );
  assert.deepEqual(localState, before);
  assert.equal(laptop.session.vaultId, laptop.state.vaultId);
});

await test("mudança concorrente no Drive força nova leitura e mescla sem perder registros", async () => {
  const password = "senha-concorrencia-123";
  const laptop = await createVault(password, seedFictionalState());
  let mutateRemote = false;
  let mutated = false;
  const drive = fakeDrive([{
    id: "arquivo-concorrente",
    name: "tutoria-pei-cofre.json",
    version: "1",
    modifiedTime: "2026-12-22T18:00:00.000Z",
    size: "100",
    appProperties: { vaultId: laptop.state.vaultId },
    envelope: laptop.envelope
  }], {
    onList: async (fake) => {
      if (!mutateRemote || mutated) return;
      mutated = true;
      const remoteState = structuredClone(laptop.state);
      remoteState.events.push({
        id: "evento-concorrente-remoto",
        studentId: remoteState.students[0].id,
        type: "conversa",
        date: "2026-12-22",
        title: "Chegou durante a sincronização",
        fact: "Registro fictício concorrente",
        report: "",
        tutorReading: "",
        nextStep: "",
        details: "",
        visibility: "restrito",
        status: "concluido",
        createdAt: "2026-12-22T18:30:00.000Z",
        updatedAt: "2026-12-22T18:30:00.000Z",
        deletedAt: null
      });
      remoteState.revision += 1;
      fake.files[0].envelope = await encryptStateWithSession(laptop.session, remoteState);
      fake.files[0].version = "2";
      fake.files[0].modifiedTime = "2026-12-22T18:31:00.000Z";
    }
  });
  const localState = structuredClone(laptop.state);
  localState.events.push({
    id: "evento-local-concorrente",
    studentId: localState.students[0].id,
    type: "conversa",
    date: "2026-12-22",
    title: "Registro local fictício",
    fact: "Criado antes da sincronização",
    report: "",
    tutorReading: "",
    nextStep: "",
    details: "",
    visibility: "restrito",
    status: "concluido",
    createdAt: "2026-12-22T18:29:00.000Z",
    updatedAt: "2026-12-22T18:29:00.000Z",
    deletedAt: null
  });
  localState.revision += 1;
  const result = await synchronizeVault({
    mode: "sync",
    localState,
    localSession: laptop.session,
    password,
    pairedVaultId: laptop.state.vaultId,
    drive,
    onPhase: (phase) => {
      if (phase === "conferindo-versao") mutateRemote = true;
    }
  });
  assert.equal(result.attempts, 2);
  assert.ok(result.state.events.some((event) => event.id === "evento-local-concorrente"));
  assert.ok(result.state.events.some((event) => event.id === "evento-concorrente-remoto"));
});


await test("5º conceito entra no documento sem virar quinto bimestre na tendência", () => {
  const grades = [
    { id: "g3", studentId: "aluno-ficticio-1", subject: "Matemática", term: "3º bimestre", score: 6, absences: 1, updatedAt: "2027-01-01T00:00:00.000Z", deletedAt: null },
    { id: "g4", studentId: "aluno-ficticio-1", subject: "Matemática", term: "4º bimestre", score: 7, absences: 1, updatedAt: "2027-01-02T00:00:00.000Z", deletedAt: null },
    { id: "g5", studentId: "aluno-ficticio-1", subject: "Matemática", term: "5º conceito", score: 9, absences: 2, updatedAt: "2027-01-03T00:00:00.000Z", deletedAt: null }
  ];
  const trends = gradeTrends(grades);
  assert.equal(trends.length, 1);
  assert.equal(trends[0].previousTerm, "3º bimestre");
  assert.equal(trends[0].currentTerm, "4º bimestre");
  const state = seedFictionalState();
  const documentPackage = buildDocumentPackage(state, {
    scope: "individual",
    studentId: "aluno-ficticio-1",
    recipient: "gestao",
    format: "pdf",
    throughTerm: 5,
    blocks: { grades: true }
  }, "2026-12-23T12:00:00.000Z");
  const row = documentPackage.students[0].gradeMatrix.find((item) => item.subject === "Matemática");
  assert.equal(row.terms[5], 7.8);
});

await test("documento da gestão filtra telefone, endereço, restrito, leitura e details legado", () => {
  const state = seedFictionalState();
  state.events.push({
    id: "evento-legado-documento",
    studentId: "aluno-ficticio-1",
    type: "conversa",
    date: "2026-12-20",
    title: "Legado compartilhável",
    fact: "",
    report: "",
    tutorReading: "LEITURA_SECRETA_DOCUMENTO",
    nextStep: "",
    details: "DETAILS_LEGADO_SECRETO",
    legacyDetails: "DETAILS_LEGADO_SECRETO",
    visibility: "compartilhavel",
    status: "concluido",
    createdAt: "2026-12-20T12:00:00.000Z",
    updatedAt: "2026-12-20T12:00:00.000Z",
    deletedAt: null
  });
  const options = {
    scope: "individual",
    studentId: "aluno-ficticio-1",
    recipient: "gestao",
    format: "pdf",
    throughTerm: 5,
    blocks: { guardian: true, fe1: true, acompanhamento: true, attendance: true, grades: true, events: true, collective: true }
  };
  const filtered = buildDocumentPackage(state, options, "2026-12-23T12:00:00.000Z");
  const filteredText = JSON.stringify(filtered);
  assert.equal(filtered.students[0].guardian.phone, "");
  assert.ok(!filteredText.includes("(11) 90000-0001"));
  assert.ok(!filteredText.includes("Rua das Palmeiras"));
  assert.ok(!filteredText.includes("Registro fictício para testar a ferramenta"));
  assert.ok(!filteredText.includes("LEITURA_SECRETA_DOCUMENTO"));
  assert.ok(!filteredText.includes("DETAILS_LEGADO_SECRETO"));
  assert.ok(!filteredText.includes("Interpretação do tutor"));
  const withPhone = buildDocumentPackage(state, { ...options, includeGuardianPhone: true }, "2026-12-23T12:00:00.000Z");
  assert.equal(withPhone.students[0].guardian.phone, "(11) 90000-0001");
  assert.ok(!JSON.stringify(withPhone).includes("Rua das Palmeiras"));
  const tutor = buildDocumentPackage(state, { ...options, recipient: "tutor", includeGuardianPhone: true }, "2026-12-23T12:00:00.000Z");
  const tutorText = JSON.stringify(tutor);
  assert.ok(tutorText.includes("Rua das Palmeiras"));
  assert.ok(tutorText.includes("LEITURA_SECRETA_DOCUMENTO"));
  assert.ok(tutorText.includes("DETAILS_LEGADO_SECRETO"));
});

await test("gerações acumulativas versionam, apontam anterior e identificam novidades", () => {
  let state = seedFictionalState();
  const options = { scope: "todos", recipient: "gestao", format: "pdf", throughTerm: 5, blocks: { guardian: true, fiap: true, fe1: true, acompanhamento: true, attendance: true, grades: true, events: true, collective: true } };
  const first = buildDocumentPackage(state, options, "2026-12-23T12:00:00.000Z");
  assert.equal(first.version, 1);
  assert.equal(first.previousVersion, null);
  assert.ok(first.changes.isInitial);
  state = registerDocumentGeneration(state, first).state;
  assert.equal(state.exportHistory.length, 1);

  state.students[0].carePlan = "Plano fictício atualizado para a segunda geração.";
  state.students[0].updatedAt = "2026-12-23T13:00:00.000Z";
  state.events.push({
    id: "evento-novo-geracao-2",
    studentId: state.students[0].id,
    type: "positivo",
    date: "2026-12-23",
    title: "Avanço novo fictício",
    fact: "Avanço registrado depois da primeira geração.",
    report: "",
    tutorReading: "Leitura restrita não entra para gestão.",
    nextStep: "Reconhecer na tutoria coletiva.",
    details: "",
    visibility: "compartilhavel",
    status: "concluido",
    createdAt: "2026-12-23T13:00:00.000Z",
    updatedAt: "2026-12-23T13:00:00.000Z",
    deletedAt: null
  });
  const second = buildDocumentPackage(state, options, "2026-12-23T14:00:00.000Z");
  assert.equal(second.version, 2);
  assert.equal(second.previousVersion, 1);
  assert.equal(second.previousGenerationId, first.id);
  assert.equal(second.counts.events, first.counts.events + 1);
  assert.ok(second.changes.newItems >= 1);
  assert.ok(second.changes.changedItems >= 1);
  state = registerDocumentGeneration(state, second).state;
  assert.deepEqual(state.exportHistory.map((generation) => generation.version), [1, 2]);

  const individual = buildDocumentPackage(state, {
    scope: "individual",
    studentId: state.students[0].id,
    recipient: "gestao",
    format: "xlsx",
    throughTerm: 5
  }, "2026-12-23T15:00:00.000Z");
  assert.equal(individual.version, 3);
  assert.equal(individual.previousVersion, null);
  assert.equal(individual.counts.students, 1);
  assert.ok(individual.fileName.includes("_gestao_tutorado_"));
  assert.ok(!individual.fileName.includes("Marina"));
});

await test("merge repetido não duplica conflito já preservado entre aparelhos", () => {
  const base = seedFictionalState();
  const local = structuredClone(base);
  const remote = structuredClone(base);
  local.students[0].notes = "Registro atualizado no aparelho A.";
  local.students[0].updatedAt = "2026-12-24T10:00:00.000Z";
  remote.students[0].notes = "Registro atualizado no aparelho B.";
  remote.students[0].updatedAt = "2026-12-24T10:05:00.000Z";

  const existingConflicts = base.conflicts.filter((item) =>
    item.collection === "students" && item.recordId === local.students[0].id
  ).length;
  const firstMerge = mergeStates(local, remote);
  const conflictsAfterFirstMerge = firstMerge.conflicts.filter((item) =>
    item.collection === "students" && item.recordId === local.students[0].id
  );
  assert.equal(conflictsAfterFirstMerge.length, existingConflicts + 1);

  const secondMerge = mergeStates(firstMerge, remote);
  const conflictsAfterSecondMerge = secondMerge.conflicts.filter((item) =>
    item.collection === "students" && item.recordId === local.students[0].id
  );
  assert.equal(conflictsAfterSecondMerge.length, conflictsAfterFirstMerge.length);
  assert.equal(
    secondMerge.students.find((student) => student.id === local.students[0].id).notes,
    "Registro atualizado no aparelho B."
  );
});

await test("merge propaga exclusão lógica entre aparelhos sem ressuscitar tutorado", () => {
  const local = seedFictionalState();
  const remote = structuredClone(local);
  const studentId = local.students[0].id;
  remote.students[0].deletedAt = "2030-12-24T10:15:00.000Z";
  remote.students[0].updatedAt = "2030-12-24T10:15:00.000Z";

  const merged = mergeStates(local, remote);
  const deleted = merged.students.find((student) => student.id === studentId);
  assert.ok(deleted.deletedAt);
  assert.equal(activeItems(merged.students).some((student) => student.id === studentId), false);

  const repeated = mergeStates(merged, remote);
  assert.equal(activeItems(repeated.students).some((student) => student.id === studentId), false);
});

await test("merge preserva histórico de gerações dos dois aparelhos", () => {
  const base = seedFictionalState();
  const first = buildDocumentPackage(base, { scope: "todos", recipient: "gestao", format: "pdf", throughTerm: 2 }, "2026-12-23T12:00:00.000Z");
  const local = registerDocumentGeneration(base, first).state;
  const second = buildDocumentPackage(base, { scope: "individual", studentId: base.students[0].id, recipient: "tutor", format: "xlsx", throughTerm: 5 }, "2026-12-23T13:00:00.000Z");
  second.version = 2;
  const remote = registerDocumentGeneration(base, second).state;
  const merged = mergeStates(local, remote);
  assert.equal(merged.exportHistory.length, 2);
  assert.deepEqual(merged.exportHistory.map((generation) => generation.version), [1, 2]);
  assert.equal(cleanedCycleState(merged).exportHistory.length, 0);
});

await test("XLSX local é ZIP válido com abas, FE1, FE2 e nota numérica", () => {
  const state = seedFictionalState();
  const documentPackage = buildDocumentPackage(state, {
    scope: "todos",
    recipient: "gestao",
    format: "xlsx",
    throughTerm: 5,
    blocks: { guardian: true, fe1: true, acompanhamento: true, attendance: true, grades: true, events: true, collective: true }
  }, "2026-12-23T12:00:00.000Z");
  const bytes = buildDocumentXlsx(documentPackage);
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  const text = new TextDecoder().decode(bytes);
  for (const expected of ["[Content_Types].xml", "xl/workbook.xml", "Capa", "Resumo", "Tutorados", "Frequência", "Notas_5_conceito", "Registros", "FE2_Coletiva", "FE1 1", "5º conceito", "<v>7.8</v>"]) {
    assert.ok(text.includes(expected), `XLSX sem ${expected}`);
  }
  assert.ok(!text.includes("Rua das Palmeiras"));
  assert.ok(!text.includes("(11) 90000-0001"));
  assert.ok(!text.includes("Interpretação do tutor"));
});


await test("FIAP nasce com padrões EF e EM, escola configurável e marcações fictícias", () => {
  const state = seedFictionalState();
  assert.equal(state.schema, 5);
  assert.equal(state.documentConfig.schoolName, "Escola a definir");
  assert.ok(!JSON.stringify(state.documentConfig).includes("Milton de Tolosa"));
  assert.deepEqual(state.documentConfig.subjectsEF, FIAP_SUBJECTS_EF);
  assert.deepEqual(state.documentConfig.subjectsEM, FIAP_SUBJECTS_EM);
  assert.equal(FIAP_SUBJECTS_EF.length, 18);
  assert.equal(FIAP_SUBJECTS_EM.length, 21);
  assert.equal(FIAP_CAUSES.length, 16);
  assert.equal(FIAP_PROVIDENCES.length, 13);
  assert.equal(state.students[0].fiap.stage, "EF");
  assert.equal(state.students[2].fiap.stage, "EM");
  assert.deepEqual(state.students[0].fiap.causes["2"], [1, 2]);
  assert.deepEqual(state.students[0].fiap.providences.H, [1, 2]);
  assert.ok(state.students[0].fiap.finalConcept.includes("fictício"));
  assert.ok(state.students[0].fiap.observations.includes("fictícia"));
});

await test("migração antiga sem FIAP e sem configuração cria padrões sem nome antigo fixo", () => {
  const old = seedFictionalState();
  delete old.documentConfig;
  old.schema = 3;
  for (const student of old.students) delete student.fiap;
  const migrated = normalizeState(old);
  assert.equal(migrated.schema, 5);
  assert.equal(migrated.documentConfig.schoolName, "Escola a definir");
  assert.equal(migrated.students[0].fiap.stage, "EF");
  assert.equal(migrated.students[2].fiap.stage, "EM");
  assert.deepEqual(migrated.students[0].fiap.causes, {});
  assert.ok(!JSON.stringify(migrated.documentConfig).includes("Milton de Tolosa"));
});

await test("documento FIAP individual e todos filtra gestão e preserva marcações", () => {
  const state = seedFictionalState();
  state.documentConfig.schoolName = "Escola Nova Fictícia";
  state.documentConfig.tutorName = "Tutor Fictício";
  const individual = buildDocumentPackage(state, {
    model: "fiap",
    scope: "individual",
    studentId: "aluno-ficticio-1",
    recipient: "gestao",
    format: "pdf",
    throughTerm: 5
  }, "2026-12-23T16:00:00.000Z");
  assert.equal(individual.model, "fiap");
  assert.equal(individual.counts.students, 1);
  assert.equal(individual.counts.fiap, 1);
  assert.equal(individual.students[0].fiap.schoolName, "Escola Nova Fictícia");
  assert.equal(individual.students[0].fiap.subjects.length, 18);
  assert.equal(individual.students[0].fiap.causeItems.length, 16);
  assert.equal(individual.students[0].fiap.providenceItems.length, 13);
  assert.deepEqual(individual.students[0].fiap.causeItems[1].terms, [1, 2]);
  assert.ok(individual.fileName.includes("_fiap_"));
  const text = JSON.stringify(individual);
  assert.ok(!text.includes("(11) 90000-0001"));
  assert.ok(!text.includes("Rua das Palmeiras"));
  assert.ok(!text.includes("Interpretação do tutor"));
  assert.ok(!text.includes("Registro fictício para testar a ferramenta"));

  const all = buildDocumentPackage(state, {
    model: "fiap",
    scope: "todos",
    recipient: "gestao",
    format: "xlsx",
    throughTerm: 5
  }, "2026-12-23T16:05:00.000Z");
  assert.equal(all.counts.students, 4);
  assert.equal(all.counts.fiap, 4);
  assert.equal(all.students.find((student) => student.id === "aluno-ficticio-3").fiap.subjects.length, 21);
});

await test("alteração FIAP e configuração entram nas novidades da próxima geração", () => {
  let state = seedFictionalState();
  const options = { model: "fiap", scope: "individual", studentId: "aluno-ficticio-1", recipient: "gestao", format: "pdf", throughTerm: 5 };
  const first = buildDocumentPackage(state, options, "2026-12-23T16:10:00.000Z");
  state = registerDocumentGeneration(state, first).state;
  state.documentConfig.schoolName = "Escola Confirmada Fictícia";
  state.documentConfig.updatedAt = "2026-12-23T16:20:00.000Z";
  state.students[0].fiap.causes["13"] = [3];
  state.students[0].fiap.providences.F = [3];
  state.students[0].fiap.observations = "Observação fictícia atualizada.";
  state.students[0].updatedAt = "2026-12-23T16:20:00.000Z";
  const second = buildDocumentPackage(state, options, "2026-12-23T16:30:00.000Z");
  assert.equal(second.version, 2);
  assert.equal(second.previousVersion, 1);
  assert.ok(second.changes.changedItems >= 2);
  assert.ok(second.changes.items.some((item) => item.collection === "config"));
  assert.ok(second.changes.items.some((item) => item.collection === "students"));
  assert.equal(second.students[0].fiap.schoolName, "Escola Confirmada Fictícia");
});

await test("XLSX FIAP tem aba por tutorado, marcações e nota numérica sem vazamento", () => {
  const state = seedFictionalState();
  const documentPackage = buildDocumentPackage(state, {
    model: "fiap",
    scope: "todos",
    recipient: "gestao",
    format: "xlsx",
    throughTerm: 5
  }, "2026-12-23T16:40:00.000Z");
  const bytes = buildDocumentXlsx(documentPackage);
  const text = new TextDecoder().decode(bytes);
  for (const expected of [
    "FIAP 1", "FIAP 2", "FIAP 3", "FIAP 4",
    "Ficha de Avaliação Individual do Aluno",
    "Escola a definir",
    "Ensino Fundamental",
    "Ensino Médio",
    "Causas prováveis",
    "Providências",
    "Conceito final",
    "Assinatura do tutor",
    "Assinatura do responsável",
    "<v>7.8</v>",
    ">X<"
  ]) {
    assert.ok(text.includes(expected), `XLSX FIAP sem ${expected}`);
  }
  assert.ok(!text.includes("Milton de Tolosa"));
  assert.ok(!text.includes("Rua das Palmeiras"));
  assert.ok(!text.includes("(11) 90000-0001"));
  assert.ok(!text.includes("Interpretação do tutor"));
});

await test("merge e limpeza de ciclo preservam configuração FIAP sem importar histórico", () => {
  const local = seedFictionalState();
  const remote = structuredClone(local);
  remote.documentConfig.schoolName = "Escola Remota Fictícia";
  const remoteUpdatedAt = new Date(Date.now() + 60_000).toISOString();
  remote.documentConfig.updatedAt = remoteUpdatedAt;
  remote.students[0].fiap.causes["13"] = [4];
  remote.students[0].updatedAt = remoteUpdatedAt;
  const merged = mergeStates(local, remote);
  assert.equal(merged.documentConfig.schoolName, "Escola Remota Fictícia");
  assert.deepEqual(merged.students.find((student) => student.id === "aluno-ficticio-1").fiap.causes["13"], [4]);
  const clean = cleanedCycleState(merged);
  assert.equal(clean.documentConfig.schoolName, "Escola Remota Fictícia");
  assert.equal(clean.students.length, 0);
  assert.equal(clean.exportHistory.length, 0);
});


await test("HTML da FIAP tem página por tutorado, duas metades e CSS A4 paisagem", async () => {
  const app = await readFile(new URL("./app.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("./styles.css", import.meta.url), "utf8");
  const index = await readFile(new URL("./index.html", import.meta.url), "utf8");
  for (const expected of [
    'id="docModel"',
    'value="fiap"',
    'id="fiapSchoolName"',
    'id="fiapSubjectsEF"',
    'id="fiapSubjectsEM"',
    'id="fiapCausesEditor"',
    'id="fiapProvidencesEditor"'
  ]) assert.ok(index.includes(expected), `index sem ${expected}`);
  for (const expected of [
    "function fiapPageHtml",
    "function fiapPdfHtml",
    "documentPackage.students.map((student) => fiapPageHtml",
    "fiap-halves",
    "causeItems.map",
    "providenceItems.map",
    "Assinatura do responsável",
    "5º conceito"
  ]) assert.ok(app.includes(expected), `app sem ${expected}`);
  assert.ok(styles.includes("@page fiap-landscape"));
  assert.ok(styles.includes("size: A4 landscape"));
  assert.ok(styles.includes("page: fiap-landscape"));
  assert.ok(styles.includes("break-after: page"));
});


function remoteVaultFile(envelope, vaultId, id = "arquivo-recuperacao") {
  return {
    id,
    name: "tutoria-pei-cofre.json",
    version: "1",
    modifiedTime: "2026-12-24T16:00:00.000Z",
    size: String(JSON.stringify(envelope).length),
    appProperties: { app: "tutoria-pei", vaultId, appVersion: "0.2.8" },
    envelope: structuredClone(envelope)
  };
}

function recoveryEvent(id, title) {
  return {
    id,
    studentId: "aluno-ficticio-1",
    type: "conversa",
    date: "2026-12-24",
    title,
    fact: "Registro fictício de recuperação",
    report: "",
    tutorReading: "",
    nextStep: "",
    details: "",
    visibility: "restrito",
    status: "concluido",
    dueDate: "",
    createdAt: "2026-12-24T16:00:00.000Z",
    updatedAt: "2026-12-24T16:00:00.000Z",
    deletedAt: null
  };
}

await test("recuperação do Drive mescla senha divergente e preserva cofre e chave", async () => {
  const originalPassword = "senha-original-123";
  const divergentPassword = "senha-divergente-456";
  const newPassword = "senha-nova-conhecida-789";
  const original = await createVault(originalPassword, seedFictionalState());

  const remoteState = structuredClone(original.state);
  remoteState.events.push(recoveryEvent("evento-remoto-recuperacao", "Alteração remota fictícia"));
  remoteState.revision += 1;
  const remoteEnvelope = await encryptStateWithSession(structuredClone(original.session), remoteState);

  const localState = structuredClone(original.state);
  localState.events.push(recoveryEvent("evento-local-recuperacao", "Alteração local fictícia"));
  localState.revision += 1;
  const divergentEnvelope = await encryptStateWithSession(
    structuredClone(original.session),
    localState,
    { newPassword: divergentPassword }
  );
  const localUnlocked = await unlockVaultEnvelope(divergentPassword, divergentEnvelope);
  const beforeLocal = structuredClone(localState);
  const drive = fakeDrive([remoteVaultFile(remoteEnvelope, original.state.vaultId)]);

  const result = await synchronizeVault({
    mode: "sync",
    localState,
    localSession: localUnlocked.session,
    password: divergentPassword,
    recoveryKey: original.recoveryKey,
    newPassword,
    pairedVaultId: original.state.vaultId,
    drive
  });

  assert.equal(result.action, "recovered-synchronized");
  assert.equal(result.recovered, true);
  assert.equal(drive.uploads, 1);
  assert.deepEqual(localState, beforeLocal);
  assert.equal(result.state.vaultId, original.state.vaultId);
  assert.ok(result.state.events.some((event) => event.id === "evento-local-recuperacao"));
  assert.ok(result.state.events.some((event) => event.id === "evento-remoto-recuperacao"));
  assert.deepEqual(result.session.rawDataKey, original.session.rawDataKey);
  assert.equal(result.envelope.recoveryKdf.salt, remoteEnvelope.recoveryKdf.salt);
  assert.deepEqual(result.envelope.wraps.recovery, remoteEnvelope.wraps.recovery);
  assert.notEqual(result.envelope.kdf.salt, remoteEnvelope.kdf.salt);
  assert.notEqual(result.envelope.wraps.password.ciphertext, remoteEnvelope.wraps.password.ciphertext);

  const openedWithNew = await unlockVaultEnvelope(newPassword, drive.files[0].envelope);
  assert.equal(openedWithNew.state.vaultId, original.state.vaultId);
  await assert.rejects(() => unlockVaultEnvelope(originalPassword, drive.files[0].envelope), /Senha incorreta/);
  await assert.rejects(() => unlockVaultEnvelope(divergentPassword, drive.files[0].envelope), /Senha incorreta/);
  const recoveredAgain = await recoverVaultEnvelope(original.recoveryKey, drive.files[0].envelope);
  assert.equal(recoveredAgain.state.vaultId, original.state.vaultId);
  assert.deepEqual(recoveredAgain.session.rawDataKey, original.session.rawDataKey);
});

await test("entrada pelo Drive com chave de recuperação não cria seed nem chave nova", async () => {
  const original = await createVault("senha-original-entry", seedFictionalState());
  const drive = fakeDrive([remoteVaultFile(original.envelope, original.state.vaultId, "arquivo-entry-recuperacao")]);
  const result = await synchronizeVault({
    mode: "entry",
    recoveryKey: original.recoveryKey,
    newPassword: "senha-entry-nova-123",
    drive
  });
  assert.equal(result.action, "recovered-entered");
  assert.equal(result.state.vaultId, original.state.vaultId);
  assert.equal(result.state.students.length, original.state.students.length);
  assert.equal(result.state.events.length, original.state.events.length);
  assert.deepEqual(result.session.rawDataKey, original.session.rawDataKey);
  assert.deepEqual(result.envelope.wraps.recovery, original.envelope.wraps.recovery);
  const recovered = await recoverVaultEnvelope(original.recoveryKey, drive.files[0].envelope);
  assert.equal(recovered.state.vaultId, original.state.vaultId);
});

await test("chave errada, identidade diferente e falha de upload não enviam nem alteram local", async () => {
  const original = await createVault("senha-original-falhas", seedFictionalState());
  const other = await createVault("senha-outro-cofre", seedFictionalState());
  const localState = structuredClone(original.state);
  localState.events.push(recoveryEvent("evento-local-falha", "Pendente fictício"));
  localState.revision += 1;
  const beforeLocal = structuredClone(localState);
  const beforeSessionPassword = original.session.password;

  const wrongKeyDrive = fakeDrive([remoteVaultFile(original.envelope, original.state.vaultId, "arquivo-chave-errada")]);
  await assert.rejects(
    () => synchronizeVault({
      mode: "sync",
      localState,
      localSession: original.session,
      password: "senha-divergente-falha",
      recoveryKey: other.recoveryKey,
      newPassword: "senha-nova-falha-123",
      pairedVaultId: original.state.vaultId,
      drive: wrongKeyDrive
    }),
    /chave de recuperação não abriu/
  );
  assert.equal(wrongKeyDrive.uploads, 0);
  assert.deepEqual(localState, beforeLocal);
  assert.equal(original.session.password, beforeSessionPassword);

  const identityDrive = fakeDrive([remoteVaultFile(original.envelope, original.state.vaultId, "arquivo-identidade-recuperacao")]);
  await assert.rejects(
    () => synchronizeVault({
      mode: "sync",
      localState: other.state,
      localSession: other.session,
      password: "senha-outro-cofre",
      recoveryKey: original.recoveryKey,
      newPassword: "senha-nova-identidade",
      drive: identityDrive
    }),
    /cofres diferentes/
  );
  assert.equal(identityDrive.uploads, 0);

  const failDrive = fakeDrive(
    [remoteVaultFile(original.envelope, original.state.vaultId, "arquivo-upload-recuperacao")],
    { failUpload: true }
  );
  await assert.rejects(
    () => synchronizeVault({
      mode: "sync",
      localState,
      localSession: original.session,
      password: "senha-divergente-falha",
      recoveryKey: original.recoveryKey,
      newPassword: "senha-nova-falha-456",
      pairedVaultId: original.state.vaultId,
      drive: failDrive
    }),
    /Falha simulada/
  );
  assert.equal(failDrive.uploads, 1);
  assert.deepEqual(localState, beforeLocal);
  assert.equal(original.session.password, beforeSessionPassword);
  assert.deepEqual(failDrive.files[0].envelope, original.envelope);
});

await test("UI de recuperação do Drive existe e bloqueio limpa campos sensíveis", async () => {
  const app = await readFile(new URL("./app.js", import.meta.url), "utf8");
  const index = await readFile(new URL("./index.html", import.meta.url), "utf8");
  const styles = await readFile(new URL("./styles.css", import.meta.url), "utf8");
  for (const expected of [
    'id="driveRecoveryPanel"',
    'id="driveRecoveryKey"',
    'id="driveNewPassword"',
    'id="driveNewPasswordConfirm"',
    'id="recoverDriveButton"',
    "Recuperar cofre do Drive e sincronizar",
    'id="lockDriveRecoveryPanel"',
    'id="lockDriveRecoveryKey"',
    'id="lockDriveNewPassword"',
    'id="lockDriveNewPasswordConfirm"',
    'id="enterDriveRecoveryButton"',
    "Não lembro a senha do Drive, usar chave de recuperação",
    "Não envie a chave no chat",
    "mesma chave continua válida"
  ]) assert.ok(index.includes(expected), `index sem ${expected}`);
  for (const expected of [
    "function clearDriveRecoveryFields",
    "function showDriveRecoveryPanel",
    "function showLockDriveRecoveryPanel",
    "async function recoverDriveAndSync",
    "async function enterDriveVaultWithRecovery",
    'error.code === "remote-password-mismatch"',
    "clearDriveRecoveryFields();",
    "hideDriveRecoveryPanels();"
  ]) assert.ok(app.includes(expected), `app sem ${expected}`);
  assert.ok(styles.includes(".drive-recovery-panel"));
  assert.ok(styles.includes(".drive-recovery-panel[hidden]"));
});

await test("recuperação mostra senhas, confere ao vivo e validação local não apaga a chave", async () => {
  const app = await readFile(new URL("./app.js", import.meta.url), "utf8");
  const index = await readFile(new URL("./index.html", import.meta.url), "utf8");
  for (const expected of [
    'id="driveShowPasswords"',
    'id="lockDriveShowPasswords"',
    'aria-pressed="false">Mostrar senhas',
    'id="drivePasswordMatch"',
    'id="lockDrivePasswordMatch"',
    "Aguardando confirmação da nova senha."
  ]) assert.ok(index.includes(expected), `index sem ${expected}`);
  assert.equal((index.match(/autocomplete="off" autocapitalize="none" spellcheck="false"/g) || []).length, 7);
  for (const expected of [
    "function setDriveRecoveryPasswordVisibility",
    "function updateDriveRecoveryPasswordMatch",
    "As senhas conferem.",
    "As senhas ainda não conferem. Use Mostrar senhas",
    "error.validationField",
    "Use Mostrar senhas para conferir os dois campos e corrija só a confirmação. A chave foi mantida",
    'clearDriveRecoveryFields({ clearMessages: false })',
    'setDriveRecoveryPasswordVisibility("drive", false)',
    'setDriveRecoveryPasswordVisibility("lockDrive", false)'
  ]) assert.ok(app.includes(expected), `app sem ${expected}`);
  const validationCatch = app.slice(app.indexOf('recoveryInput = readDriveRecoveryInput("drive")'), app.indexOf('setDriveMessage("Abrindo login do Google para recuperar'));
  assert.ok(!validationCatch.includes("clearDriveRecoveryFields"), "validação local não deve limpar a chave");
  const lockValidationCatch = app.slice(app.indexOf('recoveryInput = readDriveRecoveryInput("lockDrive")'), app.indexOf("if (hasLocalVault())", app.indexOf('recoveryInput = readDriveRecoveryInput("lockDrive")')));
  assert.ok(!lockValidationCatch.includes("clearDriveRecoveryFields"), "validação local da tela inicial não deve limpar a chave");
});


await test("unificação mantém cofre local, senha e chave do laptop sem mesclar remoto", async () => {
  const laptopPassword = "senha-laptop-unifica";
  const phonePassword = "senha-celular-unifica";
  const laptop = await createVault(laptopPassword, seedFictionalState());
  const phone = await createVault(phonePassword, seedFictionalState());
  const localState = structuredClone(laptop.state);
  localState.events.push(recoveryEvent("evento-local-unificacao", "Alteração local fictícia"));
  localState.revision += 1;
  const beforeLocal = structuredClone(localState);
  const beforeSession = structuredClone(laptop.session);
  const remoteState = structuredClone(phone.state);
  remoteState.events.push(recoveryEvent("evento-remoto-unificacao", "Somente no celular fictício"));
  remoteState.revision += 1;
  const remoteEnvelope = await encryptStateWithSession(structuredClone(phone.session), remoteState);
  const drive = fakeDrive([remoteVaultFile(remoteEnvelope, phone.state.vaultId, "arquivo-unificacao")]);

  const result = await synchronizeVault({
    mode: "unify-local",
    localState,
    localSession: laptop.session,
    password: laptopPassword,
    recoveryKey: phone.recoveryKey,
    pairedVaultId: phone.state.vaultId,
    drive
  });

  assert.equal(result.action, "unified-local");
  assert.equal(result.unified, true);
  assert.equal(drive.uploads, 1);
  assert.equal(drive.files.length, 1);
  assert.equal(drive.files[0].id, "arquivo-unificacao");
  assert.equal(drive.files[0].appProperties.vaultId, laptop.state.vaultId);
  assert.equal(result.state.vaultId, laptop.state.vaultId);
  assert.equal(result.state.revision, beforeLocal.revision + 1);
  assert.equal(result.state.lastSyncRevision, result.state.revision);
  assert.ok(result.state.lastSyncAt);
  assert.equal(result.state.lastBackupAt, result.state.lastSyncAt);
  assert.ok(result.state.events.some((event) => event.id === "evento-local-unificacao"));
  assert.ok(!result.state.events.some((event) => event.id === "evento-remoto-unificacao"));
  assert.deepEqual(localState, beforeLocal);
  assert.deepEqual(laptop.session, beforeSession);
  assert.deepEqual(result.session.rawDataKey, laptop.session.rawDataKey);
  assert.deepEqual(result.envelope.wraps.password, laptop.envelope.wraps.password);
  assert.deepEqual(result.envelope.wraps.recovery, laptop.envelope.wraps.recovery);
  const opened = await unlockVaultEnvelope(laptopPassword, drive.files[0].envelope);
  assert.equal(opened.state.vaultId, laptop.state.vaultId);
  const recovered = await recoverVaultEnvelope(laptop.recoveryKey, drive.files[0].envelope);
  assert.equal(recovered.state.vaultId, laptop.state.vaultId);
  await assert.rejects(() => unlockVaultEnvelope(phonePassword, drive.files[0].envelope), /Senha incorreta/);
  await assert.rejects(() => recoverVaultEnvelope(phone.recoveryKey, drive.files[0].envelope), /incorreta|danificado/);
});

await test("unificação com chave errada, múltiplos arquivos ou cópia antiga não envia", async () => {
  const laptop = await createVault("senha-laptop-bloqueios", seedFictionalState());
  const phone = await createVault("senha-celular-bloqueios", seedFictionalState());
  const third = await createVault("senha-terceiro-bloqueios", seedFictionalState());
  const beforeLocal = structuredClone(laptop.state);

  const wrongKeyDrive = fakeDrive([remoteVaultFile(phone.envelope, phone.state.vaultId, "arquivo-unifica-chave-errada")]);
  await assert.rejects(
    () => synchronizeVault({
      mode: "unify-local",
      localState: laptop.state,
      localSession: laptop.session,
      password: "senha-laptop-bloqueios",
      recoveryKey: third.recoveryKey,
      drive: wrongKeyDrive
    }),
    /chave do outro aparelho não abriu/
  );
  assert.equal(wrongKeyDrive.uploads, 0);
  assert.deepEqual(wrongKeyDrive.files[0].envelope, phone.envelope);

  const multipleDrive = fakeDrive([
    remoteVaultFile(phone.envelope, phone.state.vaultId, "arquivo-unifica-1"),
    remoteVaultFile(phone.envelope, phone.state.vaultId, "arquivo-unifica-2")
  ]);
  await assert.rejects(
    () => synchronizeVault({
      mode: "unify-local",
      localState: laptop.state,
      localSession: laptop.session,
      password: "senha-laptop-bloqueios",
      recoveryKey: phone.recoveryKey,
      drive: multipleDrive
    }),
    /mais de um arquivo/
  );
  assert.equal(multipleDrive.uploads, 0);

  const legacyEnvelope = await encryptStateWithSession(
    { kind: "legacy", password: "senha-celular-bloqueios", salt: phone.envelope.kdf.salt, hasRecovery: false, vaultId: phone.state.vaultId },
    phone.state
  );
  const legacyDrive = fakeDrive([remoteVaultFile(legacyEnvelope, phone.state.vaultId, "arquivo-unifica-legado")]);
  await assert.rejects(
    () => synchronizeVault({
      mode: "unify-local",
      localState: laptop.state,
      localSession: laptop.session,
      password: "senha-laptop-bloqueios",
      recoveryKey: phone.recoveryKey,
      drive: legacyDrive
    }),
    /não tem chave de recuperação para provar posse/
  );
  assert.equal(legacyDrive.uploads, 0);
  assert.deepEqual(laptop.state, beforeLocal);
});

await test("unificação relê mudança concorrente segura e para se a nova cópia não abrir", async () => {
  const laptop = await createVault("senha-laptop-concorrencia", seedFictionalState());
  const phone = await createVault("senha-celular-concorrencia", seedFictionalState());
  let mutated = false;
  const safeDrive = fakeDrive(
    [remoteVaultFile(phone.envelope, phone.state.vaultId, "arquivo-unifica-concorrente")],
    {
      onList: async (fake) => {
        if (fake.lists !== 2 || mutated) return;
        mutated = true;
        const changedState = structuredClone(phone.state);
        changedState.events.push(recoveryEvent("evento-concorrente-unificacao", "Mudança remota fictícia"));
        changedState.revision += 1;
        fake.files[0].envelope = await encryptStateWithSession(structuredClone(phone.session), changedState);
        fake.files[0].version = "2";
        fake.files[0].modifiedTime = "2026-12-24T17:30:00.000Z";
      }
    }
  );
  const result = await synchronizeVault({
    mode: "unify-local",
    localState: laptop.state,
    localSession: laptop.session,
    password: "senha-laptop-concorrencia",
    recoveryKey: phone.recoveryKey,
    drive: safeDrive
  });
  assert.equal(result.attempts, 2);
  assert.equal(safeDrive.uploads, 1);
  assert.ok(!result.state.events.some((event) => event.id === "evento-concorrente-unificacao"));
  assert.equal(safeDrive.files[0].appProperties.vaultId, laptop.state.vaultId);

  const third = await createVault("senha-terceiro-concorrencia", seedFictionalState());
  let replaced = false;
  const unsafeDrive = fakeDrive(
    [remoteVaultFile(phone.envelope, phone.state.vaultId, "arquivo-unifica-inseguro")],
    {
      onList: async (fake) => {
        if (fake.lists !== 2 || replaced) return;
        replaced = true;
        fake.files[0].envelope = structuredClone(third.envelope);
        fake.files[0].version = "2";
        fake.files[0].modifiedTime = "2026-12-24T17:31:00.000Z";
        fake.files[0].appProperties = { app: "tutoria-pei", vaultId: third.state.vaultId, appVersion: "0.2.8" };
      }
    }
  );
  const beforeLocal = structuredClone(laptop.state);
  await assert.rejects(
    () => synchronizeVault({
      mode: "unify-local",
      localState: laptop.state,
      localSession: laptop.session,
      password: "senha-laptop-concorrencia",
      recoveryKey: phone.recoveryKey,
      drive: unsafeDrive
    }),
    /chave do outro aparelho não abriu/
  );
  assert.equal(unsafeDrive.uploads, 0);
  assert.deepEqual(unsafeDrive.files[0].envelope, third.envelope);
  assert.deepEqual(laptop.state, beforeLocal);
});

await test("falha de upload na unificação preserva estado e sessão locais", async () => {
  const laptop = await createVault("senha-laptop-upload", seedFictionalState());
  const phone = await createVault("senha-celular-upload", seedFictionalState());
  const beforeLocal = structuredClone(laptop.state);
  const beforeSession = structuredClone(laptop.session);
  const drive = fakeDrive(
    [remoteVaultFile(phone.envelope, phone.state.vaultId, "arquivo-unifica-upload")],
    { failUpload: true }
  );
  await assert.rejects(
    () => synchronizeVault({
      mode: "unify-local",
      localState: laptop.state,
      localSession: laptop.session,
      password: "senha-laptop-upload",
      recoveryKey: phone.recoveryKey,
      drive
    }),
    /Falha simulada/
  );
  assert.equal(drive.uploads, 1);
  assert.deepEqual(drive.files[0].envelope, phone.envelope);
  assert.deepEqual(laptop.state, beforeLocal);
  assert.deepEqual(laptop.session, beforeSession);
});

await test("UI de unificação confirma substituição, mantém chave em erro local e limpa no bloqueio", async () => {
  const app = await readFile(new URL("./app.js", import.meta.url), "utf8");
  const index = await readFile(new URL("./index.html", import.meta.url), "utf8");
  const styles = await readFile(new URL("./styles.css", import.meta.url), "utf8");
  for (const expected of [
    'id="driveUnifyPanel"',
    "Unificar cofres",
    "mantém o cofre deste aparelho como oficial e substitui a cópia do Drive",
    "Registros que só existem na cópia remota não serão mesclados",
    'id="driveUnifyRecoveryKey"',
    "Chave de recuperação do outro aparelho",
    'id="driveUnifyConfirmCheck"',
    "Confirmo substituir a cópia do Drive pelo cofre deste aparelho",
    'id="unifyDriveButton"',
    "Unificar mantendo este aparelho"
  ]) assert.ok(index.includes(expected), `index sem ${expected}`);
  for (const expected of [
    "function clearDriveUnifyFields",
    "function showDriveUnifyPanel",
    "function isDriveIdentityError",
    "async function unifyDriveVaults",
    'mode: "unify-local"',
    "substituirá a cópia do Drive pelo cofre deste aparelho",
    "entre pelo cofre existente do Drive, sem criar chave nova",
    "clearDriveUnifyFields();",
    "hideDriveUnifyPanel();"
  ]) assert.ok(app.includes(expected), `app sem ${expected}`);
  assert.ok(styles.includes(".drive-unify-panel[hidden]"));
  const validation = app.slice(
    app.indexOf("async function unifyDriveVaults"),
    app.indexOf("const confirmed = window.confirm", app.indexOf("async function unifyDriveVaults"))
  );
  assert.ok(!validation.includes("clearDriveUnifyFields"), "erro local da unificação não deve apagar a chave");
  const clearSensitive = app.slice(app.indexOf("function clearSensitiveDom"), app.indexOf("function lockVault"));
  assert.ok(clearSensitive.includes("clearDriveUnifyFields();"));
  assert.ok(clearSensitive.includes("hideDriveUnifyPanel();"));
});

await test("senha única: recuperação no celular, local desatualizado e entrada pelo Drive sem redefinir", async () => {
  const composed = "senha-ação-123";
  const decomposed = composed.normalize("NFD");
  assert.notEqual(composed, decomposed);
  assert.equal(normalizeVaultPassword(decomposed), composed);

  const laptop = await createVault(composed, seedFictionalState());
  const drive = fakeDrive([remoteVaultFile(laptop.envelope, laptop.state.vaultId, "arquivo-senha-unica")]);

  // Celular recupera digitando visualmente a mesma senha, mas o teclado entrega
  // acentos decompostos. A nova definição deve canonizar para NFC.
  const phoneRecovery = await synchronizeVault({
    mode: "entry",
    recoveryKey: laptop.recoveryKey,
    newPassword: decomposed,
    drive
  });
  assert.equal(phoneRecovery.action, "recovered-entered");
  assert.equal(phoneRecovery.session.password, composed);
  assert.equal(drive.uploads, 1);
  const remoteWrapAfterRecovery = structuredClone(drive.files[0].envelope.wraps.password);
  const remoteSaltAfterRecovery = drive.files[0].envelope.kdf.salt;

  // Envelope local antigo do laptop, anterior à recuperação, é diagnosticável
  // sem segredo e continua íntegro; ele não é o envelope vigente do Drive.
  const diagnostic = vaultEnvelopeDiagnostic(laptop.envelope);
  assert.equal(diagnostic.valid, true);
  assert.equal(diagnostic.code, vaultCode(laptop.state.vaultId));
  assert.equal(diagnostic.version, 2);
  assert.equal(diagnostic.hasRecovery, true);

  // Entrada pelo Drive com a mesma senha adota o envelope íntegro, sem nova
  // redefinição: wrap e salt remotos não mudam e não há upload desnecessário.
  const uploadsBeforeEntry = drive.uploads;
  const laptopEntry = await synchronizeVault({
    mode: "entry",
    password: composed,
    pairedVaultId: laptop.state.vaultId,
    drive
  });
  assert.equal(laptopEntry.action, "entered");
  assert.equal(drive.uploads, uploadsBeforeEntry);
  assert.deepEqual(drive.files[0].envelope.wraps.password, remoteWrapAfterRecovery);
  assert.equal(drive.files[0].envelope.kdf.salt, remoteSaltAfterRecovery);
  assert.deepEqual(laptopEntry.envelope.wraps.password, remoteWrapAfterRecovery);

  // Simula gravar laptopEntry.envelope no localStorage, bloquear e reabrir local.
  const reopenedLocal = await unlockVaultEnvelope(composed, laptopEntry.envelope);
  assert.equal(reopenedLocal.state.vaultId, laptop.state.vaultId);
  const reopenedWithDecomposed = await unlockVaultEnvelope(decomposed, laptopEntry.envelope);
  assert.equal(reopenedWithDecomposed.session.password, composed);

  // Sincronização seguinte laptop -> Drive -> celular mantém a mesma senha/wrap.
  const laptopState = structuredClone(laptopEntry.state);
  laptopState.events.push(recoveryEvent("evento-laptop-senha-unica", "Volta fictícia do laptop"));
  laptopState.revision += 1;
  const laptopSync = await synchronizeVault({
    mode: "sync",
    localState: laptopState,
    localSession: reopenedLocal.session,
    password: composed,
    pairedVaultId: laptop.state.vaultId,
    drive
  });
  assert.equal(laptopSync.action, "synchronized");
  assert.deepEqual(drive.files[0].envelope.wraps.password, remoteWrapAfterRecovery);

  const phoneSync = await synchronizeVault({
    mode: "sync",
    localState: phoneRecovery.state,
    localSession: phoneRecovery.session,
    password: decomposed,
    pairedVaultId: laptop.state.vaultId,
    drive
  });
  assert.equal(phoneSync.action, "synchronized");
  assert.ok(phoneSync.state.events.some((event) => event.id === "evento-laptop-senha-unica"));
  assert.deepEqual(drive.files[0].envelope.wraps.password, remoteWrapAfterRecovery);
  const finalLocal = await unlockVaultEnvelope(composed, phoneSync.envelope);
  assert.equal(finalLocal.state.vaultId, laptop.state.vaultId);
});

await test("UI v0.2.8 orienta senha única, mostrar senha e entrada pelo Drive sem redefinir", async () => {
  const app = await readFile(new URL("./app.js", import.meta.url), "utf8");
  const index = await readFile(new URL("./index.html", import.meta.url), "utf8");
  const styles = await readFile(new URL("./styles.css", import.meta.url), "utf8");
  const core = await readFile(new URL("./core.js", import.meta.url), "utf8");
  for (const expected of [
    'id="showVaultPasswordButton"',
    'aria-pressed="false" aria-controls="vaultPassword">Mostrar senha',
    "Senha única do cofre",
    "use a mesma senha no laptop e no celular",
    "Entrar pelo Drive não troca a senha",
    "a nova senha vira a senha única de todos os aparelhos",
    "No outro aparelho, entre pelo Drive com a nova senha, sem usar recuperação outra vez",
    "aparelho desatualizado",
    "sem trocar a senha e sem gerar outra chave"
  ]) assert.ok(index.includes(expected), `index sem ${expected}`);
  assert.equal((index.match(/password-reset-warning/g) || []).length, 3);
  for (const expected of [
    "function setMainPasswordVisibility",
    "function localVaultDiagnosticText",
    "function guideDriveEntryAfterLocalPasswordFailure",
    "esta cópia local pode estar desatualizada",
    "use Entrar com cofre existente do Drive com a mesma senha, sem criar cofre e sem redefinir a senha outra vez",
    "Diagnóstico sem segredo",
    'document.querySelector(".drive-entry-box")?.classList.add("is-guided")',
    '$("#enterDriveVaultButton")?.focus()',
    "A senha única foi mantida, sem redefinição",
    "A nova senha agora é a senha única de todos os aparelhos",
    "setMainPasswordVisibility(false)"
  ]) assert.ok(app.includes(expected), `app sem ${expected}`);
  for (const expected of [
    "export function normalizeVaultPassword",
    'normalize("NFC")',
    'normalize("NFD")',
    "export function vaultEnvelopeDiagnostic",
    "Existe uma senha única do cofre",
    "sem redefinir"
  ]) assert.ok(core.includes(expected), `core sem ${expected}`);
  assert.ok(styles.includes(".password-reset-warning"));
  assert.ok(styles.includes(".drive-entry-box.is-guided"));
  const failureGuide = app.slice(
    app.indexOf("function guideDriveEntryAfterLocalPasswordFailure"),
    app.indexOf("function setDriveRecoveryPasswordVisibility")
  );
  assert.ok(!failureGuide.includes("lockDriveClientId"), "guia não deve apagar nem trocar Client ID");
});


await test("v0.2.9 limpar ciclo e mesclar cópia antiga não ressuscita base nem histórico", () => {
  const old = seedFictionalState();
  old.exportHistory = [{ id: "geracao-antiga", version: 1, generatedAt: "2026-12-20T12:00:00.000Z" }];
  const clean = cleanedCycleState(old);
  assert.ok(clean.cycleEpoch.seq > (old.cycleEpoch?.seq || 0));
  const merged = mergeStates(clean, old);
  assert.equal(merged.students.length, 0);
  assert.equal(merged.events.length, 0);
  assert.equal(merged.attendance.length, 0);
  assert.equal(merged.grades.length, 0);
  assert.equal(merged.conflicts.length, 0);
  assert.equal(merged.exportHistory.length, 0);
  assert.throws(() => assertImportCompatible(clean, old), /ciclo anterior/);
});

await test("v0.2.9 resolver conflito e mesclar cópia antiga não reabre", () => {
  const local = seedFictionalState();
  const remote = structuredClone(local);
  const eventId = local.events[0].id;
  local.events[0].fact = "Fato resolvido";
  local.events[0].updatedAt = "2027-02-11T12:00:00.000Z";
  remote.events[0].fact = "Fato antigo";
  remote.events[0].updatedAt = "2027-02-10T12:00:00.000Z";
  const merged = mergeStates(local, remote);
  const conflict = merged.conflicts.find((item) => item.recordId === eventId && item.preservedVersion?.fact === "Fato antigo");
  const resolved = resolveConflict(merged, conflict.id, "keep-active");
  const again = mergeStates(resolved, remote);
  assert.ok(!again.conflicts.some((item) => item.recordId === eventId && item.preservedVersion?.fact === "Fato antigo"));
  assert.equal(again.events.find((item) => item.id === eventId).fact, "Fato resolvido");
});

await test("v0.2.9 exclusão lógica vence relógio adiantado sem apagar versão para revisão", () => {
  const local = seedFictionalState();
  const remote = structuredClone(local);
  local.students[0].notes = "Edição de relógio adiantado";
  local.students[0].updatedAt = "2035-01-01T00:00:00.000Z";
  remote.students[0].deletedAt = "2027-01-01T00:00:00.000Z";
  remote.students[0].updatedAt = "2027-01-01T00:00:00.000Z";
  const merged = mergeStates(local, remote);
  assert.ok(merged.students[0].deletedAt);
  assert.ok(merged.conflicts.some((item) => item.recordId === local.students[0].id));
});

await test("v0.2.9 rotação troca chave de dados e recuperação e invalida credenciais antigas remontadas", async () => {
  const created = await createVault("senha-antiga-longa-123", seedFictionalState());
  const rotated = await rotateVaultCredentials(created.state, "senha-nova-longa-456");
  assert.equal(rotated.state.vaultId, created.state.vaultId);
  assert.notEqual(rotated.recoveryKey, created.recoveryKey);
  assert.notDeepEqual(rotated.session.rawDataKey, created.session.rawDataKey);
  await unlockVaultEnvelope("senha-nova-longa-456", rotated.envelope);
  await recoverVaultEnvelope(rotated.recoveryKey, rotated.envelope);
  await assert.rejects(() => unlockVaultEnvelope("senha-antiga-longa-123", rotated.envelope), /Senha incorreta/);
  await assert.rejects(() => recoverVaultEnvelope(created.recoveryKey, rotated.envelope), /incorreta|danificado/);
  const remounted = structuredClone(rotated.envelope);
  remounted.kdf = structuredClone(created.envelope.kdf);
  remounted.wraps.password = structuredClone(created.envelope.wraps.password);
  await assert.rejects(() => unlockVaultEnvelope("senha-antiga-longa-123", remounted), /Senha incorreta|danificado/);
});

await test("v0.2.9 rotação substitui Drive sem abrir cópia antiga com credencial nova", async () => {
  const created = await createVault("senha-antiga-longa-123", seedFictionalState());
  const drive = fakeDrive([remoteVaultFile(created.envelope, created.state.vaultId, "arquivo-rotacao")]);
  const rotated = await rotateVaultCredentials(created.state, "senha-nova-longa-456");
  const result = await synchronizeVault({
    mode: "rotate-replace",
    localState: rotated.state,
    localSession: rotated.session,
    password: "senha-nova-longa-456",
    pairedVaultId: created.state.vaultId,
    drive
  });
  assert.equal(result.action, "rotated-replaced");
  assert.equal(drive.uploads, 1);
  await unlockVaultEnvelope("senha-nova-longa-456", drive.files[0].envelope);
  await assert.rejects(() => unlockVaultEnvelope("senha-antiga-longa-123", drive.files[0].envelope), /Senha incorreta/);
});

await test("v0.2.9 envelope valida parâmetros, tamanho e metadados autenticados", async () => {
  assert.equal(PBKDF2_ITERATIONS, 600000);
  const created = await createVault("senha-longa-de-teste-123", seedFictionalState());
  assert.equal(created.envelope.kdf.iterations, 600000);
  assert.equal(validateVaultEnvelope(created.envelope).valid, true);
  for (const mutate of [
    (e) => { e.version = 99; },
    (e) => { e.kdf.iterations = 999999999; },
    (e) => { e.kdf.iterations = 1000; },
    (e) => { e.kdf.salt = "AA=="; },
    (e) => { e.cipher.iv = "AA=="; },
    (e) => { e.wraps.password.ciphertext = "AA=="; }
  ]) {
    const bad = structuredClone(created.envelope); mutate(bad);
    assert.throws(() => validateVaultEnvelope(bad), /inválido|parâmetros/);
    await assert.rejects(() => unlockVaultEnvelope("senha-longa-de-teste-123", bad), /inválido|parâmetros/);
  }
  assert.throws(() => validateVaultEnvelope(created.envelope, { byteLength: MAX_ENVELOPE_BYTES + 1 }), /grande|tamanho/);
  const tampered = structuredClone(created.envelope);
  tampered.revision += 100;
  await assert.rejects(() => unlockVaultEnvelope("senha-longa-de-teste-123", tampered), /Senha incorreta|danificado/);
});

await test("v0.2.9 sincronização recusa rollback remoto menor que última revisão sincronizada", async () => {
  const created = await createVault("senha-longa-de-teste-123", seedFictionalState());
  const localState = structuredClone(created.state);
  localState.revision = 20;
  localState.lastSyncRevision = 20;
  const drive = fakeDrive([remoteVaultFile(created.envelope, created.state.vaultId, "arquivo-rollback")]);
  await assert.rejects(() => synchronizeVault({
    mode: "sync",
    localState,
    localSession: created.session,
    password: "senha-longa-de-teste-123",
    pairedVaultId: created.state.vaultId,
    drive
  }), /versão antiga|rollback|voltou no tempo/);
  assert.equal(drive.uploads, 0);
});

await test("v0.2.9 documento para gestão nasce fechado e estado malformado é saneado", () => {
  const pkg = buildDocumentPackage(seedFictionalState(), { scope: "todos", recipient: "gestao" }, "2026-12-24T12:00:00.000Z");
  assert.ok(Object.values(pkg.blocks).every((value) => value === false));
  const normalized = normalizeState({
    vaultId: "cofre-teste",
    students: [null, { id: "a", name: 42, className: null }, { id: "a", name: "Duplicado", updatedAt: "2027-01-02T00:00:00.000Z" }, { name: "Sem id" }],
    events: [{ id: "e", title: 7, date: null }, "lixo"],
    attendance: [{ id: "p", studentId: "a", date: "2027-01-01", status: 3 }],
    grades: [{ id: "g", studentId: "a", value: {} }],
    conflicts: [null, { id: "c" }]
  });
  assert.equal(normalized.students.length, 1);
  assert.equal(typeof normalized.students[0].name, "string");
  assert.equal(normalized.events.length, 1);
  assert.equal(typeof normalized.events[0].title, "string");
  assert.ok(normalized.quarantineCount >= 3);
});

await test("v0.2.9 UI e service worker fecham famílias de segurança", async () => {
  const app = await readFile(new URL("./app.js", import.meta.url), "utf8");
  const index = await readFile(new URL("./index.html", import.meta.url), "utf8");
  const sw = await readFile(new URL("./sw.js", import.meta.url), "utf8");
  const buildSingle = await readFile(new URL("./build-single.mjs", import.meta.url), "utf8");
  assert.ok(buildSingle.includes("script-src 'unsafe-inline'"), "arquivo único precisa liberar o próprio script inline na CSP");
  const core = await readFile(new URL("./core.js", import.meta.url), "utf8");
  const readme = await readFile(new URL("./README.md", import.meta.url), "utf8");
  for (const expected of [
    "Rotacionar chaves após comprometimento",
    "apague backups antigos",
    "cópias antigas continuam legíveis",
    "Content-Security-Policy",
    "frase longa"
  ]) assert.ok(index.includes(expected), `index sem ${expected}`);
  for (const expected of [
    "function assertMutationAllowed",
    "storage",
    "BroadcastChannel",
    "lastKnownLocalEnvelope",
    "OPERATION_TIMEOUT_MS",
    "function clearDocumentControls",
    "classFilter",
    "eventStudent",
    "vaultCode",
    "driveClientId",
    "confirmClientIdChange",
    "rotate-replace",
    "MAX_ENVELOPE_BYTES"
  ]) assert.ok(app.includes(expected), `app sem ${expected}`);
  assert.ok(sw.includes("response.ok"));
  assert.ok(!core.includes("Math.random"));
  assert.ok(readme.includes("origem compartilhada"));
  assert.ok(!index.includes('id="docBlockFiap" type="checkbox" checked'));
});


console.log(`\n${passed} testes passaram.`);
