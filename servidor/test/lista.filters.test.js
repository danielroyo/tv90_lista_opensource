'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

function walkJsFiles(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkJsFiles(full));
    else if (ent.isFile() && ent.name.endsWith('.js')) out.push(full);
  }
  return out;
}

test('lista/: integridade dos ES Modules (imports válidos, DOM IDs existentes e zero window.TV90_*)', () => {
  const listaDir = path.resolve(__dirname, '..', '..', 'lista');
  const html = fs.readFileSync(path.join(listaDir, 'index.html'), 'utf8');
  const htmlIds = new Set([...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]));
  const files = walkJsFiles(listaDir);
  assert.ok(files.length >= 12, `Esperado >= 12 módulos ES em lista/, achou ${files.length}`);

  const importRe = /from\s+['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)/g;
  const domIdRe = /\$\('([^']+)'\)/g;
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    assert.equal(/window\.TV90_/.test(src), false, `Acoplamento global encontrado em ${file}`);
    let m;
    while ((m = importRe.exec(src)) !== null) {
      const rel = m[1] || m[2];
      const target = path.resolve(path.dirname(file), rel);
      assert.ok(fs.existsSync(target), `Import quebrado em ${file}: ${rel}`);
    }
    while ((m = domIdRe.exec(src)) !== null) {
      assert.ok(htmlIds.has(m[1]), `ID DOM ausente no index.html: #${m[1]} (referenciado em ${file})`);
    }
  }
});

test('lista/utils/filters.js: busca sem acento (texto + Regex), negação, frases e anti-ReDoS', async () => {
  const filtersUrl = pathToFileURL(path.resolve(__dirname, '..', '..', 'lista', 'utils', 'filters.js')).href;
  const {
    compileSearch,
    isUnsafeRegex,
    dayMatches,
    flagMatches,
    durationMatches,
    matchPillFilter
  } = await import(filtersUrl);

  // Texto livre ignora acentos, suporta frases exatas e negação
  const c1 = compileSearch('castelo ra -chaves', false);
  assert.equal(c1.error, null);
  assert.equal(c1.match('Castelo Rá-Tim-Bum Episódio 1'), true);
  assert.equal(c1.match('Castelo Rá-Tim-Bum com Chaves'), false);

  const cPhrase = compileSearch('"edicao historica"', false);
  assert.equal(cPhrase.match('Jornal Nacional — Edição Histórica 1994'), true);
  assert.equal(cPhrase.match('Edição Especial Histórica'), false);

  // Regex ignora acentos sempre (padrão e alvo normalizados)
  const cRx = compileSearch('edicao\\s+historica', true);
  assert.equal(cRx.error, null);
  assert.equal(cRx.match('Edição Histórica'), true);

  const cRxAccent = compileSearch('Rá-Tim-Bum', true);
  assert.equal(cRxAccent.match('Castelo Ra-Tim-Bum'), true);

  // Proteção anti-ReDoS (incluindo grupos aninhados) e preservação de \D/\S/\W
  assert.equal(isUnsafeRegex('(a+)+$'), true);
  assert.equal(isUnsafeRegex('((a+))+'), true);
  assert.equal(isUnsafeRegex('(foo|foobar)+'), true);
  assert.equal(isUnsafeRegex('a'.repeat(205)), true);
  assert.equal(isUnsafeRegex('chaves|chapolin'), false);

  const cRedos = compileSearch('(a+)+$', true);
  assert.ok(cRedos.error);
  assert.equal(cRedos.match('aaaaaaaaaaaaaaaaaa!'), false);

  const cNonDigit = compileSearch('^\\D+$', true);
  assert.equal(cNonDigit.error, null);
  assert.equal(cNonDigit.match('Chaves'), true);
  assert.equal(cNonDigit.match('12345'), false);

  // Filtros auxiliares
  assert.equal(dayMatches('SEG_A_SEX', 'QUA'), true);
  assert.equal(dayMatches('SEG_A_SEX', 'DOM'), false);
  assert.equal(flagMatches({ kids: true, musica: false }, 'kids'), true);
  assert.equal(flagMatches({ kids: true, musica: false }, 'no-musica'), true);
  assert.equal(durationMatches(900, '10:20'), true);
  assert.equal(durationMatches(300, '10:20'), false);
  assert.equal(matchPillFilter([{ val: 'SBT', neg: false }, { val: 'GLOBO', neg: true }], v => v === 'SBT'), true);
});
