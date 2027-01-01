const crypto = require('crypto');
const t = String($input.first().json.query?.t || '').trim();
if (!t || t.length < 20) {
  return [{ json: { valid_input: false, token_hash: '' } }];
}
return [{
  json: {
    valid_input: true,
    token_hash: crypto.createHash('sha256').update(t).digest('hex')
  }
}];