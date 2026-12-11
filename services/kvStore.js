const db = require('./db');

function buildRecordTemplate({ itemid, openid, courseid, ans } = {}) {
  const fallbackCourse = String(openid ?? '').slice(0, 4);
  const resolvedCourse = courseid == null || courseid === ''
    ? (/^\d{4}$/.test(fallbackCourse) ? Number(fallbackCourse) : fallbackCourse)
    : courseid;
  const courseNumber = Number(resolvedCourse);
  const itemNumber = Number(itemid);
  return {
    recid: '',
    itemid: Number.isFinite(itemNumber) && String(itemid ?? '').trim() !== '' ? itemNumber : itemid,
    openid: '',
    courseid: Number.isFinite(courseNumber) && String(resolvedCourse ?? '').trim() !== '' ? courseNumber : resolvedCourse,
    ans: (Array.isArray(ans) ? ans : []).map((entry) => ({
      quizid: String(entry?.quizid ?? ''),
      quiz_type: entry?.quiz_type || 'M',
      ans: String(entry?.ans ?? '')
    })),
    is_learn: true
  };
}

function saveRecord(itemId, recordObj = {}) {
  const itemid = Number(itemId);
  const record = buildRecordTemplate({ ...recordObj, itemid });
  // Store directly in DB — ans is already normalized to {quizid,quiz_type,ans}
  db.saveQuizSolution(itemid, record.courseid, record.ans, record.ans.length);
  return record;
}

function loadRecord(itemId, overrides = {}) {
  const itemid = Number(itemId);
  const solution = db.loadQuizSolution(itemid);
  if (!solution) return null;

  const recid = overrides.recid != null && String(overrides.recid) !== ''
    ? String(overrides.recid)
    : String(solution.ansJson[0]?.quizid ?? '');
  const openid = overrides.openid != null && String(overrides.openid) !== ''
    ? String(overrides.openid)
    : String(solution.ansJson[0]?.quizid ?? '');
  const courseid = overrides.courseid != null && overrides.courseid !== ''
    ? Number(overrides.courseid)
    : solution.courseid;

  return {
    recid,
    itemid,
    openid,
    courseid,
    ans: solution.ansJson,
    is_learn: true
  };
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

function saveQuizTemplate(itemId, quizData) {
  const template = normalizeQuizTemplate(itemId, quizData);
  if (!template) return null;
  // In the new SQLite model, we don't store raw templates. The client fetches from upstream.
  // This function is kept for backward compatibility with routes/sync.js.
  return null;
}

function loadQuizTemplate(itemId) {
  // In the new SQLite model, we don't store raw templates. The client fetches from upstream.
  return null;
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
  // In the new SQLite model, we don't store cached pairs. The client fetches from upstream.
  return null;
}

function saveCachedPair(promptText, optionText) {
  // In the new SQLite model, we don't store cached pairs. The client fetches from upstream.
}

module.exports = { buildRecordTemplate, saveRecord, loadRecord, normalizeQuizTemplate, saveQuizTemplate, loadQuizTemplate, normalizeText, findCachedId, saveCachedPair };
