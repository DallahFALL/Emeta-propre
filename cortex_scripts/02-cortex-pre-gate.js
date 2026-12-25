const item = $input.item || {};
const input = item.json && typeof item.json === 'object' ? item.json : {};
const config = input.core_audit_config || {};
const qa = config.qa || {};
const diagnostics = [];
const repairs = [];
const htmlKey = ['htmlContent', 'html_final', 'html'].find((key) =>
  typeof input[key] === 'string' && input[key].trim()
);
let html = htmlKey ? input[htmlKey] : '';

const slug = (value) => String(value)
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-zA-Z0-9]+/g, '_')
  .replace(/^_|_$/g, '')
  .toUpperCase();
const visibleText = (value) => String(value)
  .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, ' ')
  .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/gi, ' ')
  .replace(/&amp;/gi, '&')
  .replace(/&lt;/gi, '<')
  .replace(/&gt;/gi, '>')
  .replace(/&quot;/gi, '"')
  .replace(/&#39;|&apos;/gi, "'")
  .replace(/\s+/g, ' ')
  .trim();
const chapterFor = (source, index) => {
  const marker = source.slice(0, Math.max(0, index)).match(/id=["']chap-(\d{2})["']/gi);
  if (!marker || !marker.length) return null;
  const match = marker[marker.length - 1].match(/chap-(\d{2})/i);
  return match ? match[1] : null;
};
const addDiagnostic = (ruleId, chapter, severity, excerpt) => {
  diagnostics.push({
    rule_id: ruleId,
    chapter: chapter || null,
    severity,
    excerpt: visibleText(excerpt).slice(0, 320)
  });
};

if (!input || typeof input !== 'object' || Array.isArray(input)) {
  addDiagnostic('INPUT_JSON_INVALID', null, 'HARD_FAIL', 'Entrée JSON absente ou invalide.');
}
if (!htmlKey) {
  addDiagnostic('REPORT_HTML_MISSING', null, 'HARD_FAIL', 'HTML compilé absent avant le gate.');
}
if (!config.identity || !config.identity.legalName || !config.identity.rccm || !config.identity.ninea ||
    !Array.isArray(qa.textNormalizations) || !Array.isArray(qa.forbiddenPatterns)) {
  addDiagnostic('CANONICAL_CONFIG_INVALID', null, 'HARD_FAIL', 'Configuration canonique d’identité ou de normalisation absente.');
}

for (const rule of qa.textNormalizations || []) {
  if (!rule || typeof rule.pattern !== 'string' || typeof rule.replacement !== 'string') {
    addDiagnostic('NORMALIZATION_RULE_INVALID', null, 'HARD_FAIL', 'Règle de normalisation canonique invalide.');
    continue;
  }
  const flags = String(rule.flags || 'g');
  const countFlags = flags.includes('g') ? flags : `${flags}g`;
  let count;
  try {
    count = [...html.matchAll(new RegExp(rule.pattern, countFlags))].length;
  } catch {
    addDiagnostic('NORMALIZATION_PATTERN_INVALID', null, 'HARD_FAIL', `Expression régulière de normalisation invalide : ${rule.name || 'sans nom'}.`);
    continue;
  }
  if (count) {
    html = html.replace(new RegExp(rule.pattern, flags), rule.replacement);
    repairs.push({ rule_id: slug(rule.name || 'canonical_normalization'), occurrences: count });
  }
}

if (htmlKey) input[htmlKey] = html;
if (input.pdfOptions && typeof input.pdfOptions === 'object' && typeof input.pdfOptions.footerTemplate === 'string') {
  input.pdfOptions = { ...input.pdfOptions };
  for (const rule of qa.textNormalizations || []) {
    input.pdfOptions.footerTemplate = input.pdfOptions.footerTemplate.replace(
      new RegExp(rule.pattern, rule.flags || 'g'),
      rule.replacement
    );
  }
}

if (!/<html\b[^>]*>/i.test(html) || !/<\/html\s*>/i.test(html)) {
  addDiagnostic('REPORT_HTML_CORRUPT', null, 'HARD_FAIL', 'Document HTML incomplet ou structure racine absente.');
}

const reportText = visibleText(html);
for (const [field, expected] of Object.entries(config.identity || {})) {
  if (!reportText.includes(String(expected))) {
    addDiagnostic(
      `LEGAL_IDENTITY_${slug(field)}_MISSING`,
      null,
      'HARD_FAIL',
      `Identité légale canonique absente ou altérée : ${field}.`
    );
  }
}
const rccmMentions = [...reportText.matchAll(/\bRCCM\b[^.;\n]{0,80}/gi)].map((match) => match[0]);
if (rccmMentions.some((mention) => !mention.includes(String(config.identity?.rccm || '')))) {
  addDiagnostic('LEGAL_IDENTITY_RCCM_ALTERED', null, 'HARD_FAIL', `Une mention RCCM diffère de la référence canonique ${config.identity?.rccm || ''}.`);
}
const nineaMentions = [...reportText.matchAll(/\bNINEA\b[^.;\n]{0,50}/gi)].map((match) => match[0]);
if (nineaMentions.some((mention) => !mention.includes(String(config.identity?.ninea || '')))) {
  addDiagnostic('LEGAL_IDENTITY_NINEA_ALTERED', null, 'HARD_FAIL', `Une mention NINEA diffère de la référence canonique ${config.identity?.ninea || ''}.`);
}

const tierText = String(input.palier_mandat || input.palier || '').toLowerCase();
const tierOne = /(?:palier|tier|p|niveau)[ _-]?0?1(?:\D|$)/i.test(tierText);
const hashes = [...html.matchAll(/<div\b(?=[^>]*\bclass=["'][^"']*\bseal-hash\b[^"']*["'])[^>]*>([\s\S]*?)<\/div\s*>/gi)]
  .map((match) => visibleText(match[1]));
if (!tierOne && hashes.length !== 2) {
  addDiagnostic('SHA256_COVER_OR_CLOSING_MISSING', null, 'HARD_FAIL', `Deux empreintes attendues en couverture et clôture; ${hashes.length} trouvée(s).`);
} else if (hashes.length >= 2 && hashes[0] !== hashes[hashes.length - 1]) {
  addDiagnostic('SHA256_COVER_CLOSING_MISMATCH', null, 'HARD_FAIL', 'Les empreintes SHA-256 de couverture et de clôture divergent.');
}

for (const rule of qa.forbiddenPatterns || []) {
  let match;
  try {
    match = new RegExp(rule.pattern, rule.flags || 'i').exec(reportText);
  } catch (error) {
    addDiagnostic('FORBIDDEN_PATTERN_INVALID', null, 'HARD_FAIL', `Expression régulière invalide : ${rule.name || 'sans nom'}.`);
    continue;
  }
  if (match) {
    const position = html.indexOf(match[0]);
    addDiagnostic(
      `RESIDUAL_${slug(rule.name)}`,
      chapterFor(html, position),
      'WARN',
      html.slice(Math.max(0, position - 100), position + match[0].length + 180)
    );
  }
}
for (const residue of qa.forbiddenResidues || []) {
  const position = reportText.indexOf(residue);
  if (position >= 0) {
    const rawPosition = html.indexOf(residue);
    addDiagnostic(
      `RESIDUAL_TEXT_${slug(residue)}`,
      chapterFor(html, rawPosition),
      'WARN',
      html.slice(Math.max(0, rawPosition - 100), rawPosition + residue.length + 180)
    );
  }
}
for (const issue of input.render_diagnostics || []) {
  if (issue && issue.severity === 'WARN') {
    addDiagnostic(issue.rule_id || 'RENDER_WARNING', issue.chapter, 'WARN', issue.excerpt || 'Écart de présentation financière à arbitrer.');
  }
}

const policy = qa.financialConsistency || {};
const conversionRate = Number(qa.financialPresentation?.fcfaPerEuro);
const maximumSpread = Number(policy.maximumOptionBSpreadMFCFA);
const canonicalUnit = String(policy.canonicalUnit || '');
const financialTruth = {
  canonical_unit: canonicalUnit,
  tolerance_mfcfa: maximumSpread,
  metrics: {
    netIncome: { label: 'Résultat Net Option B', observations: [], canonical_value_mfcfa: null, consistent: true },
    capex: { label: 'CAPEX Option B', observations: [], canonical_value_mfcfa: null, consistent: true }
  }
};

const parseFinancialAmount = (value, unitContext, chapter) => {
  const compact = String(value).replace(/\s/g, '');
  const match = compact.match(/[-−]?(?:\d{1,3}(?:[,.]\d{3})+|\d+)(?:[,.]\d{1,6})?(?!\d)/);
  if (!match) return null;
  const amount = match[0];
  const separator = Math.max(amount.lastIndexOf(','), amount.lastIndexOf('.'));
  const decimals = separator >= 0 ? amount.length - separator - 1 : 0;
  const hasComma = amount.includes(',');
  const hasDot = amount.includes('.');
  const separatorCount = (amount.match(/[,.]/g) || []).length;
  const thousandsOnly = hasComma !== hasDot &&
    (separatorCount > 1 || (decimals === 3 && !/^[-−]?0[,.]/.test(amount)));
  const hasDecimals = !thousandsOnly && decimals > 0 && decimals <= 6;
  const integer = (hasDecimals ? amount.slice(0, separator) : amount).replace(/[,.]/g, '');
  const numericValue = Number(`${integer}${hasDecimals ? `.${amount.slice(separator + 1)}` : ''}`);
  const context = `${value} ${unitContext}`;
  const hasMillionFcfa = /\bM\s*(?:FCFA|XOF)\b/i.test(context);
  const hasMillionEuro = /\bM\s*EUR\b|\bM€/i.test(context);
  const hasFcfa = /\b(?:FCFA|XOF)\b/i.test(context) && !hasMillionFcfa;
  const hasEuro = /\bEUR\b|€/i.test(context) && !hasMillionEuro;
  if ([hasMillionFcfa, hasMillionEuro, hasFcfa, hasEuro].filter(Boolean).length > 1) {
    addDiagnostic('FINANCIAL_OPTION_B_UNIT_AMBIGUOUS', String(chapter).padStart(2, '0'), 'WARN', `Unité financière ambiguë pour ${value} (${unitContext}).`);
    return null;
  }
  let multiplier = 1;
  if (hasMillionEuro) multiplier = conversionRate;
  else if (hasFcfa) multiplier = 1 / 1_000_000;
  else if (hasEuro) multiplier = conversionRate / 1_000_000;
  return {
    value: numericValue * multiplier,
    roundingAllowance: multiplier === 1 ? 0 : 0.5 * (10 ** -(hasDecimals ? decimals : 0)) * multiplier
  };
};
const sectionFor = (chapter) => {
  const id = `chap-${String(chapter).padStart(2, '0')}`;
  const start = html.search(new RegExp(`id=["']${id}["']`, 'i'));
  if (start < 0) return '';
  const next = html.slice(start + 1).search(/id=["']chap-\d{2}["']/i);
  return html.slice(start, next < 0 ? undefined : start + 1 + next);
};
const metricPatterns = {
  netIncome: /résultat\s+net|net\s+income|net\s+profit|resultado\s+neto/i,
  capex: /\bcapex\b|dépenses?\s+d['’]investissement/i
};
for (const chapter of [7, 15, 17]) {
  const section = sectionFor(chapter);
  for (const tableMatch of section.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table\s*>/gi)) {
    const rows = [...tableMatch[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)].map((rowMatch) =>
      [...rowMatch[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]\s*>/gi)].map((cell) => visibleText(cell[1]))
    );
    const headers = rows[0] || [];
    const optionColumns = headers.map((header, index) => (/option\s*b|opci[oó]n\s*b/i.test(header) && !/[e\u00e9]cart|variation|diff[e\u00e9]rence|delta|\bvs\b/i.test(header)) ? index : -1).filter((index) => index >= 0);
    const unitColumns = headers.map((header, index) => /unit[eé]|devise|currency|monnaie/i.test(header) ? index : -1).filter((index) => index >= 0);
    for (const row of rows.slice(1)) {
      const rowLabel = row[0] || '';
      for (const [metric, pattern] of Object.entries(metricPatterns)) {
        let valueColumns = [];
        if (pattern.test(rowLabel) && optionColumns.length) valueColumns = optionColumns;
        else if (pattern.test(rowLabel) && /option\s*b|opci[oó]n\s*b/i.test(rowLabel)) valueColumns = row.slice(1).map((_, index) => index + 1);
        for (const column of valueColumns) {
          const amount = parseFinancialAmount(
            row[column],
            [rowLabel, headers[column], ...unitColumns.map((index) => row[index])].join(' '),
            chapter
          );
          if (amount) financialTruth.metrics[metric].observations.push({ chapter: String(chapter).padStart(2, '0'), value_mfcfa: amount.value, rounding_allowance_mfcfa: amount.roundingAllowance });
        }
      }
    }
  }
}

for (const [metric, result] of Object.entries(financialTruth.metrics)) {
  const observations = result.observations;
  if (!observations.length) continue;
  const values = observations.map(({ value_mfcfa }) => value_mfcfa).sort((left, right) => left - right);
  const spread = values[values.length - 1] - values[0];
  let maximumPairAllowance = 0;
  for (let left = 0; left < observations.length; left += 1) {
    for (let right = left + 1; right < observations.length; right += 1) {
      maximumPairAllowance = Math.max(
        maximumPairAllowance,
        observations[left].rounding_allowance_mfcfa + observations[right].rounding_allowance_mfcfa
      );
    }
  }
  const allowed = Math.max(maximumSpread, maximumPairAllowance);
  result.consistent = spread <= allowed;
  if (result.consistent) {
    const middle = Math.floor(values.length / 2);
    const median = values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
    result.canonical_value_mfcfa = Math.round(median * 100) / 100;
  } else {
    addDiagnostic(
      `FINANCIAL_OPTION_B_${metric === 'netIncome' ? 'NET_INCOME' : 'CAPEX'}_CONFLICT`,
      [...new Set(observations.map(({ chapter }) => chapter))].join('/'),
      'WARN',
      `${result.label}: ${values.map((value) => value.toFixed(2)).join(' vs ')} M FCFA; dispersion ${spread.toFixed(2)} > ${allowed.toFixed(2)}.`
    );
  }
}

const icpeChapter = visibleText(sectionFor(12));
const resolutionChapter = visibleText(sectionFor(20));
const resolutionStart = resolutionChapter.search(/\bR\s*[-–—]?\s*02\b/i);
const resolutionEnd = resolutionChapter.slice(Math.max(0, resolutionStart)).search(/\bR\s*[-–—]?\s*03\b/i);
const resolutionR02 = resolutionStart < 0 ? '' : resolutionChapter.slice(
  resolutionStart,
  resolutionEnd < 0 ? undefined : resolutionStart + resolutionEnd
);
const durations = (text) => [...text.matchAll(/\b(\d+)\s*(jours?|j(?:ours?)?|mois|semaines?|days?|weeks?|months?|días?|semanas?|meses?)\b/gi)]
  .map((match) => {
    const unit = match[2].toLowerCase();
    const normalizedUnit = /^(?:j|jour|jours|day|days|día|días)$/.test(unit)
      ? 'days'
      : /^(?:mois|month|months|mes|meses)$/.test(unit)
        ? 'months'
        : /^(?:semaine|semaines|week|weeks|semana|semanas)$/.test(unit)
          ? 'weeks'
          : unit;
    return `${Number(match[1])} ${normalizedUnit}`;
  });
if (/\bICPE\b/i.test(icpeChapter) || /\bICPE\b/i.test(resolutionR02)) {
  const icpeWindows = [...icpeChapter.matchAll(/\bICPE\b/gi)]
    .map((match) => icpeChapter.slice(Math.max(0, match.index - 150), match.index + 250));
  const chapterDurations = [...new Set(icpeWindows.flatMap(durations))];
  const resolutionDurations = [...new Set(durations(resolutionR02))];
  if (chapterDurations.length !== 1 || resolutionDurations.length !== 1 || chapterDurations[0] !== resolutionDurations[0]) {
    addDiagnostic(
      'ICPE_DEADLINE_UNCONFIRMED',
      '12/20',
      'WARN',
      `Délai ICPE à arbitrer. Ch.12 : ${icpeChapter.slice(0, 150)}; R-02 : ${resolutionR02.slice(0, 150)}.`
    );
  }
}

if (canonicalUnit !== 'M FCFA' || !Number.isFinite(maximumSpread) || maximumSpread < 0 ||
    !Number.isFinite(conversionRate) || conversionRate <= 0) {
  addDiagnostic('FINANCIAL_POLICY_INVALID', null, 'HARD_FAIL', 'Politique de vérité financière canonique absente ou invalide.');
}

const hardFailures = diagnostics.filter(({ severity }) => severity === 'HARD_FAIL');
const warnings = diagnostics.filter(({ severity }) => severity === 'WARN');
const status = hardFailures.length ? 'HARD_FAIL' : warnings.length ? 'WARN' : 'PASS';
return {
  json: {
    ...input,
    ...(htmlKey ? { [htmlKey]: html } : {}),
    pre_gate: {
      version: 1,
      status,
      diagnostics,
      hard_failures: hardFailures,
      warnings,
      repairs
    },
    financial_truth: financialTruth
  },
  binary: item.binary
};
