# Changuito 🛒

Compara Pampers Deluxe / Premium Care en Pañales Online, Bebelli, Carrefour, Jumbo, Disco, Vea, Día, Farmacity, ChangoMás, Farmaplus, Farmaonline y Mercado Libre, ordenado por **precio por unidad**.

## Setup

1. Creá el bot con [@BotFather](https://t.me/BotFather) → `/newbot` → copiá el token.
2. `cp .env.example .env` y completá `TELEGRAM_TOKEN`.
3. `npm install && npm start` (Node 20+).
4. En Telegram: `/id` → poné ese número en `ALLOWED_CHAT_IDS` (y el de tu pareja si querés) y reiniciá.

## Uso

| Comando | Qué hace |
|---|---|
| `/precios` | Busca con los defaults del `.env` |
| `/precios G 72` | Talle G, pack de 72 |
| `/precios XG 0` | Talle XG, cualquier presentación |
| `/buscar toallitas pampers` | Cualquier producto (compara por unidad, kg o litro) |
| `/bebe` | Botones: toallitas, protector solar, repelente, óleo, crema, shampoo y crema Aveno corporal (sin combos) |
| `/historial G` | Mejor precio por pañal de cada día |
| `/alerta G 550` | Avisa en ese chat si el pañal baja a $550 o menos |
| `/alerta` / `/alerta borrar G` | Ver o quitar alertas |

Debajo de los resultados hay botones para cambiar de talle. Los resultados se guardan 15 minutos.
El historial queda en `data/history.json` y se completa solo una vez por día desde las 9 h (`HORA_REGISTRO`), si la PC está prendida.
Las alertas se revisan en ese momento y se repiten solo si el precio sigue bajando o vuelve a bajar.
Si una tienda falla 3 búsquedas seguidas, el bot avisa a `ADMIN_CHAT_ID` (o al primer chat privado autorizado).

## Mercado Libre (opcional)

La API de búsqueda pide token. Creá una app en developers.mercadolibre.com.ar y completá `ML_CLIENT_ID` / `ML_CLIENT_SECRET`. Si no, se omite.

## Agregar tiendas

- **VTEX** (la mayoría de súper/farmacias AR): una línea en `src/sources/index.js`.
- **Otras** (Coto, pañaleras en Tiendanube, etc.): crear un módulo en `src/sources/` que exporte `{ name, search(query) }` y devuelva `[{ store, title, price, listPrice, promos, url }]`.

## Deploy

Corre con long polling, no necesita URL pública: sirve una PC, una Raspberry, Railway, Fly.io o un VPS chico. Con pm2: `pm2 start npm --name changuito -- start`.

## Limitaciones

- Promos 2x1, "2da al 70%" o descuentos bancarios no siempre vienen en el precio: se muestran como 🏷 cuando la API las expone.
- Si un sitio cambia su API o bloquea el request, aparece en "⚠️ Sin respuesta" y el resto sigue funcionando.
