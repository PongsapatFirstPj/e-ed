const fs = require('node:fs');
const path = require('node:path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const STORE_PATH = path.join(DATA_DIR, 'kv-store.json');

function loadStore() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(STORE_PATH)) {
    fs.writeFileSync(STORE_PATH, '{}', 'utf8');
  }
  try {
    return JSON.parse(fs.readFileSync(STORE_PATH, 'utf8') || '{}');
  } catch {
    return {};
  }
}

function writeStore(store) {
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
}

function buildRecordTemplate({ recid, itemid, openid, courseid, ans } = {}) {
  const fallbackCourse = String(openid ?? '').slice(0, 4);
  const resolvedCourse = courseid == null || courseid === ''
    ? (/^\d{4}$/.test(fallbackCourse) ? Number(fallbackCourse) : fallbackCourse)
    : courseid;
  return {
    recid: '',
    itemid,
    openid: '',
    courseid: resolvedCourse,
    ans: (Array.isArray(ans) ? ans : []).map((entry) => ({
      quizid: String(entry?.quizid ?? ''),
      quiz_type: entry?.quiz_type || 'M',
      ans: String(entry?.ans ?? '')
    })),
    is_learn: true
  };
}

function saveRecord(itemid, recordObj = {}) {
  const store = loadStore();
  const record = buildRecordTemplate({ ...recordObj, itemid });
  store[String(itemid)] = record;
  writeStore(store);
  return record;
}

function loadRecord(itemid, overrides = {}) {
  const record = loadStore()[String(itemid)];
  if (!record) return null;
  const copy = JSON.parse(JSON.stringify(record));
  copy.recid = String(overrides.recid ?? '');
  copy.openid = String(overrides.openid ?? '');
  const prefix = copy.openid.slice(0, 4);
  copy.courseid = overrides.courseid != null && overrides.courseid !== ''
    ? overrides.courseid
    : (/^\d{4}$/.test(prefix) ? Number(prefix) : prefix);
  return copy;
}

function normalizeQuizTemplate(itemid, quizData) {
  const entries =
    (Array.isArray(quizData) && quizData) || quizData?.quiz || quizData?.data?.quiz ||
    quizData?.item?.quiz || quizData?.questions || quizData?.data || [];
  if (!Array.isArray(entries) || !entries.length) return null;

  return {
    itemid: String(itemid),
    quiz: entries.map((entry, index) => {
      const question = entry && typeof entry === 'object' ? entry : {};
      const options = question.choice || question.choices || question.option || question.options || question.ans || [];
      const quizid = String(question.question_id ?? question.quizid ?? question.id ?? `q${index}`);
      const inferredType = /^(?:c|checkbox|multi|multiple)$/i.test(String(question.type || '')) ||
        question.is_multiple === true || question.multiple === true || Number(question.max_ans || 1) > 1
        ? 'C'
        : 'M';
      return {
        ...Object.fromEntries(Object.entries(question).filter(([key]) => !/^(choice|choices|option|options|ans)$/i.test(key))),
        question_id: quizid,
        quizid,
        quiz_type: question.quiz_type || inferredType,
        choice: (Array.isArray(options) ? options : []).map((option) => {
          const choice = option && typeof option === 'object' ? option : { text: option };
          return {
            ...choice,
            choice_id: String(choice.choice_id ?? choice.id ?? choice.no ?? choice.value ?? ''),
            text: String(choice.text ?? choice.content ?? choice.label ?? choice.value ?? '')
          };
        })
      };
    })
  };
}

function saveQuizTemplate(itemid, quizData) {
  const template = normalizeQuizTemplate(itemid, quizData);
  if (!template) return null;
  const store = loadStore();
  store[`quiz-template:${itemid}`] = template;
  writeStore(store);
  return template;
}

function loadQuizTemplate(itemid) {
  return loadStore()[`quiz-template:${itemid}`] || null;
}

function normalizeText(str) {
  return String(str || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function findCachedId(promptText, candidates) {
  const store = loadStore();
  const normalizedPrompt = normalizeText(promptText);
  const cachedOptions = store[normalizedPrompt];
  if (!Array.isArray(cachedOptions) || !cachedOptions.length) return null;

  const cachedSet = new Set(cachedOptions);
  for (const candidate of candidates) {
    const candidateId = String(
      candidate.id ?? candidate.choice_id ?? candidate.no ?? candidate.value ?? ''
    );
    if (!candidateId) continue;
    const normalizedOption = normalizeText(candidate.text);
    if (cachedSet.has(normalizedOption)) {
      return candidateId;
    }
  }
  return null;
}

function saveCachedPair(promptText, optionText) {
  const store = loadStore();
  const normalizedPrompt = normalizeText(promptText);
  const normalizedOption = normalizeText(optionText);

  if (!Array.isArray(store[normalizedPrompt])) {
    store[normalizedPrompt] = [];
  }
  if (!store[normalizedPrompt].includes(normalizedOption)) {
    store[normalizedPrompt].push(normalizedOption);
    writeStore(store);
  }
}

module.exports = { buildRecordTemplate, saveRecord, loadRecord, normalizeQuizTemplate, saveQuizTemplate, loadQuizTemplate, normalizeText, findCachedId, saveCachedPair, loadStore, writeStore, STORE_PATH };
