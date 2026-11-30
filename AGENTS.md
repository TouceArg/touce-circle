# Requisitos de Touce Circle

La versión actual compara listas de Instagram y permite dejar de seguir cuentas individuales desde el modo de gestión. Cada acción requiere confirmación y una espera cancelable antes de enviar.

## Requisitos del usuario para dejar de seguir

- Incluir un tiempo de espera entre acciones de dejar de seguir. Nunca lanzar esas solicitudes en paralelo ni permitir que clics repetidos eviten la espera.
- Preservar el mínimo de 60 segundos entre acciones del panel, con opciones de 2 y 5 minutos. Guardar el contador entre recargas y coordinar las pestañas mediante Web Locks y almacenamiento local. Si no se puede coordinar, deshabilitar los cambios.
- Mostrar la espera restante y ofrecer cancelación. Pedir confirmación antes de modificar seguimientos.
- Detener las acciones pendientes si Instagram informa una restricción, un límite de consultas, un desafío de verificación o un error de sesión. No reintentar automáticamente ni intentar eludir esos controles.
- No prometer que un intervalo evita bloqueos. El tiempo de espera es una preferencia del usuario para moderar la frecuencia; no hay una duración garantizada en este proyecto.
- No ejecutar acciones reales sobre la cuenta durante pruebas sin una instrucción explícita del usuario. Verificar tiempos de espera y cancelación con datos simulados.

Mantener el crédito **Creada por Touce** en la página y en el panel.

El modo celular lee exportaciones ZIP/JSON localmente. No debe enviar los archivos ni sus listas a un servidor, persistirlos o solicitar credenciales. No ejecuta acciones sobre Instagram: abre perfiles para su gestión manual. Las pausas del modo computadora no se aplican a acciones manuales fuera del panel. Mostrar que los resultados son una instantánea del archivo y que no se puede verificar la ausencia de la última parte o la identidad de una exportación con JSON sueltos.

No ofrecer una lista de visitantes del perfil ni inferir visitas a partir de seguimientos, likes o visualizaciones. No hay acceso verificado a esa información en este proyecto.

Si una lectura recibe HTTP 429, deshabilitar nuevos análisis en ese panel y ofrecer la comparación local por archivo. No prometer que se resolvió la restricción ni inventar un tiempo de desbloqueo. No cambiar de endpoint ni reintentar para eludir el límite.
