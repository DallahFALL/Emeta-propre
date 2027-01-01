const ex = $('CB_Get_Expert').first().json.list[0];
const rawL = String(ex.Langue_Preferee || ex.Langues_Travail || 'fr').toLowerCase();
const lang = ['fr', 'en', 'es', 'ar'].find((l) => rawL.includes(l)) || 'fr';
const firstName = String(ex.Nom_Complet || '').trim().split(/\s+/)[0] || '';

const tpl = {
  fr: {
    s: 'e-META LABS \u2014 Accr\u00e9ditation active (Coll\u00e8ge des Experts)',
    h: `Bonjour ${firstName},<br><br>Votre charte NDA est bien enregistr\u00e9e. Votre profil (${ex.Expert_ID}) est d\u00e9sormais <b>Accr\u00e9dit\u00e9</b> au sein d'e-META LABS. Vous serez sollicit\u00e9 directement d\u00e8s qu'un mandat cadr\u00e9 et financ\u00e9 correspondra \u00e0 votre expertise.`
  },
  en: {
    s: 'e-META LABS \u2014 Accreditation Active (Experts College)',
    h: `Hello ${firstName},<br><br>Your signed NDA charter has been recorded. Your profile (${ex.Expert_ID}) is now <b>Accredited</b> with e-META LABS. You will be contacted directly as soon as a scoped and funded mandate matches your expertise.`
  },
  es: {
    s: 'e-META LABS \u2014 Acreditaci\u00f3n activa (Colegio de Expertos)',
    h: `Hola ${firstName},<br><br>Su carta NDA firmada ha sido registrada. Su perfil (${ex.Expert_ID}) queda <b>Acreditado</b> en e-META LABS. Le contactaremos directamente cuando se abra un mandato financiado acorde con su especialidad.`
  },
  ar: {
    s: 'e-META LABS \u2014 \u062a\u0641\u0639\u064a\u0644 \u0627\u0644\u0627\u0639\u062a\u0645\u0627\u062f (\u0647\u064a\u0626\u0629 \u0627\u0644\u062e\u0628\u0631\u0627\u0621)',
    h: `<div dir="rtl" style="text-align:right;">\u0645\u0631\u062d\u0628\u0627\u064b ${firstName}\u060c<br><br>\u062a\u0645 \u062a\u0633\u062c\u064a\u0644 \u0645\u064a\u062b\u0627\u0642 \u0627\u0644\u0633\u0631\u064a\u0629 NDA \u0648\u0623\u0635\u0628\u062d \u0645\u0644\u0641\u0643\u0645 (${ex.Expert_ID}) <b>\u0645\u0639\u062a\u0645\u062f\u0627\u064b</b> \u0644\u062f\u0649 e-META LABS.</div>`
  }
};

return [{
  json: {
    row_id: ex.Id,
    Expert_ID: ex.Expert_ID,
    Email: ex.Email,
    WhatsApp: ex.WhatsApp || '',
    lang,
    email_subject: tpl[lang].s,
    email_html: tpl[lang].h
  }
}];