import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  crc16, pixCopiaECola, reais, nomeMes, situacaoMensalidades, situacaoAvulsos, pagamentoAvulso, nomesSemCadastro,
  pendenciasJogador, dataDaMensalidade, mensagemCobranca, mensagemLembrete, nomeNoCaixa
} from '../js/core/financeiro.js';

const L = (data, nome, categoria, valor = 20) => ({ data, nome, categoria, valor, forma: 'PIX' });
const J = (id, nome, extra = {}) => ({ id, nome, tipo: 'mensalista', ativo: true, ...extra });

test('CRC16 do Pix (CCITT-FALSE)', () => {
  assert.equal(crc16('123456789'), '29B1');
});

test('Pix copia e cola: estrutura, valor e CRC', () => {
  const s = pixCopiaECola({ chave: 'volei@exemplo.com', nome: 'Gustavo Guimarães', cidade: 'Brasília', valor: 60 });
  assert.ok(s.startsWith('000201'));
  assert.ok(s.includes('0014br.gov.bcb.pix0117volei@exemplo.com'));
  assert.ok(s.includes('540560.00'));
  assert.ok(s.includes('5802BR5917GUSTAVO GUIMARAES6008BRASILIA'));
  assert.ok(s.includes('62070503***6304'));
  assert.equal(s.slice(-4), crc16(s.slice(0, -4)));
  assert.equal(pixCopiaECola({ chave: 'x', nome: '', cidade: 'BSB', valor: 1 }), '', 'sem nome não gera código');
});

test('formatação de valores e meses', () => {
  assert.equal(reais(60), 'R$ 60,00');
  assert.equal(reais(1234.5), 'R$ 1.234,50');
  assert.equal(nomeMes('2026-12'), 'dezembro/2026');
});

test('mensalidade: casa nome, apelido e nome na planilha, sem acento nem espaço sobrando', () => {
  const linhas = [
    L('2026-11-05', 'Daniel ', 'Mensalista', 60),
    L('2026-11-05', 'Robertinho', 'Mensalista', 60),
    L('2026-11-06', 'Luiza Cristina', 'Mensalista ', 60),
    L('2026-10-05', 'Sara', 'Mensalista', 55),
    L('2026-11-05', 'Sara', 'Avulso', 20)
  ];
  const s = situacaoMensalidades([
    J('1', 'Daniel'), J('2', 'Roberto', { apelidos: 'Robertinho' }), J('3', 'Luiza', { nome_financeiro: 'Luiza Cristina' }), J('4', 'Sara')
  ], '2026-11', linhas);
  assert.deepEqual(s.map(x => [x.jogador.nome, !!x.pago]), [['Sara', false], ['Daniel', true], ['Luiza', true], ['Roberto', true]]);
});

test('avulso: paga no domingo ou até 6 dias depois', () => {
  const j = J('9', 'John', { tipo: 'avulso' });
  assert.ok(pagamentoAvulso(j, '2026-11-22', [L('2026-11-22', 'John', 'Avulso')]));
  assert.ok(pagamentoAvulso(j, '2026-11-22', [L('2026-11-25', 'John', 'Avulso')]));
  assert.equal(pagamentoAvulso(j, '2026-11-22', [L('2026-11-29', 'John', 'Avulso')]), null);
  assert.equal(pagamentoAvulso(j, '2026-11-22', [L('2026-11-21', 'John', 'Avulso')]), null);
  const s = situacaoAvulsos([j, J('8', 'Ygor', { tipo: 'avulso' })], '2026-11-22', [L('2026-11-22', 'john', 'Avulso')]);
  assert.deepEqual(s.map(x => [x.jogador.nome, !!x.pago]), [['Ygor', false], ['John', true]]);
});

test('nomes da planilha sem cadastro (só mensalista e avulso do mês)', () => {
  const linhas = [L('2026-11-05', 'Lucas (Convidado Ygor)', 'Avulso'), L('2026-11-05', 'Daniel', 'Mensalista'),
    L('2026-11-05', 'Arena', 'Despesa'), L('2026-10-05', 'Fulano', 'Avulso')];
  assert.deepEqual(nomesSemCadastro(linhas, [J('1', 'Daniel')], '2026-11'), ['Lucas (Convidado Ygor)']);
});

test('pendências do jogador: mensalidade do mês ou domingos sem pagamento', () => {
  const config = { valor_mensalidade: 60, valor_avulso: 20 };
  const mens = J('1', 'Gabriela');
  assert.deepEqual(pendenciasJogador({ jogador: mens, linhas: [], hoje: '2026-11-30', config }).map(p => [p.titulo, p.valor]),
    [['Mensalidade de novembro/2026', 60]]);
  assert.deepEqual(pendenciasJogador({ jogador: mens, linhas: [L('2026-11-02', 'Gabi', 'Mensalista', 60)], hoje: '2026-11-30', config }), []);

  const av = J('2', 'John', { tipo: 'avulso' });
  const p = pendenciasJogador({ jogador: av, linhas: [L('2026-11-15', 'John', 'Avulso')], presencas: ['2026-11-15', '2026-11-22', '2026-12-06'], hoje: '2026-11-30', config });
  assert.deepEqual(p.map(x => [x.ref, x.valor]), [['2026-11-22', 20]], 'domingo pago e domingo futuro não aparecem');
  const dois = pendenciasJogador({ jogador: av, linhas: [L('2026-11-22', 'John', 'Avulso')], presencas: ['2026-11-15', '2026-11-22'], hoje: '2026-11-30', config });
  assert.deepEqual(dois.map(x => x.ref), ['2026-11-15'], 'uma linha paga um domingo só');
});

test('data lançada para a mensalidade cai no mês de referência', () => {
  assert.equal(dataDaMensalidade('2026-11', '2026-11-20'), '2026-11-20');
  assert.equal(dataDaMensalidade('2026-12', '2026-11-30'), '2026-12-01');
  assert.equal(dataDaMensalidade('2026-10', '2026-11-03'), '2026-10-31');
  assert.equal(dataDaMensalidade('2026-02', '2026-03-01'), '2026-02-28');
});

test('mensagens de cobrança', () => {
  const cfg = { pix_chave: 'volei@exemplo.com', pix_nome: 'Gustavo', pix_cidade: 'Brasilia' };
  const m = mensagemCobranca({ titulo: 'Mensalidade de dezembro/2026', valor: 60, pendentes: [J('2', 'Sara'), J('1', 'Adriana')], cfg });
  assert.match(m, /Valor: R\$ 60,00\nPix: volei@exemplo\.com \(Gustavo\)/);
  assert.match(m, /• Adriana\n• Sara/);
  assert.match(mensagemCobranca({ titulo: 'x', valor: 1, pendentes: [] }), /Tudo pago/);
  const l = mensagemLembrete({ nome: 'Luiz Aurélio', titulo: 'Domingo, 29/11', valor: 20, cfg });
  assert.match(l, /^Oi, Luiz!/);
  assert.match(l, /Pix copia e cola:\n000201/);
});

test('nome gravado na planilha', () => {
  assert.equal(nomeNoCaixa(J('1', 'Luiza', { nome_financeiro: ' Luiza Cristina ' })), 'Luiza Cristina');
  assert.equal(nomeNoCaixa(J('1', 'Luiza')), 'Luiza');
});
