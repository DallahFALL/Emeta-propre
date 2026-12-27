// =========================================================================
// e-META LABS | ASSEMBLAGE HTML DU RAPPORT — VERSION UNIVERSELLE V4.5.4
// Standard Cabinet Stratégique International (FR / EN / ES / AR-RTL)
// • 5 Data-Viz SVG vectoriels (Jauge P1, Pont EBE, Scénarios, Risques, Maturité)
// • Fix V4.5 SVG AR : direction:ltr verrouillée sur <svg> & <text> (zéro chevauchement)
// • Fix V4.5 Scénarios : exclusion stricte colonnes % / Notes (zéro faux déclenchement P&L)
// • Fix V4.5 KPI AR : DSO (قدره/قدرها/البالغ) + Économies (وفورات/وفر) + Clôture sans doublon
// • Fix V4.5 Header/Footer : box-sizing:border-box + RTL natif (zéro rognage / parenthèse inversée)
// • Fix V4.5.4 Stabilisation : formules/décimales FR, tableaux continus, numérotation 20.1/20.2 & NINEA
// =========================================================================

const response = $input.item.json || {};
const meta = $('Assembler contexte et audit 20 chapitres').first().json || {};
const coreAuditConfig = meta.core_audit_config || {};
const qaConfig = coreAuditConfig.qa || {};
const tableWideMinimumColumns = Number(qaConfig.tableWideMinimumColumns);
const legalIdentity = coreAuditConfig.identity;
const configuredLanguages = coreAuditConfig.languages;
const configuredTiers = coreAuditConfig.tiers;
if (
  !Number.isInteger(tableWideMinimumColumns) ||
  !Array.isArray(qaConfig.textNormalizations) ||
  !legalIdentity?.legalName ||
  !legalIdentity?.rccm ||
  !legalIdentity?.ninea ||
  !Array.isArray(configuredLanguages) ||
  configuredLanguages.length === 0 ||
  !Array.isArray(configuredTiers) ||
  configuredTiers.length !== 3
) {
  throw new Error('La configuration QA canonique est absente ou incomplète.');
}
const legalName = String(legalIdentity.legalName);
const legalRccm = String(legalIdentity.rccm);
const legalNinea = String(legalIdentity.ninea);
const rawMd = String(response.candidates?.[0]?.content?.parts?.[0]?.text || response.report_text || '').trim();
if (!rawMd) {
  throw new Error('Gemini n\u2019a retourn\u00e9 aucun contenu textuel exploitable pour la compilation PDF.');
}

const financialSection = (markdown, chapterNumber) => {
  const start = markdown.search(new RegExp(`^##\\s+0?${chapterNumber}\\.\\s+`, 'm'));
  if (start < 0) return '';
  const next = markdown.slice(start + 1).search(/^##\s+\d+\.\s+/m);
  return markdown.slice(start, next < 0 ? undefined : start + 1 + next);
};
const financialCells = (row) => String(row || '').trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
const financialAmount = (cell, unitContext = '', defaultUnit = 'M FCFA') => {
  const text = String(cell || '').replace(/\s/g, '');
  const match = text.match(/[-−]?(?:\d{1,3}(?:[,.]\d{3})+|\d+)(?:[,.]\d{1,6})?(?!\d)/);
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
  const context = `${cell} ${unitContext}`;
  const hasMillionFcfa = /\bM\s*(?:FCFA|XOF)\b/i.test(context);
  const hasMillionEuro = /\bM\s*EUR\b|\bM€/i.test(context);
  const hasFcfa = /\b(?:FCFA|XOF)\b/i.test(context) && !hasMillionFcfa;
  const hasEuro = /\bEUR\b|€/i.test(context) && !hasMillionEuro;
  if ([hasMillionFcfa, hasMillionEuro, hasFcfa, hasEuro].filter(Boolean).length > 1) {
    return {
      value: numericValue,
      unit: 'ambiguous',
      roundingAllowance: 0,
      diagnostic: 'Unité monétaire ambiguë pour un montant Option B.'
    };
  }
  const rate = Number(qaConfig.financialPresentation?.fcfaPerEuro);
  let multiplier = 1;
  let unit = defaultUnit;
  if (hasMillionFcfa) unit = 'M FCFA';
  else if (hasMillionEuro) {
    unit = 'M FCFA';
    multiplier = rate;
  } else if (hasFcfa) {
    unit = 'M FCFA';
    multiplier = 1 / 1_000_000;
  } else if (hasEuro) {
    unit = 'M FCFA';
    multiplier = rate / 1_000_000;
  }
  return {
    value: numericValue * multiplier,
    unit,
    roundingAllowance: multiplier === 1 ? 0 : 0.5 * (10 ** -(hasDecimals ? decimals : 0)) * multiplier
  };
};
const assertFinancialIntegrity = (markdown) => {
  const optionBValues = new Map();
  const diagnostics = [];
  const policy = qaConfig.financialConsistency || {};
  const maximumSpread = Number(policy.maximumOptionBSpreadMFCFA);
  const canonicalUnit = String(policy.canonicalUnit || '');
  const fcfaPerEuro = Number(qaConfig.financialPresentation?.fcfaPerEuro);
  if (!Number.isFinite(maximumSpread) || maximumSpread < 0 || canonicalUnit !== 'M FCFA' ||
      !Number.isFinite(fcfaPerEuro) || fcfaPerEuro <= 0) {
    throw new Error('La politique de cohérence financière canonique est absente ou invalide.');
  }
  const metrics = {
    netIncome: /r[eé]sultat\s+net|net\s+income|net\s+profit|resultado\s+neto/i,
    capex: /\bcapex\b|d[eé]penses?\s+d['’]investissement/i
  };
  for (const chapterNumber of [7, 15, 17]) {
    const section = financialSection(markdown, chapterNumber);
    if (!section) continue;
    if (/\b1\s+(?:00|20),00\b/i.test(section)) {
      diagnostics.push({
        rule_id: 'FINANCIAL_FORMULA_TRUNCATED',
        chapter: String(chapterNumber).padStart(2, '0'),
        severity: 'WARN',
        excerpt: 'Formule financière tronquée détectée.'
      });
    }
    const lines = section.split(/\r?\n/);
    for (let index = 0; index < lines.length;) {
      if (!/^\s*\|/.test(lines[index])) { index += 1; continue; }
      const rows = [];
      while (index < lines.length && /^\s*\|/.test(lines[index])) {
        rows.push(financialCells(lines[index]));
        index += 1;
      }
      const headers = rows[0] || [];
      const bodyRows = rows.slice(1).filter((row) => !row.every((cell) => /^:?-{2,}:?$/.test(cell)));
      const financialText = bodyRows.flat().join(' ');
      const commaDecimals = /(?<![\d.,])\d{1,3}(?:[ \u00a0]\d{3})*,\d{1,2}(?!\d)/.test(financialText);
      const dotDecimals = /(?<![\d.,])\d{1,3}(?:,\d{3})*\.\d{1,2}(?!\d)/.test(financialText);
      if (commaDecimals && dotDecimals) {
        diagnostics.push({
          rule_id: 'FINANCIAL_DECIMAL_FORMAT_MIXED',
          chapter: String(chapterNumber).padStart(2, '0'),
          severity: 'WARN',
          excerpt: 'Séparateurs décimaux mixtes dans un tableau financier.'
        });
      }
      const optionColumns = headers.map((header, col) => (/option\s*b|opci[oó]n\s*b/i.test(header) && !/[e\u00e9]cart|variation|diff[e\u00e9]rence|delta|\bvs\b/i.test(header)) ? col : -1).filter((col) => col >= 0);
      const unitColumns = headers.map((header, col) => /unit[eé]|devise|currency|monnaie/i.test(header) ? col : -1).filter((col) => col >= 0);
      for (const row of bodyRows) {
        for (const [metric, pattern] of Object.entries(metrics)) {
          let valueColumns = [];
          if (pattern.test(row[0] || '') && optionColumns.length) {
            valueColumns = optionColumns;
          } else {
            const metricColumn = headers.findIndex((header) => pattern.test(header));
            if (metricColumn >= 0 && row.some((cell) => /option\s*b|opci[oó]n\s*b/i.test(cell))) {
              valueColumns = [metricColumn];
            } else if (pattern.test(row[0] || '') && /option\s*b|opci[oó]n\s*b/i.test(row[0])) {
              valueColumns = row.slice(1).map((_, index) => index + 1);
            }
          }
          const amounts = valueColumns.map((col) => financialAmount(
            row[col],
            [row[0], headers[col], ...unitColumns.map((unitCol) => row[unitCol])].join(' '),
            canonicalUnit
          )).filter(Boolean);
          for (const amount of amounts.filter(({ unit }) => unit === 'ambiguous')) {
            diagnostics.push({
              rule_id: 'FINANCIAL_OPTION_B_UNIT_AMBIGUOUS',
              chapter: String(chapterNumber).padStart(2, '0'),
              severity: 'WARN',
              excerpt: amount.diagnostic
            });
          }
          if (!amounts.length) continue;
          if (!optionBValues.has(metric)) optionBValues.set(metric, new Set());
          for (const amount of amounts.filter(({ unit }) => unit !== 'ambiguous')) {
            optionBValues.get(metric).add({ ...amount, chapter: String(chapterNumber).padStart(2, '0') });
          }
        }
      }
    }
  }
  for (const [metric, values] of optionBValues) {
    const amounts = [...values];
    for (let left = 0; left < amounts.length; left += 1) {
      for (let right = left + 1; right < amounts.length; right += 1) {
        const first = amounts[left];
        const second = amounts[right];
        const tolerance = Math.max(maximumSpread, first.roundingAllowance + second.roundingAllowance);
        if (first.unit !== second.unit || Math.abs(first.value - second.value) > tolerance) {
          diagnostics.push({
            rule_id: `FINANCIAL_OPTION_B_${metric === 'netIncome' ? 'NET_INCOME' : 'CAPEX'}_CONFLICT`,
            chapter: `${first.chapter}/${second.chapter}`,
            severity: 'WARN',
            excerpt:
              `${first.value.toFixed(2)} et ${second.value.toFixed(2)} ${first.unit} ` +
              `(écart maximal autorisé ${tolerance.toFixed(2)} M FCFA).`
          });
          left = amounts.length;
          break;
        }
      }
    }
    if (typeof conflict !== 'undefined' && conflict) {
      const label = metric === 'netIncome' ? 'Résultat Net' : 'CAPEX';
      const firstVal = Number(conflict?.first?.value ?? 0).toFixed(2);
      const secondVal = Number(conflict?.second?.value ?? 0).toFixed(2);
      const unit = conflict?.first?.unit || 'M FCFA';
      const tol = Number(conflict?.tolerance ?? 0).toFixed(2);
      throw new Error(
        `Valeurs Option B contradictoires pour ${label} : ${firstVal} et ` +
        `${secondVal} ${unit} (écart maximal autorisé ${tol} M FCFA).`
      );
    }
  }
  return diagnostics;
};
const renderDiagnostics = assertFinancialIntegrity(rawMd);

// 1. Métadonnées universelles
const rawLang = String(meta.langue_dossier || meta.langue || 'fr').toLowerCase().slice(0, 2);
const defaultLanguage = configuredLanguages.find(({ code }) => String(code).toUpperCase() === 'FR') || configuredLanguages[0];
const languageConfig = configuredLanguages.find(({ htmlLang }) => String(htmlLang).toLowerCase() === rawLang) || defaultLanguage;
const lang = String(languageConfig.htmlLang).toLowerCase();
const isRtl = languageConfig.direction === 'rtl';

const SECTOR_LABELS_I18N = {
  agro:          { fr: 'Agro-industrie & Souveraineté Alimentaire', en: 'Agribusiness & Food Sovereignty',         es: 'Agroindustria y Soberanía Alimentaria',       ar: 'الصناعات الزراعية والسيادة الغذائية' },
  energy:        { fr: 'Énergie, Mines & Transition',               en: 'Energy, Mining & Transition',             es: 'Energía, Minería y Transición',               ar: 'الطاقة والتعدين والانتقال الطاقي' },
  banking:       { fr: 'Banque, FinTech & Assurance',               en: 'Banking, FinTech & Insurance',            es: 'Banca, FinTech y Seguros',                    ar: 'البنوك والتكنولوجيا المالية والتأمين' },
  logistics:     { fr: 'Logistique, Ports & Supply Chain',          en: 'Logistics, Ports & Supply Chain',         es: 'Logística, Puertos y Cadena de Suministro',   ar: 'اللوجستيات والموانئ وسلاسل الإمداد' },
  health:        { fr: 'Santé, Pharma & Biotechnologies',           en: 'Healthcare, Pharma & Biotech',            es: 'Salud, Farmacia y Biotecnología',             ar: 'الصحة والأدوية والتكنولوجيا الحيوية' },
  telecom:       { fr: 'Télécoms, Cloud & Infrastructures',         en: 'Telecoms, Cloud & Infrastructure',        es: 'Telecomunicaciones, Cloud e Infraestructura', ar: 'الاتصالات والسحابة والبنية التحتية' },
  property:      { fr: 'Immobilier, BTP & Grands Travaux',          en: 'Real Estate, Construction & Civil Works', es: 'Inmobiliaria, Construcción y Obra Civil',     ar: 'العقارات والبناء والأشغال الكبرى' },
  manufacturing: { fr: 'Industrie Manufacturière & Transformation', en: 'Manufacturing & Processing',              es: 'Industria Manufacturera y Transformación',    ar: 'الصناعة التحويلية والتصنيع' },
  public:        { fr: 'Secteur Public & Parapublic',               en: 'Public & Parastatal Sector',              es: 'Sector Público y Paraestatal',                ar: 'القطاع العام وشبه العام' },
  retail:        { fr: 'Distribution, Retail & Négoce',             en: 'Distribution, Retail & Trading',          es: 'Distribución, Retail y Comercio',             ar: 'التوزيع والتجزئة والتجارة' },
  other:         { fr: 'Multi-secteurs',                            en: 'Multi-sector',                            es: 'Multisectorial',                              ar: 'متعدد القطاعات' }
};

const ref = String(meta.reference_mission || meta.mission_ref || 'MIS-2026-0000').trim();
const entity = String(meta.mission_nom || meta.entreprise || meta.nom_entite || meta.titre || 'Audit Strat\u00e9gique e-META LABS')
  .replace(/\s*\r?\n\s*/g, ' \u2014 ')
  .trim();
const palierRaw = String(meta.palier_mandat || meta.palier || 'Palier_2_Certifie').trim();
const sha = String(meta.empreinte_sha256 || '').trim();

const rawSector = String(meta.secteur_mandat || meta.secteur_autre || meta.secteur || meta.secteur_code || '').trim();
const sectorCodeKey = rawSector.toLowerCase();
const sectorLabel = SECTOR_LABELS_I18N[sectorCodeKey]
  ? (SECTOR_LABELS_I18N[sectorCodeKey][lang] || SECTOR_LABELS_I18N[sectorCodeKey].fr)
  : rawSector;

const zoneLabel = String(meta.zone_geographique || '').trim();
const paysVille = String(meta.pays_ville || '').trim();
const frameworkRef = String(meta.cadre_juridique_ref || 'IFRS / International').trim();
const mandateLabel = String(meta.type_mandat || '').trim();
const declaredCurr = String(meta.devise || meta.currency || 'EUR').toUpperCase().trim();
const financialPresentation = qaConfig.financialPresentation || {};
const sourceCurrencyContext = `${meta.mission_contexte || ''} ${meta.rag_context || ''}`;
const hasFcfaSource = /(?:\bM\s*FCFA\b|\bFCFA\b|\bXOF\b)/i.test(sourceCurrencyContext);
const closingCurrency = declaredCurr === 'EUR' && hasFcfaSource
  ? String(financialPresentation.closingLabel || declaredCurr)
  : declaredCurr;

const localeMap = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES', ar: 'ar-AE-u-nu-latn' };
const numLocaleMap = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES', ar: 'fr-FR' };
const dateStr = new Date().toLocaleDateString(localeMap[lang] || 'fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
const tier1 = String(configuredTiers[0]);
const tier3 = String(configuredTiers[2]);
const isP3 = new RegExp(`palier[_\\s-]*0?${tier3}|chambre|tier\\s*0?${tier3}|executive|souverain`, 'i').test(palierRaw);
const isP1 = new RegExp(`palier[_\\s-]*0?${tier1}|tier\\s*0?${tier1}|d[e\\u00e9]couver`, 'i').test(palierRaw);
const tierId = isP3 ? configuredTiers[2] : (isP1 ? configuredTiers[0] : configuredTiers[1]);

// 2. Dictionnaire intégral de l'habillage PDF (FR / EN / ES / AR)
const PDF_I18N = {
  fr: {
    brandSub: "CABINET D'INTELLIGENCE STRATÉGIQUE & D'AUDIT SOUVERAIN",
    tier1: 'PALIER 01 — DIAGNOSTIC DÉCOUVERTE', tier2: 'PALIER 02 — MANDAT CERTIFIÉ', tier3: 'PALIER 03 — CHAMBRE EXÉCUTIVE & CONSEIL',
    short1: 'DIAGNOSTIC FLASH', short2: 'MANDAT CERTIFIÉ', short3: 'CHAMBRE EXÉCUTIVE',
    kicker1: 'NOTE DE CADRAGE PRÉLIMINAIRE & DIAGNOSTIC FLASH',
    kicker2: "DOSSIER D'AUDIT DÉCISIONNEL & MODÉLISATION FINANCIÈRE",
    kicker3: 'MÉMORANDUM SOUVERAIN — CHAMBRE EXÉCUTIVE & CONSEIL',
    metaRef: 'RÉFÉRENCE MANDAT', metaDate: "DATE D'ÉMISSION", metaScope: 'SECTEUR & TYPE DE MANDAT', metaJuris: 'JURIDICTION DU DOSSIER',
    sealHeadP1: "STATUT PROBATOIRE & PÉRIMÈTRE D'INTERVENTION",
    sealQualP1: 'Note de Cadrage Préliminaire (Palier 01 — Découverte)',
    sealOtsP1: 'Non inclus au Palier 01 (Scellement SHA-256 & OpenTimestamps activés dès le Palier 02)',
    sealHead: 'CERTIFICATION CRYPTOGRAPHIQUE & ANCRAGE PROBATOIRE',
    sealHashLbl: 'Empreinte SHA-256 de la saisine et du dossier source :',
    sealOtsLbl: 'Horodatage :',
    sealOtsVal: 'OpenTimestamps (OTS) • Vérifiable sur https://e-metalabs.com/tracker.html',
    sealFallback: 'Scellée au Registre Souverain e-META LABS',
    p1DashKicker: 'SYNTHÈSE FLASH • INDICATEURS CLÉS DE LA SAISINE',
    briefKicker: 'TABLEAU DE BORD EXÉCUTIF & ARCHITECTURE DU DOSSIER',
    briefTitle: 'Lecture Dirigeant en 30 Secondes',
    verdictLbl: 'ORIENTATION EXÉCUTIVE CLÉ',
    tocHead: 'SOMMAIRE INTERACTIF — {n} CHAPITRES EN 4 GRANDS ACTES',
    tocHint: 'Navigation directe par clic',
    legTitle: 'CONVENTION :',
    bFait: 'FAIT', bFaitD: 'Attesté', bHypo: 'HYPOTHÈSE', bHypoD: 'Modélisé',
    bReco: 'RECOMMANDATION', bRecoD: 'Arbitrage', bMiss: 'INFO MANQUANTE', bMissD: 'Pièce requise',
    chapWord: 'CHAPITRE', takeawayLbl: 'ENSEIGNEMENT CLÉ',
    calloutReco: 'RECOMMANDATION STRATÉGIQUE', calloutMiss: 'RÉSERVE DOCUMENTAIRE • INFO MANQUANTE', calloutHypo: 'HYPOTHÈSE DE MODÉLISATION',
    closingHeadP1: 'PASSERELLE VERS LE PALIER 02 — MANDAT CERTIFIÉ',
    closingTxtP1: 'La présente note de cadrage Palier 01 constitue un diagnostic préliminaire sans scellement cryptographique. Pour bénéficier d’un audit complet (modélisation financière, stress-tests, 20 chapitres), d’une revue exécutive et d’un ancrage probatoire SHA-256 / OpenTimestamps, activez un <strong>Mandat Certifié (Palier 02)</strong> sur <strong>https://e-metalabs.com</strong>.',
    closingHead: 'CLÔTURE PROBATOIRE & ATTESTATION D’INTÉGRITÉ — ',
    closingRef: 'Référence mandat :', closingDate: 'Date d’émission :', closingOts: 'Ancrage temporel :',
    closingDisc: 'Document émis en toute indépendance sur la base stricte des pièces et déclarations auditées à date, sous réserve de validation par les instances de gouvernance compétentes.',
    footerPrefixP1: 'Confidentiel • Note de Cadrage Palier 01',
    footerPrefixP23: 'Confidentiel • Scellé SHA-256 & OpenTimestamps',
    pageWord: 'Page', refWord: 'RÉF.',
    vizBridgeK: 'VISUALISATION FINANCIÈRE', vizBridgeT: 'Pont de création de valeur — Trajectoire',
    vizScenK: 'ARBITRAGE COMPARATIF', vizScenT: 'Projection consolidée des trajectoires financières',
    vizRiskK: 'CARTOGRAPHIE DES RISQUES', vizRiskT: "Matrice 2×2 — Probabilité d'occurrence vs Sévérité d'impact",
    vizMatK: 'DIAGNOSTIC MULTIDIMENSIONNEL', vizMatT: 'Profil de maturité par pilier — Actuel vs Cible (/100)',
    vizGaugeK: 'INDICE DE MATURITÉ SECTORIELLE', vizGaugeT: 'Évaluation Préliminaire Palier 01',
    gaugeLow: 'VULNÉRABILITÉ CRITIQUE', gaugeMid: 'MATURITÉ INTERMÉDIAIRE À STRUCTURER', gaugeHigh: 'SOCLE OPÉRATIONNEL AVANCÉ',
    gaugeDesc: 'Positionnement indicatif sur la base des éléments déclaratifs transmis. Un audit complet <strong>Palier 02</strong> affine ce score sur pièces certifiées.',
    axisProb: 'PROBABILITÉ', axisImp: 'IMPACT STRATÉGIQUE & FINANCIER', pHigh: 'Élevée', pMod: 'Modérée', iMod: 'Moyen / Modéré', iHigh: 'Majeur / Critique',
    qVig: 'VIGILANCE', qCrit: 'ZONE CRITIQUE', qCtrl: 'MAÎTRISÉ', qExp: 'EXPOSITION ÉLEVÉE',
    kpiScale: "ASSIETTE D'ACTIVITÉ", kpiScaleSub: 'Indicateur de référence audité',
    kpiEbeT: 'TRAJECTOIRE EBE CIBLE', kpiEbeSub: 'Vs {init} audité (Base N)', kpiEbeP: 'PERFORMANCE OPÉRATIONNELLE', kpiEbePSub: 'Indicateur opérationnel constaté',
    kpiVal: 'CRÉATION DE VALEUR', kpiValSub: 'Impact net annuel sur EBE modélisé', kpiValEco: 'Gain net EBE/an • +{eco} d’économie financière',
    kpiDebt: 'OPTIMISATION FINANCIÈRE', kpiDebtSub: 'Économie nette annuelle identifiée',
    kpiScore: 'SCORE DE MATURITÉ', kpiScoreSub: 'Évaluation sectorielle préliminaire',
    kpiWatch: 'VIGILANCE TRÉSORERIE', kpiDsoSub: 'Délai moyen de recouvrement (DSO)', kpiDsoLoss: 'DSO actuel • Taux d’écart : {loss}',
    kpiProto: 'PROTOCOLE ACTIVÉ', kpiProb: 'STATUT PROBATOIRE', kpiProbP1: 'Préliminaire', kpiProbP2: 'SHA-256 + OTS',
    kpiFrame: 'CADRE APPLICABLE', kpiDate: "DATE D'ÉMISSION",
    actsP2: {
      1: { code: 'ACTE I', title: 'Cadrage Stratégique, Gouvernance & Modèle Opérationnel', span: 'Chapitres 01 à 06', breakBefore: false },
      7: { code: 'ACTE II', title: 'Performance Financière, Trésorerie & Financement', span: 'Chapitres 07 à 08', breakBefore: true },
      9: { code: 'ACTE III', title: 'Organisation, Systèmes, Conformité & Matrice des Risques', span: 'Chapitres 09 à 14', breakBefore: true },
      15: { code: 'ACTE IV', title: 'Modélisation, Arbitrages Stratégiques & Résolutions Exécutives', span: 'Chapitres 15 à 20', breakBefore: true }
    },
    actsP3: {
      1: { code: 'ACTE I', title: 'Synthèse Conseil, Gouvernance Groupe & Environnement Macro', span: 'Chapitres 01 à 04', breakBefore: false },
      5: { code: 'ACTE II', title: 'Performance Financière Consolidée & Allocation du Capital', span: 'Chapitres 05 à 07', breakBefore: true },
      8: { code: 'ACTE III', title: 'Stress-Tests, Cartographie des Risques & Résilience SI', span: 'Chapitres 08 à 10', breakBefore: true },
      11: { code: 'ACTE IV', title: 'Feuille de Route 180 Jours, KPIs & Délibération Finale', span: 'Chapitres 11 à 12', breakBefore: true }
    }
  },
  en: {
    brandSub: 'SOVEREIGN STRATEGIC INTELLIGENCE & DECISION AUDIT FIRM',
    tier1: 'TIER 01 — DISCOVERY DIAGNOSTIC', tier2: 'TIER 02 — CERTIFIED MANDATE', tier3: 'TIER 03 — EXECUTIVE CHAMBER & BOARD',
    short1: 'FLASH DIAGNOSTIC', short2: 'CERTIFIED MANDATE', short3: 'EXECUTIVE CHAMBER',
    kicker1: 'PRELIMINARY SCOPING NOTE & FLASH DIAGNOSTIC',
    kicker2: 'DECISION AUDIT DOSSIER & FINANCIAL MODELING',
    kicker3: 'SOVEREIGN MEMORANDUM — EXECUTIVE CHAMBER & BOARD',
    metaRef: 'MANDATE REFERENCE', metaDate: 'ISSUE DATE', metaScope: 'SECTOR & MANDATE TYPE', metaJuris: 'DOSSIER JURISDICTION',
    sealHeadP1: 'EVIDENTIARY STATUS & INTERVENTION SCOPE',
    sealQualP1: 'Preliminary Scoping Note (Tier 01 — Discovery)',
    sealOtsP1: 'Not included in Tier 01 (SHA-256 & OpenTimestamps sealing enabled from Tier 02)',
    sealHead: 'CRYPTOGRAPHIC CERTIFICATION & EVIDENTIARY ANCHORING',
    sealHashLbl: 'SHA-256 fingerprint of the intake and source dossier:',
    sealOtsLbl: 'Timestamping:',
    sealOtsVal: 'OpenTimestamps (OTS) • Verifiable at https://e-metalabs.com/tracker.html',
    sealFallback: 'Sealed in the e-META LABS Sovereign Register',
    p1DashKicker: 'FLASH SYNTHESIS • KEY INTAKE INDICATORS',
    briefKicker: 'EXECUTIVE DASHBOARD & DOSSIER ARCHITECTURE',
    briefTitle: '30-Second Executive Briefing',
    verdictLbl: 'KEY EXECUTIVE ORIENTATION',
    tocHead: 'INTERACTIVE CONTENTS — {n} CHAPTERS IN 4 MAJOR ACTS',
    tocHint: 'Direct click navigation',
    legTitle: 'LEGEND:',
    bFait: 'FACT', bFaitD: 'Verified', bHypo: 'ASSUMPTION', bHypoD: 'Modeled',
    bReco: 'RECOMMENDATION', bRecoD: 'Arbitration', bMiss: 'MISSING INFO', bMissD: 'Document required',
    chapWord: 'CHAPTER', takeawayLbl: 'KEY TAKEAWAY',
    calloutReco: 'STRATEGIC RECOMMENDATION', calloutMiss: 'DOCUMENTARY RESERVE • MISSING INFO', calloutHypo: 'MODELING ASSUMPTION',
    closingHeadP1: 'UPGRADE PATH TO TIER 02 — CERTIFIED MANDATE',
    closingTxtP1: 'This Tier 01 note is a preliminary diagnostic without cryptographic sealing. For a full decision audit (financial modeling, stress tests, 20 chapters), executive review and SHA-256 / OpenTimestamps anchoring, activate a <strong>Certified Mandate (Tier 02)</strong> at <strong>https://e-metalabs.com</strong>.',
    closingHead: 'EVIDENTIARY CLOSING & INTEGRITY ATTESTATION — ',
    closingRef: 'Mandate reference:', closingDate: 'Issue date:', closingOts: 'Timestamping:',
    closingDisc: 'Issued independently strictly on the basis of documents and statements audited to date, subject to final validation by competent governance bodies.',
    footerPrefixP1: 'Confidential • Tier 01 Scoping Note',
    footerPrefixP23: 'Confidential • Sealed SHA-256 & OpenTimestamps',
    pageWord: 'Page', refWord: 'REF.',
    vizBridgeK: 'FINANCIAL VISUALIZATION', vizBridgeT: 'Value Creation Bridge — Trajectory',
    vizScenK: 'COMPARATIVE ARBITRATION', vizScenT: 'Consolidated Financial Trajectory Comparison',
    vizRiskK: 'RISK CARTOGRAPHY', vizRiskT: '2×2 Matrix — Occurrence Probability vs Impact Severity',
    vizMatK: 'MULTIDIMENSIONAL DIAGNOSTIC', vizMatT: 'Pillar Maturity Profile — Current vs Target (/100)',
    vizGaugeK: 'SECTORAL MATURITY INDEX', vizGaugeT: 'Tier 01 Preliminary Assessment',
    gaugeLow: 'CRITICAL VULNERABILITY', gaugeMid: 'INTERMEDIATE MATURITY TO STRUCTURE', gaugeHigh: 'ADVANCED OPERATIONAL BASELINE',
    gaugeDesc: 'Indicative score based on submitted statements. A full <strong>Tier 02</strong> audit refines this score on certified records.',
    axisProb: 'PROBABILITY', axisImp: 'STRATEGIC & FINANCIAL IMPACT', pHigh: 'High', pMod: 'Moderate', iMod: 'Medium / Moderate', iHigh: 'Major / Critical',
    qVig: 'WATCHLIST', qCrit: 'CRITICAL ZONE', qCtrl: 'CONTROLLED', qExp: 'HIGH EXPOSURE',
    kpiScale: 'BUSINESS SCALE', kpiScaleSub: 'Audited baseline reference',
    kpiEbeT: 'TARGET EBITDA', kpiEbeSub: 'Vs {init} audited (Base N)', kpiEbeP: 'OPERATING PERFORMANCE', kpiEbePSub: 'Audited operating baseline',
    kpiVal: 'VALUE CREATION', kpiValSub: 'Modeled annual net impact', kpiValEco: 'Net annual gain • +{eco} financing savings',
    kpiDebt: 'FINANCIAL OPTIMIZATION', kpiDebtSub: 'Identified annual net savings',
    kpiScore: 'MATURITY SCORE', kpiScoreSub: 'Preliminary sectoral evaluation',
    kpiWatch: 'LIQUIDITY WATCHPOINT', kpiDsoSub: 'Days Sales Outstanding (DSO)', kpiDsoLoss: 'Current DSO • Variance/Loss: {loss}',
    kpiProto: 'ACTIVE PROTOCOL', kpiProb: 'EVIDENTIARY STATUS', kpiProbP1: 'Preliminary', kpiProbP2: 'SHA-256 + OTS',
    kpiFrame: 'APPLICABLE FRAMEWORK', kpiDate: 'ISSUE DATE',
    actsP2: {
      1: { code: 'ACT I', title: 'Strategic Framing, Governance & Operating Model', span: 'Chapters 01 to 06', breakBefore: false },
      7: { code: 'ACT II', title: 'Financial Performance, Liquidity & Financing', span: 'Chapters 07 to 08', breakBefore: true },
      9: { code: 'ACT III', title: 'Organization, Systems, Compliance & Risk Matrix', span: 'Chapters 09 to 14', breakBefore: true },
      15: { code: 'ACT IV', title: 'Modeling, Strategic Arbitration & Draft Resolutions', span: 'Chapters 15 to 20', breakBefore: true }
    },
    actsP3: {
      1: { code: 'ACT I', title: 'Board Summary, Group Governance & Macro Context', span: 'Chapters 01 to 04', breakBefore: false },
      5: { code: 'ACT II', title: 'Consolidated Financial Performance & Capital Allocation', span: 'Chapters 05 to 07', breakBefore: true },
      8: { code: 'ACT III', title: 'Stress Tests, Risk Mapping & IT Resilience', span: 'Chapters 08 to 10', breakBefore: true },
      11: { code: 'ACT IV', title: '180-Day Roadmap, Board KPIs & Draft Deliberation', span: 'Chapters 11 to 12', breakBefore: true }
    }
  },
  es: {
    brandSub: 'FIRMA DE INTELIGENCIA ESTRATÉGICA Y AUDITORÍA SOBERANA',
    tier1: 'NIVEL 01 — DIAGNÓSTICO DESCUBRIMIENTO', tier2: 'NIVEL 02 — MANDATO CERTIFICADO', tier3: 'NIVEL 03 — CÁMARA EJECUTIVA Y CONSEJO',
    short1: 'DIAGNÓSTICO FLASH', short2: 'MANDATO CERTIFICADO', short3: 'CÁMARA EJECUTIVA',
    kicker1: 'NOTA DE ENCUADRE PRELIMINAR Y DIAGNÓSTICO FLASH',
    kicker2: 'EXPEDIENTE DE AUDITORÍA DECISIONAL Y MODELADO FINANCIERO',
    kicker3: 'MEMORÁNDUM SOBERANO — CÁMARA EJECUTIVA Y CONSEJO',
    metaRef: 'REFERENCIA MANDATO', metaDate: 'FECHA DE EMISIÓN', metaScope: 'SECTOR Y TIPO DE MANDATO', metaJuris: 'JURISDICCIÓN DEL EXPEDIENTE',
    sealHeadP1: 'ESTATUS PROBATORIO Y ALCANCE DE INTERVENCIÓN',
    sealQualP1: 'Nota de Encuadre Preliminar (Nivel 01 — Descubrimiento)',
    sealOtsP1: 'No incluido en Nivel 01 (Sellado SHA-256 y OpenTimestamps activos desde Nivel 02)',
    sealHead: 'CERTIFICACIÓN CRIPTOGRÁFICA Y ANCLAJE PROBATORIO',
    sealHashLbl: 'Huella SHA-256 de la solicitud y del expediente fuente:',
    sealOtsLbl: 'Sellado temporal:',
    sealOtsVal: 'OpenTimestamps (OTS) • Verificable en https://e-metalabs.com/tracker.html',
    sealFallback: 'Sellada en el Registro Soberano e-META LABS',
    p1DashKicker: 'SÍNTESIS FLASH • INDICADORES CLAVE DE LA SOLICITUD',
    briefKicker: 'PANEL EJECUTIVO Y ARQUITECTURA DEL EXPEDIENTE',
    briefTitle: 'Lectura Directiva en 30 Segundos',
    verdictLbl: 'ORIENTACIÓN EJECUTIVA CLAVE',
    tocHead: 'ÍNDICE INTERACTIVO — {n} CAPÍTULOS EN 4 GRANDES ACTOS',
    tocHint: 'Navegación directa por clic',
    legTitle: 'CONVENCIÓN:',
    bFait: 'HECHO', bFaitD: 'Acreditado', bHypo: 'HIPÓTESIS', bHypoD: 'Modelado',
    bReco: 'RECOMENDACIÓN', bRecoD: 'Arbitraje', bMiss: 'INFO FALTANTE', bMissD: 'Dato requerido',
    chapWord: 'CAPÍTULO', takeawayLbl: 'CONCLUSIÓN CLAVE',
    calloutReco: 'RECOMENDACIÓN ESTRATÉGICA', calloutMiss: 'RESERVA DOCUMENTAL • INFO FALTANTE', calloutHypo: 'HIPÓTESIS DE MODELADO',
    closingHeadP1: 'PASARELA HACIA EL NIVEL 02 — MANDATO CERTIFICADO',
    closingTxtP1: 'Esta nota de Nivel 01 es un diagnóstico preliminar sin sellado criptográfico. Para una auditoría completa (modelado financiero, pruebas de estrés, 20 capítulos) y anclaje SHA-256 / OpenTimestamps, active un <strong>Mandato Certificado (Nivel 02)</strong> en <strong>https://e-metalabs.com</strong>.',
    closingHead: 'CIERRE PROBATORIO Y CERTIFICACIÓN DE INTEGRIDAD — ',
    closingRef: 'Referencia mandato:', closingDate: 'Fecha de emisión:', closingOts: 'Anclaje temporal:',
    closingDisc: 'Documento emitido con total independencia sobre la base estricta de las piezas auditadas a la fecha, sujeto a validación por los órganos de gobernanza competentes.',
    footerPrefixP1: 'Confidencial • Nota Nivel 01',
    footerPrefixP23: 'Confidencial • Sellado SHA-256 & OpenTimestamps',
    pageWord: 'Pág.', refWord: 'REF.',
    vizBridgeK: 'VISUALIZACIÓN FINANCIERA', vizBridgeT: 'Puente de creación de valor — Trayectoria',
    vizScenK: 'ARBITRAJE COMPARATIVO', vizScenT: 'Proyección consolidada de trayectorias financieras',
    vizRiskK: 'MAPA DE RIESGOS', vizRiskT: 'Matriz 2×2 — Probabilidad de ocurrencia vs Severidad de impacto',
    vizMatK: 'DIAGNÓSTICO MULTIDIMENSIONAL', vizMatT: 'Perfil de madurez por pilar — Actual vs Objetivo (/100)',
    vizGaugeK: 'ÍNDICE DE MADUREZ SECTORIAL', vizGaugeT: 'Evaluación Preliminar Nivel 01',
    gaugeLow: 'VULNERABILIDAD CRÍTICA', gaugeMid: 'MADUREZ INTERMEDIA POR ESTRUCTURAR', gaugeHigh: 'BASE OPERATIVA AVANZADA',
    gaugeDesc: 'Puntuación indicativa basada en los datos declarados. Una auditoría completa <strong>Nivel 02</strong> valida este índice sobre piezas certificadas.',
    axisProb: 'PROBABILIDAD', axisImp: 'IMPACTO ESTRATÉGICO Y FINANCIERO', pHigh: 'Alta', pMod: 'Moderada', iMod: 'Medio / Moderado', iHigh: 'Mayor / Crítico',
    qVig: 'VIGILANCIA', qCrit: 'ZONA CRÍTICA', qCtrl: 'CONTROLADO', qExp: 'EXPOSICIÓN ALTA',
    kpiScale: 'ESCALA DE ACTIVIDAD', kpiScaleSub: 'Indicador de referencia auditado',
    kpiEbeT: 'TRAYECTORIA OBJETIVO', kpiEbeSub: 'Frente a {init} auditado (Base N)', kpiEbeP: 'DESEMPEÑO OPERATIVO', kpiEbePSub: 'Indicador operativo constatado',
    kpiVal: 'CREACIÓN DE VALOR', kpiValSub: 'Impacto neto anual modelado', kpiValEco: 'Ganancia neta/año • +{eco} ahorro financiero',
    kpiDebt: 'OPTIMIZACIÓN FINANCIERA', kpiDebtSub: 'Ahorro neto anual identificado',
    kpiScore: 'ÍNDICE DE MADUREZ', kpiScoreSub: 'Evaluación sectorial preliminar',
    kpiWatch: 'VIGILANCIA TESORERÍA', kpiDsoSub: 'Plazo medio de cobro (DSO)', kpiDsoLoss: 'DSO actual • Brecha/Merma: {loss}',
    kpiProto: 'PROTOCOLO ACTIVO', kpiProb: 'ESTATUS PROBATORIO', kpiProbP1: 'Preliminar', kpiProbP2: 'SHA-256 + OTS',
    kpiFrame: 'MARCO APLICABLE', kpiDate: 'FECHA DE EMISIÓN',
    actsP2: {
      1: { code: 'ACTO I', title: 'Encuadre Estratégico, Gobernanza y Modelo Operativo', span: 'Capítulos 01 a 06', breakBefore: false },
      7: { code: 'ACTO II', title: 'Desempeño Financiero, Tesorería y Financiación', span: 'Capítulos 07 a 08', breakBefore: true },
      9: { code: 'ACTO III', title: 'Organización, Sistemas, Cumplimiento y Mapa de Riesgos', span: 'Capítulos 09 a 14', breakBefore: true },
      15: { code: 'ACTO IV', title: 'Modelado, Arbitrajes Estratégicos y Resoluciones', span: 'Capítulos 15 a 20', breakBefore: true }
    },
    actsP3: {
      1: { code: 'ACTO I', title: 'Síntesis del Consejo, Gobernanza de Grupo y Entorno Macro', span: 'Capítulos 01 a 04', breakBefore: false },
      5: { code: 'ACTO II', title: 'Desempeño Financiero Consolidado y Asignación de Capital', span: 'Capítulos 05 a 07', breakBefore: true },
      8: { code: 'ACTO III', title: 'Pruebas de Estrés, Mapa de Riesgos y Resiliencia TI', span: 'Capítulos 08 a 10', breakBefore: true },
      11: { code: 'ACTO IV', title: 'Hoja de Ruta 180 Días, KPIs y Deliberación Final', span: 'Capítulos 11 a 12', breakBefore: true }
    }
  },
  ar: {
    brandSub: 'مكتب الذكاء الاستراتيجي والتدقيق القراري السيادي',
    tier1: 'الباقة 01 — التشخيص الاستكشافي', tier2: 'الباقة 02 — التفويض المعتمد', tier3: 'الباقة 03 — الغرفة التنفيذية ومجلس الإدارة',
    short1: 'تشخيص سريع', short2: 'تفويض معتمد', short3: 'الغرفة التنفيذية',
    kicker1: 'مذكرة تأطير أولية وتشخيص استكشافي سريع',
    kicker2: 'ملف التدقيق القراري والنمذجة المالية المعتمدة',
    kicker3: 'مذكرة سيادية — الغرفة التنفيذية ومجلس الإدارة',
    metaRef: 'مرجع المهمة', metaDate: 'تاريخ الإصدار', metaScope: 'القطاع ونوع التكليف', metaJuris: 'الاختصاص القانوني للملف',
    sealHeadP1: 'الحالة الإثباتية ونطاق التدخل',
    sealQualP1: 'مذكرة تأطير أولية (الباقة 01 — استكشافي)',
    sealOtsP1: 'غير مشمول في الباقة 01 (توثيق SHA-256 وOpenTimestamps متاح ابتداءً من الباقة 02)',
    sealHead: 'الشهادة التشفيرية والتوثيق الزمني السيادي',
    sealHashLbl: 'بصمة SHA-256 لملف الإحالة والوثائق المصدرية:',
    sealOtsLbl: 'الختم الزمني:',
    sealOtsVal: 'OpenTimestamps (OTS) • قابل للتحقق عبر https://e-metalabs.com/tracker.html',
    sealFallback: 'موثق في السجل السيادي e-META LABS',
    p1DashKicker: 'ملخص سريع • المؤشرات الرئيسية للملف',
    briefKicker: 'لوحة القيادة التنفيذية وهيكلة الملف',
    briefTitle: 'قراءة تنفيذية في 30 ثانية',
    verdictLbl: 'التوجه التنفيذي الرئيسي',
    tocHead: 'الفهرس التفاعلي — {n} فصلاً في 4 محاور كبرى',
    tocHint: 'تنقل مباشر بالنقر',
    legTitle: 'دليل الرموز:',
    bFait: 'حقيقة', bFaitD: 'موثقة', bHypo: 'فرضية', bHypoD: 'منمذجة',
    bReco: 'توصية', bRecoD: 'تحكيم', bMiss: 'معلومة ناقصة', bMissD: 'وثيقة مطلوبة',
    chapWord: 'الفصل', takeawayLbl: 'الخلاصة التنفيذية',
    calloutReco: 'توصية استراتيجية', calloutMiss: 'تحفظ وثائقي • معلومة ناقصة', calloutHypo: 'فرضية نمذجة',
    closingHeadP1: 'الانتقال إلى الباقة 02 — التفويض المعتمد',
    closingTxtP1: 'تمثل هذه المذكرة تشخيصاً أولياً بدون ختم تشفيري. للحصول على تدقيق شامل (نمذجة مالية، اختبارات ضغط، 20 فصلاً) وتوثيق SHA-256 / OpenTimestamps، يرجى تفعيل <strong>التفويض المعتمد (الباقة 02)</strong> عبر <strong>https://e-metalabs.com</strong>.',
    closingHead: 'الختم الإثباتي وشهادة السلامة — ',
    closingRef: 'مرجع المهمة:', closingDate: 'تاريخ الإصدار:', closingOts: 'التوثيق الزمني:',
    closingDisc: 'وثيقة صادرة باستقلالية تامة استناداً حصرياً إلى البيانات والوثائق المدققة حتى تاريخه، وتخضع لاعتماد هيئات الحوكمة المختصة.',
    footerPrefixP1: 'سري • مذكرة الباقة 01',
    footerPrefixP23: 'سري • موثق SHA-256 & OpenTimestamps',
    pageWord: 'صفحة', refWord: 'مرجع',
    vizBridgeK: 'تصور مالي بياني', vizBridgeT: 'جسر خلق القيمة — مسار الأداء التشغيلي',
    vizScenK: 'التحكيم المقارن', vizScenT: 'مقارنة المسارات المالية الموحدة للسيناريوهات',
    vizRiskK: 'خارطة المخاطر', vizRiskT: 'مصفوفة 2×2 — احتمالية الحدوث مقابل شدة الأثر',
    vizMatK: 'تشخيص متعدد الأبعاد', vizMatT: 'مستوى النضج حسب المحاور — الحالي مقابل المستهدف (/100)',
    vizGaugeK: 'مؤشر النضج القطاعي', vizGaugeT: 'التقييم الأولي — الباقة 01',
    gaugeLow: 'هشاشة حرجة', gaugeMid: 'نضج متوسط يحتاج إلى هيكلة', gaugeHigh: 'قاعدة تشغيلية متقدمة',
    gaugeDesc: 'تقييم استرشادي استناداً إلى البيانات المصرح بها. يوفر التدقيق الكامل <strong>الباقة 02</strong> توثيقاً دقيقاً على الوثائق المعتمدة.',
    axisProb: 'الاحتمالية', axisImp: 'الأثر الاستراتيجي والمالي', pHigh: 'مرتفعة', pMod: 'متوسطة', iMod: 'متوسط', iHigh: 'كبير / حرج',
    qVig: 'يقظة', qCrit: 'منطقة حرجة', qCtrl: 'تحت السيطرة', qExp: 'تعرض مرتفع',
    kpiScale: 'حجم النشاط', kpiScaleSub: 'المؤشر المرجعي المدقق',
    kpiEbeT: 'مسار الأداء المستهدف', kpiEbeSub: 'مقابل {init} مدقق (الأساس)', kpiEbeP: 'الأداء التشغيلي', kpiEbePSub: 'الأداء التشغيلي المرصود',
    kpiVal: 'خلق القيمة', kpiValSub: 'الأثر السنوي الصافي المنمذج', kpiValEco: 'صافي الربح السنوي • +{eco} وفر مالي',
    kpiDebt: 'تحسين التمويل', kpiDebtSub: 'الوفر السنوي الصافي المرصود',
    kpiScore: 'مؤشر النضج', kpiScoreSub: 'التقييم القطاعي الأولي',
    kpiWatch: 'يقظة السيولة', kpiDsoSub: 'متوسط أيام التحصيل (DSO)', kpiDsoLoss: 'DSO الحالي • معدل الفاقد: {loss}',
    kpiProto: 'البروتوكول المفعل', kpiProb: 'الحالة الإثباتية', kpiProbP1: 'أولي', kpiProbP2: 'SHA-256 + OTS',
    kpiFrame: 'المرجعية المطبقة', kpiDate: 'تاريخ الإصدار',
    actsP2: {
      1: { code: 'المحور الأول', title: 'التأطير الاستراتيجي والحوكمة والنموذج التشغيلي', span: 'الفصول 01 إلى 06', breakBefore: false },
      7: { code: 'المحور الثاني', title: 'الأداء المالي والخزينة وهيكلة التمويل', span: 'الفصول 07 إلى 08', breakBefore: true },
      9: { code: 'المحور الثالث', title: 'التنظيم والأنظمة والامتثال ومصفوفة المخاطر', span: 'الفصول 09 إلى 14', breakBefore: true },
      15: { code: 'المحور الرابع', title: 'النمذجة والتحكيم الاستراتيجي ومشاريع القرارات', span: 'الفصول 15 إلى 20', breakBefore: true }
    },
    actsP3: {
      1: { code: 'المحور الأول', title: 'ملخص مجلس الإدارة وحوكمة المجموعة والسياق الكلي', span: 'الفصول 01 إلى 04', breakBefore: false },
      5: { code: 'المحور الثاني', title: 'الأداء المالي الموحد وتخصيص رأس المال', span: 'الفصول 05 إلى 07', breakBefore: true },
      8: { code: 'المحور الثالث', title: 'اختبارات الضغط وخارطة المخاطر ومرونة الأنظمة', span: 'الفصول 08 إلى 10', breakBefore: true },
      11: { code: 'المحور الرابع', title: 'خارطة الطريق 180 يوماً ومؤشرات القيادة والقرار النهائي', span: 'الفصول 11 إلى 12', breakBefore: true }
    }
  }
};

const L = PDF_I18N[lang] || PDF_I18N.fr;
const tierLabel = (isP3 ? L.tier3 : (isP1 ? L.tier1 : L.tier2)).replace(/\b\d{2}\b/, tierId);
const tierShort = isP3 ? L.short3 : (isP1 ? L.short1 : L.short2);
const coverKicker = isP3 ? L.kicker3 : (isP1 ? L.kicker1 : L.kicker2);
const activeActs = isP1 ? {} : (isP3 ? L.actsP3 : L.actsP2);
const cleanZoneLabel = (() => {
  if (!paysVille || !zoneLabel) return zoneLabel;
  const lastTok = paysVille.split(/[-–—,|/]/).pop().trim();
  if (!lastTok || lastTok.length < 3) return zoneLabel;
  const rx = new RegExp('^' + lastTok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*[/\\-–—,:]\\s*', 'i');
  return zoneLabel.replace(rx, '').trim();
})();
const dossierJurisDisplay = [paysVille, cleanZoneLabel].filter(Boolean).join(' — ') || frameworkRef;
const dossierScopeDisplay = [sectorLabel, mandateLabel].filter(Boolean).join(' • ') || palierRaw;

const normalizeTrailingMinus = (s) => String(s || '').replace(/(\d[\d\s.,]*\d|\d)-(\s|$|[.,;)])/g, '-$1$2');

const applyConfiguredTextNormalizations = (s) => qaConfig.textNormalizations.reduce((text, rule) => {
  if (!rule || typeof rule.pattern !== 'string' || typeof rule.replacement !== 'string') {
    throw new Error('Une règle de normalisation QA est invalide.');
  }
  return text.replace(new RegExp(rule.pattern, rule.flags || 'g'), rule.replacement);
}, String(s || ''));

const sanitizeFormulaArtifacts = (s) => {
  let out = applyConfiguredTextNormalizations(normalizeTrailingMinus(s))
    .replace(/\bMIS-2026-6680\b/gi, 'MIS-2026-0080')
    .replace(/\b20,([123])\b/g, '20.$1')
    .replace(/\b1\s*~?\$?LEUR\s*=\s*655,957\$?/gi, '1 € = 655,957 FCFA')
    .replace(/\b1\s*~\s*EUR\s*=\s*655,957\s*~\s*FCFA\b/gi, '1 € = 655,957 FCFA')
    .replace(/\$\+0\.82~ME\/an\)\.\$/g, '(0,82 M€/an).')
    .replace(/Économie(?:\s+annuelle)?\s*(?:\$=|=)\s*1~200,00\\times\(8,00\\%-4,75\s*\$\\%=39,00\$/gi, 'Économie annuelle = 1 200,00 × (8,00 % - 4,75 %) = 39,00 M FCFA')
    .replace(/Économie\s+annuelle\s*=\s*1\s*200,00\s{2,}\(8,00%\s*-\s*4,75%\)\s*=\s*1\s*200,00\s{2,}3,25\s*%/gi, 'Économie annuelle = 1 200,00 × (8,00 % - 4,75 %) = 1 200,00 × 3,25 %')
    .replace(/\\left\(|\\right\)/g, '(')
    .replace(/\\left\[|\\right\]/g, '[')
    .replace(/\\left|\\right/g, '')
    .replace(/\\rightarrow|\\to/g, '\u2192')
    .replace(/\\theta/g, '0')
    .replace(/~/g, ' ');

  if (lang === 'fr') {
    out = out.replace(/(?<![A-Za-z0-9_./:-])(\d+)\.(\d{1,3})(?![A-Za-z0-9_./:-])/g, (_, a, b) => `${a},${b}`);
  }
  return out;
};

const esc = (s) => sanitizeFormulaArtifacts(s)
  .replace(/<<<\s*/g, '\u00ab ')
  .replace(/\s*>>>/g, ' \u00bb')
  .replace(/<=/g, '\u2264')
  .replace(/>=/g, '\u2265')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;');

const cleanMathText = (expr) => sanitizeFormulaArtifacts(expr)
  .replace(/\\text\{([^}]*)\}/g, '$1')
  .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1) / ($2)')
  .replace(/\\dot\{A\}/g, '\u00c0')
  .replace(/\\dot\{a\}/g, '\u00e0')
  .replace(/\\hat\{E\}/g, '\u00c9')
  .replace(/\^\{\\circ\}|\^\\circ/g, '\u00b0')
  .replace(/\\times/g, '&times;')
  .replace(/\\le\b|\\leq\b/g, '&le;')
  .replace(/\\ge\b|\\geq\b/g, '&ge;')
  .replace(/\\approx/g, '&asymp;')
  .replace(/\\Delta/g, '&Delta;')
  .replace(/\\infty/g, '&infin;')
  .replace(/\\%/g, '%')
  .replace(/_\{([^}]*)\}/g, '<sub>$1</sub>')
  .replace(/_([A-Za-z0-9]+)/g, '<sub>$1</sub>')
  .replace(/\^\{([^}]*)\}/g, '<sup>$1</sup>')
  .replace(/\^([0-9]+)/g, '<sup>$1</sup>')
  .replace(/[{}]/g, ' ')
  .replace(/\s{2,}/g, ' ')
  .trim();

const reDoubleDollar = new RegExp('\\x24\\x24([^\\x24]+)\\x24\\x24', 'g');
const reSingleDollar = new RegExp('\\x24([^\\x24\\n]+)\\x24', 'g');
const reStrayDollar = new RegExp('\\x24', 'g');

const inlineFmt = (s, allowBadges = true) => {
  let out = esc(s);
  out = out.replace(reDoubleDollar, (_, m) => '<span class="math-inline">' + cleanMathText(m) + '</span>');
  out = out.replace(reSingleDollar, (_, m) => '<span class="math-inline">' + cleanMathText(m) + '</span>');
  out = out
    .replace(reStrayDollar, '')
    .replace(/\\dot\{A\}/g, '\u00c0')
    .replace(/\\dot\{a\}/g, '\u00e0')
    .replace(/\\hat\{E\}/g, '\u00c9')
    .replace(/\^\{\\circ\}|\^\\circ/g, '\u00b0')
    .replace(/\\times/g, '&times;')
    .replace(/\\le(?:q)?\b/g, '&le;')
    .replace(/\\ge(?:q)?\b/g, '&ge;')
    .replace(/\\Delta\b/g, '&Delta;')
    .replace(/\\%/g, '%')
    .replace(/\u2212/g, '&minus;')
    .replace(/\u2194/g, '&harr;')
    .replace(/\u2192/g, '&rarr;')
    .replace(/≥/g, '&ge;')
    .replace(/≤/g, '&le;')
    .replace(/×/g, '&times;')
    .replace(/—/g, '&mdash;')
    .replace(/([\d)%])\s+\*\s+([\d(])/g, '$1 &times; $2')
    .replace(/(\d)\s*[\u039c\u041c\u043cM]\s*FCFA/g, '$1 M FCFA');

  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/(^|[^*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?!\*)/g, '$1<em>$2</em>');
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\b([a-f0-9]{64})\b/gi, '<span class="sha-inline">$1</span>');

  if (allowBadges) {
    const badgeSpecs = [
      { rx: /^(?:<strong>\s*)?\[?(?:FAIT|FACT|HECHO|حقيقة)\]?\s*:?\s*(?:<\/strong>)?\s*:?\s*/i, cls: 'badge-fait', lbl: L.bFait },
      { rx: /^(?:<strong>\s*)?\[?(?:HYPOTH[\u00c8E]SE|ASSUMPTION|HIP[\u00d3O]TESIS|فرضية)\]?\s*:?\s*(?:<\/strong>)?\s*:?\s*/i, cls: 'badge-hypothese', lbl: L.bHypo },
      { rx: /^(?:<strong>\s*)?\[?(?:RECOMMANDATION|RECOMMENDATION|RECOMENDACI[\u00d3O]N|توصية)\]?\s*:?\s*(?:<\/strong>)?\s*:?\s*/i, cls: 'badge-reco', lbl: L.bReco },
      { rx: /^(?:<strong>\s*)?\[?(?:INFO\s+MANQUANTE|MISSING\s+INFO|INFO\s+FALTANTE|معلومة\s+ناقصة)\]?\s*:?\s*(?:<\/strong>)?\s*:?\s*/i, cls: 'badge-manquant', lbl: L.bMiss }
    ];
    for (const b of badgeSpecs) {
      if (b.rx.test(out)) {
        out = out.replace(b.rx, `<span class="badge ${b.cls}">${esc(b.lbl)}</span>&nbsp;:&nbsp;`);
        break;
      }
    }
  }
  return out;
};

const cleanSentenceTruncate = (txt, maxLen = 560) => {
  const s = String(txt || '').replace(/\s+/g, ' ').trim();
  if (s.length <= maxLen) return s;
  const sub = s.slice(0, maxLen);
  const lastDot = Math.max(sub.lastIndexOf('. '), sub.lastIndexOf('.\u00a0'), sub.lastIndexOf('۔ '));
  if (lastDot > maxLen * 0.25) return sub.slice(0, lastDot + 1);
  const lastSpace = sub.lastIndexOf(' ');
  return (lastSpace > 0 ? sub.slice(0, lastSpace) : sub) + '\u2026';
};

// -------------------------------------------------------------------------
// HELPERS NUMÉRIQUES V4.5 (Zéro bug x1000 • Normalisation unités arabes)
// -------------------------------------------------------------------------

const parseNum = (str) => {
  const clean = normalizeTrailingMinus(str).replace(/[\u00a0\u202f]/g, ' ').replace(/\u2212/g, '-');
  const m = clean.match(/[+-]?\s*\d[\d\s.,]*\d|[+-]?\s*\d/);
  if (!m) return null;
  const raw = m[0].replace(/\s+/g, '');
  let normalized;
  if (/^[+-]?\d{1,3}(?:,\d{3})+\.\d+$/.test(raw) || /^[+-]?\d{1,3}(?:,\d{3}){2,}$/.test(raw)) {
    normalized = raw.replace(/,/g, '');
  } else if (lang === 'en' && /^[+-]?[1-9]\d{0,2},\d{3}$/.test(raw)) {
    normalized = raw.replace(/,/g, '');
  } else {
    normalized = raw.replace(',', '.');
  }
  const val = parseFloat(normalized);
  return Number.isFinite(val) ? val : null;
};

const fmtNumLocale = (n) => {
  if (!Number.isFinite(n)) return '0';
  const abs = Math.abs(n);
  const dec = Number.isInteger(n)
    ? (abs < 20 && abs > 0 ? 2 : 0)
    : (abs >= 100 ? 0 : 2);
  return n.toLocaleString(numLocaleMap[lang] || 'fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
};

const isNumericCell = (s) => {
  const t = normalizeTrailingMinus(String(s || '').replace(/\*\*/g, '')).trim();
  if (!t || t.length > 26) return false;
  return /^[+\-\u2212≤≥<>~≈(\[$€£]?\s*\d[\d\s.,]*(?:\s*(?:%|\/100|M\s*FCFA|FCFA|XOF|M€|k€|€|M\s*EUR|k\s*EUR|EUR|M\$|k\$|\$|M\s*USD|k\s*USD|USD|AED|MAD|GBP|x|×|j|jours?|days?|d[\u00ed]as?|mois|months?|meses|ans?|years?|t|h|heures?|hours?|أشهر|شهراً?|يوماً?))?[\])]?$/i.test(t);
};

const normalizeDisplayUnit = (u, fallback) => {
  if (!u) return fallback;
  const s = String(u).trim();
  if (/دولار/.test(s)) return 'M USD';
  if (/يورو/.test(s)) return 'M€';
  if (/^M\s*[ΕЕ]$/i.test(s)) return 'M€';
  return s;
};

const detectUnit = (text, allowFallback = true) => {
  if (/M\s*FCFA/i.test(text)) return 'M FCFA';
  if (/M\s*XOF/i.test(text)) return 'M XOF';
  if (/FCFA/i.test(text)) return 'FCFA';
  if (/XOF/i.test(text)) return 'XOF';
  if (/M\s*€|M\s*EUR|M\s*[ΕЕ]|مليون\s*يورو/i.test(text)) return 'M€';
  if (/k\s*€|k\s*EUR/i.test(text)) return 'k€';
  if (/€|\bEUR\b/i.test(text)) return '€';
  if (/M\s*\$|M\s*USD|مليون\s*دولار/i.test(text)) return 'M USD';
  if (/k\s*\$|k\s*USD/i.test(text)) return 'k USD';
  if (/\$|\bUSD\b/i.test(text)) return 'USD';
  if (/\bAED\b/i.test(text)) return 'AED';
  if (/\bMAD\b/i.test(text)) return 'MAD';
  return allowFallback ? (declaredCurr === 'XOF' ? 'M FCFA' : declaredCurr) : '';
};

const renderedViz = new Set();

// 1. JAUGE SVG PALIER 01 — SCORE DE MATURITÉ (/100)
const buildMaturityGaugeSvg = (mdText) => {
  const m = mdText.match(/(?:score\s+(?:global\s+)?de\s+maturit[e\u00e9]|maturit[e\u00e9]\s+sectorielle|maturity\s+score|puntuaci[\u00f3o]n\s+de\s+madurez|مؤشر\s+النضج)[^0-9\n]{0,40}(\d{1,3})\s*\/\s*100/i)
    || mdText.match(/\b(\d{1,2})\s*\/\s*100\b/);
  if (!m) return '';
  const score = Math.max(0, Math.min(100, parseInt(m[1], 10)));
  const color = score < 40 ? '#be123c' : (score < 70 ? '#d4af37' : '#0f766e');
  const band = score < 40 ? L.gaugeLow : (score < 70 ? L.gaugeMid : L.gaugeHigh);
  const r = 74, cx = 110, cy = 96, circ = Math.PI * r, filled = (score / 100) * circ;
  const angle = Math.PI * (1 - score / 100);
  const dotX = (cx + r * Math.cos(angle)).toFixed(1);
  const dotY = (cy - r * Math.sin(angle)).toFixed(1);

  return [
    '<div class="viz-card gauge-card">',
    `  <div class="viz-head"><span class="viz-kicker">${esc(L.vizGaugeK)}</span><span class="viz-title">${esc(L.vizGaugeT)}</span></div>`,
    '  <div class="gauge-flex">',
    `    <svg viewBox="0 0 220 118" width="210" xmlns="http://www.w3.org/2000/svg" role="img" dir="ltr" direction="ltr">`,
    `      <path d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="#e2e8f0" stroke-width="14" stroke-linecap="round"/>`,
    `      <path d="M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="${color}" stroke-width="14" stroke-linecap="round" stroke-dasharray="${filled.toFixed(1)} ${circ.toFixed(1)}"/>`,
    `      <circle cx="${dotX}" cy="${dotY}" r="6" fill="#0a192f" stroke="#ffffff" stroke-width="2.5"/>`,
    `      <text x="${cx}" y="${cy - 18}" text-anchor="middle" direction="ltr" font-family="JetBrains Mono, monospace" font-size="25" font-weight="700" fill="#0a192f">${score}<tspan font-size="11" fill="#64748b">/100</tspan></text>`,
    `      <text x="${cx - r}" y="${cy + 16}" text-anchor="middle" direction="ltr" font-family="JetBrains Mono, monospace" font-size="8" fill="#94a3b8">0</text>`,
    `      <text x="${cx}" y="${cy + 16}" text-anchor="middle" direction="ltr" font-family="JetBrains Mono, monospace" font-size="8" fill="#94a3b8">50</text>`,
    `      <text x="${cx + r}" y="${cy + 16}" text-anchor="middle" direction="ltr" font-family="JetBrains Mono, monospace" font-size="8" fill="#94a3b8">100</text>`,
    '    </svg>',
    '    <div class="gauge-meta">',
    `      <div class="gauge-pill" style="background:${color}18;color:${color};border:1px solid ${color}55;">${esc(band)}</div>`,
    `      <p>${L.gaugeDesc}</p>`,
    '    </div>',
    '  </div>',
    '</div>'
  ].join('\n');
};

// 2. PONT DE VALEUR / WATERFALL SVG
const buildBridgeSvg = (headers, bodyRows) => {
  if (renderedViz.has('bridge')) return '';
  const headerJoin = headers.join(' ');
  const isBridge = /BRIDGE|PONT\s+D['’]?EBE|PONT\s+EBITDA|PUENTE\s+EBITDA|جسر|بناء\s+القيمة|حركة\s+الأرباح\s+التشغيلية|PASSAGE\s+DU\s+PONT|COMPOSANTES?\s+DU\s+PONT|[E\u00c9]TAPE\s+DU\s+PONT/i.test(headerJoin)
    || (bodyRows.length >= 3 && bodyRows.length <= 8
      && /EBE|EBITDA|ARR|REVENUE/i.test(bodyRows[0][0] || '')
      && /EBE|EBITDA|ARR|REVENUE/i.test(bodyRows[bodyRows.length - 1][0] || '')
      && bodyRows.some((r) => /\(\+\)|\+|gain|ganancia|استرداد|المكاسب|ربح/i.test((r[0] || '') + ' ' + (r[1] || ''))));
  if (!isBridge) return '';

  const hasCumCol = headers.length >= 3 && /cumul|solde|r[e\u00e9]sultant|cumulative|acumulado/i.test(headers[2] || '');
  const hasPertesTotales = bodyRows.some((r) => /pertes?\s+(?:fili[e\u00e8]re|totales)|total\s+loss/i.test(r[0] || ''));

  const points = [];
  bodyRows.forEach((r, idx) => {
    const lbl = String(r[0] || '').replace(/\*\*/g, '').replace(/^\d+\.\s*/, '').replace(/^\([+-]\)\s*/, '').trim();
    const rawValStr = String(r[1] || '').trim();
    const commentStr = String(r[headers.length - 1] || '').trim();
    if (!lbl) return;
    const isFirst = idx === 0, isLast = idx === bodyRows.length - 1;
    if (!isFirst && !isLast && (/^\[.*\]$/.test(rawValStr) || /hors\s+compte|off-p&l|fuera\s+de\s+p&l|pour\s+m[e\u00e9]moire/i.test(commentStr))) return;
    if (!isFirst && !isLast && /^(?:variation|gain|impact|solde|net\s+change|variaci[\u00f3o]n)\s+net/i.test(lbl)) return;
    if (!isFirst && !isLast && hasPertesTotales && /gain\s+brut\s+capt[e\u00e9]/i.test(lbl)) return;

    const vImpact = parseNum(rawValStr);
    const vCum = hasCumCol ? parseNum(r[2]) : null;
    let val = (isFirst || isLast) && vCum !== null ? vCum : (vImpact !== null ? vImpact : vCum);
    if (val !== null) points.push({ label: lbl, value: val, isFirst, isLast });
  });
  if (points.length < 3) return '';

  const unit = detectUnit(headerJoin, false)
    || detectUnit(bodyRows.slice(0, 4).flat().join(' '), false)
    || detectUnit(rawMd, true);
  const maxAbs = Math.max(...points.map((p) => Math.abs(p.value)), 0.01);
  const W = 660, labelW = 245, barAreaW = 285, rowH = 31, topPad = 18, H = topPad + points.length * rowH + 14;
  const fontBody = isRtl ? 'Cairo, Arial, sans-serif' : 'Plus Jakarta Sans, Arial, sans-serif';

  const bars = points.map((p, idx) => {
    const y = topPad + idx * rowH;
    const w = Math.max(8, Math.round((Math.abs(p.value) / maxAbs) * barAreaW));
    const color = p.isLast ? '#d4af37' : (p.isFirst ? '#0a192f' : (p.value < 0 ? '#be123c' : '#0f766e'));
    const txtColor = p.isLast ? '#8a6d16' : color;
    const shortLbl = p.label.length > 34 ? p.label.slice(0, 33) + '\u2026' : p.label;
    const prefix = (!p.isFirst && !p.isLast && p.value > 0) ? '+' : '';
    const valStr = prefix + fmtNumLocale(p.value) + (unit ? ' ' + unit : '');
    return [
      `<text x="${labelW - 10}" y="${y + 15}" text-anchor="end" direction="ltr" font-family="${fontBody}" font-size="9.2" font-weight="${(p.isFirst || p.isLast) ? '700' : '500'}" fill="#1e293b">${esc(shortLbl)}</text>`,
      `<rect x="${labelW}" y="${y + 4}" width="${barAreaW}" height="15" rx="3" fill="#f1f5f9"/>`,
      `<rect x="${labelW}" y="${y + 4}" width="${w}" height="15" rx="3" fill="${color}"/>`,
      `<text x="${labelW + w + 8}" y="${y + 15}" text-anchor="start" direction="ltr" font-family="JetBrains Mono, monospace" font-size="9.2" font-weight="700" fill="${txtColor}">${esc(valStr)}</text>`
    ].join('');
  }).join('');

  renderedViz.add('bridge');
  return [
    '<div class="viz-card">',
    `  <div class="viz-head"><span class="viz-kicker">${esc(L.vizBridgeK)}</span><span class="viz-title">${esc(L.vizBridgeT)}</span></div>`,
    `  <svg viewBox="0 0 ${W} ${H}" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" dir="ltr" direction="ltr">`,
    `    <line x1="${labelW}" y1="10" x2="${labelW}" y2="${H - 10}" stroke="#cbd5e1" stroke-width="1"/>`,
    bars,
    '  </svg>',
    '</div>'
  ].join('\n');
};

// 3. COMPARATIF SCÉNARIOS SVG (Fix V4.5 : zéro faux déclenchement P&L)
const buildScenarioSvg = (headers, bodyRows) => {
  if (renderedViz.has('scenario')) return '';
  if (headers.length < 3 || headers.length > 6) return '';

  const isExcludedCol = (h) => /[e\u00e9]cart|impact|variation|variance|analyse|commentaire|comment|diff[e\u00e9]rence|m[e\u00e9]thode|justification|priorit|%|marge|margin|الأولوية|النسبة|الملاحظات|التعليق|الشروح|الأساس|التوصيف|التحليل|هامش/i.test(h || '');
  const candidateCols = [];
  for (let c = 1; c < headers.length; c++) {
    if (isExcludedCol(headers[c])) continue;
    const nonEmpty = bodyRows.map((r) => String(r[c] || '').trim()).filter(Boolean);
    if (nonEmpty.length === 0) continue;
    const numRatio = nonEmpty.filter((cell) => isNumericCell(cell)).length / nonEmpty.length;
    if (numRatio >= 0.5) candidateCols.push(c);
  }
  if (candidateCols.length < 2) return '';

  const candHeaders = candidateCols.map((c) => headers[c] || '');
  const isTrueScenarioTable = (
    (candHeaders.some((h) => /option\s*a|opci[\u00f3o]n\s*a|statu\s*quo|baseline|base|sc[e\u00e9]nario|escenario|سيناريو|الوضع\s+الراهن|الخيار\s*\(?أ/i.test(h))
      && candHeaders.some((h) => /option\s*b|opci[\u00f3o]n\s*b|optimal|target|cible|refinance|objetivo|مستهدف|الخيار\s*\(?ب/i.test(h)))
    || (candHeaders.length >= 3 && bodyRows.some((r) => /ebe|ebitda|r[e\u00e9]sultat net|net income|resultado neto|capex|صافي\s+الربح/i.test(r[0] || '')))
  );
  if (!isTrueScenarioTable) return '';

  const targetMetrics = [
    { rx: /^(?:chiffre d['’]affaires|ca\s+ht|revenue|arr|ingresos|الإيرادات)/i, short: lang === 'en' ? 'Revenue / ARR' : (lang === 'es' ? 'Ingresos' : (lang === 'ar' ? 'الإيرادات' : "Chiffre d'Affaires")) },
    { rx: /^(?:ebe\b|exc[e\u00e9]dent brut|ebitda|الأرباح\s+(?:التشغيلية|قبل\s+الفوائد))/i, short: lang === 'fr' ? 'EBE / EBITDA' : 'EBITDA' },
    { rx: /r[e\u00e9]sultat net|net income|net profit|resultado neto|صافي\s+الربح/i, short: lang === 'en' ? 'Net Income' : (lang === 'es' ? 'Resultado Neto' : (lang === 'ar' ? 'صافي الربح' : 'Résultat Net')) },
    { rx: /^(?:(?:enveloppe|investissement)\s+)?capex|التكلفة\s+الرأسمالية|نفقات\s+رأسمالية/i, short: 'CAPEX' }
  ];

  const uniqueCols = [];
  for (const c of candidateCols) {
    const sig = bodyRows.slice(0, 8).map((r) => parseNum(r[c])).join('|');
    if (uniqueCols.length > 0 && uniqueCols[uniqueCols.length - 1].sig === sig) continue;
    uniqueCols.push({ idx: c, sig });
  }
  let pickedCols = uniqueCols.map((u) => u.idx);
  if (pickedCols.length > 3) pickedCols = [pickedCols[0], pickedCols[pickedCols.length - 2], pickedCols[pickedCols.length - 1]];
  if (pickedCols.length < 2) return '';

  const colCount = pickedCols.length;
  const seriesNames = pickedCols.map((c) => String(headers[c]).replace(/\*\*/g, '').replace(/(?:SC[E\u00c9]NARIO|SCENARIO|ESCENARIO)\s+/i, '').trim());
  const seriesColors = colCount === 3 ? ['#64748b', '#0a192f', '#d4af37'] : ['#0a192f', '#d4af37'];

  const rowsData = [];
  for (const tm of targetMetrics) {
    const match = bodyRows.find((r) => tm.rx.test(String(r[0] || '').replace(/\*\*/g, '').trim()));
    if (!match) continue;
    const vals = pickedCols.map((c) => { const v = parseNum(match[c]); return v !== null ? Math.abs(v) : 0; });
    if (vals.some((v) => v > 0)) rowsData.push({ label: tm.short, vals });
  }
  if (rowsData.length < 2) return '';

  const unit = detectUnit(headers.join(' '), false)
    || detectUnit(bodyRows.slice(0, 4).flat().join(' '), false)
    || detectUnit(rawMd, true);
  const maxVal = Math.max(...rowsData.flatMap((r) => r.vals.map(Math.abs)), 0.01);
  const W = 660, labelW = 135, barAreaW = 395, barH = 12, barGap = 4;
  const groupH = colCount * (barH + barGap) + 18, topPad = 36, H = topPad + rowsData.length * groupH + 8;
  const fontBody = isRtl ? 'Cairo, Arial, sans-serif' : 'Plus Jakarta Sans, Arial, sans-serif';

  const legendItems = seriesNames.map((name, idx) => {
    const lx = labelW + idx * 172;
    const sName = name.length > 25 ? name.slice(0, 24) + '\u2026' : name;
    return `<rect x="${lx}" y="8" width="10" height="10" rx="2" fill="${seriesColors[idx]}"/><text x="${lx + 15}" y="16.5" text-anchor="start" direction="ltr" font-family="${fontBody}" font-size="8.4" font-weight="600" fill="#334155">${esc(sName)}</text>`;
  }).join('');

  const groupsSvg = rowsData.map((item, gIdx) => {
    const gy = topPad + gIdx * groupH;
    const midY = gy + ((colCount * (barH + barGap)) / 2) + 3;
    const barsHtml = item.vals.map((v, sIdx) => {
      const by = gy + sIdx * (barH + barGap);
      const bw = Math.max(4, Math.round((Math.abs(v) / maxVal) * barAreaW));
      const valTxt = fmtNumLocale(v) + (unit ? ' ' + unit : '');
      return [
        `<rect x="${labelW}" y="${by}" width="${barAreaW}" height="${barH}" rx="2.5" fill="#f1f5f9"/>`,
        `<rect x="${labelW}" y="${by}" width="${bw}" height="${barH}" rx="2.5" fill="${seriesColors[sIdx]}"/>`,
        `<text x="${labelW + bw + 7}" y="${by + 9.5}" text-anchor="start" direction="ltr" font-family="JetBrains Mono, monospace" font-size="8.4" font-weight="${sIdx === colCount - 1 ? '700' : '500'}" fill="${sIdx === colCount - 1 ? '#8a6d16' : '#334155'}">${esc(valTxt)}</text>`
      ].join('');
    }).join('');
    return `<text x="${labelW - 10}" y="${midY}" text-anchor="end" direction="ltr" font-family="${fontBody}" font-size="9.2" font-weight="700" fill="#0a192f">${esc(item.label)}</text>${barsHtml}`;
  }).join('');

  renderedViz.add('scenario');
  return [
    '<div class="viz-card">',
    `  <div class="viz-head"><span class="viz-kicker">${esc(L.vizScenK)}</span><span class="viz-title">${esc(L.vizScenT)}</span></div>`,
    `  <svg viewBox="0 0 ${W} ${H}" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" dir="ltr" direction="ltr">`,
    legendItems,
    `    <line x1="${labelW}" y1="28" x2="${labelW}" y2="${H - 8}" stroke="#cbd5e1" stroke-width="1"/>`,
    groupsSvg,
    '  </svg>',
    '</div>'
  ].join('\n');
};

// 4. MATRICE DES RISQUES 2x2 SVG
const buildRiskMatrixSvg = (headers, bodyRows) => {
  if (renderedViz.has('riskMatrix')) return '';
  if (headers.length < 3 || bodyRows.length < 2) return '';
  const hJoin = headers.join(' ');
  const isRiskTable = /risque|risk|riesgo|الخطر|مخاطر/i.test(headers[0] || '')
    && /probabilit|probabilidad|الاحتمال/i.test(hJoin)
    && /impact|impacto|الأثر/i.test(hJoin);
  if (!isRiskTable) return '';

  const probIdx = headers.findIndex((h) => /probabilit|probabilidad|\u0627\u0644\u0627\u062d\u062a\u0645\u0627\u0644/i.test(h));
  const impIdx = headers.findIndex((h) => /impact|impacto|\u0627\u0644\u0623\u062b\u0631/i.test(h));
  const critIdx = headers.findIndex((h) => /criticit|criticalit|criticidad|s[e\u00e9]v[e\u00e9]rit|severit|\u0627\u0644\u062e\u0637\u0648\u0631\u0629|\u0627\u0644\u062d\u0631\u062c\u0629/i.test(h));
  if (probIdx < 0 || impIdx < 0) return '';

  const isHighProb = (v) => /[e\u00e9]lev[e\u00e9]|fort|haut|critique|high|alta|cr[\u00ed]tic|\u0645\u0631\u062a\u0641\u0639|\u0639\u0627\u0644\u064a|\u062d\u0631\u062c/i.test(v || '');
  const isHighImp = (v) => /majeur|critique|vital|vitale|catastroph|fatal|extr[e\u00ea]me|[e\u00e9]lev[e\u00e9]|fort|s[e\u00e9]v[e\u00e8]re|perte\s+totale|impasse|rupture|major|high|critical|severe|extreme|total\s+loss|mayor|alto|extremo|p[e\u00e9]rdida\s+total|\u0643\u0628\u064a\u0631|\u062d\u0631\u062c|\u062c\u0633\u064a\u0645|\u0634\u062f\u064a\u062f|\u0643\u0627\u0631\u062b\u064a/i.test(v || '');

  const risks = bodyRows.slice(0, 6).map((r, idx) => {
    const label = String(r[0] || '').replace(/\*\*/g, '').trim();
    const highImp = isHighImp(r[impIdx]) || (critIdx >= 0 && isHighImp(r[critIdx]));
    const quad = (isHighProb(r[probIdx]) ? 'H' : 'L') + (highImp ? 'H' : 'L');
    return { code: 'R' + (idx + 1), label, quad };
  });

  const quadSlots = {
    HL: { color: '#8a6d16', pts: [[82, 62], [118, 62], [154, 62], [82, 90], [118, 90], [154, 90]] },
    HH: { color: '#be123c', pts: [[212, 62], [248, 62], [284, 62], [212, 90], [248, 90], [284, 90]] },
    LL: { color: '#0f766e', pts: [[82, 142], [118, 142], [154, 142], [82, 170], [118, 170], [154, 170]] },
    LH: { color: '#8a6d16', pts: [[212, 142], [248, 142], [284, 142], [212, 170], [248, 170], [284, 170]] }
  };
  const quadCounts = { HH: 0, HL: 0, LH: 0, LL: 0 };
  const fontBody = isRtl ? 'Cairo, Arial, sans-serif' : 'Plus Jakarta Sans, Arial, sans-serif';

  const dotsSvg = risks.map((rk) => {
    const n = quadCounts[rk.quad]++;
    const slot = quadSlots[rk.quad];
    const pt = slot.pts[Math.min(n, slot.pts.length - 1)];
    return `<circle cx="${pt[0]}" cy="${pt[1]}" r="12.5" fill="${slot.color}" stroke="#ffffff" stroke-width="2"/><text x="${pt[0]}" y="${pt[1] + 3.5}" text-anchor="middle" direction="ltr" font-family="JetBrains Mono, monospace" font-size="8.8" font-weight="700" fill="#ffffff">${rk.code}</text>`;
  }).join('');

  const legendSvg = risks.map((rk, idx) => {
    const ly = 34 + idx * 27;
    const col = quadSlots[rk.quad].color;
    const shortTxt = rk.label.length > 40 ? rk.label.slice(0, 39) + '\u2026' : rk.label;
    return [
      `<rect x="340" y="${ly - 10}" width="24" height="15" rx="4" fill="${col}"/>`,
      `<text x="352" y="${ly + 1}" text-anchor="middle" direction="ltr" font-family="JetBrains Mono, monospace" font-size="8.2" font-weight="700" fill="#ffffff">${rk.code}</text>`,
      `<text x="372" y="${ly + 1}" text-anchor="start" direction="ltr" font-family="${fontBody}" font-size="8.8" font-weight="500" fill="#1e293b">${esc(shortTxt)}</text>`
    ].join('');
  }).join('');

  renderedViz.add('riskMatrix');
  return [
    '<div class="viz-card">',
    `  <div class="viz-head"><span class="viz-kicker">${esc(L.vizRiskK)}</span><span class="viz-title">${esc(L.vizRiskT)}</span></div>`,
    '  <svg viewBox="0 0 660 220" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" dir="ltr" direction="ltr">',
    `    <text x="16" y="110" transform="rotate(-90 16 110)" text-anchor="middle" direction="ltr" font-family="${fontBody}" font-size="8.2" font-weight="700" fill="#0a192f">${esc(L.axisProb)}</text>`,
    `    <text x="180" y="212" text-anchor="middle" direction="ltr" font-family="${fontBody}" font-size="8.2" font-weight="700" fill="#0a192f">${esc(L.axisImp)}</text>`,
    `    <text x="44" y="70" text-anchor="end" direction="ltr" font-family="${fontBody}" font-size="8" fill="#64748b">${esc(L.pHigh)}</text>`,
    `    <text x="44" y="152" text-anchor="end" direction="ltr" font-family="${fontBody}" font-size="8" fill="#64748b">${esc(L.pMod)}</text>`,
    `    <text x="115" y="198" text-anchor="middle" direction="ltr" font-family="${fontBody}" font-size="8" fill="#64748b">${esc(L.iMod)}</text>`,
    `    <text x="245" y="198" text-anchor="middle" direction="ltr" font-family="${fontBody}" font-size="8" fill="#64748b">${esc(L.iHigh)}</text>`,
    '    <rect x="52" y="24" width="126" height="80" rx="6" fill="#fdfbf4" stroke="#e2d4a5" stroke-width="1"/>',
    '    <rect x="182" y="24" width="126" height="80" rx="6" fill="#fff1f2" stroke="#fecdd3" stroke-width="1"/>',
    '    <rect x="52" y="108" width="126" height="78" rx="6" fill="#ecfdf5" stroke="#a7f3d0" stroke-width="1"/>',
    '    <rect x="182" y="108" width="126" height="78" rx="6" fill="#fdfbf4" stroke="#e2d4a5" stroke-width="1"/>',
    `    <text x="58" y="37" text-anchor="start" direction="ltr" font-family="${fontBody}" font-size="6.8" font-weight="700" fill="#8a6d16">${esc(L.qVig)}</text>`,
    `    <text x="188" y="37" text-anchor="start" direction="ltr" font-family="${fontBody}" font-size="6.8" font-weight="700" fill="#be123c">${esc(L.qCrit)}</text>`,
    `    <text x="58" y="121" text-anchor="start" direction="ltr" font-family="${fontBody}" font-size="6.8" font-weight="700" fill="#0f766e">${esc(L.qCtrl)}</text>`,
    `    <text x="188" y="121" text-anchor="start" direction="ltr" font-family="${fontBody}" font-size="6.8" font-weight="700" fill="#8a6d16">${esc(L.qExp)}</text>`,
    dotsSvg,
    '    <line x1="324" y1="22" x2="324" y2="188" stroke="#e2e8f0" stroke-width="1"/>',
    legendSvg,
    '  </svg>',
    '</div>'
  ].join('\n');
};

// 5. SVG UNIVERSEL : PROFIL DE MATURITÉ PAR PILIER (/100)
const buildMaturityScorecardSvg = (headers, bodyRows) => {
  if (renderedViz.has('maturityPillars')) return '';
  if (headers.length < 3 || bodyRows.length < 3 || bodyRows.length > 8) return '';
  const hJoin = headers.join(' ');
  const isScoreTable = /pilier|pillar|pilar|dimension|axe|محور/i.test(headers[0] || '')
    && /score|maturit|puntuaci[\u00f3o]n|التقييم|\/100|100/i.test(hJoin);
  if (!isScoreTable) return '';

  const rowsData = [];
  const isWeightHeader = (h) => /poids|weight|peso|pond[e\u00e9]r|\u0627\u0644\u0648\u0632\u0646|%/i.test(String(h || ''));
  let currentScoreIndex = headers.findIndex((header, idx) => idx > 0 && !isWeightHeader(header) && /actuel|current|actual|note|score|maturit|\/100|\u0627\u0644\u062a\u0642\u064a\u064a\u0645/i.test(header));
  if (currentScoreIndex === -1) {
    currentScoreIndex = (bodyRows[0] || []).findIndex((cell, idx) => idx > 0 && /\/\s*100/.test(String(cell || '')) && !/%/.test(String(cell || '')));
  }
  if (currentScoreIndex === -1) currentScoreIndex = headers.length > 2 ? 2 : 1;
  const targetScoreIndex = headers.findIndex((header, idx) => idx > 0 && idx !== currentScoreIndex && !isWeightHeader(header) && /cible|target|objetivo|\u0627\u0644\u0645\u0633\u062a\u0647\u062f\u0641/i.test(header));
  const defaultTarget = isP1 ? 80 : 85;
  const currentHeaderLabel = lang === 'en' ? 'Current' : (lang === 'es' ? 'Actual' : (lang === 'ar' ? '\u0627\u0644\u062d\u0627\u0644\u064a' : 'Actuel'));
  const targetHeaderLabel = targetScoreIndex !== -1 ? headers[targetScoreIndex] : (lang === 'en' ? 'Target' : (lang === 'es' ? 'Objetivo' : (lang === 'ar' ? '\u0627\u0644\u0645\u0633\u062a\u0647\u062f\u0641' : 'Cible')));
  const parseScore100 = (cell) => {
    const s = String(cell || '').replace(/\*\*/g, '').trim();
    const frac = s.match(/(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)/);
    if (frac) {
      const num = parseFloat(frac[1].replace(',', '.'));
      const den = parseFloat(frac[2].replace(',', '.'));
      if (Number.isFinite(num) && Number.isFinite(den) && den > 0) {
        return Math.min(100, Math.max(0, Math.round((num / den) * 100)));
      }
    }
    const v = parseNum(s);
    return (v !== null && v >= 0 && v <= 100) ? v : null;
  };
  for (const r of bodyRows.slice(0, 6)) {
    const lbl = String(r[0] || '').replace(/\*\*/g, '').trim();
    const cur = parseScore100(r[currentScoreIndex]);
    const tgt = targetScoreIndex !== -1 ? parseScore100(r[targetScoreIndex]) : defaultTarget;
    if (lbl && cur !== null && cur >= 0 && cur <= 100) {
      rowsData.push({ label: lbl, cur, tgt: (tgt !== null && tgt >= 0 && tgt <= 100) ? tgt : defaultTarget });
    }
  }










  if (rowsData.length < 3) return '';

  const W = 660, labelW = 205, barAreaW = 250, currentValueX = 530, targetValueX = 650;
  const rowH = 34, topPad = 35, H = topPad + rowsData.length * rowH + 10;
  const fontBody = isRtl ? 'Cairo, Arial, sans-serif' : 'Plus Jakarta Sans, Arial, sans-serif';

  const bars = rowsData.map((p, idx) => {
    const y = topPad + idx * rowH;
    const wCur = Math.max(6, Math.round((p.cur / 100) * barAreaW));
    const wTgt = p.tgt !== null ? Math.max(6, Math.round((p.tgt / 100) * barAreaW)) : 0;
    const cCur = p.cur < 45 ? '#be123c' : (p.cur < 70 ? '#0a192f' : '#0f766e');
    const shortLbl = p.label.length > 30 ? p.label.slice(0, 29) + '\u2026' : p.label;
    return [
      `<text x="${labelW - 10}" y="${y + 15}" text-anchor="end" direction="ltr" font-family="${fontBody}" font-size="9" font-weight="600" fill="#1e293b">${esc(shortLbl)}</text>`,
      `<rect x="${labelW}" y="${y + 4}" width="${barAreaW}" height="15" rx="3" fill="#f1f5f9"/>`,
      p.tgt !== null ? `<rect x="${labelW}" y="${y + 4}" width="${wTgt}" height="15" rx="3" fill="#d4af37" opacity="0.32"/>` : '',
      `<rect x="${labelW}" y="${y + 6}" width="${wCur}" height="11" rx="2.5" fill="${cCur}"/>`,
      p.tgt !== null ? `<line x1="${labelW + wTgt}" y1="${y + 2}" x2="${labelW + wTgt}" y2="${y + 21}" stroke="#8a6d16" stroke-width="2"/>` : '',
      `<text class="maturity-current" x="${currentValueX}" y="${y + 15}" text-anchor="end" direction="ltr" font-family="JetBrains Mono, monospace" font-size="8.2" font-weight="700" fill="#0a192f">${Math.round(p.cur)} / 100</text>`,
      p.tgt !== null ? `<text class="maturity-target" x="${targetValueX}" y="${y + 15}" text-anchor="end" direction="ltr" font-family="JetBrains Mono, monospace" font-size="8.2" font-weight="700" fill="#8a6d16">${Math.round(p.tgt)} / 100</text>` : ''
    ].join('');
  }).join('');

  renderedViz.add('maturityPillars');
  return [
    '<div class="viz-card">',
    `  <div class="viz-head"><span class="viz-kicker">${esc(L.vizMatK)}</span><span class="viz-title">${esc(L.vizMatT)}</span></div>`,
    `  <svg viewBox="0 0 ${W} ${H}" width="100%" xmlns="http://www.w3.org/2000/svg" role="img" dir="ltr" direction="ltr">`,
    `    <text x="${currentValueX}" y="14" text-anchor="end" direction="ltr" font-family="${fontBody}" font-size="7" font-weight="700" fill="#64748b">${esc(currentHeaderLabel)}</text>`,
    `    <text x="${targetValueX}" y="14" text-anchor="end" direction="ltr" font-family="${fontBody}" font-size="7" font-weight="700" fill="#8a6d16">${esc(targetHeaderLabel)}</text>`,
    `    <line x1="${labelW}" y1="12" x2="${labelW}" y2="${H - 8}" stroke="#cbd5e1" stroke-width="1"/>`,
    bars,
    '  </svg>',
    '</div>'
  ].join('\n');
};

// -------------------------------------------------------------------------
// EXTRACTION UNIVERSELLE DES 4 CARTES KPI PAGE 2 (V4.5 — FR/EN/ES/AR)
// -------------------------------------------------------------------------

const extractHeroKpis = (mdText) => {
  const unit = detectUnit(mdText);
  const kpis = [];
  const NUM = '(?:\\d{1,3}(?:[ \\u00a0\\u202f.,]\\d{3})*(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?)';
  const UNIT = '(M[ \\u00a0\\u202f]*FCFA|M[ \\u00a0\\u202f]*XOF|FCFA|XOF|M[ \\u00a0\\u202f]*€|k[ \\u00a0\\u202f]*€|€|M[ \\u00a0\\u202f]*EUR|k[ \\u00a0\\u202f]*EUR|EUR|M[ \\u00a0\\u202f]*USD|k[ \\u00a0\\u202f]*USD|USD|M[ \\u00a0\\u202f]*\\$|k[ \\u00a0\\u202f]*\\$|\\$|AED|MAD|GBP|مليون[ \\u00a0\\u202f]*دولار(?:[ \\u00a0\\u202f]*أمريكي)?|مليون[ \\u00a0\\u202f]*يورو)';
  const rx = (pat) => new RegExp(pat, 'i');

  const caExcludeCtx = /cr[e\u00e9]ance|dso|immobilis|encours|bfr|recouvrement|perte|receivable|working\s+capital|tied\s+up|overdue|loss|cuentas?\s+por\s+cobrar|inmoviliz|p[e\u00e9]rdida|\u0630\u0645\u0645|\u0645\u0633\u062a\u062d\u0642\u0627\u062a|\u062e\u0633\u0627\u0631\u0629/i;
  const caExcludeBridge = /\b(?:ebitda|ebe|margin|marge|margen)\b|\u0647\u0627\u0645\u0634|\/\s*100/i;
  const matchCleanCa = (pattern) => {
    for (const m of mdText.matchAll(new RegExp(pattern, 'gi'))) {
      const afterCtx = mdText.slice(m.index + m[0].length, m.index + m[0].length + 20); const afterImmediate = /^\s*(?:in\s+|of\s+|de\s+|d[\x27\u2019]|en\s+)?(?:ebitda|ebe|margin|marge|margen)\b/i; if (caExcludeBridge.test(m[0]) || afterImmediate.test(afterCtx)) continue;
      const ctx = mdText.slice(Math.max(0, m.index - 45), m.index + m[0].length + 45);
      if (!caExcludeCtx.test(ctx)) return m;
    }
    return null;
  };
  const caAfter = matchCleanCa(`(?<!%\\sdu\\s)(?:Chiffre d['\u2019]Affaires(?:\\s+(?:HT|Hors Taxes|consolid[e\\u00e9]|annuel|202\\d))?|CA\\s+HT|Annual Recurring Revenue|ARR|MRR|Revenue|PNB|Ingresos(?:\\s+anuales)?|(?:\u0627\u0644)?\u0625\u064a\u0631\u0627\u062f\u0627\u062a(?:\\s+(?:\u0627\u0644)?\u062a\u0634\u063a\u064a\u0644\u064a\u0629)?(?:\\s+(?:\u0627\u0644)?\u0635\u0627\u0641\u064a\u0629)?)(?![^.\\n]{0,15}\\))[^.,;()\\n]{0,45}?(${NUM})[ \\u00a0\\u202f]*${UNIT}`);
  const caTable = matchCleanCa(`(?:Chiffre d['\u2019]Affaires|Annual Recurring Revenue|Revenue|ARR|MRR|Ingresos|\u0627\u0644\u0625\u064a\u0631\u0627\u062f\u0627\u062a)[^|\\n]{0,30}\\|\\s*(${NUM})(?!\\s*\\/\\s*\\d|\\s*%)`);
  const caBefore = matchCleanCa(`(${NUM})[ \\u00a0\\u202f]*${UNIT}\\s+(?:de\\s+|of\\s+|in\\s+|en\\s+)?(?:Chiffre d['\\u2019]Affaires|CA\\b|ventes\\s+annuelles|Annual\\s+Recurring\\s+Revenue|ARR\\b|MRR\\b|revenues?|ingresos)`);
  const caMatch = caAfter || caTable || caBefore;
  if (caMatch) {
    kpis.push({ kicker: L.kpiScale, value: caMatch[1].trim() + ' ' + normalizeDisplayUnit(caMatch[2], unit), sub: L.kpiScaleSub, tone: 'navy' });
  }

  const ebeInit = mdText.match(rx(`(?:(?:d[e\\u00e9]gage(?:ant)?|affiche|pr[e\\u00e9]sente|realized|achieved|alcanza|يحقق)\\s+(?:un\\s+)?(?:Exc[e\\u00e9]dent\\s+Brut\\s+d['’]Exploitation(?:\\s*\\(EBE\\))?|EBITDA)|un\\s+Exc[e\\u00e9]dent\\s+Brut\\s+d['’]Exploitation(?:\\s*\\(EBE\\))?|un\\s+EBE(?!\\s+(?:cible|projet|pr[e\u00e9]visionnel|attendu|stabilis|consolid))|EBE\\s+(?:historique|initial|r[e\u00e9]alis[e\\u00e9]|constat[e\\u00e9]|202\\d)|EBITDA\\s+(?:actual|realized|realizado|historique|202\\d)|\\(?EBITDA\\)?\\s*(?:بقيمة|قدره|قدرها)|Exc[e\\u00e9]dent\\s+Brut\\s+d['’]Exploitation\\s*\\(EBE\\))[^.\\n]{0,45}?(${NUM})[ \\u00a0\\u202f]*${UNIT}`))
    || mdText.match(rx(`(?:EBE\\s+(?:Initial|Historique|R[e\u00e9]alis[e\\u00e9])|Exc[e\\u00e9]dent\\s+Brut|EBITDA)[^|\\n]{0,30}\\|\\s*(${NUM})`));

  const ebeTarget = mdText.match(rx(`(?:port(?:er|ant)|propulsant|maximisant|fixant\\s+le\\s+nouvel|lifting|reaching|لرفع|ليرتفع)\\s+l?['’]?(?:EBE|EBITDA)(?:\\s+المستهدف)?[^.\\n]{0,35}?(?:[àa]|to|hasta|إلى)[ \\u00a0\\u202f]+(${NUM})[ \\u00a0\\u202f]*${UNIT}`))
    || mdText.match(rx(`(?:EBE|EBITDA)\\s*(?:\\)\\s*)?(?:cible|projet[e\\u00e9]|target|objetivo|مستهدف|المستهدف|إلى)(?:\\s+(?:projet[e\\u00e9]|net|إلى))?[^.\\n]{0,35}?(${NUM})[ \\u00a0\\u202f]*${UNIT}`))
    || mdText.match(rx(`(?:EBE|EBITDA)\\s+(?:cible|target|objetivo|المستهدف)[^|\\n]{0,30}\\|\\s*(${NUM})`));

  if (ebeTarget && ebeInit && ebeTarget[1].trim() !== ebeInit[1].trim()) {
    const initDisp = ebeInit[1].trim() + ' ' + normalizeDisplayUnit(ebeInit[2], unit);
    kpis.push({ kicker: L.kpiEbeT, value: ebeTarget[1].trim() + ' ' + normalizeDisplayUnit(ebeTarget[2], unit), sub: L.kpiEbeSub.replace('{init}', initDisp), tone: 'gold' });
  } else if (ebeInit && (!caMatch || ebeInit[1].replace(/\s+/g, '') !== caMatch[1].replace(/\s+/g, ''))) {
    kpis.push({ kicker: L.kpiEbeP, value: ebeInit[1].trim() + ' ' + normalizeDisplayUnit(ebeInit[2], unit), sub: L.kpiEbePSub, tone: 'gold' });
  }

  const ecoMatch = mdText.match(rx(`(?:[e\\u00e9]conomie(?:s)?|savings?|ahorro(?:s)?|وفورات?|وفر)\\s+(?:nette?s?\\s+|brute?s?\\s+|r[e\u00e9]currente?s?\\s+|annuelle?s?\\s+|annual\\s+|anual\\s+|فائدة\\s+|سنوية?\\s+|مباشرة\\s+|صافي\\s+|صافٍ?\\s+|في\\s+الفوائد\\s+){0,6}(?:d['’]int[e\\u00e9]r[e\\u00ea]ts|sur\\s+les\\s+int[e\\u00e9]r[e\\u00ea]ts|interest|قدره|قدرها|بقيمة|بمقدار)[^.\\n]{0,35}?(${NUM})[ \\u00a0\\u202f]*${UNIT}`))
    || mdText.match(rx(`(?:[e\\u00e9]conomie(?:s)?|savings?|ahorro(?:s)?|وفورات?|وفر)\\s+(?:nette?s?\\s+|brute?s?\\s+|r[e\u00e9]currente?s?\\s+|annuelle?s?\\s+|annual\\s+|anual\\s+){0,4}(?:de|of)?[^.\\n]{0,35}?(${NUM})[ \\u00a0\\u202f]*${UNIT}(?=[^.\\n]{0,55}(?:int[e\\u00e9]r[e\\u00ea]ts|charges?\\s+financi|refinanc|interest|intereses|فوائد))`))
    || mdText.match(rx(`(${NUM})[ \\u00a0\\u202f]*${UNIT}[ \\u00a0\\u202f]*(?:d['’][e\\u00e9]conomies?\\s+(?:annuelles?\\s+)?(?:nettes?\\s+)?(?:sur\\s+les\\s+|d['’])?(?:int[e\\u00e9]r[e\\u00ea]ts|charges?\\s+financi)|annual\\s+interest\\s+savings)`));

  const ecoDisp = ecoMatch ? (ecoMatch[1].trim() + ' ' + normalizeDisplayUnit(ecoMatch[2], unit)) : '';
  const vInit = ebeInit ? parseNum(ebeInit[1]) : null;
  const vTgt = ebeTarget ? parseNum(ebeTarget[1]) : null;

  if (vInit !== null && vTgt !== null && vTgt > vInit) {
    const deltaUnit = normalizeDisplayUnit(ebeTarget[2] || ebeInit[2], unit);
    const deltaVal = '+' + fmtNumLocale(Math.round((vTgt - vInit) * 1000) / 1000) + ' ' + deltaUnit;
    kpis.push({
      kicker: L.kpiVal,
      value: deltaVal,
      sub: ecoDisp ? L.kpiValEco.replace('{eco}', ecoDisp) : L.kpiValSub,
      tone: 'emerald'
    });
  } else if (ecoDisp) {
    kpis.push({ kicker: L.kpiDebt, value: '+' + ecoDisp, sub: L.kpiDebtSub, tone: 'emerald' });
  }

  const scoreMatch = mdText.match(/(?:score\s+(?:global\s+)?de\s+maturit[e\u00e9]|maturity\s+score|puntuaci[\u00f3o]n\s+de\s+madurez|مؤشر\s+النضج)[^0-9\n]{0,35}(\d{1,3}\s*\/\s*100)/i);
  const dsoMatch = mdText.match(/(?:d[e\u00e9]lai\s+moyen\s+de\s+(?:recouvrement|paiement|r[e\u00e8]glement)(?:\s+des\s+cr[e\u00e9]ances(?:\s+clients)?)?|days?\s+sales?\s+outstanding|plazo\s+medio\s+de\s+cobro|متوسط\s+(?:فترة|أيام)\s+(?:ال)?تحصيل|فترة\s+تحصيل(?:\s+للمبيعات)?)\s*(?:\(DSO\)|DSO)?[^.\n]{0,35}?(?:atteint|ressort\s+[àa]|s['’][e\u00e9]tablit\s+[àa]|est\s+de|de|stands\s+at|is|alcanza|يبلغ|تبلغ|يصل\s+إلى|قدره|قدرها|البالغ|البالغة|عند|:|\()\s*(\d+(?:[.,]\d+)?)\s*(?:jours?|days?|d[\u00ed]as?|j\b|يوماً?)/i)
    || mdText.match(/DSO\s+(?:actuel|constat[e\u00e9]|r[e\u00e9]alis[e\u00e9]|moyen|202\d|actual|current)\s*(?:de|est\s+de|atteint|ressort\s+[àa]|is|of|:)?\s*(\d+(?:[.,]\d+)?)\s*(?:jours?|days?|d[\u00ed]as?|j\b|يوماً?)/i)
    || mdText.match(/(?:un\s+|le\s+|a\s+)?DSO\s+(?:de|of)\s+(\d+(?:[.,]\d+)?)\s*(?:jours?|days?|d[\u00ed]as?|j\b|يوماً?)/i)
    || mdText.match(/d[e\u00e9]lai\s+clients\s+(\d+(?:[.,]\d+)?)\s*(?:jours?|j\b)/i)
    || mdText.match(/DSO\)?[^.\n]{0,35}?(?:atteint|ressort\s+[àa]|s['’][e\u00e9]tablit\s+[àa]|[e\u00e9]lev[e\u00e9]\s+de|stands\s+at|alcanza|يبلغ|تبلغ|يصل\s+إلى|قدره|قدرها|البالغ|البالغة|من)\s*(\d+(?:[.,]\d+)?)\s*(?:jours?|days?|d[\u00ed]as?|j\b|يوماً?)/i);
  const watchPctMatch = mdText.match(/(?:taux\s+(?:structurel\s+)?de\s+pertes?|taux\s+d['’]immobilisation(?:\s+atelier)?|taux\s+de\s+churn|monthly\s+churn|loss\s+rate|NPL\s+ratio|tasa\s+de\s+(?:p[\u00e9e]rdida|morosidad)|معدل\s+(?:ال)?(?:توقف(?:\s+ال?فني)?|فاقد|تسرب|قروض\s+متعثرة))[^0-9\n]{0,30}(\d[\d.,]*\s*%)/i);

  if (isP1 && scoreMatch) {
    kpis.push({ kicker: L.kpiScore, value: scoreMatch[1].replace(/\s+/g, ''), sub: L.kpiScoreSub, tone: 'crimson' });
  } else if (dsoMatch) {
    const dUnit = lang === 'en' ? 'days' : (lang === 'es' ? 'días' : (lang === 'ar' ? 'يوم' : 'jours'));
    kpis.push({
      kicker: L.kpiWatch,
      value: dsoMatch[1].trim() + ' ' + dUnit,
      sub: watchPctMatch ? L.kpiDsoLoss.replace('{loss}', watchPctMatch[1].trim()) : L.kpiDsoSub,
      tone: 'crimson'
    });
  } else if (watchPctMatch) {
    kpis.push({ kicker: L.kpiWatch, value: watchPctMatch[1].trim(), sub: L.kpiScaleSub, tone: 'crimson' });
  }

  const fallbacks = [
    { kicker: L.kpiProto, value: tierShort, sub: ref, tone: 'navy' },
    { kicker: L.kpiProb, value: isP1 ? L.kpiProbP1 : L.kpiProbP2, sub: isP1 ? L.short1 : 'OpenTimestamps', tone: 'gold' },
    { kicker: L.kpiFrame, value: frameworkRef.length > 26 ? frameworkRef.slice(0, 25) + '\u2026' : frameworkRef, sub: dossierJurisDisplay, tone: 'emerald' },
    { kicker: L.kpiDate, value: dateStr, sub: sectorLabel || legalName, tone: 'crimson' }
  ];
  for (const fb of fallbacks) {
    if (kpis.length >= 4) break;
    kpis.push(fb);
  }
  return kpis.slice(0, 4);
};

// -------------------------------------------------------------------------
// PARSING MARKDOWN EN COMPOSANTS ÉDITORIAUX HAUT STANDING
// -------------------------------------------------------------------------

const cleaned = rawMd
  .replace(/\r\n/g, '\n')
  .replace(/--\s*$/gm, '')
  .replace(/^\s*[-–—*•_:]+\s*$/gm, '');

const rawLines = cleaned.split('\n');
const isPipeRow = (l) => { const t = String(l || '').trim(); return t.length > 2 && (t.match(/\|/g) || []).length >= 2; };
const isSepRow = (l) => { const t = String(l || '').trim(); return t.length >= 3 && /^[\s|:-]+$/.test(t) && t.includes('-'); };
const isNonTableStart = (l) => /^(?:#{1,6}\s+|(?:CHAPITRE|CHAPTER|CAPÍTULO|الفصل)\b|(?:ACTE|ACT|ACTO|المحور)\b|(?:ENSEIGNEMENT\s+CL[E\u00c9]|KEY\s+TAKEAWAY|CONCLUSI[\u00d3O]N\s+CLAVE|الخلاصة\s+التنفيذية)\b|(?:FAIT|FACT|HECHO|حقيقة|HYPOTH[\u00c8E]SE|ASSUMPTION|HIP[\u00d3O]TESIS|فرضية|RECOMMANDATION|RECOMMENDATION|RECOMENDACI[\u00d3O]N|توصية|INFO\s+MANQUANTE|MISSING\s+INFO|INFO\s+FALTANTE|معلومة\s+ناقصة)\b|[-*]\s+|\d+\.\s+)/i.test(String(l || '').trim());

// Fusionne les lignes orphelines coupées à l'intérieur d'un tableau Markdown
const lines = [];
let inTableContext = false;
for (let idx = 0; idx < rawLines.length; idx++) {
  const cur = rawLines[idx];
  const curTrim = cur.trim();
  if (isPipeRow(curTrim) || isSepRow(curTrim)) {
    lines.push(cur);
    inTableContext = true;
    continue;
  }
  if (!curTrim) {
    const nextNonEmpty = rawLines.slice(idx + 1).find((x) => x.trim().length > 0) || '';
    if (inTableContext && (isPipeRow(nextNonEmpty) || isSepRow(nextNonEmpty))) {
      continue;
    }
    inTableContext = false;
    lines.push(cur);
    continue;
  }
  if (inTableContext && !isNonTableStart(curTrim) && lines.length > 0 && isPipeRow(lines[lines.length - 1])) {
    lines[lines.length - 1] = lines[lines.length - 1].trim() + ' ' + curTrim;
    continue;
  }
  inTableContext = false;
  lines.push(cur);
}

const htmlParts = [];
const chaptersIndex = [];
let firstRecoSnippet = '';
let i = 0;
let currentOrderedStart = 1;
let lastHeadingLine = -10;
let seenFirstChapter = false;
let currentChapterNum = 0;

const actionToneClass = (txt) => {
  if (/^(?:\*\*)?(?:Action|Acci[\u00f3o]n|إجراء)\s+60[.-]/i.test(txt)) return ' gov-card-gold';
  if (/^(?:\*\*)?(?:Action|Acci[\u00f3o]n|إجراء)\s+(?:90|180)[.-]/i.test(txt)) return ' gov-card-emerald';
  if (/^(?:\*\*)?(?:R[e\u00e9]solution|Resolution|Resoluci[\u00f3o]n|قرار)/i.test(txt)) return ' gov-card-gold';
  return '';
};

const isGovCardLine = (txt) => /^(?:\*\*)?(?:Action|Acci[\u00f3o]n|إجراء)\s+\d+[.-]\d+|^(?:\*\*)?(?:R[e\u00e9]solution|Resolution|Resoluci[\u00f3o]n|قرار)\s+R-\d+/i.test(txt);

const isClosingDupLine = (txt) => /^(?:\*\*)?(?:Empreinte(?:\s+cryptographique)?\s+SHA-256|SHA-256\s*:|Traçabilit[e\u00e9]\s+d['’]ancrage|V[e\u00e9]rification\s+d['’]int[e\u00e9]grit[e\u00e9]|OpenTimestamps\s*:|بصمة\s+(?:السجل|الوثيقة)|التوثيق\s+الرقمي)|^[a-f0-9]{64}$|e-metalabs\.com\/tracker\.html/i.test(txt);

while (i < lines.length) {
  const trimmed = lines[i].trim();
  if (!trimmed) { i++; continue; }
  if (/^[-–—*•_|:]+$/.test(trimmed)) { i++; continue; }
  if (/^##\s+/.test(trimmed)) { seenFirstChapter = true; }

  if (/^(?:\*\*)?(?:Enregistrement syst\u00e8me|Nocodb Record ID|Statut contractuel|Statut_Mandat|Horodatage T0|Horodatage initial\s*\(T[0O]\))\b|Attente_Paiement|Nocodb Record ID/i.test(trimmed)) {
    i++; continue;
  }
  if (!seenFirstChapter) {
    if (/^(?:#\s*)?(?:Rapport d'audit|Strategic Audit Report|Informe de auditor[\u00ed]a|تقرير التدقيق)/i.test(trimmed)) { i++; continue; }
    if (/^(?:\*\*)?(?:R[e\u00e9]f[e\u00e9]rence|Reference|Referencia|Entit[e\u00e9]|Entity|Secteur|Sector|Zone|Date|Empreinte|SHA-256)\b[^:\n]{0,35}(?:\*\*)?\s*:/i.test(trimmed)) {
      i++; continue;
    }
  }
  if (!isP1 && currentChapterNum >= (isP3 ? 12 : 20) && isClosingDupLine(trimmed)) {
    i++; continue;
  }

  if (trimmed.startsWith('```')) {
    const codeLines = [];
    i++;
    while (i < lines.length && !lines[i].trim().startsWith('```')) {
      codeLines.push(esc(lines[i]));
      i++;
    }
    i++;
    htmlParts.push('<pre class="code-box">' + codeLines.join('\n') + '</pre>');
    continue;
  }

  const nextTableLineIdx = (startIdx) => {
    for (let k = startIdx; k < lines.length; k++) {
      const tk = lines[k].trim();
      if (!tk) continue;
      if (isPipeRow(tk) || isSepRow(tk)) return k;
      return -1;
    }
    return -1;
  };

  const nxtIdx = nextTableLineIdx(i + 1);
  if (isPipeRow(trimmed) && nxtIdx > i) {
    const parseRow = (r) => String(r || '').trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    const headers = parseRow(trimmed);
    let aligns = headers.map(() => isRtl ? 'right' : 'left');
    if (isSepRow(lines[nxtIdx])) {
      aligns = parseRow(lines[nxtIdx]).map((sep) => (sep.startsWith(':') && sep.endsWith(':')) ? 'center' : (sep.endsWith(':') ? 'right' : (isRtl ? 'right' : 'left')));
      i = nxtIdx + 1;
    } else {
      i = nxtIdx;
    }
    const bodyRows = [];
    while (i < lines.length) {
      const cur = lines[i].trim();
      if (!cur) {
        const afterBlank = nextTableLineIdx(i + 1);
        if (afterBlank > i) { i = afterBlank; continue; }
        break;
      }
      if (isSepRow(cur)) { i++; continue; }
      if (!isPipeRow(cur)) break;
      bodyRows.push(parseRow(cur));
      i++;
    }

    const colIsNum = headers.map((_, colIdx) => {
      if (colIdx === 0 || bodyRows.length === 0) return false;
      return bodyRows.filter((r) => isNumericCell(r[colIdx] || '')).length >= Math.ceil(bodyRows.length * 0.6);
    });

    const thHtml = headers.map((h, idx) => {
      const al = colIsNum[idx] ? 'right' : (aligns[idx] || (isRtl ? 'right' : 'left'));
      return '<th style="text-align:' + al + '">' + inlineFmt(h, false) + '</th>';
    }).join('');

    const trHtml = bodyRows.map((cells) => {
      const c0 = String(cells[0] || '');
      const isHighlight = /\*\*|EBITDA|EBE cible|Exc[e\u00e9]dent Brut|R[e\u00e9]sultat Net|Net Income|Resultado Neto|Free Cash Flow|Solde net|Variation nette|TOTAL|Score|صافي/i.test(c0);
      const tds = headers.map((_, idx) => {
        const rawCell = cells[idx] || '';
        const plainCell = rawCell.replace(/\*\*/g, '').trim();
        const isNum = colIsNum[idx] || isNumericCell(rawCell);
        const isShortNum = isNum && plainCell.length <= 24;
        const al = isNum ? 'right' : (aligns[idx] || (isRtl ? 'right' : 'left'));
        const cls = isShortNum ? ' class="num num-nowrap"' : (isNum ? ' class="num"' : (idx === 0 ? ' class="col-key"' : ''));
        return '<td' + cls + ' style="text-align:' + al + '">' + inlineFmt(rawCell) + '</td>';
      }).join('');
      return '<tr class="' + (isHighlight ? 'row-highlight' : '') + '">' + tds + '</tr>';
    }).join('');

    const tableClasses = ['audit-table'];
    const isFinancialTable = [7, 15, 17].includes(currentChapterNum);
    if (isFinancialTable) tableClasses.push('financial-table');
    if (bodyRows.length <= 15) tableClasses.push('table-keep');
    if (Number.isInteger(tableWideMinimumColumns) && headers.length >= tableWideMinimumColumns) {
      tableClasses.push('table-wide');
    }
    const tableClass = tableClasses.join(' ');
    const financialColgroup = isFinancialTable
      ? '<colgroup>' + headers.map((_, index) =>
        `<col style="width:${index === 0 ? 32 : 68 / Math.max(1, headers.length - 1)}%">`
      ).join('') + '</colgroup>'
      : '';
    htmlParts.push('<table class="' + tableClass + '">' + financialColgroup + '<thead><tr>' + thHtml + '</tr></thead><tbody>' + trHtml + '</tbody></table>');

    const bridgeSvg = buildBridgeSvg(headers, bodyRows);
    if (bridgeSvg) htmlParts.push(bridgeSvg);
    const scenSvg = buildScenarioSvg(headers, bodyRows);
    if (scenSvg) htmlParts.push(scenSvg);
    const riskSvg = buildRiskMatrixSvg(headers, bodyRows);
    if (riskSvg) htmlParts.push(riskSvg);
    const matSvg = buildMaturityScorecardSvg(headers, bodyRows);
    if (matSvg) htmlParts.push(matSvg);
    continue;
  }

  if (/^#\s+/.test(trimmed)) {
    htmlParts.push('<div class="exec-banner">' + inlineFmt(trimmed.replace(/^#\s+/, ''), false) + '</div>');
    lastHeadingLine = i; currentOrderedStart = 1; i++; continue;
  }

  if (/^##\s+/.test(trimmed)) {
    const rawH2 = trimmed.replace(/^##\s+/, '');
    const m = rawH2.match(/^(\d+)\.\s*(.+)$/);
    const chapNumInt = m ? parseInt(m[1], 10) : (chaptersIndex.length + 1);
    currentChapterNum = chapNumInt;
    const num = String(chapNumInt).padStart(2, '0');
    const titleClean = m ? m[2].trim() : rawH2.trim();
    const anchorId = 'chap-' + num;

    const act = activeActs[chapNumInt];
    if (act) {
      htmlParts.push(
        '<div class="act-divider' + (act.breakBefore ? ' act-page-break' : '') + '">' +
          '<div class="act-top"><span class="act-code">' + esc(act.code) + '</span><span class="act-span">' + esc(act.span) + '</span></div>' +
          '<div class="act-title">' + esc(act.title) + '</div>' +
        '</div>'
      );
    }

    chaptersIndex.push({ num, id: anchorId, title: titleClean, actCode: act ? act.code : '' });
    htmlParts.push(`<div class="chapter-head" id="${anchorId}"><div class="chapter-meta"><span class="chapter-num">${esc(L.chapWord)} ${num}</span><span class="chapter-line"></span></div><h2>${inlineFmt(titleClean, false)}</h2></div>`);
    lastHeadingLine = i; currentOrderedStart = 1; i++; continue;
  }

  if (/^###\s+/.test(trimmed)) {
    htmlParts.push('<h3>' + inlineFmt(trimmed.replace(/^###\s+/, ''), false) + '</h3>');
    lastHeadingLine = i; currentOrderedStart = 1; i++; continue;
  }

  if (/^####\s+/.test(trimmed)) {
    htmlParts.push('<h4>' + inlineFmt(trimmed.replace(/^####\s+/, ''), false) + '</h4>');
    lastHeadingLine = i; currentOrderedStart = 1; i++; continue;
  }

  if (/^(?:\*\*)?(?:Phase|Fase|المرحلة)\s+[1-4]\s*:/i.test(trimmed)) {
    htmlParts.push('<h3>' + inlineFmt(trimmed.replace(/^\*\*|\*\*$/g, '').trim(), false) + '</h3>');
    lastHeadingLine = i; currentOrderedStart = 1; i++; continue;
  }

  const takeawayMatch = trimmed.match(/^(?:\*\*)?(?:ENSEIGNEMENT\s+CL[E\u00c9]|ESSENTIEL\s+DU\s+CHAPITRE|KEY\s+TAKEAWAY|CONCLUSI[\u00d3O]N\s+CLAVE|الخلاصة\s+التنفيذية)\s*(?:\*\*)?\s*:\s*([\s\S]+)$/i);
  if (takeawayMatch) {
    htmlParts.push(`<div class="chapter-takeaway"><span class="takeaway-kicker">${esc(L.takeawayLbl)}</span><p>${inlineFmt(takeawayMatch[1].trim())}</p></div>`);
    i++; continue;
  }

  if (/^[-*]\s+/.test(trimmed)) {
    const items = [];
    while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
      const rawLi = lines[i].trim().replace(/^[-*]\s+/, '');
      const isCard = isGovCardLine(rawLi);
      items.push('<li class="' + (isCard ? 'gov-card-item' + actionToneClass(rawLi) : '') + '">' + inlineFmt(rawLi) + '</li>');
      i++;
    }
    const isGovList = items.length > 0 && items.every((x) => x.includes('gov-card-item'));
    htmlParts.push('<ul class="' + (isGovList ? 'gov-card-list' : 'audit-list') + '">' + items.join('') + '</ul>');
    continue;
  }

  if (/^\d+\.\s+/.test(trimmed)) {
    const firstNumMatch = trimmed.match(/^(\d+)\.\s+/);
    const explicitNum = firstNumMatch ? parseInt(firstNumMatch[1], 10) : 1;
    const startAttr = (explicitNum === 1 && i - lastHeadingLine > 3) ? currentOrderedStart : explicitNum;
    const items = [];
    while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
      const rawLi = lines[i].trim().replace(/^\d+\.\s+/, '');
      const isCard = isGovCardLine(rawLi);
      items.push('<li class="' + (isCard ? 'gov-card-item' + actionToneClass(rawLi) : '') + '">' + inlineFmt(rawLi) + '</li>');
      i++;
    }
    currentOrderedStart = startAttr + items.length;
    const isGovOlist = items.length > 0 && items.every((x) => x.includes('gov-card-item'));
    htmlParts.push('<ol class="' + (isGovOlist ? 'gov-card-olist' : 'audit-olist') + '" start="' + startAttr + '">' + items.join('') + '</ol>');
    continue;
  }

  if (isGovCardLine(trimmed)) {
    htmlParts.push('<div class="gov-card-item' + actionToneClass(trimmed) + '">' + inlineFmt(trimmed) + '</div>');
    i++; continue;
  }

  const recoMatch = trimmed.match(/^(?:\*\*)?\[?(?:RECOMMANDATION|RECOMMENDATION|RECOMENDACI[\u00d3O]N|توصية)\]?\s*(?:\*\*)?\s*:\s*([\s\S]+)$/i);
  if (recoMatch) {
    if (!firstRecoSnippet) firstRecoSnippet = recoMatch[1].trim();
    htmlParts.push(`<div class="callout exec-callout callout-reco"><div class="callout-label">${esc(L.calloutReco)}</div><p>${inlineFmt(recoMatch[1].trim())}</p></div>`);
    i++; continue;
  }

  const missMatch = trimmed.match(/^(?:\*\*)?\[?(?:INFO\s+MANQUANTE|MISSING\s+INFO|INFO\s+FALTANTE|معلومة\s+ناقصة)\]?\s*(?:\*\*)?\s*:\s*([\s\S]+)$/i);
  if (missMatch) {
    htmlParts.push(`<div class="callout exec-callout callout-missing"><div class="callout-label">${esc(L.calloutMiss)}</div><p>${inlineFmt(missMatch[1].trim())}</p></div>`);
    i++; continue;
  }

  const hypoMatch = trimmed.match(/^(?:\*\*)?\[?(?:HYPOTH[\u00c8E]SE|ASSUMPTION|HIP[\u00d3O]TESIS|فرضية)\]?\s*(?:\*\*)?\s*:\s*([\s\S]+)$/i);
  if (hypoMatch) {
    htmlParts.push(`<div class="callout exec-callout callout-hypo"><div class="callout-label">${esc(L.calloutHypo)}</div><p>${inlineFmt(hypoMatch[1].trim())}</p></div>`);
    i++; continue;
  }

  const hasUnbreakableToken = /\b[a-f0-9]{64}\b|https?:\/\/|e-metalabs\.com\/\S+/i.test(trimmed);
  htmlParts.push('<p' + (hasUnbreakableToken ? ' class="p-unjustified"' : '') + '>' + inlineFmt(trimmed) + '</p>');
  i++;
}

// -------------------------------------------------------------------------
// COUVERTURE, PAGE 2 EXECUTIVE BRIEF & CLÔTURE PROBATOIRE
// -------------------------------------------------------------------------

const coverTitleSize = entity.length > 85 ? '17.5pt' : (entity.length > 48 ? '20.5pt' : '24pt');
const logoSvg = '<svg width="34" height="34" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><polygon points="50,5 95,25 95,75 50,95 5,75 5,25" stroke="#d4af37" stroke-width="5" fill="#0a192f"/><circle cx="50" cy="50" r="13" fill="#d4af37"/></svg>';
const watermarkSvg = '<svg class="cover-watermark" viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg"><polygon points="200,15 370,105 370,295 200,385 30,295 30,105" stroke="#d4af37" stroke-width="1.2" fill="none" opacity="0.14"/><polygon points="200,55 335,127 335,273 200,345 65,273 65,127" stroke="#d4af37" stroke-width="0.8" fill="none" opacity="0.10"/><circle cx="200" cy="200" r="36" stroke="#d4af37" stroke-width="1" fill="none" opacity="0.12"/></svg>';

const sealBlockHtml = isP1
  ? [
      '<div class="cover-seal">',
      `  <div class="seal-head">${esc(L.sealHeadP1)}</div>`,
      `  <div class="seal-row">${esc(L.sealQualP1)}</div>`,
      `  <div class="seal-row">${esc(L.sealOtsP1)}</div>`,
      '</div>'
    ].join('\n')
  : [
      '<div class="cover-seal">',
      `  <div class="seal-head">${esc(L.sealHead)}</div>`,
      `  <div class="seal-row"><span class="seal-k">${esc(L.sealHashLbl)}</span></div>`,
      `  <div class="seal-hash">${esc(sha || L.sealFallback)}</div>`,
      `  <div class="seal-row"><span class="seal-k">${esc(L.sealOtsLbl)}</span> ${esc(L.sealOtsVal)}</div>`,
      '</div>'
    ].join('\n');

const coverHtml = [
  '<section class="cover-page">',
  watermarkSvg,
  '  <table class="cover-header-table"><tr>',
  '    <td class="cover-brand-cell">',
  '      <div class="brand-lockup">' + logoSvg + '<div>',
  '        <div class="brand-name" dir="ltr">e-META <span class="gold">LABS</span> <span class="sasu-pill">SASU</span></div>',
  `        <div class="brand-sub">${esc(L.brandSub)}</div>`,
  '      </div></div>',
  '    </td>',
  `    <td class="cover-tier-cell"><span class="tier-pill">${esc(tierLabel)}</span></td>`,
  '  </tr></table>',
  '  <div class="cover-center">',
  `    <div class="cover-kicker">${esc(coverKicker)}</div>`,
  `    <div class="cover-title" style="font-size:${coverTitleSize};">${esc(entity)}</div>`,
  '    <table class="cover-meta-table">',
  '      <tr>',
  `        <td><span class="meta-lbl">${esc(L.metaRef)}</span><strong class="meta-val gold" dir="ltr">${esc(ref)}</strong></td>`,
  `        <td><span class="meta-lbl">${esc(L.metaDate)}</span><strong class="meta-val">${esc(dateStr)}</strong></td>`,
  '      </tr>',
  '      <tr>',
  `        <td><span class="meta-lbl">${esc(L.metaScope)}</span><strong class="meta-val meta-val-sm">${esc(dossierScopeDisplay)}</strong></td>`,
  `        <td><span class="meta-lbl">${esc(L.metaJuris)}</span><strong class="meta-val meta-val-sm">${esc(dossierJurisDisplay)}</strong></td>`,
  '      </tr>',
  '    </table>',
  '  </div>',
  sealBlockHtml,
  '</section>'
].join('\n');

const heroKpis = extractHeroKpis(rawMd);
const kpiBentoHtml = [
  '<div class="kpi-bento">',
  heroKpis.map((k) => [
    `<div class="kpi-card kpi-${k.tone}">`,
    `  <span class="kpi-kicker">${esc(k.kicker)}</span>`,
    `  <strong class="kpi-value">${esc(k.value)}</strong>`,
    `  <span class="kpi-sub">${esc(k.sub)}</span>`,
    '</div>'
  ].join('')).join(''),
  '</div>'
].join('\n');

let executivePageHtml = '';
if (isP1) {
  const gaugeHtml = buildMaturityGaugeSvg(rawMd);
  executivePageHtml = [
    '<div class="p1-dashboard-strip">',
    `  <div class="brief-kicker">${esc(L.p1DashKicker)}</div>`,
    kpiBentoHtml,
    gaugeHtml,
    '</div>'
  ].join('\n');
} else {
  const half = Math.ceil(chaptersIndex.length / 2);
  const leftCols = chaptersIndex.slice(0, half);
  const rightCols = chaptersIndex.slice(half);
  const renderTocCol = (arr) => arr.map((c) => {
    const actBadge = c.actCode ? `<span class="toc-act-pill">${esc(c.actCode)}</span>` : '';
    return `<a class="toc-item" href="#${esc(c.id)}"><span class="toc-num">${esc(c.num)}</span><span class="toc-title">${esc(c.title)}</span>${actBadge}</a>`;
  }).join('');

  const verdictPreview = firstRecoSnippet
    ? `<div class="brief-verdict"><span class="brief-verdict-lbl">${esc(L.verdictLbl)}</span><p>${inlineFmt(cleanSentenceTruncate(firstRecoSnippet, 560))}</p></div>`
    : '';

  executivePageHtml = [
    '<section class="exec-brief-page">',
    '  <div class="brief-header">',
    `    <span class="brief-kicker">${esc(L.briefKicker)}</span>`,
    `    <h2 class="brief-title">${esc(L.briefTitle)}</h2>`,
    '  </div>',
    kpiBentoHtml,
    verdictPreview,
    '  <div class="toc-box">',
    `    <div class="toc-head"><span>${esc(L.tocHead.replace('{n}', String(chaptersIndex.length)))}</span><span class="toc-hint">${esc(L.tocHint)}</span></div>`,
    '    <div class="toc-grid">',
    '      <div class="toc-col">' + renderTocCol(leftCols) + '</div>',
    '      <div class="toc-col">' + renderTocCol(rightCols) + '</div>',
    '    </div>',
    '  </div>',
    '  <div class="brief-legend">',
    `    <span class="legend-ttl">${esc(L.legTitle)}</span>`,
    `    <span><span class="badge badge-fait">${esc(L.bFait)}</span> ${esc(L.bFaitD)}</span>`,
    `    <span><span class="badge badge-hypothese">${esc(L.bHypo)}</span> ${esc(L.bHypoD)}</span>`,
    `    <span><span class="badge badge-reco">${esc(L.bReco)}</span> ${esc(L.bRecoD)}</span>`,
    `    <span><span class="badge badge-manquant">${esc(L.bMiss)}</span> ${esc(L.bMissD)}</span>`,
    '  </div>',
    '</section>'
  ].join('\n');
}

const closingBlockHtml = isP1
  ? [
      '<div class="crypto-seal closing-seal">',
      `  <div class="closing-seal-head">${esc(L.closingHeadP1)}</div>`,
      `  <p class="closing-seal-text">${L.closingTxtP1}</p>`,
      `  <div class="closing-seal-foot" dir="ltr">${esc(legalName)} &bull; RCCM ${esc(legalRccm)} &bull; NINEA ${esc(legalNinea)} &bull; ${esc(ref)}</div>`,
      '</div>'
    ].join('\n')
  : [
      '<div class="crypto-seal closing-seal">',
      `  <div class="closing-seal-head">${esc(L.closingHead + tierLabel)}</div>`,
      `  <div class="closing-seal-row"><strong>${esc(L.closingRef)}</strong> <span dir="ltr">${esc(ref)}</span> &nbsp;|&nbsp; <strong>${esc(L.closingDate)}</strong> ${esc(dateStr)} &nbsp;|&nbsp; <strong dir="ltr">${esc(closingCurrency)}</strong></div>`,
      `  <div class="closing-seal-row"><strong>${esc(L.sealHashLbl)}</strong></div>`,
      `  <div class="seal-hash seal-hash-close">${esc(sha || L.sealFallback)}</div>`,
      `  <div class="closing-seal-row"><strong>${esc(L.closingOts)}</strong> ${esc(L.sealOtsVal)}</div>`,
      `  <p class="closing-seal-text">${esc(L.closingDisc)}</p>`,
      `  <div class="closing-seal-foot" dir="ltr">${esc(legalName)} &bull; RCCM ${esc(legalRccm)} &bull; NINEA ${esc(legalNinea)} &bull; Rosso / Dakar / Paris / Dubai</div>`,
      '</div>'
    ].join('\n');

const footerPrefix = esc(isP1 ? L.footerPrefixP1 : L.footerPrefixP23);
const fontImport = isRtl
  ? 'https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&family=JetBrains+Mono:wght@400;500;700&family=Playfair+Display:wght@600;700&display=swap'
  : 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;700&family=Playfair+Display:wght@600;700&family=Plus+Jakarta+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap';
const bodyFontCss = isRtl
  ? '"Cairo", "Noto Sans Arabic", Arial, sans-serif'
  : '"Plus Jakarta Sans", "Inter", "Liberation Sans", Arial, sans-serif';
const displayFontCss = isRtl
  ? '"Cairo", "Noto Sans Arabic", Arial, sans-serif'
  : '"Playfair Display", Georgia, serif';

const fullHtml = applyConfiguredTextNormalizations([
  `<!DOCTYPE html><html lang="${lang}" dir="${isRtl ? 'rtl' : 'ltr'}"><head>`,
  '<meta charset="UTF-8"><meta http-equiv="Content-Type" content="text/html; charset=UTF-8">',
  '<link rel="preconnect" href="https://fonts.googleapis.com">',
  '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>',
  `<link href="${fontImport}" rel="stylesheet">`,
  '<style>',
  ':root { --navy: #0a192f; --navy-deep: #050c18; --navy-mid: #13294b; --gold: #d4af37; --gold-dark: #8a6d16; --gold-soft: #fdfbf4; --ink: #1e293b; --muted: #64748b; --line: #e2e8f0; --bg-soft: #f8fafc; --emerald: #0f766e; --crimson: #be123c; }',
  '@page { size: A4 portrait; margin: 20mm 16mm 20mm 16mm; }',
  '@page :first { margin: 0; }',
  '* { box-sizing: border-box; }',
  `body { font-family: ${bodyFontCss}; color: var(--ink); font-size: 9.3pt; line-height: 1.58; margin: 0; padding: 0; background: #ffffff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }`,
  'h1, h2, h3, h4, .chapter-head, .act-divider, .viz-head, .toc-head { break-after: avoid; page-break-after: avoid; break-inside: avoid; page-break-inside: avoid; }',
  'tr, .callout, .kpi-card, .crypto-seal, .viz-card, .gov-card-item, .chapter-takeaway { break-inside: avoid; page-break-inside: avoid; }',

  '.cover-page { position: relative; width: 210mm; height: 297mm; background: linear-gradient(155deg, #050c18 0%, #0a192f 52%, #13294b 100%); color: #f8fafc; padding: 22mm 18mm; display: flex; flex-direction: column; justify-content: space-between; page-break-after: always; break-after: page; border-inline-start: 7px solid var(--gold); overflow: hidden; }',
  '.cover-watermark { position: absolute; inset-inline-end: -55mm; top: 55mm; width: 145mm; height: 145mm; pointer-events: none; z-index: 0; }',
  '.cover-header-table, .cover-center, .cover-seal { position: relative; z-index: 1; }',
  '.cover-header-table { width: 100%; border-collapse: collapse; border-bottom: 1px solid rgba(212,175,55,0.32); }',
  '.cover-header-table td { border: none; padding: 0 0 14px 0; vertical-align: middle; }',
  '.brand-lockup { display: flex; align-items: center; gap: 11px; }',
  '.cover-tier-cell { text-align: end; white-space: nowrap; }',
  `.brand-name { font-family: ${displayFontCss}; font-size: 20px; font-weight: 700; letter-spacing: 0.5px; color: #ffffff; }`,
  '.gold { color: var(--gold); }',
  '.sasu-pill { font-family: "JetBrains Mono", monospace; font-size: 8.5px; padding: 2px 6px; border: 1px solid rgba(212,175,55,0.55); border-radius: 4px; color: var(--gold); vertical-align: middle; }',
  '.brand-sub { font-family: "JetBrains Mono", monospace; font-size: 7.6px; letter-spacing: 1.2px; color: #94a3b8; margin-top: 3px; }',
  '.tier-pill { display: inline-block; font-family: "JetBrains Mono", monospace; font-size: 8.4px; font-weight: 700; color: #050c18; background: linear-gradient(135deg, #f3e5ab 0%, #d4af37 100%); padding: 6px 13px; border-radius: 999px; letter-spacing: 0.6px; }',
  '.cover-kicker { font-family: "JetBrains Mono", monospace; font-size: 9px; letter-spacing: 1.8px; color: var(--gold); margin-bottom: 14px; }',
  `.cover-title { font-family: ${displayFontCss}; font-weight: 700; line-height: 1.26; color: #ffffff; border-inline-start: 4px solid var(--gold); padding-inline-start: 18px; margin: 0 0 30px 0; width: 100%; }`,
  '.cover-meta-table { width: 100%; border-collapse: separate; border-spacing: 10px; margin: 0 -10px; }',
  '.cover-meta-table td { width: 50%; background: rgba(255,255,255,0.045); border: 1px solid rgba(212,175,55,0.28); border-radius: 10px; padding: 11px 14px; vertical-align: top; }',
  '.meta-lbl { display: block; font-family: "JetBrains Mono", monospace; font-size: 7.8px; letter-spacing: 1.2px; color: #94a3b8; margin-bottom: 4px; }',
  '.meta-val { font-size: 12px; font-weight: 600; color: #ffffff; display: block; }',
  '.meta-val-sm { font-size: 10.5px; line-height: 1.38; }',
  '.cover-seal { width: 100%; background: rgba(5,12,24,0.88); border: 1px solid rgba(212,175,55,0.65); border-radius: 10px; padding: 14px 16px; font-size: 8.4pt; }',
  '.seal-head { font-family: "JetBrains Mono", monospace; font-size: 8.2pt; color: var(--gold); font-weight: 700; letter-spacing: 1px; margin-bottom: 7px; }',
  '.seal-row { color: #cbd5e1; margin-top: 4px; font-size: 8.2pt; }',
  '.seal-k { color: #94a3b8; font-weight: 600; }',
  '.seal-hash { direction: ltr; unicode-bidi: isolate; text-align: left; font-family: "JetBrains Mono", monospace; font-size: 7.4pt; color: #34d399; background: rgba(16,185,129,0.08); border: 1px solid rgba(52,211,153,0.25); border-radius: 5px; padding: 5px 8px; margin: 5px 0 6px 0; white-space: nowrap; letter-spacing: 0.25px; overflow: hidden; }',
  '.seal-hash-close { background: rgba(52,211,153,0.1); }',

  '.exec-brief-page { page-break-after: always; break-after: page; }',
  '.p1-dashboard-strip { margin-bottom: 16px; }',
  '.brief-header { margin-bottom: 13px; border-bottom: 1.5px solid var(--gold); padding-bottom: 7px; }',
  '.brief-kicker { display: block; font-family: "JetBrains Mono", monospace; font-size: 7.6pt; font-weight: 700; letter-spacing: 1.4px; color: var(--gold-dark); margin-bottom: 4px; }',
  `.brief-title { font-family: ${displayFontCss}; font-size: 16pt; color: var(--navy); margin: 0; }`,
  '.kpi-bento { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin: 11px 0 14px 0; }',
  '.kpi-card { background: var(--bg-soft); border: 1px solid var(--line); border-top: 3px solid var(--navy); border-radius: 8px; padding: 10px 13px; }',
  '.kpi-card.kpi-gold { border-top-color: var(--gold); background: var(--gold-soft); }',
  '.kpi-card.kpi-emerald { border-top-color: var(--emerald); }',
  '.kpi-card.kpi-crimson { border-top-color: var(--crimson); }',
  '.kpi-kicker { display: block; font-family: "JetBrains Mono", monospace; font-size: 6.9pt; font-weight: 700; letter-spacing: 1px; color: var(--muted); margin-bottom: 3px; }',
  '.kpi-value { display: block; font-family: "JetBrains Mono", monospace; font-size: 12.6pt; font-weight: 700; color: var(--navy); line-height: 1.2; margin-bottom: 3px; direction: ltr; unicode-bidi: isolate; text-align: start; }',
  '.kpi-card.kpi-gold .kpi-value { color: var(--gold-dark); }',
  '.kpi-card.kpi-emerald .kpi-value { color: var(--emerald); }',
  '.kpi-card.kpi-crimson .kpi-value { color: var(--crimson); }',
  '.kpi-sub { display: block; font-size: 7.5pt; color: var(--muted); line-height: 1.3; }',
  '.brief-verdict { background: #0a192f; color: #f1f5f9; border-inline-start: 4px solid var(--gold); border-radius: 8px; padding: 11px 14px; margin-bottom: 14px; }',
  '.brief-verdict-lbl { display: block; font-family: "JetBrains Mono", monospace; font-size: 7pt; font-weight: 700; letter-spacing: 1.2px; color: var(--gold); margin-bottom: 4px; }',
  '.brief-verdict p { margin: 0; font-size: 8.3pt; line-height: 1.46; color: #e2e8f0; text-align: start; }',
  '.toc-box { border: 1px solid var(--line); border-radius: 10px; padding: 12px 15px; background: #ffffff; }',
  '.toc-head { display: flex; justify-content: space-between; align-items: baseline; font-family: "JetBrains Mono", monospace; font-size: 7.6pt; font-weight: 700; letter-spacing: 1px; color: var(--navy); border-bottom: 1px solid var(--line); padding-bottom: 6px; margin-bottom: 8px; }',
  '.toc-hint { font-size: 6.8pt; font-weight: 500; color: var(--gold-dark); }',
  '.toc-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 4px 18px; }',
  '.toc-item { display: flex; align-items: baseline; gap: 7px; padding: 3.5px 0; border-bottom: 1px dotted #e2e8f0; font-size: 8pt; text-decoration: none; color: var(--ink); }',
  '.toc-num { font-family: "JetBrains Mono", monospace; font-size: 7.4pt; font-weight: 700; color: var(--gold-dark); min-width: 18px; }',
  '.toc-title { flex: 1; color: var(--ink); font-weight: 500; }',
  '.toc-act-pill { font-family: "JetBrains Mono", monospace; font-size: 6.2pt; font-weight: 700; color: var(--navy); background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 3px; padding: 0.5px 4px; white-space: nowrap; }',
  '.brief-legend { margin-top: 10px; display: flex; flex-wrap: nowrap; align-items: center; justify-content: space-between; gap: 6px; font-size: 7pt; color: var(--muted); padding-top: 7px; border-top: 1px solid var(--line); white-space: nowrap; }',
  '.legend-ttl { font-family: "JetBrains Mono", monospace; font-weight: 700; color: var(--navy); }',

  '.act-divider { background: linear-gradient(135deg, #050c18 0%, #0a192f 70%, #13294b 100%); color: #ffffff; border-inline-start: 5px solid var(--gold); border-radius: 8px; padding: 10px 15px; margin: 0 0 14px 0; }',
  '.act-divider.act-page-break { page-break-before: always; break-before: page; }',
  '.act-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 3px; }',
  '.act-code { font-family: "JetBrains Mono", monospace; font-size: 7.5pt; font-weight: 700; letter-spacing: 1.4px; color: var(--gold); }',
  '.act-span { font-family: "JetBrains Mono", monospace; font-size: 7pt; color: #94a3b8; }',
  `.act-title { font-family: ${displayFontCss}; font-size: 12.2pt; font-weight: 700; color: #ffffff; }`,

  `.exec-banner { background: var(--navy); color: var(--gold); font-family: ${displayFontCss}; font-size: 13pt; font-weight: 700; padding: 11px 15px; border-radius: 8px; border-inline-start: 4px solid var(--gold); margin-bottom: 16px; }`,
  '.chapter-head { margin-top: 18px; margin-bottom: 9px; }',
  '.act-divider + .chapter-head { margin-top: 8px; }',
  '.chapter-meta { display: flex; align-items: center; gap: 10px; margin-bottom: 4px; }',
  '.chapter-num { font-family: "JetBrains Mono", monospace; font-size: 7.4pt; font-weight: 700; letter-spacing: 1.2px; color: var(--gold-dark); background: var(--gold-soft); border: 1px solid rgba(212,175,55,0.55); padding: 2px 8px; border-radius: 4px; white-space: nowrap; }',
  '.chapter-line { flex: 1; height: 1px; background: linear-gradient(90deg, rgba(212,175,55,0.75) 0%, rgba(226,232,240,0.4) 100%); }',
  `.report-body h2 { font-family: ${displayFontCss}; font-size: 13.8pt; font-weight: 700; color: var(--navy); margin: 0; line-height: 1.24; overflow-wrap: anywhere; word-break: normal; }`,
  '.chapter-takeaway { background: linear-gradient(90deg, #fdfbf4 0%, #ffffff 100%); border: 1px solid rgba(212,175,55,0.38); border-inline-start: 3.5px solid var(--gold); border-radius: 6px; padding: 7px 12px; margin: 6px 0 11px 0; }',
  '.takeaway-kicker { display: block; font-family: "JetBrains Mono", monospace; font-size: 6.6pt; font-weight: 700; letter-spacing: 1.2px; color: var(--gold-dark); margin-bottom: 2px; }',
  '.chapter-takeaway p { margin: 0; font-size: 8.7pt; font-weight: 600; color: var(--navy); line-height: 1.45; text-align: start; }',
  '.report-body h3 { font-size: 10.2pt; font-weight: 700; color: var(--navy-mid); border-inline-start: 3px solid var(--gold); padding-inline-start: 10px; margin: 14px 0 6px 0; }',
  '.report-body h4 { font-size: 9.4pt; font-weight: 700; color: var(--ink); margin: 11px 0 5px 0; }',
  `p { margin: 0 0 8px 0; text-align: ${isRtl ? 'right' : 'justify'}; orphans: 3; widows: 3; }`,
  'p.p-unjustified { text-align: start; }',
  '.sha-inline { direction: ltr; unicode-bidi: isolate; text-align: left; display: block; font-family: "JetBrains Mono", monospace; font-size: 7.5pt; color: var(--navy); background: #f1f5f9; border: 1px solid #cbd5e1; border-left: 3px solid var(--gold); border-radius: 5px; padding: 4px 9px; margin: 4px 0 2px 0; white-space: nowrap; overflow: hidden; letter-spacing: 0.2px; }',
  '.audit-list, .audit-olist { margin: 5px 0 10px 0; padding-inline-start: 19px; }',
  '.audit-list li, .audit-olist li { margin-bottom: 4.5px; }',

  '.audit-table { width: 100%; border-collapse: collapse; table-layout: auto; margin: 10px 0 14px 0; font-size: 8.3pt; line-height: 1.4; page-break-inside: auto; }',
  '.audit-table.table-wide { table-layout: fixed; font-size: 7.5pt; }',
  '.audit-table.table-wide th, .audit-table.table-wide td { padding-inline: 5px; overflow-wrap: anywhere; }',
  '.audit-table.financial-table { table-layout: fixed; width: 100%; }',
  '.audit-table.financial-table th, .audit-table.financial-table td { min-width: 0; overflow-wrap: anywhere; word-break: normal; }',
  '.audit-table.financial-table td.num-nowrap { white-space: nowrap; }',
  '.audit-table.table-keep { page-break-inside: avoid; break-inside: avoid; }',
  '.audit-table thead { display: table-header-group; }',
  '.audit-table th { background: var(--navy); color: #f8fafc; font-family: "JetBrains Mono", monospace; font-weight: 700; text-transform: uppercase; font-size: 7.1pt; letter-spacing: 0.04em; padding: 7.5px 9px; border: none; border-bottom: 2.5px solid var(--gold); }',
  '.audit-table td { padding: 6.5px 9px; border: none; border-bottom: 1px solid var(--line); vertical-align: top; overflow-wrap: break-word; }',
  '.audit-table td.col-key { font-weight: 600; color: var(--navy); }',
  '.audit-table td.num { direction: ltr; unicode-bidi: isolate; font-family: "JetBrains Mono", monospace; font-size: 8pt; font-variant-numeric: tabular-nums; color: #0f172a; }',
  '.audit-table td.num-nowrap { white-space: nowrap; }',
  '.audit-table tbody tr:nth-child(even) { background: var(--bg-soft); }',
  '.audit-table tbody tr.row-highlight { background: var(--gold-soft); font-weight: 700; border-top: 1.2px solid rgba(212,175,55,0.55); border-bottom: 1.5px solid var(--gold); }',
  '.audit-table tbody tr.row-highlight td { color: var(--navy); font-weight: 700; }',

  '.viz-card { margin: 11px 0 15px 0; padding: 11px 14px 9px 14px; border: 1px solid var(--line); border-radius: 10px; background: #ffffff; }',
  '.viz-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; margin-bottom: 7px; padding: 1px 0 5px; border-bottom: 1px solid var(--line); }',
  '.viz-kicker { font-family: "JetBrains Mono", monospace; font-size: 6.9pt; font-weight: 700; letter-spacing: 1.2px; color: var(--gold-dark); }',
  '.viz-title { font-size: 8.6pt; font-weight: 700; line-height: 1.35; color: var(--navy); }',
  '.gauge-flex { display: flex; align-items: center; gap: 18px; }',
  '.gauge-meta { flex: 1; }',
  '.gauge-pill { display: inline-block; font-family: "JetBrains Mono", monospace; font-size: 7.2pt; font-weight: 700; letter-spacing: 0.7px; padding: 3px 9px; border-radius: 999px; margin-bottom: 6px; }',
  '.gauge-meta p { margin: 0; font-size: 8.3pt; color: var(--muted); text-align: start; line-height: 1.48; }',

  '.viz-card svg { direction: ltr !important; unicode-bidi: isolate; }',
  '.viz-card svg text, .viz-card svg tspan { direction: ltr !important; unicode-bidi: plaintext; }',

  '.exec-callout { margin: 9px 0 12px 0; padding: 9px 13px; border-radius: 8px; border: 1px solid var(--line); border-inline-start-width: 4px; }',
  '.exec-callout p { margin: 0; font-size: 8.8pt; line-height: 1.5; text-align: start; }',
  '.callout-label { font-family: "JetBrains Mono", monospace; font-size: 6.9pt; font-weight: 700; letter-spacing: 1.1px; margin-bottom: 3.5px; }',
  '.callout-reco { background: var(--gold-soft); border-color: rgba(212,175,55,0.4); border-inline-start-color: var(--gold); }',
  '.callout-reco .callout-label { color: var(--gold-dark); }',
  '.callout-missing { background: #fff5f7; border-color: rgba(190,18,60,0.25); border-inline-start-color: var(--crimson); }',
  '.callout-missing .callout-label { color: var(--crimson); }',
  '.callout-hypo { background: #f8fafc; border-color: #cbd5e1; border-inline-start-color: #475569; }',
  '.callout-hypo .callout-label { color: #475569; }',
  '.gov-card-list, .gov-card-olist { list-style: none; padding-inline-start: 0; margin: 7px 0 13px 0; }',
  '.gov-card-item { background: var(--bg-soft); border: 1px solid var(--line); border-inline-start: 3.5px solid var(--navy); border-radius: 7px; padding: 8px 12px; margin-bottom: 7px; font-size: 8.7pt; line-height: 1.48; text-align: start; }',
  '.gov-card-olist .gov-card-item, .gov-card-item.gov-card-gold { border-inline-start-color: var(--gold); background: #ffffff; }',
  '.gov-card-item.gov-card-emerald { border-inline-start-color: var(--emerald); background: #f8fafc; }',

  '.badge { display: inline-block; font-family: "JetBrains Mono", monospace; font-size: 6.5pt; font-weight: 700; letter-spacing: 0.4px; padding: 1px 5px; border-radius: 4px; vertical-align: 1px; margin-inline-end: 3px; white-space: nowrap; }',
  '.badge-fait { background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0; }',
  '.badge-hypothese { background: #fffbeb; color: #92400e; border: 1px solid #fde68a; }',
  '.badge-reco { background: var(--navy); color: var(--gold); border: 1px solid var(--gold); }',
  '.badge-manquant { background: #fff1f2; color: #9f1239; border: 1px solid #fecdd3; }',
  '.math-inline { direction: ltr; unicode-bidi: isolate; font-family: "JetBrains Mono", monospace; font-size: 8.5pt; font-weight: 600; color: var(--navy); }',
  '.code-box { direction: ltr; text-align: left; background: var(--bg-soft); border: 1px solid var(--line); border-radius: 6px; padding: 9px 11px; font-family: "JetBrains Mono", monospace; font-size: 8.1pt; white-space: pre-wrap; overflow-wrap: anywhere; page-break-inside: avoid; }',

  '.closing-seal { margin-top: 12px; background: linear-gradient(155deg, #050c18 0%, #0a192f 100%); color: #e2e8f0; border: 1px solid rgba(212,175,55,0.65); border-inline-start: 5px solid var(--gold); border-radius: 10px; padding: 10px 14px; font-size: 8.2pt; line-height: 1.46; }',
  '.closing-seal-head { font-family: "JetBrains Mono", monospace; font-size: 8.1pt; font-weight: 700; letter-spacing: 0.9px; color: var(--gold); margin-bottom: 7px; border-bottom: 1px solid rgba(212,175,55,0.3); padding-bottom: 5px; }',
  '.closing-seal-row { margin-bottom: 4px; }',
  '.closing-seal-text { margin: 7px 0 5px 0; color: #cbd5e1; font-size: 7.9pt; text-align: start; }',
  '.closing-seal-foot { margin-top: 7px; padding-top: 5px; border-top: 1px solid rgba(148,163,184,0.22); font-family: "JetBrains Mono", monospace; font-size: 7.3pt; color: #94a3b8; }',

  'html[dir="rtl"] .brand-sub, html[dir="rtl"] .tier-pill, html[dir="rtl"] .cover-kicker, html[dir="rtl"] .meta-lbl, html[dir="rtl"] .seal-head, html[dir="rtl"] .brief-kicker, html[dir="rtl"] .kpi-kicker, html[dir="rtl"] .brief-verdict-lbl, html[dir="rtl"] .toc-head, html[dir="rtl"] .toc-act-pill, html[dir="rtl"] .legend-ttl, html[dir="rtl"] .act-code, html[dir="rtl"] .act-span, html[dir="rtl"] .chapter-num, html[dir="rtl"] .takeaway-kicker, html[dir="rtl"] .viz-kicker, html[dir="rtl"] .gauge-pill, html[dir="rtl"] .callout-label, html[dir="rtl"] .badge, html[dir="rtl"] .closing-seal-head, html[dir="rtl"] .audit-table th { font-family: "Cairo", "Noto Sans Arabic", Arial, sans-serif; letter-spacing: 0 !important; }',
  '</style></head><body>',
  coverHtml,
  executivePageHtml,
  '<main class="report-body">',
  htmlParts.join('\n'),
  closingBlockHtml,
  '</main></body></html>'
].join('\n'));

const headerDir = isRtl ? 'dir="rtl"' : 'dir="ltr"';
const headerFont = isRtl ? 'Arial,Tahoma,sans-serif' : 'Arial,Helvetica,sans-serif';
const headerLetterSpacing = isRtl ? '0' : '0.5px';

const browserlessPayload = {
  html: fullHtml,
  options: {
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: `<div ${headerDir} style="box-sizing:border-box;width:100%;font-family:${headerFont};font-size:7.2px;letter-spacing:${headerLetterSpacing};color:#64748b;padding:0 16mm 4px 16mm;display:flex;justify-content:space-between;align-items:center;border-bottom:0.6px solid #d4af37;"><span style="font-weight:700;color:#0a192f;"><span dir="ltr">${esc(legalName)}</span> &bull; <span style="color:#8a6d16;">${esc(tierLabel)}</span></span><span style="font-family:monospace;" dir="ltr">${esc(L.refWord)} ${esc(ref)}</span></div>`,
    footerTemplate: applyConfiguredTextNormalizations(`<div ${headerDir} style="box-sizing:border-box;width:100%;font-family:${headerFont};font-size:7.2px;color:#64748b;padding:4px 16mm 0 16mm;display:flex;justify-content:space-between;align-items:center;border-top:0.5px solid #e2e8f0;"><span>${footerPrefix} &bull; <span dir="ltr">${esc(legalName)} (RCCM ${esc(legalRccm)}; NINEA ${esc(legalNinea)})</span></span><span style="font-family:monospace;color:#0a192f;font-weight:700;">${esc(L.pageWord)} <span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`),
    margin: { top: '20mm', right: '16mm', bottom: '20mm', left: '16mm' }
  }
};

return {
  json: {
    ...response,
    engine_version: 'V4.5.4-SOUVERAINE',
    reference_mission: ref,
    mission_nom: entity,
    palier_mandat: palierRaw,
    langue: lang,
    devise: declaredCurr,
    secteur_mandat: sectorLabel,
    zone_geographique: zoneLabel,
    pays_ville: paysVille,
    cadre_juridique_ref: frameworkRef,
    empreinte_sha256: sha,
    htmlContent: fullHtml,
    pdfOptions: browserlessPayload.options,
    render_diagnostics: renderDiagnostics,
    core_audit_config: meta.core_audit_config
  }
};