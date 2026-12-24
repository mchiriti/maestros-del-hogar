/**
 * sitemap-maestros.js — /sitemap-maestros.xml
 * Lista solo perfiles públicos con al menos una reseña aprobada
 * (los demás llevan noindex y no deben estar en el sitemap).
 */
const { airtableList, SITE, SLUG_RE, esc } = require('./_shared');

exports.handler = async () => {
  try {
    const reviews = await airtableList('reviews', `AND({status}='aprobada',{job_done}='si')`, ['provider_id', 'submitted_at']);
    const last = {};
    reviews.forEach((r) => {
      const id = r.fields.provider_id; const d = String(r.fields.submitted_at || '').slice(0, 10);
      if (id && (!last[id] || d > last[id])) last[id] = d;
    });
    const provs = await airtableList('providers', `AND({profile_public}=1,{active}=1)`, ['slug']);
    const urls = provs.filter((p) => last[p.id] && SLUG_RE.test(p.fields.slug || ''))
      .map((p) => `<url><loc>${esc(`${SITE}/maestro/${p.fields.slug}/`)}</loc>${last[p.id] ? `<lastmod>${last[p.id]}</lastmod>` : ''}</url>`);
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300, s-maxage=3600' },
      body: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`,
    };
  } catch (e) {
    console.error('[sitemap-maestros]', e.message);
    return { statusCode: 500, body: 'error' };
  }
};
