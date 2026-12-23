# The Mashine Barbershop

Web de reservas con pago por PayPal y avisos en Google Calendar. Next.js, sin base de datos: las citas viven en Google Calendar y los ajustes, cifrados, en Vercel Blob.

- El cliente elige servicio, día y hora. Solo ve las horas libres dentro del horario del local.
- Paga con tarjeta, con su cuenta de PayPal o en el local. Si paga en línea, la cita se crea al cobrar: abrir PayPal y no pagar no deja nada en el calendario.
- Cada cita aparece en Google Calendar con nombre, WhatsApp, servicio y estado del pago.

## Panel del barbero (`/admin`)

Todo se configura ahí, sin tocar código ni Vercel:

- **Agenda:** próximas citas, con un botón para eliminarlas, y días que no trabajas.
- **Servicios:** nombre, duración y precio en pesos. PayPal no los procesa: al pagar se convierte a dólares al cambio del día ([fuente](https://github.com/fawazahmed0/exchange-api)) y se suma la comisión de PayPal (`COMISION` en `lib/negocio.ts`).
- **Horario:** horas de cada día, horario especial para una fecha, reglas de reserva y avisos en el teléfono.
- **Mi web:** fotos de la portada, textos y contacto.
- **Google Calendar** y **PayPal:** claves, conexión y los pasos para conseguirlas.
- **Contraseña.**

Mientras falten los servicios o la cuenta de Google, la web ofrece reservar por WhatsApp.

## Uso diario, desde Google Calendar

- **Cancelar una cita:** elimínala en el panel o borra el evento, y la hora vuelve a estar libre. Si estaba pagada, el reembolso se hace desde PayPal.
- **Cerrar un rato o un día:** crea un evento a esas horas. Si es de día completo, márcalo como "Ocupado".
- **Evento "VERIFICAR PAGO en PayPal":** PayPal dejó el cobro en revisión o no contestó. El panel lo aclara solo al abrirse. Si sigue igual, búscalo en tu cuenta de PayPal antes de borrar la cita.

## Variables en Vercel

| Variable | Para qué |
| --- | --- |
| `ADMIN_PASSWORD` | Primera contraseña del panel (mínimo 8 caracteres). Si olvidas la que pusiste en el panel, cambia esta variable, vuelve a desplegar y entra con la nueva. |
| `CLAVE_AJUSTES` | Cifra los ajustes. **No la cambies:** los ajustes guardados dejarían de poder leerse. |
| `BLOB_READ_WRITE_TOKEN` | Almacén privado. Lo crea Vercel. |

## Desarrollo

```sh
npm install
ADMIN_PASSWORD=una-clave-local npm run dev   # sin Blob, los ajustes quedan en memoria
npm test
```

Las fotos de `public/fotos` son imágenes generadas con IA, para usar hasta que se suban las del local.
