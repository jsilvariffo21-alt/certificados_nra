// =====================================================================
// ENCUESTA DE SATISFACCIÓN GENÉRICA · NeuroRehab Academy
// Una sola encuesta (Google Forms) para todos los cursos, webinars,
// mentorías y asesorías. El menú la crea, la vincula a esta hoja y activa
// el envío del certificado al responderla.
//
// Cada actividad tiene su propio enlace, con la actividad ya elegida: así
// cada respuesta libera solo el certificado de esa actividad.
//
// Puedes editar las preguntas en Google Forms cuando quieras, salvo los
// títulos "Correo electrónico", "RUT", "Nombre completo" y "Curso o
// actividad": el script los usa para saber qué certificado enviar y para
// completar en la hoja el nombre y el RUT que falten.
// =====================================================================

// {{CONTACTO}} se reemplaza por RESPONDER_A de Config.
const ENCUESTA = {
  TITULO: 'Encuesta de satisfacción · NeuroRehab Academy',
  DESCRIPCION:
    'Gracias por participar en una actividad de NeuroRehab Academy. Responder toma unos 3 minutos ' +
    'y, al enviar la encuesta, recibirás tu certificado por correo.\n\n' +
    'Responde con total honestidad: lo que no funcionó es justo lo que más nos sirve, y tu opinión ' +
    'no influye en la entrega del certificado.\n\n' +
    'Usamos tus datos para emitir tu certificado y mejorar nuestras actividades. Tus respuestas quedan ' +
    'asociadas a tu nombre y solo las ve el equipo de NRA. Si quieres revisar, corregir o eliminar tus ' +
    'datos, escríbenos a {{CONTACTO}}.',
  CONFIRMACION:
    '¡Gracias por tu opinión! Tu certificado llegará en unos minutos al correo con el que te inscribiste. ' +
    'Si no lo ves, revisa la carpeta de spam o escríbenos a {{CONTACTO}}.',
  NOMBRE_HOJA_RESPUESTAS: 'Respuestas encuesta',
  // Una actividad ya enviada sigue en la lista estos días, por si alguien responde más tarde.
  DIAS_EN_LISTA: 90,
  SIN_ACTIVIDADES: 'Aún no hay actividades cargadas',
};

const PROPIEDAD_ID_ENCUESTA_ = 'ID_ENCUESTA';

// ---------------------------------------------------------------------
// MENÚ
// ---------------------------------------------------------------------

function menuCrearEncuesta() {
  asegurarUsoDesdeLaHoja_();
  const ui = SpreadsheetApp.getUi();
  if (abrirEncuesta_()) {
    ui.alert('La encuesta ya está creada. Usa "Enlaces de la encuesta por actividad" para enviarla.');
    return;
  }
  const form = conCandado_(crearEncuesta_);
  if (!form) {
    ui.alert('Hay otro proceso en curso. Espera un minuto y vuelve a intentarlo.');
    return;
  }
  instalarActivadorEncuesta_();
  ui.alert('Encuesta creada',
    'Quedó vinculada a esta hoja y el envío del certificado al responderla está activado.\n\n' +
    'Para revisarla o editarla:\n' + form.getEditUrl() + '\n\n' +
    'Para enviarla, usa el menú "Enlaces de la encuesta por actividad".', ui.ButtonSet.OK);
}

function menuEnlacesEncuesta() {
  asegurarUsoDesdeLaHoja_();
  const ui = SpreadsheetApp.getUi();
  const form = abrirEncuesta_();
  if (!form) {
    ui.alert('Todavía no hay encuesta. Usa primero "Crear encuesta de satisfacción".');
    return;
  }
  const actividades = actividadesParaEncuesta_(leerTabla_(), new Date());
  const pregunta = sincronizarActividades_(form, actividades);
  if (!actividades.length) {
    ui.alert('No hay actividades por encuestar. Agrega primero a los participantes en "' +
      CONFIG.NOMBRE_HOJA_ALUMNOS + '".');
    return;
  }
  const mensajes = actividades.map(function (a) {
    return { actividad: a, texto: mensajeInvitacion_(a.curso, enlaceEncuesta_(form, pregunta, a.curso)) };
  });
  ui.showModalDialog(
    HtmlService.createHtmlOutput(htmlEnlaces_(mensajes)).setWidth(620).setHeight(520),
    'Enlaces de la encuesta por actividad');
}

// ---------------------------------------------------------------------
// CREACIÓN DEL FORMULARIO
// ---------------------------------------------------------------------

/** Abre la encuesta creada por este script, o null si no existe o está en la papelera. */
function abrirEncuesta_() {
  const id = PropertiesService.getScriptProperties().getProperty(PROPIEDAD_ID_ENCUESTA_);
  if (!id) return null;
  try {
    return DriveApp.getFileById(id).isTrashed() ? null : FormApp.openById(id);
  } catch (err) {
    console.error('No se pudo abrir la encuesta: ' + err);
    return null;
  }
}

function crearEncuesta_() {
  const libro = obtenerLibro_();
  const actividades = actividadesParaEncuesta_(leerTabla_(), new Date());
  // Desde julio de 2026 Google crea los formularios sin publicar: se pide publicado.
  const form = FormApp.create(ENCUESTA.TITULO, true);
  try {
    const conContacto = function (t) { return t.replace('{{CONTACTO}}', CONFIG.RESPONDER_A || CONFIG.CORREO_ALERTAS); };
    form.setDescription(conContacto(ENCUESTA.DESCRIPCION))
      .setConfirmationMessage(conContacto(ENCUESTA.CONFIRMACION))
      .setProgressBar(true)
      .setAllowResponseEdits(false)
      .setShowLinkToRespondAgain(false);
    agregarPreguntas_(form);
    sincronizarActividades_(form, actividades);
    vincularRespuestas_(form, libro);
  } catch (err) {
    DriveApp.getFileById(form.getId()).setTrashed(true); // no dejar una encuesta a medias
    throw err;
  }
  PropertiesService.getScriptProperties().setProperty(PROPIEDAD_ID_ENCUESTA_, form.getId());
  moverJuntoALaHoja_(form, libro);
  return form;
}

function agregarPreguntas_(form) {
  // --- 1. Datos para el certificado (los títulos deben estar en CONFIG.PREGUNTAS_FORM) ---
  form.addSectionHeaderItem().setTitle('1. Tus datos para el certificado');
  form.addTextItem()
    .setTitle('Correo electrónico')
    .setHelpText('El mismo con el que te inscribiste.')
    .setValidation(FormApp.createTextValidation()
      .setHelpText('Escribe un correo válido, por ejemplo nombre@correo.cl')
      .requireTextIsEmail().build())
    .setRequired(true);
  form.addTextItem()
    .setTitle('RUT')
    .setHelpText('Con dígito verificador, por ejemplo 12.345.678-5. Si no tienes RUT chileno, escribe tu número de documento.')
    .setRequired(true);
  form.addTextItem()
    .setTitle('Nombre completo')
    .setRequired(true);
  form.addListItem()
    .setTitle('Curso o actividad')
    .setHelpText('Revisa que sea la actividad en la que participaste.')
    .setChoiceValues([ENCUESTA.SIN_ACTIVIDADES])
    .setRequired(true);

  // --- 2. Experiencia ---
  form.addPageBreakItem().setTitle('2. Tu experiencia');
  form.addScaleItem()
    .setTitle('En general, ¿qué tan satisfactoria fue la actividad para ti?')
    .setBounds(1, 5)
    .setLabels('Nada satisfactoria', 'Muy satisfactoria')
    .setRequired(true);
  form.addGridItem()
    .setTitle('¿Qué tan de acuerdo estás con estas afirmaciones?')
    .setHelpText('1 = muy en desacuerdo · 5 = muy de acuerdo')
    .setRows([
      'La actividad respondió a lo que necesitaba',
      'Los contenidos fueron claros y bien organizados',
      'La evidencia presentada fue clara y actualizada',
      'El nivel de profundidad fue adecuado para mí',
      'Quienes enseñaron explicaron con claridad y respondieron las preguntas',
      'Los ejemplos y casos me ayudaron a comprender',
      'Puedo aplicar pronto algo de lo que aprendí',
      'La duración, los horarios y la coordinación funcionaron bien',
    ])
    .setColumns(['1', '2', '3', '4', '5'])
    .setRequired(true);
  form.addScaleItem()
    .setTitle('De 0 a 10, ¿qué tan probable es que recomiendes NeuroRehab Academy a un colega o conocido?')
    .setBounds(0, 10)
    .setLabels('Nada probable', 'Muy probable')
    .setRequired(true);

  // --- 3. Comentarios (todo opcional) ---
  form.addPageBreakItem().setTitle('3. Cuéntanos más').setHelpText('Esta parte es opcional.');
  form.addParagraphTextItem().setTitle('¿Qué idea o herramienta te llevas que más te sirvió?');
  form.addParagraphTextItem().setTitle('¿Qué faltó, quedó poco claro o podríamos mejorar?');
  form.addParagraphTextItem().setTitle('¿Qué temas te gustaría ver en próximos cursos o webinars?');
  form.addParagraphTextItem()
    .setTitle('Si quieres, déjanos un breve testimonio sobre tu experiencia')
    .setHelpText('Solo lo publicaremos si lo autorizas en la pregunta siguiente.');
  form.addMultipleChoiceItem()
    .setTitle('¿Nos autorizas a publicar tu testimonio en las redes o la web de NRA?')
    .setHelpText('Puedes retirar tu autorización cuando quieras. Si no respondes, no lo publicaremos.')
    .setChoiceValues(['Sí, con mi nombre y profesión', 'Sí, sin mi nombre', 'No']);
  form.addMultipleChoiceItem()
    .setTitle('¿Quieres recibir en tu correo información sobre próximas actividades de NRA?')
    .setChoiceValues(['Sí', 'No']);
}

/** Guarda las respuestas en esta misma hoja: así funciona el activador del certificado. */
function vincularRespuestas_(form, libro) {
  const antes = {};
  libro.getSheets().forEach(function (h) { antes[h.getSheetId()] = true; });
  form.setDestination(FormApp.DestinationType.SPREADSHEET, libro.getId());
  try { // el nombre de la pestaña es solo para ordenar: si falla, la encuesta funciona igual
    SpreadsheetApp.flush();
    const nuevas = SpreadsheetApp.openById(libro.getId()).getSheets()
      .filter(function (h) { return !antes[h.getSheetId()]; });
    if (nuevas.length === 1 && !libro.getSheetByName(ENCUESTA.NOMBRE_HOJA_RESPUESTAS)) {
      nuevas[0].setName(ENCUESTA.NOMBRE_HOJA_RESPUESTAS);
    }
  } catch (err) {
    console.error('No se pudo renombrar la pestaña de respuestas: ' + err);
  }
}

function moverJuntoALaHoja_(form, libro) {
  try {
    const carpetas = DriveApp.getFileById(libro.getId()).getParents();
    if (carpetas.hasNext()) DriveApp.getFileById(form.getId()).moveTo(carpetas.next());
  } catch (err) {
    console.error('No se pudo mover la encuesta a la carpeta de la hoja: ' + err);
  }
}

// ---------------------------------------------------------------------
// ACTIVIDADES Y ENLACES
// ---------------------------------------------------------------------

/**
 * Actividades de la hoja que deben aparecer en la encuesta: las que tienen
 * certificados pendientes y las de los últimos DIAS_EN_LISTA días.
 * Devuelve [{ curso, pendientes }], primero las que tienen pendientes.
 */
function actividadesParaEncuesta_(tabla, hoy) {
  const m = tabla.mapa;
  const desde = hoy.getTime() - ENCUESTA.DIAS_EN_LISTA * 24 * 60 * 60 * 1000;
  const porClave = {};
  tabla.filas.forEach(function (f) {
    const curso = String(f[m.curso] || '').replace(/\s+/g, ' ').trim();
    const estado = String(f[m.estado] || '').trim();
    if (!curso || !f[m.correo] || estado === ESTADO.ANULADO) return;
    const pendiente = estado !== ESTADO.ENVIADO;
    const fecha = f[m.fecha] ? new Date(f[m.fecha]).getTime() : NaN;
    if (!pendiente && !(fecha >= desde)) return;
    const clave = normalizarTexto_(curso);
    if (!porClave[clave]) porClave[clave] = { curso: curso, pendientes: 0 };
    if (pendiente) porClave[clave].pendientes++;
  });
  return Object.keys(porClave).map(function (k) { return porClave[k]; })
    .sort(function (a, b) {
      return (b.pendientes > 0) - (a.pendientes > 0) || a.curso.localeCompare(b.curso);
    });
}

/** Pone en la lista desplegable las actividades de la hoja. Devuelve la pregunta. */
function sincronizarActividades_(form, actividades) {
  const nombres = CONFIG.PREGUNTAS_FORM.curso.map(normalizarTexto_);
  const item = form.getItems(FormApp.ItemType.LIST).filter(function (i) {
    return nombres.indexOf(normalizarTexto_(i.getTitle())) !== -1;
  })[0];
  if (!item) {
    throw new Error('La encuesta no tiene la lista desplegable "Curso o actividad". ' +
      'Vuelve a ponerle ese título en Google Forms.');
  }
  const pregunta = item.asListItem();
  pregunta.setChoiceValues(actividades.length
    ? actividades.map(function (a) { return a.curso; })
    : [ENCUESTA.SIN_ACTIVIDADES]);
  return pregunta;
}

/** Enlace a la encuesta con la actividad ya elegida. */
function enlaceEncuesta_(form, pregunta, curso) {
  const largo = form.createResponse()
    .withItemResponse(pregunta.createResponse(curso))
    .toPrefilledUrl();
  try {
    return form.shortenFormUrl(largo);
  } catch (err) {
    return largo;
  }
}

function mensajeInvitacion_(curso, enlace) {
  return 'Hola, gracias por participar en "' + curso + '" con NeuroRehab Academy.\n\n' +
    'Para recibir tu certificado, responde esta breve encuesta (3 minutos). ' +
    'Usa el mismo correo con el que te inscribiste:\n' + enlace + '\n\n' +
    'El certificado te llegará por correo en unos minutos.\n\nEquipo NeuroRehab Academy';
}

function htmlEnlaces_(mensajes) {
  const h = escaparHtml_;
  return '<style>body{font-family:Arial,sans-serif;color:#333;font-size:14px}' +
    'h3{color:' + CONFIG.COLOR_PRIMARIO + ';margin:18px 0 4px}p{margin:0 0 6px}' +
    'textarea{width:100%;height:150px;box-sizing:border-box;font:13px Arial,sans-serif;padding:8px}' +
    'button{background:' + CONFIG.COLOR_ACENTO + ';color:#fff;border:0;border-radius:4px;padding:8px 14px;cursor:pointer}</style>' +
    '<p>Copia el mensaje de la actividad y envíalo a sus participantes por correo o WhatsApp.</p>' +
    mensajes.map(function (m) {
      return '<h3>' + h(m.actividad.curso) + '</h3>' +
        '<p>Certificados pendientes: ' + m.actividad.pendientes + '</p>' +
        '<textarea readonly aria-label="Mensaje para ' + h(m.actividad.curso) + '">' + h(m.texto) + '</textarea>' +
        '<button type="button">Copiar mensaje</button>';
    }).join('') +
    '<script>document.querySelectorAll("button").forEach(function(b){b.addEventListener("click",function(){' +
    'b.previousElementSibling.select();b.textContent=document.execCommand("copy")?"Copiado":"Usa Cmd + C";});});</script>';
}

// ---------------------------------------------------------------------
// REVISIÓN (la usa "Revisar configuración")
// ---------------------------------------------------------------------

function revisarEncuesta_() {
  const form = abrirEncuesta_();
  if (!form) return '• Encuesta sin crear (menú > Crear encuesta de satisfacción).';
  const titulos = form.getItems().map(function (i) { return normalizarTexto_(i.getTitle()); });
  const faltan = ['correo', 'rut', 'nombre', 'curso'].filter(function (k) {
    const opciones = k === 'nombre' ? preguntasNombre_() : CONFIG.PREGUNTAS_FORM[k];
    return !opciones.some(function (n) { return titulos.indexOf(normalizarTexto_(n)) !== -1; });
  });
  if (faltan.length) return '✗ A la encuesta le falta la pregunta de: ' + faltan.join(', ') + '.';
  if (!form.isPublished()) return '✗ La encuesta no está publicada: ábrela en Google Forms y pulsa Publicar.';
  if (!form.isAcceptingResponses()) return '✗ La encuesta no está aceptando respuestas.';
  return '✓ Encuesta creada, publicada y con las preguntas necesarias.';
}
