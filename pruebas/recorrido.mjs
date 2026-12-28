// Recorre la app como lo harías en el gimnasio, en un Chrome del tamaño de un teléfono y sin internet.
// Uso: npm run build && npm run e2e
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const URL = process.env.URL_APP ?? 'http://localhost:4173/entrenamiento/';
const perfil = join(tmpdir(), 'entrenamiento-e2e-' + process.pid);
await mkdir('pruebas/capturas', { recursive: true });
const servidor = process.env.URL_APP ? null : spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4173', '--strictPort'], { stdio: 'ignore' });
const abrir = () => chromium.launchPersistentContext(perfil, { channel: 'chrome', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce', locale: 'es-MX', acceptDownloads: true });
let ctx = await abrir();
const errores = [];
let p;
async function pagina() {
  p = ctx.pages()[0] ?? (await ctx.newPage());
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errores.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_INTERNET|Failed to load resource/.test(m.text())) errores.push(m.text()); });
}
let foto = 0;
async function captura(nombre, completa = false) {
  const sobra = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(sobra <= 0, `${nombre}: se sale ${sobra}px a lo ancho`);
  // Zonas táctiles de 44 px o más.
  const chicos = await p.$$eval('button, select, input:not([type=checkbox])', (l) => l.filter((b) => b.offsetHeight && b.offsetHeight < 44).map((b) => b.textContent || b.ariaLabel));
  assert.deepEqual(chicos, [], `${nombre}: botones de menos de 44 px`);
  await p.screenshot({ path: `pruebas/capturas/${String(++foto).padStart(2, '0')}-${nombre}.png`, fullPage: completa });
}
const boton = (n, exacto = false) => p.getByRole('button', { name: n, exact: exacto });
const toca = (n, exacto) => boton(n, exacto).first().click();
const titulo = (t) => p.getByRole('heading', { level: 1, name: t, exact: true }).waitFor();
const paso = (n) => p.locator(`[data-paso="${n}"]`).first().innerText();
const serie = async (rir = 2) => { await toca(`RIR ${rir}`, true); await toca('Guardar serie'); };
const sigue = () => toca(/Empezar la siguiente|Regresar|Ver el resumen/);
const paso1 = (t) => console.log('✓', t);

try {
  await pagina();
  for (let i = 0; ; i++) { try { await p.goto(URL); break; } catch (e) { if (i > 40) throw e; await new Promise((r) => setTimeout(r, 250)); } }
  await titulo('Tus mejores marcas');
  await p.getByLabel('Kilos de Press banca').fill('80'); await p.getByLabel('Repeticiones de Press banca').fill('5');
  await p.getByLabel('Kilos de Sentadilla').fill('100'); await p.getByLabel('Repeticiones de Sentadilla').fill('5');
  await captura('bienvenida');
  await toca('Continuar');
  await titulo('Hoy toca el día A');
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload(); await titulo('Hoy toca el día A');
  await ctx.setOffline(true);
  await p.reload(); await titulo('Hoy toca el día A');
  paso1('abre sin internet');

  await p.getByLabel('Tu peso en kilos').fill('75.4'); await toca('Guardar peso');
  await p.getByText('Media de 7 días: 75.4 kg').waitFor();
  await toca('Medir cintura y brazo');
  await p.getByLabel('Cintura en centímetros').fill('82'); await p.getByLabel('Brazo en centímetros').fill('35');
  await captura('medir'); await toca('Guardar medidas');
  await p.getByText(/Tocan otra vez el/).waitFor();
  await captura('inicio', true);
  await toca('Plan', true); await titulo('Tu plan'); await captura('plan', true); await toca('Volver');
  await toca('Gimnasio', true); await titulo('Tu gimnasio'); await captura('gimnasio', true);
  for (const [n, v] of [['Mancuernas', '2.5 kg'], ['Barra Z', '3 kg'], ['Poleas', '3 kg'], ['Máquinas', '3 kg'], ['Lastre', '3 kg']]) { await toca('Más: ' + n); assert.equal(await paso(n), v); }
  await toca('Máquina de calf raise'); await p.waitForTimeout(200); await p.reload(); await titulo('Tu gimnasio');
  assert.equal(await paso('Mancuernas'), '2.5 kg'); assert.equal(await boton('Máquina de calf raise').getAttribute('aria-pressed'), 'false');
  await toca('Máquina de calf raise'); for (const n of ['Mancuernas', 'Barra Z', 'Poleas', 'Máquinas', 'Lastre']) await toca('Menos: ' + n);
  await toca('Volver');

  await toca('Empezar día A'); await titulo('Antes de empezar');
  await toca('Barra Z', true); await p.getByText(/Curl con barra Z pasa a/).waitFor(); await toca('Barra Z', true);
  await toca('Energía, 4 de 5'); await toca('Más: Dormiste');
  await captura('antes', true);
  await toca('Empezar', true); await titulo('Press banca');
  assert.equal(await paso('peso'), '60');
  await captura('registrar');
  await toca('Más: peso'); assert.equal(await paso('peso'), '62.5');
  await p.getByLabel('Más: peso').click({ delay: 1200 });
  assert.ok(Number(await paso('peso')) > 70, 'mantener presionado avanza más rápido');
  for (let i = 0; Number(await paso('peso')) > 75 && i < 40; i++) await toca('Menos: peso');
  assert.equal(await paso('peso'), '75');
  await toca('Más datos'); await toca('Hombro', true); await p.getByLabel('Nota').fill('Agarre, más cerrado'); await captura('mas-datos'); await toca('Listo', true);
  await serie(); await p.getByText('Guardada: 75 kg × 5, RIR 2').waitFor();
  await captura('descanso');
  paso1('registra una serie en 2 toques y ajusta el peso');

  // Se cierra la app de golpe, a media serie.
  await sigue(); await toca('Más: peso'); const antes = await paso('peso'); assert.equal(antes, '70');
  await p.waitForTimeout(200);
  await ctx.close(); ctx = await abrir(); await ctx.setOffline(true); await pagina();
  await p.goto(URL); await titulo('Dejaste a medias el día A'); await captura('a-medias');
  await toca('Seguir día A'); await titulo('Press banca'); assert.equal(await paso('peso'), antes);
  paso1('cerrar la app a la mitad no pierde nada');

  // Ir a otro ejercicio y regresar.
  await toca(/Ver los ejercicios/); await captura('lista'); await toca(/Hip thrust/);
  await titulo('Hip thrust en máquina'); await toca(/Volver a press banca/); await titulo('Press banca'); assert.equal(await paso('peso'), antes);
  paso1('al regresar conserva el peso');
  await serie(); await sigue(); await serie(); await captura('descanso-ultima'); await sigue();

  await titulo('Remo con apoyo en el pecho');
  await toca('Sustituir', true); await toca('Está ocupado', true); await captura('sustituir'); await toca('Remo en polea', true); await titulo('Remo en polea');
  await serie(); await sigue(); await serie(); await sigue();

  await titulo('Sentadilla');
  await toca('Cambiar series'); await toca('Más: series'); await toca('Más: series'); await toca('Quiero más volumen'); await captura('series'); await toca('Listo', true);
  for (let i = 0; i < 4; i++) { await serie(3); await sigue(); }

  await titulo('Curl con barra Z'); await serie(); await p.getByText(/Bíceps descansa mientras/).waitFor(); await captura('alternar'); await sigue();
  await titulo('Skull crusher'); await serie();
  // El botón Atrás de Android cierra la ventana, no la pantalla.
  await toca(/Ver los ejercicios/); await p.getByRole('dialog').waitFor(); await p.goBack(); await p.getByRole('dialog').waitFor({ state: 'detached' });
  await p.getByText('Descansa', { exact: true }).waitFor();
  await sigue(); await serie(); await sigue(); await serie(); await sigue();

  await titulo('Hip thrust en máquina');
  await toca('Omitir', true); await toca('No tengo tiempo'); await captura('omitir'); await toca('Omitir hoy');
  await titulo('Día A terminado');
  await toca('Agregar ejercicio'); await p.getByLabel('Ejercicio', { exact: true }).selectOption({ label: 'Dominadas' });
  await toca('Más: Series'); await captura('agregar'); await toca('Guardar 4 series');
  await captura('fin');
  await toca('Cerrar la sesión'); await p.getByText('Tu volumen de la semana').waitFor();
  await toca('Pesadez mental 3 de 5'); await p.getByLabel('Nota de la sesión').fill('Buena sesión, "sin prisa"');
  await toca(/Press banca/); await p.getByLabel('Repeticiones, serie 3').fill('7'); await captura('cierre', true);

  // Menú de compartir simulado: el real solo existe en el teléfono.
  await p.evaluate(() => {
    navigator.canShare = (d) => d.files.length === 5;
    navigator.share = async (d) => { window.enviados = await Promise.all(d.files.map(async (f) => [f.name, new TextDecoder('utf-8', { ignoreBOM: true }).decode(await f.arrayBuffer())])); };
  });
  await toca('Guardar y compartir CSV'); await p.getByText('En el menú del teléfono elige Drive').waitFor(); await captura('compartir');
  await p.getByRole('dialog').getByRole('button', { name: 'Compartir', exact: true }).click();
  await p.getByText(/Revisa en Drive/).waitFor();
  const archivos = Object.fromEntries(await p.evaluate(() => window.enviados));
  const nombre = (n) => Object.keys(archivos).find((k) => k.startsWith(n + '_'));
  const ej = archivos[nombre('ejercicios_sesion')], se = archivos[nombre('series')];
  for (const t of [',remo-apoyo,remo-polea,2,2,sustituido,Está ocupado', ',sentadilla,sentadilla,2,4,completo,Quiero más volumen', ',hip-thrust,,1,0,omitido,No tengo tiempo', ',,dominadas,0,4,agregado,Agregado al final']) assert.ok(ej.includes(t), `falta ${t}\n${ej}`);
  assert.ok(se.startsWith('\uFEFFfecha,')); assert.ok(se.includes('"Agarre, más cerrado"')); assert.equal(se.trim().split('\r\n').length, 18);
  assert.match(nombre('medidas'), /^medidas_\d{4}-\d\d-\d\d\.csv$/);
  paso1('los CSV muestran agregar, sustituir, una más y omitir con su motivo');
  const bajados = []; p.on('download', (d) => bajados.push(d.suggestedFilename()));
  await toca('Descargar en el teléfono'); await p.getByText(/Descargué 5/).waitFor(); await p.waitForTimeout(300);
  assert.equal(bajados.length, 5);
  await p.getByRole('dialog').getByRole('button', { name: 'Cerrar' }).click();
  await toca('Listo', true); await titulo('Hoy toca el día B'); await p.getByText('Todo respaldado.').waitFor();
  await captura('inicio-despues', true);

  // Saltar y recuperar un día.
  await toca('Saltar el día B'); await p.getByRole('dialog').getByRole('button', { name: 'Saltar el día B' }).click(); await titulo('Hoy toca el día C');
  await p.getByRole('button', { name: /Día B, semana 1/ }).click(); await toca('Recuperar este día'); await titulo('Hoy toca el día B');
  // Sesión vacía: se descarta y el día sigue pendiente.
  await toca('Empezar día B'); await toca('Empezar', true); await titulo('Sentadilla'); await toca('Terminar', true); await captura('terminar'); await toca('Descartar: no hice ninguna serie');
  await titulo('Hoy toca el día B');
  // Una sesión cerrada se puede corregir y pide otro respaldo.
  await p.getByRole('button', { name: /Día A, semana 1/ }).click(); await toca(/Press banca/); await p.getByLabel('Kilos, serie 1').fill('77.5'); await toca('Listo', true);
  await p.getByText('Hay 1 sesión sin respaldar').waitFor();
  await p.getByRole('button', { name: /Día A, semana 1/ }).click();
  p.once('dialog', (d) => d.accept());
  await toca('Borrar esta sesión'); await titulo('Hoy toca el día A'); await p.getByText('Aquí aparecerán tus sesiones').waitFor();
  paso1('saltar, recuperar, descartar, corregir y borrar');
  assert.deepEqual(errores, []);
  console.log('Todo bien. Capturas en pruebas/capturas/');
} catch (e) {
  await p?.screenshot({ path: 'pruebas/capturas/error.png' }).catch(() => {});
  console.error('✗', e.message, errores);
  process.exitCode = 1;
} finally {
  await ctx.close().catch(() => {});
  servidor?.kill();
  await rm(perfil, { recursive: true, force: true }).catch(() => {});
}
