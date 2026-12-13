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

const rawLanguage = String(source.langue || source.langue_dossier || "FR").trim().toUpperCase();
const language = /^AR(?:-|$)/.test(rawLanguage) ? "AR-RTL" :
  /^EN(?:-|$)/.test(rawLanguage) ? "EN" :
  /^ES(?:-|$)/.test(rawLanguage) ? "ES" : "FR";
const locale = {
  FR: { lang: "fr", dir: "ltr", title: "Rapport d’audit stratégique", kpis: ["CA HT", "EBE / EBITDA", "Résultat net", "DSO"], missing: "Non communiqué", visualizations: "Visualisations", evidence: "Clôture probatoire", proof: "Vérifier l’empreinte et l’horodatage du dossier", missionReference: "Référence de mission", kpiAria: "Indicateurs clés de performance" },
  EN: { lang: "en", dir: "ltr", title: "Strategic audit report", kpis: ["Revenue ex. tax", "EBITDA", "Net result", "DSO"], missing: "Not provided", visualizations: "Visualizations", evidence: "Evidence closure", proof: "Verify the file fingerprint and timestamp", missionReference: "Mission reference", kpiAria: "Key performance indicators" },
  ES: { lang: "es", dir: "ltr", title: "Informe de auditoría estratégica", kpis: ["Ingresos sin impuestos", "EBITDA", "Resultado neto", "DSO"], missing: "No comunicado", visualizations: "Visualizaciones", evidence: "Cierre probatorio", proof: "Verificar la huella y el sello de tiempo del expediente", missionReference: "Referencia del mandato", kpiAria: "Indicadores clave de rendimiento" },
  "AR-RTL": { lang: "ar", dir: "rtl", title: "تقرير التدقيق الاستراتيجي", kpis: ["الإيرادات قبل الضريبة", "الأرباح قبل الفوائد والضرائب", "صافي النتيجة", "أيام التحصيل"], missing: "غير متوفر", visualizations: "التصورات البيانية", evidence: "الإغلاق الإثباتي", proof: "التحقق من بصمة الملف والطابع الزمني", missionReference: "مرجع المهمة", kpiAria: "مؤشرات الأداء الرئيسية" }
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
    .replace(/1\s*~?\s*EUR\s*=\s*655,957\s*~?\s*FCFA/gi, '1 € = 655,957 FCFA')
    .replace(/(\d[\d\s.,]*)\s{2,}(\d[\d\s.,]*\s*%)/g, '$1 × $2')
    .replace(/Μ€/g, "M€")
    .replace(/<{3,}\s*(sans réserve)\s*»/gi, "« $1 »")
    .replace(/\bA\[\s*\(([^)\r\n]*)\)\s*\]/g, "($1)")
    .replace(/\$\s*\(\s*1\s*\\in\s*=\s*([^)\r\n$]*)\)/gi, "$1")
    .replace(/\$\s*\(\s*1\s*\\in\s*=/gi, "")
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
    .replace(/\\theta\b/g, "θ")
    .replace(/\\(?:left|right)\b/g, "");
  let previous;
  do {
    previous = out;
    out = out
      .replace(/\\(?:d?frac|tfrac)\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "($1 / $2)")
      .replace(/\\(?!(?:d?frac|tfrac)\b)[a-zA-Z]+\s*\{([^{}]*)\}/g, "$1");
  } while (out !== previous && /\\[a-zA-Z]+\s*\{/.test(out));
  return out
    .replace(/1\s*~?\s*EUR\s*=\s*[^;\n|<]*/gi, "0")
    .replace(/\$([^$\r\n]+)\$/g, "$1")
    .replace(/\\+[a-zA-Z]+/g, "")
    .replace(/~/g, " ");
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

const kpiDefinitions = [
  { key: "revenue", label: locale.kpis[0], aliases: ["ca_ht", "chiffre_affaires_ht", "revenue_ex_tax", "turnover_ex_vat"], textAliases: ["CA HT", "chiffre d'affaires HT", "chiffre d'affaires hors taxes", "revenus hors taxes", "revenue ex tax", "turnover ex vat", "ingresos sin impuestos", "الإيرادات قبل الضريبة"] },
  { key: "ebe", label: locale.kpis[1], aliases: ["ebe", "ebitda", "excédent_brut_exploitation"], textAliases: ["EBE", "EBITDA", "excédent brut d'exploitation", "earnings before interest taxes depreciation amortization", "الأرباح قبل الفوائد والضرائب والاستهلاك والإهلاك"] },
  { key: "netResult", label: locale.kpis[2], aliases: ["resultat_net", "résultat_net", "net_income", "net_result"], textAliases: ["résultat net", "net result", "net income", "resultado neto", "صافي النتيجة"] },
  { key: "dso", label: locale.kpis[3], aliases: ["dso", "dso_jours", "delai_paiement_clients"], textAliases: ["DSO", "délai de paiement clients", "délai moyen de recouvrement", "days sales outstanding", "average collection period", "días de ventas pendientes", "plazo medio de cobro", "أيام التحصيل"] }
];
const kpis = kpiDefinitions.map((definition) => {
  const structuredValue = findSourceValue(definition.aliases);
  const textValue = definition.key === "ebe"
    ? findTextValue(definition.textAliases, { requireRealized: true }) || findTextValue(definition.textAliases)
    : findTextValue(definition.textAliases);
  const value = structuredValue == null || structuredValue === ""
    ? textValue
    : structuredValue;
  return { label: definition.label, value: value == null ? locale.missing : normalizeNumber(value) };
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

const splitTableRow = (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
const parseRow = splitTableRow;
const isTableRowStart = (line) => /^\s*\|/.test(line);
const isTableRowEnd = (line) => /\|\s*$/.test(line);
const isTableSeparator = (line) => /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
const isPunctuationNoise = (line) => !line.trim() || !/[\p{L}\p{N}]/u.test(line);

const readMarkdownRow = (lines, startIndex) => {
  if (startIndex >= lines.length || !isTableRowStart(lines[startIndex])) return null;
  let text = lines[startIndex].trim();
  let nextIndex = startIndex + 1;
  while (!isTableRowEnd(text) && nextIndex < lines.length) {
    const continuation = lines[nextIndex].trim();
    if (continuation && /^(?:#{1,6}\s|[-*+]\s|>\s)/.test(continuation)) return null;
    if (continuation.startsWith("|") && isTableRowEnd(continuation)) {
      return { text: `${text} |`, nextIndex };
    }
    nextIndex += 1;
    if (continuation) text += ` ${continuation}`;
  }
  return isTableRowEnd(text) ? { text, nextIndex } : null;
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
  const separator = readMarkdownRow(lines, separatorIndex);
  if (!separator || !isTableSeparator(separator.text)) return null;

  const headings = parseRow(header.text);
  const bodyRows = [];
  let nextIndex = separator.nextIndex;
  while (nextIndex < lines.length) {
    nextIndex = skipBlankLines(lines, nextIndex);
    if (nextIndex >= lines.length) break;
    const row = readMarkdownRow(lines, nextIndex);
    if (!row) break;
    const followingIndex = skipBlankLines(lines, row.nextIndex);
    const followingRow = readMarkdownRow(lines, followingIndex);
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
      html.push("<div class=\"table-wrap\"><table><thead><tr>");
      html.push(table.headings.map((cell) => `<th>${inlineMarkdown(cell)}</th>`).join(""));
      html.push("</tr></thead><tbody>");
      for (const row of table.bodyRows) {
        html.push("<tr>");
        for (let column = 0; column < table.headings.length; column += 1) {
          html.push(`<td>${inlineMarkdown(row[column] || "")}</td>`);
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

const chartData = source.chart_data && typeof source.chart_data === "object" ? source.chart_data : {};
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
  const fraction = raw.match(/^([+-]?\d+(?:[.,]\d+)?)\s*\/\s*100\b/);
  let number = (fraction ? fraction[1] : raw).replace(/[^\d,.-]/g, "");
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
  if (!values || !values.length) {
    if (key === "indicators") {
      values = kpis.map((kpi) => {
        const numeric = parseChartNumber(kpi.value);
        return Number.isFinite(numeric) ? { label: kpi.label, value: numeric } : null;
      }).filter(Boolean);
    } else if (key === "maturity") {
      const raw = findSourceValue(["score_maturite", "maturity_score", "score_actuel"]) ??
        findTextValue(["score de maturité", "maturity score", "puntuación de madurez", "درجة النضج"]);
      const numeric = parseChartNumber(raw);
      values = Number.isFinite(numeric) ? [{ label: "Score", value: numeric }] : [];
    } else if (key === "trend") {
      values = findTextTrendValues();
    } else if (key === "risks") {
      values = findTextRiskValues();
    } else if (key === "allocation") {
      values = findTextAllocationValues();
    }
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
  const title = escapeHtml(definition.title);
  const emptyLabel = escapeHtml(language === "FR" ? "Données non documentées" : language === "ES" ? "Datos no documentados" : language === "AR-RTL" ? "البيانات غير موثقة" : "Data not documented");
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
      return `${x},${y.toFixed(1)}`;
    }).join(" ");
    graphic = `<polyline points="${points}" fill="none" stroke="#13b8a6" stroke-width="4"/>${points.split(" ").map((point) => {
      const [x, y] = point.split(",");
      return `<circle cx="${x}" cy="${y}" r="5" fill="#0a192f"/>`;
    }).join("")}`;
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
  if (!graphic) graphic = `<rect x="58" y="58" width="384" height="108" rx="10" fill="#f3f6f8"/>${svgText(emptyLabel, 250, 116)}`;
  return `<figure class="chart"><figcaption>${title}</figcaption><svg viewBox="0 0 500 220" role="img" aria-label="${title}" direction="ltr" style="direction:ltr">${svgText(definition.title, 250, 25)}${graphic}</svg></figure>`;
};

const missionReference = String(source.reference_mission || source.Mission_Ref || source.Code_Mission || "").trim();
const title = escapeHtml(source.titre_rapport || source.mission_nom || locale.title);
const renderedReport = renderMarkdown(reportText);
const charts = chartDefinitions.map(renderChart).join("\n");
const kpiCards = kpis.map((kpi) => `<article class="kpi"><div class="kpi-label">${escapeHtml(kpi.label)}</div><div class="kpi-value">${escapeHtml(kpi.value)}</div></article>`).join("\n");
const referenceText = missionReference ? `<p>${escapeHtml(locale.missionReference)}: <strong>${escapeHtml(missionReference)}</strong></p>` : "";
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
:root{color-scheme:light;--ink:#0a192f;--teal:#13b8a6;--muted:#607184;--line:#dce5eb;--paper:#fff}
*{box-sizing:border-box}body{margin:0;background:#f3f6f8;color:var(--ink);font:15px/1.6 Arial,Helvetica,sans-serif;direction:${locale.dir}}
.page{max-width:1100px;margin:0 auto;padding:36px 28px;background:var(--paper)}header{border-bottom:3px solid var(--teal);padding-bottom:16px;margin-bottom:16px}
h1,h2,h3{line-height:1.25;color:var(--ink)}h1{font-size:30px;margin:0 0 8px}h2{font-size:21px;margin:30px 0 14px}h3{font-size:17px}
.subtitle,.kpi-label,.chart figcaption{color:var(--muted)}.locale-tag{display:inline-block;border:1px solid var(--line);border-radius:20px;padding:3px 10px;font-size:12px;margin:0 4px 12px 0}
.kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:16px 0}.kpi{border:1px solid var(--line);border-top:3px solid var(--teal);border-radius:8px;padding:14px;background:#fff}.kpi-label{font-size:12px}.kpi-value{font-size:21px;font-weight:700;margin-top:8px;overflow-wrap:anywhere}
.charts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.chart{border:1px solid var(--line);border-radius:8px;margin:0;padding:12px;min-width:0}.chart figcaption{font-weight:700;padding:2px 6px 8px}.chart svg{display:block;width:100%;height:auto}.chart text{font:12px Arial,Helvetica,sans-serif;fill:var(--ink)}
.kpi,.kpi-card,.chart,.viz-card,.chart-card{break-inside:avoid;page-break-inside:avoid}.charts>.chart:nth-child(odd):last-child{grid-column:1/-1}
.report{margin-top:22px}.report p{margin:8px 0}.report li{margin:4px 0}.report blockquote{margin:12px 0;padding:10px 16px;border-inline-start:3px solid var(--teal);background:#f3f6f8}
.table-wrap{overflow-x:auto;margin:14px 0}table{border-collapse:collapse;width:100%;font-size:13px}th,td{border:1px solid var(--line);padding:8px;text-align:start;vertical-align:top}th{background:#edf4f6}
.evidence{margin-top:32px;padding:18px;border:1px solid var(--line);border-radius:8px;background:#f8fafb}.evidence a{color:#087f76;font-weight:700;overflow-wrap:anywhere}footer{margin-top:24px;padding-top:12px;border-top:1px solid var(--line);font-size:11px;color:var(--muted)}
@media(max-width:700px){.page{padding:22px 14px}.kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.charts{grid-template-columns:1fr}}
@media print{body{background:#fff}.page{max-width:none;padding:0}.kpi,.kpi-card,.chart,.viz-card,.chart-card,table{break-inside:avoid;page-break-inside:avoid}}
</style>
</head>
<body><main class="page">
<header><span class="locale-tag">FR</span><span class="locale-tag">EN</span><span class="locale-tag">ES</span><span class="locale-tag">AR-RTL</span><h1>${title}</h1><div class="subtitle">e-META LABS · Version universelle V4.5.5</div>${referenceText}</header>
<section class="kpis" aria-label="${escapeHtml(locale.kpiAria)}">${kpiCards}</section>
<section aria-labelledby="visualizations-title"><h2 id="visualizations-title">${escapeHtml(locale.visualizations)}</h2><div class="charts">${charts}</div></section>
<article class="report">${renderedReport}</article>
<section class="evidence"><h2>${escapeHtml(locale.evidence)}</h2><p>${escapeHtml(locale.proof)} — SHA-256 et OpenTimestamps.</p><a href="https://e-metalabs.com/tracker.html" rel="noopener noreferrer">https://e-metalabs.com/tracker.html</a></section>
<footer>e-META LABS SASU · Assemblage HTML du rapport — V4.5.5</footer>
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
