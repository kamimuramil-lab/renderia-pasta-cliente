// Todo script de toda página do site precisa COMPILAR: um erro de escrita deixa a página (ou um botão) sem fazer nada, sem aviso.
// Confere o que está dentro do HTML, os atributos onclick etc. e os arquivos .js que a página carrega (que também têm de existir).
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ok = (m) => console.log('OK -', m);

const PROJETO = path.join(__dirname, '..'), PUBLICO = path.join(PROJETO, 'public');
const paginas = fs.readdirSync(PUBLICO).filter((f) => f.endsWith('.html')).map((f) => path.join(PUBLICO, f));
assert.ok(paginas.length >= 5, 'não achei as páginas do site');

const erros = [];
const compilar = (codigo, onde) => { try { new vm.Script(codigo, { filename: onde }); } catch (e) { erros.push(`${onde}: ${e.message}\n${String(e.stack).split('\n').slice(0, 3).join('\n')}`); } };
const atributo = (atributos, nome) => { const a = atributos.match(new RegExp(`(?:^|\\s)${nome}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')); return a ? a[2] ?? a[3] ?? a[4] : null; };
let embutidos = 0, arquivos = 0, eventos = 0;
const vistos = new Set();

for (const pagina of paginas) {
  const html = fs.readFileSync(pagina, 'utf8'), nome = path.relative(PROJETO, pagina);
  let resto = '';
  // lê na ordem do navegador: comentário é ignorado; o conteúdo de <script> vai até o </script>
  const re = /<!--[\s\S]*?-->|<script\b((?:"[^"]*"|'[^']*'|[^>"'])*)>([\s\S]*?)<\/script>|<style\b[\s\S]*?<\/style>/gi;
  let ultimo = 0, m;
  while ((m = re.exec(html))) {
    resto += html.slice(ultimo, m.index); ultimo = re.lastIndex;
    if (m[1] === undefined) continue;
    const tipo = (atributo(m[1], 'type') || '').toLowerCase(), src = atributo(m[1], 'src');
    if (tipo && !/^(text|application)\/javascript$/.test(tipo)) {
      assert.ok(/json|template/.test(tipo), `${nome}: <script type="${tipo}"> que este teste não sabe conferir`);
      continue;
    }
    if (src === null) { embutidos++; compilar(m[2], `${nome}, script ${embutidos}`); continue; }
    if (/^(https?:)?\/\//i.test(src)) continue; // de fora: não é nosso
    const arq = path.join(path.dirname(pagina), src.split(/[?#]/)[0]);
    if (!fs.existsSync(arq)) { erros.push(`${nome}: carrega um arquivo que não existe: ${src}`); continue; }
    if (!vistos.has(arq)) { vistos.add(arq); arquivos++; compilar(fs.readFileSync(arq, 'utf8'), path.relative(PROJETO, arq)); }
  }
  resto += html.slice(ultimo);
  for (const tag of resto.match(/<[a-z][^<>]*\son[a-z]+\s*=[^<>]*>/gi) || []) {
    for (const a of tag.matchAll(/\son[a-z]+\s*=\s*("([^"]*)"|'([^']*)')/gi)) {
      eventos++;
      const codigo = (a[2] ?? a[3]).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
      compilar(`(function(){${codigo}\n})`, `${nome}, atributo ${a[0].trim().slice(0, 40)}`);
    }
  }
}

assert.strictEqual(erros.length, 0, 'há script que não compila:\n' + erros.join('\n\n'));
ok(`${paginas.length} páginas: ${embutidos} script(s) embutido(s), ${arquivos} arquivo(s) .js e ${eventos} atributo(s) de evento compilam`);
