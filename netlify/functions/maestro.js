/**
 * maestro.js — perfil público de un maestro: /maestro/<slug>/
 * (reescrito desde netlify.toml con status 200).
 *
 * Reglas de honestidad:
 *  - Solo se publica si providers.profile_public = true (consentimiento).
 *  - Solo se cuentan reseñas con status = aprobada y job_done = si.
 *  - Sin reseñas aprobadas: la página existe pero con noindex y sin puntuación.
 *  - AggregateRating / Review solo se emiten con datos reales aprobados.
 *  - La insignia SEC solo aparece si sec_verified fue marcado a mano tras
 *    comprobar el registro en sec.cl. Nunca se publica teléfono ni email.
 */
const { airtableList, SITE, SLUG_RE, esc, shortName } = require('./_shared');

const SERVICE_LABEL = { gasfiter: 'Gasfiter', electricista: 'Electricista', cerrajero: 'Cerrajero' };
const COMMUNE_SLUG = {
  'Las Condes': 'las-condes', 'Ñuñoa': 'nunoa', 'Providencia': 'providencia', 'La Florida': 'la-florida',
  'Maipú': 'maipu', 'Puente Alto': 'puente-alto', 'Santiago Centro': 'santiago-centro', 'Macul': 'macul',
  'Recoleta': 'recoleta', 'Peñalolén': 'penalolen', 'San Miguel': 'san-miguel', 'Vitacura': 'vitacura',
  'La Reina': 'la-reina', 'Lo Barnechea': 'lo-barnechea', 'Estación Central': 'estacion-central',
};

const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);

function page({ status, headExtra, body }) {
  return {
    statusCode: status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300, s-maxage=3600' },
    body: `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="icon" type="image/svg+xml" href="/favicon.svg"><link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png"><link rel="shortcut icon" href="/favicon.ico"><link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
<meta property="og:locale" content="es_CL"><meta property="og:site_name" content="Maestros del Hogar"><meta property="og:image" content="${SITE}/og-image.svg">
<link rel="stylesheet" href="/css/styles.css?v=2">${headExtra}</head>
<body class="page-solid-header"><header class="site-header" id="site-header"><div class="header-inner"><a href="/" class="logo">Maestros del <span>Hogar</span></a>
<nav aria-label="Navegación principal"><ul class="nav-links"><li><a href="/gasfiter/">Gasfiter</a></li><li><a href="/electricista/">Electricista</a></li><li><a href="/cerrajero/">Cerrajero</a></li><li><a href="/proveedores/" class="nav-cta">Soy proveedor</a></li></ul></nav>
<button class="hamburger" id="hamburger" aria-label="Abrir menú" aria-expanded="false"><span></span><span></span><span></span></button></div></header>
<div class="mobile-menu" id="mobile-menu" aria-hidden="true"><a href="/gasfiter/">Gasfiter</a><a href="/electricista/">Electricista</a><a href="/cerrajero/">Cerrajero</a><a href="/blog/">Blog</a><a href="/proveedores/" class="mob-cta">Soy proveedor →</a></div>
<main style="padding-top:88px"><div style="max-width:760px;margin:0 auto;padding:48px 24px 64px">${body}</div></main>
<footer class="site-footer"><div class="footer-inner"><div class="footer-bottom"><span>© 2026 Maestros del Hogar — Santiago, Chile</span><span><a href="/terminos/">Términos</a> · <a href="/privacidad/">Privacidad</a></span></div></div></footer>
<script src="/js/main.js?v=2"></script></body></html>`,
  };
}

const notFound = () => page({
  status: 404,
  headExtra: '<title>Perfil no encontrado — Maestros del Hogar</title><meta name="robots" content="noindex">',
  body: '<h1 style="font-size:26px;font-weight:800;margin-bottom:12px">Perfil no encontrado</h1><p style="color:var(--text-md)">Este perfil no existe o no está disponible. <a href="/">Volver al inicio</a>.</p>',
});

exports.handler = async (event) => {
  const slug = ((event.queryStringParameters || {}).slug || '').toLowerCase();
  if (!SLUG_RE.test(slug)) return notFound();
  try {
    const provs = await airtableList('providers',
      `AND({slug}='${slug}',{profile_public}=1,{active}=1)`,
      ['name', 'service', 'communes', 'sec_verified']);
    if (!provs.length) return notFound();
    const p = provs[0];
    const name = String(p.fields.name || '').trim();
    const service = String(p.fields.service || '').toLowerCase();
    const label = SERVICE_LABEL[service] || 'Técnico';
    const communes = String(p.fields.communes || '').split(',').map((c) => c.trim()).filter(Boolean);

    const rows = await airtableList('reviews',
      `AND({provider_id}='${p.id}',{job_done}='si',OR({status}='aprobada',{status}='recibida'))`,
      ['status', 'rating', 'comment', 'user_name', 'submitted_at', 'commune']);
    const confirmedJobs = rows.length; // trabajos confirmados por el propio cliente
    const approved = rows
      .filter((r) => r.fields.status === 'aprobada' && Number.isInteger(r.fields.rating))
      .sort((a, b) => String(b.fields.submitted_at || '').localeCompare(String(a.fields.submitted_at || '')));
    const count = approved.length;
    const avg = count ? approved.reduce((s, r) => s + r.fields.rating, 0) / count : 0;
    const avgTxt = avg.toFixed(1).replace('.', ',');

    const url = `${SITE}/maestro/${slug}/`;
    const title = `${name} — ${label} en Santiago${count ? ` (${avgTxt}/5)` : ''}`.slice(0, 70);
    const desc = count
      ? `${label} en ${communes.slice(0, 3).join(', ') || 'Santiago'}. ${count} ${count === 1 ? 'reseña verificada' : 'reseñas verificadas'} de trabajos realizados, promedio ${avgTxt}/5.`
      : `${label} en ${communes.slice(0, 3).join(', ') || 'Santiago'}. Pide presupuesto gratis a través de Maestros del Hogar.`;

    // JSON-LD solo con datos reales y aprobados
    const ld = {
      '@context': 'https://schema.org', '@type': 'ProfessionalService', name, url,
      description: desc, areaServed: communes.map((c) => ({ '@type': 'AdministrativeArea', name: `${c}, Santiago, Chile` })),
    };
    if (count) {
      ld.aggregateRating = { '@type': 'AggregateRating', ratingValue: Number(avg.toFixed(1)), reviewCount: count, bestRating: 5, worstRating: 1 };
      ld.review = approved.slice(0, 10).map((r) => ({
        '@type': 'Review',
        author: { '@type': 'Person', name: shortName(r.fields.user_name) },
        reviewRating: { '@type': 'Rating', ratingValue: r.fields.rating, bestRating: 5, worstRating: 1 },
        ...(r.fields.comment ? { reviewBody: r.fields.comment } : {}),
        ...(r.fields.submitted_at ? { datePublished: String(r.fields.submitted_at).slice(0, 10) } : {}),
      }));
    }

    const headExtra = `<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<meta name="robots" content="${count ? 'index, follow' : 'noindex, follow'}"><link rel="canonical" href="${url}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:type" content="profile">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;

    const hubLink = SERVICE_LABEL[service] ? `/${service}/` : '/';
    const communeLinks = communes.map((c) => COMMUNE_SLUG[c]
      ? `<a href="/${esc(service)}/${COMMUNE_SLUG[c]}/" style="color:var(--orange)">${esc(c)}</a>` : esc(c)).join(' · ');

    const badges = [
      confirmedJobs ? `<span class="hero-badge orange" style="background:#FFF4EC;color:#C2410C;border:1px solid #FDBA74">✓ ${confirmedJobs} ${confirmedJobs === 1 ? 'trabajo confirmado' : 'trabajos confirmados'} por clientes</span>` : '',
      p.fields.sec_verified ? '<span class="hero-badge" style="background:#EFF6FF;color:#1D4ED8;border:1px solid #BFDBFE">✓ Registro SEC comprobado en sec.cl</span>' : '',
    ].filter(Boolean).join(' ');

    const ratingBlock = count
      ? `<div style="display:flex;align-items:center;gap:12px;margin:14px 0"><span style="font-size:32px;font-weight:800">${avgTxt}</span><div><div style="color:#F59E0B;font-size:20px;letter-spacing:2px">${stars(Math.round(avg))}</div><div style="font-size:13px;color:var(--text-lt)">${count} ${count === 1 ? 'reseña' : 'reseñas'} de clientes</div></div></div>`
      : '<p style="font-size:14px;color:var(--text-lt);margin:14px 0">Aún no tiene reseñas. Solo publicamos opiniones de trabajos realizados, enviadas por los propios clientes y revisadas antes de publicarse.</p>';

    const reviewsHtml = approved.map((r) => `<article style="border:1px solid var(--gray-mid);border-radius:12px;padding:16px 18px;background:#fff">
<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><strong>${esc(shortName(r.fields.user_name))}</strong><span style="color:#F59E0B;letter-spacing:1px" aria-label="${r.fields.rating} de 5">${stars(r.fields.rating)}</span></div>
${r.fields.comment ? `<p style="margin:8px 0 0;font-size:14.5px;line-height:1.65;color:var(--text-md)">${esc(r.fields.comment)}</p>` : ''}
<div style="margin-top:8px;font-size:12px;color:var(--text-lt)">Trabajo confirmado por el cliente${r.fields.commune ? ' · ' + esc(r.fields.commune) : ''}${r.fields.submitted_at ? ' · ' + esc(String(r.fields.submitted_at).slice(0, 10)) : ''}</div></article>`).join('');

    const body = `<nav style="font-size:13px;color:var(--text-lt);margin-bottom:18px"><a href="/">Inicio</a> › <a href="${hubLink}">${esc(label)}</a> › ${esc(name)}</nav>
<h1 style="font-size:clamp(26px,4vw,36px);font-weight:800;letter-spacing:-.5px;margin-bottom:4px">${esc(name)}</h1>
<p style="font-size:16px;color:var(--text-md);margin-bottom:8px">${esc(label)} en Santiago</p>
${ratingBlock}
<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:22px">${badges}</div>
<p style="font-size:14.5px;line-height:1.7;color:var(--text-md);margin-bottom:6px"><strong>Comunas:</strong> ${communeLinks || 'Santiago'}</p>
<p style="font-size:13px;color:var(--text-lt);margin-bottom:26px">Maestros del Hogar es un directorio: no certificamos a los técnicos. Pide siempre presupuesto antes y, para gas o electricidad, comprueba el registro vigente en <a href="https://www.sec.cl" rel="nofollow noopener" target="_blank">sec.cl</a>.</p>
<a href="${hubLink}#contacto" class="btn-primary">Pedir presupuesto gratis →</a>
${count ? `<h2 style="font-size:20px;font-weight:700;margin:40px 0 14px">Reseñas de clientes</h2><div style="display:flex;flex-direction:column;gap:12px">${reviewsHtml}</div>` : ''}`;

    return page({ status: 200, headExtra, body });
  } catch (e) {
    console.error('[maestro]', e.message);
    return { statusCode: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: 'Error temporal. Intenta de nuevo en unos minutos.' };
  }
};
