// FirmaExpress Pro - verificación pública (verificar.html?c=CODIGO)
const firebaseConfig = {
    apiKey: "AIzaSyBwwELPPJ4klVTcqTcZzAPfUR-q5A4_ZDk",
    authDomain: "firmaexpress-pro.firebaseapp.com",
    projectId: "firmaexpress-pro",
    storageBucket: "firmaexpress-pro.firebasestorage.app",
    messagingSenderId: "101193300557",
    appId: "1:101193300557:web:e8d8dab3d86b6cf2caba04"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

const $ = (id) => document.getElementById(id);
const esc = FE.escapeHtml;
let registro = null;

function fila(etiqueta, valorHtml) {
    return `<div><dt>${esc(etiqueta)}</dt><dd>${valorHtml}</dd></div>`;
}

function mostrarEstado(ok, titulo) {
    const box = $('estadoBox');
    box.className = 'verif-estado ' + (ok ? 'ok' : 'mal');
    box.innerHTML = `<i class="fa-solid ${ok ? 'fa-circle-check' : 'fa-circle-xmark'}"></i><span>${esc(titulo)}</span>`;
    $('resultado').hidden = false;
}

async function verificar(codigoCrudo) {
    const codigo = FE.normalizarCodigo(codigoCrudo);
    $('inputCodigo').value = codigo;
    $('seccionHash').hidden = true;
    $('resultadoHash').hidden = true;
    registro = null;

    if (codigo.length !== 8) {
        mostrarEstado(false, 'El código tiene 8 letras y números. Revisalo e intentá de nuevo.');
        $('datos').innerHTML = '';
        return;
    }

    const btn = $('btnVerificar');
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Buscando...';
    try {
        const snap = await db.collection('verificaciones').doc(codigo).get();
        if (!snap.exists) {
            mostrarEstado(false, 'No encontramos un documento con ese código.');
            $('datos').innerHTML = fila('Qué hacer', 'Revisá que el código esté bien escrito. Si coincide con el del PDF y no aparece, el documento no fue firmado con FirmaExpress Pro o fue alterado.');
            return;
        }
        registro = snap.data();
        const firmantes = Array.isArray(registro.firmantes) ? registro.firmantes : [];
        const listaFirmantes = firmantes.length
            ? firmantes.map((f) => `${esc(f.nombre || 'Firmante')}${f.dni ? ` <span class="codigo-chico">DNI ${esc(f.dni)}</span>` : ''}`).join('<br>')
            : 'Sin datos';

        mostrarEstado(registro.estado === 'Firmado', registro.estado === 'Firmado'
            ? 'Documento firmado electrónicamente y registrado en FirmaExpress Pro'
            : `Estado: ${registro.estado || 'desconocido'}`);
        $('datos').innerHTML = [
            fila('Código', `<span class="hash">${esc(codigo)}</span>`),
            fila('Documento', esc(registro.nombreArchivo || 'Documento')),
            registro.empresaNombre ? fila('Enviado por', esc(registro.empresaNombre)) : '',
            fila(firmantes.length > 1 ? 'Firmantes' : 'Firmante', listaFirmantes),
            fila('Fecha y hora de firma', esc(FE.fechaHoraAR(registro.fechaFirma))),
            fila('Huella del PDF original (SHA-256)', registro.hashOriginal
                ? `<span class="hash">${esc(registro.hashOriginal)}</span>`
                : 'No registrada (documento anterior a la huella digital)')
        ].join('');

        if (registro.hashOriginal) $('seccionHash').hidden = false;
        if (history.replaceState) history.replaceState(null, '', `?c=${codigo}`);
    } catch (error) {
        console.warn(error);
        mostrarEstado(false, FE.esPermiso(error)
            ? 'La verificación pública todavía no está habilitada. Probá más tarde.'
            : 'No pudimos consultar ahora. Revisá tu conexión e intentá de nuevo.');
        $('datos').innerHTML = '';
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-shield-halved"></i> Verificar';
    }
}

async function comprobarArchivo(file) {
    const out = $('resultadoHash');
    if (!file || !registro || !registro.hashOriginal) return;
    if (file.size > 30 * 1024 * 1024) {
        FE.toast('El archivo es demasiado grande.', 'error');
        return;
    }
    $('zonaTexto').textContent = `Calculando la huella de ${file.name}...`;
    try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const hash = await FE.sha256Hex(bytes);
        if (!hash) {
            FE.toast('Tu navegador no permite calcular la huella. Probá con Chrome o Safari actualizados.', 'error', 6000);
            return;
        }
        const coincide = hash === registro.hashOriginal;
        out.hidden = false;
        out.innerHTML = `
            <div class="verif-estado ${coincide ? 'ok' : 'mal'}">
                <i class="fa-solid ${coincide ? 'fa-circle-check' : 'fa-circle-xmark'}"></i>
                <span>${coincide
                    ? 'Coincide: es exactamente el mismo PDF que se firmó.'
                    : 'No coincide: este PDF no es el original que se firmó (o fue modificado).'}</span>
            </div>
            <dl class="verif-datos">${fila('Huella del archivo cargado', `<span class="hash">${esc(hash)}</span>`)}</dl>`;
    } catch (e) {
        console.error(e);
        FE.toast('No se pudo leer el archivo.', 'error');
    } finally {
        $('zonaTexto').textContent = 'Tocá para elegir otro PDF o soltalo acá';
    }
}

$('formCodigo').addEventListener('submit', (e) => {
    e.preventDefault();
    verificar($('inputCodigo').value);
});
$('inputCodigo').addEventListener('input', (e) => {
    const limpio = FE.normalizarCodigo(e.target.value);
    if (limpio !== e.target.value) e.target.value = limpio;
});
$('inputPdf').addEventListener('change', (e) => comprobarArchivo(e.target.files[0]));

const zona = $('zonaSoltar');
['dragenter', 'dragover'].forEach((ev) => zona.addEventListener(ev, (e) => {
    e.preventDefault();
    zona.classList.add('encima');
}));
['dragleave', 'drop'].forEach((ev) => zona.addEventListener(ev, (e) => {
    e.preventDefault();
    zona.classList.remove('encima');
}));
zona.addEventListener('drop', (e) => {
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) comprobarArchivo(file);
});

const inicial = new URLSearchParams(window.location.search).get('c');
if (inicial) verificar(inicial);
else $('inputCodigo').focus();
