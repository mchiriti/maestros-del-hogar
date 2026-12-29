/**
 * submit-review.js — POST /.netlify/functions/submit-review
 * Body JSON: { token, job_done: 'si'|'no'|'aun_no', rating?: 1-5, comment?, website? (honeypot) }
 *
 * - Un token = una sola respuesta (solo si el estado es pendiente/solicitada).
 * - La reseña queda en estado "recibida": NO es pública hasta que el admin
 *   la cambie a "aprobada" en Airtable.
 * - Solo se acepta puntuación si el cliente confirma que el trabajo se realizó.
 */
const { airtableList, airtableUpdate, sendEmail, ADMIN_EMAIL, TOKEN_RE, esc, json } = require('./_shared');

const JOB = ['si', 'no', 'aun_no'];

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'method_not_allowed' });
  let b;
  try { b = JSON.parse(event.body || '{}'); } catch { return json(400, { error: 'bad_json' }); }

  if (b.website) return json(200, { ok: true }); // honeypot: los bots llenan este campo
  const t = String(b.token || '');
  if (!TOKEN_RE.test(t)) return json(400, { error: 'invalid_token' });
  if (!JOB.includes(b.job_done)) return json(400, { error: 'invalid_job_done' });

  const fields = { job_done: b.job_done, submitted_at: new Date().toISOString(), status: 'recibida' };
  if (b.job_done === 'si') {
    const rating = Number(b.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return json(400, { error: 'invalid_rating' });
    fields.rating = rating;
    fields.comment = String(b.comment || '').replace(/\s+/g, ' ').trim().slice(0, 800);
  }

  try {
    const rows = await airtableList('reviews', `{token}='${t}'`, ['status', 'provider_name', 'user_name']);
    if (!rows.length) return json(404, { error: 'not_found' });
    const row = rows[0];
    if (!['pendiente', 'solicitada'].includes(row.fields.status)) return json(409, { error: 'already_submitted' });

    await airtableUpdate('reviews', row.id, fields);

    // Aviso al admin para moderar (no bloquea la respuesta si falla)
    try {
      await sendEmail(ADMIN_EMAIL, `📝 Nueva reseña por moderar — ${row.fields.provider_name || ''}`,
        `<p>Hay una reseña nueva (${esc(fields.job_done === 'si' ? fields.rating + '/5' : 'trabajo: ' + fields.job_done)}) ` +
        `para <strong>${esc(row.fields.provider_name)}</strong>.</p>` +
        (fields.comment ? `<p>“${esc(fields.comment)}”</p>` : '') +
        `<p>Para publicarla, cambia <em>status</em> a <strong>aprobada</strong> en la tabla <em>reviews</em> de Airtable.</p>`);
    } catch (e) { console.warn('[submit-review] aviso admin falló:', e.message); }

    return json(200, { ok: true });
  } catch (e) {
    console.error('[submit-review]', e.message);
    return json(500, { error: 'server_error' });
  }
};
