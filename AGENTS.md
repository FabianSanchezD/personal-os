# Estructura

- `server/`: servidor en Rust. API, sincronización, avisos, calendario, noticias y la web embebida en un solo binario. Objetivo: menos de 15 MB de RAM; mide con `footprint $(pgrep fabian-os)` antes de agregar dependencias.
- `web/`: React + Tailwind, empaquetado con esbuild. No usa Next.js. Es también la app del teléfono (PWA).
- `desktop/`: app de Mac en Swift (AppKit + WKWebView). `sh desktop/build.sh` la arma con `./fabian-os` adentro.
- `web/src/lib/pnl.ts` y `server/src/state.rs` tienen las mismas fórmulas de PnL (la web las usa para vistas previas). Cambia ambas.
- `npm run build` genera `./fabian-os` y borra los restos de compilación. `npm run check` y `npm test` validan.
- Los datos viven en `~/Library/Application Support/Fabian OS` (o en `PORTFOLIO_DATA_DIR`; `/data` en la nube). Nunca en git.

# Datos personales (tareas, hábitos, metas, rutinas...)

Todo lo que no es portafolio, noticias ni calendario es un "item": `{k: tipo, i: id, d: campos}`. Los tipos y campos están en `web/src/lib/os.ts`; el servidor (`server/src/items.rs`) no los conoce. La web los lee con `useItems(tipo)` y escribe con `create`, `patch`, `upsert` y `remove` (`web/src/lib/store.ts`), que funcionan sin conexión y sincronizan solos. Para agregar una sección basta un tipo nuevo en `os.ts`, una vista en `web/src/views` y su línea en `NAV` (`web/src/components/Shell.tsx`).

`web/src/lib/reminders.ts` es el único lugar que decide qué avisar: calcula 14 días y los manda a la app de Mac (avisos nativos) y al servidor (push al teléfono).

## Agregar rutinas de ejercicio

Si Fabian pasa rutinas en texto, puede pegarlas él en Fitness > Pegar rutina, o agrégalas tú (usa el servidor que tenga configurado la app):

```bash
scripts/os.sh list routine
scripts/os.sh put routine empuje '{"name":"Empuje","order":1,"exercises":[{"ex":"press-banca","sets":4,"reps":"6-8","kg":70,"rest":150}]}'
```

`ex` es un id de `web/src/lib/exercises.ts`. Si no existe, crea antes el ejercicio: `scripts/os.sh put exercise mi-ejercicio '{"name":"...","muscle":"espalda","type":"weight"}'`.

# Diseño

Colores solo con las variables de `web/src/app.css` (tema claro y oscuro). Sin degradados, brillos ni emojis; el color significa algo. Cada vista debe funcionar a 1440x900 y a 390x844.
