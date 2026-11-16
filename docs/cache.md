# Estrategia de caché

Regla de fondo: **solo se cachea lo que casi nunca cambia y se lee en casi todas las peticiones**. Todo lo
que cambia con el trabajo diario de la escuela se lee siempre de PostgreSQL, que es la única fuente de verdad.

## Qué se guarda hoy (memoria del proceso, `MemoryCache`)

| Clave | Contenido | Quién lo lee | Caduca | Se invalida antes cuando… |
|---|---|---|---|---|
| `institution:<id>:profile` | Institución + perfil del país mezclado con sus ajustes, ya validado | asistencia, notas, conducta, años lectivos, grados, `/auth/me`, inicio de sesión | 10 min | `CountryConfigService.invalidateInstitution(id)` (al cambiar ajustes de la institución) |
| `institution:<id>:engine` | Motor de calificaciones construido con ese perfil | libro de calificaciones, entregas, cierre de periodo, boletín | 10 min | lo mismo (comparte prefijo) |
| `country-configs:active` | Perfiles de país activos | alta de instituciones | 10 min | `CountryConfigService.invalidateAll()` (al cambiar un perfil de país) |

- **Por qué 10 minutos:** hoy esos datos solo cambian con el seed o SQL a mano, que la API no ve. La caducidad
  acota cuánto puede durar un dato viejo en ese caso; reiniciar la API lo limpia al instante.
- **Objetos congelados:** lo guardado se comparte entre peticiones, así que se congela (`deepFreeze`); si algún
  código intentara modificarlo, fallaría en vez de corromper la copia de todos.
- **Carga compartida:** si llegan varias peticiones a la vez con la caché vacía, se hace una sola consulta.
- **Tamaño acotado:** 5.000 entradas como máximo (cada institución usa 2); se descarta la usada hace más tiempo.

## Qué NO se cachea, a propósito

| Dato | Motivo |
|---|---|
| Usuario, estado (activo/suspendido), roles | Una suspensión debe surtir efecto en la siguiente petición |
| Sesiones (refresh tokens) | La rotación y la revocación necesitan la base, con transacción |
| Notas, promedios, boletín, libro de calificaciones | Cambian con cada nota; ya se guardan calculados en `period_grades` y responden en 3–9 ms |
| Asistencia, justificativos, tareas, entregas | Cambian durante la jornada y los ven varias personas a la vez |
| Año lectivo y periodos | Cerrar un periodo bloquea las notas: tiene que verse al momento en todas las instancias |
| Biblioteca (qué libros ve cada uno) | Depende de matrículas y carga docente, que cambian; la consulta tarda ~4 ms |

## Memoria o Redis

- **Memoria del proceso (lo que hay):** sin red, sin servidor extra, lectura en microsegundos. Sirve mientras la
  API corra en **una sola instancia**, como hoy.
- **Redis (cuando haya 2 o más instancias detrás de un balanceador):** no para guardar más datos, sino para
  **avisar a todas las instancias** de que borren su copia. Al cambiar los ajustes de una institución, la
  instancia que hizo el cambio publica `invalidate institution:<id>:` en un canal Redis (pub/sub) y cada
  instancia llama a `deletePrefix`. Sin eso, las demás servirían el perfil viejo hasta 10 minutos.
- Otros usos de Redis que tendrían sentido en ese momento: límite de intentos de inicio de sesión compartido
  entre instancias, y colas de trabajos (boletines en PDF, importaciones CSV). Las sesiones siguen en PostgreSQL.

## Medición (benchmark: 10 escuelas, 20.000 usuarios, ~2 millones de filas)

- Consultas totales en la batería de 21 endpoints × 28 llamadas: 8.010 → 7.609 (−5 %).
- `/auth/me`: 5,1 → 3,5 ms. Hoja de asistencia: 3,5 → 3,0 ms. Libro de calificaciones: 9,0 → 8,7 ms.
- El resto, sin cambio apreciable: ya no recalculaban nada costoso.
