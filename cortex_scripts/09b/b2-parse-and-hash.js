const crypto = require('crypto');
const item = $input.first();
const body = item.json.body || item.json || {};
const binary = item.binary || {};

const toBool = (v) => ['true', '1', 'on', 'yes'].includes(String(v || '').toLowerCase());
const token = String(body.token || '').trim();
const c85 = toBool(body.consent_85_15);
const csla = toBool(body.consent_sla_2h);
const cnda = toBool(body.consent_nda);

const binKeys = Object.keys(binary);
const audioKey = binKeys.find((k) => /audio|file|media|pitch/i.test(k)) || binKeys[0] || '';
const allowedMime = [
  'audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/mp3', 'audio/wav',
  'audio/ogg', 'audio/x-m4a', 'audio/aac', 'video/webm', 'video/mp4'
];
const extMap = {
  'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a',
  'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav',
  'audio/ogg': 'ogg', 'audio/aac': 'aac', 'video/webm': 'webm', 'video/mp4': 'mp4'
};

let err = '';
let mimeClean = '';
let ext = 'webm';
let sizeBytes = 0;

if (!token || token.length < 20) err = 'invalid_token';
else if (!c85 || !csla || !cnda) err = 'missing_consents';
else if (!audioKey) err = 'missing_audio';
else {
  mimeClean = String(binary[audioKey].mimeType || '').split(';')[0].trim().toLowerCase();
  const buf = await this.helpers.getBinaryDataBuffer(0, audioKey);
  sizeBytes = buf.length;
  if (!allowedMime.includes(mimeClean)) err = 'invalid_mime';
  else if (sizeBytes === 0 || sizeBytes > 15 * 1024 * 1024) err = 'file_too_large';
  ext = extMap[mimeClean] || 'webm';
}

return [{
  json: {
    input_ok: !err,
    error: err,
    token_hash: token ? crypto.createHash('sha256').update(token).digest('hex') : 'INVALID',
    texte: String(body.texte || '').trim().slice(0, 2000),
    timezone: String(body.timezone || '').trim().slice(0, 80),
    consent_85_15: c85,
    consent_sla_2h: csla,
    consent_nda: cnda,
    audio_key_in: audioKey,
    mime_clean: mimeClean,
    ext,
    size_bytes: sizeBytes
  },
  binary: audioKey ? { audio: binary[audioKey] } : {}
}];