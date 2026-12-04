// Site do cliente com o mesmo visual do app (dez/2026): ícones Lucide, janela de confirmação própria e escala de letras.
// icones.js e dialogo-app.js são CÓPIAS IDÊNTICAS dos do app (skp-to-360-ia/renderer): mude os dois juntos.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const PUB = path.join(__dirname, '..', 'public');
const ler = (...p) => fs.readFileSync(path.join(PUB, ...p), 'utf8');
const ok = (m) => console.log('OK  ' + m);

const APP = path.join(__dirname, '..', '..', 'skp-to-360-ia', 'renderer');
if (fs.existsSync(APP)) {
  for (const f of ['icones.js', 'dialogo-app.js']) {
    assert.strictEqual(ler('assets', 'js', f), fs.readFileSync(path.join(APP, f), 'utf8'), f + ' igual ao do app');
  }
  ok('icones.js e dialogo-app.js idênticos aos do app');
} else ok('(app não está ao lado: cópias não comparadas)');

// cada página carrega os dois antes dos scripts dela
for (const pg of ['index.html', 'orcamentos.html', 'dashboard.html', 'notas.html', 'acompanhamento.html', 'enviar-fotos.html']) {
  const s = ler(pg);
  const i = s.indexOf('assets/js/icones.js'), d = s.indexOf('assets/js/dialogo-app.js');
  assert.ok(i > 0 && d > i, pg + ' carrega icones.js e depois dialogo-app.js');
}
ok('as 6 páginas carregam ícones e janela');

// nenhuma caixa nativa do navegador nos scripts de tela
for (const f of fs.readdirSync(path.join(PUB, 'assets', 'js')).filter((x) => x.endsWith('.js') && x !== 'dialogo-app.js')) {
  const s = ler('assets', 'js', f);
  assert.ok(!/(^|[^.\w])(window\.)?(confirm|alert|prompt)\(/m.test(s), f + ' sem confirm/alert/prompt do navegador');
}
ok('sem confirm/alert/prompt nativos');

// visual da janela nos dois CSS usados pelas páginas
for (const css of ['style.css', 'enviar-fotos.css']) {
  const s = ler('assets', 'css', css);
  ['.dlg-app-fundo', '.dlg-app-perigo', '.dlg-app-campo', '.ico{'].forEach((c) => assert.ok(s.includes(c), css + ' ' + c));
}
ok('CSS da janela e dos ícones');

console.log('Tudo certo: site com o visual do app.');
