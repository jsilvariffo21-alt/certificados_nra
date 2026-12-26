# Certificados NRA

Sistema de certificados de **NeuroRehab Academy** en Google Apps Script, para cursos, webinars, mentorías y asesorías.

- Genera el certificado en PDF desde una plantilla de Google Slides, con **código único** y **QR**.
- Lo guarda en Google Drive y lo envía por Gmail.
- **Validador web público** (incrustable en el sitio de NRA) para verificar cualquier certificado por su código, con el RUT parcialmente oculto y registro de cada consulta (`Log_Validaciones`).
- **Envío al responder la encuesta de satisfacción** (Google Forms): identifica a la persona por correo o RUT y completa en la hoja el nombre y el RUT que falten.
- Evita envíos duplicados (candado y control de estado), respeta los cupos de Gmail y deja registro de envíos y errores.

👉 **Instalación paso a paso:** [docs/GUIA_INSTALACION.md](docs/GUIA_INSTALACION.md)

## Archivos

| Archivo | Qué es |
|---|---|
| `src/Config.js` | Configuración: IDs, URL del validador, opciones. El único archivo que hay que editar |
| `src/Codigo.js` | Lógica: validador, menú, encuesta, generación de PDF y correo |
| `src/Encuesta.js` | Crea la encuesta de satisfacción genérica y los enlaces por actividad |
| `src/Validador.html` | Página pública del validador |
| `src/QR_Libreria.js` | Generador de QR [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) v2.0.4 (MIT), sin servicios externos |
| `src/appsscript.json` | Manifiesto del proyecto Apps Script |
| `test/` | Pruebas locales con Node que simulan Sheets, Slides, Drive y Gmail (`cd test && npm install && npm test`) |

Los archivos de `src/` se pueden copiar a mano en el editor de Apps Script (ver guía) o subir con [clasp](https://github.com/google/clasp) (`clasp push` con `rootDir: "src"`).

## Cambios respecto de la propuesta original (Gemini)

- El validador muestra el RUT enmascarado (`**.***.678-5`) y nunca el correo ni el PDF.
- Los datos se insertan como texto en la página y se escapan en el correo (sin HTML inyectable).
- El QR se genera dentro de Apps Script, sin enviar los códigos a `api.qrserver.com`.
- El código único se verifica contra los existentes para que no se repita.
- `LockService` evita que el menú y la encuesta envíen dos veces el mismo certificado.
- La aplicación web pública corre con la cuenta de NRA: el menú y el activador comprueban quién los llama, para que un visitante no pueda disparar envíos.
- Columnas por nombre de encabezado (el orden no importa) y columnas opcionales `Tipo`, `Encuesta`, `Fecha de envío` y `Detalle`.
- Plantilla distinta por tipo de actividad, validación del dígito verificador del RUT, máximo por ejecución, estado `Error` reintentable, estado `Anulado` para revocar.
- Menú "Revisar configuración" y "Activar envío al responder la encuesta" (crea el activador).

## Próximos flujos (backlog)

- Captación y leads: entrega automática de ebooks o guías al llenar un formulario, CRM ligero en Sheets y secuencias de seguimiento.
- Gobernanza: consentimientos informados en PDF con marca de tiempo en Drive y auditoría semanal de archivos públicos en Drive.
- Integraciones: matrícula y notas desde Moodle, alertas a Telegram o Slack.
