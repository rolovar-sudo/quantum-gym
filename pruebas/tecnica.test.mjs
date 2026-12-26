// node --test pruebas/   ·  Personas sintéticas con fallos conocidos: cada fallo debe detectarse y la serie limpia no.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { Tracker, report, P } from '../sitio/technique/engine.js';
import { PATTERNS, patternFor } from '../sitio/technique/exercises.js';
const R = Math.PI / 180, A = 9 / 16;
let seed = 7; const rnd = () => ((seed = seed * 16807 % 2147483647) / 2147483647 - 0.5);
const dir = d => ({ x: Math.sin(d * R), y: -Math.cos(d * R) }); // 0 = arriba, + = adelante
const add = (p, d, l) => { const u = dir(d); return { x: p.x + u.x * l, y: p.y + u.y * l }; };
const pose = (o, vis = {}) => { const a = Array.from({ length: 33 }, () => ({ x: 0.28, y: 0.2, visibility: 0.95 }));
  for (const [k, v] of Object.entries(o)) a[P[k]] = { ...v, visibility: vis[k.replace(/[LR]$/, '')] ?? 0.95 };
  return a.map(p => ({ x: (p.x + rnd() * 0.003) / A, y: p.y + rnd() * 0.003, visibility: p.visibility })); };
// Vista lateral: pie, tibia, muslo, tronco, brazo con ángulos desde la vertical.
const sideMan = ({ shin = 0, thigh = 0, trunk = 0, arm = 180, fore = 180, heel = 0 }) => {
  const an = { x: 0.28, y: 0.85 - heel * 0.18 }, kn = add(an, shin, 0.18), hip = add(kn, -thigh, 0.18), sh = add(hip, trunk, 0.22), el = add(sh, arm, 0.13), wr = add(el, fore, 0.11);
  const o = {}; for (const [k, v] of Object.entries({ sh, el, wr, hip, kn, an, he: { x: an.x - 0.02, y: 0.87 - heel * 0.18 }, to: { x: an.x + 0.06, y: 0.87 } })) { o[k + 'L'] = v; o[k + 'R'] = { x: v.x + 0.012, y: v.y }; }
  return pose(o); };
const frontMan = ({ drop = 0, cave = 0, abdL = 8, abdR = 8 }) => { const o = {}, hy = 0.5 + drop * 0.17;
  for (const [s, g, ab] of [['L', 1, abdL], ['R', -1, abdR]]) { const sh = { x: 0.28 + g * 0.075, y: hy - 0.22 }, an = { x: 0.28 + g * 0.08, y: 0.86 };
    const el = { x: sh.x + g * Math.sin(ab * R) * 0.13, y: sh.y + Math.cos(ab * R) * 0.13 }, wr = { x: el.x + g * Math.sin(ab * R) * 0.11, y: el.y + Math.cos(ab * R) * 0.11 };
    Object.assign(o, { ['sh' + s]: sh, ['el' + s]: el, ['wr' + s]: wr, ['hip' + s]: { x: 0.28 + g * 0.045, y: hy }, ['kn' + s]: { x: 0.28 + g * (0.085 + drop * (0.03 - cave)), y: 0.68 }, ['an' + s]: an, ['he' + s]: { x: an.x, y: 0.88 }, ['to' + s]: { x: an.x + g * 0.01, y: 0.9 } }); }
  return pose(o); };
const lerp = (a, b, k) => Object.fromEntries(Object.keys(b).map(x => [x, (a[x] ?? 0) + (b[x] - (a[x] ?? 0)) * k]));
function run(id, make, reps = 6, { down = 1.6, up = 1.2, top = 0.5, fps = 25 } = {}) {
  const tr = new Tracker(PATTERNS[id]), T = down + 0.2 + up + top; let live = 0;
  for (let t = 0; t < 1 + reps * T + 0.6; t += 1 / fps) { const u = (t - 1) % T, on = t > 1 && t < 1 + reps * T;
    const k = !on ? 0 : u < down ? u / down : u < down + 0.2 ? 1 : u < down + 0.2 + up ? 1 - (u - down - 0.2) / up : 0;
    if (tr.push(make(0.5 - 0.5 * Math.cos(Math.PI * k), on && u > down + 0.2, t), t * 1000 + 1, A)) live++; }
  tr.finish(); return { ...report(PATTERNS[id], tr), live }; }
const ids = r => r.findings.filter(f => f.level === 'fix').map(f => f.id);
const st = { shin: 2, thigh: 2, trunk: 4, arm: 150, fore: 20 }, sq = o => k => sideMan(lerp(st, { shin: 32, thigh: 86, trunk: 38, arm: 150, fore: 20, heel: 0, ...o }, k));

test('sentadilla limpia: cuenta 6 y no corrige', () => { const r = run('squat', sq({})); assert.equal(r.reps, 6); assert.equal(r.live, 6); assert.equal(r.view, 'side'); assert.deepEqual(ids(r), []); });
test('sentadilla corta → depth', () => { const r = run('squat', sq({ shin: 22, thigh: 52, trunk: 25 })); assert.equal(r.reps, 6); assert.deepEqual(ids(r), ['depth']); });
test('torso caído → chest', () => assert.ok(ids(run('squat', sq({ trunk: 72 }))).includes('chest')));
test('talones → heels', () => assert.ok(ids(run('squat', sq({ heel: 0.3 }))).includes('heels')));
test('cadera sube primero → hipsfirst', () => { const r = run('squat', (k, up) => { const a = lerp(st, { shin: 32, thigh: 86, trunk: 38, arm: 150, fore: 20 }, k); if (up) a.trunk += 34 * Math.sin(Math.PI * k); return sideMan(a); }); assert.ok(ids(r).includes('hipsfirst'), JSON.stringify(r.findings)); });
test('bajada en caída → control', () => assert.ok(ids(run('squat', sq({}), 6, { down: 0.5 })).includes('control')));
test('valgo de frente → knees; limpia no', () => { const f = c => k => frontMan({ drop: k, cave: c * k });
  // De frente la flexión no se ve en el ángulo 2D: se usa la señal de respaldo.
  const bad = run('squat', f(0.075)), ok = run('squat', f(0)); assert.equal(ok.reps, 6); assert.deepEqual(ids(ok), []); assert.ok(ids(bad).includes('knees'), JSON.stringify(bad)); });
test('bisagra limpia y con demasiada rodilla', () => { const a = { shin: 0, thigh: 5, trunk: 4, arm: 178, fore: 178 };
  const ok = run('hinge', k => sideMan(lerp(a, { shin: 0, thigh: 34, trunk: 68, arm: 190, fore: 190 }, k))); assert.equal(ok.reps, 6); assert.deepEqual(ids(ok), []);
  assert.ok(ids(run('hinge', k => sideMan(lerp(a, { shin: 25, thigh: 70, trunk: 60, arm: 182, fore: 182 }, k)))).includes('softknee')); });
test('curl limpio y con impulso', () => { const a = { trunk: 2, arm: 178, fore: 172 };
  const ok = run('curl', k => sideMan(lerp(a, { trunk: 2, arm: 172, fore: 35 }, k))); assert.equal(ok.reps, 6); assert.deepEqual(ids(ok), []);
  const bad = ids(run('curl', k => sideMan(lerp(a, { trunk: -20, arm: 108, fore: 10 }, k)))); assert.ok(bad.includes('swing') && bad.includes('elbowstill'), bad.join()); });
test('elevación lateral: bien, baja y desigual', () => { const f = (l, r) => k => frontMan({ abdL: 10 + l * k, abdR: 10 + r * k });
  assert.deepEqual(ids(run('lateral', f(78, 78))), []); assert.ok(ids(run('lateral', f(42, 42))).includes('height')); assert.ok(ids(run('lateral', f(85, 55))).includes('even')); });
test('plancha: línea y cadera caída', () => { const pl = drop => () => { const o = {}; for (const [k, v] of Object.entries({ sh: { x: 0.1, y: 0.6 }, el: { x: 0.1, y: 0.7 }, wr: { x: 0.16, y: 0.7 }, hip: { x: 0.29, y: 0.62 + drop }, kn: { x: 0.4, y: 0.64 + drop / 2 }, an: { x: 0.5, y: 0.66 }, he: { x: 0.5, y: 0.66 }, to: { x: 0.5, y: 0.7 } })) { o[k + 'L'] = v; o[k + 'R'] = v; } return pose(o); };
  assert.equal(run('plank', pl(0)).findings.length, 0); assert.equal(run('plank', pl(0.07)).findings[0].id, 'sag'); });
test('caminar o estar quieto no cuenta repeticiones', () => { assert.equal(run('squat', () => sideMan(st)).reps, 0);
  assert.equal(run('squat', (k, u, t) => { const p = sideMan(lerp(st, { shin: 20, thigh: 30, trunk: 5, arm: 150, fore: 20 }, Math.abs(Math.sin(t * 3)))); return p.map(q => ({ ...q, x: q.x + t * 0.7 })); }).reps, 0); });
test('cuerpo tapado: no juzga', () => { const tr = new Tracker(PATTERNS.squat); for (let t = 1; t < 5000; t += 40) tr.push(sideMan(st).map(p => ({ ...p, visibility: 0.2 })), t, A); tr.finish(); assert.equal(report(PATTERNS.squat, tr).reps, 0); });
test('el catálogo se asigna a patrones válidos', () => { const c = JSON.parse(fs.readFileSync(new URL('../sitio/catalogo.json', import.meta.url))); const n = c.filter(e => patternFor(e[1])).length; assert.ok(n > 170, String(n));
  for (const [name, p] of [['Barbell squat', 'squat'], ['Romanian deadlift', 'hinge'], ['Barbell Bench Press - Medium Grip', 'bench'], ['Leg curl', 'legcurl'], ['Overhead press', 'press'], ['Triceps pushdown', 'pushdown'], ['Incline dumbbell press', 'bench'], ['Kettlebell Turkish Get-Up (Squat style)', null], ['Hanging Leg Raise', null]]) assert.equal(patternFor(name), p, name); });
