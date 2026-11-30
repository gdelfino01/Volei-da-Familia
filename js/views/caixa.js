/* ===== Caixa (só organizador): quem pagou, cobrança no grupo e confirmação direto na planilha do caixa ===== */
import { S, cfg, jogadores, jogador, presencas } from '../store.js';
import * as api from '../api.js';
import { cabecalho, soOrganizador, aviso, copiar, executar, app } from '../ui.js';
import { esc, ddmm, isoData } from '../core/util.js';
import { linkWhatsApp } from '../core/lista.js';
import {
  nomeMes, reais, situacaoMensalidades, situacaoAvulsos, nomesSemCadastro, mensagemCobranca, mensagemLembrete, mesDe
} from '../core/financeiro.js';

let mes = mesDe(isoData(new Date()));
let forma = 'PIX';
let valor = { mens: null, avulso: null };   // null = valor da Config
let linhas = [], linhasDe = null, carregando = false, erro = '';

const chave = () => mes + '|' + S.data;
const valorMens = () => valor.mens ?? (Number(cfg().valor_mensalidade) || 0);
const valorAvulso = () => valor.avulso ?? (Number(cfg().valor_avulso) || 0);
const novoId = () => 'P' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const mensalistas = () => jogadores().filter(j => j.ativo && j.tipo === 'mensalista');
const avulsosDoDia = () => presencas().map(jogador).filter(j => j && j.tipo !== 'mensalista');
const tituloMens = () => `Mensalidade de ${nomeMes(mes)}`;
const tituloAvulso = () => `Avulso do domingo, ${ddmm(S.data)}`;

function linhaPessoa(s, cat, titulo, v){
  const j = s.jogador, p = s.pago;
  if (p) return `<div class="linha-pg">
      <span class="nome">${esc(j.nome)}<small>${esc(ddmm(p.data))} · ${esc(p.forma || '—')} · ${esc(reais(p.valor))}</small></span>
      ${p.id ? `<button type="button" class="btn texto peq" data-a="desfazer" data-lid="${esc(p.id)}" aria-label="Desfazer pagamento de ${esc(j.nome)}">Desfazer</button>` : ''}
      <span class="tag verde">Pago</span>
    </div>`;
  const lembrete = mensagemLembrete({ nome: j.nome, titulo, valor: v, cfg: cfg() });
  return `<div class="linha-pg pend">
      <span class="nome">${esc(j.nome)}<small>Falta ${esc(reais(v))}</small></span>
      <a class="btn sec peq" href="${esc(linkWhatsApp(lembrete))}" target="_blank" rel="noopener" aria-label="Lembrar ${esc(j.nome)} no WhatsApp">Lembrar</a>
      <button type="button" class="btn ok peq" data-a="receber" data-cat="${cat}" data-id="${esc(j.id)}" aria-label="Recebi de ${esc(j.nome)}">Recebi</button>
    </div>`;
}

function resumo(sit){
  const pagos = sit.filter(s => s.pago);
  const total = pagos.reduce((t, s) => t + (Number(s.pago.valor) || 0), 0);
  return `<div class="tags">
    <span class="tag verde">${pagos.length} de ${sit.length} pagos · ${esc(reais(total))}</span>
    ${sit.length - pagos.length ? `<span class="tag laranja">${sit.length - pagos.length} pendente${sit.length - pagos.length === 1 ? '' : 's'}</span>` : ''}
  </div>`;
}

function botoesCobranca(msg, nome){
  return `<div class="grade2">
    <button type="button" class="btn sec" data-a="copiar" data-msg="${nome}">Copiar cobrança</button>
    <a class="btn pri" href="${esc(linkWhatsApp(msg))}" target="_blank" rel="noopener">Cobrar no grupo</a>
  </div>`;
}

function cartaoMensalidades(){
  const sit = situacaoMensalidades(mensalistas(), mes, linhas);
  const msg = mensagemCobranca({ titulo: tituloMens(), valor: valorMens(), pendentes: sit.filter(s => !s.pago).map(s => s.jogador), cfg: cfg() });
  return `<section class="cartao">
    <h2>Mensalidades</h2>
    <div class="grade2">
      <label class="campo">Mês<input type="month" data-campo="mes" value="${esc(mes)}"></label>
      <label class="campo">Valor (R$)<input type="number" inputmode="decimal" min="1" step="0.01" data-campo="mens" value="${esc(valorMens())}"></label>
    </div>
    ${resumo(sit)}
    <div class="lista-pg">${sit.map(s => linhaPessoa(s, 'Mensalista', tituloMens(), valorMens())).join('') || '<p class="mut">Nenhum mensalista ativo.</p>'}</div>
    ${botoesCobranca(msg, 'mens')}
  </section>`;
}

function cartaoAvulsos(){
  const lista = avulsosDoDia();
  const sit = situacaoAvulsos(lista, S.data, linhas);
  const msg = mensagemCobranca({ titulo: tituloAvulso(), valor: valorAvulso(), pendentes: sit.filter(s => !s.pago).map(s => s.jogador), cfg: cfg() });
  const semPresenca = !presencas().length;
  return `<section class="cartao">
    <h2>Avulsos do domingo</h2>
    <div class="grade2">
      <label class="campo">Domingo<input type="date" data-global="data" value="${esc(S.data)}"></label>
      <label class="campo">Valor (R$)<input type="number" inputmode="decimal" min="1" step="0.01" data-campo="avulso" value="${esc(valorAvulso())}"></label>
    </div>
    ${semPresenca ? `<p class="nota-info">Nenhuma presença salva para ${esc(ddmm(S.data))}. Salve a lista na aba <a href="#lista">Lista</a> para ver os avulsos do dia.</p>`
      : `${resumo(sit)}
    <div class="lista-pg">${sit.map(s => linhaPessoa(s, 'Avulso', tituloAvulso(), valorAvulso())).join('') || '<p class="mut">Só mensalistas na lista deste domingo.</p>'}</div>
    ${sit.length ? botoesCobranca(msg, 'avulso') : ''}`}
    ${convidados(sit)}
    <form class="convidado" data-form="convidado">
      <label class="campo cresce">Convidado sem cadastro<input name="nome" maxlength="60" placeholder="Ex.: Lucas (convidado do Ygor)"></label>
      <button type="submit" class="btn sec peq">Recebi</button>
    </form>
  </section>`;
}

/* Convidados lançados pelo app neste domingo (sem cadastro na lista): aparecem para poder desfazer */
function convidados(sit){
  const usadas = new Set(sit.map(s => s.pago).filter(Boolean));
  const lista = linhas.filter(l => l.id && !usadas.has(l) && l.data === S.data && /^avulso$/i.test(String(l.categoria).trim()));
  if (!lista.length) return '';
  return `<h3 class="sub-tit">Convidados</h3>
    <div class="lista-pg">${lista.map(l => `<div class="linha-pg">
      <span class="nome">${esc(l.nome)}<small>${esc(ddmm(l.data))} · ${esc(l.forma || '—')} · ${esc(reais(l.valor))}</small></span>
      <button type="button" class="btn texto peq" data-a="desfazer" data-lid="${esc(l.id)}" aria-label="Desfazer pagamento de ${esc(l.nome)}">Desfazer</button>
      <span class="tag verde">Pago</span>
    </div>`).join('')}</div>`;
}

function cartaoNomes(){
  const fora = nomesSemCadastro(linhas, jogadores(), mes);
  if (!fora.length) return '';
  return `<section class="cartao">
    <h2>Nomes da planilha sem cadastro</h2>
    <p class="mut peq">Pagamentos de ${esc(nomeMes(mes))} que não batem com nenhum jogador. Se for alguém cadastrado, abra o jogador no Perfil e preencha "Nome na planilha do caixa" com o nome igual ao da planilha.</p>
    <div class="tags">${fora.map(n => `<span class="tag">${esc(n)}</span>`).join('')}</div>
  </section>`;
}

export function render(){
  const cab = cabecalho({ kicker: 'Organização', titulo: 'Caixa', sub: 'Quem já pagou, cobrança no grupo e recebimentos lançados direto na planilha do caixa.' });
  if (!S.admin) return cab + soOrganizador('O controle do caixa é com a organização.');
  const c = cfg();
  const semPix = !String(c.pix_chave || '').trim();
  const topo = `<section class="cartao">
      <fieldset class="grupo"><legend>Recebido por</legend>
        <div class="seg2">${['PIX', 'Dinheiro'].map(f => `<label class="opcao"><input type="radio" name="forma" value="${f}"${forma === f ? ' checked' : ''}><span>${f === 'PIX' ? 'Pix' : f}</span></label>`).join('')}</div>
      </fieldset>
      ${semPix ? '<p class="nota-info">Para a chave Pix aparecer nas cobranças, preencha <strong>pix_chave</strong>, <strong>pix_nome</strong> e <strong>pix_cidade</strong> na aba Config da planilha do app.</p>' : ''}
    </section>`;
  if (linhasDe !== chave()){
    const corpo = erro ? `<section class="cartao"><h2>Não foi possível ler o caixa</h2><p class="mut">${esc(erro)}</p><button type="button" class="btn sec" data-a="tentar">Tentar de novo</button></section>`
      : '<p class="carregando">Lendo a planilha do caixa…</p>';
    return cab + topo + corpo;
  }
  return cab + topo + cartaoMensalidades() + cartaoAvulsos() + cartaoNomes();
}

async function buscar(){
  carregando = true; erro = '';
  const k = chave();
  try {
    const r = await api.post('caixa', { pin: S.pin, mes, data: S.data });
    if (k === chave()){ linhas = r.linhas || []; linhasDe = k; }
  } catch (e){ erro = e.rede ? 'Sem conexão: o caixa precisa de internet.' : e.message; }
  finally { carregando = false; app.desenhar(); }
}

async function receber(botao, dados){
  await executar(botao, async () => {
    const r = await api.post('registrar_pagamento', { pin: S.pin, id: novoId(), forma, ...dados });
    linhas = linhas.concat(r.linha);
    aviso(`${r.linha.nome}: ${reais(r.linha.valor)} lançado no caixa.`);
    app.desenhar();
  });
}

export function bind(root){
  if (S.admin && !carregando && !erro && linhasDe !== chave()) buscar();

  root.onchange = e => {
    const t = e.target;
    if (t.name === 'forma') forma = t.value;
    else if (t.dataset.campo === 'mes' && /^\d{4}-\d{2}$/.test(t.value)){ mes = t.value; app.desenhar(); }
    else if (t.dataset.campo === 'mens' || t.dataset.campo === 'avulso'){
      const v = Number(t.value);
      valor[t.dataset.campo] = v > 0 ? Math.round(v * 100) / 100 : null;
      app.desenhar();
    }
  };

  root.onclick = async e => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    if (a === 'tentar'){ erro = ''; app.desenhar(); buscar(); }
    else if (a === 'copiar'){
      const mens = b.dataset.msg === 'mens';
      const sit = mens ? situacaoMensalidades(mensalistas(), mes, linhas) : situacaoAvulsos(avulsosDoDia(), S.data, linhas);
      copiar(mensagemCobranca({ titulo: mens ? tituloMens() : tituloAvulso(), valor: mens ? valorMens() : valorAvulso(),
        pendentes: sit.filter(s => !s.pago).map(s => s.jogador), cfg: cfg() }));
    } else if (a === 'receber'){
      const mens = b.dataset.cat === 'Mensalista';
      await receber(b, { categoria: b.dataset.cat, jogador_id: b.dataset.id, referencia: mens ? mes : S.data, valor: mens ? valorMens() : valorAvulso() });
    } else if (a === 'desfazer'){
      const l = linhas.find(x => x.id === b.dataset.lid);
      if (!l || !confirm(`Apagar da planilha do caixa o pagamento de ${l.nome} (${reais(l.valor)})?`)) return;
      await executar(b, async () => {
        await api.post('desfazer_pagamento', { pin: S.pin, id: l.id });
        linhas = linhas.filter(x => x !== l);
        aviso('Pagamento apagado do caixa.');
        app.desenhar();
      });
    }
  };

  root.onsubmit = async e => {
    if (e.target.dataset.form !== 'convidado') return;
    e.preventDefault();
    const nome = e.target.elements.nome.value.trim();
    if (nome.length < 2) return aviso('Escreva o nome do convidado.', 'erro');
    await receber(e.target.querySelector('[type=submit]'), { categoria: 'Avulso', nome, referencia: S.data, valor: valorAvulso() });
  };
}

export function sair(){ if (erro) erro = ''; }
