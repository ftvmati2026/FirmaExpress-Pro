/*
    FirmaExpress Pro - armado del PDF firmado + Hoja de Constancia de Firma Electrónica
    Requiere: pdf-lib (global PDFLib), fe-common.js (global FE), qrcode-generator (global qrcode)
*/
(function (global) {
    'use strict';

    const FE = global.FE;
    const A4 = [595.28, 841.89];

    function txt(value) {
        // Fuentes estándar de PDF (WinAnsi): dejamos ASCII imprimible + Latin-1 (acentos, ñ, °, ·)
        return String(value == null ? '' : value)
            .replace(/[\u2013\u2014]/g, '-')
            .replace(/[\u2018\u2019]/g, "'")
            .replace(/[\u201C\u201D]/g, '"')
            .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
    }

    function envolver(texto, font, size, ancho) {
        const palabras = txt(texto).split(/\s+/);
        const lineas = [];
        let linea = '';
        palabras.forEach((p) => {
            const prueba = linea ? linea + ' ' + p : p;
            if (font.widthOfTextAtSize(prueba, size) <= ancho) {
                linea = prueba;
            } else {
                if (linea) lineas.push(linea);
                // palabra más larga que el ancho (ej. hash): cortar por caracteres
                let resto = p;
                while (font.widthOfTextAtSize(resto, size) > ancho) {
                    let k = resto.length;
                    while (k > 1 && font.widthOfTextAtSize(resto.slice(0, k), size) > ancho) k--;
                    lineas.push(resto.slice(0, k));
                    resto = resto.slice(k);
                }
                linea = resto;
            }
        });
        if (linea) lineas.push(linea);
        return lineas;
    }

    async function cargarLogo(pdfDoc) {
        try {
            const resp = await fetch('img/logo-matias-ia.png', { cache: 'force-cache' });
            if (!resp.ok) return null;
            return await pdfDoc.embedPng(await resp.arrayBuffer());
        } catch (e) {
            return null;
        }
    }

    // --------- Firmas sobre el documento (lado a lado si son varias) ---------
    function coordenadasBloque(page, posicion, anchoTotal, alto) {
        const { width, height } = page.getSize();
        const pos = posicion || 'abajo_derecha';
        const [vertical, horizontal = 'derecha'] = pos.split('_');
        const margenX = 40;
        const margenAbajo = 70;
        let x = margenX;
        if (horizontal === 'centro') x = (width - anchoTotal) / 2;
        if (horizontal === 'derecha') x = width - anchoTotal - margenX;
        let y = margenAbajo;
        if (vertical === 'centro') y = (height - alto) / 2;
        if (vertical === 'arriba') y = height - alto - margenAbajo;
        return { x: Math.max(20, x), y: Math.max(60, y) };
    }

    // Lado a lado en la posición elegida; si no entran con un ancho legible (>= 110 pt), se apilan en filas.
    const ANCHO_MIN_FIRMA = 110;
    const ANCHO_MAX_FIRMA = 160;
    const GAP_FIRMAS = 12;
    const ALTO_TEXTO_FIRMA = 34;

    function distribucionFirmas(n, anchoPagina) {
        const disponible = anchoPagina - 80;
        const porFila = Math.max(1, Math.floor((disponible + GAP_FIRMAS) / (ANCHO_MIN_FIRMA + GAP_FIRMAS)));
        const filas = Math.ceil(n / porFila);
        const columnas = Math.ceil(n / filas); // filas parejas (ej. 5 -> 3 + 2)
        const ancho = Math.min(ANCHO_MAX_FIRMA, (disponible - GAP_FIRMAS * (columnas - 1)) / columnas);
        return { filas, columnas, ancho, alto: ancho / 2 };
    }

    function dibujarFirmas(page, firmados, imagenes, fuentes, posicion) {
        const n = firmados.length;
        if (!n) return;
        const { width } = page.getSize();
        const { filas, columnas, ancho, alto } = distribucionFirmas(n, width);
        const altoFila = alto + ALTO_TEXTO_FIRMA;
        const anchoTotal = ancho * columnas + GAP_FIRMAS * (columnas - 1);
        const altoTotal = altoFila * filas - ALTO_TEXTO_FIRMA;
        const { x, y } = coordenadasBloque(page, posicion, anchoTotal, altoTotal);
        const tamNombre = ancho < 130 ? 7.5 : 9;
        const tamDato = ancho < 130 ? 6.5 : 8;
        const cortar = (s, font, size) => {
            let t = txt(s);
            while (t.length > 1 && font.widthOfTextAtSize(t, size) > ancho) t = t.slice(0, -1);
            return t;
        };

        firmados.forEach((f, i) => {
            const fila = Math.floor(i / columnas);
            const col = i % columnas;
            const enEstaFila = Math.min(columnas, n - fila * columnas);
            // la última fila incompleta se centra bajo las de arriba
            const corrimiento = (columnas - enEstaFila) * (ancho + GAP_FIRMAS) / 2;
            const fx = x + corrimiento + col * (ancho + GAP_FIRMAS);
            const fy = y + (filas - 1 - fila) * altoFila;
            const img = imagenes[f.n];
            if (img) page.drawImage(img, { x: fx, y: fy, width: ancho, height: alto });
            const ty = Math.max(30, fy - 12);
            page.drawText(cortar(f.nombre || 'Firmante', fuentes.bold, tamNombre), { x: fx, y: ty, size: tamNombre, font: fuentes.bold });
            page.drawText(cortar(`DNI: ${f.dni || '---'}`, fuentes.normal, tamDato), { x: fx, y: ty - 10, size: tamDato, font: fuentes.normal });
            const fecha = FE.toDate(f.fecha);
            const fechaTxt = fecha ? fecha.toLocaleString('es-AR', {
                timeZone: FE.ZONA, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
            }) : '---';
            page.drawText(cortar(fechaTxt, fuentes.normal, tamDato), { x: fx, y: ty - 20, size: tamDato, font: fuentes.normal });
        });
    }

    // --------- Hoja de constancia ---------
    function dibujarQR(page, texto, x, y, lado) {
        const q = FE.qr(texto);
        if (!q) return false;
        const n = q.getModuleCount();
        const celda = lado / n;
        page.drawRectangle({ x: x - 4, y: y - 4, width: lado + 8, height: lado + 8, color: PDFLib.rgb(1, 1, 1) });
        for (let r = 0; r < n; r++) {
            for (let c = 0; c < n; c++) {
                if (q.isDark(r, c)) {
                    page.drawRectangle({
                        x: x + c * celda,
                        y: y + (n - 1 - r) * celda,
                        width: celda + 0.15,
                        height: celda + 0.15,
                        color: PDFLib.rgb(0, 0, 0)
                    });
                }
            }
        }
        return true;
    }

    function ubicacionTexto(ev) {
        if (!ev) return 'No registrada';
        const partes = [];
        const ipLoc = [ev.ciudad, ev.region, ev.pais].filter(Boolean).join(', ');
        if (ipLoc) partes.push(`${ipLoc} (aprox. por IP)`);
        if (ev.gps && typeof ev.gps.lat === 'number') {
            partes.push(`GPS ${ev.gps.lat.toFixed(5)}, ${ev.gps.lng.toFixed(5)} (±${Math.round(ev.gps.precision || 0)} m, aceptado por el firmante)`);
        } else if (ev.gpsEstado) {
            partes.push(`GPS: ${ev.gpsEstado}`);
        }
        return partes.length ? partes.join(' · ') : 'No disponible';
    }

    async function agregarConstancia(pdfDoc, data, firmantes, imagenes, fuentes) {
        const C = {
            azul: PDFLib.rgb(0.145, 0.388, 0.922),
            gris: PDFLib.rgb(0.35, 0.38, 0.45),
            linea: PDFLib.rgb(0.8, 0.83, 0.88),
            fondo: PDFLib.rgb(0.96, 0.97, 0.99),
            negro: PDFLib.rgb(0.05, 0.05, 0.08),
            verde: PDFLib.rgb(0.02, 0.55, 0.36)
        };
        const logo = await cargarLogo(pdfDoc);
        const M = 42;
        let page = pdfDoc.addPage(A4);
        const W = page.getSize().width;
        const H = page.getSize().height;
        let y = H - M;

        const encabezado = (pg, continuacion) => {
            let yy = H - M;
            pg.drawRectangle({ x: 0, y: H - 6, width: W, height: 6, color: C.azul });
            pg.drawText(continuacion ? 'CONSTANCIA DE FIRMA ELECTRÓNICA (continuación)' : 'CONSTANCIA DE FIRMA ELECTRÓNICA',
                { x: M, y: yy - 16, size: continuacion ? 12 : 15, font: fuentes.bold, color: C.negro });
            pg.drawText(txt('Ley 25.506, art. 5 · Firma electrónica · Generada por FirmaExpress Pro'),
                { x: M, y: yy - 31, size: 8.5, font: fuentes.normal, color: C.gris });
            if (logo) {
                const lw = 54;
                const lh = lw * (logo.height / logo.width);
                const lx = W - M - lw - 10;
                pg.drawImage(logo, { x: lx, y: yy - lh - 2, width: lw, height: lh });
                const etiqueta = 'Soluciones Inteligentes';
                const ew = fuentes.bold.widthOfTextAtSize(etiqueta, 6.5);
                pg.drawText(etiqueta, { x: lx + lw / 2 - ew / 2, y: yy - lh - 10, size: 6.5, font: fuentes.bold, color: C.negro });
            }
            pg.drawLine({ start: { x: M, y: yy - 50 }, end: { x: W - M, y: yy - 50 }, thickness: 0.8, color: C.linea });
            return yy - 66;
        };

        const nuevaPagina = () => {
            page = pdfDoc.addPage(A4);
            y = encabezado(page, true);
        };

        const fila = (etiqueta, valor, opciones = {}) => {
            const anchoEtiqueta = opciones.anchoEtiqueta || 128;
            const maxAncho = (opciones.maxAncho || (W - 2 * M)) - anchoEtiqueta;
            const font = opciones.mono ? fuentes.mono : fuentes.normal;
            const size = opciones.size || 9;
            const lineas = envolver(valor, font, size, maxAncho);
            const altoNecesario = lineas.length * (size + 3) + 4;
            if (y - altoNecesario < M + 20) nuevaPagina();
            page.drawText(txt(etiqueta), { x: (opciones.x || M), y, size: 8.5, font: fuentes.bold, color: C.gris });
            lineas.forEach((l, i) => {
                page.drawText(l, { x: (opciones.x || M) + anchoEtiqueta, y: y - i * (size + 3), size, font, color: opciones.color || C.negro });
            });
            y -= altoNecesario;
        };

        y = encabezado(page, false);

        // --- Datos del documento + QR ---
        const codigo = data.codigoVerificacion || null;
        const urlVerificacion = codigo ? FE.VERIFICAR_URL + codigo : null;
        const qrLado = 104;
        const anchoTexto = W - 2 * M - qrLado - 20;
        const yInicioDoc = y;

        page.drawText('DOCUMENTO', { x: M, y, size: 10, font: fuentes.bold, color: C.azul });
        y -= 16;
        const firmadosCount = firmantes.filter((f) => f.firmado).length;
        fila('Documento', data.nombreArchivo || 'Documento', { maxAncho: anchoTexto });
        fila('Empresa emisora', data.empresaNombre || 'No registrada', { maxAncho: anchoTexto });
        fila('Estado', `${data.estado || 'Firmado'} (${firmadosCount}/${firmantes.length} firmante${firmantes.length > 1 ? 's' : ''})`, { maxAncho: anchoTexto });
        fila('Enviado', FE.fechaHoraAR(data.fechaCreacion), { maxAncho: anchoTexto });
        fila('Firma completada', FE.fechaHoraAR(data.fechaFirma), { maxAncho: anchoTexto });
        fila('Código de verificación', codigo || 'No generado (documento anterior a la versión con verificación)', { maxAncho: anchoTexto, color: codigo ? C.azul : C.gris });
        fila('Hash SHA-256 del PDF original', data.hashOriginal || 'No registrado (documento anterior a la versión con hash)', { maxAncho: anchoTexto, mono: !!data.hashOriginal, size: data.hashOriginal ? 7.5 : 9 });

        if (urlVerificacion) {
            const qx = W - M - qrLado;
            const qy = yInicioDoc - qrLado - 6;
            dibujarQR(page, urlVerificacion, qx, qy, qrLado);
            const leyenda = ['Escaneá para verificar', 'firmaexpresspro.vercel.app/verificar'];
            leyenda.forEach((l, i) => {
                const lw = fuentes.normal.widthOfTextAtSize(l, 6.5);
                page.drawText(l, { x: qx + qrLado / 2 - lw / 2, y: qy - 12 - i * 8, size: 6.5, font: fuentes.normal, color: C.gris });
            });
            y = Math.min(y, qy - 30);
        }

        y -= 6;
        page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: C.linea });
        y -= 18;

        // --- Firmantes ---
        firmantes.forEach((f) => {
            const altoMin = 150;
            if (y - altoMin < M + 20) nuevaPagina();
            const titulo = `FIRMANTE ${f.n} DE ${firmantes.length}` + (f.etiqueta ? ` · ${f.etiqueta}` : '');
            page.drawText(txt(titulo), { x: M, y, size: 10, font: fuentes.bold, color: C.azul });
            y -= 16;
            if (!f.firmado) {
                fila('Estado', 'Pendiente de firma', { color: C.gris });
                y -= 8;
                return;
            }
            const ev = f.evidencia || null;
            const yTop = y;
            const anchoDatos = W - 2 * M - 150;
            fila('Nombre y apellido', f.nombre || '---', { maxAncho: anchoDatos + 0 });
            fila('DNI', f.dni || '---', { maxAncho: anchoDatos });
            fila('Fecha y hora', FE.fechaHoraAR(f.fecha), { maxAncho: anchoDatos });
            fila('IP', ev && ev.ip ? ev.ip : 'No disponible', { maxAncho: anchoDatos });
            fila('Ubicación aprox.', ubicacionTexto(ev), { maxAncho: anchoDatos });
            fila('Dispositivo', ev && ev.dispositivo ? ev.dispositivo : 'No registrado', { maxAncho: anchoDatos });
            if (ev && (ev.zonaHoraria || ev.idioma)) {
                fila('Zona horaria / idioma', [ev.zonaHoraria, ev.idioma].filter(Boolean).join(' · '), { maxAncho: anchoDatos });
            }
            let estadoHash = 'No registrado';
            let colorHash = C.gris;
            if (f.hashVerificado && data.hashOriginal) {
                const ok = f.hashVerificado === data.hashOriginal;
                estadoHash = ok ? 'Coincide con el original (el firmante vio este mismo PDF)' : 'NO coincide con el original';
                colorHash = ok ? C.verde : PDFLib.rgb(0.8, 0.1, 0.1);
            } else if (f.hashVerificado) {
                estadoHash = f.hashVerificado;
            }
            fila('Hash verificado', estadoHash, { maxAncho: anchoDatos, color: colorHash });
            fila('Conformidad', 'Aceptó haber leído y estar de acuerdo con el documento', { maxAncho: anchoDatos });

            const img = imagenes[f.n];
            if (img) {
                const iw = 130;
                const ih = 65;
                const ix = W - M - iw;
                const iy = yTop - ih - 4;
                page.drawRectangle({ x: ix - 4, y: iy - 4, width: iw + 8, height: ih + 8, borderColor: C.linea, borderWidth: 0.6, color: PDFLib.rgb(1, 1, 1) });
                page.drawImage(img, { x: ix, y: iy, width: iw, height: ih });
                page.drawText('Firma registrada', { x: ix, y: iy - 14, size: 7, font: fuentes.normal, color: C.gris });
                y = Math.min(y, iy - 22);
            }
            y -= 6;
            page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, color: C.linea });
            y -= 16;
        });

        // --- Texto legal ---
        const legal = 'Esta constancia reúne los datos registrados por FirmaExpress Pro al momento de la firma. ' +
            'Se trata de una firma electrónica en los términos del art. 5 de la Ley 25.506 (no es firma digital con certificado licenciado). ' +
            'Si la firma fuera desconocida, corresponde a quien la invoca acreditar su validez; estos datos sirven como elementos de prueba. ' +
            'La IP, el país/ciudad aproximados y el dispositivo se obtienen de la conexión del firmante; la ubicación GPS solo figura si el firmante la autorizó. ' +
            'Para comprobar la autenticidad, ingresá el código en firmaexpresspro.vercel.app/verificar.html y, si querés, cargá allí el PDF original: su hash SHA-256 debe coincidir con el indicado arriba.';
        const lineas = envolver(legal, fuentes.normal, 7.5, W - 2 * M);
        if (y - lineas.length * 10 < M) nuevaPagina();
        lineas.forEach((l) => {
            page.drawText(l, { x: M, y, size: 7.5, font: fuentes.normal, color: C.gris });
            y -= 10;
        });
    }

    // --------- Función principal ---------
    global.generarPdfFirmado = async function (db, id, data) {
        const base64 = await FE.leerPdfBase64(db, 'auditorias', id, data);
        const pdfDoc = await PDFLib.PDFDocument.load(FE.base64ABytes(base64), { ignoreEncryption: true });
        const fuentes = {
            bold: await pdfDoc.embedFont(PDFLib.StandardFonts.HelveticaBold),
            normal: await pdfDoc.embedFont(PDFLib.StandardFonts.Helvetica),
            mono: await pdfDoc.embedFont(PDFLib.StandardFonts.Courier)
        };
        const firmantes = FE.firmantesDe(data);
        const firmados = firmantes.filter((f) => f.firmado);
        const imagenes = {};
        for (const f of firmados) {
            if (f.firmaBase64) {
                try {
                    imagenes[f.n] = await pdfDoc.embedPng(f.firmaBase64);
                } catch (e) {
                    console.warn('Firma ilegible del firmante', f.n, e);
                }
            }
        }

        const pages = pdfDoc.getPages();
        const modo = data.modoFirma || 'misma_hoja';
        if (modo === 'todas_las_hojas') {
            pages.forEach((p) => dibujarFirmas(p, firmados, imagenes, fuentes, data.posicionFirma));
        } else if (modo === 'hoja_nueva') {
            const anexo = pdfDoc.addPage(A4);
            anexo.drawText('ANEXO DE FIRMA', { x: 50, y: anexo.getSize().height - 60, size: 14, font: fuentes.bold });
            anexo.drawText(txt(`Documento original: ${data.nombreArchivo || 'Documento'}`), { x: 50, y: anexo.getSize().height - 80, size: 9, font: fuentes.normal });
            dibujarFirmas(anexo, firmados, imagenes, fuentes, data.posicionFirma);
        } else {
            dibujarFirmas(pages[pages.length - 1], firmados, imagenes, fuentes, data.posicionFirma);
        }

        await agregarConstancia(pdfDoc, data, firmantes, imagenes, fuentes);

        pdfDoc.setTitle(txt(`${data.nombreArchivo || 'Documento'} - Firmado`));
        pdfDoc.setProducer('FirmaExpress Pro');
        pdfDoc.setCreator('FirmaExpress Pro - MatIAs Soluciones Inteligentes');
        return pdfDoc.save();
    };

    global.FE_PDF = { txt, envolver, distribucionFirmas };
})(window);
