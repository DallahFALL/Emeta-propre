const crypto = require('crypto');
const q = $input.first().json.query || {};
const id = String(q.id || '').trim();
const exp = Number(q.exp || 0);
const sig = String(q.sig || '').trim();
const secret = String($env.MEDIA_SIGNING_SECRET || $env.INTERNAL_09B_KEY || '');
if (!secret) throw new Error('Missing MEDIA_SIGNING_SECRET or INTERNAL_09B_KEY');

const expected = crypto.createHmac('sha256', secret).update(`${id}:${exp}`).digest('hex');
const bufA = Buffer.from(sig, 'utf8');
const bufB = Buffer.from(expected, 'utf8');
const valid = Boolean(id && exp > Math.floor(Date.now() / 1000) && bufA.length > 0 && bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB));

return [{ json: { valid, Expert_ID: id } }];