import { ALERT_RESOLUTION_QUIET_DAYS, DAYS_WITHOUT_SESSION_ALERT, MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION, SUPERVISION_ALERT_DAYS } from "@/lib/program-config";
import { ejerciciosDeCapitulo } from "./ejercicios";
import { DIAS_ETAPA_ESTANCADA, DIAS_VALIDACION_PENDIENTE } from "./simulador";
import type { BloqueGuia, CapituloGuia, GuiaDef } from "./tipos";

// Contenido de la guía de Coordinación regional (C0–C17). Reglas verificadas en docs/guia/reglas-verificadas.md (R#).
// Los umbrales salen de program-config.ts o del simulador: nunca se escriben a mano.
// «[[palabra|explicación]]» crea una ayuda en línea (ver TextoConAyudas).
const N_BITACORAS = MIN_SESSIONS_FOR_INTERMEDIATE_EVALUATION;
const DIAS_SIN_BITACORA = DAYS_WITHOUT_SESSION_ALERT;
const SILENCIO = ALERT_RESOLUTION_QUIET_DAYS;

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
    ejercicioIds: [...ejerciciosExtra, ...ejerciciosDeCapitulo("coordinacion", id).map((e) => e.id)],
  };
}

export const GUIA_COORD: GuiaDef = {
  rol: "coordinacion",
  titulo: "Guía para Coordinación regional",
  ruta: "/guia/coordinacion",
  capitulos: [
    cap(
      "C0",
      "bienvenida",
      "Bienvenida, rol y región",
      "Entiende qué puedes hacer como coordinación de tu región y cómo usar esta guía sin riesgo.",
      [
        info("Como coordinación operas los casos de tu región: registras ingresos, asignas PER, validas lo que envían, cambias la etapa de un caso y cierras casos."),
        regla("Solo puedes operar casos de tu región. Si intentas actuar sobre otra, el sistema responde «No autorizado para operar casos de esta región»."),
        ojo("En la práctica todo es ficticio y nada se guarda: los códigos y alias son de ejemplo. Usa «Reiniciar ejercicio» cuando quieras volver al inicio."),
        info("Las palabras subrayadas, como [[esta|Una ayuda explica una palabra o un botón sin cambiar nada. Con «Mostrar todas las ayudas» se abren juntas, numeradas.]], abren una ayuda."),
      ],
      ["Probar acciones de otra región: el sistema las rechaza.", "Creer que la práctica deja algo registrado: es solo simulación."],
      ["Operas los casos de tu región.", "La práctica es ficticia y se reinicia.", "Las ayudas subrayadas explican cada término."],
      ["coord/c0-ayudas"],
    ),
    cap(
      "C1",
      "resumen-regional",
      "Resumen regional y panel de alertas",
      "Lee los indicadores de tu región y trabaja las alertas desde un panel plegable.",
      [
        info("El resumen regional te muestra cuántos casos y personas hay y cuántas alertas están abiertas. El panel de alertas agrupa por caso: un renglón por caso, ordenado por gravedad y luego por antigüedad."),
        info("Toca un caso para desplegar sus alertas. Puedes cerrarlas todas con una [[nota|La nota explica qué hiciste. Queda registrada con la alerta y evita que se repita por un tiempo.]]."),
        regla("Las gravedades, de mayor a menor, son crítica, alta, media e informativa."),
      ],
      ["Cerrar una alerta sin hacer nada y con una nota vacía: la señal se pierde.", "Ignorar las alertas críticas por mirar primero las más antiguas."],
      ["El panel agrupa las alertas por caso.", "Se ordena por gravedad y luego por antigüedad.", "Cerrar con nota deja constancia de lo que hiciste."],
    ),
    cap(
      "C2",
      "las-alertas",
      "Las alertas: qué las crea y cómo se cierran",
      "Conoce las 5 reglas automáticas de alerta, su gravedad y cuánto tarda en volver una alerta cerrada.",
      [
        regla(`Alerta de seguimiento: un caso activo con ${DIAS_SIN_BITACORA} días o más desde su última bitácora validada. Gravedad alta en Vinculación, media en las otras etapas.`),
        regla("Alerta documental (plazo): una actividad cuyo plazo venció sin enviarse. Gravedad crítica si la actividad es crítica, alta si no."),
        regla("Alerta documental (PER no habilitado): una actividad crítica pendiente asignada a un PER inactivo. Gravedad crítica."),
        regla(`Alerta de validación pendiente: una actividad enviada hace más de ${DIAS_VALIDACION_PENDIENTE} días sin validar. Gravedad alta.`),
        regla(`Alerta de itinerario estancado: más de ${DIAS_ETAPA_ESTANCADA.VINCULACION} días en Vinculación, ${DIAS_ETAPA_ESTANCADA.CONEXION} en Conexión o ${DIAS_ETAPA_ESTANCADA.FINALIZACION} en Finalización con la actividad actual aún pendiente. Gravedad media.`),
        regla(`Silencio: si cierras una alerta con una nota, no se vuelve a crear la misma por ${SILENCIO} días. Pasado ese plazo, si el problema sigue, reaparece.`),
        ojo("Las alertas cerradas por el sistema (porque suspendiste o cerraste el caso) no activan ese silencio: no las cerró una persona."),
      ],
      ["Cerrar la alerta sin resolver el problema: reaparece al pasar el silencio.", "Esperar que una alerta se cierre sola: solo la cierran una nota tuya, una suspensión o el cierre del caso."],
      ["Hay cinco reglas automáticas de alerta.", `Cerrar con nota silencia la misma alerta por ${SILENCIO} días.`, "Suspender o cerrar el caso cierra sus alertas, sin silencio."],
    ),
    cap(
      "C3",
      "registro-de-ingresos",
      "Registro de ingresos y asignación de PER",
      "Registra a las personas que ingresan, controla los cupos y asígnales un PER.",
      [
        info("La nómina lista a las personas registradas. Su [[estado de ingreso|«Seleccionada» puede recibir un PER; «Lista de espera» aún no.]] se cambia desde la lista desplegable."),
        regla("Solo se asigna PER a una persona en estado «Seleccionada», una sola vez, y a un PER activo de tu región."),
        regla("Si algo no se cumple, el sistema responde, por ejemplo: «Solo se puede asignar PER a personas en estado Seleccionada.» o «No se puede asignar acompañamiento a un PER inactivo»."),
        info("Al asignar, se crea el caso con un código correlativo. Con un caso asignado, el estado ya no se administra desde la nómina, sino desde el caso."),
        info("Cada región tiene cupos: los casos activos ocupan un cupo y retiro o deserción lo liberan."),
      ],
      ["Intentar asignar a alguien en lista de espera.", "Asignar un PER inactivo o de otra región."],
      ["Primero se selecciona a la persona, luego se asigna el PER.", "Se asigna una sola vez, a un PER activo de tu región.", "Los cupos limitan los casos activos."],
    ),
    cap(
      "C4",
      "reingreso",
      "Reingreso: vincular a un caso anterior",
      "Registra a quien retoma el programa como un ingreso nuevo, vinculado a su caso anterior.",
      [
        regla("Un caso cerrado no se reabre. Si cambias el estado de un caso cerrado, el sistema responde: «El caso está cerrado y no puede volver a una etapa activa. Si la persona retoma, regístrala como un nuevo ingreso y vincúlala a este caso.»"),
        info("El vínculo es opcional y es uno de dos: un caso cerrado de la app o una [[referencia externa|Un código, año o programa de un caso fuera de la app. Nunca un nombre ni un RUN.]], no ambos."),
        regla("Si la referencia incluye un RUN, el sistema la rechaza: «La referencia del caso anterior no puede incluir un RUN. Usa un código o el año y el programa.»"),
        info("Un caso cerrado solo puede tener un reingreso. Se conserva todo su historial."),
      ],
      ["Escribir el nombre o el RUN de la persona en la referencia.", "Vincular un caso aún activo."],
      ["Quien retoma es un ingreso nuevo, no un caso reabierto.", "El vínculo es opcional: un caso de la app o una referencia externa.", "Nunca pongas RUN ni nombres en la referencia."],
    ),
    cap(
      "C5",
      "detalle-del-caso",
      "Acompañamientos: el detalle del caso",
      "Qué muestra el detalle de un caso y qué acciones tienes desde ahí.",
      [
        info("El detalle del caso reúne la etapa, el estado, el PER, el historial de actividades y las acciones de coordinación: validar, devolver, cambiar de etapa, suspender, retirar o reasignar."),
        info("Desde el historial puedes abrir cada actividad para leer su contenido y sus cambios de estado, y corregir o devolver lo que corresponda."),
        info("Más abajo, la práctica muestra el encabezado de un caso y su historial. Cada acción de coordinación tiene su capítulo."),
      ],
      ["Buscar una acción en el lugar equivocado: cada una se explica en su capítulo."],
      ["El detalle junta el estado del caso y las acciones de coordinación.", "El historial muestra todo lo ocurrido.", "Cada acción tiene su propio capítulo."],
    ),
    cap(
      "C6",
      "validar-y-devolver",
      "Validar, devolver y pedir corrección",
      "Revisa lo que el PER envía: valida, devuelve con una nota o reabre algo ya validado.",
      [
        regla("Solo se valida una actividad enviada por el PER. Si intentas validar otra, el sistema responde «Solo se puede validar una actividad enviada por el PER.»"),
        info("Al validar, se desbloquea la siguiente actividad de la etapa. Al devolver, la actividad queda «Devuelta» con tu nota; si no escribes nota, queda «Devuelto para correcciones»."),
        info("Si ves algo mal en una actividad ya validada, puedes [[reabrirla|Hay dos formas: pedir al PER que la edite, o dejarla de nuevo en revisión para decidir tú sin molestarlo.]] con un motivo. Así el PER recibe un aviso con tu texto."),
        ojo("Reabrir una actividad de una etapa anterior frena el avance hasta que se revalide."),
      ],
      ["Devolver sin explicar qué cambiar.", "Reabrir una validada sin escribir el motivo."],
      ["Valida solo lo enviado por el PER.", "Devuelve con una nota clara.", "Reabrir algo validado exige un motivo."],
    ),
    cap(
      "C7",
      "validar-bitacoras",
      "Validar bitácoras y habilitar la evaluación intermedia",
      "Valida las bitácoras del PER y habilita la evaluación intermedia cuando corresponde.",
      [
        regla(`Con ${N_BITACORAS} bitácoras validadas, la evaluación intermedia se habilita sola. Las enviadas sin validar no cuentan.`),
        info("Validar una bitácora realizada actualiza la fecha de la última sesión del caso. Devolverla la deja «Devuelta» con tu observación."),
        regla("Puedes habilitar la intermedia antes, a mano, pero solo durante la etapa Conexión y una sola vez."),
      ],
      ["Esperar las bitácoras validadas sin revisarlas: no se cuentan y puede nacer una alerta.", "Habilitar la intermedia dos veces."],
      [`Cuentan solo las bitácoras validadas: ${N_BITACORAS} habilitan la intermedia.`, "Puedes habilitarla antes, a mano, en Conexión.", "Validar una bitácora actualiza la última sesión del caso."],
    ),
    cap(
      "C8",
      "no-aplica",
      "Marcar «No aplica»",
      "Marca una actividad opcional como «No aplica» cuando no corresponde hacerla.",
      [
        info("«No aplica» es para actividades opcionales, como Reformular la Actividad 4 cuando el plan sigue bien. La actividad cuenta como resuelta para pasar de etapa y se desbloquea la siguiente."),
        info("Las actividades «No aplica» y las canceladas ya no admiten cambios."),
      ],
      ["Marcar «No aplica» una actividad obligatoria.", "Marcarla sin dejar una nota del motivo."],
      ["«No aplica» sirve para actividades opcionales.", "Cuenta como resuelta para avanzar.", "Ya no admite cambios."],
    ),
    cap(
      "C9",
      "avanzar-etapa",
      "Avanzar de etapa y avance forzado",
      "Pasa un caso a la etapa siguiente cuando cumple la puerta o, con motivo, fuérzalo.",
      [
        regla("La puerta de avance: todas las actividades de la etapa actual que cuentan deben estar validadas o marcadas «No aplica». Si faltan, el sistema bloquea el avance y lista lo que falta."),
        info("Si hace falta, puedes [[forzar el avance|Solo coordinación de la región o administración. Queda en auditoría con lo que faltaba.]] con un motivo."),
        regla("El Registro de Acompañamiento no cuenta para la puerta: puedes avanzar sin «terminar» las bitácoras."),
        ojo("Un caso suspendido no avanza: primero se retoma."),
      ],
      ["Forzar el avance sin motivo.", "Intentar avanzar un caso suspendido."],
      ["La puerta pide todo lo de la etapa validado o «No aplica».", "El avance forzado queda en auditoría.", "El Registro de Acompañamiento no cuenta para la puerta."],
    ),
    cap(
      "C10",
      "suspender-y-retomar",
      "Suspender y retomar un caso",
      "Pausa un caso por un motivo y retómalo en la misma etapa.",
      [
        regla("Solo se suspende un caso activo y el motivo es siempre obligatorio: «Suspender el caso requiere un motivo.»"),
        info("Al suspender, se cierran las alertas abiertas con la nota «Caso suspendido». El PER no registra bitácoras ni actividades."),
        regla("Un caso suspendido solo vuelve a su misma etapa, o pasa a retiro voluntario o deserción. Para avanzar o egresar, primero se retoma."),
        info("Al retomar, no se pasa por la puerta y los plazos pendientes se corren lo que duró la pausa. Los días sin bitácora se cuentan desde que se retomó."),
      ],
      ["Suspender sin motivo.", "Intentar egresar un caso suspendido."],
      ["Suspender exige un motivo y cierra las alertas.", "Un suspendido solo se retoma, se retira o deserta.", "Al retomar, los plazos se corren."],
    ),
    cap(
      "C11",
      "retiro-y-desercion",
      "Retiro voluntario y deserción",
      "Cierra un caso porque la persona se retira o deja de asistir.",
      [
        regla("Antes de cerrar por retiro o deserción, debe estar completado y validado el Formulario de Abandono de la persona acompañada."),
        info("El proceso es: inicias el retiro, el PER completa el formulario, tú lo validas y confirmas el cierre. Puedes cancelar el retiro si aún no cierras."),
        info("Al cerrar, lo pendiente queda «Cerrada por retiro» o «Cerrada por deserción»; las alertas se cierran y el cupo del PER se libera."),
      ],
      ["Intentar cerrar sin el formulario de abandono validado.", "Confundir el retiro (la persona decide) con la deserción (deja de asistir)."],
      ["El cierre exige el formulario de abandono validado.", "Lo pendiente se cancela con una nota del motivo.", "Retiro y deserción liberan el cupo."],
    ),
    cap(
      "C12",
      "egreso",
      "Egreso",
      "Cierra un caso que completó el programa.",
      [
        info("El egreso se registra cuando la Finalización está completa: la puerta se cumple con las actividades finales y la encuesta validadas."),
        regla("Egresar con la Finalización incompleta queda bloqueado, salvo que lo fuerces con rango. Al egresar, lo pendiente queda «Cerrada por egreso»."),
        ojo("Un caso egresado está cerrado: no se reabre. Si la persona retoma, es un ingreso nuevo."),
      ],
      ["Egresar sin la encuesta validada.", "Esperar reabrir un caso egresado."],
      ["El egreso exige la Finalización completa.", "Lo pendiente queda «Cerrada por egreso».", "Un caso cerrado no se reabre."],
    ),
    cap(
      "C13",
      "reasignar",
      "Reasignar un caso a otro PER",
      "Pasa un caso a otro PER de tu región.",
      [
        regla("Se reasigna a un PER activo de tu región, distinto del actual. Un caso cerrado no se reasigna: «No se puede reasignar un caso ya cerrado»."),
        info("Todas las actividades del caso pasan al PER nuevo, también las ya validadas y las observaciones pendientes. Las bitácoras conservan a su autor y el historial conserva quién hizo cada cosa."),
      ],
      ["Reasignar a un PER inactivo o de otra región.", "Reasignar al mismo PER que ya lo tiene."],
      ["Reasignas a un PER activo de tu región.", "Las actividades pasan al PER nuevo.", "El historial conserva a cada autor."],
    ),
    cap(
      "C14",
      "supervisiones",
      "Supervisiones de la dotación PER",
      "Lleva el control de las supervisiones técnicas con un semáforo.",
      [
        info("La pantalla de supervisiones muestra a cada PER con los días desde su última supervisión."),
        regla(`El semáforo cambia a amarillo con ${SUPERVISION_ALERT_DAYS.YELLOW} días sin supervisión y a rojo con ${SUPERVISION_ALERT_DAYS.RED}.`),
        info("Si un PER nunca tuvo una supervisión, no se inventa un número: aparece «sin supervisiones registradas»."),
      ],
      ["Dejar pasar el amarillo hasta el rojo.", "Registrar la supervisión con la fecha equivocada."],
      [`Amarillo a los ${SUPERVISION_ALERT_DAYS.YELLOW} días y rojo a los ${SUPERVISION_ALERT_DAYS.RED} días sin supervisión.`, "Registrar una supervisión reinicia el conteo.", "Sin registros no hay semáforo."],
    ),
    cap(
      "C15",
      "mapa-de-casos",
      "Mapa de todos los tipos de caso",
      "Ve en un solo diagrama los estados de un caso y los caminos permitidos y prohibidos.",
      [
        info("Un caso recorre tres etapas y termina en egreso, retiro voluntario o deserción. También puede quedar suspendido (una pausa)."),
        info("Las flechas continuas son avances; la flecha de línea punteada indica un nuevo ingreso. Las flechas tachadas están prohibidas: al tocarlas ves el mensaje real que da la app."),
      ],
      ["Esperar que un caso cerrado vuelva a una etapa.", "Intentar avanzar un caso suspendido."],
      ["Tres etapas, tres cierres y una pausa.", "Un caso cerrado no vuelve a una etapa activa.", "Suspendido solo se retoma o se retira."],
    ),
    cap(
      "C16",
      "recorrido-completo",
      "Recorrido completo desde coordinación",
      "Lleva un caso desde Conexión hasta el egreso, haciendo tú todos los pasos de coordinación.",
      [
        info("Este ejercicio junta todo. El PER lo simula el sistema con botones «Simular que el PER…». Tú validas y avanzas."),
        info("Fíjate en el orden: pasas a Finalización; el PER envía una actividad, tú la validas y se habilita la siguiente; al final egresas."),
      ],
      ["Intentar egresar antes de validar la encuesta.", "Olvidar validar una actividad: la siguiente no se habilita."],
      ["Cada actividad se valida antes de la siguiente.", "La puerta pide todo validado para avanzar.", "El egreso cierra el caso."],
    ),
    cap(
      "C17",
      "preguntas-y-glosario",
      "Preguntas frecuentes y glosario",
      "Respuestas rápidas y el significado de cada palabra que usa la app.",
      [
        info("¿Puedo reabrir un caso cerrado? No: se registra un ingreso nuevo vinculado. ¿Puedo avanzar un caso suspendido? No: primero se retoma."),
        info("¿Qué pasa con las alertas al cerrar un caso? Se cierran solas, sin silencio. ¿Y si cierro una alerta con nota? No vuelve por unos días."),
        info("Abajo está el glosario, armado con los nombres oficiales de la app."),
      ],
      ["Buscar una palabra que la app escribe distinto: el glosario usa los nombres oficiales."],
      ["Un caso cerrado no se reabre.", "Un caso suspendido primero se retoma.", "El glosario usa los nombres oficiales."],
    ),
  ],
};
