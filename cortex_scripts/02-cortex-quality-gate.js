const inputItem = $input.item || {};
const inputJson = inputItem.json && typeof inputItem.json === 'object' ? inputItem.json : {};
const reasons = [];
const checkDiagnostics = [];
const axes = {
  technical: { score: 100, passed: true, checks: [] },
  architecture: { score: 100, passed: true, checks: [] },
  sector: { score: 100, passed: true, checks: [] },
  analytical: { score: 100, passed: true, checks: [] },
  language: { score: 100, passed: true, checks: [] }
};
let merged = inputJson;

const addCheck = (axis, name, passed, detail, points, severity = 'WARN') => {
  const check = { name, passed: Boolean(passed), detail: String(detail || '') };
  axes[axis].checks.push(check);
  if (!check.passed) {
    axes[axis].passed = false;
    axes[axis].score = Math.max(0, axes[axis].score - points);
    reasons.push(`${name} : ${check.detail}`);
    const chapterMatch = check.detail.match(/(?:chapitre|chapter|ch\.?)\s*0?(\d{1,2})/i);
    checkDiagnostics.push({
      rule_id: String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').toUpperCase(),
      chapter: chapterMatch ? chapterMatch[1].padStart(2, '0') : null,
      severity,
      excerpt: check.detail.slice(0, 320)
    });
  }
};

const normalize = (value) => String(value == null ? '' : value)
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase();

const safeNodeJson = (name) => {
  try {
    const node = $(name).first();
    return node && node.json && typeof node.json === 'object' ? node.json : {};
  } catch (error) {
    return {};
  }
};

const textValue = (value) => value == null
  ? ''
  : (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '[object Object]');

try {
  const mission = safeNodeJson('Assembler contexte et audit 20 chapitres');
  merged = { ...mission, ...inputJson };
  const preGate = merged.pre_gate && typeof merged.pre_gate === 'object' ? merged.pre_gate : null;

  const reportValue = [
    merged.htmlContent,
    merged.html_final,
    merged.html,
    merged.report_text,
    merged.rapport
  ].find((value) => value !== undefined && value !== null && String(value).trim() !== '');

  const reportRaw = reportValue === undefined ? '' : String(reportValue);
  const visible = reportRaw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();

  const normalizedText = normalize(visible);

  const mojibakeRx = /(Ã[\u00a0-\u00bf]|Ã\s|Â[\u0080-\u00bf]|â€[\u0080-\u00bf]|ðŸ)/;
  const replacementChars = (reportRaw.match(/\uFFFD/g) || []).length;
  const invalidControls = (reportRaw.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g) || []).length;
  const mojibakeCount = (reportRaw.match(new RegExp(mojibakeRx.source, 'g')) || []).length;
  const unresolvedPatterns = [
    { label: 'undefined', rx: /\bundefined\b/i },
    { label: 'null', rx: /\bnull\b/i },
    { label: 'NaN', rx: /\bNaN\b/i },
    { label: '[object Object]', rx: /\[object Object\]/i },
    { label: 'TODO/TBD', rx: /\b(?:TODO|TBD)\b/i },
    { label: 'placeholder {{ / }}', rx: /\{\{|\}\}/ }
  ];
  const unresolved = unresolvedPatterns.filter((entry) => entry.rx.test(visible)).map((entry) => entry.label);

  addCheck('technical', 'Contenu exploitable', Boolean(reportRaw.trim()), reportRaw.trim() ? 'Rapport disponible.' : 'Contenu du rapport absent.', 25);
  addCheck('technical', 'Caractères de remplacement UTF-8', replacementChars === 0, replacementChars ? `${replacementChars} caractère(s) U+FFFD détecté(s).` : 'Aucun U+FFFD.', 20);
  addCheck('technical', 'Séquences mal encodées', !mojibakeRx.test(reportRaw), mojibakeCount ? `${mojibakeCount} séquence(s) de mojibake détectée(s).` : 'Aucune séquence de mojibake détectée.', 20);
  addCheck('technical', 'Caractères de contrôle', invalidControls === 0, invalidControls ? `${invalidControls} caractère(s) de contrôle interdit(s).` : 'Aucun caractère de contrôle invalide.', 15);
  addCheck('technical', 'Variables ou marqueurs non résolus', unresolved.length === 0, unresolved.length ? `Marqueur(s) détecté(s) : ${unresolved.join(', ')}.` : 'Aucun marqueur non résolu.', 20);

  const tierRaw = textValue(merged.palier_mandat || merged.palier || mission.palier_mandat || 'Palier_2_Certifie');
  const tierKey = normalize(tierRaw).replace(/[^a-z0-9]/g, '');
  const tierMatch = tierKey.match(/^(?:palier|tier|p|niveau)(10|0?[1-4])(?:$|[^0-9])/);
  const tierNumber = tierMatch ? Number(tierMatch[1]) :
    /decouverte|discovery|optiona/.test(tierKey) ? 1 :
    /executive|souverain|chambre|optionc/.test(tierKey) ? 3 :
    /certifie|certified|optionb/.test(tierKey) ? 2 : 2;
  const tier = tierNumber >= 10 ? 'p10' : tierNumber >= 4 ? 'p4' : tierNumber === 3 ? 'p3' : tierNumber === 1 ? 'p1' : 'p2';

  const tierPolicy = {
    p1:  { minChars: 5000,  minIndicators: 1,  minScenarioCases: 0, minSources: 0, minScore: 80 },
    p2:  { minChars: 10000, minIndicators: 3,  minScenarioCases: 1, minSources: 1, minScore: 85 },
    p3:  { minChars: 16000, minIndicators: 5,  minScenarioCases: 2, minSources: 2, minScore: 88 },
    p4:  { minChars: 22000, minIndicators: 7,  minScenarioCases: 3, minSources: 3, minScore: 92 },
    p10: { minChars: 30000, minIndicators: 10, minScenarioCases: 4, minSources: 5, minScore: 95 }
  };
  const policy = tierPolicy[tier];
  const minChars = policy.minChars;

  const structural = {
    executive: /synthese.{0,60}executive|these centrale|resume executif|executive summary|central thesis|resumen ejecutivo|tesis central|الخلاصة التنفيذية|الملخص التنفيذي|الأطروحة المركزية/i,
    diagnosis: /diagnostic|constat|etat des lieux|diagnosis|assessment|diagnostico|evaluacion|التشخيص|الوضع الراهن/i,
    riskMatrix: /matrice.{0,50}risques?|risk matrix|matriz de riesgos|مصفوفة المخاطر/i,
    financialImpact: /impact.{0,70}(?:financier|financ|economic|financial)|(?:financier|financ|economic|financial).{0,70}impact|marge|ebe|ebitda|cost of|couts?|revenues?|ingresos|الأثر المالي|التأثير المالي/i,
    operationalImpact: /impact.{0,70}(?:operationnel|operational)|(?:operationnel|operational).{0,70}impact|capacite|productivite|delai|service level|impacto operativo|الأثر التشغيلي|التأثير التشغيلي/i,
    actionPlan: /plan d.action|feuille de route|roadmap|action plan|plan de accion|خطة العمل|خارطة الطريق/i,
    priority: /priorit|prioriz|sequenc|quick wins|quick-win|tranche prioritaire|arbitrage/i,
    milestones: /jalon|milestone|horizon|90 jours|180 jours|30 jours|\bT[0-9]\b|\bQ[1-4]\b|\b20(?:2[6-9]|3[0-5])\b|meses?|months?|trimestres?|quarters?|معلم|أفق زمني/i
  };

  addCheck('architecture', 'Densité adaptée au palier', visible.length >= minChars, `${visible.length} caractères visibles ; minimum ${minChars} pour ${tierRaw}.`, 20);
  const isP1Scope = /palier\s*0?1|tier\s*0?1|d[eé]couverte|discovery|descubrimiento|الاستكشافي/i.test(tierRaw);
  addCheck('architecture', 'Synthèse exécutive et thèse centrale', structural.executive.test(normalizedText) || (isP1Scope && /executive overview|key takeaway|synthese de la situation|enseignement cle|resumen ejecutivo|ملخص تنفيذي|نظرة عامة/i.test(normalizedText)), 'Synthèse exécutive ou thèse centrale introuvable.', 12);
  addCheck('architecture', 'Diagnostic factuel', structural.diagnosis.test(normalizedText) && /\b(?:fait|fact|hecho)\b|\b(?:evidence|preuve|evidencia)\b|\b(?:donnee|data|dato)\b|حقيقة|بيانات/i.test(normalizedText), 'Diagnostic explicitement factuel/étayé introuvable.', 12);
  addCheck('architecture', 'Matrice des risques', structural.riskMatrix.test(normalizedText) || (isP1Scope && /vulnerabilit|watchpoint|faille|vigilance|risque|risk|riesgo|مخاطر|ثغرات/i.test(normalizedText)), 'Matrice des risques introuvable.', 12);
  addCheck('architecture', 'Impacts financiers', structural.financialImpact.test(normalizedText), 'Impacts financiers ou économiques non explicités.', 10);
  addCheck('architecture', 'Impacts opérationnels', structural.operationalImpact.test(normalizedText) || /operational|operationnel|operativo|execution|infrastructure|workflow|process|billing|delivery|capacity|scalability|uptime|sla|\u062a\u0634\u063a\u064a\u0644\u064a|\u062a\u0646\u0641\u064a\u0630|\u0628\u0646\u064a\u0629 \u062a\u062d\u062a\u064a\u0629/i.test(normalizedText) || /operational|operationnel|operativo|execution|infrastructure|workflow|process|billing|delivery|capacity|scalability|uptime|sla|تشغيلي|تنفيذ|بنية تحتية/i.test(normalizedText), 'Impacts opérationnels non explicités.', 10);
  addCheck('architecture', 'Plan d’action', structural.actionPlan.test(normalizedText) || /action\s*(?:plan|title|item|matrix)|roadmap|feuille de route|15-day|15\s*jours|prioritized recommendations|mobilization|deliverable|plan de accion|hoja de ruta|\u062e\u0637\u0629 \u0639\u0645\u0644|\u062e\u0627\u0631\u0637\u0629 \u0637\u0631\u064a\u0642|\u062a\u0648\u0635\u064a\u0627\u062a/i.test(normalizedText) || /action\s*(?:plan|title|item|matrix)|roadmap|feuille de route|15-day|15\s*jours|prioritized recommendations|mobilization|deliverable|plan de accion|hoja de ruta|خطة عمل|خارطة طريق|توصيات/i.test(normalizedText), 'Plan d’action / feuille de route introuvable.', 10);
  addCheck('architecture', 'Priorisation des actions', structural.priority.test(normalizedText), 'Priorités ou séquencement des actions introuvables.', 7);
  addCheck('architecture', 'Jalons et horizon temporel', structural.milestones.test(normalizedText), 'Jalons ou horizon temporel introuvables.', 7);

  const declaredDataEvidence = /declaratif|declaree par le client|donnee client|estime|estimation|hypothese|provisoire|non audite|self.reported|client.provided|estimated|assumption/i.test(normalizedText);
  const structuredDataEvidence = /\b(?:fait|fact|hecho|hypothese|assumption|source|evidence|donnee|data)\b|حقيقة|فرضية|مصدر/i.test(normalizedText);
  const p1QualificationPassed = tier !== 'p1' || !declaredDataEvidence || structuredDataEvidence;
  addCheck(
    'architecture',
    'Qualification des données déclaratives ou estimées',
    p1QualificationPassed,
    p1QualificationPassed
      ? 'Les données déclaratives/estimées sont qualifiées et structurées, ou ne sont pas déclarées comme telles.'
      : 'Qualifier explicitement les données déclaratives/estimées et les rattacher à un fait, une hypothèse ou une source.',
    7
  );

  const sectors = {
    tech: {
      metrics: ['arr', 'mrr', 'saas', 'ebitda', 'dso', 'roi', 'churn', 'ltv', 'cac', 'token', 'gpu', 'inference', 'compute', 'sla', 'uptime', 'marge', 'margin', 'ingresos', 'إيرادات'],
      value: ['cloud', 'infrastructure', 'architecture', 'ai', 'ia', 'llm', 'model', 'platform', 'plateforme', 'cluster', 'data', 'api', 'scalability', 'caching', 'منصة', 'سحابة'],
      regulation: ['gdpr', 'rgpd', 'ai act', 'compliance', 'conformite', 'governance', 'gouvernance', 'data protection', 'sovereign', 'high-risk', 'audit', 'حوكمة', 'امتثال'],
      trends: ['optimization', 'optimisation', 'hybrid', 'on-premise', 'capex', 'working capital', 'bfr', 'payback', 'scaling', 'transformation', 'تحول', 'أتمتة']
    },
    agro: {
      metrics: [
        'rendement', 'yield', 'tonnage', 'tonnes', 'tonne', 'hectare', 'hectares', 'irrigation',
        'production agricole', 'pertes post-recolte', 'taux de freinte', 'freinte', 'capacite',
        'rendimiento', 'produccion agricola', 'perdidas postcosecha', 'merma',
        'إنتاجية', 'محصول', 'طن', 'هكتار', 'الري', 'فاقد ما بعد الحصاد'
      ],
      value: [
        'chaine de valeur', 'transformation', 'stockage', 'chaine du froid', 'froid', 'intrants',
        'export agricole', 'value chain', 'cold chain', 'processing', 'agro-industrie',
        'cadena de valor', 'cadena de frio', 'procesamiento', 'insumos',
        'سلسلة القيمة', 'التحويل', 'التخزين', 'سلسلة التبريد', 'المدخلات', 'التصدير الزراعي'
      ],
      regulation: [
        'phytosanitaire', 'codex', 'haccp', 'sps', 'qualite alimentaire', 'food safety',
        'icpe', 'deec', 'ohada', 'syscohada', 'uemoa', 'normes sanitaires',
        'fitosanitario', 'inocuidad alimentaria', 'normativa sanitaria',
        'سلامة غذائية', 'صحة نباتية', 'الرقابة الصحية', 'الامتثال البيئي'
      ],
      trends: [
        'souverainete alimentaire', 'securite alimentaire', 'climat', 'traceabilite',
        'resilience climatique', 'resilience', 'food sovereignty', 'food security', 'climate resilience',
        'soberania alimentaria', 'seguridad alimentaria', 'trazabilidad', 'resiliencia climatica',
        'أمن غذائي', 'سيادة غذائية', 'مناخ', 'التتبع', 'المرونة المناخية'
      ]
    },
    energy: {
      metrics: [
        'mw', 'mwh', 'gwh', 'kwh', 'capacite installee', 'facteur de charge', 'disponibilite',
        'production energetique', 'reserves', 'delestage', 'installed capacity', 'capacity factor',
        'capacidad instalada', 'factor de carga', 'reservas energeticas',
        'ميغاواط', 'قدرة', 'إنتاج', 'عامل الحمل', 'الاحتياطي', 'الانقطاعات'
      ],
      value: [
        'transport energie', 'reseau electrique', 'distribution', 'stockage energetique', 'capex',
        'mines', 'minier', 'renewable generation', 'grid', 'utility',
        'red electrica', 'almacenamiento energetico', 'generacion renovable',
        'التوليد', 'الشبكة الكهربائية', 'التوزيع', 'تخزين الطاقة', 'التعدين'
      ],
      regulation: [
        'code minier', 'code de l energie', 'permis environnemental', 'commission de regulation',
        'electricity regulation', 'mining code', 'environmental permit', 'icpe', 'deec',
        'codigo minero', 'regulacion energetica', 'permiso ambiental',
        'قانون التعدين', 'تنظيم الطاقة', 'ترخيص بيئي', 'الامتثال التنظيمي'
      ],
      trends: [
        'transition energetique', 'decarbonation', 'renouvelable', 'stockage par batterie',
        'hybride', 'solaire', 'energy transition', 'energy security', 'battery storage',
        'transicion energetica', 'descarbonizacion', 'almacenamiento en baterias',
        'تحول طاقي', 'الطاقة المتجددة', 'إزالة الكربون', 'تخزين البطاريات', 'الأمن الطاقي'
      ]
    },
    banking: {
      metrics: [
        'npl', 'creances douteuses', 'ratio de solvabilite', 'car ratio', 'cost income',
        'marge nette d interet', 'taux de defaut', 'loan to deposit', 'roe', 'roa',
        'non performing loan', 'solvency ratio', 'net interest margin', 'default rate',
        'morosidad', 'ratio de solvencia', 'margen de interes',
        'الملاءة', 'القروض المتعثرة', 'هامش الفائدة', 'معدل التعثر', 'كفاية رأس المال'
      ],
      value: [
        'marge d interet', 'paiement', 'payment', 'acquisition client', 'cout du risque',
        'depots', 'credit', 'digital banking', 'financial inclusion', 'tresorerie',
        'inclusion financiera', 'banca digital', 'gestion de liquidez',
        'المدفوعات', 'الودائع', 'الائتمان', 'الشمول المالي', 'إدارة السيولة'
      ],
      regulation: [
        'bceao', 'basel', 'bale', 'aml', 'lcb-ft', 'kyc', 'blanchiment', 'prudentiel',
        'ohada', 'syscohada', 'banking regulation', 'prudential', 'anti-money laundering',
        'regulacion bancaria', 'prevencion de lavado', 'normativa prudencial',
        'مكافحة غسل الأموال', 'الرقابة الاحترازية', 'الامتثال المصرفي', 'اعرف عميلك'
      ],
      trends: [
        'fintech', 'mobile money', 'open banking', 'paiement instantane', 'finance digitale',
        'digital finance', 'inclusion financiere', 'instant payment',
        'banca abierta', 'pagos instantaneos', 'finanzas digitales',
        'التكنولوجيا المالية', 'الدفع الفوري', 'التمويل الرقمي', 'المصرفية المفتوحة'
      ]
    },
    logistics: {
      metrics: [
        'teu', 'tonnage', 'tonnes', 'throughput', 'otif', 'delai de transit', 'rotation des stocks',
        'taux de remplissage', 'demurrage', 'lead time', 'dso', 'transit time', 'load factor',
        'tiempo de transito', 'rotacion de inventario', 'ocupacion',
        'زمن العبور', 'دوران المخزون', 'معدل الإشغال', 'الوقت للتسليم', 'الإنتاجية'
      ],
      value: [
        'port', 'portuaire', 'entrepot', 'warehouse', 'supply chain', 'chaine logistique',
        'fret', 'freight', 'douane', 'multimodalite', 'corridor',
        'almacen', 'cadena de suministro', 'carga', 'aduanas',
        'الموانئ', 'المستودعات', 'سلسلة الإمداد', 'الشحن', 'الجمارك', 'النقل متعدد الوسائط'
      ],
      regulation: [
        'code des douanes', 'douanier', 'customs', 'surete portuaire', 'port security',
        'transport regulation', 'conformite documentaire', 'ohada',
        'normativa aduanera', 'seguridad portuaria', 'cumplimiento documental',
        'الجمارك', 'أمن الموانئ', 'تنظيم النقل', 'الامتثال الوثائقي'
      ],
      trends: [
        'multimodal', 'corridor logistique', 'digitalisation douaniere', 'visibilite de bout en bout',
        'resilience supply chain', 'decarbonation du transport', 'end-to-end visibility',
        'corredor logistico', 'digitalizacion aduanera', 'resiliencia logistica',
        'الممر اللوجستي', 'الرقمنة الجمركية', 'مرونة سلسلة الإمداد', 'النقل المستدام'
      ]
    },
    health: {
      metrics: [
        'occupation des lits', 'taux d occupation', 'duree moyenne de sejour', 'patient',
        'admission', 'rupture de stock medicament', 'cout par patient', 'bed occupancy',
        'length of stay', 'stockout rate',
        'ocupacion hospitalaria', 'estancia media', 'rotura de stock',
        'مريض', 'مخزون الأدوية', 'معدل الإشغال', 'متوسط مدة الإقامة', 'التكلفة لكل مريض'
      ],
      value: [
        'parcours patient', 'pharmaceutique', 'pharma', 'biotechnologie', 'chaine du froid',
        'approvisionnement medical', 'clinical pathway', 'health outcomes', 'cold chain',
        'cadena de frio sanitaria', 'suministro medico', 'salud publica',
        'مسار المريض', 'الأدوية', 'التكنولوجيا الحيوية', 'سلسلة التبريد الطبية', 'الإمداد الطبي'
      ],
      regulation: [
        'bonnes pratiques de fabrication', 'gmp', 'pharmacovigilance',
        'autorisation de mise sur le marche', 'clinical trial', 'reglementation pharmaceutique',
        'health regulation', 'buenas practicas de fabricacion', 'farmacovigilancia',
        'اليقظة الدوائية', 'ممارسات التصنيع الجيدة', 'التنظيم الصحي', 'الترخيص الدوائي'
      ],
      trends: [
        'telemedecine', 'medecine de precision', 'biotech', 'sante numerique', 'digital health',
        'resistance antimicrobienne', 'precision medicine', 'telemedicina', 'salud digital',
        'الصحة الرقمية', 'الطب الدقيق', 'التطبيب عن بعد', 'التقنية الحيوية'
      ]
    },
    telecom: {
      metrics: [
        'arpu', 'churn', 'abonne', 'couverture reseau', 'spectre', 'disponibilite du reseau',
        'capex par site', 'latence', 'average revenue per user', 'network uptime', 'latency',
        'cobertura de red', 'latencia', 'tasa de abandono',
        'تغطية الشبكة', 'طيف ترددي', 'الكمون', 'معدل الزبناء', 'جاهزية الشبكة'
      ],
      value: [
        'fibre', '5g', 'cloud', 'data center', 'centre de donnees', 'monetisation des donnees',
        'infrastructure', 'network rollout', 'fiber', 'edge',
        'fibra optica', 'centro de datos', 'despliegue de red',
        'الألياف البصرية', 'السحابة', 'مركز البيانات', 'البنية التحتية', 'نشر الشبكة'
      ],
      regulation: [
        'licence telecom', 'attribution du spectre', 'qualite de service', 'protection des donnees',
        'telecom regulator', 'regulation des telecommunications', 'data protection',
        'regulacion de telecomunicaciones', 'proteccion de datos', 'calidad de servicio',
        'ترخيص الاتصالات', 'حماية البيانات', 'جودة الخدمة', 'تخصيص الطيف'
      ],
      trends: [
        'edge computing', 'cloud souverain', 'cybersecurite', 'internet of things', 'fibre optique',
        'souverainete numerique', 'cybersecurity', 'sovereign cloud',
        'ciberseguridad', 'computacion en el borde', 'soberania digital',
        'الحوسبة الطرفية', 'السحابة السيادية', 'الأمن السيبراني', 'إنترنت الأشياء'
      ]
    },
    property: {
      metrics: [
        'taux d occupation', 'rendement locatif', 'vacance', 'cout au metre carre', 'm2',
        'precommercialisation', 'retard de chantier', 'occupancy rate', 'rental yield',
        'vacancy rate', 'cap rate',
        'tasa de ocupacion', 'rendimiento por alquiler', 'coste por metro cuadrado',
        'معدل الإشغال', 'العائد الإيجاري', 'الشواغر', 'تكلفة المتر المربع', 'تأخر الأشغال'
      ],
      value: [
        'foncier', 'titre foncier', 'permis de construire', 'construction', 'bim',
        'gestion d actifs', 'asset management', 'pipeline immobilier', 'real estate',
        'suelo', 'titulo de propiedad', 'gestion de activos inmobiliarios',
        'رخصة البناء', 'إدارة الأصول', 'العقار', 'التشييد', 'الوعاء العقاري'
      ],
      regulation: [
        'urbanisme', 'commande publique btp', 'securite incendie', 'norme de construction',
        'code de la construction', 'land title', 'building code', 'ohada',
        'urbanismo', 'codigo de construccion', 'seguridad contra incendios',
        'التخطيط العمراني', 'سلامة البناء', 'المعايير الإنشائية', 'الملكية العقارية'
      ],
      trends: [
        'logement abordable', 'renovation energetique', 'construction durable', 'smart building',
        'green building', 'infrastructure resilience', 'housing demand',
        'construccion sostenible', 'edificio inteligente', 'eficiencia energetica',
        'المباني الذكية', 'البناء المستدام', 'التجديد الطاقي', 'السكن الميسر'
      ]
    },
    manufacturing: {
      metrics: [
        'oee', 'taux de rendement synthetique', 'taux de rebut', 'throughput', 'downtime',
        'utilisation capacitaire', 'productivite industrielle', 'energy intensity',
        'overall equipment effectiveness', 'scrap rate', 'capacity utilization',
        'eficiencia global de equipos', 'tasa de rechazo', 'productividad industrial',
        'معدل الهدر', 'الإنتاجية الصناعية', 'استغلال الطاقة', 'كفاءة المعدات', 'زمن التوقف'
      ],
      value: [
        'lean manufacturing', 'maintenance predictive', 'automatisation', 'rendement matiere',
        'industrial productivity', 'transformation locale', 'predictive maintenance',
        'mantenimiento predictivo', 'automatizacion', 'transformacion local',
        'الصيانة التنبؤية', 'الأتمتة', 'التحول المحلي', 'الإنتاج الرشيق'
      ],
      regulation: [
        'iso 9001', 'iso 14001', 'iso 45001', 'conformite industrielle', 'norme industrielle',
        'hse', 'industrial safety', 'icpe', 'ohada',
        'norma industrial', 'seguridad industrial', 'cumplimiento normativo',
        'المعايير الصناعية', 'السلامة الصناعية', 'الجودة والبيئة', 'الامتثال الصناعي'
      ],
      trends: [
        'industrie 4.0', 'industrie 5.0', 'industrial iot', 'decarbonation industrielle',
        'relocalisation', 'smart factory', 'digital twin', 'reshoring',
        'fabrica inteligente', 'gemelo digital', 'descarbonizacion industrial',
        'الصناعة 4.0', 'التوأم الرقمي', 'المصنع الذكي', 'إزالة الكربون الصناعية'
      ]
    },
    public: {
      metrics: [
        'execution budgetaire', 'taux d execution', 'recette fiscale', 'delai de paiement',
        'masse salariale', 'service delivery', 'budget execution', 'tax collection',
        'ejecucion presupuestaria', 'recaudacion fiscal', 'entrega de servicios',
        'تحصيل الضرائب', 'تنفيذ الميزانية', 'كتلة الأجور', 'آجال السداد', 'تقديم الخدمات'
      ],
      value: [
        'service public', 'services aux citoyens', 'efficience publique', 'commande publique',
        'public procurement', 'digital government', 'simplification administrative',
        'servicio publico', 'contratacion publica', 'eficiencia administrativa',
        'الخدمات العامة', 'الحكومة الرقمية', 'المشتريات العامة', 'النجاعة العمومية'
      ],
      regulation: [
        'marches publics', 'loi de finances', 'gestion des finances publiques', 'audit public',
        'transparence budgetaire', 'public financial management', 'procurement law',
        'ley de presupuestos', 'gestion financiera publica', 'auditoria publica',
        'قانون المالية', 'المشتريات العامة', 'إدارة المالية العامة', 'الشفافية الميزانية'
      ],
      trends: [
        'transformation numerique de l etat', 'e-gouvernement', 'gouvernance', 'decentralisation',
        'open data', 'fiscalite numerique', 'digital public services',
        'gobierno digital', 'datos abiertos', 'gobernanza', 'descentralizacion',
        'الحكومة الإلكترونية', 'البيانات المفتوحة', 'الحوكمة', 'اللامركزية'
      ]
    },
    retail: {
      metrics: [
        'marge brute', 'same store sales', 'panier moyen', 'rotation des stocks',
        'taux de rupture', 'shrinkage', 'conversion rate', 'sell through', 'gross margin',
        'average basket', 'inventory turnover',
        'margen bruto', 'ticket medio', 'rotacion de stock', 'tasa de conversion',
        'الهامش الإجمالي', 'متوسط السلة', 'دوران المخزون', 'معدل التحويل', 'نسبة النفاد'
      ],
      value: [
        'merchandising', 'approvisionnement', 'sourcing', 'omnicanal', 'omnichannel',
        'category management', 'private label', 'distribution',
        'abastecimiento', 'omnicanalidad', 'gestion de categorias', 'marca propia',
        'البيع متعدد القنوات', 'إدارة الفئات', 'التوريد', 'العلامة الخاصة', 'التوزيع'
      ],
      regulation: [
        'protection du consommateur', 'etiquetage', 'normes alimentaires', 'competition law',
        'consumer protection', 'fiscalite indirecte', 'ohada',
        'proteccion al consumidor', 'etiquetado', 'derecho de la competencia',
        'حماية المستهلك', 'قانون المنافسة', 'الوسم والبيانات', 'الضرائب غير المباشرة'
      ],
      trends: [
        'e-commerce', 'commerce en ligne', 'marketplace', 'commerce unifie', 'unified commerce',
        'last mile', 'retail media', 'comercio electronico', 'ultima milla',
        'التجارة الإلكترونية', 'التجارة الموحدة', 'الميل الأخير', 'الأسواق الرقمية'
      ]
    },
    other: {
      metrics: [
        'kpi', 'indicateur de performance', 'marge', 'productivite', 'volume',
        'unit economics', 'ebitda', 'ebe', 'performance indicator',
        'indicador de rendimiento', 'economia unitaria', 'productividad',
        'مؤشر الأداء', 'الإنتاجية', 'اقتصاديات الوحدة', 'الهامش', 'الحجم'
      ],
      value: [
        'creation de valeur', 'cout-to-serve', 'cout de service', 'efficience',
        'business model', 'value creation', 'efficiency', 'unit economics', 'creacion de valor', 'eficiencia', 'خلق القيمة', 'كفاءة', 'chaine de valeur', 'value creation', 'operating model',
        'creacion de valor', 'modelo de negocio', 'eficiencia operativa',
        'خلق القيمة', 'سلسلة القيمة', 'نموذج العمل', 'الكفاءة التشغيلية'
      ],
      regulation: [
        'conformite', 'norme', 'reglementation', 'regulatory', 'compliance', 'gouvernance',
        'ohada', 'syscohada', 'cumplimiento', 'normativa', 'gobernanza',
        'الامتثال', 'التنظيم', 'الحوكمة', 'المعايير'
      ],
      trends: [
        'tendance', 'transformation digitale', 'resilience', 'transition', 'market trend', 'scaling', 'optimization', 'optimisation', 'growth', 'croissance', 'benchmark', 'roadmap', 'strategy', 'strategic', 'transformation', 'modernization', 'capex', 'crecimiento', 'estrategia', 'optimizacion', '\u0646\u0645\u0648', '\u062a\u062d\u0648\u0644', '\u0627\u0633\u062a\u0631\u0627\u062a\u064a\u062c\u064a',
        'megatrend', 'digital transformation', 'transformacion digital', 'resiliencia',
        'اتجاه', 'التحول الرقمي', 'المرونة', 'الانتقال'
      ]
    }
  };

  const rawSector = normalize(
    merged.secteur_code ||
    merged.sector_code ||
    merged.secteur ||
    merged.secteur_mandat ||
    merged.sector_label ||
    mission.secteur_code ||
    ''
  ).replace(/[^\p{L}\p{N}]/gu, '');

  const sectorAliases = {
    agro:          ['agro', 'agriculture', 'agribusiness', 'halieut', 'peche', 'elevage', 'foret', 'agricola', 'pesca', 'زراع', 'ثروة سمكية'],
    energy:        ['energy', 'energie', 'mine', 'minier', 'solaire', 'electri', 'petrol', 'gaz', 'energia', 'mineria', 'طاقة', 'تعدين', 'كهرباء'],
    banking:       ['banking', 'banque', 'fintech', 'assurance', 'finance', 'microfinance', 'banca', 'seguros', 'مصرف', 'بنك', 'تأمين', 'تمويل'],
    logistics:     ['logistics', 'logistique', 'port', 'supplychain', 'fret', 'transport', 'logistica', 'puerto', 'لوجست', 'ميناء', 'نقل'],
    health:        ['health', 'sante', 'pharma', 'biotech', 'hopital', 'medical', 'salud', 'farmacia', 'صحة', 'دواء', 'طبي'],
    tech:          ['tech', 'saas', 'ai', 'ia', 'data', 'digital', 'intelligenceartificielle', 'artificialintelligence', 'tecnologia', 'ذكاء اصطناعي', 'تقنية'],
    telecom:       ['telecom', 'cloud', 'infrastructure', 'fibre', '5g', 'reseau', 'telecomunicaciones', 'اتصالات', 'سحابة', 'شبكة'],
    property:      ['property', 'immobilier', 'btp', 'construction', 'foncier', 'inmobiliaria', 'construccion', 'عقار', 'بناء', 'تشييد'],
    manufacturing: ['manufacturing', 'industrie', 'transformation', 'usine', 'manufactura', 'industria', 'صناع', 'تصنيع', 'معمل'],
    public:        ['public', 'parapublic', 'institution', 'etat', 'collectivite', 'sector publico', 'institucion', 'عمومي', 'حكوم', 'مؤسس'],
    retail:        ['retail', 'distribution', 'negoce', 'commerce', 'comercio', 'distribucion', 'تجزئ', 'تجارة', 'توزيع'],
    other:         ['other', 'autressecteurs', 'multisecteur', 'multisector', 'otro', 'اخر', 'متعدد']
  };

  let sectorCode = Object.keys(sectorAliases).find((code) =>
    sectorAliases[code].some((alias) => { const a = normalize(alias).replace(/[^\p{L}\p{N}]/gu, ''); return a.length > 0 && rawSector.includes(a); })
  ) || '';
  if (!sectorCode) sectorCode = 'unknown';

  if (sectorCode === 'unknown') {
    addCheck(
      'sector',
      'Code sectoriel e-META LABS',
      false,
      `Secteur non reconnu dans les 10 référentiels + other (valeur reçue : ${textValue(merged.secteur_code || merged.secteur_mandat) || 'absente'}).`,
      100
    );
  } else {
    addCheck('sector', 'Code sectoriel e-META LABS', true, `Secteur reconnu : ${sectorCode}.`, 10);
    for (const [group, terms] of Object.entries(sectors[sectorCode])) {
      const found = terms.filter((term) => normalizedText.includes(normalize(term)));
      addCheck(
        'sector',
        `Adéquation ${sectorCode} — ${group}`,
        found.length > 0,
        found.length
          ? `Indicateur(s) sectoriel(s) repéré(s) : ${found.slice(0, 5).join(', ')}.`
          : `Aucun terme sectoriel attendu (${terms.slice(0, 5).join(', ')}).`,
        22.5
      );
    }
  }

  const zone = textValue(
    merged.zone_geographique ||
    mission.zone_geographique ||
    merged.zone_geographique_code ||
    mission.zone_geographique_code ||
    merged.pays_ville ||
    mission.pays_ville
  );
  const framework = textValue(
    merged.cadre_juridique_ref ||
    mission.cadre_juridique_ref ||
    (zone && /uemoa|senegal|ohada|cemac|afrique/i.test(normalize(zone)) ? 'OHADA SYSCOHADA UEMOA' : '')
  );
  const currency = textValue(merged.devise || merged.currency || mission.devise || mission.currency).toUpperCase();

  const stopGeo = new Set(['espace', 'zone', 'region', 'droit', 'pays', 'area', 'regionale', 'geographique', 'zona', 'pais', 'derecho']);
  const zoneTerms = normalize(zone)
    .split(/[^a-z0-9\u0600-\u06ff]+/)
    .filter((term) => term.length >= 3 && !stopGeo.has(term));

  const stopLaw = new Set(['droit', 'law', 'cadre', 'norme', 'normes', 'international', 'reference', 'ref', 'marco', 'normativa']);
  const frameworkTerms = normalize(framework)
    .split(/[^a-z0-9\u0600-\u06ff]+/)
    .filter((term) => term.length >= 3 && !stopLaw.has(term));

  addCheck(
    'analytical',
    'Ancrage géographique',
    Boolean(zone) && zoneTerms.length > 0 && zoneTerms.some((term) => normalizedText.includes(term)),
    !zone ? 'zone_geographique / pays_ville non renseigné.' : `Aucun ancrage du rapport ne correspond à « ${zone} ».`,
    20
  );

  addCheck(
    'analytical',
    'Cadre juridique et normatif',
    Boolean(framework) && frameworkTerms.length > 0 && frameworkTerms.some((term) => normalizedText.includes(term)),
    !framework ? 'cadre_juridique_ref non renseigné.' : `Aucune référence du rapport ne correspond à « ${framework} ».`,
    20
  );

  const currencyEvidence = {
    EUR: /\bEUR\b|€/i,
    USD: /\bUSD\b|\$/i,
    XOF: /\bXOF\b|FCFA/i,
    XAF: /\bXAF\b|FCFA/i,
    GBP: /\bGBP\b|£/i,
    AED: /\bAED\b|د\.إ/i,
    MAD: /\bMAD\b|د\.م/i
  };
  const currencyCode = currency.replace(/[^A-Z]/g, '');
  const currencyRx = currencyEvidence[currencyCode];
  addCheck(
    'analytical',
    'Cohérence de la devise',
    Boolean(currencyRx) && currencyRx.test(reportRaw),
    !currency ? 'Devise de mission non renseignée.' : !currencyRx ? `Devise non prise en charge : ${currency}.` : `Devise déclarée ${currency} absente du rapport.`,
    20
  );

  const quantitativeIndicators = (
    visible.match(/\d+(?:[.,]\d+)?\s*(?:%|€|\$|FCFA|XOF|XAF|EUR|USD|GBP|AED|MAD|MW|MWh|GWh|kWh|TEU|jours?|mois|months?|ans?|years?|points? de base|bps|hectares?|tonnes?|lits|sites?|clients?|د\.إ|د\.م)/gi) || []
  ).length;
  addCheck(
    'analytical',
    'Indicateurs quantifiés adaptés au palier',
    quantitativeIndicators >= policy.minIndicators,
    `${quantitativeIndicators} indicateur(s) quantifié(s) détecté(s) ; minimum ${policy.minIndicators} pour ${tierRaw}.`,
    20
  );

  const scenarioGroups = [
    /(?:scenario|sc[eé]nario).{0,40}(?:base|central)|base case|cas de base|cas central|escenario base|السيناريو الأساسي/i,
    /upside|optimist|scenario favorable|scenario haut|best case|cas favorable|escenario optimista|السيناريو المتفائل/i,
    /downside|pessimist|scenario adverse|scenario bas|stress case|cas defavorable|escenario adverso|السيناريو المتشائم/i,
    /sensibilit|stress.?test|threshold|seuil|shock|sensibilidad|حساسية|اختبار إجهاد|عتبة/i
  ];
  const scenarioCaseCount = scenarioGroups.filter((pattern) => pattern.test(normalizedText)).length;
  const scenarioEvidence = /scenario|sc[eé]nario|stress.?test|sensibilit|seuil|borne|downside|upside|escenario|sensibilidad|حساسية|سيناريو|عتبة/i.test(normalizedText);
  const scenarioPass = tier === 'p1'
    ? (scenarioEvidence || (declaredDataEvidence && structuredDataEvidence))
    : scenarioEvidence && scenarioCaseCount >= policy.minScenarioCases && quantitativeIndicators >= policy.minIndicators;

  addCheck(
    'analytical',
    'Scénarios et seuils de sensibilité adaptés au palier',
    scenarioPass,
    tier === 'p1'
      ? 'Palier 1 : hypothèses déclaratives structurées acceptées sans exiger des scénarios certifiés.'
      : `${scenarioCaseCount} famille(s) de scénarios détectée(s) ; minimum ${policy.minScenarioCases} pour ${tierRaw}.`,
    20
  );

  const sourceReferenceCount = (
    normalizedText.match(/\b(?:source|sources|annexe|annexes|document|documents|reference|references|citation|citations|piece|pieces|fuente|fuentes|anexo|anexos)\b|مصدر|ملحق|وثيقة|مرجع/g) || []
  ).length;
  const sourceTraceabilityPassed = tier === 'p1' || sourceReferenceCount >= policy.minSources;
  addCheck(
    'analytical',
    'Traçabilité documentaire progressive',
    sourceTraceabilityPassed,
    tier === 'p1'
      ? 'Palier 1 : absence de pièces d’audit certifiées non bloquante.'
      : `${sourceReferenceCount} référence(s) documentaire(s) détectée(s) ; minimum ${policy.minSources} pour ${tierRaw}.`,
    20
  );

  const langRaw = normalize(merged.langue_dossier || merged.langue || merged.language || mission.langue_dossier || mission.langue || 'fr');
  const language = /^(?:ar|arab|rtl)/.test(langRaw) ? 'ar' :
    /^(?:en|english)/.test(langRaw) ? 'en' :
    /^(?:es|spanish)/.test(langRaw) ? 'es' :
    /^(?:fr|french)/.test(langRaw) ? 'fr' : '';

  const tokens = normalizedText.match(/[a-z]+/g) || [];
  const stopWords = {
    fr: ['le','la','les','des','une','dans','pour','avec','sur','aux','est','sont','cette','ces','qui','que','et','du','au','par','mais','donc','ce','se','nous','leur','ainsi','toutefois','entre','comme','sans','plus','peut','doit'],
    en: ['the','and','of','to','in','for','with','on','is','are','this','that','which','from','as','by','can','should','will','must','while','their','these','those','but','not','have','has','into','than','through'],
    es: ['el','los','las','del','para','con','una','este','esta','que','como','por','pero','son','sus','entre','hacia','desde','puede','deben','tambien','asi','sobre','mas','sin','tiene','han']
  };
  const langCounts = {};
  for (const [code, words] of Object.entries(stopWords)) {
    langCounts[code] = tokens.filter((token) => words.includes(token)).length;
  }
  const arabicWords = (visible.match(/[\u0600-\u06FF]{2,}/g) || []).length;
  const otherMax = Math.max(...Object.keys(langCounts).filter((code) => code !== language).map((code) => langCounts[code]).concat([0]));
  const expectedLanguageCount = language === 'ar' ? arabicWords : (langCounts[language] || 0);

  const languagePresent = Boolean(language) && expectedLanguageCount >= (language === 'ar' ? 20 : 8) && expectedLanguageCount >= otherMax;
  const mixedLanguage = language === 'ar'
    ? otherMax > Math.max(8, arabicWords * 0.35)
    : Object.keys(langCounts).some((code) => code !== language && langCounts[code] > Math.max(8, expectedLanguageCount * 0.65));

  addCheck(
    'language',
    'Langue demandée',
    languagePresent,
    !language
      ? `Code langue non reconnu : ${langRaw || 'absent'} (attendu FR, EN, ES ou AR-RTL).`
      : `Signal linguistique ${language.toUpperCase()} insuffisant ou non dominant (attendu ${expectedLanguageCount}, autres ${JSON.stringify(langCounts)} ; arabe ${arabicWords}).`,
    50
  );
  addCheck(
    'language',
    'Absence de mélange involontaire',
    !mixedLanguage,
    mixedLanguage
      ? `Signaux d’une langue secondaire détectés (comptages : ${JSON.stringify(langCounts)} ; arabe ${arabicWords}).`
      : 'Aucun mélange linguistique dominant détecté.',
    50
  );

  const canonicalQa = (merged.core_audit_config || mission.core_audit_config || {}).qa || {};
  const integrityErrors = [];
  const financialTruth = merged.financial_truth;
  if (!financialTruth || financialTruth.canonical_unit !== 'M FCFA' || !financialTruth.metrics) {
    integrityErrors.push('Table de vérité financière pré-gate absente ou invalide.');
  } else {
    for (const [metric, values] of Object.entries(financialTruth.metrics)) {
      if (values && values.observations?.length && values.consistent === false) {
        integrityErrors.push(`Table de vérité financière contradictoire : ${metric}.`);
      }
    }
  }
  for (const residue of canonicalQa.forbiddenResidues || []) {
    if (visible.includes(residue)) integrityErrors.push(`Résidu OCR/LaTeX interdit : ${residue}`);
  }
  for (const rule of canonicalQa.forbiddenPatterns || []) {
    if (new RegExp(rule.pattern, rule.flags || 'i').test(visible)) integrityErrors.push(`Résidu interdit : ${rule.name}`);
  }

  const fingerprints = [...reportRaw.matchAll(/<div\b(?=[^>]*\bclass=["'][^"']*\bseal-hash\b[^"']*["'])[^>]*>([\s\S]*?)<\/div\s*>/gi)]
    .map((match) => match[1].replace(/<[^>]*>/g, '').trim());
  if (tier !== 'p1' && fingerprints.length !== 2) {
    integrityErrors.push(`Empreinte SHA-256 attendue sur couverture et clôture ; ${fingerprints.length} occurrence(s).`);
  }
  if (fingerprints.length >= 2 && fingerprints[0] !== fingerprints[fingerprints.length - 1]) {
    integrityErrors.push('Empreintes SHA-256 divergentes entre couverture et clôture.');
  }

  const chapterHtmlForQa = (number) => {
    const padded = String(number).padStart(2, '0');
    const start = reportRaw.search(new RegExp(`id=["']chap-${padded}["']`, 'i'));
    if (start < 0) return '';
    const next = reportRaw.slice(start + 1).search(/id=["']chap-\d{2}["']/i);
    return reportRaw.slice(start, next < 0 ? undefined : start + 1 + next);
  };
  const resolutionsText = chapterHtmlForQa(20)
    .replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/\s+/g, ' ').trim();
  const resolutionIds = [...resolutionsText.matchAll(/\bR\s*[-–—]?\s*0?(\d+)\b/gi)]
    .map((match) => Number(match[1]));
  const uniqueResolutionIds = [...new Set(resolutionIds)].sort((left, right) => left - right);
  const expectedResolutions = Number(canonicalQa.requiredResolutions || 0);
  const resolutionWords = { one: 1, un: 1, une: 1, two: 2, deux: 2, three: 3, trois: 3, four: 4, quatre: 4, cuatro: 4, five: 5, cinq: 5, cinco: 5, six: 6, seis: 6, seven: 7, sept: 7, siete: 7, eight: 8, huit: 8, ocho: 8, nine: 9, neuf: 9, nueve: 9, ten: 10, dix: 10, diez: 10 };
  const declaredResolutionCounts = [...resolutionsText.matchAll(/\b(\d+|one|un|une|two|deux|three|trois|four|quatre|cuatro|five|cinq|cinco|six|seis|seven|sept|siete|eight|huit|ocho|nine|neuf|nueve|ten|dix|diez)\s+(?:projets?\s+de\s+)?(?:draft\s+)?r[eé]solutions?\b/gi)]
    .map((match) => /^\d+$/.test(match[1]) ? Number(match[1]) : resolutionWords[match[1].toLowerCase()]);
  if (tier !== 'p1' && uniqueResolutionIds.length !== expectedResolutions) {
    integrityErrors.push(`Chapitre 20 : ${expectedResolutions} résolutions attendues, ${uniqueResolutionIds.length} identifiant(s) R présent(s).`);
  }
  if (uniqueResolutionIds.some((id, index) => id !== index + 1)) integrityErrors.push('Identifiants de résolution non séquentiels.');
  if (declaredResolutionCounts.some((count) => count !== uniqueResolutionIds.length)) {
    integrityErrors.push('Nombre de résolutions annoncé différent des identifiants R présents.');
  }

  const optionBValues = new Map();
  const metricPatterns = {
    netIncome: /r[eé]sultat\s+net|net\s+income|net\s+profit|resultado\s+neto/i,
    capex: /\bcapex\b|d[eé]penses?\s+d['’]investissement/i
  };
  const financialPolicy = canonicalQa.financialConsistency || {};
  const canonicalUnit = String(financialPolicy.canonicalUnit || '');
  const maximumSpread = Number(financialPolicy.maximumOptionBSpreadMFCFA);
  const fcfaPerEuro = Number((merged.core_audit_config || mission.core_audit_config || {}).qa?.financialPresentation?.fcfaPerEuro);
  if (canonicalUnit !== 'M FCFA' || !Number.isFinite(maximumSpread) || maximumSpread < 0 || !Number.isFinite(fcfaPerEuro) || fcfaPerEuro <= 0) {
    integrityErrors.push('Politique canonique de cohérence financière absente ou invalide.');
  }
  const parseFinancialAmount = (value, unitContext = '') => {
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
      integrityErrors.push(`Unité monétaire ambiguë pour un montant Option B : ${value}.`);
      return null;
    }
    let multiplier = 1;
    if (hasMillionEuro) multiplier = fcfaPerEuro;
    else if (hasFcfa) multiplier = 1 / 1000000;
    else if (hasEuro) multiplier = fcfaPerEuro / 1000000;
    return {
      value: numericValue * multiplier,
      unit: 'M FCFA',
      roundingAllowance: multiplier === 1 ? 0 : 0.5 * (10 ** -(hasDecimals ? decimals : 0)) * multiplier
    };
  };
  for (const chapterNumber of [7, 15, 17]) {
    const chapter = chapterHtmlForQa(chapterNumber);
    const plainChapter = chapter.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    if (/\b1\s+(?:00|20),00\b/i.test(plainChapter)) {
      integrityErrors.push(`Formule financière tronquée au chapitre ${String(chapterNumber).padStart(2, '0')}.`);
    }
    for (const tableMatch of chapter.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table\s*>/gi)) {
      const table = tableMatch[1];
      const tableText = table.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
      if (/(?<![\d.,])\d{1,3}(?:[ \u00a0]\d{3})*,\d{1,2}(?!\d)/.test(tableText) && /(?<![\d.,])\d{1,3}(?:,\d{3})*\.\d{1,2}(?!\d)/.test(tableText)) {
        integrityErrors.push(`Décimales mixtes dans un tableau du chapitre ${String(chapterNumber).padStart(2, '0')}.`);
      }
      const rows = [...table.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)].map((rowMatch) =>
        [...rowMatch[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]\s*>/gi)].map((cell) => cell[1].replace(/<[^>]*>/g, ' ').trim())
      );
      const headers = rows[0] || [];
      const optionColumns = headers.map((header, index) => /option\s*b|opci[oó]n\s*b/i.test(header) ? index : -1).filter((index) => index >= 0);
      const unitColumns = headers.map((header, index) => /unit[eé]|devise|currency|monnaie/i.test(header) ? index : -1).filter((index) => index >= 0);
      const metricColumns = Object.fromEntries(
        Object.entries(metricPatterns).map(([metric, pattern]) => [metric, headers.findIndex((header) => pattern.test(header))])
      );
      for (const row of rows.slice(1)) {
        const rowLabel = row[0] || '';
        for (const [metric, pattern] of Object.entries(metricPatterns)) {
          let valueColumns = [];
          if (pattern.test(rowLabel) && optionColumns.length) valueColumns = optionColumns;
          else if (metricColumns[metric] >= 0 && row.some((value) => /option\s*b|opci[oó]n\s*b/i.test(value))) valueColumns = [metricColumns[metric]];
          else if (pattern.test(rowLabel) && /option\s*b|opci[oó]n\s*b/i.test(rowLabel)) valueColumns = row.slice(1).map((_, index) => index + 1);
          const amounts = valueColumns.map((index) => parseFinancialAmount(
            row[index],
            [rowLabel, headers[index], ...unitColumns.map((unitIndex) => row[unitIndex])].join(' ')
          )).filter(Boolean);
          if (!amounts.length) continue;
          if (!optionBValues.has(metric)) optionBValues.set(metric, []);
          optionBValues.get(metric).push(...amounts);
        }
      }
    }
  }
  for (const [metric, amounts] of optionBValues) {
    let conflict = null;
    for (let left = 0; left < amounts.length && !conflict; left += 1) {
      for (let right = left + 1; right < amounts.length; right += 1) {
        const first = amounts[left];
        const second = amounts[right];
        const tolerance = Math.max(maximumSpread, first.roundingAllowance + second.roundingAllowance);
        if (first.unit !== second.unit || Math.abs(first.value - second.value) > tolerance) {
          conflict = { first, second, tolerance };
          break;
        }
      }
    }
    if (conflict) {
      integrityErrors.push(
        `Valeurs Option B contradictoires pour ${metric === 'netIncome' ? 'Résultat Net' : 'CAPEX'} : ` +
        `${conflict.first.value.toFixed(2)} et ${conflict.second.value.toFixed(2)} M FCFA ` +
        `(écart maximal autorisé ${conflict.tolerance.toFixed(2)} M FCFA).`
      );
    }
  }  addCheck(
    'technical',
    'Intégrité SHA-256, identité et cohérence financière',
    integrityErrors.length === 0,
    integrityErrors.length ? integrityErrors.join(' ') : 'Empreintes, résidus, résolutions et tableaux financiers cohérents.',
    100
  );
  const qualityScore = Math.round(Object.values(axes).reduce((sum, axis) => sum + axis.score, 0) / Object.keys(axes).length);
  const pipelineDiagnostics = Array.isArray(preGate?.diagnostics) ? [...preGate.diagnostics] : [];
  if (!preGate || preGate.version !== 1 || !['PASS', 'WARN', 'HARD_FAIL'].includes(preGate.status)) {
    pipelineDiagnostics.push({
      rule_id: 'DETERMINISTIC_PRE_GATE_MISSING',
      chapter: null,
      severity: 'HARD_FAIL',
      excerpt: 'Le pré-gate déterministe est absent ou invalide.'
    });
  }
  const allDiagnostics = [...pipelineDiagnostics, ...checkDiagnostics];
  if (qualityScore < policy.minScore) {
    allDiagnostics.push({
      rule_id: 'QUALITY_SCORE_BELOW_TIER_THRESHOLD',
      chapter: null,
      severity: 'WARN',
      excerpt: `Score ${qualityScore}/100 inférieur au seuil de palier ${policy.minScore}/100.`
    });
  }
  const uniqueDiagnostics = [...new Map(allDiagnostics.map((entry) => [
    `${entry.rule_id}|${entry.chapter || ''}|${entry.excerpt}`,
    entry
  ])).values()];
  const hardFailures = uniqueDiagnostics.filter(({ severity }) => severity === 'HARD_FAIL');
  const warnings = uniqueDiagnostics.filter(({ severity }) => severity === 'WARN');
  const qualityGateStatus = hardFailures.length ? 'HARD_FAIL' : warnings.length ? 'WARN' : 'PASS';
  const qualityGatePassed = qualityGateStatus === 'PASS';
  const qualityGateReasons = [...new Set([
    ...reasons,
    ...uniqueDiagnostics.map(({ rule_id, excerpt }) => `${rule_id} : ${excerpt}`)
  ])];

  const standingGuidance = {
    langue_cible: language || 'fr',
    registre_attendu: 'Cabinet d’audit décisionnel souverain — clarté exécutive, rigueur probatoire, neutralité analytique',
    expressions_recommandees: {
      fr: ['thèse centrale', 'arbitrage décisionnel', 'soutenabilité financière', 'matrice de sensibilité', 'traçabilité probatoire', 'gouvernance et conformité'],
      en: ['central thesis', 'capital allocation', 'financial sustainability', 'sensitivity matrix', 'audit trail', 'governance and compliance'],
      es: ['tesis central', 'asignacion de capital', 'sostenibilidad financiera', 'matriz de sensibilidad', 'trazabilidad probatoria', 'gobernanza y cumplimiento'],
      ar: ['الأطروحة المركزية', 'تخصيص رأس المال', 'الاستدامة المالية', 'مصفوفة الحساسية', 'التتبع الإثباتي', 'الحوكمة والامتثال']
    }[language || 'fr']
  };

  return {
    json: {
      ...merged,
      zone_geographique: zone || merged.zone_geographique || '',
      cadre_juridique_ref: framework || merged.cadre_juridique_ref || '',
      quality_score: qualityScore,
      quality_score_threshold: policy.minScore,
      quality_gate_status: qualityGateStatus,
      quality_gate_passed: qualityGatePassed,
      quality_pillars: axes,
      quality_gate_reasons: qualityGateReasons,
      quality_gate_diagnostics: uniqueDiagnostics,
      quality_gate_hard_failures: hardFailures,
      quality_gate_warnings: warnings,
      executive_standing_guidance: standingGuidance,
      quality_gate: {
        status: qualityGateStatus,
        passed: qualityGatePassed,
        checked_at: new Date().toISOString(),
        quality_score: qualityScore,
        quality_score_threshold: policy.minScore,
        pillars: axes,
        reasons: qualityGateReasons,
        errors: hardFailures,
        warnings
      }
    },
    binary: inputItem.binary
  };
} catch (error) {
  const detail = error && error.message ? error.message : String(error);
  const failureReason = `Erreur interne explicite du Quality Gate : ${detail}`;
  const failureDiagnostic = {
    rule_id: 'QUALITY_GATE_EXECUTION_ERROR',
    chapter: null,
    severity: 'HARD_FAIL',
    excerpt: failureReason.slice(0, 320)
  };
  const failedPillars = Object.fromEntries(Object.keys(axes).map((key) => [key, {
    score: 0,
    passed: false,
    checks: [{ name: 'Exécution déterministe du contrôle', passed: false, detail: failureReason }]
  }]));
  return {
    json: {
      ...merged,
      quality_score: 0,
      quality_gate_status: 'HARD_FAIL',
      quality_gate_passed: false,
      quality_pillars: failedPillars,
      quality_gate_reasons: [failureReason],
      quality_gate_diagnostics: [failureDiagnostic],
      quality_gate_hard_failures: [failureDiagnostic],
      quality_gate_warnings: [],
      quality_gate: {
        status: 'HARD_FAIL',
        passed: false,
        checked_at: new Date().toISOString(),
        quality_score: 0,
        pillars: failedPillars,
        reasons: [failureReason],
        errors: [failureDiagnostic],
        warnings: []
      }
    },
    binary: inputItem.binary
  };
}