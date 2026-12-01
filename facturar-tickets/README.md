# Facturar Tickets

App web para facturar tus tickets de compra (OXXO, Walmart, gasolineras, restaurantes…):

1. Capturas una vez tus datos fiscales (RFC, nombre, CP, régimen, uso de CFDI, correo).
2. Tomas foto del ticket → Claude lee comercio, fecha, total, folios y el portal de facturación.
3. La app te muestra el portal y cada dato con botón **Copiar**, avisa cuántos días te quedan
   para facturar (por defecto, fin de mes de la compra) y lleva el control de pendientes/facturados.
4. Si el ticket trae correo de facturación, arma el correo de solicitud listo para enviar.

Los datos y tickets se guardan solo en el navegador del dispositivo (localStorage).

## 🤖 Robot de facturación automática (`robot/`)
Servicio aparte (Node + Playwright + Claude) que abre el portal del comercio en un navegador,
llena el formulario con los datos del ticket y tu perfil fiscal, y envía la factura a tu correo.
Descarga el PDF/XML si el portal los ofrece. En la app aparece el botón **Facturar automáticamente**
y, si lo activas en tu perfil, cada ticket nuevo se manda al robot en cuanto lo subes.

- Funciona con cualquier portal: Claude ve la página y decide qué campos llenar.
- **Nunca resuelve captchas.** Si un portal pone "no soy un robot" (p. ej. OXXO Gas al iniciar sesión),
  el robot se detiene, te avisa ("Necesita tu ayuda") y terminas con los botones de copiar.
- Las contraseñas de portales nunca se le dan a la IA: el robot las escribe solo en campos de
  contraseña del sitio al que pertenecen.

| Portal | Estado |
|---|---|
| Walmart / Bodega Aurrera / Sam's / Walmart Express | Formulario sin captcha (RFC, CP, TC, TR) — automatizable |
| OXXO Gas | Requiere cuenta + reCAPTCHA en el login — el robot te pasa el control |
| OXXO tienda | Portal en puerto 9443; por verificar en producción |
| Otras gasolineras / comercios | El robot lo intenta con el portal impreso en el ticket |

### Desplegar el robot (VPS con Docker, p. ej. Hostinger)
Vercel no puede correr un navegador completo por mucho tiempo, así que el robot va en un servidor aparte:
```bash
cd robot
docker build -t facturar-robot .
docker run -d --restart=always -p 8080:8080 \
  -e ANTHROPIC_API_KEY=sk-ant-... -e ROBOT_TOKEN=$(openssl rand -hex 24) facturar-robot
```
Ponlo detrás de HTTPS (Caddy/Nginx) y en Vercel agrega `ROBOT_URL=https://tu-robot.dominio` y el mismo `ROBOT_TOKEN`.

## Correr local
```bash
cp .env.example .env.local   # pon tu ANTHROPIC_API_KEY
npm install
npm run dev
```

## Desplegar en Vercel
- Importa el repo y en **Root Directory** elige `facturar-tickets`.
- Agrega la variable de entorno `ANTHROPIC_API_KEY`.
