// node teste-rotinas.mjs
import assert from 'node:assert/strict';
import { PADRAO as c, PADRAO, proximaAcao, mesesPara } from './rotinas.mjs';
const t = (s) => new Date(s).getTime();
const base = { nome: 'Ana', ficha: { carro: 'Onix' }, etapa: 'atendimento', tentativas: 0, mensagens: [] };
const ag = (l, q) => proximaAcao(l, t(q), c);

const noite = { ...base, pendente: true };
assert.equal(ag(noite, '2026-12-16T23:00'), null);
assert.equal(ag(noite, '2026-12-17T06:59'), null);
assert.equal(ag(noite, '2026-12-17T07:00').tipo, 'responder');
assert.equal(ag({ ...noite, pausado: true }, '2026-12-17T09:00'), null);

const sumiu = { ...base, mensagens: [{ de: 'oficina', em: t('2026-12-16T10:00') }] };
assert.equal(ag(sumiu, '2026-12-16T10:29'), null);
assert.equal(ag(sumiu, '2026-12-16T10:30').numero, 1);
assert.equal(ag({ ...sumiu, tentativas: 1 }, '2026-12-16T12:00'), null);
assert.equal(ag({ ...sumiu, tentativas: 4 }, '2026-12-30T12:00'), null);
assert.equal(ag({ ...sumiu, naoContatar: true }, '2026-12-17T12:00'), null);

const marcado = { ...base, etapa: 'agendado', agendamento: '2026-12-18T11:00', agendadoEm: t('2026-12-16T10:00') };
assert.equal(ag(marcado, '2026-12-16T12:00'), null);
assert.equal(ag(marcado, '2026-12-17T12:00').qual, 'vespera');
assert.equal(ag(marcado, '2026-12-18T09:00').qual, 'dia');
assert.equal(ag({ ...marcado, lembretes: { para: marcado.agendamento, dia: true } }, '2026-12-18T09:00'), null);
assert.equal(ag(marcado, '2026-12-18T13:00'), null);

const feito = { ...base, etapa: 'fechado', historico: [{ servico: 'Troca de óleo do motor', data: t('2026-12-16T10:00') }] };
assert.equal(ag(feito, '2027-05-16T10:00'), null);
assert.equal(ag(feito, '2027-06-16T10:00').tipo, 'reativacao');
assert.equal(mesesPara('Troca de óleo do câmbio', c), 24);
assert.equal(mesesPara('Funilaria', c), 12);
console.log('rotinas ok');

// serviço adiado e pedido de avaliação
const comAdiado = { ...base, etapa: 'fechado', historico: [{ servico: 'Troca de óleo', data: t('2026-12-01T10:00'), reativado: 1 }], adiados: [{ nome: 'Pastilhas', valor: 340, em: t('2026-12-01T10:00') }] };
assert.equal(ag(comAdiado, '2026-12-20T10:00'), null);
assert.equal(ag(comAdiado, '2026-12-31T10:00').tipo, 'adiado');
assert.equal(ag({ ...comAdiado, adiados: [{ ...comAdiado.adiados[0], avisado: 1 }] }, '2026-12-31T10:00'), null);
const vendido = { ...base, etapa: 'fechado', fechadoEm: t('2026-12-10T10:00'), historico: [{ servico: 'Troca de óleo', data: t('2026-12-10T10:00') }] };
assert.equal(ag(vendido, '2026-12-11T12:00').tipo, 'avaliacao'); // a pergunta é nossa, não depende do link
assert.equal(ag(vendido, '2026-12-25T12:00'), null); // venda antiga não recebe
const cfgAv = { ...PADRAO, avaliacao: { link: 'https://g.page/r/x', horas: 24 } };
assert.equal(proximaAcao(vendido, t('2026-12-11T12:00'), cfgAv).tipo, 'avaliacao');
assert.equal(proximaAcao({ ...vendido, avaliacaoPedida: 1 }, t('2026-12-11T12:00'), cfgAv), null);
console.log('adiado/avaliacao ok');

const parado = { ...base, etapa: 'oficina', orcamento: { status: 'pendente', url: 'x', enviadoEm: t('2026-12-16T10:00') } };
assert.equal(ag(parado, '2026-12-17T09:00'), null);
assert.equal(ag(parado, '2026-12-17T11:00').tipo, 'cobranca');
assert.equal(ag({ ...parado, orcamento: { ...parado.orcamento, cobrancas: 2 } }, '2026-12-25T11:00'), null);
const daOs = { ...base, etapa: 'fechado', fechadoEm: t('2026-12-16T10:00'), historico: [{ os: 'a', servico: 'Freios', data: t('2026-12-16T10:00') }] };
assert.equal(ag(daOs, '2026-12-17T11:00').tipo, 'pesquisa');
assert.equal(ag({ ...daOs, pendente: true, mensagens: [{ de: 'cliente', texto: '10', em: 1 }], historico: [{ ...daOs.historico[0], pesquisa: 1 }] }, '2026-12-17T12:00').nota, 10);
console.log('orcamento parado e pesquisa ok');
const jaChamado = { ...feito, mensagens: [{ de: 'oficina', auto: 'campanha', em: t('2027-06-14T10:00') }] };
assert.equal(ag(jaChamado, '2027-06-16T10:00'), null);
assert.equal(ag(jaChamado, '2027-06-22T10:00').tipo, 'reativacao');
console.log('uma mensagem por semana ok');

// Bloqueio: não vende para quem reclamou ou a oficina tirou da lista.
{
  const { proximaAcao: acao, pareceReclamacao, PADRAO: p } = await import('./rotinas.mjs');
  const { strict: assert } = await import('node:assert');
  const dia = 86400e3, t = new Date(2027, 0, 12, 10).getTime();
  const lead = { nome: 'Ana', ficha: {}, mensagens: [], etapa: 'fechado', historico: [{ servico: 'Troca de óleo', data: t - 200 * dia }] };
  assert.equal(acao(lead, t, p).tipo, 'reativacao');
  assert.equal(acao({ ...lead, bloqueio: { tipo: 'manual' } }, t, p), null);
  assert.ok(pareceReclamacao('o problema voltou, péssimo'));
  assert.ok(!pareceReclamacao('quero agendar a revisão'));
  console.log('ok bloqueio');
}

{
  const { proximaAcao: acao, PADRAO: p } = await import('./rotinas.mjs');
  const { strict: assert } = await import('node:assert');
  const t = new Date(2027, 0, 12, 10).getTime();
  const base = { nome: 'Ana', ficha: {}, mensagens: [], etapa: 'fechado', fechadoEm: t - 2 * 86400e3 };
  for (const historico of [[{ os: 'x', servico: 'Freio', data: t - 2 * 86400e3 }], []]) assert.ok(acao({ ...base, historico }, t, p).textos.join(' ').includes('{avaliar}'));
  console.log('ok pedido de avaliacao');
}

{
  const { proximaAcao: acao, PADRAO: p } = await import('./rotinas.mjs');
  const { strict: assert } = await import('node:assert');
  const t = new Date(2027, 0, 12, 10).getTime();
  const lead = { nome: 'Ana', ficha: {}, mensagens: [], etapa: 'fechado', aniversario: '12/01' };
  assert.equal(acao(lead, t, p).tipo, 'aniversario');
  assert.equal(acao({ ...lead, niverAno: 2027 }, t, p), null);
  assert.equal(acao({ ...lead, bloqueio: { tipo: 'manual' } }, t, p), null);
  console.log('ok aniversario');
}
