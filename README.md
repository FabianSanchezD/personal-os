# Fabian OS

Sistema personal: tareas, planner con Google Calendar, hábitos con rachas, metas, fitness, aprendizaje, logros, cuentas regresivas, portafolio y noticias. App de Mac y de teléfono sobre un mismo servidor.

| Pieza | Qué es |
|---|---|
| Servidor | Un binario en Rust con SQLite y la web adentro. Menos de 10 MB de RAM. En Railway, con volumen en `/data`. |
| Mac | `/Applications/Fabian OS.app`, Swift con WKWebView, 3 MB. Avisos nativos. |
| Teléfono | La misma web instalada: abrirla en Safari, Compartir > Agregar a inicio. Avisos push. |

## Uso diario

- La app de Mac usa el servidor que diga su menú **Servidor...**: la nube, o "Esta Mac" para correr todo local (con otra base de datos).
- Contraseña inicial de la nube: `security find-generic-password -s fabian-os -w | pbcopy` la copia. Se cambia en Ajustes; si la cambias, actualiza también el Llavero para que `scripts/os.sh` siga funcionando.
- Funciona sin conexión: los cambios se guardan en el dispositivo y se envían al volver.
- Copia de seguridad: Ajustes > Descargar copia, o `scripts/os.sh backup copia.db`. Se restaura en Ajustes.

## Cambiar el código

```bash
npm run build            # genera ./fabian-os (necesita Node y Rust)
npm run check && npm test
sh desktop/build.sh      # arma desktop/build/Fabian OS.app
ditto "desktop/build/Fabian OS.app" "/Applications/Fabian OS.app"
railway up --service fabian-os   # publica el servidor y la web
```

Variables del servidor: `OS_HOST` (dominio público; activa la contraseña), `OS_PASSWORD` (inicial), `PORT`, `PORTFOLIO_DATA_DIR`. Sin `OS_HOST` solo escucha en esta computadora, en el puerto 48620.

## Rachas

Reglas de Hábitos atómicos (`web/src/lib/streak.ts`): faltar un día no rompe la racha, el segundo avisa y el tercero seguido la termina. Solo cuentan los días programados.

## Google Calendar

Solo lectura, con la dirección secreta iCal de cada calendario (Ajustes). Se guarda en el servidor y nunca se muestra. Google puede tardar en reflejar cambios recientes.

El formato iCal no trae los colores de los eventos. Se eligen al abrir un evento en el Planner y valen para todas sus repeticiones; sin elegir, se usa el color del calendario.

## Portafolio

- **Perfiles** (ej. Fabian Sanchez) con **subportafolios** (Personal, Oppia, Fondo de Emergencia). Se crean, renombran y borran desde la barra lateral.
- **Tipos de posición**
  - Crypto spot y acciones: cantidad x precio, PnL en USD.
  - Perpetuo lineal (BTC/USDT, BTC/USDC): tamaño en la moneda base, PnL en el stablecoin.
  - Perpetuo inverso / coin-margined (BTC/BTC): tamaño en contratos USD, PnL en BTC (`tamaño x (1/entrada - 1/precio)`), también mostrado en USD.
  - Margen = nocional / leverage. Precio de liquidación estimado con 0.5% de margen de mantenimiento (aproximado, cada exchange difiere).
- **PnL guardado** en SQLite (`portfolio.db`):
  - Cerrar una posición (total o parcial) registra el PnL realizado, con comisiones, en `pnl_events`. Borrar una posición no borra su PnL realizado.
  - Cada hora que el servidor está corriendo, aunque no haya navegador abierto, se guarda un snapshot por subportafolio (valor, PnL abierto y realizado) para la gráfica de historial.
- **Ocultar montos**: el ojo junto a "Patrimonio" tapa saldos, cantidades y PnL en toda la app, y se recuerda en ese navegador. Quedan visibles precios, porcentajes y los formularios que abras.
- **Precios**: Binance, con respaldo de Coinbase y Kraken para crypto; Yahoo Finance para acciones. Se refrescan cada 20 s.
- **Noticias**: el servidor revisa feeds RSS cada 15 min (`server/src/news.rs`) y guarda 30 días en SQLite. El orden (`server/src/rank.rs`) suma medio, palabras que mueven el mercado, cuántos medios cubren la historia y si toca un activo tuyo; baja con la antigüedad.
- **Iconos**: se descargan una vez a la carpeta de datos. Sin logo disponible se muestran las letras del ticker.
- **Gráfico por activo**: clic en una fila. Binance o Coinbase para crypto, Yahoo Finance para acciones.
