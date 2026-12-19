/*
    FirmaExpress Pro - SaaS Logic
    Desarrollado para Matías Gómez
*/

// Configuración de Firebase
const firebaseConfig = {
    apiKey: "AIzaSyBwwELPPJ4klVTcqTcZzAPfUR-q5A4_ZDk",
    authDomain: (location.hostname === "firmaexpresspro.vercel.app" ? "firmaexpresspro.vercel.app" : "firmaexpress-pro.firebaseapp.com"),
    projectId: "firmaexpress-pro",
    storageBucket: "firmaexpress-pro.firebasestorage.app",
    messagingSenderId: "101193300557",
    appId: "1:101193300557:web:e8d8dab3d86b6cf2caba04"
};

// Iniciar Firebase
if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}

const db = firebase.firestore();
const auth = firebase.auth();
const SUPER_ADMIN_EMAILS = ["matias@firmaexpress.com", "matias.ia.contacto@gmail.com", "ftvmati@gmail.com", "ftvmati2022@gmail.com"];

let currentTenantId = null;
let isSuperAdmin = false;
let listenerEmpresas = null;
let listenerAuditorias = null;
let listenerPlantillas = null;
let ultimoPDFId = null;
let empresaActual = null;
const docsCache = {};

// Referencias a elementos del DOM
const superAdminDashboard = document.getElementById('superAdminDashboard');
const tenantDashboard = document.getElementById('tenantDashboard');
const headerTitle = document.getElementById('headerTitle');
const userEmailDisplay = document.getElementById('userEmailDisplay');
const btnLogout = document.getElementById('btnLogout');
const btnVolverAdmin = document.getElementById('btnVolverAdmin');
const btnDownloadHeader = document.getElementById('btnDownloadPDF');
const btnVaciarHistorial = document.getElementById('btnVaciarHistorial');

// ----------------------------------------------------
// 1. AUTENTICACIÓN Y FLUJO INICIAL
// ----------------------------------------------------

auth.onAuthStateChanged(async (user) => {
    if (user) {
        userEmailDisplay.textContent = user.email;
        if (SUPER_ADMIN_EMAILS.includes((user.email || "").toLowerCase())) {
            isSuperAdmin = true;
            iniciarModoSuperAdmin();
        } else {
            isSuperAdmin = false;
            currentTenantId = user.uid;
            iniciarModoCliente(user.uid);
        }
    } else {
        window.location.href = 'login.html';
    }
});

if (btnLogout) {
    btnLogout.addEventListener('click', () => {
        auth.signOut();
    });
}

function iniciarModoSuperAdmin() {
    detenerListenersCliente();
    if (superAdminDashboard) superAdminDashboard.style.display = 'flex';
    if (tenantDashboard) tenantDashboard.style.display = 'none';
    if (btnVolverAdmin) btnVolverAdmin.style.display = 'none';
    if (btnDownloadHeader) btnDownloadHeader.style.display = 'none';
    if (btnVaciarHistorial) btnVaciarHistorial.style.display = 'none';
    if (headerTitle) headerTitle.textContent = "Admin - FirmaExpress Pro";
    currentTenantId = null;
    empresaActual = null;
    restaurarBranding();
    cargarEmpresas();
}

async function iniciarModoCliente(tenantUid) {
    if (superAdminDashboard) superAdminDashboard.style.display = 'none';
    if (tenantDashboard) tenantDashboard.style.display = 'flex';

    if (isSuperAdmin && btnVolverAdmin) {
        btnVolverAdmin.style.display = 'inline-flex';
    }

    currentTenantId = tenantUid;

    try {
        const doc = await db.collection('empresas').doc(tenantUid).get();
        if (doc.exists) {
            const data = doc.data();
            empresaActual = data;
            headerTitle.textContent = `Gestionando: ${data.nombre || 'Empresa'}`;
            aplicarBranding(data);
        } else {
            empresaActual = null;
            headerTitle.textContent = 'Gestionando: Empresa';
            restaurarBranding();
        }
    } catch (error) {
        console.error(error);
        headerTitle.textContent = 'Gestionando: Empresa';
    }

    cargarDocumentosDeEmpresa();
    cargarPlantillas();
}

function detenerListenersCliente() {
    if (listenerAuditorias) {
        listenerAuditorias();
        listenerAuditorias = null;
    }
    if (listenerPlantillas) {
        listenerPlantillas();
        listenerPlantillas = null;
    }
}

function aplicarBranding(data) {
    const root = document.documentElement;
    if (data.color) {
        root.style.setProperty('--primary-color', data.color);
        root.style.setProperty('--primary-hover', data.color);
    }

    const logoImg = document.getElementById('customLogo');
    const defaultIcon = document.getElementById('defaultLogoIcon');
    if (!logoImg || !defaultIcon) return;

    if (data.logoUrl) {
        logoImg.src = data.logoUrl;
        logoImg.style.display = 'block';
        defaultIcon.style.display = 'none';
    } else {
        logoImg.style.display = 'none';
        defaultIcon.style.display = 'block';
    }
}

function restaurarBranding() {
    const root = document.documentElement;
    root.style.removeProperty('--primary-color');
    root.style.removeProperty('--primary-hover');

    const logoImg = document.getElementById('customLogo');
    const defaultIcon = document.getElementById('defaultLogoIcon');
    if (logoImg) logoImg.style.display = 'none';
    if (defaultIcon) defaultIcon.style.display = 'block';
}

window.volverAlAdmin = function() {
    iniciarModoSuperAdmin();
};

window.abrirModalPerfil = function() {
    if (currentTenantId && isSuperAdmin) {
        abrirModalEmpresa(currentTenantId);
    }
};

// ----------------------------------------------------
// 2. GESTIÓN DE EMPRESAS (Solo Admin)
// ----------------------------------------------------

async function cargarEmpresas() {
    const list = document.getElementById('empresasList');
    if (!list) return;

    if (listenerEmpresas) listenerEmpresas();

    listenerEmpresas = db.collection('empresas').onSnapshot((snapshot) => {
        list.innerHTML = '';

        if (snapshot.empty) {
            list.innerHTML = `<tr><td colspan="3">No hay empresas registradas.</td></tr>`;
            return;
        }

        snapshot.forEach((doc) => {
            const data = doc.data();
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>
                    <div style="display:flex; align-items:center; gap:10px;">
                        <img src="${escapeHtml(data.logoUrl || '')}" style="width:30px; height:30px; border-radius:4px; object-fit:contain; background:#f0f0f0;" onerror="this.style.display='none'">
                        <div>
                            <strong>${escapeHtml(data.nombre || 'Sin nombre')}</strong><br>
                            <small style="color:var(--text-secondary)">${escapeHtml(data.whatsapp || 'Sin WhatsApp')}</small>
                        </div>
                    </div>
                </td>
                <td>${escapeHtml(data.email || 'Sin email')}</td>
                <td class="td-actions">
                    <button class="icon-btn" title="Gestionar Documentos" onclick="entrarComoEmpresa('${doc.id}')" style="color: var(--primary-color);">
                        <i class="fa-solid fa-right-to-bracket"></i>
                    </button>
                    <button class="icon-btn" title="Editar" onclick="abrirModalEmpresa('${doc.id}')" style="color: var(--text-secondary);">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                    <button class="icon-btn" title="Eliminar" onclick="eliminarEmpresa('${doc.id}')" style="color: var(--danger-color);">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </td>
            `;
            list.appendChild(tr);
        });
    }, (error) => {
        console.error(error);
        list.innerHTML = `<tr><td colspan="3">Error al cargar empresas.</td></tr>`;
    });
}

window.entrarComoEmpresa = (id) => {
    currentTenantId = id;
    iniciarModoCliente(id);
};

window.eliminarEmpresa = async (id) => {
    const seguro = await FE.confirmar({ titulo: '¿Eliminar empresa?', texto: 'Se quita la empresa del panel. El usuario de acceso en Firebase Auth no se borra.', si: 'Eliminar', peligro: true });
    if (!seguro) return;

    try {
        await db.collection('empresas').doc(id).delete();
    } catch (error) {
        console.error(error);
        FE.toast('No se pudo eliminar la empresa.', 'error');
    }
};

window.abrirModalEmpresa = async (id = null) => {
    const modal = document.getElementById('modalEmpresa');
    const form = document.getElementById('formNuevaEmpresa');
    const passwordInput = document.getElementById('empPassword');
    if (!modal || !form) return;

    form.reset();
    document.getElementById('editEmpresaId').value = id || '';
    document.getElementById('modalEmpresaTitle').innerHTML = id ? '<i class="fa-solid fa-pen"></i> Editar Empresa' : '<i class="fa-solid fa-plus"></i> Nueva Empresa';

    if (id) {
        try {
            const doc = await db.collection('empresas').doc(id).get();
            if (!doc.exists) {
                FE.toast('La empresa no existe.', 'error');
                return;
            }
            const data = doc.data();
            document.getElementById('empNombre').value = data.nombre || '';
            document.getElementById('empWhatsapp').value = data.whatsapp || '';
            document.getElementById('empEmail').value = data.email || '';
            document.getElementById('empLogoUrl').value = data.logoUrl || '';
            document.getElementById('empColor').value = data.color || '#2563eb';
            document.getElementById('passGroup').style.display = 'none';
            document.getElementById('editActions').style.display = 'block';
            if (passwordInput) passwordInput.required = false;
        } catch (error) {
            console.error(error);
            FE.toast('No se pudo abrir la empresa.', 'error');
            return;
        }
    } else {
        document.getElementById('passGroup').style.display = 'block';
        document.getElementById('editActions').style.display = 'none';
        if (passwordInput) passwordInput.required = true;
    }

    modal.style.display = 'flex';
};

window.cerrarModalEmpresa = () => {
    const modal = document.getElementById('modalEmpresa');
    if (modal) modal.style.display = 'none';
};

const formNuevaEmpresa = document.getElementById('formNuevaEmpresa');
if (formNuevaEmpresa) {
    formNuevaEmpresa.addEventListener('submit', async (e) => {
        e.preventDefault();

        const id = document.getElementById('editEmpresaId').value;
        const submitButton = formNuevaEmpresa.querySelector('button[type="submit"]');
        const data = {
            nombre: document.getElementById('empNombre').value.trim(),
            whatsapp: document.getElementById('empWhatsapp').value.trim(),
            email: document.getElementById('empEmail').value.trim(),
            logoUrl: document.getElementById('empLogoUrl').value.trim(),
            color: document.getElementById('empColor').value || '#2563eb',
            activa: true
        };

        if (!data.nombre || !data.email) {
            FE.toast('Completá el nombre y el email de la empresa.', 'error');
            return;
        }

        try {
            if (submitButton) {
                submitButton.disabled = true;
                submitButton.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
            }

            if (id) {
                data.actualizadoEn = firebase.firestore.FieldValue.serverTimestamp();
                await db.collection('empresas').doc(id).update(data);
            } else {
                const pass = document.getElementById('empPassword').value;
                if (!pass || pass.length < 6) {
                    FE.toast('La clave debe tener al menos 6 caracteres.', 'error');
                    return;
                }

                const userCredential = await crearUsuarioEmpresa(data.email, pass);
                await db.collection('empresas').doc(userCredential.user.uid).set({
                    ...data,
                    uid: userCredential.user.uid,
                    creadoEn: firebase.firestore.FieldValue.serverTimestamp()
                });
            }

            cerrarModalEmpresa();
            FE.toast(id ? 'Empresa actualizada.' : 'Empresa registrada.', 'ok');
        } catch (error) {
            console.error(error);
            FE.toast('Error al guardar la empresa: ' + friendlyFirebaseError(error), 'error', 6000);
        } finally {
            if (submitButton) {
                submitButton.disabled = false;
                submitButton.innerHTML = 'Guardar';
            }
        }
    });
}

async function crearUsuarioEmpresa(email, password) {
    const secondaryName = `empresa-create-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const secondaryApp = firebase.initializeApp(firebaseConfig, secondaryName);
    const secondaryAuth = firebase.auth(secondaryApp);

    try {
        const credential = await secondaryAuth.createUserWithEmailAndPassword(email, password);
        const user = {
            uid: credential.user.uid,
            email: credential.user.email
        };
        await secondaryAuth.signOut();
        return { user };
    } finally {
        await secondaryApp.delete();
    }
}

window.enviarResetClave = async () => {
    const email = document.getElementById('empEmail')?.value.trim();
    if (!email) {
        FE.toast('Primero cargá el email de la empresa.', 'error');
        return;
    }

    try {
        await auth.sendPasswordResetEmail(email);
        FE.toast('Se envió el email para restablecer la clave.', 'ok');
    } catch (error) {
        console.error(error);
        FE.toast('No se pudo enviar el email de recuperación: ' + friendlyFirebaseError(error), 'error', 6000);
    }
};

// ----------------------------------------------------
// 3. GESTIÓN DE DOCUMENTOS
// ----------------------------------------------------

const $id = (id) => document.getElementById(id);
const uploadForm = $id('uploadForm');
const pdfInput = $id('pdfFile');
const fileNameDisplay = $id('fileNameDisplay');
const btnUpload = $id('btnUpload');
const btnSoloPlantilla = $id('btnSoloPlantilla');
const chkPlantilla = $id('chkPlantilla');
const progresoSubida = $id('progresoSubida');
const progresoRelleno = $id('progresoRelleno');
const progresoTexto = $id('progresoTexto');
const TEXTO_ELEGIR_PDF = 'Tocá para elegir el PDF';

// Con las reglas viejas de Firestore no existen las "partes": un PDF chico se guarda entero en el documento.
const LIMITE_INLINE_BASE64 = 950000;

const MODOS_FIRMA = {
    misma_hoja: 'firma en la última hoja',
    todas_las_hojas: 'firma en todas las hojas',
    hoja_nueva: 'firma en hoja anexa'
};

function baseUrl() {
    const sinQuery = window.location.href.split(/[?#]/)[0];
    return sinQuery.substring(0, sinQuery.lastIndexOf('/') + 1);
}

function totalFirmantes(data) {
    return Math.min(FE.MAX_FIRMANTES, Math.max(1, Number(data && data.firmantesTotal) || 1));
}

function linkFirmante(id, data, n) {
    return FE.linkFirma(baseUrl(), id, n || 1, totalFirmantes(data));
}

function linkDeFirma(id, data) {
    return linkFirmante(id, data, 1);
}

function formatoMB(bytes) {
    return (bytes / (1024 * 1024)).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' MB';
}

function nombreEmpresa() {
    return (empresaActual && empresaActual.nombre) ? String(empresaActual.nombre).slice(0, 200) : '';
}

// ---------- Selector de firmantes (1 a 5, nombre opcional) ----------
function crearSelectorFirmantes(contenedor, inicial) {
    const prefijo = contenedor.id;
    const nombres = Array.isArray(inicial && inicial.nombres) ? inicial.nombres.slice() : [];
    let total = Math.min(FE.MAX_FIRMANTES, Math.max(1, Number(inicial && inicial.total) || 1));

    let opciones = '';
    for (let n = 1; n <= FE.MAX_FIRMANTES; n++) {
        opciones += `<label><input type="radio" name="${prefijo}-cant" value="${n}"${n === total ? ' checked' : ''} aria-label="${n} firmante${n > 1 ? 's' : ''}"><span>${n}</span></label>`;
    }
    contenedor.innerHTML = `<div class="cantidad-firmantes" role="radiogroup">${opciones}</div><div class="nombres-firmantes"></div>`;
    const cajaNombres = contenedor.querySelector('.nombres-firmantes');

    const guardarEscritos = () => {
        cajaNombres.querySelectorAll('input').forEach((inp, i) => { nombres[i] = inp.value; });
    };
    const pintarNombres = () => {
        cajaNombres.innerHTML = '';
        for (let n = 1; n <= total; n++) {
            const inp = document.createElement('input');
            inp.type = 'text';
            inp.className = 'input-panel';
            inp.maxLength = 80;
            inp.autocomplete = 'off';
            inp.dataset.firmante = String(n);
            inp.placeholder = total === 1 ? 'Nombre del cliente (opcional)' : `Firmante ${n}: nombre (opcional)`;
            inp.setAttribute('aria-label', inp.placeholder);
            inp.value = nombres[n - 1] || '';
            cajaNombres.appendChild(inp);
        }
    };
    contenedor.querySelectorAll('input[type="radio"]').forEach((r) => {
        r.addEventListener('change', () => {
            guardarEscritos();
            total = Number(r.value);
            pintarNombres();
        });
    });
    pintarNombres();

    return {
        total: () => total,
        nombres: () => {
            guardarEscritos();
            const lista = [];
            for (let i = 0; i < total; i++) lista.push(String(nombres[i] || '').trim().replace(/\s+/g, ' ').slice(0, 80));
            return lista.some(Boolean) ? lista : [];
        }
    };
}

let selectorFirmantes = null;
function reiniciarSelectorFirmantes() {
    const cont = $id('selectorFirmantes');
    if (cont) selectorFirmantes = crearSelectorFirmantes(cont, { total: 1 });
}
reiniciarSelectorFirmantes();

// ---------- Progreso ----------
function resetearFormularioSubida() {
    if (uploadForm) uploadForm.reset();
    if (fileNameDisplay) {
        fileNameDisplay.textContent = TEXTO_ELEGIR_PDF;
        fileNameDisplay.style.color = '';
        fileNameDisplay.style.fontWeight = '';
    }
    if (btnUpload) btnUpload.disabled = true;
    if (btnSoloPlantilla) btnSoloPlantilla.disabled = true;
    reiniciarSelectorFirmantes();
}

function pintarProgreso(caja, relleno, textoEl, fraccion, texto) {
    if (!caja) return;
    caja.hidden = false;
    const f = Math.max(0, Math.min(1, fraccion));
    if (relleno) relleno.style.transform = `scaleX(${f})`;
    if (textoEl) textoEl.textContent = `${texto} (${Math.round(f * 100)}%)`;
    caja.setAttribute('aria-valuenow', String(Math.round(f * 100)));
}

function mostrarProgreso(fraccion, texto) {
    pintarProgreso(progresoSubida, progresoRelleno, progresoTexto, fraccion, texto);
}

function ocultarProgreso() {
    if (!progresoSubida) return;
    progresoSubida.hidden = true;
    if (progresoRelleno) progresoRelleno.style.transform = 'scaleX(0)';
}

function esPdf(bytes) {
    // "%PDF" en los primeros 1024 bytes
    const max = Math.min(bytes.length - 4, 1024);
    for (let i = 0; i <= max; i++) {
        if (bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 && bytes[i + 3] === 0x46) return true;
    }
    return false;
}

if (pdfInput) {
    pdfInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) {
            if (fileNameDisplay) fileNameDisplay.textContent = TEXTO_ELEGIR_PDF;
            btnUpload.disabled = true;
            if (btnSoloPlantilla) btnSoloPlantilla.disabled = true;
            return;
        }
        if (file.size > FE.MAX_PDF_BYTES) {
            FE.toast(`El PDF pesa ${formatoMB(file.size)}. El máximo es 10 MB.`, 'error', 5000);
            pdfInput.value = '';
            fileNameDisplay.textContent = TEXTO_ELEGIR_PDF;
            btnUpload.disabled = true;
            if (btnSoloPlantilla) btnSoloPlantilla.disabled = true;
            return;
        }
        fileNameDisplay.textContent = `${file.name} · ${formatoMB(file.size)}`;
        fileNameDisplay.style.color = 'var(--primary-color)';
        fileNameDisplay.style.fontWeight = 'bold';
        btnUpload.disabled = false;
        if (btnSoloPlantilla) btnSoloPlantilla.disabled = false;
    });
}

// ---------- Subida (envíos y plantillas comparten las "partes") ----------
async function prepararPdf(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!esPdf(bytes)) throw new Error('NO_PDF');
    mostrarProgreso(0.02, 'Calculando la huella digital (hash)');
    const hashOriginal = await FE.sha256Hex(bytes);
    if (!hashOriginal) throw new Error('SIN_CRYPTO');
    return { base64: FE.bytesABase64(bytes), hashOriginal, tamanoBytes: file.size, nombreArchivo: String(file.name || 'documento.pdf').slice(0, 300) };
}

async function asegurarEmpresa() {
    if (!empresaActual && currentTenantId) {
        try {
            const snapEmpresa = await db.collection('empresas').doc(currentTenantId).get();
            if (snapEmpresa.exists) empresaActual = snapEmpresa.data();
        } catch (e) { /* sigue sin nombre de empresa */ }
    }
}

async function borrarConPartes(ref, cantidad) {
    try {
        const b = db.batch();
        for (let n = 0; n < cantidad; n++) b.delete(ref.collection('partes').doc(String(n)));
        b.delete(ref);
        await b.commit();
    } catch (e) {
        console.warn('No se pudo limpiar la subida incompleta', e);
    }
}

// Alta + primera parte en un batch (si falla no queda nada a medias); el resto, de a una para mostrar avance.
async function subirConPartes(ref, data, partes, avance, etiqueta) {
    avance(0.05, `${etiqueta}: parte 1 de ${partes.length}`);
    const lote = db.batch();
    lote.set(ref, data);
    lote.set(ref.collection('partes').doc('0'), { n: 0, data: partes[0] });
    await lote.commit();
    for (let n = 1; n < partes.length; n++) {
        avance(0.05 + 0.95 * (n / partes.length), `${etiqueta}: parte ${n + 1} de ${partes.length}`);
        try {
            await ref.collection('partes').doc(String(n)).set({ n, data: partes[n] });
        } catch (error) {
            await borrarConPartes(ref, n);
            throw error;
        }
    }
    avance(1, 'Listo');
}

async function crearEnvio(o, avance) {
    await asegurarEmpresa();
    const partes = FE.partir(o.base64);
    const ref = db.collection('auditorias').doc();
    const total = Math.min(FE.MAX_FIRMANTES, Math.max(1, Number(o.firmantesTotal) || 1));
    const base = {
        tenantId: currentTenantId,
        empresaNombre: nombreEmpresa(),
        modoFirma: o.modoFirma || 'misma_hoja',
        posicionFirma: o.posicionFirma || 'abajo_derecha',
        nombreArchivo: o.nombreArchivo,
        tamanoBytes: o.tamanoBytes,
        hashOriginal: o.hashOriginal,
        estado: 'Pendiente',
        firmantesTotal: total,
        firmadosCount: 0,
        firmantes: {},
        fechaCreacion: firebase.firestore.FieldValue.serverTimestamp()
    };
    if (Array.isArray(o.firmantesNombres) && o.firmantesNombres.length) base.firmantesNombres = o.firmantesNombres.slice(0, total);
    if (o.plantillaId) base.plantillaId = o.plantillaId;

    try {
        await subirConPartes(ref, { ...base, partesTotal: partes.length }, partes, avance, 'Subiendo');
    } catch (error) {
        if (!FE.esPermiso(error)) throw error;
        // Reglas viejas publicadas: guardamos el PDF entero en el documento si entra.
        if (o.base64.length > LIMITE_INLINE_BASE64) throw new Error('REGLAS_VIEJAS_GRANDE');
        avance(0.5, 'Guardando documento');
        await ref.set({ ...base, partesTotal: 0, pdfBase64: 'data:application/pdf;base64,' + o.base64 });
        avance(1, 'Listo');
        return { id: ref.id, data: base };
    }
    return { id: ref.id, data: { ...base, partesTotal: partes.length } };
}

async function guardarPlantilla(o, avance) {
    const partes = FE.partir(o.base64);
    const ref = db.collection('plantillas').doc();
    const nombre = String(o.nombreArchivo || 'Plantilla').replace(/\.pdf$/i, '').trim().slice(0, 300) || 'Plantilla';
    const data = {
        tenantId: currentTenantId,
        nombre,
        nombreArchivo: o.nombreArchivo,
        tamanoBytes: o.tamanoBytes,
        hashOriginal: o.hashOriginal,
        partesTotal: partes.length,
        modoFirma: o.modoFirma || 'misma_hoja',
        posicionFirma: o.posicionFirma || 'abajo_derecha',
        firmantesTotal: Math.min(FE.MAX_FIRMANTES, Math.max(1, Number(o.firmantesTotal) || 1)),
        firmantesNombres: Array.isArray(o.firmantesNombres) ? o.firmantesNombres : [],
        usos: 0,
        fechaCreacion: firebase.firestore.FieldValue.serverTimestamp()
    };
    await subirConPartes(ref, data, partes, avance, 'Guardando plantilla');
    return { id: ref.id, data };
}

function configFormulario() {
    return {
        modoFirma: document.querySelector('input[name="modoFirma"]:checked')?.value || 'misma_hoja',
        posicionFirma: $id('posicionFirma')?.value || 'abajo_derecha',
        firmantesTotal: selectorFirmantes ? selectorFirmantes.total() : 1,
        firmantesNombres: selectorFirmantes ? selectorFirmantes.nombres() : []
    };
}

function mensajeErrorSubida(error) {
    const msg = String(error && error.message);
    if (msg === 'NO_PDF') return 'El archivo no parece ser un PDF válido.';
    if (msg === 'SIN_CRYPTO') return 'Tu navegador no permite calcular el hash. Usá Chrome, Edge o Safari actualizados.';
    if (msg === 'REGLAS_VIEJAS_GRANDE') return 'Por ahora solo se pueden subir PDFs de hasta ~700 KB. Falta publicar las reglas nuevas de Firebase.';
    if (msg === 'PLANTILLA_ALTERADA') return 'La plantilla no coincide con su huella original. Borrala y volvé a guardarla.';
    return 'No se pudo guardar: ' + friendlyFirebaseError(error);
}

function validarArchivoElegido() {
    const file = pdfInput && pdfInput.files[0];
    if (!currentTenantId) {
        FE.toast('No se detectó la empresa. Volvé a iniciar sesión.', 'error');
        return null;
    }
    if (!file) {
        FE.toast('Elegí un PDF.', 'error');
        return null;
    }
    if (file.size > FE.MAX_PDF_BYTES) {
        FE.toast('El PDF supera los 10 MB.', 'error');
        return null;
    }
    return file;
}

function bloquearSubida(bloquear) {
    btnUpload.disabled = bloquear || !pdfInput.files[0];
    if (btnSoloPlantilla) btnSoloPlantilla.disabled = bloquear || !pdfInput.files[0];
    pdfInput.disabled = bloquear;
}

// Después de crear un envío: copia el link y, si es de un solo firmante, abre "Enviar por WhatsApp".
async function despuesDeCrearEnvio(resultado) {
    const total = totalFirmantes(resultado.data);
    if (total === 1) {
        await copiarAlPortapapeles(linkDeFirma(resultado.id, resultado.data));
        FE.toast('Documento listo. Copiamos el link; también podés mandarlo por WhatsApp o mostrar el QR.', 'ok', 6000);
        abrirCompartir(resultado.id, 1, 'envio', resultado.data);
    } else {
        FE.toast(`Documento listo para ${total} firmantes. Cada uno tiene su link, WhatsApp y QR en Pendientes.`, 'ok', 6500);
        const lista = $id('auditsList');
        if (lista) lista.scrollIntoView({ behavior: reducirMovimiento() ? 'auto' : 'smooth', block: 'start' });
    }
}

if (uploadForm) {
    uploadForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const file = validarArchivoElegido();
        if (!file) return;
        const conf = configFormulario();
        const tambienPlantilla = !!(chkPlantilla && chkPlantilla.checked);
        const textoBoton = btnUpload.innerHTML;
        let resultado = null;

        try {
            bloquearSubida(true);
            btnUpload.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Subiendo...';
            const pdf = await prepararPdf(file);
            const tramo = tambienPlantilla ? 0.6 : 1;
            resultado = await crearEnvio({ ...pdf, ...conf }, (f, t) => mostrarProgreso(f * tramo, t));
            if (tambienPlantilla) {
                try {
                    await guardarPlantilla({ ...pdf, ...conf }, (f, t) => mostrarProgreso(0.6 + f * 0.4, t));
                } catch (error) {
                    console.warn('No se pudo guardar la plantilla', error);
                    FE.toast('El documento se envió, pero no se pudo guardar la plantilla: ' + friendlyFirebaseError(error), 'error', 6000);
                }
            }
            resetearFormularioSubida();
        } catch (error) {
            console.warn('Error al subir', error);
            FE.toast(mensajeErrorSubida(error), 'error', 6500);
        } finally {
            btnUpload.innerHTML = textoBoton;
            bloquearSubida(false);
            setTimeout(ocultarProgreso, 900);
        }
        if (resultado) await despuesDeCrearEnvio(resultado);
    });
}

if (btnSoloPlantilla) {
    btnSoloPlantilla.addEventListener('click', async () => {
        const file = validarArchivoElegido();
        if (!file) return;
        const conf = configFormulario();
        const textoBoton = btnSoloPlantilla.innerHTML;
        try {
            bloquearSubida(true);
            btnSoloPlantilla.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
            const pdf = await prepararPdf(file);
            await guardarPlantilla({ ...pdf, ...conf }, mostrarProgreso);
            FE.toast('Plantilla guardada. La encontrás abajo, en Plantillas.', 'ok', 5000);
            resetearFormularioSubida();
        } catch (error) {
            console.warn('Error al guardar plantilla', error);
            FE.toast(mensajeErrorSubida(error), 'error', 6500);
        } finally {
            btnSoloPlantilla.innerHTML = textoBoton;
            bloquearSubida(false);
            setTimeout(ocultarProgreso, 900);
        }
    });
}

// ---------- Lista de documentos (un solo listener para pendientes, firmados, números y avisos) ----------
let docsActuales = [];
let conocidos = null;            // id -> { estado, firmados: [n] } para detectar firmas nuevas
let pendientesPintados = null;   // ids ya mostrados (para animar solo lo nuevo)
let firmadosPintados = null;
const recienFirmados = new Set();

function cargarDocumentosDeEmpresa() {
    const auditsList = $id('auditsList');
    if (!auditsList || !currentTenantId) return;
    if (listenerAuditorias) listenerAuditorias();
    conocidos = null;
    pendientesPintados = null;
    firmadosPintados = null;
    docsActuales = [];

    listenerAuditorias = db.collection('auditorias')
        .where('tenantId', '==', currentTenantId)
        .onSnapshot((snapshot) => {
            const docs = [];
            snapshot.forEach((doc) => {
                const data = doc.data();
                docsCache[doc.id] = data;
                docs.push({ id: doc.id, ...data });
            });
            detectarFirmas(docs);
            docsActuales = docs;
            pintarPendientes(docs);
            pintarFirmados(docs);
            pintarNumeros(docs);
        }, (error) => {
            console.warn(error);
            auditsList.innerHTML = '<p class="lista-vacia">No se pudieron cargar los documentos. Revisá tu conexión.</p>';
        });
}

// Refresca los "hace X" sin esperar cambios
setInterval(() => {
    if (docsActuales.length && !document.hidden) pintarPendientes(docsActuales);
}, 60000);

function firmadosDe(d) {
    return FE.firmantesDe(d).filter((f) => f.firmado);
}

function detectarFirmas(docs) {
    const nuevo = new Map();
    docs.forEach((d) => {
        const firmados = firmadosDe(d).map((f) => String(f.n));
        nuevo.set(d.id, { estado: d.estado, firmados });
        if (!conocidos) return; // primera carga: no avisar lo que ya estaba
        const previo = conocidos.get(d.id);
        if (!previo || previo.estado !== 'Pendiente') return;
        const recien = firmados.filter((n) => !previo.firmados.includes(n));
        if (d.estado === 'Firmado') {
            recienFirmados.add(d.id);
            avisarFirma(d, 'completo', recien);
        } else if (recien.length) {
            avisarFirma(d, 'parcial', recien);
        }
    });
    conocidos = nuevo;
}

// ---------- Avisos: toast + sonido + notificación del navegador ----------
const btnAvisos = $id('btnAvisos');

function estadoNotificaciones() {
    return ('Notification' in window) ? Notification.permission : 'sin-soporte';
}

function pintarBotonAvisos() {
    if (!btnAvisos) return;
    const st = estadoNotificaciones();
    const span = btnAvisos.querySelector('span');
    const icono = btnAvisos.querySelector('i');
    let texto = 'Activar avisos';
    let activo = false;
    if (st === 'granted') { texto = 'Avisos activados'; activo = true; }
    else if (st === 'denied') texto = 'Avisos bloqueados';
    else if (st === 'sin-soporte' && localStorage.getItem('fe-avisos') === '1') { texto = 'Avisos en pantalla'; activo = true; }
    span.textContent = texto;
    icono.className = activo ? 'fa-solid fa-bell' : 'fa-regular fa-bell';
    btnAvisos.classList.toggle('activos', activo);
}

function prepararAudio() {
    try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!FE._audio) FE._audio = new AC();
        if (FE._audio.state === 'suspended') FE._audio.resume();
    } catch (e) { /* sin sonido */ }
}
// El navegador solo deja sonar después de un toque del usuario: preparo el audio en el primero.
document.addEventListener('pointerdown', prepararAudio, { once: true, passive: true });
document.addEventListener('keydown', prepararAudio, { once: true });

function sonar() {
    if (!FE._audio) return; // nunca hubo un toque: el navegador no deja sonar
    FE.beep();
}

function notificarNavegador(titulo, cuerpo, tag) {
    if (estadoNotificaciones() !== 'granted') return;
    try {
        const n = new Notification(titulo, { body: cuerpo, icon: 'img/logo-matias-ia.png', tag: 'fe-' + tag });
        n.onclick = () => { window.focus(); n.close(); };
    } catch (e) {
        // Android Chrome no permite new Notification() sin service worker: queda el aviso en pantalla.
    }
}

function avisarFirma(d, tipo, recien) {
    const archivo = d.nombreArchivo || 'Documento';
    const total = totalFirmantes(d);
    const hechos = firmadosDe(d).length;
    const quienes = recien.map((n) => ((d.firmantes || {})[n] || {}).nombre).filter(Boolean).join(', ')
        || (tipo === 'completo' && d.afiliadoNombre) || '';
    let titulo;
    let cuerpo;
    if (tipo === 'completo') {
        titulo = 'Documento firmado';
        cuerpo = total > 1
            ? `"${archivo}" ya lo firmaron los ${total}.`
            : `${quienes || 'El cliente'} firmó "${archivo}".`;
    } else {
        titulo = `Firmó ${hechos} de ${total}`;
        cuerpo = `${quienes || 'Un firmante'} firmó "${archivo}". Falta${total - hechos > 1 ? 'n' : ''} ${total - hechos}.`;
    }
    FE.toast(`${titulo}: ${cuerpo}`, 'aviso', 8000);
    sonar();
    notificarNavegador(titulo, cuerpo, d.id);
}

if (btnAvisos) {
    pintarBotonAvisos();
    btnAvisos.addEventListener('click', async () => {
        prepararAudio();
        localStorage.setItem('fe-avisos', '1');
        const st = estadoNotificaciones();
        if (st === 'default') {
            let r = 'default';
            try { r = await Notification.requestPermission(); } catch (e) { /* navegador viejo */ }
            if (r === 'granted') {
                FE.toast('Listo: te avisamos cuando firmen, aunque estés en otra pestaña.', 'ok', 5000);
                FE.beep();
            } else {
                FE.toast('No se activaron las notificaciones del navegador. Igual vas a ver el aviso acá, con sonido.', 'info', 6000);
            }
        } else if (st === 'granted') {
            FE.beep();
            FE.toast('Los avisos ya están activos. Así suena cuando firman.', 'ok');
        } else if (st === 'denied') {
            FE.toast('El navegador bloqueó las notificaciones de este sitio. Habilitalas desde el candado de la barra de direcciones. Igual vas a ver el aviso acá, con sonido.', 'info', 8000);
        } else {
            FE.beep();
            FE.toast('Este navegador no muestra notificaciones. Mientras el panel esté abierto vas a ver el aviso acá, con sonido.', 'info', 7000);
        }
        pintarBotonAvisos();
    });
}

// ---------- Pintado de listas ----------
function haceTexto(fecha) {
    if (!fecha) return 'recién';
    const min = Math.floor((Date.now() - fecha.getTime()) / 60000);
    if (min < 1) return 'recién';
    if (min < 60) return `hace ${min} min`;
    const h = Math.floor(min / 60);
    if (h < 24) return `hace ${h} h`;
    const dias = Math.floor(h / 24);
    return dias === 1 ? 'hace 1 día' : `hace ${dias} días`;
}

function duracionTexto(ms) {
    if (!(ms >= 0)) return '-';
    const min = Math.round(ms / 60000);
    if (min < 1) return 'menos de 1 min';
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    const m = min % 60;
    if (h < 24) return m ? `${h} h ${m} min` : `${h} h`;
    const dias = Math.floor(h / 24);
    const hr = h % 24;
    return hr ? `${dias} d ${hr} h` : `${dias} ${dias === 1 ? 'día' : 'días'}`;
}

function telefonoDe(d, n) {
    const t = d && d.telefonos;
    return t && typeof t === 'object' && t[String(n)] ? String(t[String(n)]) : '';
}

// ultimoRecordatorio: { '1': Timestamp, ... }. undefined = nunca; null = recién (escritura pendiente).
function recordatorioDe(d, n) {
    const r = d && d.ultimoRecordatorio;
    if (!r) return undefined;
    if (typeof r.toDate === 'function') return toDate(r);
    if (typeof r === 'object' && String(n) in r) return toDate(r[String(n)]);
    return undefined;
}

function etiquetaFirmante(f, total) {
    if (f.firmado && f.nombre) return f.nombre;
    if (f.etiqueta) return f.etiqueta;
    return total > 1 ? `Firmante ${f.n}` : 'Cliente';
}

function botonAccion(accion, id, n, icono, texto, extra) {
    return `<button type="button" class="accion${extra ? ' ' + extra : ''}" data-accion="${accion}" data-id="${escapeHtml(id)}" data-n="${n}" aria-label="${escapeHtml(texto)}"><i class="${icono}" aria-hidden="true"></i><span>${escapeHtml(texto)}</span></button>`;
}

function tarjetaPendiente(d, nuevo) {
    const firmantes = FE.firmantesDe(d);
    const total = firmantes.length;
    const hechos = firmantes.filter((f) => f.firmado).length;
    const fecha = toDate(d.fechaCreacion);
    const faltan = firmantes.filter((f) => !f.firmado).map((f) => etiquetaFirmante(f, total));

    const avance = total > 1 ? `
        <div class="avance"><span>${hechos}/${total} firmados</span>
            <div class="avance-barra" aria-hidden="true"><div class="avance-relleno" style="transform: scaleX(${hechos / total})"></div></div>
        </div>
        <p class="falta">Falta${faltan.length > 1 ? 'n' : ''}: ${escapeHtml(faltan.join(', '))}</p>` : '';

    const filas = firmantes.map((f) => {
        const etiqueta = etiquetaFirmante(f, total);
        const nombre = total > 1 ? `${f.n}. ${etiqueta}` : etiqueta;
        if (f.firmado) {
            return `<li class="firmante firmado"><div class="firmante-fila"><span class="firmante-nombre">${escapeHtml(nombre)}</span><span class="firmante-estado">Firmó ${escapeHtml(haceTexto(toDate(f.fecha)))}</span></div></li>`;
        }
        const rec = recordatorioDe(d, f.n);
        const recTxt = rec !== undefined ? `<span class="recordado">Recordado ${escapeHtml(haceTexto(rec))}</span>` : '';
        return `<li class="firmante" data-firmante="${f.n}">
            <div class="firmante-fila"><span class="firmante-nombre">${escapeHtml(nombre)}</span><span class="firmante-estado">${recTxt || 'Falta firmar'}</span></div>
            <div class="acciones-firmante">
                ${botonAccion('whatsapp', d.id, f.n, 'fa-brands fa-whatsapp', 'WhatsApp', 'accion-wa')}
                ${botonAccion('recordar', d.id, f.n, 'fa-regular fa-bell', 'Recordar')}
                ${botonAccion('qr', d.id, f.n, 'fa-solid fa-qrcode', 'QR')}
                ${botonAccion('copiar', d.id, f.n, 'fa-regular fa-copy', 'Copiar link')}
            </div>
        </li>`;
    }).join('');

    return `<article class="doc${nuevo ? ' nuevo' : ''}" data-doc="${escapeHtml(d.id)}">
        <div class="doc-cabeza">
            <div><div class="doc-nombre">${escapeHtml(d.nombreArchivo || 'Documento')}</div>
            <p class="doc-meta">Enviado ${escapeHtml(formatDate(fecha))} · ${escapeHtml(haceTexto(fecha))}</p></div>
            <span class="badge badge-pending">Pendiente</span>
        </div>
        ${avance}
        <ul class="firmantes-lista">${filas}</ul>
        <div class="acciones-doc">${botonAccion('eliminar', d.id, 0, 'fa-solid fa-trash', 'Eliminar', 'accion-peligro')}</div>
    </article>`;
}

function pintarPendientes(docs) {
    const lista = $id('auditsList');
    if (!lista) return;
    const pend = docs.filter((d) => d.estado === 'Pendiente')
        .sort((a, b) => getTime(b.fechaCreacion) - getTime(a.fechaCreacion));
    const contador = $id('pendingCounter');
    if (contador) {
        contador.textContent = pend.length;
        contador.style.display = pend.length ? 'inline-block' : 'none';
    }
    if (!pend.length) {
        lista.innerHTML = '<p class="lista-vacia">No hay documentos pendientes. Cuando envíes uno, aparece acá.</p>';
    } else {
        const previos = pendientesPintados;
        lista.innerHTML = pend.map((d) => tarjetaPendiente(d, previos && !previos.has(d.id))).join('');
    }
    pendientesPintados = new Set(pend.map((d) => d.id));
}

function tarjetaFirmado(d, animar) {
    const firmados = firmadosDe(d);
    const nombres = firmados.map((f) => f.nombre || 'Firmante');
    const fechaFirma = toDate(d.fechaFirma);
    const demora = (d.fechaCreacion && d.fechaFirma) ? duracionTexto(getTime(d.fechaFirma) - getTime(d.fechaCreacion)) : null;
    const codigo = d.codigoVerificacion ? ` · <span class="codigo-chico">Cód. ${escapeHtml(d.codigoVerificacion)}</span>` : '';
    return `<article class="doc${animar ? ' recien-firmado' : ''}" data-doc="${escapeHtml(d.id)}">
        <div class="doc-cabeza">
            <div><div class="doc-nombre">${escapeHtml(d.nombreArchivo || 'Documento')}</div>
            <p class="doc-meta">Firmado ${escapeHtml(formatDateTime(fechaFirma))}${demora ? ' · tardó ' + escapeHtml(demora) : ''}${codigo}</p></div>
            <span class="badge badge-signed">Firmado</span>
        </div>
        <p class="falta">${nombres.length > 1 ? 'Firmantes' : 'Firmante'}: ${escapeHtml(nombres.join(', ') || 'Firmante')}</p>
        <div class="acciones-doc">
            ${botonAccion('descargar', d.id, 0, 'fa-solid fa-download', 'Descargar PDF', 'accion-principal')}
            ${botonAccion('eliminar', d.id, 0, 'fa-solid fa-trash', 'Eliminar', 'accion-peligro')}
        </div>
    </article>`;
}

function pintarFirmados(docs) {
    const lista = $id('historyList');
    if (!lista) return;
    const firm = docs.filter((d) => d.estado === 'Firmado')
        .sort((a, b) => getTime(b.fechaFirma) - getTime(a.fechaFirma));
    if (!firm.length) {
        lista.innerHTML = '<p class="lista-vacia">Todavía no hay documentos firmados.</p>';
        ultimoPDFId = null;
        if (btnDownloadHeader) btnDownloadHeader.style.display = 'none';
        if (btnVaciarHistorial) btnVaciarHistorial.style.display = 'none';
    } else {
        ultimoPDFId = firm[0].id;
        if (btnDownloadHeader) btnDownloadHeader.style.display = 'inline-flex';
        if (btnVaciarHistorial) btnVaciarHistorial.style.display = 'inline-flex';
        lista.innerHTML = firm.map((d) => tarjetaFirmado(d, recienFirmados.has(d.id))).join('');
    }
    recienFirmados.clear();
    firmadosPintados = new Set(firm.map((d) => d.id));
}

function pintarNumeros(docs) {
    const ahora = new Date();
    const firmados = docs.filter((d) => d.estado === 'Firmado');
    const delMes = firmados.filter((d) => {
        const f = toDate(d.fechaFirma);
        return f && f.getFullYear() === ahora.getFullYear() && f.getMonth() === ahora.getMonth();
    }).length;
    const tiempos = firmados
        .filter((d) => d.fechaCreacion && d.fechaFirma)
        .map((d) => getTime(d.fechaFirma) - getTime(d.fechaCreacion))
        .filter((ms) => ms >= 0);
    const promedio = tiempos.length ? tiempos.reduce((a, b) => a + b, 0) / tiempos.length : null;
    const poner = (id, v) => { const el = $id(id); if (el) el.textContent = v; };
    poner('numEnviados', docs.length);
    poner('numPendientes', docs.filter((d) => d.estado === 'Pendiente').length);
    poner('numMes', delMes);
    poner('numPromedio', promedio === null ? '-' : duracionTexto(promedio));
}

// ---------- Modales propios (sin alert) ----------
function reducirMovimiento() {
    return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

let modalAbierto = null;
let focoPrevio = null;

function abrirModal(modal) {
    if (!modal) return;
    if (modalAbierto && modalAbierto !== modal) cerrarModal(modalAbierto, true);
    focoPrevio = document.activeElement;
    modal.hidden = false;
    void modal.offsetWidth; // aplica el estado inicial antes de animar
    modal.classList.add('visible');
    modalAbierto = modal;
    const primero = modal.querySelector('input:not([type="radio"]), textarea, .btn');
    if (primero) setTimeout(() => primero.focus({ preventScroll: true }), 60);
}

function cerrarModal(modal, inmediato) {
    if (!modal || modal.hidden) return;
    modal.classList.remove('visible');
    if (modalAbierto === modal) modalAbierto = null;
    const ocultar = () => { if (!modal.classList.contains('visible')) modal.hidden = true; };
    if (inmediato || reducirMovimiento()) ocultar(); else setTimeout(ocultar, 220);
    if (focoPrevio && document.contains(focoPrevio)) focoPrevio.focus({ preventScroll: true });
}

document.querySelectorAll('.fe-modal').forEach((modal) => {
    modal.addEventListener('click', (e) => {
        if (e.target === modal || e.target.closest('[data-cerrar]')) cerrarModal(modal);
    });
});
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalAbierto) cerrarModal(modalAbierto);
});

// ---------- WhatsApp (enviar y recordar) ----------
let compartirCtx = null;

function normalizarTelefono(valor) {
    let d = String(valor || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.startsWith('00')) d = d.slice(2);
    if (d.startsWith('54')) {
        let resto = d.slice(2);
        if (resto.startsWith('9')) resto = resto.slice(1);
        if (resto.startsWith('0')) resto = resto.slice(1);
        if (resto.length === 12) resto = quitarQuince(resto);
        return resto.length === 10 ? '549' + resto : '';
    }
    if (d.startsWith('0')) d = d.slice(1);
    if (d.length === 12) d = quitarQuince(d);
    if (d.length === 10) return '549' + d;          // número argentino con característica
    if (d.length >= 11 && d.length <= 15) return d; // internacional ya completo
    return '';
}

// "261 15 555-1234" -> "2615551234" (saca el 15 después de la característica)
function quitarQuince(d) {
    for (const k of [2, 3, 4]) {
        if (d.substr(k, 2) === '15') return d.slice(0, k) + d.slice(k + 2);
    }
    return d;
}

function armarMensaje(d, id, n, modo) {
    const total = totalFirmantes(d);
    const f = FE.firmantesDe(d)[n - 1] || {};
    const empresa = nombreEmpresa() || d.empresaNombre || '';
    const archivo = d.nombreArchivo || 'el documento';
    const link = linkFirmante(id, d, n);
    const primerNombre = String(f.etiqueta || '').trim().split(/\s+/)[0];
    const saludo = primerNombre ? `¡Hola ${primerNombre}!` : '¡Hola!';
    if (modo === 'recordatorio') {
        return `${saludo} Te recordamos que tenés pendiente firmar "${archivo}"${empresa ? ` de ${empresa}` : ''}. Es rápido, desde el celular: ${link}`;
    }
    const quien = empresa ? `${empresa} te envía` : 'Te enviamos';
    const parte = total > 1 ? ` (firmante ${n} de ${total})` : '';
    return `${saludo} ${quien} "${archivo}" para firmar${parte}. Se firma desde el celular en un minuto: ${link}`;
}

function abrirCompartir(id, n, modo, dataRespaldo) {
    const d = docsCache[id] || dataRespaldo;
    if (!d) return;
    const total = totalFirmantes(d);
    const f = FE.firmantesDe(d)[n - 1] || {};
    compartirCtx = { id, n, modo, data: d };
    $id('envTitulo').textContent = modo === 'recordatorio' ? 'Recordar firma por WhatsApp' : 'Enviar por WhatsApp';
    $id('envSub').textContent = `"${d.nombreArchivo || 'Documento'}"` +
        (total > 1 ? ` · Firmante ${n} de ${total}${f.etiqueta ? ': ' + f.etiqueta : ''}` : (f.etiqueta ? ` · ${f.etiqueta}` : ''));
    $id('envTelefono').value = telefonoDe(d, n);
    $id('envMensaje').value = armarMensaje(d, id, n, modo);
    abrirModal($id('modalEnviar'));
}

const envAbrir = $id('envAbrir');
if (envAbrir) {
    envAbrir.addEventListener('click', () => {
        if (!compartirCtx) return;
        const { id, n, modo } = compartirCtx;
        const d = docsCache[id] || compartirCtx.data;
        const crudo = $id('envTelefono').value.trim();
        const tel = normalizarTelefono(crudo);
        if (crudo && !tel) {
            FE.toast('Revisá el teléfono: poné la característica y el número, ej. 261 555 1234.', 'error', 5000);
            $id('envTelefono').focus();
            return;
        }
        const mensaje = $id('envMensaje').value.trim() || armarMensaje(d, id, n, modo);
        // Se abre en el mismo toque para que el navegador no lo bloquee
        window.open(`https://wa.me/${tel}?text=${encodeURIComponent(mensaje)}`, '_blank', 'noopener');

        const cambios = {};
        if (tel && tel !== telefonoDe(d, n)) cambios[`telefonos.${n}`] = tel;
        if (modo === 'recordatorio') cambios[`ultimoRecordatorio.${n}`] = firebase.firestore.FieldValue.serverTimestamp();
        if (Object.keys(cambios).length && d.estado === 'Pendiente') {
            db.collection('auditorias').doc(id).update(cambios).catch((error) => {
                console.warn('No se guardó el teléfono/recordatorio', error);
            });
        }
        cerrarModal($id('modalEnviar'));
        FE.toast(modo === 'recordatorio' ? 'Abrimos WhatsApp con el recordatorio.' : 'Abrimos WhatsApp con el mensaje listo.', 'ok');
    });
}

const envCopiar = $id('envCopiar');
if (envCopiar) {
    envCopiar.addEventListener('click', () => {
        if (!compartirCtx) return;
        const d = docsCache[compartirCtx.id] || compartirCtx.data;
        copiarLink(linkFirmante(compartirCtx.id, d, compartirCtx.n));
    });
}

// ---------- QR para mostrador ----------
let qrActual = null;

function cortarTexto(ctx, texto, ancho) {
    let t = String(texto);
    if (ctx.measureText(t).width <= ancho) return t;
    while (t.length > 1 && ctx.measureText(t + '…').width > ancho) t = t.slice(0, -1);
    return t + '…';
}

function armarImagenQR(link, archivo, lineaFirmante, empresa) {
    const qr = FE.qrCanvas(link, 720, 4);
    if (!qr) return null;
    const W = 860;
    const pad = 56;
    const H = pad + 56 + 46 + (lineaFirmante ? 44 : 0) + 18 + qr.height + 26 + 34 + pad;
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    let y = pad + 44;
    ctx.fillStyle = '#0f172a';
    ctx.font = '800 46px Figtree, system-ui, sans-serif';
    ctx.fillText('Escaneá para firmar', W / 2, y);
    y += 46;
    ctx.fillStyle = '#334155';
    ctx.font = '500 28px Figtree, system-ui, sans-serif';
    ctx.fillText(cortarTexto(ctx, archivo, W - pad * 2), W / 2, y);
    if (lineaFirmante) {
        y += 44;
        ctx.fillStyle = '#1d4ed8';
        ctx.font = '700 30px Figtree, system-ui, sans-serif';
        ctx.fillText(cortarTexto(ctx, lineaFirmante, W - pad * 2), W / 2, y);
    }
    y += 18;
    ctx.drawImage(qr, (W - qr.width) / 2, y);
    y += qr.height + 26 + 8;
    ctx.fillStyle = '#64748b';
    ctx.font = '600 22px Figtree, system-ui, sans-serif';
    ctx.fillText(cortarTexto(ctx, empresa ? `${empresa} · FirmaExpress Pro` : 'FirmaExpress Pro', W - pad * 2), W / 2, y);
    return cv;
}

function abrirQR(id, n) {
    const d = docsCache[id];
    if (!d) return;
    const total = totalFirmantes(d);
    const f = FE.firmantesDe(d)[n - 1] || {};
    const linea = total > 1 ? `Firmante ${n} de ${total}${f.etiqueta ? ': ' + f.etiqueta : ''}` : (f.etiqueta || '');
    const cv = armarImagenQR(linkFirmante(id, d, n), d.nombreArchivo || 'Documento', linea, nombreEmpresa() || d.empresaNombre || '');
    if (!cv) {
        FE.toast('No se pudo generar el QR. Recargá la página e intentá de nuevo.', 'error');
        return;
    }
    cv.setAttribute('role', 'img');
    cv.setAttribute('aria-label', 'Código QR del link de firma');
    const lienzo = $id('qrLienzo');
    lienzo.innerHTML = '';
    lienzo.appendChild(cv);
    const base = (d.nombreArchivo || 'documento').replace(/\.pdf$/i, '').replace(/[^\w\-áéíóúñÁÉÍÓÚÑ ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'documento';
    qrActual = { canvas: cv, archivo: `QR-firma-${base}${total > 1 ? '-firmante-' + n : ''}.png` };
    $id('qrTitulo').textContent = total > 1 ? `QR del firmante ${n}` : 'QR para firmar';
    abrirModal($id('modalQR'));
}

const qrDescargar = $id('qrDescargar');
if (qrDescargar) {
    qrDescargar.addEventListener('click', () => {
        if (!qrActual) return;
        qrActual.canvas.toBlob((blob) => {
            if (!blob) {
                FE.toast('No se pudo descargar el QR.', 'error');
                return;
            }
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = qrActual.archivo;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 4000);
            FE.toast('QR descargado. Podés imprimirlo o mostrarlo en una pantalla.', 'ok');
        }, 'image/png');
    });
}

// ---------- Plantillas ----------
const plantillasCache = {};
let plantillasPintadas = null;
let selectorPlantilla = null;
let plantillaEnUso = null;

function cargarPlantillas() {
    const lista = $id('plantillasList');
    if (!lista || !currentTenantId) return;
    if (listenerPlantillas) listenerPlantillas();
    plantillasPintadas = null;
    listenerPlantillas = db.collection('plantillas')
        .where('tenantId', '==', currentTenantId)
        .onSnapshot((snapshot) => {
            const items = [];
            Object.keys(plantillasCache).forEach((k) => delete plantillasCache[k]);
            snapshot.forEach((doc) => {
                plantillasCache[doc.id] = doc.data();
                items.push({ id: doc.id, ...doc.data() });
            });
            items.sort((a, b) => getTime(b.fechaCreacion) - getTime(a.fechaCreacion));
            if (!items.length) {
                lista.innerHTML = '<p class="lista-vacia">Todavía no guardaste plantillas. Al subir un PDF, tildá "Guardar también como plantilla".</p>';
            } else {
                const previas = plantillasPintadas;
                lista.innerHTML = items.map((p) => {
                    const total = totalFirmantes(p);
                    const usos = Number(p.usos) || 0;
                    const meta = [
                        p.tamanoBytes ? formatoMB(p.tamanoBytes) : null,
                        `${total} firmante${total > 1 ? 's' : ''}`,
                        MODOS_FIRMA[p.modoFirma] || null,
                        usos ? `usada ${usos} ${usos === 1 ? 'vez' : 'veces'}` : 'sin usar'
                    ].filter(Boolean).join(' · ');
                    return `<article class="doc${previas && !previas.has(p.id) ? ' nuevo' : ''}" data-plantilla="${escapeHtml(p.id)}">
                        <div><div class="doc-nombre">${escapeHtml(p.nombre || 'Plantilla')}</div><p class="doc-meta">${escapeHtml(meta)}</p></div>
                        <div class="acciones-doc">
                            ${botonAccion('usar-plantilla', p.id, 0, 'fa-solid fa-paper-plane', 'Usar', 'accion-principal')}
                            ${botonAccion('borrar-plantilla', p.id, 0, 'fa-solid fa-trash', 'Borrar', 'accion-peligro')}
                        </div>
                    </article>`;
                }).join('');
            }
            plantillasPintadas = new Set(items.map((p) => p.id));
        }, (error) => {
            console.warn('Plantillas', error);
            lista.innerHTML = '<p class="lista-vacia">No se pudieron cargar las plantillas.</p>';
        });
}

function abrirUsarPlantilla(id) {
    const p = plantillasCache[id];
    if (!p) return;
    plantillaEnUso = id;
    $id('plTitulo').textContent = 'Usar plantilla';
    $id('plSub').textContent = `"${p.nombre || 'Plantilla'}" · ${MODOS_FIRMA[p.modoFirma] || 'firma en la última hoja'}. Se crea un envío nuevo con su propio link.`;
    selectorPlantilla = crearSelectorFirmantes($id('selectorFirmantesPlantilla'), { total: p.firmantesTotal, nombres: p.firmantesNombres });
    $id('plProgreso').hidden = true;
    $id('plCrear').disabled = false;
    abrirModal($id('modalPlantilla'));
}

const plCrear = $id('plCrear');
if (plCrear) {
    plCrear.addEventListener('click', async () => {
        const id = plantillaEnUso;
        const p = plantillasCache[id];
        if (!p || !selectorPlantilla) return;
        const avance = (f, t) => pintarProgreso($id('plProgreso'), $id('plProgresoRelleno'), $id('plProgresoTexto'), f, t);
        const textoBoton = plCrear.innerHTML;
        let resultado = null;
        try {
            plCrear.disabled = true;
            plCrear.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Creando...';
            avance(0.05, 'Leyendo la plantilla');
            const base64 = await FE.leerPdfBase64(db, 'plantillas', id, p);
            const bytes = FE.base64ABytes(base64);
            const hash = await FE.sha256Hex(bytes);
            if (!hash) throw new Error('SIN_CRYPTO');
            if (p.hashOriginal && hash !== p.hashOriginal) throw new Error('PLANTILLA_ALTERADA');
            resultado = await crearEnvio({
                base64,
                hashOriginal: hash,
                nombreArchivo: p.nombreArchivo || `${p.nombre || 'documento'}.pdf`,
                tamanoBytes: p.tamanoBytes || bytes.length,
                modoFirma: p.modoFirma,
                posicionFirma: p.posicionFirma,
                firmantesTotal: selectorPlantilla.total(),
                firmantesNombres: selectorPlantilla.nombres(),
                plantillaId: id
            }, (f, t) => avance(0.2 + f * 0.8, t));
            db.collection('plantillas').doc(id).update({
                usos: firebase.firestore.FieldValue.increment(1),
                ultimoUso: firebase.firestore.FieldValue.serverTimestamp()
            }).catch((error) => console.warn('No se actualizó el uso de la plantilla', error));
            cerrarModal($id('modalPlantilla'), true);
        } catch (error) {
            console.warn('Error al usar plantilla', error);
            FE.toast(mensajeErrorSubida(error), 'error', 6500);
        } finally {
            plCrear.disabled = false;
            plCrear.innerHTML = textoBoton;
        }
        if (resultado) await despuesDeCrearEnvio(resultado);
    });
}

async function borrarPlantilla(id) {
    const p = plantillasCache[id];
    if (!p) return;
    const seguro = await FE.confirmar({
        titulo: '¿Borrar esta plantilla?',
        texto: `Se borra "${p.nombre || 'Plantilla'}". Los documentos ya enviados con ella no se tocan.`,
        si: 'Borrar',
        peligro: true
    });
    if (!seguro) return;
    try {
        const ref = db.collection('plantillas').doc(id);
        const b = db.batch();
        for (let n = 0; n < (Number(p.partesTotal) || 0); n++) b.delete(ref.collection('partes').doc(String(n)));
        b.delete(ref);
        await b.commit();
        FE.toast('Plantilla borrada.', 'ok');
    } catch (error) {
        console.warn(error);
        FE.toast('No se pudo borrar la plantilla: ' + friendlyFirebaseError(error), 'error', 6000);
    }
}

// ---------- Acciones de las tarjetas (delegación) ----------
if (tenantDashboard) {
    tenantDashboard.addEventListener('click', (e) => {
        const b = e.target.closest('[data-accion]');
        if (!b) return;
        const id = b.dataset.id;
        const n = Number(b.dataset.n) || 1;
        const d = docsCache[id];
        switch (b.dataset.accion) {
            case 'whatsapp': abrirCompartir(id, n, 'envio'); break;
            case 'recordar': abrirCompartir(id, n, 'recordatorio'); break;
            case 'qr': abrirQR(id, n); break;
            case 'copiar': if (d) copiarLink(linkFirmante(id, d, n)); break;
            case 'eliminar': eliminarAuditoria(id); break;
            case 'descargar': descargarPDF(id, b); break;
            case 'usar-plantilla': abrirUsarPlantilla(id); break;
            case 'borrar-plantilla': borrarPlantilla(id); break;
            default: break;
        }
    });
}

// ----------------------------------------------------
// 4. DESCARGA Y HERRAMIENTAS
// ----------------------------------------------------

async function copiarAlPortapapeles(texto) {
    try {
        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(texto);
            return true;
        }
    } catch (e) { /* pruebo el método viejo */ }
    try {
        const input = document.createElement('textarea');
        input.value = texto;
        input.setAttribute('readonly', '');
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(input);
        return ok;
    } catch (e) {
        return false;
    }
}

window.copiarLink = async function(link) {
    const ok = await copiarAlPortapapeles(link);
    if (ok) FE.toast('¡Link copiado! Pegalo en WhatsApp.', 'ok');
    else FE.toast('No se pudo copiar. Link: ' + link, 'info', 9000);
};

// Agrega al batch el borrado del documento y de todas sus partes. Devuelve cuántas operaciones sumó.
function borrarEnLote(batch, id, data) {
    const ref = db.collection('auditorias').doc(id);
    const total = Math.max(0, Number(data && data.partesTotal) || 0);
    for (let n = 0; n < total; n++) batch.delete(ref.collection('partes').doc(String(n)));
    batch.delete(ref);
    return total + 1;
}

window.eliminarAuditoria = async function(id) {
    const seguro = await FE.confirmar({
        titulo: '¿Eliminar este documento?',
        texto: 'Se borra del sistema junto con su PDF. El código de verificación público, si existe, se mantiene.',
        si: 'Eliminar',
        peligro: true
    });
    if (!seguro) return;

    try {
        let data = docsCache[id];
        if (!data) {
            const snap = await db.collection('auditorias').doc(id).get();
            data = snap.exists ? snap.data() : {};
        }
        const batch = db.batch();
        borrarEnLote(batch, id, data);
        await batch.commit();
        delete docsCache[id];
        FE.toast('Documento eliminado.', 'ok');
    } catch (error) {
        console.error(error);
        FE.toast('No se pudo eliminar el documento: ' + friendlyFirebaseError(error), 'error', 6000);
    }
};

window.vaciarHistorial = async function() {
    if (!currentTenantId) return;
    const seguro = await FE.confirmar({
        titulo: '¿Vaciar el historial?',
        texto: 'Se borran todos los documentos firmados de esta empresa, con sus PDFs. No se puede deshacer.',
        si: 'Vaciar historial',
        peligro: true
    });
    if (!seguro) return;

    const buttonText = btnVaciarHistorial?.innerHTML;
    try {
        if (btnVaciarHistorial) {
            btnVaciarHistorial.disabled = true;
            btnVaciarHistorial.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Vaciando...';
        }

        const snapshot = await db.collection('auditorias')
            .where('tenantId', '==', currentTenantId)
            .where('estado', '==', 'Firmado')
            .get();

        if (snapshot.empty) {
            FE.toast('No hay documentos firmados para eliminar.', 'info');
            return;
        }

        let batch = db.batch();
        let operaciones = 0;
        for (const doc of snapshot.docs) {
            const necesarias = Math.max(0, Number(doc.data().partesTotal) || 0) + 1;
            if (operaciones + necesarias > 450) {
                await batch.commit();
                batch = db.batch();
                operaciones = 0;
            }
            operaciones += borrarEnLote(batch, doc.id, doc.data());
        }
        if (operaciones > 0) await batch.commit();
        FE.toast('Historial vaciado.', 'ok');
    } catch (error) {
        console.error(error);
        FE.toast('No se pudo vaciar el historial: ' + friendlyFirebaseError(error), 'error', 6000);
    } finally {
        if (btnVaciarHistorial) {
            btnVaciarHistorial.disabled = false;
            btnVaciarHistorial.innerHTML = buttonText || '<i class="fa-solid fa-trash-can"></i> Vaciar Historial';
        }
    }
};

window.descargarUltimoPDF = function() {
    if (ultimoPDFId) descargarPDF(ultimoPDFId);
};

window.descargarPDF = async function(id, boton) {
    const htmlBoton = boton ? boton.innerHTML : null;
    try {
        if (boton) {
            boton.disabled = true;
            boton.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        }
        const docSnapshot = await db.collection('auditorias').doc(id).get();
        if (!docSnapshot.exists) {
            FE.toast('El documento ya no existe.', 'error');
            return;
        }

        const original = docSnapshot.data();
        const data = Object.assign({}, original, {
            empresaNombre: original.empresaNombre || (empresaActual && empresaActual.nombre) || ''
        });
        const pdfBytes = await generarPdfFirmado(db, id, data);
        const blob = new Blob([pdfBytes], { type: 'application/pdf' });
        const link = document.createElement('a');
        const objectUrl = URL.createObjectURL(blob);
        const baseName = (data.nombreArchivo || 'documento.pdf').replace(/\.pdf$/i, '');
        link.href = objectUrl;
        link.download = `${baseName}_FIRMADO.pdf`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
        FE.toast('PDF firmado descargado, con la hoja de constancia al final.', 'ok');
    } catch (error) {
        console.error(error);
        FE.toast('Error al generar el PDF: ' + friendlyFirebaseError(error), 'error', 6000);
    } finally {
        if (boton) {
            boton.disabled = false;
            boton.innerHTML = htmlBoton;
        }
    }
};

// ----------------------------------------------------
// 5. UTILIDADES
// ----------------------------------------------------

function toDate(value) {
    if (!value) return null;
    if (value instanceof Date) return value;
    if (typeof value.toDate === 'function') return value.toDate();
    if (typeof value.toMillis === 'function') return new Date(value.toMillis());
    if (typeof value.seconds === 'number') return new Date(value.seconds * 1000);

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function getTime(value) {
    const date = toDate(value);
    return date ? date.getTime() : 0;
}

function formatDate(date) {
    if (!date) return 'Fecha pendiente';
    return date.toLocaleDateString('es-AR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
    });
}

function formatDateTime(date) {
    if (!date) return 'Recién';
    return date.toLocaleString('es-AR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function formatRelativeDate(date) {
    if (!date) return 'Recién';

    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMinutes = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (isSameDay(now, date)) return 'Hoy';
    if (diffDays === 1 || isYesterday(now, date)) return 'Ayer';
    if (diffMinutes < 60) return diffMinutes <= 1 ? 'Hace 1 minuto' : `Hace ${diffMinutes} minutos`;
    if (diffHours < 24) return diffHours === 1 ? 'Hace 1 hora' : `Hace ${diffHours} horas`;
    return diffDays === 1 ? 'Hace 1 día' : `Hace ${diffDays} días`;
}

function isSameDay(a, b) {
    return a.getFullYear() === b.getFullYear()
        && a.getMonth() === b.getMonth()
        && a.getDate() === b.getDate();
}

function isYesterday(now, date) {
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    return isSameDay(yesterday, date);
}

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function friendlyFirebaseError(error) {
    const code = error?.code || '';
    if (code.includes('auth/email-already-in-use')) return 'ese email ya está registrado.';
    if (code.includes('auth/invalid-email')) return 'el email no es válido.';
    if (code.includes('auth/weak-password')) return 'la clave es demasiado débil.';
    if (code.includes('permission-denied')) return 'no tenés permisos para hacer esta acción.';
    return error?.message || 'error desconocido.';
}

// TEMA
const themeToggle = document.getElementById('themeToggle');
const savedTheme = localStorage.getItem('theme') || 'light';
document.body.setAttribute('data-theme', savedTheme);
document.documentElement.setAttribute('data-theme', savedTheme);

if (themeToggle) {
    themeToggle.innerHTML = savedTheme === 'dark' ? '<i class="fa-solid fa-sun"></i>' : '<i class="fa-solid fa-moon"></i>';
    themeToggle.addEventListener('click', () => {
        const currentTheme = document.body.getAttribute('data-theme');
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
        document.body.setAttribute('data-theme', newTheme);
        document.documentElement.setAttribute('data-theme', newTheme);
        localStorage.setItem('theme', newTheme);
        themeToggle.innerHTML = newTheme === 'dark' ? '<i class="fa-solid fa-sun"></i>' : '<i class="fa-solid fa-moon"></i>';
    });
}
