// FirmaExpress Pro - página pública de firma (firmar.html?id=XXX[&f=N])
const firebaseConfig = {
    apiKey: "AIzaSyBwwELPPJ4klVTcqTcZzAPfUR-q5A4_ZDk",
    authDomain: "firmaexpress-pro.firebaseapp.com",
    projectId: "firmaexpress-pro",
    storageBucket: "firmaexpress-pro.firebasestorage.app",
    messagingSenderId: "101193300557",
    appId: "1:101193300557:web:e8d8dab3d86b6cf2caba04",
    measurementId: "G-3DK87KPXHZ"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

const params = new URLSearchParams(window.location.search);
const docId = params.get('id');
const numFirmante = Math.max(1, parseInt(params.get('f') || '1', 10) || 1);

const $ = (id) => document.getElementById(id);
const loadingMessage = $('loadingMessage');
const documentSection = $('documentSection');
const successSection = $('successSection');
const btnClear = $('btnClear');
const btnSubmit = $('btnSubmit');
const btnUbicacion = $('btnUbicacion');
const canvas = $('signaturePad');

let docData = null;
let hashVisto = null;
let gps = null;
let gpsEstado = 'no compartida por el firmante';
let evidenciaPromesa = null;

// ---------------- Signature pad ----------------
const signaturePad = new SignaturePad(canvas, {
    penColor: 'rgb(0, 0, 150)',
    backgroundColor: 'rgba(0, 0, 0, 0)', // transparente: la firma no tapa el texto del PDF
    minWidth: 0.8,
    maxWidth: 2.6
});

function resizeCanvas() {
    if (!canvas.offsetWidth) return;
    const datos = signaturePad.isEmpty() ? null : signaturePad.toData();
    const ratio = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2);
    canvas.width = canvas.offsetWidth * ratio;
    canvas.height = canvas.offsetHeight * ratio;
    canvas.getContext('2d').scale(ratio, ratio);
    signaturePad.clear();
    if (datos) signaturePad.fromData(datos);
}
let anchoPrevio = 0;
window.addEventListener('resize', () => {
    // En celulares el teclado dispara resize: solo reajustar si cambió el ancho
    if (canvas.offsetWidth !== anchoPrevio) {
        anchoPrevio = canvas.offsetWidth;
        resizeCanvas();
    }
});
signaturePad.addEventListener('beginStroke', () => {
    $('padGuia').classList.add('oculto');
    marcarPaso(3);
});

// ---------------- Pasos ----------------
function marcarPaso(n) {
    document.querySelectorAll('.stepper .paso').forEach((li) => {
        const p = Number(li.dataset.paso);
        li.classList.toggle('activo', p === n);
        li.classList.toggle('hecho', p < n);
    });
}

$('btnLeido').addEventListener('click', () => {
    marcarPaso(2);
    $('paso2').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    setTimeout(() => $('firmanteNombre').focus({ preventScroll: true }), 350);
});
['firmanteNombre', 'firmanteDNI'].forEach((id) => $(id).addEventListener('focus', () => marcarPaso(2)));
$('firmanteDNI').addEventListener('input', (e) => {
    e.target.value = e.target.value.replace(/[^\d]/g, '').slice(0, 12);
});

// ---------------- Mensajes de estado ----------------
function mostrarError(texto) {
    loadingMessage.innerHTML = `<i class="fa-solid fa-triangle-exclamation fa-3x" style="color: var(--danger-color);"></i><p>${FE.escapeHtml(texto)}</p>`;
    loadingMessage.hidden = false;
    documentSection.hidden = true;
}

function mostrarFinal(titulo, texto, codigo) {
    loadingMessage.hidden = true;
    documentSection.hidden = true;
    successSection.hidden = false;
    $('exitoTitulo').textContent = titulo;
    $('exitoTexto').textContent = texto;
    const box = $('exitoCodigo');
    if (codigo) {
        box.hidden = false;
        box.innerHTML = `Código de verificación: <strong>${FE.escapeHtml(codigo)}</strong><br>
            <a href="verificar.html?c=${encodeURIComponent(codigo)}">Verificar el documento</a>`;
    } else {
        box.hidden = true;
    }
    window.scrollTo(0, 0);
}

// ---------------- Evidencia (IP, user-agent, país/ciudad, hora servidor) ----------------
function pedirEvidencia() {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => ctrl && ctrl.abort(), 5000);
    return fetch('/api/evidencia', { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
        .finally(() => clearTimeout(timer));
}

async function armarEvidencia() {
    const srv = (await evidenciaPromesa) || null;
    const ua = (srv && srv.userAgent) || navigator.userAgent || '';
    let zona = null;
    try { zona = Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch (e) { /* nada */ }
    return {
        ip: srv && srv.ip ? String(srv.ip).slice(0, 64) : null,
        ipFuente: srv && srv.ipFuente ? srv.ipFuente : null,
        userAgent: String(ua).slice(0, 400),
        dispositivo: FE.dispositivoLegible(ua),
        pais: srv && srv.pais ? String(srv.pais).slice(0, 8) : null,
        region: srv && srv.region ? String(srv.region).slice(0, 80) : null,
        ciudad: srv && srv.ciudad ? String(srv.ciudad).slice(0, 80) : null,
        horaServidor: srv && srv.horaServidor ? srv.horaServidor : null,
        horaDispositivo: new Date().toISOString(),
        zonaHoraria: zona,
        idioma: (navigator.language || '').slice(0, 20) || null,
        pantalla: `${screen.width}x${screen.height}`,
        gps: gps,
        gpsEstado: gpsEstado,
        evidenciaServidor: !!srv
    };
}

// ---------------- Ubicación opcional ----------------
btnUbicacion.addEventListener('click', () => {
    const estado = $('ubicacionEstado');
    if (!navigator.geolocation) {
        gpsEstado = 'no disponible';
        estado.textContent = 'Tu dispositivo no permite compartir ubicación. Podés firmar igual.';
        return;
    }
    btnUbicacion.disabled = true;
    estado.textContent = 'Pidiendo ubicación...';
    navigator.geolocation.getCurrentPosition((pos) => {
        gps = {
            lat: Math.round(pos.coords.latitude * 1e6) / 1e6,
            lng: Math.round(pos.coords.longitude * 1e6) / 1e6,
            precision: Math.round(pos.coords.accuracy || 0)
        };
        gpsEstado = 'aceptado';
        estado.textContent = `Ubicación agregada (precisión aprox. ${gps.precision} m).`;
        btnUbicacion.innerHTML = '<i class="fa-solid fa-circle-check"></i> Ubicación agregada';
    }, (err) => {
        gps = null;
        gpsEstado = err && err.code === 1 ? 'rechazado por el firmante' : 'no disponible';
        estado.textContent = 'No se agregó la ubicación. No pasa nada: podés firmar igual.';
        btnUbicacion.disabled = false;
    }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
});

// ---------------- Carga del documento ----------------
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';

async function iniciar() {
    if (!docId) {
        mostrarError('Link inválido: falta el identificador del documento.');
        return;
    }
    let snap;
    try {
        snap = await db.collection('auditorias').doc(docId).get();
    } catch (error) {
        if (FE.esPermiso(error)) {
            mostrarFinal('Este link ya no está disponible', 'El documento ya fue firmado o fue eliminado. Si creés que es un error, pedile un link nuevo a quien te lo envió.');
        } else {
            mostrarError('No pudimos conectarnos. Revisá tu internet y volvé a abrir el link.');
        }
        return;
    }
    if (!snap.exists) {
        mostrarError('Documento no encontrado o eliminado.');
        return;
    }
    docData = snap.data();
    const total = Math.max(1, Number(docData.firmantesTotal) || 1);
    const firmantes = docData.firmantes || {};

    if (docData.estado === 'Firmado') {
        mostrarFinal('Este documento ya fue firmado', 'No es necesario volver a firmarlo.', docData.codigoVerificacion);
        return;
    }
    if (numFirmante > total) {
        mostrarError('Este link de firmante no es válido para el documento.');
        return;
    }
    if (firmantes[String(numFirmante)]) {
        mostrarFinal('Ya registraste tu firma', `Firmaron ${docData.firmadosCount || 1} de ${total}. Cuando firmen todos, el documento queda completo.`);
        return;
    }

    // Textos
    $('tituloDocumento').innerHTML = `<i class="fa-solid fa-file-pdf"></i> ${FE.escapeHtml(docData.nombreArchivo || 'Documento a firmar')}`;
    if (docData.empresaNombre) $('empresaLinea').textContent = `Enviado por ${docData.empresaNombre}`;
    if (total > 1) {
        const etiqueta = Array.isArray(docData.firmantesNombres) ? (docData.firmantesNombres[numFirmante - 1] || '') : '';
        $('firmanteLinea').textContent = `Firmante ${numFirmante} de ${total}${etiqueta ? ': ' + etiqueta : ''}. Seguí estos 3 pasos.`;
        if (etiqueta) $('firmanteNombre').value = etiqueta;
    }

    evidenciaPromesa = pedirEvidencia();

    try {
        const base64 = await FE.leerPdfBase64(db, 'auditorias', docId, docData);
        const bytes = FE.base64ABytes(base64);
        hashVisto = await FE.sha256Hex(bytes);
        if (docData.hashOriginal && !hashVisto) {
            mostrarError('Tu navegador no permite comprobar el documento. Abrí el link con Chrome o Safari actualizados.');
            return;
        }
        if (docData.hashOriginal && hashVisto !== docData.hashOriginal) {
            mostrarError('El documento no coincide con el original guardado. Por seguridad no se puede firmar. Avisale a quien te lo envió.');
            return;
        }
        await renderizarPDF(bytes);
    } catch (error) {
        console.error('Error cargando PDF:', error);
        mostrarError('No pudimos abrir el documento. Probá de nuevo en un rato o pedí un link nuevo.');
    }
}

async function renderizarPDF(bytes) {
    const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
    const contenedor = $('pdfViewer');
    contenedor.innerHTML = '';
    loadingMessage.hidden = true;
    documentSection.hidden = false;
    anchoPrevio = canvas.offsetWidth;
    resizeCanvas();

    const anchoDisponible = Math.max(280, contenedor.clientWidth - 16);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const escala = Math.min(2.2, (anchoDisponible / base.width) * dpr);
        const viewport = page.getViewport({ scale: escala });
        const cv = document.createElement('canvas');
        cv.width = Math.floor(viewport.width);
        cv.height = Math.floor(viewport.height);
        cv.className = 'pdf-pagina';
        cv.setAttribute('aria-label', `Página ${n} de ${pdf.numPages}`);
        contenedor.appendChild(cv);
        await page.render({ canvasContext: cv.getContext('2d'), viewport }).promise;
    }
}

// ---------------- Firma ----------------
btnClear.addEventListener('click', () => {
    signaturePad.clear();
    $('padGuia').classList.remove('oculto');
});

function firmaPngReducida() {
    // Exporta la firma en 600x300 para que el documento no pese de más
    const out = document.createElement('canvas');
    out.width = 600;
    out.height = 300;
    const ctx = out.getContext('2d'); // fondo transparente
    const escala = Math.min(out.width / canvas.width, out.height / canvas.height);
    const w = canvas.width * escala;
    const h = canvas.height * escala;
    ctx.drawImage(canvas, (out.width - w) / 2, (out.height - h) / 2, w, h);
    return out.toDataURL('image/png');
}

function validar() {
    const nombre = $('firmanteNombre').value.trim().replace(/\s+/g, ' ');
    const dni = $('firmanteDNI').value.trim().replace(/\D/g, '');
    if (nombre.length < 3 || !/\s/.test(nombre)) {
        FE.toast('Escribí tu nombre y apellido.', 'error');
        $('firmanteNombre').focus();
        marcarPaso(2);
        return null;
    }
    if (dni.length < 6 || dni.length > 12) {
        FE.toast('Revisá tu DNI (solo números).', 'error');
        $('firmanteDNI').focus();
        marcarPaso(2);
        return null;
    }
    if (!$('chkConformidad').checked) {
        FE.toast('Tildá la casilla de conformidad para poder firmar.', 'error');
        $('chkConformidad').focus();
        marcarPaso(2);
        return null;
    }
    if (signaturePad.isEmpty()) {
        FE.toast('Dibujá tu firma en el recuadro.', 'error');
        marcarPaso(3);
        return null;
    }
    return { nombre, dni };
}

async function guardarFirma(entrada, conVerificacion) {
    const ref = db.collection('auditorias').doc(docId);
    let codigoFinal = null;
    let completo = false;
    let firmados = 0;
    let total = 1;

    await db.runTransaction(async (t) => {
        const snap = await t.get(ref);
        if (!snap.exists) throw new Error('NO_EXISTE');
        const d = snap.data();
        if (d.estado !== 'Pendiente') throw new Error('YA_FIRMADO');
        if ((d.firmantes || {})[String(numFirmante)]) throw new Error('YA_FIRMASTE');
        total = Math.max(1, Number(d.firmantesTotal) || 1);
        firmados = (Number(d.firmadosCount) || 0) + 1;
        completo = firmados >= total;

        const upd = {
            [`firmantes.${numFirmante}`]: { ...entrada, fecha: firebase.firestore.FieldValue.serverTimestamp() },
            firmadosCount: firmados
        };

        let verRef = null;
        let codigo = null;
        if (completo) {
            upd.estado = 'Firmado';
            upd.fechaFirma = firebase.firestore.FieldValue.serverTimestamp();
            if (conVerificacion) {
                for (let intento = 0; intento < 4 && !verRef; intento++) {
                    const candidato = FE.generarCodigo(8);
                    const r = db.collection('verificaciones').doc(candidato);
                    const existe = await t.get(r);
                    if (!existe.exists) {
                        verRef = r;
                        codigo = candidato;
                    }
                }
                if (codigo) upd.codigoVerificacion = codigo;
            }
        }

        if (verRef) {
            // Datos públicos NO sensibles (sin DNI completo ni IP)
            const lista = FE.firmantesDe({ ...d, firmantes: { ...(d.firmantes || {}), [String(numFirmante)]: entrada } })
                .filter((f) => f.firmado)
                .map((f) => ({ n: f.n, nombre: FE.enmascararNombre(f.nombre), dni: FE.enmascararDni(f.dni) }));
            const verData = {
                auditId: docId,
                nombreArchivo: d.nombreArchivo || '',
                empresaNombre: d.empresaNombre || '',
                firmantes: lista,
                cantidadFirmantes: total,
                hashOriginal: d.hashOriginal || null,
                fechaFirma: firebase.firestore.FieldValue.serverTimestamp(),
                estado: 'Firmado'
            };
            if (!('nombreArchivo' in d)) delete verData.nombreArchivo;
            if (!('hashOriginal' in d)) delete verData.hashOriginal;
            t.set(verRef, verData);
        }
        t.update(ref, upd);
        codigoFinal = codigo;
    });

    return { codigo: codigoFinal, completo, firmados, total };
}

btnSubmit.addEventListener('click', async () => {
    const datos = validar();
    if (!datos) return;

    btnSubmit.disabled = true;
    btnClear.disabled = true;
    btnSubmit.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Enviando firma...';
    signaturePad.off();

    try {
        const entrada = {
            nombre: datos.nombre,
            dni: datos.dni,
            firmaBase64: firmaPngReducida(),
            hashVerificado: hashVisto || null,
            conformidad: true,
            evidencia: await armarEvidencia()
        };

        let resultado;
        try {
            resultado = await guardarFirma(entrada, true);
        } catch (error) {
            // Si las reglas nuevas todavía no están publicadas, la verificación pública falla:
            // reintentamos guardando la firma sin el registro público.
            if (FE.esPermiso(error)) {
                console.warn('Reintento sin registro de verificación:', error);
                resultado = await guardarFirma(entrada, false);
            } else {
                throw error;
            }
        }

        if (resultado.completo) {
            mostrarFinal('¡Documento firmado!', 'Muchas gracias. Ya podés cerrar esta ventana.', resultado.codigo);
        } else {
            mostrarFinal('¡Tu firma quedó registrada!', `Firmaron ${resultado.firmados} de ${resultado.total}. Cuando firmen todos, el documento queda completo.`);
        }
    } catch (error) {
        console.error('Error al guardar la firma:', error);
        const msg = String(error && error.message);
        if (msg.includes('YA_FIRMADO')) {
            mostrarFinal('Este documento ya fue firmado', 'No es necesario volver a firmarlo.');
            return;
        }
        if (msg.includes('YA_FIRMASTE')) {
            mostrarFinal('Ya registraste tu firma', 'No hace falta firmar de nuevo.');
            return;
        }
        FE.toast('No se pudo enviar la firma. Revisá tu conexión e intentá de nuevo.', 'error', 5000);
        btnSubmit.disabled = false;
        btnClear.disabled = false;
        btnSubmit.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Firmar y enviar';
        signaturePad.on();
    }
});

iniciar();
