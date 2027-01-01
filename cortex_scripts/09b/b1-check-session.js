const parseDateMs = (v) => {
  if (!v) return 0;
  let s = String(v).trim().replace(' ', 'T');
  if (!/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s)) s += 'Z';
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : 0;
};

const expert = $('B1_Get_Expert').first().json.list?.[0];
const mcase = $input.first().json.list?.[0];
const reqValid = $('B1_Hash_Token').first().json.valid_input;
const expMs = parseDateMs(expert?.Token_Exp);

const isValid = Boolean(reqValid && expert && mcase && !expert.Token_Consomme && expMs > Date.now());
if (!isValid) return [{ json: { ok: false, error: 'expired_or_used' } }];

const rawLang = String(mcase.Langue || expert.Langue_Preferee || 'fr').toLowerCase();
const lang = ['fr', 'en', 'es', 'ar'].find((l) => rawLang.includes(l)) || 'fr';
const firstName = String(expert.Nom_Complet || '').trim().split(/\s+/)[0] || '';

return [{
  json: {
    ok: true,
    first_name: firstName,
    lang,
    dir: lang === 'ar' ? 'rtl' : 'ltr',
    sector_label: expert.Secteur_Principal,
    zone_label: expert.Zone_Juridique,
    enonce: mcase.Enonce,
    max_sec: 90,
    expires_at: expert.Token_Exp
  }
}];