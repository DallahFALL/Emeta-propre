const item = $input.first() || {};
const current = item.json && typeof item.json === 'object' ? item.json : {};
const safeNodeJson = (name) => {
  try {
    const node = $(name).first();
    return node && node.json && typeof node.json === 'object' ? node.json : {};
  } catch (error) {
    return {};
  }
};
const metaR2 = safeNodeJson('Préparer métadonnées R2');
const htmlNode = safeNodeJson('Assemblage HTML du rapport');
const qgNode = safeNodeJson('Quality Gate — Audit Conformité & UTF-8');
const encoderNode = safeNodeJson('Encoder PDF Base64');
const sources = [qgNode, metaR2, encoderNode, htmlNode, current];
const data = { ...htmlNode, ...qgNode, ...metaR2, ...encoderNode, ...current };
const errors = [];
const inheritedWarnings = Array.isArray(data.quality_gate_warnings) ? data.quality_gate_warnings : [];
const normalize = (value) => String(value == null ? '' : value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const addError = (message) => errors.push(message);
const tierValue = String(data.palier_mandat || data.palier || '').trim();
const tierKey = normalize(tierValue);
const tierMatch = tierKey.match(/^(?:palier|tier|p|niveau)(10|0?[1-4])(?:$|[^0-9])/);
const tierNumber = tierMatch ? Number(tierMatch[1]) :
  /decouverte|discovery|optiona/.test(tierKey) ? 1 :
  /executive|souverain|chambre|optionc/.test(tierKey) ? 3 :
  /certifie|certified|optionb/.test(tierKey) ? 2 : 2;
const tier = tierNumber >= 10 ? 'p10' : tierNumber >= 4 ? 'p4' : tierNumber === 3 ? 'p3' : tierNumber === 1 ? 'p1' : 'p2';
const pdfMinimums = { p1: 15000, p2: 45000, p3: 55000, p4: 70000, p10: 90000 };
const scoreThresholds = { p1: 80, p2: 85, p3: 88, p4: 92, p10: 95 };
const minPdfBytes = pdfMinimums[tier];
const scoreThreshold = Number.isFinite(Number(data.quality_score_threshold))
  ? Number(data.quality_score_threshold)
  : scoreThresholds[tier];
const r2Url = String(data.rapport_url_r2 || data.r2_url || metaR2.r2_url || data.webViewLink || '').trim();
const sha256 = String(data.empreinte_sha256 || data.sha256_hash || data.sha256 || '').trim();
const qualityScore = Number.isFinite(Number(data.quality_score)) ? Number(data.quality_score) : 0;
const prePdfStatus = String(data.quality_gate_status || '');
const qualityGatePassed = prePdfStatus === 'PASS';
if (!['PASS', 'WARN'].includes(prePdfStatus)) {
  addError(`Quality Gate pré-compilation absent ou non validé (statut ${prePdfStatus || 'manquant'}).`);
}
if (prePdfStatus === 'WARN') {
  for (const warning of inheritedWarnings) {
    addError(`${warning.rule_id || 'QA_WARN'}${warning.chapter ? ` [Ch. ${warning.chapter}]` : ''} : ${warning.excerpt || ''}`);
  }
}
if (qualityScore < scoreThreshold && prePdfStatus === 'PASS') {
  addError(`Score ${qualityScore}/100 inférieur au seuil consultatif ${scoreThreshold}/100.`);
}
if (!/^https:\/\/archives\.e-metalabs\.com\/.+\.pdf(?:\?.*)?$/i.test(r2Url)) addError('URL Cloudflare R2 invalide ou manquante après archivage.');
if (!/^[a-f0-9]{64}$/i.test(sha256)) addError('Empreinte SHA-256 absente ou mal formée après archivage.');

const canonicalTier = (value) => {
  const key = normalize(value);
  const m = key.match(/^(?:palier|tier|p|niveau)(10|0?[1-4])(?:$|[^0-9])/);
  const n = m ? Number(m[1]) :
    /decouverte|discovery|descubrimiento|optiona/.test(key) ? 1 :
    /executive|souverain|chambre|ejecutiv|optionc/.test(key) ? 3 :
    /certifie|certified|certificad|optionb/.test(key) ? 2 : 0;
  return n ? `p${n}` : key;
};
const canonicalSector = (value) => {
  const raw = String(value == null ? '' : value).trim();
  const key = normalize(raw);
  const aliases = {
    agro: ['agro','agriculture','agribusiness','agricultura','alimentaire','halieutique'],
    energy: ['energy','energie','energia','mine','minier','solaire','solar'],
    banking: ['banking','banque','banca','fintech','assurance','seguro','finance'],
    logistics: ['logistics','logistique','logistica','port','supplychain','transport'],
    health: ['health','sante','salud','pharma','biotech'],
    telecom: ['telecom','cloud','infrastructure','infraestructura'],
    tech: ['tech','saas','ai','ia','data','digital','intelligenceartificielle','artificialintelligence','tecnologia'],
    property: ['property','immobilier','inmobiliari','btp','construction','construccion'],
    manufacturing: ['manufacturing','industrie','industria','transformation'],
    public: ['public','parapublic','institution','publico'],
    retail: ['retail','distribution','negoce','comercio'],
    other: ['other','autressecteurs','multisecteur','otros']
  };
  const found = Object.keys(aliases).find((code) => aliases[code].some((alias) => key.includes(alias)));
  return found || (key || '');
};
const missionFields = [
  { key: 'reference_mission', aliases: ['reference_mission','mission_ref','Mission_Ref','Code_Mission'], required: true },
  { key: 'nocodb_record_id', aliases: ['nocodb_record_id'], required: false },
  { key: 'secteur_code', aliases: ['secteur_code','sector_code','secteur_mandat','secteur'], required: true },
  { key: 'palier_mandat', aliases: ['palier_mandat','palier'], required: true }
];
for (const field of missionFields) {
  const values = sources.map((source) => {
    for (const alias of field.aliases) if (source && source[alias] !== undefined && source[alias] !== null && String(source[alias]).trim() !== '') return source[alias];
    return '';
  }).filter((value) => String(value).trim() !== '');
  const canonicalize = field.key === 'secteur_code' ? canonicalSector : (field.key === 'palier_mandat' ? canonicalTier : normalize);
  let distinct = [...new Set(values.map((value) => canonicalize(value)).filter(Boolean))];
  if (field.key === 'secteur_code' && distinct.length > 1) distinct = distinct.filter((v) => v !== 'other');
  if (field.required && values.length === 0) addError(`Métadonnée de mission obligatoire absente : ${field.key}.`);
  if (distinct.length > 1) addError(`Métadonnée de mission incohérente (${field.key}) entre les nœuds : ${values.map(String).join(' / ')}.`);
}

let pdfBuffer = null;
const binarySource = item.binary && Object.keys(item.binary).length ? item.binary : (encoderNode.binary || {});
const binaryKeys = Object.keys(binarySource);
if (binaryKeys.length) {
  const pdfKey = binaryKeys.find((key) => /pdf/i.test(key) || /pdf/i.test(String(binarySource[key].mimeType || '') + String(binarySource[key].fileName || ''))) || binaryKeys[0];
  try {
    pdfBuffer = await this.helpers.getBinaryDataBuffer(0, pdfKey);
  } catch (error) {
    pdfBuffer = null;
  }
}
if (!pdfBuffer && data.pdf_base64) {
  const encoded = String(data.pdf_base64).replace(/^data:application\/pdf;base64,/i, '').replace(/\s+/g, '');
  if (/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) pdfBuffer = Buffer.from(encoded, 'base64');
  else addError('Base64 PDF invalide ; impossible de vérifier le binaire archivé.');
}
if (!pdfBuffer || !pdfBuffer.length) {
  addError('Binaire PDF absent ou vide après archivage R2.');
} else {
  if (pdfBuffer.length < minPdfBytes) addError(`PDF trop petit (${pdfBuffer.length} octets ; minimum ${minPdfBytes} pour ${tierValue || 'le palier'}).`);
  const header = pdfBuffer.slice(0, 5).toString('ascii');
  const tail = pdfBuffer.slice(Math.max(0, pdfBuffer.length - 2048)).toString('latin1');
  if (header !== '%PDF-') addError('Signature PDF invalide : en-tête %PDF- absent.');
  if (!/%%EOF\s*$/.test(tail)) addError('PDF incomplet ou corrompu : marqueur final %%EOF absent.');
}
const hardFailPattern = /Quality Gate pré-compilation absent|empreinte SHA-256 absente ou mal formée|Base64 PDF invalide|Binaire PDF absent ou vide|Signature PDF invalide|PDF incomplet ou corrompu/i;
const postPdfDiagnostics = errors.map((message) => {
  const chapterMatch = message.match(/(?:Chapter|Chapitre|Ch\.)\s*0?(\d{1,2})/i);
  const ruleId = message.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').toUpperCase().slice(0, 80);
  return {
    rule_id: ruleId || 'POST_PDF_QA',
    chapter: chapterMatch ? chapterMatch[1].padStart(2, '0') : null,
    severity: hardFailPattern.test(message) ? 'HARD_FAIL' : 'WARN',
    excerpt: message.slice(0, 320)
  };
});
const allDiagnostics = [
  ...(Array.isArray(data.quality_gate_diagnostics) ? data.quality_gate_diagnostics : []),
  ...postPdfDiagnostics
];
const uniqueDiagnostics = [...new Map(allDiagnostics.map((entry) => [
  `${entry.rule_id}|${entry.chapter || ''}|${entry.excerpt}`,
  entry
])).values()];
const hardFailures = uniqueDiagnostics.filter(({ severity }) => severity === 'HARD_FAIL');
const warnings = uniqueDiagnostics.filter(({ severity }) => severity === 'WARN');
const qualityGateStatus = hardFailures.length ? 'HARD_FAIL' : warnings.length || errors.length ? 'WARN' : 'PASS';
const qaPassed = qualityGateStatus === 'PASS';
return [{
  json: {
    ...data,
    reference_mission: data.reference_mission || data.Mission_Ref || data.Code_Mission || '',
    nocodb_record_id: data.nocodb_record_id,
    secteur_code: data.secteur_code || data.sector_code || '',
    palier_mandat: data.palier_mandat || data.palier || '',
    quality_score: qualityScore,
    quality_gate_status: qualityGateStatus,
    quality_gate_passed: qualityGatePassed,
    quality_gate_diagnostics: uniqueDiagnostics,
    quality_gate_hard_failures: hardFailures,
    quality_gate_warnings: warnings,
    r2_url: r2Url,
    empreinte_sha256: sha256,
    pdf_size_bytes: pdfBuffer ? pdfBuffer.length : 0,
    qa_passed: qaPassed,
    qa_score: Math.max(0, 100 - errors.length * 20),
    qa_errors: errors,
    qa_summary: qaPassed ? `QA PDF/R2 VALIDÉ — Quality Gate ${qualityScore}/100, ${pdfBuffer.length} octets.` :
      `TRANSMISSION DESK REQUISE (${errors.length} anomalie(s)) : ${errors.join(' | ')}`
  },
  binary: item.binary && Object.keys(item.binary).length ? item.binary : encoderNode.binary
}];