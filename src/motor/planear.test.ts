import { describe, expect, it } from 'vitest';
import { inventar } from '../datos/inventados';
import { bloques, ejercicios, prioridades, sesionesPlaneadas } from '../datos/semilla';
import { diasDe, faseDe, posicionActual, seriesDe, seriesDelDia } from './plan';
import { aplicarEdicion, avisosDeVolumen, borrar, comparar, duplicar, edicionDe, errorDe, metasDe, mover, primeroLibre, rangoSemanas, semanaLibre, seriesAlResto, volumenDeSemana, type Edicion } from './planear';
import { historialVolumen } from './progreso';
import type { BloqueCompleto, Nivel } from './tipos';

// Congelado: si una función intenta cambiar el plan que recibe, la prueba falla.
const congelar = <T,>(x: T): T => { if (x && typeof x === 'object') { Object.values(x).forEach(congelar); Object.freeze(x); } return x; };
const plan: BloqueCompleto[] = congelar(bloques.map((b) => ({
  ...b, dias: sesionesPlaneadas.filter((d) => d.bloqueId === b.id),
  prioridades: Object.fromEntries(prioridades.filter((p) => p.bloqueId === b.id).map((p) => [p.musculo, p.nivel])) as Record<string, Nivel>
})));
const cat = new Map(ejercicios.map((e) => [e.id, e]));
const semanasDe = (b: BloqueCompleto, dia: string, id: string) => Array.from({ length: b.semanas }, (_, i) => {
  const e = diasDe(b, i + 1).find((d) => d.dia === dia)?.ejercicios.find((x) => x.ejercicioId === id);
  return e ? seriesDe(e, b, i + 1) : 0;
});
const resto = (b: BloqueCompleto, dia: string, id: string, desde: number, n: number, sinSubida = false) => {
  const r = seriesAlResto(b, dia, id, desde, n, sinSubida);
  if (r?.tipo !== 'cambio') throw new Error('sin cambio');
  return r;
};

describe('el resto del bloque', () => {
  it('hip thrust: 3 desde la semana 3, con la misma descarga y los mismos otros bloques', () => {
    const [b] = plan;
    expect(semanasDe(b, 'A', 'hip-thrust')).toEqual([1, 2, 2, 2, 2, 2, 2, 1]);
    const r = resto(b, 'A', 'hip-thrust', 3, 3);
    expect(semanasDe(r.bloque, 'A', 'hip-thrust')).toEqual([1, 2, 3, 3, 3, 3, 3, 1]);
    expect([r.desde, r.hasta, r.antes, r.series, r.descarga]).toEqual([3, 7, 2, 3, 1]);
    expect([volumenDeSemana(b, 3, cat)['glúteos'], volumenDeSemana(r.bloque, 3, cat)['glúteos']]).toEqual([6.5, 7.5]);
  });
  it('si el plan ya pide eso, no cambia nada', () => {
    expect(seriesAlResto(plan[0], 'A', 'hip-thrust', 2, 2)).toEqual({ tipo: 'igual', desde: 2, series: 2 });
  });
  it('llegar antes al final previsto no suma otra serie en la semana 5', () => {
    expect(semanasDe(plan[0], 'A', 'curl-barra-z')).toEqual([2, 3, 3, 3, 4, 4, 4, 2]);
    expect(semanasDe(resto(plan[0], 'A', 'curl-barra-z', 3, 4).bloque, 'A', 'curl-barra-z')).toEqual([2, 3, 4, 4, 4, 4, 4, 2]);
    // De 3 a 5: con 4 desde la semana 2 todavía sube a 5.
    expect(semanasDe(resto(plan[1], 'A', 'pajaros', 2, 4).bloque, 'A', 'pajaros')).toEqual([3, 4, 4, 4, 5, 5, 5, 3]);
  });
  it('bajar se queda abajo, y dos cambios seguidos respetan cada semana', () => {
    const uno = resto(plan[1], 'A', 'pajaros', 3, 2).bloque;
    expect(semanasDe(uno, 'A', 'pajaros')).toEqual([3, 3, 2, 2, 2, 2, 2, 3]);
    expect(semanasDe(resto(uno, 'A', 'pajaros', 5, 4).bloque, 'A', 'pajaros')).toEqual([3, 3, 2, 2, 4, 4, 4, 3]);
  });
  it('no se ofrece cuando solo queda la descarga, y respeta "quedarme igual"', () => {
    expect(seriesAlResto(plan[0], 'A', 'hip-thrust', 8, 3)).toBeNull();
    const r = resto(plan[1], 'A', 'pajaros', 6, 4, true);
    expect(r.antes).toBe(3);
  });
});

describe('editar sin cambiar el pasado', () => {
  // 14 semanas inventadas: terminó el bloque 1 y va en la semana 6 del 2, con A y B hechos y C pendiente.
  const d = inventar(plan, ejercicios, '2027-06-01');
  const sesiones = d.sesiones.map((s) => s.sesion);
  const actual = posicionActual(plan, sesiones)!;
  const historia = (p: BloqueCompleto[]) => historialVolumen(p, d.sesiones, cat, new Set());
  const editar = (f: (e: Edicion) => Edicion) => plan.map((b) => (b.id === actual.bloque.id ? aplicarEdicion(b, f(edicionDe(b)), sesiones, actual.semana) : b));

  it('la posición inventada es la esperada', () => {
    expect([actual.bloque.orden, actual.semana, actual.pendientes]).toEqual([2, 6, ['C']]);
    expect([semanaLibre(sesiones, 'bloque-2', 'A'), semanaLibre(sesiones, 'bloque-2', 'C')]).toEqual([7, 6]);
  });
  it('abrir y guardar sin cambios deja el plan idéntico', () => expect(editar((e) => e)).toEqual(plan));

  const casos: Record<string, (e: Edicion) => Edicion> = {
    'cambiar series y ejercicios': (e) => ({ ...e, dias: e.dias.map((x) => ({ ...x, ejercicios: x.ejercicios.slice(1).map((y) => ({ ...y, seriesInicio: 6, seriesFin: 7 })) })) }),
    'agregar un día': (e) => ({ ...e, dias: [...e.dias, { dia: 'D', ejercicios: e.dias[0].ejercicios }] }),
    'quitar un día ya hecho esta semana': (e) => ({ ...e, dias: e.dias.filter((x) => x.dia !== 'A') }),
    'alargar': (e) => ({ ...e, semanas: 11 }),
    'acortar': (e) => ({ ...e, semanas: 7 }),
    'todo junto': (e) => ({ ...e, tipo: 'fuerza', semanas: 9, dias: [{ dia: 'B', ejercicios: e.dias[2].ejercicios }, { dia: 'E', ejercicios: e.dias[0].ejercicios }] })
  };
  for (const [nombre, f] of Object.entries(casos)) {
    it(`${nombre}: las semanas hechas quedan iguales`, () => {
      const nuevo = editar(f), [a, b] = [historia(plan), historia(nuevo)];
      expect(nuevo).not.toEqual(plan);
      expect(b.slice(0, 13).map((w) => [w.semana, w.plan, w.hecho, w.dias])).toEqual(a.slice(0, 13).map((w) => [w.semana, w.plan, w.hecho, w.dias]));
      for (const s of sesiones) {
        const [x, y] = [plan, nuevo].map((p) => p.find((q) => q.id === s.bloqueId)!);
        expect([seriesDelDia(y, s.dia, s.semana), faseDe(y, s.semana)]).toEqual([seriesDelDia(x, s.dia, s.semana), faseDe(x, s.semana)]);
      }
      const p = posicionActual(nuevo, sesiones)!;
      expect(p.bloque.id).toBe('bloque-2');
      expect(p.semana).toBeGreaterThanOrEqual(6);
    });
  }
  it('un día nuevo se pide desde esta semana y uno quitado deja de pedirse', () => {
    expect(posicionActual(editar(casos['agregar un día']), sesiones)).toMatchObject({ semana: 6, pendientes: ['C', 'D'] });
    const sinC = editar((e) => ({ ...e, dias: e.dias.filter((x) => x.dia !== 'C') }));
    expect(posicionActual(sinC, sesiones)).toMatchObject({ semana: 7, pendientes: ['A', 'B'] });
  });
  it('quitar un día y agregarlo otra vez no lo duplica', () => {
    const b = editar((e) => ({ ...e, dias: e.dias.filter((x) => x.dia !== 'A') }))[1];
    const otra = aplicarEdicion(b, { ...edicionDe(b), dias: [...edicionDe(b).dias, { dia: 'A', ejercicios: plan[1].dias[1].ejercicios }] }, sesiones, 6);
    for (let w = 1; w <= 8; w++) expect(diasDe(otra, w).filter((x) => x.dia === 'A').length).toBe(1);
    expect(new Set(otra.dias.map((x) => x.id)).size).toBe(otra.dias.length);
  });
  it('la duración no puede convertir en descarga una semana ya hecha', () => {
    expect(rangoSemanas(plan[1], sesiones)).toEqual([7, 16]);
    expect(rangoSemanas(plan[0], sesiones)).toEqual([8, 8]);
    expect(rangoSemanas(plan[4], sesiones)).toEqual([1, 16]);
  });
  it('mueve, duplica y borra solo lo que no has empezado', () => {
    const nombres = (p: BloqueCompleto[]) => p.map((b) => b.nombre);
    expect(primeroLibre(plan, sesiones)).toBe(2);
    expect(mover(plan, 'bloque-2', 1, sesiones)).toBe(plan);
    expect(mover(plan, 'bloque-3', -1, sesiones)).toBe(plan);
    expect(mover(plan, 'bloque-9', 1, sesiones)).toBe(plan);
    expect(borrar(plan, 'bloque-1', sesiones)).toBe(plan);
    const m = mover(plan, 'bloque-3', 1, sesiones);
    expect(nombres(m).slice(2, 4)).toEqual(['Puente', 'Fuerza en básicos']);
    expect(m.map((b) => b.orden)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const c = duplicar(plan, 'bloque-1', 'x', sesiones);
    expect(nombres(c).slice(0, 4)).toEqual(['Brazos', 'Hombros y pecho', 'Brazos 2', 'Fuerza en básicos']);
    expect(nombres(duplicar(plan, 'bloque-3', 'y', sesiones))[3]).toBe('Fuerza en básicos 3');
    expect(borrar(plan, 'bloque-4', sesiones)).toHaveLength(8);
    expect(historia(c).slice(0, 14).map((w) => w.plan)).toEqual(historia(plan).map((w) => w.plan));
  });
});

describe('antes y después', () => {
  const editar = (i: number, f: (e: Edicion) => Edicion) => plan.map((b, k) => (k === i ? aplicarEdicion(b, f(edicionDe(b)), []) : b));
  it('el volumen calculado es el que escribiste en el plan', () => { for (const b of plan) expect(metasDe(b, cat)).toEqual(Object.fromEntries(Object.entries(b.metas))); });
  it('dice qué cambia, cuánto volumen queda y cuántas semanas suma', () => {
    const c = comparar(plan, editar(0, (e) => ({
      ...e, semanas: 6, prioridades: { ...e.prioridades, 'glúteos': 'media' },
      dias: e.dias.map((x) => (x.dia === 'A' ? { ...x, ejercicios: x.ejercicios.filter((y) => y.ejercicioId !== 'skull-crusher').map((y) => (y.ejercicioId === 'hip-thrust' ? { ...y, seriesInicio: 3, seriesFin: 3 } : y)) } : x))
    })), cat);
    expect(c.semanas).toEqual([52, 50]);
    expect(c.orden).toBeNull();
    expect(c.bloques[0].lineas).toEqual(['Dura 6 semanas en vez de 8.', 'Prioridad de glúteos: mantener pasa a media.', 'Día A: se quita skull crusher; curl con barra Z ya no se alterna; hip thrust 2 × 8–10 pasa a 3 × 8–10.']);
    expect(c.bloques[0].volumen).toContainEqual({ musculo: 'glúteos', antes: '6.5', ahora: '7.5' });
  });
  it('sin cambios no hay nada que decir', () => expect(comparar(plan, plan, cat)).toEqual({ bloques: [], orden: null, semanas: [52, 52] }));
  it('avisa del exceso nuevo, no del que ya estaba en tu plan', () => {
    expect(avisosDeVolumen(plan[4], plan[4], cat)).toEqual([]);
    const b = editar(0, (e) => ({ ...e, dias: e.dias.map((x) => (x.dia === 'A' ? { ...x, ejercicios: x.ejercicios.map((y) => (y.ejercicioId === 'curl-barra-z' ? { ...y, seriesFin: 8 } : y)) } : x)) }))[0];
    expect(avisosDeVolumen(plan[0], b, cat)[0]).toContain('20.5 series de bíceps');
    expect(errorDe({ ...edicionDe(plan[0]), dias: [{ dia: 'A', ejercicios: [] }] })).toContain('día A');
  });
});
