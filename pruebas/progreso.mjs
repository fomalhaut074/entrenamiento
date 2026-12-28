// Fase 2 en Chrome: gráficas con datos inventados, catálogo y gimnasio con una sesión abierta.
// Necesita `npm run preview` corriendo, o URL_APP con la dirección publicada.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const URL = process.env.URL_APP ?? 'http://localhost:4173/entrenamiento/';
const nav = await chromium.launch({ channel: 'chrome' });
const errores = [];
const entrar = async (ancho = 390) => {
  const c = await nav.newContext({ viewport: { width: ancho, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' }); c.setDefaultTimeout(8000);
  const p = await c.newPage(); p.on('pageerror', (e) => errores.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto(URL); await p.getByRole('button', { name: 'Continuar' }).tap(); await p.getByRole('heading', { name: /Hoy toca/ }).waitFor();
  return { p, toca: (n) => p.getByRole('button', { name: n, exact: true }).first().tap(), titulo: (n) => p.getByRole('heading', { name: n, exact: true }).waitFor(),
    foto: (n) => p.screenshot({ path: `pruebas/capturas/${n}.png`, fullPage: true }), cabe: async (n) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n} se sale de la pantalla`) };
};
const bases = (p) => p.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).sort());
const contar = (p, base) => p.evaluate((b) => new Promise((r) => { const q = indexedDB.open(b); q.onsuccess = () => { const n = q.result.transaction('sesiones').objectStore('sesiones').count(); n.onsuccess = () => { q.result.close(); r(n.result); }; }; }), base);

async function graficas(ancho) {
  const { p, toca, titulo, foto, cabe } = await entrar(ancho);
  await toca('Progreso'); await p.getByText('Aquí verás tu fuerza').waitFor();
  await toca('Ver un ejemplo con datos inventados'); await p.getByText('Datos inventados').waitFor(); await titulo('Fuerza estimada');
  assert.equal(await contar(p, 'entrenamiento'), 0); assert.equal(await contar(p, 'entrenamiento-prueba'), 41);
  await p.getByLabel('Ejercicio').selectOption('press-banca'); await foto(`f2-ejercicio-${ancho}`); await cabe('Ejercicio');
  const lectura = p.locator('.lectura').first(), antes = await lectura.innerText();
  await p.locator('.grafica svg').first().focus(); await p.keyboard.press('ArrowLeft'); assert.notEqual(await lectura.innerText(), antes);
  // Todos los ejercicios se dibujan sin valores rotos.
  for (const v of await p.getByLabel('Ejercicio').locator('option').evaluateAll((o) => o.map((x) => x.value))) {
    await p.getByLabel('Ejercicio').selectOption(v);
    assert.doesNotMatch(await p.locator('main').innerHTML(), /NaN|undefined|Infinity/, v); await cabe(v);
  }
  await p.getByLabel('Ejercicio').selectOption('sentadilla'); await foto(`f2-sentadilla-${ancho}`);
  await toca('Volumen'); await p.getByText('Pedía el plan').waitFor(); await foto(`f2-volumen-${ancho}`); await cabe('Volumen');
  await p.locator('.columna').first().tap(); await p.getByRole('heading', { name: /semana 1$/ }).waitFor();
  await toca('Medidas'); await titulo('Cintura'); await foto(`f2-medidas-${ancho}`); await cabe('Medidas');
  await toca('Volver'); await p.getByRole('button', { name: 'Volver a mis datos para entrenar' }).waitFor(); assert.equal(await p.getByRole('button', { name: /^Empezar/ }).count(), 0); await foto(`f2-inicio-prueba-${ancho}`);
  await toca('Volver a los míos'); await toca('Empezar día A'); await p.waitForTimeout(500);
  assert.deepEqual(await bases(p), ['entrenamiento']); assert.equal(await contar(p, 'entrenamiento'), 0);
  console.log(`✓ gráficas y datos inventados aparte (${ancho} px)`);
}
async function catalogo() {
  const { p, toca, titulo, foto, cabe } = await entrar();
  await foto('f2-inicio'); await toca('Ejercicios'); await titulo('Ejercicios'); await foto('f2-catalogo');
  await toca('Agregar un ejercicio mío'); await toca('Guardar ejercicio'); await p.getByText('Escribe el nombre.').waitFor();
  await p.getByLabel('Nombre').fill('Press banca'); await toca('Guardar ejercicio'); await p.getByText('Ya hay un ejercicio con ese nombre.').waitFor();
  await p.getByLabel('Nombre').fill('Remo inventado'); await p.getByLabel('Músculo directo').selectOption('espalda'); await toca('Bíceps'); await toca('Polea'); await foto('f2-editar'); await cabe('Editar');
  await toca('Guardar ejercicio'); await titulo('Ejercicios'); await p.reload(); await p.getByRole('button', { name: /Remo inventado/ }).tap();
  assert.equal(await p.getByLabel('Músculo directo').inputValue(), 'espalda'); assert.equal(await p.getByRole('button', { name: 'Bíceps', exact: true }).getAttribute('aria-pressed'), 'true');
  await toca('Borrar ejercicio'); await titulo('Ejercicios'); assert.equal(await p.getByRole('button', { name: /Remo inventado/ }).count(), 0);
  await p.getByRole('button', { name: 'Press banca y tríceps' }).tap(); assert.equal(await p.getByRole('button', { name: 'Borrar ejercicio' }).count(), 0);
  console.log('✓ agregar, corregir y borrar ejercicios');
}
async function gimnasio() {
  const { p, toca, titulo, foto, cabe } = await entrar();
  const paso = (n) => p.locator(`[data-paso="${n}"]`).innerText();
  // Se espera a que se repinte: con la computadora ocupada no es inmediato.
  const queda = (n, v) => p.locator(`[data-paso="${n}"]`, { hasText: new RegExp(`^${v}$`) }).waitFor();
  await toca('Empezar día A'); await toca('Empezar'); await p.getByRole('heading', { name: 'Press banca' }).waitFor(); await toca('Ir al inicio sin terminar');
  await toca('Gimnasio'); await titulo('Tu gimnasio'); await p.getByText('la sesión que tienes abierta').waitFor();
  const n = Number(await paso('Discos de 20 kg')); await toca('Menos: Discos de 20 kg'); await queda('Discos de 20 kg', String(n - 1));
  for (let i = 0; i < 4; i++) await toca('Más: Mancuernas'); await queda('Mancuernas', '4 kg'); await foto('f2-gimnasio'); await cabe('Gimnasio');
  await p.getByLabel('Peso de la barra Z en kilos').fill('9'); await p.locator('[data-paso="Barra Z"]').waitFor({ state: 'detached' });
  // Recargar corta lo que siga en cola: antes se comprueba que el último cambio ya está en la base.
  const guardada = () => p.evaluate(() => new Promise((r) => { const q = indexedDB.open('entrenamiento'); q.onsuccess = () => { const g = q.result.transaction('sesiones').objectStore('sesiones').getAll(); g.onsuccess = () => { q.result.close(); r(g.result[0].equipo.barraZKg === 9); }; }; }));
  for (let i = 0; !(await guardada()); i++) { assert.ok(i < 80, 'el gimnasio no se guardó'); await p.waitForTimeout(100); }
  await p.reload(); await titulo('Tu gimnasio'); assert.equal(await paso('Mancuernas'), '4 kg'); assert.equal(Number(await paso('Discos de 20 kg')), n - 1);
  const equipo = await p.evaluate(() => new Promise((r) => { const q = indexedDB.open('entrenamiento'); q.onsuccess = () => { const g = q.result.transaction('sesiones').objectStore('sesiones').getAll(); g.onsuccess = () => r(g.result[0].equipo); }; }));
  assert.equal(equipo.saltos.mancuerna, 4); assert.equal(equipo.barraZKg, 9);
  console.log('✓ el gimnasio guarda y cambia la sesión abierta');
}
const r = await Promise.allSettled([graficas(390), graficas(320), catalogo(), gimnasio()]);
for (const x of r) if (x.status === 'rejected') { console.error('✗', x.reason.stack.split('\n').slice(0, 9).join('\n')); process.exitCode = 1; }
if (errores.length) { console.error('Errores en pantalla:', errores); process.exitCode = 1; }
await nav.close();
