# Facturar Tickets

App web para facturar tus tickets de compra (OXXO, Walmart, gasolineras, restaurantes…):

1. Capturas una vez tus datos fiscales (RFC, nombre, CP, régimen, uso de CFDI, correo).
2. Tomas foto del ticket → Claude lee comercio, fecha, total, folios y el portal de facturación.
3. La app te muestra el portal y cada dato con botón **Copiar**, avisa cuántos días te quedan
   para facturar (por defecto, fin de mes de la compra) y lleva el control de pendientes/facturados.
4. Si el ticket trae correo de facturación, arma el correo de solicitud listo para enviar.

Los datos y tickets se guardan solo en el navegador del dispositivo (localStorage).

## Correr local
```bash
cp .env.example .env.local   # pon tu ANTHROPIC_API_KEY
npm install
npm run dev
```

## Desplegar en Vercel
- Importa el repo y en **Root Directory** elige `facturar-tickets`.
- Agrega la variable de entorno `ANTHROPIC_API_KEY`.
