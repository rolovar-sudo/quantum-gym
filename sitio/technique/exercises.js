// Patrones de movimiento. Cada ejercicio del catálogo se asigna a uno por su nombre (patternFor).
// rest: posición de partida de la señal (high = articulación extendida). rom: recorrido mínimo para contar.
// Umbrales: ok = bien, bad = corregir; en medio, vigilar. Son criterios de entrenador, no médicos.
import { over, median } from './engine.js';
const swing = (ok, bad, w = 1.2) => ({ id: 'swing', w, view: 'side', calc: r => over(r, 'tilt').range, unit: '°', ok, bad, name: 'Torso stays still', say: 'Keep your torso still', fix: 'You are using your body to move the weight. Brace, keep your torso still, and drop the weight a little if you need momentum.' });
const control = (ok = 1, bad = 0.6) => ({ id: 'control', w: 0.8, calc: r => r.lower, unit: ' s', ok, bad, name: 'Controlled lowering', say: 'Slow on the way back', fix: 'The weight is dropping. Take at least one second to lower it, ideally two.' });
const even = { id: 'even', w: 0.9, view: 'front', strict: true, need: ['wrist', 'elbow'], calc: r => over(r, 'wristGap').max, unit: '×torso', ok: 0.1, bad: 0.22, name: 'Both arms level', say: 'Level both arms', fix: 'One arm travels ahead of the other. Start both together and match the weaker side.' };

export const PATTERNS = {
  squat: { name: 'Squat', signal: 'squat', rest: 'high', rom: 35, need: ['hip', 'knee', 'ankle'], view: 'side', rules: [
    { id: 'depth', w: 1.6, view: 'side', calc: r => r.turn.thigh, unit: '°', ok: 10, bad: 24, name: 'Depth to parallel', say: 'Go a bit deeper', fix: 'Your thighs stop above parallel. Sit down until your hips are level with your knees; use less weight if that is what it takes.' },
    { id: 'chest', w: 1.2, view: 'side', need: ['shoulder', 'hip', 'knee', 'ankle'], calc: r => r.turn.trunk - r.turn.shin, unit: '°', ok: 16, bad: 32, name: 'Torso in line with shins', say: 'Chest up', fix: 'Your torso tips forward much more than your shins at the bottom. Brace, keep your chest up and let your knees travel forward.' },
    { id: 'hipsfirst', w: 1.4, view: 'side', need: ['shoulder', 'hip', 'knee'], calc: r => over({ frames: r.frames.filter(f => f.t >= r.tb) }, 'trunk').max - r.turn.trunk, unit: '°', ok: 8, bad: 17, name: 'Hips and chest rise together', say: 'Hips and chest up together', fix: 'Your hips shoot up before your chest. Push the floor away and lift your chest at the same speed as your hips.' },
    { id: 'heels', w: 1.2, view: 'side', need: ['ankle', 'foot'], calc: r => over(r, 'heel').max - r.start.heel, unit: '×shin', ok: 0.09, bad: 0.18, name: 'Heels on the floor', say: 'Heels down', fix: 'Your heels lift. Keep the whole foot planted; a slightly wider stance or a small heel wedge can help.' },
    { id: 'knees', w: 1.6, view: 'front', strict: true, calc: r => median(r.deep.map(f => f.m.kneeRatio)), unit: '×', ok: 0.9, bad: 0.72, name: 'Knees over feet', say: 'Knees out', fix: 'Your knees cave in as you stand up. Push them out so they follow your toes.' },
    { id: 'shift', w: 1, view: 'front', strict: true, calc: r => Math.abs(r.turn.shift - r.start.shift), unit: '×torso', ok: 0.08, bad: 0.17, name: 'Weight centred', say: 'Stay centred', fix: 'Your hips move to one side at the bottom. Share the load evenly between both feet.' },
    control(0.9, 0.5)] },
  hinge: { name: 'Hip hinge (RDL)', signal: 'hip', rest: 'high', rom: 28, need: ['shoulder', 'hip', 'knee', 'ankle'], view: 'side', rules: [
    { id: 'hinge', w: 1.4, view: 'side', calc: r => r.turn.trunk, unit: '°', ok: 50, bad: 32, name: 'Deep enough hinge', say: 'Push your hips further back', fix: 'The hinge is short. Push your hips back until you feel your hamstrings stretch.' },
    { id: 'softknee', w: 1.4, view: 'side', calc: r => r.turn.knee, unit: '°', ok: 138, bad: 118, name: 'Knees soft, not squatting', say: 'Hips back, less knee bend', fix: 'You are bending your knees like a squat. Keep them slightly bent and move from the hips.' },
    { id: 'close', w: 1.2, view: 'side', need: ['wrist', 'ankle'], calc: r => over(r, 'barDrift').max, unit: '×torso', ok: 0.32, bad: 0.52, name: 'Weight close to the legs', say: 'Keep the weight close', fix: 'The weight drifts away from you. Slide it down your thighs and shins.' },
    { id: 'lockout', w: 0.8, view: 'side', calc: r => r.end.hip, unit: '°', ok: 162, bad: 148, name: 'Finish standing tall', say: 'Stand tall at the top', fix: 'You stop before standing up fully. Finish by squeezing your glutes, without leaning back.' },
    control(1.1, 0.6)] },
  deadlift: { name: 'Deadlift', signal: 'hip', rest: 'low', rom: 40, need: ['shoulder', 'hip', 'knee', 'ankle'], view: 'side', rules: [
    { id: 'hipsfirst', w: 1.6, view: 'side', calc: r => over({ frames: r.frames.filter(f => f.t <= r.t0 + 0.5 * (r.tb - r.t0)) }, 'trunk').max - r.start.trunk, unit: '°', ok: 8, bad: 17, name: 'Hips and chest rise together', say: 'Chest up with the hips', fix: 'Your hips rise first and your back does the work. Take the slack out of the bar, then push the floor away.' },
    { id: 'close', w: 1.3, view: 'side', need: ['wrist', 'ankle'], calc: r => over(r, 'barDrift').max, unit: '×torso', ok: 0.3, bad: 0.5, name: 'Bar close to the legs', say: 'Bar close', fix: 'The bar drifts forward. Pull it into your legs the whole way.' },
    { id: 'lockout', w: 1, view: 'side', calc: r => r.turn.hip, unit: '°', ok: 162, bad: 148, name: 'Full lockout', say: 'Finish the lockout', fix: 'You stop before full hip extension. Stand tall and squeeze your glutes.' }] },
  lunge: { name: 'Lunge / split squat', signal: 'kneeMin', rest: 'high', rom: 35, need: ['hip', 'knee', 'ankle'], view: 'side', rules: [
    { id: 'depth', w: 1.4, view: 'side', calc: r => r.turn.kneeMin, unit: '°', ok: 104, bad: 124, name: 'Full depth', say: 'Drop the back knee lower', fix: 'You stop high. Lower until both knees are near 90°.' },
    { id: 'upright', w: 1, view: 'side', need: ['shoulder', 'hip'], calc: r => over(r, 'trunk').max, unit: '°', ok: 24, bad: 40, name: 'Torso upright', say: 'Chest up', fix: 'Your torso folds forward. Lift your chest and take a slightly longer step.' },
    control(0.9, 0.5)] },
  pushup: { name: 'Push-up', signal: 'elbow', rest: 'high', rom: 35, need: ['shoulder', 'elbow', 'wrist'], view: 'side', rules: [
    { id: 'depth', w: 1.4, view: 'side', calc: r => r.turn.elbow, unit: '°', ok: 100, bad: 120, name: 'Chest near the floor', say: 'Lower', fix: 'You stop halfway. Lower until your elbows reach at least 90°; raise your hands on a bench if needed.' },
    { id: 'bodyline', w: 1.6, view: 'side', need: ['shoulder', 'hip', 'ankle'], calc: r => over(r, 'line').min, unit: '°', ok: 162, bad: 148, name: 'Straight body line', say: 'Squeeze your glutes', fix: 'Your hips leave the line between shoulders and ankles. Squeeze glutes and abs before every rep.' },
    { id: 'lockout', w: 0.7, view: 'side', calc: r => r.end.elbow, unit: '°', ok: 152, bad: 136, name: 'Full extension', say: 'Straighten your arms', fix: 'You cut the top short. Finish with straight arms.' }, control(0.8, 0.4)] },
  bench: { name: 'Bench press', signal: 'elbow', rest: 'high', rom: 40, need: ['shoulder', 'elbow', 'wrist'], view: 'side', rules: [
    { id: 'depth', w: 1.4, calc: r => r.turn.elbow, unit: '°', ok: 95, bad: 115, name: 'Full range at the bottom', say: 'Bring it lower', fix: 'You stop before the chest. Lower until your elbows pass 90°, with control.' },
    { id: 'lockout', w: 0.9, calc: r => r.end.elbow, unit: '°', ok: 152, bad: 135, name: 'Full extension', say: 'Finish the press', fix: 'You stop short at the top. Press until your arms are straight.' }, control(1, 0.55)] },
  press: { name: 'Overhead press', signal: 'elbowBoth', rest: 'low', rom: 45, need: ['shoulder', 'elbow', 'wrist'], view: 'front', rules: [
    { id: 'lockout', w: 1.4, calc: r => r.turn.elbowBoth, unit: '°', ok: 155, bad: 138, name: 'Full lockout overhead', say: 'Press all the way up', fix: 'You stop before your arms are straight. Finish with the weight stacked over your shoulders.' },
    { id: 'bottom', w: 1, calc: r => Math.min(r.start.elbowBoth, r.end.elbowBoth), unit: '°', ok: 95, bad: 115, name: 'Full range at the bottom', say: 'Lower to your shoulders', fix: 'You are doing half reps. Bring the weight back to shoulder height.' },
    { id: 'leanback', w: 1.4, view: 'side', strict: true, need: ['shoulder', 'hip'], calc: r => over(r, 'trunk').max, unit: '°', ok: 14, bad: 25, name: 'No leaning back', say: 'Ribs down, glutes tight', fix: 'You lean back to press. Squeeze your glutes and keep your ribs down.' }, even, control(0.9, 0.5)] },
  lateral: { name: 'Lateral raise', signal: 'abd', rest: 'low', rom: 30, need: ['shoulder', 'elbow', 'hip'], view: 'front', rules: [
    { id: 'height', w: 1.3, view: 'front', calc: r => r.turn.abd, unit: '°', ok: 74, bad: 60, name: 'Arms to shoulder height', say: 'A little higher', fix: 'You stop low. Raise until your elbows are at shoulder height.' },
    { id: 'toohigh', w: 1, view: 'front', calc: r => r.turn.abd, unit: '°', ok: 108, bad: 122, name: 'Not above the shoulders', say: 'Stop at shoulder height', fix: 'You go past shoulder height and your traps take over. Stop when your arms are level.' },
    { id: 'softelbow', w: 0.9, view: 'front', need: ['elbow', 'wrist'], calc: r => r.turn.elbowBoth, unit: '°', ok: 132, bad: 112, name: 'Elbows almost straight', say: 'Longer arms', fix: 'Your elbows bend too much. Keep a small, fixed bend.' }, even, control(0.9, 0.5)] },
  curl: { name: 'Biceps curl', signal: 'elbow', rest: 'high', pull: true, rom: 50, need: ['shoulder', 'elbow', 'wrist'], view: 'side', rules: [
    { id: 'elbowstill', w: 1.4, view: 'side', need: ['hip', 'shoulder', 'elbow'], calc: r => over(r, 'shoulder').range, unit: '°', ok: 22, bad: 38, name: 'Elbows pinned', say: 'Pin your elbows', fix: 'Your elbows travel forward. Keep them next to your ribs so your biceps do the work.' }, swing(9, 18),
    { id: 'stretch', w: 1, calc: r => Math.max(r.start.elbow, r.end.elbow), unit: '°', ok: 148, bad: 130, name: 'Full stretch at the bottom', say: 'All the way down', fix: 'You do not straighten your arms. Lower until they are almost straight.' },
    { id: 'top', w: 0.8, calc: r => r.turn.elbow, unit: '°', ok: 65, bad: 85, name: 'Full squeeze at the top', say: 'Curl higher', fix: 'You stop before the top. Bring the weight close to your shoulder.' }, control(1.1, 0.6)] },
  row: { name: 'Row', signal: 'elbow', rest: 'high', pull: true, rom: 38, need: ['shoulder', 'elbow', 'wrist'], view: 'side', rules: [swing(11, 22, 1.5),
    { id: 'pull', w: 1.2, calc: r => r.turn.elbow, unit: '°', ok: 98, bad: 115, name: 'Full pull', say: 'Pull your elbow further back', fix: 'The pull is short. Drive your elbow past your torso.' },
    { id: 'stretch', w: 0.9, calc: r => Math.max(r.start.elbow, r.end.elbow), unit: '°', ok: 148, bad: 130, name: 'Full stretch', say: 'Let it stretch', fix: 'You cut the stretch. Let your arm straighten between reps.' }, control(1, 0.55)] },
  pulldown: { name: 'Lat pulldown / pull-up', signal: 'elbowBoth', rest: 'high', pull: true, rom: 45, need: ['shoulder', 'elbow', 'wrist'], view: 'side', rules: [
    { id: 'pull', w: 1.3, calc: r => r.turn.elbowBoth, unit: '°', ok: 90, bad: 108, name: 'Full pull', say: 'Pull lower', fix: 'You stop early. Bring the bar to your upper chest.' },
    { id: 'stretch', w: 1, calc: r => Math.max(r.start.elbowBoth, r.end.elbowBoth), unit: '°', ok: 148, bad: 130, name: 'Full stretch at the top', say: 'Straighten your arms', fix: 'You do not reach full stretch. Let your arms go almost straight.' }, swing(14, 28, 1.3), control(1.1, 0.6)] },
  pushdown: { name: 'Triceps pushdown', signal: 'elbow', rest: 'low', rom: 40, need: ['shoulder', 'elbow', 'wrist'], view: 'side', rules: [
    { id: 'elbowstill', w: 1.4, view: 'side', need: ['hip', 'shoulder', 'elbow'], calc: r => over(r, 'shoulder').range, unit: '°', ok: 18, bad: 34, name: 'Elbows pinned', say: 'Pin your elbows', fix: 'Your elbows move. Keep them at your sides and move only your forearms.' },
    { id: 'lockout', w: 1.1, calc: r => r.turn.elbow, unit: '°', ok: 152, bad: 136, name: 'Full extension', say: 'Straighten all the way', fix: 'You stop before your arms are straight. Push to the end.' }, swing(9, 18), control(0.9, 0.5)] },
  legpress: { name: 'Leg press', signal: 'knee', rest: 'high', rom: 35, need: ['hip', 'knee', 'ankle'], view: 'side', rules: [
    { id: 'depth', w: 1.4, view: 'side', calc: r => r.turn.knee, unit: '°', ok: 98, bad: 116, name: 'Full depth', say: 'Bring it lower', fix: 'You stop high. Lower until your knees reach about 90°, as long as your hips stay on the pad.' }, control(1.1, 0.6)] },
  legext: { name: 'Leg extension', signal: 'knee', rest: 'low', rom: 35, need: ['hip', 'knee', 'ankle'], view: 'side', rules: [
    { id: 'lockout', w: 1.3, view: 'side', calc: r => r.turn.knee, unit: '°', ok: 155, bad: 138, name: 'Full extension', say: 'Extend all the way', fix: 'You stop short. Straighten your knees and pause for a moment.' }, control(1.1, 0.6)] },
  legcurl: { name: 'Leg curl', signal: 'knee', rest: 'high', pull: true, rom: 40, need: ['hip', 'knee', 'ankle'], view: 'side', rules: [
    { id: 'pull', w: 1.3, view: 'side', calc: r => r.turn.knee, unit: '°', ok: 85, bad: 104, name: 'Full curl', say: 'Curl further', fix: 'The curl is short. Bring your heels closer to your glutes.' }, control(1.1, 0.6)] },
  thrust: { name: 'Hip thrust / glute bridge', signal: 'hip', rest: 'low', rom: 28, need: ['shoulder', 'hip', 'knee'], view: 'side', rules: [
    { id: 'lockout', w: 1.5, view: 'side', calc: r => r.turn.hip, unit: '°', ok: 160, bad: 145, name: 'Hips fully up', say: 'Hips higher', fix: 'You stop before full extension. Lift until shoulders, hips and knees make a line.' },
    { id: 'shins', w: 1, view: 'side', need: ['knee', 'ankle'], calc: r => r.turn.shin, unit: '°', ok: 18, bad: 32, name: 'Shins vertical at the top', say: 'Move your feet', fix: 'Your shins are not vertical at the top. Move your feet until they are.' }, control(0.8, 0.45)] },
  plank: { name: 'Plank', hold: true, need: ['shoulder', 'hip', 'ankle'], view: 'side', rules: [], holdText: {
    sag: { name: 'Hips sagging', say: 'Lift your hips', fix: 'Your hips drop below the line. Tuck your pelvis and squeeze your glutes; end the set when you lose the line.' },
    pike: { name: 'Hips too high', say: 'Lower your hips', fix: 'Your hips are above the line. Lower them until shoulders, hips and ankles line up.' },
    line: { name: 'Straight body line' } } },
};
for (const [id, p] of Object.entries(PATTERNS)) p.id = id;

// Orden importante: lo específico primero. null = sin análisis todavía.
const NEVER = /get-?up|pass through|sprint|jerk|snatch|\bcar\b|rickshaw|scapular|clock|plate movers|kneeling (?!leg curl)|bayesian|exercise ball|ball leg|suspended|cross.?body|pull through|sled|guillotine/i;
const RULES = [
  [/plank/i, n => /side|rotat|push|jump|reach|row/i.test(n) ? null : 'plank'],
  [/push-?ups?\b/i, n => /handstand|clap|plyo|one.?arm|triceps push-?down/i.test(n) ? null : 'pushup'],
  [/leg press/i, n => /calf/i.test(n) ? null : 'legpress'],
  [/leg extension/i, 'legext'], [/(leg|hamstring) curl/i, 'legcurl'],
  [/hip thrust|glute bridge/i, 'thrust'],
  [/lunge|split squat|bulgarian|step-?up/i, n => /step-?up|jump|side|lateral|crossover|cross-over|walking/i.test(n) ? null : 'lunge'],
  [/romanian|stiff[- ]leg|good morning|\brdl\b/i, n => /seated|hanging/i.test(n) ? null : 'hinge'],
  [/deadlift/i, n => /cable|one.?arm|single|one.?leg/i.test(n) ? null : 'deadlift'],
  [/squat/i, n => /jump|single|one.?leg|pistol|sissy|plyo|clean|snatch|split|stretch/i.test(n) ? null : 'squat'],
  [/lateral raise|side raise/i, n => /front|cable|rear|bent|lying|incline|one.?arm|seated bent/i.test(n) ? null : 'lateral'],
  [/push-?down/i, 'pushdown'],
  [/pull-?down|pull-?ups?\b|chin-?ups?\b/i, n => /straight.?arm|one.?arm|rope climb/i.test(n) ? null : 'pulldown'],
  [/\brow(s|ing)?\b/i, n => /upright|rear.?delt|bodyweight|shotgun|to neck|machine cardio|stationary|renegade|erg|inverted/i.test(n) ? null : 'row'],
  [/(overhead|shoulder|military|arnold).*press|(seated|standing) (palms-in )?dumbbell press/i, n => /one.?arm|single|alternat|behind|bradford|tricep/i.test(n) ? null : 'press'],
  [/(bench|floor|chest) press|dumbbell press|iso-lateral (incline|decline) press/i, n => /behind|one.?arm|shoulder|tricep|standing|alternat|leg-over/i.test(n) ? null : 'bench'],
  [/curl/i, n => /wrist|finger|reverse.*wrist|leg|preacher|spider|concentration|lying|incline|neck|one.?arm|alternat|zottman|overhead/i.test(n) ? null : 'curl'],
];
export function patternFor(name = '') {
  if (NEVER.test(name)) return null;
  for (const [re, to] of RULES) if (re.test(name)) return typeof to === 'function' ? to(name) : to;
  return null;
}
