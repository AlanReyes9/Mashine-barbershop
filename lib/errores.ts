/** Error con un mensaje que se le puede mostrar al cliente. */
export class ErrorCita extends Error {
  codigo: string;
  estado: number;
  constructor(codigo: string, mensaje: string, estado = 409) {
    super(mensaje);
    this.codigo = codigo;
    this.estado = estado;
  }
}

export const sinCalendario = () =>
  new ErrorCita("sin-calendario", "Las reservas en línea no están disponibles. Escríbenos por WhatsApp.", 503);
