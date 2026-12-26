// Puente para la app: abre el módulo a pantalla completa y devuelve el resultado.
//   import { openTechnique, canCheck } from './technique/embed.js';
//   openTechnique({ exId, name, getToken: () => auth.currentUser.getIdToken(), last, onResult: r => guardar(r) });
import { patternFor } from './exercises.js';
export const canCheck = name => !!patternFor(name);
export function openTechnique({ exId = '', name = '', getToken, last, onResult, onClose } = {}) {
  const f = document.createElement('iframe'), focus = document.activeElement;
  f.src = new URL('./?' + new URLSearchParams({ embed: 1, ex: exId, name }), import.meta.url).href;
  f.allow = 'camera; autoplay; screen-wake-lock; fullscreen'; f.title = 'Technique check';
  f.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:9999;background:#0A101C';
  const send = m => f.contentWindow?.postMessage(m, location.origin);
  const close = () => { removeEventListener('message', on); f.remove(); document.documentElement.style.overflow = ''; focus?.focus?.(); onClose?.(); };
  const on = async e => {
    if (e.source !== f.contentWindow || e.origin !== location.origin) return;
    const m = e.data || {};
    if (m.type === 'technique:ready') send({ type: 'technique:init', ai: !!getToken, last });
    if (m.type === 'technique:result') onResult?.(m.result);
    if (m.type === 'technique:close') close();
    if (m.type === 'technique:ai') {
      try {
        const r = await fetch(new URL('./review.php', import.meta.url), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...m.payload, token: await getToken() }) });
        const j = await r.json(); send({ type: 'technique:ai', ok: r.ok && !j.error, data: j });
      } catch { send({ type: 'technique:ai', ok: false, data: { error: 'No connection' } }); }
    }
  };
  addEventListener('message', on); document.documentElement.style.overflow = 'hidden'; document.body.append(f);
  return close;
}
