const parseDateMs = (v) => {
  if (!v) return 0;
  let s = String(v).trim().replace(' ', 'T');
  if (!/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s)) s += 'Z';
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? ms : 0;
};

const parsed = $('B2_Parse_And_Hash').first();
const expert = $('B2_Get_Expert').first().json.list?.[0];
const mcase = $input.first().json.list?.[0];
const expMs = parseDateMs(expert?.Token_Exp);

let err = parsed.json.error;
if (!err && !expert) err = 'invalid_token';
if (!err && expert.Token_Consomme) err = 'already_submitted';
if (!err && expMs <= Date.now()) err = 'expired';
if (!err && !mcase) err = 'microcase_not_found';

const year = new Date().getUTCFullYear();
const safeExpId = expert ? String(expert.Expert_ID).replace(/[^A-Za-z0-9_-]/g, '') : 'UNKNOWN';
const r2AudioKey = `experts/interviews/${year}/${safeExpId}/pitch.${parsed.json.ext}`;
const r2TxtKey = `experts/interviews/${year}/${safeExpId}/transcription.txt`;
const rawLang = String(mcase?.Langue || expert?.Langue_Preferee || 'fr').toLowerCase();
const lang = ['fr', 'en', 'es', 'ar'].find((l) => rawLang.includes(l)) || 'fr';

return [{
  json: {
    valid: !err,
    error: err,
    row_id: expert?.Id,
    Expert_ID: expert?.Expert_ID,
    Nom_Complet: expert?.Nom_Complet,
    Secteur_Principal: expert?.Secteur_Principal,
    Zone_Juridique: expert?.Zone_Juridique,
    Langues_Travail: expert?.Langues_Travail,
    TJM_Indicatif: expert?.TJM_Indicatif,
    Score_IA_Sourcing: expert?.Score_IA_Sourcing,
    lang,
    enonce: mcase?.Enonce || '',
    criteres: mcase?.Criteres_Attendus || '',
    texte: parsed.json.texte,
    timezone: parsed.json.timezone,
    r2_audio_key: r2AudioKey,
    r2_txt_key: r2TxtKey,
    consent_85_15: parsed.json.consent_85_15,
    consent_sla_2h: parsed.json.consent_sla_2h,
    consent_nda: parsed.json.consent_nda
  },
  binary: err ? {} : (parsed.binary || {})
}];