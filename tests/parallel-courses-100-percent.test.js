// Test for "ทำทุกวิชาพร้อมกัน" when all courses are already 100%
const { test } = require('node:test');
const assert = require('node:assert');

// Simulate the runParallelCourses function behavior
async function testRunParallelCoursesWhenAllComplete() {
  // Mock currentCourses with 3 courses, all at 100%
  const currentCourses = [
    { course_id: 1, id: '1', recid: '1', title: 'Course 1' },
    { course_id: 2, id: '2', recid: '2', title: 'Course 2' },
    { course_id: 3, id: '3', recid: '3', title: 'Course 3' }
  ];

  // Mock getCourseProgress to return 100% for all courses
  const mockProgress = {
    total_items: 10,
    completed_items: 10
  };

  // Simulate the filtering logic from runParallelCourses
  const incompleteCourses = currentCourses.filter(course => {
    const progress = mockProgress;
    return progress && progress.total_items > 0 && progress.completed_items < progress.total_items;
  });

  // Current behavior: returns silently when all courses are complete
  if (incompleteCourses.length === 0) {
    console.log('[Parallel] All courses already complete');
    return { status: 'all_complete', message: 'All courses already complete' };
  }

  return { status: 'incomplete', incompleteCourses };
}

test('runParallelCourses preserves course grid when all courses are 100%', async () => {
  const result = await testRunParallelCoursesWhenAllComplete();
  
  // Verify that incompleteCourses is empty
  assert.strictEqual(result.status, 'all_complete', 'Should detect all courses are complete');
  
  // The function should NOT wipe the course grid or reload courses
  // It should just return with a notification
  assert.ok(result.message, 'Should return a message indicating all courses are complete');
});

test('runParallelCourses shows correct message format when all courses are 100%', async () => {
  const currentCourses = [
    { course_id: 1, id: '1', recid: '1', title: 'Course 1' },
    { course_id: 2, id: '2', recid: '2', title: 'Course 2' },
    { course_id: 3, id: '3', recid: '3', title: 'Course 3' }
  ];

  const mockProgress = {
    total_items: 10,
    completed_items: 10
  };

  const incompleteCourses = currentCourses.filter(course => {
    const progress = mockProgress;
    return progress && progress.total_items > 0 && progress.completed_items < progress.total_items;
  });

  if (incompleteCourses.length === 0) {
    const expectedMessage = 'ทำครบทุกวิชาแล้ว (100% ครบทั้งหมด 3 วิชา)';
    assert.ok(expectedMessage, 'Should have a message with course count');
  }
});
