/* ===== Caixa: quem já pagou, mensagens de cobrança e Pix copia e cola =====
   A fonte da verdade é a aba Dados da planilha do caixa. Cada linha chega aqui como
   { id, data: 'aaaa-mm-dd', valor, nome, categoria, forma } (id só nas linhas gravadas pelo app). */
import { normalizar, ddmm, deIso, isoData, porNome } from './util.js';

export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/* 'aaaa-mm' → 'dezembro/2026' */
export const nomeMes = mes => `${MESES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(0, 4)}`;
export const mesDe = iso => String(iso).slice(0, 7);

export const reais = v => 'R$ ' + Number(v || 0).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/* Nome que o app grava na coluna Responsável */
export const nomeNoCaixa = j => String(j.nome_financeiro || '').trim() || j.nome;

/* Nomes pelos quais a pessoa pode aparecer na planilha do caixa */
export function nomesDoCaixa(j){
  const nomes = [j.nome_financeiro, j.nome, ...String(j.apelidos || '').split(/[,;]/)];
  return new Set(nomes.map(normalizar).filter(Boolean));
}

const ehCat = (l, cat) => normalizar(l.categoria) === cat;
const somaDias = (iso, n) => { const d = deIso(iso); d.setDate(d.getDate() + n); return isoData(d); };

/* Mensalidade: paga se houver linha "Mensalista" com o nome da pessoa no mês */
export function pagamentoMensalidade(j, mes, linhas){
  const nomes = nomesDoCaixa(j);
  return linhas.find(l => ehCat(l, 'mensalista') && mesDe(l.data) === mes && nomes.has(normalizar(l.nome))) || null;
}

/* Avulso: pago se houver linha "Avulso" com o nome da pessoa no domingo ou até 6 dias depois.
   `usadas` evita que a mesma linha pague dois domingos. */
export function pagamentoAvulso(j, data, linhas, usadas = new Set()){
  const nomes = nomesDoCaixa(j), ate = somaDias(data, 6);
  return linhas.find(l => !usadas.has(l) && ehCat(l, 'avulso') && l.data >= data && l.data <= ate && nomes.has(normalizar(l.nome))) || null;
}

/* Situação de uma lista de pessoas: [{ jogador, pago: linha|null }], pendentes primeiro */
function situacao(pessoas, achar){
  return pessoas.slice().sort(porNome).map(j => ({ jogador: j, pago: achar(j) }))
    .sort((a, b) => (!!a.pago - !!b.pago));
}

export const situacaoMensalidades = (mensalistas, mes, linhas) => situacao(mensalistas, j => pagamentoMensalidade(j, mes, linhas));
export const situacaoAvulsos = (avulsos, data, linhas) => situacao(avulsos, j => pagamentoAvulso(j, data, linhas));

/* Linhas de mensalista/avulso do mês cujo nome não bate com nenhum cadastro */
export function nomesSemCadastro(linhas, jogadores, mes){
  const conhecidos = new Set();
  jogadores.forEach(j => nomesDoCaixa(j).forEach(n => conhecidos.add(n)));
  const fora = new Map();
  for (const l of linhas){
    // linhas gravadas pelo app (com id) já usam o nome certo; as de convidados não precisam de cadastro
    if (l.id || mesDe(l.data) !== mes || !(ehCat(l, 'mensalista') || ehCat(l, 'avulso'))) continue;
    const n = normalizar(l.nome);
    if (n && !conhecidos.has(n)) fora.set(n, String(l.nome).trim());
  }
  return [...fora.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

/* O que o próprio jogador deve. `linhas` já vêm filtradas com o nome dele (pelo backend);
   `presencas` são as datas de domingo em que ele esteve na lista. */
export function pendenciasJogador({ jogador, linhas, presencas = [], hoje, config = {} }){
  const pend = [];
  const mes = mesDe(hoje);
  const todos = { ...jogador, nome_financeiro: '', apelidos: '' };
  const minhas = linhas.map(l => ({ ...l, nome: jogador.nome }));   // já são dele
  if (jogador.tipo === 'mensalista'){
    if (!pagamentoMensalidade(todos, mes, minhas)) pend.push({ tipo: 'mensalidade', ref: mes, valor: Number(config.valor_mensalidade) || 0, titulo: `Mensalidade de ${nomeMes(mes)}` });
  } else {
    const usadas = new Set();
    for (const data of presencas.slice().sort()){
      if (data > hoje) continue;
      const l = pagamentoAvulso(todos, data, minhas, usadas);
      if (l) usadas.add(l);
      else pend.push({ tipo: 'avulso', ref: data, valor: Number(config.valor_avulso) || 0, titulo: `Domingo, ${ddmm(data)}` });
    }
  }
  return pend;
}

/* Data lançada na planilha para uma mensalidade: hoje, se cair no mês; senão o 1º ou o último dia do mês.
   Assim a tabela dinâmica por Ano-Mês põe o valor no mês certo. */
export function dataDaMensalidade(mes, hoje){
  if (mesDe(hoje) === mes) return hoje;
  if (hoje < mes) return mes + '-01';
  const d = deIso(mes + '-01'); d.setMonth(d.getMonth() + 1); d.setDate(0);
  return isoData(d);
}

/* ---------- Mensagens ---------- */

function linhaPix(cfg){
  const chave = String(cfg.pix_chave || '').trim();
  if (!chave) return '';
  return `Pix: ${chave}${cfg.pix_nome ? ` (${String(cfg.pix_nome).trim()})` : ''}`;
}

/* Cobrança no grupo: valor, Pix e quem ainda não pagou */
export function mensagemCobranca({ titulo, valor, pendentes, cfg = {} }){
  const linhas = [`💰 *${titulo}*`, `Valor: ${reais(valor)}`];
  const pix = linhaPix(cfg);
  if (pix) linhas.push(pix);
  linhas.push('', pendentes.length ? 'Ainda não recebi de:' : 'Tudo pago. Obrigado! 🏐');
  pendentes.slice().sort(porNome).forEach(j => linhas.push(`• ${j.nome}`));
  if (pendentes.length) linhas.push('', 'Pagou? Manda o comprovante aqui. Obrigado! 🏐');
  return linhas.join('\n');
}

/* Lembrete individual (o organizador escolhe o contato no WhatsApp) */
export function mensagemLembrete({ nome, titulo, valor, cfg = {} }){
  const primeiro = String(nome).trim().split(/\s+/)[0];
  const linhas = [`Oi, ${primeiro}! Passando para lembrar do vôlei: *${titulo}*, ${reais(valor)}.`];
  const pix = linhaPix(cfg);
  if (pix) linhas.push(pix);
  const cc = pixCopiaECola({ chave: cfg.pix_chave, nome: cfg.pix_nome, cidade: cfg.pix_cidade, valor });
  if (cc) linhas.push('', 'Pix copia e cola:', cc);
  linhas.push('', 'Obrigado! 🏐');
  return linhas.join('\n');
}

/* ---------- Pix copia e cola (BR Code estático do Banco Central) ---------- */

const campo = (id, valor) => id + String(valor.length).padStart(2, '0') + valor;
const ascii = (s, max) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

/* CRC16-CCITT (polinômio 0x1021, início 0xFFFF), como pede o padrão do Pix */
export function crc16(texto){
  let crc = 0xFFFF;
  for (const b of new TextEncoder().encode(texto)){
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/* Código para colar no app do banco, já com o valor. Vazio se faltar chave, nome ou cidade. */
export function pixCopiaECola({ chave, nome, cidade, valor, txid = '***' }){
  const k = String(chave || '').trim(), n = ascii(nome, 25), c = ascii(cidade, 15);
  if (!k || !n || !c) return '';
  const conta = campo('00', 'br.gov.bcb.pix') + campo('01', k);
  let s = campo('00', '01') + campo('26', conta) + campo('52', '0000') + campo('53', '986');
  if (Number(valor) > 0) s += campo('54', Number(valor).toFixed(2));
  s += campo('58', 'BR') + campo('59', n) + campo('60', c) + campo('62', campo('05', txid)) + '6304';
  return s + crc16(s);
}
