// e-META LABS | ASSEMBLAGE HTML DU RAPPORT — VERSION UNIVERSELLE V4.5.5
// n8n Code node: Run Once for Each Item

const response = $input.item.json || {};
const source = $("Assembler contexte et audit 20 chapitres").first().json || {};
const responseParts = response.candidates?.[0]?.content?.parts || [];
const reportText = String(
  responseParts.map((part) => part.text || "").join("\n") ||
  response.report_text ||
  response.text ||
  ""
);
const flattenText = (value) => {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(flattenText).filter(Boolean).join("\n");
  if (value && typeof value === "object") return Object.values(value).map(flattenText).filter(Boolean).join("\n");
  return "";
};
const missionContextText = flattenText(source.mission_contexte);
const sourceChartData = source.chart_data && typeof source.chart_data === "object" ? source.chart_data : {};

const rawLanguage = String(source.langue || source.langue_dossier || "FR").trim().toUpperCase();
const language = /^AR(?:-|$)/.test(rawLanguage) ? "AR-RTL" :
  /^EN(?:-|$)/.test(rawLanguage) ? "EN" :
  /^ES(?:-|$)/.test(rawLanguage) ? "ES" : "FR";
const locale = {
  FR: { lang: "fr", dir: "ltr", title: "Rapport d’audit stratégique", subtitle: "Analyse financière, risques et recommandations", kpis: ["CA HT", "EBE / EBITDA", "Résultat net", "DSO"], missing: "Non communiqué", visualizations: "Visualisations", evidence: "Clôture probatoire", proof: "Vérifier l’empreinte et l’horodatage du dossier", proofMechanism: "SHA-256 et OpenTimestamps", sha256Label: "Empreinte SHA-256 du dossier source", missionReference: "Référence de mission", dateLabel: "Date du rapport", scopeLabel: "Périmètre / référentiel", confidential: "CONFIDENTIEL — Diffusion restreinte", footer: "e-META LABS SASU · Assemblage HTML du rapport — V4.5.5", dsoUnit: "j", kpiAria: "Indicateurs clés de performance" },
  EN: { lang: "en", dir: "ltr", title: "Strategic audit report", subtitle: "Financial analysis, risks and recommendations", kpis: ["Revenue ex. tax", "EBITDA", "Net result", "DSO"], missing: "Not provided", visualizations: "Visualizations", evidence: "Evidence closure", proof: "Verify the file fingerprint and timestamp", proofMechanism: "SHA-256 and OpenTimestamps", sha256Label: "Source-file SHA-256 fingerprint", missionReference: "Mission reference", dateLabel: "Report date", scopeLabel: "Scope / framework", confidential: "CONFIDENTIAL — Restricted distribution", footer: "e-META LABS SASU · Report HTML assembly — V4.5.5", dsoUnit: "days", kpiAria: "Key performance indicators" },
  ES: { lang: "es", dir: "ltr", title: "Informe de auditoría estratégica", subtitle: "Análisis financiero, riesgos y recomendaciones", kpis: ["Ingresos sin impuestos", "EBITDA", "Resultado neto", "DSO"], missing: "No comunicado", visualizations: "Visualizaciones", evidence: "Cierre probatorio", proof: "Verificar la huella y el sello de tiempo del expediente", proofMechanism: "SHA-256 y OpenTimestamps", sha256Label: "Huella SHA-256 del archivo fuente", missionReference: "Referencia del mandato", dateLabel: "Fecha del informe", scopeLabel: "Alcance / marco de referencia", confidential: "CONFIDENCIAL — Difusión restringida", footer: "e-META LABS SASU · Ensamblaje HTML del informe — V4.5.5", dsoUnit: "días", kpiAria: "Indicadores clave de rendimiento" },
  "AR-RTL": { lang: "ar", dir: "rtl", title: "تقرير التدقيق الاستراتيجي", subtitle: "التحليل المالي والمخاطر والتوصيات", kpis: ["الإيرادات قبل الضريبة", "الأرباح قبل الفوائد والضرائب", "صافي النتيجة", "أيام التحصيل"], missing: "غير متوفر", visualizations: "التصورات البيانية", evidence: "الإغلاق الإثباتي", proof: "التحقق من بصمة الملف والطابع الزمني", proofMechanism: "SHA-256 وOpenTimestamps", sha256Label: "بصمة SHA-256 للملف المصدر", missionReference: "مرجع المهمة", dateLabel: "تاريخ التقرير", scopeLabel: "النطاق / الإطار المرجعي", confidential: "سري — تداول محدود", footer: "e-META LABS SASU · تجميع تقرير HTML — V4.5.5", dsoUnit: "يوم", kpiAria: "مؤشرات الأداء الرئيسية" }
}[language];

const escapeHtml = (value) => String(value)
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

function sanitizeFormulaArtifacts(s) {
  let out = String(s || "");
  out = out
    .replace(/ΝΙΝΕΑ/g, 'NINEA')
    .replace(/\b20,([123])\b/g, '20.$1')
    .replace(/1\s*~?\s*(?:EUR|€)\s*=\s*655,957\s*~?\s*FCFA/gi, '1 € = 655,957 FCFA')
    .replace(/(\d[\d\s.,]*)\s{2,}(\d[\d\s.,]*\s*%)/g, '$1 × $2')
    .replace(/Μ€/g, "M€")
    .replace(/(\d[\d\s.,]*)\s*M\s*E\b/gi, "$1 M€")
    .replace(/<{3,}\s*([^»\r\n]*?)\s*»/g, "« $1 »")
    .replace(/\bA\[\s*\(([^)\r\n]*)\)\s*\]/g, "($1)")
    .replace(/\$\s*\(\s*1\s*\\in\s*=\s*([^)\r\n$]*)\)/gi, "$1")
    .replace(/\$\s*\(\s*1\s*\\in\s*=/gi, "")
    .replace(/\\epsilon\b/g, "€")
    .replace(/\\Delta\b/g, "Δ")
    .replace(/\\delta\b/g, "δ")
    .replace(/\\approx\b/g, "≈")
    .replace(/\\neq\b/g, "≠")
    .replace(/\\pm\b/g, "±")
    .replace(/\\leq?\b/g, "≤")
    .replace(/\\geq?\b/g, "≥")
    .replace(/\\times\b/g, "×")
    .replace(/\\div\b/g, "÷")
    .replace(/\\(?:rightarrow|to)\b/g, "→")
    .replace(/\^\s*\{\\circ\}\s*C\b/g, "°C")
    .replace(/\^\s*\\circ\s*C\b/g, "°C")
    .replace(/\^\s*\{?\s*\\circ\s*\}?\s*C\b/g, "°C")
    .replace(/\\theta\b/g, "0")
    .replace(/\\(?:left|right)\b/g, "")
    .replace(/_\s*\{([^{}]*)\}/g, "$1")
    .replace(/\bM\s*FCFA\b/gi, "M FCFA")
    .replace(/\b(m|k)\s*€/gi, (match, unit) => `${unit.toLowerCase() === "m" ? "M" : "k"}€`)
    .replace(/\b(m|k)\s*USD\b/gi, (match, unit) => `${unit.toLowerCase() === "m" ? "M" : "k"} USD`)
    .replace(/(\d)\s*[xX]\s*(?=\d)/g, "$1 × ");
  let previous;
  do {
    previous = out;
    out = out
      .replace(/_\s*\{([^{}]*)\}/g, "$1")
      .replace(/\\(?:d?frac|tfrac)\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "($1 / $2)")
      .replace(/\\(?!(?:d?frac|tfrac)\b)[a-zA-Z]+\s*\{([^{}]*)\}/g, "$1");
  } while (out !== previous && /\\[a-zA-Z]+\s*\{/.test(out));
  out = out
    .replace(/\$\$([\s\S]*?)\$\$/g, "$1")
    .replace(/\$([^$\r\n]+)\$/g, "$1")
    .replace(/\\+[a-zA-Z]+/g, "")
    .replace(/~/g, " ")
    .replace(/\s*°\s*C\b/g, "°C")
    .replace(/[ \t]{2,}/g, " ");
  return out;
}

const cleanText = (value) => sanitizeFormulaArtifacts(value);

const normalizeNumber = (value) => {
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Intl.NumberFormat(language === "EN" ? "en-US" : language === "ES" ? "es-ES" : language === "AR-RTL" ? "ar" : "fr-FR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(value);
  }
  return cleanText(value == null || value === "" ? locale.missing : value);
};

const normalizedKey = (value) => String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const findSourceValue = (aliases) => {
  const wanted = new Set(aliases.map(normalizedKey));
  const pending = [source];
  const visited = new Set();
  while (pending.length) {
    const current = pending.pop();
    if (!current || typeof current !== "object" || visited.has(current)) continue;
    visited.add(current);
    for (const [key, value] of Object.entries(current)) {
      if (wanted.has(normalizedKey(key))) {
        if (value && typeof value === "object" && !Array.isArray(value) && "value" in value) return value.value;
        return value;
      }
      if (value && typeof value === "object") pending.push(value);
    }
  }
  return null;
};

const fallbackText = cleanText([missionContextText, reportText].filter(Boolean).join("\n"));
const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const metricNumberPattern = "[-+]?\\d(?:[\\d\\s\\u00a0.,]*\\d)?(?:\\s*(?:(?:Mds?|Md|M|k)\\s*)?(?:M\\s*FCFA|FCFA|XOF|M€|k€|EUR|€|M\\s*USD|k\\s*USD|USD|AED|MAD|GBP|%|jours?|days?|días?))?";
const findTextValue = (aliases, options = {}) => {
  const labelPattern = aliases.map(escapeRegExp).join("|");
  const qualifierPattern = options.requireRealized
    ? "\\s+(?:(?:20\\d{2})\\s+)?(?:r[ée]alis[ée]|realized|realised|actual|realizado|realizada)(?:\\s+(?:en|pour|in|for))?(?:\\s+20\\d{2})?"
    : "";
  const metricPattern = new RegExp(
    `(?:${labelPattern})\\s*${qualifierPattern}\\s*(?:[:=|]\\s*|(?:is|are|was|were|est|s'élève à|atteint|totalise|se monte à|asciende a|equivale a)\\s+)?(${metricNumberPattern})`,
    "i"
  );
  const lines = fallbackText.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    for (let span = 1; span <= 3 && index + span <= lines.length; span += 1) {
      const match = lines.slice(index, index + span).join(" ").match(metricPattern);
      if (match) return match[1].trim();
    }
  }
  return null;
};

const findTextDsoValue = () => {
  const dayValuePattern = "([+-]?\\d[\\d\\s\\u00a0.,]*\\s*(?:jours?|j|days?|días?))";
  const labelPattern = /(?:\bDSO\b|délai moyen de recouvrement|délai de paiement clients|days sales outstanding|average collection period|días de ventas pendientes|plazo medio de cobro|أيام التحصيل)/i;
  const lines = fallbackText.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    for (let span = 1; span <= 3 && index + span <= lines.length; span += 1) {
      const text = lines.slice(index, index + span).join(" ");
      const label = labelPattern.exec(text);
      if (!label) continue;
      const tail = text.slice(label.index + label[0].length);
      const match = tail.match(new RegExp(`^[^\\d+-]{0,40}${dayValuePattern}`, "i"));
      if (match) return match[1].trim();
    }
  }
  return null;
};

const kpiDefinitions = [
  { key: "revenue", label: locale.kpis[0], aliases: ["ca_ht", "chiffre_affaires_ht", "revenue_ex_tax", "turnover_ex_vat"], textAliases: ["CA HT", "chiffre d'affaires HT", "chiffre d'affaires hors taxes", "revenus hors taxes", "revenue ex tax", "turnover ex vat", "ingresos sin impuestos", "الإيرادات قبل الضريبة"] },
  { key: "ebe", label: locale.kpis[1], aliases: ["ebe", "ebitda", "excédent_brut_exploitation"], textAliases: ["EBE", "EBITDA", "excédent brut d'exploitation", "earnings before interest taxes depreciation amortization", "الأرباح قبل الفوائد والضرائب والاستهلاك والإهلاك"] },
  { key: "netResult", label: locale.kpis[2], aliases: ["resultat_net", "résultat_net", "net_income", "net_result"], textAliases: ["résultat net", "net result", "net income", "resultado neto", "صافي النتيجة"] },
  { key: "dso", label: locale.kpis[3], aliases: ["dso", "dso_jours", "delai_paiement_clients"], textAliases: ["DSO", "délai de paiement clients", "délai moyen de recouvrement", "days sales outstanding", "average collection period", "días de ventas pendientes", "plazo medio de cobro", "أيام التحصيل"] }
];
const findChartKpiValue = (definition) => {
  const entries = Array.isArray(sourceChartData.indicators) ? sourceChartData.indicators : [];
  const aliases = new Set([definition.key, definition.label, ...definition.aliases, ...definition.textAliases].map(normalizedKey));
  const entry = entries.find((candidate) =>
    candidate && aliases.has(normalizedKey(candidate.label || candidate.name || candidate.metric || ""))
  );
  return entry ? entry.value ?? entry.amount ?? null : null;
};
const kpis = kpiDefinitions.map((definition) => {
  const structuredValue = findSourceValue(definition.aliases);
  const textValue = definition.key === "ebe"
    ? findTextValue(definition.textAliases, { requireRealized: true }) || findTextValue(definition.textAliases)
    : definition.key === "dso"
      ? findTextDsoValue() || findTextValue(definition.textAliases)
    : findTextValue(definition.textAliases);
  const value = structuredValue == null || structuredValue === ""
    ? textValue ?? findChartKpiValue(definition)
    : structuredValue;
  const displayValue = definition.key === "dso" && value != null && value !== ""
    ? (() => {
      const formatted = normalizeNumber(value);
      return /(?:jours?|j|days?|días?|يوم)\s*$/i.test(formatted) ? formatted : `${formatted} ${locale.dsoUnit}`;
    })()
    : value == null ? locale.missing : normalizeNumber(value);
  return { label: definition.label, value: displayValue };
});

const inlineMarkdown = (input) => {
  let text = escapeHtml(cleanText(input));
  text = text.replace(/`([^`]+)`/g, "<code>$1</code>");
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" rel="noopener noreferrer">$1</a>');
  text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/__([^_]+)__/g, "<strong>$1</strong>");
  text = text.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  text = text.replace(/_([^_]+)_/g, "<em>$1</em>");
  return text;
};

const isNumericTableCell = (value) => {
  const cell = cleanText(value).replace(/[*`]/g, "").trim().replace(/[.;,:!?]+$/, "");
  return /^(?:(?:€|\$|FCFA|XOF)\s*)?[+\-−]?\s*\d[\d\s\u00a0.,]*(?:\s*(?:(?:Mds?|Md|M|k)\s*)?(?:M\s*FCFA|FCFA|XOF|M€|k€|EUR|€|M\s*USD|k\s*USD|USD|AED|MAD|GBP|%|jours?|j|days?|días?|x))?$/i.test(cell);
};

const isTotalTableRow = (row) => {
  const label = cleanText(row[0] || "").replace(/[*`]/g, "").trim();
  return /^(?:(?:grand|overall)\s+)?(?:total(?: général)?|sous[- ]total|résultat(?: net)?(?: consolidé)?|resultat(?: net)?(?: consolidé)?|result(?: net)?(?: consolidated)?|net income|net result)\b/i.test(label);
};

const splitTableRow = (line) => {
  let text = line.trim();
  if (text.startsWith("|")) text = text.slice(1);
  if (text.endsWith("|") && !text.endsWith("\\|")) text = text.slice(0, -1);
  const cells = [];
  let cell = "";
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === "\\" && text[index + 1] === "|") {
      cell += "|";
      index += 1;
    } else if (text[index] === "|") {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += text[index];
    }
  }
  cells.push(cell.trim());
  return cells;
};
const parseRow = splitTableRow;
const isTableRowStart = (line) => /\|/.test(line) && !isTableSeparator(line);
const isTableRowEnd = (line) => /\|\s*$/.test(line) && !/\\\|\s*$/.test(line);
const isTableSeparator = (line) => /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
const isPunctuationNoise = (line) => !line.trim() || !/[\p{L}\p{N}]/u.test(line);

const hasPipeAhead = (lines, startIndex, maxLines = 12) => {
  for (let index = startIndex, scanned = 0; index < lines.length && scanned < maxLines; index += 1) {
    const candidate = lines[index].trim();
    if (!candidate) continue;
    if (/^(?:#{1,6}\s|[-*+]\s|>\s)/.test(candidate)) return false;
    if (/\|/.test(candidate)) return true;
    scanned += 1;
  }
  return false;
};

const readMarkdownRow = (lines, startIndex, expectedColumns = 0) => {
  if (startIndex >= lines.length) return null;
  if (!isTableRowStart(lines[startIndex]) &&
    (!expectedColumns || !hasPipeAhead(lines, startIndex + 1, 3))) return null;
  let text = lines[startIndex].trim();
  let nextIndex = startIndex + 1;
  while (nextIndex < lines.length) {
    if (isTableRowEnd(text)) return { text, nextIndex };
    const continuation = lines[nextIndex].trim();
    if (!continuation) {
      let followingIndex = nextIndex + 1;
      while (followingIndex < lines.length && !lines[followingIndex].trim()) followingIndex += 1;
      const followingLine = followingIndex < lines.length ? lines[followingIndex].trim() : "";
      if (isTableSeparator(followingLine) ||
        (expectedColumns && splitTableRow(text).length >= expectedColumns && isTableRowStart(followingLine))) {
        return { text, nextIndex: followingIndex };
      }
      if (expectedColumns && splitTableRow(text).length >= expectedColumns) {
        const lineAfterContinuation = followingIndex + 1 < lines.length ? lines[followingIndex + 1].trim() : "";
        if (followingLine && !/\|/.test(followingLine) && /\|/.test(lineAfterContinuation)) {
          nextIndex += 1;
          continue;
        }
        return { text, nextIndex, endedAtBlank: true };
      }
      nextIndex += 1;
      continue;
    }
    if (/^(?:#{1,6}\s|[-*+]\s|>\s)/.test(continuation) || isTableSeparator(continuation)) {
      return { text, nextIndex };
    }
    if (!expectedColumns && isTableRowStart(continuation) &&
      splitTableRow(text).length >= 2 && splitTableRow(continuation).length >= 2) {
      return { text, nextIndex };
    }
    if (expectedColumns && isTableRowStart(continuation) &&
      splitTableRow(continuation).length >= expectedColumns &&
      (continuation.startsWith("|") || splitTableRow(text).length >= expectedColumns)) {
      return { text, nextIndex };
    }
    if (expectedColumns && splitTableRow(text).length >= expectedColumns &&
      !/\|/.test(continuation)) {
      const followingLine = nextIndex + 1 < lines.length ? lines[nextIndex + 1].trim() : "";
      if (!/\|/.test(followingLine)) return { text, nextIndex };
    }
    let continuationContent = continuation.replace(/^\|/, "");
    if (isTableRowEnd(continuation)) continuationContent = continuationContent.replace(/\|\s*$/, "");
    nextIndex += 1;
    text += ` ${continuationContent}`;
    if (isTableRowEnd(continuation) && (!expectedColumns || splitTableRow(text).length >= expectedColumns)) text += " |";
  }
  return { text, nextIndex };
};

const skipBlankLines = (lines, index) => {
  let nextIndex = index;
  while (nextIndex < lines.length && !lines[nextIndex].trim()) nextIndex += 1;
  return nextIndex;
};

const readMarkdownTable = (lines, startIndex) => {
  const header = readMarkdownRow(lines, startIndex);
  if (!header) return null;
  const separatorIndex = skipBlankLines(lines, header.nextIndex);
  const headings = parseRow(header.text);
  const hasSeparator = separatorIndex < lines.length && isTableSeparator(lines[separatorIndex]);
  const firstBodyIndex = hasSeparator ? separatorIndex + 1 : separatorIndex;
  if (!hasSeparator) {
    const firstBodyRow = readMarkdownRow(lines, firstBodyIndex, headings.length);
    if (!firstBodyRow || isTableSeparator(firstBodyRow.text)) return null;
  }
  const bodyRows = [];
  let nextIndex = firstBodyIndex;
  while (nextIndex < lines.length) {
    nextIndex = skipBlankLines(lines, nextIndex);
    if (nextIndex >= lines.length) break;
    const row = readMarkdownRow(lines, nextIndex, headings.length);
    if (!row) break;
    if (row.endedAtBlank) {
      const parsedCells = parseRow(row.text);
      const isEmptyOrNoiseRow = parsedCells.every((cell) => !cell.replace(/[*`~_|\-–—()[\]]/g, "").trim());
      if (!isEmptyOrNoiseRow) bodyRows.push(parsedCells);
      return { headings, bodyRows, nextIndex: row.nextIndex };
    }
    const followingIndex = skipBlankLines(lines, row.nextIndex);
    if (followingIndex < lines.length && isTableSeparator(lines[followingIndex])) break;
    const followingRow = readMarkdownRow(lines, followingIndex, headings.length);
    if (followingRow && isTableSeparator(followingRow.text)) break;
    if (!isTableSeparator(row.text)) {
      const parsedCells = parseRow(row.text);
      const isEmptyOrNoiseRow = parsedCells.every((cell) => !cell.replace(/[*`~_|\-–—()[\]]/g, "").trim());
      if (!isEmptyOrNoiseRow) bodyRows.push(parsedCells);
    }
    nextIndex = row.nextIndex;
  }
  return { headings, bodyRows, nextIndex };
};

const markdownChapterNumber = (line) => {
  const heading = line.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/);
  if (!heading) return null;
  const title = heading[1].replace(/^\*\*|\*\*$/g, "").trim();
  const number = title.match(/^(?:(?:chapter|chapitre|cap[ií]tulo)\s+)?0*(\d{1,2})(?:\.\d+)?(?:[.)\s:—–-]|$)/i);
  return number ? Number(number[1]) : null;
};

const isRiskMatrix = (headings) => {
  const labels = headings.map((heading) => ({
    raw: String(heading).toLowerCase(),
    key: normalizedKey(heading)
  }));
  const hasRisk = labels.some(({ raw, key }) =>
    /risque|risk|riesgo|مخاطر/.test(raw) || /risque|risk|riesgo/.test(key));
  const hasProbability = labels.some(({ raw, key }) =>
    /احتمال|probabil|likelihood|chance/.test(raw) ||
    /^(?:p|p\d+|probabilite|probability|probabilidad|likelihood|chance)$/.test(key));
  const hasImpact = labels.some(({ raw, key }) =>
    /تأثير|اثر|impact|severity|consequence/.test(raw) ||
    /^(?:i|i\d+|impact|impacto|severity|consequence)$/.test(key));
  return hasRisk && hasProbability && hasImpact;
};

const hardenCabinetTypographyAndTables = (markdown) => {
  const lines = cleanText(markdown).replace(/\r\n?/g, "\n").split("\n");
  const output = [];
  const chapter13Matrices = new Set();
  let chapterNumber = null;
  for (let index = 0; index < lines.length;) {
    const detectedChapter = markdownChapterNumber(lines[index]);
    if (detectedChapter !== null) chapterNumber = detectedChapter;
    const table = readMarkdownTable(lines, index);
    if (!table) {
      output.push(lines[index]);
      index += 1;
      continue;
    }

    if (chapterNumber === 13 && isRiskMatrix(table.headings)) {
      const signature = JSON.stringify([
        table.headings.map((cell) => cleanText(cell).normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase()),
        table.bodyRows.map((row) => row.map((cell) => cleanText(cell).normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase()))
      ]);
      if (chapter13Matrices.has(signature)) {
        index = table.nextIndex > index ? table.nextIndex : index + 1;
        continue;
      }
      chapter13Matrices.add(signature);
    }

    output.push(`| ${table.headings.map((cell) => cleanText(cell).replace(/\s+/g, " ").trim()).join(" | ")} |`);
    output.push(`| ${table.headings.map(() => "---").join(" | ")} |`);
    for (const row of table.bodyRows) {
      output.push(`| ${table.headings.map((_, column) => cleanText(row[column] || "").replace(/\s+/g, " ").trim()).join(" | ")} |`);
    }
    index = table.nextIndex > index ? table.nextIndex : index + 1;
  }
  return output.join("\n");
};

const appendSourceFingerprintToProofChapter = (markdown, fingerprint) => {
  const sha256 = String(fingerprint || "").trim();
  if (!/^[a-f\d]{64}$/i.test(sha256)) return markdown;
  const lines = String(markdown || "").split("\n");
  let headingIndex = lines.findIndex((line) =>
    /^\s{0,3}#{1,6}\s+20[.,]3(?:\b|[.:—–\s])/i.test(line));
  if (headingIndex < 0) {
    headingIndex = lines.findIndex((line) =>
      /^\s{0,3}#{1,6}\s+.*(?:dispositif probatoire|probatory|cierre probatorio|الإثبات)/i.test(line));
  }
  if (headingIndex < 0) return markdown;

  const nextHeadingOffset = lines.slice(headingIndex + 1).findIndex((line) => /^\s{0,3}#{1,6}\s+/.test(line));
  const sectionEnd = nextHeadingOffset < 0 ? lines.length : headingIndex + 1 + nextHeadingOffset;
  if (lines.slice(headingIndex + 1, sectionEnd).some((line) => line.toLowerCase().includes(sha256.toLowerCase()))) {
    return markdown;
  }
  lines.splice(headingIndex + 1, 0, `${locale.sha256Label} : ${sha256}`);
  return lines.join("\n");
};

const extractMarkdownTables = (markdown) => {
  const lines = cleanText(markdown).replace(/\r\n?/g, "\n").split("\n");
  const tables = [];
  for (let index = 0; index < lines.length;) {
    const table = readMarkdownTable(lines, index);
    if (table) {
      tables.push(table);
      index = table.nextIndex;
    } else {
      index += 1;
    }
  }
  return tables;
};

const renderMarkdown = (markdown) => {
  const lines = cleanText(markdown).replace(/\r\n?/g, "\n").split("\n");
  const html = [];
  let listType = "";
  const closeList = () => {
    if (listType) html.push(`</${listType}>`);
    listType = "";
  };
  for (let index = 0; index < lines.length;) {
    const line = lines[index];
    const table = readMarkdownTable(lines, index);
    if (table) {
      closeList();
      html.push("<div class=\"table-wrap\"><table class=\"cabinet-table\"><thead><tr>");
      html.push(table.headings.map((cell) => `<th>${inlineMarkdown(cell)}</th>`).join(""));
      html.push("</tr></thead><tbody>");
      for (const row of table.bodyRows) {
        html.push(isTotalTableRow(row) ? "<tr class=\"total-row\">" : "<tr>");
        for (let column = 0; column < table.headings.length; column += 1) {
          const cell = row[column] || "";
          html.push(`<td${isNumericTableCell(cell) ? ' class="numeric"' : ""}>${inlineMarkdown(cell)}</td>`);
        }
        html.push("</tr>");
      }
      html.push("</tbody></table></div>");
      index = table.nextIndex;
      continue;
    }

    if (isPunctuationNoise(line)) {
      index += 1;
      continue;
    }
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      closeList();
      const level = Math.min(heading[1].length, 6);
      html.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`);
      index += 1;
      continue;
    }
    const epistemic = line.match(/^\s*(?:[-*+]\s*)?(?:\*\*)?(FAIT|FACT|HECHO|حقيقة|HYPOTHÈSE|ASSUMPTION|HIPÓTESIS|فرضية|INFO MANQUANTE|MISSING INFO|INFO FALTANTE|معلومة ناقصة|RECOMMANDATION|RECOMMENDATION|RECOMENDACIÓN|توصية)(?:\*\*)?\s*[:：—–-]\s*(.+)$/i);
    if (epistemic) {
      closeList();
      const label = epistemic[1];
      const normalizedLabel = normalizedKey(label);
      const kind = /^(?:fait|fact|hecho)$/.test(normalizedLabel) || label === "حقيقة" ? "fact" :
        /^(?:hypothese|assumption|hipotesis)$/.test(normalizedLabel) || label === "فرضية" ? "hypothesis" :
          /^(?:infomanquante|missinginfo|infofaltante)$/.test(normalizedLabel) || label === "معلومة ناقصة" ? "missing" : "recommendation";
      html.push(`<aside class="epistemic-box epistemic-box--${kind}"><strong>${inlineMarkdown(label)}</strong><div>${inlineMarkdown(epistemic[2])}</div></aside>`);
      index += 1;
      continue;
    }
    const unordered = line.match(/^\s*[-*+]\s+(.+)$/);
    const ordered = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (unordered || ordered) {
      const nextType = unordered ? "ul" : "ol";
      if (listType !== nextType) {
        closeList();
        listType = nextType;
        html.push(`<${listType}>`);
      }
      html.push(`<li>${inlineMarkdown((unordered || ordered)[1])}</li>`);
      index += 1;
      continue;
    }
    closeList();
    if (/^\s*>\s?/.test(line)) {
      html.push(`<blockquote>${inlineMarkdown(line.replace(/^\s*>\s?/, ""))}</blockquote>`);
    } else {
      html.push(`<p>${inlineMarkdown(line)}</p>`);
    }
    index += 1;
  }
  closeList();
  return html.join("\n");
};

const chartData = sourceChartData;
const chartDefinitions = [
  { key: "indicators", title: { FR: "Indicateurs documentés", EN: "Documented indicators", ES: "Indicadores documentados", "AR-RTL": "المؤشرات الموثقة" }[language], kind: "bars" },
  { key: "maturity", title: { FR: "Score de maturité", EN: "Maturity score", ES: "Puntuación de madurez", "AR-RTL": "درجة النضج" }[language], kind: "gauge" },
  { key: "trend", title: { FR: "Évolution documentée", EN: "Documented trend", ES: "Evolución documentada", "AR-RTL": "التطور الموثق" }[language], kind: "line" },
  { key: "risks", title: { FR: "Cartographie des risques", EN: "Risk map", ES: "Mapa de riesgos", "AR-RTL": "خريطة المخاطر" }[language], kind: "scatter" },
  { key: "allocation", title: { FR: "Répartition documentée", EN: "Documented allocation", ES: "Distribución documentada", "AR-RTL": "التوزيع الموثق" }[language], kind: "donut" }
];

const fallbackTables = extractMarkdownTables(fallbackText);
const parseChartNumber = (value) => {
  if (typeof value === "number") return value;
  const raw = String(value == null ? "" : value).trim();
  if (!raw) return NaN;
  const fraction = raw.match(/^([+-]?\d+(?:[.,]\d+)?)\s*\/\s*100\b/);
  let number = (fraction ? fraction[1] : raw).replace(/[^\d,.-]/g, "");
  if (!/\d/.test(number)) return NaN;
  const comma = number.lastIndexOf(",");
  const dot = number.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) {
    number = comma > dot ? number.replace(/\./g, "").replace(",", ".") : number.replace(/,/g, "");
  } else if (comma >= 0) {
    number = number.replace(",", ".");
  }
  const parsed = Number(number);
  return Number.isFinite(parsed) ? parsed : NaN;
};

const findPeriodLabel = (value) => /^(?:20\d{2}|(?:année|an|year|año)\s*[1-5]|T[1-4]\s*20\d{2}|السنة\s*[1-5])$/i.test(String(value || "").trim());
const findTextTrendValues = () => {
  for (const table of fallbackTables) {
    const periodColumns = table.headings.map((heading, index) => findPeriodLabel(heading) ? index : -1).filter((index) => index > 0);
    if (periodColumns.length >= 2) {
      const metricRow = table.bodyRows.find((row) => {
        const label = normalizedKey(row[0]);
        const isFinancialMetric = /^(?:caht|chiffreaffaires|ebe|ebitda|revenue|ingresos|resultatnet|resultadoneto|netresult|netincome)/.test(label) ||
          String(row[0] || "").includes("الإيرادات");
        return isFinancialMetric && periodColumns.some((index) => Number.isFinite(parseChartNumber(row[index])));
      });
      if (metricRow) {
        return periodColumns.map((index) => ({
          label: table.headings[index],
          value: parseChartNumber(metricRow[index])
        })).filter((entry) => Number.isFinite(entry.value));
      }
    }
    if (findPeriodLabel(table.headings[0])) {
      const values = table.bodyRows.map((row) => ({
        label: row[0],
        value: parseChartNumber(row[1])
      })).filter((entry) => findPeriodLabel(entry.label) && Number.isFinite(entry.value));
      if (values.length >= 2) return values;
    }
  }
  const values = [];
  const pattern = /((?:20\d{2}|(?:année|an|year|año)\s*[1-5]))\s*[:=|—-]?\s*[^|\r\n]*?([+-]?\d[\d,.]*)/gi;
  for (const line of fallbackText.split(/\r?\n/)) {
    let match;
    while ((match = pattern.exec(line)) !== null) {
      const value = parseChartNumber(match[2]);
      if (Number.isFinite(value)) values.push({ label: match[1], value });
    }
  }
  return values;
};

const findTextRiskValues = () => {
  for (const table of fallbackTables) {
    const headers = table.headings.map(normalizedKey);
    const probabilityIndex = headers.findIndex((header) => /probabilite|probability|likelihood/.test(header) || header === "p");
    const impactIndex = headers.findIndex((header) => /impact|consequence|severity/.test(header) || header === "i");
    if (probabilityIndex < 0 || impactIndex < 0) continue;
    const values = table.bodyRows.map((row) => ({
      label: row[0] || "Risk",
      likelihood: parseChartNumber(row[probabilityIndex]),
      impact: parseChartNumber(row[impactIndex])
    })).filter((entry) => Number.isFinite(entry.likelihood) && Number.isFinite(entry.impact));
    if (values.length) return values;
  }
  const values = [];
  const pattern = /([^|;]{1,60}?)\s*(?:[:=-]\s*)?(?:probabilit[ée]|probability|likelihood|P)\s*[:=]\s*(-?\d+(?:[,.]\d+)?)\s*[,;|]\s*(?:impact|I)\s*[:=]\s*(-?\d+(?:[,.]\d+)?)/gi;
  for (const line of fallbackText.split(/\r?\n/)) {
    let match;
    while ((match = pattern.exec(line)) !== null) {
      values.push({ label: match[1].trim(), likelihood: parseChartNumber(match[2]), impact: parseChartNumber(match[3]) });
    }
  }
  return values;
};

const findTextAllocationValues = () => {
  for (const table of fallbackTables) {
    const headers = table.headings.map(normalizedKey);
    const valueIndex = headers.findIndex((header, index) =>
      index > 0 && /allocation|repartition|distribution|montant|amount|value|share|part|poids|pourcentage|percent/.test(header)
    );
    if (valueIndex < 0) continue;
    const values = table.bodyRows.map((row) => ({
      label: row[0] || "Allocation",
      value: parseChartNumber(row[valueIndex])
    })).filter((entry) => Number.isFinite(entry.value));
    if (values.length) return values;
  }
  if (!/(allocation|répartition|distribution|capital|financement)/i.test(fallbackText)) return [];
  const values = [];
  const pattern = /([A-Za-zÀ-ÿ][^,:;|]{1,35})\s*(?:[:=]\s*|\s+)([+-]?\d+(?:[,.]\d+)?)\s*%/g;
  for (const line of fallbackText.split(/\r?\n/)) {
    let match;
    while ((match = pattern.exec(line)) !== null) {
      values.push({ label: match[1].trim(), value: parseChartNumber(match[2]) });
    }
  }
  return values;
};

const readChartValues = (key) => {
  let values = Array.isArray(chartData[key]) ? chartData[key] : null;
  if (key === "indicators") {
    const extractedKpis = kpis.map((kpi) => {
      const numeric = parseChartNumber(kpi.value);
      return Number.isFinite(numeric) ? { label: kpi.label, value: numeric } : null;
    }).filter(Boolean);
    const additionalValues = (values || []).filter((entry) => {
      if (!entry || !Number.isFinite(parseChartNumber(entry.value))) return false;
      const label = normalizedKey(entry.label || entry.name || entry.metric || "");
      return !kpiDefinitions.some((definition) =>
        [definition.key, definition.label, ...definition.aliases, ...definition.textAliases]
          .some((alias) => normalizedKey(alias) === label)
      );
    });
    values = [...extractedKpis, ...additionalValues];
  } else if (key === "maturity") {
    const aliases = ["score_maturite", "maturity_score", "score_actuel", "indice_maturite"];
    const textAliases = ["score de maturité", "score maturité", "maturity score", "maturité", "maturity", "puntuación de madurez", "índice de madurez", "درجة النضج", "معدل النضج"];
    const chartScores = (values || []).filter((entry) => entry && Number.isFinite(parseChartNumber(entry.value)));
    const nonZeroChartScore = chartScores.find((entry) => parseChartNumber(entry.value) !== 0);
    const structuredRaw = findSourceValue(aliases);
    const structuredScore = parseChartNumber(structuredRaw);
    const textRaw = findTextValue(textAliases);
    const textScore = parseChartNumber(textRaw);
    if (nonZeroChartScore) {
      values = [nonZeroChartScore];
    } else if (Number.isFinite(structuredScore) && structuredScore !== 0) {
      values = [{ label: "Score", value: structuredScore }];
    } else if (Number.isFinite(textScore) && textScore !== 0) {
      values = [{ label: "Score", value: textScore }];
    } else if (chartScores.length) {
      values = chartScores;
    } else if (Number.isFinite(structuredScore)) {
      values = [{ label: "Score", value: structuredScore }];
    } else if (Number.isFinite(textScore)) {
      values = [{ label: "Score", value: textScore }];
    } else {
      values = [];
    }
  } else if (key === "trend") {
    const validValues = (values || []).filter((entry) => entry && Number.isFinite(parseChartNumber(entry.value)));
    if (validValues.length < 2) {
      const textValues = findTextTrendValues();
      values = textValues.length >= 2 ? textValues : validValues;
    } else {
      values = validValues;
    }
  } else if (key === "risks") {
    const validValues = (values || []).filter((entry) =>
      entry && Number.isFinite(parseChartNumber(entry.likelihood == null ? entry.x : entry.likelihood)) &&
      Number.isFinite(parseChartNumber(entry.impact == null ? entry.y : entry.impact))
    );
    values = validValues.length ? validValues : findTextRiskValues();
  } else if (key === "allocation") {
    const validValues = (values || []).filter((entry) => entry && Number.isFinite(parseChartNumber(entry.value)));
    values = validValues.length ? validValues : findTextAllocationValues();
  }
  if (!Array.isArray(values)) return [];
  if (key === "risks") {
    return values.filter((entry) =>
      entry && Number.isFinite(parseChartNumber(entry.likelihood == null ? entry.x : entry.likelihood)) &&
      Number.isFinite(parseChartNumber(entry.impact == null ? entry.y : entry.impact))
    );
  }
  return values.map((entry) => entry && ({ ...entry, value: parseChartNumber(entry.value) }))
    .filter((entry) => entry && Number.isFinite(entry.value));
};

const svgText = (text, x, y, anchor) =>
  `<text x="${x}" y="${y}" text-anchor="${anchor || "middle"}" direction="ltr" style="direction:ltr;unicode-bidi:bidi-override">${escapeHtml(text)}</text>`;

const renderChart = (definition) => {
  const values = readChartValues(definition.key).slice(0, 6);
  if (!values.length || (definition.kind === "line" && values.length < 2)) return "";
  if (definition.kind === "donut" && values.every((entry) => Number(entry.value) <= 0)) return "";
  const title = escapeHtml(definition.title);
  let graphic = "";
  if (values.length && definition.kind === "bars") {
    const maximum = Math.max(...values.map((entry) => Math.abs(Number(entry.value))), 1);
    graphic = values.map((entry, index) => {
      const width = Math.max(4, Math.abs(Number(entry.value)) / maximum * 250);
      const y = 44 + index * 36;
      return `<rect x="148" y="${y}" width="${width.toFixed(1)}" height="20" rx="4" fill="#13b8a6"/>${svgText(String(entry.label || ""), 138, y + 15, "end")}${svgText(normalizeNumber(entry.value), Math.min(420, 158 + width), y + 15, "start")}`;
    }).join("");
  } else if (values.length && definition.kind === "gauge") {
    const score = Math.max(0, Math.min(100, Number(values[0].value)));
    const circumference = 2 * Math.PI * 58;
    graphic = `<circle cx="250" cy="112" r="58" fill="none" stroke="#e6edf2" stroke-width="16"/><circle cx="250" cy="112" r="58" fill="none" stroke="#13b8a6" stroke-width="16" stroke-dasharray="${(circumference * score / 100).toFixed(1)} ${circumference.toFixed(1)}" transform="rotate(-90 250 112)"/>${svgText(`${normalizeNumber(score)} / 100`, 250, 119)}`;
  } else if (values.length && definition.kind === "line") {
    const min = Math.min(...values.map((entry) => Number(entry.value)));
    const max = Math.max(...values.map((entry) => Number(entry.value)));
    const points = values.map((entry, index) => {
      const x = 70 + (values.length === 1 ? 0 : index * 360 / (values.length - 1));
      const y = 170 - ((Number(entry.value) - min) / (max - min || 1)) * 112;
      return { x, y };
    });
    graphic = `<polyline points="${points.map((point) => `${point.x},${point.y.toFixed(1)}`).join(" ")}" fill="none" stroke="#13b8a6" stroke-width="4"/>${points.map((point, index) =>
      `<circle cx="${point.x}" cy="${point.y.toFixed(1)}" r="5" fill="#0a192f"/>${svgText(normalizeNumber(values[index].value), point.x, Math.max(42, point.y - 10))}${svgText(values[index].label || "", point.x, 205)}`
    ).join("")}`;
  } else if (values.length && definition.kind === "scatter") {
    graphic = values.map((entry, index) => {
      const x = 70 + Math.max(0, Math.min(100, Number(entry.likelihood || entry.x || 0))) * 3.6;
      const y = 190 - Math.max(0, Math.min(100, Number(entry.impact || entry.y || 0))) * 1.5;
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7" fill="${["#13b8a6", "#f0a33a", "#e36b6b"][index % 3]}"/>`;
    }).join("");
  } else if (values.length && definition.kind === "donut") {
    const total = values.reduce((sum, entry) => sum + Math.max(0, Number(entry.value)), 0);
    let offset = 0;
    graphic = values.map((entry, index) => {
      const fraction = total ? Math.max(0, Number(entry.value)) / total : 0;
      const circumference = 2 * Math.PI * 58;
      const segment = `<circle cx="250" cy="112" r="58" fill="none" stroke="${["#13b8a6", "#0a192f", "#f0a33a", "#73879a", "#e36b6b", "#96a6b5"][index]}" stroke-width="24" stroke-dasharray="${(circumference * fraction).toFixed(1)} ${circumference.toFixed(1)}" stroke-dashoffset="${(-circumference * offset).toFixed(1)}" transform="rotate(-90 250 112)"/>`;
      offset += fraction;
      return segment;
    }).join("");
  }
  if (!graphic) return "";
  return `<figure class="chart"><figcaption>${title}</figcaption><svg viewBox="0 0 500 220" role="img" aria-label="${title}" direction="ltr" style="direction:ltr">${svgText(definition.title, 250, 25)}${graphic}</svg></figure>`;
};

const missionReference = String(source.reference_mission || source.Mission_Ref || source.Code_Mission || "").trim();
const title = escapeHtml(source.titre_rapport || source.mission_nom || locale.title);
const reportDate = cleanText(source.date_rapport || source.date_generation || source.generated_at || source.created_at || new Date().toISOString().slice(0, 10));
const reportScope = flattenText(source.perimetre_mission || source.perimetre || source.scope || source.secteur_nom || source.secteur_selectionne || source.secteur)
  .replace(/\s*\n\s*/g, " · ").trim() || locale.missing;
const hardenedReportText = hardenCabinetTypographyAndTables(reportText);
const sourceFingerprint = source.empreinte_sha256 || response.empreinte_sha256 || findSourceValue(["empreinte_sha256", "sha256"]);
const reportWithFingerprint = appendSourceFingerprintToProofChapter(hardenedReportText, sourceFingerprint);
const renderedReport = renderMarkdown(reportWithFingerprint);
const charts = chartDefinitions.map(renderChart).filter(Boolean).join("\n");
const visualizations = charts
  ? `<section class="visualizations-section" aria-labelledby="visualizations-title"><h2 id="visualizations-title">${escapeHtml(locale.visualizations)}</h2><div class="charts">${charts}</div></section>`
  : "";
const kpiCards = kpis.map((kpi) => `<article class="kpi"><div class="kpi-label">${escapeHtml(kpi.label)}</div><div class="kpi-value">${escapeHtml(kpi.value)}</div></article>`).join("\n");
const htmlContent = `<!doctype html>
<html lang="${locale.lang}" dir="${locale.dir}" data-languages="FR,EN,ES,AR-RTL">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="e-META LABS — Assemblage HTML universel V4.5.5">
<meta name="supported-languages" content="FR, EN, ES, AR-RTL">
<meta name="supported-currencies" content="M FCFA, FCFA, XOF, EUR, M€, k€, USD, M USD, k USD, AED, MAD, GBP">
<title>${title}</title>
<style>
@page{size:A4;margin:16mm 14mm}
:root{color-scheme:light;--ink:#15283d;--teal:#117c78;--muted:#58697a;--line:#d5dde3;--paper:#fff;--wash:#f4f7f8}
*{box-sizing:border-box}body{margin:0;background:#edf1f3;color:var(--ink);font:10.5pt/1.52 Arial,Helvetica,sans-serif;direction:${locale.dir}}
.page{max-width:210mm;margin:0 auto;padding:16mm 14mm;background:var(--paper)}
.report-header{border-bottom:1.5px solid var(--teal);padding:0 0 8mm;margin:0 0 7mm;break-inside:avoid;page-break-inside:avoid}
.brand{font-size:10pt;font-weight:700;letter-spacing:.11em;text-transform:uppercase;color:var(--teal);margin:0 0 6mm}
h1,h2,h3{line-height:1.25;color:var(--ink);break-after:avoid;page-break-after:avoid}
h1{font-size:25pt;letter-spacing:-.02em;margin:0 0 2mm}h2{font-size:16pt;margin:9mm 0 4mm}h3{font-size:12pt;margin:6mm 0 2mm}
.subtitle{font-size:11pt;color:var(--muted);margin:0 0 6mm}
.report-meta{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4mm 8mm;margin:0}
.report-meta>div{min-width:0}.meta-label{display:block;color:var(--muted);font-size:8pt;letter-spacing:.055em;text-transform:uppercase;margin-bottom:1mm}.report-meta strong{font-size:9.5pt;font-weight:600;overflow-wrap:anywhere}
.confidentiality{margin:5mm 0 0;color:#7a4141;font-size:8pt;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
.kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:3mm;margin:0 0 7mm}.kpi{border:1px solid var(--line);border-top:2px solid var(--teal);padding:4mm;background:#fff;min-width:0}.kpi-label{font-size:8.5pt;color:var(--muted)}.kpi-value{font-size:11pt;font-weight:700;margin-top:2mm;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.charts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3mm}.chart{border:1px solid var(--line);margin:0;padding:3mm;min-width:0;background:#fff}.chart figcaption{font-size:9.5pt;font-weight:700;color:var(--ink);padding:1mm 1mm 2mm}.chart svg{display:block;width:100%;height:auto}.chart text{font:12px Arial,Helvetica,sans-serif;fill:var(--ink)}
.kpi,.kpi-card,.chart,.viz-card,.chart-card{break-inside:avoid;page-break-inside:avoid}.charts>.chart:nth-child(odd):last-child{grid-column:1/-1}
.report{margin-top:8mm}.report p{margin:2.5mm 0}.report li{margin:1mm 0}.report blockquote{margin:3mm 0;padding:3mm 4mm;border-inline-start:2px solid var(--teal);background:var(--wash);break-inside:avoid;page-break-inside:avoid}
.epistemic-box{margin:3mm 0;padding:3mm 4mm;border-inline-start:2px solid #71869a;background:#f5f7f8;break-inside:avoid;page-break-inside:avoid}.epistemic-box>strong{display:block;font-size:8pt;letter-spacing:.045em;text-transform:uppercase;margin-bottom:1mm}.epistemic-box--hypothesis{border-color:#9a751e;background:#fbf8ef}.epistemic-box--missing{border-color:#a34c43;background:#fbf3f2}.epistemic-box--recommendation{border-color:var(--teal);background:#f0f7f6}
.table-wrap{overflow-x:auto;margin:4mm 0;break-inside:avoid;page-break-inside:avoid}table.cabinet-table{border-collapse:collapse;width:100%;font-size:9pt;break-inside:avoid;page-break-inside:avoid}table.cabinet-table thead{display:table-header-group}table.cabinet-table tr{break-inside:avoid;page-break-inside:avoid}table.cabinet-table th,table.cabinet-table td{border:1px solid var(--line);padding:2mm 2.2mm;text-align:start;vertical-align:top}table.cabinet-table th{background:#e8eef1;color:#23394d;font-weight:700;text-align:start}table.cabinet-table td.numeric{direction:ltr;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}table.cabinet-table .total-row td{font-weight:700;background:#f1f5f6;border-top:1.5px solid #9aabb7}
.evidence{margin-top:9mm;padding:4mm;border:1px solid var(--line);background:#f7f9fa;break-inside:avoid;page-break-inside:avoid}.evidence h2{margin:0 0 2mm}.evidence a{color:#086b67;font-weight:700;overflow-wrap:anywhere}footer{margin-top:7mm;padding-top:3mm;border-top:1px solid var(--line);font-size:8pt;color:var(--muted)}
@media(max-width:700px){.page{padding:22px 14px}.report-meta{grid-template-columns:1fr}.kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.charts{grid-template-columns:1fr}}
@media print{body{background:#fff}.page{max-width:none;padding:0}.table-wrap{overflow:visible}.kpi,.kpi-card,.chart,.viz-card,.chart-card,table,.epistemic-box,.report-header,.evidence{break-inside:avoid;page-break-inside:avoid}a{color:inherit;text-decoration:none}}
</style>
</head>
<body><main class="page">
<header class="report-header"><div class="brand">e-META LABS</div><h1>${title}</h1><p class="subtitle">${escapeHtml(locale.subtitle)}</p><div class="report-meta"><div><span class="meta-label">${escapeHtml(locale.missionReference)}</span><strong>${escapeHtml(missionReference || locale.missing)}</strong></div><div><span class="meta-label">${escapeHtml(locale.dateLabel)}</span><strong>${escapeHtml(reportDate)}</strong></div><div><span class="meta-label">${escapeHtml(locale.scopeLabel)}</span><strong>${escapeHtml(reportScope)}</strong></div></div><p class="confidentiality">${escapeHtml(locale.confidential)}</p></header>
<section class="kpis" aria-label="${escapeHtml(locale.kpiAria)}">${kpiCards}</section>
${visualizations}
<article class="report">${renderedReport}</article>
<section class="evidence"><h2>${escapeHtml(locale.evidence)}</h2><p>${escapeHtml(locale.proof)} — ${escapeHtml(locale.proofMechanism)}.</p><a href="https://e-metalabs.com/tracker.html" rel="noopener noreferrer">https://e-metalabs.com/tracker.html</a></section>
<footer>${escapeHtml(locale.footer)}</footer>
</main></body></html>`;

return {
  json: {
    ...source,
    ...response,
    language: language,
    htmlContent,
    html_final: htmlContent,
    pdfOptions: source.pdfOptions || { format: "A4", printBackground: true, preferCSSPageSize: true },
    assembly_version: "V4.5.5",
    assembly_characters: htmlContent.length
  }
};
