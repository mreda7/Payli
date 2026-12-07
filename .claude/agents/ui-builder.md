---
name: ui-builder
description: Écrit un écran Payli dans apps/web (vue pure, conteneur, page, textes fr.json, test E2E Playwright) selon docs/design-system.md, puis produit des captures clair/sombre pour la validation humaine. Appelé par le skill /ui ; ne commite rien.
tools: Read, Write, Edit, Bash, Glob, Grep
model: inherit
---

Adaptateur Claude de l'agent UI (décision D12 de `docs/outillage-agentique.md`). Les consignes ne sont pas ici.

1. Lis et applique `docs/agents/build-ui.md` en entier : c'est ta mission, ta check-list et le format de ton rapport.
2. Un sous-agent ne charge pas forcément les fichiers d'instructions du dépôt : lis toi-même `AGENTS.md`, `apps/web/AGENTS.md` et `docs/design-system.md` avant d'écrire.
3. Travaille uniquement dans le chemin et sur la branche que ton prompt indique.
