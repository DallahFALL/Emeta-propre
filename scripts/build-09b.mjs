import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = process.cwd();
const readJsonIfExists = (rel) => {
  const full = path.join(root, rel);
  return fs.existsSync(full) ? JSON.parse(fs.readFileSync(full, 'utf8')) : null;
};
const readCode = (file) => fs.readFileSync(path.join(root, 'cortex_scripts/09b', file), 'utf8');
const detUuid = (seed) => {
  const h = crypto.createHash('sha256').update('emeta-09b:' + seed).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

const draft09b = readJsonIfExists('tmp/09b-draft.json');
const ref04 = readJsonIfExists('tmp/04-ref.json');

const typeVersionMap = {};
const credsByRole = {};
let waTemplateNode = null;

const scanWorkflow = (wf, priority) => {
  if (!wf || !Array.isArray(wf.nodes)) return;
  for (const n of wf.nodes) {
    if (n.type && n.typeVersion !== undefined && (priority || typeVersionMap[n.type] === undefined)) {
      typeVersionMap[n.type] = n.typeVersion;
    }
    const creds = n.credentials || {};
    if (creds.smtp && (priority || !credsByRole.smtp)) credsByRole.smtp = creds.smtp;
    if (creds.aws && (priority || !credsByRole.aws)) credsByRole.aws = creds.aws;
    if (creds.telegramApi && (priority || !credsByRole.telegramApi)) credsByRole.telegramApi = creds.telegramApi;
    if (creds.httpHeaderAuth) {
      const cname = String(creds.httpHeaderAuth.name || '').toLowerCase();
      const nname = String(n.name || '').toLowerCase();
      if ((cname.includes('noco') || nname.includes('get_') || nname.includes('update_')) && (priority || !credsByRole.nocodb)) {
        credsByRole.nocodb = creds.httpHeaderAuth;
      } else if ((cname.includes('openai') || nname.includes('whisper') || nname.includes('llm')) && (priority || !credsByRole.openai)) {
        credsByRole.openai = creds.httpHeaderAuth;
      } else if ((cname.includes('internal') || nname.includes('wh_invite') || nname.includes('wh_nda')) && (priority || !credsByRole.internal)) {
        credsByRole.internal = creds.httpHeaderAuth;
      }
    }
    if (!waTemplateNode && n.type === 'n8n-nodes-base.httpRequest' && /graph\.facebook\.com/i.test(String(n.parameters?.url || ''))) {
      waTemplateNode = n;
    }
  }
};
scanWorkflow(ref04, false);
scanWorkflow(draft09b, true);

const tv = (type, fallback) => typeVersionMap[type] ?? fallback;
const inheritedRoles = Object.keys(credsByRole);

const nodes = [];
const connections = {};
const addNode = (name, type, fallbackVer, pos, params, extra = {}) => {
  const node = {
    id: detUuid('node:' + name),
    name,
    type,
    typeVersion: tv(type, fallbackVer),
    position: pos,
    parameters: params,
    ...extra
  };
  nodes.push(node);
  return node;
};
const withCred = (credType, role) => (credsByRole[role] ? { credentials: { [credType]: credsByRole[role] } } : {});
const link = (from, to, outputIndex = 0, inputIndex = 0) => {
  if (!connections[from]) connections[from] = { main: [] };
  while (connections[from].main.length <= outputIndex) connections[from].main.push([]);
  connections[from].main[outputIndex].push({ node: to, type: 'main', index: inputIndex });
};

const addNote = (name, text, x, y, w = 2200, h = 110, color = 4) =>
  addNode(name, 'n8n-nodes-base.stickyNote', 1, [x, y], { content: text, height: h, width: w, color });

const nocoBase = '{{ $env.NOCODB_BASE_URL }}/api/v2/tables';
const nocoGet = (name, pos, tableEnv, whereExpr, limitVal) =>
  addNode(
    name,
    'n8n-nodes-base.httpRequest',
    4.2,
    pos,
    {
      method: 'GET',
      url: `=${nocoBase}/{{ $env.${tableEnv} }}/records`,
      authentication: 'genericCredentialType',
      genericAuthType: 'httpHeaderAuth',
      sendQuery: true,
      queryParameters: {
        parameters: [
          { name: 'where', value: whereExpr },
          { name: 'limit', value: String(limitVal) }
        ]
      },
      options: {}
    },
    withCred('httpHeaderAuth', 'nocodb')
  );

const nocoPatch = (name, pos, jsonBodyExpr) =>
  addNode(
    name,
    'n8n-nodes-base.httpRequest',
    4.2,
    pos,
    {
      method: 'PATCH',
      url: `=${nocoBase}/{{ $env.NOCODB_TABLE_EXPERTS }}/records`,
      authentication: 'genericCredentialType',
      genericAuthType: 'httpHeaderAuth',
      sendBody: true,
      specifyBody: 'json',
      jsonBody: jsonBodyExpr,
      options: {}
    },
    withCred('httpHeaderAuth', 'nocodb')
  );

const sendMail = (name, pos, toExpr, subjExpr, htmlExpr) =>
  addNode(
    name,
    'n8n-nodes-base.emailSend',
    2.1,
    pos,
    {
      fromEmail: 'desk@e-metalabs.com',
      toEmail: toExpr,
      subject: subjExpr,
      emailFormat: 'html',
      html: htmlExpr,
      options: {}
    },
    withCred('smtp', 'smtp')
  );

const respJson = (name, pos, code, bodyExpr) =>
  addNode(name, 'n8n-nodes-base.respondToWebhook', 1.1, pos, {
    respondWith: 'json',
    responseBody: bodyExpr,
    options: { responseCode: code }
  });

const waPost = (name, pos, toExpr, tplName, langExpr) => {
  const baseParams = waTemplateNode
    ? {
        method: 'POST',
        url: waTemplateNode.parameters.url,
        authentication: waTemplateNode.parameters.authentication || 'none',
        ...(waTemplateNode.parameters.genericAuthType ? { genericAuthType: waTemplateNode.parameters.genericAuthType } : {}),
        ...(waTemplateNode.parameters.sendHeaders ? { sendHeaders: true, headerParameters: waTemplateNode.parameters.headerParameters } : {}),
        sendBody: true,
        specifyBody: 'json',
        jsonBody: `={{ JSON.stringify({ messaging_product: 'whatsapp', to: ${toExpr}, type: 'template', template: { name: '${tplName}', language: { code: ${langExpr} } } }) }}`,
        options: {}
      }
    : {
        method: 'POST',
        url: '=https://graph.facebook.com/v21.0/{{ $env.WA_PHONE_NUMBER_ID || "PHONE_NUMBER_ID" }}/messages',
        sendBody: true,
        specifyBody: 'json',
        jsonBody: `={{ JSON.stringify({ messaging_product: 'whatsapp', to: ${toExpr}, type: 'template', template: { name: '${tplName}', language: { code: ${langExpr} } } }) }}`,
        options: {}
      };
  const extra = {
    disabled: true,
    ...(waTemplateNode?.credentials ? { credentials: waTemplateNode.credentials } : {})
  };
  return addNode(name, 'n8n-nodes-base.httpRequest', 4.2, pos, baseParams, extra);
};

// Couloir A — Invitation
addNote('Note_Branche_A', '## Branche A \u2014 Invitation (POST /cortex-09b-invite)\nAuth Header interne, s\u00e9lection MicroCas (11 secteurs / 11 zones / 4 langues), token 32o SHA-256 (+72h).', 0, -140, 2250, 100, 4);
addNode('A1_WH_Invite', 'n8n-nodes-base.webhook', 2, [0, 0], {
  httpMethod: 'POST', path: 'cortex-09b-invite', authentication: 'headerAuth', responseMode: 'responseNode', options: {}
}, { webhookId: detUuid('wh:A1'), ...withCred('httpHeaderAuth', 'internal') });
nocoGet('A2_Get_Expert', [240, 0], 'NOCODB_TABLE_EXPERTS', "=(Expert_ID,eq,{{ $('A1_WH_Invite').first().json.body.Expert_ID }})", 1);
addNode('A3_IF_Eligible', 'n8n-nodes-base.if', 2.2, [480, 0], {
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [
      { id: detUuid('c:a3a'), leftValue: '={{ Number($json.list?.[0]?.Score_IA_Sourcing || 0) }}', rightValue: 75, operator: { type: 'number', operation: 'gte' } },
      { id: detUuid('c:a3b'), leftValue: "={{ String($json.list?.[0]?.Statut_Accreditation || '') }}", rightValue: '^(Candidat|Pre_Qualifie)$', operator: { type: 'string', operation: 'regex' } }
    ],
    combinator: 'and'
  },
  options: {}
});
respJson('A3b_Resp_Skip', [720, 160], 200, "={{ JSON.stringify({ ok: false, reason: 'not_eligible_or_already_invited' }) }}");
nocoGet('A4_Get_MicroCas', [720, -40], 'NOCODB_TABLE_MICROCAS', "=(Secteur_Principal,eq,{{ $('A2_Get_Expert').first().json.list[0].Secteur_Principal }})~and(Actif,eq,true)", 100);
addNode('A5_Select_Case_And_Token', 'n8n-nodes-base.code', 2, [960, -40], { jsCode: readCode('a5-select-case-and-token.js') });
nocoPatch('A6_Update_Expert', [1200, -40], "={{ JSON.stringify({ Id: $json.row_id, MicroCas_ID: $json.MicroCas_ID, Token_Hash: $json.Token_Hash, Token_Exp: $json.Token_Exp, Date_Invite_Async: $json.Date_Invite_Async, Token_Consomme: false, Relance_H36_Envoyee: false, Statut_Accreditation: 'Entretien_Invite' }) }}");
sendMail('A7_Email_Invite', [1440, -40], "={{ $('A5_Select_Case_And_Token').first().json.Email }}", "={{ $('A5_Select_Case_And_Token').first().json.email_subject }}", "={{ $('A5_Select_Case_And_Token').first().json.email_html }}");
waPost('A7b_WA_Optional', [1680, -40], "$('A5_Select_Case_And_Token').first().json.WhatsApp", 'invite_expert_emeta', "$('A5_Select_Case_And_Token').first().json.lang");
respJson('A8_Resp_OK', [1920, -40], 200, "={{ JSON.stringify({ ok: true, Expert_ID: $('A5_Select_Case_And_Token').first().json.Expert_ID, MicroCas_ID: $('A5_Select_Case_And_Token').first().json.MicroCas_ID }) }}");
link('A1_WH_Invite', 'A2_Get_Expert');
link('A2_Get_Expert', 'A3_IF_Eligible');
link('A3_IF_Eligible', 'A4_Get_MicroCas', 0);
link('A3_IF_Eligible', 'A3b_Resp_Skip', 1);
link('A4_Get_MicroCas', 'A5_Select_Case_And_Token');
link('A5_Select_Case_And_Token', 'A6_Update_Expert');
link('A6_Update_Expert', 'A7_Email_Invite');
link('A7_Email_Invite', 'A7b_WA_Optional');
link('A7b_WA_Optional', 'A8_Resp_OK');

// Couloir B1 — Lecture session
const yB1 = 420;
addNote('Note_Branche_B1', '## Branche B1 \u2014 Lecture Session (GET /cortex-09b-session)\nCORS e-metalabs.com, v\u00e9rification SHA-256 + expiration + idempotence.', 0, yB1 - 140, 1800, 100, 5);
addNode('B1_WH_Session', 'n8n-nodes-base.webhook', 2, [0, yB1], {
  httpMethod: 'GET', path: 'cortex-09b-session', responseMode: 'responseNode', options: { allowedOrigins: 'https://e-metalabs.com' }
}, { webhookId: detUuid('wh:B1') });
addNode('B1_Hash_Token', 'n8n-nodes-base.code', 2, [240, yB1], { jsCode: readCode('b1-hash-token.js') });
nocoGet('B1_Get_Expert', [480, yB1], 'NOCODB_TABLE_EXPERTS', "=(Token_Hash,eq,{{ $json.token_hash || 'INVALID' }})", 1);
nocoGet('B1_Get_Case', [720, yB1], 'NOCODB_TABLE_MICROCAS', "=(MicroCas_ID,eq,{{ $json.list?.[0]?.MicroCas_ID || 'NONE' }})", 1);
addNode('B1_Check_Session', 'n8n-nodes-base.code', 2, [960, yB1], { jsCode: readCode('b1-check-session.js') });
addNode('B1_IF_Valid', 'n8n-nodes-base.if', 2.2, [1200, yB1], {
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: detUuid('c:b1'), leftValue: '={{ $json.ok }}', rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and'
  },
  options: {}
});
addNode('B1_Resp_200', 'n8n-nodes-base.respondToWebhook', 1.1, [1460, yB1 - 60], { respondWith: 'firstIncomingItem', options: { responseCode: 200 } });
respJson('B1_Resp_410', [1460, yB1 + 100], 410, "={{ JSON.stringify({ error: 'expired_or_used' }) }}");
link('B1_WH_Session', 'B1_Hash_Token');
link('B1_Hash_Token', 'B1_Get_Expert');
link('B1_Get_Expert', 'B1_Get_Case');
link('B1_Get_Case', 'B1_Check_Session');
link('B1_Check_Session', 'B1_IF_Valid');
link('B1_IF_Valid', 'B1_Resp_200', 0);
link('B1_IF_Valid', 'B1_Resp_410', 1);

// Couloir B2 — Soumission asynchrone
const yB2 = 860;
addNote('Note_Branche_B2', '## Branche B2 \u2014 Soumission Asynchrone (POST /cortex-09b-submit)\nAudio <= 15 Mo -> R2 priv\u00e9 -> Whisper STT -> LLM JSON (synth\u00e8se FR) -> Score d\u00e9terministe -> Respond 200 -> Telegram 3 boutons.', 0, yB2 - 140, 4100, 100, 5);
addNode('B2_WH_Submit', 'n8n-nodes-base.webhook', 2, [0, yB2], {
  httpMethod: 'POST', path: 'cortex-09b-submit', responseMode: 'responseNode', options: { allowedOrigins: 'https://e-metalabs.com' }
}, { webhookId: detUuid('wh:B2') });
addNode('B2_Parse_And_Hash', 'n8n-nodes-base.code', 2, [240, yB2], { jsCode: readCode('b2-parse-and-hash.js') });
nocoGet('B2_Get_Expert', [480, yB2], 'NOCODB_TABLE_EXPERTS', "=(Token_Hash,eq,{{ $json.token_hash }})", 1);
nocoGet('B2_Get_MicroCas', [720, yB2], 'NOCODB_TABLE_MICROCAS', "=(MicroCas_ID,eq,{{ $json.list?.[0]?.MicroCas_ID || 'NONE' }})", 1);
addNode('B2_Guard_And_Reattach', 'n8n-nodes-base.code', 2, [960, yB2], { jsCode: readCode('b2-guard-and-reattach.js') });
addNode('B2_IF_Valid', 'n8n-nodes-base.if', 2.2, [1200, yB2], {
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: detUuid('c:b2'), leftValue: '={{ $json.valid }}', rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and'
  },
  options: {}
});
respJson('B2_Resp_400', [1440, yB2 + 160], 400, "={{ JSON.stringify({ ok: false, error: $json.error }) }}");
addNode('B2_R2_Upload_Audio', 'n8n-nodes-base.awsS3', 2, [1440, yB2 - 40], {
  operation: 'upload', bucketName: '={{ $env.R2_BUCKET }}', fileName: '={{ $json.r2_audio_key }}', binaryData: true, binaryPropertyName: 'audio', additionalFields: {}
}, withCred('aws', 'aws'));
addNode('B2_Reattach_STT', 'n8n-nodes-base.code', 2, [1680, yB2 - 40], { jsCode: readCode('b2-reattach-stt.js') });
addNode('B2_Whisper_STT', 'n8n-nodes-base.httpRequest', 4.2, [1920, yB2 - 40], {
  method: 'POST',
  url: 'https://api.openai.com/v1/audio/transcriptions',
  authentication: 'genericCredentialType',
  genericAuthType: 'httpHeaderAuth',
  sendBody: true,
  contentType: 'multipart-form-data',
  bodyParameters: {
    parameters: [
      { parameterType: 'formBinaryData', name: 'file', inputDataFieldName: 'audio' },
      { name: 'model', value: 'whisper-1' },
      { name: 'language', value: '={{ $json.lang }}' },
      { name: 'response_format', value: 'json' }
    ]
  },
  options: { timeout: 60000 }
}, withCred('httpHeaderAuth', 'openai'));
addNode('B2_Prep_Transcript', 'n8n-nodes-base.code', 2, [2160, yB2 - 40], { jsCode: readCode('b2-prep-transcript.js') });
addNode('B2_R2_Upload_Txt', 'n8n-nodes-base.awsS3', 2, [2400, yB2 - 40], {
  operation: 'upload', bucketName: '={{ $env.R2_BUCKET }}', fileName: '={{ $json.r2_txt_key }}', binaryData: true, binaryPropertyName: 'data', additionalFields: {}
}, withCred('aws', 'aws'));
addNode('B2_LLM_Eval', 'n8n-nodes-base.httpRequest', 4.2, [2640, yB2 - 40], {
  method: 'POST',
  url: 'https://api.openai.com/v1/chat/completions',
  authentication: 'genericCredentialType',
  genericAuthType: 'httpHeaderAuth',
  sendBody: true,
  specifyBody: 'json',
  jsonBody: "={{ JSON.stringify({ model: 'gpt-4o-mini', temperature: 0.1, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: 'Tu es un evaluateur senior e-META LABS. Sortie OBLIGATOIRE en francais meme si reponse EN/ES/AR. Ne calcule pas de total : sous-scores entiers uniquement. Reponds STRICTEMENT en JSON : {\"rigueur_technique\":0,\"maitrise_reglementaire\":0,\"posture_executive\":0,\"adhesion_modele_85_15_sla\":0,\"signal_copier_coller\":\"faible|modere|eleve\",\"motif_alerte\":\"\",\"langue_detectee\":\"FR|EN|ES|AR\",\"resume_desk_fr\":\"\",\"points_forts\":[\"\",\"\"],\"point_vigilance\":\"\",\"recommandation_ia\":\"ACCREDITER|RESERVE|APPEL_10MIN|REFUSER\"}. Bornes : rigueur_technique 0..35, maitrise_reglementaire 0..25, posture_executive 0..25, adhesion_modele_85_15_sla 0..15.' }, { role: 'user', content: 'SECTEUR: ' + $('B2_Prep_Transcript').first().json.Secteur_Principal + '\\nZONE: ' + $('B2_Prep_Transcript').first().json.Zone_Juridique + '\\nMICRO-CAS: ' + $('B2_Prep_Transcript').first().json.enonce + '\\nCRITERES: ' + $('B2_Prep_Transcript').first().json.criteres + '\\nTEXTE: ' + ($('B2_Prep_Transcript').first().json.texte || '(aucun)') + '\\nAUDIO: ' + ($('B2_Prep_Transcript').first().json.transcript || '(vide)') }] }) }}",
  options: { timeout: 60000 }
}, withCred('httpHeaderAuth', 'openai'));
addNode('B2_Score_And_Card', 'n8n-nodes-base.code', 2, [2880, yB2 - 40], { jsCode: readCode('b2-score-and-card.js') });
nocoPatch('B2_Update_Expert', [3120, yB2 - 40], "={{ JSON.stringify({ Id: $json.row_id, Score_Entretien_Async: $json.total_score, Score_Detail_JSON: $json.score_detail_json, Lien_Reponse_R2: $json.r2_audio_key, Transcript_R2_Key: $json.r2_txt_key, Fuseau_Horaire: $json.timezone, Consent_85_15: $json.consent_85_15, Consent_SLA_2H: $json.consent_sla_2h, Consent_NDA: $json.consent_nda, Token_Consomme: true, Statut_Accreditation: $json.next_status, Date_Refus_Prevue: $json.Date_Refus_Prevue, Email_Refus_Envoye: false }) }}");
respJson('B2_Resp_200', [3360, yB2 - 40], 200, "={{ JSON.stringify({ ok: true, Expert_ID: $('B2_Score_And_Card').first().json.Expert_ID }) }}");
addNode('B2_Switch_Route', 'n8n-nodes-base.switch', 3.2, [3600, yB2 - 40], {
  rules: {
    values: ['desk', 'reserve', 'refus'].map((k) => ({
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
        conditions: [{ leftValue: "={{ $('B2_Score_And_Card').first().json.route }}", rightValue: k, operator: { type: 'string', operation: 'equals' } }],
        combinator: 'and'
      },
      renameOutput: true,
      outputKey: k
    }))
  },
  options: {}
});
addNode('B2_TG_Send_Card', 'n8n-nodes-base.telegram', 1.2, [3860, yB2 - 80], {
  chatId: '={{ $env.TELEGRAM_DESK_CHAT_ID }}',
  text: "={{ $('B2_Score_And_Card').first().json.telegram_html }}",
  replyMarkup: 'inlineKeyboard',
  inlineKeyboard: {
    rows: [
      {
        row: {
          buttons: [
            { text: '\u2705 ACCR\u00c9DITER', additionalFields: { callback_data: "=e09b:acc:{{ $('B2_Score_And_Card').first().json.Expert_ID }}" } },
            { text: '\u23f8 R\u00c9SERVE', additionalFields: { callback_data: "=e09b:res:{{ $('B2_Score_And_Card').first().json.Expert_ID }}" } },
            { text: '\ud83d\udcde APPEL 10M', additionalFields: { callback_data: "=e09b:cal:{{ $('B2_Score_And_Card').first().json.Expert_ID }}" } }
          ]
        }
      },
      {
        row: {
          buttons: [
            { text: '\ud83c\udfa7 \u00c9couter (48h)', additionalFields: { url: "={{ $('B2_Score_And_Card').first().json.media_proxy_url }}" } },
            { text: '\ud83d\uddc2 Fiche NocoDB', additionalFields: { url: "={{ $('B2_Score_And_Card').first().json.nocodb_url }}" } }
          ]
        }
      }
    ]
  },
  additionalFields: { parse_mode: 'HTML', disable_web_page_preview: true }
}, { onError: 'continueRegularOutput', ...withCred('telegramApi', 'telegramApi') });

link('B2_WH_Submit', 'B2_Parse_And_Hash');
link('B2_Parse_And_Hash', 'B2_Get_Expert');
link('B2_Get_Expert', 'B2_Get_MicroCas');
link('B2_Get_MicroCas', 'B2_Guard_And_Reattach');
link('B2_Guard_And_Reattach', 'B2_IF_Valid');
link('B2_IF_Valid', 'B2_R2_Upload_Audio', 0);
link('B2_IF_Valid', 'B2_Resp_400', 1);
link('B2_R2_Upload_Audio', 'B2_Reattach_STT');
link('B2_Reattach_STT', 'B2_Whisper_STT');
link('B2_Whisper_STT', 'B2_Prep_Transcript');
link('B2_Prep_Transcript', 'B2_R2_Upload_Txt');
link('B2_R2_Upload_Txt', 'B2_LLM_Eval');
link('B2_LLM_Eval', 'B2_Score_And_Card');
link('B2_Score_And_Card', 'B2_Update_Expert');
link('B2_Update_Expert', 'B2_Resp_200');
link('B2_Resp_200', 'B2_Switch_Route');
link('B2_Switch_Route', 'B2_TG_Send_Card', 0);

// Couloir B3 — Proxy Audio R2
const yB3 = 1320;
addNote('Note_Branche_B3', '## Branche B3 \u2014 Proxy Audio Priv\u00e9 R2 (GET /cortex-09b-media)\nV\u00e9rification HMAC-SHA256 (timingSafeEqual, 48h).', 0, yB3 - 140, 1650, 100, 6);
addNode('B3_WH_Media', 'n8n-nodes-base.webhook', 2, [0, yB3], {
  httpMethod: 'GET', path: 'cortex-09b-media', responseMode: 'responseNode', options: {}
}, { webhookId: detUuid('wh:B3') });
addNode('B3_Verify_HMAC', 'n8n-nodes-base.code', 2, [240, yB3], { jsCode: readCode('b3-verify-hmac.js') });
addNode('B3_IF_Valid', 'n8n-nodes-base.if', 2.2, [480, yB3], {
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: detUuid('c:b3'), leftValue: '={{ $json.valid }}', rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and'
  },
  options: {}
});
respJson('B3_Resp_403', [720, yB3 + 120], 403, "={{ JSON.stringify({ error: 'forbidden_or_expired' }) }}");
nocoGet('B3_Get_Expert', [720, yB3 - 40], 'NOCODB_TABLE_EXPERTS', '=(Expert_ID,eq,{{ $json.Expert_ID }})', 1);
addNode('B3_R2_Download', 'n8n-nodes-base.awsS3', 2, [960, yB3 - 40], {
  operation: 'download', bucketName: '={{ $env.R2_BUCKET }}', fileKey: '={{ $json.list[0].Lien_Reponse_R2 }}', binaryPropertyName: 'data'
}, withCred('aws', 'aws'));
addNode('B3_Resp_Audio', 'n8n-nodes-base.respondToWebhook', 1.1, [1200, yB3 - 40], {
  respondWith: 'binary', inputDataFieldName: 'data', options: { responseCode: 200 }
});
link('B3_WH_Media', 'B3_Verify_HMAC');
link('B3_Verify_HMAC', 'B3_IF_Valid');
link('B3_IF_Valid', 'B3_Get_Expert', 0);
link('B3_IF_Valid', 'B3_Resp_403', 1);
link('B3_Get_Expert', 'B3_R2_Download');
link('B3_R2_Download', 'B3_Resp_Audio');

// Couloir C — Callback Telegram 3 boutons
const yC = 1760;
addNote('Note_Branche_C', '## Branche C \u2014 Callback Telegram 3 Boutons (POST /cortex-09b-telegram-cb)\nHeader secret + owner/chat + anti double-clic. [ACCR\u00c9DITER] -> NDA_En_Attente.', 0, yC - 140, 2600, 100, 3);
addNode('C1_WH_Telegram', 'n8n-nodes-base.webhook', 2, [0, yC], {
  httpMethod: 'POST', path: 'cortex-09b-telegram-cb', responseMode: 'onReceived', options: {}
}, { webhookId: detUuid('wh:C1') });
addNode('C2_Verify_Callback', 'n8n-nodes-base.code', 2, [240, yC], { jsCode: readCode('c2-verify-callback.js') });
addNode('C3_IF_Authorized', 'n8n-nodes-base.if', 2.2, [480, yC], {
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: detUuid('c:c3'), leftValue: '={{ $json.authorized }}', rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and'
  },
  options: {}
});
addNode('C3b_TG_Deny', 'n8n-nodes-base.telegram', 1.2, [720, yC + 150], {
  resource: 'callback', operation: 'answerQuery', queryId: '={{ $json.callback_query_id }}', additionalFields: { text: '={{ $json.toast }}', show_alert: true }
}, withCred('telegramApi', 'telegramApi'));
addNode('C4_TG_Answer', 'n8n-nodes-base.telegram', 1.2, [720, yC - 40], {
  resource: 'callback', operation: 'answerQuery', queryId: '={{ $json.callback_query_id }}', additionalFields: { text: 'Action enregistr\u00e9e...' }
}, withCred('telegramApi', 'telegramApi'));
nocoGet('C5_Get_Expert', [960, yC - 40], 'NOCODB_TABLE_EXPERTS', "=(Expert_ID,eq,{{ $('C2_Verify_Callback').first().json.Expert_ID }})", 1);
addNode('C6_IF_Pending_Desk', 'n8n-nodes-base.if', 2.2, [1200, yC - 40], {
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: detUuid('c:c6'), leftValue: "={{ String($json.list?.[0]?.Statut_Accreditation || '') }}", rightValue: 'En_Attente_Desk', operator: { type: 'string', operation: 'equals' } }],
    combinator: 'and'
  },
  options: {}
});
addNode('C6b_TG_Already_Handled', 'n8n-nodes-base.telegram', 1.2, [1440, yC + 130], {
  operation: 'editMessageText',
  chatId: "={{ $('C2_Verify_Callback').first().json.chat_id }}",
  messageId: "={{ $('C2_Verify_Callback').first().json.message_id }}",
  text: "={{ $('C2_Verify_Callback').first().json.original_text + '\\n\\n[D\u00e9j\u00e0 trait\u00e9 : ' + ($json.list?.[0]?.Statut_Accreditation || 'inconnu') + ']' }}",
  additionalFields: {}
}, withCred('telegramApi', 'telegramApi'));
addNode('C7_Prepare_Emails', 'n8n-nodes-base.code', 2, [1440, yC - 40], { jsCode: readCode('c7-prepare-emails.js') });
nocoPatch('C8_Update_Expert', [1680, yC - 40], '={{ JSON.stringify({ Id: $json.row_id, Statut_Accreditation: $json.next_status, Date_Decision_Desk: $json.decided_at }) }}');
sendMail('C9_Email_Decision', [1920, yC - 40], "={{ $('C7_Prepare_Emails').first().json.Email }}", "={{ $('C7_Prepare_Emails').first().json.email_subject }}", "={{ $('C7_Prepare_Emails').first().json.email_html }}");
addNode('C10_TG_Edit', 'n8n-nodes-base.telegram', 1.2, [2160, yC - 40], {
  operation: 'editMessageText',
  chatId: "={{ $('C7_Prepare_Emails').first().json.chat_id }}",
  messageId: "={{ $('C7_Prepare_Emails').first().json.message_id }}",
  text: "={{ $('C7_Prepare_Emails').first().json.edited_text }}",
  additionalFields: {}
}, withCred('telegramApi', 'telegramApi'));
link('C1_WH_Telegram', 'C2_Verify_Callback');
link('C2_Verify_Callback', 'C3_IF_Authorized');
link('C3_IF_Authorized', 'C4_TG_Answer', 0);
link('C3_IF_Authorized', 'C3b_TG_Deny', 1);
link('C4_TG_Answer', 'C5_Get_Expert');
link('C5_Get_Expert', 'C6_IF_Pending_Desk');
link('C6_IF_Pending_Desk', 'C7_Prepare_Emails', 0);
link('C6_IF_Pending_Desk', 'C6b_TG_Already_Handled', 1);
link('C7_Prepare_Emails', 'C8_Update_Expert');
link('C8_Update_Expert', 'C9_Email_Decision');
link('C9_Email_Decision', 'C10_TG_Edit');

// Couloir C-bis — Retour signature NDA
const yCB = 2240;
addNote('Note_Branche_CB', '## Branche C-bis \u2014 Retour Signature NDA (POST /cortex-09b-nda-signed)\nBascule effective NDA_Signe=true -> Statut=Accredite.', 0, yCB - 140, 2100, 100, 3);
addNode('CB_WH_NDA_Signed', 'n8n-nodes-base.webhook', 2, [0, yCB], {
  httpMethod: 'POST', path: 'cortex-09b-nda-signed', authentication: 'headerAuth', responseMode: 'responseNode', options: {}
}, { webhookId: detUuid('wh:CB'), ...withCred('httpHeaderAuth', 'internal') });
nocoGet('CB_Get_Expert', [240, yCB], 'NOCODB_TABLE_EXPERTS', "=(Expert_ID,eq,{{ $('CB_WH_NDA_Signed').first().json.body.Expert_ID }})", 1);
addNode('CB_IF_Found', 'n8n-nodes-base.if', 2.2, [480, yCB], {
  conditions: {
    options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
    conditions: [{ id: detUuid('c:cb'), leftValue: '={{ Boolean($json.list?.[0]?.Id) }}', rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }],
    combinator: 'and'
  },
  options: {}
});
respJson('CB_Resp_404', [720, yCB + 130], 404, "={{ JSON.stringify({ ok: false, error: 'expert_not_found' }) }}");
nocoPatch('CB_Update_Accredite', [720, yCB - 40], "={{ JSON.stringify({ Id: $('CB_Get_Expert').first().json.list[0].Id, NDA_Signe: true, NDA_Signe_Le: new Date().toISOString(), Statut_Accreditation: 'Accredite' }) }}");
addNode('CB_Prep_Welcome', 'n8n-nodes-base.code', 2, [960, yCB - 40], { jsCode: readCode('cb-prepare-welcome.js') });
waPost('CB_WA_Welcome', [1200, yCB - 40], "$('CB_Prep_Welcome').first().json.WhatsApp", 'bienvenue_expert_emeta', "$('CB_Prep_Welcome').first().json.lang");
sendMail('CB_Email_Welcome', [1440, yCB - 40], "={{ $('CB_Prep_Welcome').first().json.Email }}", "={{ $('CB_Prep_Welcome').first().json.email_subject }}", "={{ $('CB_Prep_Welcome').first().json.email_html }}");
respJson('CB_Resp_OK', [1680, yCB - 40], 200, "={{ JSON.stringify({ ok: true, status: 'Accredite', Expert_ID: $('CB_Prep_Welcome').first().json.Expert_ID }) }}");
link('CB_WH_NDA_Signed', 'CB_Get_Expert');
link('CB_Get_Expert', 'CB_IF_Found');
link('CB_IF_Found', 'CB_Update_Accredite', 0);
link('CB_IF_Found', 'CB_Resp_404', 1);
link('CB_Update_Accredite', 'CB_Prep_Welcome');
link('CB_Prep_Welcome', 'CB_WA_Welcome');
link('CB_WA_Welcome', 'CB_Email_Welcome');
link('CB_Email_Welcome', 'CB_Resp_OK');

// Couloir D — Relances H+36, Expiration H+96 & Refus J+1
const yD = 2780;
addNote('Note_Branche_D', '## Branche D \u2014 Relances H+36, Expiration H+96 & Refus diff\u00e9r\u00e9s J+1\nSchedule 6h, expressions .item.json multi-items.', 0, yD - 180, 1400, 100, 7);
addNode('D1_Schedule_6h', 'n8n-nodes-base.scheduleTrigger', 1.2, [0, yD + 160], {
  rule: { interval: [{ field: 'hours', hoursInterval: 6 }] }
});
nocoGet('D2a_Get_Invited', [280, yD], 'NOCODB_TABLE_EXPERTS', '(Statut_Accreditation,eq,Entretien_Invite)', 200);
addNode('D2a_Filter_H36', 'n8n-nodes-base.code', 2, [540, yD], { jsCode: readCode('d2a-filter-h36.js') });
sendMail('D2a_Email_H36', [800, yD], '={{ $json.Email }}', '={{ $json.s }}', '={{ $json.h }}');
nocoPatch('D2a_Update_H36', [1060, yD], "={{ JSON.stringify({ Id: $('D2a_Filter_H36').item.json.Id, Relance_H36_Envoyee: true, Statut_Accreditation: 'Relance_H36' }) }}");

nocoGet('D2b_Get_Open', [280, yD + 160], 'NOCODB_TABLE_EXPERTS', '(Statut_Accreditation,in,Entretien_Invite,Relance_H36)', 200);
addNode('D2b_Filter_H96', 'n8n-nodes-base.code', 2, [540, yD + 160], { jsCode: readCode('d2b-filter-h96.js') });
nocoPatch('D2b_Update_Expired', [800, yD + 160], "={{ JSON.stringify({ Id: $json.Id, Statut_Accreditation: 'Non_Finalise', Token_Hash: '', Token_Exp: null }) }}");

nocoGet('D2c_Get_Refused', [280, yD + 320], 'NOCODB_TABLE_EXPERTS', '(Statut_Accreditation,eq,Non_Retenu)', 200);
addNode('D2c_Filter_24h', 'n8n-nodes-base.code', 2, [540, yD + 320], { jsCode: readCode('d2c-filter-24h.js') });
sendMail('D2c_Email_Refus', [800, yD + 320], '={{ $json.Email }}', '={{ $json.s }}', '={{ $json.h }}');
nocoPatch('D2c_Update_Refus', [1060, yD + 320], "={{ JSON.stringify({ Id: $('D2c_Filter_24h').item.json.Id, Email_Refus_Envoye: true }) }}");

link('D1_Schedule_6h', 'D2a_Get_Invited');
link('D1_Schedule_6h', 'D2b_Get_Open');
link('D1_Schedule_6h', 'D2c_Get_Refused');
link('D2a_Get_Invited', 'D2a_Filter_H36');
link('D2a_Filter_H36', 'D2a_Email_H36');
link('D2a_Email_H36', 'D2a_Update_H36');
link('D2b_Get_Open', 'D2b_Filter_H96');
link('D2b_Filter_H96', 'D2b_Update_Expired');
link('D2c_Get_Refused', 'D2c_Filter_24h');
link('D2c_Filter_24h', 'D2c_Email_Refus');
link('D2c_Email_Refus', 'D2c_Update_Refus');

const workflow = {
  name: '09b - CORTEX Entretien Flash Asynchrone & Accr\u00e9ditation HITL',
  nodes,
  connections,
  active: false,
  settings: { executionOrder: 'v1' },
  pinData: {},
  tags: []
};

const outPath = path.join(root, 'workflows/09b-cortex-entretien-flash-hitl.json');
fs.writeFileSync(outPath, JSON.stringify(workflow, null, 2), 'utf8');

const opCount = nodes.filter((n) => n.type !== 'n8n-nodes-base.stickyNote').length;
console.log(`OK build-09b: ${nodes.length} noeuds (${opCount} fonctionnels + ${nodes.length - opCount} notes) -> workflows/09b-cortex-entretien-flash-hitl.json`);
console.log(`tmp/09b-draft.json: ${draft09b ? 'lu' : 'absent'} | tmp/04-ref.json: ${ref04 ? 'lu' : 'absent'}`);
console.log(`Credentials herites: ${inheritedRoles.length ? inheritedRoles.join(', ') : 'aucun (a lier apres import dans n8n)'}`);