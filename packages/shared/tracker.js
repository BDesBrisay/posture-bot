import { PoseLandmarker } from '@mediapipe/tasks-vision';
import { measurePose } from './monitor.js';

export async function createTracker({ wasmLoaderPath, wasmBinaryPath, model }) {
  const baseOptions = model instanceof Uint8Array ? { modelAssetBuffer: model } : { modelAssetPath: model };
  const tracker = await PoseLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
    baseOptions: { ...baseOptions, delegate: 'CPU' },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.55,
    minTrackingConfidence: 0.55,
  });
  return {
    sample(video, now) {
      const result = tracker.detectForVideo(video, now);
      return measurePose(result.landmarks[0], video.videoWidth / video.videoHeight);
    },
    close() { tracker.close(); },
  };
}
