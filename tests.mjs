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
  gradeTrends,
  mergeStates,
  normalizeState,
  recoverVaultEnvelope,
  resolveConflict,
  seedFictionalState,
  unlockVaultEnvelope,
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
  const report = buildManagementReport(state, state.students[0].id);
  assert.equal(report.guardian.preferredChannel, "WhatsApp áudio");
  assert.equal(report.guardian.phoneUpdatedAt, "2026-12-10");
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

console.log(`\n${passed} testes passaram.`);
