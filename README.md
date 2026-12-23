# The Mashine Barbershop

Web de reservas con pago por PayPal y avisos en Google Calendar. Next.js, sin base de datos: el calendario de Google guarda las citas.

- El cliente elige servicio, día y hora. Solo ve las horas libres dentro del horario del local.
- Paga por PayPal o en el local. Mientras paga, su hora queda guardada 15 minutos.
- Cada cita aparece en Google Calendar con nombre, WhatsApp, servicio y estado del pago.

## Uso diario, desde Google Calendar

- **Cancelar una cita:** borra el evento y la hora vuelve a estar libre. Si estaba pagada, el reembolso se hace desde PayPal.
- **Cerrar un rato o un día:** crea un evento a esas horas. Si es de día completo, márcalo como "Ocupado".
- **Evento "VERIFICAR PAGO en PayPal":** PayPal no confirmó el cobro. Búscalo en tu cuenta de PayPal antes de borrar la cita.

## Puesta en marcha

### 1. Servicios y precios

Edita `lib/negocio.ts` con los servicios, duraciones y precios reales, y pon `PRECIOS_CONFIRMADOS` en `true`. PayPal no procesa pesos dominicanos, por eso cada servicio lleva también su precio en dólares.

### 2. Google Calendar

1. En [Google Cloud](https://console.cloud.google.com) crea un proyecto y activa **Google Calendar API**.
2. Crea una **cuenta de servicio** y descarga una clave JSON.
3. En Google Calendar crea un calendario para las citas y compártelo con el `client_email` del JSON, con permiso para **hacer cambios en los eventos**.
4. Guarda en Vercel (Settings, Environment Variables):
   - `GOOGLE_CLIENT_EMAIL`: el `client_email` del JSON
   - `GOOGLE_PRIVATE_KEY`: el `private_key` del JSON
   - `GOOGLE_CALENDAR_ID`: está en la configuración del calendario, en "Integrar el calendario"
5. **Para recibir los avisos:** en la configuración de ese calendario añade una notificación de eventos (por ejemplo, 30 minutos antes) y activa el correo para eventos nuevos, modificados y cancelados. Google guarda estos avisos por usuario, así que la web no puede activarlos por ti.

### 3. PayPal

1. Con una cuenta Business, crea una app en [developer.paypal.com](https://developer.paypal.com/dashboard/applications).
2. Guarda en Vercel `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` y `PAYPAL_ENV`.
3. Prueba primero con `PAYPAL_ENV=sandbox` y las claves de Sandbox. Para cobrar de verdad usa `live` y las claves Live.

### 4. Salir del modo de prueba

Borra la variable `DEMO` en Vercel y vuelve a desplegar.

## Desarrollo

```sh
cp .env.example .env.local   # DEMO=1: citas en memoria y pagos simulados
npm install
npm run dev
npm test
```
