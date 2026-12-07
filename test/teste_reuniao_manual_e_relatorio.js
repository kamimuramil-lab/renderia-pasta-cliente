// Reunião presencial (criar/corrigir), PDF das atas no formato das visitas e o módulo do relatório igual ao do programa.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const galeria = require('../lib/galeria');
const reunioes = require('../lib/reunioes');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reu-'));
const arq = path.join(dir, 'dados.json');
galeria.salvarEstado(arq, { galerias: [{ projetoId: 'p1', licencaUsuario: 'ana', linkToken: 'l1', nomeProjeto: 'Casa', fotos: [] }], perfis: {} });
const criada = reunioes.salvarManual(arq, 'p1', 'ana', null, { data: '2026-12-07', titulo: ' Na obra ', notas: 'Piso' });
assert(criada.presencial && criada.titulo === 'Na obra' && criada.encerrouEm.startsWith('2026-12-07'));
reunioes.salvarManual(arq, 'p1', 'ana', criada.id, { data: '2026-12-09', titulo: 'Loja', notas: '' });
let [r] = reunioes.listar(arq, 'p1', 'ana');
assert(r.titulo === 'Loja' && r.encerrouEm.startsWith('2026-12-09'));
// ata da lousa: corrigir o texto sem mudar o dia preserva o horário real
const lousa = reunioes.adicionar(arq, 'l1', { titulo: 'Reunião - Casa', apresentado: 'Sala', notas: 'a', iniciouEm: '2026-12-01T23:00:00.000Z', encerrouEm: '2026-12-02T01:30:00.000Z' }, []).reuniao;
const editada = reunioes.salvarManual(arq, 'p1', 'ana', lousa.id, { data: '2026-12-01', titulo: 'Reunião - Casa', notas: 'b' });
assert(editada.encerrouEm === '2026-12-02T01:30:00.000Z' && editada.notas === 'b' && editada.apresentado === 'Sala' && !editada.presencial);
assert.throws(() => reunioes.salvarManual(arq, 'p1', 'bia', null, { data: '2026-12-07', titulo: 'x' }), /.+/, 'outra conta não grava');
assert.throws(() => reunioes.salvarManual(arq, 'p1', 'ana', null, { data: '07/12', titulo: 'x' }), /Data/);
assert.throws(() => reunioes.salvarManual(arq, 'p1', 'ana', null, { data: '2026-12-07', titulo: '  ' }), /obrigatório/);

const janela = {};
new Function('window', fs.readFileSync(path.join(__dirname, '../public/assets/js/visitas-pdf.js'), 'utf8'))(janela);
const reg = janela.VisitasPdf.deReuniao({ id: 'r', titulo: 'Loja', notas: 'n', apresentado: '', quando: '2026-12-02T01:30:00.000Z', prints: [{ url: 'u', rotulo: 'Sala' }] });
assert(reg.tipo === 'reuniao' && reg.data === '2026-12-01' && reg.blocos.length === 2 && reg.blocos[1].legenda === 'Sala');

const ler = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const doPrograma = path.join(__dirname, '../../skp-to-360-ia/lib/orcamentos-relatorio-pdf.js');
if (fs.existsSync(doPrograma)) assert.strictEqual(ler('public/assets/js/orcamentos-relatorio-pdf.js'), fs.readFileSync(doPrograma, 'utf8').replace(/\r\n/g, '\n'));
assert(ler('server.js').includes('/orcamentos-relatorio') && ler('public/assets/js/menu-pagina.js').includes("'reunioes' : 'fotos'"));
console.log('OK teste_reuniao_manual_e_relatorio');
