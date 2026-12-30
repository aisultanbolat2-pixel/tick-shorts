/**
 * Tick's 2D face layer.
 *
 * Tick's face is a flat 2D decal on the front of his 3D head. Each `tickEmotion`
 * maps to one hand-drawn expression (see directing rule 2 in
 * .kiro/steering/tick-animation.md). Every expression is drawn onto a 2D canvas
 * with a TRANSPARENT background (only the features are painted, the 3D head
 * provides the skin) and exposed as a THREE.CanvasTexture, so swapping emotion
 * is just swapping the texture.
 *
 * Canon features shared by every emotion: bright turquoise eyes with white
 * highlights, dark brows, light freckles on both cheeks. The default (neutral)
 * mouth is Tick's confident one-sided smirk.
 *
 * `three` is passed in by the caller, so this file has no static three import.
 */

/** Pixel resolution of each face texture (square). */
export const FACE_TEXTURE_SIZE = 512;

/** The five supported emotions, matching the `tickEmotion` enum. */
export const FACE_EMOTIONS = Object.freeze(['neutral', 'happy', 'scared', 'angry', 'surprised']);

/** Frozen face palette (canon). */
export const FACE_COLORS = Object.freeze({
  iris: '#19D3C5', // bright turquoise
  irisDark: '#0A8F86',
  pupil: '#0B1A1C',
  sclera: '#FFFFFF',
  outline: '#1B120D',
  brow: '#2A1B14', // matches the hair
  freckle: 'rgba(176, 98, 58, 0.55)',
  blush: 'rgba(255, 120, 90, 0.18)',
  mouth: '#3A1712',
  tongue: '#E0605A',
  teeth: '#FFFFFF',
});

const S = FACE_TEXTURE_SIZE;
/** Canon size of the drawn features relative to the base layout. */
const FACE_FEATURE_SCALE = 1.25;
const EYE_Y = S * 0.44;
const EYE_LX = S * 0.31;
const EYE_RX = S * 0.69;

function createFaceCanvas() {
  let canvas;
  if (typeof document !== 'undefined' && document.createElement) {
    canvas = document.createElement('canvas');
    canvas.width = S;
    canvas.height = S;
  } else if (typeof OffscreenCanvas !== 'undefined') {
    canvas = new OffscreenCanvas(S, S);
  } else {
    throw new Error('No canvas implementation available to draw Tick face textures');
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not acquire 2D context for Tick face texture');
  return { canvas, ctx };
}

/**
 * Turquoise eye with outline, pupil and two highlights.
 * `open` scales the vertical size (1 = normal), `look` shifts the iris.
 */
function drawEye(ctx, cx, cy, { rx = 40, ry = 50, open = 1, irisScale = 1, pupilScale = 1, lookX = 0, lookY = 0 } = {}) {
  const ery = ry * open;
  ctx.save();
  // White of the eye.
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ery, 0, 0, Math.PI * 2);
  ctx.fillStyle = FACE_COLORS.sclera;
  ctx.fill();
  ctx.lineWidth = 7;
  ctx.strokeStyle = FACE_COLORS.outline;
  ctx.stroke();
  ctx.clip();

  // Iris with a radial gradient.
  const ir = rx * 0.78 * irisScale;
  const ix = cx + lookX;
  const iy = cy + lookY + ery * 0.08;
  const grad = ctx.createRadialGradient(ix, iy - ir * 0.3, ir * 0.1, ix, iy, ir);
  grad.addColorStop(0, '#7FF5EA');
  grad.addColorStop(0.55, FACE_COLORS.iris);
  grad.addColorStop(1, FACE_COLORS.irisDark);
  ctx.beginPath();
  ctx.arc(ix, iy, ir, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // Pupil.
  ctx.beginPath();
  ctx.arc(ix, iy, ir * 0.42 * pupilScale, 0, Math.PI * 2);
  ctx.fillStyle = FACE_COLORS.pupil;
  ctx.fill();

  // Highlights.
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(ix - ir * 0.35, iy - ir * 0.4, ir * 0.26, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ix + ir * 0.35, iy + ir * 0.3, ir * 0.12, 0, Math.PI * 2);
  ctx.fill();

  // Upper lid line (thicker, gives the eye attitude).
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ery, 0, Math.PI * 1.05, Math.PI * 1.95);
  ctx.lineWidth = 11;
  ctx.lineCap = 'round';
  ctx.strokeStyle = FACE_COLORS.outline;
  ctx.stroke();
  ctx.restore();
}

/** Happy "^" closed eye. */
function drawClosedHappyEye(ctx, cx, cy) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - 36, cy + 10);
  ctx.quadraticCurveTo(cx, cy - 34, cx + 36, cy + 10);
  ctx.lineWidth = 13;
  ctx.lineCap = 'round';
  ctx.strokeStyle = FACE_COLORS.outline;
  ctx.stroke();
  ctx.restore();
}

/** Thick dark brow from (x1,y1) to (x2,y2) with a slight arch. */
function drawBrow(ctx, x1, y1, x2, y2, arch = -8, width = 17) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 + arch, x2, y2);
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.strokeStyle = FACE_COLORS.brow;
  ctx.stroke();
  ctx.restore();
}

/** Light freckles + faint blush on both cheeks (fixed positions = canon). */
function drawFreckles(ctx) {
  const FRECKLES = [
    [-34, 0, 5.5],
    [-16, -9, 5],
    [-4, 7, 4.5],
    [-24, 16, 4],
  ];
  for (const [cheekX, mirror] of [[EYE_LX, 1], [EYE_RX, -1]]) {
    ctx.fillStyle = FACE_COLORS.blush;
    ctx.beginPath();
    ctx.ellipse(cheekX, S * 0.6, 54, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = FACE_COLORS.freckle;
    for (const [dx, dy, r] of FRECKLES) {
      ctx.beginPath();
      ctx.arc(cheekX + mirror * (dx + 16), S * 0.595 + dy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function strokeMouth(ctx, draw, width = 11) {
  ctx.save();
  ctx.beginPath();
  draw();
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = FACE_COLORS.mouth;
  ctx.stroke();
  ctx.restore();
}

/** Draw a single emotion onto the given 2D context. */
function drawEmotion(ctx, emotion) {
  ctx.clearRect(0, 0, S, S);
  ctx.save();
  // Features are drawn at FACE_FEATURE_SCALE around the canvas center so they read big on the head.
  ctx.translate(S / 2, S / 2);
  ctx.scale(FACE_FEATURE_SCALE, FACE_FEATURE_SCALE);
  ctx.translate(-S / 2, -S / 2);
  drawFreckles(ctx);

  switch (emotion) {
    case 'happy': {
      drawClosedHappyEye(ctx, EYE_LX, EYE_Y);
      drawClosedHappyEye(ctx, EYE_RX, EYE_Y);
      drawBrow(ctx, EYE_LX - 42, EYE_Y - 72, EYE_LX + 36, EYE_Y - 80, -14);
      drawBrow(ctx, EYE_RX - 36, EYE_Y - 80, EYE_RX + 42, EYE_Y - 72, -14);
      // Wide open grin with teeth.
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(S * 0.34, S * 0.7);
      ctx.quadraticCurveTo(S * 0.5, S * 0.7 - 6, S * 0.66, S * 0.7);
      ctx.quadraticCurveTo(S * 0.5, S * 0.9, S * 0.34, S * 0.7);
      ctx.fillStyle = FACE_COLORS.mouth;
      ctx.fill();
      ctx.clip();
      ctx.fillStyle = FACE_COLORS.teeth;
      ctx.fillRect(S * 0.34, S * 0.68, S * 0.32, 20);
      ctx.fillStyle = FACE_COLORS.tongue;
      ctx.beginPath();
      ctx.ellipse(S * 0.5, S * 0.84, 40, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      break;
    }
    case 'scared': {
      drawEye(ctx, EYE_LX, EYE_Y, { rx: 44, ry: 56, irisScale: 0.62, pupilScale: 0.7, lookY: -2 });
      drawEye(ctx, EYE_RX, EYE_Y, { rx: 44, ry: 56, irisScale: 0.62, pupilScale: 0.7, lookY: -2 });
      // Worried brows: raised at the inner ends.
      drawBrow(ctx, EYE_LX - 40, EYE_Y - 70, EYE_LX + 34, EYE_Y - 96, 4);
      drawBrow(ctx, EYE_RX - 34, EYE_Y - 96, EYE_RX + 40, EYE_Y - 70, 4);
      // Wobbly frown.
      strokeMouth(ctx, () => {
        ctx.moveTo(S * 0.38, S * 0.78);
        ctx.quadraticCurveTo(S * 0.44, S * 0.72, S * 0.5, S * 0.76);
        ctx.quadraticCurveTo(S * 0.56, S * 0.8, S * 0.62, S * 0.74);
      });
      break;
    }
    case 'angry': {
      drawEye(ctx, EYE_LX, EYE_Y + 6, { rx: 40, ry: 40, open: 0.72, lookY: 4 });
      drawEye(ctx, EYE_RX, EYE_Y + 6, { rx: 40, ry: 40, open: 0.72, lookY: 4 });
      // Brows angled down toward the nose.
      drawBrow(ctx, EYE_LX - 44, EYE_Y - 62, EYE_LX + 40, EYE_Y - 30, 2, 20);
      drawBrow(ctx, EYE_RX - 40, EYE_Y - 30, EYE_RX + 44, EYE_Y - 62, 2, 20);
      // Gritted, tight downturned mouth.
      strokeMouth(
        ctx,
        () => {
          ctx.moveTo(S * 0.4, S * 0.79);
          ctx.quadraticCurveTo(S * 0.5, S * 0.72, S * 0.6, S * 0.79);
        },
        13,
      );
      break;
    }
    case 'surprised': {
      drawEye(ctx, EYE_LX, EYE_Y, { rx: 44, ry: 54, irisScale: 0.8 });
      drawEye(ctx, EYE_RX, EYE_Y, { rx: 44, ry: 54, irisScale: 0.8 });
      // High arched brows.
      drawBrow(ctx, EYE_LX - 38, EYE_Y - 86, EYE_LX + 38, EYE_Y - 92, -22);
      drawBrow(ctx, EYE_RX - 38, EYE_Y - 92, EYE_RX + 38, EYE_Y - 86, -22);
      // Round open "O" mouth.
      ctx.fillStyle = FACE_COLORS.mouth;
      ctx.beginPath();
      ctx.ellipse(S * 0.5, S * 0.77, 30, 38, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = FACE_COLORS.tongue;
      ctx.beginPath();
      ctx.ellipse(S * 0.5, S * 0.81, 18, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'neutral':
    default: {
      // Confident look: slightly lidded eyes glancing to the side.
      drawEye(ctx, EYE_LX, EYE_Y, { rx: 40, ry: 48, open: 0.9, lookX: 6 });
      drawEye(ctx, EYE_RX, EYE_Y, { rx: 40, ry: 48, open: 0.9, lookX: 6 });
      // One brow cocked higher.
      drawBrow(ctx, EYE_LX - 40, EYE_Y - 66, EYE_LX + 36, EYE_Y - 70, -6);
      drawBrow(ctx, EYE_RX - 36, EYE_Y - 82, EYE_RX + 42, EYE_Y - 78, -12);
      // Signature one-sided smirk (raised on the viewer's right).
      strokeMouth(
        ctx,
        () => {
          ctx.moveTo(S * 0.39, S * 0.73);
          ctx.quadraticCurveTo(S * 0.52, S * 0.78, S * 0.63, S * 0.69);
        },
        12,
      );
      // Small dimple at the raised corner.
      strokeMouth(
        ctx,
        () => {
          ctx.moveTo(S * 0.63, S * 0.69);
          ctx.quadraticCurveTo(S * 0.655, S * 0.69, S * 0.66, S * 0.665);
        },
        7,
      );
      break;
    }
  }
  ctx.restore();
}

/**
 * Build a map of emotion -> THREE.CanvasTexture for all five emotions.
 *
 * @param {object} THREE The three module.
 * @returns {Record<string, import('three').CanvasTexture>}
 */
export function createFaceTextures(THREE) {
  const textures = {};
  for (const emotion of FACE_EMOTIONS) {
    const { canvas, ctx } = createFaceCanvas();
    drawEmotion(ctx, emotion);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    textures[emotion] = texture;
  }
  return textures;
}
