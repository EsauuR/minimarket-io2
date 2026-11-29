/** Error de validación con detalle por campo. Se responde con HTTP 400. */
class ErrorValidacion extends Error {
  constructor(errores, mensaje = 'Hay datos inválidos. Revisa los campos marcados.') {
    super(mensaje);
    this.status = 400;
    this.errores = errores;
  }
}

class ErrorNoEncontrado extends Error {
  constructor(mensaje = 'Recurso no encontrado') {
    super(mensaje);
    this.status = 404;
  }
}

module.exports = { ErrorValidacion, ErrorNoEncontrado };
