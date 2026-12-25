// =====================================================================
// CONFIGURACIÓN · Sistema de certificados NeuroRehab Academy (NRA)
// Este es el ÚNICO archivo que hay que editar al instalar.
// =====================================================================

const CONFIG = {
  // --- Google Drive / Slides ------------------------------------------
  // ID de la plantilla de Slides (texto entre /d/ y /edit en la URL).
  // Puedes tener una plantilla distinta por tipo de actividad (columna "Tipo").
  // Si la fila no tiene Tipo, o el Tipo no está aquí, se usa "default".
  PLANTILLAS: {
    default:  'TU_ID_DE_SLIDES_AQUI',
    // Curso:    'ID_PLANTILLA_CURSOS',
    // Webinar:  'ID_PLANTILLA_WEBINARS',
    // Mentoría: 'ID_PLANTILLA_MENTORIAS',
    // Asesoría: 'ID_PLANTILLA_ASESORIAS',
  },

  // ID de la carpeta de Drive donde se guardan los PDF (texto después de /folders/).
  ID_CARPETA_DESTINO: 'TU_ID_DE_CARPETA_AQUI',

  // --- Validador web ----------------------------------------------------
  // URL a la que apunta el QR y el enlace del correo. Puede ser:
  //  a) la URL de la aplicación web (termina en /exec), que se obtiene en el paso 5, o
  //  b) la página del sitio de NRA que tiene el validador insertado
  //     (ej. https://neurorehabacademy.cl/validar-certificado), ver paso 8.
  // Mientras esté vacía, el QR y el enlace del correo no se generan.
  // NRA usa la opción b). La página tiene que existir ANTES de emitir certificados.
  URL_VALIDADOR: 'https://neurorehabacademy.cl/validar-certificado',

  // --- Hoja de cálculo ----------------------------------------------------
  // Déjalo vacío si el script está creado desde la propia hoja
  // (Extensiones > Apps Script). Si no, pega aquí el ID de la hoja.
  ID_HOJA: '',
  NOMBRE_HOJA_ALUMNOS: 'Certificados',
  NOMBRE_HOJA_REGISTRO: 'Registro', // se crea sola: guarda envíos, errores y encuestas sin coincidencia
  NOMBRE_HOJA_LOG_VALIDACIONES: 'Log_Validaciones', // se crea sola: cada consulta al validador (auditoría)

  // --- Código único -------------------------------------------------------
  PREFIJO_CODIGO: 'NRA', // Ej: NRA-2026-A4F9K2

  // --- Encuesta de satisfacción ------------------------------------------
  // true: el certificado solo se envía cuando la persona respondió la encuesta.
  //       El menú "Generar y enviar pendientes" se salta a quien no la respondió.
  // false: el menú envía a todos los pendientes; la encuesta igual dispara el envío.
  REQUIERE_ENCUESTA: true,

  // Nombres posibles de las preguntas en el Google Form (sin importar mayúsculas ni tildes).
  // La persona se identifica por correo O por RUT (basta que coincida uno, así un
  // correo mal escrito no la deja sin certificado). Si el formulario pregunta
  // Curso, además tiene que coincidir el curso.
  PREGUNTAS_FORM: {
    correo: ['Dirección de correo electrónico', 'Correo electrónico', 'Correo', 'Email', 'Email Address'],
    rut:    ['RUT', 'Rut', 'RUT (sin puntos ni guión)', 'RUT (sin puntos ni guion)'],
    curso:  ['Curso', 'Programa', 'Actividad', 'Curso o actividad'],
  },

  // true: si la fila tiene RUT, se exige que sea un RUT chileno válido (dígito verificador).
  // Pon false si emites certificados a personas con DNI, pasaporte u otro documento.
  VALIDAR_RUT_CHILENO: true,

  // --- Correo ---------------------------------------------------------------
  NOMBRE_REMITENTE: 'NeuroRehab Academy',
  RESPONDER_A: 'contacto@neurorehabacademy.cl', // a dónde llegan las respuestas al correo del certificado
  // Correo que recibe una alerta cuando alguien responde la encuesta y no está en la hoja.
  // Déjalo vacío para no recibir alertas (igual quedan en la pestaña Registro).
  CORREO_ALERTAS: 'neurorehab.academy@gmail.com',
  TEXTO_HORAS: 'horas cronológicas', // o 'horas pedagógicas'

  // --- Límites -------------------------------------------------------------
  // Apps Script corta cada ejecución a los 6 minutos y Gmail tiene cupo diario
  // (100 correos/día en cuentas gratuitas, 1.500 en Google Workspace).
  MAX_POR_EJECUCION: 20,

  // --- Marca ----------------------------------------------------------------
  COLOR_PRIMARIO: '#0b1f4f', // navy del brand kit NRA (igual que neurorehabacademy.cl)
  COLOR_ACENTO: '#17707f',   // teal oscuro del brand kit NRA
};

// Encabezados de la hoja "Certificados". El orden de las columnas no importa:
// el script las busca por nombre. Las 9 primeras son obligatorias.
const COLUMNAS = {
  nombre:     'Nombre',
  correo:     'Correo',
  rut:        'RUT',
  curso:      'Curso',
  horas:      'Horas',
  fecha:      'Fecha',
  codigo:     'Código Único',
  pdf:        'Enlace PDF',
  estado:     'Estado',
  // Opcionales (se usan si existen):
  tipo:       'Tipo',            // Curso / Webinar / Mentoría / Asesoría
  encuesta:   'Encuesta',        // el script escribe la fecha de respuesta
  fechaEnvio: 'Fecha de envío',  // el script escribe cuándo se envió
  detalle:    'Detalle',         // el script escribe el último error, si lo hay
};

const COLUMNAS_OBLIGATORIAS = ['nombre', 'correo', 'rut', 'curso', 'horas', 'fecha', 'codigo', 'pdf', 'estado'];

// Valores de la columna Estado
const ESTADO = {
  ENVIADO: 'Enviado',
  ANULADO: 'Anulado', // escríbelo a mano para revocar un certificado: el validador lo mostrará como anulado
  ERROR:   'Error',
};
