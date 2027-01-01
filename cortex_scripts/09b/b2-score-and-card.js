const crypto = require('crypto');
const ctx = $('B2_Prep_Transcript').first().json;
let rawContent = String($input.first().json.choices?.[0]?.message?.content || '{}').trim();
rawContent = rawContent.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();

let evalRaw = {};
try {
  evalRaw = JSON.parse(rawContent);
} catch (e) {
  evalRaw = {
    rigueur_technique: 0,
    maitrise_reglementaire: 0,
    posture_executive: 0,
    adhesion_modele_85_15_sla: 0,
    signal_copier_coller: 'modere',
    motif_alerte: 'Sortie LLM non JSON',
    resume_desk_fr: 'Analyse automatique incomplete ; revue manuelle conseillee.',
    points_forts: [],
    point_vigilance: 'Verifier la transcription brute dans R2.',
    recommandation_ia: 'RESERVE'
  };
}

const clamp = (v, max) => Math.max(0, Math.min(max, Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0));
const rTech = clamp(evalRaw.rigueur_technique, 35);
const rReg = clamp(evalRaw.maitrise_reglementaire, 25);
const rPost = clamp(evalRaw.posture_executive, 25);
const rAdh = clamp(evalRaw.adhesion_modele_85_15_sla, 15);
const total = rTech + rReg + rPost + rAdh;

const signal = ['faible', 'modere', 'eleve'].includes(evalRaw.signal_copier_coller)
  ? evalRaw.signal_copier_coller
  : 'modere';
const consentsOk = Boolean(ctx.consent_85_15 && ctx.consent_sla_2h && ctx.consent_nda);
const route = (total >= 80 && signal !== 'eleve' && consentsOk) ? 'desk' : (total >= 65 ? 'reserve' : 'refus');
const nextStatus = route === 'desk' ? 'En_Attente_Desk' : (route === 'reserve' ? 'Reserve' : 'Non_Retenu');
const refusAt = route === 'refus' ? new Date(Date.now() + 24 * 3600 * 1000).toISOString() : null;

const secret = String($env.MEDIA_SIGNING_SECRET || $env.INTERNAL_09B_KEY || '');
if (!secret) throw new Error('Missing MEDIA_SIGNING_SECRET or INTERNAL_09B_KEY');
const expTs = Math.floor(Date.now() / 1000) + 48 * 3600;
const sig = crypto.createHmac('sha256', secret).update(`${ctx.Expert_ID}:${expTs}`).digest('hex');
const mediaProxyUrl = `https://automation.e-metalabs.com/webhook/cortex-09b-media?id=${encodeURIComponent(ctx.Expert_ID)}&exp=${expTs}&sig=${sig}`;
const nocodbBase = String($env.NOCODB_BASE_URL || 'https://nocodb.e-metalabs.com').replace(/\/+$/, '');
const nocodbUrl = `${nocodbBase}/dashboard/#/nc`;

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const strengths = Array.isArray(evalRaw.points_forts) && evalRaw.points_forts.length
  ? evalRaw.points_forts.slice(0, 2).map(esc).join(' \u2022 ')
  : '\u2014';

const telegramHtml = [
  `<b>\ud83c\udfdb\ufe0f CANDIDATURE EXPERT \u2014 ${esc(ctx.Expert_ID)}</b>`,
  `<b>${esc(ctx.Nom_Complet)}</b> | ${esc(ctx.Secteur_Principal)} | ${esc(ctx.Zone_Juridique)}`,
  `\ud83c\udf10 Langue : <b>${esc(evalRaw.langue_detectee || String(ctx.lang || 'fr').toUpperCase())}</b> | \ud83d\udd52 ${esc(ctx.timezone || 'N/A')} | TJM : <b>${esc(ctx.TJM_Indicatif || 'N/A')}</b>`,
  '',
  `\ud83d\udcca <b>Score Async : ${total}/100</b> (Sourcing : ${esc(ctx.Score_IA_Sourcing)}/100)`,
  `\u2022 Technique : <code>${rTech}/35</code>  \u2022 R\u00e9glementaire : <code>${rReg}/25</code>`,
  `\u2022 Posture : <code>${rPost}/25</code>    \u2022 85/15 &amp; SLA : <code>${rAdh}/15</code>`,
  `\u2022 Alerte copier-coller : <b>${esc(signal)}</b>${evalRaw.motif_alerte ? ' \u2014 ' + esc(evalRaw.motif_alerte) : ''}`,
  '',
  '<b>Synth\u00e8se Desk (FR) :</b>',
  esc(evalRaw.resume_desk_fr || ''),
  '',
  `\u2705 <b>Points forts :</b> ${strengths}`,
  `\u26a0\ufe0f <b>Vigilance :</b> ${esc(evalRaw.point_vigilance || '\u2014')}`,
  `\ud83e\udd16 <b>Avis IA :</b> <code>${esc(evalRaw.recommandation_ia || 'RESERVE')}</code>`
].join('\n');

return [{
  json: {
    row_id: ctx.row_id,
    Expert_ID: ctx.Expert_ID,
    total_score: total,
    route,
    next_status: nextStatus,
    Date_Refus_Prevue: refusAt,
    score_detail_json: JSON.stringify({ rTech, rReg, rPost, rAdh, total, signal, ...evalRaw }),
    r2_audio_key: ctx.r2_audio_key,
    r2_txt_key: ctx.r2_txt_key,
    timezone: ctx.timezone,
    lang: ctx.lang,
    consent_85_15: ctx.consent_85_15,
    consent_sla_2h: ctx.consent_sla_2h,
    consent_nda: ctx.consent_nda,
    telegram_html: telegramHtml,
    media_proxy_url: mediaProxyUrl,
    nocodb_url: nocodbUrl
  }
}];