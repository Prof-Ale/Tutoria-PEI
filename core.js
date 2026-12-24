export const APP_VERSION = "0.2.9";

export const FIAP_SUBJECTS_EF = [
  "Arte", "Ciências", "Educação Financeira", "Educação Física", "Eletivas",
  "Esporte Música e Arte", "Geografia", "História", "Inglês", "Língua Portuguesa",
  "Matemática", "Orientação de Estudos LP", "Orientação de Estudos Mat",
  "Práticas Experimentais", "Projeto de Vida", "Redação e Leitura", "Robótica", "Tecnologia"
];

export const FIAP_SUBJECTS_EM = [
  "Arte", "Biologia", "Educação Financeira", "Educação Física", "Eletivas",
  "Esporte Música e Arte", "Filosofia", "Física", "Geografia", "História", "Inglês",
  "Língua Portuguesa", "Matemática", "Orientação de Estudos LP", "Orientação de Estudos Mat",
  "Práticas Experimentais", "Projeto de Vida", "Química", "Redação e Leitura", "Robótica", "Sociologia"
];

export const FIAP_CAUSES = [
  "Dificuldade em expressar-se oralmente ou por escrito de forma clara.",
  "Dificuldade em leitura e interpretação de textos.",
  "Dificuldade em compreender, desenvolver e interpretar operações matemáticas e raciocínio lógico.",
  "Dificuldade na construção de conceitos.",
  "Dificuldade no relacionamento de ideias.",
  "Dificuldade em desenvolver habilidades de resumir e sintetizar, selecionando informações.",
  "Dificuldade em leitura, interpretação e construção de dados em tabelas e gráficos.",
  "Dificuldade em se expressar e se comunicar utilizando diferentes linguagens.",
  "Dificuldade em cooperar e participar de projetos interdisciplinares/coletivos.",
  "Não realiza as atividades propostas.",
  "Falta em dias de avaliações e não busca fazer em outros momentos.",
  "Não cumpre normas internas ou combinados.",
  "Falta de concentração e atenção.",
  "Não realiza as atividades das plataformas em sua totalidade.",
  "Frequência insuficiente.",
  "Dificuldade em desenvolver habilidades socioemocionais."
];

export const FIAP_PROVIDENCES = [
  "Criar hábito de estudos em casa e realizar as tarefas.",
  "Regularidade na frequência.",
  "Compensação de ausências.",
  "Efetiva participação durante as aulas.",
  "Nivelamento, recuperação de habilidades anteriores.",
  "Orientação de estudos individualizada.",
  "Metodologia adaptada.",
  "Criar hábito de leitura.",
  "Respeitar as normas de convivência.",
  "Convocação dos responsáveis para reunião individualizada.",
  "Busca ativa.",
  "Colocar todas as atividades das plataformas em dia.",
  "Encaminhamento ao Conselho Tutelar."
];

export function defaultDocumentConfig() {
  return {
    schoolName: "Escola a definir",
    tutorName: "Prof. Alê",
    subjectsEF: [...FIAP_SUBJECTS_EF],
    subjectsEM: [...FIAP_SUBJECTS_EM],
    updatedAt: ""
  };
}

function normalizeSubjectList(value, fallback) {
  const list = Array.isArray(value)
    ? value.map((item) => String(item || "").trim()).filter(Boolean)
    : String(value || "").split(/\n|;/).map((item) => item.trim()).filter(Boolean);
  const unique = [...new Map(list.map((item) => [item.toLocaleLowerCase("pt-BR"), item])).values()];
  return unique.length ? unique : [...fallback];
}

export function normalizeDocumentConfig(config = {}) {
  const defaults = defaultDocumentConfig();
  const source = config && typeof config === "object" ? config : {};
  return {
    schoolName: String(source.schoolName || defaults.schoolName).trim() || defaults.schoolName,
    tutorName: String(source.tutorName || defaults.tutorName).trim() || defaults.tutorName,
    subjectsEF: normalizeSubjectList(source.subjectsEF, defaults.subjectsEF),
    subjectsEM: normalizeSubjectList(source.subjectsEM, defaults.subjectsEM),
    updatedAt: String(source.updatedAt || "")
  };
}

function normalizeFiapMarks(value, validKeys) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const normalized = {};
  for (const key of validKeys) {
    const raw = source[key] ?? source[String(key)] ?? [];
    const terms = [...new Set((Array.isArray(raw) ? raw : [raw])
      .map((term) => Number(term))
      .filter((term) => [1, 2, 3, 4].includes(term)))].sort((a, b) => a - b);
    if (terms.length) normalized[String(key)] = terms;
  }
  return normalized;
}

export function normalizeStudentFiap(fiap = {}, student = {}) {
  const source = fiap && typeof fiap === "object" ? fiap : {};
  const inferredStage = /EM|médio|serie|série/i.test(String(student.className || "")) ? "EM" : "EF";
  return {
    stage: source.stage === "EM" || source.stage === "EF" ? source.stage : inferredStage,
    number: String(source.number ?? student.number ?? "").trim(),
    finalConcept: String(source.finalConcept || "").trim(),
    observations: String(source.observations || "").trim(),
    causes: normalizeFiapMarks(source.causes, FIAP_CAUSES.map((_, index) => index + 1)),
    providences: normalizeFiapMarks(
      source.providences,
      FIAP_PROVIDENCES.map((_, index) => String.fromCharCode(65 + index))
    )
  };
}
export const VAULT_FORMAT = "tutoria-pei-vault";
export const VAULT_VERSION = 2;
export const PBKDF2_ITERATIONS = 600000;
export const MAX_ENVELOPE_BYTES = 25 * 1024 * 1024;
const MIN_PBKDF2_ITERATIONS = 100000;
const MAX_PBKDF2_ITERATIONS = 2000000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function uid(prefix = "id") {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${globalThis.crypto.randomUUID()}`;
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${prefix}-${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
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

async function wrapDataKey(rawDataKey, credential, salt, iterations = PBKDF2_ITERATIONS) {
  const wrappingKey = await deriveKey(credential, salt, iterations);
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

export function normalizeVaultPassword(password = "") {
  return String(password).normalize("NFC");
}

function passwordCandidates(password) {
  const exact = String(password || "");
  return [...new Set([exact, exact.normalize("NFC"), exact.normalize("NFD")])].filter(Boolean);
}

function assertPassword(password) {
  if (!password || normalizeVaultPassword(password).length < 8) {
    throw new Error("A senha do cofre precisa ter pelo menos 8 caracteres.");
  }
  return normalizeVaultPassword(password);
}

function base64ByteLength(value) {
  if (typeof value !== "string" || !value || value.length % 4 !== 0) return -1;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return -1;
  try { return base64ToBytes(value).length; } catch { return -1; }
}

function validateKdf(kdf, { required = true } = {}) {
  if (!kdf && !required) return;
  if (!kdf || kdf.name !== "PBKDF2" || kdf.hash !== "SHA-256"
    || !Number.isInteger(kdf.iterations)
    || kdf.iterations < MIN_PBKDF2_ITERATIONS
    || kdf.iterations > MAX_PBKDF2_ITERATIONS
    || base64ByteLength(kdf.salt) !== 16) {
    throw new Error("Arquivo de cofre inválido: parâmetros de derivação fora da faixa segura. Nada foi aberto.");
  }
}

function validateWrap(wrap, { required = true } = {}) {
  if (!wrap && !required) return;
  if (!wrap || base64ByteLength(wrap.iv) !== 12 || base64ByteLength(wrap.ciphertext) !== 48) {
    throw new Error("Arquivo de cofre inválido: parâmetros de proteção fora do formato esperado. Nada foi aberto.");
  }
}

export function validateVaultEnvelope(envelope, { byteLength = null } = {}) {
  const measured = byteLength ?? (() => {
    try { return encoder.encode(JSON.stringify(envelope)).length; } catch { return MAX_ENVELOPE_BYTES + 1; }
  })();
  if (measured > MAX_ENVELOPE_BYTES) {
    throw new Error("Arquivo de cofre grande demais para abrir com segurança. Confira se escolheu o backup certo. Nada foi aberto.");
  }
  if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)
    || envelope.format !== VAULT_FORMAT
    || ![1, 2].includes(envelope.version)
    || (envelope.vaultId !== null && envelope.vaultId !== undefined
      && (typeof envelope.vaultId !== "string" || envelope.vaultId.length > 200))
    || !Number.isInteger(envelope.revision) || envelope.revision < 1 || envelope.revision > 1000000000
    || typeof envelope.updatedAt !== "string" || Number.isNaN(Date.parse(envelope.updatedAt))
    || envelope.cipher?.name !== "AES-GCM"
    || base64ByteLength(envelope.cipher?.iv) !== 12
    || base64ByteLength(envelope.ciphertext) < 17) {
    throw new Error("Arquivo de cofre inválido: parâmetros fora do formato esperado. Nada foi aberto.");
  }
  validateKdf(envelope.kdf);
  if (envelope.version >= 2) {
    validateKdf(envelope.recoveryKdf, { required: Boolean(envelope.wraps?.recovery) });
    validateWrap(envelope.wraps?.password);
    validateWrap(envelope.wraps?.recovery, { required: false });
  }
  return { valid: true, byteLength: measured };
}

export function vaultEnvelopeDiagnostic(envelope) {
  if (!envelope || typeof envelope !== "object") {
    return { valid: false, code: "sem código", version: null, revision: null, updatedAt: null, hasRecovery: false };
  }
  let valid = false;
  try { valid = validateVaultEnvelope(envelope).valid; } catch { valid = false; }
  return {
    valid,
    code: vaultCode(envelope.vaultId || ""),
    version: Number.isFinite(Number(envelope.version)) ? Number(envelope.version) : null,
    revision: Number.isFinite(Number(envelope.revision)) ? Number(envelope.revision) : null,
    updatedAt: typeof envelope.updatedAt === "string" ? envelope.updatedAt : null,
    hasRecovery: Boolean(envelope.wraps?.recovery)
  };
}

function envelopeAdditionalData(metadata) {
  return encoder.encode(JSON.stringify([
    VAULT_FORMAT,
    metadata.version,
    metadata.vaultId || null,
    metadata.revision,
    metadata.updatedAt
  ]));
}

async function encryptWithDataKey(rawDataKey, state, metadata = null) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await importDataKey(rawDataKey);
  const params = { name: "AES-GCM", iv };
  if (metadata) params.additionalData = envelopeAdditionalData(metadata);
  const ciphertext = await globalThis.crypto.subtle.encrypt(
    params,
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
  const params = { name: "AES-GCM", iv: base64ToBytes(envelope.cipher.iv) };
  if (envelope.aad === 1) params.additionalData = envelopeAdditionalData(envelope);
  const plaintext = await globalThis.crypto.subtle.decrypt(
    params,
    key,
    base64ToBytes(envelope.ciphertext)
  );
  return normalizeState(JSON.parse(decoder.decode(plaintext)));
}

export async function createVault(passwordInput, inputState) {
  const password = assertPassword(passwordInput);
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
    passwordIterations: PBKDF2_ITERATIONS,
    recoveryIterations: PBKDF2_ITERATIONS,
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
    const password = assertPassword(newPassword || session.password);
    const salt = newPassword ? globalThis.crypto.getRandomValues(new Uint8Array(16)) : base64ToBytes(session.salt);
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(password, salt);
    const metadata = {
      version: 1,
      vaultId: state.vaultId || session.vaultId || null,
      updatedAt: state.updatedAt || nowIso(),
      revision: state.revision || 1
    };
    const ciphertext = await globalThis.crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: envelopeAdditionalData(metadata) },
      key,
      encoder.encode(JSON.stringify(state))
    );
    session.password = password;
    session.salt = bytesToBase64(salt);
    session.passwordIterations = PBKDF2_ITERATIONS;
    return {
      format: VAULT_FORMAT,
      version: 1,
      aad: 1,
      vaultId: metadata.vaultId,
      kdf: { name: "PBKDF2", hash: "SHA-256", iterations: PBKDF2_ITERATIONS, salt: session.salt },
      cipher: { name: "AES-GCM", iv: bytesToBase64(iv) },
      ciphertext: bytesToBase64(new Uint8Array(ciphertext)),
      updatedAt: metadata.updatedAt,
      revision: metadata.revision
    };
  }
  if (newPassword) {
    newPassword = assertPassword(newPassword);
    const passwordSalt = globalThis.crypto.getRandomValues(new Uint8Array(16));
    session.password = newPassword;
    session.passwordSalt = bytesToBase64(passwordSalt);
    session.passwordWrap = await wrapDataKey(session.rawDataKey, newPassword, passwordSalt);
    session.passwordIterations = PBKDF2_ITERATIONS;
  }
  const metadata = {
    version: VAULT_VERSION,
    vaultId: state.vaultId || session.vaultId || null,
    updatedAt: state.updatedAt || nowIso(),
    revision: state.revision || 1
  };
  const encrypted = await encryptWithDataKey(session.rawDataKey, state, metadata);
  return {
    format: VAULT_FORMAT,
    version: VAULT_VERSION,
    aad: 1,
    vaultId: metadata.vaultId,
    kdf: {
      name: "PBKDF2",
      hash: "SHA-256",
      iterations: session.passwordIterations || PBKDF2_ITERATIONS,
      salt: session.passwordSalt
    },
    recoveryKdf: {
      name: "PBKDF2",
      hash: "SHA-256",
      iterations: session.recoveryIterations || PBKDF2_ITERATIONS,
      salt: session.recoverySalt
    },
    wraps: {
      password: structuredClone(session.passwordWrap),
      recovery: structuredClone(session.recoveryWrap)
    },
    ...encrypted,
    updatedAt: metadata.updatedAt,
    revision: metadata.revision
  };
}

export async function unlockVaultEnvelope(password, envelope) {
  validateVaultEnvelope(envelope);
  let lastError = null;
  for (const candidate of passwordCandidates(password)) {
    try {
      if (envelope.version >= 2 && envelope.wraps?.password) {
        const rawDataKey = await unwrapDataKey(
          candidate,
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
            password: normalizeVaultPassword(candidate),
            rawDataKey,
            passwordSalt: envelope.kdf.salt,
            recoverySalt: envelope.recoveryKdf?.salt || null,
            passwordIterations: envelope.kdf.iterations,
            recoveryIterations: envelope.recoveryKdf?.iterations || PBKDF2_ITERATIONS,
            passwordWrap: structuredClone(envelope.wraps.password),
            recoveryWrap: structuredClone(envelope.wraps.recovery),
            hasRecovery: Boolean(envelope.wraps.recovery)
          }
        };
      }
      const salt = base64ToBytes(envelope.kdf.salt);
      const key = await deriveKey(candidate, salt, envelope.kdf.iterations);
      const params = { name: "AES-GCM", iv: base64ToBytes(envelope.cipher.iv) };
      if (envelope.aad === 1) params.additionalData = envelopeAdditionalData(envelope);
      const plaintext = await globalThis.crypto.subtle.decrypt(
        params,
        key,
        base64ToBytes(envelope.ciphertext)
      );
      const state = normalizeState(JSON.parse(decoder.decode(plaintext)));
      return {
        state,
        session: {
          kind: "legacy",
          vaultId: envelope.vaultId || state.vaultId || null,
          password: candidate,
          salt: envelope.kdf.salt,
          passwordIterations: envelope.kdf.iterations,
          hasRecovery: false
        }
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error("Senha incorreta ou cofre danificado.", { cause: lastError });
}

export async function recoverVaultEnvelope(recoveryKeyInput, envelope) {
  validateVaultEnvelope(envelope);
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
        passwordIterations: envelope.kdf.iterations,
        recoveryIterations: envelope.recoveryKdf.iterations,
        passwordWrap: structuredClone(envelope.wraps.password),
        recoveryWrap: structuredClone(envelope.wraps.recovery),
        hasRecovery: true,
        recovered: true
      }
    };
  } catch (error) {
    if (error.message?.includes("Chave de recuperação") || error.message?.includes("inválido")) throw error;
    throw new Error("Chave de recuperação incorreta ou cofre danificado.");
  }
}

export async function rotateVaultCredentials(inputState, newPasswordInput) {
  const password = assertPassword(newPasswordInput);
  const state = normalizeState(structuredClone(inputState));
  if (!state.vaultId) state.vaultId = uid("cofre");
  state.credentialEpoch = {
    seq: (Number(state.credentialEpoch?.seq) || 0) + 1,
    rotatedAt: nowIso()
  };
  state.revision = Math.max(1, Number(state.revision || 1)) + 1;
  state.updatedAt = state.credentialEpoch.rotatedAt;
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
    passwordIterations: PBKDF2_ITERATIONS,
    recoveryIterations: PBKDF2_ITERATIONS,
    passwordWrap: await wrapDataKey(rawDataKey, password, passwordSalt),
    recoveryWrap: await wrapDataKey(rawDataKey, recoveryKey, recoverySalt),
    hasRecovery: true
  };
  const envelope = await encryptStateWithSession(session, state);
  return { envelope, recoveryKey, session, state };
}

export async function encryptState(passwordInput, state, existingSaltBase64 = null) {
  const password = existingSaltBase64 ? passwordInput : assertPassword(passwordInput);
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
    schema: 5,
    vaultId: uid("cofre"),
    createdAt: now,
    updatedAt: now,
    revision: 1,
    deviceId,
    lastBackupAt: null,
    lastSyncAt: null,
    lastSyncRevision: null,
    cycleEpoch: { id: uid("ciclo"), seq: 0, startedAt: now },
    credentialEpoch: { seq: 0, rotatedAt: null },
    resolvedConflicts: [],
    quarantineCount: 0,
    students: [],
    events: [],
    attendance: [],
    grades: [],
    conflicts: [],
    exportHistory: [],
    documentConfig: defaultDocumentConfig()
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

function textField(value) {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function normalizeRecordBase(record) {
  const normalized = { ...record };
  normalized.id = String(record.id);
  for (const field of ["createdAt", "updatedAt", "deletedAt", "cycleEpochId"]) {
    if (normalized[field] !== null && normalized[field] !== undefined) {
      normalized[field] = textField(normalized[field]) || null;
    }
  }
  return normalized;
}

function normalizeStudent(student = {}) {
  const normalized = normalizeRecordBase({
    guardianPreferredChannel: "",
    guardianPhoneUpdatedAt: "",
    ...student
  });
  for (const field of [
    "name", "className", "birthDate", "guardianName", "guardianRelation", "guardianPhone",
    "guardianPreferredChannel", "guardianPhoneUpdatedAt", "guardianEmail", "address",
    "dream", "lifeProject", "strengths", "attentionPoints", "protagonism", "carePlan", "notes"
  ]) normalized[field] = textField(normalized[field]);
  normalized.fiap = normalizeStudentFiap(student.fiap, normalized);
  return normalized;
}

export function normalizeEvent(event = {}) {
  const source = event && typeof event === "object" ? event : {};
  const normalized = normalizeRecordBase({
    fact: "",
    report: "",
    tutorReading: "",
    nextStep: "",
    legacyDetails: "",
    ...source
  });
  for (const field of [
    "studentId", "type", "date", "title", "fact", "report", "tutorReading", "nextStep",
    "details", "legacyDetails", "visibility", "status", "dueDate"
  ]) normalized[field] = textField(normalized[field]);
  const composed = composeEventDetails(normalized);
  const originalDetails = String(source.details || "").trim();
  const hasStructuredText = [normalized.fact, normalized.report, normalized.tutorReading, normalized.nextStep]
    .some((text) => String(text || "").trim());
  if (hasStructuredText && originalDetails && originalDetails !== composed && !normalized.legacyDetails) {
    normalized.legacyDetails = originalDetails;
  }
  normalized.details = composed;
  return normalized;
}

function normalizeAttendance(record = {}) {
  const normalized = normalizeRecordBase({ ...record });
  for (const field of ["studentId", "date", "status", "note"]) normalized[field] = textField(normalized[field]);
  return normalized;
}

function normalizeGrade(record = {}) {
  const normalized = normalizeRecordBase({ ...record });
  for (const field of ["studentId", "subject", "term", "note"]) normalized[field] = textField(normalized[field]);
  if (typeof normalized.value !== "number" && typeof normalized.value !== "string") normalized.value = "";
  return normalized;
}

function normalizeConflict(conflict = {}) {
  const normalized = { ...conflict };
  normalized.id = String(conflict.id || "");
  normalized.collection = textField(conflict.collection);
  normalized.recordId = textField(conflict.recordId);
  normalized.detectedAt = textField(conflict.detectedAt);
  normalized.cycleEpochId = textField(conflict.cycleEpochId) || null;
  if (normalized.preservedVersion && typeof normalized.preservedVersion === "object") {
    if (normalized.collection === "events") {
      normalized.preservedVersion = normalizeEvent(normalized.preservedVersion);
    } else if (normalized.collection === "students") {
      normalized.preservedVersion = normalizeStudent(normalized.preservedVersion);
    } else if (normalized.collection === "attendance") {
      normalized.preservedVersion = normalizeAttendance(normalized.preservedVersion);
    } else if (normalized.collection === "grades") {
      normalized.preservedVersion = normalizeGrade(normalized.preservedVersion);
    } else {
      normalized.preservedVersion = structuredClone(normalized.preservedVersion);
    }
  }
  return normalized;
}

function normalizeCycleEpoch(epoch, fallbackStartedAt) {
  const source = epoch && typeof epoch === "object" ? epoch : {};
  return {
    id: typeof source.id === "string" && source.id ? source.id : "ciclo-inicial",
    seq: Number.isInteger(source.seq) && source.seq >= 0 ? source.seq : 0,
    startedAt: typeof source.startedAt === "string" && !Number.isNaN(Date.parse(source.startedAt))
      ? source.startedAt
      : (fallbackStartedAt || nowIso())
  };
}

function normalizeResolvedConflicts(value) {
  if (!Array.isArray(value)) return [];
  const byKey = new Map();
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const normalized = {
      conflictId: textField(item.conflictId),
      collection: textField(item.collection),
      recordId: textField(item.recordId),
      preservedFingerprint: textField(item.preservedFingerprint),
      resolvedAt: textField(item.resolvedAt) || nowIso(),
      action: textField(item.action)
    };
    if (!normalized.conflictId && !normalized.preservedFingerprint) continue;
    byKey.set(`${normalized.conflictId}|${normalized.collection}|${normalized.recordId}|${normalized.preservedFingerprint}`, normalized);
  }
  return [...byKey.values()];
}

function sanitizeCollection(value, normalizeItem, quarantine) {
  if (!Array.isArray(value)) {
    if (value !== undefined) quarantine.count += 1;
    return [];
  }
  const byId = new Map();
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)
      || typeof item.id !== "string" || !item.id) {
      quarantine.count += 1;
      continue;
    }
    const normalized = normalizeItem(item);
    const current = byId.get(normalized.id);
    if (current) {
      quarantine.count += 1;
      const currentTime = Date.parse(current.updatedAt || current.createdAt || 0) || 0;
      const nextTime = Date.parse(normalized.updatedAt || normalized.createdAt || 0) || 0;
      if (nextTime >= currentTime) byId.set(normalized.id, normalized);
    } else {
      byId.set(normalized.id, normalized);
    }
  }
  return [...byId.values()];
}

export function normalizeState(input = {}) {
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const base = emptyState(source.deviceId || uid("aparelho"));
  const state = { ...base, ...structuredClone(source) };
  state.schema = Math.max(5, Number(state.schema) || 1);
  state.vaultId = typeof state.vaultId === "string" && state.vaultId ? state.vaultId : null;
  state.createdAt = textField(state.createdAt) || base.createdAt;
  state.updatedAt = textField(state.updatedAt) || base.updatedAt;
  state.revision = Number.isInteger(state.revision) && state.revision >= 1 ? state.revision : 1;
  state.deviceId = textField(state.deviceId) || base.deviceId;
  state.lastSyncRevision = Number.isFinite(Number(state.lastSyncRevision)) && state.lastSyncRevision !== null
    ? Number(state.lastSyncRevision)
    : null;
  state.cycleEpoch = normalizeCycleEpoch(state.cycleEpoch, state.createdAt);
  state.credentialEpoch = {
    seq: Number.isInteger(state.credentialEpoch?.seq) && state.credentialEpoch.seq >= 0
      ? state.credentialEpoch.seq
      : 0,
    rotatedAt: textField(state.credentialEpoch?.rotatedAt) || null
  };
  state.resolvedConflicts = normalizeResolvedConflicts(state.resolvedConflicts);
  const quarantine = { count: Number.isInteger(state.quarantineCount) && state.quarantineCount > 0 ? state.quarantineCount : 0 };
  state.students = sanitizeCollection(state.students, normalizeStudent, quarantine);
  state.events = sanitizeCollection(state.events, normalizeEvent, quarantine);
  state.attendance = sanitizeCollection(state.attendance, normalizeAttendance, quarantine);
  state.grades = sanitizeCollection(state.grades, normalizeGrade, quarantine);
  state.conflicts = sanitizeCollection(state.conflicts, normalizeConflict, quarantine)
    .filter((conflict) => {
      const valid = ["students", "events", "attendance", "grades"].includes(conflict.collection)
        && conflict.recordId
        && conflict.preservedVersion
        && typeof conflict.preservedVersion === "object";
      if (!valid) quarantine.count += 1;
      return valid;
    });
  state.exportHistory = Array.isArray(state.exportHistory)
    ? state.exportHistory
      .filter((generation) => generation && typeof generation === "object")
      .map(normalizeExportGeneration)
    : [];
  state.documentConfig = normalizeDocumentConfig(state.documentConfig);
  state.quarantineCount = quarantine.count;
  return state;
}

export function assertImportCompatible(currentInput, importedInput) {
  const current = normalizeState(currentInput);
  const imported = normalizeState(importedInput);
  if (current.vaultId && imported.vaultId && current.vaultId !== imported.vaultId) {
    throw new Error("Este backup é de outro cofre. A importação parou para não misturar bases.");
  }
  if (imported.cycleEpoch.seq < current.cycleEpoch.seq) {
    throw new Error("Este backup é de um ciclo anterior ao ciclo limpo atual. A importação foi recusada para não ressuscitar tutorados e registros apagados.");
  }
  if (imported.cycleEpoch.seq === current.cycleEpoch.seq
    && current.cycleEpoch.seq > 0
    && imported.cycleEpoch.id !== current.cycleEpoch.id) {
    throw new Error("Este backup pertence a outra limpeza de ciclo. A importação foi recusada para não misturar ciclos.");
  }
  return true;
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

  students[0].fiap = {
    stage: "EF", number: "12", finalConcept: "Avanço consistente no fechamento fictício.",
    observations: "Observação fictícia da FIAP: manter rotina de leitura e checklist de materiais.",
    causes: { "2": [1, 2], "15": [2] },
    providences: { H: [1, 2], B: [2], K: [2] }
  };
  students[1].fiap = {
    stage: "EF", number: "18", finalConcept: "Em recomposição em Matemática, com avanço parcial fictício.",
    observations: "Observação fictícia da FIAP: acompanhar blocos curtos de estudo e plataformas.",
    causes: { "3": [1, 2], "10": [2], "14": [2] },
    providences: { A: [1, 2], E: [2], F: [2], L: [2] }
  };
  students[2].fiap = {
    stage: "EM", number: "7", finalConcept: "Desempenho consistente no fechamento fictício.",
    observations: "Observação fictícia da FIAP: manter calendário visível de avaliações.",
    causes: { "16": [1] },
    providences: { D: [1, 2], F: [1] }
  };
  students[3].fiap = {
    stage: "EF", number: "21", finalConcept: "Adaptação positiva no fechamento fictício.",
    observations: "Observação fictícia da FIAP: seguir com agenda visual e dupla de apoio.",
    causes: { "13": [1] },
    providences: { A: [1], D: [1, 2] }
  };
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
  state.grades.push(
    { id: uid("nota"), studentId: students[0].id, subject: "Matemática", term: "5º conceito", score: 7.8, absences: 9, note: "Conceito final fictício para homologar o documento de acompanhamento.", createdAt: now, updatedAt: now, deletedAt: null },
    { id: uid("nota"), studentId: students[1].id, subject: "Matemática", term: "5º conceito", score: 5.9, absences: 4, note: "Conceito final fictício, sem tratar como quinto bimestre.", createdAt: now, updatedAt: now, deletedAt: null }
  );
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
  for (const collection of ["students", "events", "attendance", "grades", "conflicts"]) {
    for (const item of state[collection]) item.cycleEpochId = state.cycleEpoch.id;
  }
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
          message: `${student.name}: ${grade.subject} com ${Number(grade.score).toLocaleString("pt-BR")} ${isFinalConceptTerm(grade.term) ? "no 5º conceito final" : `no ${grade.term}`}.`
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

export const DOCUMENT_BLOCKS = [
  "guardian",
  "fiap",
  "fe1",
  "acompanhamento",
  "attendance",
  "grades",
  "events",
  "collective"
];

export function isFinalConceptTerm(term = "") {
  return /5\s*º\s*conceito/i.test(String(term));
}

export function gradeTermOrder(term = "") {
  if (isFinalConceptTerm(term)) return 5;
  return termNumber(term) || 99;
}

function normalizeDocumentBlocks(blocks = {}) {
  const defaults = Object.fromEntries(DOCUMENT_BLOCKS.map((block) => [block, false]));
  return Object.fromEntries(DOCUMENT_BLOCKS.map((block) => [
    block,
    typeof blocks?.[block] === "boolean" ? blocks[block] : defaults[block]
  ]));
}

function normalizeDocumentOptions(options = {}) {
  const scope = options.scope === "individual" ? "individual" : "todos";
  const recipient = options.recipient === "tutor" ? "tutor" : "gestao";
  const format = options.format === "xlsx" ? "xlsx" : "pdf";
  const throughTerm = [1, 2, 3, 4, 5].includes(Number(options.throughTerm))
    ? Number(options.throughTerm)
    : 5;
  return {
    model: options.model === "fiap" ? "fiap" : "acompanhamento",
    scope,
    studentId: scope === "individual" ? String(options.studentId || "") : null,
    format,
    recipient,
    throughTerm,
    blocks: normalizeDocumentBlocks(options.blocks),
    includeGuardianPhone: Boolean(options.includeGuardianPhone && normalizeDocumentBlocks(options.blocks).guardian)
  };
}

function documentComparableKey(options) {
  const normalized = normalizeDocumentOptions(options);
  return JSON.stringify({
    model: normalized.model,
    scope: normalized.scope,
    studentId: normalized.studentId,
    recipient: normalized.recipient,
    throughTerm: normalized.throughTerm,
    blocks: normalized.blocks,
    includeGuardianPhone: normalized.includeGuardianPhone
  });
}

function normalizeExportGeneration(generation = {}) {
  const options = normalizeDocumentOptions(generation);
  return {
    id: String(generation.id || uid("geracao")),
    version: Math.max(1, Number(generation.version) || 1),
    generatedAt: String(generation.generatedAt || nowIso()),
    model: options.model,
    scope: options.scope,
    studentId: options.studentId,
    studentName: String(generation.studentName || ""),
    format: options.format,
    recipient: options.recipient,
    throughTerm: options.throughTerm,
    blocks: options.blocks,
    includeGuardianPhone: options.includeGuardianPhone,
    previousGenerationId: generation.previousGenerationId || null,
    previousVersion: generation.previousVersion ? Number(generation.previousVersion) : null,
    counts: generation.counts && typeof generation.counts === "object" ? structuredClone(generation.counts) : {},
    changes: generation.changes && typeof generation.changes === "object" ? structuredClone(generation.changes) : {},
    fingerprints: generation.fingerprints && typeof generation.fingerprints === "object"
      ? structuredClone(generation.fingerprints)
      : {},
    cycleEpochId: typeof generation.cycleEpochId === "string" ? generation.cycleEpochId : null,
    fileName: String(generation.fileName || "")
  };
}

function mergeExportHistory(localHistory = [], remoteHistory = []) {
  const merged = new Map();
  for (const generation of [...localHistory, ...remoteHistory].map(normalizeExportGeneration)) {
    const current = merged.get(generation.id);
    if (!current || generation.generatedAt >= current.generatedAt) {
      merged.set(generation.id, generation);
    }
  }
  return [...merged.values()].sort((a, b) =>
    a.version - b.version || a.generatedAt.localeCompare(b.generatedAt) || a.id.localeCompare(b.id)
  );
}

function stableDocumentValue(value) {
  if (Array.isArray(value)) return value.map(stableDocumentValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableDocumentValue(value[key])]));
  }
  return value;
}

function documentFingerprint(value) {
  const text = JSON.stringify(stableDocumentValue(value));
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function documentEvent(event, recipient) {
  const base = {
    id: event.id,
    studentId: event.studentId,
    type: event.type,
    date: event.date,
    title: event.title || "",
    fact: event.fact || "",
    report: event.report || "",
    nextStep: event.nextStep || "",
    status: event.status || "",
    dueDate: event.dueDate || "",
    visibility: event.visibility || "restrito",
    updatedAt: event.updatedAt || event.createdAt || ""
  };
  if (recipient === "tutor") {
    return {
      ...base,
      tutorReading: event.tutorReading || "",
      legacyDetails: event.legacyDetails || "",
      details: event.details || ""
    };
  }
  return base;
}

function gradeMatrix(grades, recipient) {
  const bySubject = new Map();
  for (const grade of grades) {
    const subject = String(grade.subject || "Componente não informado").trim();
    const key = subject.toLocaleLowerCase("pt-BR");
    if (!bySubject.has(key)) {
      bySubject.set(key, {
        subject,
        terms: { 1: null, 2: null, 3: null, 4: null, 5: null },
        absences: { 1: null, 2: null, 3: null, 4: null, 5: null },
        notes: {}
      });
    }
    const row = bySubject.get(key);
    const order = gradeTermOrder(grade.term);
    if (order < 1 || order > 5) continue;
    row.terms[order] = Number.isFinite(Number(grade.score)) ? Number(grade.score) : null;
    row.absences[order] = Number.isFinite(Number(grade.absences)) ? Number(grade.absences) : null;
    if (recipient === "tutor" && grade.note) row.notes[order] = grade.note;
  }
  return [...bySubject.values()].sort((a, b) => a.subject.localeCompare(b.subject, "pt-BR"));
}

function fiapGradeRows(state, student, options) {
  const config = normalizeDocumentConfig(state.documentConfig);
  const fiap = normalizeStudentFiap(student.fiap, student);
  const configured = fiap.stage === "EM" ? config.subjectsEM : config.subjectsEF;
  const grades = activeItems(state.grades)
    .filter((grade) => grade.studentId === student.id)
    .filter((grade) => gradeTermOrder(grade.term) <= options.throughTerm);
  const matrix = gradeMatrix(grades, options.recipient);
  const bySubject = new Map(matrix.map((row) => [row.subject.toLocaleLowerCase("pt-BR"), row]));
  const rows = configured.map((subject) => bySubject.get(subject.toLocaleLowerCase("pt-BR")) || {
    subject,
    terms: { 1: null, 2: null, 3: null, 4: null, 5: null },
    absences: { 1: null, 2: null, 3: null, 4: null, 5: null },
    notes: {}
  });
  for (const row of matrix) {
    if (!configured.some((subject) => subject.toLocaleLowerCase("pt-BR") === row.subject.toLocaleLowerCase("pt-BR"))) {
      rows.push(row);
    }
  }
  return rows;
}

function documentFiapPackage(state, student, options) {
  const config = normalizeDocumentConfig(state.documentConfig);
  const fiap = normalizeStudentFiap(student.fiap, student);
  return {
    schoolName: config.schoolName,
    tutorName: config.tutorName,
    stage: fiap.stage,
    stageLabel: fiap.stage === "EM" ? "Ensino Médio" : "Ensino Fundamental",
    number: fiap.number,
    finalConcept: fiap.finalConcept,
    observations: fiap.observations,
    causes: structuredClone(fiap.causes),
    providences: structuredClone(fiap.providences),
    causeItems: FIAP_CAUSES.map((text, index) => ({
      code: String(index + 1),
      text,
      terms: fiap.causes[String(index + 1)] || []
    })),
    providenceItems: FIAP_PROVIDENCES.map((text, index) => {
      const code = String.fromCharCode(65 + index);
      return { code, text, terms: fiap.providences[code] || [] };
    }),
    subjects: fiapGradeRows(state, student, options)
  };
}

function documentStudentPackage(state, student, options) {
  const recipient = options.recipient;
  const allAttendance = activeItems(state.attendance)
    .filter((item) => item.studentId === student.id)
    .sort((a, b) => a.date.localeCompare(b.date));
  const attendance = options.blocks.attendance ? allAttendance.map((item) => ({
    id: item.id,
    studentId: item.studentId,
    date: item.date,
    status: item.status || "",
    note: item.note || "",
    updatedAt: item.updatedAt || item.createdAt || ""
  })) : [];
  const permittedEvents = activeItems(state.events)
    .filter((event) => event.studentId === student.id && event.type !== "tutoria-coletiva")
    .filter((event) => recipient === "tutor" || event.visibility === "compartilhavel")
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.createdAt).localeCompare(String(b.createdAt)));
  const events = options.blocks.events ? permittedEvents.map((event) => documentEvent(event, recipient)) : [];
  const allGrades = activeItems(state.grades)
    .filter((grade) => grade.studentId === student.id)
    .filter((grade) => gradeTermOrder(grade.term) <= options.throughTerm)
    .sort((a, b) => a.subject.localeCompare(b.subject, "pt-BR") || gradeTermOrder(a.term) - gradeTermOrder(b.term));
  const grades = options.blocks.grades ? allGrades.map((grade) => ({
    id: grade.id,
    studentId: grade.studentId,
    subject: grade.subject || "",
    term: grade.term || "",
    termOrder: gradeTermOrder(grade.term),
    score: Number.isFinite(Number(grade.score)) ? Number(grade.score) : null,
    absences: Number.isFinite(Number(grade.absences)) ? Number(grade.absences) : null,
    note: recipient === "tutor" ? grade.note || "" : "",
    updatedAt: grade.updatedAt || grade.createdAt || ""
  })) : [];
  const attendanceCounts = {
    presente: allAttendance.filter((item) => item.status === "presente").length,
    falta: allAttendance.filter((item) => item.status === "falta").length,
    justificada: allAttendance.filter((item) => item.status === "justificada").length,
    total: allAttendance.length
  };
  const openActions = permittedEvents
    .filter((event) => ["aberto", "agendado", "aguardando-retorno"].includes(event.status))
    .map((event) => documentEvent(event, recipient));
  const positives = permittedEvents.filter((event) => event.type === "positivo").length;
  const guardian = options.blocks.guardian ? {
    name: student.guardianName || "",
    relation: student.guardianRelation || "",
    preferredChannel: student.guardianPreferredChannel || "",
    phone: options.includeGuardianPhone ? student.guardianPhone || "" : "",
    phoneUpdatedAt: options.includeGuardianPhone ? student.guardianPhoneUpdatedAt || "" : "",
    email: recipient === "tutor" ? student.guardianEmail || "" : "",
    emergencyContact: recipient === "tutor" ? student.emergencyContact || "" : ""
  } : null;
  const fe1 = options.blocks.fe1 ? {
    dream: student.dream || "",
    lifeProject: student.lifeProject || "",
    strengths: student.strengths || "",
    attentionPoints: student.attentionPoints || "",
    protagonism: student.protagonism || "",
    carePlan: student.carePlan || "",
    birthDate: recipient === "tutor" ? student.birthDate || "" : "",
    address: recipient === "tutor" ? student.address || "" : "",
    notes: recipient === "tutor" ? student.notes || "" : ""
  } : null;
  return {
    id: student.id,
    name: student.name || "",
    className: student.className || "",
    updatedAt: student.updatedAt || student.createdAt || "",
    guardian,
    fiap: options.model === "fiap" || options.blocks.fiap
      ? documentFiapPackage(state, student, options)
      : null,
    fe1,
    acompanhamento: options.blocks.acompanhamento ? {
      attendanceCounts,
      openActions,
      positives,
      lastEventDate: permittedEvents.at(-1)?.date || "",
      trends: gradeTrends(allGrades)
    } : null,
    attendance,
    grades,
    gradeMatrix: options.blocks.grades ? gradeMatrix(allGrades, recipient) : [],
    events
  };
}

function documentFingerprints(students, collective, documentConfig = null) {
  const fingerprints = {};
  if (documentConfig) fingerprints["config:document"] = documentFingerprint(documentConfig);
  for (const student of students) {
    const { attendance, grades, events, ...studentCore } = student;
    fingerprints[`students:${student.id}`] = documentFingerprint(studentCore);
    for (const item of attendance) fingerprints[`attendance:${item.id}`] = documentFingerprint(item);
    for (const item of grades) fingerprints[`grades:${item.id}`] = documentFingerprint(item);
    for (const item of events) fingerprints[`events:${item.id}`] = documentFingerprint(item);
  }
  for (const item of collective) fingerprints[`collective:${item.id}`] = documentFingerprint(item);
  return fingerprints;
}

function documentChanges(current, previous) {
  const labels = {
    config: "configuração do documento",
    students: "tutorado",
    attendance: "presença",
    grades: "nota ou conceito",
    events: "registro",
    collective: "registro coletivo"
  };
  const result = {
    isInitial: !previous,
    newItems: 0,
    changedItems: 0,
    removedItems: 0,
    byCollection: {},
    items: []
  };
  const previousFingerprints = previous?.fingerprints || {};
  for (const collection of Object.keys(labels)) {
    result.byCollection[collection] = { newItems: 0, changedItems: 0, removedItems: 0 };
  }
  for (const [key, fingerprint] of Object.entries(current)) {
    const [collection, id] = key.split(/:(.*)/s).filter(Boolean);
    if (!Object.hasOwn(previousFingerprints, key)) {
      result.newItems += 1;
      result.byCollection[collection].newItems += 1;
      if (result.items.length < 30) result.items.push({ collection, id, kind: "novo", label: labels[collection] });
    } else if (previousFingerprints[key] !== fingerprint) {
      result.changedItems += 1;
      result.byCollection[collection].changedItems += 1;
      if (result.items.length < 30) result.items.push({ collection, id, kind: "alterado", label: labels[collection] });
    }
  }
  for (const key of Object.keys(previousFingerprints)) {
    if (Object.hasOwn(current, key)) continue;
    const [collection, id] = key.split(/:(.*)/s).filter(Boolean);
    result.removedItems += 1;
    if (result.byCollection[collection]) result.byCollection[collection].removedItems += 1;
    if (result.items.length < 30) result.items.push({ collection, id, kind: "removido", label: labels[collection] || collection });
  }
  return result;
}

function slugForFile(value = "") {
  return foldSearchText(value)
    .replace(/[^0-9a-z]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "tutorado";
}

export function documentFileName(documentPackage, extension = documentPackage?.format || "pdf") {
  const date = String(documentPackage.generatedAt || nowIso()).slice(0, 10);
  const recipient = documentPackage.recipient === "tutor" ? "tutor" : "gestao";
  const scope = documentPackage.scope === "individual"
    ? recipient === "tutor"
      ? slugForFile(documentPackage.students?.[0]?.name || "tutorado")
      : "tutorado"
    : "todos";
  const term = documentPackage.throughTerm === 5
    ? "ano-com-5-conceito"
    : `ate-${documentPackage.throughTerm}bim`;
  const model = documentPackage.model === "fiap" ? "fiap_" : "";
  return `tutoria-pei_${model}${date}_${recipient}_${scope}_${term}_v${documentPackage.version}.${extension}`;
}

export function buildDocumentPackage(inputState, rawOptions = {}, generatedAt = nowIso()) {
  const state = normalizeState(inputState);
  const options = normalizeDocumentOptions(rawOptions);
  const allStudents = activeItems(state.students)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const selected = options.scope === "individual"
    ? allStudents.filter((student) => student.id === options.studentId)
    : allStudents;
  if (options.scope === "individual" && selected.length !== 1) {
    throw new Error("Selecione um tutorado para gerar o documento individual.");
  }
  const students = selected.map((student) => documentStudentPackage(state, student, options));
  const selectedIds = new Set(selected.map((student) => student.id));
  const collective = options.blocks.collective
    ? activeItems(state.events)
      .filter((event) => event.type === "tutoria-coletiva")
      .filter((event) => options.scope === "todos" || selectedIds.has(event.studentId))
      .filter((event) => options.recipient === "tutor" || event.visibility === "compartilhavel")
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((event) => ({
        ...documentEvent(event, options.recipient),
        studentName: allStudents.find((student) => student.id === event.studentId)?.name || ""
      }))
    : [];
  const history = mergeExportHistory(state.exportHistory, []);
  const comparableKey = documentComparableKey(options);
  const previous = [...history].reverse().find((generation) =>
    documentComparableKey(generation) === comparableKey
  ) || null;
  const version = history.reduce((max, generation) => Math.max(max, generation.version), 0) + 1;
  const documentConfig = normalizeDocumentConfig(state.documentConfig);
  const fingerprints = documentFingerprints(
    students,
    collective,
    options.model === "fiap" || options.blocks.fiap ? documentConfig : null
  );
  const changes = documentChanges(fingerprints, previous);
  const counts = {
    students: students.length,
    attendance: students.reduce((sum, student) => sum + student.attendance.length, 0),
    grades: students.reduce((sum, student) => sum + student.grades.length, 0),
    events: students.reduce((sum, student) => sum + student.events.length, 0),
    collective: collective.length,
    fiap: students.filter((student) => student.fiap).length,
    fiapMarks: students.reduce((sum, student) => sum + Object.values(student.fiap?.causes || {}).flat().length + Object.values(student.fiap?.providences || {}).flat().length, 0),
    openActions: students.reduce((sum, student) => sum + (student.acompanhamento?.openActions.length || 0), 0)
  };
  const documentPackage = {
    id: uid("geracao"),
    version,
    generatedAt,
    appVersion: APP_VERSION,
    documentConfig,
    ...options,
    studentName: options.scope === "individual" ? selected[0].name : "",
    previousGenerationId: previous?.id || null,
    previousVersion: previous?.version || null,
    previousGeneratedAt: previous?.generatedAt || null,
    counts,
    changes,
    fingerprints,
    cycleEpochId: state.cycleEpoch.id,
    students,
    collective,
    summary: {
      classes: [...new Set(students.map((student) => student.className).filter(Boolean))].sort(),
      attendancePresent: students.reduce((sum, student) => sum + (student.acompanhamento?.attendanceCounts.presente || 0), 0),
      attendanceAbsent: students.reduce((sum, student) => sum + (student.acompanhamento?.attendanceCounts.falta || 0), 0),
      attendanceJustified: students.reduce((sum, student) => sum + (student.acompanhamento?.attendanceCounts.justificada || 0), 0),
      positives: students.reduce((sum, student) => sum + (student.acompanhamento?.positives || 0), 0)
    }
  };
  documentPackage.fileName = documentFileName(documentPackage, options.format);
  return documentPackage;
}

export function registerDocumentGeneration(inputState, documentPackage) {
  const state = normalizeState(inputState);
  if (!documentPackage?.id || !documentPackage?.version) {
    throw new Error("Pacote documental inválido.");
  }
  if (state.exportHistory.some((generation) => generation.id === documentPackage.id)) {
    return { state, generation: state.exportHistory.find((generation) => generation.id === documentPackage.id) };
  }
  const generation = normalizeExportGeneration({
    id: documentPackage.id,
    version: documentPackage.version,
    generatedAt: documentPackage.generatedAt,
    model: documentPackage.model,
    scope: documentPackage.scope,
    studentId: documentPackage.studentId,
    studentName: documentPackage.studentName,
    format: documentPackage.format,
    recipient: documentPackage.recipient,
    throughTerm: documentPackage.throughTerm,
    blocks: documentPackage.blocks,
    includeGuardianPhone: documentPackage.includeGuardianPhone,
    previousGenerationId: documentPackage.previousGenerationId,
    previousVersion: documentPackage.previousVersion,
    counts: documentPackage.counts,
    changes: documentPackage.changes,
    fingerprints: documentPackage.fingerprints,
    cycleEpochId: documentPackage.cycleEpochId || state.cycleEpoch.id,
    fileName: documentPackage.fileName
  });
  state.exportHistory = mergeExportHistory(state.exportHistory, [generation]);
  return { state, generation };
}

function escapeXml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function sheetName(value, used) {
  let base = String(value || "Aba")
    .replace(/[\\/?*\[\]:]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 31) || "Aba";
  let name = base;
  let suffix = 2;
  while (used.has(name.toLocaleLowerCase("pt-BR"))) {
    const tail = ` ${suffix}`;
    name = `${base.slice(0, 31 - tail.length)}${tail}`;
    suffix += 1;
  }
  used.add(name.toLocaleLowerCase("pt-BR"));
  return name;
}

function columnName(index) {
  let value = index + 1;
  let name = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}

function worksheetXml(rows, widths = []) {
  const maxColumns = Math.max(1, ...rows.map((row) => row.length));
  const cols = Array.from({ length: maxColumns }, (_, index) =>
    `<col min="${index + 1}" max="${index + 1}" width="${widths[index] || 22}" customWidth="1"/>`
  ).join("");
  const sheetRows = rows.map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      if (value === null || value === undefined || value === "") return "";
      const ref = `${columnName(columnIndex)}${rowIndex + 1}`;
      const style = rowIndex === 0 ? ' s="1"' : "";
      if (typeof value === "number" && Number.isFinite(value)) {
        return `<c r="${ref}"${style}><v>${value}</v></c>`;
      }
      return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
    }).join("");
    return `<row r="${rowIndex + 1}">${cells}</row>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${cols}</cols>
<sheetData>${sheetRows}</sheetData>
</worksheet>`;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zipStored(files, date = new Date()) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const dosDate = ((Math.max(1980, date.getFullYear()) - 1980) << 9) |
    ((date.getMonth() + 1) << 5) | date.getDate();
  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const data = typeof file.content === "string" ? encoder.encode(file.content) : file.content;
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(8, 0, true);
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);
    localParts.push(new Uint8Array(local.buffer), nameBytes, data);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(8, 0x0800, true);
    central.setUint16(10, 0, true);
    central.setUint16(12, dosTime, true);
    central.setUint16(14, dosDate, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, data.length, true);
    central.setUint32(24, data.length, true);
    central.setUint16(28, nameBytes.length, true);
    central.setUint32(42, offset, true);
    centralParts.push(new Uint8Array(central.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const parts = [...localParts, ...centralParts, new Uint8Array(end.buffer)];
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(total);
  let position = 0;
  for (const part of parts) {
    result.set(part, position);
    position += part.length;
  }
  return result;
}

function documentTermLabel(throughTerm) {
  return throughTerm === 5 ? "Ano completo, com 5º conceito" : `Até o ${throughTerm}º bimestre`;
}

function eventRows(events, studentNameById = new Map()) {
  return events.map((event) => [
    studentNameById.get(event.studentId) || event.studentName || "",
    formatDate(event.date),
    event.type,
    event.title,
    event.fact,
    event.report,
    event.tutorReading || "",
    event.nextStep,
    event.status,
    event.dueDate ? formatDate(event.dueDate) : "",
    event.visibility,
    event.legacyDetails || ""
  ]);
}


function fiapSheetRows(student, documentPackage) {
  const fiap = student.fiap;
  const rows = [
    [fiap.schoolName, "", "", "", "", "", "", fiap.stageLabel],
    ["FIAP: Ficha de Avaliação Individual do Aluno", "", "", "", "", "", "", `Versão da geração v${documentPackage.version}`],
    ["Estudante", student.name, "Turma/série", student.className, "Número", fiap.number, "", "Tutor", fiap.tutorName],
    ["Disciplina", "1ºB", "2ºB", "3ºB", "4ºB", "5º conceito", "", "Causas prováveis", "1ºB", "2ºB", "3ºB", "4ºB"]
  ];
  const leftRows = fiap.subjects.map((row) => [
    row.subject,
    row.terms[1], row.terms[2], row.terms[3], row.terms[4], row.terms[5]
  ]);
  leftRows.push(
    ["Conceito final", fiap.finalConcept],
    ["Observações", fiap.observations],
    ["Assinatura do tutor", ""],
    ["Assinatura do responsável", ""]
  );
  const rightRows = fiap.causeItems.map((item) => [
    `${item.code}. ${item.text}`,
    ...[1, 2, 3, 4].map((term) => item.terms.includes(term) ? "X" : "")
  ]);
  rightRows.push(["Providências", "1ºB", "2ºB", "3ºB", "4ºB"]);
  rightRows.push(...fiap.providenceItems.map((item) => [
    `${item.code}. ${item.text}`,
    ...[1, 2, 3, 4].map((term) => item.terms.includes(term) ? "X" : "")
  ]));
  const total = Math.max(leftRows.length, rightRows.length);
  for (let index = 0; index < total; index += 1) {
    const left = leftRows[index] || [];
    const right = rightRows[index] || [];
    rows.push([
      left[0] || "", left[1] ?? "", left[2] ?? "", left[3] ?? "", left[4] ?? "", left[5] ?? "",
      "",
      right[0] || "", right[1] || "", right[2] || "", right[3] || "", right[4] || ""
    ]);
  }
  rows.push(["Aviso", "FIAP gerada localmente a partir do cofre do tutor. Confira a prévia antes de compartilhar."]);
  return rows;
}

export function buildDocumentXlsx(documentPackage) {
  const usedNames = new Set();
  const sheets = [];
  const addSheet = (name, rows, widths) => {
    sheets.push({ name: sheetName(name, usedNames), rows, widths });
  };
  const recipientLabel = documentPackage.recipient === "tutor" ? "Tutor" : "Gestão";
  const scopeLabel = documentPackage.scope === "individual"
    ? `Individual: ${documentPackage.students[0]?.name || "tutorado"}`
    : "Todos os tutorados";
  addSheet("Capa", [
    [documentPackage.model === "fiap" ? "Tutoria PEI: FIAP, Ficha de Avaliação Individual do Aluno" : "Tutoria PEI: documento de acompanhamento"],
    ["Modelo", documentPackage.model === "fiap" ? "FIAP A4 paisagem" : "Acompanhamento acumulativo"],
    ["Escola", documentPackage.documentConfig?.schoolName || "Escola a definir"],
    ["Tutor", documentPackage.documentConfig?.tutorName || ""],
    ["Versão da geração", documentPackage.version],
    ["Gerado em", new Date(documentPackage.generatedAt).toLocaleString("pt-BR")],
    ["Escopo", scopeLabel],
    ["Destinatário", recipientLabel],
    ["Período de notas", documentTermLabel(documentPackage.throughTerm)],
    ["Versão anterior comparável", documentPackage.previousVersion || "nenhuma, primeira geração deste recorte"],
    ["Tutorados", documentPackage.counts.students],
    ["Presenças", documentPackage.counts.attendance],
    ["Notas e conceitos", documentPackage.counts.grades],
    ["Registros", documentPackage.counts.events],
    ["Registros coletivos FE 2", documentPackage.counts.collective],
    ["Itens novos desde a versão anterior", documentPackage.changes.newItems],
    ["Itens alterados desde a versão anterior", documentPackage.changes.changedItems],
    ["Aviso", documentPackage.recipient === "gestao"
      ? "Documento selecionado para a gestão. Não contém base completa, endereço, registros restritos, observações do tutor, leitura do tutor nem details legado. Telefone só entra com opt-in separado."
      : "Versão de trabalho do tutor. Arquivo legível com informações completas dos blocos selecionados. Guarde com o mesmo cuidado do cofre."],
    ["Protótipo", "Dados fictícios para homologação. Ferramenta pessoal do tutor, não é documento oficial da SEDUC."]
  ], [38, 95]);

  addSheet("Resumo", [
    ["Tutorado", "Turma", "Presenças", "Faltas na tutoria", "Justificadas", "Ações em aberto", "Registros positivos", "Último registro"],
    ...documentPackage.students.map((student) => [
      student.name,
      student.className,
      student.acompanhamento?.attendanceCounts.presente ?? "",
      student.acompanhamento?.attendanceCounts.falta ?? "",
      student.acompanhamento?.attendanceCounts.justificada ?? "",
      student.acompanhamento?.openActions.length ?? "",
      student.acompanhamento?.positives ?? "",
      student.acompanhamento?.lastEventDate ? formatDate(student.acompanhamento.lastEventDate) : ""
    ])
  ], [34, 18, 14, 18, 14, 16, 18, 18]);

  addSheet("Tutorados", [
    ["Tutorado", "Turma", "Responsável", "Vínculo", "Canal da família", "Telefone", "Telefone atualizado em", "Sonho", "Projeto de Vida", "Virtudes e habilidades", "Pontos de atenção", "Protagonismo Juvenil", "Plano de cuidado", "Nascimento", "Endereço", "Observações restritas"],
    ...documentPackage.students.map((student) => [
      student.name,
      student.className,
      student.guardian?.name || "",
      student.guardian?.relation || "",
      student.guardian?.preferredChannel || "",
      student.guardian?.phone || "",
      student.guardian?.phoneUpdatedAt ? formatDate(student.guardian.phoneUpdatedAt) : "",
      student.fe1?.dream || "",
      student.fe1?.lifeProject || "",
      student.fe1?.strengths || "",
      student.fe1?.attentionPoints || "",
      student.fe1?.protagonism || "",
      student.fe1?.carePlan || "",
      student.fe1?.birthDate ? formatDate(student.fe1.birthDate) : "",
      student.fe1?.address || "",
      student.fe1?.notes || ""
    ])
  ], [34, 18, 30, 18, 24, 20, 20, 42, 52, 42, 42, 42, 42, 16, 42, 42]);

  if (documentPackage.blocks.attendance) {
    addSheet("Frequência", [
      ["Tutorado", "Turma", "Data", "Presença na tutoria", "Nota observável"],
      ...documentPackage.students.flatMap((student) => student.attendance.map((item) => [
        student.name, student.className, formatDate(item.date), item.status, item.note
      ]))
    ], [34, 18, 16, 22, 70]);
  }

  if (documentPackage.blocks.grades) {
    addSheet("Notas_5_conceito", [
      ["Tutorado", "Turma", "Componente", "1º bimestre", "2º bimestre", "3º bimestre", "4º bimestre", "5º conceito", "Faltas 1º", "Faltas 2º", "Faltas 3º", "Faltas 4º", "Faltas no fechamento"],
      ...documentPackage.students.flatMap((student) => student.gradeMatrix.map((row) => [
        student.name,
        student.className,
        row.subject,
        row.terms[1], row.terms[2], row.terms[3], row.terms[4], row.terms[5],
        row.absences[1], row.absences[2], row.absences[3], row.absences[4], row.absences[5]
      ]))
    ], [34, 18, 28, 16, 16, 16, 16, 16, 12, 12, 12, 12, 20]);
  }

  if (documentPackage.blocks.events) {
    const names = new Map(documentPackage.students.map((student) => [student.id, student.name]));
    addSheet("Registros", [
      ["Tutorado", "Data", "Tipo", "Título", "Fato observado", "Relato", "Leitura do tutor", "Próximo passo ou combinado", "Situação", "Prazo", "Visibilidade", "Detalhe legado"],
      ...eventRows(documentPackage.students.flatMap((student) => student.events), names)
    ], [34, 16, 24, 42, 58, 58, 58, 58, 20, 16, 18, 58]);
  }

  if (documentPackage.blocks.collective) {
    addSheet("FE2_Coletiva", [
      ["Tutorado relacionado", "Data", "Tipo", "Título", "Fato observado", "Relato", "Leitura do tutor", "Próximo passo ou combinado", "Situação", "Prazo", "Visibilidade", "Detalhe legado"],
      ...eventRows(documentPackage.collective)
    ], [34, 16, 24, 42, 58, 58, 58, 58, 20, 16, 18, 58]);
  }

  if (documentPackage.blocks.fe1) {
    documentPackage.students.forEach((student, index) => {
      addSheet(`FE1 ${index + 1} ${student.name}`, [
        ["FE 1: ficha individual de tutoria", student.name],
        ["Turma", student.className],
        ["Responsável", student.guardian?.name || ""],
        ["Canal da família", student.guardian?.preferredChannel || ""],
        ["Telefone", student.guardian?.phone || ""],
        ["Sonho", student.fe1?.dream || ""],
        ["Projeto de Vida", student.fe1?.lifeProject || ""],
        ["Virtudes e habilidades", student.fe1?.strengths || ""],
        ["Pontos de atenção", student.fe1?.attentionPoints || ""],
        ["Protagonismo Juvenil", student.fe1?.protagonism || ""],
        ["Plano de cuidado", student.fe1?.carePlan || ""],
        ["Presenças na tutoria", student.acompanhamento?.attendanceCounts.presente ?? ""],
        ["Faltas na tutoria", student.acompanhamento?.attendanceCounts.falta ?? ""],
        ["Ações em aberto", student.acompanhamento?.openActions.length ?? ""],
        ["Nascimento", student.fe1?.birthDate ? formatDate(student.fe1.birthDate) : ""],
        ["Endereço", student.fe1?.address || ""],
        ["Observações restritas", student.fe1?.notes || ""]
      ], [38, 95]);
    });
  }

  if (documentPackage.model === "fiap" || documentPackage.blocks.fiap) {
    documentPackage.students.forEach((student, index) => {
      if (!student.fiap) return;
      addSheet(
        `FIAP ${index + 1} ${student.name}`,
        fiapSheetRows(student, documentPackage),
        [38, 10, 10, 10, 10, 14, 3, 72, 9, 9, 9, 9]
      );
    });
  }

  const workbookSheets = sheets.map((sheet, index) =>
    `<sheet name="${escapeXml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`
  ).join("");
  const workbookRels = sheets.map((sheet, index) =>
    `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`
  ).join("");
  const contentTypes = sheets.map((sheet, index) =>
    `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
  ).join("");
  const files = [
    {
      name: "[Content_Types].xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
${contentTypes}
</Types>`
    },
    {
      name: "_rels/.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`
    },
    {
      name: "docProps/core.xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:title>Tutoria PEI, documento de acompanhamento v${documentPackage.version}</dc:title>
<dc:creator>Tutoria PEI</dc:creator>
<dcterms:created xsi:type="dcterms:W3CDTF">${escapeXml(documentPackage.generatedAt)}</dcterms:created>
</cp:coreProperties>`
    },
    {
      name: "docProps/app.xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Tutoria PEI</Application></Properties>`
    },
    {
      name: "xl/workbook.xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<workbookPr/>
<bookViews><workbookView xWindow="0" yWindow="0" windowWidth="18000" windowHeight="9000"/></bookViews>
<sheets>${workbookSheets}</sheets>
</workbook>`
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${workbookRels}</Relationships>`
    },
    {
      name: "xl/styles.xml",
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`
    },
    ...sheets.map((sheet, index) => ({
      name: `xl/worksheets/sheet${index + 1}.xml`,
      content: worksheetXml(sheet.rows, sheet.widths)
    }))
  ];
  return zipStored(files, new Date(documentPackage.generatedAt));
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
      cycleEpochId: state.cycleEpoch.id,
      updatedAt: nowIso()
    };
  } else if (action === "merge-texts") {
    const merged = { ...collection[index] };
    for (const field of CONFLICT_TEXT_FIELDS[conflict.collection] || []) {
      merged[field] = mergeTextValues(merged[field], conflict.preservedVersion?.[field]);
    }
    if (conflict.collection === "events") merged.details = composeEventDetails(merged);
    merged.cycleEpochId = state.cycleEpoch.id;
    merged.updatedAt = nowIso();
    collection[index] = merged;
  }
  state.conflicts = state.conflicts.filter((item) => item.id !== conflictId);
  state.resolvedConflicts = normalizeResolvedConflicts([
    ...(state.resolvedConflicts || []),
    {
      conflictId,
      collection: conflict.collection,
      recordId: conflict.recordId,
      preservedFingerprint: documentFingerprint(conflict.preservedVersion || {}),
      resolvedAt: nowIso(),
      action
    }
  ]);
  state.revision = Math.max(1, Number(state.revision || 1)) + 1;
  state.updatedAt = nowIso();
  return normalizeState(state);
}

function sameContent(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function mergeCollection(localItems = [], remoteItems = [], collection, conflicts, resolutions = [], cycleEpoch = null) {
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
    const localDeleted = Boolean(local.deletedAt);
    const remoteDeleted = Boolean(remote.deletedAt);
    const winner = localDeleted !== remoteDeleted
      ? (localDeleted ? local : remote)
      : (remoteTime > localTime ? remote : local);
    const loser = winner === remote ? local : remote;
    merged.set(remote.id, structuredClone(winner));
    const keptUpdatedAt = winner.updatedAt || winner.createdAt || null;
    const preservedVersion = structuredClone(loser);
    const preservedFingerprint = documentFingerprint(preservedVersion);
    const alreadyResolved = resolutions.some((resolution) =>
      resolution.collection === collection
      && resolution.recordId === remote.id
      && resolution.preservedFingerprint === preservedFingerprint
    );
    if (alreadyResolved) continue;
    const alreadyRecorded = conflicts.some((conflict) =>
      conflict.collection === collection &&
      conflict.recordId === remote.id &&
      sameContent(conflict.preservedVersion, preservedVersion)
    );
    if (!alreadyRecorded) {
      conflicts.push({
        id: uid("conflito"),
        collection,
        recordId: remote.id,
        detectedAt: nowIso(),
        cycleEpochId: cycleEpoch?.id || null,
        keptUpdatedAt,
        preservedVersion,
        message: "Versões diferentes do mesmo registro foram encontradas. A mais recente ficou ativa e a outra foi preservada para revisão."
      });
    }
  }
  return [...merged.values()];
}

function chooseCycleEpoch(local, remote) {
  if (local.cycleEpoch.seq !== remote.cycleEpoch.seq) {
    return local.cycleEpoch.seq > remote.cycleEpoch.seq ? local.cycleEpoch : remote.cycleEpoch;
  }
  if (local.cycleEpoch.id === remote.cycleEpoch.id) return local.cycleEpoch;
  return String(local.cycleEpoch.startedAt) >= String(remote.cycleEpoch.startedAt)
    ? local.cycleEpoch
    : remote.cycleEpoch;
}

function belongsToCycle(item, epoch) {
  if (!epoch || epoch.seq === 0) return true;
  if (item?.cycleEpochId) return item.cycleEpochId === epoch.id;
  const stamp = Date.parse(item?.createdAt || item?.generatedAt || item?.detectedAt || item?.updatedAt || "");
  const barrier = Date.parse(epoch.startedAt || "");
  return Number.isFinite(stamp) && Number.isFinite(barrier) && stamp >= barrier;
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
  const cycleEpoch = chooseCycleEpoch(local, remote);
  const resolutions = normalizeResolvedConflicts([
    ...(local.resolvedConflicts || []),
    ...(remote.resolvedConflicts || [])
  ]);
  const resolvedIds = new Set(resolutions.map((item) => item.conflictId).filter(Boolean));
  const resolvedFingerprints = new Set(resolutions.map((item) =>
    `${item.collection}|${item.recordId}|${item.preservedFingerprint}`));
  const conflicts = [...new Map(
    [...(local.conflicts || []), ...(remote.conflicts || [])]
      .filter((conflict) => belongsToCycle(conflict, cycleEpoch))
      .filter((conflict) => !resolvedIds.has(conflict.id))
      .filter((conflict) => !resolvedFingerprints.has(
        `${conflict.collection}|${conflict.recordId}|${documentFingerprint(conflict.preservedVersion || {})}`
      ))
      .map((conflict) => [conflict.id, structuredClone(conflict)])
  ).values()];
  const filterCycle = (items) => items.filter((item) => belongsToCycle(item, cycleEpoch));
  const credentialEpoch = (local.credentialEpoch.seq >= remote.credentialEpoch.seq
    ? local.credentialEpoch
    : remote.credentialEpoch);
  const merged = {
    ...structuredClone(local),
    schema: Math.max(5, local.schema || 1, remote.schema || 1),
    vaultId: remote.vaultId || local.vaultId || null,
    createdAt: [local.createdAt, remote.createdAt].filter(Boolean).sort()[0] || nowIso(),
    updatedAt: nowIso(),
    revision: Math.max(local.revision || 1, remote.revision || 1) + 1,
    lastBackupAt: [local.lastBackupAt, remote.lastBackupAt].filter(Boolean).sort().at(-1) || null,
    lastSyncAt: [local.lastSyncAt, remote.lastSyncAt].filter(Boolean).sort().at(-1) || null,
    lastSyncRevision: null,
    cycleEpoch,
    credentialEpoch,
    resolvedConflicts: resolutions,
    quarantineCount: Math.max(local.quarantineCount || 0, remote.quarantineCount || 0),
    students: mergeCollection(filterCycle(local.students), filterCycle(remote.students), "students", conflicts, resolutions, cycleEpoch),
    events: mergeCollection(filterCycle(local.events), filterCycle(remote.events), "events", conflicts, resolutions, cycleEpoch),
    attendance: mergeCollection(filterCycle(local.attendance), filterCycle(remote.attendance), "attendance", conflicts, resolutions, cycleEpoch),
    grades: mergeCollection(filterCycle(local.grades), filterCycle(remote.grades), "grades", conflicts, resolutions, cycleEpoch),
    exportHistory: mergeExportHistory(
      filterCycle(local.exportHistory),
      filterCycle(remote.exportHistory)
    ),
    documentConfig: String(remote.documentConfig?.updatedAt || "") > String(local.documentConfig?.updatedAt || "")
      ? normalizeDocumentConfig(remote.documentConfig)
      : normalizeDocumentConfig(local.documentConfig),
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
  password = null,
  recoveryKey = null,
  newPassword = null,
  pairedVaultId = null,
  localRevisionFloor = null,
  allowRollback = false,
  drive,
  maxAttempts = 3,
  onPhase = null
} = {}) {
  if (!drive?.listFiles || !drive?.download || !drive?.upload) {
    throw new VaultSyncError("drive-adapter-missing", "A sincronização não foi configurada corretamente.");
  }
  if (!["sync", "entry", "unify-local", "rotate-replace"].includes(mode)) {
    throw new VaultSyncError("sync-mode-invalid", "Modo de sincronização inválido. Nada foi enviado.");
  }
  const unifyLocal = mode === "unify-local";
  const rotateReplace = mode === "rotate-replace";
  if (password) password = normalizeVaultPassword(password);
  if (newPassword) newPassword = normalizeVaultPassword(newPassword);
  const remoteRecovery = Boolean(recoveryKey) && !unifyLocal && !rotateReplace;
  if (rotateReplace) {
    if (!localState || !localSession || localSession.kind !== "v2" || !localSession.rawDataKey) {
      throw new VaultSyncError("vault-locked", "Abra o cofre e conclua a rotação antes de substituir a cópia do Drive. Nada foi enviado.");
    }
    if (!password || (localSession.password && password !== normalizeVaultPassword(localSession.password))) {
      throw new VaultSyncError("password-missing", "A nova senha da rotação é necessária para substituir a cópia do Drive. Nada foi enviado.");
    }
  } else if (unifyLocal) {
    if (!localState || !localSession) {
      throw new VaultSyncError("vault-locked", "Abra o cofre deste aparelho antes de unificar. Nada foi enviado.");
    }
    if (localSession.kind !== "v2" || !localSession.rawDataKey || !localSession.recoveryWrap) {
      throw new VaultSyncError(
        "unify-local-session-invalid",
        "O cofre deste aparelho ainda não tem chave de recuperação ativa. Crie a chave deste aparelho antes de unificar. Nada foi enviado."
      );
    }
    if (!password || (localSession.password && password !== normalizeVaultPassword(localSession.password))) {
      throw new VaultSyncError(
        "password-missing",
        "A senha atual deste aparelho é necessária para manter este cofre na unificação. Nada foi enviado."
      );
    }
    if (!recoveryKey) {
      throw new VaultSyncError(
        "remote-recovery-key-missing",
        "Digite a chave de recuperação do outro aparelho para provar que a cópia do Drive é sua. Nada foi enviado."
      );
    }
    if (localState.vaultId && localSession.vaultId && localState.vaultId !== localSession.vaultId) {
      throw new VaultSyncError(
        "vault-identity-mismatch",
        "A identidade do cofre deste aparelho não confere. A unificação parou sem enviar nada."
      );
    }
  } else if (remoteRecovery) {
    try {
      assertPassword(newPassword);
    } catch {
      throw new VaultSyncError(
        "remote-recovery-password-invalid",
        "Defina uma nova senha com pelo menos 8 caracteres para recuperar o cofre do Drive. Nada foi enviado."
      );
    }
  } else if (!password) {
    throw new VaultSyncError("password-missing", "Abra o cofre antes de sincronizar.");
  }
  if ((mode === "sync" || rotateReplace) && (!localState || !localSession)) {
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
      if (unifyLocal) {
        throw new VaultSyncError(
          "remote-vault-not-found",
          "Nenhum cofre foi encontrado nesta conta do Drive para unificar. Confira sua conta pessoal e o mesmo Client ID. Nada foi criado nem enviado."
        );
      }
      if (remoteRecovery) {
        throw new VaultSyncError(
          "remote-vault-not-found",
          "Nenhum cofre foi encontrado nesta conta do Drive para recuperar. Confira sua conta pessoal e o mesmo Client ID. Nada foi criado nem enviado."
        );
      }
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
    try {
      validateVaultEnvelope(remoteEnvelope, {
        byteLength: Number(remoteFile.size) > 0 ? Number(remoteFile.size) : null
      });
    } catch (error) {
      throw new VaultSyncError("remote-envelope-invalid", `${error.message} Nada foi enviado.`);
    }
    const revisionFloor = Math.max(
      Number(localState?.lastSyncRevision) || 0,
      Number(localRevisionFloor) || 0
    );
    if (!unifyLocal && !rotateReplace && !allowRollback
      && revisionFloor > 0 && Number(remoteEnvelope.revision) < revisionFloor) {
      throw new VaultSyncError(
        "remote-rollback",
        "A cópia do Drive voltou no tempo: ela é uma versão antiga, anterior à última sincronização deste aparelho. A sincronização parou para não ressuscitar registros. Confira o outro aparelho antes de continuar. Nada foi enviado."
      );
    }

    const declaredRemoteVaultId = remoteEnvelope.vaultId || null;
    const appPropertyVaultId = remoteFile.appProperties?.vaultId || null;
    if (declaredRemoteVaultId && appPropertyVaultId && declaredRemoteVaultId !== appPropertyVaultId) {
      throw new VaultSyncError(
        "vault-identity-mismatch",
        "A identidade declarada do cofre do Drive não confere. A sincronização parou sem enviar nada."
      );
    }
    const knownRemoteVaultId = declaredRemoteVaultId || appPropertyVaultId;
    if (!unifyLocal && pairedVaultId && knownRemoteVaultId && pairedVaultId !== knownRemoteVaultId) {
      throw new VaultSyncError(
        "paired-namespace-mismatch",
        "O cofre encontrado no Drive não é o cofre pareado com este aparelho. Confira a conta Google pessoal e o Client ID. Nada foi enviado."
      );
    }
    if ((mode === "sync" || rotateReplace) && localState?.vaultId && knownRemoteVaultId && localState.vaultId !== knownRemoteVaultId) {
      throw new VaultSyncError(
        "vault-identity-mismatch",
        "Este aparelho e o Drive estão com cofres diferentes. A sincronização parou para não misturar bases. Nada foi enviado."
      );
    }
    if (unifyLocal && (remoteEnvelope.version < 2 || !remoteEnvelope.wraps?.recovery)) {
      throw new VaultSyncError(
        "remote-recovery-unavailable",
        "A cópia do Drive é antiga e não tem chave de recuperação para provar posse. A unificação parou sem enviar nada e o cofre deste aparelho continua intacto."
      );
    }
    if (mode === "sync" && remoteEnvelope.version < 2 && localSession?.kind === "v2") {
      throw new VaultSyncError(
        "legacy-remote-downgrade",
        "A cópia do Drive é antiga e sem chave de recuperação. A sincronização parou para não rebaixar o cofre deste aparelho. Nada foi enviado."
      );
    }

    let unlocked = null;
    if (rotateReplace) {
      phase("substituindo-rotacao");
      unlocked = { state: normalizeState(localState), session: cloneVaultSession(localSession) };
    } else if (remoteRecovery || unifyLocal) {
      phase(unifyLocal ? "conferindo-posse" : "recuperando");
      try {
        unlocked = await recoverVaultEnvelope(recoveryKey, remoteEnvelope);
      } catch {
        throw new VaultSyncError(
          "remote-recovery-key-invalid",
          unifyLocal
            ? "A chave do outro aparelho não abriu a cópia do Drive. Confira a anotação e tente novamente. Nada foi enviado e o cofre deste aparelho continua intacto."
            : "A chave de recuperação não abriu o cofre do Drive. Confira a anotação e tente novamente. Nada foi enviado e a chave continua sendo a mesma."
        );
      }
    } else {
      try {
        unlocked = await unlockVaultEnvelope(password, remoteEnvelope);
      } catch {
        throw new VaultSyncError(
          "remote-password-mismatch",
          "A senha deste aparelho não abriu o cofre do Drive. Nada foi enviado. Existe uma senha única do cofre: se o outro aparelho já está com a senha atual, bloqueie aqui e use Entrar com cofre existente do Drive com essa mesma senha, sem redefinir. Só use a chave de recuperação se não lembrar a senha atual."
        );
      }
    }

    const explicitRemoteVaultId = declaredRemoteVaultId || unlocked.state.vaultId || appPropertyVaultId || null;
    if (!unifyLocal && pairedVaultId && explicitRemoteVaultId && pairedVaultId !== explicitRemoteVaultId) {
      throw new VaultSyncError(
        "paired-namespace-mismatch",
        "O cofre encontrado no Drive não é o cofre pareado com este aparelho. Confira a conta Google pessoal e o Client ID. Nada foi enviado."
      );
    }
    if ((mode === "sync" || rotateReplace) && localState?.vaultId && explicitRemoteVaultId && localState.vaultId !== explicitRemoteVaultId) {
      throw new VaultSyncError(
        "vault-identity-mismatch",
        "Este aparelho e o Drive estão com cofres diferentes. A sincronização parou para não misturar bases. Nada foi enviado."
      );
    }

    const syncedAt = nowIso();
    let candidate;
    let candidateSession;
    let remoteVaultId;
    if (rotateReplace) {
      candidate = normalizeState(structuredClone(localState));
      candidateSession = cloneVaultSession(localSession);
      remoteVaultId = candidate.vaultId || candidateSession.vaultId || explicitRemoteVaultId;
      candidate.vaultId = remoteVaultId;
      candidateSession.vaultId = remoteVaultId;
      candidateSession.password = password;
    } else if (unifyLocal) {
      // A abertura remota acima só prova posse. Registros remotos não são mesclados.
      candidate = normalizeState(structuredClone(localState));
      candidateSession = cloneVaultSession(localSession);
      remoteVaultId = candidate.vaultId || candidateSession.vaultId || uid("cofre");
      candidate.vaultId = remoteVaultId;
      candidateSession.vaultId = remoteVaultId;
      candidateSession.password = password;
      candidate.revision = Math.max(1, Number(candidate.revision || 1)) + 1;
      candidate.updatedAt = syncedAt;
      phase("unificando");
    } else {
      remoteVaultId = explicitRemoteVaultId || pairedVaultId || localState?.vaultId || uid("cofre");
      const remoteState = normalizeState(unlocked.state);
      remoteState.vaultId = remoteVaultId;
      candidateSession = cloneVaultSession(unlocked.session);
      candidateSession.vaultId = remoteVaultId;
      phase("mesclando");
      candidate = mode === "entry"
        ? remoteState
        : mergeStates(localState, remoteState);
      candidate.vaultId = remoteVaultId;
    }
    candidate.lastSyncAt = syncedAt;
    candidate.lastSyncRevision = candidate.revision;
    candidate.lastBackupAt = syncedAt;
    if (!rotateReplace && unlocked?.session?.rawDataKey && unlocked.session.rawDataKey !== candidateSession.rawDataKey) {
      unlocked.session.rawDataKey.fill(0);
    }
    const envelope = await encryptStateWithSession(
      candidateSession,
      candidate,
      remoteRecovery ? { newPassword } : {}
    );

    const needsUpload = unifyLocal
      || rotateReplace
      || remoteRecovery
      || mode === "sync"
      || !remoteEnvelope.vaultId
      || remoteFile.appProperties?.vaultId !== remoteVaultId;

    if (!needsUpload) {
      return {
        state: candidate,
        session: candidateSession,
        envelope,
        remoteFile,
        action: remoteRecovery ? "recovered-entered" : "entered",
        recovered: remoteRecovery,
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
        unifyLocal
          ? "A cópia do Drive mudou várias vezes durante a unificação. Nada foi sobrescrito. Confira o outro aparelho e tente novamente."
          : "O cofre do Drive mudou durante a sincronização. Tente novamente para mesclar a versão mais recente."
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
    if ((unifyLocal && after[0].appProperties?.vaultId !== remoteVaultId)
      || (!unifyLocal && after[0].appProperties?.vaultId && after[0].appProperties.vaultId !== remoteVaultId)
      || (uploadedFile?.appProperties?.vaultId && uploadedFile.appProperties.vaultId !== remoteVaultId)) {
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
      action: rotateReplace
        ? "rotated-replaced"
        : unifyLocal
          ? "unified-local"
        : remoteRecovery
          ? (mode === "entry" ? "recovered-entered" : "recovered-synchronized")
          : (mode === "entry" ? "entered" : "synchronized"),
      recovered: remoteRecovery,
      unified: unifyLocal,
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

export function cleanedCycleState(inputState) {
  const state = normalizeState(inputState);
  const clean = emptyState(state.deviceId || uid("aparelho"));
  const startedAt = nowIso();
  clean.vaultId = state.vaultId || clean.vaultId;
  clean.createdAt = state.createdAt || clean.createdAt;
  clean.updatedAt = startedAt;
  clean.revision = (state.revision || 1) + 1;
  clean.lastBackupAt = startedAt;
  clean.lastSyncAt = state.lastSyncAt || null;
  clean.lastSyncRevision = state.lastSyncRevision ?? null;
  clean.cycleEpoch = {
    id: uid("ciclo"),
    seq: (Number(state.cycleEpoch?.seq) || 0) + 1,
    startedAt
  };
  clean.credentialEpoch = structuredClone(state.credentialEpoch);
  clean.resolvedConflicts = structuredClone(state.resolvedConflicts || []);
  clean.exportHistory = [];
  clean.documentConfig = normalizeDocumentConfig(state.documentConfig);
  return normalizeState(clean);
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
