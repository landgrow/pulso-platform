---
title: "No mapa mental, clique seleciona o tópico e duplo clique edita"
author: Nayara
date: 2026-12-03
branch: main
cost: { minutes: 12, tokens: 296991 }
id: l-87a73181
scope: repo
status: active
src: agent
touches:
  - src/lib/mindmaps/tree-ops.ts
  - tests/lib/mindmap-tree-ops.test.ts
  - src/components/mindmaps/radial-tree.tsx
  - src/components/mindmaps/mind-map-canvas.tsx
  - src/components/mindmaps/map-viewport.tsx
  - src/lib/mindmap-templates.ts
  - src/components/mindmaps/map-help.tsx
---

## Decided

- Um clique seleciona e duplo clique (ou F2) edita, porque com clique abrindo o texto não sobrava como usar teclado nem arrastar o tópico.
- Arrastar move o galho para outro pai ou reordena; Alt + arrastar continua só ajustando a posição.

## Watch out

- No 1º nível o lado do ramo vem da ordem, então inserir ou reordenar ali pode trocar ramos de lado.
- Desfazer vale só enquanto a tela está aberta.
- No jsdom o teste precisa disparar MouseEvent "pointerdown" com button 0.
  In the code: src/components/mindmaps/radial-tree.tsx, src/lib/mindmaps/tree-ops.ts
