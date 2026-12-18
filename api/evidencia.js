// FirmaExpress Pro - Evidencia del firmante (Vercel Serverless Function, sin dependencias)
// Devuelve la IP pública, el user-agent, el país/ciudad aproximados (headers de Vercel)
// y la hora del servidor en ISO. No guarda nada: solo responde al navegador del firmante.

function primerIp(valor) {
    if (!valor) return null;
    const ip = String(valor).split(',')[0].trim();
    return ip || null;
}

function decodificar(valor) {
    if (!valor) return null;
    try {
        return decodeURIComponent(String(valor));
    } catch (e) {
        return String(valor);
    }
}

module.exports = (req, res) => {
    const h = req.headers || {};
    const ipForwarded = primerIp(h['x-forwarded-for']);
    const ipReal = primerIp(h['x-real-ip']);
    const ip = ipForwarded || ipReal || (req.socket && req.socket.remoteAddress) || null;

    const body = {
        ip,
        ipFuente: ipForwarded ? 'x-forwarded-for' : (ipReal ? 'x-real-ip' : (ip ? 'socket' : null)),
        userAgent: h['user-agent'] || null,
        pais: h['x-vercel-ip-country'] || null,
        region: decodificar(h['x-vercel-ip-country-region']),
        ciudad: decodificar(h['x-vercel-ip-city']),
        horaServidor: new Date().toISOString()
    };

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.statusCode = 200;
    res.end(JSON.stringify(body));
};
