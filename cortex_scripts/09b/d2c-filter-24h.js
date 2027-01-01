const parseDateMs = (v) => {
  if (!v) return 0;
  let s = String(v).trim().replace(' ', 'T');
  if (!/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s)) s += 'Z';
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : 0;
};

const list = $input.first().json.list || [];
const now = Date.now();

return list
  .filter((r) => !r.Email_Refus_Envoye && r.Date_Refus_Prevue && parseDateMs(r.Date_Refus_Prevue) <= now)
  .map((r) => {
    const rawL = String(r.Langue_Preferee || r.Langues_Travail || 'fr').toLowerCase();
    const lang = ['fr', 'en', 'es', 'ar'].find((l) => rawL.includes(l)) || 'fr';
    const s = {
      fr: 'e-META LABS \u2014 Suite donn\u00e9e \u00e0 votre candidature',
      en: 'e-META LABS \u2014 Update on your application',
      es: 'e-META LABS \u2014 Estado de su candidatura',
      ar: 'e-META LABS \u2014 \u062a\u062d\u062f\u064a\u062b \u0628\u062e\u0635\u0648\u0635 \u0637\u0644\u0628\u0643\u0645'
    }[lang];
    const h = {
      fr: 'Merci pour le temps accord\u00e9 \u00e0 notre session de cadrage. Nous ne donnons pas suite pour cette vague mais conservons la possibilit\u00e9 de vous recontacter sur des besoins futurs.',
      en: 'Thank you for completing our scoping session. We will not move forward in this cohort, though we may reach out for future mandates.',
      es: 'Gracias por completar la sesi\u00f3n. En esta etapa no continuamos el proceso, pero quedamos atentos a futuras convocatorias.',
      ar: '<div dir="rtl" style="text-align:right;">\u0634\u0643\u0631\u0627\u064b \u0644\u0625\u062a\u0645\u0627\u0645\u0643\u0645 \u0627\u0644\u062c\u0644\u0633\u0629. \u0644\u0627 \u064a\u0645\u0643\u0646\u0646\u0627 \u0627\u0644\u0645\u0636\u064a \u0642\u062f\u0645\u0627\u064b \u0641\u064a \u0647\u0630\u0647 \u0627\u0644\u0645\u0631\u062d\u0644\u0629 \u0645\u0639 \u0625\u0645\u0643\u0627\u0646\u064a\u0629 \u0627\u0644\u062a\u0648\u0627\u0635\u0644 \u0645\u0639\u0643\u0645 \u0645\u0633\u062a\u0642\u0628\u0644\u0627\u064b.</div>'
    }[lang];
    return { json: { Id: r.Id, Email: r.Email, s, h } };
  });