// Bia: atendimento, agenda, follow-up, lembrete e reativação em cima do banco e do WhatsApp do ZapFlow.
import fs from 'node:fs';
import crypto, { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, getSetting, setSetting, uid, naUnidade } from '../db.mjs';
import { ID_UNIDADE_PRINCIPAL } from '../rede.mjs';
import { pauseAutomation, resumeAutomation, isAutomationPaused, usarSdr } from '../inbound.mjs';
import { fotoDoWhatsApp, codigoWhatsApp, sendWhatsAppText, getWhatsAppStatus, connectWhatsApp, disconnectWhatsApp } from '../baileys.mjs';
import { pensar, GUIA_PADRAO } from './cerebro.mjs';
import { montarGuia, normalizar as normalizarGuia } from './guia-form.mjs';
import { MODELOS, MODELO_PADRAO } from './modelos.mjs';
import { registrarOS } from './os.mjs';
import { ligarPonte, PASTA, credenciais, emFila } from '../nuvem/sync.mjs';
import { TELAS, cifrar } from '../tranca.mjs';
import { PADRAO, agendadas, proximaAcao, dentroDoHorario, quandoReativar, pareceReclamacao, origemPelaMensagem } from './rotinas.mjs';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const ETAPAS = ['chegou', 'atendimento', 'agendado', 'oficina', 'fechado', 'perdido'];
const ORIGENS = ['Anúncio Facebook/Instagram', 'Google', 'Link da bio', 'Indicação / direto', 'Landing page', 'Formulário', 'Não identificada'];
const SEM_ORIGEM = 'Não identificada';

db.exec('CREATE TABLE IF NOT EXISTS sdr_leads (contact_id TEXT PRIMARY KEY, dados TEXT NOT NULL)');

const chave = () => process.env.GEMINI_API_KEY
  || (fs.existsSync(path.join(aqui, '../../.env')) && fs.readFileSync(path.join(aqui, '../../.env'), 'utf8').match(/^GEMINI_API_KEY=(.+)$/m)?.[1].trim())
  || '';
const oficina = () => getSetting('sdr_oficina') || JSON.parse(fs.readFileSync(path.join(aqui, 'oficina.json'), 'utf8'));
const config = () => ({ ...PADRAO, whatsapp: false, ...getSetting('sdr_config', {}) });
const adiantado = () => Number(getSetting('sdr_adiantado', 0)) || 0;
const agora = () => Date.now() + adiantado();
// Contato de teste (telefone começando em 000) nunca vai para o WhatsApp.
const deTeste = (tel) => tel.startsWith('000');

const novaFicha = () => ({ origem: SEM_ORIGEM, anuncio: '', etapa: 'chegou', ficha: { carro: '', ano: '', problema: '', servico: '', urgencia: '' }, agendamento: null, motivo: '', precisaHumano: false, tentativas: 0, pendente: false });

function ler(id) {
  const c = db.prepare('SELECT * FROM contacts WHERE id = ?').get(id);
  const r = c && db.prepare('SELECT dados FROM sdr_leads WHERE contact_id = ?').get(id);
  if (!r) return null;
  const mensagens = db.prepare("SELECT sender, body, meta_json, created_at FROM messages WHERE contact_id = ? AND sender != 'system' ORDER BY created_at, rowid").all(id).map((m) => {
    const x = JSON.parse(m.meta_json || '{}');
    return { de: m.sender === 'client' ? 'cliente' : 'oficina', texto: m.body, em: Date.parse(m.created_at), followup: x.followup, auto: x.auto, imagem: x.imagem, botao: x.botao, humano: m.sender === 'human', falhou: x.sent === false };
  });
  const dados = JSON.parse(r.dados);
  return { ...dados, etapa: ETAPAS.includes(c.stage) ? c.stage : dados.etapa, etapaSalva: dados.etapa, id, nome: c.name, telefone: c.phone, pausado: isAutomationPaused(c), criadoEm: Date.parse(c.created_at), mensagens };
}

const todos = () => db.prepare('SELECT contact_id FROM sdr_leads').all().map((r) => ler(r.contact_id)).filter(Boolean);

function gravar(lead) {
  const { id, nome, telefone, pausado, mensagens, etapaSalva, criadoEm, ...dados } = lead;
  db.prepare('UPDATE contacts SET stage = ? WHERE id = ?').run(dados.etapa, id);
  db.prepare('INSERT INTO sdr_leads (contact_id, dados) VALUES (?, ?) ON CONFLICT(contact_id) DO UPDATE SET dados = excluded.dados').run(id, JSON.stringify(dados));
  db.prepare('UPDATE contacts SET name = ? WHERE id = ?').run(nome, id);
}

function criarContato(nome, telefone, em = agora()) {
  const tel = String(telefone || '').replace(/\D/g, '') || '000' + Date.now() + Math.floor(Math.random() * 1000);
  const existe = db.prepare('SELECT id FROM contacts WHERE phone = ?').get(tel);
  if (existe) return existe.id;
  const id = uid('cnt');
  const quando = new Date(em).toISOString();
  db.prepare("INSERT INTO contacts (id, name, phone, stage, niche, deal_value, dossier_json, last_message_at, created_at) VALUES (?, ?, ?, 'novo', 'geral', 0, '{}', ?, ?)").run(id, nome || 'Cliente', tel, quando, quando);
  return id;
}

function salvarMensagem(id, sender, body, meta = {}, em = agora()) {
  const mid = uid('msg');
  const quando = new Date(em).toISOString();
  db.prepare('INSERT INTO messages (id, contact_id, sender, agent_name, body, meta_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(mid, id, sender, sender === 'ai' ? oficina().atendente : null, body, JSON.stringify(meta), quando);
  db.prepare('UPDATE contacts SET last_message_at = ? WHERE id = ?').run(quando, id);
  return mid;
}

// Imagem que vai junto do parabéns (a do build ou a original).
const IMG_NIVER = ['../../dist/logo-fachada/aniversario.jpg', '../../public/logo-fachada/aniversario.jpg'].map((p) => fileURLToPath(new URL(p, import.meta.url))).find((p) => fs.existsSync(p));

async function falar(lead, textos, meta = {}) {
  for (const texto of textos) {
    let envio = {};
    if (!deTeste(lead.telefone) && config().whatsapp) {
      const imagem = meta.auto === 'aniversario' || meta.imagem ? IMG_NIVER : null;
      const r = await sendWhatsAppText(lead.telefone, texto, { imagem }).catch((e) => ({ reason: e.message }));
      envio = { sent: Boolean(r.sentViaWhatsApp), reason: r.reason, waId: r.waId };
    }
    salvarMensagem(lead.id, 'ai', texto, { ...meta, ...envio });
  }
}

const dois = (n) => String(n).padStart(2, '0');
const idHorario = (d) => `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}T${dois(d.getHours())}:00`;
const rotulo = (id) => new Date(id).toLocaleString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

// Agendamento feito na mão segue as mesmas regras da Bia: dia aberto, horário de funcionamento e vaga.
function validarHorario(q, lead) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(q)) throw new Error('Data ou hora inválida.');
  if (q === lead.agendamento) return;
  const d = new Date(q);
  if (Number.isNaN(d.getTime()) || d.getDate() !== Number(q.slice(8, 10))) throw new Error('Essa data não existe.');
  if (d.getTime() <= agora()) throw new Error('Esse horário já passou.');
  if (d.getDay() === 0) throw new Error('A oficina não abre no domingo.');
  const ultima = d.getDay() === 6 ? 11 : 17;
  if (d.getHours() < 8 || d.getHours() > ultima) throw new Error(`Fora do horário: marque entre 8h e ${ultima}h.`);
  const vagas = Number(oficina().vagasPorHorario) || 2;
  const noHorario = todos().filter((l) => l.id !== lead.id && l.agendamento?.slice(0, 13) === q.slice(0, 13) && !['perdido', 'fechado'].includes(l.etapa)).length;
  if (noHorario >= vagas) throw new Error(`Esse horário já tem ${noHorario} carro(s). Escolha outro.`);
}

function horariosLivres(ignorar) {
  const ocupados = {};
  for (const l of todos()) if (l.id !== ignorar && l.agendamento && !['perdido', 'fechado'].includes(l.etapa)) ocupados[l.agendamento.slice(0, 13)] = (ocupados[l.agendamento.slice(0, 13)] || 0) + 1;
  const livres = [];
  const vagas = Number(oficina().vagasPorHorario) || 2;
  for (let dia = 0; dia < 10 && livres.length < 24; dia++) {
    const base = new Date(agora());
    base.setDate(base.getDate() + dia);
    if (base.getDay() === 0) continue;
    for (const h of base.getDay() === 6 ? [8, 9, 10, 11] : [8, 9, 11, 14, 16, 17]) {
      const d = new Date(base);
      d.setHours(h, 0, 0, 0);
      const id = idHorario(d);
      if (d.getTime() > agora() + 3600e3 && (ocupados[id.slice(0, 13)] || 0) < vagas) livres.push({ id, texto: rotulo(id) });
    }
  }
  return livres;
}

function aplicar(lead, r) {
  for (const [k, v] of Object.entries(r.dados || {})) if (v && k in lead.ficha) lead.ficha[k] = String(v).slice(0, 300);
  if (r.dados?.nome && /^(Cliente|Lead \d+)$/.test(lead.nome)) lead.nome = String(r.dados.nome).slice(0, 60);
  if (lead.etapa === 'chegou') lead.etapa = 'atendimento';
  if (r.acao === 'agendar' && lead.etapa === 'agendado' && r.horario === lead.agendamento) r.acao = 'nenhuma';
  // Se ainda está perguntando, o cliente não aceitou: a agenda não muda.
  if (['agendar', 'remarcar'].includes(r.acao) && r.mensagens.some((t) => t.includes('?'))) r.acao = 'nenhuma';
  if (['agendar', 'remarcar'].includes(r.acao)) {
    if (horariosLivres(lead.id).some((h) => h.id === r.horario)) {
      const rua = oficina().endereco.replace(/\s*\(endereço fictício\)/, '');
      const resto = r.mensagens.filter((t) => !t.includes(rua.split(',')[0]) && !/endereço/i.test(t));
      const chamada = lead.agendamento ? 'Vou deixar o endereço aqui de novo, pra você não esquecer:' : 'Anota aí o nosso endereço:';
      r.mensagens = [...resto.slice(0, 1), chamada, rua, ...resto.slice(1)];
      if (lead.agendamento && lead.agendamento !== r.horario) lead.remarcou = true;
      lead.agendamento = r.horario;
      lead.agendadoEm = agora();
      lead.etapa = 'agendado';
    } else r.mensagens = ['Opa, esse horário acabou de ser preenchido', `Consigo ${horariosLivres(lead.id).slice(0, 2).map((h) => h.texto).join(' ou ')}. Qual fica melhor?`];
  }
  if (r.acao === 'cancelar') { lead.agendamento = null; lead.etapa = 'atendimento'; }
  if (r.acao === 'perder') { lead.agendamento = null; lead.etapa = 'perdido'; lead.motivo = String(r.motivo || 'Sem interesse').slice(0, 120); }
  if (r.acao === 'humano') lead.precisaHumano = true;
  if (r.acao === 'parar') lead.naoContatar = true;
}

// Lista do pedido e pagamento montados aqui, para a conta nunca sair errada.
function resumoDoPedido(itens) {
  const validos = new Set((JSON.stringify(oficina().opcoes).match(/R\$ [\d.]+/g) || []).map((v) => Number(v.replace(/\D/g, ''))));
  if (!Array.isArray(itens) || !itens.length || !itens.every((i) => i?.nome && validos.has(Number(i.valor)))) return [];
  const real = (v) => 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
  const icone = (n) => (/filtro/i.test(n) ? '🌬️' : /óleo/i.test(n) ? '🛢️' : /pastilha|freio/i.test(n) ? '🛞' : '🔧');
  const total = itens.reduce((soma, i) => soma + Number(i.valor), 0);
  return [
    'Olha como ficou:\n\n' + itens.map((i) => `${icone(i.nome)} ${String(i.nome).slice(0, 60)}: ${real(Number(i.valor))}`).join('\n') + `\n\n💰 Total: ${real(total)}`,
    `💠 Pix: ${real(total)}\n💳 Cartão: 6x de ${real(Math.round((total / 6) * 100) / 100)} sem juros`,
    'Qual fica melhor pra você?',
  ];
}

const ocupado = new Set();
let ultimoErro = '';
const esperar = new Map(); // id -> não tentar antes desta hora (depois de erro)

async function responder(id, followup) {
  const lead = ler(id);
  const antes = lead.mensagens.length;
  const r = await pensar({ agora: agora(), chave: chave(), oficina: oficina(), lead, followup, horarios: horariosLivres(id), agendado: lead.agendamento && rotulo(lead.agendamento) });
  // Relê: o cliente ou o atendente podem ter escrito enquanto a IA pensava.
  const novo = ler(id);
  if (!novo || novo.pausado || (followup && novo.mensagens.length !== antes)) return;
  if (!followup) {
    aplicar(novo, r);
    const pedido = JSON.stringify((r.resumo || []).map((i) => Number(i?.valor)).sort());
    const resumo = ['agendar', 'remarcar'].includes(r.acao) || pedido === novo.pedido ? [] : resumoDoPedido(r.resumo);
    if (resumo.length) {
      novo.pedido = pedido;
      r.mensagens = [r.mensagens[0], ...resumo];
    } else if (!novo.ficha.carro && novo.ficha.servico && !r.mensagens.some((t) => t.includes('?'))) r.mensagens.push('Qual é o seu carro e o ano?');
    novo.pendente = novo.mensagens.length !== antes;
  } else novo.tentativas = followup;
  gravar(novo);
  await falar(novo, r.mensagens, followup ? { followup } : {});
}

async function executar(id, a) {
  ocupado.add(id);
  try {
    if (a.tipo === 'responder') await responder(id);
    else if (a.tipo === 'followup') await responder(id, a.numero);
    else {
      const lead = ler(id);
      if (a.tipo === 'lembrete') {
        if (lead.lembretes?.para !== lead.agendamento) lead.lembretes = { para: lead.agendamento };
        lead.lembretes[a.qual] = true;
      } else if (a.tipo === 'adiado') {
        lead.adiados.find((x) => !x.avisado && x.nome === a.nome).avisado = agora();
      } else if (a.tipo === 'cobranca') {
        lead.orcamento.cobrancas = (lead.orcamento.cobrancas || 0) + 1;
      } else if (a.tipo === 'pesquisa') {
        lead.historico.at(-1).pesquisa = agora();
      } else if (a.tipo === 'aniversario') {
        lead.niverAno = new Date(agora()).getFullYear();
      } else if (a.tipo === 'campanha') {
        lead.campanha.enviada = agora();
      } else if (a.tipo === 'nota') {
        lead.historico.at(-1).nota = a.nota;
        lead.pendente = false;
        if (a.nota <= 6) { lead.precisaHumano = true; lead.bloqueio = { tipo: 'nota', motivo: `Deu nota ${a.nota} na pesquisa`, em: agora() }; }
      } else if (a.tipo === 'avaliacao') {
        lead.avaliacaoPedida = agora();
      } else {
        lead.historico.at(-1).reativado = agora();
        Object.assign(lead, { etapa: 'atendimento', agendamento: null, pedido: '', tentativas: 0, remarcou: false });
      }
      let textos = a.textos;
      // Pedido de avaliação: cada cliente recebe um link próprio para a pergunta curta.
      if (a.tipo === 'pesquisa' || a.tipo === 'avaliacao') {
        lead.avaliar = { token: 'a' + crypto.randomBytes(16).toString('hex'), em: agora() };
        textos = textos.map((t) => t.replace('{avaliar}', `${LINK_BASE}/a/${lead.avaliar.token}`));
      }
      gravar(lead);
      await falar(lead, textos, { auto: a.tipo, ...(a.tipo === 'campanha' && lead.campanha?.grupo === 'aniversario' ? { imagem: true } : {}), ...(a.tipo === 'campanha' && lead.campanha?.botao ? { botao: lead.campanha.botao } : {}) });
    }
    ultimoErro = '';
  } catch (e) {
    esperar.set(id, Date.now() + 60e3);
    ultimoErro = e.message;
  } finally {
    ocupado.delete(id);
  }
}

const LINK_BASE = process.env.LINK_BASE || credenciais()?.site || `http://localhost:${process.env.PORT || 4180}`;

const acaoDe = (lead, cfg) => (deTeste(lead.telefone) || cfg.whatsapp ? proximaAcao(lead, agora(), { ...cfg, _of: oficina() }) : null);

// Uma ação por volta, para não estourar a cota da IA.
let rodando = false;
async function rodarRotinas() {
  if (rodando) return;
  rodando = true;
  try {
    const cfg = config();
    for (const lead of todos()) {
      // Card movido no quadro do ZapFlow: registra o serviço quando vai para Fechado.
      if (lead.etapa !== lead.etapaSalva) {
        if (lead.etapa === 'fechado') { (lead.historico ||= []).push({ servico: lead.ficha.servico || lead.ficha.problema || 'Serviço', data: agora() }); lead.fechadoEm = agora(); }
        if (lead.etapa === 'perdido') lead.agendamento = null;
        gravar(lead);
      }
      if (ocupado.has(lead.id) || (esperar.get(lead.id) || 0) > Date.now()) continue;
      const a = acaoDe(lead, cfg);
      if (!a || (!chave() && ['responder', 'followup'].includes(a.tipo))) continue;
      await executar(lead.id, a);
      break;
    }
  } catch (e) {
    ultimoErro = e.message;
  } finally {
    rodando = false;
  }
}

const debounce = new Map();
function responderEmBreve(id, ms) {
  clearTimeout(debounce.get(id));
  debounce.set(id, setTimeout(() => {
    const lead = ler(id);
    if (lead && !ocupado.has(id) && acaoDe(lead, config())?.tipo === 'responder') executar(id, { tipo: 'responder' });
  }, ms));
}

function marcarPendente(id) {
  const lead = ler(id);
  Object.assign(lead, { pendente: true, tentativas: 0 });
  esperar.delete(id);
  gravar(lead);
}

// Origem pelo texto pronto do link de WhatsApp de cada canal.
const origemDe = (t) => origemPelaMensagem(t) || SEM_ORIGEM;

// Chegou mensagem pelo WhatsApp. Com a chave desligada, a Bia ignora: não vira lead nem responde.
// A origem do lead vem do código da campanha escrito no fim da primeira mensagem (ex.: "Oi, quero um orçamento #A7K2").
// O código é tirado do texto e a origem e o nome da campanha ficam na ficha.
function aplicarCodigo(contactId, lead) {
  const m = db.prepare("SELECT rowid AS rid, body FROM messages WHERE contact_id = ? AND sender = 'client' ORDER BY created_at DESC LIMIT 1").get(contactId);
  const cod = m?.body.match(/#([A-Za-z0-9]{3,8})\b/)?.[1]?.toUpperCase();
  const camp = cod && (getSetting('sdr_campanhas') || []).find((x) => x.codigo === cod);
  if (!camp) return lead;
  db.prepare('UPDATE messages SET body = ? WHERE rowid = ?').run(m.body.replace(/\s*#[A-Za-z0-9]{3,8}\b/, '').trim() || 'Oi!', m.rid);
  return { ...lead, origem: camp.canal, anuncio: camp.nome };
}
function recebeu(contactId) {
  // Quem já é cliente e chega reclamando sai da reativação e vai para uma pessoa.
  const antes = ler(contactId);
  const dito = antes?.mensagens.at(-1);
  if (antes?.historico?.length && !antes.bloqueio && dito?.de === 'cliente' && pareceReclamacao(dito.texto)) gravar({ ...antes, precisaHumano: true, bloqueio: { tipo: 'reclamacao', motivo: dito.texto.slice(0, 160), em: agora() } });
  // Começou sem pista e depois contou de onde veio.
  if (antes?.origem === SEM_ORIGEM && dito?.de === 'cliente' && origemPelaMensagem(dito.texto)) gravar({ ...ler(contactId), origem: origemPelaMensagem(dito.texto) });
  // Com a atendente desligada a conversa aparece para a equipe responder, mas nada é enviado sozinho.
  if (!ler(contactId)) {
    const primeira = db.prepare("SELECT body FROM messages WHERE contact_id = ? AND sender = 'client' ORDER BY created_at DESC LIMIT 1").get(contactId)?.body || '';
    const c = db.prepare('SELECT name FROM contacts WHERE id = ?').get(contactId);
    const meta = JSON.parse(db.prepare("SELECT meta_json FROM messages WHERE contact_id = ? AND sender = 'client' ORDER BY created_at LIMIT 1").get(contactId)?.meta_json || '{}');
    const ad = meta.anuncio;
    const novo = aplicarCodigo(contactId, { ...novaFicha(), id: contactId, nome: c.name, origem: ad ? ORIGENS[0] : origemDe(primeira), anuncio: ad?.titulo || '' });
    // Rastro de onde veio: fica gravado na ficha.
    const codigo = primeira.match(/#([A-Za-z0-9]{3,8})\b/)?.[1]?.toUpperCase();
    novo.rastro = { porta: 'WhatsApp', em: agora(), primeira: texto(primeira, 200), ...(codigo && novo.anuncio ? { codigo, campanha: novo.anuncio } : {}), ...(ad ? { anuncio: ad.titulo, anuncioId: ad.id, link: ad.link, clique: ad.clique } : {}) };
    gravar(novo);
  }
  if (!config().whatsapp) return { contactId, skipped: true };
  marcarPendente(contactId);
  responderEmBreve(contactId, 8000); // espera o cliente terminar de digitar
  return { contactId };
}

// Traz uma vez as conversas de teste do simulador antigo.
function importar() {
  const arq = path.join(aqui, '../../../sdr-oficina/data/estado.json');
  if (getSetting('sdr_importado') || !fs.existsSync(arq)) return;
  const { leads = [] } = JSON.parse(fs.readFileSync(arq, 'utf8'));
  for (const l of leads) {
    const { id: _i, nome, mensagens = [], criado, erro, esperarAte, reativado, ...resto } = l;
    const id = criarContato(nome, '', criado);
    for (const m of mensagens) salvarMensagem(id, m.de === 'cliente' ? 'client' : m.humano ? 'human' : 'ai', m.texto, { followup: m.followup, auto: m.auto }, m.em);
    gravar({ ...novaFicha(), ...resto, id, nome });
  }
  setSetting('sdr_importado', leads.length);
  console.log(`[sdr] ${leads.length} conversas de teste importadas`);
}

// "Simular cliente" na caixa de entrada do ZapFlow.
export async function clienteSimulado(id) {
  if (!ler(id)) {
    const c = db.prepare('SELECT name FROM contacts WHERE id = ?').get(id);
    gravar({ ...novaFicha(), id, nome: c.name });
  }
  marcarPendente(id);
  if (!ocupado.has(id) && acaoDe(ler(id), config())?.tipo === 'responder') await executar(id, { tipo: 'responder' });
  return null;
}

// Coloca no quadro do ZapFlow as etapas da oficina (uma vez só).
function etapasDaOficina() {
  if (getSetting('sdr_etapas')) return;
  setSetting('commercial_stages', ETAPAS.map((id, i) => ({ id, label: ['Chegou', 'Em atendimento', 'Agendado', 'Na oficina', 'Fechado', 'Perdido'][i] })));
  for (const r of db.prepare('SELECT contact_id, dados FROM sdr_leads').all()) db.prepare('UPDATE contacts SET stage = ? WHERE id = ?').run(JSON.parse(r.dados).etapa, r.contact_id);
  setSetting('sdr_etapas', true);
}


let aoResponderOrcamento = () => {};

// A segurança do servidor bloqueia script dentro da página; libera só o script destas páginas, pelo hash.
function enviarPagina(res, html) {
  const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1].replace(/\r\n/g, '\n')).digest('base64')}'`);
  const csp = res.getHeader('Content-Security-Policy');
  if (csp) res.setHeader('Content-Security-Policy', String(csp).replace("script-src 'self'", `script-src 'self' ${hashes.join(' ')}`));
  res.set('Cache-Control', 'no-store').type('html').send(html);
}

const PAGINA_AVALIAR = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Sua avaliação</title>
<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;font:16px/1.5 system-ui,sans-serif;color:#fff;background:radial-gradient(600px 400px at 85% 0,#d91f2b55,transparent 65%),radial-gradient(500px 400px at 0 100%,#1d4fc855,transparent 65%),#0e1015}
main{width:min(400px,100%);display:grid;gap:14px;text-align:center;padding:32px 24px;border-radius:28px;background:#ffffff0d;border:1px solid #ffffff1f}img{width:66px;height:66px;border-radius:50%;justify-self:center}h1{margin:0;font-size:23px;line-height:1.25}p{margin:0;color:#ffffffb0}
.dois{display:grid;grid-template-columns:1fr 1fr;gap:12px}button,a.bt{display:block;width:100%;padding:16px;border:1px solid #ffffff30;border-radius:18px;background:#ffffff10;color:#fff;font:600 16px system-ui;cursor:pointer;text-decoration:none}.dois button i{display:block;font-style:normal;font-size:34px;margin-bottom:4px}.forte{background:#d91f2b!important;border-color:#d91f2b!important}
textarea{width:100%;padding:13px;border-radius:14px;border:1px solid #ffffff30;background:#0006;color:#fff;font:15px system-ui;resize:vertical}</style></head><body><main id="m"><p>Carregando…</p></main>
<script>
const m = document.getElementById('m'), token = location.pathname.split('/').pop();
const esc = (t) => String(t || '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const topo = '<img src="/logo-fachada/forza.png" alt="">';
const enviar = (corpo) => fetch('/api/a/' + token, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }).then((r) => r.json());
function obrigado() { m.innerHTML = topo + '<h1>Obrigado por contar</h1><p>Vamos olhar com carinho e falar com você.</p>'; }
function triste() {
  m.innerHTML = topo + '<h1>Poxa, desculpa por isso 😔</h1><p>Não era essa a experiência que a gente queria que você tivesse. Alguém da oficina vai falar com você para resolver.</p><textarea id="t" rows="3" maxlength="400" aria-label="O que aconteceu" placeholder="Se quiser, conte o que aconteceu"></textarea><button class="forte" id="e">Enviar</button>';
  document.getElementById('e').onclick = () => enviar({ comentario: document.getElementById('t').value }).then(obrigado);
}
function google(link) {
  m.innerHTML = topo + '<h1>Que bom saber! 🤩</h1><p>Conta isso no Google? Ajuda muito a oficina.</p><a class="bt forte" rel="noreferrer" href="' + esc(link) + '">Avaliar no Google</a>';
  setTimeout(() => { location.href = link; }, 1800);
}
fetch('/api/a/' + token).then((r) => r.json()).then((d) => {
  if (d.error) { m.innerHTML = topo + '<p>' + esc(d.error) + '</p>'; return; }
  if (d.respondido) { obrigado(); return; }
  m.innerHTML = topo + '<h1>' + esc(d.nome ? d.nome + ', você' : 'Você') + ' gostou do serviço?</h1><p>' + esc(d.oficina) + '</p><div class="dois"><button id="s"><i>👍</i>Gostei</button><button id="n"><i>👎</i>Não gostei</button></div>';
  document.getElementById('s').onclick = () => enviar({ gostou: true }).then((r) => google(r.link));
  document.getElementById('n').onclick = () => enviar({ gostou: false }).then(triste);
});
</script></body></html>`;

const PAGINA_FORM = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Fale com a oficina</title>
<style>*{box-sizing:border-box}body{margin:0;background:radial-gradient(1000px 420px at 50% -100px,#1a2440,transparent 70%),#0a0b0e;color:#f1f4fa;font:16px/1.5 Inter,system-ui,sans-serif;min-height:100vh;display:grid;place-items:start center;padding:22px 16px}
main{width:100%;max-width:440px}.hero{display:flex;gap:14px;align-items:center;margin-bottom:18px}.hero img{width:56px;height:56px;border-radius:16px}h1{font-size:24px;letter-spacing:-.02em;margin:0 0 4px}p{margin:0;color:#a9b3c7}
form{background:#121826;border:1px solid #222c42;border-radius:18px;padding:18px;display:grid;gap:12px;margin-top:16px}label{display:grid;gap:5px;font-size:13px;color:#a9b3c7}
input{font:16px inherit;background:#0d1220;border:1px solid #222c42;border-radius:12px;padding:13px;color:#f1f4fa}input:focus{outline:2px solid #e5313b;border-color:transparent}
button{border:0;border-radius:14px;padding:16px;font:650 16px inherit;cursor:pointer;background:linear-gradient(135deg,#46dd9a,#2cb97c);color:#04170e}small{color:#76809a;text-align:center}.erro{color:#ff6b70}</style></head><body><main>
<div class="hero"><img src="/logo-fachada/forza.png" alt=""><div><b id="of"></b><br><small style="text-align:left">Oficina mecânica</small></div></div>
<h1>Receba um orçamento pelo WhatsApp</h1><p>Preencha e a gente continua a conversa por lá.</p>
<form id="f"><label>Seu nome<input name="nome" required autocomplete="name"></label><label>WhatsApp com DDD<input name="telefone" required inputmode="tel" placeholder="11 91234-5678" autocomplete="tel"></label>
<label>Carro e ano<input name="carro" placeholder="Ex.: Onix 2019"></label><label>O que o carro precisa?<input name="servico" placeholder="Ex.: troca de óleo, barulho no freio"></label>
<button>Continuar no WhatsApp</button><small id="m"></small></form></main>
<script>const cod=location.pathname.split('/').pop();fetch('/api/f/'+cod).then(r=>r.json()).then(j=>{document.getElementById('of').textContent=j.oficina||''});
document.getElementById('f').onsubmit=async e=>{e.preventDefault();const m=document.getElementById('m');m.textContent='Enviando…';m.className='';const d=Object.fromEntries(new FormData(e.target));d.campanha=cod;d.utm=[...new URLSearchParams(location.search)].filter(([k])=>/^(utm_|fbclid|gclid)/.test(k)).map(([k,v])=>k+'='+v).join(' · ');d.pagina=document.referrer;
const r=await fetch('/api/captar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)});const j=await r.json();if(!r.ok){m.textContent=j.error||'Não deu certo.';m.className='erro';return}
location.href=j.whatsapp||'/'};</script></body></html>`;

const PAGINA_ORCAMENTO = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0a0b0e"><title>Orçamento</title>
<style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
:root{--bg:#0a0b0e;--c:#121826;--c2:#182033;--bd:#222c42;--t:#f1f4fa;--t2:#a9b3c7;--t3:#76809a;--or:#e5313b;--ok:#3ecf8e;--er:#ff6b70}
body{margin:0;background:radial-gradient(1200px 500px at 50% -120px,#1a2440 0,transparent 70%),var(--bg);color:var(--t);font:16px/1.5 Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;min-height:100vh;padding-bottom:150px}
main{width:100%;max-width:520px;margin:0 auto;padding:18px 16px}
.hero{display:flex;align-items:center;gap:14px;padding:6px 2px 18px}.hero img{width:56px;height:56px;border-radius:16px;box-shadow:0 8px 24px -6px #e5313b88}
.hero b{display:block;font-size:19px;letter-spacing:-.01em}.hero span{color:var(--t3);font-size:13px}
.titulo{margin:4px 2px 16px}.titulo h1{font-size:26px;line-height:1.15;letter-spacing:-.02em;margin:0 0 6px}.titulo p{margin:0;color:var(--t2)}
.car{display:inline-flex;gap:8px;align-items:center;background:var(--c2);border:1px solid var(--bd);border-radius:99px;padding:5px 12px;font-size:13px;color:var(--t2);margin-top:10px}
.sec{font:600 12px Inter,system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--t3);margin:22px 2px 8px}
.card{background:var(--c);border:1px solid var(--bd);border-radius:18px;overflow:hidden}
.item{display:flex;align-items:center;gap:14px;padding:16px;border-bottom:1px solid var(--bd);cursor:pointer;transition:background .15s}.item:last-child{border-bottom:0}
.item:active{background:var(--c2)}.item .n{flex:1;min-width:0}.item .n b{display:block;font-weight:600}.item .n small{color:var(--t3)}
.item .v{text-align:right;font-variant-numeric:tabular-nums;font-weight:650;white-space:nowrap}.item .v small{display:block;color:var(--t3);font-weight:500;font-size:11.5px}
.item.off .n b,.item.off .v{color:var(--t3)}
.sw{position:relative;width:46px;height:28px;flex:none}.sw input{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;cursor:pointer}
.sw i{position:absolute;inset:0;border-radius:99px;background:#2a3450;transition:.2s}.sw i:after{content:'';position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:.2s}
.sw input:checked+i{background:var(--ok)}.sw input:checked+i:after{transform:translateX(18px)}
.tot{display:flex;justify-content:space-between;align-items:baseline;gap:10px;padding:16px;background:var(--c2)}.tot span{color:var(--t2)}.tot b{font-size:22px;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
.aviso{margin:12px 2px 0;font-size:13px;color:var(--t3)}
.passos{display:grid;gap:12px;padding:16px}.passo{display:flex;gap:12px;align-items:flex-start}.passo i{flex:none;width:26px;height:26px;border-radius:50%;background:#e5313b22;color:var(--or);display:grid;place-items:center;font:700 13px Inter,sans-serif;font-style:normal}
.passo p{margin:0;color:var(--t2);font-size:14.5px}.passo b{color:var(--t)}
.vis{display:grid;grid-template-columns:84px 1fr;gap:12px;padding:14px 16px;border-bottom:1px solid var(--bd)}.vis:last-child{border-bottom:0}.vis.sem{grid-template-columns:1fr}
.vis img{width:84px;height:84px;object-fit:cover;border-radius:12px}.tag{font:700 11px Inter,sans-serif;letter-spacing:.06em}
.rodape{margin:26px 2px 0;color:var(--t3);font-size:13px;display:grid;gap:3px}
.barra{position:fixed;left:0;right:0;bottom:0;background:linear-gradient(180deg,#0a0b0e00,#0a0b0e 28%);padding:28px 16px 16px}.barra div{max-width:520px;margin:0 auto;display:grid;gap:8px}
button{width:100%;border:0;border-radius:14px;padding:16px;font:650 16px Inter,system-ui,sans-serif;cursor:pointer}
.ok{background:linear-gradient(135deg,#46dd9a,#2cb97c);color:#04170e;box-shadow:0 10px 30px -10px #3ecf8e99}.nao{background:transparent;color:var(--t2);padding:10px}
.fim{text-align:center;padding:40px 22px}.fim .bola{width:68px;height:68px;border-radius:50%;background:#3ecf8e22;color:var(--ok);display:grid;place-items:center;font-size:34px;margin:0 auto 16px}.fim b{display:block;font-size:22px;margin-bottom:6px}.fim p{color:var(--t2);margin:0}
.erro{text-align:center;padding:60px 20px;color:var(--er)}
</style></head><body><main id="app"><p style="color:#76809a;text-align:center;padding:60px 0">Carregando…</p></main>
<script>
const t=location.pathname.split('/').pop(),app=document.getElementById('app'),R=v=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
let d;
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function carregar(){const r=await fetch('/api/o/'+t);d=await r.json();if(!r.ok){app.innerHTML='<div class="erro"><b>Link indisponível</b><p>'+esc(d.error||'')+'</p></div>';return}desenhar()}
function desenhar(){
 const marc=d.itens.map(i=>d.status==='pendente'?false:d.status==='aprovado'?!!i.aprovado:false);
 const sit={ok:['TUDO CERTO','#5fe3a6'],atencao:['ATENÇÃO','#fbbf4a'],urgente:['URGENTE','#ff7b80']};
 app.innerHTML='<div class="hero"><img src="/logo-fachada/forza.png" alt=""><div><b>'+esc(d.oficina)+'</b><span>Manutenção e performance</span></div></div>'+
 '<div class="titulo"><h1>Olá, '+esc(d.cliente)+'!<br>Seu orçamento chegou</h1><p>Marque o que você quer fazer. É só tocar em cada serviço.</p>'+(d.carro?'<span class="car">'+esc(d.carro)+'</span>':'')+'</div>'+
 (d.status!=='pendente'?'<div class="card" style="padding:14px 16px;margin-bottom:6px;color:#a9b3c7">Você já respondeu este orçamento. '+(d.fechado?'Ele já foi encerrado, fale com a oficina.':'Se mudou de ideia, ajuste abaixo e confirme de novo.')+'</div>':'')+
 (d.vistoria&&d.vistoria.length?'<div class="sec">O que o mecânico viu no seu carro</div><div class="card">'+d.vistoria.map(i=>'<div class="vis'+(i.foto?'':' sem')+'">'+(i.foto?'<img src="'+i.foto+'" alt="">':'')+'<div><span class="tag" style="color:'+sit[i.situacao][1]+'">'+sit[i.situacao][0]+'</span><div>'+esc(i.texto)+'</div></div></div>').join('')+'</div>':'')+
 '<div class="sec">Serviços</div><div class="card" id="lista">'+d.itens.map((i,k)=>'<label class="item"><span class="sw"><input type="checkbox" data-k="'+k+'"'+(marc[k]?' checked':'')+'><i></i></span><span class="n"><b>'+esc(i.nome)+'</b>'+(i.det?'<small style="display:block;opacity:.7;font-size:12px">'+esc(i.det)+'</small>':'')+(i.foto?'<img src="/api/o/'+t+'/foto/'+k+'" alt="Foto do problema" style="display:block;margin-top:6px;width:96px;height:96px;object-fit:cover;border-radius:10px">':'')+'</span><span class="v">'+R(i.valor)+'</span></label>').join('')+
 '<div class="tot"><span>Total do que você marcou</span><b id="t"></b></div></div>'+
 '<p class="aviso">Estes são os valores exatos de cada serviço. <b>Nada é feito sem o seu ok</b>.</p>'+
 (d.fechado?'':'<div class="barra"><div><button class="ok" id="a">Confirmar o que marquei</button><button class="nao" id="r">Não quero fazer agora</button></div></div>');
 const calc=()=>{let a=0,n=0;app.querySelectorAll('input[type=checkbox]').forEach(c=>{const i=d.itens[c.dataset.k];c.closest('.item').classList.toggle('off',!c.checked);if(c.checked){a+=Math.round(i.valor*100);n++}});document.getElementById('t').textContent=R(a/100);return n};
 app.querySelectorAll('input[type=checkbox]').forEach(c=>c.onchange=calc);calc();
 const enviar=async(ap)=>{const r=await fetch('/api/o/'+t,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({aprovados:ap})});const j=await r.json();
  if(!r.ok){alert(j.error||'Não deu certo.');return}
  app.innerHTML='<div class="hero"><img src="/logo-fachada/forza.png" alt=""><div><b>'+esc(d.oficina)+'</b><span>Manutenção e performance</span></div></div><div class="card fim"><div class="bola">'+(ap.length?'✓':'👍')+'</div><b>'+(ap.length?'Pronto, recebemos!':'Tudo bem!')+'</b><p>'+(ap.length?'A oficina já foi avisada e vai falar com você para marcar o horário.':'Se mudar de ideia, é só voltar a este link.')+'</p></div>'};
 const a=document.getElementById('a'),r=document.getElementById('r');
 if(a)a.onclick=()=>{const ap=[...app.querySelectorAll('input[type=checkbox]')].filter(c=>c.checked).map(c=>+c.dataset.k);if(!ap.length){alert('Marque pelo menos um serviço ou toque em "Não quero fazer agora".');return}enviar(ap)};
 if(r)r.onclick=()=>enviar([]);
}
carregar();
</script></body></html>`;

const PAGINA_VISTORIA = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vistoria</title>
<style>*{box-sizing:border-box}body{margin:0;background:#0b0e13;color:#eceef3;font:16px/1.5 system-ui,Segoe UI,sans-serif;padding:16px 14px;display:grid;place-items:start center}main{width:100%;max-width:480px}
h1{font-size:20px;margin:0}p{margin:2px 0 0;color:#a0a7b5}.card{background:#12161d;border:1px solid #232a38;border-radius:16px;padding:14px;margin-top:14px}
textarea,select{width:100%;background:#1a1f29;color:#eceef3;border:1px solid #2a303d;border-radius:10px;padding:12px;font:inherit;margin-top:8px}
.foto{display:grid;place-items:center;height:130px;border:2px dashed #2a303d;border-radius:12px;color:#a0a7b5;margin-top:8px;overflow:hidden;cursor:pointer}.foto img{width:100%;height:100%;object-fit:cover}
button{width:100%;border:0;border-radius:12px;padding:15px;font:600 16px inherit;background:#e5313b;color:#fff;margin-top:10px;cursor:pointer}
.it{display:grid;grid-template-columns:64px 1fr;gap:12px;padding:10px 0;border-bottom:1px solid #1f2430}.it:last-child{border:0}.it img,.it i{width:64px;height:64px;border-radius:10px;object-fit:cover;background:#1a1f29}
.s{display:inline-block;font-size:12px;padding:1px 9px;border-radius:99px;margin-bottom:3px}.ok{background:#3ecf8e22;color:#5fe3a6}.atencao{background:#f5a52422;color:#fbbf4a}.urgente{background:#f2555a2b;color:#ff7b80}
.erro{color:#ff7b80}</style></head><body><main><h1 id="t">Vistoria</h1><p id="c"></p>
<div class="card"><b>Novo item</b>
<label class="foto" id="f"><span>Toque para tirar a foto</span><input type="file" accept="image/*" capture="environment" id="i" hidden></label>
<textarea id="tx" rows="2" placeholder="O que você encontrou? Ex.: pastilha dianteira no fim"></textarea>
<select id="s"><option value="atencao">Atenção (resolver em breve)</option><option value="urgente">Urgente (risco)</option><option value="ok">Tudo certo</option></select>
<button id="b">Salvar item</button><p class="erro" id="e"></p></div>
<div class="card"><b id="n">Itens</b><div id="l"></div></div></main>
<script>
const t=location.pathname.split('/').pop();let foto='';const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const NOMES={ok:'Tudo certo',atencao:'Atenção',urgente:'Urgente'};
function desenha(d){$('t').textContent=d.oficina+' · Vistoria';$('c').textContent=(d.carro||'Carro')+' · '+d.cliente;$('n').textContent='Itens ('+d.itens.length+')';
 $('l').innerHTML=d.itens.slice().reverse().map(i=>'<div class="it">'+(i.foto?'<img src="'+i.foto+'">':'<i></i>')+'<div><span class="s '+i.situacao+'">'+NOMES[i.situacao]+'</span><div>'+esc(i.texto)+'</div></div></div>').join('')||'<p>Nenhum item ainda.</p>'}
async function carrega(){const r=await fetch('/api/m/'+t);const d=await r.json();if(!r.ok){document.body.innerHTML='<p class="erro" style="padding:30px">Link inválido.</p>';return}desenha(d)}
$('i').onchange=e=>{const f=e.target.files[0];if(!f)return;const im=new Image();im.onload=()=>{const k=Math.min(1,1280/Math.max(im.width,im.height)),c=document.createElement('canvas');c.width=im.width*k;c.height=im.height*k;c.getContext('2d').drawImage(im,0,0,c.width,c.height);foto=c.toDataURL('image/jpeg',.8);$('f').innerHTML='<img src="'+foto+'">'};im.src=URL.createObjectURL(f)};
$('b').onclick=async()=>{$('e').textContent='';const r=await fetch('/api/m/'+t,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({texto:$('tx').value,situacao:$('s').value,foto})});const d=await r.json();
 if(!r.ok){$('e').textContent=d.error||'Não deu certo.';return}foto='';$('tx').value='';$('f').innerHTML='<span>Toque para tirar a foto</span><input type="file" accept="image/*" capture="environment" id="i" hidden>';$('i').onchange=null;desenha(d);location.reload()};
carrega();
</script></body></html>`;

export function registerSdr(app) {
  if (!process.env.NUVEM && credenciais()) app.use(emFila({ exigir: false }));
  usarSdr(recebeu);
  naUnidade(ID_UNIDADE_PRINCIPAL, () => { importar(); etapasDaOficina(); });
  // Fora de uma requisição é preciso dizer qual banco usar.
  // Rotinas automáticas só no PC, que é quem tem o WhatsApp.
  if (!process.env.NUVEM) {
    setInterval(() => naUnidade(ID_UNIDADE_PRINCIPAL, rodarRotinas), 10000).unref();
    ligarPonte({ enviar: (t, x) => sendWhatsAppText(t, x), status: () => naUnidade(ID_UNIDADE_PRINCIPAL, getWhatsAppStatus), publicar: setSetting });
  }

  // Não há senha: recusa qualquer acesso que não venha deste computador.
  const local = (req) => Boolean(process.env.NUVEM) || /^(::ffff:)?127\.|^::1$/.test(req.socket.remoteAddress || '') && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '');
  const rota = (metodo, url, fn) => app[metodo](url, async (req, res) => {
    if (!local(req) || (metodo === 'post' && !req.is('application/json'))) return res.status(403).json({ error: 'Acesso negado.' });
    try { res.json((await fn(req.body || {}, req.params, req)) ?? { ok: true }); } catch (e) { res.status(400).json({ error: e.message }); }
  });
  const existe = (id) => { const l = ler(id); if (!l) throw new Error('Lead não encontrado.'); return l; };
  const texto = (v, max) => String(v ?? '').trim().slice(0, max);

  // ---- Aprovação do orçamento pelo cliente (link público, sem login; o código no link é secreto) ----
  const porToken = (t) => todos().find((l) => l.orcamento?.token && l.orcamento.token === String(t));
  const publico = (fn) => async (req, res) => { try { res.json(await naUnidade(ID_UNIDADE_PRINCIPAL, () => fn(req))); } catch (e) { res.status(400).json({ error: e.message }); } };
  rota('post', '/api/sdr/leads/:id/link', async (b, p) => {
    const l = existe(p.id);
    if (!l.orcamento?.itens?.length) throw new Error('Salve o orçamento antes de gerar o link.');
    l.orcamento.token ||= 'o' + crypto.randomBytes(16).toString('hex');
    l.orcamento.url = `${LINK_BASE}/o/${l.orcamento.token}`;
    if (b.enviar) l.orcamento.enviadoEm = agora();
    gravar(l);
    if (b.enviar) await falar(l, [`${l.nome.split(' ')[0]}, seu orçamento está pronto. Veja e aprove o que quiser por aqui: ${l.orcamento.url}`], { auto: 'orcamento' });
    return { caminho: `/o/${l.orcamento.token}`, url: l.orcamento.url };
  });
  app.get('/api/o/:token', publico((req) => {
    const l = porToken(req.params.token);
    if (!l) throw new Error('Link inválido ou expirado.');
    return { oficina: oficina().nome, cliente: l.nome.split(' ')[0], carro: [l.ficha.carro, l.ficha.ano].filter(Boolean).join(' '), itens: l.orcamento.itens.map((i) => ({ nome: i.nome, det: i.det, foto: i.foto, valor: i.valor, ate: i.ate, aprovado: i.aprovado })), endereco: oficina().endereco, horario: oficina().horario, garantia: oficina().garantia, status: l.orcamento.status, fechado: l.etapa === 'fechado' || (l.etapa === 'oficina' && !(l.orcamento.os && l.orcamento.status === 'pendente')), vistoria: l.vistoria ? resumoVistoria(l).itens : [] };
  }));
  app.post('/api/o/:token', publico(async (req) => {
    const l = porToken(req.params.token);
    if (!l) throw new Error('Link inválido ou expirado.');
    if (l.etapa === 'fechado' || (l.etapa === 'oficina' && !(l.orcamento.os && l.orcamento.status === 'pendente'))) throw new Error('Este orçamento já foi encerrado. Fale com a oficina.');
    const ok = new Set((Array.isArray(req.body?.aprovados) ? req.body.aprovados : []).map(Number));
    l.orcamento.itens = l.orcamento.itens.map((i, k) => ({ ...i, aprovado: ok.has(k) }));
    const qtd = l.orcamento.itens.filter((i) => i.aprovado).length;
    l.orcamento.status = qtd ? 'aprovado' : 'recusado';
    l.orcamento.atualizadoEm = agora();
    l.orcamento.aprovacao = { em: agora(), aparelho: texto(req.headers['user-agent'], 160), ip: req.socket.remoteAddress || '' };
    const aprov = l.orcamento.itens.filter((i) => i.aprovado), total = aprov.reduce((t, i) => t + i.valor, 0);
    // o que ficou de fora vira lembrete futuro
    l.adiados = (l.adiados || []).filter((x) => x.avisado);
    l.orcamento.itens.filter((i) => !i.aprovado).forEach((i) => l.adiados.push({ nome: i.nome, valor: i.valor, em: agora() }));
    const fmt = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    const msg = qtd ? `Aprovei no link do orçamento: ${l.orcamento.itens.filter((i) => i.aprovado).map((i) => i.nome).join(', ')} (${fmt(total)}).` : 'Vi o orçamento e não quero fazer agora.';
    salvarMensagem(l.id, 'client', msg, { origem: 'link-orcamento' });
    gravar(l);
    aoResponderOrcamento();
    // A Bia confirma na conversa que recebeu a resposta.
    const nome = l.nome.split(' ')[0];
    await falar(ler(l.id), [qtd ? `${nome}, recebemos sua aprovação (${fmt(total)}). Já vamos cuidar do seu carro e te aviso aqui quando ficar pronto.` : `${nome}, tudo bem, anotado. Qualquer dúvida sobre o orçamento é só chamar por aqui.`], { auto: 'orcamento' }).catch(() => {});
    return { ok: true, status: l.orcamento.status, total };
  }));
  app.get('/o/:token', (req, res) => {
    enviarPagina(res, PAGINA_ORCAMENTO);
  });

  // ---- Vistoria com fotos (o mecânico usa o celular; o cliente vê junto do orçamento) ----
  const pastaFotos = path.join(PASTA, 'vistorias');
  // Foto de perfil do WhatsApp: baixa uma vez, guarda no disco e tenta de novo depois de 3 dias.
  const pastaPerfil = path.join(PASTA, 'perfil');
  const arqPerfil = (id) => path.join(pastaPerfil, `${String(id).replace(/[^\w-]/g, '')}.jpg`);
  const tentou = new Map();
  const buscarPerfil = async (l) => {
    if (deTeste(l.telefone) || (tentou.get(l.id) || 0) > Date.now() - 6 * 3600e3) return;
    const arq = arqPerfil(l.id);
    if (fs.existsSync(arq) && Date.now() - fs.statSync(arq).mtimeMs < 3 * 864e5) return;
    tentou.set(l.id, Date.now());
    try {
      const url = await fotoDoWhatsApp(l.telefone);
      if (!url) return;
      const r = await fetch(url);
      if (!r.ok) return;
      fs.mkdirSync(pastaPerfil, { recursive: true });
      fs.writeFileSync(arq, Buffer.from(await r.arrayBuffer()));
    } catch { /* sem foto: fica a inicial */ }
  };
  app.get('/api/sdr/foto/:id', (req, res) => {
    if (!local(req)) return res.status(403).end();
    const arq = arqPerfil(req.params.id);
    if (!fs.existsSync(arq)) return res.status(404).end();
    res.set('Cache-Control', 'private, max-age=3600').type('jpeg').send(fs.readFileSync(arq));
  });
  const porVToken = (t) => todos().find((l) => l.vistoria?.token && l.vistoria.token === String(t));
  const arquivoFoto = (l, n) => path.join(pastaFotos, l.id.replace(/[^\w-]/g, ''), `${Number(n)}.jpg`);
  const resumoVistoria = (l) => ({ oficina: oficina().nome, cliente: l.nome.split(' ')[0], carro: [l.ficha.carro, l.ficha.ano].filter(Boolean).join(' '), itens: (l.vistoria?.itens || []).map((i, n) => ({ n, texto: i.texto, situacao: i.situacao, em: i.em, foto: i.foto ? `/api/v/${l.vistoria.token}/foto/${n}` : null })) });
  rota('post', '/api/sdr/leads/:id/vistoria/link', (b, p) => {
    const l = existe(p.id);
    l.vistoria ||= { itens: [] };
    l.vistoria.token ||= 'v' + crypto.randomBytes(16).toString('hex');
    gravar(l);
    return { caminho: `/m/${l.vistoria.token}` };
  });
  rota('post', '/api/sdr/leads/:id/vistoria/orcamento', (b, p) => {
    const l = existe(p.id);
    const novos = (l.vistoria?.itens || []).filter((i) => i.situacao !== 'ok');
    if (!novos.length) throw new Error('A vistoria não tem itens que precisem de conserto.');
    const o = l.orcamento || { itens: [], status: 'pendente', enviadoEm: agora() };
    for (const i of novos) if (!o.itens.some((x) => x.nome === i.texto)) o.itens.push({ nome: i.texto, valor: 0 });
    o.atualizadoEm = agora();
    l.orcamento = o;
    gravar(l);
  });
  // Avaliação: quem gostou vai para o Google; quem não gostou fica com a oficina.
  const porAvaliar = (t) => todos().find((l) => l.avaliar?.token === String(t));
  const linkGoogle = () => config().avaliacao?.link || 'https://www.google.com/maps/search/?api=1&query=FORZA+Motors'; // exemplo até cadastrar o link real
  app.get('/a/:token', (req, res) => enviarPagina(res, PAGINA_AVALIAR));
  app.get('/api/a/:token', publico((req) => {
    if (req.params.token === 'exemplo') return { oficina: oficina().nome, nome: 'Carlos' };
    const l = porAvaliar(req.params.token);
    if (!l) throw new Error('Link inválido.');
    return { oficina: oficina().nome, nome: l.nome === 'Cliente' ? '' : l.nome.split(' ')[0], respondido: l.avaliar.gostou !== undefined };
  }));
  app.post('/api/a/:token', publico((req) => {
    if (req.params.token === 'exemplo') return { link: linkGoogle() };
    const l = porAvaliar(req.params.token);
    if (!l) throw new Error('Link inválido.');
    const comentario = texto(req.body?.comentario, 400);
    if (comentario && l.avaliar.gostou === false) {
      l.avaliar.comentario = comentario;
      l.bloqueio = { ...l.bloqueio, motivo: `Não gostou: ${comentario.slice(0, 140)}` };
    } else if (l.avaliar.gostou === undefined && typeof req.body?.gostou === 'boolean') {
      l.avaliar.gostou = req.body.gostou;
      const h = l.historico?.at(-1);
      if (h) h.nota = req.body.gostou ? 10 : 0;
      if (!req.body.gostou) Object.assign(l, { precisaHumano: true, bloqueio: { tipo: 'nota', motivo: 'Não gostou do serviço', em: agora() } });
    }
    gravar(l);
    return { link: l.avaliar.gostou ? linkGoogle() : '' };
  }));
  app.get('/m/:token', (req, res) => enviarPagina(res, PAGINA_VISTORIA));
  app.get('/api/m/:token', publico((req) => { const l = porVToken(req.params.token); if (!l) throw new Error('Link inválido.'); return resumoVistoria(l); }));
  app.post('/api/m/:token', publico((req) => {
    const l = porVToken(req.params.token);
    if (!l) throw new Error('Link inválido.');
    const texto1 = texto(req.body?.texto, 140);
    if (!texto1) throw new Error('Escreva o que você encontrou.');
    const situacao = ['ok', 'atencao', 'urgente'].includes(req.body?.situacao) ? req.body.situacao : 'atencao';
    if (l.vistoria.itens.length >= 40) throw new Error('Limite de 40 itens por vistoria.');
    const item = { texto: texto1, situacao, em: agora(), foto: false };
    const m = /^data:image\/jpeg;base64,(.+)$/.exec(String(req.body?.foto || ''));
    const n = l.vistoria.itens.length;
    if (m) {
      const buf = Buffer.from(m[1], 'base64');
      if (buf.length > 4e6) throw new Error('Foto muito grande.');
      fs.mkdirSync(path.dirname(arquivoFoto(l, n)), { recursive: true });
      fs.writeFileSync(arquivoFoto(l, n), buf);
      item.foto = true;
    }
    l.vistoria.itens.push(item);
    gravar(l);
    return resumoVistoria(l);
  }));
  app.get('/api/v/:token/foto/:n', (req, res) => naUnidade(ID_UNIDADE_PRINCIPAL, () => {
    const l = porVToken(req.params.token);
    const arq = l && /^\d+$/.test(req.params.n) && l.vistoria.itens[Number(req.params.n)]?.foto ? arquivoFoto(l, req.params.n) : '';
    if (!arq || !fs.existsSync(arq)) return res.status(404).end();
    res.set('Cache-Control', 'private, max-age=3600').type('jpeg').send(fs.readFileSync(arq));
  }));

  // Equipe: quem trabalha na oficina e com que função (o login por senha entra quando o sistema for para a internet).
  const FUNCOES = ['dono', 'atendente', 'mecanico'];
  const equipe = () => getSetting('sdr_equipe') || [{ id: 'eq-dono', nome: 'Dono', funcao: 'dono', telefone: '', ativo: true }];
  const semSenha = (l) => l.map(({ sal, senha, ...p }) => p);
  rota('get', '/api/sdr/equipe', () => semSenha(equipe()));
  rota('post', '/api/sdr/equipe', (b) => {
    let l = equipe();
    if (b.acao === 'remover') {
      const alvo = l.find((m) => m.id === b.id);
      if (alvo?.funcao === 'dono' && l.filter((m) => m.funcao === 'dono' && m.ativo).length < 2) throw new Error('Precisa existir pelo menos um dono ativo.');
      l = l.filter((m) => m.id !== b.id);
    } else {
      if (!FUNCOES.includes(b.funcao)) throw new Error('Função inválida.');
      const nome = texto(b.nome, 60);
      if (!nome) throw new Error('Informe o nome.');
      const antes = l.find((m) => m.id === b.id);
      const usuario = texto(b.usuario ?? antes?.usuario, 30).toLowerCase();
      if (usuario && !/^[a-z0-9._-]{3,30}$/.test(usuario)) throw new Error('Usuário: de 3 a 30 letras ou números, sem espaço.');
      if (usuario && (usuario === 'admin' || l.some((m) => m.id !== b.id && m.usuario === usuario))) throw new Error('Esse usuário já existe.');
      const senha = String(b.novaSenha || '');
      if (senha && senha.length < 4) throw new Error('A senha precisa de pelo menos 4 caracteres.');
      if (usuario && !senha && !antes?.senha) throw new Error('Crie uma senha para esse usuário.');
      const abas = (Array.isArray(b.abas) ? b.abas : antes?.abas || []).filter((t) => TELAS.includes(t));
      if (usuario && !abas.length) throw new Error('Marque pelo menos uma tela.');
      const dados = { nome, funcao: b.funcao, telefone: texto(b.telefone, 20), ativo: b.ativo !== false, usuario, abas, ...(senha ? cifrar(senha) : antes?.senha ? { sal: antes.sal, senha: antes.senha } : {}) };
      if (antes) l = l.map((m) => (m === antes ? { id: m.id, ...dados } : m));
      else l = [...l, { id: `eq-${Date.now().toString(36)}`, ...dados }];
    }
    setSetting('sdr_equipe', l);
    return semSenha(l);
  });

  rota('get', '/api/sdr/whatsapp', () => getWhatsAppStatus());
  rota('post', '/api/sdr/whatsapp/conectar', () => connectWhatsApp());
  rota('post', '/api/sdr/whatsapp/codigo', async (b) => ({ codigo: await codigoWhatsApp(texto(b.telefone, 20)) }));
  rota('post', '/api/sdr/whatsapp/desconectar', () => disconnectWhatsApp(false));

  // Pátio e elevadores (teste). Os primeiros carros são de exemplo.
  const TIPOS = ['hatch', 'sedan', 'suv', 'picape', 'van'];
  const carro = (id, nome, servico, mecanico, minutos, situacao = 'servico', tipo) => ({ tipo, id, carro: nome, servico, mecanico, entrada: Date.now() - minutos * 60e3, situacao });
  const patio = () => { const p = lerPatio(); if (p.alinhamento === undefined) p.alinhamento = null; return p; };
  const lerPatio = () => getSetting('sdr_patio') || {
    elevadores: [carro('ex1', 'Onix 2020', 'Troca de óleo', 'João', 80), carro('ex2', 'Corolla 2015', 'Freios', 'Marcos', 140, 'aprovacao'), null],
    patio: [carro('ex4', 'Compass 2021', 'Arrefecimento', '', 25), carro('ex5', 'Hilux 2019', 'Revisão', '', 10)],
  };
  rota('get', '/api/sdr/patio', () => { const p = patio(); if (!getSetting('sdr_patio')) setSetting('sdr_patio', p); return p; });
  rota('post', '/api/sdr/patio', (b) => {
    const p = patio();
    const alin = b.elevador === 'alinhamento';
    const c = alin ? p.alinhamento : p.elevadores[b.elevador];
    if (b.acao === 'chegada') {
      if (!texto(b.carro, 40)) throw new Error('Informe o carro.');
      p.patio.push(carro(uid('car'), texto(b.carro, 40), texto(b.servico, 60) || 'A avaliar', texto(b.mecanico, 30), 0, 'servico', TIPOS.includes(b.tipo) ? b.tipo : undefined));
    } else if (b.acao === 'subir') {
      const paraAlin = b.destino === 'alinhamento';
      const i = paraAlin ? (p.alinhamento ? -1 : 0) : p.elevadores.findIndex((x) => !x), j = p.patio.findIndex((x) => x.id === b.id);
      if (i < 0 || j < 0) throw new Error(paraAlin ? 'O alinhamento está ocupado ou o carro já saiu do pátio.' : 'Não há elevador livre ou o carro já saiu do pátio.');
      const novo = { ...p.patio.splice(j, 1)[0], entrada: Date.now() };
      if (paraAlin) p.alinhamento = novo; else p.elevadores[i] = novo;
    } else if (b.acao === 'baixa' && c) { if (alin) p.alinhamento = null; else p.elevadores[b.elevador] = null; }
    else if (b.acao === 'situacao' && c && ['servico', 'aprovacao', 'peca'].includes(b.situacao)) c.situacao = b.situacao;
    else if (b.acao === 'quantidade') {
      const n = Math.round(Number(b.total));
      if (!(n >= 1 && n <= 12)) throw new Error('Use de 1 a 12 elevadores.');
      if (p.elevadores.slice(n).some(Boolean)) throw new Error('Dê baixa nos elevadores que vão sair antes de reduzir.');
      p.elevadores = Array.from({ length: n }, (_, i) => p.elevadores[i] || null);
    } else throw new Error('Ação inválida.');
    setSetting('sdr_patio', p);
    return p;
  });

  // Estoque: a tela fica em Configurações e o orçamento puxa os preços daqui.
  const ESTOQUE_LIGADO = true;
  // Estoque de peças e insumos. A lista inicial é de exemplo.
  const num = (v) => Math.max(0, Number(String(v ?? '').replace(',', '.')) || 0);
  const variacao = (v) => ({ id: v.id || uid('var'), nome: texto(v.nome, 40) || 'Único', qtd: Math.round(num(v.qtd)), min: Math.round(num(v.min)), preco: num(v.preco), promo: num(v.promo) });
  const exemplo = () => [
    ['Óleo 5W30 sintético BMW LL-01', 'Óleos e fluidos', ['motor', 'sintético', 'LL-01'], [['1 L', 24, 8, 74.9], ['4 L', 6, 3, 279.9]]],
    ['Óleo de câmbio automático ATF', 'Óleos e fluidos', ['câmbio', 'ATF'], [['1 L', 3, 4, 119.9]]],
    ['Fluido de freio DOT 4', 'Óleos e fluidos', ['freio'], [['500 ml', 11, 4, 39.9]]],
    ['Lâmpada de farol', 'Lâmpadas', ['elétrica', 'farol'], [['H7', 14, 6, 34.9], ['H4', 2, 6, 32.9], ['D1S xenon', 0, 2, 289.9]]],
    ['Pneu Run Flat', 'Pneus', ['roda', 'run flat'], [['205/55 R16', 8, 4, 689], ['225/45 R17', 4, 4, 829], ['245/40 R18', 0, 4, 1049]]],
    ['Filtro de óleo', 'Filtros', ['motor', 'revisão'], [['Série 1 e 3', 9, 4, 69.9], ['X1 e X3', 5, 4, 79.9]]],
    ['Filtro de ar-condicionado', 'Filtros', ['cabine'], [['Carvão ativado', 7, 3, 119]]],
    ['Pastilha de freio', 'Freios', ['freio', 'segurança'], [['Dianteira', 6, 3, 349], ['Traseira', 1, 3, 299]]],
    ['Bateria AGM', 'Elétrica', ['start-stop'], [['70 Ah', 3, 2, 899], ['90 Ah', 1, 2, 1150]]],
    ['Palheta silicone', 'Acessórios', ['limpador'], [['Par', 10, 4, 129.9]]],
  ].map(([nome, categoria, tags, vs], i) => ({ id: 'p' + i, nome, categoria, tags, foto: '', criado: Date.now() - i * 864e5, variacoes: vs.map(([n, qtd, min, preco], j) => ({ id: `p${i}v${j}`, nome: n, qtd, min, preco, promo: 0 })) }));
  const estoque = () => getSetting('sdr_estoque') || exemplo();
  const produto = (b) => {
    const nome = texto(b.nome, 80);
    if (!nome) throw new Error('Informe o nome do produto.');
    return {
      id: b.id || uid('prd'), nome, categoria: texto(b.categoria, 40) || 'Outros',
      tags: (Array.isArray(b.tags) ? b.tags : []).map((t) => texto(t, 24)).filter(Boolean).slice(0, 8),
      foto: /^data:image\/(jpeg|png|webp);base64,/.test(b.foto || '') && b.foto.length < 200000 ? b.foto : '',
      criado: Number(b.criado) || Date.now(),
      variacoes: (b.variacoes?.length ? b.variacoes : [{}]).slice(0, 30).map(variacao),
    };
  };
  if (ESTOQUE_LIGADO) rota('get', '/api/sdr/estoque', () => estoque());
  if (ESTOQUE_LIGADO) rota('post', '/api/sdr/estoque', (b) => {
    let l = estoque();
    if (b.acao === 'salvar') {
      const p = produto(b.produto || {});
      l = l.some((x) => x.id === p.id) ? l.map((x) => (x.id === p.id ? p : x)) : [p, ...l];
    } else if (b.acao === 'variacao') {
      const p = l.find((x) => x.id === b.id), i = p ? p.variacoes.findIndex((v) => v.id === b.variacao) : -1;
      if (i < 0 || !['qtd', 'preco', 'promo'].includes(b.campo)) throw new Error('Item não encontrado.');
      p.variacoes[i] = variacao({ ...p.variacoes[i], [b.campo]: b.valor });
    } else if (b.acao === 'excluir') l = l.filter((x) => !(b.ids || []).includes(x.id));
    else if (b.acao === 'importar') {
      const novos = (b.produtos || []).slice(0, 500).map(produto);
      const chaveNome = (p) => p.nome.toLowerCase();
      const nomes = new Set(novos.map(chaveNome));
      l = [...novos, ...l.filter((p) => !nomes.has(chaveNome(p)))];
    } else throw new Error('Ação inválida.');
    setSetting('sdr_estoque', l);
    return l;
  });

  const os_ = registrarOS({ app, rota, local, getSetting, setSetting, uid, texto, existe, ler, gravar, todos, criarContato, falar, agora, oficina, config, estoque: ESTOQUE_LIGADO ? estoque : () => [], patio, carroPatio: carro, pasta: path.join(PASTA, 'os'), base: LINK_BASE });
  aoResponderOrcamento = os_.sincronizar;

  rota('get', '/api/sdr/estado', (_b, _p, req) => {
    const cfg = config();
    const eu = req.eu || { id: 'dono', nome: 'Dono', abas: TELAS };
    const tudo = {
      oficina: oficina(), config: cfg, origens: ORIGENS, modelos: MODELOS.map((m) => ({ id: m.id, auto: m.auto, titulo: m.titulo, cat: m.cat, quando: m.quando, padrao: m.texto, texto: cfg.modelos?.[m.id] ?? m.texto })), temChave: !!chave(), ultimoErro,
      agora: agora(), aberto: dentroDoHorario(agora(), cfg), livres: horariosLivres().slice(0, 8),
      leads: todos().map((l) => ({ ...l, temFoto: (void buscarPerfil(l), fs.existsSync(arqPerfil(l.id))), digitando: ocupado.has(l.id), teste: deTeste(l.telefone), proximas: agendadas(l, agora(), cfg), reativarEm: l.bloqueio ? null : !['agendado', 'oficina', 'perdido'].includes(l.etapa) && l.historico?.length && !l.historico.at(-1).reativado ? quandoReativar(l.historico.at(-1), cfg) : null })),
    };
    // Sem a tela de conversas, a pessoa não recebe mensagens nem telefone dos clientes.
    const leads = eu.abas.includes('conversas') ? tudo.leads : tudo.leads.map((l) => ({ ...l, mensagens: [], telefone: '' }));
    return { ...tudo, leads, eu };
  });

  rota('post', '/api/sdr/leads', (b) => {
    const id = criarContato(texto(b.nome, 60), '');
    gravar({ ...novaFicha(), id, nome: texto(b.nome, 60) || 'Cliente', origem: ORIGENS.includes(b.origem) ? b.origem : SEM_ORIGEM, anuncio: texto(b.anuncio, 80) });
    return { id };
  });

  rota('post', '/api/sdr/base', (b) => {
    const data = new Date(b.data + 'T12:00').getTime();
    const nome = texto(b.nome, 60), servico = texto(b.servico, 100), tel = texto(b.telefone, 20).replace(/\D/g, '');
    if (!nome || !servico || !data || data > agora()) throw new Error('Preencha nome, serviço e uma data que já passou.');
    if (tel && (tel.length < 10 || tel.length > 13)) throw new Error('Telefone com DDD, só números.');
    const id = criarContato(nome, tel && tel.length <= 11 ? '55' + tel : tel);
    const l = ler(id) || { ...novaFicha(), id, nome, mensagens: [] };
    l.ficha.carro = texto(b.carro, 60);
    l.ficha.servico = servico;
    l.etapa = 'fechado';
    (l.historico ||= []).push({ servico, data });
    gravar(l);
  });

  rota('post', '/api/sdr/leads/:id/cliente', async (b, p) => {
    const l = existe(p.id);
    if (!texto(b.texto, 1000)) throw new Error('Mensagem vazia.');
    if (!l.teste && !deTeste(l.telefone)) throw new Error('Só dá para simular o cliente em contato de teste.');
    salvarMensagem(l.id, 'client', texto(b.texto, 1000));
    marcarPendente(l.id);
    const atual = ler(l.id);
    if (!ocupado.has(l.id) && acaoDe(atual, config())?.tipo === 'responder') await executar(l.id, { tipo: 'responder' });
    if (ultimoErro) throw new Error(ultimoErro);
  });

  rota('post', '/api/sdr/leads/:id/enviar', async (b, p) => {
    const l = existe(p.id);
    if (!texto(b.texto, 1000)) throw new Error('Mensagem vazia.');
    let envio = {};
    if (!deTeste(l.telefone)) {
      const r = await sendWhatsAppText(l.telefone, texto(b.texto, 1000), { typing: false });
      if (!r.sentViaWhatsApp) throw new Error(r.reason || 'WhatsApp desconectado.');
      envio = { sent: true, waId: r.waId };
    }
    salvarMensagem(l.id, 'human', texto(b.texto, 1000), envio);
    pauseAutomation(l.id, 12);
    gravar({ ...ler(l.id), pendente: false });
  });

  rota('post', '/api/sdr/leads/:id/bloqueio', (b, p) => {
    const l = existe(p.id);
    if (b.liberar) delete l.bloqueio;
    else l.bloqueio = { tipo: 'manual', motivo: texto(b.motivo, 160) || 'A oficina preferiu não chamar', em: agora() };
    gravar(l);
  });
  rota('post', '/api/sdr/leads/:id/assumir', (b, p) => {
    const l = existe(p.id);
    if (l.pausado) { resumeAutomation(l.id); l.precisaHumano = false; } else pauseAutomation(l.id, 720);
    gravar(l);
  });

  rota('post', '/api/sdr/leads/:id/dados', (b, p) => {
    const l = existe(p.id);
    if (b.etapa !== undefined) {
      if (!ETAPAS.includes(b.etapa)) throw new Error('Etapa inválida.');
      if (b.etapa === 'fechado' && l.etapa !== 'fechado') l.fechadoEm = agora();
      if (b.etapa === 'fechado' && l.etapa !== 'fechado') (l.historico ||= []).push({ servico: l.ficha.servico || l.ficha.problema || 'Serviço', data: agora() });
      if (b.etapa === 'perdido') { l.agendamento = null; l.motivo = texto(b.motivo, 120); }
      l.etapa = b.etapa;
    }
    if (ORIGENS.includes(b.origem)) l.origem = b.origem;
    if (b.agendamento !== undefined) {
      if (b.agendamento === null) { l.agendamento = null; if (l.etapa === 'agendado') l.etapa = 'atendimento'; }
      else {
        validarHorario(String(b.agendamento), l);
        if (l.agendamento && l.agendamento !== b.agendamento) l.remarcou = true;
        l.agendamento = b.agendamento; l.agendadoEm = agora();
        if (!['oficina', 'fechado'].includes(l.etapa)) l.etapa = 'agendado';
      }
    }
    if (b.ficha && typeof b.ficha === 'object') for (const k of ['carro', 'ano', 'problema', 'servico', 'urgencia']) if (b.ficha[k] !== undefined) l.ficha[k] = texto(b.ficha[k], 120);
    if (b.orcamento) {
      const m2 = (v) => Math.max(0, Math.round(Number(v) * 100) / 100 || 0);
      const itens = (Array.isArray(b.orcamento.itens) ? b.orcamento.itens : []).slice(0, 20).map((i) => ({ nome: texto(i.nome, 80), valor: m2(i.valor), ...(typeof i.aprovado === 'boolean' ? { aprovado: i.aprovado } : {}) })).filter((i) => i.nome);
      const status = ['pendente', 'aprovado', 'recusado'].includes(b.orcamento.status) ? b.orcamento.status : 'pendente';
      const antes = l.orcamento;
      l.orcamento = { ...antes, itens: itens.map((i) => ({ ...antes?.itens?.find((x) => x.nome === i.nome), ...i })), status, enviadoEm: antes?.enviadoEm || agora(), atualizadoEm: agora() };
    }
    if (b.orcamento === null) delete l.orcamento;
    gravar(l);
  });

  rota('post', '/api/sdr/leads/:id/apagar', (b, p) => {
    existe(p.id);
    const ordens = getSetting('sdr_os') || [], fora = new Set(ordens.filter((o) => o.leadId === p.id).map((o) => o.id));
    if (fora.size) {
      setSetting('sdr_os', ordens.filter((o) => !fora.has(o.id)));
      const pt = getSetting('sdr_patio');
      if (pt) setSetting('sdr_patio', { ...pt, patio: pt.patio.filter((c) => !fora.has(c.id)), elevadores: pt.elevadores.map((c) => (fora.has(c?.id) ? null : c)), alinhamento: fora.has(pt.alinhamento?.id) ? null : pt.alinhamento });
    }
    db.prepare('DELETE FROM sdr_leads WHERE contact_id = ?').run(p.id);
    db.prepare('DELETE FROM messages WHERE contact_id = ?').run(p.id);
    db.prepare('DELETE FROM contacts WHERE id = ?').run(p.id);
  });

  rota('post', '/api/sdr/relogio', (b) => {
    const min = Number(b.minutos);
    if (min > 0 && config().whatsapp) throw new Error('Desligue a IA no WhatsApp antes de mexer no relógio de teste.');
    setSetting('sdr_adiantado', min > 0 ? adiantado() + min * 60e3 : 0);
    rodarRotinas();
  });

  rota('post', '/api/sdr/config', (b) => {
    const atual = config();
    const n = (v, min, max) => { const x = Number(v); if (!Number.isFinite(x) || x < min || x > max) throw new Error('Valor inválido: ' + v); return x; };
    const abre = n(b.abre ?? atual.abre, 0, 23), fecha = n(b.fecha ?? atual.fecha, 1, 24);
    if (abre >= fecha) throw new Error('A hora de abrir precisa ser menor que a de fechar.');
    const whatsapp = Boolean(b.whatsapp ?? atual.whatsapp);
    if (whatsapp) setSetting('sdr_adiantado', 0);
    setSetting('sdr_config', {
      abre, fecha, whatsapp,
      followups: (b.followups ?? atual.followups).slice(0, 4).map((v) => n(v, 1, 525600)),
      reativacao: Object.fromEntries(Object.keys(PADRAO.reativacao).map((k) => [k, n(b.reativacao?.[k] ?? atual.reativacao[k], 1, 120)])),
      adiado: n(b.adiado ?? atual.adiado, 1, 365),
      meta: n(b.meta ?? atual.meta ?? 0, 0, 100000000),
      avaliacao: { link: texto(b.avaliacao?.link ?? atual.avaliacao?.link ?? '', 300), horas: n(b.avaliacao?.horas ?? atual.avaliacao?.horas ?? 24, 1, 720) },
      modelos: Object.fromEntries(MODELOS.map((m) => [m.id, texto(b.modelos?.[m.id] ?? atual.modelos?.[m.id] ?? m.texto, 900) || m.texto])),
      numero: texto(b.numero ?? atual.numero ?? '', 20).replace(/\D/g, ''),
    });
  });

  const guiaInfo = () => {
    const t = String(getSetting('sdr_guia_md') || '').trim(), modo = t ? (getSetting('sdr_guia_modo') === 'texto' ? 'texto' : 'form') : 'padrao';
    return { modo, form: normalizarGuia(getSetting('sdr_guia_form') || {}), texto: t || GUIA_PADRAO, personalizado: Boolean(t) };
  };
  rota('get', '/api/sdr/guia', () => guiaInfo());
  rota('post', '/api/sdr/guia', (b) => {
    if (b.form) { // formulário: o sistema escreve o texto
      const f = normalizarGuia(b.form), md = montarGuia(f, oficina());
      setSetting('sdr_guia_form', f); setSetting('sdr_guia_md', md); setSetting('sdr_guia_modo', 'form');
      return guiaInfo();
    }
    const t = String(b.texto ?? '').trim();
    if (t.length > 40000) throw new Error('Texto muito grande (máximo 40 mil caracteres).');
    if (t && t.length < 200) throw new Error('Texto muito curto para orientar a Bia. Cole as regras completas ou use "Restaurar padrão".');
    setSetting('sdr_guia_md', t); setSetting('sdr_guia_modo', t ? 'texto' : '');
    return guiaInfo();
  });
  // Teste: mostra como a Bia responderia a perguntas comuns com as regras em edição (nada é salvo nem enviado).
  rota('post', '/api/sdr/guia/testar', async (b) => {
    if (!chave()) throw new Error('Falta a chave do Gemini para o teste.');
    const guia = b.form ? montarGuia(normalizarGuia(b.form), oficina()) : texto(b.texto, 40000) || undefined;
    const perguntas = ['Oi, quanto custa uma troca de óleo?', 'Vocês garantem que fica pronto hoje?', 'Tá caro, vi mais barato em outro lugar', 'Você é um robô?'];
    const respostas = await Promise.all(perguntas.map(async (q) => {
      const lead = { ...novaFicha(), id: 'teste-regras', nome: 'Cliente', mensagens: [{ de: 'cliente', texto: q, em: agora() }] };
      try { const r = await pensar({ agora: agora(), chave: chave(), oficina: oficina(), lead, followup: 0, horarios: horariosLivres('teste-regras'), agendado: null, guia }); return { pergunta: q, respostas: r.mensagens, acao: r.acao }; }
      catch (e) { return { pergunta: q, respostas: [], erro: e.message }; }
    }));
    return { testes: respostas };
  });
  // ---- Origem dos leads: campanhas com código, link do WhatsApp e formulário ----
  const campanhas = () => getSetting('sdr_campanhas') || [];
  const numeroWa = () => config().numero || String(getWhatsAppStatus()?.connectedUser?.id || '').replace(/[:@].*$/, '').replace(/\D/g, '');
  rota('get', '/api/sdr/campanhas', () => ({ lista: campanhas(), numero: numeroWa() }));
  rota('post', '/api/sdr/campanhas', (b) => {
    const l = campanhas();
    if (b.acao === 'remover') { setSetting('sdr_campanhas', l.filter((x) => x.id !== b.id)); return { lista: campanhas(), numero: numeroWa() }; }
    const nome = texto(b.nome, 60);
    if (!nome) throw new Error('Dê um nome para a campanha.');
    if (l.length >= 60) throw new Error('Limite de 60 campanhas.');
    let codigo; do { codigo = Math.random().toString(36).slice(2, 6).toUpperCase(); } while (l.some((x) => x.codigo === codigo) || codigo.length < 4);
    l.push({ id: uid('cmp'), nome, canal: ORIGENS.includes(b.canal) ? b.canal : ORIGENS[0], codigo, texto: texto(b.texto, 140) || 'Oi! Vim pelo anúncio e quero um orçamento', criadoEm: agora() });
    setSetting('sdr_campanhas', l);
    return { lista: campanhas(), numero: numeroWa() };
  });
  // Formulário (página própria ou de fora): cria o lead e devolve o link do WhatsApp para continuar a conversa.
  const cors = (res) => res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' });
  app.options('/api/captar', (req, res) => cors(res).sendStatus(204));
  app.post('/api/captar', (req, res) => cors(res) && publico((rq) => {
    const b = rq.body || {};
    const nome = texto(b.nome, 60), tel = texto(b.telefone, 20).replace(/\D/g, '');
    if (!nome) throw new Error('Informe seu nome.');
    if (tel.length < 10 || tel.length > 13) throw new Error('Informe o WhatsApp com DDD.');
    const camp = campanhas().find((x) => x.codigo === String(b.campanha || '').toUpperCase());
    const id = criarContato(nome, tel.length <= 11 ? '55' + tel : tel);
    if (!ler(id)) {
      const f = { ...novaFicha(), id, nome, origem: camp?.canal === 'Landing page' ? 'Formulário' : (camp?.canal || ORIGENS[5]), anuncio: camp?.nome || '' };
      f.ficha = { ...f.ficha, carro: texto(b.carro, 60), servico: texto(b.servico, 100) };
      f.rastro = { porta: 'Formulário do site', em: agora(), codigo: camp?.codigo || '', campanha: camp?.nome || '', utm: texto(b.utm, 300), link: texto(b.pagina, 300) };
      gravar(f);
    }
    salvarMensagem(id, 'client', `Preenchi o formulário${camp ? ` (${camp.nome})` : ''}${b.servico ? `: ${texto(b.servico, 100)}` : ''}${b.carro ? ` · ${texto(b.carro, 60)}` : ''}`, { origem: 'formulario' });
    const num = numeroWa();
    return { ok: true, whatsapp: num ? `https://wa.me/${num}?text=${encodeURIComponent(`Oi! Acabei de preencher o formulário${b.servico ? ` sobre ${texto(b.servico, 60)}` : ''}`)}` : '' };
  })(req, res));
  app.get('/api/f/:cod', publico(() => ({ oficina: oficina().nome })));
  app.get('/f/:cod', (req, res) => enviarPagina(res, PAGINA_FORM));
  rota('post', '/api/sdr/oficina', (b) => {
    const o = oficina();
    for (const k of ['nome', 'atendente', 'endereco', 'horario', 'pagamento', 'garantia', 'regras']) if (b[k] !== undefined) o[k] = texto(b[k], 500);
    if (!o.nome || !o.atendente || !o.endereco) throw new Error('Nome, atendente e endereço são obrigatórios.');
    if (Array.isArray(b.servicos)) o.servicos = b.servicos.slice(0, 80).filter((s) => texto(s.nome, 80)).map((s) => ({ nome: texto(s.nome, 80), preco: texto(s.preco, 120), tempo: texto(s.tempo, 40), explicar: texto(s.explicar, 300) }));
    if (b.opcoes) o.opcoes = b.opcoes;
    setSetting('sdr_oficina', o);
  });
}
