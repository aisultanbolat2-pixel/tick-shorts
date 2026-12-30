/**
 * Render modes shared by renderFrame.js and renderEpisode.js.
 * Both keep the 9:16 aspect and 30 fps; only the resolution and encoder
 * settings change.
 */
export const RENDER_MODES = Object.freeze({
  review: Object.freeze({ width: 540, height: 960, fps: 30, crf: 20, preset: 'veryfast' }),
  preview: Object.freeze({ width: 360, height: 640, fps: 30, crf: 23, preset: 'veryfast' }),
  final: Object.freeze({ width: 1080, height: 1920, fps: 30, crf: 18, preset: 'medium' }),
});
