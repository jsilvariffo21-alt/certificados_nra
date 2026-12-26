// Pruebas locales con Node: simulan Sheets, Slides, Drive y Gmail.
// Uso: cd test && npm install && npm test
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const SRC = path.join(__dirname, '..', 'src');
const codigoFuente = ['QR_Libreria.js', 'Config.js', 'Codigo.js', 'Encuesta.js']
  .map(f => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n;\n');

function crearEntorno(filas, opciones = {}) {
  const correos = [];
  const papelera = [];
  const pdfs = [];
  const triggers = opciones.triggers || [];
  let usuario = opciones.usuario === undefined ? 'jorge@ejemplo.cl' : opciones.usuario;

  function crearHoja(nombre, datos) {
    return {
      datos,
      getName: () => nombre,
      getSheetId: () => 'hoja-' + nombre,
      setName: n => { hojas[n] = hojas[nombre]; delete hojas[nombre]; nombre = n; },
      getDataRange: () => ({ getValues: () => datos.map(r => r.slice()) }),
      getRange: (r, c) => ({
        setNumberFormat() { return this; },
        setValue: v => { while (datos.length < r) datos.push([]); datos[r - 1][c - 1] = v; },
        getValue: () => (datos[r - 1] || [])[c - 1],
        getRow: () => r,
      }),
      appendRow: fila => datos.push(fila),
      setFrozenRows: () => {},
      getActiveRange: () => ({ getRow: () => opciones.filaActiva || 2 }),
    };
  }
  const hojas = { Certificados: crearHoja('Certificados', filas) };
  const libro = {
    getSheetByName: n => hojas[n] || null,
    insertSheet: n => (hojas[n] = crearHoja(n, [])),
    getSpreadsheetTimeZone: () => 'America/Santiago',
    getSheets: () => Object.values(hojas),
    getId: () => 'libro-1',
  };

  // Google Forms: guarda cada pregunta con lo que se le configura
  const formularios = {};
  const propiedades = {};
  function crearFormulario(titulo, publicado) {
    const items = [];
    const form = { titulo, publicado, items, destino: null, enPapelera: false, carpeta: null };
    const nuevoItem = tipo => () => {
      const item = { tipo };
      ['Title', 'HelpText', 'Required', 'ChoiceValues', 'Validation', 'Rows', 'Columns'].forEach(p => {
        item['set' + p] = v => { item[p] = v; return item; };
      });
      item.setBounds = (a, b) => { item.Bounds = [a, b]; return item; };
      item.setLabels = (a, b) => { item.Labels = [a, b]; return item; };
      item.getTitle = () => item.Title;
      item.asListItem = () => item;
      item.createResponse = v => {
        if (!item.ChoiceValues.includes(v)) throw new Error('Opción inexistente: ' + v);
        return { item, v };
      };
      items.push(item);
      return item;
    };
    ['SectionHeader', 'Text', 'List', 'PageBreak', 'Scale', 'Grid', 'ParagraphText', 'MultipleChoice']
      .forEach(t => { form['add' + t + 'Item'] = nuevoItem(t); });
    ['Description', 'ConfirmationMessage', 'ProgressBar', 'AllowResponseEdits', 'ShowLinkToRespondAgain']
      .forEach(p => { form['set' + p] = v => { form[p] = v; return form; }; });
    const id = 'form-' + (Object.keys(formularios).length + 1);
    Object.assign(form, {
      getId: () => id,
      getEditUrl: () => 'https://docs.google.com/forms/d/' + id + '/edit',
      getItems: tipo => items.filter(i => !tipo || i.tipo === tipo),
      isPublished: () => form.publicado,
      isAcceptingResponses: () => true,
      setDestination: (tipo, idLibro) => {
        if (opciones.destinoFalla) throw new Error('No se pudo vincular');
        form.destino = idLibro;
        hojas['Respuestas de formulario 1'] = crearHoja('Respuestas de formulario 1', []);
      },
      createResponse: () => {
        const partes = [];
        const r = { withItemResponse: x => { partes.push(x); return r; },
          toPrefilledUrl: () => 'https://docs.google.com/forms/d/e/' + id + '/viewform?usp=pp_url&entry.1=' + encodeURIComponent(partes[0].v) };
        return r;
      },
      shortenFormUrl: url => { if (opciones.acortadorFalla) throw new Error('x'); return 'https://forms.gle/' + url.split('entry.1=')[1]; },
    });
    formularios[id] = form;
    return form;
  }

  function crearForma(texto) {
    const forma = {
      texto, imagen: null,
      getText: () => ({ asString: () => forma.texto, setText: t => { forma.texto = t; },
        getTextStyle: () => ({ setFontSize: n => { forma.tamano = n; } }) }),
      replaceWithImage: b => { forma.imagen = b; forma.texto = '[IMAGEN]'; },
    };
    return { getPageElementType: () => 'SHAPE', asShape: () => forma, forma };
  }
  const presentaciones = [];
  const SlidesApp = {
    PageElementType: { SHAPE: 'SHAPE', GROUP: 'GROUP' },
    openById: id => {
      const qr = crearForma('{{QR}}');
      const textos = crearForma('{{NOMBRE}} {{RUT}} {{CURSO}} {{HORAS}} {{FECHA}} {{FECHA_LARGA}} {{CODIGO}}');
      const grupo = { getPageElementType: () => 'GROUP', asGroup: () => ({ getChildren: () => [qr] }) };
      const titulo = crearForma('{{CURSO}}');
      const elementos = [textos, titulo, grupo];
      const p = {
        id, qr: qr.forma, textos: textos.forma, titulo: titulo.forma, guardado: false,
        getSlides: () => [{ getPageElements: () => elementos }],
        replaceAllText: (a, b) => { textos.forma.texto = textos.forma.texto.split(a).join(b); },
        saveAndClose: () => { p.guardado = true; },
      };
      presentaciones.push(p);
      return p;
    },
  };

  const crearBlob = (bytes, tipo, nombre) => {
    const b = { bytes, tipo, nombre, setName: n => { b.nombre = n; return b; }, getName: () => b.nombre };
    return b;
  };
  const DriveApp = {
    getFolderById: () => ({
      getName: () => 'Certificados Emitidos - NRA',
      createFile: blob => { pdfs.push(blob); return { getUrl: () => 'https://drive.google.com/file/d/pdf' + pdfs.length }; },
    }),
    getFileById: idPlantilla => {
      if (idPlantilla === 'libro-1') {
        return { getParents: () => ({ hasNext: () => true, next: () => 'carpeta-de-la-hoja' }) };
      }
      const form = formularios[idPlantilla];
      if (form) {
        return { isTrashed: () => form.enPapelera, setTrashed: v => { form.enPapelera = v; }, moveTo: c => { form.carpeta = c; } };
      }
      if (opciones.plantillaFalla) throw new Error('Plantilla inaccesible');
      return {
        makeCopy: nombre => ({
          getId: () => 'copia-' + nombre,
          getAs: () => crearBlob([], 'application/pdf', 'x.pdf'),
          setTrashed: v => papelera.push(nombre),
        }),
      };
    },
  };

  const contexto = {
    console,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => libro,
      openById: () => libro,
      flush: () => {},
      getActiveSheet: () => hojas.Certificados,
      getUi: () => {
        if (opciones.sinUi) throw new Error('Cannot call SpreadsheetApp.getUi() from this context.');
        return {
          alert: (...a) => { contexto.__alertas.push(a.join(' | ')); return 'YES'; },
          showModalDialog: (html, titulo) => { contexto.__dialogos.push(html.contenido); },
          ButtonSet: { OK: 'OK', YES_NO: 'YES_NO' }, Button: { YES: 'YES' },
          createMenu: () => ({ addItem() { return this; }, addSeparator() { return this; }, addToUi() {} }),
        };
      },
    },
    SlidesApp, DriveApp,
    MimeType: { PDF: 'application/pdf' },
    MailApp: {
      sendEmail: o => correos.push(o),
      getRemainingDailyQuota: () => (opciones.cupo === undefined ? 100 : opciones.cupo) - correos.length,
    },
    Utilities: {
      formatDate: (d, tz, fmt) => {
        const p = new Intl.DateTimeFormat('es-CL', { timeZone: tz, day: 'numeric', month: 'numeric', year: 'numeric' })
          .formatToParts(d).reduce((o, x) => (o[x.type] = x.value, o), {});
        if (fmt === 'dd/MM/yyyy') return p.day.padStart(2, '0') + '/' + p.month.padStart(2, '0') + '/' + p.year;
        return p.day + '/' + p.month + '/' + p.year;
      },
      base64Decode: s => Array.from(Buffer.from(s, 'base64')),
      newBlob: crearBlob,
    },
    Session: {
      getActiveUser: () => ({ getEmail: () => usuario }),
      getScriptTimeZone: () => 'America/Santiago',
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    ScriptApp: {
      getProjectTriggers: () => triggers,
      newTrigger: fn => ({ forSpreadsheet: () => ({ onFormSubmit: () => ({ create: () => {
        const t = { getHandlerFunction: () => fn, getUniqueId: () => 'uid-' + triggers.length };
        triggers.push(t); return t;
      } }) }) }),
    },
    FormApp: {
      create: crearFormulario,
      openById: id => formularios[id],
      ItemType: { LIST: 'List' },
      DestinationType: { SPREADSHEET: 'SPREADSHEET' },
      createTextValidation: () => {
        const v = { setHelpText: () => v, requireTextIsEmail: () => v, build: () => 'correo' };
        return v;
      },
    },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => propiedades[k] || null, setProperty: (k, v) => { propiedades[k] = v; },
    }) },
    HtmlService: {
      createHtmlOutput: contenido => { const o = { contenido, setWidth: () => o, setHeight: () => o }; return o; },
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
      createTemplateFromFile: () => {
        const t = { evaluate: () => ({ setTitle() { return this; }, addMetaTag() { return this; }, setXFrameOptionsMode() { return t; } }) };
        return t;
      },
    },
    __alertas: [],
    __dialogos: [],
  };
  vm.createContext(contexto);
  vm.runInContext(codigoFuente + '\n;this.CONFIG = CONFIG; this.ESTADO = ESTADO; this.ENCUESTA = ENCUESTA;', contexto);
  contexto.CONFIG.PLANTILLAS.default = 'plantilla-123';
  contexto.CONFIG.ID_CARPETA_DESTINO = 'carpeta-123';
  contexto.CONFIG.URL_VALIDADOR = 'https://script.google.com/macros/s/ABC/exec';
  Object.assign(contexto.CONFIG, opciones.config || {});
  return { ctx: contexto, correos, papelera, pdfs, presentaciones, hojas, triggers, formularios,
    setUsuario: u => { usuario = u; } };
}

const ENCABEZADOS = ['Nombre', 'Correo', 'RUT', 'Curso', 'Horas', 'Fecha', 'Código Único', 'Enlace PDF', 'Estado', 'Tipo', 'Encuesta', 'Fecha de envío', 'Detalle'];
const fila = (nombre, correo, rut, curso, extra = {}) => {
  const f = [nombre, correo, rut, curso, 8, new Date('2026-12-15T15:00:00Z'), '', '', '', extra.tipo || '', extra.encuesta || '', '', ''];
  if (extra.estado) f[8] = extra.estado;
  if (extra.codigo) f[6] = extra.codigo;
  return f;
};

let pruebas = 0;
function prueba(nombre, fn) {
  fn();
  pruebas++;
  console.log('✓ ' + nombre);
}

// --- Utilidades ---------------------------------------------------------
prueba('RUT: dígito verificador, formato y máscara', () => {
  const { ctx } = crearEntorno([ENCABEZADOS]);
  assert.strictEqual(ctx.rutEsValido_('12.345.678-5'), true);
  assert.strictEqual(ctx.rutEsValido_('11.111.111-1'), true);
  assert.strictEqual(ctx.rutEsValido_('12.345.678-K'), false);
  assert.strictEqual(ctx.rutEsValido_('abc'), false);
  assert.strictEqual(ctx.formatearRut_('123456785'), '12.345.678-5');
  assert.strictEqual(ctx.enmascararRut_('12.345.678-5'), '**.***.678-5');
  assert.strictEqual(ctx.enmascararRut_('7654321-6'), '*.***.321-6');
});

prueba('Código único: formato, sin caracteres confusos y sin duplicados', () => {
  const { ctx } = crearEntorno([ENCABEZADOS]);
  const existentes = {};
  for (let i = 0; i < 2000; i++) {
    const c = ctx.crearCodigoUnico_(existentes, 2026);
    assert.match(c, /^NRA-2026-[A-HJ-NP-Z2-9]{6}$/);
  }
  assert.strictEqual(Object.keys(existentes).length, 2000);
  assert.strictEqual(ctx.normalizarCodigo_(' nra-2026-ab<script>c '), 'NRA-2026-ABSCRIPTC');
});

prueba('Columnas por nombre (sin importar orden, mayúsculas ni tildes) y aviso si falta una', () => {
  const { ctx } = crearEntorno([ENCABEZADOS]);
  const mapa = ctx.mapearColumnas_(['estado', 'NOMBRE', 'correo', 'rut', 'curso', 'horas', 'fecha', 'Codigo unico', 'enlace pdf']);
  assert.strictEqual(mapa.estado, 0);
  assert.strictEqual(mapa.codigo, 7);
  assert.throws(() => ctx.mapearColumnas_(['Nombre', 'Correo']), /Faltan columnas/);
});

// --- Flujo completo -------------------------------------------------------
prueba('Con REQUIERE_ENCUESTA, el menú no envía a quien no respondió la encuesta', () => {
  const e = crearEntorno([ENCABEZADOS, fila('Ana Pérez', 'ana@ejemplo.cl', '12.345.678-5', 'Neurodesarrollo')]);
  e.ctx.menuGenerarPendientes();
  assert.strictEqual(e.correos.length, 0);
  assert.match(e.ctx.__alertas[0], /Esperando la encuesta: 1/);
});

prueba('Responder la encuesta envía el certificado con QR, código y datos reemplazados', () => {
  const trigger = { getHandlerFunction: () => 'alEnviarEncuesta', getUniqueId: () => 'uid-1' };
  const e = crearEntorno([ENCABEZADOS,
    fila('Ana Pérez', 'ana@ejemplo.cl', '123456785', 'Neurodesarrollo'),
    fila('Luis Soto', 'luis@ejemplo.cl', '11.111.111-1', 'Webinar TEA')], { triggers: [trigger] });

  e.ctx.alEnviarEncuesta({ triggerUid: 'uid-1', namedValues: { 'Dirección de correo electrónico': [' ANA@ejemplo.cl '], '¿Qué te pareció?': ['Muy bien'] } });

  assert.strictEqual(e.correos.length, 1);
  const correo = e.correos[0];
  assert.strictEqual(correo.to, 'ana@ejemplo.cl');
  assert.match(correo.htmlBody, /Gracias por responder la encuesta/);
  const datos = e.hojas.Certificados.datos;
  const codigo = datos[1][6];
  assert.match(codigo, /^NRA-\d{4}-[A-Z2-9]{6}$/);
  assert.strictEqual(datos[1][8], 'Enviado');
  assert.ok(datos[1][7].startsWith('https://drive.google.com/'));
  assert.ok(Object.prototype.toString.call(datos[1][10]) === '[object Date]', 'marca la encuesta');
  assert.strictEqual(datos[2][8], '', 'no toca a Luis');
  assert.ok(correo.htmlBody.includes('?codigo=' + codigo));

  const p = e.presentaciones[0];
  assert.strictEqual(p.textos.texto, `Ana Pérez 12.345.678-5 Neurodesarrollo 8 15/12/2026 15 de diciembre de 2026 ${codigo}`);
  assert.ok(p.qr.imagen && p.qr.imagen.tipo === 'image/gif', 'QR dentro del grupo reemplazado por imagen');
  assert.strictEqual(e.papelera.length, 1, 'borra la copia temporal');
  assert.match(e.pdfs[0].nombre, new RegExp('^Certificado_ana_perez_' + codigo + '\\.pdf$'));

  // Validador: válido, RUT enmascarado
  const r = e.ctx.buscarCertificado(codigo.toLowerCase());
  assert.strictEqual(r.estado, 'valido');
  assert.strictEqual(r.rut, '**.***.678-5');
  assert.strictEqual(r.nombre, 'Ana Pérez');
  assert.strictEqual(e.ctx.buscarCertificado('NRA-2026-ZZZZZZ').estado, 'no_encontrado');

  // Segunda respuesta de la misma persona: no se duplica
  e.ctx.alEnviarEncuesta({ triggerUid: 'uid-1', namedValues: { 'Correo electrónico': ['ana@ejemplo.cl'] } });
  assert.strictEqual(e.correos.length, 1);

  // Anular
  datos[1][8] = 'Anulado';
  assert.strictEqual(e.ctx.buscarCertificado(codigo).estado, 'anulado');
});

prueba('Encuesta con RUT y Curso: solo envía la fila que coincide; sin coincidencia queda en Registro', () => {
  const trigger = { getHandlerFunction: () => 'alEnviarEncuesta', getUniqueId: () => 'uid-9' };
  const e = crearEntorno([ENCABEZADOS,
    fila('Ana Pérez', 'ana@ejemplo.cl', '12.345.678-5', 'Neurodesarrollo'),
    fila('Ana Pérez', 'ana@ejemplo.cl', '12.345.678-5', 'Webinar TEA')], { triggers: [trigger] });
  e.ctx.alEnviarEncuesta({ triggerUid: 'uid-9', namedValues: { 'Correo': ['ana@ejemplo.cl'], 'RUT': ['12345678-5'], 'Curso': ['webinar tea'] } });
  assert.strictEqual(e.correos.length, 1);
  assert.strictEqual(e.hojas.Certificados.datos[2][8], 'Enviado');
  assert.strictEqual(e.hojas.Certificados.datos[1][8], '');

  e.ctx.alEnviarEncuesta({ triggerUid: 'uid-9', namedValues: { 'Correo': ['otra@ejemplo.cl'], 'RUT': ['11.111.111-1'] } });
  const registro = e.hojas.Registro.datos;
  assert.ok(registro.some(r => r[1] === 'Encuesta sin coincidencia' && r[3] === 'otra@ejemplo.cl'));
  const alerta = e.correos[e.correos.length - 1];
  assert.strictEqual(alerta.to, 'neurorehab.academy@gmail.com');
  assert.match(alerta.htmlBody, /otra@ejemplo\.cl[\s\S]*11\.111\.111-1/);
});

prueba('Encuesta con correo mal escrito pero RUT correcto: igual envía (coincide por RUT)', () => {
  const trigger = { getHandlerFunction: () => 'alEnviarEncuesta', getUniqueId: () => 'uid-3' };
  const e = crearEntorno([ENCABEZADOS,
    fila('Ana Pérez', 'ana@ejemplo.cl', '12.345.678-5', 'Neurodesarrollo')], { triggers: [trigger] });
  e.ctx.alEnviarEncuesta({ triggerUid: 'uid-3', namedValues: { 'Dirección de correo electrónico': ['ana@ejemplo.com'], 'RUT (sin puntos ni guión)': ['123456785'] } });
  assert.strictEqual(e.correos.length, 1);
  assert.strictEqual(e.correos[0].to, 'ana@ejemplo.cl', 'se envía al correo registrado en la hoja');
});

prueba('Cada consulta al validador queda en Log_Validaciones', () => {
  const e = crearEntorno([ENCABEZADOS,
    fila('Ana', 'ana@ejemplo.cl', '', 'Curso A', { estado: 'Enviado', codigo: 'NRA-2026-AAAAAA' })]);
  e.ctx.buscarCertificado('nra-2026-aaaaaa');
  e.ctx.buscarCertificado('NRA-2026-BBBBBB');
  const log = e.hojas.Log_Validaciones.datos;
  assert.strictEqual(JSON.stringify(log[0]), JSON.stringify(['Fecha y hora', 'Código consultado', 'Resultado', 'Participante', 'Programa']));
  assert.strictEqual(JSON.stringify(log[1].slice(1)), JSON.stringify(['NRA-2026-AAAAAA', 'Válido', 'Ana', 'Curso A']));
  assert.strictEqual(JSON.stringify(log[2].slice(1)), JSON.stringify(['NRA-2026-BBBBBB', 'No encontrado', '-', '-']));
});

prueba('Sin REQUIERE_ENCUESTA el menú envía; RUT inválido queda en Error y no se envía', () => {
  const e = crearEntorno([ENCABEZADOS,
    fila('Ana Pérez', 'ana@ejemplo.cl', '12.345.678-5', 'Curso A'),
    fila('Mal Rut', 'mal@ejemplo.cl', '12.345.678-K', 'Curso A'),
    fila('Ya Enviado', 'ya@ejemplo.cl', '', 'Curso A', { estado: 'Enviado', codigo: 'NRA-2025-AAAAAA' })],
    { config: { REQUIERE_ENCUESTA: false } });
  e.ctx.menuGenerarPendientes();
  assert.strictEqual(e.correos.length, 1);
  const d = e.hojas.Certificados.datos;
  assert.strictEqual(d[2][8], 'Error');
  assert.match(d[2][12], /RUT no válido/);
  assert.match(e.ctx.__alertas[0], /enviados: 1[\s\S]*Con error: 1/);
});

prueba('Un título de curso muy largo usa letra más chica; uno normal conserva la de la plantilla', () => {
  const tamano = curso => {
    const e = crearEntorno([ENCABEZADOS, fila('Ana', 'ana@ejemplo.cl', '', curso)], { config: { REQUIERE_ENCUESTA: false } });
    e.ctx.menuGenerarPendientes();
    return e.presentaciones[0].titulo.tamano;
  };
  assert.strictEqual(tamano('Parálisis cerebral: abordaje integral y planteamiento de objetivos'), undefined);
  assert.strictEqual(tamano('x'.repeat(100)), 20);
  assert.strictEqual(tamano('x'.repeat(150)), 17);
});

prueba('Plantilla por tipo de actividad', () => {
  const e = crearEntorno([ENCABEZADOS, fila('Ana', 'ana@ejemplo.cl', '', 'X', { tipo: 'Webinar' })],
    { config: { REQUIERE_ENCUESTA: false } });
  e.ctx.CONFIG.PLANTILLAS.Webinar = 'plantilla-webinar';
  e.ctx.menuGenerarPendientes();
  assert.strictEqual(e.presentaciones[0].id, 'copia-TEMP_' + e.hojas.Certificados.datos[1][6]);
  assert.strictEqual(e.ctx.elegirPlantilla_('webinar'), 'plantilla-webinar');
  assert.strictEqual(e.ctx.elegirPlantilla_('Mentoría'), 'plantilla-123');
});

prueba('Respeta el máximo por ejecución y el cupo de Gmail', () => {
  const filas = [ENCABEZADOS];
  for (let i = 0; i < 30; i++) filas.push(fila('P' + i, `p${i}@ejemplo.cl`, '', 'C'));
  const e = crearEntorno(filas, { config: { REQUIERE_ENCUESTA: false, MAX_POR_EJECUCION: 20 } });
  e.ctx.menuGenerarPendientes();
  assert.strictEqual(e.correos.length, 20);
  assert.match(e.ctx.__alertas[0], /Quedan 10 pendientes/);

  const filas2 = [ENCABEZADOS];
  for (let i = 0; i < 5; i++) filas2.push(fila('Q' + i, `q${i}@ejemplo.cl`, '', 'C'));
  const e2 = crearEntorno(filas2, { cupo: 3, config: { REQUIERE_ENCUESTA: false } });
  e2.ctx.menuGenerarPendientes();
  assert.strictEqual(e2.correos.length, 3);
  assert.match(e2.ctx.__alertas[0], /cupo diario/);
});

prueba('Si falla la plantilla, la fila queda en Error y se puede reintentar', () => {
  const e = crearEntorno([ENCABEZADOS, fila('Ana', 'ana@ejemplo.cl', '', 'X')],
    { plantillaFalla: true, config: { REQUIERE_ENCUESTA: false } });
  e.ctx.menuGenerarPendientes();
  assert.strictEqual(e.correos.length, 0);
  assert.strictEqual(e.hojas.Certificados.datos[1][8], 'Error');
});

// --- Encuesta genérica ------------------------------------------------------
prueba('Crear la encuesta: publicada, vinculada a la hoja, con activador y sin duplicarse', () => {
  const e = crearEntorno([ENCABEZADOS, fila('Ana Pérez', 'ana@ejemplo.cl', '12.345.678-5', 'Webinar TEA')]);
  e.ctx.menuCrearEncuesta();
  const form = e.formularios['form-1'];
  assert.strictEqual(form.publicado, true);
  assert.ok(form.Description.includes('contacto@neurorehabacademy.cl') && !/\{\{/.test(form.Description + form.ConfirmationMessage));
  assert.strictEqual(form.destino, 'libro-1');
  assert.strictEqual(form.carpeta, 'carpeta-de-la-hoja');
  assert.ok(e.hojas['Respuestas encuesta'], 'renombra la pestaña de respuestas');
  assert.ok(e.hojas.Certificados, 'no toca la pestaña Certificados');
  assert.strictEqual(e.triggers.length, 1);
  assert.ok(e.ctx.revisarConfiguracion_().some(l => /✓ Encuesta creada/.test(l)));

  // Los títulos de identificación son los que reconoce el activador
  const leida = e.ctx.leerRespuestaFormulario_(Object.fromEntries(form.items.map(i => [i.Title, ['valor']])));
  assert.strictEqual(JSON.stringify(leida), JSON.stringify({ correo: 'valor', rut: 'valor', nombre: 'valor', curso: 'valor' }));

  e.ctx.menuCrearEncuesta();
  assert.strictEqual(Object.keys(e.formularios).length, 1);
  assert.match(e.ctx.__alertas[1], /ya está creada/);
});

prueba('Enlaces por actividad: actualiza la lista y cada respuesta libera solo ese certificado', () => {
  const e = crearEntorno([ENCABEZADOS, fila('Ana Pérez', 'ana@ejemplo.cl', '12.345.678-5', 'Webinar TEA')]);
  e.ctx.menuCrearEncuesta();
  const datos = e.hojas.Certificados.datos;
  datos.push(fila('Ana Pérez', 'ana@ejemplo.cl', '12.345.678-5', 'Curso  <Bobath> & RTSS'));
  datos.push(fila('Luis Soto', 'luis@ejemplo.cl', '11.111.111-1', 'webinar tea '));
  e.ctx.menuEnlacesEncuesta();
  const lista = e.formularios['form-1'].items.find(i => i.tipo === 'List');
  assert.deepStrictEqual([...lista.ChoiceValues], ['Curso <Bobath> & RTSS', 'Webinar TEA']);
  const html = e.ctx.__dialogos[0];
  assert.ok(html.includes('https://forms.gle/Webinar%20TEA'));
  assert.ok(html.includes('Certificados pendientes: 2'));
  assert.ok(!html.includes('<Bobath>'), 'escapa los nombres');

  // La opción elegida en la encuesta (espacios normalizados) coincide con la fila
  e.ctx.alEnviarEncuesta({ triggerUid: e.triggers[0].getUniqueId(), namedValues: { 'Correo electrónico': ['ana@ejemplo.cl'], 'RUT': ['12.345.678-5'], 'Curso o actividad': [lista.ChoiceValues[0]] } });
  assert.strictEqual(e.correos.length, 1);
  assert.strictEqual(datos[2][8], 'Enviado');
  assert.strictEqual(datos[1][8], '');
});

prueba('Lista de actividades: deja fuera las antiguas ya enviadas y las anuladas', () => {
  const vieja = fila('A', 'a@ejemplo.cl', '', 'Vieja enviada', { estado: 'Enviado' });
  const pendiente = fila('B', 'b@ejemplo.cl', '', 'Vieja pendiente');
  vieja[5] = pendiente[5] = new Date('2025-01-10T15:00:00Z');
  const { ctx } = crearEntorno([ENCABEZADOS, vieja, pendiente,
    fila('C', 'c@ejemplo.cl', '', 'Reciente enviada', { estado: 'Enviado' }),
    fila('D', 'd@ejemplo.cl', '', 'Anulada', { estado: 'Anulado' })]);
  const cursos = ctx.actividadesParaEncuesta_(ctx.leerTabla_(), new Date('2026-12-26T12:00:00Z')).map(a => a.curso);
  assert.deepStrictEqual([...cursos], ['Vieja pendiente', 'Reciente enviada']);
});

prueba('Si falla la vinculación, no queda una encuesta a medias y se puede reintentar', () => {
  const opciones = { destinoFalla: true };
  const e = crearEntorno([ENCABEZADOS], opciones);
  assert.throws(() => e.ctx.menuCrearEncuesta(), /No se pudo vincular/);
  assert.strictEqual(e.formularios['form-1'].enPapelera, true);
  opciones.destinoFalla = false;
  e.ctx.menuCrearEncuesta();
  assert.strictEqual(e.formularios['form-2'].destino, 'libro-1');
  assert.deepStrictEqual([...e.formularios['form-2'].items.find(i => i.tipo === 'List').ChoiceValues], ['Aún no hay actividades cargadas']);
});

prueba('Si no se puede acortar el enlace, entrega el enlace largo', () => {
  const e = crearEntorno([ENCABEZADOS, fila('Ana', 'ana@ejemplo.cl', '', 'Curso A')], { acortadorFalla: true });
  e.ctx.menuCrearEncuesta();
  e.ctx.menuEnlacesEncuesta();
  assert.match(e.ctx.__dialogos[0], /viewform\?usp=pp_url&amp;entry\.1=Curso%20A/);
});

// --- Datos que completa la encuesta ------------------------------------------
function responder(filaDatos, respuesta) {
  const trigger = { getHandlerFunction: () => 'alEnviarEncuesta', getUniqueId: () => 'uid-1' };
  const e = crearEntorno([ENCABEZADOS, filaDatos], { triggers: [trigger] });
  e.f = e.hojas.Certificados.datos[1];
  e.responder = r => e.ctx.alEnviarEncuesta({ triggerUid: 'uid-1', namedValues: r });
  e.responder(respuesta);
  return e;
}
const resp = (nombre, rut) => ({ 'Correo electrónico': ['c@ejemplo.cl'], 'RUT': [rut], 'Nombre completo': [nombre], 'Curso o actividad': ['Curso A'] });

prueba('Con solo el correo en la hoja, la encuesta completa nombre y RUT y salen en el certificado', () => {
  const e = responder(fila('', 'c@ejemplo.cl', '', 'Curso A'), resp('  CARLOS  ahumada de la PEÑA ', '123456785'));
  assert.strictEqual(e.f[0], 'CARLOS ahumada de la PEÑA');
  assert.strictEqual(e.f[2], '12.345.678-5');
  assert.strictEqual(e.f[8], 'Enviado');
  assert.match(e.presentaciones[0].textos.texto, /^CARLOS ahumada de la PEÑA 12\.345\.678-5 /);
  assert.strictEqual(e.ctx.limpiarNombre_('maría-josé DE LA peña'.toLowerCase()), 'María-José de la Peña');
  assert.strictEqual(e.ctx.limpiarNombre_("JUAN O'HIGGINS DEL RÍO"), "Juan O'Higgins del Río");
  assert.strictEqual(e.ctx.limpiarNombre_('=IMPORTXML("x")'), 'IMPORTXML("x")');
});

prueba('Un nombre parcial se completa; uno distinto o más corto no reemplaza al de la hoja', () => {
  assert.strictEqual(responder(fila('Carlos Ahumada ', 'c@ejemplo.cl', '', 'Curso A'), resp('carlos andrés ahumada romero', '12345678-5')).f[0], 'Carlos Andrés Ahumada Romero');
  assert.strictEqual(responder(fila('Carlos Ahumada Romero', 'c@ejemplo.cl', '', 'Curso A'), resp('Carlos Ahumada', '12345678-5')).f[0], 'Carlos Ahumada Romero');
  const e = responder(fila('Carlos Ahumada', 'c@ejemplo.cl', '11.111.111-1', 'Curso A'), resp('Pedro Soto', '12345678-5'));
  assert.strictEqual(e.f[0], 'Carlos Ahumada');
  assert.strictEqual(e.f[2], '11.111.111-1');
  assert.strictEqual(e.f[8], 'Enviado');
  assert.ok(e.hojas.Registro.datos.some(r => r[1] === 'Encuesta con datos distintos' && /Pedro Soto.*12\.345\.678-5/.test(r[2])));
});

prueba('RUT mal escrito: no sale el certificado, avisa al equipo y se corrige al responder de nuevo', () => {
  const e = responder(fila('', 'c@ejemplo.cl', '', 'Curso A'), resp('Carlos Ahumada', '12.345.678-9'));
  assert.strictEqual(e.f[8], 'Error');
  assert.strictEqual(e.correos.length, 1);
  assert.strictEqual(e.correos[0].to, 'neurorehab.academy@gmail.com');
  assert.match(e.correos[0].htmlBody, /fila 2[\s\S]*RUT no válido/);
  e.responder(resp('Carlos Ahumada', '12.345.678-5'));
  assert.strictEqual(e.f[8], 'Enviado');
  assert.strictEqual(e.f[2], '12.345.678-5');
  assert.strictEqual(e.correos[1].to, 'c@ejemplo.cl');
});

prueba('Una respuesta posterior no cambia un certificado ya enviado', () => {
  const e = responder(fila('Carlos Ahumada', 'c@ejemplo.cl', '', 'Curso A', { estado: 'Enviado', codigo: 'NRA-2026-AAAAAA' }), resp('Carlos Ahumada Romero', '12.345.678-5'));
  assert.strictEqual(e.f[0], 'Carlos Ahumada');
  assert.strictEqual(e.f[2], '');
  assert.strictEqual(e.correos.length, 0);
});

prueba('Sin horas o fecha no sale un certificado incompleto', () => {
  const f = fila('Carlos Ahumada', 'c@ejemplo.cl', '', 'Curso A');
  f[4] = ''; f[5] = '';
  const e = responder(f, resp('Carlos Ahumada', '12.345.678-5'));
  assert.strictEqual(e.f[8], 'Error');
  assert.match(e.f[12], /Falta completar en la hoja: Horas, Fecha/);
  assert.strictEqual(e.f[6], '', 'no gasta un código');
  assert.strictEqual(e.pdfs.length, 0);
});

prueba('Una fila sin nombre aparece en los enlaces y el menú la cuenta como esperando la encuesta', () => {
  const e = crearEntorno([ENCABEZADOS, fila('', 'c@ejemplo.cl', '', 'Curso A')]);
  assert.strictEqual(e.ctx.actividadesParaEncuesta_(e.ctx.leerTabla_(), new Date()).length, 1);
  e.ctx.menuGenerarPendientes();
  assert.match(e.ctx.__alertas[0], /Esperando la encuesta: 1/);
  assert.strictEqual(e.correos.length, 0);
});

// --- Seguridad ------------------------------------------------------------
prueba('Un visitante del validador no puede ejecutar el menú ni el activador', () => {
  const e = crearEntorno([ENCABEZADOS, fila('Ana', 'ana@ejemplo.cl', '', 'X')],
    { usuario: '', sinUi: true, config: { REQUIERE_ENCUESTA: false } });
  assert.throws(() => e.ctx.menuGenerarPendientes(), /no autorizada/);
  assert.throws(() => e.ctx.menuInstalarActivadorEncuesta(), /no autorizada/);
  assert.throws(() => e.ctx.menuCrearEncuesta(), /no autorizada/);
  assert.throws(() => e.ctx.menuEnlacesEncuesta(), /no autorizada/);
  assert.throws(() => e.ctx.alEnviarEncuesta({ triggerUid: 'falso', namedValues: { Correo: ['ana@ejemplo.cl'] } }), /no autorizada/);
  assert.throws(() => e.ctx.alEnviarEncuesta({ namedValues: { Correo: ['ana@ejemplo.cl'] } }), /no autorizada/);
  assert.strictEqual(e.correos.length, 0);
});

prueba('El correo escapa los datos (sin HTML inyectado)', () => {
  const { ctx } = crearEntorno([ENCABEZADOS]);
  const html = ctx.cuerpoCorreo_({ nombre: '<img src=x onerror=alert(1)>', curso: 'A & B', horas: '8', codigo: 'NRA-1', enlace: 'https://x/exec?codigo=NRA-1' }, false);
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(html.includes('A &amp; B'));
});

prueba('Sin URL del validador, el certificado sale sin QR y sin error', () => {
  const e = crearEntorno([ENCABEZADOS, fila('Ana', 'ana@ejemplo.cl', '', 'X')],
    { config: { REQUIERE_ENCUESTA: false, URL_VALIDADOR: '' } });
  e.ctx.menuGenerarPendientes();
  assert.strictEqual(e.correos.length, 1);
  assert.strictEqual(e.presentaciones[0].qr.imagen, null);
  assert.strictEqual(e.presentaciones[0].qr.texto, '');
});

// --- QR legible -----------------------------------------------------------
prueba('El QR generado se puede leer y apunta al validador con el código', () => {
  let jsQR, GifReader;
  try { jsQR = require('jsqr'); GifReader = require('omggif').GifReader; }
  catch (err) { console.log('  (omitida: ejecuta npm install en test/)'); return; }
  const { ctx } = crearEntorno([ENCABEZADOS]);
  const url = 'https://script.google.com/macros/s/AKfycbx1234567890abcdefghijklmnopqrstuvwxyzABCDEFGHIJ/exec?codigo=NRA-2026-A4F9K2';
  const blob = ctx.generarQrBlob_(url);
  const gif = new GifReader(Buffer.from(blob.bytes));
  const rgba = new Uint8ClampedArray(gif.width * gif.height * 4);
  gif.decodeAndBlitFrameRGBA(0, rgba);
  const leido = jsQR(rgba, gif.width, gif.height);
  assert.ok(leido, 'QR no legible');
  assert.strictEqual(leido.data, url);
  console.log(`  (QR de ${gif.width}x${gif.height} px)`);
});

console.log(`\n${pruebas} pruebas OK`);
