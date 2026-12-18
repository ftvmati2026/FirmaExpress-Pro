/*
    FirmaExpress Pro - utilidades compartidas (panel, firma y verificación)
    Sin dependencias obligatorias. Usa qrcode-generator (global "qrcode") si está cargado.
*/
(function (global) {
    'use strict';

    const FE = {};

    FE.VERIFICAR_URL = 'https://firmaexpresspro.vercel.app/verificar.html?c=';
    FE.TAMANO_PARTE = 700000;              // caracteres base64 por parte (~700 KB)
    FE.MAX_PDF_BYTES = 10 * 1024 * 1024;   // 10 MB
    FE.MAX_FIRMANTES = 5;
    FE.ZONA = 'America/Argentina/Mendoza';

    // ---------------- Toasts ----------------
    function contenedorToasts() {
        let c = document.getElementById('feToasts');
        if (!c) {
            c = document.createElement('div');
            c.id = 'feToasts';
            c.className = 'fe-toasts';
            c.setAttribute('role', 'status');
            c.setAttribute('aria-live', 'polite');
            document.body.appendChild(c);
        }
        return c;
    }

    const ICONOS = {
        ok: 'fa-circle-check',
        error: 'fa-triangle-exclamation',
        info: 'fa-circle-info',
        aviso: 'fa-bell'
    };

    FE.toast = function (mensaje, tipo = 'info', ms = 3800) {
        const c = contenedorToasts();
        const t = document.createElement('div');
        t.className = `fe-toast fe-toast-${tipo}`;
        const icono = document.createElement('i');
        icono.className = `fa-solid ${ICONOS[tipo] || ICONOS.info}`;
        const texto = document.createElement('span');
        texto.textContent = mensaje;
        const cerrar = document.createElement('button');
        cerrar.type = 'button';
        cerrar.className = 'fe-toast-x';
        cerrar.setAttribute('aria-label', 'Cerrar aviso');
        cerrar.innerHTML = '&times;';
        t.append(icono, texto, cerrar);
        c.appendChild(t);
        requestAnimationFrame(() => t.classList.add('visible'));
        let cerrado = false;
        const quitar = () => {
            if (cerrado) return;
            cerrado = true;
            t.classList.remove('visible');
            setTimeout(() => t.remove(), 220);
        };
        cerrar.addEventListener('click', quitar);
        setTimeout(quitar, ms);
        return t;
    };

    // ---------------- Confirmación (reemplaza confirm()) ----------------
    // FE.confirmar({titulo, texto, si, no, peligro}) -> Promise<boolean>
    FE.confirmar = function (opciones) {
        const o = Object.assign({ titulo: '¿Confirmás?', texto: '', si: 'Sí', no: 'Cancelar', peligro: false }, opciones || {});
        return new Promise((resolve) => {
            const fondo = document.createElement('div');
            fondo.className = 'fe-dialogo-fondo';
            fondo.setAttribute('role', 'dialog');
            fondo.setAttribute('aria-modal', 'true');
            const caja = document.createElement('div');
            caja.className = 'fe-dialogo';
            const h = document.createElement('h3');
            h.textContent = o.titulo;
            const p = document.createElement('p');
            p.textContent = o.texto;
            const botones = document.createElement('div');
            botones.className = 'fe-dialogo-botones';
            const bNo = document.createElement('button');
            bNo.type = 'button';
            bNo.className = 'btn btn-secundario';
            bNo.textContent = o.no;
            const bSi = document.createElement('button');
            bSi.type = 'button';
            bSi.className = 'btn ' + (o.peligro ? 'btn-peligro' : 'btn-primary');
            bSi.textContent = o.si;
            botones.append(bNo, bSi);
            caja.append(h);
            if (o.texto) caja.append(p);
            caja.append(botones);
            fondo.appendChild(caja);
            document.body.appendChild(fondo);
            requestAnimationFrame(() => fondo.classList.add('visible'));
            const cerrar = (valor) => {
                document.removeEventListener('keydown', teclas);
                fondo.classList.remove('visible');
                setTimeout(() => fondo.remove(), 200);
                resolve(valor);
            };
            const teclas = (e) => { if (e.key === 'Escape') cerrar(false); };
            document.addEventListener('keydown', teclas);
            bNo.addEventListener('click', () => cerrar(false));
            bSi.addEventListener('click', () => cerrar(true));
            fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrar(false); });
            bSi.focus();
        });
    };

    // ---------------- Bytes / base64 / hash ----------------
    FE.base64SinPrefijo = function (dataUrlOBase64) {
        const s = String(dataUrlOBase64 || '');
        const i = s.indexOf(',');
        return s.startsWith('data:') && i >= 0 ? s.slice(i + 1) : s;
    };

    FE.base64ABytes = function (dataUrlOBase64) {
        const bin = atob(FE.base64SinPrefijo(dataUrlOBase64));
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    };

    FE.bytesABase64 = function (bytes) {
        const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
        let bin = '';
        const paso = 0x8000;
        for (let i = 0; i < u8.length; i += paso) {
            bin += String.fromCharCode.apply(null, u8.subarray(i, i + paso));
        }
        return btoa(bin);
    };

    FE.sha256Hex = async function (bytes) {
        if (!global.crypto || !global.crypto.subtle) return null;
        const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
        const buf = await global.crypto.subtle.digest('SHA-256', u8);
        return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    };

    FE.partir = function (texto, tamano = FE.TAMANO_PARTE) {
        const partes = [];
        for (let i = 0; i < texto.length; i += tamano) partes.push(texto.slice(i, i + tamano));
        return partes;
    };

    // Lee el PDF (base64 sin prefijo) de un doc de auditorias/plantillas.
    // Compatible con documentos viejos que tienen pdfBase64 directo.
    FE.leerPdfBase64 = async function (db, coleccion, id, data) {
        const total = Number(data && data.partesTotal) || 0;
        if (total > 0) {
            const ref = db.collection(coleccion).doc(id).collection('partes');
            const snaps = await Promise.all(
                Array.from({ length: total }, (_, n) => ref.doc(String(n)).get())
            );
            return snaps.map((s, n) => {
                if (!s.exists) throw new Error(`Falta la parte ${n + 1} de ${total} del PDF.`);
                return s.data().data;
            }).join('');
        }
        if (data && data.pdfBase64) return FE.base64SinPrefijo(data.pdfBase64);
        throw new Error('El documento no tiene PDF guardado.');
    };

    // ---------------- Códigos y enmascarado ----------------
    const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O/1/I para que no se confundan
    FE.generarCodigo = function (largo = 8) {
        const r = new Uint8Array(largo);
        global.crypto.getRandomValues(r);
        let s = '';
        for (let i = 0; i < largo; i++) s += ALFABETO[r[i] % ALFABETO.length];
        return s;
    };

    FE.normalizarCodigo = function (c) {
        return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    };

    FE.enmascararNombre = function (nombre) {
        const partes = String(nombre || '').trim().split(/\s+/).filter(Boolean);
        if (!partes.length) return 'Firmante';
        return partes.map((p, i) => (i === 0 ? p : p.slice(0, 2) + '***')).join(' ');
    };

    FE.enmascararDni = function (dni) {
        const d = String(dni || '').replace(/\D/g, '');
        if (d.length < 4) return '***';
        return '*'.repeat(Math.max(3, d.length - 3)) + d.slice(-3);
    };

    // ---------------- Dispositivo ----------------
    FE.dispositivoLegible = function (ua) {
        ua = String(ua || '');
        let so = 'Otro sistema';
        if (/Android/i.test(ua)) so = 'Android';
        else if (/iPhone|iPad|iPod/i.test(ua)) so = /iPad/i.test(ua) ? 'iPad' : 'iPhone';
        else if (/Windows/i.test(ua)) so = 'Windows';
        else if (/Mac OS X|Macintosh/i.test(ua)) so = 'Mac';
        else if (/CrOS/i.test(ua)) so = 'ChromeOS';
        else if (/Linux/i.test(ua)) so = 'Linux';

        let nav = 'Navegador';
        if (/SamsungBrowser/i.test(ua)) nav = 'Samsung Internet';
        else if (/Edg\//i.test(ua)) nav = 'Edge';
        else if (/OPR\/|Opera/i.test(ua)) nav = 'Opera';
        else if (/Firefox|FxiOS/i.test(ua)) nav = 'Firefox';
        else if (/CriOS|Chrome\//i.test(ua)) nav = 'Chrome';
        else if (/Safari/i.test(ua)) nav = 'Safari';
        if (/; wv\)|FBAN|FBAV|Instagram|WhatsApp/i.test(ua)) nav += ' (app)';
        return `${so} · ${nav}`;
    };

    // ---------------- Fechas ----------------
    FE.toDate = function (value) {
        if (!value) return null;
        if (value instanceof Date) return value;
        if (typeof value.toDate === 'function') return value.toDate();
        if (typeof value.seconds === 'number') return new Date(value.seconds * 1000);
        const d = new Date(value);
        return Number.isNaN(d.getTime()) ? null : d;
    };

    FE.fechaHoraAR = function (date) {
        const d = FE.toDate(date);
        if (!d) return '---';
        return d.toLocaleString('es-AR', {
            timeZone: FE.ZONA,
            day: '2-digit', month: '2-digit', year: 'numeric',
            hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
        }) + ' (hora de Mendoza, UTC-3)';
    };

    // ---------------- Firmantes ----------------
    // Devuelve [{n, etiqueta, firmado, nombre, dni, firmaBase64, fecha, hashVerificado, evidencia}]
    FE.firmantesDe = function (data) {
        data = data || {};
        const total = Math.min(FE.MAX_FIRMANTES, Math.max(1, Number(data.firmantesTotal) || 1));
        const mapa = data.firmantes || {};
        const etiquetas = Array.isArray(data.firmantesNombres) ? data.firmantesNombres : [];
        const lista = [];
        for (let n = 1; n <= total; n++) {
            const f = mapa[String(n)];
            if (f) {
                lista.push({ n, firmado: true, etiqueta: etiquetas[n - 1] || '', ...f });
            } else if (n === 1 && data.estado === 'Firmado' && (data.firmaBase64 || data.afiliadoNombre)) {
                // Documento viejo: firma en campos sueltos
                lista.push({
                    n, firmado: true, etiqueta: '',
                    nombre: data.afiliadoNombre, dni: data.afiliadoDNI,
                    firmaBase64: data.firmaBase64, fecha: data.fechaFirma,
                    hashVerificado: data.hashVerificado || null, evidencia: data.evidencia || null
                });
            } else {
                lista.push({ n, firmado: false, etiqueta: etiquetas[n - 1] || '' });
            }
        }
        return lista;
    };

    FE.linkFirma = function (base, id, n, total) {
        return total > 1 ? `${base}firmar.html?id=${id}&f=${n}` : `${base}firmar.html?id=${id}`;
    };

    // ---------------- QR ----------------
    FE.qr = function (texto) {
        if (typeof global.qrcode !== 'function') return null;
        const q = global.qrcode(0, 'M');
        q.addData(texto);
        q.make();
        return q;
    };

    FE.qrCanvas = function (texto, tamano = 512, margen = 4) {
        const q = FE.qr(texto);
        if (!q) return null;
        const n = q.getModuleCount();
        const celda = Math.floor(tamano / (n + margen * 2));
        const lado = celda * (n + margen * 2);
        const cv = document.createElement('canvas');
        cv.width = lado;
        cv.height = lado;
        const ctx = cv.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, lado, lado);
        ctx.fillStyle = '#000000';
        for (let r = 0; r < n; r++) {
            for (let c = 0; c < n; c++) {
                if (q.isDark(r, c)) ctx.fillRect((c + margen) * celda, (r + margen) * celda, celda, celda);
            }
        }
        return cv;
    };

    // ---------------- Sonido corto ----------------
    FE.beep = function () {
        try {
            const AC = global.AudioContext || global.webkitAudioContext;
            if (!AC) return;
            const ctx = FE._audio || (FE._audio = new AC());
            if (ctx.state === 'suspended') ctx.resume();
            const t0 = ctx.currentTime;
            [880, 1320].forEach((f, i) => {
                const o = ctx.createOscillator();
                const g = ctx.createGain();
                o.type = 'sine';
                o.frequency.value = f;
                g.gain.setValueAtTime(0.0001, t0 + i * 0.12);
                g.gain.exponentialRampToValueAtTime(0.18, t0 + i * 0.12 + 0.02);
                g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.12 + 0.18);
                o.connect(g).connect(ctx.destination);
                o.start(t0 + i * 0.12);
                o.stop(t0 + i * 0.12 + 0.2);
            });
        } catch (e) { /* sin sonido */ }
    };

    FE.escapeHtml = function (value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    };

    FE.esPermiso = function (error) {
        return String((error && (error.code || error.message)) || '').includes('permission');
    };

    global.FE = FE;
})(window);
