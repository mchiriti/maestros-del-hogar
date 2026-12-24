/**
 * get-review.js — GET /.netlify/functions/get-review?t=TOKEN
 * Devuelve los datos mínimos para mostrar el formulario de reseña.
 */
const { airtableList, TOKEN_RE, json } = require('./_shared');

exports.handler = async (event) => {
  const t = (event.queryStringParameters || {}).t || '';
  if (!TOKEN_RE.test(t)) return json(400, { error: 'invalid_token' });
  try {
    const rows = await airtableList('reviews', `{token}='${t}'`,
      ['provider_name', 'service', 'commune', 'status', 'user_name']);
    if (!rows.length) return json(404, { error: 'not_found' });
    const f = rows[0].fields;
    const open = ['pendiente', 'solicitada'].includes(f.status);
    return json(200, {
      open,
      provider_name: f.provider_name || '',
      service: f.service || '',
      commune: f.commune || '',
    });
  } catch (e) {
    console.error('[get-review]', e.message);
    return json(500, { error: 'server_error' });
  }
};
