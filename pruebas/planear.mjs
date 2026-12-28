// Fase 3 en Chrome: "el resto del bloque", mapa del año y edición del plan.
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
  const toca = (n, exact = true) => p.getByRole('button', { name: n, exact }).first().tap();
  const titulo = (n) => p.getByRole('heading', { level: 1, name: n, exact: true }).waitFor();
  const revisar = async (n, completa = true) => {
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n} se sale de la pantalla`);
    const chicos = await p.$$eval('button, select, summary, input:not([type=checkbox])', (l) => l.filter((b) => b.offsetHeight && b.offsetHeight < 44).map((b) => b.textContent || b.ariaLabel));
    assert.deepEqual(chicos, [], `${n}: zonas táctiles de menos de 44 px`);
    await p.screenshot({ path: `pruebas/capturas/f3-${n}-${ancho}.png`, fullPage: completa });
  };
  const hoja = async (n) => { await p.getByRole('dialog').evaluate((h) => { h.style.maxHeight = 'none'; }); await p.setViewportSize({ width: ancho, height: 1250 }); await revisar(n, false); await p.setViewportSize({ width: ancho, height: 844 }); };
  return { p, toca, titulo, revisar, hoja, paso: (n) => p.locator(`[data-paso="${n}"]`).first().innerText() };
};
const dia = async ({ p, toca }, letra) => {
  await toca(`Empezar día ${letra}`); await toca('Empezar');
  for (let i = 0; i < 40; i++) {
    await p.getByRole('button', { name: /^RIR 2$|Empezar la siguiente|Ver el resumen|^Cerrar la sesión$/ }).first().waitFor();
    if (await p.getByRole('button', { name: 'Cerrar la sesión' }).count()) break;
    if (await p.getByRole('button', { name: 'RIR 2', exact: true }).count()) { await toca('RIR 2'); await toca('Guardar serie', false); }
    await p.getByRole('button', { name: /Empezar la siguiente|Ver el resumen/ }).tap();
  }
};
const cerrar = async ({ toca }) => { await toca('Cerrar la sesión'); await toca('Guardar sesión'); };

async function restoDelBloque() {
  const a = await entrar(), { p, toca, titulo, revisar, hoja } = a;
  const abrirHip = async (letra) => { await toca(`Empezar día ${letra}`); await toca('Empezar'); await titulo('Press banca'); await toca(/Ver los ejercicios/); await toca(/Hip thrust/); await titulo('Hip thrust en máquina'); await toca('Cambiar series'); };
  await abrirHip('A');
  await toca('Más: series'); await p.getByText('Desde la semana 2 el plan ya pide 2 series').waitFor();
  await toca('Más: series'); await toca('El resto del bloque');
  await p.getByText('De la semana 2 a la 7, el día A pedirá 3 series en vez de 2. La descarga queda en 1').waitFor(); await p.getByText('7.5 series de glúteos en vez de 6.5').waitFor(); await hoja('resto');
  await p.getByRole('dialog').getByRole('button', { name: 'Listo' }).tap();
  for (let k = 0; k < 3; k++) { await toca('RIR 2'); await toca('Guardar serie', false); await toca(/Empezar la siguiente|Regresar/); if (k < 2) { await toca(/Ver los ejercicios/); await toca(/Hip thrust/); await titulo('Hip thrust en máquina'); } }
  await toca('Terminar'); await p.getByRole('dialog').getByRole('button', { name: 'Terminar', exact: true }).tap();
  await toca('Cerrar la sesión'); assert.equal(await p.getByRole('button', { name: 'El resto del bloque' }).getAttribute('aria-pressed'), 'true'); await revisar('cierre');
  await toca('Guardar sesión'); await p.getByRole('heading', { name: /Hoy toca el día B/ }).waitFor();
  await toca('Plan'); await p.getByText('Series de hip thrust, día A.').waitFor(); await revisar('plan');
  assert.match(await p.locator('details.bloque').first().locator('.renglon', { hasText: 'Hip thrust' }).innerText(), /3 × 8–10/);
  for (const l of ['B', 'C']) { await toca('Volver').catch(() => {}); await dia(a, l); await cerrar(a); await p.getByRole('heading', { name: /Hoy toca/ }).waitFor(); await toca('Plan'); assert.equal(await p.getByRole('button', { name: 'Deshacer el cambio' }).count(), 0); }
  await toca('Volver'); await p.getByText('Brazos, semana 2 de 8').waitFor(); await toca('Empezar día A'); await toca('Empezar'); await toca(/Ver los ejercicios/);
  await p.getByRole('button', { name: /Hip thrust en máquina 0 de 3/ }).waitFor();
  console.log('✓ "el resto del bloque" llega a la semana siguiente');
}
async function editar(ancho) {
  const { p, toca, titulo, revisar, hoja, paso } = await entrar(ancho);
  await toca('Plan'); await titulo('Tu plan'); await toca('Editar este bloque'); await titulo('Brazos'); await revisar('editar');
  await toca(/Hip thrust/); await toca('Más: Series al inicio'); assert.deepEqual([await paso('Series al inicio'), await paso('Series al final')], ['3', '3']); await hoja('ejercicio');
  await p.getByRole('dialog').getByRole('button', { name: 'Listo' }).last().tap();
  await p.getByLabel('Agregar ejercicio al día B').selectOption({ label: 'Calf raise (pantorrilla)' }); await p.getByRole('dialog').waitFor(); await p.goBack(); await p.getByRole('dialog').waitFor({ state: 'detached' });
  await toca('Agregar día D'); await toca('Ver antes y después'); await p.getByText('El día D no tiene ejercicios').waitFor(); await toca('Quitar día D');
  await toca('Más: Semanas'); await toca('Ver antes y después');
  for (const t of ['Dura 9 semanas en vez de 8.', 'Día A: hip thrust 2 × 8–10 pasa a 3 × 8–10.', 'Día B: se agrega calf raise 3 × 12–15.', 'Tu plan pasa de 52 a 53 semanas']) await p.getByText(t).waitFor();
  await hoja('antes-despues'); await toca('Guardar cambios'); await titulo('Tu plan'); await p.getByText('53 semanas', { exact: true }).waitFor();
  await p.reload(); await titulo('Tu plan'); await toca('Deshacer el cambio'); await p.getByText('52 semanas', { exact: true }).waitFor(); assert.equal(await p.getByRole('button', { name: 'Deshacer el cambio' }).count(), 0);
  // Mover, duplicar y borrar.
  const bloque = (n) => p.locator('details.bloque', { hasText: n });
  await bloque('4. Puente').locator('summary').tap(); await bloque('4. Puente').getByRole('button', { name: 'Mover antes' }).tap(); await hoja('mover'); await toca('Mover'); await bloque('3. Puente').waitFor();
  await bloque('9. Revisión del año').locator('summary').tap(); await bloque('9. Revisión del año').getByRole('button', { name: 'Duplicar' }).tap(); await p.getByText('Tu plan pasa de 52 a 56 semanas').waitFor(); await p.getByRole('dialog').getByRole('button', { name: 'Duplicar' }).tap(); await bloque('10. Revisión del año 2').waitFor();
  await bloque('10. Revisión del año 2').locator('summary').tap(); await bloque('10. Revisión del año 2').getByRole('button', { name: 'Borrar' }).tap(); await p.getByRole('dialog').getByRole('button', { name: 'Borrar' }).tap(); await p.getByText('52 semanas', { exact: true }).waitFor();
  console.log(`✓ editar, mover, duplicar, borrar y deshacer (${ancho} px)`);
}
async function conHistoria() {
  const { p, toca, titulo, revisar, hoja } = await entrar();
  await toca('Progreso'); await toca('Ver un ejemplo con datos inventados'); await toca('Volumen'); await p.getByText('Pedía el plan').waitFor();
  const leer = () => p.locator('.columna').evaluateAll((l) => l.map((x) => x.getAttribute('aria-label')));
  const antes = await leer(); assert.equal(antes.length, 14);
  await toca('Volver'); await toca('Plan'); await revisar('plan-14-semanas');
  assert.equal(await p.locator('details.bloque').first().getByRole('button', { name: 'Editar este bloque' }).count(), 0);
  await toca('Editar este bloque'); await titulo('Hombros y pecho'); await p.getByText('Lo que cambies vale desde la semana 7.').first().waitFor(); await p.getByText('el mínimo es 7').waitFor();
  await toca(/Elevaciones laterales/); for (let i = 0; i < 4; i++) await toca('Más: Series al final'); await p.getByRole('dialog').getByRole('button', { name: 'Listo' }).last().tap();
  await toca('Quitar día A'); await toca('Ver antes y después'); await p.getByText('Se quita el día A, desde la semana 7.').waitFor(); await p.getByText(/Día B, desde la semana 7/).waitFor(); await hoja('con-historia');
  await toca('Guardar cambios'); await titulo('Tu plan'); await toca('Volver'); await p.getByText('Hombros y pecho, semana 6 de 8').waitFor();
  await toca('Progreso'); await toca('Volumen'); await p.getByText('Pedía el plan').waitFor(); assert.deepEqual(await leer(), antes);
  console.log('✓ editar a medio bloque no cambia las 14 semanas hechas');
}
async function reparto(ancho) {
  const a = await entrar(ancho), { p, toca, titulo, revisar, hoja } = a;
  const bloque = p.locator('details.bloque').first();
  const recetas = () => bloque.locator('h3, .renglon').allInnerTexts();
  const cambiar = async (n) => { await toca(n); await p.getByRole('dialog').waitFor(); };
  await toca('Plan'); await titulo('Tu plan'); const full = await recetas();
  assert.equal(await p.getByRole('group', { name: 'Reparto' }).count(), 1);
  // Un borrador de edición hecho en full body no debe aplicarse al otro reparto.
  await toca('Editar este bloque'); await titulo('Brazos'); await toca('Quitar día A'); await p.goBack(); await titulo('Tu plan');
  await cambiar('Torso, pierna, full'); await p.getByText('Las series por semana de cada músculo quedan igual.').waitFor(); await p.getByText('Tu reparto de full body se queda guardado').waitFor(); await hoja('reparto');
  await toca('Cambiar reparto'); await p.getByRole('heading', { name: 'Día A, Torso' }).waitFor(); await revisar('plan-torso');
  await toca('Editar este bloque'); await titulo('Brazos'); for (const n of ['Día A, Torso', 'Día B, Pierna', 'Día C, Full body']) await p.getByRole('heading', { name: n }).waitFor();
  await p.getByRole('button', { name: 'Sin cambios todavía' }).waitFor(); await toca('Cancelar'); await titulo('Tu plan');
  await toca('Volver'); await titulo('Hoy toca el día A, Torso'); await revisar('inicio-torso');
  await dia(a, 'A'); await cerrar(a); await titulo('Hoy toca el día B, Pierna'); await p.getByRole('button', { name: /Día A, Torso, semana 1/ }).waitFor();
  await toca('Plan'); await p.getByText('Si lo cambias, empieza en la semana 2.').waitFor(); await cambiar('Full body'); await p.getByText('Reparto: Torso, pierna, full pasa a Full body, desde la semana 2.').waitFor(); await toca('Cambiar reparto');
  await p.getByText('Este empieza en la semana 2; lo que falta de la 1 sigue como estaba.').waitFor(); assert.deepEqual(await recetas(), full);
  await toca('Volver'); await titulo('Hoy toca el día B, Pierna');
  for (const l of ['B', 'C']) { await dia(a, l); await cerrar(a); await p.getByRole('heading', { name: /Hoy toca/ }).waitFor(); }
  await titulo('Hoy toca el día A'); await p.getByText('Brazos, semana 2 de 8').waitFor();
  console.log(`✓ torso, pierna, full y de regreso a full body (${ancho} px)`);
}
const r = await Promise.allSettled([restoDelBloque(), editar(390), editar(320), conHistoria(), reparto(390), reparto(320)]);
for (const x of r) if (x.status === 'rejected') { console.error('✗', x.reason.stack.split('\n').slice(0, 9).join('\n')); process.exitCode = 1; }
if (errores.length) { console.error('Errores en pantalla:', errores); process.exitCode = 1; }
await nav.close();
