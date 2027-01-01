# Checklist Import - 09b CORTEX Entretien Flash & HITL

## 1. Variables `.env` sur le VPS (`emeta-n8n`)
- `NOCODB_BASE_URL`
- `NOCODB_TABLE_EXPERTS`
- `NOCODB_TABLE_MICROCAS`
- `R2_BUCKET`
- `MEDIA_SIGNING_SECRET` (`openssl rand -hex 32`)
- `INTERNAL_09B_KEY` (`openssl rand -hex 32`)
- `TELEGRAM_DESK_CHAT_ID`
- `TELEGRAM_OWNER_USER_ID`
- `TELEGRAM_09B_SECRET` (`openssl rand -hex 32`)
- `CAL_BOOKING_URL`
- `NDA_SIGN_BASE_URL`
- `NODE_FUNCTION_ALLOW_BUILTIN=crypto`
- `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`

## 2. Credentials a verifier dans n8n apres import
- `NocoDB API Token` (Header Auth `xc-token`) : `A2`, `A4`, `A6`, `B1_Get_*`, `B2_Get_*`, `B2_Update_Expert`, `B3_Get_Expert`, `C5`, `C8`, `CB_Get_Expert`, `CB_Update_Accredite`, `D2*`
- `Internal 09b Auth` (Header Auth `X-Internal-Key`) : `A1_WH_Invite`, `CB_WH_NDA_Signed`
- `Zimbra Desk SMTP` (`desk@e-metalabs.com`) : `A7_Email_Invite`, `C9_Email_Decision`, `CB_Email_Welcome`, `D2a_Email_H36`, `D2c_Email_Refus`
- `Cloudflare R2 S3` (region `auto`, bucket prive) : `B2_R2_Upload_Audio`, `B2_R2_Upload_Txt`, `B3_R2_Download`
- `OpenAI 09b Project` (Header Auth `Authorization: Bearer ...`) : `B2_Whisper_STT`, `B2_LLM_Eval`
- `Telegram Desk 09b` (bot dedie `09b`) : `B2_TG_Send_Card`, `C3b_TG_Deny`, `C4_TG_Answer`, `C6b_TG_Already_Handled`, `C10_TG_Edit`

## 3. Reverse proxy & activation
- Autoriser au moins `20M` sur `/webhook/cortex-09b-submit` (ex. `client_max_body_size 20M;` dans Nginx).
- Importer `workflows/09b-cortex-entretien-flash-hitl.json` puis desactiver/supprimer l'ancien brouillon.
- Tester en dry-run puis passer le workflow sur **Publish**.

## 4. Test a sec `curl`
```bash
curl -sS -X POST "https://automation.e-metalabs.com/webhook/cortex-09b-invite" \
  -H "Content-Type: application/json" \
  -H "X-Internal-Key: <INTERNAL_09B_KEY>" \
  -d '{"Expert_ID":"EXP-TEST-AR-01"}'
```