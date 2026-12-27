// Caso real de Android: otra ventana congelada bloquea la base de datos. La app debe explicarlo y recuperarse sola.
// Necesita `npm run preview` corriendo, o URL_APP con la dirección publicada.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const URL = process.env.URL_APP ?? 'http://localhost:4173/entrenamiento/';
const nav = await chromium.launch({ channel: 'chrome' });
const nueva = async () => { const c = await nav.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); c.setDefaultTimeout(8000); return c; };
const entrar = async (c) => { const p = await c.newPage(); await p.goto(URL); await p.getByRole('button', { name: 'Continuar' }).tap(); await p.getByRole('heading', { name: /Hoy toca/ }).waitFor(); return p; };
const congelar = (p, tipo) => p.evaluate(async (t) => {
  const db = await new Promise((r) => { const q = indexedDB.open('entrenamiento'); q.onsuccess = () => r(q.result); });
  const s = db.transaction(['ajustes', 'gimnasios'], t).objectStore('ajustes');
  window.seguir = true;
  const otra = () => { if (window.seguir) s.count().onsuccess = otra; };
  otra();
}, tipo);
const visible = (p, v) => p.evaluate((x) => { Object.defineProperty(document, 'visibilityState', { value: x, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);

async function bloqueada() {
  const c = await nueva(); const a = await entrar(c);
  await congelar(a, 'readwrite');
  const b = await c.newPage(); await b.goto(URL);
  await b.getByRole('heading', { name: 'Tus datos están ocupados' }).waitFor();
  await a.close();
  await b.getByRole('heading', { name: /Hoy toca/ }).waitFor();
  console.log('✓ explica el bloqueo y se recupera sola'); await c.close();
}
async function gimnasio() {
  const c = await nueva(); const a = await entrar(c);
  await congelar(a, 'readonly');
  const b = await c.newPage(); await b.goto(URL); await b.getByRole('button', { name: 'Gimnasio', exact: true }).tap();
  const v = b.locator('[data-paso=Mancuernas]');
  await b.getByRole('button', { name: 'Más: Mancuernas' }).tap(); await b.getByRole('button', { name: 'Más: Mancuernas' }).tap();
  assert.equal(await v.innerText(), '3 kg');
  await b.getByRole('alert').waitFor();
  await a.close(); await b.getByRole('alert').waitFor({ state: 'detached' });
  await b.reload(); await v.waitFor(); assert.equal(await v.innerText(), '3 kg');
  console.log('✓ el gimnasio responde, avisa y termina de guardar'); await c.close();
}
async function segundoPlano() {
  const c = await nueva(); const p = await entrar(c);
  await p.getByRole('button', { name: 'Empezar día A' }).tap(); await p.getByRole('button', { name: 'Empezar', exact: true }).tap();
  await p.getByRole('button', { name: 'RIR 2', exact: true }).tap(); await p.getByRole('button', { name: 'Guardar serie' }).tap();
  await visible(p, 'hidden'); await p.waitForTimeout(400); await visible(p, 'visible');
  await p.getByRole('button', { name: 'Empezar la siguiente' }).tap(); await p.getByRole('button', { name: 'RIR 3', exact: true }).tap(); await p.getByRole('button', { name: 'Guardar serie' }).tap();
  await p.waitForTimeout(300); assert.equal(await p.getByRole('alert').count(), 0);
  await p.getByRole('button', { name: 'Ir al inicio sin terminar' }).tap(); await p.getByText('Llevas 2 series guardadas').waitFor();
  // En Inicio, después de volver de otra app, los cambios se siguen viendo.
  await visible(p, 'hidden'); await p.waitForTimeout(400); await visible(p, 'visible');
  await p.getByLabel('Tu peso en kilos').fill('70'); await p.getByRole('button', { name: 'Guardar peso' }).tap(); await p.getByText('Guardado: 70.0 kg').waitFor();
  console.log('✓ cambiar de app no interrumpe el guardado'); await c.close();
}
const r = await Promise.allSettled([bloqueada(), gimnasio(), segundoPlano()]);
for (const x of r) if (x.status === 'rejected') { console.error('✗', x.reason.message); process.exitCode = 1; }
await nav.close();
