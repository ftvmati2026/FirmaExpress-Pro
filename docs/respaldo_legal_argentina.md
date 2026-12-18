# Respaldo legal de FirmaExpress Pro en Argentina 🇦🇷

Este documento explica qué tipo de firma ofrece FirmaExpress Pro, en qué normas se apoya y **qué datos guarda exactamente el sistema** como prueba de cada firma. No reemplaza el consejo de un abogado para un caso concreto.

## 1. Qué tipo de firma es

La **Ley 25.506** (Firma Digital, reglamentada por el Decreto 182/2019) distingue dos cosas:

1. **Firma digital**: requiere un certificado emitido por un certificador licenciado (token, firma remota, etc.). Se presume que pertenece al titular del certificado y que el documento no fue alterado (arts. 7 y 8).
2. **Firma electrónica** (art. 5): *"el conjunto de datos electrónicos integrados, ligados o asociados de manera lógica a otros datos electrónicos, utilizado por el signatario como su medio de identificación, que carezca de alguno de los requisitos legales para ser considerada firma digital. En caso de ser desconocida la firma electrónica corresponde a quien la invoca acreditar su validez."*

**FirmaExpress Pro ofrece firma electrónica (art. 5), no firma digital.** Por eso es tan importante la evidencia que se guarda: si alguien desconoce su firma, quien la presenta tiene que probarla, y para eso están los datos de la sección 3 y la hoja de constancia.

El Código Civil y Comercial permite probar los actos por cualquier medio apto, y el juez valora los instrumentos particulares no firmados digitalmente según la coherencia de los procedimientos y la confiabilidad de los soportes y técnicas usados (arts. 286, 287, 288 y 319).

## 2. Para qué sirve y para qué no

Es adecuada para la operativa diaria donde las partes aceptan firmar electrónicamente: consentimientos informados, autorizaciones, conformidades, órdenes de servicio, contratos privados simples, recepción de documentación, comunicaciones internas.

**No usarla** para actos que la ley excluye o que exigen formas especiales (art. 4 de la Ley 25.506 y normas específicas): testamentos y disposiciones por causa de muerte, actos de derecho de familia, actos personalísimos, escrituras públicas y cualquier acto que exija firma ológrafa, digital o intervención de escribano.

## 3. Qué guarda el sistema (exactamente)

Todo se guarda en Google Firebase (Firestore), en el proyecto de FirmaExpress Pro.

### 3.1 Al subir el documento (lo hace la empresa)

En `auditorias/{id}`:

| Dato | Qué es |
|---|---|
| `tenantId`, `empresaNombre` | Empresa que envía el documento |
| `nombreArchivo`, `tamanoBytes` | Nombre y tamaño del PDF original |
| `hashOriginal` | Huella **SHA-256** del PDF original, calculada en el navegador de la empresa al subirlo |
| `modoFirma`, `posicionFirma` | Dónde va la firma (misma hoja, todas, hoja anexa) |
| `estado` | `Pendiente` o `Firmado` |
| `fechaCreacion` | Fecha y hora **del servidor** de Firebase |
| `partesTotal` | En cuántas partes se guardó el PDF |
| `firmantesTotal`, `firmadosCount` | Cuántos firmantes hacen falta y cuántos firmaron |

El PDF original se guarda **tal cual** (sin modificarlo), en base64, partido en trozos de ~700 KB en `auditorias/{id}/partes/{n}` (hasta 10 MB). Los documentos viejos lo tienen entero en el campo `pdfBase64`.

### 3.2 Al firmar (lo hace el firmante desde el link)

Antes de mostrar el documento, el navegador del firmante rearma el PDF, recalcula su SHA-256 y **si no coincide con `hashOriginal` no deja firmar**. Las reglas de seguridad de Firestore también rechazan la firma si el hash no coincide.

Se agrega en `firmantes.{N}` (N = 1, 2, …):

| Dato | Qué es |
|---|---|
| `nombre`, `dni` | Nombre y apellido y DNI que **declara** el firmante |
| `conformidad` | `true`: tildó "Leí y comprendí el documento, estoy de acuerdo con su contenido y acepto firmarlo de forma electrónica" |
| `firmaBase64` | Imagen PNG (600×300, fondo transparente) del trazo de la firma |
| `fecha` | Fecha y hora **del servidor** de Firebase en el momento de firmar |
| `hashVerificado` | SHA-256 del PDF que vio el firmante (tiene que ser igual a `hashOriginal`) |
| `evidencia.ip`, `evidencia.ipFuente` | IP pública desde la que firmó y de qué encabezado se tomó (`x-forwarded-for` de Vercel) |
| `evidencia.pais`, `region`, `ciudad` | Ubicación **aproximada por IP** (encabezados `x-vercel-ip-*`) |
| `evidencia.horaServidor` | Hora del servidor de Vercel al registrar la evidencia |
| `evidencia.userAgent`, `dispositivo` | Navegador y sistema (ej. "Android · Chrome") |
| `evidencia.horaDispositivo`, `zonaHoraria`, `idioma`, `pantalla` | Hora, zona horaria, idioma y resolución que informa el dispositivo |
| `evidencia.gps`, `gpsEstado` | Latitud, longitud y precisión **solo si el firmante tocó "Agregar mi ubicación" y aceptó**; si no, queda `null` y el motivo |

Cuando firma el último firmante, el documento pasa a `Firmado` con `fechaFirma` (hora del servidor) y un **código de verificación** de 8 caracteres (`codigoVerificacion`).

Una vez firmado, **ni la empresa ni el firmante pueden modificar el documento ni su PDF**: la empresa solo puede borrarlo. Lo garantizan las reglas de seguridad de Firestore, no solo la página (el único acceso técnico total es la cuenta de administrador del sistema).

### 3.3 Registro público de verificación

En el mismo momento de la firma se crea `verificaciones/{código}`, que cualquiera puede consultar en `https://firmaexpresspro.vercel.app/verificar.html` con el código o el QR. Contiene **solo datos no sensibles**:

- nombre del archivo y de la empresa,
- firmantes con apellido parcialmente oculto y DNI enmascarado (ej. `María Jo*** Fe***`, `*****456`),
- cantidad de firmantes, fecha de firma y `hashOriginal`,
- estado `Firmado`.

No incluye IP, ubicación, dispositivo, DNI completo ni la imagen de la firma. Este registro no se puede modificar ni borrar desde la empresa (solo el administrador del sistema). En verificar.html se puede cargar el PDF original: su huella se calcula en el propio dispositivo (no se sube) y se compara con la registrada.

### 3.4 Lo que NO se guarda

- El PDF firmado final: se **genera al descargarlo** a partir del original, las firmas y la evidencia. Por eso su huella es distinta a la del original; lo que se verifica es el original.
- Email o teléfono del firmante: el link lo envía la empresa por el medio que elija (generalmente WhatsApp). El sistema no verifica la identidad con un código por SMS ni valida el DNI contra RENAPER.

## 4. El PDF que se descarga

Contiene el documento original con la(s) firma(s) estampada(s) según el modo elegido y, al final, una **Hoja de Constancia de Firma Electrónica (Ley 25.506, art. 5)** con: documento, empresa, estado, fechas (hora de Mendoza), código de verificación con QR, hash SHA-256 del original y, por cada firmante, nombre, DNI, fecha y hora, IP, ubicación aproximada, dispositivo, zona horaria e idioma, si el hash coincidió, la conformidad y la imagen de la firma.

## 5. Recomendaciones para la empresa

- Enviar el link por un canal identificable (el WhatsApp del cliente que ya tienen registrado) y conservar ese chat.
- Dejar asentado en el propio documento que las partes aceptan la firma electrónica.
- Guardar una copia del PDF firmado descargado.
- Para actos de mayor riesgo, usar firma digital con certificado o firma ológrafa.

---
*FirmaExpress Pro · Es un sistema del ecosistema MatIAs **Soluciones Inteligentes**.*
