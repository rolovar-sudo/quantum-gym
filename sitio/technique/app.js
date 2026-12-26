import { Tracker, report, viewOf, P } from './engine.js';
import { PATTERNS, patternFor } from './exercises.js';
import { loadPose, detect } from './pose.js';

const $ = (s, r = document) => r.querySelector(s), app = $('#app');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const q = new URLSearchParams(location.search), embed = q.get('embed') === '1' && parent !== window;
const PHOTO = { squat: 'sentadilla', hinge: 'pmr', pushup: 'flexiones', bench: 'banca', press: 'militar', lateral: 'laterales', curl: 'curlbic', row: 'remomanc', pulldown: 'jalon', pushdown: 'triceps', legpress: 'prensa', legext: 'extcuad', legcurl: 'curlfem', plank: 'plancha' };
const BONES = [['shL', 'shR'], ['shL', 'elL'], ['elL', 'wrL'], ['shR', 'elR'], ['elR', 'wrR'], ['shL', 'hipL'], ['shR', 'hipR'], ['hipL', 'hipR'], ['hipL', 'knL'], ['knL', 'anL'], ['hipR', 'knR'], ['knR', 'anR'], ['anL', 'heL'], ['heL', 'toL'], ['anL', 'toL'], ['anR', 'heR'], ['heR', 'toR'], ['anR', 'toR']];
const JOINT = { shoulder: 'sh', elbow: 'el', wrist: 'wr', hip: 'hip', knee: 'kn', ankle: 'an', foot: 'to' };
const S = { ex: patternFor(q.get('name') || '') || (PATTERNS[q.get('p')] ? q.get('p') : 'squat'), name: q.get('name') || '', exId: q.get('ex') || '', facing: 'user', voice: true, ai: false, last: null, err: '' };
const ex = () => PATTERNS[S.ex];
const toParent = m => embed && parent.postMessage(m, location.origin);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let stop = () => {}; // limpia la pantalla actual (cámara, bucles, URLs)

/* ---------- dibujo ---------- */
function fit(cv, w, h) { if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } }
function skeleton(cv, pts, w, h, hot = []) {
  const c = cv.getContext('2d'); fit(cv, w, h); c.clearRect(0, 0, w, h); if (!pts) return;
  const X = p => p.x * h, Y = p => p.y * h, u = Math.min(w, h) / 160, bad = new Set(hot.map(j => JOINT[j])), is = n => bad.has(n.replace(/[LR]$/, ''));
  c.lineCap = 'round';
  for (const pass of [0, 1]) for (const [a, b] of BONES) { const A = pts[P[a]], B = pts[P[b]]; if (Math.min(A.v, B.v) < 0.4) continue;
    c.strokeStyle = pass ? (is(a) && is(b) ? '#F5A623' : '#F2EFE7') : 'rgba(5,8,15,.65)'; c.lineWidth = pass ? u * 1.3 : u * 2.4; c.beginPath(); c.moveTo(X(A), Y(A)); c.lineTo(X(B), Y(B)); c.stroke(); }
  for (const n of Object.keys(P)) { if (/nose|ear/.test(n)) continue; const p = pts[P[n]]; if (p.v < 0.4) continue; c.fillStyle = is(n) ? '#F5A623' : '#4C8DF6'; c.beginPath(); c.arc(X(p), Y(p), u * (is(n) ? 2.2 : 1.4), 0, 7); c.fill(); }
}

/* ---------- preparación ---------- */
const planSvg = side => `<svg viewBox="0 0 128 128" role="img" aria-label="${side ? 'Phone at your side, about 2.5 metres away' : 'Phone in front of you, about 2.5 metres away'}"><rect width="128" height="128" rx="10" fill="#131C2E"/><path d="M50 108 22 44h56z" fill="#4C8DF6" opacity=".25"/><g fill="#F2EFE7">${side ? '<ellipse cx="50" cy="32" rx="8" ry="17"/><path d="M62 26v12l9-6z" fill="#F5A623"/>' : '<ellipse cx="50" cy="30" rx="17" ry="8"/><path d="M44 42h12l-6 9z" fill="#F5A623"/>'}</g><rect x="41" y="106" width="18" height="7" rx="2" fill="#4C8DF6"/><path d="M88 34v74M84 34h8M84 108h8" stroke="#9AA7BD" stroke-width="2"/><text x="94" y="75" fill="#9AA7BD" font-size="11" font-family="Inter,sans-serif">2.5 m</text></svg>`;
function setup() {
  stop(); stop = () => {};
  const e = ex(), side = e.view === 'side', ph = PHOTO[S.ex];
  const unknown = S.name && !patternFor(S.name);
  app.innerHTML = `<div class="wrap"><div class="bar"><h1>Technique check</h1>${embed ? '<button class="x" id="cl">Close</button>' : ''}</div>
  ${S.err ? `<p class="err" role="alert" style="margin-bottom:16px">${esc(S.err)}</p>` : ''}
  ${unknown ? `<p class="err" style="margin-bottom:16px">${esc(S.name)} has no camera check yet. You can pick the closest movement below.</p>` : ''}
  <div class="setup"><div class="stack"><label for="pt" class="sm mut">Movement</label><select id="pt">${Object.values(PATTERNS).map(p => `<option value="${p.id}"${p.id === S.ex ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
  ${ph ? `<div class="photo"><img src="../img/${ph}-0.webp" alt="${esc(e.name)}, start position"><img src="../img/${ph}-1.webp" alt="${esc(e.name)}, end position"></div>` : ''}</div>
  <div class="stack" style="gap:18px"><div class="plan">${planSvg(side)}<ul class="sm"><li>${side ? 'Stand <b>sideways</b> to the phone' : 'Stand <b>facing</b> the phone'}</li><li>Lean it on something at hip height</li><li>Head to feet in the picture</li><li>One person in frame, good light</li></ul></div>
  ${S.ex === 'squat' ? '<p class="sm mut">From the side it checks depth, back and heels. Film a second set from the front to check your knees.</p>' : ''}
  <div class="stack"><button class="big" id="cam">Film a set</button><label class="big alt">Use a video I already have<input type="file" id="file" accept="video/*" class="sr"></label></div>
  <p class="sm mut">Your video is read on this device and is not uploaded. The first check downloads about 20 MB, so use Wi-Fi.</p></div></div></div>`;
  $('#pt').onchange = ev => { S.ex = ev.target.value; S.name = ''; S.exId = ''; S.err = ''; setup(); $('#pt').focus(); };
  $('#cam').onclick = () => live(); $('#file').onchange = ev => ev.target.files[0] && fromFile(ev.target.files[0]);
  if (embed) $('#cl').onclick = () => toParent({ type: 'technique:close' });
}
const fail = m => { S.err = m; setup(); };

/* ---------- voz ---------- */
const say = (t, now) => { if (!S.voice || !('speechSynthesis' in window)) return; if (now) speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = 'en-US'; u.rate = 1.1; speechSynthesis.speak(u); };

/* ---------- en vivo ---------- */
async function live() {
  S.err = ''; say(' '); // iPhone solo permite voz si empieza en un toque
  let alive = true, stream, rec, lock, recT0 = 0; const chunks = [];
  app.innerHTML = `<div class="stage" id="st"><video playsinline muted></video><canvas></canvas><div class="three" id="th"></div><div class="cue" id="cue">Starting the camera</div>
  <div class="hud t"><div class="count" id="n" hidden>0</div><span style="flex:1"></span><button class="x" id="vo" aria-pressed="${S.voice}">${S.voice ? 'Voice on' : 'Voice off'}</button><button class="x" id="fl">Flip camera</button></div>
  <div class="hud b"><button class="x" id="bk" style="min-height:56px">Cancel</button><button class="big" id="go" disabled>Start now</button></div></div>`;
  const v = $('video'), cv = $('canvas'), cue = $('#cue');
  const setCue = (t, k = '') => { if (cue.textContent !== t) cue.textContent = t; cue.className = 'cue ' + k; };
  const close = () => { alive = false; try { rec?.state === 'recording' && rec.stop(); } catch {} stream?.getTracks().forEach(t => t.stop()); lock?.release?.().catch(() => {}); };
  stop = close;
  $('#bk').onclick = () => setup();
  $('#vo').onclick = ev => { S.voice = !S.voice; if (!S.voice) speechSynthesis?.cancel(); ev.target.textContent = S.voice ? 'Voice on' : 'Voice off'; ev.target.setAttribute('aria-pressed', S.voice); };
  const open = async () => {
    stream?.getTracks().forEach(t => t.stop());
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: S.facing, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
    if (!alive) return s.getTracks().forEach(t => t.stop());
    stream = s; v.srcObject = s; $('#st').classList.toggle('mirror', S.facing === 'user'); await v.play();
  };
  $('#fl').onclick = () => { S.facing = S.facing === 'user' ? 'environment' : 'user'; open().catch(() => { S.facing = S.facing === 'user' ? 'environment' : 'user'; open().catch(() => fail('The camera stopped. Try again.')); }); };
  if (!navigator.mediaDevices?.getUserMedia) return fail('This browser cannot open the camera. Film the set with your camera app and pick the video here.');
  let lm;
  try {
    await open(); if (!alive) return; setCue('Loading the movement reader');
    lm = await loadPose('lite');
  } catch (e) {
    if (!alive) return;
    return fail(e.name === 'NotAllowedError' ? 'Camera access is off. Allow it in your browser settings, or pick a video you already have.' : e.name === 'NotFoundError' ? 'No camera found. Pick a video you already have.' : 'The movement reader did not load. Check your connection and try again.');
  }
  if (!alive) return;
  navigator.wakeLock?.request('screen').then(l => (alive ? (lock = l) : l.release())).catch(() => {});
  const e = ex(); let tr = new Tracker(e), phase = 'frame', since = 0, begin = performance.now(), lastRep = 0, lastCue = '', cueRep = -9, lostAt = 0;
  const go = $('#go'); go.disabled = false;
  const countdown = async () => {
    if (phase !== 'frame') return; phase = 'count'; go.disabled = true; $('#fl').hidden = true; setCue('Get into position');
    for (const k of [3, 2, 1]) { if (!alive) return; $('#th').textContent = k; say(String(k), true); await sleep(900); }
    if (!alive) return; $('#th').textContent = ''; tr = new Tracker(e); phase = 'track'; lastRep = performance.now();
    $('#n').hidden = false; go.disabled = false; go.textContent = 'Finish set'; setCue(e.hold ? 'Hold' : 'Go'); say(e.hold ? 'Hold' : 'Go', true);
    if (window.MediaRecorder) try {
      const mime = ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
      rec = new MediaRecorder(stream, { ...(mime && { mimeType: mime }), videoBitsPerSecond: 2.5e6 }); rec.ondataavailable = ev => ev.data.size && chunks.push(ev.data); recT0 = performance.now(); rec.onstart = () => { recT0 = performance.now(); }; rec.start(1000);
    } catch { rec = null; }
  };
  const finish = async () => {
    if (phase !== 'track') return; phase = 'done'; alive = false; say(e.hold ? 'Done' : 'Set done', true);
    if (rec?.state === 'recording') await new Promise(r => { rec.onstop = r; rec.stop(); });
    close(); tr.finish();
    results(tr, chunks.length ? new Blob(chunks, { type: chunks[0].type || 'video/mp4' }) : null, -recT0);
  };
  go.onclick = () => (phase === 'frame' ? countdown() : finish());
  const next = f => (v.requestVideoFrameCallback ? v.requestVideoFrameCallback(f) : requestAnimationFrame(f));
  const loop = () => {
    if (!alive) return; next(loop); if (!v.videoWidth || v.readyState < 2) return;
    const w = v.videoWidth, h = v.videoHeight, now = performance.now();
    let pose; try { pose = detect(lm, v); } catch { return; }
    const rep = tr.push(pose, now, w / h), fr = tr.f[tr.f.length - 1];
    skeleton(cv, pose && fr ? fr.pts : null, w, h, rep ? [] : undefined);
    if (phase === 'frame') {
      if (tr.f.length > 900) tr = new Tracker(e);
      const issue = framing(e, pose, fr, now - begin); setCue(issue || 'Perfect. Hold still', issue ? '' : 'good');
      if (issue) since = now; else if (now - since > 1300) countdown();
      return;
    }
    if (phase !== 'track') return;
    if (e.hold) {
      $('#n').textContent = Math.round(tr.hold / 1000); const bad = fr?.ok && fr.m.trunk >= 45 && fr.m.line < 158;
      if (bad) { const t = e.holdText[fr.m.sag > 0 ? 'sag' : 'pike'].say; setCue(t, 'fix'); if (now - cueRep > 5000) { say(t, true); cueRep = now; } } else setCue('Good line', 'good');
      if (fr?.ok && fr.m.trunk >= 45) lostAt = now; else if (tr.hold > 4000 && now - lostAt > 3000) finish();
      return;
    }
    if (rep) {
      const n = tr.reps.length; $('#n').textContent = n; lastRep = now;
      const bad = rep.checks.filter(c => c.verdict === 'fix').map(c => e.rules.find(r => r.id === c.id)).sort((a, b) => (b.w || 1) - (a.w || 1))[0];
      if (bad) { setCue(bad.say, 'fix'); if (bad.id !== lastCue || n - cueRep >= 3) { say(bad.say, true); lastCue = bad.id; cueRep = n; } else say(String(n), true); }
      else { setCue('Good rep', 'good'); say(String(n), true); }
    }
    if (tr.reps.length && tr.state === 'rest' && now - lastRep > 12000) finish();
  };
  next(loop);
}
function framing(e, pose, fr, waited) {
  if (!pose || !fr) return 'Step into the picture';
  const need = [...new Set([...e.need, 'shoulder', 'hip'])], s = fr.side, joint = j => pose[P[JOINT[j] + s]];
  const out = need.filter(j => { const p = joint(j); return p.visibility < 0.6 || p.x < 0.01 || p.x > 0.99 || p.y < 0.01 || p.y > 0.99; });
  if (out.length) return out.some(j => /knee|ankle/.test(j)) ? 'Move back until I see your feet' : `Move back until I see your ${out[0]}`;
  if (Math.abs(joint('shoulder').y - joint('hip').y) + Math.abs(joint('shoulder').x - joint('hip').x) < 0.1) return 'Come a little closer';
  const v = viewOf(fr.m.width);
  if (waited < 15000 && S.ex !== 'squat') { if (e.view === 'side' && v === 'front') return 'Turn sideways to the phone'; if (e.view === 'front' && v === 'side') return 'Turn to face the phone'; }
  return '';
}

/* ---------- vídeo existente ---------- */
const once = (el, ok, ms = 8000) => new Promise((res, rej) => { const t = setTimeout(() => done(rej)(new Error('timeout')), ms), done = f => x => { clearTimeout(t); el.removeEventListener(ok, y); el.removeEventListener('error', n); f(x); }, y = done(res), n = done(() => rej(new Error('media'))); el.addEventListener(ok, y); el.addEventListener('error', n); });
async function seek(v, t) { if (Math.abs(v.currentTime - t) < 0.001 && v.readyState >= 2) return; const p = once(v, 'seeked'); v.currentTime = t; await p; }
async function fromFile(file) {
  S.err = ''; let alive = true; const url = URL.createObjectURL(file); stop = () => { alive = false; URL.revokeObjectURL(url); };
  app.innerHTML = `<div class="stage"><video playsinline muted preload="auto"></video><canvas></canvas><div class="cue" id="cue">Loading the movement reader</div><div class="hud b" style="flex-direction:column;align-items:stretch"><div class="prog"><i id="pg"></i></div><button class="x" id="bk" style="min-height:52px">Cancel</button></div></div>`;
  $('#bk').onclick = () => setup(); const v = $('video'), cv = $('canvas');
  try {
    const meta = once(v, 'loadeddata', 20000); v.src = url; v.load(); await meta;
  } catch { return alive && fail('This browser cannot play that video. On Windows, iPhone videos may need to be exported as MP4 (H.264).'); }
  let lm; try { lm = await loadPose('full'); } catch { return alive && fail('The movement reader did not load. Check your connection and try again.'); }
  if (!alive) return;
  const dur = Math.min(v.duration, 90), tr = new Tracker(ex()), step = 1 / 15, w = v.videoWidth, h = v.videoHeight;
  try {
    for (let t = 0; t < dur; t += step) {
      if (!alive) return; await seek(v, t);
      const pose = detect(lm, v, step * 1000); tr.push(pose, t * 1000 + 1, w / h);
      skeleton(cv, pose ? tr.f[tr.f.length - 1].pts : null, w, h); $('#pg').style.width = 100 * t / dur + '%';
      $('#cue').textContent = ex().hold ? `${Math.round(tr.hold / 1000)} s` : tr.reps.length ? `${tr.reps.length} ${tr.reps.length === 1 ? 'rep' : 'reps'}` : 'Reading your movement';
      if (document.hidden) await sleep(0); else await new Promise(r => requestAnimationFrame(r));
    }
  } catch { if (!alive) return; if (!tr.f.length) return fail('That video could not be read. Try a shorter clip.'); }
  if (!alive) return; tr.finish(); alive = false; URL.revokeObjectURL(url); results(tr, file, 0);
}

/* ---------- informe ---------- */
const fmt = (v, u) => (u === '°' ? Math.round(v) + '°' : u === ' s' ? v.toFixed(1) + ' s' : v.toFixed(2));
const ruleOf = id => ex().hold ? { ...ex().holdText[id], id, need: ['shoulder', 'hip', 'ankle'] } : ex().rules.find(r => r.id === id);
function momentOf(id, rep) { // instante del vídeo donde mejor se ve cada fallo
  if (id === 'hipsfirst') return ex().rest === 'low' ? rep.t0 + 0.3 * (rep.tb - rep.t0) : rep.tb + 0.35 * (rep.t1 - rep.tb);
  if (['stretch', 'bottom'].includes(id) || (id === 'lockout' && ex().rest === 'high')) return rep.t1;
  return rep.tb;
}
const MONTH = { month: 'short', day: 'numeric' };
const HKEY = 'technique:last:v1';
const lastOf = key => { try { return JSON.parse(localStorage.getItem(HKEY) || '{}')[key]; } catch { return null; } };
function results(tr, blob, shift) {
  stop(); const e = ex(), r = report(e, tr), done = e.hold ? r.hold > 0 : r.reps > 0, key = S.exId || S.ex, title = S.name || e.name;
  if (!done) return fail(e.hold ? 'I could not see a plank in that video. Film from the side with your whole body in the picture.' : 'I did not see a full rep. Check the movement, film from the ' + e.view + ' and keep your whole body in the picture.');
  const prev = S.last || lastOf(key), out = { v: 1, at: new Date().toISOString(), exId: S.exId, name: title, pattern: S.ex, view: r.view || 'side', reps: r.reps, hold: r.hold || 0, score: r.score, findings: r.findings.map(f => ({ id: f.id, level: f.level, value: +f.median.toFixed(2) })), good: r.strengths.map(f => f.id), tempo: r.tempo && { lower: +r.tempo.lower.toFixed(1), lift: +r.tempo.lift.toFixed(1) }, slowdown: r.slowdown ?? null };
  try { const a = JSON.parse(localStorage.getItem(HKEY) || '{}'); a[key] = out; localStorage.setItem(HKEY, JSON.stringify(a)); } catch {}
  toParent({ type: 'technique:result', result: out });
  const f3 = r.findings.slice(0, 3), url = blob && URL.createObjectURL(blob);
  const head = f3.length ? (f3[0].level === 'fix' ? 'Work on this first: ' + ruleOf(f3[0].id).say.toLowerCase() : 'Solid set. One thing to watch') : r.score === null ? 'Not enough in view to judge' : 'Clean set. Keep this technique';
  const unseen = r.unseen.map(x => ({ n: ruleOf(x.id).name, view: x.why === 'view' })), other = unseen.filter(x => x.view), hid = unseen.filter(x => !x.view);
  const maxRom = Math.max(1, ...(r.rom || []));
  app.innerHTML = `<div class="wrap"><div class="bar"><h1>${esc(title)}</h1><button class="x" id="cl">${embed ? 'Close' : 'New set'}</button></div><div class="rep">
  <div class="view">${url ? `<div class="box"><video playsinline muted preload="auto"></video><canvas></canvas></div><div class="play"><button class="x" id="pp">Play</button><button class="x" id="slow" aria-pressed="false">Half speed</button><button class="x" id="dl">Save video</button></div>` : '<p class="mut">This browser could not keep the video, so there is no replay.</p>'}</div>
  <div><div class="sum">${r.score === null ? '' : `<b>${r.score}</b>`}<div><h3>${esc(head)}</h3><p class="mut">${e.hold ? `${r.hold} s held, ${r.goodPct}% in a good line` : `${r.reps} ${r.reps === 1 ? 'rep' : 'reps'} filmed ${r.view === 'angled' ? 'at an angle' : 'from the ' + r.view}`}${prev?.score != null ? `. Last time ${prev.score}, ${new Date(prev.at).toLocaleDateString('en-GB', MONTH)}` : ''}</p></div></div>
  ${r.view === 'angled' ? `<p class="err sm" style="margin-top:14px">You were at an angle to the phone, so angles are approximate. ${e.view === 'side' ? 'Turn fully sideways' : 'Face the phone'} next time.</p>` : ''}
  ${f3.length ? `<h2>${f3[0].level === 'fix' ? 'Corrections' : 'Keep an eye on'}</h2>${f3.map((f, i) => { const u = ruleOf(f.id), lim = u.ok === undefined ? '' : ` Yours: ${fmt(f.median, u.unit)}. Aim for ${u.ok > u.bad ? 'at least' : 'at most'} ${fmt(u.ok, u.unit)}.`; return `<div class="f ${f.level}"><h3>${esc(u.name)}</h3><p>${esc(u.fix)}</p><p class="cueq">Say to yourself: “${esc(u.say)}”</p><p class="sm mut">${e.hold ? '' : `Seen in ${f.bad} of ${f.judged} reps.`}${/^[° ]/.test(u.unit || '') ? lim : ''}</p>${url && (f.rep || f.t) ? `<button data-i="${i}">Show me${f.rep ? ' in rep ' + f.rep : ''}</button>` : ''}</div>`; }).join('')}` : ''}
  ${!e.hold ? `<h2>Rep by rep</h2><div class="bars">${r.perRep.map(p => { const c = tr.reps[p.n - 1].checks, k = p.score === null ? 'none' : c.some(x => x.verdict === 'fix') ? 'fix' : c.some(x => x.verdict === 'watch') ? 'watch' : 'good'; return `<button class="${k}" data-rep="${p.n}" aria-label="Rep ${p.n}, ${p.score === null ? 'not scored' : 'score ' + p.score}, range ${p.rom} degrees"><i style="height:${Math.round(100 * p.rom / maxRom)}px"></i>${p.n}</button>`; }).join('')}</div><p class="sm mut" style="margin:8px 0 16px">Height is range of motion. Green is clean, amber needs work.${url ? ' Tap a rep to see it.' : ''}</p>
  <dl><dt>Lowering</dt><dd>${r.tempo.lower.toFixed(1)} s</dd><dt>Lifting</dt><dd>${r.tempo.lift.toFixed(1)} s</dd>${r.slowdown !== null ? `<dt>Speed lost</dt><dd>${r.slowdown}% ${r.slowdown >= 30 ? '(close to your limit)' : '(reps left in the tank)'}</dd>` : ''}</dl>` : ''}
  ${r.strengths.length ? `<h2>What you did well</h2><ul class="ok">${r.strengths.map(s => `<li>${esc(ruleOf(s.id).name)}</li>`).join('')}</ul>` : ''}
  ${S.ai ? `<h2>Ask the coach</h2><div id="ai" class="stack"><p class="mut">Claude reads your numbers and tells you what to change in the next set.</p>${url ? '<label class="ck"><input type="checkbox" id="fr"><span>Also send up to 3 still pictures, with my face pixelated. Useful for back shape and grip, which the camera reader cannot measure.</span></label>' : ''}<button class="big alt" id="ask">Get advice for the next set</button></div>` : ''}
  <h2>What I could not check</h2><p class="mut">${other.length ? `${other.map(x => esc(x.n)).join(', ')}: film from the ${r.view === 'front' ? 'side' : 'front'}. ` : ''}${hid.length ? `${hid.map(x => esc(x.n)).join(', ')}: hidden from the camera. ` : ''}Back rounding, grip and pain never show up here. A camera can be 10 to 15 degrees off, so treat this as a training partner's eye. If something hurts, stop.</p>
  <div class="stack" style="margin-top:28px"><button class="big" id="again">Film another set</button></div></div></div></div>`;
  $('#live').textContent = head;
  $('#cl').onclick = () => (embed ? toParent({ type: 'technique:close' }) : setup()); $('#again').onclick = () => { S.last = null; live(); };
  scrollTo(0, 0); stop = () => { alive = false; url && URL.revokeObjectURL(url); }; let alive = true; if (!url) return;

  const v = $('.view video'), cv = $('.view canvas'), F = tr.f; let hot = f3[0] ? ruleOf(f3[0].id).need || e.need : [];
  const toV = t => Math.max(0, (t + shift) / 1000), at = s => { const t = s * 1000 - shift; let a = 0, b = F.length - 1; while (a < b) { const m = (a + b) >> 1; F[m].t < t ? a = m + 1 : b = m; } return F[a] && Math.abs(F[a].t - t) < 250 ? F[a] : null; };
  const paint = () => { if (!alive || !v.videoWidth) return; Object.assign(cv.style, { left: v.offsetLeft + 'px', top: v.offsetTop + 'px', width: v.offsetWidth + 'px', height: v.offsetHeight + 'px' }); skeleton(cv, at(v.currentTime)?.pts, v.videoWidth, v.videoHeight, hot); };
  const tick = () => { if (!alive || v.paused) return; paint(); requestAnimationFrame(tick); };
  v.onseeked = paint; v.onplay = () => { $('#pp').textContent = 'Pause'; tick(); }; v.onpause = v.onended = () => { $('#pp').textContent = 'Play'; paint(); }; addEventListener('resize', paint);
  const show = (t, h) => { hot = h; v.pause(); v.currentTime = Math.min(toV(t), (Number.isFinite(v.duration) ? v.duration : 1e6) - 0.05); if (innerWidth < 900) $('.view').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); };
  $('#pp').onclick = () => (v.paused ? v.play().catch(() => {}) : v.pause());
  $('#slow').onclick = ev => { const on = v.playbackRate === 1; v.playbackRate = on ? 0.5 : 1; ev.target.setAttribute('aria-pressed', on); };
  $('#dl').onclick = async () => { const f = new File([blob], `${S.ex}-${new Date().toISOString().slice(0, 10)}.${/webm/.test(blob.type) ? 'webm' : /quicktime/.test(blob.type) ? 'mov' : 'mp4'}`, { type: blob.type });
    if (navigator.canShare?.({ files: [f] }) && navigator.maxTouchPoints) return navigator.share({ files: [f] }).catch(() => {}); const a = document.createElement('a'); a.href = url; a.download = f.name; a.click(); };
  const tOf = f => (f.rep ? momentOf(f.id, tr.reps[f.rep - 1]) : f.t);
  app.querySelectorAll('.f [data-i]').forEach(b => { const f = f3[b.dataset.i]; b.onclick = () => show(tOf(f), ruleOf(f.id).need || e.need); });
  app.querySelectorAll('[data-rep]').forEach(b => { b.onclick = () => show(tr.reps[b.dataset.rep - 1].tb, []); });
  const first = f3.find(f => f.rep || f.t), start = first ? tOf(first) : tr.reps[0]?.tb ?? F[0].t;
  v.src = url; v.onloadeddata = async () => { v.onloadeddata = null;
    if (!Number.isFinite(v.duration)) { v.currentTime = 1e7; await once(v, 'seeked').catch(() => {}); } // WebM recién grabado no trae duración
    v.currentTime = toV(start); };
  if (S.ai) $('#ask').onclick = async () => { const box = $('#ai'), wantPics = $('#fr')?.checked, b = $('#ask'); b.disabled = true; b.textContent = 'Reading your set';
    const frames = wantPics ? await stills(v, toV, at, tr, r) : [];
    const names = l => l.map(f => { const u = ruleOf(f.id); return { check: u.name, level: f.level, median: f.median !== undefined ? fmt(f.median, u.unit || '') : null, target: u.ok !== undefined ? fmt(u.ok, u.unit) : null }; });
    ask({ exercise: title, frames, report: { view: r.view, reps: r.reps, hold_s: r.hold, score: r.score, needs_work: names(r.findings), good: names(r.strengths), not_visible: unseen.map(x => x.n), tempo_s: out.tempo, speed_lost_pct: r.slowdown, range_per_rep: r.rom } }, m => {
      if (!alive) return; const d = m.data || {};
      box.innerHTML = m.ok ? `<p>${esc(d.summary)}</p>${(d.fixes || []).slice(0, 2).map(x => `<div class="f"><h3>${esc(x.title)}</h3><p>${esc(x.why)}</p><p class="cueq">“${esc(x.cue)}”</p></div>`).join('')}<p><b>Next set:</b> ${esc(d.next_set || '')}</p>${d.not_sure ? `<p class="sm mut">Not sure about: ${esc(d.not_sure)}</p>` : ''}` : `<p class="err" role="alert">${esc(d.error || 'The coach did not answer.')} Try again in a minute.</p>`; }); };
}
// Fotogramas para la IA: la cara se pixela aquí, antes de salir del dispositivo.
async function stills(v, toV, at, tr, r) {
  const times = tr.reps.length ? [['start of rep 1', tr.reps[0].t0], ['turning point of rep 1', tr.reps[0].tb], ...(r.findings[0]?.rep > 1 ? [[`turning point of rep ${r.findings[0].rep}`, tr.reps[r.findings[0].rep - 1].tb]] : [])] : [['hold', tr.f[tr.f.length >> 1].t]];
  const out = [], c = document.createElement('canvas'), g = c.getContext('2d'); v.pause();
  for (const [label, t] of times.slice(0, 3)) { await seek(v, toV(t)).catch(() => {}); const f = at(v.currentTime); if (!f) continue; // sin cuerpo localizado no se envía: no se podría tapar la cara
    const k = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight)); c.width = v.videoWidth * k; c.height = v.videoHeight * k; g.drawImage(v, 0, 0, c.width, c.height); hideFace(c, g, f); out.push({ label, image: c.toDataURL('image/jpeg', 0.8) }); }
  return out;
}
export function hideFace(c, g, f) {
  const H = c.height, head = f.pts.slice(0, 11), x = head.reduce((a, p) => a + p.x, 0) / 11 * H, y = head.reduce((a, p) => a + p.y, 0) / 11 * H;
  const R = Math.max(f.m.torso * 0.32 * H, ...head.map(p => Math.hypot(p.x * H - x, p.y * H - y) * 1.6), H * 0.03), s = document.createElement('canvas'), n = 5; s.width = s.height = n;
  s.getContext('2d').drawImage(c, x - R, y - R, 2 * R, 2 * R, 0, 0, n, n); g.save(); g.beginPath(); g.arc(x, y, R, 0, 7); g.clip(); g.imageSmoothingEnabled = false; g.fillStyle = '#888'; g.fillRect(x - R, y - R, 2 * R, 2 * R); g.drawImage(s, x - R, y - R, 2 * R, 2 * R); g.restore();
}
let aiCb; function ask(payload, cb) { aiCb = cb; toParent({ type: 'technique:ai', payload }); }

/* ---------- arranque ---------- */
addEventListener('message', e => { if (!embed || e.source !== parent || e.origin !== location.origin) return; const m = e.data || {}; if (m.type === 'technique:init') { S.ai = !!m.ai; S.last = m.last || null; } if (m.type === 'technique:ai') { aiCb?.(m); aiCb = null; } });
setup(); toParent({ type: 'technique:ready' });
