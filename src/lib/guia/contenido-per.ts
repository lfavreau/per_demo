import { ALERT_RESOLUTION_QUIET_DAYS, DAYS_WITHOUT_SESSION_ALERT, MAX_PLAN_WEEK, MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION } from "@/lib/program-config";
import { ejerciciosDeCapitulo } from "./ejercicios";
import { DIAS_VALIDACION_PENDIENTE } from "./simulador";
import type { BloqueGuia, CapituloGuia, GuiaDef } from "./tipos";

// Contenido de la guía PER (P0–P16). Reglas verificadas en docs/guia/reglas-verificadas.md (R#).
// Los umbrales salen de program-config.ts: nunca se escriben a mano en los textos.
// «[[palabra|explicación]]» crea una ayuda en línea (ver TextoConAyudas).
const N_BITACORAS = MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION;
const DIAS_SIN_BITACORA = DAYS_WITHOUT_SESSION_ALERT;

const info = (texto: string): BloqueGuia => ({ variante: "info", texto });
const ojo = (texto: string): BloqueGuia => ({ variante: "ojo", texto });
const regla = (texto: string): BloqueGuia => ({ variante: "regla", texto });

function cap(
  codigo: string,
  id: string,
  titulo: string,
  paraQue: string,
  bloques: BloqueGuia[],
  erroresComunes: string[],
  resumen: [string, string, string],
  ejerciciosExtra: string[] = [],
): CapituloGuia {
  return {
    id,
    codigo,
    titulo,
    paraQue,
    bloques: [info(paraQue), ...bloques],
    erroresComunes,
    resumen,
    ejercicioIds: [...ejerciciosExtra, ...ejerciciosDeCapitulo("per", id).map((e) => e.id)],
  };
}

export const GUIA_PER: GuiaDef = {
  rol: "per",
  titulo: "Guía para PER",
  ruta: "/guia/per",
  capitulos: [
    cap(
      "P0",
      "bienvenida",
      "Bienvenida y cómo usar esta guía",
      "Aprende a moverte por la guía, a leer las ayudas y a practicar sin miedo: nada de lo que hagas aquí se guarda.",
      [
        info("Cada capítulo tiene una explicación corta, una zona de práctica y un resumen. En la práctica usas las mismas pantallas que en la app, pero con un caso inventado."),
        ojo("En la práctica todo es ficticio: los códigos y los nombres son de ejemplo y nada llega a coordinación ni a la base de datos. Puedes equivocarte y usar «Reiniciar ejercicio» cuantas veces quieras."),
        info("Las palabras subrayadas con puntitos, como [[esta|Así se ve una ayuda: te explica una palabra o un botón sin cambiar nada.]], abren una ayuda. En el celular, tócalas; en el computador, pasa el mouse. Con «Mostrar todas las ayudas» las ves todas juntas, numeradas."),
      ],
      ["Leer solo el resumen y saltarse la práctica: lo que se practica se recuerda mucho mejor.", "Pensar que algo de la práctica se envió de verdad: nada se guarda ni se envía."],
      ["Cada capítulo explica, te deja practicar y resume.", "La práctica es ficticia: puedes reiniciarla cuando quieras.", "Las ayudas subrayadas explican las palabras difíciles."],
      ["per/p0-ayudas"],
    ),
    cap(
      "P1",
      "entrar-e-instalar",
      "Entrar a la app, instalarla y trabajar sin internet",
      "Cómo ingresar, instalar la app en tu celular y qué pasa cuando no tienes conexión.",
      [
        info("Entras con tu usuario y tu contraseña, desde el navegador del celular o del computador. Nunca compartas tu contraseña; si la olvidas, avisa a coordinación."),
        info("Puedes [[instalar la app|En el menú del navegador busca «Instalar app» o «Agregar a la pantalla de inicio». Queda con su propio ícono, como cualquier otra aplicación.]] en el celular. Así se abre más rápido y funciona mejor con señal débil."),
        info("Si te quedas sin internet, la app te deja seguir escribiendo. Lo que dejes como [[borrador local|Se guarda solo en tu aparato, no en el servidor. Coordinación no lo ve hasta que lo envías.]] queda guardado en tu celular y lo envías cuando vuelva la conexión."),
        ojo("Un borrador local vive solo en ese celular. Si cambias de aparato o borras los datos del navegador, se pierde. Envía en cuanto puedas."),
      ],
      ["Esperar a tener internet para escribir: puedes avanzar sin conexión y enviar después.", "Escribir en un computador compartido y olvidar cerrar la sesión."],
      ["Entras con tu usuario y contraseña, y no los compartes.", "Instalar la app la hace más rápida y cómoda.", "Sin internet puedes guardar borradores en tu celular y enviarlos después."],
    ),
    cap(
      "P2",
      "mi-agenda",
      "Tu pantalla principal: Mi Agenda y Avisos",
      "Dónde ves tus casos, lo que tienes pendiente y los avisos de coordinación.",
      [
        info("«Mi Agenda» muestra tus casos activos. Cada tarjeta dice la etapa en que va el caso y lo que te toca hacer ahora. Si tienes un solo caso activo, la app te lleva directo a él."),
        info("Los [[avisos|Son mensajes que te llegan cuando coordinación valida, devuelve o pide corregir algo.]] te cuentan qué pasó con lo que enviaste. Revísalos primero: una devolución es lo más urgente."),
        ojo("Una etiqueta roja «Devuelta» significa que coordinación pidió cambios y la pelota está en tu cancha."),
      ],
      ["No abrir los avisos: la nota de la devolución explica qué corregir.", "Buscar un caso cerrado en la agenda: solo aparecen los activos."],
      ["Mi Agenda lista tus casos activos y lo pendiente.", "Los avisos te cuentan qué hizo coordinación.", "Las devoluciones se atienden primero."],
    ),
    cap(
      "P3",
      "etapas",
      "Las 3 etapas y el itinerario",
      "Qué se hace en Vinculación, Conexión y Finalización, y en qué orden.",
      [
        info("Cada caso recorre tres etapas: Vinculación, Conexión y Finalización. En cada una hay una lista de actividades, el [[itinerario|Es la lista de actividades de la etapa. Se van habilitando de a una: la siguiente aparece cuando coordinación valida la anterior.]]."),
        regla("En Vinculación completas, en orden: Primer encuentro, Actividad 1 (motivaciones), Actividad 2 (antecedentes), Actividad 3 (mapa de recursos y necesidades) y Actividad 4 (planificación de objetivos y acciones)."),
        regla(`En Conexión registras bitácoras en cada contacto. Con ${N_BITACORAS} bitácoras validadas se habilita la Actividad 5 intermedia; después puede venir «Reformular Actividad 4» (opcional).`),
        regla("En Finalización completas la Actividad 5 final, la Actividad 6 de reflexión final y la Encuesta de satisfacción."),
        info("Quien pasa el caso de una etapa a la siguiente es coordinación, cuando todo lo de la etapa está validado (o marcado «No aplica»). Tú no cambias la etapa."),
      ],
      ["Esperar que el caso avance solo: cambia de etapa cuando coordinación lo decide.", "Buscar la actividad siguiente antes de que coordinación valide la anterior: aún no existe."],
      ["Hay tres etapas, cada una con su lista de actividades.", "Las actividades se habilitan de a una, a medida que coordinación valida.", "Coordinación decide el cambio de etapa, no tú."],
    ),
    cap(
      "P4",
      "completar-actividad",
      "Completar una actividad",
      "Cómo llenar y enviar el Primer encuentro y la Actividad 1.",
      [
        info("La actividad que te toca ahora está abierta en la pantalla de la etapa. Completas el formulario y lo [[envías a coordinación|Al enviar, la actividad queda «Enviada» y coordinación la revisa. Mientras no se valide, puedes ver lo que enviaste.]]."),
        info("Si falta un dato obligatorio, el formulario te avisa cuál es antes de enviar. Revisa las fechas: la del encuentro es obligatoria."),
        ojo("Escribe con códigos, nunca con nombres ni RUN de la persona acompañada. En esta guía todos los casos son ficticios: «PA-EJE-001»."),
      ],
      ["Enviar sin revisar la fecha del encuentro.", "Escribir el nombre real de la persona en un campo de texto."],
      ["Completa el formulario de la actividad abierta y envíalo.", "Al enviar, coordinación la revisa.", "Nunca escribas nombres ni RUN: usa el código del caso."],
    ),
    cap(
      "P5",
      "borrador-o-enviar",
      "Guardar borrador o enviar",
      "Cuándo guardar para seguir después y cuándo enviar a coordinación.",
      [
        info("«Guardar borrador» conserva lo que escribiste sin avisar a coordinación. «Enviar a Coordinación» entrega la actividad para su revisión."),
        ojo("El borrador queda en tu celular. Úsalo para pausas cortas, no como lugar definitivo: envía en cuanto la actividad esté lista."),
        info("Una vez enviada, la actividad no se edita desde la pantalla de etapa. Si coordinación la devuelve, vuelve a quedar abierta para que la corrijas."),
      ],
      ["Dejar una actividad terminada como borrador y olvidar enviarla: coordinación no sabe que existe.", "Enviar a medias para «salir del paso»."],
      ["El borrador es solo para ti y para tu aparato.", "Enviar entrega la actividad a coordinación.", "Si tienes la actividad lista, envíala."],
    ),
    cap(
      "P6",
      "mapa-y-plan",
      "Actividades 3 y 4: ámbitos, prioridades y plan",
      "Cómo marcar prioridades por ámbito y definir objetivos con semana meta.",
      [
        info("En la Actividad 3 revisas los 9 [[ámbitos de recuperación|Son las áreas de la vida de la persona: apoyo social, ejercicio de ciudadanía, tiempo libre, empleo, situación judicial, educación, habitabilidad, situación financiera y salud física y mental.]] y le das a cada uno una prioridad: alta, media o baja."),
        info("En la Actividad 4 conviertes esas prioridades en objetivos: para cada uno indicas ámbito, objetivo, recursos y actividades, y la [[semana meta|Es la semana del acompañamiento en que esperas lograrlo. Puedes dejarla vacía si todavía no la sabes.]]."),
        regla(`La semana meta es un número entre 1 y ${MAX_PLAN_WEEK}. Si escribes otro número, el sistema responde «La semana debe ser un número entre 1 y ${MAX_PLAN_WEEK}».`),
        ojo("La Actividad 4 solo se abre cuando coordinación valida la Actividad 3."),
      ],
      [`Poner una semana mayor a ${MAX_PLAN_WEEK} o negativa.`, "Marcar todos los ámbitos con la misma prioridad: así el plan pierde foco."],
      ["La Actividad 3 pone prioridad a cada ámbito.", "La Actividad 4 define objetivos con su semana meta.", `La semana va de 1 a ${MAX_PLAN_WEEK} y puede quedar vacía.`],
    ),
    cap(
      "P7",
      "devoluciones",
      "Cuando coordinación te devuelve algo",
      "Qué significa una devolución y cómo corregir y reenviar.",
      [
        info("Una devolución no es un castigo: coordinación te pide un ajuste. La actividad queda «Devuelta» y arriba del formulario ves la nota con lo que hay que cambiar."),
        info("Corrige, y vuelve a enviar. La actividad pasa otra vez a «Enviada» y coordinación la revisa de nuevo."),
        info("A veces coordinación te pide corregir algo que ya estaba validado. En ese caso la actividad vuelve a aparecer destacada, antes de tu actividad activa, y recibes un aviso con el motivo."),
      ],
      ["Reenviar sin leer la nota.", "Corregir otra cosa distinta a la que pidió coordinación."],
      ["La nota de la devolución dice qué cambiar.", "Corrige y reenvía: vuelve a «Enviada».", "Una corrección de algo validado aparece destacada."],
    ),
    cap(
      "P8",
      "bitacora",
      "Registro de acompañamiento (bitácora)",
      "Cómo registrar cada contacto en la etapa de Conexión.",
      [
        info("En Conexión registras una [[bitácora|Es el registro de cada sesión o contacto con la persona: fecha, ámbito trabajado, resumen, acuerdos y cómo se sintió.]] por cada contacto. Cada registro toma el número siguiente de forma automática."),
        regla(`Coordinación valida cada bitácora. Con ${N_BITACORAS} bitácoras validadas se habilita la evaluación intermedia. Las bitácoras solo enviadas no cuentan.`),
        regla(`Si pasan ${DIAS_SIN_BITACORA} días desde tu última bitácora validada, coordinación ve una alerta de seguimiento del caso.`),
        ojo("Un registro hecho sin conexión se guarda en tu celular y se sincroniza después. No hace falta enviarlo dos veces: el sistema no lo duplica."),
      ],
      ["Esperar a juntar varias sesiones para registrarlas juntas: se acerca la alerta de seguimiento.", "Contar como «hechas» las bitácoras que aún no valida coordinación."],
      [`Registra una bitácora por cada contacto.`, `Solo las validadas cuentan para las ${N_BITACORAS} de la evaluación intermedia.`, `Sin bitácora validada por ${DIAS_SIN_BITACORA} días, coordinación recibe una alerta.`],
    ),
    cap(
      "P9",
      "evaluacion-intermedia",
      "Evaluación intermedia y reformular la Actividad 4",
      "Cuándo se habilita la evaluación y cómo ajustar el plan si hace falta.",
      [
        info(`La evaluación intermedia aparece cuando se validan ${N_BITACORAS} bitácoras. Coordinación también puede habilitarla antes, a mano, si lo ve necesario.`),
        info("Después de la intermedia puede aparecer «Reformular Actividad 4». Es [[opcional|Si la evaluación intermedia concluye que el plan sigue bien, coordinación la marca «No aplica» y no tienes que hacer nada.]]: solo se usa si el plan necesita cambios."),
        regla("Reformular crea una nueva versión del plan. La anterior se conserva, pero ya no se edita."),
      ],
      ["Esperar la intermedia sin tener bitácoras validadas.", "Reformular el plan sin que la evaluación lo indique."],
      ["La intermedia se habilita con las bitácoras validadas.", "Reformular el plan es opcional.", "La versión anterior del plan se conserva, sin editar."],
    ),
    cap(
      "P10",
      "finalizacion",
      "Finalización y encuesta",
      "Las actividades finales y cómo entregar el enlace de la encuesta.",
      [
        info("En Finalización completas la Actividad 5 final y la Actividad 6 de reflexión final. Después viene la Encuesta de satisfacción."),
        info("La encuesta no se responde dentro de la app: pegas el enlace donde la persona la contestó y lo envías, como cualquier otra actividad."),
        ojo("Si el enlace no abre, coordinación te lo devolverá. Revisa que sea una dirección completa que empiece con https://."),
      ],
      ["Pegar el enlace sin probarlo.", "Olvidar enviar la encuesta: sin ella el caso no puede egresar con normalidad."],
      ["Finalización tiene dos actividades y la encuesta.", "La encuesta se entrega pegando un enlace.", "Prueba el enlace antes de enviarlo."],
    ),
    cap(
      "P11",
      "abandono",
      "Si la persona se retira: formulario de abandono",
      "Qué formulario completar cuando coordinación inicia un retiro.",
      [
        info("Si la persona deja el programa, coordinación inicia el retiro y te aparece un aviso amarillo con el [[formulario de abandono|Pide la fecha y el motivo (obligatorios) y permite observaciones. Coordinación lo valida para poder registrar la salida.]]."),
        regla("Sin el formulario de abandono validado, coordinación no puede registrar el retiro ni la deserción."),
        info("Completa el formulario con la fecha y el motivo, y envíalo. Coordinación lo revisa y registra el cierre del caso."),
      ],
      ["No completar el formulario: el retiro queda detenido.", "Anotar nombres reales en las observaciones."],
      ["Coordinación inicia el retiro; tú completas el formulario.", "Fecha y motivo son obligatorios.", "Sin formulario validado no se registra el cierre."],
    ),
    cap(
      "P12",
      "suspendido-o-cerrado",
      "Caso suspendido y caso cerrado",
      "Qué ves y qué no puedes hacer cuando un caso está en pausa o terminó.",
      [
        info("Un caso [[suspendido|Coordinación lo pausa por un motivo. No se piden actividades ni bitácoras, y no se generan atrasos ni alertas de tu parte.]] queda en pausa. Cuando coordinación lo retoma, vuelve a la misma etapa y los plazos se corren lo que duró la pausa."),
        regla("En un caso suspendido el sistema responde «El caso está suspendido: no admite nuevos registros hasta que coordinación lo retome.»."),
        regla("Un caso cerrado (egreso, retiro voluntario o deserción) no se reabre. El sistema responde «El caso está cerrado: no admite nuevos registros.»."),
        info("Si la persona retoma el proceso después de un cierre, coordinación la registra como un ingreso nuevo, vinculado al caso anterior."),
      ],
      ["Intentar registrar una bitácora en un caso en pausa.", "Esperar que un caso cerrado se «reabra»: se crea un ingreso nuevo."],
      ["Suspendido es una pausa: no se registra nada.", "Al retomar, vuelve a la misma etapa con los plazos corridos.", "Cerrado no se reabre: si retoma, es un ingreso nuevo."],
    ),
    cap(
      "P13",
      "historial",
      "Historial del proceso",
      "Cómo revisar lo que se hizo en cada actividad y quién lo hizo.",
      [
        info("El historial te deja elegir una etapa y una actividad para ver su contenido y todos sus cambios de estado: cuándo se envió, quién la validó, si fue devuelta."),
        info("El historial muestra el rol de quien actuó (PER, coordinación o sistema), nunca su nombre."),
        info("Si el caso se cerró con actividades sin terminar, aparecen como [[«Cancelada al cerrar»|Queda anotado el motivo del cierre: egreso, retiro o deserción. Se conservan como registro, pero no se pueden retomar.]] y en la lista «Quedó pendiente al cerrar»."),
      ],
      ["Buscar el historial de otro PER: solo ves el de tus casos.", "Confundir «Cancelada al cerrar» con una actividad rechazada."],
      ["El historial muestra cada cambio de estado.", "Se ve el rol de quien actuó, no su nombre.", "Lo pendiente al cerrar queda como «Cancelada al cerrar»."],
    ),
    cap(
      "P14",
      "alertas",
      "Alertas que te afectan",
      "Qué alertas ve coordinación si no registras o si algo se atrasa.",
      [
        info("Las alertas no te llegan a ti: las ve coordinación, para saber dónde apoyar. Pero nacen de lo que haces (o dejas de hacer)."),
        regla(`Alerta de seguimiento: si pasan ${DIAS_SIN_BITACORA} días o más desde tu última bitácora validada, coordinación ve una alerta en ese caso.`),
        regla("Alerta documental: una actividad se pasó de su plazo sin enviarse."),
        regla(`Alerta de validación pendiente: una actividad que enviaste lleva más de ${DIAS_VALIDACION_PENDIENTE} días sin que coordinación la revise.`),
        info(`Cuando coordinación cierra una alerta con una nota, no vuelve a aparecer por ${ALERT_RESOLUTION_QUIET_DAYS} días, para darte tiempo.`),
      ],
      ["Dejar pasar los días sin registrar una sesión que sí hiciste.", "Pensar que una alerta es una sanción: es una señal para pedir apoyo."],
      [`La alerta de seguimiento nace a los ${DIAS_SIN_BITACORA} días sin bitácora validada.`, "Un plazo vencido genera una alerta documental.", "Coordinación puede cerrar la alerta con una nota."],
    ),
    cap(
      "P15",
      "recorrido-completo",
      "Recorrido completo de un caso",
      "Practica un caso de principio a fin, desde el ingreso hasta el egreso.",
      [
        info("Este ejercicio junta todo: partes con un caso que ya terminó Conexión y lo llevas hasta el egreso. Coordinación la hace el propio sistema con botones."),
        info("Fíjate en el orden: primero coordinación pasa el caso a Finalización; luego tú completas cada actividad y coordinación la valida; al final coordinación egresa."),
      ],
      ["Intentar egresar con actividades sin validar.", "Olvidar enviar la encuesta."],
      ["Un caso recorre Vinculación, Conexión y Finalización.", "Cada actividad se envía y se valida antes de la siguiente.", "El egreso cierra el caso y no se reabre."],
    ),
    cap(
      "P16",
      "preguntas-y-glosario",
      "Preguntas frecuentes y glosario",
      "Respuestas rápidas y el significado de cada palabra que usa la app.",
      [
        info("¿Puedo cambiar lo que ya envié? No, a menos que coordinación lo devuelva o pida una corrección. ¿Quién cambia la etapa? Coordinación. ¿Se guarda lo que hago en la guía? No: es una práctica."),
        info("¿Qué pasa si pierdo la conexión? Sigue escribiendo; los borradores locales se conservan en tu celular. ¿Y si me equivoco de caso? Avisa a coordinación: ellos pueden reasignar."),
        info("Abajo está el glosario. Se arma con los mismos nombres que usa la app, así siempre coincide."),
      ],
      ["Buscar una palabra en la guía que la app escribe distinto: el glosario usa los nombres oficiales."],
      ["Las preguntas frecuentes están al inicio.", "El glosario usa los nombres oficiales de la app.", "Ante la duda, pregunta a coordinación."],
    ),
  ],
};
