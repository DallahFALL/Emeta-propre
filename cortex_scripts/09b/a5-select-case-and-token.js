const crypto = require('crypto');
const expert = $('A2_Get_Expert').first().json.list?.[0];
if (!expert) throw new Error('Expert introuvable dans College_Experts');
const cases = $input.first().json.list || [];

const allowedLangs = ['fr', 'en', 'es', 'ar'];
const rawLang = String(expert.Langue_Preferee || expert.Langues_Travail || 'fr').toLowerCase();
const lang = allowedLangs.find((l) => rawLang.includes(l)) || 'fr';

const zones = String(expert.Zone_Juridique || 'international')
  .toLowerCase()
  .split(',')
  .map((z) => z.trim())
  .filter(Boolean);

const byLang = cases.filter((c) => String(c.Langue || '').toLowerCase() === lang);
const pool = byLang.length ? byLang : cases;
const chosen =
  pool.find((c) => zones.some((z) => String(c.Zone_Cible || '').toLowerCase().includes(z))) ||
  pool.find((c) => String(c.Zone_Cible || '').toLowerCase().includes('international')) ||
  pool[0];

if (!chosen) throw new Error('Aucun MicroCas actif pour le secteur ' + expert.Secteur_Principal);

const rawToken = crypto.randomBytes(32).toString('base64url');
const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
const now = new Date();
const exp = new Date(now.getTime() + 72 * 60 * 60 * 1000);
const url = 'https://e-metalabs.com/entretien.html?t=' + encodeURIComponent(rawToken) + '&lang=' + lang;
const firstName = String(expert.Nom_Complet || '').trim().split(/\s+/)[0] || '';

const tpl = {
  fr: {
    s: 'e-META LABS \u2014 Session de cadrage ex\u00e9cutif (5 min, asynchrone)',
    p: `Bonjour ${firstName},<br><br>Votre profil a \u00e9t\u00e9 pr\u00e9s\u00e9lectionn\u00e9 pour le Coll\u00e8ge des Experts Accr\u00e9dit\u00e9s d'e-META LABS (mod\u00e8le 85/15, lib\u00e9ration par jalon apr\u00e8s recette). Pour respecter votre fuseau horaire, cette \u00e9tape est asynchrone (5 \u00e0 7 min : un micro-cas sectoriel et une capsule audio de 90 s).<br><br><a href="${url}">D\u00e9marrer ma session (lien valide 72h)</a><br><br>Bien cordialement,<br>Desk Ex\u00e9cutif \u2014 e-META LABS`
  },
  en: {
    s: 'e-META LABS \u2014 Executive Scoping Session (5 min, asynchronous)',
    p: `Hello ${firstName},<br><br>Your profile has been shortlisted for the e-META LABS Accredited Experts College (85/15 milestone model released after client sign-off). To respect your time zone, this step is asynchronous (5\u20137 min: one sector micro-case and a 90s audio note).<br><br><a href="${url}">Start my session (valid for 72h)</a><br><br>Best regards,<br>Executive Desk \u2014 e-META LABS`
  },
  es: {
    s: 'e-META LABS \u2014 Sesi\u00f3n de encuadre ejecutivo (5 min, as\u00edncrona)',
    p: `Hola ${firstName},<br><br>Su perfil ha sido preseleccionado para el Colegio de Expertos Acreditados de e-META LABS (modelo 85/15 por hito tras conformidad). Esta etapa es as\u00edncrona (5\u20137 min: un micro-caso sectorial y una nota de audio de 90 s).<br><br><a href="${url}">Iniciar mi sesi\u00f3n (v\u00e1lido 72h)</a><br><br>Atentamente,<br>Desk Ejecutivo \u2014 e-META LABS`
  },
  ar: {
    s: 'e-META LABS \u2014 \u062c\u0644\u0633\u0629 \u062a\u0623\u0637\u064a\u0631 \u062a\u0646\u0641\u064a\u0630\u064a\u0629 (5 \u062f\u0642\u0627\u0626\u0642\u060c \u063a\u064a\u0631 \u0645\u062a\u0632\u0627\u0645\u0646\u0629)',
    p: `<div dir="rtl" style="text-align:right;">\u0645\u0631\u062d\u0628\u0627\u064b ${firstName}\u060c<br><br>\u062a\u0645 \u062a\u0631\u0634\u064a\u062d \u0645\u0644\u0641\u0643\u0645 \u0644\u0644\u0627\u0646\u0636\u0645\u0627\u0645 \u0625\u0644\u0649 \u0647\u064a\u0626\u0629 \u0627\u0644\u062e\u0628\u0631\u0627\u0621 \u0627\u0644\u0645\u0639\u062a\u0645\u062f\u064a\u0646 \u0641\u064a e-META LABS (\u0646\u0645\u0648\u0630\u062c 85/15). \u062a\u062a\u0645 \u0647\u0630\u0647 \u0627\u0644\u062e\u0637\u0648\u0629 \u0628\u0634\u0643\u0644 \u063a\u064a\u0631 \u0645\u062a\u0632\u0627\u0645\u0646 (5 \u0625\u0644\u0649 7 \u062f\u0642\u0627\u0626\u0642: \u062d\u0627\u0644\u0629 \u0642\u0637\u0627\u0639\u064a\u0629 \u0645\u0635\u063a\u0631\u0629 \u0648\u062a\u0633\u062c\u064a\u0644 \u0635\u0648\u062a\u064a \u0644\u0645\u062f\u0629 90 \u062b\u0627\u0646\u064a\u0629).<br><br><a href="${url}">\u0628\u062f\u0621 \u0627\u0644\u062c\u0644\u0633\u0629 (\u0627\u0644\u0631\u0627\u0628\u0637 \u0635\u0627\u0644\u062d \u0644\u0645\u062f\u0629 72 \u0633\u0627\u0639\u0629)</a><br><br>\u0645\u0639 \u062e\u0627\u0644\u0635 \u0627\u0644\u062a\u062d\u064a\u0629\u060c<br>\u0627\u0644\u0645\u0643\u062a\u0628 \u0627\u0644\u062a\u0646\u0641\u064a\u0630\u064a \u2014 e-META LABS</div>`
  }
};

return [{
  json: {
    row_id: expert.Id,
    Expert_ID: expert.Expert_ID,
    Email: expert.Email,
    WhatsApp: expert.WhatsApp || '',
    MicroCas_ID: chosen.MicroCas_ID,
    Token_Hash: tokenHash,
    Token_Exp: exp.toISOString(),
    Date_Invite_Async: now.toISOString(),
    lang,
    interview_url: url,
    email_subject: tpl[lang].s,
    email_html: tpl[lang].p
  }
}];