# Entrenamiento

PWA en español de México para registrar entrenamientos en Android con Chrome. Sin servidor. El dueño está aprendiendo a programar: explica las decisiones importantes en dos o tres frases.

Las instrucciones completas y el diseño aprobado están fuera del repositorio, en `../Instrucciones.md` y `../diseno/`. **El repositorio es público: nunca subas marcas, medidas, registros ni datos personales, tampoco en pruebas.**

## Comandos

- `npm run dev`: abre la app en la computadora.
- `npm test`: pruebas del motor y del guardado.
- `npm run build`: revisa tipos y construye `dist/`.
- `npm run e2e`: recorre `dist/` en Chrome sin internet y deja capturas en `pruebas/capturas/`. Corre antes `npm run build`. Con `URL_APP=https://...` prueba la versión publicada.
- `npm run ventanas`: con `npm run preview` abierto, prueba dos ventanas a la vez y el paso a segundo plano.
- `npm run progreso`: con `npm run preview` abierto, prueba gráficas, datos inventados, catálogo y gimnasio.
- `npm run planear`: con `npm run preview` abierto, prueba "el resto del bloque", la edición del plan y el cambio de reparto.
- `npm run variantes`: con `npm run preview` abierto, prueba escribir el peso y elegir barra, mancuernas o máquina.
- Las pruebas de navegador se corren de dos en dos: con cinco Chrome a la vez las páginas no alcanzan a cargar.
- Publicar: subir a `main`. GitHub Actions prueba, construye y publica en Pages.

## Estructura

- `src/config/`: `reglas.json` (todos los números), `plan.json` (los 9 bloques), `repartos.json` (las recetas de torso, pierna, full) y `catalogo.json` (ejercicios, equipo, discos).
- `src/motor/`: funciones puras, sin pantallas ni base de datos. `sesion.ts` tiene todo lo que puede pasar en una sesión (`reducir`), `objetivos.ts` los pesos, `plan.ts` la posición en el año, `discos.ts`, `volumen.ts`, `semana.ts`, `sustitutos.ts`, `variantes.ts` (barra, mancuernas o máquina), `csv.ts`, `progreso.ts` (lo que muestran las gráficas), `planear.ts` (todos los cambios al plan).
- `src/datos/`: Dexie (`db.ts`), datos iniciales (`semilla.ts`), lecturas y escrituras (`consultas.ts`) y el hook que guarda cada cambio (`usarSesion.ts`).
- `src/pantallas/` y `src/componentes/`: interfaz.

## Decisiones

- **La semana avanza por sesiones, no por calendario.** `posicionActual` busca la primera semana con días sin hacer ni saltar. Las fechas de los bloques son estimadas.
- **Cada sesión guarda una copia del plan y del ejercicio.** Editar el plan o el catálogo no cambia el historial.
- **Un cambio en la sesión = una acción de `reducir` + una transacción** con solo las filas que cambiaron.
- **Series:** semana 1 a dos tercios; desde la semana 5 suben de una en una hasta el final previsto, con aviso que se puede rechazar (tabla `recomendaciones`, id `subida:<bloque>`); la última semana de bloques de 5 o más es descarga.
- **Peso sugerido:** sale de la última sesión con el mismo rango de repeticiones, sin contar descargas. Si no hay, se estima con otra sesión del ejercicio o con el 80 % de las marcas. Las marcas se escriben en la app.
- **RIR de 0 a 4.** No hay regla para RIR mayor de 4: el dueño entrena cerca de 2.
- **Accesorios en bloques de fuerza:** RIR 2. Las instrucciones no lo definen; está en `reglas.json`.
- **Barra Z:** se anota el peso total hasta que se escriba cuánto pesa la barra.
- **No hay avisos médicos ni de mareo:** el dueño pidió no incluirlos. Tampoco hay series de calentamiento.
- **CSV:** los rangos van como "8 a 10" porque Excel convierte "8-10" en fecha. Un día saltado sale en `sesiones.csv` con la nota "Día saltado". Las sesiones abiertas no se exportan.
- **Nunca pantalla en blanco:** `Resguardo` atrapa errores, `Esperando` explica cuando la base no responde y `vigilar` avisa si algo tarda en guardarse. Al pasar a segundo plano la app suelta la base, porque una ventana congelada bloquea a las demás (causa probable de la pantalla en blanco del 27 dic 2026: se reprodujo en computadora, no se confirmó en el teléfono).
- **Datos inventados:** viven en otra base (`entrenamiento-prueba`), se eligen con una marca en `sessionStorage` y se borran al salir. Ahí no se puede entrenar y los CSV salen con `INVENTADO_`. `inventados.ts` usa el motor real y siempre da lo mismo.
- **Progreso no recomienda nada**, solo muestra. Un cambio menor a 4 % de 1RM es ruido; las repeticiones con el mismo peso suman el RIR; no se cuentan descargas ni se mezclan series alternadas con normales.
- **Gimnasio:** cada cambio es una función que se aplica al gimnasio y también a la sesión abierta (`cambiarGimnasio`).
- **Catálogo:** si un ejercicio ya tiene registros no se cambia con qué se hace ni cómo se mide. Solo se borran los propios que no están en el plan.
- **Editar el plan nunca cambia el pasado.** Cada día guarda sus recetas anteriores (`previas`, `desde`, `hasta`). Para saber qué toca en una semana usa siempre `diasDe` o `ejerciciosDelDia`, nunca `bloque.dias`. Un cambio vale desde la primera semana sin hacer de ese día.
- **"El resto del bloque"** se marca en la sesión y se aplica al cerrarla, con las series que de verdad hiciste y en la misma transacción. La descarga conserva sus series y el final previsto sigue siendo el tope.
- **Guardar el plan** pasa por `guardarPlan`, que conserva el anterior; se puede deshacer hasta la siguiente sesión. Los avisos de volumen informan, no impiden.
- **Reparto (full body o torso, pierna, full):** a prueba en el bloque 1; el dueño decide después de dos semanas. Cada versión de un día lleva `reparto` (sin él es full body) y el bloque guarda en `guardados` el que no está en uso, con sus ajustes. `cambiarReparto` empieza en la primera semana sin sesiones, para no mezclar dos. La receta nueva se lee de `repartos.json` al cambiar, no de la semilla: así llega a teléfonos con datos. Mismo volumen semanal que full body (hay prueba). `sesiones.csv` lleva `reparto` al final.
- **Variantes:** barra, mancuernas y máquina son ejercicios distintos del catálogo con la misma `familia`, para no mezclar sus pesos. Para saber si se hizo lo del plan usa `comoPlan`, no compares ids. Empieza la última que usaste, si no `primera` y si no la del plan (`varianteInicial`); dos ejercicios del mismo día nunca salen iguales. Cambiar a la mitad parte la fila en dos con el mismo `partido`, y ahí no se ofrece "el resto del bloque". Press banca y sentadilla solo con barra, y Smith solo en shrugs: lo pidió el dueño.
- **Peso escrito:** todo en kilos, sin libras (lo decidió el dueño). Un peso que no sale con − y + se guarda con `escrito` y se vuelve a sugerir sin redondear; en descarga sí se redondea.
- **Cerrar una ventana y cambiar de pantalla:** usa `trasCerrar`. Cerrar da un "atrás" que tarda, y sin esperar te regresa a la pantalla anterior.
- **Migraciones:** nunca edites una versión publicada en `db.ts` (van dos); agrega la siguiente con su `upgrade`. `version(2)` agregó las variantes.
- **Versiones nuevas:** la app pregunta antes de actualizarse, y nunca durante una sesión.

## Fases

1. Entrenar: hecha. 2. Progreso, volumen detallado, inventario de discos y catálogo editable: hecha. 3. Plan editable: hecha. 4. Entrenador, con una regla extra que pidió el dueño: si termina bien la semana 1, ofrecer avanzar más rápido desde la 2. 5. Importación y copias JSON.
