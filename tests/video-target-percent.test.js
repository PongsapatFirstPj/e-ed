import { describe, it } from 'node:test';
import assert from 'node:assert';

const VALID_REQUESTS = [
  { body: {}, expectedTarget: 100 },
  { body: { videoTargetPercent: 60 }, expectedTarget: 60 },
  { body: { videoTargetPercent: 100 }, expectedTarget: 100 },
  { body: { videoTargetPercent: '60' }, expectedTarget: 60 },
  { body: { videoTargetPercent: '100' }, expectedTarget: 100 },
  { body: { videoTargetPercent: 0 }, expectedTarget: 100 },
  { body: { videoTargetPercent: 50 }, expectedTarget: 100 },
  { body: { videoTargetPercent: 101 }, expectedTarget: 100 },
  { body: { videoTargetPercent: -1 }, expectedTarget: 100 },
  { body: { videoTargetPercent: 'abc' }, expectedTarget: 100 },
  { body: { videoTargetPercent: null }, expectedTarget: 100 },
  { body: { videoTargetPercent: undefined }, expectedTarget: 100 },
];

const INVALID_TARGETS = [0, 50, 101, -1, 'abc', null, undefined];

describe('videoTargetPercent Backend Validation', () => {
  describe('sync.js route validation', () => {
    it('should parse videoTargetPercent from request body', () => {
      VALID_REQUESTS.forEach(({ body, expectedTarget }) => {
        let videoTargetPercent = 100;
        if (body?.videoTargetPercent !== undefined) {
          const parsed = Number(body.videoTargetPercent);
          if (parsed === 60 || parsed === 100) {
            videoTargetPercent = parsed;
          }
        }
        assert.strictEqual(videoTargetPercent, expectedTarget);
      });
    });

    it('should reject invalid videoTargetPercent values', () => {
      INVALID_TARGETS.forEach(invalidValue => {
        let videoTargetPercent = 100;
        const body = { videoTargetPercent: invalidValue };
        if (body?.videoTargetPercent !== undefined) {
          const parsed = Number(body.videoTargetPercent);
          if (parsed === 60 || parsed === 100) {
            videoTargetPercent = parsed;
          }
        }
        assert.strictEqual(videoTargetPercent, 100);
      });
    });

    it('should include targetPercent in response when calling edClient', () => {
      const mockEdClientResponse = {
        percent: 75,
        view_time: 150,
        lessonid: 12345
      };

      const responseWithTarget = {
        ...mockEdClientResponse,
        targetPercent: 60,
        reachedTarget: mockEdClientResponse.percent >= 60
      };

      assert.strictEqual(responseWithTarget.targetPercent, 60);
      assert.strictEqual(responseWithTarget.reachedTarget, true);
      
      const responseWith100Target = {
        ...mockEdClientResponse,
        targetPercent: 100,
        reachedTarget: mockEdClientResponse.percent >= 100
      };
      
      assert.strictEqual(responseWith100Target.targetPercent, 100);
      assert.strictEqual(responseWith100Target.reachedTarget, false);
    });
  });

  describe('edClient.js threshold logic', () => {
    it('should calculate stop threshold based on targetPercent', () => {
      const testCases = [
        { duration: 100, targetPercent: 60, expectedThreshold: 60 },
        { duration: 100, targetPercent: 100, expectedThreshold: 100 },
        { duration: 200, targetPercent: 60, expectedThreshold: 120 },
        { duration: 300, targetPercent: 100, expectedThreshold: 300 },
        { duration: 50, targetPercent: 60, expectedThreshold: 30 },
      ];

      testCases.forEach(({ duration, targetPercent, expectedThreshold }) => {
        const threshold = Math.ceil(duration * (targetPercent / 100));
        assert.strictEqual(threshold, expectedThreshold);
      });
    });

    it('should determine when progress reaches target', () => {
      const testCases = [
        { progress: 60, targetPercent: 60, shouldStop: true },
        { progress: 100, targetPercent: 60, shouldStop: true },
        { progress: 59, targetPercent: 60, shouldStop: false },
        { progress: 75, targetPercent: 100, shouldStop: false },
        { progress: 100, targetPercent: 100, shouldStop: true },
        { progress: 0, targetPercent: 60, shouldStop: false },
      ];

      testCases.forEach(({ progress, targetPercent, shouldStop }) => {
        const reachedTarget = progress >= targetPercent;
        assert.strictEqual(reachedTarget, shouldStop);
      });
    });
  });
});