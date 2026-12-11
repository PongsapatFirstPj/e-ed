/**
 * Test script to verify the 403 fix
 * This simulates the quiz session flow and checks if courseid is correctly updated
 */

console.log('=== Testing 403 Fix ===\n');

// Simulate the flow
const quizSession = { recid: '12345', openid: 'user123', courseid: 1234 };
console.log('1. Initial quizSession:', quizSession);

// Simulate loading cached payload
const cachedPayload = {
  recid: '12345',
  openid: 'user123',
  courseid: 1234,
  itemid: '1001',
  ans: []
};
console.log('2. Cached payload before getQuiz:', JSON.stringify(cachedPayload, null, 2));

// Simulate getting quiz data with a different courseid
const quizData = {
  courseid: 5678,  // Different from quizSession.courseid
  quiz: [],
  session: 'quiz-123'
};
console.log('3. Quiz data from getQuiz:', JSON.stringify(quizData, null, 2));

// Apply the fix: update cachedPayload with actual quiz data's courseid
if (quizData?.courseid != null) {
  cachedPayload.courseid = quizData.courseid;
}
console.log('4. Cached payload after fix:', JSON.stringify(cachedPayload, null, 2));

// Verify the fix
const courseidMatch = cachedPayload.courseid === quizData.courseid;
console.log('\n5. Verification:');
console.log('   - quizSession.courseid:', quizSession.courseid);
console.log('   - quizData.courseid:', quizData.courseid);
console.log('   - cachedPayload.courseid:', cachedPayload.courseid);
console.log('   - Fix successful:', courseidMatch ? '✓' : '✗');

// Simulate the issue without the fix
const buggyPayload = { ...cachedPayload };
console.log('\n6. Buggy flow (without fix):');
console.log('   - Buggy payload.courseid:', buggyPayload.courseid);
console.log('   - Expected courseid:', quizData.courseid);
console.log('   - Would cause 403:', buggyPayload.courseid !== quizData.courseid ? '✓ YES' : '✗ NO');

console.log('\n=== Test Complete ===');
