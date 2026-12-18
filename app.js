/*
    FirmaExpress Pro - SaaS Logic
    Desarrollado para Matías Gómez
*/

// Configuración de Firebase
const firebaseConfig = {
    apiKey: "AIzaSyBwwELPPJ4klVTcqTcZzAPfUR-q5A4_ZDk",
    authDomain: "firmaexpress-pro.firebaseapp.com",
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
const SUPER_ADMIN_EMAIL = "matias@firmaexpress.com";

let currentTenantId = null;
let isSuperAdmin = false;
let listenerEmpresas = null;
let listenerAuditorias = null;
let listenerHistorial = null;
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
        if (user.email === SUPER_ADMIN_EMAIL) {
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
    if (superAdminDashboard) superAdminDashboard.style.display = 'block';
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
    if (tenantDashboard) tenantDashboard.style.display = 'block';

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

    cargarAuditoriasDeEmpresa();
    cargarHistorialDeEmpresa(tenantUid);
}

function detenerListenersCliente() {
    if (listenerAuditorias) {
        listenerAuditorias();
        listenerAuditorias = null;
    }
    if (listenerHistorial) {
        listenerHistorial();
        listenerHistorial = null;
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

const uploadForm = document.getElementById('uploadForm');
const pdfInput = document.getElementById('pdfFile');
const fileNameDisplay = document.getElementById('fileNameDisplay');
const btnUpload = document.getElementById('btnUpload');
const progresoSubida = document.getElementById('progresoSubida');
const progresoRelleno = document.getElementById('progresoRelleno');
const progresoTexto = document.getElementById('progresoTexto');

// Con las reglas viejas de Firestore no existen las "partes": un PDF chico se guarda entero en el documento.
const LIMITE_INLINE_BASE64 = 950000;

function baseUrl() {
    const sinQuery = window.location.href.split(/[?#]/)[0];
    return sinQuery.substring(0, sinQuery.lastIndexOf('/') + 1);
}

function linkDeFirma(id, data) {
    const total = Math.max(1, Number(data && data.firmantesTotal) || 1);
    return FE.linkFirma(baseUrl(), id, 1, total);
}

function formatoMB(bytes) {
    return (bytes / (1024 * 1024)).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' MB';
}

function resetearFormularioSubida() {
    if (uploadForm) uploadForm.reset();
    if (fileNameDisplay) {
        fileNameDisplay.textContent = 'Seleccionar PDF (hasta 10 MB)';
        fileNameDisplay.style.color = '';
        fileNameDisplay.style.fontWeight = '';
    }
    if (btnUpload) btnUpload.disabled = true;
}

function mostrarProgreso(fraccion, texto) {
    if (!progresoSubida) return;
    progresoSubida.hidden = false;
    const f = Math.max(0, Math.min(1, fraccion));
    if (progresoRelleno) progresoRelleno.style.transform = `scaleX(${f})`;
    if (progresoTexto) progresoTexto.textContent = `${texto} (${Math.round(f * 100)}%)`;
    progresoSubida.setAttribute('aria-valuenow', String(Math.round(f * 100)));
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
            resetearFormularioSubida();
            return;
        }
        if (file.size > FE.MAX_PDF_BYTES) {
            FE.toast(`El PDF pesa ${formatoMB(file.size)}. El máximo es 10 MB.`, 'error', 5000);
            resetearFormularioSubida();
            return;
        }
        fileNameDisplay.textContent = `${file.name} · ${formatoMB(file.size)}`;
        fileNameDisplay.style.color = 'var(--primary-color)';
        fileNameDisplay.style.fontWeight = 'bold';
        btnUpload.disabled = false;
    });
}

async function borrarSubidaIncompleta(ref, cantidad) {
    try {
        const b = db.batch();
        for (let n = 0; n < cantidad; n++) b.delete(ref.collection('partes').doc(String(n)));
        b.delete(ref);
        await b.commit();
    } catch (e) {
        console.warn('No se pudo limpiar la subida incompleta', e);
    }
}

async function subirDocumento(file, modoFirma, posicionFirma) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!esPdf(bytes)) throw new Error('NO_PDF');

    mostrarProgreso(0.02, 'Calculando la huella digital (hash)');
    const hashOriginal = await FE.sha256Hex(bytes);
    if (!hashOriginal) throw new Error('SIN_CRYPTO');

    if (!empresaActual && currentTenantId) {
        try {
            const snapEmpresa = await db.collection('empresas').doc(currentTenantId).get();
            if (snapEmpresa.exists) empresaActual = snapEmpresa.data();
        } catch (e) { /* sigue sin nombre de empresa */ }
    }

    const base64 = FE.bytesABase64(bytes);
    const partes = FE.partir(base64);
    const ref = db.collection('auditorias').doc();
    const base = {
        tenantId: currentTenantId,
        empresaNombre: (empresaActual && empresaActual.nombre) ? String(empresaActual.nombre).slice(0, 200) : '',
        modoFirma,
        posicionFirma,
        nombreArchivo: String(file.name || 'documento.pdf').slice(0, 300),
        tamanoBytes: file.size,
        hashOriginal,
        estado: 'Pendiente',
        firmantesTotal: 1,
        firmadosCount: 0,
        firmantes: {},
        fechaCreacion: firebase.firestore.FieldValue.serverTimestamp()
    };

    // 1) Alta + primera parte en un solo batch (si falla, no queda nada a medias)
    mostrarProgreso(0.05, `Subiendo parte 1 de ${partes.length}`);
    const lote = db.batch();
    lote.set(ref, { ...base, partesTotal: partes.length });
    lote.set(ref.collection('partes').doc('0'), { n: 0, data: partes[0] });
    try {
        await lote.commit();
    } catch (error) {
        if (!FE.esPermiso(error)) throw error;
        // Reglas viejas publicadas: guardamos el PDF entero en el documento si entra.
        if (base64.length > LIMITE_INLINE_BASE64) throw new Error('REGLAS_VIEJAS_GRANDE');
        mostrarProgreso(0.5, 'Guardando documento');
        await ref.set({ ...base, partesTotal: 0, pdfBase64: 'data:application/pdf;base64,' + base64 });
        mostrarProgreso(1, 'Listo');
        return { id: ref.id, data: base };
    }

    // 2) Resto de las partes, una por una para mostrar el avance
    for (let n = 1; n < partes.length; n++) {
        mostrarProgreso(0.05 + 0.95 * (n / partes.length), `Subiendo parte ${n + 1} de ${partes.length}`);
        try {
            await ref.collection('partes').doc(String(n)).set({ n, data: partes[n] });
        } catch (error) {
            await borrarSubidaIncompleta(ref, n);
            throw error;
        }
    }
    mostrarProgreso(1, 'Listo');
    return { id: ref.id, data: { ...base, partesTotal: partes.length } };
}

if (uploadForm) {
    uploadForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const file = pdfInput.files[0];

        if (!currentTenantId) {
            FE.toast('No se detectó la empresa. Volvé a iniciar sesión.', 'error');
            return;
        }
        if (!file) {
            FE.toast('Seleccioná un PDF.', 'error');
            return;
        }
        if (file.size > FE.MAX_PDF_BYTES) {
            FE.toast('El PDF supera los 10 MB.', 'error');
            return;
        }

        const modoFirmaElegido = document.querySelector('input[name="modoFirma"]:checked')?.value || 'misma_hoja';
        const posicionFirma = document.getElementById('posicionFirma')?.value || 'abajo_derecha';
        const textoBoton = btnUpload.innerHTML;

        try {
            btnUpload.disabled = true;
            pdfInput.disabled = true;
            btnUpload.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Subiendo...';

            const resultado = await subirDocumento(file, modoFirmaElegido, posicionFirma);
            const link = linkDeFirma(resultado.id, resultado.data);
            const copiado = await copiarAlPortapapeles(link);
            FE.toast(copiado
                ? 'Documento listo. Copiamos el link: pegalo en WhatsApp para que lo firmen.'
                : 'Documento listo. Copiá el link desde la lista de pendientes.', 'ok', 6000);
            resetearFormularioSubida();
        } catch (error) {
            console.error(error);
            const msg = String(error && error.message);
            if (msg === 'NO_PDF') FE.toast('El archivo no parece ser un PDF válido.', 'error', 5000);
            else if (msg === 'SIN_CRYPTO') FE.toast('Tu navegador no permite calcular el hash. Usá Chrome, Edge o Safari actualizados.', 'error', 6000);
            else if (msg === 'REGLAS_VIEJAS_GRANDE') FE.toast('Por ahora solo se pueden subir PDFs de hasta ~700 KB. Falta publicar las reglas nuevas de Firebase.', 'error', 7000);
            else FE.toast('Error al subir el archivo: ' + friendlyFirebaseError(error), 'error', 6000);
        } finally {
            btnUpload.innerHTML = textoBoton;
            pdfInput.disabled = false;
            btnUpload.disabled = !pdfInput.files[0];
            setTimeout(ocultarProgreso, 900);
        }
    });
}

function cargarAuditoriasDeEmpresa() {
    const auditsList = document.getElementById('auditsList');
    if (!auditsList || !currentTenantId) return;

    if (listenerAuditorias) listenerAuditorias();
    const pendingCounter = document.getElementById('pendingCounter');

    listenerAuditorias = db.collection('auditorias')
        .where('tenantId', '==', currentTenantId)
        .onSnapshot((snapshot) => {
            auditsList.innerHTML = '';
            let pendingCount = 0;
            const docs = [];

            snapshot.forEach((doc) => {
                const data = doc.data();
                docsCache[doc.id] = data;
                if (data.estado === 'Pendiente') {
                    docs.push({ id: doc.id, ...data });
                    pendingCount++;
                }
            });

            docs.sort((a, b) => getTime(b.fechaCreacion) - getTime(a.fechaCreacion));

            if (docs.length === 0) {
                auditsList.innerHTML = '<tr><td colspan="3">No hay documentos pendientes.</td></tr>';
            }

            docs.forEach((data) => {
                const tr = document.createElement('tr');
                const linkACompartir = linkDeFirma(data.id, data);
                const fecha = toDate(data.fechaCreacion);
                const total = Math.max(1, Number(data.firmantesTotal) || 1);
                const avance = total > 1 ? `<span class="status-date">Firmaron ${Number(data.firmadosCount) || 0} de ${total}</span>` : '';

                tr.innerHTML = `
                    <td><strong>${escapeHtml(data.nombreArchivo || 'Documento')}</strong></td>
                    <td>
                        <div class="status-info-container">
                            <span class="badge badge-pending">Pendiente</span>
                            ${avance}
                            <span class="status-date">${escapeHtml(formatDate(fecha))}</span>
                            <span class="status-age">${escapeHtml(formatRelativeDate(fecha))}</span>
                        </div>
                    </td>
                    <td class="td-actions">
                        <button class="icon-btn" title="Copiar link para WhatsApp" aria-label="Copiar link" data-link="${escapeHtml(linkACompartir)}" onclick="copiarLink(this.dataset.link)" style="color: var(--primary-color);">
                            <i class="fa-brands fa-whatsapp"></i>
                        </button>
                        <button class="icon-btn" title="Eliminar" aria-label="Eliminar" onclick="eliminarAuditoria('${data.id}')" style="color: var(--danger-color);">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </td>
                `;
                auditsList.appendChild(tr);
            });

            if (pendingCounter) {
                pendingCounter.textContent = pendingCount;
                pendingCounter.style.display = pendingCount > 0 ? 'inline-block' : 'none';
            }
        }, (error) => {
            console.error(error);
            auditsList.innerHTML = '<tr><td colspan="3">Error al cargar pendientes.</td></tr>';
        });
}

function cargarHistorialDeEmpresa(tenantUid) {
    const historyList = document.getElementById('historyList');
    if (!historyList || !tenantUid) return;

    if (listenerHistorial) listenerHistorial();

    listenerHistorial = db.collection('auditorias')
        .where('tenantId', '==', tenantUid)
        .onSnapshot((snapshot) => {
            historyList.innerHTML = '';
            const docs = [];

            snapshot.forEach((doc) => {
                const data = doc.data();
                docsCache[doc.id] = data;
                if (data.estado === 'Firmado') {
                    docs.push({ id: doc.id, ...data });
                }
            });

            docs.sort((a, b) => getTime(b.fechaFirma) - getTime(a.fechaFirma));

            if (docs.length === 0) {
                historyList.innerHTML = '<tr><td colspan="4">No hay documentos firmados todavía.</td></tr>';
                ultimoPDFId = null;
                if (btnDownloadHeader) btnDownloadHeader.style.display = 'none';
                if (btnVaciarHistorial) btnVaciarHistorial.style.display = 'none';
                return;
            }

            ultimoPDFId = docs[0].id;
            if (btnDownloadHeader) btnDownloadHeader.style.display = 'inline-flex';
            if (btnVaciarHistorial) btnVaciarHistorial.style.display = 'inline-flex';

            docs.forEach((data) => {
                const tr = document.createElement('tr');
                const fechaFirma = toDate(data.fechaFirma);
                const nombres = FE.firmantesDe(data).filter((f) => f.firmado).map((f) => f.nombre || 'Firmante');
                const codigo = data.codigoVerificacion
                    ? `<br><span class="codigo-chico" title="Código de verificación">Cód. ${escapeHtml(data.codigoVerificacion)}</span>`
                    : '';

                tr.innerHTML = `
                    <td><strong>${escapeHtml(data.nombreArchivo || 'Documento')}</strong>${codigo}</td>
                    <td>${escapeHtml(formatDateTime(fechaFirma))}</td>
                    <td><span class="badge badge-signed">${escapeHtml(nombres.join(', ') || 'Firmante')}</span></td>
                    <td class="td-actions">
                        <button class="icon-btn" title="Descargar PDF firmado con constancia" aria-label="Descargar" onclick="descargarPDF('${data.id}', this)" style="color: var(--success-color);">
                            <i class="fa-solid fa-download"></i>
                        </button>
                        <button class="icon-btn" title="Eliminar" aria-label="Eliminar" onclick="eliminarAuditoria('${data.id}')" style="color: var(--danger-color);">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </td>
                `;
                historyList.appendChild(tr);
            });
        }, (error) => {
            console.error(error);
            historyList.innerHTML = '<tr><td colspan="4">Error al cargar historial.</td></tr>';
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
