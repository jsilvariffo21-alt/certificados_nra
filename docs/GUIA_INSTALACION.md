# Guía de instalación · Certificados NRA con validación

Sistema de certificados de NeuroRehab Academy para cursos, webinars, mentorías y asesorías:

- **Google Sheets** guarda a los participantes y el estado de cada certificado.
- **Google Slides** tiene el diseño del certificado.
- **Google Drive** guarda los PDF.
- **Gmail** envía el certificado.
- **Validador web público**: cualquiera verifica un certificado con su código.
- **Código QR** en cada certificado, que abre el validador con el código ya cargado.
- **Encuesta de satisfacción** (Google Forms): al responderla, la persona recibe su certificado.

Tiempo estimado: 30 a 45 minutos la primera vez.

> **Orden importante:** primero se publica el validador (para tener su URL), después se activa el QR que apunta a esa URL, y al final se conecta la encuesta.

---

## Paso 1 · La hoja de cálculo

1. Crea una hoja de Google Sheets, por ejemplo **"Certificados NRA"**.
2. Cambia el nombre de la primera pestaña a exactamente **`Certificados`**.
3. En la fila 1 escribe estos encabezados. El orden no importa (el script busca cada columna por su nombre), pero los nueve primeros son obligatorios:

| Encabezado | ¿Quién lo llena? | Notas |
|---|---|---|
| Nombre | Tú o la encuesta | Si lo dejas vacío o incompleto, se completa con la respuesta de la encuesta |
| Correo | Tú | Debe ser el mismo que la persona use en la encuesta |
| RUT | Tú o la encuesta | Si lo dejas vacío, se completa con la respuesta de la encuesta. Con o sin puntos y guion. Se valida el dígito verificador |
| Curso | Tú | Nombre del curso, webinar, mentoría o asesoría |
| Horas | Tú | Número de horas |
| Fecha | Tú | Fecha de la actividad (formato fecha) |
| Código Único | El script | No lo toques |
| Enlace PDF | El script | |
| Estado | El script | `Enviado`, `Error` o `Anulado` (este último lo escribes tú) |
| Tipo | Tú (opcional) | `Curso`, `Webinar`, `Mentoría` o `Asesoría`: permite una plantilla distinta por tipo |
| Encuesta | El script (opcional, recomendado) | Fecha en que respondió la encuesta |
| Fecha de envío | El script (opcional) | |
| Detalle | El script (opcional) | Motivo del error, si lo hubo |

4. Agrega una fila de prueba con **tu propio correo** y un RUT válido.

> Si no emites certificados con RUT chileno (por ejemplo, a participantes de otros países), deja el RUT vacío o pon `VALIDAR_RUT_CHILENO: false` en la configuración.

## Paso 2 · La plantilla del certificado en Google Slides

1. Crea una presentación con el diseño de NRA (Archivo > Configuración de página > A4 horizontal o personalizado 29,7 × 21 cm).
2. Donde va cada dato, escribe la etiqueta exacta con dobles llaves:

| Etiqueta | Se reemplaza por |
|---|---|
| `{{NOMBRE}}` | Nombre |
| `{{RUT}}` | RUT con formato 12.345.678-5 |
| `{{CURSO}}` | Curso o actividad |
| `{{TIPO}}` | Tipo (opcional) |
| `{{HORAS}}` | Horas |
| `{{FECHA}}` | 15/12/2026 |
| `{{FECHA_LARGA}}` | 15 de diciembre de 2026 |
| `{{CODIGO}}` | NRA-2026-A4F9K2 |
| `{{URL_VALIDACION}}` | Enlace de verificación (opcional, en texto pequeño) |

3. **Para el QR:** inserta un cuadrado (Insertar > Forma > Rectángulo, mantén Shift para que quede 1:1), sin borde ni relleno si prefieres, y escribe dentro **solo** `{{QR}}`. El script cambia ese cuadrado por la imagen del QR, del mismo tamaño y posición. Un tamaño de 3 × 3 cm se escanea bien impreso.
4. Copia el **ID** de la presentación: es el texto entre `/d/` y `/edit` en la URL.
   `https://docs.google.com/presentation/d/`**`1A2B3C4D5E6F...`**`/edit`
5. Si quieres un diseño por tipo de actividad, repite con otra presentación (por ejemplo, una para webinars).

## Paso 3 · La carpeta de Drive

1. Crea una carpeta, por ejemplo **"Certificados Emitidos - NRA"**.
2. Copia su **ID**: el texto después de `/folders/` en la URL.

## Paso 4 · Instalar el código

1. En la hoja de cálculo: **Extensiones > Apps Script**.
2. Ponle nombre al proyecto (arriba a la izquierda), por ejemplo **"Certificados NRA"**.
3. Crea estos archivos con el contenido de la carpeta `src/` del repositorio (botón **+** junto a "Archivos"):

| En el repositorio | En Apps Script | Tipo |
|---|---|---|
| `src/Config.js` | `Config` | Secuencia de comandos |
| `src/Codigo.js` | `Codigo` (puedes reemplazar `Código.gs`) | Secuencia de comandos |
| `src/QR_Libreria.js` | `QR_Libreria` | Secuencia de comandos |
| `src/Encuesta.js` | `Encuesta` | Secuencia de comandos |
| `src/Validador.html` | `Validador` | HTML (debe llamarse exactamente así) |

   Borra el código de ejemplo (`function myFunction`) antes de pegar.

4. En **`Config`**, reemplaza:
   - `PLANTILLAS.default` → el ID de Slides del paso 2.
   - `ID_CARPETA_DESTINO` → el ID de la carpeta del paso 3.
   - `URL_VALIDADOR` → ya viene con `https://neurorehabacademy.cl/validar-certificado` (la página del sitio donde va el validador, paso 8). Es la dirección a la que apuntan los QR.
   - Revisa `REQUIERE_ENCUESTA` (ver paso 7), `TEXTO_HORAS` y `RESPONDER_A`.
5. Guarda (Cmd + S).
6. Opcional: en **Configuración del proyecto** (engranaje) marca "Mostrar el archivo de manifiesto appsscript.json" y pega el contenido de `src/appsscript.json` (deja la zona horaria en America/Santiago).

## Paso 5 · Publicar el validador web y activar el QR

1. En Apps Script: **Implementar > Nueva implementación**.
2. Tipo (engranaje): **Aplicación web**.
3. Descripción: `Validador NRA`.
4. Ejecutar como: **Yo**.
5. Quién tiene acceso: **Cualquier persona**.
6. **Implementar**, acepta los permisos (ver "Permisos" más abajo) y copia la **URL de la aplicación web** (termina en `/exec`). Esa URL **no** va en `Config`: va en el código de la página del sitio (paso 8).
7. Abre la URL en el navegador: debe aparecer el validador de NRA.
8. Haz ahora el **paso 8** (crear la página `validar-certificado` en el sitio) antes de emitir certificados: si no, los QR apuntarán a una página que no existe.

> **Muy importante para que los QR no se rompan:** cuando cambies el código más adelante, **no crees una implementación nueva** (cambia la URL y los QR ya impresos dejarían de funcionar). Usa **Implementar > Gestionar implementaciones > lápiz (editar) > Versión: Nueva versión > Implementar**. Así la URL se mantiene.

## Paso 6 · Primera prueba

1. Vuelve a la hoja y recárgala (Cmd + R). Aparece el menú **🎓 NeuroRehab Academy**.
2. Usa **🎓 NeuroRehab Academy > Revisar configuración**. Te dice si falta algo (columnas, IDs, etiquetas en la plantilla, URL del validador, activador).
3. Selecciona tu fila de prueba y usa **Enviar solo la fila seleccionada**.
4. Revisa:
   - Tu correo: certificado en PDF, con QR y el código.
   - Escanea el QR con el celular: abre el validador con "Certificado válido" y el RUT parcialmente oculto.
   - La hoja: columnas Código Único, Enlace PDF, Estado = `Enviado`.
   - Se crea sola la pestaña **Registro** con el historial de envíos y errores.
   - Se crea sola la pestaña **Log_Validaciones**: cada consulta al validador (fecha, código, resultado), útil como auditoría.

### Permisos (solo la primera vez)
Google pide autorizar el acceso a Sheets, Slides, Drive y Gmail. Haz clic en **Continuar**, elige tu cuenta, y si aparece "Google no verificó esta app", **Configuración avanzada > Ir a Certificados NRA (no seguro)**. Es seguro porque el código es tuyo y corre en tu cuenta. Luego **Permitir**.

## Paso 7 · Crear y conectar la encuesta de satisfacción

Es una sola encuesta genérica para todos los cursos, webinars, mentorías y asesorías. El script la crea en tu cuenta, la vincula a la hoja y activa el envío del certificado.

> Los puntos 1 y 2 son para quien instaló el sistema antes de que existiera la encuesta. Si acabas de instalar todo en el paso 4, empieza en el 3.

1. En Apps Script, abre `Codigo`, borra todo y pega el contenido nuevo de `src/Codigo.js`. **No toques `Config`**: tiene tus IDs y no cambió.
2. Con el botón **+**, crea un archivo de secuencia de comandos llamado `Encuesta` y pega `src/Encuesta.js`. Guarda (Cmd + S). No hace falta usar "Implementar": el validador publicado sigue igual.
3. Recarga la hoja y usa **🎓 NeuroRehab Academy > Crear encuesta de satisfacción**. Google pedirá permisos otra vez, porque ahora el script también usa Formularios. Acéptalos y, si la encuesta no se crea sola después, vuelve a pulsar la opción del menú.
4. Abre la encuesta (queda en la misma carpeta que la hoja) y revisa dos cosas:
   - Que esté **publicada** y que quienes responden sean **Cualquier persona con el enlace** (botón **Publicado** o **Compartir**, arriba a la derecha).
   - Que las preguntas te gusten. Puedes editar todo, salvo los títulos `Correo electrónico`, `RUT`, `Nombre completo` y `Curso o actividad`, que el script usa para saber qué certificado enviar.
5. **Prueba:** agrega una fila con tu correo y tu RUT, usa **Enlaces de la encuesta por actividad**, abre el enlace en una ventana de incógnito y responde. En unos minutos llega el certificado y la columna **Encuesta** queda con la fecha.

**Para cada actividad nueva**

1. Agrega en `Certificados` solo a quienes **asistieron o aprobaron**. La encuesta no comprueba asistencia: quien está en la hoja y responde recibe su certificado.
2. Usa **Enlaces de la encuesta por actividad**. Actualiza la lista de actividades y te da un mensaje listo para copiar, con un enlace que trae la actividad ya elegida.
3. Envía ese mensaje a los participantes por correo o WhatsApp.

Escribe el nombre de la actividad igual en todas sus filas. Si repites un curso, distingue la edición (por ejemplo, "Curso Neurodesarrollo · marzo 2027"), para que cada respuesta corresponda a una sola.

La persona se identifica por **correo o RUT**: basta que coincida uno, y además la actividad. El certificado siempre se envía al correo registrado en la hoja, no al que escribió en la encuesta. Las respuestas quedan en la pestaña **Respuestas encuesta**.

**Datos que completa la encuesta.** Basta con poner en la hoja Correo, Curso, Horas, Fecha y Tipo. Al responder:
- El **RUT** se escribe en la fila si estaba vacío o no era válido.
- El **nombre** se escribe si estaba vacío o si la respuesta lo completa ("Carlos Ahumada" pasa a "Carlos Ahumada Romero").
- Si la persona escribe un nombre o RUT **distinto** al de la hoja, se usa el de la hoja y queda anotado en **Registro**.
- Si el RUT no es válido o faltan Curso, Horas o Fecha, el certificado no sale: la fila queda en `Error` y llega un aviso a `CORREO_ALERTAS`. Con un RUT mal escrito, la persona puede responder de nuevo; si no tiene RUT chileno, borra la celda RUT y usa "Enviar solo la fila seleccionada" (el certificado sale sin documento).

> Si prefieres usar otro formulario tuyo, vincúlalo a esta hoja (Respuestas > Vincular con Hojas de cálculo), con preguntas llamadas `Correo electrónico`, `RUT`, `Nombre completo` y `Curso o actividad`, y usa "Activar envío al responder la encuesta". Sin la pregunta de actividad, cada respuesta envía **todos** los certificados pendientes de esa persona.

**¿Qué hace `REQUIERE_ENCUESTA`?**
- `true` (recomendado): el certificado se entrega **solo** al responder la encuesta. El menú "Generar y enviar pendientes" se salta a quien no la ha respondido (te dice cuántos esperan). Para casos especiales, "Enviar solo la fila seleccionada" envía igual.
- `false`: el menú envía a todos los pendientes; la encuesta además dispara el envío de quien responda.

**Si alguien responde y no está en la hoja** (ni su correo ni su RUT coinciden), no se envía nada: queda anotado en la pestaña **Registro** como "Encuesta sin coincidencia" y llega una alerta al correo de `CORREO_ALERTAS` (por defecto neurorehab.academy@gmail.com). Corrige o agrega la fila, escribe la fecha en la columna Encuesta y usa "Enviar solo la fila seleccionada".

## Paso 8 · Página del validador en neurorehabacademy.cl

Crea en el sitio una página con la dirección exacta `https://neurorehabacademy.cl/validar-certificado` y agrega un bloque HTML con este código (también está listo para copiar en `docs/validar-certificado.html`). Reemplaza `TU_URL_WEB_APP_AQUI` por la URL `/exec` del paso 5. El script pasa el `?codigo=` de la dirección de la página al validador, así el QR puede apuntar a tu sitio:

```html
<section id="validador-certificados" style="max-width:680px;margin:40px auto;padding:0 16px;font-family:'Segoe UI',Arial,sans-serif;">
  <div style="text-align:center;margin-bottom:16px;">
    <h2 style="color:#0C3D5E;margin-bottom:6px;">Verificación de certificados</h2>
    <p style="color:#555;font-size:15px;margin:0;">Ingresa el código único impreso en el certificado para confirmar su validez.</p>
  </div>
  <iframe id="iframe-validador-nra" title="Validador de certificados NeuroRehab Academy"
          style="width:100%;height:620px;border:1px solid #e2e8f0;border-radius:10px;display:block;"
          loading="lazy" referrerpolicy="no-referrer"></iframe>
</section>
<script>
  (function () {
    var URL_WEB_APP = "TU_URL_WEB_APP_AQUI"; // termina en /exec
    var codigo = new URLSearchParams(window.location.search).get("codigo") || "";
    codigo = codigo.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 40);
    document.getElementById("iframe-validador-nra").src =
      codigo ? URL_WEB_APP + "?codigo=" + encodeURIComponent(codigo) : URL_WEB_APP;
  })();
</script>
```

**Comprobación:** abre `https://neurorehabacademy.cl/validar-certificado?codigo=PRUEBA` y debe aparecer el validador con "Código no encontrado". Con un código real (de tu fila de prueba) debe decir "Certificado válido".

> Si el constructor del sitio mete el bloque HTML dentro de su propio marco (pasa en Wix y en algunos constructores), el script no ve el `?codigo=` de la dirección y el validador abre vacío. Si ocurre, avísanos y lo ajustamos a tu plataforma.

**Los QR apuntan a esta página para siempre.** No cambies su dirección ni el dominio. Si algún día cambias de plataforma, mantén `/validar-certificado` o crea una redirección a la nueva.

> En cuentas de Gmail gratuitas, Google muestra arriba un aviso gris "Esta aplicación la creó un usuario de Google Apps Script". Es normal y no se puede quitar; con Google Workspace en el dominio de NRA no aparece para personas de ese dominio.

---

## Uso diario

1. Agrega a los participantes en la pestaña `Certificados` (Correo, Curso, Horas, Fecha y Tipo; Nombre y RUT si los tienes, o los completa la encuesta).
2. Usa **Enlaces de la encuesta por actividad** y envía el mensaje a los participantes. Cada respuesta dispara su certificado.
3. Para enviar en lote sin encuesta (o con `REQUIERE_ENCUESTA: false`): **Generar y enviar pendientes**. Envía hasta 20 por vez (`MAX_POR_EJECUCION`); si quedan, vuelve a usarlo.
4. Si algo falló, la fila queda con Estado `Error` y el motivo en **Detalle**. Corrige el dato y vuelve a usar el menú: las filas en error se reintentan solas.

**Reenviar un certificado:** borra el contenido de la celda Estado de esa fila y usa "Enviar solo la fila seleccionada". El código se conserva.

**Anular un certificado:** escribe `Anulado` en Estado. El validador mostrará "Certificado anulado".

**Corregir un dato después de enviado:** corrige la fila, borra Estado y reenvía. El código y el QR no cambian; el validador muestra siempre los datos actuales de la hoja.

## Límites a tener en cuenta

| Límite | Cuenta Gmail gratuita | Google Workspace |
|---|---|---|
| Correos por día (MailApp) | 100 | 1.500 |
| Tiempo por ejecución | 6 minutos | 6 minutos |
| Activadores ejecutándose por día | 90 min en total | 6 h en total |

Cada certificado tarda unos 10 a 15 segundos. Si un día tienes más participantes que el cupo, el resto queda pendiente y sale al día siguiente.

## Seguridad y datos personales

- Cada consulta al validador queda en **Log_Validaciones** (sin datos de quien consulta, porque Google no los entrega).
- El validador público solo muestra nombre, programa, horas, fecha y el **RUT parcialmente oculto** (`**.***.678-5`). Nunca muestra correo ni enlace al PDF.
- La aplicación web corre con tu cuenta, así que el script bloquea que un visitante ejecute las funciones del menú o del activador. Solo la búsqueda de un código queda abierta.
- El QR se genera dentro de Google (librería `qrcode-generator`, licencia MIT): los códigos no se envían a servicios externos.
- No compartas la hoja con edición a personas fuera del equipo: quien edita la hoja puede cambiar lo que muestra el validador.

## Problemas frecuentes

| Síntoma | Qué revisar |
|---|---|
| No aparece el menú | Recarga la hoja. Revisa que no haya errores de sintaxis en Apps Script (guarda y mira si marca alguna línea) |
| "Faltan columnas en Certificados" | Los encabezados deben llamarse igual que en el paso 1 |
| El certificado sale sin QR | Falta `URL_VALIDADOR`, o el cuadrado de la plantilla tiene algo más que `{{QR}}` |
| El QR abre otra versión o da error | Se creó una implementación nueva. Usa siempre "Gestionar implementaciones > Nueva versión" |
| Respondí la encuesta y no llegó nada | Pestaña Registro: "Encuesta sin coincidencia" (ni correo ni RUT coinciden) o "Encuesta sin procesar". Menú > Revisar configuración: ¿el activador está activo? |
| La encuesta pide iniciar sesión o dice que no acepta respuestas | Ábrela en Google Forms: debe estar publicada y con "Cualquier persona con el enlace" |
| Estado `Error` con "RUT no válido" | Revisa el dígito verificador, o usa `VALIDAR_RUT_CHILENO: false` |
| "Se acabó el cupo diario" | Límite de Gmail. Sigue al día siguiente |
