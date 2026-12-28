import { describe, expect, it } from 'vitest';
import { bloques, ejercicios, prioridades, recetaReparto, sesionesPlaneadas } from '../datos/semilla';
import { nombreDia, repartoCSV } from './formato';
import { diasDe, posicionActual, seriesDe, seriesDelDia, volumenDelDia } from './plan';
import { aplicarEdicion, cambiarReparto, comparar, duplicar, edicionDe, inicioReparto, metasDe, repartoDe, seriesAlResto, volumenDeSemana } from './planear';
import type { BloqueCompleto, Nivel, Sesion } from './tipos';
import { excesos } from './volumen';

const plan: BloqueCompleto[] = bloques.map((b) => ({
  ...b, dias: sesionesPlaneadas.filter((d) => d.bloqueId === b.id),
  prioridades: Object.fromEntries(prioridades.filter((p) => p.bloqueId === b.id).map((p) => [p.musculo, p.nivel])) as Record<string, Nivel>
}));
const cat = new Map(ejercicios.map((e) => [e.id, e]));
const [full] = plan;
const inicial = recetaReparto('bloque-1', 'torso-pierna')!;
const hecha = (dia: string, semana: number, estado: Sesion['estado'] = 'cerrada') => ({ id: `${semana}${dia}`, bloqueId: 'bloque-1', semana, dia, estado, inicio: semana * 1000 });
const semanas = (...n: number[]) => n.flatMap((w) => ['A', 'B', 'C'].map((d) => hecha(d, w)));
const aTorso = (b = full, s: ReturnType<typeof hecha>[] = []) => cambiarReparto(b, 'torso-pierna', s, inicial);
const aFull = (b: BloqueCompleto, s: ReturnType<typeof hecha>[] = []) => cambiarReparto(b, 'full-body', s);
const todas = (b: BloqueCompleto, w: number) => diasDe(b, w).flatMap((d) => d.ejercicios.map((e) => JSON.stringify([e.ejercicioId, e.repsMin, e.repsMax, e.pesada, e.alternaCon, seriesDe(e, b, w)]))).sort();

describe('torso, pierna, full', () => {
  it('pide los mismos ejercicios, series, repeticiones y parejas en las 8 semanas', () => {
    const t = aTorso();
    for (let w = 1; w <= 8; w++) {
      expect(todas(t, w)).toEqual(todas(full, w));
      expect(volumenDeSemana(t, w, cat)).toEqual(volumenDeSemana(full, w, cat));
      for (const { dia } of diasDe(t, w)) expect(excesos(volumenDelDia(t, dia, w, cat))).toEqual([]);
    }
    expect(metasDe(t, cat)).toEqual(metasDe(full, cat));
    expect(['A', 'B', 'C'].map((d) => [seriesDelDia(t, d, 2), seriesDelDia(t, d, 7)])).toEqual([[21, 23], [16, 18], [19, 21]]);
    expect(diasDe(t, 1).map((d) => nombreDia(d.dia, d.reparto))).toEqual(['A, Torso', 'B, Pierna', 'C, Full body']);
    expect([nombreDia('A'), repartoCSV(), repartoCSV('torso-pierna')]).toEqual(['A', 'Full body', 'Torso/pierna/full body']);
  });
  it('ningún día repite un ejercicio', () => {
    for (const d of inicial) expect(new Set(d.ejercicios.map((e) => e.ejercicioId)).size).toBe(d.ejercicios.length);
  });
  it('ir y volver deja el full body idéntico', () => {
    const { guardados, ...b } = aFull(aTorso());
    expect(b).toEqual(full);
    expect(Object.keys(guardados!)).toEqual(['torso-pierna']);
  });
  it('a media semana, espera a la siguiente y no toca lo que falta', () => {
    const s = [hecha('A', 1)], t = aTorso(full, s);
    expect(diasDe(t, 1)).toEqual(diasDe(full, 1));
    expect(diasDe(t, 2)).toEqual(diasDe(aTorso(), 2));
    expect([repartoDe(t), inicioReparto(t), posicionActual([t], s)?.pendientes]).toEqual(['torso-pierna', 2, ['B', 'C']]);
    // También con la sesión todavía abierta.
    expect(inicioReparto(aTorso(full, [hecha('A', 1, 'abierta')]))).toBe(2);
    // Editar un día antes de que empiece el reparto no lo adelanta.
    const ed = edicionDe(t);
    const e = aplicarEdicion(t, { ...ed, dias: [...ed.dias.map((d) => ({ ...d, ejercicios: d.ejercicios.slice(1) })), { dia: 'D', ejercicios: full.dias[0].ejercicios }] }, s, 1);
    expect(diasDe(e, 1)).toEqual(diasDe(full, 1));
    expect(diasDe(e, 2).map((d) => [d.dia, d.reparto])).toEqual(['A', 'B', 'C', 'D'].map((d) => [d, 'torso-pierna']));
    // Arrepentirse antes de empezar deja todo como estaba.
    for (let w = 1; w <= 8; w++) expect(diasDe(aFull(t, s), w)).toEqual(diasDe(full, w));
  });
  it('dos semanas de prueba y de regreso: lo hecho no cambia y sigue la semana 3', () => {
    const s = semanas(1, 2), t = aTorso(), b = aFull(t, s);
    for (const w of [1, 2]) expect(diasDe(b, w)).toEqual(diasDe(t, w));
    for (let w = 3; w <= 8; w++) expect(diasDe(b, w)).toEqual(diasDe(full, w));
    expect(posicionActual([b], s)).toMatchObject({ semana: 3, pendientes: ['A', 'B', 'C'] });
    // Y otra vez a torso, pierna, full en la 4.
    const otra = aTorso(b, semanas(1, 2, 3));
    expect([1, 2, 3, 4, 8].map((w) => diasDe(otra, w)[0].reparto)).toEqual(['torso-pierna', 'torso-pierna', undefined, 'torso-pierna', 'torso-pierna']);
  });
  it('cada reparto conserva sus ajustes, también "el resto del bloque"', () => {
    const conMas = (b: BloqueCompleto, dia: string, id: string, desde: number) => {
      const r = seriesAlResto(b, dia, id, desde, 3);
      if (r?.tipo !== 'cambio') throw new Error('sin cambio');
      return r.bloque;
    };
    const series = (b: BloqueCompleto, dia: string, id: string, w: number) => { const e = diasDe(b, w).find((d) => d.dia === dia)!.ejercicios.find((x) => x.ejercicioId === id)!; return seriesDe(e, b, w); };
    const mio = conMas(full, 'A', 'hip-thrust', 2);
    const t = conMas(aTorso(mio, semanas(1)), 'C', 'shrugs', 3);
    expect([series(t, 'B', 'hip-thrust', 4), series(t, 'C', 'shrugs', 2), series(t, 'C', 'shrugs', 4), repartoDe(t)]).toEqual([2, 2, 3, 'torso-pierna']);
    const b = aFull(t, semanas(1, 2, 3));
    expect([series(b, 'A', 'hip-thrust', 4), series(b, 'B', 'shrugs', 4)]).toEqual([3, 2]);
    expect(series(aTorso(b, semanas(1, 2, 3, 4)), 'C', 'shrugs', 5)).toBe(3);
  });
  it('un día agregado o quitado no se cuela al otro reparto', () => {
    const ed = edicionDe(full), conD = aplicarEdicion(full, { ...ed, dias: [...ed.dias.slice(1), { dia: 'D', ejercicios: full.dias[0].ejercicios }] }, semanas(1), 2);
    const t = aTorso(conD, semanas(1, 2));
    expect([1, 2, 3].map((w) => diasDe(t, w).map((d) => d.dia).sort().join(''))).toEqual(['ABC', 'BCD', 'ABC']);
    const b = aFull(t, semanas(1, 2, 3));
    expect([3, 4].map((w) => diasDe(b, w).map((d) => d.dia).sort().join(''))).toEqual(['ABC', 'BCD']);
    expect(new Set(b.dias.map((d) => d.id)).size).toBe(b.dias.length);
  });
  it('no cambia cuando el bloque ya no tiene semanas libres, ni sin receta', () => {
    expect(aTorso(full, semanas(8))).toBe(full);
    expect(cambiarReparto(full, 'torso-pierna', [])).toBe(full);
    expect(recetaReparto('bloque-2', 'torso-pierna')).toBeUndefined();
  });
  it('el antes y después muestra los días completos', () => {
    const c = comparar([full], [aTorso(full, [hecha('A', 1)])], cat).bloques[0];
    expect(c.lineas[0]).toBe('Reparto: Full body pasa a Torso, pierna, full, desde la semana 2.');
    expect(c.lineas[2]).toContain('Día B, Pierna: sentadilla 3 × 3–5 y 6, peso muerto rumano 3 × 8–10');
    expect([c.lineas.length, c.lineas[4], c.volumen, c.avisos]).toEqual([5, 'Las series por semana de cada músculo quedan igual.', [], []]);
  });
  it('duplicar el bloque copia el reparto y también el guardado', () => {
    const copia = duplicar([aTorso()], 'bloque-1', 'x', [])[1];
    expect(repartoDe(copia)).toBe('torso-pierna');
    expect(diasDe(aFull(copia), 3)).toEqual(diasDe(full, 3));
  });
});
