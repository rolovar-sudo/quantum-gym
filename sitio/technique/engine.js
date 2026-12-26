// Motor de técnica: convierte puntos del cuerpo en repeticiones, medidas y correcciones.
// Sin DOM ni red, para poder probarlo en Node. Los ángulos son 2D (plano de la imagen), en grados.
const P = { nose: 0, earL: 7, earR: 8, shL: 11, shR: 12, elL: 13, elR: 14, wrL: 15, wrR: 16, hipL: 23, hipR: 24, knL: 25, knR: 26, anL: 27, anR: 28, heL: 29, heR: 30, toL: 31, toR: 32 };
const DEG = 180 / Math.PI;
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const ang = (a, b, c) => {
  const u = [a.x - b.x, a.y - b.y], v = [c.x - b.x, c.y - b.y];
  const d = Math.hypot(...u) * Math.hypot(...v);
  return d ? Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / d))) * DEG : 180;
};
// Inclinación respecto a la vertical: 0 = vertical, 90 = horizontal.
const lean = (low, high) => Math.abs(Math.atan2(high.x - low.x, low.y - high.y)) * DEG;

// Filtro One Euro: quita temblor en reposo y sigue los movimientos rápidos.
class OneEuro {
  constructor(min = 1.6, beta = 9) { this.min = min; this.beta = beta; this.x = null; this.dx = 0; }
  next(v, dt) {
    if (this.x === null) { this.x = v; return v; }
    const a = f => 1 / (1 + 1 / (2 * Math.PI * f * dt));
    this.dx += a(1) * ((v - this.x) / dt - this.dx);
    this.x += a(this.min + this.beta * Math.abs(this.dx)) * (v - this.x);
    return this.x;
  }
}

const JOINTS = { shoulder: ['shL', 'shR'], elbow: ['elL', 'elR'], wrist: ['wrL', 'wrR'], hip: ['hipL', 'hipR'], knee: ['knL', 'knR'], ankle: ['anL', 'anR'], foot: ['toL', 'toR'] };

export function measure(pts, side) {
  const k = side === 'R' ? 'R' : 'L', g = n => pts[P[n + k]];
  const sh = g('sh'), el = g('el'), wr = g('wr'), hip = g('hip'), kn = g('kn'), an = g('an'), he = g('he'), to = g('to');
  const shM = mid(pts[P.shL], pts[P.shR]), hipM = mid(pts[P.hipL], pts[P.hipR]);
  const torso = Math.max(1e-4, dist(shM, hipM)), thigh = Math.max(1e-4, dist(hip, kn)), shank = Math.max(1e-4, dist(kn, an));
  const abd = s => ang(pts[P['hip' + s]], pts[P['sh' + s]], pts[P['el' + s]]);
  const elb = s => ang(pts[P['sh' + s]], pts[P['el' + s]], pts[P['wr' + s]]);
  const kne = s => ang(pts[P['hip' + s]], pts[P['kn' + s]], pts[P['an' + s]]);
  // Caderas por debajo (+) o por encima (−) de la línea hombro–tobillo.
  const t = (hip.x - sh.x) / ((an.x - sh.x) || 1e-4), lineY = sh.y + t * (an.y - sh.y);
  return {
    knee: ang(hip, kn, an), hip: ang(sh, hip, kn), elbow: ang(sh, el, wr), shoulder: ang(hip, sh, el),
    kneeMin: Math.min(kne('L'), kne('R')), abd: (abd('L') + abd('R')) / 2, elbowBoth: (elb('L') + elb('R')) / 2,
    trunk: lean(hip, sh), tilt: Math.atan2(sh.x - hip.x, hip.y - sh.y) * DEG, shin: lean(an, kn),
    thigh: Math.asin(Math.max(-1, Math.min(1, (kn.y - hip.y) / thigh))) * DEG,
    line: ang(sh, hip, an), sag: (hip.y - lineY) / torso,
    heel: (to.y - he.y) / shank,
    barDrift: Math.abs(wr.x - an.x) / torso,
    kneeRatio: Math.abs(pts[P.knL].x - pts[P.knR].x) / Math.max(1e-4, Math.abs(pts[P.anL].x - pts[P.anR].x)),
    shift: (hipM.x - (pts[P.anL].x + pts[P.anR].x) / 2) / torso,
    wristGap: Math.abs(pts[P.wrL].y - pts[P.wrR].y) / torso,
    width: dist(pts[P.shL], pts[P.shR]) / torso, cx: hipM.x, torso, legs: (pts[P.anL].y + pts[P.anR].y) / 2 - hipM.y,
  };
}

export class Tracker {
  constructor(ex) { this.ex = ex; this.reset(); }
  reset() {
    this.f = []; this.filters = null; this.lastT = null; this.sideBias = 0; this.side = null; this.front = false; this.leg = null;
    this.state = 'rest'; this.hi = -Infinity; this.lo = Infinity; this.reps = []; this.hold = 0; this.holdGood = 0;
  }
  // pose: 33 puntos normalizados {x,y,visibility}; t en ms; aspect = ancho/alto.
  push(pose, t, aspect) {
    if (this.lastT !== null && t <= this.lastT) return null;
    const dt = this.lastT === null ? 1 / 30 : Math.min(0.5, (t - this.lastT) / 1000);
    this.lastT = t;
    if (!pose) return null;
    if (!this.filters) this.filters = pose.map(() => [new OneEuro(), new OneEuro()]);
    const pts = pose.map((p, i) => ({ x: this.filters[i][0].next(p.x * aspect, dt), y: this.filters[i][1].next(p.y, dt), v: p.visibility ?? 1 }));
    const vis = s => ['sh', 'hip', 'kn', 'an', 'el'].reduce((a, n) => a + pts[P[n + s]].v, 0) / 5;
    this.sideBias += 0.1 * (vis('L') - vis('R') - this.sideBias);
    if (!this.side || (this.state === 'rest' && Math.abs(this.sideBias) > 0.12)) this.side = this.sideBias >= 0 ? 'L' : 'R';
    const m = measure(pts, this.side);
    // De frente la rodilla no "se dobla" en la imagen: la señal pasa a ser cuánto baja la cadera.
    if (this.state === 'rest') this.front = m.width >= 0.5;
    this.leg = Math.max(m.legs, (this.leg ?? m.legs) * (1 - 0.01 * dt));
    m.squat = this.front ? 70 + 110 * m.legs / Math.max(1e-4, this.leg) : m.knee;
    const seen = {};
    for (const [j, [l, r]] of Object.entries(JOINTS)) seen[j] = this.side === 'L' ? pts[P[l]].v : pts[P[r]].v;
    const fr = { t, m, seen, pts, dt, side: this.side };
    fr.ok = this.ex.need.every(j => seen[j] > 0.5);
    this.f.push(fr);
    if (this.ex.hold) { this.#hold(fr); return null; }
    return fr.ok ? this.#step(fr) : null;
  }
  #hold(fr) {
    if (!fr.ok || fr.m.trunk < 45) return;
    this.hold += fr.dt * 1000; if (fr.m.line >= 163) this.holdGood += fr.dt * 1000;
  }
  sig(fr) { return (this.ex.rest === 'low' ? -1 : 1) * fr.m[this.ex.signal]; }
  #step(fr) {
    const s = this.sig(fr), R = this.ex.rom, i = this.f.length - 1;
    if (this.state === 'rest') {
      this.hi = Math.max(s, this.hi - 6 * fr.dt);
      if (s < this.hi - R) { this.state = 'down'; this.lo = s; this.loI = i; }
      return null;
    }
    if (this.state === 'down') {
      if (s < this.lo) { this.lo = s; this.loI = i; }
      else if (s > this.lo + Math.max(0.35 * R, 0.5 * (this.hi - this.lo))) { this.state = 'up'; this.pk = s; this.pkI = i; }
      return null;
    }
    if (s < this.lo) { this.state = 'down'; this.lo = s; this.loI = i; return null; }
    if (s > this.pk + 1.5) { this.pk = s; this.pkI = i; }
    const enough = this.pk >= this.lo + 0.6 * (this.hi - this.lo);
    const turned = s < this.pk - 0.3 * R, settled = this.pk >= this.hi - 0.25 * (this.hi - this.lo) && fr.t - this.f[this.pkI].t > 220;
    if (enough && (turned || settled)) return this.#close();
    if (turned && !enough) { this.state = 'down'; }
    return null;
  }
  // Al terminar la serie, cierra la última repetición si quedó a medio confirmar.
  finish() {
    if (this.state === 'up' && this.pk >= this.lo + 0.6 * (this.hi - this.lo)) this.#close();
    const med = median(this.reps.map(r => r.rom)), n = this.reps.length;
    // Sentarse, coger la barra o dejarla: primera o última "rep" muy corta. No cuenta.
    if (n >= 3) this.reps = this.reps.filter((r, i) => !((i === 0 || i === n - 1) && r.rom < 0.5 * med));
    const view = viewOf(median(this.reps.map(r => r.width)));
    this.reps.forEach((r, i) => { r.n = i + 1; r.view = view; r.checks = judge(this.ex, r); r.score = scoreOf(r.checks); });
    return this.reps;
  }
  #close() {
    const F = this.f, hi = this.hi, lo = this.lo, span = hi - lo;
    let a = this.loI; while (a > 0 && F[a].ok && this.sig(F[a]) < hi - 0.05 * span) a--;
    let c = this.loI; while (c < this.pkI && this.sig(F[c]) < lo + 0.05 * span) c++;
    let d = this.loI; while (d > a && this.sig(F[d]) < lo + 0.05 * span) d--;
    let e = c; while (e < this.pkI && this.sig(F[e]) < hi - 0.05 * span) e++;
    const fr = F.slice(a, this.pkI + 1).filter(x => x.ok);
    const rep = { a, b: this.loI, e: this.pkI, t0: F[a].t, tb: F[this.loI].t, t1: F[this.pkI].t, rom: span, frames: fr, start: F[a].m, turn: F[this.loI].m, end: F[this.pkI].m, side: F[this.loI].side };
    // Se mide el 5–95 % del recorrido (sin pausas) y se corrige por los extremos, donde el movimiento es más lento.
    rep.out = Math.max(0, F[d].t - F[a].t) / 750;  // de reposo al punto de giro, en segundos
    rep.back = Math.max(0, F[e].t - F[c].t) / 750; // del giro a reposo
    // En press, peso muerto y similares el esfuerzo va primero.
    rep.lift = this.ex.rest === 'low' || this.ex.pull ? rep.out : rep.back;
    rep.lower = this.ex.rest === 'low' || this.ex.pull ? rep.back : rep.out;
    this.state = 'rest'; this.hi = this.pk;
    const xs = fr.map(x => x.m.cx), walked = xs.length && Math.max(...xs) - Math.min(...xs) > median(fr.map(x => x.m.torso));
    if (rep.t1 - rep.t0 < 450 || rep.t1 - rep.t0 > 20000 || walked || fr.length < 4) return null;
    rep.width = median(fr.map(x => x.m.width));
    rep.view = viewOf(median([...this.reps.map(r => r.width), rep.width])); // la vista es de la serie, no de cada repetición
    rep.deep = F.slice(this.loI, this.pkI + 1).filter(x => x.ok && this.sig(x) < lo + 0.3 * span); // fondo e inicio del regreso
    rep.checks = judge(this.ex, rep);
    rep.score = scoreOf(rep.checks);
    this.reps.push(rep); rep.n = this.reps.length;
    return rep;
  }
}

export const viewOf = w => (w >= 0.56 ? 'front' : w <= 0.4 ? 'side' : 'angled');
export const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
export const over = (rep, k) => { const v = rep.frames.map(f => f.m[k]); return { min: Math.min(...v), max: Math.max(...v), range: Math.max(...v) - Math.min(...v), avg: v.reduce((a, b) => a + b, 0) / v.length }; };

// ok y bad dejan una franja intermedia ("watch"): la cámara puede errar 10–15°, no se acusa por poco.
export function judge(ex, rep) {
  return ex.rules.map(r => {
    const viewOk = !r.view || r.view === rep.view || (rep.view === 'angled' && !r.strict);
    const seen = Math.min(1, ...(r.need || ex.need).map(j => median(rep.frames.map(f => f.seen[j]))));
    if (!viewOk || seen < 0.6) return { id: r.id, verdict: 'unseen', why: viewOk ? 'hidden' : 'view' };
    const v = r.calc(rep);
    if (!Number.isFinite(v)) return { id: r.id, verdict: 'unseen', why: 'hidden' };
    const up = r.ok > r.bad; // más es mejor
    const verdict = (up ? v >= r.ok : v <= r.ok) ? 'good' : (up ? v <= r.bad : v >= r.bad) ? 'fix' : 'watch';
    // En diagonal el ángulo 2D se deforma: solo avisa, no corrige.
    return { id: r.id, verdict: verdict === 'fix' && r.view && rep.view === 'angled' ? 'watch' : verdict, v };
  });
}
export function scoreOf(checks) {
  const c = checks.filter(x => x.verdict !== 'unseen'); if (!c.some(x => x.id !== 'control')) return null; // solo tempo no es una nota de técnica
  const pts = { good: 1, watch: 0.75, fix: 0.25 };
  return Math.round(100 * c.reduce((a, x) => a + pts[x.verdict], 0) / c.length);
}

export function report(ex, tracker) {
  if (ex.hold) return holdReport(ex, tracker);
  const reps = tracker.reps, n = reps.length;
  if (!n) return { ex: ex.id, reps: 0, findings: [], strengths: [], unseen: [], score: null };
  const rows = ex.rules.map(r => {
    const cs = reps.map(p => p.checks.find(c => c.id === r.id));
    const cnt = k => cs.filter(c => c.verdict === k).length;
    const judged = n - cnt('unseen'), fix = cnt('fix'), watch = cnt('watch');
    // Un fallo cuenta como hábito si se repite (criterio del Back Squat Assessment: 2 de 10).
    const level = judged < n / 2 ? 'unseen' : fix >= 2 || (judged <= 2 && fix) ? 'fix' : fix || watch > judged / 2 ? 'watch' : 'good';
    const vals = cs.filter(c => c.v !== undefined).map(c => c.v);
    const worst = reps.filter((_, i) => cs[i].v !== undefined).sort((a, b) => { const x = a.checks.find(c => c.id === r.id).v, y = b.checks.find(c => c.id === r.id).v; return r.ok > r.bad ? x - y : y - x; })[0];
    return { id: r.id, level, bad: fix + watch, fix, judged, median: median(vals), rep: worst?.n, why: cs[0].why, w: r.w || 1 };
  });
  const rank = r => (r.level === 'fix' ? 10 : 0) + r.w * (r.fix + 0.4 * (r.bad - r.fix)) / Math.max(1, r.judged);
  const findings = rows.filter(r => r.level === 'fix' || r.level === 'watch').sort((a, b) => rank(b) - rank(a));
  const lifts = reps.map(r => r.lift).filter(x => x > 0.1), best = Math.min(...lifts.slice(0, 3)), last = lifts.slice(-1)[0];
  const scores = reps.map(r => r.score).filter(x => x !== null);
  return {
    ex: ex.id, reps: n, score: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    view: modeOf(reps.map(r => r.view)), findings, strengths: rows.filter(r => r.level === 'good'), unseen: rows.filter(r => r.level === 'unseen'),
    tempo: { lower: median(reps.map(r => r.lower)), lift: median(reps.map(r => r.lift)) },
    // Cuánto más lenta fue la última subida que la mejor de las primeras: señal de cercanía al fallo.
    slowdown: n >= 4 && best ? Math.max(0, Math.round(100 * (1 - best / last))) : null,
    rom: reps.map(r => Math.round(r.rom)), perRep: reps.map(r => ({ n: r.n, score: r.score, rom: Math.round(r.rom), lower: +r.lower.toFixed(1), lift: +r.lift.toFixed(1), t0: r.t0, tb: r.tb, t1: r.t1 })),
  };
}
function holdReport(ex, tr) {
  const fr = tr.f.filter(f => f.ok && f.m.trunk >= 45), s = tr.hold / 1000;
  if (s < 3) return { ex: ex.id, reps: 0, hold: 0, findings: [], strengths: [], unseen: [], score: null };
  const pct = tr.holdGood / tr.hold, sag = median(fr.map(f => f.m.sag)), off = fr.filter(f => f.m.line < 163);
  const worst = off.sort((a, b) => a.m.line - b.m.line)[0], id = sag > 0 ? 'sag' : 'pike';
  const level = pct >= 0.8 ? 'good' : pct >= 0.5 ? 'watch' : 'fix';
  const row = { id: level === 'good' ? 'line' : id, level, median: median(fr.map(f => f.m.line)), fix: 0, bad: 0, judged: 1, t: worst?.t };
  return { ex: ex.id, reps: 0, hold: Math.round(s), goodPct: Math.round(pct * 100), score: Math.round(pct * 100), findings: level === 'good' ? [] : [row], strengths: level === 'good' ? [row] : [], unseen: [], perRep: [] };
}
const modeOf = a => [...a].sort((x, y) => a.filter(v => v === y).length - a.filter(v => v === x).length)[0];
export { P };
