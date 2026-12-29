/**
 * _shared.js — utilidades compartidas por las funciones de reseñas y perfiles.
 * (El prefijo "_" evita que Netlify lo trate como una función pública.)
 */
const https = require('https');
const crypto = require('crypto');

const {
  AIRTABLE_TOKEN,
  AIRTABLE_BASE_ID,
  RESEND_API_KEY,
  ADMIN_EMAIL = 'contacto@maestrosdelhogar.cl',
  FROM_EMAIL = 'noreply@maestrosdelhogar.cl',
} = process.env;

const SITE = 'https://maestrosdelhogar.cl';

function httpRequest(options, body = null) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch { resolve({ status: res.statusCode, body: data }); }
      });
    });
    req.on('error', reject);
    if (body) req.write(typeof body === 'string' ? body : JSON.stringify(body));
    req.end();
  });
}

function airtableHeaders(extra = {}) {
  return { Authorization: `Bearer ${AIRTABLE_TOKEN}`, ...extra };
}

/** Lee TODOS los registros que cumplan la fórmula (sigue el cursor offset). */
async function airtableList(table, formula, fields = []) {
  const records = [];
  let offset = '';
  do {
    let path = `/v0/${AIRTABLE_BASE_ID}/${encodeURIComponent(table)}?pageSize=100`;
    if (formula) path += `&filterByFormula=${encodeURIComponent(formula)}`;
    fields.forEach((f) => { path += `&fields%5B%5D=${encodeURIComponent(f)}`; });
    if (offset) path += `&offset=${encodeURIComponent(offset)}`;
    const res = await httpRequest({ hostname: 'api.airtable.com', path, method: 'GET', headers: airtableHeaders() });
    if (res.status >= 400 || !res.body || res.body.error) {
      throw new Error(`Airtable list "${table}": ${res.body?.error?.message || 'HTTP ' + res.status}`);
    }
    records.push(...(res.body.records || []));
    offset = res.body.offset || '';
  } while (offset);
  return records;
}

async function airtableWrite(method, table, payload, recordId = '') {
  const body = JSON.stringify(payload);
  const res = await httpRequest({
    hostname: 'api.airtable.com',
    path: `/v0/${AIRTABLE_BASE_ID}/${encodeURIComponent(table)}${recordId ? '/' + recordId : ''}`,
    method,
    headers: airtableHeaders({ 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }),
  }, body);
  if (res.status >= 400 || res.body?.error) {
    throw new Error(`Airtable ${method} "${table}": ${res.body?.error?.message || 'HTTP ' + res.status}`);
  }
  return res.body;
}
const airtableCreate = (table, fields) => airtableWrite('POST', table, { records: [{ fields }] });
const airtableUpdate = (table, id, fields) => airtableWrite('PATCH', table, { fields }, id);

async function sendEmail(to, subject, html) {
  if (!RESEND_API_KEY) { console.warn('[email] RESEND_API_KEY no configurada'); return; }
  const body = JSON.stringify({ from: `Maestros del Hogar <${FROM_EMAIL}>`, to: [to], subject, html });
  const res = await httpRequest({
    hostname: 'api.resend.com', path: '/emails', method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
  }, body);
  if (res.status >= 400) console.error('[email] Resend error', res.status, JSON.stringify(res.body));
}

const newToken = () => crypto.randomBytes(16).toString('hex');
const TOKEN_RE = /^[a-f0-9]{32}$/;
const SLUG_RE = /^[a-z0-9-]{3,80}$/;

function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** "María González Pérez" → "María G." */
function shortName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Cliente';
  const first = parts[0];
  return parts.length > 1 ? `${first} ${parts[1][0].toUpperCase()}.` : first;
}

const json = (statusCode, obj) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  body: JSON.stringify(obj),
});

module.exports = {
  SITE, ADMIN_EMAIL, httpRequest, airtableList, airtableCreate, airtableUpdate,
  sendEmail, newToken, TOKEN_RE, SLUG_RE, esc, shortName, json,
};
