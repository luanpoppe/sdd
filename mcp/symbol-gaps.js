'use strict';

const { SddDb } = require('./db');

/** Teto por arquivo, só para a resposta da tool não virar um despejo. */
const MAX_POR_ARQUIVO = 10;

/**
 * Procura, no que o chunk acabou de gravar, método do arquivo que apareceu no código
 * destacado mas não ganhou item próprio — e cadeia interna que ninguém declarou em
 * `calls`.
 *
 * O `mcp-guide.md` já manda gravar "um símbolo por método novo ou alterado do arquivo" e
 * listar em `calls` quem o método chama dentro do arquivo. A regra existia e nada a
 * conferia: um símbolo a menos ou um `calls` vazio passava em silêncio, e o histórico
 * nascia com buraco que só aparecia na revisão, semanas depois.
 *
 * A evidência vem do próprio registro, não do disco. Se o agente destacou um trecho em
 * que `TmdbHttpUtils.joinIdsPipe(...)` é chamado, então ele leu esse método — e não há
 * desculpa de "não sabia que existia".
 */
class SymbolGaps {
  /** Um item por arquivo do chunk que tenha alguma lacuna. Arquivo em dia não aparece. */
  static forChunk(db, chunkPk) {
    const files = SddDb.all(
      db,
      `SELECT id, path FROM file_changes WHERE chunk_pk = ? AND is_test = 0 ORDER BY review_order ASC`,
      [chunkPk]
    );

    const gaps = [];

    for (const file of files) {
      const gap = SymbolGaps.forFile(db, file);
      if (gap) gaps.push(gap);
    }

    return gaps;
  }

  static forFile(db, file) {
    const symbols = SddDb.all(
      db,
      `SELECT name, calls FROM symbols WHERE file_change_pk = ? ORDER BY position ASC`,
      [file.id]
    );

    // Arquivo sem símbolo nenhum já é cobrado por `files_without_depth`. Cobrar de novo
    // aqui só repetiria a mesma falta com outro nome.
    if (symbols.length === 0) return null;

    const explicados = SymbolGaps.shortNames(symbols.map((symbol) => symbol.name));
    const declarados = SymbolGaps.declaredCalls(symbols);

    // O `calls` é a outra evidência de que o agente conhece o método: ele o nomeou. Vale
    // mesmo sem trecho de código destacado, que é o caso do arquivo explicado só em prosa.
    const citados = SymbolGaps.citedInCalls(symbols);
    const chamadas = SymbolGaps.internalCalls(db, file.id, symbols);

    const semItem = [...citados, ...chamadas].filter((call) => !explicados.has(call.method));
    const semCalls = chamadas.filter(
      (call) => explicados.has(call.method) && !declarados.has(call.method)
    );

    if (semItem.length === 0 && semCalls.length === 0) return null;

    return {
      path: file.path,
      // Método que o código destacado chama e que não tem item próprio.
      cited_not_explained: SymbolGaps.distinct(semItem),
      // Método explicado que o código chama e que nenhum símbolo declarou em `calls`.
      calls_not_declared: SymbolGaps.distinct(semCalls)
    };
  }

  /** Os nomes que os próprios símbolos declararam chamar, como se fossem chamadas achadas. */
  static citedInCalls(symbols) {
    const found = [];

    for (const symbol of symbols) {
      const qualificador = SymbolGaps.qualifierOf(symbol.name);

      for (const call of SymbolGaps.parseCalls(symbol.calls)) {
        const method = [...SymbolGaps.shortNames([call])][0];
        if (!method) continue;
        found.push({ qualificador, method });
      }
    }

    return found;
  }

  /**
   * As chamadas a método do PRÓPRIO arquivo que aparecem nos trechos destacados.
   *
   * Duas formas contam: `this.metodo(`, que é interna por definição, e
   * `Classe.metodo(` quando `Classe` é o qualificador de algum símbolo já gravado
   * daquele arquivo. Qualquer outro qualificador é chamada a outro arquivo, que o
   * contrato do `calls` não cobre.
   */
  static internalCalls(db, fileChangePk, symbols) {
    const snippets = SddDb.all(
      db,
      `SELECT snippet FROM code_highlights WHERE file_change_pk = ? ORDER BY position ASC`,
      [fileChangePk]
    );
    if (snippets.length === 0) return [];

    const qualificadores = SymbolGaps.qualifiers(symbols);
    const texto = snippets.map((row) => row.snippet || '').join('\n');
    const encontradas = [];

    for (const match of texto.matchAll(SymbolGaps.CALL)) {
      const qualificador = match[1];
      const method = match[2];

      const ehInterna = qualificador === 'this' || qualificadores.has(qualificador);
      if (!ehInterna) continue;
      if (SymbolGaps.IGNORAR.has(method)) continue;

      encontradas.push({ qualificador, method });
    }

    return encontradas;
  }

  /** `TmdbHttpUtils.buildDiscoverMoviesParams` → `TmdbHttpUtils`. */
  static qualifiers(symbols) {
    const found = new Set();

    for (const symbol of symbols) {
      const qualificador = SymbolGaps.qualifierOf(symbol.name);
      if (qualificador) found.add(qualificador);
    }

    return found;
  }

  static qualifierOf(name) {
    const limpo = String(name || '');
    const corte = limpo.lastIndexOf('.');
    if (corte <= 0) return '';
    return limpo.slice(0, corte);
  }

  /** `TmdbHttpUtils.joinIdsPipe` → `joinIdsPipe`. É por onde os dois lados se encontram. */
  static shortNames(names) {
    const found = new Set();

    for (const name of names) {
      const limpo = String(name || '').replace(/\(.*$/, '').trim();
      const partes = limpo.split('.');
      const curto = partes[partes.length - 1];
      if (curto) found.add(curto);
    }

    return found;
  }

  static declaredCalls(symbols) {
    const todos = [];

    for (const symbol of symbols) {
      const lista = SymbolGaps.parseCalls(symbol.calls);
      todos.push(...lista);
    }

    return SymbolGaps.shortNames(todos);
  }

  static parseCalls(raw) {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  /** Nome qualificado, uma vez só, no limite de resposta. */
  static distinct(calls) {
    const vistos = new Set();
    const saida = [];

    for (const call of calls) {
      const nome = call.qualificador ? `${call.qualificador}.${call.method}` : call.method;
      if (vistos.has(nome)) continue;
      vistos.add(nome);
      saida.push(nome);
      if (saida.length === MAX_POR_ARQUIVO) break;
    }

    return saida;
  }
}

// `Classe.metodo(` ou `this.metodo(`. O qualificador precisa começar em maiúscula (ou
// ser `this`) para não casar com `query.director(`, que é dado, não método do arquivo.
SymbolGaps.CALL = /\b(this|[A-Z][A-Za-z0-9_]*)\s*\.\s*([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;

// Método de biblioteca que aparece atrás de qualificador parecido com classe e nunca é
// do arquivo. Sem isso, `Object.keys(` e `Promise.all(` virariam lacuna toda vez.
SymbolGaps.IGNORAR = new Set([
  'all',
  'allSettled',
  'assign',
  'catch',
  'entries',
  'freeze',
  'from',
  'fromEntries',
  'hasOwn',
  'isArray',
  'keys',
  'parse',
  'race',
  'reject',
  'resolve',
  'stringify',
  'values'
]);

module.exports = { SymbolGaps };
