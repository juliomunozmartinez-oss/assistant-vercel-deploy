# MuGa · Rutas de entrega

Página para decidir si conviene **llevar los pedidos del día en coche propio** (una sola corrida, saliendo y regresando a Av. Nereo Rodríguez Barragán 220) o **mandarlos con el repartidor** (cada pedido es un viaje: $50 hasta 5 km y $10 por km adicional).

## Qué hace

- Lee el texto copiado de WhatsApp: direcciones escritas, pines de ubicación (`maps.google.com/?q=…`, `maps.app.goo.gl/…`) y chats con fecha y nombre.
- Ubica cada dirección con Google y marca las que quedaron aproximadas para que las revises. En el mapa se puede arrastrar un punto para corregirlo.
- Mide km y tiempos reales por calle (Google Routes) y arma la mejor ruta (vecino más cercano + 2-opt + or-opt; exacta hasta 7 pedidos).
- Compara tres opciones:
  1. **Solo dinero:** gasolina (+ desgaste, si lo capturas) contra la tarifa del repartidor.
  2. **Dinero + tu tiempo:** suma tus horas de manejo y entregas al valor de tu hora.
  3. **Combinación:** cuáles pedidos te conviene llevar a ti y cuáles mandar con el repartidor.
- Da la hora aproximada de llegada a cada cliente, enlaces a Google Maps (por tramos de 9 paradas) y a Waze, resumen para copiar a WhatsApp e impresión.

Todos los valores se cambian en **Ajustes** y se guardan en el navegador. Valores iniciales: 10 km/l, gasolina $24, desgaste $0/km, hora $150, 7 min por entrega, +15 % por tráfico.

## Publicar en Vercel

1. En Google Cloud: crea un proyecto, activa **Geocoding API** y **Routes API**, y crea una clave de API. En "Restricciones de API" limítala a esas dos.
2. En Vercel: **Add New → Project**, importa este repositorio y en **Root Directory** elige `muga-rutas`. Framework: *Other*.
3. En **Settings → Environment Variables** agrega:
   - `GOOGLE_MAPS_API_KEY`: la clave de Google.
   - `APP_PASSWORD`: una contraseña para que nadie más gaste tu clave (recomendado).
4. Haz *Deploy*.

### Costo de Google

Por corrida de 15 pedidos: ~16 búsquedas de direcciones (las repetidas se guardan en el navegador), 256 elementos de matriz y 1 ruta. Con unas 25 corridas al mes queda dentro de los niveles gratuitos mensuales de Google Maps Platform. Revisa la página de precios de Google y pon una alerta de presupuesto en Google Cloud.

## Meterla al CRM de muga.com.mx

Opción rápida: un botón o pestaña que abra la URL de Vercel. Para incrustarla dentro del CRM:

```html
<iframe src="https://TU-PROYECTO.vercel.app/" style="width:100%;height:100vh;border:0" title="Rutas de entrega"></iframe>
```

`vercel.json` solo permite incrustarla desde `muga.com.mx` y sus subdominios.

## Desarrollo

```bash
npm test                         # pruebas de cálculo y lectura de WhatsApp
MOCK_GOOGLE=1 npm run dev        # página en http://localhost:3000 con Google simulado
npm run dev                      # con Google de verdad: pon tu clave en muga-rutas/.env (copia .env.example)
```

Archivos:

- `public/logic.js`: costos, ruta óptima, combinación y horas de llegada.
- `public/parse.js`: lectura del texto de WhatsApp.
- `public/app.js`: interfaz y mapa (Leaflet incluido en `public/vendor`, mapa base de OpenStreetMap).
- `api/geocode.js`, `api/matrix.js`, `api/route.js`: funciones de Vercel que consultan Google; la clave nunca llega al navegador.
