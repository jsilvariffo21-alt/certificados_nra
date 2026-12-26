// =====================================================================
// SISTEMA DE CERTIFICADOS · NeuroRehab Academy
// Google Sheets (base de datos) + Slides (diseño) + Drive (PDF) + Gmail
// + validador web público + QR + envío al responder la encuesta.
//
// Seguridad: la aplicación web pública ejecuta este proyecto con tu cuenta.
// Por eso solo doGet() y buscarCertificado() quedan abiertos a visitantes.
// Las funciones del menú y del activador comprueban quién las llama, y
// todo lo interno termina en "_" (Apps Script no deja llamarlo desde la web).
// =====================================================================

// ---------------------------------------------------------------------
// 1. VALIDADOR WEB PÚBLICO
// ---------------------------------------------------------------------

/** Página pública del validador. Acepta ?codigo=NRA-2026-XXXXXX (lo usa el QR). */
function doGet(e) {
  const codigo = normalizarCodigo_(e && e.parameter ? e.parameter.codigo : '');
  const plantilla = HtmlService.createTemplateFromFile('Validador');
  plantilla.codigoInicial = codigo;
  plantilla.resultadoInicial = JSON.stringify(codigo ? buscarCertificado(codigo) : null);
  plantilla.colorPrimario = CONFIG.COLOR_PRIMARIO;
  plantilla.colorAcento = CONFIG.COLOR_ACENTO;
  return plantilla.evaluate()
    .setTitle('Validador de certificados | NeuroRehab Academy')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL); // permite insertarlo en el sitio web de NRA
}

/**
 * Busca un código y devuelve solo lo necesario para verificar el certificado.
 * El RUT se muestra enmascarado (protección de datos personales).
 * Pública a propósito: la llama la página del validador.
 */
function buscarCertificado(codigoBuscado) {
  const codigo = normalizarCodigo_(codigoBuscado);
  if (!codigo) return { estado: 'invalido' };
  const resultado = buscarCodigo_(codigo);
  registrarValidacion_(codigo, resultado);
  return resultado;
}

function buscarCodigo_(codigo) {

  const tabla = leerTabla_();
  const m = tabla.mapa;
  for (let i = 0; i < tabla.filas.length; i++) {
    const f = tabla.filas[i];
    if (normalizarCodigo_(f[m.codigo]) !== codigo) continue;

    const estado = String(f[m.estado] || '').trim();
    if (estado === ESTADO.ANULADO) {
      return { estado: 'anulado', codigo: codigo };
    }
    if (estado !== ESTADO.ENVIADO) break; // código reservado pero aún no emitido

    return {
      estado: 'valido',
      codigo: codigo,
      nombre: String(f[m.nombre]),
      rut: enmascararRut_(f[m.rut]),
      curso: String(f[m.curso]),
      tipo: m.tipo !== undefined ? String(f[m.tipo] || '') : '',
      horas: String(f[m.horas]),
      fecha: formatearFecha_(f[m.fecha], tabla.zonaHoraria),
    };
  }
  return { estado: 'no_encontrado', codigo: codigo };
}

/** Auditoría: cada consulta al validador queda en la pestaña Log_Validaciones. */
function registrarValidacion_(codigo, resultado) {
  try {
    const libro = obtenerLibro_();
    let hoja = libro.getSheetByName(CONFIG.NOMBRE_HOJA_LOG_VALIDACIONES);
    if (!hoja) {
      hoja = libro.insertSheet(CONFIG.NOMBRE_HOJA_LOG_VALIDACIONES);
      hoja.appendRow(['Fecha y hora', 'Código consultado', 'Resultado', 'Participante', 'Programa']);
      hoja.setFrozenRows(1);
    }
    const textos = { valido: 'Válido', anulado: 'Anulado', no_encontrado: 'No encontrado' };
    const valido = resultado.estado === 'valido';
    hoja.appendRow([new Date(), codigo, textos[resultado.estado] || resultado.estado,
      valido ? resultado.nombre : '-', valido ? resultado.curso : '-']);
  } catch (err) {
    console.error('No se pudo registrar la validación: ' + err);
  }
}

// ---------------------------------------------------------------------
// 2. MENÚ EN GOOGLE SHEETS
// ---------------------------------------------------------------------

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('🎓 NeuroRehab Academy')
    .addItem('Generar y enviar pendientes', 'menuGenerarPendientes')
    .addItem('Enviar solo la fila seleccionada', 'menuEnviarFilaSeleccionada')
    .addSeparator()
    .addItem('Crear encuesta de satisfacción', 'menuCrearEncuesta')
    .addItem('Enlaces de la encuesta por actividad', 'menuEnlacesEncuesta')
    .addSeparator()
    .addItem('Revisar configuración', 'menuRevisarConfiguracion')
    .addItem('Activar envío al responder la encuesta', 'menuInstalarActivadorEncuesta')
    .addToUi();
}

function menuGenerarPendientes() {
  asegurarUsoDesdeLaHoja_();
  const ui = SpreadsheetApp.getUi();
  const resumen = conCandado_(function () {
    return procesarPendientes_({ origen: 'menu' });
  });
  if (!resumen) {
    ui.alert('Ya hay un envío en curso. Espera un minuto y vuelve a intentarlo.');
    return;
  }
  ui.alert('Proceso finalizado', textoResumen_(resumen), ui.ButtonSet.OK);
}

function menuEnviarFilaSeleccionada() {
  asegurarUsoDesdeLaHoja_();
  const ui = SpreadsheetApp.getUi();
  const hoja = SpreadsheetApp.getActiveSheet();
  if (hoja.getName() !== CONFIG.NOMBRE_HOJA_ALUMNOS) {
    ui.alert('Selecciona una fila en la pestaña "' + CONFIG.NOMBRE_HOJA_ALUMNOS + '".');
    return;
  }
  const numFila = hoja.getActiveRange().getRow();
  if (numFila < 2) {
    ui.alert('Selecciona una fila con datos (no la fila de encabezados).');
    return;
  }
  const r = ui.alert('Enviar certificado',
    '¿Generar y enviar el certificado de la fila ' + numFila + '? (se envía aunque no haya respondido la encuesta)',
    ui.ButtonSet.YES_NO);
  if (r !== ui.Button.YES) return;

  const resultado = conCandado_(function () {
    const tabla = leerTabla_();
    return procesarFila_(tabla, numFila, { origen: 'manual', ignorarEncuesta: true });
  });
  if (!resultado) {
    ui.alert('Ya hay un envío en curso. Espera un minuto y vuelve a intentarlo.');
    return;
  }
  const mensajes = {
    enviado: 'Certificado enviado.',
    ya_enviado: 'Esta fila ya estaba enviada (o anulada). Para reenviar, borra el contenido de la columna Estado.',
    vacia: 'La fila no tiene nombre o correo.',
    error: 'No se pudo enviar. Revisa la columna Detalle o la pestaña "' + CONFIG.NOMBRE_HOJA_REGISTRO + '".',
    sin_cupo: 'Se acabó el cupo diario de correos de Gmail. Inténtalo mañana.',
  };
  ui.alert(mensajes[resultado] || resultado);
}

function menuInstalarActivadorEncuesta() {
  asegurarUsoDesdeLaHoja_();
  SpreadsheetApp.getUi().alert(instalarActivadorEncuesta_()
    ? 'Listo. Desde ahora, cada respuesta de la encuesta vinculada a esta hoja envía el certificado.'
    : 'El envío automático al responder la encuesta ya estaba activado.');
}

/** Crea el activador si no existe. Devuelve true si lo creó. */
function instalarActivadorEncuesta_() {
  const yaExiste = ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === 'alEnviarEncuesta';
  });
  if (yaExiste) return false;
  ScriptApp.newTrigger('alEnviarEncuesta').forSpreadsheet(obtenerLibro_()).onFormSubmit().create();
  return true;
}

function menuRevisarConfiguracion() {
  asegurarUsoDesdeLaHoja_();
  SpreadsheetApp.getUi().alert('Revisión de configuración', revisarConfiguracion_().join('\n'),
    SpreadsheetApp.getUi().ButtonSet.OK);
}

// ---------------------------------------------------------------------
// 3. ENVÍO AL RESPONDER LA ENCUESTA (activador "Al enviarse el formulario")
// ---------------------------------------------------------------------

function alEnviarEncuesta(e) {
  if (!esActivadorDelProyecto_(e)) throw new Error('Llamada no autorizada.');

  const respuesta = leerRespuestaFormulario_(e.namedValues || {});
  if (!respuesta.correo && !respuesta.rut) {
    registrar_('Encuesta sin correo ni RUT', 'La respuesta no trae correo ni RUT. Revisa que el formulario los pida.', '', '');
    return;
  }

  const resultado = conCandado_(function () {
    const tabla = leerTabla_();
    const filas = buscarFilasDeEncuesta_(tabla, respuesta);
    if (filas.length === 0) {
      registrar_('Encuesta sin coincidencia',
        'No hay una fila en "' + CONFIG.NOMBRE_HOJA_ALUMNOS + '" con estos datos. ' +
        'Agrega la fila, escribe la fecha en la columna Encuesta y usa "Enviar solo la fila seleccionada".' +
        (respuesta.rut ? ' RUT: ' + respuesta.rut + '.' : '') +
        (respuesta.curso ? ' Curso: ' + respuesta.curso + '.' : ''),
        respuesta.correo, '');
      alertarEncuestaSinCoincidencia_(respuesta, e.namedValues || {});
      return [];
    }
    const resultados = [];
    filas.forEach(function (numFila) {
      marcarEncuesta_(tabla, numFila);
      completarDatosDesdeEncuesta_(tabla, numFila, respuesta);
      const r = procesarFila_(tabla, numFila, { origen: 'encuesta', ignorarEncuesta: true });
      if (r === 'error') alertarCertificadoDetenido_(tabla, numFila);
      resultados.push(r);
    });
    return resultados;
  }, 5 * 60 * 1000);

  if (resultado === null) {
    registrar_('Encuesta sin procesar', 'Había otro envío en curso. Copia a la fila los datos que falten desde la pestaña de respuestas ' +
      'y usa "Enviar solo la fila seleccionada".',
      respuesta.correo, '');
  }
}

/** Extrae correo, RUT, nombre y curso de la respuesta, aceptando variantes del nombre de la pregunta. */
function leerRespuestaFormulario_(namedValues) {
  const porClave = {};
  Object.keys(namedValues).forEach(function (k) {
    const v = namedValues[k];
    porClave[normalizarTexto_(k)] = String(Array.isArray(v) ? v[0] : v || '').trim();
  });
  function buscar(opciones) {
    for (let i = 0; i < opciones.length; i++) {
      const v = porClave[normalizarTexto_(opciones[i])];
      if (v) return v;
    }
    return '';
  }
  return {
    correo: buscar(CONFIG.PREGUNTAS_FORM.correo).toLowerCase(),
    rut: buscar(CONFIG.PREGUNTAS_FORM.rut),
    nombre: buscar(preguntasNombre_()),
    curso: buscar(CONFIG.PREGUNTAS_FORM.curso),
  };
}

/** Títulos posibles de la pregunta del nombre. Se pueden cambiar con PREGUNTAS_FORM.nombre en Config. */
function preguntasNombre_() {
  return CONFIG.PREGUNTAS_FORM.nombre || ['Nombre completo', 'Nombre y apellido', 'Nombre y apellidos', 'Nombre'];
}

/**
 * Pasa a la fila el nombre y el RUT que la persona escribió en la encuesta.
 * - RUT: se escribe si la celda está vacía o tiene un RUT no válido.
 * - Nombre: se escribe si la celda está vacía o si la respuesta lo completa
 *   ("Carlos Ahumada" -> "Carlos Ahumada Romero").
 * Un dato distinto nunca reemplaza al de la hoja: queda anotado en Registro.
 * Las filas ya enviadas o anuladas no se tocan (el validador lee de ellas).
 */
function completarDatosDesdeEncuesta_(tabla, numFila, respuesta) {
  const m = tabla.mapa;
  const f = tabla.filas[numFila - 2];
  const estado = String(f[m.estado] || '').trim();
  if (estado === ESTADO.ENVIADO || estado === ESTADO.ANULADO) return;

  const distintos = [];
  function escribir(columna, valor) {
    // Formato de texto: conserva ceros iniciales y evita que se lea como fecha o número
    tabla.hoja.getRange(numFila, columna + 1).setNumberFormat('@').setValue(valor);
    f[columna] = valor;
  }

  const nombreHoja = String(f[m.nombre] || '').trim();
  const nombre = limpiarNombre_(respuesta.nombre);
  if (nombre && normalizarTexto_(nombre) !== normalizarTexto_(nombreHoja)) {
    if (!nombreHoja || nombreCompleta_(nombreHoja, nombre)) escribir(m.nombre, nombre);
    else if (!nombreCompleta_(nombre, nombreHoja)) distintos.push('Nombre: ' + nombre);
  }

  const rutHoja = String(f[m.rut] || '').trim();
  const rut = limpiarDocumento_(respuesta.rut);
  if (rut && limpiarRut_(rut) !== limpiarRut_(rutHoja)) {
    if (!rutHoja || (CONFIG.VALIDAR_RUT_CHILENO && !rutEsValido_(rutHoja))) escribir(m.rut, rut);
    else distintos.push('RUT: ' + rut);
  }

  if (distintos.length) {
    registrar_('Encuesta con datos distintos', 'Fila ' + numFila + ': se usó lo que dice la hoja. En la encuesta escribió ' +
      distintos.join(' · ') + '.', String(f[m.correo] || ''), '');
  }
}

/**
 * Filas que corresponden a la respuesta: coincide el correo O el RUT
 * (basta uno). Si el formulario pregunta Curso, además tiene que coincidir.
 */
function buscarFilasDeEncuesta_(tabla, respuesta) {
  const m = tabla.mapa;
  const rutRespuesta = limpiarRut_(respuesta.rut);
  const resultado = [];
  tabla.filas.forEach(function (f, i) {
    const mismoCorreo = respuesta.correo && String(f[m.correo]).trim().toLowerCase() === respuesta.correo;
    const mismoRut = rutRespuesta.length >= 7 && limpiarRut_(f[m.rut]) === rutRespuesta;
    if (!mismoCorreo && !mismoRut) return;
    if (respuesta.curso && normalizarTexto_(f[m.curso]) !== normalizarTexto_(respuesta.curso)) return;
    resultado.push(i + 2);
  });
  return resultado;
}

/** Avisa por correo al equipo cuando alguien responde y no está en la hoja. */
function alertarEncuestaSinCoincidencia_(respuesta, namedValues) {
  if (!CONFIG.CORREO_ALERTAS) return;
  try {
    const h = escaparHtml_;
    const marca = (namedValues['Marca temporal'] || [''])[0] || new Date().toString();
    MailApp.sendEmail({
      to: CONFIG.CORREO_ALERTAS,
      subject: '⚠️ Certificados NRA: encuesta respondida por alguien que no está en la hoja',
      name: CONFIG.NOMBRE_REMITENTE,
      htmlBody: '<p>Revisión manual en la pestaña <strong>' + h(CONFIG.NOMBRE_HOJA_ALUMNOS) + '</strong>.</p><ul>' +
        '<li><b>Nombre:</b> ' + h((namedValues['Nombre completo'] || [''])[0] || 'N/A') + '</li>' +
        '<li><b>Correo:</b> ' + h(respuesta.correo || 'N/A') + '</li>' +
        '<li><b>RUT:</b> ' + h(respuesta.rut || 'N/A') + '</li>' +
        '<li><b>Curso:</b> ' + h(respuesta.curso || 'N/A') + '</li>' +
        '<li><b>Fecha:</b> ' + h(marca) + '</li></ul>' +
        '<p>Agrega o corrige la fila, escribe la fecha en la columna Encuesta y usa ' +
        '"Enviar solo la fila seleccionada".</p>',
    });
  } catch (err) {
    console.error('No se pudo enviar la alerta: ' + err);
  }
}

/** Avisa al equipo cuando alguien respondió la encuesta y su certificado no pudo salir. */
function alertarCertificadoDetenido_(tabla, numFila) {
  if (!CONFIG.CORREO_ALERTAS) return;
  try {
    const h = escaparHtml_;
    const f = tabla.filas[numFila - 2];
    MailApp.sendEmail({
      to: CONFIG.CORREO_ALERTAS,
      subject: '⚠️ Certificados NRA: una persona respondió la encuesta y su certificado no salió',
      name: CONFIG.NOMBRE_REMITENTE,
      htmlBody: '<p>Revisa la <strong>fila ' + numFila + '</strong> de la pestaña <strong>' +
        h(CONFIG.NOMBRE_HOJA_ALUMNOS) + '</strong>.</p><ul>' +
        '<li><b>Nombre:</b> ' + h(f[tabla.mapa.nombre] || 'N/A') + '</li>' +
        '<li><b>Correo:</b> ' + h(f[tabla.mapa.correo] || 'N/A') + '</li>' +
        '<li><b>Motivo:</b> ' + h(tabla.ultimoError || 'Revisa la pestaña Registro') + '</li></ul>' +
        '<p>Corrige la fila y usa "Enviar solo la fila seleccionada".</p>',
    });
  } catch (err) {
    console.error('No se pudo enviar la alerta: ' + err);
  }
}

function marcarEncuesta_(tabla, numFila) {
  if (tabla.mapa.encuesta === undefined) return;
  const celda = tabla.hoja.getRange(numFila, tabla.mapa.encuesta + 1);
  if (!celda.getValue()) celda.setValue(new Date());
  tabla.filas[numFila - 2][tabla.mapa.encuesta] = new Date();
}

// ---------------------------------------------------------------------
// 4. MOTOR DE GENERACIÓN (código + Slides + QR + PDF + correo)
// ---------------------------------------------------------------------

function procesarPendientes_(opciones) {
  const tabla = leerTabla_();
  const m = tabla.mapa;
  const resumen = { enviados: 0, errores: 0, sinEncuesta: 0, pendientes: 0, sinCupo: false };

  for (let i = 0; i < tabla.filas.length; i++) {
    const f = tabla.filas[i];
    const estado = String(f[m.estado] || '').trim();
    if (!f[m.correo] || estado === ESTADO.ENVIADO || estado === ESTADO.ANULADO) continue;

    if (resumen.enviados + resumen.errores >= CONFIG.MAX_POR_EJECUCION || resumen.sinCupo) {
      resumen.pendientes++;
      continue;
    }
    const r = procesarFila_(tabla, i + 2, opciones);
    if (r === 'enviado') resumen.enviados++;
    else if (r === 'error') resumen.errores++;
    else if (r === 'sin_encuesta') resumen.sinEncuesta++;
    else if (r === 'sin_cupo') { resumen.sinCupo = true; resumen.pendientes++; }
  }
  return resumen;
}

/**
 * Procesa una fila (numFila empieza en 1, como en la hoja).
 * Devuelve: enviado | ya_enviado | vacia | sin_encuesta | sin_cupo | error
 */
function procesarFila_(tabla, numFila, opciones) {
  const m = tabla.mapa;
  const hoja = tabla.hoja;
  const f = tabla.filas[numFila - 2];
  if (!f) return 'vacia';

  const nombre = String(f[m.nombre] || '').trim();
  const correo = String(f[m.correo] || '').trim();
  const estado = String(f[m.estado] || '').trim();
  if (!correo) return 'vacia';
  if (estado === ESTADO.ENVIADO || estado === ESTADO.ANULADO) return 'ya_enviado';

  if (CONFIG.REQUIERE_ENCUESTA && !opciones.ignorarEncuesta &&
      m.encuesta !== undefined && !f[m.encuesta]) {
    return 'sin_encuesta';
  }
  if (!nombre) return 'vacia'; // después de la encuesta: el nombre puede llegar con la respuesta
  if (MailApp.getRemainingDailyQuota() < 1) return 'sin_cupo';

  let codigo = normalizarCodigo_(f[m.codigo]);
  try {
    // Validaciones de datos
    const faltan = ['curso', 'horas', 'fecha'].filter(function (k) {
      return String(f[m[k]] === null || f[m[k]] === undefined ? '' : f[m[k]]).trim() === '';
    });
    if (faltan.length) {
      throw new Error('Falta completar en la hoja: ' + faltan.map(function (k) { return COLUMNAS[k]; }).join(', ') + '.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) throw new Error('Correo no válido: ' + correo);
    const rutTexto = String(f[m.rut] || '').trim();
    if (rutTexto && CONFIG.VALIDAR_RUT_CHILENO && !rutEsValido_(rutTexto)) {
      throw new Error('RUT no válido (dígito verificador): ' + rutTexto);
    }
    const tipo = m.tipo !== undefined ? String(f[m.tipo] || '').trim() : '';
    const idPlantilla = elegirPlantilla_(tipo);

    // 1. Código único (se guarda de inmediato para no cambiarlo nunca)
    if (!codigo) {
      codigo = crearCodigoUnico_(codigosExistentes_(tabla));
      hoja.getRange(numFila, m.codigo + 1).setValue(codigo);
      f[m.codigo] = codigo;
    }

    const datos = {
      nombre: nombre,
      correo: correo,
      rut: rutTexto && CONFIG.VALIDAR_RUT_CHILENO ? formatearRut_(rutTexto) : rutTexto,
      curso: String(f[m.curso] || '').trim(),
      tipo: tipo,
      horas: String(f[m.horas] === '' || f[m.horas] === null ? '' : f[m.horas]),
      fecha: formatearFecha_(f[m.fecha], tabla.zonaHoraria),
      fechaLarga: formatearFechaLarga_(f[m.fecha], tabla.zonaHoraria),
      codigo: codigo,
      enlace: enlaceVerificacion_(codigo),
    };

    // 2. PDF desde la plantilla de Slides
    const carpeta = DriveApp.getFolderById(CONFIG.ID_CARPETA_DESTINO);
    const pdfBlob = generarPdf_(idPlantilla, carpeta, datos);
    const archivoPdf = carpeta.createFile(pdfBlob);

    // 3. Correo
    const opcionesCorreo = {
      to: correo,
      subject: 'Certificado de participación - ' + datos.curso + ' | NeuroRehab Academy',
      htmlBody: cuerpoCorreo_(datos, opciones.origen === 'encuesta'),
      name: CONFIG.NOMBRE_REMITENTE,
      attachments: [pdfBlob],
    };
    if (CONFIG.RESPONDER_A) opcionesCorreo.replyTo = CONFIG.RESPONDER_A;
    MailApp.sendEmail(opcionesCorreo);

    // 4. Estado (justo después del envío, para no duplicar si algo falla después)
    hoja.getRange(numFila, m.estado + 1).setValue(ESTADO.ENVIADO);
    f[m.estado] = ESTADO.ENVIADO;
    hoja.getRange(numFila, m.pdf + 1).setValue(archivoPdf.getUrl());
    if (m.fechaEnvio !== undefined) hoja.getRange(numFila, m.fechaEnvio + 1).setValue(new Date());
    if (m.detalle !== undefined) hoja.getRange(numFila, m.detalle + 1).setValue('');
    SpreadsheetApp.flush();
    registrar_('Enviado', 'Origen: ' + opciones.origen, correo, codigo);
    return 'enviado';
  } catch (err) {
    const mensaje = err && err.message ? err.message : String(err);
    hoja.getRange(numFila, m.estado + 1).setValue(ESTADO.ERROR);
    f[m.estado] = ESTADO.ERROR;
    tabla.ultimoError = mensaje;
    if (m.detalle !== undefined) hoja.getRange(numFila, m.detalle + 1).setValue(mensaje);
    SpreadsheetApp.flush();
    registrar_('Error', 'Fila ' + numFila + ': ' + mensaje, correo, codigo || '');
    return 'error';
  }
}

function elegirPlantilla_(tipo) {
  const plantillas = CONFIG.PLANTILLAS || {};
  const clave = Object.keys(plantillas).filter(function (k) {
    return normalizarTexto_(k) === normalizarTexto_(tipo);
  })[0];
  const id = (clave && plantillas[clave]) || plantillas['default'];
  if (!id || id.indexOf('TU_ID') === 0) throw new Error('Falta el ID de la plantilla de Slides en Config.');
  return id;
}

/** Copia la plantilla, reemplaza los marcadores y el QR, y devuelve el PDF. */
function generarPdf_(idPlantilla, carpeta, datos) {
  const copia = DriveApp.getFileById(idPlantilla)
    .makeCopy('TEMP_' + datos.codigo, carpeta);
  try {
    const presentacion = SlidesApp.openById(copia.getId());
    const reemplazos = {
      '{{NOMBRE}}': datos.nombre,
      '{{RUT}}': datos.rut,
      '{{CURSO}}': datos.curso,
      '{{TIPO}}': datos.tipo,
      '{{HORAS}}': datos.horas,
      '{{FECHA}}': datos.fecha,
      '{{FECHA_LARGA}}': datos.fechaLarga,
      '{{CODIGO}}': datos.codigo,
      '{{URL_VALIDACION}}': datos.enlace,
    };
    const qrBlob = datos.enlace ? generarQrBlob_(datos.enlace) : null;

    presentacion.getSlides().forEach(function (slide) {
      // El QR primero: la forma tiene que contener solo el texto {{QR}}
      recorrerFormas_(slide.getPageElements(), function (forma) {
        if (forma.getText().asString().trim() !== '{{QR}}') return;
        if (qrBlob) forma.replaceWithImage(qrBlob);
        else forma.getText().setText('');
      });
      // Un título muy largo no cabe en dos líneas con la letra de la plantilla: se achica
      const tamano = tamanoTitulo_(datos.curso);
      if (tamano) {
        recorrerFormas_(slide.getPageElements(), function (forma) {
          if (forma.getText().asString().trim() === '{{CURSO}}') forma.getText().getTextStyle().setFontSize(tamano);
        });
      }
    });
    Object.keys(reemplazos).forEach(function (marcador) {
      presentacion.replaceAllText(marcador, reemplazos[marcador] || '');
    });
    presentacion.saveAndClose();

    return copia.getAs(MimeType.PDF)
      .setName('Certificado_' + nombreArchivoSeguro_(datos.nombre) + '_' + datos.codigo + '.pdf');
  } finally {
    copia.setTrashed(true); // siempre se borra la copia temporal, aunque falle algo
  }
}

/** Tamaño de letra para títulos que no caben en dos líneas a 24 pt; null si caben. */
function tamanoTitulo_(curso) {
  const largo = String(curso || '').length;
  return largo <= 85 ? null : largo <= 110 ? 20 : 17;
}

/** Recorre formas, incluidas las que están dentro de grupos. */
function recorrerFormas_(elementos, fn) {
  elementos.forEach(function (el) {
    const tipo = el.getPageElementType();
    if (tipo === SlidesApp.PageElementType.GROUP) {
      recorrerFormas_(el.asGroup().getChildren(), fn);
    } else if (tipo === SlidesApp.PageElementType.SHAPE) {
      fn(el.asShape());
    }
  });
}

/** QR generado dentro de Apps Script (sin servicios externos). */
function generarQrBlob_(texto) {
  const qr = qrcode(0, 'M');
  qr.addData(texto);
  qr.make();
  const dataUrl = qr.createDataURL(10, 4); // 10 px por módulo, 4 módulos de margen
  const base64 = dataUrl.split(',')[1];
  return Utilities.newBlob(Utilities.base64Decode(base64), 'image/gif', 'qr.gif');
}

function enlaceVerificacion_(codigo) {
  const base = String(CONFIG.URL_VALIDADOR || '').trim();
  if (!base) return '';
  return base + (base.indexOf('?') === -1 ? '?' : '&') + 'codigo=' + encodeURIComponent(codigo);
}

function cuerpoCorreo_(d, desdeEncuesta) {
  const h = escaparHtml_;
  const intro = desdeEncuesta
    ? 'Gracias por responder la encuesta de satisfacción. Adjuntamos tu certificado'
    : 'Adjuntamos tu certificado';
  const horas = d.horas ? ' (' + h(d.horas) + ' ' + h(CONFIG.TEXTO_HORAS) + ')' : '';
  const verificar = d.enlace
    ? '<br><a href="' + h(d.enlace) + '" style="color:#1D6B8A;">Verificar autenticidad en línea</a>'
    : '';
  return '' +
    '<div style="font-family:Arial,sans-serif;color:#333;max-width:600px;">' +
      '<div style="background-color:' + CONFIG.COLOR_PRIMARIO + ';padding:20px;text-align:center;border-radius:6px 6px 0 0;">' +
        '<h2 style="color:#ffffff;margin:0;">NeuroRehab Academy</h2>' +
      '</div>' +
      '<div style="padding:20px;border:1px solid #e0e0e0;border-top:none;border-radius:0 0 6px 6px;">' +
        '<p>Hola <strong>' + h(d.nombre) + '</strong>,</p>' +
        '<p>' + intro + ' de <strong>' + h(d.curso) + '</strong>' + horas + '.</p>' +
        '<p style="background-color:#f4f7f9;padding:12px;border-left:4px solid ' + CONFIG.COLOR_ACENTO + ';">' +
          '<strong>Código de verificación:</strong> ' + h(d.codigo) + verificar +
        '</p>' +
        '<p>Agradecemos tu participación y compromiso con la formación continua basada en evidencia.</p>' +
        '<p style="margin-top:24px;">Saludos cordiales,<br><strong>Equipo NeuroRehab Academy</strong></p>' +
      '</div>' +
    '</div>';
}

// ---------------------------------------------------------------------
// 5. REVISIÓN DE CONFIGURACIÓN
// ---------------------------------------------------------------------

function revisarConfiguracion_() {
  const ok = '✓ ', mal = '✗ ', aviso = '• ';
  const lineas = [];

  let tabla = null;
  try {
    tabla = leerTabla_();
    lineas.push(ok + 'Pestaña "' + CONFIG.NOMBRE_HOJA_ALUMNOS + '" con todas las columnas obligatorias.');
    ['tipo', 'encuesta', 'fechaEnvio', 'detalle'].forEach(function (k) {
      if (tabla.mapa[k] === undefined) lineas.push(aviso + 'Columna opcional "' + COLUMNAS[k] + '" no está.');
    });
    if (CONFIG.REQUIERE_ENCUESTA && tabla.mapa.encuesta === undefined) {
      lineas.push(mal + 'REQUIERE_ENCUESTA está activo pero falta la columna "Encuesta": el menú enviaría sin esperar la encuesta.');
    }
  } catch (err) {
    lineas.push(mal + err.message);
  }

  Object.keys(CONFIG.PLANTILLAS).forEach(function (tipo) {
    const id = CONFIG.PLANTILLAS[tipo];
    try {
      if (!id || id.indexOf('TU_ID') === 0) throw new Error('falta el ID');
      const texto = SlidesApp.openById(id).getSlides().map(function (s) {
        return s.getPageElements().map(textoDeElemento_).join(' ');
      }).join(' ');
      const faltan = ['{{NOMBRE}}', '{{CURSO}}', '{{CODIGO}}', '{{QR}}'].filter(function (t) {
        return texto.indexOf(t) === -1;
      });
      lineas.push((faltan.length ? aviso : ok) + 'Plantilla "' + tipo + '"' +
        (faltan.length ? ': no encontré ' + faltan.join(', ') : ' lista.'));
    } catch (err) {
      lineas.push(mal + 'Plantilla "' + tipo + '": ' + err.message);
    }
  });

  try {
    DriveApp.getFolderById(CONFIG.ID_CARPETA_DESTINO).getName();
    lineas.push(ok + 'Carpeta de destino accesible.');
  } catch (err) {
    lineas.push(mal + 'Carpeta de destino: revisa ID_CARPETA_DESTINO.');
  }

  lineas.push(CONFIG.URL_VALIDADOR
    ? ok + 'URL del validador configurada (los certificados llevan QR).'
    : mal + 'Falta URL_VALIDADOR: los certificados saldrán sin QR ni enlace de verificación.');

  const activador = ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === 'alEnviarEncuesta';
  });
  lineas.push(activador
    ? ok + 'Envío al responder la encuesta activado.'
    : aviso + 'Envío al responder la encuesta sin activar (menú > Activar envío al responder la encuesta).');

  try {
    lineas.push(revisarEncuesta_());
  } catch (err) {
    lineas.push(mal + 'Encuesta: ' + err.message);
  }

  lineas.push(aviso + 'Correos disponibles hoy: ' + MailApp.getRemainingDailyQuota() + '.');
  return lineas;
}

function textoDeElemento_(el) {
  const tipo = el.getPageElementType();
  if (tipo === SlidesApp.PageElementType.SHAPE) return el.asShape().getText().asString();
  if (tipo === SlidesApp.PageElementType.GROUP) return el.asGroup().getChildren().map(textoDeElemento_).join(' ');
  return '';
}

// ---------------------------------------------------------------------
// 6. HOJA DE CÁLCULO, REGISTRO, CANDADO Y PERMISOS
// ---------------------------------------------------------------------

function obtenerLibro_() {
  return CONFIG.ID_HOJA ? SpreadsheetApp.openById(CONFIG.ID_HOJA) : SpreadsheetApp.getActiveSpreadsheet();
}

/** Lee la pestaña Certificados y ubica cada columna por su encabezado. */
function leerTabla_() {
  const libro = obtenerLibro_();
  const hoja = libro.getSheetByName(CONFIG.NOMBRE_HOJA_ALUMNOS);
  if (!hoja) throw new Error('No existe la pestaña "' + CONFIG.NOMBRE_HOJA_ALUMNOS + '".');
  const valores = hoja.getDataRange().getValues();
  const mapa = mapearColumnas_(valores[0] || []);
  return {
    hoja: hoja,
    mapa: mapa,
    filas: valores.slice(1),
    zonaHoraria: libro.getSpreadsheetTimeZone() || Session.getScriptTimeZone(),
  };
}

function mapearColumnas_(encabezados) {
  const posicion = {};
  encabezados.forEach(function (h, i) {
    const clave = normalizarTexto_(h);
    if (clave && posicion[clave] === undefined) posicion[clave] = i;
  });
  const mapa = {};
  Object.keys(COLUMNAS).forEach(function (k) {
    const i = posicion[normalizarTexto_(COLUMNAS[k])];
    if (i !== undefined) mapa[k] = i;
  });
  const faltan = COLUMNAS_OBLIGATORIAS.filter(function (k) { return mapa[k] === undefined; });
  if (faltan.length) {
    throw new Error('Faltan columnas en "' + CONFIG.NOMBRE_HOJA_ALUMNOS + '": ' +
      faltan.map(function (k) { return COLUMNAS[k]; }).join(', '));
  }
  return mapa;
}

function codigosExistentes_(tabla) {
  const existentes = {};
  tabla.filas.forEach(function (f) {
    const c = normalizarCodigo_(f[tabla.mapa.codigo]);
    if (c) existentes[c] = true;
  });
  return existentes;
}

function registrar_(tipo, detalle, correo, codigo) {
  try {
    const libro = obtenerLibro_();
    let hoja = libro.getSheetByName(CONFIG.NOMBRE_HOJA_REGISTRO);
    if (!hoja) {
      hoja = libro.insertSheet(CONFIG.NOMBRE_HOJA_REGISTRO);
      hoja.appendRow(['Fecha', 'Tipo', 'Detalle', 'Correo', 'Código']);
      hoja.setFrozenRows(1);
    }
    hoja.appendRow([new Date(), tipo, detalle, correo, codigo]);
  } catch (err) {
    console.error('No se pudo escribir el registro: ' + err);
  }
}

/** Ejecuta fn con el candado del proyecto. Devuelve null si no lo consigue. */
function conCandado_(fn, esperaMs) {
  const candado = LockService.getScriptLock();
  if (!candado.tryLock(esperaMs || 10000)) return null;
  try {
    return fn();
  } finally {
    candado.releaseLock();
  }
}

/**
 * Las funciones del menú son públicas (Sheets las necesita así), pero solo
 * deben correr cuando alguien con acceso a la hoja las usa. Un visitante del
 * validador no tiene sesión de usuario ni interfaz de hoja, así que se bloquea.
 */
function asegurarUsoDesdeLaHoja_() {
  const activo = Session.getActiveUser().getEmail();
  if (!activo) throw new Error('Llamada no autorizada.');
  SpreadsheetApp.getUi(); // falla fuera de Google Sheets
}

/** Solo acepta llamadas de un activador instalado en este proyecto. */
function esActivadorDelProyecto_(e) {
  if (!e || !e.triggerUid) return false;
  const uid = String(e.triggerUid);
  return ScriptApp.getProjectTriggers().some(function (t) {
    return t.getUniqueId() === uid && t.getHandlerFunction() === 'alEnviarEncuesta';
  });
}

function textoResumen_(r) {
  const partes = ['Certificados enviados: ' + r.enviados + '.'];
  if (r.errores) partes.push('Con error: ' + r.errores + ' (revisa la columna Detalle o la pestaña "' + CONFIG.NOMBRE_HOJA_REGISTRO + '").');
  if (r.sinEncuesta) partes.push('Esperando la encuesta: ' + r.sinEncuesta + '.');
  if (r.sinCupo) partes.push('Se acabó el cupo diario de correos de Gmail.');
  if (r.pendientes) partes.push('Quedan ' + r.pendientes + ' pendientes: vuelve a ejecutar el menú.');
  return partes.join('\n');
}

// ---------------------------------------------------------------------
// 7. UTILIDADES (sin servicios de Google: se pueden probar fuera)
// ---------------------------------------------------------------------

function normalizarTexto_(s) {
  return String(s === null || s === undefined ? '' : s)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Deja el nombre listo para el certificado: sin espacios de más ni signos
 * iniciales (Sheets leería "=..." como fórmula). Si viene todo en mayúsculas
 * o todo en minúsculas, lo pasa a "Carlos Ahumada Romero".
 */
function limpiarNombre_(s) {
  const nombre = String(s === null || s === undefined ? '' : s)
    .replace(/\s+/g, ' ').replace(/^[\s=+\-@']+/, '').trim().slice(0, 100);
  if (nombre !== nombre.toLowerCase() && nombre !== nombre.toUpperCase()) return nombre;
  const particulas = ['de', 'del', 'la', 'las', 'los', 'y'];
  return nombre.toLowerCase().split(' ').map(function (p, i) {
    if (i > 0 && particulas.indexOf(p) !== -1) return p;
    return p.replace(/(^|[-'’])(\S)/g, function (_, antes, letra) { return antes + letra.toUpperCase(); });
  }).join(' ');
}

/** true si "largo" contiene todas las palabras de "corto" y alguna más. */
function nombreCompleta_(corto, largo) {
  const palabras = normalizarTexto_(largo).split(' ');
  const cortas = normalizarTexto_(corto).split(' ');
  return palabras.length > cortas.length &&
    cortas.every(function (p) { return palabras.indexOf(p) !== -1; });
}

/** RUT con formato si es válido; si no, el documento tal como lo escribió, sin signos extraños. */
function limpiarDocumento_(s) {
  if (rutEsValido_(s)) return formatearRut_(s);
  return String(s === null || s === undefined ? '' : s)
    .replace(/[^0-9A-Za-z.\- ]/g, '').replace(/^[\s.\-]+/, '').trim().slice(0, 30);
}

function normalizarCodigo_(s) {
  return String(s === null || s === undefined ? '' : s)
    .toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);
}

function escaparHtml_(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Alfabeto sin O, 0, I, 1 para evitar confusiones al tipear. */
const ALFABETO_CODIGO_ = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function crearCodigoUnico_(existentes, anio) {
  const year = anio || new Date().getFullYear();
  for (let intento = 0; intento < 50; intento++) {
    let sufijo = '';
    for (let i = 0; i < 6; i++) {
      sufijo += ALFABETO_CODIGO_.charAt(Math.floor(Math.random() * ALFABETO_CODIGO_.length));
    }
    const codigo = CONFIG.PREFIJO_CODIGO + '-' + year + '-' + sufijo;
    if (!existentes[codigo]) {
      existentes[codigo] = true;
      return codigo;
    }
  }
  throw new Error('No se pudo generar un código único.');
}

/** "12.345.678-k" -> "12345678K" */
function limpiarRut_(rut) {
  return String(rut === null || rut === undefined ? '' : rut).toUpperCase().replace(/[^0-9K]/g, '');
}

function rutEsValido_(rut) {
  const r = limpiarRut_(rut);
  if (!/^\d{7,8}[0-9K]$/.test(r)) return false;
  const cuerpo = r.slice(0, -1);
  let suma = 0, mult = 2;
  for (let i = cuerpo.length - 1; i >= 0; i--) {
    suma += Number(cuerpo.charAt(i)) * mult;
    mult = mult === 7 ? 2 : mult + 1;
  }
  const resto = 11 - (suma % 11);
  const dv = resto === 11 ? '0' : resto === 10 ? 'K' : String(resto);
  return dv === r.slice(-1);
}

/** "12345678K" -> "12.345.678-K" */
function formatearRut_(rut) {
  const r = limpiarRut_(rut);
  if (r.length < 2) return String(rut || '');
  const cuerpo = r.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return cuerpo + '-' + r.slice(-1);
}

/** "12.345.678-K" -> "**.***.678-K" (solo para el validador público) */
function enmascararRut_(rut) {
  const r = limpiarRut_(rut);
  if (r.length < 5) return r ? '***' : '';
  const formateado = formatearRut_(r);
  const visibles = 5; // "678-K"
  return formateado.slice(0, -visibles).replace(/\d/g, '*') + formateado.slice(-visibles);
}

function esFecha_(v) {
  return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime());
}

function formatearFecha_(valor, zona) {
  if (esFecha_(valor)) return Utilities.formatDate(valor, zona || 'America/Santiago', 'dd/MM/yyyy');
  return String(valor === null || valor === undefined ? '' : valor);
}

const MESES_ = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** 19 de diciembre de 2026 */
function formatearFechaLarga_(valor, zona) {
  if (!esFecha_(valor)) return String(valor === null || valor === undefined ? '' : valor);
  const partes = Utilities.formatDate(valor, zona || 'America/Santiago', 'd/M/yyyy').split('/');
  return partes[0] + ' de ' + MESES_[Number(partes[1]) - 1] + ' de ' + partes[2];
}

function nombreArchivoSeguro_(s) {
  return normalizarTexto_(s).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'participante';
}
