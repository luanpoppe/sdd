---
name: bug-fix
description: "Fluxo enxuto do SDD `lp:*` para corrigir um bug, mais curto e direto que o `lp:new-feature`. Cria uma mudança `kind: bugfix` em `.sdd/changes/<id>/`, foca em achar a CAUSA RAIZ (gera `diagnosis`), depois em opções de correção (`solutions`), e só então implementa (reusando o motor de chunks/paralelo do `lp:continue`). Use quando o usuário pedir \"lp:bug-fix\", \"corrigir um bug\", \"resolver esse erro\", \"tem um bug em X\"."
---

Você está iniciando um **bug-fix** no SDD `lp:*` — o fluxo enxuto para corrigir um bug (não uma implementação do zero). Siga `../../helpers/prompts/bugfix-machine.md` (máquina de estados) e o estilo de grilling em `../../helpers/prompts/grill-snippet.md`.

> **Escrita de artefatos (scribe)**: com `scribe: subagent` (default; **campo ausente = subagent**), a escrita de `diagnosis`/`solutions`/`tasks.md` (+`.html`), `flow.html`, `.sdd.yaml` e `memory.md` é delegada a um **subagente escriba** numa única chamada por passo — tudo-ou-nada, nada inline. Você decide o conteúdo (causa raiz, opções, chunks); o escriba renderiza/escreve. Siga `../../helpers/prompts/scribe-guide.md`. Inline só com `scribe: main` explícito ou se a chamada de subagente falhar.

## 1. Pré-checagem

- Se `.sdd/config.yaml` não existir → "Rode `/lp-init` primeiro." Pare.
- Leia `.sdd/config.yaml` (`format`, `lang`, `chunk_size`, `implementer`, `parallel`, `flowchart`).
- **Carregue a memória**: a global `~/.sdd/memory.md` (lições sobre o fluxo `lp:*`; ausente é normal) e a do projeto `.sdd/memory.md` (ou `memory-map.md` + temas relevantes). Siga `../../helpers/prompts/memory-guide.md`. Itens de Estilo/Processo aplicam direto; Stack/Domínio só viram confirmação rápida.
- **Carregue o contexto** (se `context: true`/ausente): leia `.sdd/context/index.md` e o arquivo da área provável do bug — ajuda a achar a causa raiz mais rápido. Siga `../../helpers/prompts/context-guide.md`.
- Defina o **id** (kebab-case curto, ex: `fix-login-500`). Se o usuário passou só a descrição do bug, proponha um id e confirme. Valide unicidade contra `.sdd/changes/` e `.sdd/archive/`.
- **Sugestão de branch**: com o id definido, siga `../../helpers/prompts/git-guide.md` (seção 1) — sugira `fix/<id>`, pergunte criar/manual/continuar. Pule em silêncio se não for repo git.

## 2. Criar estrutura

```
.sdd/changes/<id>/
  .sdd.yaml     # kind: bugfix, state: bug-diagnosing
```

`.sdd.yaml` (ver `bugfix-machine.md` para o schema completo):

```yaml
id: <id>
title: <título curto do bug — definido após o grill>
created: <YYYY-MM-DD>
updated: <YYYY-MM-DD>
kind: bugfix
state: bug-diagnosing
format: <copiado do config>
lang: <copiado>
chunk_size: <copiado>
chosen_solution: null
current_chunk: null
in_review: null
```

Com **`mcp: on`** no `.sdd/config.yaml`, chame `sdd_sync_change` logo depois de criar o arquivo (`change_id`, `kind: bugfix`, `state: bug-diagnosing`, sem `features`). Com `off`/ausente, não mencione MCP. Ver `../../helpers/prompts/mcp-guide.md`.

## 3. Diagnóstico (grill curto + investigação → causa raiz)

> Objetivo desta skill: **entender o bug e achar a causa raiz**. NÃO proponha correção ainda (isso é o próximo passo, via `/lp-continue` → `solutions`).

1. **Grill curto** em batches de até 4 perguntas independentes (`AskUserQuestion`, ver `grill-snippet.md`). Explique cada pergunta e suas opções no chat **antes** de chamar a ferramenta, e declare a linha de independência do batch. Cubra só o que não dá pra inferir do código:
   - Sintoma exato (o que acontece de errado) e o que era **esperado**.
   - Como **reproduzir** (passos, dados, ambiente prod/local). Se não reproduz sempre, o que se sabe.
   - Escopo/impacto (desde quando, quem é afetado, gravidade).
1-bis. Com **`mcp: on`**, antes de investigar o código, faça **uma** chamada `sdd_recall` com o sintoma, o arquivo suspeito ou a área afetada. Um bug na mesma região pode já ter sido diagnosticado, e a causa raiz de antes costuma encurtar a investigação de agora. Não achou nada, siga sem comentar. Ver `../../helpers/prompts/mcp-guide.md`.
2. **Investigue o código** (Read/Grep/Glob/Agent Explore — papel `explorer` para modelo/thinking, ver `../../helpers/prompts/subagents-guide.md`) para rastrear do sintoma até a **causa raiz**. Cite arquivos/funções reais (`arquivo:linha`). Distinga causa de sintoma — não pare no primeiro `catch`.
   - Se a causa não ficar clara, diga o que ainda falta investigar em vez de inventar. Pode fazer mais um batch de perguntas.
3. Gere `diagnosis.md` usando `../../helpers/templates/diagnosis.md.tpl`. **Objetivo e sem repetição** (cabe em 1-2 telas, ~40 linhas). Cada seção tem UM trabalho: **Investigação** = a trilha/evidência (bullets "olhei X → constatei Y", arquivo:linha uma vez cada); **Causa raiz** = a conclusão em 1-3 frases, referenciando os arquivos já citados pelo nome curto — **não re-narre a trilha** nem repita o sintoma. **Nada de propor correção** aqui (fix vai pro `solutions.md`). Se `format` ∈ {html, both}: gere também `diagnosis.html` **rodando o conversor** (`node <HOME>/.sdd/render/html.js <caminho do diagnosis.md>`), nunca à mão, e garanta `.sdd/assets/styles.css` (copie de `../../helpers/templates/styles.css` se faltar). Comando falhou → caia para `../../helpers/templates/diagnosis.html.tpl` e avise em uma linha. Ver `../../helpers/prompts/html-render-guide.md`.
4. Atualize `.sdd.yaml`: `title`, `state: bug-proposing`, `updated`. Com **`state_storage: mcp`**, `state` e `updated` não vão para o arquivo: mande-os em `sdd_write_state`, e escreva no `.sdd.yaml` só o `title`. Com **`mcp: on`**, chame `sdd_sync_change` com o `title` e o `state` novo, e mais um `sdd_record_event` (`kind: note`) com as decisões que o grill resolveu e os achados que reenquadraram o sintoma — é a informação que não cabe no `diagnosis.md` e que ninguém lembra depois. Ver `../../helpers/prompts/mcp-guide.md`.
4-bis. **Delta do diagnóstico**: junto do plano abaixo, diga o que está no `diagnosis.md` e ainda não foi dito nesta conversa — a evidência que você foi buscar sozinho, o sintoma que você reenquadrou, a hipótese que investigou e descartou. Num bug-fix esse bloco costuma ser o mais valioso do turno, porque a causa raiz quase nunca é o que o usuário descreveu. Ver `../../helpers/prompts/state-machine.md`, seção "Ao gerar um artefato".
5. Imprima plano de revisão:

   ```
   Diagnóstico do bug `<id>` criado (em revisão).
   Arquivo: .sdd/changes/<id>/diagnosis.md

   Ordem de revisão:
   1. Resumo (entendimento do bug)
   2. Sintomas e reprodução
   3. Investigação
   4. Causa raiz  ← o coração do diagnóstico
   5. Impacto

   Quando aprovar a causa raiz, rode /lp-continue para gerar as OPÇÕES de correção (solutions.md).
   ```

## Princípios

- **Enxuto.** Bug-fix é o caminho curto: sem `plan.md`, sem specs BDD por feature. Diagnóstico direto ao ponto.
- **Causa raiz antes de tudo.** Esta skill entrega entendimento + causa; a solução é o passo seguinte. Não misture.
- **Um passo por invocação.** `lp:bug-fix` faz só o diagnóstico. `/lp-continue` avança para `solutions` e depois para a implementação (ver `bugfix-machine.md`). Se o usuário pedir "resolve logo tudo", explique que cada etapa é um `/lp-continue` para ele revisar a causa e escolher a correção.
- **Memória**: antes de fechar o turno, varra a conversa por preferências e salve conforme `../../helpers/prompts/memory-guide.md` (igual às outras skills).
