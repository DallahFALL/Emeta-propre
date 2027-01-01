const crypto = require('crypto');
const headers = $input.first().json.headers || {};
const body = $input.first().json.body || $input.first().json || {};
const expected = String($env.TELEGRAM_09B_SECRET || '');
const received = String(headers['x-telegram-bot-api-secret-token'] || headers['X-Telegram-Bot-Api-Secret-Token'] || '');

const bufA = Buffer.from(expected, 'utf8');
const bufB = Buffer.from(received, 'utf8');
if (!expected || bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
  throw new Error('Unauthorized Telegram webhook');
}

const cq = body.callback_query;
if (!cq) return [];

const ownerEnv = String($env.TELEGRAM_OWNER_USER_ID || '');
const chatEnv = String($env.TELEGRAM_DESK_CHAT_ID || '');
const ownerOk = Boolean(ownerEnv && String(cq.from?.id) === ownerEnv);
const chatOk = Boolean(chatEnv && String(cq.message?.chat?.id) === chatEnv);
if (!ownerOk || !chatOk) {
  return [{ json: { authorized: false, callback_query_id: cq.id, toast: 'Acc\u00e8s r\u00e9serv\u00e9 au Desk Ex\u00e9cutif.' } }];
}

const parts = String(cq.data || '').split(':');
if (parts.length !== 3 || parts[0] !== 'e09b' || !['acc', 'res', 'cal'].includes(parts[1])) return [];

return [{
  json: {
    authorized: true,
    callback_query_id: cq.id,
    chat_id: cq.message.chat.id,
    message_id: cq.message.message_id,
    original_text: cq.message.text || '',
    action: parts[1],
    Expert_ID: parts[2],
    decided_at: new Date().toISOString()
  }
}];