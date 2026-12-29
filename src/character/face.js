/**
 * Tick's 2D face layer.
 *
 * Tick's face is a flat 2D layer drawn on the front of his head. Each
 * `tickEmotion` maps to one hand-drawn expression (see directing rule 2 in
 * .kiro/steering/tick-animation.md). We draw each expression onto a 2D canvas
 * and expose it as a THREE.CanvasTexture, so swapping emotion is just swapping
 * the texture on the face plane.
 *
 * Importing `three` is deferred (dynamic import) so that non-render tooling can
 * require the color/geometry constants from Tick.js without pulling in the WebGL
 * dependency. In the browser/Playwright render path `three` is always present.
 */

/** Pixel resolution of each face texture (square). */
export const FACE_TEXTURE_SIZE = 256;

/** The five supported emotions, matching the `tickEmotion` enum. */
export const FACE_EMOTIONS = Object.freeze([
  'neutral',
  'happy',
  'scared',
  'angry',
  'surprised',
]);

const FACE_SKIN = '#F2C7A0';
const INK = '#20150E';
const MOUTH_RED = '#B5423A';

/**
 * Obtain a 2D drawing context sized FACE_TEXTURE_SIZE x FACE_TEXTURE_SIZE.
 * Works both in the browser (document.createElement) and, if ever needed, with
 * an OffscreenCanvas. Returns { canvas, ctx }.
 */
function createFaceCanvas() {
  let canvas;
  if (typeof document !== 'undefined' && document.createElement) {
    canvas = document.createElement('canvas');
    canvas.width = FACE_TEXTURE_SIZE;
    canvas.height = FACE_TEXTURE_SIZE;
  } else if (typeof OffscreenCanvas !== 'undefined') {
    canvas = new OffscreenCanvas(FACE_TEXTURE_SIZE, FACE_TEXTURE_SIZE);
  } else {
    throw new Error('No canvas implementation available to draw Tick face textures');
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D context for Tick face texture');
  }
  return { canvas, ctx };
}

function clearFace(ctx) {
  ctx.clearRect(0, 0, FACE_TEXTURE_SIZE, FACE_TEXTURE_SIZE);
  // Skin-toned face panel with a soft rounded look.
  ctx.fillStyle = FACE_SKIN;
  ctx.fillRect(0, 0, FACE_TEXTURE_SIZE, FACE_TEXTURE_SIZE);
}

function drawEye(ctx, cx, cy, rx, ry) {
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawBrow(ctx, cx, cy, angleDeg, length = 42, width = 10) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((angleDeg * Math.PI) / 180);
  ctx.fillStyle = INK;
  ctx.fillRect(-length / 2, -width / 2, length, width);
  ctx.restore();
}

/** Draw a single emotion onto the given 2D context. */
function drawEmotion(ctx, emotion) {
  clearFace(ctx);
  const S = FACE_TEXTURE_SIZE;
  const eyeY = S * 0.42;
  const eyeLX = S * 0.36;
  const eyeRX = S * 0.64;

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (emotion) {
    case 'happy': {
      drawEye(ctx, eyeLX, eyeY, 16, 18);
      drawEye(ctx, eyeRX, eyeY, 16, 18);
      // Big upward smile.
      ctx.strokeStyle = MOUTH_RED;
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(S * 0.5, S * 0.6, S * 0.18, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
      break;
    }
    case 'scared': {
      // Wide eyes.
      drawEye(ctx, eyeLX, eyeY, 24, 26);
      drawEye(ctx, eyeRX, eyeY, 24, 26);
      // White highlight to read as fear.
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(eyeLX + 6, eyeY - 6, 6, 0, Math.PI * 2);
      ctx.arc(eyeRX + 6, eyeY - 6, 6, 0, Math.PI * 2);
      ctx.fill();
      // Small worried oval mouth.
      ctx.fillStyle = MOUTH_RED;
      ctx.beginPath();
      ctx.ellipse(S * 0.5, S * 0.72, 16, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'angry': {
      drawEye(ctx, eyeLX, eyeY, 16, 14);
      drawEye(ctx, eyeRX, eyeY, 16, 14);
      // Furrowed brows angled inward.
      drawBrow(ctx, eyeLX, eyeY - 30, 20);
      drawBrow(ctx, eyeRX, eyeY - 30, -20);
      // Tight downward mouth.
      ctx.strokeStyle = MOUTH_RED;
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(S * 0.5, S * 0.82, S * 0.16, 1.15 * Math.PI, 1.85 * Math.PI);
      ctx.stroke();
      break;
    }
    case 'surprised': {
      // Raised brows, round eyes, open mouth.
      drawBrow(ctx, eyeLX, eyeY - 40, 0, 46, 9);
      drawBrow(ctx, eyeRX, eyeY - 40, 0, 46, 9);
      drawEye(ctx, eyeLX, eyeY, 20, 22);
      drawEye(ctx, eyeRX, eyeY, 20, 22);
      ctx.fillStyle = MOUTH_RED;
      ctx.beginPath();
      ctx.ellipse(S * 0.5, S * 0.72, 22, 30, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'neutral':
    default: {
      drawEye(ctx, eyeLX, eyeY, 16, 18);
      drawEye(ctx, eyeRX, eyeY, 16, 18);
      // Calm straight-ish mouth.
      ctx.strokeStyle = MOUTH_RED;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(S * 0.38, S * 0.68);
      ctx.lineTo(S * 0.62, S * 0.68);
      ctx.stroke();
      break;
    }
  }
}

/**
 * Build a map of emotion -> THREE.CanvasTexture for all five emotions.
 *
 * @param {object} THREE The three module (passed in so this file stays free of a
 *   static three import; the render page provides it).
 * @returns {Record<string, import('three').CanvasTexture>}
 */
export function createFaceTextures(THREE) {
  const textures = {};
  for (const emotion of FACE_EMOTIONS) {
    const { canvas, ctx } = createFaceCanvas();
    drawEmotion(ctx, emotion);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace ?? texture.colorSpace;
    texture.needsUpdate = true;
    textures[emotion] = texture;
  }
  return textures;
}
