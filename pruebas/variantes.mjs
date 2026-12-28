// Escribir el peso y elegir barra, mancuernas o máquina, en Chrome del tamaño de un teléfono.
// Necesita `npm run preview` corriendo, o URL_APP con la dirección publicada.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const URL = process.env.URL_APP ?? 'http://localhost:4173/entrenamiento/';
const nav = await chromium.launch({ channel: 'chrome' });
const errores = [];
async function probar(ancho) {
  const c = await nav.newContext({ viewport: { width: ancho, height: ancho === 320 ? 640 : 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' }); c.setDefaultTimeout(8000);
  const p = await c.newPage(); p.on('pageerror', (e) => errores.push(e.message)); p.on('dialog', (d) => d.accept());
  const toca = (n, exact = true) => p.getByRole('button', { name: n, exact }).first().tap();
  const titulo = (n) => p.getByRole('heading', { level: 1, name: n, exact: true }).waitFor();
  const peso = () => p.locator('[data-paso="peso"]').innerText();
  const opciones = () => p.getByRole('group', { name: 'Con qué lo haces' }).getByRole('button').allInnerTexts();
  const escribir = async (t) => { await toca(/^Escribir peso/); await p.getByLabel('Escribir peso').fill(t); };
  const foto = async (n) => {
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n} se sale de la pantalla`);
    const chicos = await p.$$eval('button, select, input:not([type=checkbox])', (l) => l.filter((b) => b.offsetHeight && b.offsetHeight < 44).map((b) => b.textContent || b.ariaLabel));
    assert.deepEqual(chicos, [], `${n}: zonas táctiles de menos de 44 px`);
    await p.screenshot({ path: `pruebas/capturas/f4-${n}-${ancho}.png`, fullPage: true });
  };
  const irA = async (n) => { await toca(/Ver los ejercicios/); await p.getByRole('dialog').getByRole('button', { name: n }).tap(); };
  await p.goto(URL); await toca('Continuar'); await p.getByRole('heading', { name: /Hoy toca/ }).waitFor();
  // Las máquinas nuevas llegan apagadas; se encienden en Gimnasio.
  await toca('Gimnasio'); await titulo('Tu gimnasio');
  const encendida = (n) => p.getByRole('button', { name: n, exact: true }).getAttribute('aria-pressed');
  assert.deepEqual([await encendida('Máquina de hip thrust'), await encendida('Máquina de press de hombros'), await encendida('Smith')], ['true', 'false', 'false']);
  await toca('Máquina de press de hombros'); await toca('Smith'); await foto('gimnasio'); await toca('Volver');
  await p.getByRole('button', { name: /^Día C/ }).tap(); await toca('Empezar día C'); await titulo('Antes de empezar'); await toca('Empezar'); await titulo('Curl inclinado');
  assert.equal(await p.getByRole('group', { name: 'Con qué lo haces' }).count(), 0);

  await irA(/Press militar/); await titulo('Press militar'); assert.deepEqual(await opciones(), ['Barra', 'Mancuernas', 'Máquina']);
  await foto('barra');
  await escribir('41,3'); await foto('escribiendo'); await p.keyboard.press('Enter'); assert.equal(await peso(), '41.3');
  await p.getByText('Se guarda como lo escribiste').waitFor();
  await toca('Más: peso'); assert.equal(await peso(), '42.5'); await toca('Menos: peso'); assert.equal(await peso(), '40');
  // Un texto que no es un número no cambia nada.
  await escribir('abc'); await p.keyboard.press('Enter'); assert.equal(await peso(), '40');
  // Guardar sin cerrar el teclado usa lo que escribiste.
  await toca('RIR 2'); await escribir('41.3'); await toca('Guardar serie'); await p.getByText('Guardada: 41.3 kg × ', { exact: false }).waitFor();
  await toca(/Empezar la siguiente|Regresar|Otra de/); await irA(/Press militar/); await titulo('Press militar'); assert.equal(await peso(), '41.3');
  // Cambiar a la mitad.
  await toca('Mancuernas'); await titulo('Press militar con mancuernas'); await p.getByText('Anota el peso de una sola mancuerna').waitFor(); await foto('mancuernas');
  await escribir('18.1'); await toca('RIR 2'); await toca('Guardar serie');
  await toca(/Ver los ejercicios/); await foto('lista'); await p.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).tap();
  await toca('Terminar'); await p.getByRole('dialog').getByRole('button', { name: 'Terminar', exact: true }).tap(); await toca('Cerrar la sesión');
  assert.equal(await p.getByText('En vez de press militar').count(), 0);
  await toca('Guardar sesión'); await p.getByRole('heading', { name: /Hoy toca/ }).waitFor();
  // Corregir en el resumen con qué se hizo.
  await toca(/Día C, semana 1/); await p.getByRole('button', { name: /^Press militar con mancuernas/ }).tap(); await toca('Máquina'); await p.getByRole('button', { name: /^Press militar en máquina/ }).waitFor(); await foto('corregir');
  await toca('Listo'); await p.getByRole('heading', { name: /Hoy toca/ }).waitFor();
  // Shrugs en Smith y hip thrust en máquina.
  await p.getByRole('button', { name: /^Día B/ }).tap(); await toca('Empezar día B'); await toca('Empezar'); await titulo('Sentadilla'); assert.equal(await p.getByRole('group', { name: 'Con qué lo haces' }).count(), 0);
  await irA(/Shrugs/); await titulo('Shrugs'); await toca('Smith'); await titulo('Shrugs en Smith'); await p.getByText('Anota solo los discos').waitFor(); await foto('smith');
  await irA(/Elevaciones laterales/); assert.deepEqual(await opciones(), ['Mancuernas', 'Polea']);
  await toca('Terminar'); await toca('Descartar: no hice ninguna serie'); await p.getByRole('heading', { name: /Hoy toca/ }).waitFor();
  await p.getByRole('button', { name: /^Día A/ }).tap(); await toca('Empezar día A'); await toca('Barra Z'); await p.getByText('Curl con barra Z pasa a curl con mancuernas.').waitFor(); await toca('Máquina de hip thrust'); await p.getByText('Hip thrust en máquina pasa a hip thrust.').waitFor(); await foto('antes');
  await toca('Empezar'); await titulo('Press banca'); assert.equal(await p.getByRole('group', { name: 'Con qué lo haces' }).count(), 0);
  // Escribir también al agregar.
  await toca(/Ver los ejercicios/); await toca('Agregar ejercicio'); await p.getByLabel('Ejercicio', { exact: true }).selectOption({ label: 'Calf raise' });
  await toca(/^Escribir Kilos/); await p.getByLabel('Escribir Kilos').fill('33.4'); await p.keyboard.press('Enter'); assert.equal(await p.locator('[data-paso="Kilos"]').innerText(), '33.4'); await foto('agregar');
  console.log(`✓ peso escrito y variantes (${ancho} px)`);
}
const r = await Promise.allSettled([probar(390), probar(320)]);
for (const x of r) if (x.status === 'rejected') { console.error('✗', x.reason.stack.split('\n').slice(0, 9).join('\n')); process.exitCode = 1; }
if (errores.length) { console.error('Errores en pantalla:', errores); process.exitCode = 1; }
await nav.close();
