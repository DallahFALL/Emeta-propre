const cb = $('C2_Verify_Callback').first().json;
const ex = $('C5_Get_Expert').first().json.list[0];
const rawL = String(ex.Langue_Preferee || ex.Langues_Travail || 'fr').toLowerCase();
const lang = ['fr', 'en', 'es', 'ar'].find((l) => rawL.includes(l)) || 'fr';
const firstName = String(ex.Nom_Complet || '').trim().split(/\s+/)[0] || '';
const ndaBase = String($env.NDA_SIGN_BASE_URL || 'https://e-metalabs.com/nda.html');
const calBase = String($env.CAL_BOOKING_URL || 'https://cal.com');
const ndaUrl = `${ndaBase}?id=${encodeURIComponent(ex.Expert_ID)}&lang=${lang}`;
const calUrl = `${calBase}?name=${encodeURIComponent(ex.Nom_Complet || '')}&email=${encodeURIComponent(ex.Email || '')}`;

const map = {
  acc: {
    status: 'NDA_En_Attente',
    tgLabel: '\u2705 ACCR\u00c9DIT\u00c9 (en attente de signature NDA)',
    s: {
      fr: 'e-META LABS \u2014 Validation de votre profil & Charte NDA',
      en: 'e-META LABS \u2014 Profile Approved & NDA Charter',
      es: 'e-META LABS \u2014 Perfil aprobado y Carta NDA',
      ar: 'e-META LABS \u2014 \u0627\u0639\u062a\u0645\u0627\u062f \u0645\u0644\u0641\u0643\u0645 \u0648\u0645\u064a\u062b\u0627\u0642 \u0627\u0644\u0633\u0631\u064a\u0629 NDA'
    }[lang],
    h: {
      fr: `Bonjour ${firstName},<br><br>Votre cadrage est valid\u00e9. Merci de signer la charte de confidentialit\u00e9 (mod\u00e8le 85/15 par jalon apr\u00e8s recette) pour activer votre accr\u00e9ditation : <a href="${ndaUrl}">Signer la Charte &amp; NDA</a>.`,
      en: `Hello ${firstName},<br><br>Your scoping session is approved. Please sign the NDA charter (85/15 milestone model released after sign-off) to activate your accreditation: <a href="${ndaUrl}">Sign Charter &amp; NDA</a>.`,
      es: `Hola ${firstName},<br><br>Su evaluaci\u00f3n fue aprobada. Firme la carta NDA (modelo 85/15 por hito tras conformidad) para activar su acreditaci\u00f3n: <a href="${ndaUrl}">Firmar Carta y NDA</a>.`,
      ar: `<div dir="rtl" style="text-align:right;">\u0645\u0631\u062d\u0628\u0627\u064b ${firstName}\u060c<br><br>\u062a\u0645 \u0642\u0628\u0648\u0644 \u0645\u0644\u0641\u0643\u0645. \u064a\u0631\u062c\u0649 \u062a\u0648\u0642\u064a\u0639 \u0645\u064a\u062b\u0627\u0642 \u0627\u0644\u0633\u0631\u064a\u0629 \u0644\u062a\u0641\u0639\u064a\u0644 \u0627\u0644\u0627\u0639\u062a\u0645\u0627\u062f: <a href="${ndaUrl}">\u062a\u0648\u0642\u064a\u0639 \u0627\u0644\u0645\u064a\u062b\u0627\u0642</a>.</div>`
    }[lang]
  },
  res: {
    status: 'Reserve',
    tgLabel: '\u23f8 PLAC\u00c9 EN R\u00c9SERVE (vivier prioritaire)',
    s: {
      fr: 'e-META LABS \u2014 Int\u00e9gration au vivier prioritaire',
      en: 'e-META LABS \u2014 Added to Priority Talent Pool',
      es: 'e-META LABS \u2014 Incorporaci\u00f3n al grupo prioritario',
      ar: 'e-META LABS \u2014 \u0625\u062f\u0631\u0627\u062c\u0643\u0645 \u0641\u064a \u0627\u0644\u0642\u0627\u0626\u0645\u0629 \u0630\u0627\u062a \u0627\u0644\u0623\u0648\u0644\u0648\u064a\u0629'
    }[lang],
    h: {
      fr: `Bonjour ${firstName}, nous conservons votre profil dans notre vivier prioritaire et vous solliciterons d\u00e8s qu'un mandat correspondant \u00e0 votre domaine s'ouvre.`,
      en: `Hello ${firstName}, we have placed your profile in our priority pool and will reach out as soon as a matching mandate opens.`,
      es: `Hola ${firstName}, su perfil queda en nuestro grupo prioritario para pr\u00f3ximos mandatos de su especialidad.`,
      ar: `<div dir="rtl" style="text-align:right;">\u0645\u0631\u062d\u0628\u0627\u064b ${firstName}\u060c \u062a\u0645 \u062d\u0641\u0638 \u0645\u0644\u0641\u0643\u0645 \u0641\u064a \u0642\u0627\u0626\u0645\u062a\u0646\u0627 \u0630\u0627\u062a \u0627\u0644\u0623\u0648\u0644\u0648\u064a\u0629 \u0648\u0633\u0646\u062a\u0648\u0627\u0635\u0644 \u0645\u0639\u0643\u0645 \u0639\u0646\u062f \u062a\u0648\u0641\u0631 \u0645\u0647\u0645\u0629 \u0645\u0646\u0627\u0633\u0628\u0629.</div>`
    }[lang]
  },
  cal: {
    status: 'Appel_Strategique_Demande',
    tgLabel: '\ud83d\udcde APPEL 10 MIN DEMAND\u00c9',
    s: {
      fr: 'e-META LABS \u2014 Planifier votre \u00e9change ex\u00e9cutif (10 min)',
      en: 'e-META LABS \u2014 Schedule your 10-min Executive Call',
      es: 'e-META LABS \u2014 Programar su llamada ejecutiva (10 min)',
      ar: 'e-META LABS \u2014 \u062c\u062f\u0648\u0644\u0629 \u0645\u0643\u0627\u0644\u0645\u0629 \u062a\u0646\u0641\u064a\u0630\u064a\u0629 (10 \u062f\u0642\u0627\u0626\u0642)'
    }[lang],
    h: {
      fr: `Bonjour ${firstName}, nous souhaitons \u00e9changer 10 minutes avec vous avant validation finale : <a href="${calUrl}">Choisir un cr\u00e9neau (converti \u00e0 votre fuseau)</a>.`,
      en: `Hello ${firstName}, we would like a brief 10-minute call prior to final approval: <a href="${calUrl}">Pick a slot (auto time zone)</a>.`,
      es: `Hola ${firstName}, deseamos una llamada breve de 10 minutos: <a href="${calUrl}">Elegir horario</a>.`,
      ar: `<div dir="rtl" style="text-align:right;">\u0645\u0631\u062d\u0628\u0627\u064b ${firstName}\u060c \u0646\u0648\u062f \u0625\u062c\u0631\u0627\u0621 \u0645\u0643\u0627\u0644\u0645\u0629 \u0642\u0635\u064a\u0631\u0629 \u0644\u0645\u062f\u0629 10 \u062f\u0642\u0627\u0626\u0642: <a href="${calUrl}">\u0627\u062e\u062a\u064a\u0627\u0631 \u0645\u0648\u0639\u062f \u0645\u0646\u0627\u0633\u0628</a>.</div>`
    }[lang]
  }
};

const chosen = map[cb.action];
return [{
  json: {
    row_id: ex.Id,
    Expert_ID: ex.Expert_ID,
    Email: ex.Email,
    next_status: chosen.status,
    decided_at: cb.decided_at,
    email_subject: chosen.s,
    email_html: chosen.h,
    chat_id: cb.chat_id,
    message_id: cb.message_id,
    edited_text: `${cb.original_text}\n\n\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\n${chosen.tgLabel}\nD\u00e9cision le ${cb.decided_at.slice(0, 16).replace('T', ' ')} UTC`
  }
}];