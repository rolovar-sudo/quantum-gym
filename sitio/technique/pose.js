// Detector de postura en el propio dispositivo (MediaPipe Pose Landmarker). El vídeo nunca sale de aquí:
// la CSP de index.html solo permite conexiones a este dominio, lo que también bloquea la telemetría de la librería.
import { FilesetResolver, PoseLandmarker } from './vendor/vision_bundle.mjs';
const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const forced = new URLSearchParams(location.search).get('delegate');
let files; const cache = {}; let clock = 0;
async function create(model) {
  files ??= FilesetResolver.forVisionTasks(new URL('./vendor', import.meta.url).href);
  const make = async delegate => PoseLandmarker.createFromOptions(await files, {
    baseOptions: { modelAssetPath: new URL(`./models/pose_${model}.task`, import.meta.url).href, delegate },
    runningMode: 'VIDEO', numPoses: 1, minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
  // En iPhone la GPU de WebGL ha dado resultados erróneos en otros modelos de MediaPipe: ahí se usa CPU.
  const first = forced === 'CPU' || forced === 'GPU' ? forced : iOS ? 'CPU' : 'GPU';
  try { return await make(first); } catch (e) { if (first === 'CPU') throw e; return make('CPU'); }
}
// lite = en vivo; full = vídeo ya grabado, más preciso.
export const loadPose = model => (cache[model] ??= create(model).catch(e => { delete cache[model]; files = null; throw e; }));
export function detect(lm, source, stepMs) {
  clock = stepMs ? clock + stepMs : Math.max(clock + 1, performance.now());
  return lm.detectForVideo(source, clock).landmarks[0] || null;
}
