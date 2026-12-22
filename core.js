export const APP_VERSION = "0.2.3";
export const VAULT_FORMAT = "tutoria-pei-vault";
export const VAULT_VERSION = 2;
export const PBKDF2_ITERATIONS = 310000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function uid(prefix = "id") {
  const random = globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${random}`;
}

export function nowIso() {
  return new Date().toISOString();
}

export function todayIso(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function vaultCode(vaultId = "") {
  const compact = String(vaultId || "").replace(/[^0-9a-z]/gi, "").toUpperCase();
  if (!compact) return "sem código";
  return `${compact.slice(0, 4)}-${compact.slice(4, 8).padEnd(4, "0")}`;
}

export function isValidDriveClientId(value = "") {
  return /^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(String(value).trim());
}

export class VaultSyncError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "VaultSyncError";
    this.code = code;
  }
}

function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveKey(password, salt, iterations = PBKDF2_ITERATIONS) {
  const material = await globalThis.crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return globalThis.crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

const RECOVERY_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function encodeRecoveryBytes(bytes) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += RECOVERY_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += RECOVERY_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

async function recoveryChecksum(payload) {
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", encoder.encode(payload)));
  return encodeRecoveryBytes(digest.slice(0, 1)).slice(0, 2).padEnd(2, "0");
}

export async function generateRecoveryKey() {
  const payload = encodeRecoveryBytes(globalThis.crypto.getRandomValues(new Uint8Array(20)));
  const complete = `${payload}${await recoveryChecksum(payload)}`;
  return `TPEI-${complete.match(/.{1,4}/g).join("-")}`;
}

export async function normalizeRecoveryKey(value = "") {
  const compact = String(value).toUpperCase().replace(/^TPEI-?/, "").replace(/[^0-9A-Z]/g, "")
    .replaceAll("O", "0").replaceAll("I", "1").replaceAll("L", "1");
  if (compact.length !== 34 || [...compact].some((char) => !RECOVERY_ALPHABET.includes(char))) {
    throw new Error("Chave de recuperação incompleta ou inválida.");
  }
  const payload = compact.slice(0, 32);
  const checksum = compact.slice(32);
  if (checksum !== await recoveryChecksum(payload)) {
    throw new Error("Chave de recuperação incompleta ou inválida.");
  }
  return `TPEI-${compact.match(/.{1,4}/g).join("-")}`;
}

async function importDataKey(rawKey) {
  return globalThis.crypto.subtle.importKey("raw", rawKey, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function wrapDataKey(rawDataKey, credential, salt) {
  const wrappingKey = await deriveKey(credential, salt);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await globalThis.crypto.subtle.encrypt({ name: "AES-GCM", iv }, wrappingKey, rawDataKey);
  return { iv: bytesToBase64(iv), ciphertext: bytesToBase64(new Uint8Array(ciphertext)) };
}

async function unwrapDataKey(credential, salt, wrapped, iterations = PBKDF2_ITERATIONS) {
  const wrappingKey = await deriveKey(credential, salt, iterations);
  const raw = await globalThis.crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ToBytes(wrapped.iv) },
    wrappingKey,
    base64ToBytes(wrapped.ciphertext)
  );
  return new Uint8Array(raw);
}

function assertPassword(password) {
  if (!password || password.length < 8) {
    throw new Error("A senha do cofre precisa ter pelo menos 8 caracteres.");
  }
}

async function encryptWithDataKey(rawDataKey, state) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await importDataKey(rawDataKey);
  const ciphertext = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(JSON.stringify(state))
  );
  return {
    cipher: { name: "AES-GCM", iv: bytesToBase64(iv) },
    ciphertext: bytesToBase64(new Uint8Array(ciphertext))
  };
}

async function decryptWithDataKey(rawDataKey, envelope) {
  const key = await importDataKey(rawDataKey);
  const plaintext = await globalThis.crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ToBytes(envelope.cipher.iv) },
    key,
    base64ToBytes(envelope.ciphertext)
  );
  return normalizeState(JSON.parse(decoder.decode(plaintext)));
}

export async function createVault(password, inputState) {
  assertPassword(password);
  const state = normalizeState(inputState);
  if (!state.vaultId) state.vaultId = uid("cofre");
  const recoveryKey = await generateRecoveryKey();
  const rawDataKey = globalThis.crypto.getRandomValues(new Uint8Array(32));
  const passwordSalt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const recoverySalt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const session = {
    kind: "v2",
    vaultId: state.vaultId,
    password,
    rawDataKey,
    passwordSalt: bytesToBase64(passwordSalt),
    recoverySalt: bytesToBase64(recoverySalt),
    passwordWrap: await wrapDataKey(rawDataKey, password, passwordSalt),
    recoveryWrap: await wrapDataKey(rawDataKey, recoveryKey, recoverySalt),
    hasRecovery: true
  };
  const envelope = await encryptStateWithSession(session, state);
  return { envelope, recoveryKey, session, state };
}

export async function encryptStateWithSession(session, state, { newPassword = null } = {}) {
  if (!session) throw new Error("Cofre bloqueado.");
  if (session.vaultId && state.vaultId && session.vaultId !== state.vaultId) {
    throw new VaultSyncError("vault-identity-mismatch", "A identidade do cofre não confere. Nenhum dado foi enviado.");
  }
  if (!state.vaultId && session.vaultId) state.vaultId = session.vaultId;
  if (!session.vaultId && state.vaultId) session.vaultId = state.vaultId;
  if (session.kind === "legacy") {
    const password = newPassword || session.password;
    assertPassword(password);
    const salt = newPassword ? globalThis.crypto.getRandomValues(new Uint8Array(16)) : base64ToBytes(session.salt);
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(password, salt);
    const ciphertext = await globalThis.crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      encoder.encode(JSON.stringify(state))
    );
    session.password = password;
    session.salt = bytesToBase64(salt);
    return {
      format: VAULT_FORMAT,
      version: 1,
      vaultId: state.vaultId || session.vaultId || null,
      kdf: { name: "PBKDF2", hash: "SHA-256", iterations: PBKDF2_ITERATIONS, salt: session.salt },
      cipher: { name: "AES-GCM", iv: bytesToBase64(iv) },
      ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
      updatedAt: state.updatedAt || nowIso(),
      revision: state.revision || 1
    };
  }
  if (newPassword) {
    assertPassword(newPassword);
    const passwordSalt = globalThis.crypto.getRandomValues(new Uint8Array(16));
    session.password = newPassword;
    session.passwordSalt = bytesToBase64(passwordSalt);
    session.passwordWrap = await wrapDataKey(session.rawDataKey, newPassword, passwordSalt);
  }
  const encrypted = await encryptWithDataKey(session.rawDataKey, state);
  return {
    format: VAULT_FORMAT,
    version: VAULT_VERSION,
    vaultId: state.vaultId || session.vaultId || null,
    kdf: {
      name: "PBKDF2",
      hash: "SHA-256",
      iterations: PBKDF2_ITERATIONS,
      salt: session.passwordSalt
    },
    recoveryKdf: {
      name: "PBKDF2",
      hash: "SHA-256",
      iterations: PBKDF2_ITERATIONS,
      salt: session.recoverySalt
    },
    wraps: {
      password: structuredClone(session.passwordWrap),
      recovery: structuredClone(session.recoveryWrap)
    },
    ...encrypted,
    updatedAt: state.updatedAt || nowIso(),
    revision: state.revision || 1
  };
}

export async function unlockVaultEnvelope(password, envelope) {
  if (!envelope || envelope.format !== VAULT_FORMAT) throw new Error("Arquivo de cofre inválido.");
  try {
    if (envelope.version >= 2 && envelope.wraps?.password) {
      const rawDataKey = await unwrapDataKey(
        password,
        base64ToBytes(envelope.kdf.salt),
        envelope.wraps.password,
        envelope.kdf.iterations
      );
      const state = await decryptWithDataKey(rawDataKey, envelope);
      return {
        state,
        session: {
          kind: "v2",
          vaultId: envelope.vaultId || state.vaultId || null,
          password,
          rawDataKey,
          passwordSalt: envelope.kdf.salt,
          recoverySalt: envelope.recoveryKdf.salt,
          passwordWrap: structuredClone(envelope.wraps.password),
          recoveryWrap: structuredClone(envelope.wraps.recovery),
          hasRecovery: Boolean(envelope.wraps.recovery)
        }
      };
    }
    const salt = base64ToBytes(envelope.kdf.salt);
    const key = await deriveKey(password, salt, envelope.kdf.iterations);
    const plaintext = await globalThis.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(envelope.cipher.iv) },
      key,
      base64ToBytes(envelope.ciphertext)
    );
    const state = normalizeState(JSON.parse(decoder.decode(plaintext)));
    return {
      state,
      session: {
        kind: "legacy",
        vaultId: envelope.vaultId || state.vaultId || null,
        password,
        salt: envelope.kdf.salt,
        hasRecovery: false
      }
    };
  } catch {
    throw new Error("Senha incorreta ou cofre danificado.");
  }
}

export async function recoverVaultEnvelope(recoveryKeyInput, envelope) {
  if (!envelope || envelope.format !== VAULT_FORMAT) throw new Error("Arquivo de cofre inválido.");
  if (envelope.version < 2 || !envelope.wraps?.recovery) {
    throw new Error("Este cofre antigo ainda não tem chave de recuperação.");
  }
  const recoveryKey = await normalizeRecoveryKey(recoveryKeyInput);
  try {
    const rawDataKey = await unwrapDataKey(
      recoveryKey,
      base64ToBytes(envelope.recoveryKdf.salt),
      envelope.wraps.recovery,
      envelope.recoveryKdf.iterations
    );
    const state = await decryptWithDataKey(rawDataKey, envelope);
    return {
      state,
      session: {
        kind: "v2",
        vaultId: envelope.vaultId || state.vaultId || null,
        password: null,
        rawDataKey,
        passwordSalt: envelope.kdf.salt,
        recoverySalt: envelope.recoveryKdf.salt,
        passwordWrap: structuredClone(envelope.wraps.password),
        recoveryWrap: structuredClone(envelope.wraps.recovery),
        hasRecovery: true,
        recovered: true
      }
    };
  } catch (error) {
    if (error.message?.includes("Chave de recuperação")) throw error;
    throw new Error("Chave de recuperação incorreta ou cofre danificado.");
  }
}

export async function encryptState(password, state, existingSaltBase64 = null) {
  assertPassword(password);
  if (existingSaltBase64) {
    return encryptStateWithSession({ kind: "legacy", password, salt: existingSaltBase64, hasRecovery: false }, state);
  }
  const created = await createVault(password, state);
  return created.envelope;
}

export async function decryptEnvelope(password, envelope) {
  const unlocked = await unlockVaultEnvelope(password, envelope);
  return unlocked.state;
}

export function emptyState(deviceId = uid("aparelho")) {
  const now = nowIso();
  return {
    schema: 2,
    vaultId: uid("cofre"),
    createdAt: now,
    updatedAt: now,
    revision: 1,
    deviceId,
    lastBackupAt: null,
    lastSyncAt: null,
    lastSyncRevision: null,
    students: [],
    events: [],
    attendance: [],
    grades: [],
    conflicts: []
  };
}

export function composeEventDetails(event = {}) {
  const sections = [
    ["Fato observado", event.fact],
    ["Relato", event.report],
    ["Leitura do tutor (interpretação)", event.tutorReading],
    ["Próximo passo ou combinado", event.nextStep]
  ].filter(([, text]) => String(text || "").trim());
  if (sections.length) {
    return sections.map(([label, text]) => `${label}: ${String(text).trim()}`).join("\n\n");
  }
  return String(event.details || "").trim();
}

function normalizeStudent(student = {}) {
  return {
    guardianPreferredChannel: "",
    guardianPhoneUpdatedAt: "",
    ...student
  };
}

export function normalizeEvent(event = {}) {
  const normalized = {
    fact: "",
    report: "",
    tutorReading: "",
    nextStep: "",
    legacyDetails: "",
    ...event
  };
  const composed = composeEventDetails(normalized);
  const originalDetails = String(event.details || "").trim();
  const hasStructuredText = [normalized.fact, normalized.report, normalized.tutorReading, normalized.nextStep]
    .some((text) => String(text || "").trim());
  if (hasStructuredText && originalDetails && originalDetails !== composed && !normalized.legacyDetails) {
    normalized.legacyDetails = originalDetails;
  }
  normalized.details = composed;
  return normalized;
}

function normalizeConflict(conflict = {}) {
  const normalized = { ...conflict };
  if (normalized.preservedVersion && typeof normalized.preservedVersion === "object") {
    if (normalized.collection === "events") {
      normalized.preservedVersion = normalizeEvent(normalized.preservedVersion);
    } else if (normalized.collection === "students") {
      normalized.preservedVersion = normalizeStudent(normalized.preservedVersion);
    } else {
      normalized.preservedVersion = structuredClone(normalized.preservedVersion);
    }
  }
  return normalized;
}

export function normalizeState(input = {}) {
  const base = emptyState(input.deviceId || uid("aparelho"));
  const state = { ...base, ...structuredClone(input || {}) };
  state.schema = Math.max(2, Number(state.schema) || 1);
  state.vaultId = typeof state.vaultId === "string" && state.vaultId ? state.vaultId : null;
  state.lastSyncRevision = Number.isFinite(Number(state.lastSyncRevision)) && state.lastSyncRevision !== null
    ? Number(state.lastSyncRevision)
    : null;
  state.students = Array.isArray(state.students) ? state.students : [];
  state.events = Array.isArray(state.events) ? state.events : [];
  state.attendance = Array.isArray(state.attendance) ? state.attendance : [];
  state.grades = Array.isArray(state.grades) ? state.grades : [];
  state.conflicts = Array.isArray(state.conflicts) ? state.conflicts : [];
  state.students = state.students.map(normalizeStudent);
  state.events = state.events.map(normalizeEvent);
  state.conflicts = state.conflicts.map(normalizeConflict);
  return state;
}

export function foldSearchText(value = "") {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
}

export function searchMatchesText(text, query) {
  const tokens = foldSearchText(query).split(/[^0-9a-z]+/).filter(Boolean);
  if (!tokens.length) return true;
  const folded = foldSearchText(text);
  const words = folded.split(/[^0-9a-z]+/).filter(Boolean);
  return tokens.every((token) => words.some((word) => word.startsWith(token)) || folded.includes(token));
}

export function studentMatchesSearch(student = {}, query = "") {
  return searchMatchesText(
    [student.name, student.className, student.guardianName].filter(Boolean).join(" "),
    query
  );
}

export function eventSearchText(event = {}, studentName = "", conflicts = []) {
  const normalized = normalizeEvent(event);
  const preservedTexts = (Array.isArray(conflicts) ? conflicts : [])
    .filter((conflict) => conflict.collection === "events" && conflict.recordId === normalized.id)
    .map((conflict) => normalizeEvent(conflict.preservedVersion || {}))
    .flatMap((preserved) => [
      preserved.title,
      preserved.fact,
      preserved.report,
      preserved.tutorReading,
      preserved.nextStep,
      preserved.details,
      preserved.legacyDetails
    ]);
  return [
    normalized.title,
    normalized.fact,
    normalized.report,
    normalized.tutorReading,
    normalized.nextStep,
    normalized.details,
    normalized.legacyDetails,
    studentName,
    ...preservedTexts
  ].filter(Boolean).join("\n");
}

export function eventMatchesSearch(event, query, studentName = "", conflicts = []) {
  return searchMatchesText(eventSearchText(event, studentName, conflicts), query);
}

function daysAgo(days) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return todayIso(date);
}

function daysFromNow(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return todayIso(date);
}

export function seedFictionalState() {
  const state = emptyState("aparelho-demonstracao");
  const now = nowIso();
  const students = [
    {
      id: "aluno-ficticio-1",
      name: "Marina Exemplo",
      className: "7º ano B",
      birthDate: "2013-04-12",
      guardianName: "Cláudia Exemplo",
      guardianRelation: "Mãe",
      guardianPhone: "(11) 90000-0001",
      guardianPreferredChannel: "WhatsApp áudio",
      guardianPhoneUpdatedAt: "2026-12-10",
      guardianEmail: "familia.exemplo1@teste.local",
      address: "Rua das Palmeiras, 100, bairro fictício",
      emergencyContact: "Avó materna, (11) 90000-0101",
      dream: "Ser veterinária e cuidar de animais resgatados.",
      lifeProject: "Melhorar em Ciências, participar do clube de leitura e apresentar um projeto na feira escolar.",
      strengths: "Empatia, desenho, persistência quando recebe apoio para começar.",
      attentionPoints: "Faltas recentes e dificuldade para organizar materiais.",
      protagonism: "Ajuda colegas novos no acolhimento e quer liderar uma campanha de cuidado com a biblioteca.",
      carePlan: "Combinar checklist de materiais, contato acolhedor com a família e revisão semanal curta.",
      notes: "Registro fictício para testar a ferramenta. Não corresponde a uma estudante real.",
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: "aluno-ficticio-2",
      name: "Rafael Exemplo",
      className: "8º ano A",
      birthDate: "2012-09-03",
      guardianName: "Paulo Exemplo",
      guardianRelation: "Pai",
      guardianPhone: "(11) 90000-0002",
      guardianPreferredChannel: "Ligação",
      guardianPhoneUpdatedAt: "2026-11-28",
      guardianEmail: "familia.exemplo2@teste.local",
      address: "Avenida Central, 250, bairro fictício",
      emergencyContact: "Tio paterno, (11) 90000-0102",
      dream: "Trabalhar com tecnologia e criar jogos educativos.",
      lifeProject: "Entrar para Robótica, recuperar Matemática e montar um portfólio de projetos.",
      strengths: "Raciocínio rápido, humor, facilidade com tecnologia.",
      attentionPoints: "Notas de Matemática caíram e há combinados vencidos.",
      protagonism: "Apoia colegas no laboratório e quer propor uma eletiva de criação de jogos.",
      carePlan: "Plano de estudo em blocos curtos, revisão dos combinados e conversa com o responsável.",
      notes: "Registro fictício para testar alertas e linha do tempo.",
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: "aluno-ficticio-3",
      name: "Beatriz Exemplo",
      className: "1ª série EM",
      birthDate: "2010-01-20",
      guardianName: "Sônia Exemplo",
      guardianRelation: "Responsável legal",
      guardianPhone: "(11) 90000-0003",
      guardianPreferredChannel: "WhatsApp texto",
      guardianPhoneUpdatedAt: "2026-12-15",
      guardianEmail: "familia.exemplo3@teste.local",
      address: "Travessa do Lago, 45, bairro fictício",
      emergencyContact: "Irmã mais velha, (11) 90000-0103",
      dream: "Estudar Psicologia e trabalhar com adolescentes.",
      lifeProject: "Organizar rotina de estudos, participar do grêmio e pesquisar cursos universitários.",
      strengths: "Escuta cuidadosa, escrita, liderança tranquila.",
      attentionPoints: "Ansiedade relatada em semanas de avaliação. Registrar fatos e encaminhar se necessário, sem diagnosticar.",
      protagonism: "Representante de turma e jovem acolhedora.",
      carePlan: "Combinar pausas, calendário de avaliações visível e conversa de revisão após o bimestre.",
      notes: "Registro fictício para testar Projeto de Vida e protagonismo.",
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    },
    {
      id: "aluno-ficticio-4",
      name: "Lucas Exemplo",
      className: "6º ano C",
      birthDate: "2014-06-15",
      guardianName: "Marta Exemplo",
      guardianRelation: "Mãe",
      guardianPhone: "(11) 90000-0004",
      guardianPreferredChannel: "Presencial",
      guardianPhoneUpdatedAt: "2026-12-01",
      guardianEmail: "familia.exemplo4@teste.local",
      address: "Rua do Campo, 780, bairro fictício",
      emergencyContact: "Pai, (11) 90000-0104",
      dream: "Jogar futebol e ser professor de Educação Física.",
      lifeProject: "Adaptar-se ao Ensino Fundamental II, ler um livro por bimestre e entrar no time da escola.",
      strengths: "Energia, cooperação, boa relação com colegas.",
      attentionPoints: "Transição de ciclo e organização da agenda.",
      protagonism: "Quer ajudar a organizar o campeonato interclasses.",
      carePlan: "Agenda visual, dupla de apoio e celebração de avanços semanais.",
      notes: "Registro fictício para testar acolhimento.",
      createdAt: now,
      updatedAt: now,
      deletedAt: null
    }
  ];

  state.students = students;
  state.attendance = [
    { id: uid("presenca"), studentId: students[0].id, date: daysAgo(14), status: "presente", note: "Participou da tutoria coletiva.", createdAt: now, updatedAt: now, deletedAt: null },
    { id: uid("presenca"), studentId: students[0].id, date: daysAgo(7), status: "falta", note: "Busca ativa pendente.", createdAt: now, updatedAt: now, deletedAt: null },
    { id: uid("presenca"), studentId: students[0].id, date: daysAgo(1), status: "falta", note: "Segunda falta seguida na tutoria.", createdAt: now, updatedAt: now, deletedAt: null },
    { id: uid("presenca"), studentId: students[1].id, date: daysAgo(7), status: "presente", note: "Trouxe o plano de estudos.", createdAt: now, updatedAt: now, deletedAt: null },
    { id: uid("presenca"), studentId: students[1].id, date: daysAgo(1), status: "presente", note: "Revisou combinados.", createdAt: now, updatedAt: now, deletedAt: null },
    { id: uid("presenca"), studentId: students[2].id, date: daysAgo(1), status: "presente", note: "Relatou a organização do grêmio.", createdAt: now, updatedAt: now, deletedAt: null },
    { id: uid("presenca"), studentId: students[3].id, date: daysAgo(1), status: "justificada", note: "Consulta informada pela família.", createdAt: now, updatedAt: now, deletedAt: null }
  ];
  state.grades = [
    { id: uid("nota"), studentId: students[0].id, subject: "Matemática", term: "1º bimestre", score: 6.8, absences: 5, note: "Começo do acompanhamento em frações.", createdAt: now, updatedAt: now, deletedAt: null },
    { id: uid("nota"), studentId: students[0].id, subject: "Matemática", term: "2º bimestre", score: 7.5, absences: 4, note: "Avanço em frações.", createdAt: now, updatedAt: now, deletedAt: null },
    { id: uid("nota"), studentId: students[1].id, subject: "Matemática", term: "1º bimestre", score: 5.6, absences: 1, note: "Base para comparação do bimestre seguinte.", createdAt: now, updatedAt: now, deletedAt: null },
    { id: uid("nota"), studentId: students[1].id, subject: "Matemática", term: "2º bimestre", score: 4.5, absences: 2, note: "Precisa de recomposição em álgebra inicial.", createdAt: now, updatedAt: now, deletedAt: null },
    { id: uid("nota"), studentId: students[1].id, subject: "Ciências", term: "1º bimestre", score: 7.4, absences: 0, note: "Projeto em andamento.", createdAt: now, updatedAt: now, deletedAt: null },
    { id: uid("nota"), studentId: students[1].id, subject: "Ciências", term: "2º bimestre", score: 8.0, absences: 0, note: "Bom desempenho em projeto.", createdAt: now, updatedAt: now, deletedAt: null },
    { id: uid("nota"), studentId: students[2].id, subject: "Língua Portuguesa", term: "1º bimestre", score: 9.0, absences: 0, note: "Escrita consistente.", createdAt: now, updatedAt: now, deletedAt: null },
    { id: uid("nota"), studentId: students[2].id, subject: "Língua Portuguesa", term: "2º bimestre", score: 9.0, absences: 0, note: "Manteve a consistência.", createdAt: now, updatedAt: now, deletedAt: null },
    { id: uid("nota"), studentId: students[3].id, subject: "Ciências", term: "1º bimestre", score: 7.0, absences: 2, note: "Adaptação ao ciclo.", createdAt: now, updatedAt: now, deletedAt: null },
    { id: uid("nota"), studentId: students[3].id, subject: "Ciências", term: "2º bimestre", score: 7.8, absences: 1, note: "Participação maior nas atividades.", createdAt: now, updatedAt: now, deletedAt: null }
  ];
  state.events = [
    {
      id: uid("evento"), studentId: students[0].id, type: "tutoria-individual", date: daysAgo(16),
      title: "Primeira conversa de acolhimento", fact: "Encontro realizado na sala de tutoria.", report: "A estudante falou sobre sonhos, rotina e organização dos materiais.", tutorReading: "Interpretação do tutor: um apoio visual pode reduzir esquecimentos no começo do dia.", nextStep: "Usar checklist na mochila e revisar na semana seguinte.", details: "",
      visibility: "restrito", status: "concluido", dueDate: "", createdAt: now, updatedAt: now, deletedAt: null
    },
    {
      id: uid("evento"), studentId: students[0].id, type: "busca-ativa", date: daysAgo(1),
      title: "Busca ativa após falta", fact: "Segunda falta seguida registrada na tutoria.", report: "Ainda não há retorno da família.", tutorReading: "Interpretação do tutor: abordar sem cobrança e primeiro compreender o contexto.", nextStep: "Enviar áudio acolhedor pelo canal preferido e aguardar retorno.", details: "",
      visibility: "restrito", status: "aberto", dueDate: todayIso(), createdAt: now, updatedAt: now, deletedAt: null
    },
    {
      id: uid("evento"), studentId: students[1].id, type: "conversa", date: daysAgo(10),
      title: "Combinado de estudo", fact: "Combinado registrado após a tutoria individual.", report: "O estudante disse que blocos curtos funcionam melhor para ele.", tutorReading: "Interpretação do tutor: a rotina precisa ser retomada em passos pequenos.", nextStep: "Estudar Matemática em três blocos curtos por semana e trazer dúvidas.", details: "",
      visibility: "restrito", status: "aberto", dueDate: daysAgo(2), createdAt: now, updatedAt: now, deletedAt: null
    },
    {
      id: uid("evento"), studentId: students[1].id, type: "convocacao", date: daysAgo(5),
      title: "Convocação do responsável", fact: "Convocação enviada para conversar sobre Matemática e plano de apoio.", report: "Aguardando retorno do responsável.", tutorReading: "Interpretação restrita do tutor: não incluir no resumo para gestão.", nextStep: "Confirmar horário e preparar os combinados acadêmicos.", details: "",
      visibility: "compartilhavel", status: "aguardando-retorno", dueDate: daysAgo(1), createdAt: now, updatedAt: now, deletedAt: null
    },
    {
      id: uid("evento"), studentId: students[2].id, type: "tutoria-individual", date: daysAgo(3),
      title: "Projeto de Vida e protagonismo", fact: "Metas do semestre e ações no grêmio foram revisadas.", report: "A estudante relatou maior segurança com um calendário visível.", tutorReading: "Interpretação do tutor: previsibilidade ajuda na organização.", nextStep: "Montar calendário de avaliações.", details: "",
      visibility: "restrito", status: "concluido", dueDate: "", createdAt: now, updatedAt: now, deletedAt: null
    },
    {
      id: uid("evento"), studentId: students[3].id, type: "tutoria-coletiva", date: daysAgo(2),
      title: "Acolhimento do 6º ano", fact: "Participou da dinâmica de apresentação e escolheu uma dupla de apoio.", report: "Relatou que se sentiu bem-vindo.", tutorReading: "Interpretação do tutor: o vínculo com a dupla pode apoiar a adaptação.", nextStep: "Acompanhar a dupla nas próximas duas semanas.", details: "",
      visibility: "compartilhavel", status: "concluido", dueDate: "", createdAt: now, updatedAt: now, deletedAt: null
    },
    {
      id: uid("evento"), studentId: students[2].id, type: "reuniao", date: daysFromNow(4),
      title: "Reunião com responsável", fact: "Reunião agendada.", report: "Tema combinado: rotina de estudos e Projeto de Vida.", tutorReading: "Interpretação do tutor: começar pelos avanços registrados.", nextStep: "Confirmar presença pelo canal preferido da família.", details: "",
      visibility: "compartilhavel", status: "agendado", dueDate: daysFromNow(4), createdAt: now, updatedAt: now, deletedAt: null
    },
    {
      id: uid("evento"), studentId: students[2].id, type: "positivo", date: daysAgo(5),
      title: "Valorização: acolhimento de colega nova", fact: "Apresentou a escola a uma colega nova durante o intervalo.", report: "A colega agradeceu e disse que se sentiu acolhida.", tutorReading: "Interpretação do tutor: protagonismo em ação, reconhecer publicamente com consentimento.", nextStep: "Registrar o reconhecimento na próxima tutoria coletiva.", details: "",
      visibility: "compartilhavel", status: "concluido", dueDate: "", createdAt: now, updatedAt: now, deletedAt: null
    },
    {
      id: uid("evento"), studentId: students[3].id, type: "positivo", date: daysAgo(35),
      title: "Valorização: ajuda na organização da sala", fact: "Ajudou a organizar os materiais após a atividade.", report: "Colegas reconheceram a ajuda.", tutorReading: "Interpretação do tutor: valorizar de novo para sustentar o vínculo.", nextStep: "Observar nova oportunidade de reconhecimento.", details: "",
      visibility: "restrito", status: "concluido", dueDate: "", createdAt: now, updatedAt: now, deletedAt: null
    }
  ];
  state.conflicts = [
    {
      id: "conflito-ficticio-1",
      collection: "students",
      recordId: students[0].id,
      detectedAt: now,
      keptUpdatedAt: now,
      preservedVersion: {
        ...structuredClone(students[0]),
        carePlan: "Versão fictícia preservada: revisar o checklist somente às segundas e enviar áudio para a família.",
        notes: "Versão fictícia preservada para demonstrar a resolução de conflitos.",
        updatedAt: now
      },
      message: "Conflito fictício de demonstração: compare a ficha ativa com a versão preservada e escolha como resolver."
    }
  ];
  return normalizeState(state);
}

export function activeItems(items = []) {
  return items.filter((item) => !item.deletedAt);
}

export function computeAlerts(state, referenceDate = new Date()) {
  const today = todayIso(referenceDate);
  const alerts = [];
  const students = activeItems(state.students);
  const studentById = new Map(students.map((student) => [student.id, student]));

  for (const event of activeItems(state.events)) {
    const student = studentById.get(event.studentId);
    if (!student) continue;
    if (event.status === "aguardando-retorno" && event.dueDate && event.dueDate < today) {
      alerts.push({
        id: `convocacao-${event.id}`,
        level: "alta",
        studentId: student.id,
        title: "Convocação sem retorno",
        message: `${student.name}: retorno vencido em ${formatDate(event.dueDate)}.`
      });
    } else if (["aberto", "agendado"].includes(event.status) && event.dueDate && event.dueDate < today) {
      alerts.push({
        id: `prazo-${event.id}`,
        level: "media",
        studentId: student.id,
        title: "Combinado ou ação vencida",
        message: `${student.name}: ${event.title} venceu em ${formatDate(event.dueDate)}.`
      });
    }
  }

  for (const student of students) {
    const attendance = activeItems(state.attendance)
      .filter((item) => item.studentId === student.id && ["presente", "falta", "justificada"].includes(item.status))
      .sort((a, b) => b.date.localeCompare(a.date));
    let consecutiveAbsences = 0;
    for (const item of attendance) {
      if (item.status === "falta") consecutiveAbsences += 1;
      else break;
    }
    if (consecutiveAbsences >= 2) {
      alerts.push({
        id: `faltas-${student.id}`,
        level: "alta",
        studentId: student.id,
        title: "Faltas seguidas na tutoria",
        message: `${student.name}: ${consecutiveAbsences} faltas seguidas registradas. Fazer busca ativa acolhedora.`
      });
    }

    const lastIndividual = activeItems(state.events)
      .filter((event) => event.studentId === student.id && event.type === "tutoria-individual")
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    const limit = new Date(referenceDate);
    limit.setDate(limit.getDate() - 15);
    if (!lastIndividual || lastIndividual.date < todayIso(limit)) {
      alerts.push({
        id: `sem-tutoria-${student.id}`,
        level: "media",
        studentId: student.id,
        title: "Sem tutoria individual recente",
        message: lastIndividual
          ? `${student.name}: última tutoria individual em ${formatDate(lastIndividual.date)}.`
          : `${student.name}: ainda não há tutoria individual registrada.`
      });
    }

    const lastPositive = activeItems(state.events)
      .filter((event) => event.studentId === student.id && event.type === "positivo")
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    const positiveLimit = new Date(referenceDate);
    positiveLimit.setDate(positiveLimit.getDate() - 30);
    if (!lastPositive || lastPositive.date <= todayIso(positiveLimit)) {
      alerts.push({
        id: `valorizacao-${student.id}`,
        level: "baixa",
        studentId: student.id,
        title: "Valorização pendente",
        message: lastPositive
          ? `${student.name}: último registro positivo em ${formatDate(lastPositive.date)}. Observar e reconhecer um avanço real.`
          : `${student.name}: ainda não há registro positivo. Observar e reconhecer um avanço real.`
      });
    }

    for (const grade of activeItems(state.grades).filter((item) => item.studentId === student.id)) {
      if (Number(grade.score) < 5) {
        alerts.push({
          id: `nota-${grade.id}`,
          level: "media",
          studentId: student.id,
          title: "Apoio acadêmico necessário",
          message: `${student.name}: ${grade.subject} com ${Number(grade.score).toLocaleString("pt-BR")} no ${grade.term}.`
        });
      }
    }
  }

  if (!state.lastBackupAt) {
    alerts.push({
      id: "backup-nunca",
      level: "media",
      studentId: null,
      title: "Backup ainda não feito",
      message: "Exporte um backup cifrado ou sincronize com o Drive pessoal."
    });
  } else {
    const backupDate = new Date(state.lastBackupAt);
    const ageDays = Math.floor((referenceDate - backupDate) / 86400000);
    if (ageDays >= 7) {
      alerts.push({
        id: "backup-antigo",
        level: "media",
        studentId: null,
        title: "Backup antigo",
        message: `Último backup há ${ageDays} dias.`
      });
    }
  }

  const order = { alta: 0, media: 1, baixa: 2 };
  return alerts.sort((a, b) => order[a.level] - order[b.level] || a.title.localeCompare(b.title));
}

function termNumber(term = "") {
  const match = String(term).match(/([1-4])\s*º/);
  return match ? Number(match[1]) : null;
}

export function gradeTrends(grades = []) {
  const bySubject = new Map();
  for (const grade of activeItems(grades)) {
    const term = termNumber(grade.term);
    if (!term || !Number.isFinite(Number(grade.score))) continue;
    const key = String(grade.subject || "").trim().toLocaleLowerCase("pt-BR");
    if (!key) continue;
    if (!bySubject.has(key)) bySubject.set(key, new Map());
    const terms = bySubject.get(key);
    const current = terms.get(term);
    if (!current || String(grade.updatedAt || "") >= String(current.updatedAt || "")) {
      terms.set(term, grade);
    }
  }
  const trends = [];
  for (const terms of bySubject.values()) {
    const ordered = [...terms.entries()].sort((a, b) => a[0] - b[0]);
    for (let index = 1; index < ordered.length; index += 1) {
      const [previousTerm, previous] = ordered[index - 1];
      const [currentTerm, current] = ordered[index];
      if (currentTerm !== previousTerm + 1) continue;
      const delta = Number((Number(current.score) - Number(previous.score)).toFixed(1));
      const direction = delta > 0.1 ? "subiu" : delta < -0.1 ? "caiu" : "manteve";
      trends.push({
        subject: current.subject,
        previousTerm: previous.term,
        currentTerm: current.term,
        previousScore: Number(previous.score),
        currentScore: Number(current.score),
        delta,
        direction,
        symbol: direction === "subiu" ? "↑" : direction === "caiu" ? "↓" : "→",
        label: direction === "subiu" ? "Subiu" : direction === "caiu" ? "Caiu" : "Manteve"
      });
    }
  }
  return trends.sort((a, b) => a.subject.localeCompare(b.subject, "pt-BR"));
}

export function buildManagementReport(state, studentId, options = {}) {
  const normalized = normalizeState(state);
  const student = activeItems(normalized.students).find((item) => item.id === studentId);
  if (!student) return null;
  const blocks = {
    guardian: false,
    lifeProject: false,
    protagonism: false,
    grades: false,
    events: false,
    ...(options.blocks || {})
  };
  const selectedIds = Array.isArray(options.eventIds) ? new Set(options.eventIds) : null;
  const events = blocks.events
    ? activeItems(normalized.events)
      .filter((event) => event.studentId === student.id && event.visibility === "compartilhavel")
      .filter((event) => !selectedIds || selectedIds.has(event.id))
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((event) => ({
        id: event.id,
        type: event.type,
        date: event.date,
        title: event.title,
        fact: event.fact || "",
        report: event.report || "",
        nextStep: event.nextStep || "",
        details: "",
        legacyDetailsExcluded: Boolean(
          !(event.fact || event.report || event.nextStep) && (event.details || event.legacyDetails)
        )
      }))
    : [];
  return {
    student: { id: student.id, name: student.name, className: student.className },
    blocks,
    guardian: blocks.guardian ? {
      name: student.guardianName || "",
      relation: student.guardianRelation || "",
      phone: options.includeGuardianPhone ? student.guardianPhone || "" : "",
      preferredChannel: student.guardianPreferredChannel || "",
      phoneUpdatedAt: options.includeGuardianPhone ? student.guardianPhoneUpdatedAt || "" : ""
    } : null,
    lifeProject: blocks.lifeProject ? student.lifeProject || "" : null,
    protagonism: blocks.protagonism ? student.protagonism || "" : null,
    grades: blocks.grades
      ? activeItems(normalized.grades).filter((grade) => grade.studentId === student.id)
      : [],
    trends: blocks.grades
      ? gradeTrends(activeItems(normalized.grades).filter((grade) => grade.studentId === student.id))
      : [],
    events
  };
}

const CONFLICT_TEXT_FIELDS = {
  students: ["dream", "lifeProject", "strengths", "attentionPoints", "protagonism", "carePlan", "notes"],
  events: ["fact", "report", "tutorReading", "nextStep", "details"],
  attendance: ["note"],
  grades: ["note"]
};

function mergeTextValues(activeValue, preservedValue) {
  const active = String(activeValue || "").trim();
  const preserved = String(preservedValue || "").trim();
  if (!preserved || active === preserved) return active;
  if (!active) return preserved;
  if (active.includes(preserved)) return active;
  return `${active}\n\nVersão recebida: ${preserved}`;
}

export function resolveConflict(inputState, conflictId, action) {
  const state = normalizeState(inputState);
  const conflict = state.conflicts.find((item) => item.id === conflictId);
  if (!conflict) throw new Error("Conflito não encontrado.");
  if (!["keep-active", "use-preserved", "merge-texts", "discard-after-copy"].includes(action)) {
    throw new Error("Ação de conflito inválida.");
  }
  const collection = state[conflict.collection];
  if (!Array.isArray(collection)) throw new Error("Coleção do conflito inválida.");
  const index = collection.findIndex((item) => item.id === conflict.recordId);
  if (index < 0) throw new Error("Registro ativo do conflito não encontrado.");
  if (action === "discard-after-copy") {
    // Mantém a versão ativa e remove somente o conflito já copiado pelo tutor.
  } else if (action === "use-preserved") {
    collection[index] = {
      ...structuredClone(conflict.preservedVersion),
      updatedAt: nowIso()
    };
  } else if (action === "merge-texts") {
    const merged = { ...collection[index] };
    for (const field of CONFLICT_TEXT_FIELDS[conflict.collection] || []) {
      merged[field] = mergeTextValues(merged[field], conflict.preservedVersion?.[field]);
    }
    if (conflict.collection === "events") merged.details = composeEventDetails(merged);
    merged.updatedAt = nowIso();
    collection[index] = merged;
  }
  state.conflicts = state.conflicts.filter((item) => item.id !== conflictId);
  return normalizeState(state);
}

function sameContent(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function mergeCollection(localItems = [], remoteItems = [], collection, conflicts) {
  const merged = new Map();
  for (const item of localItems) merged.set(item.id, structuredClone(item));
  for (const remote of remoteItems) {
    const local = merged.get(remote.id);
    if (!local) {
      merged.set(remote.id, structuredClone(remote));
      continue;
    }
    if (sameContent(local, remote)) continue;
    const localTime = Date.parse(local.updatedAt || local.createdAt || 0);
    const remoteTime = Date.parse(remote.updatedAt || remote.createdAt || 0);
    const winner = remoteTime > localTime ? remote : local;
    const loser = winner === remote ? local : remote;
    merged.set(remote.id, structuredClone(winner));
    conflicts.push({
      id: uid("conflito"),
      collection,
      recordId: remote.id,
      detectedAt: nowIso(),
      keptUpdatedAt: winner.updatedAt || winner.createdAt || null,
      preservedVersion: structuredClone(loser),
      message: "Versões diferentes do mesmo registro foram encontradas. A mais recente ficou ativa e a outra foi preservada para revisão."
    });
  }
  return [...merged.values()];
}

export function mergeStates(localInput, remoteInput) {
  const local = normalizeState(localInput);
  const remote = normalizeState(remoteInput);
  if (local.vaultId && remote.vaultId && local.vaultId !== remote.vaultId) {
    throw new VaultSyncError(
      "vault-identity-mismatch",
      "Os aparelhos estão com cofres diferentes. A mesclagem foi interrompida para não misturar bases."
    );
  }
  const conflicts = [...new Map(
    [...(local.conflicts || []), ...(remote.conflicts || [])].map((conflict) => [conflict.id, structuredClone(conflict)])
  ).values()];
  const merged = {
    ...structuredClone(local),
    schema: Math.max(2, local.schema || 1, remote.schema || 1),
    vaultId: remote.vaultId || local.vaultId || null,
    createdAt: [local.createdAt, remote.createdAt].filter(Boolean).sort()[0] || nowIso(),
    updatedAt: nowIso(),
    revision: Math.max(local.revision || 1, remote.revision || 1) + 1,
    lastBackupAt: [local.lastBackupAt, remote.lastBackupAt].filter(Boolean).sort().at(-1) || null,
    lastSyncAt: [local.lastSyncAt, remote.lastSyncAt].filter(Boolean).sort().at(-1) || null,
    lastSyncRevision: null,
    students: mergeCollection(local.students, remote.students, "students", conflicts),
    events: mergeCollection(local.events, remote.events, "events", conflicts),
    attendance: mergeCollection(local.attendance, remote.attendance, "attendance", conflicts),
    grades: mergeCollection(local.grades, remote.grades, "grades", conflicts),
    conflicts
  };
  return normalizeState(merged);
}


function cloneVaultSession(session) {
  return session ? structuredClone(session) : null;
}

function remoteFileVersion(file) {
  return [file?.id || "", file?.version || "", file?.modifiedTime || "", file?.size || ""].join("|");
}

function syncSummary(state) {
  return {
    students: activeItems(state.students).length,
    events: activeItems(state.events).length,
    attendance: activeItems(state.attendance).length,
    grades: activeItems(state.grades).length,
    conflicts: (state.conflicts || []).length
  };
}

export async function synchronizeVault({
  mode = "sync",
  localState = null,
  localSession = null,
  password,
  pairedVaultId = null,
  drive,
  maxAttempts = 3,
  onPhase = null
} = {}) {
  if (!drive?.listFiles || !drive?.download || !drive?.upload) {
    throw new VaultSyncError("drive-adapter-missing", "A sincronização não foi configurada corretamente.");
  }
  if (!password) throw new VaultSyncError("password-missing", "Abra o cofre antes de sincronizar.");
  if (mode === "sync" && (!localState || !localSession)) {
    throw new VaultSyncError("vault-locked", "Abra o cofre antes de sincronizar.");
  }

  const phase = (name) => {
    if (typeof onPhase === "function") onPhase(name);
  };

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    phase("listando");
    const files = await drive.listFiles();
    if (!Array.isArray(files)) {
      throw new VaultSyncError("drive-list-invalid", "O Drive devolveu uma lista inválida. Nada foi enviado.");
    }
    if (files.length > 1) {
      throw new VaultSyncError(
        "multiple-remote-vaults",
        "Foram encontrados mais de um arquivo de cofre no Drive. A sincronização parou para não escolher o arquivo errado."
      );
    }

    if (files.length === 0) {
      if (mode === "entry") {
        throw new VaultSyncError(
          "remote-vault-not-found",
          "Nenhum cofre foi encontrado nesta conta do Drive. Confira se escolheu sua conta pessoal e o mesmo Client ID do primeiro aparelho. Nada foi criado."
        );
      }
      if (pairedVaultId) {
        throw new VaultSyncError(
          "paired-namespace-empty",
          "Este aparelho já estava pareado, mas o Drive autorizado apareceu vazio. Provavelmente foi escolhida outra conta Google ou outro Client ID. Nada foi criado."
        );
      }
      const candidate = normalizeState(localState);
      if (!candidate.vaultId) candidate.vaultId = uid("cofre");
      const candidateSession = cloneVaultSession(localSession);
      candidateSession.vaultId = candidate.vaultId;
      const syncedAt = nowIso();
      candidate.lastSyncAt = syncedAt;
      candidate.lastSyncRevision = candidate.revision;
      candidate.lastBackupAt = syncedAt;
      const envelope = await encryptStateWithSession(candidateSession, candidate);
      phase("enviando");
      const remoteFile = await drive.upload(envelope, null, {
        vaultId: candidate.vaultId,
        appVersion: APP_VERSION
      });
      phase("conferindo");
      const after = await drive.listFiles();
      if (after.length !== 1) {
        throw new VaultSyncError(
          "remote-verification-failed",
          "O envio terminou, mas a conferência encontrou uma quantidade inesperada de arquivos no Drive. Não sincronize de novo antes de revisar."
        );
      }
      return {
        state: candidate,
        session: candidateSession,
        envelope,
        remoteFile: remoteFile || after[0],
        action: "created",
        attempts: attempt,
        summary: syncSummary(candidate)
      };
    }

    const remoteFile = files[0];
    const versionBefore = remoteFileVersion(remoteFile);
    phase("baixando");
    const remoteEnvelope = await drive.download(remoteFile);
    if (!remoteEnvelope || remoteEnvelope.format !== VAULT_FORMAT) {
      throw new VaultSyncError("remote-envelope-invalid", "O arquivo encontrado no Drive não é um cofre válido. Nada foi enviado.");
    }

    let unlocked;
    try {
      unlocked = await unlockVaultEnvelope(password, remoteEnvelope);
    } catch {
      throw new VaultSyncError(
        "remote-password-mismatch",
        "A senha deste aparelho não abriu o cofre do Drive. Confira a senha do primeiro aparelho. Nada foi enviado."
      );
    }

    const explicitRemoteVaultId = remoteEnvelope.vaultId || unlocked.state.vaultId || remoteFile.appProperties?.vaultId || null;
    if (pairedVaultId && explicitRemoteVaultId && pairedVaultId !== explicitRemoteVaultId) {
      throw new VaultSyncError(
        "paired-namespace-mismatch",
        "O cofre encontrado no Drive não é o cofre pareado com este aparelho. Confira a conta Google pessoal e o Client ID. Nada foi enviado."
      );
    }
    if (mode === "sync" && localState?.vaultId && explicitRemoteVaultId && localState.vaultId !== explicitRemoteVaultId) {
      throw new VaultSyncError(
        "vault-identity-mismatch",
        "Este aparelho e o Drive estão com cofres diferentes. A sincronização parou para não misturar bases."
      );
    }
    if (mode === "sync" && remoteEnvelope.version < 2 && localSession?.kind === "v2") {
      throw new VaultSyncError(
        "legacy-remote-downgrade",
        "A cópia do Drive é antiga e sem chave de recuperação. A sincronização parou para não rebaixar o cofre deste aparelho."
      );
    }

    const remoteVaultId = explicitRemoteVaultId || pairedVaultId || localState?.vaultId || uid("cofre");
    const remoteState = normalizeState(unlocked.state);
    remoteState.vaultId = remoteVaultId;
    const candidateSession = cloneVaultSession(unlocked.session);
    candidateSession.vaultId = remoteVaultId;

    phase("mesclando");
    const candidate = mode === "entry"
      ? remoteState
      : mergeStates(localState, remoteState);
    candidate.vaultId = remoteVaultId;
    const syncedAt = nowIso();
    candidate.lastSyncAt = syncedAt;
    candidate.lastSyncRevision = candidate.revision;
    candidate.lastBackupAt = syncedAt;
    const envelope = await encryptStateWithSession(candidateSession, candidate);

    const needsUpload = mode === "sync"
      || !remoteEnvelope.vaultId
      || remoteFile.appProperties?.vaultId !== remoteVaultId;

    if (!needsUpload) {
      return {
        state: candidate,
        session: candidateSession,
        envelope,
        remoteFile,
        action: "entered",
        attempts: attempt,
        summary: syncSummary(candidate)
      };
    }

    phase("conferindo-versao");
    const latest = await drive.listFiles();
    if (latest.length > 1) {
      throw new VaultSyncError(
        "multiple-remote-vaults",
        "Apareceu mais de um arquivo de cofre no Drive durante a sincronização. Nada foi sobrescrito."
      );
    }
    if (latest.length !== 1 || remoteFileVersion(latest[0]) !== versionBefore) {
      if (attempt < maxAttempts) continue;
      throw new VaultSyncError(
        "concurrent-remote-change",
        "O cofre do Drive mudou durante a sincronização. Tente novamente para mesclar a versão mais recente."
      );
    }

    phase("enviando");
    const uploadedFile = await drive.upload(envelope, remoteFile, {
      vaultId: remoteVaultId,
      appVersion: APP_VERSION
    });

    phase("conferindo");
    const after = await drive.listFiles();
    if (after.length !== 1 || after[0].id !== remoteFile.id) {
      throw new VaultSyncError(
        "remote-verification-failed",
        "O envio terminou, mas a conferência do Drive não confirmou um único arquivo de cofre. Revise antes de sincronizar de novo."
      );
    }
    if (after[0].appProperties?.vaultId && after[0].appProperties.vaultId !== remoteVaultId) {
      throw new VaultSyncError(
        "remote-verification-failed",
        "O arquivo conferido no Drive não tem a identidade esperada do cofre. Revise antes de sincronizar de novo."
      );
    }

    return {
      state: candidate,
      session: candidateSession,
      envelope,
      remoteFile: uploadedFile || after[0],
      action: mode === "entry" ? "entered" : "synchronized",
      attempts: attempt,
      summary: syncSummary(candidate)
    };
  }

  throw new VaultSyncError(
    "concurrent-remote-change",
    "O cofre do Drive mudou várias vezes durante a sincronização. Tente novamente em alguns instantes."
  );
}

export function welcomingTemplate(type) {
  if (!["contato-responsavel", "busca-ativa"].includes(type)) return null;
  return {
    title: type === "busca-ativa" ? "Busca ativa acolhedora" : "Contato acolhedor com responsável",
    fact: "Contato iniciado por [canal] sobre [motivo observável, sem juízo de valor]. Ponto positivo recente: [registrar um avanço concreto].",
    report: "Responsável relatou: [registrar com as palavras dele]. Pergunta aberta feita: o que pode estar dificultando e como a escola pode apoiar?",
    tutorReading: "Hipótese de cuidado: [o que pode estar dificultando e que apoio a escola pode oferecer].",
    nextStep: "Combinado viável: [ação], responsável [nome], retorno em [data]."
  };
}

export function buildDaySummary(state, referenceDate = new Date()) {
  const alerts = computeAlerts(state, referenceDate);
  const today = todayIso(referenceDate);
  const studentName = new Map(activeItems(state.students).map((student) => [student.id, student.name]));
  const open = activeItems(state.events)
    .filter((event) => ["aberto", "agendado", "aguardando-retorno"].includes(event.status))
    .sort((a, b) => (a.dueDate || a.date).localeCompare(b.dueDate || b.date));
  const lines = [
    `Tutoria PEI, pendências em ${formatDate(today)}`,
    "",
    `Alertas de cuidado: ${alerts.length}`,
    ...alerts.map((alert) => `- ${alert.title}: ${alert.message}`),
    "",
    `Combinados e retornos em aberto: ${open.length}`,
    ...open.map((event) => `- ${studentName.get(event.studentId) || "Tutorado"}: ${event.title}${event.dueDate ? `, prazo ${formatDate(event.dueDate)}` : ""}`),
    "",
    `Conflitos para revisar: ${(state.conflicts || []).length}`,
    `Último backup: ${state.lastBackupAt ? new Date(state.lastBackupAt).toLocaleString("pt-BR") : "ainda não feito"}`,
    "",
    "Resumo gerado localmente a partir de dados fictícios neste protótipo."
  ];
  return lines.join("\n");
}

export function cleanedCycleState(state) {
  const clean = emptyState(state.deviceId || uid("aparelho"));
  clean.vaultId = state.vaultId || clean.vaultId;
  clean.createdAt = state.createdAt || clean.createdAt;
  clean.revision = (state.revision || 1) + 1;
  clean.lastBackupAt = nowIso();
  clean.lastSyncAt = null;
  clean.lastSyncRevision = null;
  return clean;
}

export function formatDate(value) {
  if (!value) return "sem data";
  const text = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return "data inválida";
  const date = new Date(`${text}T12:00:00`);
  if (Number.isNaN(date.getTime())) return "data inválida";
  return date.toLocaleDateString("pt-BR");
}

export function touchState(state) {
  state.updatedAt = nowIso();
  state.revision = (state.revision || 1) + 1;
  return state;
}
