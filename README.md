# The Mashine Barbershop

Web de reservas con pago por PayPal y avisos en Google Calendar. Next.js, sin base de datos: el calendario de Google guarda las citas.

- El cliente elige servicio, día y hora. Solo ve las horas libres dentro del horario del local.
- Paga con tarjeta, con su cuenta de PayPal o en el local. Mientras paga, su hora queda guardada 15 minutos.
- Cada cita aparece en Google Calendar con nombre, WhatsApp, servicio y estado del pago.

## Panel del barbero (`/admin`)

- **Días que no trabajas:** toca un día para cerrarlo. La web deja de ofrecerlo al momento. Las citas que ya hubiera no se cancelan solas.
- **Próximas citas:** con el estado del pago y un enlace a WhatsApp.
- **Servicios:** nombre, duración y precio en pesos y dólares. PayPal no procesa pesos dominicanos.

Se entra con la contraseña de la variable `ADMIN_PASSWORD` (mínimo 10 caracteres). Todo se guarda en Google Calendar mediante su API; los servicios, en un evento con fecha 1 de enero de 2000 que no hay que borrar.

## Uso diario, desde Google Calendar

- **Cancelar una cita:** borra el evento y la hora vuelve a estar libre. Si estaba pagada, el reembolso se hace desde PayPal.
- **Cerrar un rato o un día:** crea un evento a esas horas. Si es de día completo, márcalo como "Ocupado".
- **Evento "VERIFICAR PAGO en PayPal":** PayPal no confirmó el cobro. Búscalo en tu cuenta de PayPal antes de borrar la cita.

## Puesta en marcha

### 1. Contraseña y servicios

Guarda `ADMIN_PASSWORD` en Vercel. Cuando Google Calendar esté conectado, entra en `/admin` y guarda tus servicios: los que salen al principio son de ejemplo y con ellos la web no cobra dinero real.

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

Para cobrar con tarjeta a clientes sin cuenta de PayPal, activa en tu cuenta los pagos como invitado ("cuenta PayPal opcional"). PayPal decide si muestra la tarjeta según el país y la cuenta; si no la ofrece, la web lo dice y deja elegir otra forma de pago.

### 4. Salir del modo de prueba

Borra la variable `DEMO` en Vercel y vuelve a desplegar.

## Desarrollo

```sh
cp .env.example .env.local   # DEMO=1: citas en memoria y pagos simulados
npm install
npm run dev
npm test
```
