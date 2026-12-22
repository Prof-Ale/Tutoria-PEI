import assert from "node:assert/strict";
import {
  buildDaySummary,
  buildManagementReport,
  cleanedCycleState,
  composeEventDetails,
  computeAlerts,
  createVault,
  decryptEnvelope,
  encryptState,
  encryptStateWithSession,
  eventMatchesSearch,
  formatDate,
  gradeTrends,
  isValidDriveClientId,
  mergeStates,
  normalizeState,
  recoverVaultEnvelope,
  resolveConflict,
  seedFictionalState,
  studentMatchesSearch,
  synchronizeVault,
  unlockVaultEnvelope,
  vaultCode,
  welcomingTemplate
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
  assert.equal(migrated.schema, 2);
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

console.log(`\n${passed} testes passaram.`);
