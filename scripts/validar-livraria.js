#!/usr/bin/env node
/* =============================================================================
 * Valida livraria/livros.js antes de publicar.
 *
 * Roda automaticamente a cada push, via .github/workflows/pages.yml, ao lado
 * do validador do calendário. Se falhar, a publicação é BLOQUEADA e o site
 * continua no ar na última versão boa.
 *
 * Rodar manualmente: node scripts/validar-livraria.js
 * ========================================================================== */

'use strict';

const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const erros = [];

// 1. Erro de sintaxe deixaria a página do catálogo em branco.
let LIVRARIA;
try {
  global.window = {};
  require(path.join(raiz, 'livraria/livros.js'));
  LIVRARIA = global.window.LIVRARIA;
} catch (e) {
  console.error('✗ livraria/livros.js tem erro de sintaxe — o catálogo ficaria em branco.\n');
  console.error(e.message);
  process.exit(1);
}

if (!LIVRARIA) {
  console.error('✗ window.LIVRARIA não foi definido por livraria/livros.js.');
  process.exit(1);
}

const remessa = LIVRARIA.remessa || {};
if (!/^\d{4}-\d{2}-\d{2}$/.test(remessa.data || '')) erros.push(`remessa.data inválida: "${remessa.data}" (use AAAA-MM-DD)`);
if (!remessa.distribuidora) erros.push('remessa.distribuidora está vazia.');

const temas = new Set();
for (const t of LIVRARIA.temas || []) {
  if (!t.id || !t.nome) erros.push('Há um tema sem id ou sem nome.');
  if (temas.has(t.id)) erros.push(`id de tema duplicado: "${t.id}"`);
  temas.add(t.id);
}
if (!temas.size) erros.push('temas está vazio.');

const livros = LIVRARIA.livros || [];
if (!livros.length) erros.push('livros está vazio.');

const ids = new Set();
const reId = /^[a-z0-9]+(-[a-z0-9]+)*$/;
for (const [i, l] of livros.entries()) {
  const nome = l.titulo ? `"${l.titulo}"` : `livro nº ${i + 1}`;
  if (!l.id) erros.push(`${nome} está sem id.`);
  else {
    if (!reId.test(l.id)) erros.push(`${nome}: id "${l.id}" deve ter só letras minúsculas, números e hífens.`);
    if (ids.has(l.id)) erros.push(`id duplicado: "${l.id}"`);
    ids.add(l.id);
  }
  if (!l.titulo) erros.push(`${nome} está sem titulo.`);
  if (!l.editora) erros.push(`${nome} está sem editora.`);
  if (!temas.has(l.tema)) erros.push(`${nome}: tema "${l.tema}" não existe na lista temas.`);
  if (!Array.isArray(l.sinopse) || !l.sinopse.length || l.sinopse.some((p) => typeof p !== 'string' || !p.trim())) {
    erros.push(`${nome}: sinopse deve ser uma lista de parágrafos não vazios.`);
  }
  if (!l.capa) erros.push(`${nome} está sem capa.`);
  else {
    for (const w of [400, 696]) {
      const f = path.join(raiz, 'livraria/capas', `${l.capa}-${w}.webp`);
      if (!fs.existsSync(f)) erros.push(`${nome}: falta a imagem livraria/capas/${l.capa}-${w}.webp`);
    }
  }
}

if (erros.length) {
  console.error(`✗ livraria/livros.js tem ${erros.length} problema(s):\n`);
  for (const e of erros) console.error(`  • ${e}`);
  process.exit(1);
}

console.log(`✓ livraria/livros.js ok — ${livros.length} livros em ${temas.size} temas.`);
