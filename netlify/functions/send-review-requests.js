/**
 * send-review-requests.js — función programada (diaria, ver netlify.toml).
 * Envía el email de "¿cómo te fue?" a clientes con email cuyo lead fue
 * asignado hace 3 días o más. Cambia status pendiente → solicitada.
 * Los clientes sin email no reciben nada: el link (campo review_url) puede
 * enviarse manualmente por WhatsApp desde Airtable.
 */
const { airtableList, airtableUpdate, sendEmail, SITE, esc, json } = require('./_shared');

const DAYS_WAIT = 3;
const MAX_PER_RUN = 40;

function tpl(name, provider, service, url) {
  const first = esc((name || '').split(/\s+/)[0] || 'Hola');
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1f2937">
  <h2 style="font-size:20px;margin:0 0 12px">¿Cómo te fue con tu ${esc(service.toLowerCase())}?</h2>
  <p style="font-size:15px;line-height:1.6">Hola ${first}, hace unos días enviamos tu solicitud a <strong>${esc(provider)}</strong>.
  Cuéntanos si el trabajo se realizó y cómo fue la experiencia: toma menos de un minuto y ayuda a otros vecinos a elegir.</p>
  <p style="margin:22px 0"><a href="${esc(url)}" style="background:#E8590C;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:700;font-size:15px">Dejar mi opinión</a></p>
  <p style="font-size:13px;color:#6b7280;line-height:1.5">Si el trabajo aún no se hizo o no lo contrataste, también puedes avisarnos en el mismo link. Solo publicamos opiniones de trabajos realizados, después de revisarlas.</p>
</div>`;
}

exports.handler = async () => {
  try {
    const rows = await airtableList('reviews',
      `AND({status}='pendiente',{user_email}!='',IS_BEFORE(CREATED_TIME(),DATEADD(NOW(),-${DAYS_WAIT},'days')))`,
      ['token', 'user_name', 'user_email', 'provider_name', 'service']);
    let sent = 0;
    for (const r of rows.slice(0, MAX_PER_RUN)) {
      const f = r.fields;
      try {
        await sendEmail(f.user_email, `¿Cómo te fue con ${f.provider_name}? — Maestros del Hogar`,
          tpl(f.user_name, f.provider_name || 'el técnico', f.service || 'servicio', `${SITE}/resena/?t=${f.token}`));
        await airtableUpdate('reviews', r.id, { status: 'solicitada' });
        sent++;
      } catch (e) { console.error('[review-requests] fallo con', r.id, e.message); }
    }
    console.log(`[review-requests] candidatos=${rows.length} enviados=${sent}`);
    return json(200, { candidates: rows.length, sent });
  } catch (e) {
    console.error('[review-requests]', e.message);
    return json(500, { error: e.message });
  }
};
