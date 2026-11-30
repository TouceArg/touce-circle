# Requisitos de Touce Circle

La versión actual solo consulta y compara listas de Instagram. No tiene una acción para dejar de seguir cuentas.

## Requisito del usuario para una futura función de dejar de seguir

- Incluir un tiempo de espera entre acciones de dejar de seguir. Nunca lanzar esas solicitudes en paralelo ni permitir que clics repetidos eviten la espera.
- Mostrar la espera restante y ofrecer cancelación. Pedir confirmación antes de modificar seguimientos.
- Detener las acciones pendientes si Instagram informa una restricción, un límite de consultas, un desafío de verificación o un error de sesión. No reintentar automáticamente ni intentar eludir esos controles.
- No prometer que un intervalo evita bloqueos. El tiempo de espera es una preferencia del usuario para moderar la frecuencia; no hay una duración garantizada en este proyecto.
- No ejecutar acciones reales sobre la cuenta durante pruebas sin una instrucción explícita del usuario. Verificar tiempos de espera y cancelación con datos simulados.

Mantener el crédito **Creada por Touce** en la página y en el panel.
