const parseDateMs = (v) => {
  if (!v) return 0;
  let s = String(v).trim().replace(' ', 'T');
  if (!/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s)) s += 'Z';
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : 0;
};

const list = $input.first().json.list || [];
const cutoff = Date.now() - 36 * 3600 * 1000;

return list
  .filter((r) => !r.Relance_H36_Envoyee && r.Date_Invite_Async && parseDateMs(r.Date_Invite_Async) <= cutoff)
  .map((r) => {
    const rawL = String(r.Langue_Preferee || r.Langues_Travail || 'fr').toLowerCase();
    const lang = ['fr', 'en', 'es', 'ar'].find((l) => rawL.includes(l)) || 'fr';
    const s = {
      fr: 'Rappel \u2014 Votre session e-META LABS expire bient\u00f4t',
      en: 'Reminder \u2014 Your e-META LABS session expires soon',
      es: 'Recordatorio \u2014 Su sesi\u00f3n e-META LABS expira pronto',
      ar: '\u062a\u0630\u0643\u064a\u0631 \u2014 \u062a\u0646\u062a\u0647\u064a \u0635\u0644\u0627\u062d\u064a\u0629 \u062c\u0644\u0633\u062a\u0643\u0645 \u0641\u064a e-META LABS \u0642\u0631\u064a\u0628\u0627\u064b'
    }[lang];
    const h = {
      fr: 'Bonjour, votre lien d\'entretien asynchrone envoy\u00e9 il y a 36h reste actif encore environ 36 heures (5 \u00e0 7 min).',
      en: 'Hello, your async session link sent 36h ago remains active for about 36 more hours (5\u20137 min).',
      es: 'Hola, su enlace enviado hace 36h sigue activo unas 36 horas m\u00e1s (5\u20137 min).',
      ar: '<div dir="rtl" style="text-align:right;">\u0645\u0631\u062d\u0628\u0627\u064b\u060c \u0644\u0627 \u064a\u0632\u0627\u0644 \u0631\u0627\u0628\u0637 \u0627\u0644\u062c\u0644\u0633\u0629 \u0635\u0627\u0644\u062d\u0627\u064b \u0644\u0645\u062f\u0629 36 \u0633\u0627\u0639\u0629 \u062a\u0642\u0631\u064a\u0628\u0627\u064b.</div>'
    }[lang];
    return { json: { Id: r.Id, Email: r.Email, s, h } };
  });