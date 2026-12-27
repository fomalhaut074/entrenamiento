import { describe, expect, it } from 'vitest';
import { inventar } from '../datos/inventados';
import { bloques, ejercicios, gimnasios, prioridades, sesionesPlaneadas } from '../datos/semilla';
import { pesosPosibles } from './discos';
import { cambio, cambioReps, ejerciciosHechos, historialVolumen, media7, puntos1RM, puntosMedida, repsPorPeso } from './progreso';
import { hechas } from './sesion';
import type { BloqueCompleto, Nivel } from './tipos';

const plan: BloqueCompleto[] = bloques.map((b) => ({
  ...b, dias: sesionesPlaneadas.filter((d) => d.bloqueId === b.id),
  prioridades: Object.fromEntries(prioridades.filter((p) => p.bloqueId === b.id).map((p) => [p.musculo, p.nivel])) as Record<string, Nivel>
}));
const ej = (id: string) => ejercicios.find((e) => e.id === id)!;
const d = inventar(plan, ejercicios, '2027-06-01');

describe('datos inventados', () => {
  it('siempre salen iguales, cubren 14 semanas y terminan ayer', () => {
    const otra = inventar(plan, ejercicios, '2027-06-01');
    expect(otra.sesiones.map((s) => s.series.map((x) => [x.carga, x.cantidad, x.rir]))).toEqual(d.sesiones.map((s) => s.series.map((x) => [x.carga, x.cantidad, x.rir])));
    expect(d.sesiones).toHaveLength(41);
    expect(new Date(d.sesiones.at(-1)!.sesion.inicio).getDate()).toBe(31);
  });
  it('solo usan pesos que se pueden armar', () => {
    for (const s of d.sesiones) for (const e of s.ejercicios) {
      const pesos = pesosPosibles(e.hecho.carga, gimnasios[0]);
      for (const x of s.series.filter((q) => q.ejercicioSesionId === e.id)) expect(pesos).toContain(x.carga);
    }
  });
  it('traen omitidos, sustitutos, agregados, extra y un día saltado', () => {
    const ejs = d.sesiones.flatMap((s) => s.ejercicios.map((e) => ({ e, n: hechas(s, e.id) })));
    expect(d.sesiones.filter((s) => s.sesion.estado === 'saltada')).toHaveLength(1);
    expect(ejs.some((x) => x.n === 0 && x.e.motivo)).toBe(true);
    expect(ejs.some((x) => x.e.planeadoId && x.e.planeadoId !== x.e.hecho.id)).toBe(true);
    expect(ejs.some((x) => x.e.planeadoId === null)).toBe(true);
    expect(ejs.some((x) => x.e.planeadoId && x.n > x.e.seriesPlan)).toBe(true);
  });
});

describe('progreso', () => {
  it('cada punto de 1RM sale de una serie válida y es la mejor de su sesión', () => {
    const p = puntos1RM(d.sesiones, ej('press-banca'));
    expect(p.length).toBeGreaterThan(8);
    for (const { serie: s, valor } of p) {
      expect(s.cantidad).toBeLessThanOrEqual(8);
      expect(s.rir).toBeLessThanOrEqual(3);
      expect(valor).toBeCloseTo(s.carga * (1 + (s.cantidad + s.rir) / 30));
      const hermanas = d.sesiones.find((x) => x.sesion.id === s.sesionId)!.series.filter((x) => x.ejercicioId === 'press-banca' && x.cantidad <= 8 && x.rir <= 3);
      expect(Math.max(...hermanas.map((x) => x.carga * (1 + (x.cantidad + x.rir) / 30)))).toBeCloseTo(valor);
    }
  });
  it('encuentra el progreso que se inventó y no cuenta las descargas', () => {
    const c = cambio(puntos1RM(d.sesiones, ej('press-banca')))!;
    expect(c.parte).toBeGreaterThan(0.03);
    expect(c.parte).toBeLessThan(0.18); // la fuerza inventada sube cerca de 9 % en total
    const descargas = new Set(d.sesiones.filter((s) => s.sesion.fase === 'descarga').map((s) => s.sesion.id));
    expect(descargas.size).toBeGreaterThan(0);
    for (const { ejercicio } of ejerciciosHechos(d.sesiones)) for (const { puntos } of repsPorPeso(d.sesiones, ejercicio)) for (const p of puntos) expect(descargas.has(p.serie.sesionId)).toBe(false);
  });
  it('en dominadas suma el peso corporal', () => {
    const p = puntos1RM(d.sesiones, ej('dominadas'))[0];
    expect(p.valor).toBeCloseTo((p.serie.carga + p.serie.pesoCorporal!) * (1 + (p.serie.cantidad + p.serie.rir) / 30));
  });
  it('menos de 4 % es ruido', () => {
    const p = (valor: number) => ({ fecha: '', valor, serie: null as never, alternado: false });
    expect(cambio([p(100), p(103)])).toMatchObject({ ruido: true });
    expect(cambio([p(100), p(95)])).toMatchObject({ ruido: false });
    expect(cambio([p(100)])).toBeNull();
    expect(cambioReps([p(13), p(14)])).toEqual({ diferencia: 1, ruido: true });
    expect(cambioReps([p(7), p(11)])).toEqual({ diferencia: 4, ruido: false });
    expect(cambioReps([p(11), p(8)])).toEqual({ diferencia: -3, ruido: false });
  });
  it('compara repeticiones con el mismo peso, sumando el RIR', () => {
    const l = repsPorPeso(d.sesiones, ej('elevaciones-laterales'));
    expect(l[0].puntos.length).toBeGreaterThan(2);
    for (const { carga, puntos } of l) for (const p of puntos) expect([p.serie.carga, p.valor]).toEqual([carga, p.serie.cantidad + p.serie.rir]);
  });
  it('el volumen por semana suma lo mismo que sus días y termina donde vas', () => {
    const h = historialVolumen(plan, d.sesiones, new Map(ejercicios.map((e) => [e.id, e])), new Set());
    expect(h).toHaveLength(14);
    expect(h.at(-1)!.enCurso).toBe(true);
    expect([h[0].plan['bíceps'], h[1].plan['bíceps'], h[6].plan['bíceps']]).toEqual([9, 13.5, 16.5]);
    for (const w of h) for (const [m, v] of Object.entries(w.hecho)) expect(w.dias.reduce((n, x) => n + (x.hecho[m] ?? 0), 0)).toBeCloseTo(v);
  });
  it('la media de 7 días solo usa los 7 días anteriores', () => {
    const p = [{ fecha: '2027-01-01', valor: 70 }, { fecha: '2027-01-07', valor: 72 }, { fecha: '2027-01-08', valor: 74 }];
    expect(media7(p).map((x) => x.valor)).toEqual([70, 71, 73]);
    expect(puntosMedida(d.medidas, 'cintura').length).toBeGreaterThan(2);
  });
});
