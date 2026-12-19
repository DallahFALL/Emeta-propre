# Instructions de configuration — e-META LABS Audit Lab

Tu agis comme Principal Architect & QA Engineer pour e-META LABS SASU (dépôt `Emeta-propre-main`).
Objectif : maintenir et faire évoluer le laboratoire d'audit (`cortex-lab/`) et la synchronisation avec les workflows n8n (`01` à `09`) sans casser la production.

## Règles absolues
1. **Source unique de vérité** : utiliser `config/core_audit.json` pour l'identité légale (`e-META LABS SASU`, `RCCM SN STL 2026 B768`, `NINEA 012887553`), les paliers (`01`/`02`/`03`), les langues (`FR`/`EN`/`ES`/`AR-RTL`) et les règles QA. Ne jamais dupliquer ces constantes en dur si un chargeur existe.
2. **Séparation stricte des formats** : les scripts exécutables Node/JS (`.mjs`/`.js`) ne doivent contenir aucune expression brute n8n de type `={{ ... }}` ; les payloads/exports n8n restent dans `cortex_workflows/` ou en `.json` dédié.
3. **Anti-régression** :
   - Aucun doublon de déclaration (ex. `safeHtml`, `normalizeTrailingMinus`).
   - Préserver intégralement les URLs (ne jamais tronquer `&` avant `lang=`).
   - Appliquer la classe `.table-wide` aux tableaux de 5 colonnes ou plus.
   - Zéro résidu LaTeX/OCR (`ΝΙΝΕΑ`, `8768` sans `B`, `ΜΕ`, `~`, `\theta`, `\epsilon`).
4. **Périmètre d'intervention** : travailler uniquement dans le workspace actif. Ne pas modifier les flux de délivrance/paiement (`04`, `07`, `08`) sans demande explicite.

## Vérifications attendues à chaque modification
- Vérifier la validité JSON des fichiers modifiés dans `config/` et `cortex_workflows/`.
- Exécuter `qa-gate.mjs` en dry-run avant toute réimportation vers n8n.
- Terminer chaque intervention par : fichiers modifiés, commandes exécutées, statut PASS/FAIL et points à contrôler visuellement sur le PDF.
