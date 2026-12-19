const fs = require('fs');
const path = require('path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const firebase = require('firebase/compat/app');
require('firebase/compat/firestore');
const FV = firebase.firestore.FieldValue;

const HASH = 'a'.repeat(64);
const PNG = 'data:image/png;base64,' + 'A'.repeat(200);
let ok = 0, bad = 0;
async function t(nombre, p) {
  try { await p; ok++; console.log('  OK  ', nombre); }
  catch (e) { bad++; console.log('  FAIL', nombre, '->', e.message); }
}

(async () => {
  const env = await initializeTestEnvironment({
    projectId: 'firmaexpress-pro',
    firestore: { rules: fs.readFileSync(path.join(__dirname, '../firestore.rules'), 'utf8'), host: '127.0.0.1', port: Number(process.env.FIRESTORE_PORT || 8085) }
  });
  const tenant = env.authenticatedContext('empresaA', { email: 'a@x.com' }).firestore();
  const otro = env.authenticatedContext('empresaB', { email: 'b@x.com' }).firestore();
  const admin = env.authenticatedContext('adminUid', { email: 'matias@firmaexpress.com' }).firestore();
  const anon = env.unauthenticatedContext().firestore();

  const nuevoDoc = (extra = {}) => ({
    tenantId: 'empresaA', estado: 'Pendiente', nombreArchivo: 'contrato.pdf', empresaNombre: 'Empresa A',
    modoFirma: 'misma_hoja', posicionFirma: 'abajo_derecha', partesTotal: 2, hashOriginal: HASH,
    firmantesTotal: 1, firmadosCount: 0, firmantes: {}, fechaCreacion: FV.serverTimestamp(), ...extra
  });
  const entrada = (extra = {}) => ({ nombre: 'Juan Perez', dni: '30123456', firmaBase64: PNG, hashVerificado: HASH,
    conformidad: true, evidencia: { ip: '1.2.3.4', dispositivo: 'Android · Chrome' }, fecha: FV.serverTimestamp(), ...extra });

  async function firmar(db, id, n, total, prev, opts = {}) {
    const ref = db.collection('auditorias').doc(id);
    const b = db.batch();
    const upd = { [`firmantes.${n}`]: entrada(opts.entrada), firmadosCount: prev + 1, ...(opts.upd || {}) };
    if (prev + 1 >= total) {
      upd.estado = 'Firmado';
      upd.fechaFirma = FV.serverTimestamp();
      if (opts.codigo !== null) {
        const codigo = opts.codigo || 'ABCD2345';
        upd.codigoVerificacion = codigo;
        if (!opts.sinVerif) {
          b.set(db.collection('verificaciones').doc(codigo), {
            auditId: id, nombreArchivo: 'contrato.pdf', empresaNombre: opts.empresaNombre || 'Empresa A',
            firmantes: [{ n: 1, nombre: 'Juan Pe***', dni: '*****456' }], cantidadFirmantes: total,
            hashOriginal: opts.hash === undefined ? HASH : opts.hash, fechaFirma: FV.serverTimestamp(), estado: 'Firmado'
          });
        }
      }
    }
    b.update(ref, upd);
    return b.commit();
  }

  console.log('--- Alta y partes');
  await t('tenant crea documento', tenant.collection('auditorias').doc('d1').set(nuevoDoc()));
  await t('otra empresa NO crea doc a nombre ajeno', assertFails(otro.collection('auditorias').doc('dx').set(nuevoDoc())));
  await t('tenant NO crea doc ya Firmado', assertFails(tenant.collection('auditorias').doc('dy').set(nuevoDoc({ estado: 'Firmado' }))));
  await t('tenant NO crea doc con firma precargada', assertFails(tenant.collection('auditorias').doc('dz').set(nuevoDoc({ firmantes: { '1': {} } }))));
  await t('tenant NO crea doc sin PDF', assertFails(tenant.collection('auditorias').doc('dw').set(nuevoDoc({ partesTotal: 0 }))));
  await t('tenant sube parte 0', assertSucceeds(tenant.collection('auditorias').doc('d1').collection('partes').doc('0').set({ n: 0, data: 'JVBER' })));
  await t('tenant sube parte 1', assertSucceeds(tenant.collection('auditorias').doc('d1').collection('partes').doc('1').set({ n: 1, data: 'xyz' })));
  await t('tenant NO sube parte 2 (fuera de partesTotal)', assertFails(tenant.collection('auditorias').doc('d1').collection('partes').doc('2').set({ n: 2, data: 'x' })));
  await t('tenant NO pisa parte 0 (cambiar PDF)', assertFails(tenant.collection('auditorias').doc('d1').collection('partes').doc('0').set({ n: 0, data: 'OTRO' })));
  await t('otra empresa NO sube partes', assertFails(otro.collection('auditorias').doc('d1').collection('partes').doc('1').set({ n: 1, data: 'x' })));
  await t('alta + partes en el mismo batch', (async () => {
    const b = tenant.batch();
    b.set(tenant.collection('auditorias').doc('d2'), nuevoDoc({ partesTotal: 1 }));
    b.set(tenant.collection('auditorias').doc('d2').collection('partes').doc('0'), { n: 0, data: 'abc' });
    return assertSucceeds(b.commit());
  })());
  await t('parte > 750 KB rechazada', assertFails(tenant.collection('auditorias').doc('d2').collection('partes').doc('0').set({ n: 0, data: 'x'.repeat(760000) })));

  console.log('--- Lecturas');
  await t('anónimo lee doc Pendiente', assertSucceeds(anon.collection('auditorias').doc('d1').get()));
  await t('anónimo lee partes de doc Pendiente', assertSucceeds(anon.collection('auditorias').doc('d1').collection('partes').doc('0').get()));
  await t('anónimo NO lista auditorias', assertFails(anon.collection('auditorias').get()));
  await t('otra empresa NO consulta docs ajenos', assertFails(otro.collection('auditorias').where('tenantId', '==', 'empresaA').get()));
  await t('tenant consulta sus docs', assertSucceeds(tenant.collection('auditorias').where('tenantId', '==', 'empresaA').get()));

  console.log('--- Edición de la empresa');
  await t('tenant NO cambia hashOriginal', assertFails(tenant.collection('auditorias').doc('d1').update({ hashOriginal: 'b'.repeat(64) })));
  await t('tenant NO cambia partesTotal', assertFails(tenant.collection('auditorias').doc('d1').update({ partesTotal: 3 })));
  await t('tenant actualiza telefonos (Pendiente)', assertSucceeds(tenant.collection('auditorias').doc('d1').update({ telefonos: ['261'] })));
  // Así escribe el panel (fase 3): mapas por número de firmante con notación de puntos
  await t('tenant guarda telefonos.2 y ultimoRecordatorio.2 (mapas)', assertSucceeds(tenant.collection('auditorias').doc('d1').update({
    'telefonos.2': '5492615551234', 'ultimoRecordatorio.2': firebase.firestore.FieldValue.serverTimestamp() })));
  await t('tenant actualiza solo ultimoRecordatorio.1', assertSucceeds(tenant.collection('auditorias').doc('d1').update({
    'ultimoRecordatorio.1': firebase.firestore.FieldValue.serverTimestamp() })));
  await t('tenant NO cuela estado junto con telefonos.N', assertFails(tenant.collection('auditorias').doc('d1').update({
    'telefonos.1': '549261', estado: 'Firmado' })));
  await t('otra empresa NO escribe telefonos.N', assertFails(otro.collection('auditorias').doc('d1').update({ 'telefonos.1': '549261' })));

  console.log('--- Firma (1 firmante)');
  await t('anónimo NO firma cambiando el PDF', assertFails(firmar(anon, 'd1', 1, 1, 0, { upd: { partesTotal: 1 } })));
  await t('anónimo NO firma con hash distinto', assertFails(firmar(anon, 'd1', 1, 1, 0, { entrada: { hashVerificado: 'c'.repeat(64) } })));
  await t('anónimo NO firma sin verificación', assertFails(firmar(anon, 'd1', 1, 1, 0, { sinVerif: true })));
  await t('anónimo NO firma sin código', assertFails(firmar(anon, 'd1', 1, 1, 0, { codigo: null })));
  await t('anónimo NO firma con conformidad false', assertFails(firmar(anon, 'd1', 1, 1, 0, { entrada: { conformidad: false } })));
  await t('anónimo NO firma con campos extra', assertFails(firmar(anon, 'd1', 1, 1, 0, { entrada: { colado: 1 } })));
  await t('anónimo NO firma como firmante 2 de 1', assertFails(firmar(anon, 'd1', 2, 1, 0)));
  await t('verificación con empresa falsa rechazada', assertFails(firmar(anon, 'd1', 1, 1, 0, { empresaNombre: 'Truchada' })));
  await t('anónimo firma OK (batch con verificación)', assertSucceeds(firmar(anon, 'd1', 1, 1, 0)));

  console.log('--- Después de firmado');
  await t('anónimo NO lee doc Firmado', assertFails(anon.collection('auditorias').doc('d1').get()));
  await t('anónimo NO lee partes de doc Firmado', assertFails(anon.collection('auditorias').doc('d1').collection('partes').doc('0').get()));
  await t('anónimo NO vuelve a firmar', assertFails(firmar(anon, 'd1', 1, 1, 0, { codigo: 'ZZZZ2345' })));
  await t('tenant NO modifica doc Firmado', assertFails(tenant.collection('auditorias').doc('d1').update({ telefonos: ['x'] })));
  await t('tenant NO agrega partes a doc Firmado', assertFails(tenant.collection('auditorias').doc('d1').collection('partes').doc('1').set({ n: 1, data: 'x' })));
  await t('tenant lee doc Firmado y partes', assertSucceeds(Promise.all([
    tenant.collection('auditorias').doc('d1').get(), tenant.collection('auditorias').doc('d1').collection('partes').doc('0').get()])));
  await t('verificación pública: get', assertSucceeds(anon.collection('verificaciones').doc('ABCD2345').get()));
  await t('verificación pública: NO list', assertFails(anon.collection('verificaciones').get()));
  await t('verificación: NO update anónimo', assertFails(anon.collection('verificaciones').doc('ABCD2345').update({ estado: 'X' })));
  await t('verificación: NO update tenant', assertFails(tenant.collection('verificaciones').doc('ABCD2345').update({ estado: 'X' })));
  await t('verificación falsa suelta NO se crea', assertFails(anon.collection('verificaciones').doc('QQQQ2345').set({ auditId: 'd2', estado: 'Firmado', firmantes: [], fechaFirma: FV.serverTimestamp() })));
  await t('tenant borra partes + doc en un batch', (async () => {
    const b = tenant.batch();
    b.delete(tenant.collection('auditorias').doc('d1').collection('partes').doc('0'));
    b.delete(tenant.collection('auditorias').doc('d1').collection('partes').doc('1'));
    b.delete(tenant.collection('auditorias').doc('d1'));
    return assertSucceeds(b.commit());
  })());
  await t('super admin borra verificación', assertSucceeds(admin.collection('verificaciones').doc('ABCD2345').delete()));

  console.log('--- Varios firmantes');
  await t('alta con 2 firmantes', assertSucceeds(tenant.collection('auditorias').doc('m1').set(nuevoDoc({ firmantesTotal: 2, firmantesNombres: ['Ana', 'Beto'], partesTotal: 0, pdfBase64: 'data:application/pdf;base64,JVBER' }))));
  await t('firmante 1 de 2 (queda Pendiente)', assertSucceeds(firmar(anon, 'm1', 1, 2, 0)));
  await t('firmante 1 NO firma de nuevo', assertFails(anon.collection('auditorias').doc('m1').update({ 'firmantes.1': entrada({ nombre: 'Otro Nombre' }), firmadosCount: 2 })));
  await t('firmante 2 NO completa sin verificación', assertFails(firmar(anon, 'm1', 2, 2, 1, { sinVerif: true, codigo: 'MMMM2345' })));
  await t('firmante 2 de 2 completa', assertSucceeds(firmar(anon, 'm1', 2, 2, 1, { codigo: 'MMMM2345' })));

  console.log('--- Documento viejo (pdfBase64 directo, sin campos nuevos)');
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection('auditorias').doc('old1').set({ tenantId: 'empresaA', estado: 'Pendiente', nombreArchivo: 'viejo.pdf',
      pdfBase64: 'data:application/pdf;base64,JVBER', modoFirma: 'misma_hoja', firmaBase64: null });
  });
  await t('anónimo lee doc viejo', assertSucceeds(anon.collection('auditorias').doc('old1').get()));
  await t('anónimo firma doc viejo', assertSucceeds((async () => {
    const b = anon.batch();
    b.set(anon.collection('verificaciones').doc('OLDD2345'), { auditId: 'old1', nombreArchivo: 'viejo.pdf', empresaNombre: '',
      firmantes: [{ n: 1, nombre: 'Juan Pe***', dni: '***456' }], cantidadFirmantes: 1, hashOriginal: null, fechaFirma: FV.serverTimestamp(), estado: 'Firmado' });
    b.update(anon.collection('auditorias').doc('old1'), { 'firmantes.1': entrada({ hashVerificado: 'd'.repeat(64) }), firmadosCount: 1,
      estado: 'Firmado', fechaFirma: FV.serverTimestamp(), codigoVerificacion: 'OLDD2345' });
    return b.commit();
  })()));

  console.log('--- Transacción como firmar.js');
  await t('alta d3', tenant.collection('auditorias').doc('d3').set(nuevoDoc({ partesTotal: 0, pdfBase64: 'JVBER' })));
  await t('firma por transacción', assertSucceeds(anon.runTransaction(async (tx) => {
    const ref = anon.collection('auditorias').doc('d3');
    const s = await tx.get(ref);
    const vr = anon.collection('verificaciones').doc('TTTT2345');
    const ex = await tx.get(vr);
    if (ex.exists) throw new Error('existe');
    tx.set(vr, { auditId: 'd3', nombreArchivo: 'contrato.pdf', empresaNombre: 'Empresa A', firmantes: [{ n: 1, nombre: 'J P***', dni: '***456' }],
      cantidadFirmantes: 1, hashOriginal: HASH, fechaFirma: FV.serverTimestamp(), estado: 'Firmado' });
    tx.update(ref, { 'firmantes.1': entrada(), firmadosCount: (s.data().firmadosCount || 0) + 1, estado: 'Firmado', fechaFirma: FV.serverTimestamp(), codigoVerificacion: 'TTTT2345' });
  })));

  console.log('--- Tamaños reales (firma 120 KB, evidencia completa)');
  await t('alta d4', tenant.collection('auditorias').doc('d4').set(nuevoDoc({ partesTotal: 0, pdfBase64: 'JVBER' })));
  const evid = { ip: '200.1.2.3', ipFuente: 'x-forwarded-for', userAgent: 'Mozilla/5.0 '.repeat(30), dispositivo: 'Android · Chrome', pais: 'AR', region: 'M',
    ciudad: 'Mendoza', horaServidor: new Date().toISOString(), horaDispositivo: new Date().toISOString(), zonaHoraria: 'America/Argentina/Mendoza',
    idioma: 'es-AR', pantalla: '360x800', gps: { lat: -32.9, lng: -68.8, precision: 20 }, gpsEstado: 'aceptado', evidenciaServidor: true };
  await t('firma con tamaños reales', assertSucceeds(firmar(anon, 'd4', 1, 1, 0, { codigo: 'RRRR2345', entrada: { firmaBase64: 'data:image/png;base64,' + 'Q'.repeat(120000), evidencia: evid } })));

  console.log('--- Empresas');
  await t('tenant lee su empresa', assertSucceeds(tenant.collection('empresas').doc('empresaA').get()));
  await t('tenant NO lee otra empresa', assertFails(tenant.collection('empresas').doc('empresaB').get()));
  await t('tenant NO edita su empresa', assertFails(tenant.collection('empresas').doc('empresaA').set({ nombre: 'x' })));

  console.log(`\nResultado: ${ok} OK, ${bad} FAIL`);
  await env.cleanup();
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
