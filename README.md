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

La web usa la API de Google Calendar con inicio de sesión (OAuth). Primero hay que registrarla una vez:

1. En [Google Cloud](https://console.cloud.google.com) crea o abre un proyecto y activa **Google Calendar API**.
2. En **Google Auth Platform** configura la pantalla de consentimiento: tipo **Externo**, nombre de la app y tu correo.
3. En **Público (Audience)** pulsa **Publicar app**. Si se queda en "Prueba", Google anula el permiso a los 7 días y la web deja de tomar reservas.
4. En **Clientes** crea un ID de cliente de OAuth de tipo **Aplicación web**. En "URI de redireccionamiento autorizados" pon exactamente:
   `https://mashine-barbershop.vercel.app/api/admin/google/volver`
   (el panel muestra la dirección correcta si cambias de dominio)
5. Guarda en Vercel `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`, y vuelve a desplegar.

Después, en `/admin`, pulsa **Conectar con Google**, inicia sesión y deja marcada la casilla del calendario. Google avisará de que no ha verificado la app: es normal en una app propia; entra en "Configuración avanzada" para continuar.

Desde ese momento las reservas son reales y van al calendario principal de esa cuenta, con aviso en el teléfono 60 y 10 minutos antes (`AVISOS` en `lib/negocio.ts`). Los eventos personales de ese calendario marcados como "Ocupado" también bloquean horas.

El permiso se guarda cifrado en un almacén privado de Vercel Blob (`BLOB_READ_WRITE_TOKEN`, lo crea Vercel). Si cambias `GOOGLE_CLIENT_SECRET` hay que conectar otra vez.

### 3. PayPal

1. Con una cuenta Business, crea una app en [developer.paypal.com](https://developer.paypal.com/dashboard/applications).
2. Guarda en Vercel `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET` y `PAYPAL_ENV`.
3. Prueba primero con `PAYPAL_ENV=sandbox` y las claves de Sandbox. Para cobrar de verdad usa `live` y las claves Live.

Para cobrar con tarjeta a clientes sin cuenta de PayPal, activa en tu cuenta los pagos como invitado ("cuenta PayPal opcional"). PayPal decide si muestra la tarjeta según el país y la cuenta; si no la ofrece, la web lo dice y deja elegir otra forma de pago.

### 4. Modo de prueba

Con `DEMO=1` y sin cuenta de Google conectada, las citas y los pagos son simulados. Al conectar la cuenta, la web pasa sola a funcionar de verdad. Si luego la desconectas no vuelve al modo de prueba: ofrece reservar por WhatsApp.

## Desarrollo

```sh
cp .env.example .env.local   # DEMO=1: citas en memoria y pagos simulados
npm install
npm run dev
npm test
```
