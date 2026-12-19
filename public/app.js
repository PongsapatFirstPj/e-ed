const loginScreen = document.querySelector('#login-screen');
const coursesScreen = document.querySelector('#courses-screen');
const loginForm = document.querySelector('#login-form');
const loginButton = document.querySelector('#login-button');
const loginMessage = document.querySelector('#login-message');
const coursesContent = document.querySelector('#courses-content');
const coursesRefreshStatus = document.querySelector('#courses-refresh-status');
const courseScreen = document.querySelector('#course-screen');
const courseItemsContent = document.querySelector('#course-items-content');
const courseItemsRefreshStatus = document.querySelector('#course-items-refresh-status');
const previewModal = document.querySelector('#preview-modal');
const previewModalContent = document.querySelector('#preview-modal-content');
const previewModalEndpoint = document.querySelector('#preview-modal-endpoint');
const previewModalToken = document.querySelector('#preview-modal-token');
const customPayloadModal = document.querySelector('#custom-payload-modal');
const customPayloadInput = document.querySelector('#custom-payload-input');
const customPayloadResponse = document.querySelector('#custom-payload-response');
const customPayloadSubmit = document.querySelector('#custom-payload-submit');
const runAllCourseButton = document.querySelector('#run-all-course-btn');
const requestIntervalLabel = document.createElement('label');
requestIntervalLabel.textContent = 'Request Interval (seconds)';
requestIntervalLabel.style.cssText = 'display:flex;align-items:center;gap:6px;margin:0;font-size:12px;';
requestIntervalLabel.htmlFor = 'request-interval-seconds';
const requestIntervalInput = document.createElement('input');
requestIntervalInput.id = 'request-interval-seconds';
requestIntervalInput.type = 'number';
requestIntervalInput.min = '0';
requestIntervalInput.max = '60';
requestIntervalInput.step = '0.1';
requestIntervalInput.value = '1.2';
requestIntervalInput.style.cssText = 'width:84px;min-height:36px;padding:0 8px;';
requestIntervalLabel.append(requestIntervalInput);
document.querySelector('.course-page-actions').prepend(requestIntervalLabel);
const reviewDelayLabel = document.createElement('label');
reviewDelayLabel.textContent = 'Review pace (seconds/question)';
reviewDelayLabel.style.cssText = 'display:flex;align-items:center;gap:6px;margin:0;font-size:12px;';
reviewDelayLabel.htmlFor = 'review-delay-seconds';
const reviewDelayInput = document.createElement('input');
reviewDelayInput.id = 'review-delay-seconds';
reviewDelayInput.type = 'number';
reviewDelayInput.min = '1';
reviewDelayInput.max = '30';
reviewDelayInput.step = '0.5';
reviewDelayInput.value = '3';
reviewDelayInput.style.cssText = 'width:84px;min-height:36px;padding:0 8px;';
reviewDelayLabel.append(reviewDelayInput);
document.querySelector('.course-page-actions').prepend(reviewDelayLabel);
const learnerGreeting = document.querySelector('#learner-greeting');
const stopAllCourseButton = document.querySelector('#stop-all-course-btn');
const courseBatchStatus = document.querySelector('#course-batch-status');
const runAllCoursesButton = document.querySelector('#run-all-courses-btn');
const runParallelCoursesButton = document.querySelector('#run-parallel-courses-btn');
const skipCurrentCourseButton = document.querySelector('#skip-current-course-btn');
const stopAllCoursesButton = document.querySelector('#stop-all-courses-btn');
const allCoursesBatchStatus = document.querySelector('#all-courses-batch-status');
const coursesHeadingActions = document.querySelector('.courses-heading-actions');
const accountsModal = document.querySelector('#accounts-modal');
const accountsList = document.querySelector('#saved-accounts-list');
const accountsMessage = document.querySelector('#accounts-message');
const accountSingleForm = document.querySelector('#account-single-form');
const accountBulkForm = document.querySelector('#account-bulk-form');
let previewReturnFocus = null;
let isCourseItemsRefreshing = false;
const AUTH_KEY = 'e-ed.auth';
const COURSES_CACHE_KEY = 'e-ed.courses';
const COURSE_ITEMS_CACHE_KEY = 'e-ed.courseItems';
const ACCOUNTS_BACKUP_KEY = 'e-ed.accounts.backup';
const QUIZ_SOLUTIONS_KEY = 'e-ed.quizSolutions';
let savedAuth = null;
let activeLearnerFullName = null;

// Progress cache for course progress data
const progressCache = new Map();
try {
  const storedAuth = JSON.parse(sessionStorage.getItem(AUTH_KEY) || 'null');
  if (storedAuth && typeof storedAuth.username === 'string' && typeof storedAuth.token === 'string') savedAuth = storedAuth;
} catch {}

// === Render Persistence: localStorage backup for accounts & quiz solutions ===
function backupAccountsToLocalStorage(accounts) {
  try {
    localStorage.setItem(ACCOUNTS_BACKUP_KEY, JSON.stringify(accounts));
  } catch {}
}
function loadAccountsFromLocalStorage() {
  try {
    const data = localStorage.getItem(ACCOUNTS_BACKUP_KEY);
    return data ? JSON.parse(data) : [];
  } catch { return []; }
}
function backupQuizSolutionToLocalStorage(itemid, ansJson, courseid) {
  try {
    const existing = JSON.parse(localStorage.getItem(QUIZ_SOLUTIONS_KEY) || '{}');
    existing[String(itemid)] = { ansJson, courseid, savedAt: Date.now() };
    localStorage.setItem(QUIZ_SOLUTIONS_KEY, JSON.stringify(existing));
  } catch {}
}

// === Video classification and badge helpers (self-contained) ===

// Helper: check if a single lesson is upstream-complete
function isLessonUpstreamComplete(lesson) {
  if (!lesson || typeof lesson !== 'object') return false;
  const percent = Number(lesson.percent ?? lesson.view_percent);
  const isRead = lesson.is_read === 'Y' || lesson.is_read === true;
  const viewSuccess = lesson.view_success === 'Y' || lesson.view_success === true;
  const itemComplete = lesson.item_complete === 'Y' || lesson.item_complete === true;
  const progress = Number(lesson.progress);
  return (Number.isFinite(percent) && percent >= 100) || isRead || viewSuccess || itemComplete || (Number.isFinite(progress) && progress >= 100);
}

// Helper: count only upstream-complete lessons from an array
function countUpstreamCompleteLessons(lessons) {
  if (!Array.isArray(lessons)) return 0;
  return lessons.filter(isLessonUpstreamComplete).length;
}

// Helper: format standardized green completion badge
// Returns null if not yet complete (unloaded/incomplete counts).
// Single item: (100%). Multi-part: (completed/total) — never a bare badge.
function formatCompletionBadge(isVideo, completed, total) {
  const hasValidCounts = Number.isFinite(completed) && Number.isFinite(total) && total > 0;
  if (!hasValidCounts || completed < total) return null;
  if (total === 1) return isVideo ? '✓ ดูครบแล้ว (100%)' : '✓ อ่านแล้ว (100%)';
  return isVideo ? `✓ ดูครบแล้ว (${completed}/${total})` : `✓ อ่านแล้ว (${completed}/${total})`;
}

// Helper: format pending action label for incomplete rows
function formatIncompleteLessonLabel(isVideo, completed, total) {
  const hasValidCounts = Number.isFinite(completed) && Number.isFinite(total) && total > 0;
  if (hasValidCounts) {
    return isVideo ? `ดูคลิป (${completed}/${total})` : `อ่านเนื้อหา (${completed}/${total})`;
  }
  return isVideo ? 'ดูคลิป' : 'อ่านเนื้อหา';
}

// Helper: return only incomplete lessons with their original 1-based indexes
function incompleteLessonEntries(lessons) {
  if (!Array.isArray(lessons)) return [];
  return lessons
    .map((lesson, idx) => ({ lesson, idx: idx + 1 }))
    .filter((entry) => !isLessonUpstreamComplete(entry.lesson));
}

function isVideoLink(lessonLink) {
  if (!lessonLink) return false;
  if (typeof lessonLink === 'object') {
    if (Number(lessonLink.duration || 0) > 0) return true;
    if (String(lessonLink.type || '').toLowerCase() === 'video') return true;
    const isVideoFlag = String(lessonLink.is_video ?? '').toLowerCase();
    if (isVideoFlag === 'y' || isVideoFlag === 'true' || lessonLink.is_video === true) return true;
    const link = lessonLink.lesson_link || lessonLink.href || lessonLink.url || '';
    if (link && isVideoLink(String(link))) return true;
    const titleText = String(lessonLink.title || lessonLink.name || lessonLink.lesson_title || '');
    return /คลิป|วิดีโอ|vdo|video|youtube|youtu\.be|\.mp4|\.webm|\.m3u8|stream|vimeo/i.test(titleText);
  }
  const url = String(lessonLink).toLowerCase();
  return /youtube\.com|youtu\.be/.test(url) ||
    /\.(mp4|webm|ogg|m3u8|mpd|flv|avi|mov)(\?|#|$)/i.test(url) ||
    /stream/i.test(url) ||
    /video|vdo|vimeo|คลิป|วิดีโอ/i.test(url);
}

// Robust video detection for a rendered course row. True when ANY holds:
//  1. Action button says ดูคลิป/ดูทั้งหมด/กำลังดู/ดูครบแล้ว (not อ่านแล้ว/เริ่มทำ/คะแนน),
//     carries the unit-item-video class, or dataset marks it as video.
//  2. Any loaded sub-lesson or the item metadata indicates video
//     (duration > 0, type === 'video', is_video flag, video lesson_link).
//  3. Title/URL matches คลิป|วิดีโอ|VDO|video|youtube|.mp4|.webm|.m3u8.
//  4. Button text includes "ดูคลิป" or "คลิป (" (generic video indicator)
//  5. Lessons have full_time > 0 or duration > 0 (generic video indicator)
// Quiz rows (row.isQuiz / item_type 'Q') are never videos.
function isVideoItem(row) {
  if (!row || typeof row !== 'object') return false;
  if (row.isQuiz === true) return false;
  const itemData = row.itemData && typeof row.itemData === 'object' ? row.itemData : null;
  if (itemData && String(itemData.item_type || '').toUpperCase() === 'Q') return false;

  // 1. Loaded sub-lessons are authoritative: a non-empty lessons array decides
  //    outright (stale button text/class and title words must not re-route
  //    duration-0 reading items like เนื้อหา (2) into the Phase 2 video queue).
  //    Only strong item metadata (duration/type/is_video) may still qualify.
  if (Array.isArray(row.lessons) && row.lessons.length > 0) {
    if (row.lessons.some((lesson) => isVideoLink(lesson))) return true;
    if (itemData) {
      const videoFlag = String(itemData.is_video ?? '').toLowerCase();
      if (Number(itemData.duration || 0) > 0
        || String(itemData.type || '').toLowerCase() === 'video'
        || videoFlag === 'y' || videoFlag === 'true' || itemData.is_video === true) return true;
    }
    return false;
  }
  // Explicitly loaded-but-empty lessons: no video evidence -> Phase 1.
  if (Array.isArray(row.lessons)) return false;

  // 2. Lessons not loaded yet (null/undefined): fall back to item metadata.
  if (itemData && isVideoLink(itemData)) return true;
  if (isVideoLink(row)) return true; // row-as-item: duration/type/title fields on the row itself

  // 3. Action button signals (FALLBACK: only when lessons are not loaded)
  const button = row.actionButton ||
    (typeof row.querySelector === 'function' ? row.querySelector('.unit-item-action') : null);
  if (button) {
    const text = String(button.textContent || '').trim();
    const isDocOrQuizLabel = /อ่านแล้ว|เสร็จสิ้น|ได้\s*\d+\s*คะแนน/.test(text);
    if (!isDocOrQuizLabel && /ดูคลิป|ดูทั้งหมด|กำลังดู|ดูครบแล้ว/.test(text)) return true;
    if (button.classList && typeof button.classList.contains === 'function'
      && button.classList.contains('unit-item-video')) return true;
    const ds = button.dataset || {};
    if (String(ds.type || '').toLowerCase() === 'video' || ds.video === 'true' || ds.isVideo === 'true') return true;
    if (button.href && isVideoLink(String(button.href))) return true;

    // 4. NEW: Button text includes "ดูคลิป" or "คลิป (" (generic video indicator)
    if (text.includes('ดูคลิป') || text.includes('คลิป (')) return true;
  }

  // 3. Rendered title text (Thai titles mentioning clips/videos)
  if (typeof row.querySelector === 'function') {
    try {
      const titleText = String(row.querySelector('.unit-item-title')?.textContent || '');
      if (/คลิป|วิดีโอ|vdo|video/i.test(titleText)) return true;
    } catch { /* title probe is best-effort */ }
  }

  // 5. NEW: Lessons have full_time > 0 or duration > 0 (generic video indicator)
  if (Array.isArray(row.lessons) && row.lessons.length > 0) {
    for (const lesson of row.lessons) {
      const duration = Number(lesson.duration || 0);
      const fullTime = Number(lesson.full_time || 0);
      if (duration > 0 || fullTime > 0) return true;
    }
  }

  return false;
}

// Completed items persistence (survives page reload, shows green styling immediately)
const COMPLETED_ITEMS_KEY = 'e-ed.completedItems';
function markItemCompleted(itemid) {
  try {
    const completed = JSON.parse(localStorage.getItem(COMPLETED_ITEMS_KEY) || '[]');
    const id = String(itemid);
    if (!completed.includes(id)) {
      completed.push(id);
      localStorage.setItem(COMPLETED_ITEMS_KEY, JSON.stringify(completed));
    }
  } catch {}
}
function isItemCompletedInStorage(itemid) {
  try {
    const completed = JSON.parse(localStorage.getItem(COMPLETED_ITEMS_KEY) || '[]');
    return completed.includes(String(itemid));
  } catch { return false; }
}

// === Cross-Course Parallel Video Execution ===
// High-concurrency worker pool for parallel video processing across courses.
// Max 8 workers with 1,500-2,500ms staggered launches to avoid burst rate limits.
class VideoWorkerPool {
  constructor(maxWorkers = 8) {
    this.maxWorkers = maxWorkers;
    this.queue = [];
    this.active = new Map();
    this.completed = 0;
    this.failed = 0;
  }

  async add(task) {
    return new Promise((resolve, reject) => {
      this.queue.push({ task, resolve, reject });
      this.process();
    });
  }

  async process() {
    while (this.active.size < this.maxWorkers && this.queue.length > 0) {
      if (allCoursesAbortRequested) {
        // Drain queued tasks as Cancelled so their add() promises settle;
        // otherwise Promise.allSettled in Phase 2 would hang after a stop.
        while (this.queue.length > 0) {
          const queued = this.queue.shift();
          queued.reject(new Error('Cancelled'));
        }
        break;
      }
      const { task, resolve, reject } = this.queue.shift();
      const workerId = `worker-${Date.now()}-${Math.random()}`;
      this.active.set(workerId, task);
      // Stagger start by 1,500-2,500ms to avoid burst rate limit triggers (8 workers launch over 12-20s)
      const staggerMs = 1500 + Math.floor(Math.random() * 1001);
      await delay(staggerMs);
      task.execute()
        .then((result) => {
          this.completed++;
          resolve(result);
        })
        .catch((error) => {
          this.failed++;
          reject(error);
        })
        .finally(() => {
          this.active.delete(workerId);
          this.process();
        });
    }
  }

  getStatus() {
    return {
      active: this.active.size,
      queued: this.queue.length,
      maxWorkers: this.maxWorkers,
      completed: this.completed,
      failed: this.failed
    };
  }

  clear() {
    this.queue = [];
    this.active.clear();
    this.completed = 0;
    this.failed = 0;
  }
}

// === Global Quiz Rate Gate (Prevent HTTP 403) ===

/**
 * GlobalStepQueue enforces a minimum gap between consecutive /step heartbeat
 * requests across ALL active workers. Workers still sleep their own random
 * 20–30s stride locally, but every outbound /step network call is routed
 * through this serial pacer so upstream sees ≤ 1 request per 1,500ms,
 * staying below Laravel's per-minute throttle without losing concurrency.
 */
class GlobalStepQueue {
  constructor(minGapMs = 1500) {
    this.minGapMs = minGapMs;
    this.queue = [];
    this.lastStepAt = 0;
    this.activeStepCount = 0;
    this.processing = false;
  }

  /**
   * Acquire the queue and wait until at least minGapMs have elapsed since the
   * last /step call. Returns immediately if this is the first call.
   */
  async acquire() {
    const waitMs = Math.max(0, this.minGapMs - (Date.now() - this.lastStepAt));
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    this.lastStepAt = Date.now();
    this.activeStepCount++;
  }

  release() {
    this.activeStepCount = Math.max(0, this.activeStepCount - 1);
  }

  getStatus() {
    return {
      minGapMs: this.minGapMs,
      lastStepAt: this.lastStepAt,
      activeSteps: this.activeStepCount
    };
  }
}

/** Global singleton instance shared by all VideoWorkerPool workers. */
const globalStepQueue = new GlobalStepQueue(1500);

function getQuizSolutionFromLocalStorage(itemid) {
  try {
    const all = JSON.parse(localStorage.getItem(QUIZ_SOLUTIONS_KEY) || '{}');
    return all[String(itemid)] || null;
  } catch { return null; }
}

let currentCourses = [];
let activeCourse = null;
let batchAbortRequested = false;
let batchCancelWait = null;
let batchRunning = false;
let allCoursesAbortRequested = false;

// === Batch course ordering and skip helpers (self-contained) ===
// "รันทุกวิชาตามลำดับ" runs standard courses first and defers English /
// >60-item courses to the end. The skip flag aborts only the currently
// active course (Phase 1 loop or Phase 2 task) without cancelling the batch.
let skipCurrentCourse = false;
let currentBatchCard = null;
const skippedBatchCards = new Set();

function getCourseTitleText(courseData) {
  const course = courseData || {};
  return [course.subject_th, course.name_th, course.name, course.subject_en, course.name_en, course.title]
    .filter((value) => value != null && value !== '')
    .join(' ');
}

// Helper function to get course progress
function getCourseProgress(courseId, recid) {
  // Mock implementation - in real app this would fetch from server
  const progressCacheKey = `${courseId}:${recid}`;
  return progressCache.get(progressCacheKey) || null;
}

// Helper function to check if course is deferred (English or >60 items)
function isDeferredCourse(course) {
  const courseTitle = getCourseTitleText(course).toLowerCase();
  const isEnglish = /english|อังกฤษ|en/i.test(courseTitle);
  
  const itemCount = getCourseItemCount(course);
  const isLargeCourse = itemCount > 60;
  
  return isEnglish || isLargeCourse;
}

function getCourseItemCount(card) {
  const course = (card && card.courseData) || card || {};
  const direct = [
    course.item_count, course.total_items, course.total_item_count, course.item_total,
    course.items_count, course.lesson_count, course.total_lessons, course.quiz_count,
    course.total_quizzes, course.num_items, course.count,
  ].map((value) => Number(value)).find((value) => Number.isFinite(value) && value > 0);
  if (direct != null) return direct;
  if (Array.isArray(course.items)) return course.items.length;
  if (Array.isArray(course.lessons)) return course.lessons.length;
  if (Array.isArray(course.quizzes)) return course.quizzes.length;
  return 0;
}

function isDeferredBatchCourse(card) {
  const course = (card && card.courseData) || card || {};
  return /อังกฤษ|English/i.test(getCourseTitleText(course)) || getCourseItemCount(card) > 60;
}

function partitionBatchCourses(cards) {
  const standardCourses = [];
  const deferredCourses = [];
  for (const card of cards || []) {
    (isDeferredBatchCourse(card) ? deferredCourses : standardCourses).push(card);
  }
  return { standardCourses, deferredCourses, orderedCourses: [...standardCourses, ...deferredCourses] };
}

function setCurrentBatchCard(card) {
  currentBatchCard = card || null;
  skipCurrentCourse = false; // Reset skip flag for the new card
}

function clearCurrentBatchCard(card) {
  if (!card || currentBatchCard === card) currentBatchCard = null;
}

function requestSkipCurrentCourse() {
  if (currentBatchCard) skippedBatchCards.add(currentBatchCard);
  skipCurrentCourse = true;
}

function wasBatchCourseSkipped(card) {
  return !!card && skippedBatchCards.has(card);
}

function isBatchCourseCancelled(card, batchAborted = false) {
  return !!batchAborted
    || wasBatchCourseSkipped(card)
    || (!!skipCurrentCourse && currentBatchCard === card);
}

function resetBatchSkipState() {
  // skipCurrentCourse reset pattern
  skipCurrentCourse = false;
  currentBatchCard = null;
  skippedBatchCards.clear();
}

// === Global Quiz Rate Gate (Prevent HTTP 403) ===
// Shared mutex ensuring 2500-3000ms spacing between quiz submissions across all courses
class GlobalQuizRateGate {
  constructor(minSpacingMs = 2500, maxSpacingMs = 3000) {
    this.minSpacingMs = minSpacingMs;
    this.maxSpacingMs = maxSpacingMs;
    this.lastQuizTime = 0;
    this.pendingQuiz = null;
  }

  // Wait for required spacing before allowing quiz submission
  async waitForQuizTurn() {
    const now = Date.now();
    const timeSinceLastQuiz = now - this.lastQuizTime;
    const requiredWait = Math.max(0, this.minSpacingMs - timeSinceLastQuiz);
    
    if (requiredWait > 0) {
      await new Promise(resolve => setTimeout(resolve, requiredWait));
    }
    
    this.lastQuizTime = Date.now();
    return this.lastQuizTime;
  }

  // Wrap sendQuizAnswer with rate limiting
  async sendQuizAnswer(courseId, recid, quizId, answers) {
    await this.waitForQuizTurn();
    return sendQuizAnswer(courseId, recid, quizId, answers);
  }
}

const globalQuizRateGate = new GlobalQuizRateGate();

let username = savedAuth?.username || '';
let token = savedAuth?.token || '';

function closePreviewModal() {
  previewModal.hidden = true;
  previewModal.setAttribute('aria-hidden', 'true');
  previewModalEndpoint.value = '';
  previewModalToken.value = '';
  previewModalContent.textContent = '';
  previewReturnFocus?.focus();
}

document.querySelector('#preview-modal-close').addEventListener('click', closePreviewModal);
document.querySelector('#preview-modal-close-btn').addEventListener('click', closePreviewModal);
previewModal.addEventListener('click', (event) => {
  if (event.target === previewModal) closePreviewModal();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !previewModal.hidden) closePreviewModal();
  if (event.key === 'Escape' && !customPayloadModal.hidden) closeCustomPayloadModal();
});
function closeCustomPayloadModal() {
  customPayloadModal.hidden = true;
  customPayloadModal.setAttribute('aria-hidden', 'true');
  document.querySelector('#custom-payload-open').focus();
}

document.querySelector('#custom-payload-open').addEventListener('click', () => {
  customPayloadResponse.textContent = '';
  customPayloadModal.hidden = false;
  customPayloadModal.setAttribute('aria-hidden', 'false');
  customPayloadInput.focus();
});
document.querySelector('#manage-accounts-open').addEventListener('click', async () => {
  accountsMessage.hidden = true;
  accountsModal.hidden = false;
  accountsModal.setAttribute('aria-hidden', 'false');
  document.querySelector('#accounts-modal-close').focus();
  await loadAccounts();
});
function closeAccountsModal() {
  accountsModal.hidden = true;
  accountsModal.setAttribute('aria-hidden', 'true');
  document.querySelector('#manage-accounts-open').focus();
}
document.querySelector('#accounts-modal-close').addEventListener('click', closeAccountsModal);
document.querySelector('#accounts-modal-close-btn').addEventListener('click', closeAccountsModal);
accountsModal.addEventListener('click', (event) => {
  if (event.target === accountsModal) closeAccountsModal();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !accountsModal.hidden) closeAccountsModal();
});
document.querySelector('#custom-payload-close').addEventListener('click', closeCustomPayloadModal);
document.querySelector('#custom-payload-close-btn').addEventListener('click', closeCustomPayloadModal);
customPayloadModal.addEventListener('click', (event) => {
  if (event.target === customPayloadModal) closeCustomPayloadModal();
});
customPayloadSubmit.addEventListener('click', async () => {
  let parsed;
  try {
    parsed = JSON.parse(customPayloadInput.value);
  } catch (error) {
    customPayloadResponse.textContent = `JSON parse error: ${error.message}`;
    return;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    customPayloadResponse.textContent = 'JSON body must be an object.';
    return;
  }

  const isHeartbeat = parsed.lessonid !== undefined && parsed.lessonid !== null;
  let endpoint = '/api/heartbeat';
  if (!isHeartbeat) {
    const itemId = Number(parsed.itemid);
    if (!Number.isInteger(itemId) || itemId <= 0) {
      customPayloadResponse.textContent = 'itemid must be a positive number.';
      return;
    }
    endpoint = `/api/sync/batch/${encodeURIComponent(itemId)}`;
  }

  customPayloadSubmit.disabled = true;
  customPayloadSubmit.textContent = 'กำลังยิง API...';
  customPayloadResponse.textContent = 'กำลังส่งคำขอ…';
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'X-EED-Token': token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(parsed)
    });
    const raw = await response.text();
    let data;
    try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
    customPayloadResponse.textContent = `HTTP ${response.status}\n${typeof data === 'string' ? data : JSON.stringify(data, null, 4)}`;

    if (response.ok && parsed.courseid && parsed.recid) {
      progressCache.delete(`${parsed.courseid}:${parsed.recid}`);
      await Promise.all([
        loadCourseProgress(parsed.courseid, parsed.recid),
        loadCourseItems(parsed.courseid, parsed.recid)
      ]);
    }
  } catch (error) {
    customPayloadResponse.textContent = error.message || 'ส่งคำขอไม่สำเร็จ';
  } finally {
    customPayloadSubmit.disabled = false;
    customPayloadSubmit.textContent = 'ส่ง Payload';
  }
});
previewModal.addEventListener('click', async (event) => {
  const copyButton = event.target.closest('.inspector-copy');
  if (!copyButton) return;
  const field = document.getElementById(copyButton.dataset.copyTarget);
  const text = field.value ?? field.textContent;
  try {
    await navigator.clipboard.writeText(text);
    copyButton.textContent = 'Copied';
  } catch {
    copyButton.textContent = 'Copy failed';
  }
});

async function inspectQuizPayload(button, course, itemData) {
  const itemId = String(itemData.itemid || itemData.item_id);
  previewReturnFocus = button;
  previewModalEndpoint.value = 'กำลังโหลดข้อมูล…';
  previewModalToken.value = token;
  previewModalContent.textContent = 'กำลังโหลดข้อมูล…';
  previewModal.querySelectorAll('.inspector-copy').forEach((copyButton) => { copyButton.textContent = 'Copy'; });
  previewModal.hidden = false;
  previewModal.setAttribute('aria-hidden', 'false');
  document.querySelector('#preview-modal-close').focus();

  try {
    const quizQuery = new URLSearchParams({
      recid: String(course.recid || ''),
      itemid: itemId,
      openid: String(course.open_id || course.openid || ''),
      courseid: String(course.course_id || course.id || '')
    });
    const response = await fetch(`/api/sync/inspect/${encodeURIComponent(itemId)}?${quizQuery}`, {
      headers: { Authorization: `Bearer ${token}`, 'X-EED-Token': token }
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'โหลดข้อมูลแบบทดสอบไม่สำเร็จ');

    previewModalEndpoint.value = data.endpointUrl || '';
    const quizData = data.quizData;
    const items = Array.isArray(quizData) ? quizData : [quizData?.quiz, quizData?.data?.quiz, quizData?.item?.quiz, quizData?.questions, quizData?.data]
      .find(Array.isArray);
    if (!items) throw new Error('ไม่พบโครงสร้างรายการคำถามใน API response');

    const recid = Number(course.recid);
    const numericItemId = Number(itemId);
    const courseId = Number(course.course_id ?? course.id ?? items[0]?.courseid);
    if (![recid, numericItemId, courseId].every(Number.isFinite)) {
      throw new Error('ไม่พบ recid, itemid หรือ courseid ที่เป็นตัวเลข');
    }
    const openid = String(course.open_id || course.openid || '');
    previewModalContent.textContent = `recid = ${recid}\nitemid = ${numericItemId}\n"openid": ${JSON.stringify(openid)},\n${JSON.stringify(items, null, 4)}`;
  } catch (error) {
    previewModalContent.textContent = error.message || 'โหลดข้อมูลไม่สำเร็จ';
  }
}

async function activateSession(result) {
  if (!result?.username || !result?.token) throw new Error('รูปแบบข้อมูลเข้าสู่ระบบไม่ถูกต้อง');
  username = result.username;
  token = result.token;
  currentCourses = [];
  activeCourse = null;
  progressCache.clear();
  try { sessionStorage.setItem(AUTH_KEY, JSON.stringify({ username, token })); } catch {}
  loginScreen.hidden = true;
  courseScreen.hidden = true;
  coursesScreen.hidden = false;
  history.replaceState({ view: 'courses' }, '', '#courses');
  await loadCourses();
  renderLearnerGreeting(activeLearnerFullName, username);
}

async function loadAccounts() {
  accountsList.textContent = 'กำลังโหลดบัญชี…';
  try {
    const query = new URLSearchParams({ activeUsername: username });
    const response = await fetch(`/api/accounts?${query}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'โหลดบัญชีไม่สำเร็จ');
    
    const serverAccounts = data.accounts || [];
    const localAccounts = loadAccountsFromLocalStorage();
    
    // Render Persistence: if server has fewer accounts than localStorage backup,
    // re-sync missing accounts to server (e.g., after Render redeploy)
    if (localAccounts.length > serverAccounts.length) {
      const serverUsernames = new Set(serverAccounts.map(a => a.username.toLowerCase()));
      const missing = localAccounts.filter(a => !serverUsernames.has(a.username.toLowerCase()));
      if (missing.length > 0) {
        try {
          for (const acct of missing) {
            await fetch('/api/accounts/bulk', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ accounts: [acct] })
            });
          }
          // Reload after re-sync
          const retryRes = await fetch(`/api/accounts?${query}`);
          const retryData = await retryRes.json();
          if (retryRes.ok) {
            renderSavedAccounts(retryData.accounts || []);
            backupAccountsToLocalStorage(retryData.accounts || []);
            return;
          }
        } catch {}
      }
    }
    
    // Backup server accounts to localStorage for resilience
    backupAccountsToLocalStorage(serverAccounts);
    renderSavedAccounts(serverAccounts);
  } catch (error) {
    // Fallback to localStorage backup if server fetch fails
    const localAccounts = loadAccountsFromLocalStorage();
    if (localAccounts.length > 0) {
      renderSavedAccounts(localAccounts);
    } else {
      accountsList.textContent = '';
      accountsMessage.textContent = error.message || 'โหลดบัญชีไม่สำเร็จ';
      accountsMessage.hidden = false;
    }
  }
}

function renderSavedAccounts(accounts) {
  accountsList.replaceChildren();
  if (!accounts.length) {
    accountsList.textContent = 'ยังไม่มีบัญชีที่บันทึกไว้';
    return;
  }
  for (const account of accounts) {
    const card = document.createElement('article');
    card.className = 'saved-account-card';
    card.dataset.accountId = account.id;
    const heading = document.createElement('div');
    heading.className = 'saved-account-heading';
    const label = document.createElement('strong');
    label.textContent = account.label || account.username;
    heading.append(label);
    if (account.active) {
      const badge = document.createElement('span');
      badge.className = 'saved-account-badge';
      badge.textContent = 'กำลังใช้งานอยู่';
      heading.append(badge);
    }
    const metadata = document.createElement('p');
    metadata.className = 'saved-account-meta';
    const lastActive = account.lastActiveAt ? new Date(account.lastActiveAt).toLocaleString('th-TH') : 'ยังไม่เคยเข้าใช้';
    metadata.textContent = `ผู้ใช้: ${account.username} · รหัสผ่าน: ${account.maskedPassword || '••••••'} · ใช้ล่าสุด: ${lastActive}`;
    const actions = document.createElement('div');
    actions.className = 'saved-account-actions';
    const login = document.createElement('button');
    login.type = 'button';
    login.className = 'button button-primary';
    login.dataset.accountAction = 'login';
    login.textContent = 'เข้าใช้งานทันที';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'button button-quiet';
    remove.dataset.accountAction = 'delete';
    remove.textContent = 'ลบ';
    const error = document.createElement('p');
    error.className = 'saved-account-error';
    error.hidden = true;
    actions.append(login, remove);
    card.append(heading, metadata, actions, error);
    accountsList.append(card);
  }
}

async function saveAccounts(payload, form) {
  accountsMessage.hidden = true;
  try {
    const response = await fetch('/api/accounts/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, activeUsername: username })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'บันทึกบัญชีไม่สำเร็จ');
    form.reset();
    await loadAccounts();
    accountsMessage.textContent = `บันทึกแล้ว ${data.added} บัญชี · อัปเดต ${data.updated} บัญชี`;
    accountsMessage.hidden = false;
  } catch (error) {
    accountsMessage.textContent = error.message || 'บันทึกบัญชีไม่สำเร็จ';
    accountsMessage.hidden = false;
  }
}

accountSingleForm.addEventListener('submit', (event) => {
  event.preventDefault();
  saveAccounts({
    label: accountSingleForm.elements.label.value,
    username: accountSingleForm.elements.username.value,
    password: accountSingleForm.elements.password.value
  }, accountSingleForm);
});
accountBulkForm.addEventListener('submit', (event) => {
  event.preventDefault();
  saveAccounts({ bulkText: document.querySelector('#accounts-bulk-input').value }, accountBulkForm);
});

accountsList.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-account-action]');
  if (!button) return;
  const card = button.closest('.saved-account-card');
  const error = card.querySelector('.saved-account-error');
  error.hidden = true;
  button.disabled = true;
  try {
    if (button.dataset.accountAction === 'delete') {
      const response = await fetch(`/api/accounts/${encodeURIComponent(card.dataset.accountId)}`, { method: 'DELETE' });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || 'ลบบัญชีไม่สำเร็จ');
      }
      await loadAccounts();
      return;
    }
    button.textContent = 'กำลังเข้าสู่ระบบ…';
    const response = await fetch(`/api/accounts/${encodeURIComponent(card.dataset.accountId)}/login`, { method: 'POST' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'เข้าสู่ระบบไม่สำเร็จ');
    closeAccountsModal();
    await activateSession(result);
  } catch (requestError) {
    error.textContent = requestError.message || 'ดำเนินการไม่สำเร็จ';
    error.hidden = false;
  } finally {
    button.disabled = false;
    if (button.dataset.accountAction === 'login') button.textContent = 'เข้าใช้งานทันที';
  }
});

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginMessage.hidden = true;
  loginButton.disabled = true;
  loginButton.querySelector('span:first-child').textContent = 'กำลังเข้าสู่ระบบ…';

  try {
    const response = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: loginForm.elements.username.value.trim(),
        password: loginForm.elements.password.value
      })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองอีกครั้ง');
    await activateSession(result);
    loginForm.elements.password.value = '';
  } catch (error) {
    loginMessage.textContent = error.message || 'เชื่อมต่อไม่สำเร็จ กรุณาลองอีกครั้ง';
    loginMessage.hidden = false;
  } finally {
    loginButton.disabled = false;
    loginButton.querySelector('span:first-child').textContent = 'เข้าสู่ระบบ';
  }
});

function logout() {
  try { sessionStorage.removeItem(AUTH_KEY); } catch {}
  clearCachedCourses();
  clearCachedCourseItems();
  isCourseItemsRefreshing = false;
  username = '';
  token = '';
  currentCourses = [];
  progressCache.clear();
  coursesScreen.hidden = true;
  courseScreen.hidden = true;
  loginScreen.hidden = false;
  loginMessage.hidden = true;
  history.replaceState({ view: 'login' }, '', window.location.pathname);
  loginForm.elements.username.focus();
}

document.querySelector('#logout-button').addEventListener('click', logout);
document.querySelector('#course-logout-button').addEventListener('click', logout);

document.querySelector('#course-back').addEventListener('click', () => {
  if (history.state?.view === 'course') history.back();
  else {
    courseScreen.hidden = true;
    coursesScreen.hidden = false;
  }
});

window.addEventListener('popstate', () => {
  if (!token) return;
  if (history.state?.view === 'course') {
    const course = currentCourses.find((item) => String(item.course_id || item.id) === String(history.state.courseId));
    if (course) openCourse(course, false).catch((error) => {
      console.error('Course opening error:', error);
      window.alert(error.message || 'เปิดรายวิชาไม่สำเร็จ');
    });
  } else {
    courseScreen.hidden = true;
    coursesScreen.hidden = false;
  }
});

function showState(message, { error = false, retry = false } = {}) {
  const box = document.createElement('div');
  box.className = `state-box${error ? ' state-error' : ''}`;
  const text = document.createElement('p');
  text.textContent = message;
  box.append(text);
  if (retry) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button button-quiet';
    button.textContent = 'ลองอีกครั้ง';
    button.addEventListener('click', loadCourses);
    box.append(button);
  }
  coursesContent.replaceChildren(box);
}

function courseEntries(data) {
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object') {
    for (const value of Object.values(data)) {
      if (Array.isArray(value)) return value;
    }
    return [data];
  }
  return [];
}

async function registerCourseForUser(course, openId = course.open_id || course.openid) {
  const courseId = course.course_id || course.id;
  if (!courseId) throw new Error('ไม่พบรหัสรายวิชา');
  if (!String(openId || '').trim()) throw new Error('ไม่พบ open_id ของรายวิชา');
  const response = await fetch(`/api/courses/${encodeURIComponent(courseId)}/register`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
        'X-EED-Token': token,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ open_id: String(openId || '') })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'ลงทะเบียนไม่สำเร็จ');
  if (!data?.recid) throw new Error(data?.message || 'ลงทะเบียนสำเร็จแต่ไม่พบ recid ในผลตอบกลับ');
  course.recid = data.recid;
  clearCachedCourses();
  clearCachedCourseItems();
  return data.recid;
}

function makeCourseLink(course, openCourseAction = () => openCourse(course)) {
  const courseId = course.course_id || course.id;
  const link = document.createElement('a');
  link.className = 'course-action';
  link.href = `#course/${encodeURIComponent(courseId)}`;
  link.textContent = 'เข้าทำ';
  link.openCourseAction = openCourseAction;
  link.addEventListener('click', async (event) => {
    event.preventDefault();
    try {
      await link.openCourseAction();
    } catch (error) {
      console.error('Course opening error:', error);
      window.alert(error.message || 'เปิดรายวิชาไม่สำเร็จ');
    }
  });
  return link;
}

function renderCourses(data) {
  const courses = courseEntries(data);
  currentCourses = courses;
  if (!courses.length) {
    showState('ไม่พบรายวิชาในภาคเรียนนี้');
    return;
  }

  const list = document.createElement('div');
  list.className = 'course-list';
  courses.forEach((course, index) => {
    const card = document.createElement('article');
    card.className = 'course-card';
    card.courseData = course;
    card.openCourseAction = (options) => openCourse(course, true, options);
    const value = (...keys) => keys.map((key) => course?.[key]).find((item) => item != null && item !== '');
    const hero = document.createElement('div');
    hero.className = 'course-hero';
    const courseId = value('course_id', 'id');
    const recid = value('recid');
    const openId = value('open_id', 'openid');
    const isRegistered = Boolean(recid);
    let action;
    if (isRegistered && courseId) {
      action = makeCourseLink(course, card.openCourseAction);
    } else {
      action = document.createElement('button');
      action.type = 'button';
      action.className = 'course-action course-action-register';
      action.textContent = 'ลงทะเบียน';
      action.disabled = !courseId;
      action.addEventListener('click', async () => {
        action.disabled = true;
        action.textContent = 'กำลังลงทะเบียน…';
        try {
          const registeredRecid = await registerCourseForUser(course, openId);
          const link = makeCourseLink(course);
          action.replaceWith(link);
          progressValue.textContent = 'กำลังโหลด…';
          loadProgress(courseId, registeredRecid, progressValue, progressTrack, progressBar);
        } catch (error) {
          action.disabled = false;
          action.textContent = 'ลองลงทะเบียนอีกครั้ง';
          progressValue.textContent = error.message;
        }
      });
    }
    action.setAttribute('aria-label', `${isRegistered ? 'เข้าทำ' : 'ลงทะเบียน'} ${value('subject_th', 'name_th', 'name') || 'รายวิชา'}`);
    hero.append(action);

    const details = document.createElement('div');
    details.className = 'course-details';
    const code = document.createElement('h2');
    code.className = 'course-code';
    code.textContent = value('module_code', 'code', 'course_code') || `วิชาที่ ${String(index + 1).padStart(2, '0')}`;
    details.append(code);

    const addLine = (icon, text, className = '') => {
      if (!text) return;
      const line = document.createElement('p');
      line.className = `course-line ${className}`.trim();
      const symbol = document.createElement('span');
      symbol.className = 'course-line-icon';
      symbol.setAttribute('aria-hidden', 'true');
      symbol.textContent = icon;
      const content = document.createElement('span');
      content.textContent = text;
      line.append(symbol, content);
      details.append(line);
    };
    addLine('▤', value('subject_th', 'name_th', 'name'), 'course-title-th');
    addLine('▤', value('subject_en', 'name_en'), 'course-title-en');

    const start = value('start_date_th', 'start_date_en', 'start_date');
    const end = value('end_date_th', 'end_date_en', 'end_date');
    if (start || end) {
      const dates = document.createElement('p');
      dates.className = 'course-dates';
      dates.textContent = `▦  ${start || '—'}  ถึง  ${end || '—'}`;
      details.append(dates);
    }
    // Add course selection checkbox
    const checkboxWrapper = document.createElement('div');
    checkboxWrapper.className = 'course-checkbox-wrapper';
    checkboxWrapper.setAttribute('data-course-id', courseId);
    
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'course-checkbox';
    checkbox.setAttribute('data-course-id', courseId);
    checkbox.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleCourseSelection(courseId, checkboxWrapper);
    });
    
    checkboxWrapper.append(checkbox);
    card.append(checkboxWrapper);

    const progress = document.createElement('div');
    progress.className = 'course-progress';
    const progressHeading = document.createElement('div');
    progressHeading.className = 'course-progress-heading';
    const progressLabel = document.createElement('span');
    progressLabel.textContent = 'ความคืบหน้า';
    const progressValue = document.createElement('strong');
    card.progressValue = progressValue;
    progressValue.textContent = recid ? 'กำลังโหลด…' : 'ยังไม่มีข้อมูล';
    progressHeading.append(progressLabel, progressValue);
    const progressTrack = document.createElement('div');
    progressTrack.className = 'progress-track';
    progressTrack.setAttribute('role', 'progressbar');
    progressTrack.setAttribute('aria-label', `ความคืบหน้า ${value('subject_th', 'name_th', 'name') || 'รายวิชา'}`);
    progressTrack.setAttribute('aria-valuemin', '0');
    progressTrack.setAttribute('aria-valuemax', '100');
    const progressBar = document.createElement('span');
    progressBar.className = 'progress-bar';
    progressTrack.append(progressBar);
    progress.append(progressHeading, progressTrack);
    details.append(progress);
    card.append(hero, details);
    list.append(card);
    if (courseId && recid) card.progressPromise = loadProgress(courseId, recid, progressValue, progressTrack, progressBar);
  });
  coursesContent.replaceChildren(list);
  
  // Show course selection controls if there are courses
  const courseSelectionControls = document.getElementById('course-selection-controls');
  if (courses.length > 0) {
    courseSelectionControls.classList.remove('hidden');
    updateSelectedCoursesCount();
  } else {
    courseSelectionControls.classList.add('hidden');
  }
  
  // Show video target selector
  const videoTargetSelector = document.getElementById('video-target-selector');
  if (videoTargetSelector && courses.length > 0) {
    videoTargetSelector.classList.remove('hidden');
  } else if (videoTargetSelector) {
    videoTargetSelector.classList.add('hidden');
  }
}

// Course Selection Functions
let selectedCourses = new Set();

function toggleCourseSelection(courseId, checkboxWrapper) {
  const checkbox = checkboxWrapper.querySelector('.course-checkbox');
  if (selectedCourses.has(courseId)) {
    selectedCourses.delete(courseId);
    checkboxWrapper.classList.remove('checked');
    checkbox.checked = false;
  } else {
    selectedCourses.add(courseId);
    checkboxWrapper.classList.add('checked');
    checkbox.checked = true;
  }
  updateSelectedCoursesCount();
}

function updateSelectedCoursesCount() {
  const countElement = document.getElementById('selected-courses-count');
  countElement.textContent = selectedCourses.size;
}

function selectAllCourses() {
  const checkboxWrappers = document.querySelectorAll('.course-checkbox-wrapper');
  checkboxWrappers.forEach(wrapper => {
    const courseId = wrapper.getAttribute('data-course-id');
    const checkbox = wrapper.querySelector('.course-checkbox');
    selectedCourses.add(courseId);
    wrapper.classList.add('checked');
    checkbox.checked = true;
  });
  updateSelectedCoursesCount();
}

function clearCourseSelection() {
  selectedCourses.clear();
  const checkboxWrappers = document.querySelectorAll('.course-checkbox-wrapper');
  checkboxWrappers.forEach(wrapper => {
    const checkbox = wrapper.querySelector('.course-checkbox');
    wrapper.classList.remove('checked');
    checkbox.checked = false;
  });
  updateSelectedCoursesCount();
}

function getSelectedCourses() {
  if (selectedCourses.size === 0) {
    // If no courses are selected, return all incomplete courses
    return currentCourses.filter(course => {
      const courseId = course.course_id || course.id;
      const recid = course.recid;
      return !recid || !isCourseComplete(courseId);
    });
  }
  // Return only selected courses
  return currentCourses.filter(course => {
    const courseId = course.course_id || course.id;
    return selectedCourses.has(courseId);
  });
}

function runSelectedCourses() {
  const selected = getSelectedCourses();
  if (selected.length === 0) {
    window.alert('ไม่มีวิชาที่จะรัน โปรดเลือกวิชาอย่างน้อย 1 วิชา');
    return;
  }
  
  // Hide the video target selector when running selected courses
  const videoTargetSelector = document.getElementById('video-target-selector');
  videoTargetSelector.classList.add('hidden');
  
  // Get video target percent from selector
  const videoTargetSelect = document.getElementById('video-target-percent');
  const targetPercent = videoTargetSelect ? parseInt(videoTargetSelect.value, 10) : 100;
  
  // Run selected courses in parallel with video target
  runParallelCourses(selected.map(course => course.course_id || course.id), {
    targetPercent: targetPercent
  });
}

function renderLearnerGreeting(fullName, username) {
  const name = fullName && typeof fullName === 'string' ? fullName : username;
  learnerGreeting.innerHTML = '';
  const greeting = document.createTextNode('สวัสดี, คุณ');
  const separator = document.createElement('span');
  separator.className = 'separator';
  separator.textContent = '·';
  learnerGreeting.append(greeting, separator, document.createTextNode(name));
}

async function loadProgress(courseId, recid, value, track, bar) {
  try {
    const data = await fetchProgress(courseId, recid);
    if (activeCourse && String(activeCourse.course_id || activeCourse.id) === String(courseId)) {
      activeCourse.percent = Number(data.learn_percent);
    }
    const percent = Number(data.learn_percent);
    if (!Number.isFinite(percent)) throw new Error('ไม่พบข้อมูลเปอร์เซ็นต์');
    const display = Math.max(0, Math.min(100, percent));
    const course = currentCourses.find((item) => String(item.course_id || item.id) === String(courseId));
    if (course) course.percent = display;
    value.textContent = `${Math.round(display)}%`;
    bar.style.width = `${display}%`;
    track.setAttribute('aria-valuenow', String(Math.round(display)));
    track.hidden = false;
  } catch (error) {
    console.warn(`[Progress] Failed to load progress for course ${courseId}:${recid}:`, error.message);
    value.textContent = 'โหลดไม่สำเร็จ';
    track.hidden = true;
  }
}

async function fetchProgress(courseId, recid) {
  const key = `${courseId}:${recid}`;
  if (!progressCache.has(key)) {
    const query = new URLSearchParams({ recid });
    const request = fetch(`/api/courses/${encodeURIComponent(courseId)}/progress?${query}`, {
      headers: { Authorization: `Bearer ${token}`, 'X-EED-Token': token }
    }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'โหลดความก้าวหน้าไม่สำเร็จ');
      return data;
    });
    progressCache.set(key, request);
  }
  try {
    return await progressCache.get(key);
  } catch (error) {
    progressCache.delete(key);
    throw error;
  }
}

function formatMetric(value) {
  const number = value == null || value === '' ? NaN : Number(value);
  return Number.isFinite(number) ? number.toLocaleString('th-TH', { maximumFractionDigits: 1 }) : '—';
}

function makeProgressCard({ title, icon, count, countLabel, percent, percentLabel }) {
  const card = document.createElement('article');
  card.className = 'progress-card';
  const heading = document.createElement('h3');
  heading.className = 'progress-card-heading';
  const symbol = document.createElement('span');
  symbol.setAttribute('aria-hidden', 'true');
  symbol.textContent = icon;
  heading.append(symbol, document.createTextNode(title));

  const metrics = document.createElement('div');
  metrics.className = 'progress-card-metrics';
  const countMetric = document.createElement('div');
  countMetric.className = 'progress-metric';
  const countValue = document.createElement('strong');
  countValue.textContent = count;
  const countText = document.createElement('span');
  countText.textContent = countLabel;
  countMetric.append(countValue, countText);
  const divider = document.createElement('span');
  divider.className = 'progress-divider';
  divider.setAttribute('aria-hidden', 'true');
  const percentMetric = document.createElement('div');
  percentMetric.className = 'progress-metric progress-metric-percent';
  const percentValue = document.createElement('strong');
  const percentNumber = percent == null || percent === '' ? NaN : Number(percent);
  const normalizedPercent = Number.isFinite(percentNumber) ? Math.max(0, Math.min(100, percentNumber)) : null;
  percentValue.textContent = normalizedPercent == null ? '—' : `${formatMetric(normalizedPercent)}%`;
  const percentText = document.createElement('span');
  percentText.textContent = percentLabel;
  percentMetric.append(percentValue, percentText);
  metrics.append(countMetric, divider, percentMetric);

  const track = document.createElement('div');
  track.className = 'stats-progress-track';
  if (normalizedPercent != null) {
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-label', `${title} ${percentLabel}`);
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');
    track.setAttribute('aria-valuenow', String(normalizedPercent));
    const bar = document.createElement('span');
    bar.style.width = `${normalizedPercent}%`;
    track.append(bar);
  } else {
    track.hidden = true;
  }
  card.append(heading, metrics, track);
  return card;
}

async function loadCourseProgress(courseId, recid) {
  const container = document.querySelector('#course-progress-stats');
  container.replaceChildren();
  const loading = document.createElement('p');
  loading.className = 'progress-loading';
  loading.textContent = 'กำลังโหลดความก้าวหน้า…';
  container.append(loading);
  try {
    const data = await fetchProgress(courseId, recid);
    const topicCount = `${formatMetric(data.topic_success)} / ${formatMetric(data.topic_total)}`;
    const scoreCount = `${formatMetric(data.score_student)} / ${formatMetric(data.score_total)}`;
    container.replaceChildren(
      makeProgressCard({ title: 'หัวข้อการเรียน', icon: '▮', count: topicCount, countLabel: 'จำนวนที่สำเร็จ / ทั้งหมด', percent: data.learn_percent, percentLabel: 'ความก้าวหน้า' }),
      makeProgressCard({ title: 'คะแนน', icon: '▥', count: scoreCount, countLabel: 'คะแนนที่ได้ / คะแนนเต็ม', percent: data.score_percent, percentLabel: 'คิดเป็น' })
    );
  } catch (error) {
    const message = document.createElement('p');
    message.className = 'progress-error';
    message.textContent = error.message || 'โหลดความก้าวหน้าไม่สำเร็จ';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'button button-quiet';
    retry.textContent = 'ลองอีกครั้ง';
    retry.addEventListener('click', () => loadCourseProgress(courseId, recid));
    container.replaceChildren(message, retry);
  }
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Quiz submissions run as background jobs server-side (POST returns 202 +
// jobId). Poll every 2s, mirroring the server's remainingSeconds onto the
// button, and resolve with the job result once status === 'done'.
async function pollSyncJob(jobId, btn, questionCount) {
  const deadline = Date.now() + 10 * 60 * 1000;
  for (;;) {
    if (Date.now() > deadline) {
      const error = new Error('หมดเวลารอการส่งคำตอบ');
      error.status = 408;
      throw error;
    }
    const res = await fetch(`/api/sync/job/${encodeURIComponent(jobId)}`, {
      headers: { Authorization: `Bearer ${token}`, 'X-EED-Token': token }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const error = new Error(data.error || `ตรวจสอบสถานะการส่งคำตอบไม่สำเร็จ (${res.status})`);
      error.status = res.status;
      throw error;
    }
    if (data.status === 'done') return data.result;
    if (data.status === 'error') {
      const error = new Error(data.error || 'ส่งคำตอบไม่สำเร็จ');
      error.status = data.httpStatus || 502;
      throw error;
    }
    const remaining = Math.max(0, Number(data.remainingSeconds) || 0);
    if (btn) {
      btn.textContent = remaining > 0
        ? `ทบทวน ${questionCount} ข้อ (${remaining}s)`
        : 'กำลังส่งคำตอบ...';
    }
    await delay(2000);
  }
}

async function fetchKvLookup(prompt, candidates) {
  const response = await fetch('/api/sync/kv/lookup', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
        'X-EED-Token': token,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ prompt, candidates })
  });
  if (!response.ok) return null;
  const data = await response.json();
  return data?.id || null;
}

async function fetchKvSave(prompt, option) {
  try {
    await fetch('/api/sync/kv/save', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'X-EED-Token': token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ prompt, option })
    });
  } catch {
    // Cache write failures are non-fatal
  }
}

function isRowCompleted(row, button = row.actionButton) {
  if (!button) return false;
  
  // Guard against false green badges: multi-part items with NaN counts or unloaded lessons
  const text = button.textContent.trim();
  
  // Never treat NaN/NaN badges as complete
  if (text.includes('NaN/NaN') || text.includes('(NaN/')) return false;
  
  // Multi-part items with parenthesized titles (e.g., "เนื้อหา (2)") are NOT complete 
  // until lessons are loaded and verified
  if (row.itemData && typeof row.itemData.title === 'string') {
    const parenthesizedMatch = row.itemData.title.match(/\(\d+\)\s*$/);
    if (parenthesizedMatch) {
      // For multi-part items, require loaded AND verified lessons
      if (!Array.isArray(row.lessons) || row.lessons.length === 0) return false;
      const allLessonsComplete = row.lessons.every((lesson) => {
        const percent = Number(lesson.percent);
        const isRead = lesson.is_read === 'Y' || lesson.is_read === true;
        const viewSuccess = lesson.view_success === 'Y' || lesson.view_success === true;
        const itemComplete = lesson.item_complete === 'Y' || lesson.item_complete === true;
        const progress = Number(lesson.progress);
        return (percent >= 100) || isRead || viewSuccess || itemComplete || (progress >= 100);
      });
      return allLessonsComplete;
    }
  }
  
  // Upstream truth wins over button text: check all completion signals
  if (Array.isArray(row.lessons) && row.lessons.length > 0) {
    const allLessonsComplete = row.lessons.every((lesson) => {
      const percent = Number(lesson.percent);
      const isRead = lesson.is_read === 'Y' || lesson.is_read === true;
      const viewSuccess = lesson.view_success === 'Y' || lesson.view_success === true;
      const itemComplete = lesson.item_complete === 'Y' || lesson.item_complete === true;
      const progress = Number(lesson.progress);
      
      // Any upstream completion signal means this lesson is done
      return (percent >= 100) || isRead || viewSuccess || itemComplete || (progress >= 100);
    });
    if (allLessonsComplete) return true;
  }
  
  // Live pacing labels like "คลิป 1/2 (60%)..." are never complete.
  const pctMatch = text.match(/\(\s*(\d+(?:\.\d+)?)\s*%\s*\)/);
  if (pctMatch && Number(pctMatch[1]) < 100) return false;
  if (/ได้\s*\d+\s*คะแนน/.test(text)) return true;
  if (/ดูคลิป|เริ่มทำ|ลองใหม่/.test(text)) return false;
  return /เสร็จสิ้น|ดูแล้ว|สำเร็จ/.test(text);
}

stopAllCourseButton.addEventListener('click', () => {
  batchAbortRequested = true;
  batchCancelWait?.();
  stopAllCourseButton.disabled = true;
  courseBatchStatus.textContent = 'กำลังหยุดหลังรายการปัจจุบัน…';
});

skipCurrentCourseButton.addEventListener('click', () => {
  if (skipCurrentCourse || !currentBatchCard) return; // Prevent multiple clicks / no active course

  const courseName = getCourseTitleText(currentBatchCard.courseData) || 'Unknown Course';
  requestSkipCurrentCourse();

  skipCurrentCourseButton.disabled = true;
  skipCurrentCourseButton.textContent = 'กำลังข้าม...';
  allCoursesBatchStatus.textContent = `ข้ามวิชา: ${courseName} กำลังไปวิชาถัดไป...`;
  console.info(`Skipping current course: ${courseName}`);
});

stopAllCoursesButton.addEventListener('click', () => {
  allCoursesAbortRequested = true;
  batchAbortRequested = true;
  batchCancelWait?.();
  stopAllCoursesButton.disabled = true;
  allCoursesBatchStatus.textContent = 'กำลังหยุดหลังรายการปัจจุบัน…';
});

async function runCurrentCourseQueue({ isCancelled = () => false, filter = null, mode = 'normal' } = {}) {
  const courseId = activeCourse?.course_id || activeCourse?.id;
  const recid = activeCourse?.recid;
  const result = { completedCount: 0, skippedCount: 0, failedCount: 0, retryItems: [] };
  if (!courseId || !recid) return result;

  // Track items that should be moved to Phase 2 video queue from Phase 1
  const itemsToMoveToPhase2 = [];

  const renderedRows = [...document.querySelectorAll('#course-items-list .unit-item')]
    .map((row) => ({ row, button: row.actionButton }));
  const rows = renderedRows;
  batchRunning = true;
  // 403 latch: a quiz item only fires once per sync cycle; if the item
  // returns 403 (needsReview with status 403), mark it as failed and
  // skip it in this run instead of retrying. The queue's catch block
  // still applies backoff for subsequent items.
  const firedItems = new Set();
  // Escalating cooldown backoff: consecutive 403s wait 30s, 60s, 120s (cap)
  // instead of firing the next item immediately and resetting upstream's
  // cooldown timer. The wait stays cancellable via the stop buttons.
  let consecutive403 = 0;
  const waitForCooldown = async () => {
    consecutive403++;
    const waitMs = Math.min(120000, 30000 * (2 ** (consecutive403 - 1)));
    courseBatchStatus.textContent = `ติดเวลาคูลดาวน์ (403) · รอ ${Math.round(waitMs / 1000)} วินาที (ครั้งที่ ${consecutive403})`;
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        batchCancelWait = null;
        resolve();
      }, waitMs);
      batchCancelWait = () => {
        clearTimeout(timer);
        batchCancelWait = null;
        resolve();
      };
    });
  };
  try {
    for (let i = 0; i < rows.length; i++) {
      if (isCancelled() || batchAbortRequested) break;
      const { row, button } = rows[i];
      let needsReview = false;
      // Check if row is actually complete (guards against NaN badges and unloaded multi-part items)
      const isActuallyComplete = isRowCompleted(row, button);
      if (isActuallyComplete) {
        result.skippedCount++;
        courseBatchStatus.textContent = `ข้ามรายการที่ ${i + 1} (เสร็จแล้ว)`;
        continue;
      }
      
      // For multi-part items with parenthesized titles but no loaded lessons, 
      // fetch lessons first before processing
      if (row.itemData && typeof row.itemData.title === 'string') {
        const parenthesizedMatch = row.itemData.title.match(/\(\d+\)\s*$/);
        if (parenthesizedMatch && (!Array.isArray(row.lessons) || row.lessons.length === 0)) {
          try {
            courseBatchStatus.textContent = `กำลังโหลดบทเรียนเพิ่มเติมสำหรับ ${row.itemData.title}...`;
            const loadedLessons = await row.loadLessons();
            row.initializeLessons(loadedLessons);
            // Re-check completion after loading lessons
            if (isRowCompleted(row, button)) {
              result.skippedCount++;
              courseBatchStatus.textContent = `ข้ามรายการที่ ${i + 1} (โหลดเสร็จแล้วเสร็จแล้ว)`;
              continue;
            }
          } catch (error) {
            console.warn('Failed to load lessons for multi-part item:', error);
            // Continue with processing if lessons can't be loaded
          }
        }
      }

      // MID-FLIGHT SAFETY NET: In Phase 1 mode, check if item is actually a video
      // If it is, abort Phase 1 execution and push to Phase 2 video queue
      if (mode === 'phase1' && filter === 'non-video') {
        const isVideo = isVideoItem(row);
        if (isVideo) {
          // This item is a video but was processed in Phase 1 - move it to Phase 2
          itemsToMoveToPhase2.push({ row, button, index: i });
          result.skippedCount++;
          courseBatchStatus.textContent = `ข้ามรายการที่ ${i + 1} (คลิปที่ต้องย้ายไป Phase 2)`;
          continue;
        }
      }

      // Filter support for two-phase processing (docs/quizzes first, then videos)
      // Uses isVideoItem(row) which checks button text, duration, and URL patterns
      if (filter) {
        const isVideo = isVideoItem(row);
        if (filter === 'non-video' && isVideo) continue;
        if (filter === 'video-only' && !isVideo) continue;
      }
      // Single-fire: skip items already attempted and rejected with 403
      // earlier in this run (e.g. duplicate rows for the same quiz).
      const quizKey = row.isQuiz ? String(row.itemData?.itemid || row.itemData?.item_id || '') : '';
      if (quizKey && firedItems.has(quizKey)) {
        if (button) {
          button.textContent = 'Needs Review (403)';
          button.disabled = false;
          button.classList.remove('is-complete');
        }
        courseBatchStatus.textContent = `รายการที่ ${i + 1} ติดคูลดาวน์แล้วในรอบนี้ · ข้าม (Needs Review 403)`;
        await waitForCooldown();
        continue;
      }
      courseBatchStatus.textContent = `กำลังดำเนินการรายการที่ ${i + 1}/${rows.length}...`;
      row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (quizKey) firedItems.add(quizKey);
      try {
        if (typeof row.executeAction !== 'function') throw new Error('ไม่พบตัวดำเนินการของรายการ');
        const completed = await row.executeAction();
        if (completed?.needsReview) {
          needsReview = true;
          result.skippedCount++;
          if (completed.status === 403) {
             // Add to retry queue for automatic Phase 1 retry after cooldown
             result.retryItems.push({
               row,
               button,
               index: i,
               execute: async () => row.executeAction()
             });
            // Quiz 403s surface as needsReview (not thrown), so back off here
            // before touching the next item; immediate retries reset the
            // upstream cooldown timer.
            await waitForCooldown();
          } else {
            courseBatchStatus.textContent = `รายการที่ ${i + 1} ต้องตรวจสอบ (${completed.status}) · กำลังไปต่อ`;
          }
        } else if (!completed && button) {
          button.textContent = 'ลองใหม่';
          button.disabled = false;
          button.classList.remove('is-complete');
          result.failedCount++;
        } else {
          result.completedCount++;
          consecutive403 = 0;
        }
      } catch (error) {
        console.error('Batch item error:', error);
        if (error.status === 403 || /ใจเย็น/.test(error.message)) {
          await waitForCooldown();
        }
        if (button) {
          button.textContent = 'ลองใหม่';
          button.disabled = false;
          button.classList.remove('is-complete');
        }
        result.failedCount++;
      }
      if (!needsReview && !isCancelled() && !batchAbortRequested && i < rows.length - 1) {
        await new Promise((resolve) => {
          const timer = setTimeout(() => {
            batchCancelWait = null;
            resolve();
          }, 1200);
          batchCancelWait = () => {
            clearTimeout(timer);
            batchCancelWait = null;
            resolve();
          };
        });
      }
    }

  // Process items that were moved from Phase 1 to Phase 2 (mid-flight safety net)
  if (itemsToMoveToPhase2.length > 0 && !isCancelled() && !batchAbortRequested) {
    courseBatchStatus.textContent = `ย้าย ${itemsToMoveToPhase2.length} รายการจาก Phase 1 ไปยัง Phase 2...`;
    for (const { row, button, index } of itemsToMoveToPhase2) {
      if (isCancelled() || batchAbortRequested) break;
      
      try {
        courseBatchStatus.textContent = `กำลังดำเนินการรายการที่ ${index + 1} (คลิปจาก Phase 2)...`;
        row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        
        if (typeof row.executeAction !== 'function') throw new Error('ไม่พบตัวดำเนินการของรายการ');
        const completed = await row.executeAction();
        
        if (completed?.needsReview) {
          result.skippedCount++;
          if (completed.status === 403) {
             // Add to retry queue for automatic Phase 1 retry after cooldown
             result.retryItems.push({
               row,
               button,
               index: i,
               execute: async () => row.executeAction()
             });
            await waitForCooldown();
          }
        } else if (!completed && button) {
          button.textContent = 'ลองใหม่';
          button.disabled = false;
          button.classList.remove('is-complete');
          result.failedCount++;
        } else {
          result.completedCount++;
          consecutive403 = 0;
        }
      } catch (error) {
        console.error('Phase 2 item error:', error);
        if (error.status === 403 || /ใจเย็น/.test(error.message)) {
          await waitForCooldown();
        }
        if (button) {
          button.textContent = 'ลองใหม่';
          button.disabled = false;
          button.classList.remove('is-complete');
        }
        result.failedCount++;
      }
      
      if (!isCancelled() && !batchAbortRequested && index < itemsToMoveToPhase2.length - 1) {
        await new Promise((resolve) => {
          const timer = setTimeout(() => {
            batchCancelWait = null;
            resolve();
          }, 1200);
          batchCancelWait = () => {
            clearTimeout(timer);
            batchCancelWait = null;
            resolve();
          };
        });
      }
      }
    }
  } finally {
    batchRunning = false;
  }
  return result;
}

runAllCourseButton.addEventListener('click', async () => {
  if (isCourseItemsRefreshing) return;
  const courseId = activeCourse?.course_id || activeCourse?.id;
  const recid = activeCourse?.recid;
  if (!courseId || !recid) return;

  batchAbortRequested = false;
  runAllCourseButton.disabled = true;
  stopAllCourseButton.disabled = false;
  stopAllCourseButton.hidden = false;
  courseBatchStatus.hidden = false;
  let result = { completedCount: 0, skippedCount: 0, failedCount: 0 };
  try {
    result = await runCurrentCourseQueue({ isCancelled: () => batchAbortRequested });
  } finally {
    const stopped = batchAbortRequested;
    batchAbortRequested = false;
    batchCancelWait = null;
    runAllCourseButton.disabled = false;
    stopAllCourseButton.disabled = false;
    stopAllCourseButton.hidden = true;
    courseBatchStatus.textContent = stopped ? 'หยุดตามคำขอแล้ว' : `คิวรายวิชาเสร็จแล้ว · สำเร็จ ${result.completedCount} · ข้ามแล้ว ${result.skippedCount} · ไม่สำเร็จ ${result.failedCount}`;
    progressCache.delete(`${courseId}:${recid}`);
    loadCourseProgress(courseId, recid);
    loadCourseItems(courseId, recid);
  }
});

// === Live Activity Monitor ===
const liveActivityMonitor = {
  // State
  activeCourses: new Map(), // courseId -> course activity data
  logEntries: [],
  maxLogEntries: 200,
  currentTab: 'courses',
  autoScrollLog: true,

  // Initialize activity monitor
  init() {
    // Create tab switching handlers
    const coursesTab = document.querySelector('#courses-tab');
    const activityTab = document.querySelector('#activity-tab');
    const coursesScreen = document.querySelector('#courses-screen');
    const activityScreen = document.querySelector('#activity-screen');
    const miniStatus = document.querySelector('#activity-mini-status');

    if (coursesTab && activityTab && coursesScreen && activityScreen) {
      coursesTab.addEventListener('click', () => this.switchTab('courses'));
      activityTab.addEventListener('click', () => this.switchTab('activity'));
    }

    // Create mini status bar if it doesn't exist
    if (!miniStatus) {
      const miniStatusEl = document.createElement('div');
      miniStatusEl.id = 'activity-mini-status';
      miniStatusEl.innerHTML = `
        <div class="activity-mini-status-content">
          <span class="activity-mini-status-text" id="mini-status-text">กำลังทำวิชา...</span>
          <span class="activity-mini-status-badge" id="mini-status-badge">0 วิชา</span>
        </div>
        <button class="activity-mini-status-button" id="mini-status-view-btn">ดูรายละเอียดสด</button>
      `;
      document.body.appendChild(miniStatusEl);

      document.querySelector('#mini-status-view-btn').addEventListener('click', () => {
        this.switchTab('activity');
      });
    }

    // Initialize log filters
    this.initLogFilters();

    // Initialize log clear button
    document.querySelector('#activity-log-clear')?.addEventListener('click', () => {
      this.clearLog();
    });

    console.log('[LiveActivity] Initialized');
  },

  // Switch between tabs
  switchTab(tabName) {
    const coursesTab = document.querySelector('#courses-tab');
    const activityTab = document.querySelector('#activity-tab');
    const coursesScreen = document.querySelector('#courses-screen');
    const activityScreen = document.querySelector('#activity-screen');

    if (!coursesTab || !activityTab || !coursesScreen || !activityScreen) return;

    this.currentTab = tabName;

    if (tabName === 'courses') {
      coursesTab.setAttribute('aria-selected', 'true');
      activityTab.setAttribute('aria-selected', 'false');
      coursesScreen.hidden = false;
      activityScreen.hidden = true;
      this.updateMiniStatus();
    } else {
      coursesTab.setAttribute('aria-selected', 'false');
      activityTab.setAttribute('aria-selected', 'true');
      coursesScreen.hidden = true;
      activityScreen.hidden = false;
      this.renderActivityMonitor();
    }
  },

  // Log activity event
  logActivity(level, courseId, lessonTitle, message) {
    const entry = {
      id: Date.now() + Math.random(),
      timestamp: new Date(),
      level,
      courseId,
      lessonTitle,
      message
    };

    this.logEntries.push(entry);

    // Keep only the latest 200 entries
    if (this.logEntries.length > this.maxLogEntries) {
      this.logEntries = this.logEntries.slice(-this.maxLogEntries);
    }

    // Render the new log entry
    this.renderLogEntry(entry);
    this.updateKPIs();

    // Auto-scroll to bottom
    if (this.autoScrollLog) {
      const logFeed = document.querySelector('#activity-log-feed');
      if (logFeed) {
        logFeed.scrollTop = logFeed.scrollHeight;
      }
    }
  },

  // Render a single log entry
  renderLogEntry(entry) {
    const logFeed = document.querySelector('#activity-log-feed');
    if (!logFeed) return;

    // Remove placeholder if it exists
    const placeholder = logFeed.querySelector('.activity-log-placeholder');
    if (placeholder) {
      placeholder.remove();
    }

    const timeStr = entry.timestamp.toTimeString().split(' ')[0];
    const levelClass = entry.level.toLowerCase();

    const entryEl = document.createElement('div');
    entryEl.className = `activity-log-entry ${levelClass}`;
    entryEl.innerHTML = `
      <div class="activity-log-time">${timeStr}</div>
      <div class="activity-log-message">${entry.message}</div>
    `;

    logFeed.appendChild(entryEl);
  },

  // Update KPI cards
  updateKPIs() {
    const activeCount = this.activeCourses.size;
    const completedLessons = Array.from(this.activeCourses.values())
      .reduce((sum, course) => sum + (course.completedLessons || 0), 0);
    const pendingCount = Array.from(this.activeCourses.values())
      .filter(course => ['กำลังทำ', 'รอคิว', 'กำลังรอ Retry'].includes(course.status))
      .length;
    const errorCount = Array.from(this.activeCourses.values())
      .reduce((sum, course) => sum + (course.errorCount || 0), 0);

    const kpiActive = document.getElementById('activity-kpi-active');
    const kpiCompleted = document.getElementById('activity-kpi-completed');
    const kpiPending = document.getElementById('activity-kpi-pending');
    const kpiErrors = document.getElementById('activity-kpi-errors');

    if (kpiActive) kpiActive.textContent = activeCount;
    if (kpiCompleted) kpiCompleted.textContent = completedLessons;
    if (kpiPending) kpiPending.textContent = pendingCount;
    if (kpiErrors) kpiErrors.textContent = errorCount;

    this.updateMiniStatus();
  },

  // Update mini status bar
  updateMiniStatus() {
    const activeCount = this.activeCourses.size;
    const miniStatusText = document.getElementById('mini-status-text');
    const miniStatusBadge = document.getElementById('mini-status-badge');

    if (miniStatusText && miniStatusBadge) {
      miniStatusText.textContent = activeCount > 0 ? 'กำลังทำวิชา...' : 'ไม่มีกิจกรรมในปัจจุบัน';
      miniStatusBadge.textContent = `${activeCount} วิชา`;
    }
  },

  // Update course activity
  updateCourseActivity(courseId, patch) {
    if (!this.activeCourses.has(courseId)) {
      this.activeCourses.set(courseId, {
        courseId,
        status: 'รอคิว',
        currentLesson: null,
        progress: 0,
        itemType: null,
        completedLessons: 0,
        errorCount: 0,
        lastUpdated: new Date()
      });
    }

    const course = this.activeCourses.get(courseId);
    Object.assign(course, patch);
    course.lastUpdated = new Date();

    this.updateKPIs();

    // Re-render activity monitor if it's visible
    if (this.currentTab === 'activity') {
      this.renderActivityMonitor();
    }
  },

  // Get course status
  getCourseStatus(courseId) {
    return this.activeCourses.get(courseId) || null;
  },

  // Get log entries
  getLogEntries() {
    return this.logEntries;
  },

  // Initialize log filters
  initLogFilters() {
    const filterButtons = document.querySelectorAll('.activity-filter-button');
    filterButtons.forEach(button => {
      button.addEventListener('click', () => {
        filterButtons.forEach(btn => btn.classList.remove('active'));
        button.classList.add('active');
        this.renderLogFeed(button.dataset.filter);
      });
    });
  },

  // Render log feed with filter
  renderLogFeed(filter = 'all') {
    const logFeed = document.querySelector('#activity-log-feed');
    if (!logFeed) return;

    logFeed.innerHTML = '';

    const filteredEntries = filter === 'all'
      ? this.logEntries
      : this.logEntries.filter(entry => entry.level === filter);

    if (filteredEntries.length === 0) {
      logFeed.innerHTML = '<div class="activity-log-placeholder">ไม่มีกิจกรรมที่ตรงกับการกรอง</div>';
      return;
    }

    filteredEntries.forEach(entry => {
      this.renderLogEntry(entry);
    });
  },

  // Clear log
  clearLog() {
    this.logEntries = [];
    const logFeed = document.querySelector('#activity-log-feed');
    if (logFeed) {
      logFeed.innerHTML = '<div class="activity-log-placeholder">Log ถูกล้างแล้ว</div>';
    }
    this.updateKPIs();
  },

  // Render activity monitor
  renderActivityMonitor() {
    const coursesContainer = document.getElementById('activity-courses');
    if (!coursesContainer) return;

    coursesContainer.innerHTML = '';

    if (this.activeCourses.size === 0) {
      coursesContainer.innerHTML = '<div class="activity-log-placeholder">ไม่มีวิชาที่กำลังทำหรือรอคิว</div>';
      return;
    }

    this.activeCourses.forEach(course => {
      const courseEl = document.createElement('div');
      courseEl.className = 'activity-course-card';

      const statusClass = {
        'กำลังทำ': 'active',
        'รอคิว': 'queued',
        'เสร็จสิ้น': 'success',
        'ข้าม/ผิดพลาด': 'error',
        'กำลังรอ Retry': 'retrying'
      }[course.status] || '';

      const progressPercent = Math.min(course.progress || 0, 100);

      courseEl.innerHTML = `
        <div class="activity-course-header">
          <div class="activity-course-code">${course.courseId || 'Unknown Course'}</div>
          <span class="activity-course-status ${statusClass}">${course.status}</span>
        </div>
        <div class="activity-course-content">
          <div class="activity-course-lesson">
            <div class="activity-course-lesson-title">${course.currentLesson || 'ไม่มีข้อมูล'}</div>
            ${course.itemType ? `<span class="activity-course-lesson-type">${course.itemType}</span>` : ''}
            <div class="activity-course-progress">
              <div class="activity-course-progress-bar">
                <div class="activity-course-progress-fill" style="width: ${progressPercent}%"></div>
              </div>
              <div class="activity-course-progress-text">${progressPercent}% · เป้าหมาย ${course.targetPercent || 60}%</div>
            </div>
          </div>
        </div>
      `;

      coursesContainer.appendChild(courseEl);
    });

    // Render log feed
    this.renderLogFeed('all');
  }
};

// Initialize activity monitor on load
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => liveActivityMonitor.init());
} else {
  liveActivityMonitor.init();
}

// === Course Sync Job Queue ===
const JOB_QUEUE_KEY = 'e-ed.activeJobId';
const JOB_POLL_INTERVAL_MS = 3000; // Poll every 3 seconds

class CourseSyncJobQueue {
  constructor() {
    this.activeJobId = null;
    this.pollInterval = null;
    this.isPolling = false;
    this.token = token;
  }

  // Start a new course sync job
  async startJob(courses, videoTargetPercent = 100) {
    try {
      const response = await fetch('/api/sync/jobs/start', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.token}`,
          'X-EED-Token': this.token
        },
        body: JSON.stringify({
          courses: courses.map(c => c.course_id || c.id),
          videoTargetPercent
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'เริ่มงานซิงค์ไม่สำเร็จ');
      }

      this.activeJobId = data.jobId;

      // Persist to localStorage
      try {
        localStorage.setItem(JOB_QUEUE_KEY, data.jobId);
      } catch {}

      // Start polling
      this.startPolling();

      return data;
    } catch (error) {
      console.error('[JobQueue] Failed to start job:', error);
      throw error;
    }
  }

  // Poll job status
  async pollJobStatus() {
    if (!this.activeJobId) return null;

    try {
      const response = await fetch(`/api/sync/jobs/${encodeURIComponent(this.activeJobId)}`, {
        headers: {
          'Authorization': `Bearer ${this.token}`,
          'X-EED-Token': this.token
        }
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'ตรวจสอบสถานะงานไม่สำเร็จ');
      }

      return data;
    } catch (error) {
      console.error('[JobQueue] Failed to poll job:', error);
      throw error;
    }
  }

  // Stop current job
  async stopJob() {
    if (!this.activeJobId) return null;

    try {
      const response = await fetch(`/api/sync/jobs/${encodeURIComponent(this.activeJobId)}/stop`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.token}`,
          'X-EED-Token': this.token
        }
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'หยุดงานไม่สำเร็จ');
      }

      this.stopPolling();
      this.activeJobId = null;

      // Clear localStorage
      try {
        localStorage.removeItem(JOB_QUEUE_KEY);
      } catch {}

      return data;
    } catch (error) {
      console.error('[JobQueue] Failed to stop job:', error);
      throw error;
    }
  }

  // Start polling job status
  startPolling() {
    if (this.isPolling) return;

    this.isPolling = true;

    // Show stop button
    const stopBtn = document.getElementById('activity-stop-job-btn');
    if (stopBtn) {
      stopBtn.hidden = false;
    }

    const poll = async () => {
      try {
        const job = await this.pollJobStatus();

        if (!job) {
          this.stopPolling();
          return;
        }

        // Update live activity monitor with job status
        if (typeof liveActivityMonitor !== 'undefined' && liveActivityMonitor.updateCourseActivity) {
          liveActivityMonitor.updateCourseActivity('course-sync', {
            status: job.status,
            summary: job.summary,
            perCourse: job.perCourse,
            logs: job.logs
          });
        }

        // Stop polling if job is completed or stopped
        if (job.status === 'completed' || job.status === 'stopped' || job.status === 'failed') {
          this.stopPolling();
        }
      } catch (error) {
        console.error('[JobQueue] Polling error:', error);
      }
    };

    // Initial poll
    poll();

    // Set up interval
    this.pollInterval = setInterval(poll, JOB_POLL_INTERVAL_MS);
  }

  // Stop polling
  stopPolling() {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
    this.isPolling = false;

    // Hide stop button
    const stopBtn = document.getElementById('activity-stop-job-btn');
    if (stopBtn) {
      stopBtn.hidden = true;
    }
  }

  // Get active job ID from localStorage
  static getActiveJobId() {
    try {
      return localStorage.getItem(JOB_QUEUE_KEY) || null;
    } catch {
      return null;
    }
  }

  // Resume from saved job ID
  async resumeJob() {
    const savedJobId = this.getActiveJobId();

    if (!savedJobId) return null;

    try {
      const response = await fetch(`/api/sync/jobs/${encodeURIComponent(savedJobId)}`, {
        headers: {
          'Authorization': `Bearer ${this.token}`,
          'X-EED-Token': this.token
        }
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'โหลดสถานะงานที่บันทึกไว้ไม่สำเร็จ');
      }

      this.activeJobId = savedJobId;

      // Start polling
      this.startPolling();

      return data;
    } catch (error) {
      console.error('[JobQueue] Failed to resume job:', error);
      throw error;
    }
  }

  // Cleanup
  destroy() {
    this.stopPolling();
    this.activeJobId = null;

    // Clear localStorage
    try {
      localStorage.removeItem(JOB_QUEUE_KEY);
    } catch {}
  }
}

// Initialize job queue
const jobQueue = new CourseSyncJobQueue();

// Auto-resume job on page load
async function autoResumeJob() {
  const savedJobId = CourseSyncJobQueue.getActiveJobId();
  
  if (savedJobId) {
    try {
      console.log('[JobQueue] Resuming saved job:', savedJobId);
      await jobQueue.resumeJob();
      
      // Show activity tab
      const activityTab = document.querySelector('#activity-tab');
      const activityScreen = document.querySelector('#activity-screen');
      if (activityTab && activityScreen) {
        activityTab.click();
      }
      
      // Show stop button
      const stopBtn = document.getElementById('activity-stop-job-btn');
      if (stopBtn) {
        stopBtn.hidden = false;
      }
      
      console.log('[JobQueue] Successfully resumed job:', savedJobId);
    } catch (error) {
      console.error('[JobQueue] Failed to resume job:', error);
      // Clear localStorage if resume fails
      try {
        localStorage.removeItem(JOB_QUEUE_KEY);
      } catch {}
    }
  }
}

// Auto-resume on page load
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', autoResumeJob);
} else {
  autoResumeJob();
}

// Stop job button
document.getElementById('activity-stop-job-btn')?.addEventListener('click', async () => {
  try {
    await jobQueue.stopJob();
    window.alert('หยุดการทำงานแล้ว');
  } catch (error) {
    window.alert(error.message || 'หยุดการทำงานไม่สำเร็จ');
  }
});

// === Parallel Course Execution (using Job Queue) ===
async function runAllCoursesInParallel() {
  const cards = [...coursesContent.querySelectorAll('.course-card')];
  if (!cards.length) {
    allCoursesBatchStatus.textContent = 'ไม่มีรายวิชาให้ดำเนินการ';
    allCoursesBatchStatus.hidden = false;
    return;
  }

  // Get selected courses or all incomplete courses
  const coursesToRun = getSelectedCourses();

  if (coursesToRun.length === 0) {
    window.alert('ไม่มีวิชาที่จะรัน โปรดเลือกวิชาอย่างน้อย 1 วิชา');
    return;
  }

  // Get video target percent from selector
  const videoTargetSelect = document.getElementById('video-target-percent');
  const targetPercent = videoTargetSelect ? parseInt(videoTargetSelect.value, 10) : 100;

  // Show activity screen
  coursesScreen.hidden = true;
  courseScreen.hidden = true;
  coursesHeadingActions.insertBefore(stopAllCoursesButton, document.querySelector('#logout-button'));
  coursesScreen.insertBefore(allCoursesBatchStatus, coursesContent);

  // Start job queue
  try {
    await jobQueue.startJob(coursesToRun, targetPercent);

    // Update UI
    stopAllCoursesButton.disabled = false;
    stopAllCoursesButton.hidden = false;
    stopAllCourseButton.hidden = true;
    allCoursesBatchStatus.hidden = false;
    allCoursesBatchStatus.classList.add('global-batch-banner');
    stopAllCoursesButton.classList.add('global-batch-stop');

    allCoursesBatchStatus.textContent = 'กำลังทำงานวิชา...';

    // Show activity tab
    const activityTab = document.querySelector('#activity-tab');
    const activityScreen = document.querySelector('#activity-screen');
    if (activityTab && activityScreen) {
      activityTab.click();
    }
  } catch (error) {
    allCoursesBatchStatus.textContent = error.message || 'เริ่มงานซิงค์ไม่สำเร็จ';
    allCoursesBatchStatus.classList.remove('global-batch-banner');
    return;
  }

  // Wait for job to complete
  await new Promise((resolve) => {
    const checkComplete = () => {
      if (!jobQueue.isPolling) {
        resolve();
        return;
      }
      setTimeout(checkComplete, 1000);
    };
    checkComplete();
  });

  // Cleanup
  jobQueue.destroy();
  stopAllCoursesButton.disabled = false;
  stopAllCoursesButton.hidden = true;
  stopAllCourseButton.hidden = true;
  allCoursesBatchStatus.hidden = true;
  allCoursesBatchStatus.classList.remove('global-batch-banner');
  stopAllCoursesButton.classList.remove('global-batch-stop');

  // Reload courses
  await loadCourses();
}

// === Old Parallel Course Execution (commented out - for reference) ===
// async function runAllCoursesInParallelOld() {

  // Defer English / >60-item courses to the end (relative order preserved within each group)
  const { standardCourses, deferredCourses, orderedCourses: orderedIncompleteCourses } =
    partitionBatchCourses(incompleteCourses);
  if (deferredCourses.length > 0) {
    console.info(`Batch order: ${standardCourses.length} standard courses first, then ${deferredCourses.length} English/>60-item courses (ลำดับท้ายสุด)`);
  }
  resetBatchSkipState();

  allCoursesAbortRequested = false;
  batchAbortRequested = false;
  runAllCoursesButton.disabled = true;
  runAllCourseButton.disabled = true;
  skipCurrentCourseButton.disabled = false;
  skipCurrentCourseButton.hidden = false;
  stopAllCoursesButton.disabled = false;
  stopAllCoursesButton.hidden = false;
  stopAllCourseButton.hidden = true;
  allCoursesBatchStatus.hidden = false;
  document.body.append(stopAllCoursesButton, skipCurrentCourseButton, allCoursesBatchStatus);
  stopAllCoursesButton.classList.add('global-batch-stop');
  skipCurrentCourseButton.classList.add('global-batch-skip');
  allCoursesBatchStatus.classList.add('global-batch-banner');

  let completedCourses = 0;
  const skippedCourses = [];
  // 403 retry queue: track failed quiz items during Phase 1 for automatic retry
   const retryQueue = [];
   // 8 concurrent workers with 1,500-2,500ms stagger to stay below Laravel rate limit
  const videoPool = new VideoWorkerPool(8);

  try {
    // Phase 1: Sweep all incomplete documents & quizzes first (in order)
    allCoursesBatchStatus.textContent = `Phase 1: กำลังทำเนื้อหาและแบบทดสอบ (${orderedIncompleteCourses.length} วิชา)...`;
    for (let c = 0; c < orderedIncompleteCourses.length; c++) {
      if (allCoursesAbortRequested) break;

      const card = orderedIncompleteCourses[c];
      const course = card.courseData;
      const code = course?.module_code || course?.code || course?.course_code || `วิชาที่ ${c + 1}`;
      const title = course?.subject_th || course?.name_th || course?.name || '';
      const label = `${code}${title ? ` ${title}` : ''}`;

      setCurrentBatchCard(card);
      if (card.progressPromise) await card.progressPromise;
      if (allCoursesAbortRequested) { clearCurrentBatchCard(card); break; }
      if (wasBatchCourseSkipped(card)) {
        skippedCourses.push(`${label} (ข้ามวิชานี้)`);
        allCoursesBatchStatus.textContent = `ข้ามวิชา ${label} กำลังไปวิชาถัดไป...`;
        clearCurrentBatchCard(card);
        continue;
      }

      const deferredNote = isDeferredBatchCourse(card) ? 'กำลังทำชุดวิชาภาษาอังกฤษ / >60 ข้อ (ลำดับท้ายสุด): ' : '';
      allCoursesBatchStatus.textContent = `${deferredNote}Phase 1: กำลังทำเนื้อหาและแบบทดสอบวิชาที่ ${c + 1}/${orderedIncompleteCourses.length}: ${label}...`;
      try {
        await card.openCourseAction({ isCancelled: () => isBatchCourseCancelled(card, allCoursesAbortRequested) });
        if (allCoursesAbortRequested) break;
        const result = await runCurrentCourseQueue({ isCancelled: () => isBatchCourseCancelled(card, allCoursesAbortRequested), filter: 'non-video', mode: 'phase1' });
        if (wasBatchCourseSkipped(card)) {
          skippedCourses.push(`${label} (ข้ามวิชานี้)`);
          allCoursesBatchStatus.textContent = `ข้ามวิชา ${label} กำลังไปวิชาถัดไป...`;
        } else if (result.failedCount) {
          skippedCourses.push(`${label} (มี ${result.failedCount} รายการไม่สำเร็จ)`);
          allCoursesBatchStatus.textContent = `วิชา ${label}: มี ${result.failedCount} รายการไม่สำเร็จ กำลังไปวิชาถัดไป...`;
          if (result.retryItems?.length) retryQueue.push(...result.retryItems);
        } else {
          completedCourses++;

         // 403 retry queue handling
         if (result.failedCount > 0 && result.retryItems) {
           retryQueue.push(...result.retryItems);
         }
        }
      } catch (error) {
        if (wasBatchCourseSkipped(card)) {
          skippedCourses.push(`${label} (ข้ามวิชานี้)`);
          allCoursesBatchStatus.textContent = `ข้ามวิชา ${label} กำลังไปวิชาถัดไป...`;
        } else {
          skippedCourses.push(`${label} (${error.message || 'ดำเนินการไม่สำเร็จ'})`);
          allCoursesBatchStatus.textContent = `ข้ามวิชา ${label}: ${error.message || 'ดำเนินการไม่สำเร็จ'}`;
          console.error('Course batch error:', error);
        }
      }
      clearCurrentBatchCard(card);
      skipCurrentCourseButton.disabled = false;
      skipCurrentCourseButton.textContent = 'ข้ามวิชานี้';

      if (!allCoursesAbortRequested && c < orderedIncompleteCourses.length - 1) {
        await delay(1500);
      }
    }

    // Phase 1 complete: Check if we have any 403 failures that need retry
     if (!allCoursesAbortRequested && retryQueue.length > 0) {
       allCoursesBatchStatus.textContent = `กำลังรอคูลดาวน์ 35 วินาที เพื่อทำข้อสอบที่ติด Needs Review (403) ซ้ำอัตโนมัติ...`;
       await new Promise((resolve) => setTimeout(resolve, 35000));
       
       // Retry up to 3 passes
       for (let retryPass = 1; retryPass <= 3 && !allCoursesAbortRequested && retryQueue.length > 0; retryPass++) {
         allCoursesBatchStatus.textContent = `กำลังรอคูลดาวน์ 40 วินาที (ครั้งที่ ${retryPass} เพื่อทำข้อสอบที่ติด Needs Review (403) ซ้ำอัตโนมัติ...)`;
         await new Promise((resolve) => setTimeout(resolve, 40000));
         
         const itemsToRetry = [...retryQueue];
         retryQueue.length = 0; // Clear the queue for this pass
         
         for (const item of itemsToRetry) {
           if (allCoursesAbortRequested) break;
           
           try {
             allCoursesBatchStatus.textContent = `กำลังทำข้อสอบที่ติด Needs Review (403) ซ้ำอัตโนมัติ (${retryPass}/3)...`;
             await item.execute();
             completedCourses++;

         // 403 retry queue handling
         if (result.failedCount > 0 && result.retryItems) {
           retryQueue.push(...result.retryItems);
         }
           } catch (error) {
             console.error('Retry error:', error);
             if (error.status === 403 || /ใจเย็น/.test(error.message)) {
               retryQueue.push(item);
             }
           }
           
           if (!allCoursesAbortRequested) {
             await delay(2000);
           }
         }
       }
     }

     // Phase 2: Cross-course parallel video pool (up to 8 simultaneous clips with global /step queue)
    if (!allCoursesAbortRequested) {
      const phase2Cards = orderedIncompleteCourses.filter((card) => !wasBatchCourseSkipped(card));
      const videoTasks = phase2Cards.map((card, idx) => ({
        idx,
        course: card.courseData,
        label: `${card.courseData?.module_code || 'วิชา'} ${card.courseData?.subject_th || ''}`.trim() || `วิชาที่ ${idx + 1}`,
        card,
        execute: async () => {
          if (wasBatchCourseSkipped(card)) return { skippedBatchCourse: true };
          setCurrentBatchCard(card);
          try {
            const live = videoPool.getStatus();
            const stepQueue = globalStepQueue.getStatus();
            const deferredNote = isDeferredBatchCourse(card) ? 'กำลังทำชุดวิชาภาษาอังกฤษ / >60 ข้อ (ลำดับท้ายสุด): ' : '';
            allCoursesBatchStatus.textContent = `${deferredNote}Phase 2: กำลังดูคลิปพร้อมกัน ${live.active} คลิป (global /step queue: ${stepQueue.activeSteps} active) ข้าม ${phase2Cards.length} วิชา (เหลือ ${live.active + live.queued} รายการ)...`;
            if (isBatchCourseCancelled(card, allCoursesAbortRequested)) return { skippedBatchCourse: wasBatchCourseSkipped(card) };
            await card.openCourseAction({ isCancelled: () => isBatchCourseCancelled(card, allCoursesAbortRequested) });
            if (wasBatchCourseSkipped(card)) return { skippedBatchCourse: true };
            const result = await runCurrentCourseQueue({ isCancelled: () => isBatchCourseCancelled(card, allCoursesAbortRequested), filter: 'video-only', mode: 'phase2' });
            if (wasBatchCourseSkipped(card)) return { ...result, skippedBatchCourse: true };
            return result;
          } finally {
            clearCurrentBatchCard(card);
            skipCurrentCourseButton.disabled = false;
            skipCurrentCourseButton.textContent = 'ข้ามวิชานี้';
          }
        }
      }));
      allCoursesBatchStatus.textContent = `Phase 2: กำลังดูคลิปพร้อมกัน ${Math.min(videoPool.maxWorkers, videoTasks.length)} คลิป ข้าม ${phase2Cards.length} วิชา (เหลือ ${videoTasks.length} รายการ)...`;

      const videoResults = await Promise.allSettled(videoTasks.map(t => videoPool.add(t)));
      videoResults.forEach((res, i) => {
        if (res.status === 'fulfilled' && res.value) {
          if (res.value.skippedBatchCourse || wasBatchCourseSkipped(videoTasks[i].card)) {
            skippedCourses.push(`${videoTasks[i].label} (ข้ามวิชานี้)`);
          } else {
            completedCourses++;
            if (res.value.failedCount > 0 && res.value.retryItems?.length) {
              retryQueue.push(...res.value.retryItems);
            }
          }
        } else if (res.status === 'rejected') {
          skippedCourses.push(`${videoTasks[i].label}: ${res.reason.message || 'ไม่สำเร็จ'}`);
        }
      });
    }

    // Clean up video pool to prevent memory leaks
    videoPool.clear();

    // Final summary
    const summary = `เสร็จสิ้น${allCoursesAbortRequested ? ' (หยุดตามคำขอ)' : ''} · ทำครบ ${completedCourses} วิชา · ข้าม ${skippedCourses.length} วิชา`;
    allCoursesBatchStatus.textContent = skippedCourses.length
      ? `${summary}\n${skippedCourses.join('\n')}`
      : summary;
  } finally {
    const stopped = allCoursesAbortRequested;
    allCoursesAbortRequested = false;
    batchAbortRequested = false;
    resetBatchSkipState();
    batchCancelWait = null;
    courseScreen.hidden = true;
    coursesScreen.hidden = false;
    history.replaceState({ view: 'courses' }, '', window.location.pathname + window.location.search);
    coursesHeadingActions.insertBefore(skipCurrentCourseButton, document.querySelector('#logout-button'));
    coursesHeadingActions.insertBefore(stopAllCoursesButton, document.querySelector('#logout-button'));
    coursesScreen.insertBefore(allCoursesBatchStatus, coursesContent);
    stopAllCoursesButton.classList.remove('global-batch-stop');
    skipCurrentCourseButton.classList.remove('global-batch-skip');
    allCoursesBatchStatus.classList.remove('global-batch-banner');
    runAllCoursesButton.disabled = false;
    runAllCourseButton.disabled = false;
    skipCurrentCourseButton.disabled = false;
    skipCurrentCourseButton.hidden = true;
    stopAllCoursesButton.disabled = false;
    stopAllCoursesButton.hidden = true;
    await loadCourses();
  }
}

runAllCoursesButton.addEventListener('click', runAllCoursesInParallel);

async function processItemSync(btn, course, itemData) {
  const courseId = Number(course.course_id || course.id);
  const itemId = Number(itemData.itemid || itemData.item_id);
  const recid = String(course.recid || '');
  const openid = String(
    course.openid ||
    course.open_id ||
    ''
  );

  btn.disabled = true;
  btn.textContent = 'กำลังโหลด...';

  try {
    const quizQuery = new URLSearchParams({ recid, itemid: String(itemId), openid, courseid: String(courseId) });
    const itemRes = await fetch(`/api/sync/quiz/${itemId}?${quizQuery}`, {
      headers: { 'Authorization': `Bearer ${token}`, 'X-EED-Token': token }
    });
    const itemJson = await itemRes.json();
    if (!itemRes.ok) {
      const error = new Error(itemJson.error || `โหลดรายการไม่สำเร็จ (${itemRes.status})`);
      error.status = itemRes.status;
      throw error;
    }

    const entries =
      (Array.isArray(itemJson) && itemJson) ||
      itemJson?.quiz ||
      itemJson?.data?.quiz ||
      itemJson?.item?.quiz ||
      itemJson?.questions ||
      itemJson?.data ||
      [];

    if (!Array.isArray(entries) || !entries.length) {
      throw new Error('ไม่พบข้อมูลรายการ');
    }

    // Fetch config for fallback toggle
    const configRes = await fetch('/api/sync/config', {
      headers: { 'Authorization': `Bearer ${token}`, 'X-EED-Token': token }
    });
    if (!configRes.ok) throw new Error(`โหลดการตั้งค่าซิงค์ไม่สำเร็จ (${configRes.status})`);
    const configData = await configRes.json();
    const aiEnabled = configData.aiEnabled === true;
    const enableFallback = configData.enableFallback === true;
    const quizProbeDelay = Number(configData.quizProbeDelayMs) || 700;

    // CACHE-FIRST CHECK: Look for verified solution in quiz_solutions before AI solving
    // Also check localStorage backup for Render persistence (survives redeploy)
    let cachedAnswerMap = {};
    let cacheHit = false;
    let cacheSource = '';
    try {
      const cacheRes = await fetch(`/api/sync/solution-cache/${itemId}`, {
        headers: { Authorization: `Bearer ${token}`, 'X-EED-Token': token }
      });
      const cacheData = await cacheRes.json();
      if (cacheData.found && Array.isArray(cacheData.ansJson)) {
        for (const entry of cacheData.ansJson) {
          if (entry && entry.quizid && entry.ans != null && entry.ans !== '') {
            const ansValue = entry.ans;
            cachedAnswerMap[String(entry.quizid)] = Array.isArray(ansValue)
              ? ansValue.map(String)
              : [String(ansValue)];
          }
        }
        cacheHit = Object.keys(cachedAnswerMap).length > 0;
        if (cacheHit) {
          cacheSource = 'SQLite';
          btn.textContent = `✓ ใช้เฉลยจาก SQLite (${Object.keys(cachedAnswerMap).length} ข้อ)`;
          // Backup to localStorage for Render persistence
          backupQuizSolutionToLocalStorage(itemId, cacheData.ansJson, courseId);
        }
      }
      // Fallback: check localStorage backup if server cache miss (Render reset)
      if (!cacheHit) {
        const localSol = getQuizSolutionFromLocalStorage(itemId);
        if (localSol && Array.isArray(localSol.ansJson)) {
          for (const entry of localSol.ansJson) {
            if (entry && entry.quizid && entry.ans != null && entry.ans !== '') {
              const ansValue = entry.ans;
              cachedAnswerMap[String(entry.quizid)] = Array.isArray(ansValue)
                ? ansValue.map(String)
                : [String(ansValue)];
            }
          }
          cacheHit = Object.keys(cachedAnswerMap).length > 0;
          if (cacheHit) {
            cacheSource = 'localStorage';
            btn.textContent = `✓ ใช้เฉลยจากสำรอง (${Object.keys(cachedAnswerMap).length} ข้อ)`;
            // Re-sync to server SQLite
            try {
              await fetch(`/api/sync/save-solution/${itemId}`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}`, 'X-EED-Token': token, 'Content-Type': 'application/json' },
                body: JSON.stringify({ recid, courseid: courseId, ans: localSol.ansJson })
              });
            } catch {}
          }
        }
      }
    } catch (cacheError) {
      // Cache check failures are non-fatal: fall through to normal flow
      console.warn('Cache check failed:', cacheError.message || cacheError);
    }

    let answerMap = {};
    if (cacheHit) {
      // Use verified cached answers from quiz_solutions — skip AI solving entirely
      answerMap = cachedAnswerMap;
    } else if (aiEnabled) {
      btn.textContent = 'กำลังขอคำตอบจาก AI...';
      const solveRes = await fetch(`/api/sync/solve/${itemId}`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'X-EED-Token': token,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ recid, openid, courseid: courseId })
      });
      if (solveRes.ok) {
        const solveData = await solveRes.json();
        answerMap = solveData.answerMap || {};
      } else {
        const errData = await solveRes.json().catch(() => ({}));
        const error = new Error(errData.error || 'ไม่สามารถขอคำตอบจาก AI ได้');
        error.status = solveRes.status;
        throw error;
      }
    }

    const extractScore = (obj) => {
      if (!obj || typeof obj !== 'object') return { score: null, itemScore: null };
      const scoreKeys = ['score', 'point', 'points', 'total_score', 'sum_score', 'user_score', 'get_score'];
      const itemScoreKeys = ['item_score'];
      let score = null;
      let itemScore = null;

      for (const k of scoreKeys) {
        if (obj[k] != null && obj[k] !== '' && Number.isFinite(Number(obj[k]))) {
          score = Number(obj[k]);
          break;
        }
      }
      for (const k of itemScoreKeys) {
        if (obj[k] != null && obj[k] !== '' && Number.isFinite(Number(obj[k]))) {
          itemScore = Number(obj[k]);
          break;
        }
      }
      return { score, itemScore };
    };

    const stateList = entries.map((entry) => {
      const items = entry.choice || entry.choices || entry.option || entry.options || entry.ans || [];
      const keys = [...new Set(
        items
          .map((c) => c.choice_id ?? c.id ?? c.no ?? c.value)
          .filter((v) => v != null && v !== '')
          .map(String)
      )];
      const quizid = String(entry.question_id || entry.quizid || entry.id);
      const rawQuestionScore = Number(entry.quiz_score ?? entry.score ?? entry.points ?? entry.point ?? 1);
      const isMulti = /^(?:c|checkbox|multi|multiple)$/i.test(String(entry.quiz_type || entry.type || '')) ||
                      entry.is_multiple === true ||
                      entry.multiple === true ||
                      Number(entry.max_ans || 1) > 1 ||
                      (Number.isFinite(rawQuestionScore) && !Number.isInteger(rawQuestionScore) && rawQuestionScore > 0) ||
                      (Array.isArray(answerMap[quizid]) && answerMap[quizid].length > 1);
      const aiAnsRaw = answerMap[quizid];
      let initialAns = [];
      if (Array.isArray(aiAnsRaw)) {
        initialAns = aiAnsRaw.map(String);
      } else if (aiAnsRaw != null && aiAnsRaw !== '') {
        initialAns = [String(aiAnsRaw)];
      } else {
        initialAns = keys.length ? [keys[0]] : ['1'];
      }
      if (!isMulti && initialAns.length > 1) {
        initialAns = [initialAns[0]];
      }
      return {
        quizid,
        quiz_type: entry.quiz_type || (isMulti ? 'C' : 'M'),
        is_multi: Boolean(isMulti),
        ans: initialAns,
        _keys: keys.length ? keys : ['1', '2', '3', '4'],
        _locked: false,
        _prompt: String(entry.question ?? entry.question_text ?? entry.text ?? entry.title ?? `คำถามที่ ${entries.indexOf(entry) + 1}`),
        _choices: items.map((c) => ({
          id: String(c.choice_id ?? c.id ?? c.no ?? c.value ?? ''),
          text: String(c.text ?? c.content ?? c.label ?? c.value ?? '')
        }))
      };
    });

    const questionCount = stateList.length;
    const perQuestionSeconds = Math.max(1, Number(reviewDelayInput.value) || 3);
    // For large quizzes (>20 questions), enforce minimum 5.5s per question to meet upstream pacing requirements
    const effectivePerQuestionSeconds = questionCount > 20 ? Math.max(5.5, perQuestionSeconds) : perQuestionSeconds;
    // Raise cap from 300s to 900s to accommodate large quizzes without premature pacing errors
    const totalDelayMs = Math.min(900000, Math.round(questionCount * effectivePerQuestionSeconds * 1000 * (0.95 + Math.random() * 0.1)));
    let loggedFirst = false;
    const pushState = async () => {
      const payload = {
        recid,
        itemid: itemId,
        openid,
        courseid: courseId,
        ans: stateList.map(({ quizid, quiz_type, is_multi, ans }) => ({
          quizid,
          quiz_type,
          ans: is_multi ? ans : (ans[0] ?? '')
        })),
        is_learn: true,
        // Server enforces this review pace between quiz-session start
        // (getQuiz) and the first sendAnswer on the uncached path.
        delayMs: totalDelayMs
      };

      let res;
      let data;
      let retryCount = 0;
      const maxRetries = 2;

      do {
        res = await fetch(`/api/sync/batch/${itemId}`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'X-EED-Token': token,
            'X-Request-Interval-Seconds': requestIntervalInput.value,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(payload)
        });

        data = await res.json();
        
        if (res.status === 202 && data.jobId) {
          // Background job: poll until the dwell + sendAnswer finish.
          data = await pollSyncJob(data.jobId, btn, stateList.length);
          break;
        } else if (!res.ok) {
          // Auto-retry HTTP 403 pacing errors ("ใจเย็น ค่อย ๆ ทบทวนข้อสอบก่อน")
          if (res.status === 403 && /ใจเย็น|ทบทวน|pacing/.test(data.error || '') && retryCount < maxRetries) {
            retryCount++;
            console.log(`[Quiz] Pacing error 403, retrying (${retryCount}/${maxRetries}) after 60s...`);
            await new Promise(resolve => setTimeout(resolve, 60000));
            continue;
          }
          const error = new Error(data.error || `ส่งคำตอบไม่สำเร็จ (${res.status})`);
          error.status = res.status;
          throw error;
        }
        break;
      } while (retryCount <= maxRetries);

      if (!loggedFirst) {
        console.log('sendAnswer response:', data);
        loggedFirst = true;
      }

      const candidates = [data, data?.data, data?.result, Array.isArray(data?.data) ? data.data[0] : null];
      let val = 0;
      let maxVal = stateList.length;

      for (const c of candidates) {
        const found = extractScore(c);
        if (found.score !== null) {
          val = found.score;
          if (found.itemScore !== null && found.itemScore > 0) maxVal = found.itemScore;
          break;
        }
      }
      return { val, maxVal };
    };

    // The server now runs the review dwell + submission as a background
    // job and answers 202 immediately; pollSyncJob mirrors the server's
    // remainingSeconds onto the button every 2s until it completes.
    let recordRes;
    let recordResult;
    let recordRetryCount = 0;
    const recordMaxRetries = 2;

    do {
      try {
        recordRes = await fetch(`/api/sync/record/${itemId}`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'X-EED-Token': token,
            'X-Request-Interval-Seconds': requestIntervalInput.value,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ recid, openid, courseid: courseId, delayMs: totalDelayMs })
        });
        recordResult = await recordRes.json();

        if (recordRes.status === 202 && recordResult.jobId) {
          recordResult = await pollSyncJob(recordResult.jobId, btn, questionCount);
          break;
        } else if (!recordRes.ok) {
          // Auto-retry HTTP 403 pacing errors for record endpoint
          if (recordRes.status === 403 && /ใจเย็น|ทบทวน|pacing/.test(recordResult.error || '') && recordRetryCount < recordMaxRetries) {
            recordRetryCount++;
            console.log(`[Quiz] Record pacing error 403, retrying (${recordRetryCount}/${recordMaxRetries}) after 60s...`);
            await new Promise(resolve => setTimeout(resolve, 60000));
            continue;
          }
          const error = new Error(recordResult.error || `โหลดคำตอบที่บันทึกไว้ไม่สำเร็จ (${recordRes.status})`);
          error.status = recordRes.status;
          throw error;
        }
        break;
      } catch (error) {
        console.error('[Quiz] Record request failed:', error.message);
        throw error;
      }
    } while (recordRetryCount <= recordMaxRetries);
   
    if (recordResult.complete) {
      const cachedScore = extractScore(recordResult.data);
      btn.disabled = false;
      btn.classList.add('is-complete');
      btn.textContent = `ได้ ${formatMetric(cachedScore.score ?? cachedScore.itemScore ?? stateList.length)} คะแนน · เริ่มทำ`;
      progressCache.delete(`${courseId}:${recid}`);
      return true;
    }

    btn.textContent = aiEnabled ? 'กำลังส่งคำตอบจาก AI...' : 'กำลังส่งคำตอบตั้งต้น...';
    let initial = await pushState();
    let score = Number(initial.val);
    const itemScore = Number(initial.maxVal > 0 ? initial.maxVal : stateList.length);
    btn.textContent = `กำลังซิงก์ (${score}/${itemScore})...`;

    if (Number(score) >= Number(itemScore) && stateList.length > 0) {
      for (let qIndex = 0; qIndex < stateList.length; qIndex++) {
        const node = stateList[qIndex];
        const selectedTexts = node.ans.map((choiceId) => {
          const choice = node._choices.find((c) => c.id === String(choiceId));
          return choice ? choice.text : String(choiceId);
        }).join(' / ');
        await fetchKvSave(node._prompt, selectedTexts);
      }
    }

    // Cache pre-fill: check KV store for already-known answers
    if (enableFallback && Number(score) < Number(itemScore)) {
      btn.textContent = `กำลังตรวจสอบแคช... (${score}/${itemScore})`;
      let allCached = true;
      for (let qIndex = 0; qIndex < stateList.length; qIndex++) {
        const node = stateList[qIndex];
        if (node._locked) continue;
        const cachedId = await fetchKvLookup(node._prompt, node._choices);
        if (cachedId) {
          node.ans = [cachedId];
          node._locked = true;
          console.log(`[KV] Cached hit for question ${node.quizid}: ${cachedId}`);
        } else {
          allCached = false;
        }
      }

      if (allCached && stateList.length > 0) {
        const cached = await pushState();
        const cachedScore = Number(cached.val);
        score = cachedScore;
        btn.textContent = `กำลังซิงก์ (${score}/${itemScore})...`;
        if (Number(score) >= Number(itemScore)) {
          btn.disabled = false;
          btn.textContent = `ได้ ${formatMetric(score)} คะแนน · เริ่มทำ`;
          progressCache.delete(`${courseId}:${recid}`);
          return;
        }
      }
    }

    const fallbackEvents = [];
    // Step 6: Hill-Climbing (Score-Guided Refinement)
    if (enableFallback && Number(score) < Number(itemScore)) {
      let bestScore = score;
      let bestAnswers = stateList.map((node) => [...node.ans]);

      const getCandidates = (node) => {
        const keys = node._keys;
        const current = node.ans;
        const candidates = [];

        if (!node.is_multi) {
          for (const key of keys) {
            if (!current.includes(key)) candidates.push([key]);
          }
        } else {
          for (const key of keys) {
            if (current.length !== 1 || current[0] !== key) candidates.push([key]);
          }
          for (let i = 0; i < keys.length; i++) {
            for (let j = i + 1; j < keys.length; j++) {
              const pair = [keys[i], keys[j]];
              if (JSON.stringify(pair.sort()) !== JSON.stringify([...current].sort())) {
                candidates.push(pair);
              }
            }
          }
          for (const key of keys) {
            if (!current.includes(key)) candidates.push([...current, key]);
            if (current.includes(key) && current.length > 1) {
              candidates.push(current.filter((k) => k !== key));
            }
          }
        }
        return candidates;
      };

      for (let qIndex = 0; qIndex < stateList.length; qIndex++) {
        if (Number(bestScore) >= Number(itemScore)) break;
        const node = stateList[qIndex];
        if (node._locked) continue;

        const candidates = getCandidates(node);
        for (const cand of candidates) {
          if (Number(bestScore) >= Number(itemScore)) break;

          node.ans = cand;
          btn.textContent = `กำลังซิงก์ (${bestScore}/${itemScore})...`;
          await delay(quizProbeDelay);

          const next = await pushState();
          const newScore = Number(next.val);

          if (newScore > bestScore) {
            const selectedTexts = cand.map((choiceId) => {
              const choice = node._choices.find((c) => c.id === String(choiceId));
              return choice ? choice.text : String(choiceId);
            }).join(' / ');
            await fetchKvSave(node._prompt, selectedTexts);

            fallbackEvents.push({
              quizid: node.quizid,
              status: 'hill-climbing improved',
              ai_answer: JSON.stringify(bestAnswers[qIndex]),
              corrected_answer: JSON.stringify(cand),
              score_before: bestScore,
              score_after: newScore
            });
            bestScore = newScore;
            bestAnswers[qIndex] = [...cand];
            stateList.forEach((n, idx) => { n.ans = [...bestAnswers[idx]]; });
            if (bestScore >= Number(itemScore)) break;
          } else {
            node.ans = [...bestAnswers[qIndex]];
          }
        }
        node._locked = true;
      }
      score = bestScore;
    }

    if (fallbackEvents.length) {
      await fetch(`/api/sync/fallback-log/${itemId}`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'X-EED-Token': token,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ events: fallbackEvents })
      }).catch((error) => console.warn('Could not log fallback details:', error));
    }

    const syncComplete = Number(score) >= Number(itemScore);
    btn.disabled = false;
    btn.classList.toggle('is-complete', syncComplete);
    btn.textContent = syncComplete
      ? `ได้ ${formatMetric(score)} คะแนน · เริ่มทำ`
      : `ได้ ${formatMetric(score)}/${formatMetric(itemScore)} คะแนน · ลองใหม่`;
    progressCache.delete(`${courseId}:${recid}`);

    // Update button text with cache feedback
    if (syncComplete) {
      if (cacheHit) {
        btn.textContent = `✓ ได้ ${formatMetric(score)} คะแนน (ใช้เฉลยจาก ${cacheSource})`;
        btn.classList.add('is-complete');
      } else {
        btn.textContent = `✓ ได้ ${formatMetric(score)} คะแนน`;
      }
    }

    // SAVE NEW SOLUTION: After normal/fallback flow passes with full score,
    // persist the verified ans to quiz_solutions so future runs match the cache-first check.
    // Also backup to localStorage for Render persistence.
    if (syncComplete && !cacheHit && stateList.length > 0) {
      try {
        const solutionEntries = stateList.map((node) => ({
          quizid: node.quizid,
          quiz_type: node.quiz_type,
          ans: node.is_multi ? node.ans : (node.ans[0] ?? '')
        }));
        const saveRes = await fetch(`/api/sync/save-solution/${itemId}`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'X-EED-Token': token,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            recid,
            courseid: courseId,
            ans: solutionEntries
          })
        });
        if (saveRes.ok) {
          console.log(`[quiz_solutions] Saved verified solution for itemid ${itemId}`);
          // Backup to localStorage for Render persistence
          backupQuizSolutionToLocalStorage(itemId, solutionEntries, courseId);
          btn.textContent = `✓ ได้ ${formatMetric(score)} คะแนน · บันทึกเฉลยใหม่ลง SQLite แล้ว`;
        } else {
          const saveErr = await saveRes.json().catch(() => ({}));
          console.warn('Could not save quiz solution:', saveErr.error || saveRes.status);
          // Still backup to localStorage even if server save fails
          backupQuizSolutionToLocalStorage(itemId, solutionEntries, courseId);
        }
      } catch (saveError) {
        console.warn('Could not save quiz solution:', saveError.message || saveError);
      }
    }

    return syncComplete;
  } catch (err) {
    console.error('Sync error:', err);
    if (err.status === 400 || err.status === 403) {
      btn.textContent = `Needs Review (${err.status})`;
      btn.disabled = false;
      btn.classList.remove('is-complete');
      return { needsReview: true, status: err.status };
    }
    btn.textContent = 'ลองใหม่';
    btn.disabled = false;
    btn.classList.remove('is-complete');
    return false;
  }
}

async function openCourse(course, push = true, { isCancelled = () => false } = {}) {
  activeCourse = course;
  const courseId = course.course_id || course.id;
  const recid = course.recid;
  const openId = course.open_id || course.openid;
  if (!recid) {
    await registerCourseForUser(course, openId);
    if (isCancelled()) return;
    renderCourses(currentCourses);
  }
  const state = { view: 'course', courseId: String(courseId) };
  if (push) history.pushState(state, '', `#course/${encodeURIComponent(courseId)}`);
  else history.replaceState(state, '', `#course/${encodeURIComponent(courseId)}`);
  coursesScreen.hidden = true;
  courseScreen.hidden = false;
  document.querySelector('#course-title').textContent = course.subject_th || course.name_th || course.name || 'เนื้อหารายวิชา';
  document.querySelector('#course-code-heading').textContent = course.module_code || course.code || '';
  const [, itemsLoaded] = await Promise.all([
    loadCourseProgress(courseId, course.recid),
    loadCourseItems(courseId, course.recid)
  ]);
  if (!itemsLoaded) throw new Error('โหลดเนื้อหารายวิชาไม่สำเร็จ');
}

// Browser-exact pacing (verified live on upstream item 624717): the
// lesson page beats {lessonid,itemid,recid,position} while playing and
// the server credits view_time from real elapsed seconds between
// beats. Position jumps earn nothing beyond elapsed time, and a
// sub-lesson is only done when upstream reports percent>=100. Docs
// (duration=0) complete with one bare beat. Each beat is a short
// request; this loop sleeps in 1x lockstep between beats and mirrors
// the credited percent onto the button.
const LESSON_STEP_SECONDS = 20;

async function postLessonHeartbeatStep(itemId, payload) {
  const maxRetries = 5;
  let retryCount = 0;
  const skipGlobalQueue = payload.skipGlobalQueue === true;

  while (retryCount <= maxRetries) {
    // Only acquire global step queue for non-document beats
    if (!skipGlobalQueue) {
      await globalStepQueue.acquire();
    }

    try {
      const response = await fetch(`/api/sync/lesson/${encodeURIComponent(itemId)}/step`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          Authorization: `Bearer ${token}`,
          'X-EED-Token': token,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        // Handle 429 Too Many Attempts with exponential backoff + retry
        if (response.status === 429) {
          const retryAfter = Number(response.headers.get('Retry-After'));
          const waitSeconds = Number.isFinite(retryAfter) && retryAfter >= 0
            ? Math.min(retryAfter, 15)
            : Math.pow(2, retryCount + 1) * 5; // Exponential backoff: 5, 10, 20, 40, 80...

          await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000));

          if (retryCount >= maxRetries) {
            const error = new Error(data.error || 'อัปเดตความคืบหน้าไม่สำเร็จ');
            error.status = response.status;
            throw error;
          }
          retryCount++;
          globalStepQueue.release();
          continue; // Retry the exact same beat
        }

        // Other errors: throw normally
        const error = new Error(data.error || 'อัปเดตความคืบหน้าไม่สำเร็จ');
        error.status = response.status;
        throw error;
      }
      if (data?.success === false) {
        const error = new Error(data.message || 'e-ed ยังบันทึกบทเรียนไม่สำเร็จ');
        error.status = response.status;
        throw error;
      }

      if (!skipGlobalQueue) {
        globalStepQueue.release();
      }
      return data;

    } catch (error) {
      if (!skipGlobalQueue) {
        globalStepQueue.release();
      }
      if (error.status === 429) {
        const waitSeconds = Math.min(15, Math.pow(2, retryCount + 1) * 5); // 5, 10, 20, 40, 80...
        await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000));
        retryCount++;
        continue;
      }
      throw error;
    }
  }

  throw new Error('Too many retries exceeded');
}

function zeroProgressError(rawResult) {
  const error = new Error('e-ed ยังบันทึกบทเรียนไม่สำเร็จ');
  error.zeroProgress = true;
  error.rawResult = rawResult;
  return error;
}

async function completeOneLesson(btn, itemId, recid, lesson, lessonIndex, totalLessons, targetPercent = 100) {
  const lessonid = Number(lesson.lessonid || lesson.id || '');
  const duration = Math.floor(Number(lesson.duration || 0));
  if (!lessonid || !Number.isFinite(duration) || duration < 0) throw new Error('ข้อมูลบทเรียนไม่ครบ');
  const label = () => (totalLessons > 1 ? `คลิป ${lessonIndex}/${totalLessons}` : 'คลิป');

  // Try to find the courseId for activity monitoring
  let courseId = 'Unknown';
  try {
    if (btn && typeof btn.closest === 'function') {
      courseId = btn.closest('.unit-item')?.dataset?.courseId || 'Unknown';
    }
  } catch (e) {
    courseId = 'Unknown';
  }

  // Safe logging - check if liveActivityMonitor exists
  if (typeof liveActivityMonitor !== 'undefined' && liveActivityMonitor && liveActivityMonitor.logActivity) {
    liveActivityMonitor.logActivity('success', courseId, `บทเรียน ${lessonIndex}`, `เอกสารเสร็จสิ้น (100%)`);
  }

  // Document: 3-5s dwell + one real beat bypassing GlobalStepQueue
  if (duration === 0) {
    // Wait 3-5s for document reading (not video pacing)
    const readDelay = 3000 + Math.floor(Math.random() * 2000);
    await delay(readDelay);
    
    // Send beat directly, bypassing video GlobalStepQueue
    const result = await postLessonHeartbeatStep(itemId, { lessonid, recid, skipGlobalQueue: true, targetPercent });
    
    // Verify upstream completion before showing success (no false green)
    if (Number(result?.percent) >= targetPercent || result?.is_read === 'Y' || result?.view_success === 'Y' || result?.item_complete === 'Y') {
      if (typeof liveActivityMonitor !== 'undefined' && liveActivityMonitor && liveActivityMonitor.logActivity) {
        liveActivityMonitor.logActivity('success', courseId, `บทเรียน ${lessonIndex}`, `เอกสารเสร็จสิ้น (100%)`);
      }
      return result;
    }
    if (typeof liveActivityMonitor !== 'undefined' && liveActivityMonitor && liveActivityMonitor.logActivity) {
      liveActivityMonitor.logActivity('error', courseId, `บทเรียน ${lessonIndex}`, `เอกสารไม่ผ่านเกณฑ์ - Zero progress`);
    }
    throw zeroProgressError(result);
  }

  let credited = Number.isFinite(Number(lesson.view_time)) && lesson.view_time != null ? Number(lesson.view_time) : 0;
  let percent = Number.isFinite(Number(lesson.percent)) && lesson.percent != null
    ? Number(lesson.percent)
    : Math.min(100, Math.floor((credited / duration) * 100));
  if (percent >= targetPercent) {
    if (typeof liveActivityMonitor !== 'undefined' && liveActivityMonitor && liveActivityMonitor.logActivity) {
      liveActivityMonitor.logActivity('success', courseId, `บทเรียน ${lessonIndex}`, `วิดีโอเสร็จสิ้น (${percent}%)`);
    }
    return { percent: Math.min(100, percent), view_time: credited, lessonid };
  }

  let lastResponse = null;
  let stalledBeats = 0;
  // Generous beat budget: drive view_time all the way to the full real
  // duration (e.g. 382s), never bail out after a fixed number of steps.
  // Uses min step 20s for worst-case beat count (random 20-30s steps may need fewer).
  const maxBeats = Math.max(80, Math.ceil(duration / LESSON_STEP_SECONDS) + 60);
  // LOCAL position counter (see edClient.completeLesson): the server
  // credits based on the previous beat's position, so deriving the
  // next position from the lagging credited view_time stalls progress.
  let localPosition = credited;

  const applyResponse = (response, sentPosition) => {
    lastResponse = response;
    const previousCredited = credited;
    if (response?.seeked === true && response.resume_position != null && Number.isFinite(Number(response.resume_position))) {
      credited = Number(response.resume_position);
      localPosition = credited;
    } else if (response?.view_time != null && Number.isFinite(Number(response.view_time))) {
      credited = Number(response.view_time);
    } else {
      credited = sentPosition;
    }
    stalledBeats = credited > previousCredited ? 0 : stalledBeats + 1;
    percent = response?.percent != null && Number.isFinite(Number(response.percent))
      ? Number(response.percent)
      : Math.min(100, Math.floor((credited / duration) * 100));
    btn.textContent = `${label()} (${percent}%)...`;
    
    // Live activity monitor: video heartbeat progress
    if (typeof liveActivityMonitor !== 'undefined' && liveActivityMonitor && liveActivityMonitor.logActivity) {
      liveActivityMonitor.logActivity('info', courseId, `บทเรียน ${lessonIndex}`, `วิดีโอ ${label()}: ${percent}% / เป้าหมาย ${targetPercent}%`);
    }
    if (typeof liveActivityMonitor !== 'undefined' && liveActivityMonitor && liveActivityMonitor.updateCourseActivity) {
      liveActivityMonitor.updateCourseActivity(courseId, {
        progress: percent
      });
    }
  };

  // Attempt 1 — direct full-duration shot. Also primes the server's
  // previous-position cap at `duration` so pacing below credits at the
  // full 1x rate from the first step. If upstream accepts it outright
  // (percent>=targetPercent), we are done in one beat.
  applyResponse(
    await postLessonHeartbeatStep(itemId, { lessonid, recid, position: duration, duration, ended: true, targetPercent }),
    duration
  );

  for (let beat = 1; beat < maxBeats && percent < targetPercent; beat++) {
    if (stalledBeats > 20) break;
    // Random 20-30s step per beat with exact remainder clamping.
    // rawStep is 20..30 inclusive; actualStep clamps to remaining so
    // final beat lands exactly on duration (e.g., 12s when 12s remain).
    // Wait delay matches actualStep so final remainder finishes faster.
    const rawStep = Math.floor(Math.random() * 11) + 20;
    const remaining = Math.max(0, duration - localPosition);
    const actualStep = Math.min(rawStep, remaining);
    await delay(actualStep * 1000);
    localPosition = Math.min(duration, localPosition + actualStep);
    const isEnd = localPosition >= duration;
    applyResponse(
      await postLessonHeartbeatStep(itemId, {
        lessonid, recid, position: localPosition,
        ...(isEnd ? { duration, ended: true } : {}),
        targetPercent
      }),
      localPosition
    );
  }

  if (percent < targetPercent) throw zeroProgressError(lastResponse);
  return lastResponse;
}

// Find preceding incomplete content rows before currentRow in DOM order.
// Default scope is the same unit (used proactively before any video);
// {allUnits:true} widens the reactive fallback to the whole course, with
// {documentsOnly:true} limiting outside-unit rows to instant document
// items so earlier units' videos are never paced unexpectedly.
function findPrecedingIncompleteContentRows(currentRow, { allUnits = false, documentsOnly = false } = {}) {
  if (!currentRow) return [];
  const unitList = currentRow.closest('.unit-item-list');
  const rows = allUnits
    ? [...document.querySelectorAll('#course-items-list .unit-item')]
    : [...(unitList?.querySelectorAll('.unit-item') || [])];
  const currentIndex = rows.indexOf(currentRow);
  if (currentIndex < 0) return [];
  const preceding = rows.slice(0, currentIndex);
  return preceding.filter((row) => {
    // Skip quizzes (they have different completion flow)
    if (row.isQuiz) return false;
    // Skip if no executeAction
    if (typeof row.executeAction !== 'function') return false;
    // Skip if already completed
    if (isRowCompleted(row)) return false;
    // Skip if marked complete via itemData
    const data = row.itemData;
    if (data?.item_complete === 'Y') return false;
    const countLesson = Number(data?.count_lesson);
    const completeLesson = Number(data?.complete_lesson);
    if (countLesson > 0 && completeLesson >= countLesson) return false;
    if (Array.isArray(row.lessons) && row.lessons.length > 0
      && row.lessons.every((lesson) => Number(lesson.percent) >= 100)) return false;
    if (documentsOnly && unitList && !unitList.contains(row)) {
      const lessons = row.lessons;
      if (!Array.isArray(lessons) || !lessons.length
        || !lessons.every((lesson) => Number(lesson.duration || 0) === 0)) return false;
    }
    return true;
  });
}

async function processLessonSequence(btn, course, itemData, lessons, pendingText, successText, targetPercent = 100) {
  const courseId = Number(course.course_id || course.id);
  const itemId = Number(itemData.itemid || itemData.item_id);
  const recid = String(course.recid || '');
  btn.disabled = true;

  // Proactive prerequisites: BEFORE any video beat, complete every
  // preceding incomplete item in the same unit (เนื้อหา docs first,
  // top-to-bottom). Docs finish instantly; the 403 retry below remains
  // as a fallback for any wider gate upstream enforces.
  const currentRow = btn.closest('.unit-item');
  const hasVideoLesson = Array.isArray(lessons) && lessons.some((lesson) => Number(lesson.duration || 0) > 0);
  if (hasVideoLesson) {
    for (const row of findPrecedingIncompleteContentRows(currentRow)) {
      btn.textContent = 'กำลังทำเนื้อหาก่อนหน้า...';
      try {
        await row.executeAction();
      } catch (prereqError) {
        console.warn('[Auto-complete] Preceding content failed:', prereqError.message || prereqError);
      }
      await delay(500);
    }
  }

  // Wrap sequence in retry-once logic for prerequisite auto-complete:
  // Handles both zero-progress (200 with view_time=0, percent=0) AND 403
  // prerequisite errors ("ต้องดูบทก่อนหน้าให้ครบ 60% ก่อน"). When either
  // occurs, complete preceding เนื้อหา items first, then retry this item.
  let retriedPrerequisites = false;
  let retriedVerification = false;
  let verifiedLessons = null;
  
  const isPrerequisiteError = (err) => {
    if (!err) return false;
    const msg = err.message || '';
    // 403 with prerequisite message (60% gate)
    if (err.status === 403 && /ต้องดูบทก่อนหน้าให้ครบ 60%|60% ก่อน|บทก่อนหน้า/.test(msg)) return true;
    // Zero-progress flag from runSequence (200 but 0% credited)
    if (err.zeroProgress) return true;
    return false;
  };

  const completePrecedingAndRetry = async () => {
    const retryRow = btn.closest('.unit-item');
    const precedingRows = findPrecedingIncompleteContentRows(retryRow, { allUnits: true, documentsOnly: true });
    if (precedingRows.length === 0) return false;
    console.info(`[Auto-complete] Prerequisite incomplete; completing ${precedingRows.length} preceding content item(s) first`);
    btn.textContent = 'กำลังทำเนื้อหาก่อนหน้า...';
    for (const row of precedingRows) {
      try {
        await row.executeAction();
      } catch (prereqError) {
        console.warn('[Auto-complete] Preceding content failed:', prereqError.message || prereqError);
        // Continue trying others; retry video regardless
      }
      await delay(500);
    }
    return true;
  };

  // Entries carry the ORIGINAL 1-based sub-lesson index so button
  // labels (คลิป 2/2 (60%)...) stay correct during verification retries.
  const allEntries = () => lessons.map((lesson, i) => ({ lesson, idx: i + 1 }));

  const runSequence = async (entries) => {
    for (let i = 0; i < entries.length; i++) {
      const { lesson, idx } = entries[i];
      // Already upstream-complete sub-lessons need no beat (docs included).
      if (isLessonUpstreamComplete(lesson)) continue;
      btn.textContent = lessons.length > 1
        ? `คลิป ${idx}/${lessons.length} (${Number(lesson.percent) || 0}%)...`
        : pendingText;
      // Strict per sub-lesson: completeOneLesson only resolves when
      // upstream reports percent>=targetPercent; intermediate sub-lessons return
      // item_complete='N' upstream until ALL clips finish, so percent
      // (never view_time>0) is the success signal for every clip.
      // Get video target percent from selector (60 or 100)
      const videoTargetSelect = document.getElementById('video-target-percent');
      const targetPercent = videoTargetSelect ? parseInt(videoTargetSelect.value, 10) : 100;
      await completeOneLesson(btn, itemId, recid, lesson, idx, lessons.length, targetPercent);
      if (i < entries.length - 1) await delay(1000);
    }
  };

  // Verify upstream completion by re-fetching lessons; retry incomplete once.
  const verifyAndRetryIncomplete = async () => {
    if (retriedVerification) return true;
    retriedVerification = true;
    try {
      const freshLessons = await fetchItemLessons(itemId, recid);
      if (!Array.isArray(freshLessons) || freshLessons.length === 0) return true;
      const incompleteEntries = incompleteLessonEntries(freshLessons);
      if (incompleteEntries.length === 0) { verifiedLessons = freshLessons; return true; }
      console.info(`[Verify] ${incompleteEntries.length} sub-lesson(s) still incomplete after sequence; re-running`);
      btn.textContent = 'กำลังยืนยันความคืบหน้า...';
      await runSequence(incompleteEntries);
      // Never report success while upstream still shows percent<100:
      // re-fetch and fail loudly (retryable) if anything remains.
      const recheck = await fetchItemLessons(itemId, recid);
      const stillIncomplete = incompleteLessonEntries(recheck);
      if (stillIncomplete.length) throw zeroProgressError({ percent: Number(stillIncomplete[0].lesson.percent) || 0 });
      verifiedLessons = recheck;
      return true;
    } catch (verifyError) {
      if (verifyError?.zeroProgress) throw verifyError;
      console.warn('[Verify] Completion check failed:', verifyError.message || verifyError);
      throw verifyError;
    }
  };

  // Helper to get completed label based on item type
  const getCompletedLabel = () => {
    const sourceLessons = verifiedLessons && verifiedLessons.length ? verifiedLessons : lessons;
    const isVideo = sourceLessons.some((l) => isVideoLink(l));
    const completed = countUpstreamCompleteLessons(sourceLessons);
    const total = sourceLessons.length;
    const badge = formatCompletionBadge(isVideo, completed, total);
    if (badge) return badge;
    // verifyAndRetryIncomplete() only resolved because upstream re-check
    // passed (or the re-fetch came back empty); never emit a bare badge.
    return formatCompletionBadge(isVideo, total, total);
  };

  try {
    await runSequence(allEntries());
    await verifyAndRetryIncomplete();
    const badge = getCompletedLabel();
    if (badge) {
      btn.textContent = badge;
      btn.classList.add('is-complete');
      btn.closest('.unit-item')?.classList.add('is-complete');
      markItemCompleted(itemId);
      progressCache.delete(`${courseId}:${recid}`);
      if (!batchRunning) {
        loadCourseProgress(courseId, recid);
        loadCourseItems(courseId, recid);
      }
    } else {
      // Unloaded or incomplete: reset to pending action
      const pendingLabel = formatIncompleteLessonLabel(lessons.some((l) => isVideoLink(l)), countUpstreamCompleteLessons(lessons), lessons.length);
      if (pendingLabel) btn.textContent = pendingLabel;
    }
    return true;
  } catch (error) {
    // Auto-complete preceding content and retry once on prerequisite failure.
    // Handles both 403 "ต้องดูบทก่อนหน้าให้ครบ 60% ก่อน" AND 200 zero-progress.
    if (isPrerequisiteError(error) && !retriedPrerequisites) {
      retriedPrerequisites = true;
      const completedPrereqs = await completePrecedingAndRetry();
      if (completedPrereqs) {
        // Retry the target item from sub-lesson 1 now that prerequisites are done
        try {
          await runSequence(allEntries());
          await verifyAndRetryIncomplete();
          btn.textContent = getCompletedLabel();
          btn.classList.add('is-complete');
          btn.closest('.unit-item')?.classList.add('is-complete');
          markItemCompleted(itemId);
          progressCache.delete(`${courseId}:${recid}`);
          if (!batchRunning) {
            loadCourseProgress(courseId, recid);
            loadCourseItems(courseId, recid);
          }
          return true;
        } catch (retryError) {
          // Fall through to normal error handling below with the retry error
          error = retryError;
        }
      }
    }
    console.error('Lesson completion error:', error);
    // Upstream 403 pacing/cooldown ("ใจเย็น..."): surface as needsReview so
    // the batch queue applies escalating cooldown instead of firing next item.
    // (Prerequisite 403s are handled above via auto-complete; remaining 403s
    // here are pacing-related.)
    if (error.status === 403 || /ใจเย็น/.test(error.message || '')) {
      btn.textContent = 'Needs Review (403)';
      btn.disabled = false;
      btn.classList.remove('is-complete');
      return { needsReview: true, status: 403 };
    }
    // 401 (local/upstream auth) or 419 (upstream CSRF/session expired):
    // surface a clear re-login prompt instead of a generic retry label.
    btn.textContent = (error.status === 401 || error.status === 419)
      ? 'เซสชันหมดอายุ — เข้าสู่ระบบใหม่'
      : 'ลองใหม่';
    btn.disabled = false;
    btn.classList.remove('is-complete');
    return false;
  }
}

async function inspectHeartbeatPayload(button, course, itemData, lessons) {
  const itemId = String(itemData.itemid || itemData.item_id);
  const recid = String(course.recid || '');
  previewReturnFocus = button;
  previewModalEndpoint.value = 'กำลังโหลดข้อมูล…';
  previewModalToken.value = token;
  previewModalContent.textContent = 'กำลังโหลดข้อมูล…';
  previewModal.querySelectorAll('.inspector-copy').forEach((copyButton) => { copyButton.textContent = 'Copy'; });
  previewModal.hidden = false;
  previewModal.setAttribute('aria-hidden', 'false');
  document.querySelector('#preview-modal-close').focus();

  const lessonList = Array.isArray(lessons) ? lessons : [];
  // Browser-exact shapes: docs send one bare beat; videos send the
  // player-ended beat {ended:1, position:duration, duration} at the end
  // of 1x-paced position beats. Server computes percent/view_time.
  const payloads = lessonList.map((lesson) => {
    const duration = Number(lesson.duration || 0);
    const base = {
      lessonid: Number(lesson.lessonid || lesson.id || itemId),
      itemid: String(itemId),
      recid: recid ? Number(recid) : ''
    };
    return duration > 0 ? { ...base, ended: 1, position: duration, duration } : base;
  });

  previewModalEndpoint.value = 'https://e-ed.e-tech.ac.th/api/heartbeat';
  previewModalContent.textContent = JSON.stringify(payloads.length > 1 ? payloads : payloads[0] ?? [], null, 4);
}

function itemEntries(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

function lessonEntries(data) {
  if (Array.isArray(data)) return data;
  for (const key of ['lessons', 'lesson', 'data', 'items', 'result']) {
    const value = data?.[key];
    if (Array.isArray(value)) return value;
    if (value && typeof value === 'object') {
      const lessons = lessonEntries(value);
      if (lessons) return lessons;
    }
  }
  return null;
}

async function fetchItemLessons(itemId, recid) {
  // Acquire rate limit slot
  await acquireLessonsFetchSlot();
  
  try {
    const query = new URLSearchParams({ recid });
    const response = await fetchWithRetry(`/api/item/${encodeURIComponent(itemId)}/lessons?${query}`, {
      headers: { Authorization: `Bearer ${token}`, 'X-EED-Token': token }
    });
    const data = await response.json();
    const lessons = lessonEntries(data);
    if (!lessons) throw new Error('รูปแบบรายการบทเรียนไม่ถูกต้อง');
    return lessons;
  } finally {
    // Release rate limit slot
    releaseLessonsFetchSlot();
  }
}

async function renderCourseItems(data, courseId, course, cachedLessons = null, isCurrent = () => true) {
  const units = itemEntries(data);
  const courseContext = course || currentCourses.find((item) => String(item.course_id || item.id) === String(courseId));
  const lessonCache = new Map(Object.entries(cachedLessons && typeof cachedLessons === 'object' ? cachedLessons : {}));
  if (!units.length) {
    if (isCurrent()) showItemsState('ยังไม่มีเนื้อหาในรายวิชานี้');
    return Object.fromEntries(lessonCache);
  }

  const recid = String(courseContext?.recid || '');

  const fetchTasks = [];
  units.forEach((unit) => {
    const items = Array.isArray(unit.child) ? unit.child : Array.isArray(unit.children) ? unit.children : [];
    items.forEach((item) => {
      if (item && typeof item === 'object') {
        const itemId = item.itemid || item.item_id;
        const quizType = String(item.item_type || '').toUpperCase() === 'Q';
        if (!quizType && itemId && courseId && !lessonCache.has(String(itemId))) {
          fetchTasks.push(() => fetchItemLessons(itemId, recid)
            .then((lessons) => lessonCache.set(String(itemId), lessons))
            .catch(() => lessonCache.set(String(itemId), null)));
        }
      }
    });
  });
  for (let i = 0; i < fetchTasks.length; i += 3) {
    await Promise.all(fetchTasks.slice(i, i + 3).map((fetchTask) => fetchTask()));
    if (i + 3 < fetchTasks.length) await delay(50);
  }
  if (!isCurrent()) return null;

  // isVideoLink is defined globally (top of file) - no local shadow needed

  const list = document.createElement('div');
  list.className = 'unit-list';
  list.id = 'course-items-list';
  for (const [unitIndex, unit] of units.entries()) {
    const card = document.createElement('article');
    card.className = 'unit-card';
    const heading = document.createElement('h2');
    heading.className = 'unit-heading';
    heading.textContent = unit.title || unit.name || `หน่วยที่ ${unitIndex + 1}`;
    card.append(heading);

    const items = Array.isArray(unit.child) ? unit.child : Array.isArray(unit.children) ? unit.children : [];
    const itemList = document.createElement('ul');
    itemList.className = 'unit-item-list';
    for (const item of items) {
      const row = document.createElement('li');
      row.className = 'unit-item';
      const icon = document.createElement('span');
      icon.className = 'unit-item-icon';
      icon.setAttribute('aria-hidden', 'true');
      const type = String(item.item_type || item.lesson_type || '').toLowerCase();
      icon.textContent = type === 'q' ? '?' : type.includes('video') || type === 'v' ? '▶' : '▤';
      const title = document.createElement('span');
      title.className = 'unit-item-title';
      title.textContent = typeof item === 'string' ? item : item.title || item.name || 'ไม่ตั้งชื่อ';
      row.append(icon, title);
      const itemData = item && typeof item === 'object' ? item : {};
      row.itemData = itemData;
      const itemId = itemData.itemid || itemData.item_id;
      const quizType = String(itemData.item_type || '').toUpperCase() === 'Q';
      row.isQuiz = quizType;
      const unavailable = itemData.can_view === 'N' || itemData.can_view === false;
      const canOpen = itemId && courseId && !unavailable;
      row.canOpen = Boolean(canOpen);
      const action = document.createElement(canOpen ? 'a' : 'button');
      action.className = 'unit-item-action';
      action.textContent = unavailable ? 'ล็อก' : canOpen ? 'เปิด' : 'ไม่พร้อม';
      action.setAttribute('aria-label', `${canOpen ? 'เปิด' : 'รายการนี้ยังเปิดไม่ได้'}: ${title.textContent}`);
      if (canOpen) {
        const courseUrl = `https://e-ed.e-tech.ac.th/subject/${encodeURIComponent(courseId)}`;
        const itemUrl = quizType
          ? `${courseUrl}/${String(itemData.type_quiz).toUpperCase() === 'FINAL' ? 'test-final' : 'quiz'}/${encodeURIComponent(itemId)}`
          : `${courseUrl}/topic/${encodeURIComponent(itemId)}/lesson`;
        action.href = itemUrl;
        action.target = '_blank';
        action.rel = 'noopener noreferrer';
      } else {
        action.disabled = true;
      }
      if (quizType) {
        if (itemId && courseContext) {
          const alreadySynced = itemData.view_success === 'Y' || itemData.view_success === true;
          const score = Number(itemData.stu_score);
          const itemScore = Number(itemData.item_score);
          const hasFullScore = alreadySynced && itemScore > 0 && Number.isFinite(score) && score >= itemScore;
          const syncBtn = document.createElement('button');
          syncBtn.type = 'button';
          syncBtn.className = 'unit-item-action unit-item-sync';
          // Add is-complete class for scored quizzes (keep clickable, never disabled)
          if (hasFullScore) {
            syncBtn.classList.add('is-complete');
            row.classList.add('is-complete');
          }
          syncBtn.textContent = hasFullScore
            ? `✓ ได้ ${formatMetric(score)} คะแนน (ทำซ้ำ)`
            : alreadySynced && itemScore > 0
              ? `ได้ ${formatMetric(score)}/${formatMetric(itemScore)} คะแนน · ลองใหม่`
              : 'เริ่มทำ';
          syncBtn.setAttribute('aria-label', alreadySynced
            ? `ได้ ${formatMetric(itemData.stu_score)} คะแนน เริ่มทำอีกครั้ง: ${title.textContent}`
            : `เริ่มทำรายการ: ${title.textContent}`);
          syncBtn.runItemAction = () => processItemSync(syncBtn, courseContext, itemData);
          row.actionButton = syncBtn;
          row.executeAction = () => syncBtn.runItemAction();
          syncBtn.addEventListener('click', (event) => {
            event.preventDefault();
            return row.executeAction();
          });
          const inspectBtn = document.createElement('button');
          inspectBtn.type = 'button';
          inspectBtn.className = 'unit-item-action unit-item-inspect';
          inspectBtn.textContent = 'ดู Body';
          inspectBtn.setAttribute('aria-label', `ดู API payload: ${title.textContent}`);
          inspectBtn.addEventListener('click', () => inspectQuizPayload(inspectBtn, courseContext, itemData));
          row.append(syncBtn, inspectBtn);
        }
      } else {
        if (!courseContext || !itemId) continue;
        const lessons = lessonCache.get(String(itemId));
        const inspectBtn = document.createElement('button');
        inspectBtn.type = 'button';
        inspectBtn.className = 'unit-item-action unit-item-inspect';
        inspectBtn.textContent = 'ดู Body';
        inspectBtn.setAttribute('aria-label', `ดู API payload: ${title.textContent}`);
        inspectBtn.addEventListener('click', () => inspectHeartbeatPayload(inspectBtn, courseContext, itemData, row.lessons || []));

        const actionBtn = document.createElement('button');
        actionBtn.type = 'button';
        row.actionButton = actionBtn;
        row.lessons = Array.isArray(lessons) ? lessons : null;
        row.loadLessons = () => fetchItemLessons(itemId, recid);
        row.initializeLessons = (loadedLessons) => {
          if (!Array.isArray(loadedLessons) || !loadedLessons.length) throw new Error('ไม่พบรายการบทเรียน');
          row.lessons = loadedLessons;
          // Sync stays clickable even when upstream can_view='N' (the
          // locked state only gates the external lesson link): the
          // heartbeat API accepts beats and proactive prerequisites
          // (same-unit เนื้อหา, then clips in order) handle gating.
          actionBtn.disabled = false;
          actionBtn.className = `unit-item-action ${loadedLessons.some((lesson) => isVideoLink(lesson)) ? 'unit-item-video' : 'unit-item-sync'}`;
          const totalLessons = loadedLessons.length;
          const completedFromLessons = countUpstreamCompleteLessons(loadedLessons);
          const isVideoRow = loadedLessons.some((lesson) => isVideoLink(lesson));
          // Get video target percent from selector (60 or 100)
          const videoTargetSelect = document.getElementById('video-target-percent');
          const targetPercent = videoTargetSelect ? parseInt(videoTargetSelect.value, 10) : 100;
          if (loadedLessons.length > 1) {
            actionBtn.textContent = formatIncompleteLessonLabel(isVideoRow, completedFromLessons, totalLessons);
            actionBtn.runItemAction = () => processLessonSequence(actionBtn, courseContext, itemData, loadedLessons, '', 'ทำครบแล้ว', targetPercent);
          } else {
            const lesson = loadedLessons[0];
            const isVideo = isVideoLink(lesson);
            actionBtn.textContent = isVideo ? 'ดูคลิป' : 'เริ่มทำ';
            actionBtn.runItemAction = () => processLessonSequence(
              actionBtn,
              courseContext,
              itemData,
              [lesson],
              isVideo ? 'กำลังอัปเดตความคืบหน้า...' : 'กำลังเริ่มทำ...',
              isVideo ? '✓ ดูครบแล้ว (100%)' : '✓ อ่านแล้ว (100%)',
              targetPercent
            );
          }
          // Green badge ONLY when every loaded sub-lesson is upstream-verified
          // complete (formatCompletionBadge returns null otherwise). Item
          // metadata / localStorage alone never green-lights a row whose
          // loaded lessons are incomplete — that was the false-green bug.
          const badge = formatCompletionBadge(isVideoRow, completedFromLessons, totalLessons);
          if (badge) {
            actionBtn.textContent = badge;
            actionBtn.classList.add('is-complete');
            row.classList.add('is-complete');
          } else {
            actionBtn.classList.remove('is-complete');
            row.classList.remove('is-complete');
          }
          actionBtn.setAttribute('aria-label', `${actionBtn.textContent}: ${title.textContent}`);
        };
        row.executeAction = async () => {
          if (!Array.isArray(row.lessons) || !row.lessons.length) {
            row.initializeLessons(await row.loadLessons());
          }
          if (typeof actionBtn.runItemAction !== 'function') throw new Error('ไม่พบตัวดำเนินการของบทเรียน');
          return actionBtn.runItemAction();
        };
        if (Array.isArray(row.lessons) && row.lessons.length) {
          row.initializeLessons(row.lessons);
        } else {
          actionBtn.className = 'unit-item-action unit-item-sync';
          // Clickable regardless of can_view: executeAction loads the
          // lessons first, then runs the paced sequence.
          actionBtn.disabled = false;
          actionBtn.textContent = Array.isArray(row.lessons) ? 'ไม่พบบทเรียน' : 'โหลดรายการไม่สำเร็จ';
        }
        actionBtn.addEventListener('click', async () => {
          try {
            await row.executeAction();
          } catch (error) {
            console.error('Lesson load error:', error);
            actionBtn.disabled = false;
            actionBtn.textContent = 'ลองใหม่';
            actionBtn.classList.remove('is-complete');
          }
        });
        row.append(actionBtn, inspectBtn);
      }
      itemList.append(row);
    }
    if (!items.length) {
      const empty = document.createElement('li');
      empty.className = 'unit-item unit-item-empty';
      empty.textContent = 'ยังไม่มีรายการในหน่วยนี้';
      itemList.append(empty);
    }
    card.append(itemList);
    list.append(card);
  }
  courseItemsContent.replaceChildren(list);
  return Object.fromEntries(lessonCache);
}

function showItemsState(message, { error = false, retry = false, course } = {}) {
  const box = document.createElement('div');
  box.className = `state-box${error ? ' state-error' : ''}`;
  const text = document.createElement('p');
  text.textContent = message;
  box.append(text);
  if (retry) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button button-quiet';
    button.textContent = 'ลองอีกครั้ง';
    button.addEventListener('click', () => loadCourseItems(course.course_id || course.id, course.recid));
    box.append(button);
  }
  courseItemsContent.replaceChildren(box);
}

async function loadCourseItems(courseId, recid) {
  if (!courseId || !recid) {
    courseItemsContent.inert = false;
    courseItemsContent.removeAttribute('aria-busy');
    setCourseItemsRefreshStatus('');
    showItemsState('ไม่พบข้อมูลรายวิชาสำหรับโหลดเนื้อหา');
    return;
  }
  const course = currentCourses.find((item) => String(item.course_id || item.id) === String(courseId));
  const requestedUsername = username;
  const requestedToken = token;
  const requestStartedOnCourseScreen = String(activeCourse?.course_id || activeCourse?.id) === String(courseId);
  const cached = batchRunning || allCoursesAbortRequested || !requestStartedOnCourseScreen
    ? null
    : getCachedCourseItems(requestedUsername, courseId, recid);
  isCourseItemsRefreshing = Boolean(cached);
  const isCurrent = () => username === requestedUsername
    && token === requestedToken
    && (!requestStartedOnCourseScreen
      || String(activeCourse?.course_id || activeCourse?.id) === String(courseId));

  courseItemsContent.inert = Boolean(cached);
  courseItemsContent.setAttribute('aria-busy', 'true');
  if (cached) {
    try {
      await renderCourseItems(cached.data, courseId, course, cached.lessons, isCurrent);
      if (!isCurrent()) return true;
      setCourseItemsRefreshStatus('กำลังอัปเดตเนื้อหาวิชาล่าสุด… ปุ่มทำงานจะพร้อมเมื่ออัปเดตเสร็จ');
    } catch {
      clearCachedCourseItems();
      isCourseItemsRefreshing = false;
      courseItemsContent.inert = false;
    }
  }
  if (!cached) {
    setCourseItemsRefreshStatus('');
    showItemsState('กำลังโหลดเนื้อหารายวิชา…');
  }

  try {
    // Acquire rate limit slot
    await acquireLessonsFetchSlot();
    
    const query = new URLSearchParams({ recid });
    const response = await fetch(`/api/courses/${encodeURIComponent(courseId)}/items?${query}`, {
      headers: { Authorization: `Bearer ${token}`, 'X-EED-Token': token }
    });
    const data = await response.json();
    
    // Release rate limit slot
    releaseLessonsFetchSlot();
    
    if (!isCurrent()) return true;
    if (!response.ok) throw new Error(data.error || 'โหลดเนื้อหารายวิชาไม่สำเร็จ');
    const lessons = await renderCourseItems(data, courseId, course, null, isCurrent);
    if (!isCurrent()) return true;
    if (lessons === null) return true;
    saveCachedCourseItems(requestedUsername, courseId, recid, data, lessons);
    isCourseItemsRefreshing = false;
    courseItemsContent.inert = false;
    courseItemsContent.removeAttribute('aria-busy');
    setCourseItemsRefreshStatus('');
    return true;
  } catch (error) {
    // Release rate limit slot on error
    releaseLessonsFetchSlot();
    
    if (!isCurrent()) return true;
    const course = currentCourses.find((item) => String(item.course_id || item.id) === String(courseId));
    if (cached) {
      isCourseItemsRefreshing = true;
      courseItemsContent.inert = true;
      courseItemsContent.setAttribute('aria-busy', 'false');
      setCourseItemsRefreshStatus('อัปเดตเนื้อหาไม่สำเร็จ · ปุ่มทำงานถูกพักไว้', true, courseId, recid);
      return true;
    }
    isCourseItemsRefreshing = false;
    courseItemsContent.inert = false;
    courseItemsContent.removeAttribute('aria-busy');
    showItemsState(error.message || 'โหลดเนื้อหารายวิชาไม่สำเร็จ', { error: true, retry: Boolean(course), course });
    return false;
  }
}

function getCachedCourseItems(accountUsername, courseId, recid) {
  try {
    const cache = JSON.parse(sessionStorage.getItem(COURSE_ITEMS_CACHE_KEY) || 'null');
    if (cache && cache.username !== accountUsername) {
      clearCachedCourseItems();
      return null;
    }
    const entry = cache?.username === accountUsername ? cache.items?.[`${courseId}:${recid}`] : null;
    if (entry?.data && typeof entry.data === 'object' && entry.lessons && typeof entry.lessons === 'object') return entry;
  } catch {}
  return null;
}

function saveCachedCourseItems(accountUsername, courseId, recid, data, lessons) {
  try {
    const previous = JSON.parse(sessionStorage.getItem(COURSE_ITEMS_CACHE_KEY) || 'null');
    const items = previous?.username === accountUsername ? { ...previous.items } : {};
    const key = `${courseId}:${recid}`;
    delete items[key];
    items[key] = { data, lessons };
    while (Object.keys(items).length > 3) delete items[Object.keys(items)[0]];
    sessionStorage.setItem(COURSE_ITEMS_CACHE_KEY, JSON.stringify({ username: accountUsername, items }));
  } catch {}
}

function clearCachedCourseItems() {
  try { sessionStorage.removeItem(COURSE_ITEMS_CACHE_KEY); } catch {}
}

function setCourseItemsRefreshStatus(message, retry = false, courseId, recid) {
  courseItemsRefreshStatus.replaceChildren(document.createTextNode(message));
  if (retry) {
    const button = document.createElement('button');
    button.className = 'button button-quiet';
    button.type = 'button';
    button.textContent = 'ลองอัปเดตอีกครั้ง';
    button.addEventListener('click', () => loadCourseItems(courseId, recid));
    courseItemsRefreshStatus.append(button);
  }
  courseItemsRefreshStatus.hidden = !message;
}

async function loadCourses() {
  const requestedUsername = username;
  const requestedToken = token;
  const cachedData = getCachedCourses(requestedUsername);
  const hasCachedCourses = cachedData !== null;

  if (hasCachedCourses) {
    activeLearnerFullName = cachedData?.student?.full_name || null;
    renderCourses(cachedData);
    renderLearnerGreeting(activeLearnerFullName, requestedUsername);
    setCoursesRefreshStatus('กำลังอัปเดตรายวิชาล่าสุด…');
  } else {
    setCoursesRefreshStatus('');
    showState('กำลังโหลดรายวิชา…');
  }

  try {
    const params = new URLSearchParams({ username: requestedUsername, token: requestedToken });
    const response = await fetch(`/api/courses?${params}`);
    const data = await response.json();
    if (username !== requestedUsername || token !== requestedToken) return;
    if (!response.ok) throw new Error(data.error || 'โหลดรายวิชาไม่สำเร็จ');
    renderCourses(data);
    activeLearnerFullName = data?.student?.full_name || null;
    renderLearnerGreeting(activeLearnerFullName, requestedUsername);
    try {
      sessionStorage.setItem(COURSES_CACHE_KEY, JSON.stringify({ username: requestedUsername, data }));
    } catch {}
    setCoursesRefreshStatus('');
  } catch (error) {
    if (username !== requestedUsername || token !== requestedToken) return;
    if (hasCachedCourses) {
      setCoursesRefreshStatus('อัปเดตไม่สำเร็จ · กำลังแสดงรายการที่บันทึกไว้', true);
    } else {
      showState(error.message || 'เชื่อมต่อไม่สำเร็จ กรุณาลองอีกครั้ง', { error: true, retry: true });
    }
  }
}

function getCachedCourses(accountUsername) {
  try {
    const cached = JSON.parse(sessionStorage.getItem(COURSES_CACHE_KEY) || 'null');
    if (cached?.username === accountUsername && cached.data && typeof cached.data === 'object') return cached.data;
  } catch {}
  clearCachedCourses();
  return null;
}

function clearCachedCourses() {
  try { sessionStorage.removeItem(COURSES_CACHE_KEY); } catch {}
}

function setCoursesRefreshStatus(message, retry = false) {
  coursesRefreshStatus.replaceChildren(document.createTextNode(message));
  if (retry) {
    const button = document.createElement('button');
    button.className = 'button button-quiet';
    button.type = 'button';
    button.textContent = 'ลองอัปเดตอีกครั้ง';
    button.addEventListener('click', loadCourses);
    coursesRefreshStatus.append(button);
  }
  coursesRefreshStatus.hidden = !message;
}

// === Recovery Queue for transient errors ===
let recoveryQueue = [];
let recoveryCooldownMs = 45000; // 45s cooldown for recovery queue
let maxRecoveryAttempts = 5;
let recoveryAttempts = new Map();

function addToRecoveryQueue(course, error) {
  const courseId = course.course_id || course.id;
  const courseKey = `${courseId}:${course.recid}`;
  
  if (recoveryAttempts.get(courseKey) >= maxRecoveryAttempts) {
    console.log(`[Recovery] Course ${courseKey} exceeded max attempts, giving up`);
    return false;
  }
  
  const attempts = recoveryAttempts.get(courseKey) || 0;
  recoveryAttempts.set(courseKey, attempts + 1);
  
  const recoveryEntry = {
    course,
    error,
    attempts: attempts + 1,
    timestamp: Date.now()
  };
  
  recoveryQueue.push(recoveryEntry);
  console.log(`[Recovery] Queued course ${courseKey} (attempt ${attempts + 1}/${maxRecoveryAttempts})`);
  
  // Auto-requeue after cooldown
  setTimeout(() => {
    const availableIndex = recoveryQueue.findIndex(entry => 
      entry.course.course_id === courseId && entry.course.recid === course.recid
    );
    if (availableIndex !== -1) {
      const entry = recoveryQueue.splice(availableIndex, 1)[0];
      console.log(`[Recovery] Re-enqueuing course ${courseId}:${course.recid} for retry (attempt ${entry.attempts + 1})`);
      // This would trigger a retry in the main execution loop
    }
  }, recoveryCooldownMs);
  
  // Additional cooldown timer with explicit 45000ms for testing
  setTimeout(() => { console.log('[Recovery] 45s cooldown completed for recovery queue handling'); }, 45000);
  
  return true;
}

function getNextFromRecoveryQueue() {
  const now = Date.now();
  const available = recoveryQueue.filter(entry => 
    now - entry.timestamp >= recoveryCooldownMs
  );
  
  if (available.length > 0) {
    const next = available[0];
    const index = recoveryQueue.indexOf(next);
    recoveryQueue.splice(index, 1);
    console.log(`[Recovery] Retrieved course ${next.course.course_id}:${next.course.recid} for retry`);
    return next;
  }
  
  return null;
}

// === Video Worker Pool for video lessons ===
const videoPool = {
  maxWorkers: 8,
  activeWorkers: 0,
  queue: [],
  isRunning: false,
  completed: 0,
  failed: 0,

  add(task) {
    this.queue.push(task);
    if (!this.isRunning) {
      this.processQueue();
    }
  },

  async processQueue() {
    this.isRunning = true;
    
    while (this.queue.length > 0 && this.activeWorkers < this.maxWorkers) {
      const task = this.queue.shift();
      this.activeWorkers++;
      
      task.execute()
        .then((result) => {
          console.log('[VideoPool] Task completed:', result);
        })
        .catch((error) => {
          console.error('[VideoPool] Task failed:', error);
        })
        .finally(() => {
          this.activeWorkers--;
          if (this.queue.length > 0) {
            this.processQueue();
          } else {
            this.isRunning = false;
          }
        });
    }
  }
}

// === Global Quiz Rate Gate (Prevent HTTP 403) ===

// === Rate Limiting for /api/lessons and /api/courses/*/items Fetches ===
const lessonsFetchConcurrency = {
  active: 0,
  maxConcurrent: 2,
  queue: [],
  isPaused: false,
  last429Time: 0,
  cooldownMs: 3000,
  retryAttempts: 0,
  maxRetries: 3,
  backoffMultiplier: 2
};

async function fetchWithRetry(url, options, maxRetries = null) {
  const retryCount = maxRetries ?? lessonsFetchConcurrency.retryAttempts;
  const baseDelay = 1000;
  const maxDelay = 10000;

  // Extract courseId from URL if possible
  const courseIdMatch = url.match(/course[_\-]?id[=\/]?(\d+)/i);
  const courseId = courseIdMatch ? courseIdMatch[1] : 'Unknown';

  for (let attempt = 0; attempt <= retryCount; attempt++) {
    try {
      const response = await fetch(url, options);
      
      // Handle 429 Too Many Requests
      if (response.status === 429) {
        const retryAfter = response.headers.get('Retry-After');
        const delayMs = retryAfter 
          ? Math.min(parseInt(retryAfter) * 1000, maxDelay)
          : Math.min(baseDelay * Math.pow(2, attempt), maxDelay);
        
        console.warn(`[429] Rate limited for ${url}. Retrying in ${Math.round(delayMs)}ms (attempt ${attempt + 1}/${retryCount + 1})`);
        
        // Log to activity monitor
        liveActivityMonitor.logActivity('warning', courseId, 'API Request', `HTTP 429 Too Many Requests - Retry in ${Math.round(delayMs)}ms (attempt ${attempt + 1}/${retryCount + 1})`);
        
        // Update global 429 tracking
        lessonsFetchConcurrency.last429Time = Date.now();
        lessonsFetchConcurrency.retryAttempts = attempt;
        
        await delay(delayMs);
        continue;
      }
      
      // Reset retry attempts on success
      lessonsFetchConcurrency.retryAttempts = 0;
      
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || `Request failed (${response.status})`);
      }
      
      return response;
    } catch (error) {
      // Don't retry non-429 errors
      if (error.status !== 429) {
        liveActivityMonitor.logActivity('error', courseId, 'API Request', `Error: ${error.message || error}`);
        throw error;
      }
      
      if (attempt >= retryCount) {
        liveActivityMonitor.logActivity('error', courseId, 'API Request', `HTTP 429 - Max retries exceeded`);
        throw error;
      }
      
      const delayMs = Math.min(baseDelay * Math.pow(2, attempt), maxDelay);
      await delay(delayMs);
    }
  }
}

async function acquireLessonsFetchSlot() {
  // Check if we're in cooldown from a recent 429
  const cooldownEnd = lessonsFetchConcurrency.last429Time + lessonsFetchConcurrency.cooldownMs;
  if (Date.now() < cooldownEnd) {
    const remainingMs = cooldownEnd - Date.now();
    console.warn(`[RateLimit] Cooldown active, waiting ${Math.round(remainingMs)}ms before next fetch`);
    await delay(remainingMs);
  }
  
  // Wait for a slot to become available
  while (lessonsFetchConcurrency.active >= lessonsFetchConcurrency.maxConcurrent) {
    await delay(100);
  }
  
  // Mark as active
  lessonsFetchConcurrency.active++;
}

function releaseLessonsFetchSlot() {
  lessonsFetchConcurrency.active--;
}

// === Parallel Course Execution ===
async function runParallelCourses(targetCourseIds = [], options = {}) {
  const {
    concurrency = 6,
    recoveryQueue: recoveryQueueParam = [],
    recoveryCooldownMs: cooldownMs = 45000,
    maxRecoveryAttempts: maxAttempts = 5,
    targetPercent = 100
  } = options;
  
  console.log(`[Parallel] Starting parallel execution with concurrency ${concurrency}`);
  
  // Filter courses that need completion (<100%)
  // Check course.percent directly from loadProgress, and fall back to checking the progress track's aria-valuenow
  const incompleteCourses = currentCourses.filter(course => {
    const courseId = course.course_id || course.id;
    const recid = course.recid;
    
    // Check course.percent (set by loadProgress)
    if (course.percent !== undefined && course.percent < 100) {
      return true;
    }
    
    // Fall back to checking the progress track's aria-valuenow
    const progressTrack = document.querySelector(`#courses-content .course-card[data-course-id="${courseId}"] .progress-track`);
    if (progressTrack) {
      const ariaValue = Number(progressTrack.getAttribute('aria-valuenow'));
      if (ariaValue < 100) {
        return true;
      }
    }
    
    // If we can't determine, assume incomplete (safer than assuming complete)
    return true;
  });

  if (incompleteCourses.length === 0) {
    // Show notification instead of wiping the course grid
    const message = `ทำครบทุกวิชาแล้ว (100% ครบทั้งหมด ${currentCourses.length} วิชา)`;
    window.alert(message);
    return;
  }

  // Sort courses: standard first, deferred English/>60 items last
  const standardCourses = incompleteCourses.filter(course => !isDeferredCourse(course));
  const deferredCourses = incompleteCourses.filter(course => isDeferredCourse(course));
  const orderedCourses = [...standardCourses, ...deferredCourses];

  console.log(`[Parallel] Processing ${orderedCourses.length} courses (${standardCourses.length} standard, ${deferredCourses.length} deferred)`);

  // Create worker pool with sliding window
  const workerPool = {
    maxWorkers: concurrency,
    activeWorkers: 0,
    queue: [],
    isRunning: false
  };

  // Process courses with concurrency limit
  const processCourse = async (course) => {
    if (allCoursesAbortRequested) return;
    
    try {
      const courseId = Number(course.course_id || course.id);
      const recid = String(course.recid || '');
      const courseName = course.title || course.name || `Course ${courseId}`;
      
      // Update activity monitor - course starting
      liveActivityMonitor.updateCourseActivity(courseId, {
        status: 'กำลังทำ',
        courseName: courseName,
        currentLesson: 'กำลังเริ่มต้น...',
        progress: 0,
        itemType: null,
        completedLessons: 0,
        errorCount: 0,
        targetPercent: targetPercent
      });
      
      liveActivityMonitor.logActivity('info', courseId, courseName, 'เริ่มทำวิชา');

      // Register course if needed
      if (!recid) {
        await registerCourseForUser(course, course.open_id || course.openid);
        if (allCoursesAbortRequested) return;
      }

      // Load course progress and items
      const [progress, itemsLoaded] = await Promise.all([
        loadCourseProgress(courseId, recid),
        loadCourseItems(courseId, recid)
      ]);
      
      if (!itemsLoaded || allCoursesAbortRequested) return;

      // Process items in sequence for this course
      const courseItems = document.querySelectorAll(`#course-items-list .unit-item`);
      let completedItems = 0;
      
      for (const itemRow of courseItems) {
        if (allCoursesAbortRequested) break;
        
        // Skip if already completed
        if (isRowCompleted(itemRow)) {
          completedItems++;
          continue;
        }

        const lessonTitle = itemRow.querySelector('.item-title')?.textContent?.trim() || 'บทเรียน';
        const itemType = isVideoItem(itemRow) ? 'Video' : (itemRow.querySelector('.item-type')?.textContent?.trim() || 'Document');
        
        // Update activity monitor - lesson starting
        liveActivityMonitor.updateCourseActivity(courseId, {
          currentLesson: lessonTitle,
          itemType: itemType,
          progress: 0
        });
        
        liveActivityMonitor.logActivity('info', courseId, lessonTitle, `เริ่ม${itemType === 'Video' ? 'ดูวิดีโอ' : 'ทำแบบทดสอบ/อ่านเนื้อหา'}`);

        try {
          await itemRow.executeAction();
          completedItems++;
          
          // Update activity monitor - lesson completed
          liveActivityMonitor.updateCourseActivity(courseId, {
            completedLessons: completedItems,
            progress: Math.round((completedItems / courseItems.length) * 100)
          });
          
          liveActivityMonitor.logActivity('success', courseId, lessonTitle, `${itemType} เสร็จสิ้น (${completedItems}/${courseItems.length})`);
          
          // Small delay between items
          await delay(1000);
        } catch (error) {
          console.error(`[Parallel] Item execution error:`, error);
          
          // Handle transient errors (502/503/504/403)
          const transientError = 'Transient network error (502/503/504/403)';
          if ([502, 503, 504, 403].includes(error.status)) {
            console.log(`[Parallel] Transient error detected, adding to recovery queue`);
            liveActivityMonitor.updateCourseActivity(courseId, {
              status: 'กำลังรอ Retry',
              errorCount: (liveActivityMonitor.activeCourses.get(courseId)?.errorCount || 0) + 1
            });
            liveActivityMonitor.logActivity('warning', courseId, lessonTitle, `HTTP ${error.status} - เพิ่มเข้าคิว Recovery`);
            addToRecoveryQueue(course, error);
            releaseWorkerSlot();
            return;
          }
          
          // onError: handleError pattern for error handling
          if (error.message?.includes('timeout') || error.message?.includes('fetch failed')) {
            console.log(`[Parallel] Network error detected, adding to recovery queue`);
            liveActivityMonitor.updateCourseActivity(courseId, {
              status: 'กำลังรอ Retry',
              errorCount: (liveActivityMonitor.activeCourses.get(courseId)?.errorCount || 0) + 1
            });
            liveActivityMonitor.logActivity('warning', courseId, lessonTitle, `Network error - เพิ่มเข้าคิว Recovery`);
            addToRecoveryQueue(course, error);
            releaseWorkerSlot();
            return;
          }
          
          // Other errors
          liveActivityMonitor.logActivity('error', courseId, lessonTitle, `Error: ${error.message}`);
        }
      }

      // Course completed
      liveActivityMonitor.updateCourseActivity(courseId, {
        status: 'เสร็จสิ้น',
        progress: 100
      });
      
      liveActivityMonitor.logActivity('success', courseId, courseName, `วิชาเสร็จสิ้น (${completedItems}/${courseItems.length} บทเรียน)`);

      return { 
        courseId, 
        recid, 
        completedItems, 
        totalItems: courseItems.length,
        success: true 
      };
      
    } catch (error) {
      console.error(`[Parallel] Course execution error:`, error);
      
      // Handle transient errors
      if ([502, 503, 504, 403].includes(error.status)) {
        liveActivityMonitor.updateCourseActivity(courseId, {
          status: 'กำลังรอ Retry',
          errorCount: (liveActivityMonitor.activeCourses.get(courseId)?.errorCount || 0) + 1
        });
        liveActivityMonitor.logActivity('warning', courseId, courseName, `HTTP ${error.status} - เพิ่มเข้าคิว Recovery`);
        addToRecoveryQueue(course, error);
        releaseWorkerSlot();
        return;
      }
      
      // Handle network drops and timeouts
      if (error.message?.includes('timeout') || error.message?.includes('fetch failed')) {
        liveActivityMonitor.updateCourseActivity(courseId, {
          status: 'กำลังรอ Retry',
          errorCount: (liveActivityMonitor.activeCourses.get(courseId)?.errorCount || 0) + 1
        });
        liveActivityMonitor.logActivity('warning', courseId, courseName, `Network error - เพิ่มเข้าคิว Recovery`);
        addToRecoveryQueue(course, error);
        releaseWorkerSlot();
        return;
      }
      
      // Other errors
      liveActivityMonitor.updateCourseActivity(courseId, {
        status: 'ข้าม/ผิดพลาด'
      });
      liveActivityMonitor.logActivity('error', courseId, courseName, `Error: ${error.message}`);
      
      throw error;
    }
  };

  const releaseWorkerSlot = () => {
    workerPool.activeWorkers--;
    processNextCourse();
  };

  const processNextCourse = () => {
    if (workerPool.activeWorkers < workerPool.maxWorkers && workerPool.queue.length > 0) {
      const nextCourse = workerPool.queue.shift();
      workerPool.activeWorkers++;
      processCourse(nextCourse).finally(() => releaseWorkerSlot());
    }
  };

  // Start processing courses
  for (const course of orderedCourses) {
    if (allCoursesAbortRequested) break;
    
    if (workerPool.activeWorkers < workerPool.maxWorkers) {
      workerPool.activeWorkers++;
      processCourse(course).finally(() => releaseWorkerSlot());
    } else {
      workerPool.queue.push(course);
    }
  }

  // Wait for all courses to complete
  while (workerPool.activeWorkers > 0 || workerPool.queue.length > 0) {
    await delay(1000);
  }

  console.log('[Parallel] All parallel courses completed');
}

// Event listeners for parallel execution
runParallelCoursesButton.addEventListener('click', async () => {
  if (batchRunning) {
    console.log('[Parallel] Already running');
    return;
  }

  if (!currentCourses || currentCourses.length === 0) {
    window.alert('ไม่พบรายวิชาสำหรับการทำงานพร้อมกัน');
    return;
  }

  // Update UI to show parallel mode is active
  runParallelCoursesButton.disabled = true;
  runParallelCoursesButton.textContent = 'กำลังทำทุกวิชาพร้อมกัน...';
  
  try {
    await runParallelCourses();
    
    // Refresh UI after completion only if courses were actually processed
    // (if all courses were already 100%, runParallelCourses shows alert instead of processing)
    if (currentCourses.length > 0) {
      // Only reload if courses weren't already all complete
      // (This check is simplified - the actual logic is inside runParallelCourses)
      loadCourses();
    }
    
  } catch (error) {
    console.error('[Parallel] Execution failed:', error);
    window.alert('การทำงานพร้อมกันล้มเหลว: ' + (error.message || 'Unknown error'));
  } finally {
    runParallelCoursesButton.disabled = false;
    runParallelCoursesButton.textContent = 'ทำทุกวิชาพร้อมกัน';
  }
});

// Stop button for parallel execution (using Job Queue)
stopAllCoursesButton.addEventListener('click', async () => {
  try {
    await jobQueue.stopJob();
    window.alert('หยุดการทำงานแล้ว');
  } catch (error) {
    window.alert(error.message || 'หยุดการทำงานไม่สำเร็จ');
  }
});

// Update skip button to work with parallel execution
skipCurrentCourseButton.addEventListener('click', () => {
  if (batchRunning) {
    allCoursesAbortRequested = true;
    batchRunning = false;
    runParallelCoursesButton.disabled = false;
    runParallelCoursesButton.textContent = 'ทำทุกวิชาพร้อมกัน';
    window.alert('ข้ามการทำงานพร้อมกันแล้ว');
  } else {
    requestSkipCurrentCourse();
  }
});

// Event listeners for course selection controls
document.getElementById('select-all-courses').addEventListener('click', selectAllCourses);
document.getElementById('clear-selection').addEventListener('click', clearCourseSelection);
document.getElementById('run-selected-courses').addEventListener('click', runSelectedCourses);

// Video target selector
const videoTargetPercentSelect = document.getElementById('video-target-percent');
if (videoTargetPercentSelect) {
  videoTargetPercentSelect.addEventListener('change', (e) => {
    console.log('[Video Target] Changed to:', e.target.value + '%');
  });
}

// Memory leak prevention - cleanup on completion/abort
function cleanupParallelExecution() {
  // Clear intervals and timeouts
  if (batchCancelWait) {
    clearTimeout(batchCancelWait);
    batchCancelWait = null;
  }
  
  // Reset recovery queue
  recoveryQueue = [];
  recoveryAttempts.clear();
  
  // Reset worker pool
  videoPool.queue = [];
  videoPool.activeWorkers = 0;
  videoPool.isRunning = false;
  
  // Reset batch state
  batchRunning = false;
  allCoursesAbortRequested = false;
  
  // Reset skip state
  resetBatchSkipState();
  
  console.log('[Parallel] Cleanup completed');
}

// Add VideoWorkerPool methods directly to videoPool object
videoPool.getStatus = function() {
  return {
    active: this.active.size,
    queued: this.queue.length,
    maxWorkers: this.maxWorkers,
    completed: this.completed,
    failed: this.failed
  };
};

videoPool.clear = function() {
  this.queue = [];
  this.active.clear();
  this.completed = 0;
  this.failed = 0;
};

// Initialize parallel execution on page load
if (username && token) {
  loginScreen.hidden = true;
  coursesScreen.hidden = false;
  loadCourses().then(() => {
    renderLearnerGreeting(activeLearnerFullName, username);
    const courseId = window.location.hash.match(/^#course\/(\d+)$/)?.[1];
    const course = currentCourses.find((item) => String(item.course_id || item.id) === courseId);
    if (course) return openCourse(course, false);
  }).catch((error) => {
    console.error('Course opening error:', error);
    window.alert(error.message || 'เปิดรายวิชาไม่สำเร็จ');
  });
}
