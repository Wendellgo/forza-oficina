import { MODELO_PADRAO, linhas } from './modelos.mjs';
// Regras automáticas. Funções puras: recebem o lead e a hora, dizem o que fazer.
// De onde veio: só quando a própria mensagem diz. Sem prova, ninguém chuta.
export function origemPelaMensagem(t = '') {
  if (/\ban[úu]ncios?\b|\bvim (pelo|do|pela|da) (meta|facebook)\b/i.test(t)) return 'Anúncio Facebook/Instagram';
  if (/\bgoogle\b|\b(vim|vi) (pelo|no|do) (seu |o )?site\b/i.test(t)) return 'Google';
  if (/\b(link (da|na) bio|pela bio|na bio|da bio)\b|\bvim (pelo|do) instagram\b/i.test(t)) return 'Link da bio';
  return '';
}

export const PADRAO = {
  abre: 7, fecha: 22,
  adiado: 30, // dias até lembrar do serviço que o cliente deixou para depois
  avaliacao: { link: '', horas: 24 }, // pede avaliação depois da venda, se houver link
  meta: 0, // meta de faturamento do mês (R$); 0 = sem meta
  followups: [30, 1440, 4320, 10080], // minutos depois da última mensagem sem resposta
  reativacao: { óleo: 6, câmbio: 24, alinhamento: 6, balanceamento: 6, filtro: 12, freio: 12, pastilha: 12, arrefecimento: 12, 'ar-condicionado': 12, correia: 48, bateria: 24, revisão: 6, outros: 12 },
};

export const dentroDoHorario = (agora, cfg) => { const h = new Date(agora).getHours(); return h >= cfg.abre && h < cfg.fecha; };

export function mesesPara(servico, cfg) {
  const s = String(servico || '').toLowerCase();
  // câmbio antes de óleo: "óleo do câmbio" tem prazo próprio
  const chave = ['câmbio', ...Object.keys(cfg.reativacao)].find((k) => k !== 'outros' && s.includes(k) && k in cfg.reativacao);
  return cfg.reativacao[chave || 'outros'];
}

export function quandoReativar(item, cfg) {
  if (item.retornoEm) return item.retornoEm;
  const d = new Date(item.data);
  d.setMonth(d.getMonth() + mesesPara(item.servico, cfg));
  return d.getTime();
}

const hora = (id) => new Date(id).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const primeiroNome = (l) => (l.nome && l.nome !== 'Cliente' ? l.nome.split(' ')[0] : '');
const carroDe = (l) => (l.ficha.carro ? `o ${l.ficha.carro}` : 'o seu carro');
// Monta as mensagens a partir do modelo (o da oficina, ou o padrão do sistema).
const modelo = (id, lead, cfg, extra = {}) => linhas(cfg.modelos?.[id] ?? MODELO_PADRAO[id], { nome: primeiroNome(lead), carro: carroDe(lead), carro_de: 'd' + carroDe(lead), oficina: cfg._of?.nome || '', endereco: cfg._of?.endereco || '', horario: cfg._of?.horario || '', link: cfg.avaliacao?.link || '', ...extra });

// Cliente bloqueado (reclamou, deu nota baixa ou a oficina não quer chamar) não recebe mensagem de venda.
const VENDA = ['cobranca', 'campanha', 'adiado', 'reativacao', 'avaliacao', 'followup', 'pesquisa', 'aniversario'];
const RECLAMA = /(p[ée]ssim|horr[íi]vel|n[ãa]o gostei|mal feito|mal[- ]?feito|servi[çc]o ruim|muito ruim|problema voltou|voltou (o|com o) (problema|barulho)|continua (com )?(o |a )?(mesm[oa]|problema|barulho|vazando)|estragaram|arranharam|amassaram|me enganaram|absurdo|reclama[çc][ãa]o|procon|decepcionad)/i;
export const pareceReclamacao = (texto) => RECLAMA.test(String(texto || ''));

export function proximaAcao(lead, agora, cfg) {
  const a = acaoDoLead(lead, agora, cfg);
  return a && lead.bloqueio && VENDA.includes(a.tipo) ? null : a;
}

function acaoDoLead(lead, agora, cfg) {
  if (lead.pausado || !dentroDoHorario(agora, cfg)) return null;
  if (lead.pendente) {
    // Resposta da pesquisa de satisfação: só um número de 0 a 10.
    const h = lead.historico?.at(-1);
    const n = h?.pesquisa && h.nota === undefined && /^\s*(?:nota\s*)?(10|\d)\s*[!.]*\s*$/i.exec(lead.mensagens.at(-1)?.texto || '')?.[1];
    if (n !== undefined && n !== false && n !== null) {
      const nota = Number(n);
      const baloes = nota >= 9 ? [`Que bom! Obrigada pela nota ${nota} 😊`, ...(cfg.avaliacao?.link ? [`Se puder deixar isso no Google, ajuda muito: ${cfg.avaliacao.link}`] : [])]
        : nota <= 6 ? ['Poxa, desculpa por isso.', 'Vou pedir pra alguém da oficina falar com você.'] : ['Obrigada pela nota! O que a gente pode melhorar na próxima?'];
      return { tipo: 'nota', nota, textos: [baloes.join('\n')] };
    }
    return { tipo: 'responder' };
  }
  if (lead.naoContatar) return null;

  // No máximo uma mensagem de venda por semana para o mesmo cliente (lembrete, campanha ou retorno).
  const descansou = !lead.mensagens.some((m) => ['adiado', 'campanha', 'reativacao'].includes(m.auto) && agora - m.em < 7 * 86400e3);
  const nome = primeiroNome(lead), ola = nome ? `${nome}, ` : '';
  // Orçamento parado: lembra depois de 1 dia e de 3 dias.
  const orc = lead.orcamento, feitas = orc?.cobrancas || 0;
  if (orc?.status === 'pendente' && orc.url && lead.etapa !== 'fechado' && feitas < 2 && agora - orc.enviadoEm >= [24, 72][feitas] * 3600e3) {
    return { tipo: 'cobranca', textos: [`${ola}${feitas ? 'seu orçamento ainda tá aqui, caso queira dar uma olhada antes de fechar' : 'ficou alguma dúvida no orçamento? Posso te explicar item por item'}: ${orc.url}`] };
  }
  const ultimo = lead.historico?.at(-1);
  if (lead.etapa === 'fechado' && ultimo?.os && !ultimo.pesquisa && lead.fechadoEm && agora - lead.fechadoEm >= 24 * 3600e3) {
    const textos = modelo('pesquisa', lead, cfg, { link: '{avaliar}', servico: String(ultimo.servico || 'um serviço').toLowerCase() });
    // Sem o link a avaliação não funciona: se apagaram do texto, vai junto.
    if (!textos.some((x) => x.includes('{avaliar}'))) textos[0] = `${textos[0] || ''}\n{avaliar}`;
    return { tipo: 'pesquisa', textos };
  }
  if (descansou && lead.campanha && !lead.campanha.enviada && !['agendado', 'oficina'].includes(lead.etapa)) return { tipo: 'campanha', textos: [lead.campanha.texto] };

  // Aniversário (cadastrado como dia/mês): uma vez por ano.
  const hj = new Date(agora);
  if (hj.getHours() >= 9 && hj.getHours() < 20 && lead.aniversario === `${String(hj.getDate()).padStart(2, '0')}/${String(hj.getMonth() + 1).padStart(2, '0')}` && lead.niverAno !== hj.getFullYear()) { // parabéns não sai de madrugada
    return { tipo: 'aniversario', textos: modelo('aniversario', lead, cfg, { validade: new Date(agora + 30 * 86400e3).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) }) };
  }

  // Serviço que o cliente deixou para depois no orçamento.
  const adiado = descansou && !['agendado', 'oficina'].includes(lead.etapa) && (lead.adiados || []).find((x) => !x.avisado && agora - x.em >= cfg.adiado * 86400e3);
  if (adiado) return { tipo: 'adiado', nome: adiado.nome, textos: modelo('adiado', lead, cfg, { servico: adiado.nome.toLowerCase() }) };
  // Pede avaliação um tempo depois da venda.
  if (lead.etapa === 'fechado' && !ultimo?.os && lead.fechadoEm && !lead.avaliacaoPedida && agora - lead.fechadoEm >= cfg.avaliacao.horas * 3600e3 && agora - lead.fechadoEm < 7 * 86400e3) {
    return { tipo: 'avaliacao', textos: modelo('avaliacao', lead, cfg, { link: '{avaliar}' }) };
  }

  if (lead.etapa === 'agendado' && lead.agendamento) {
    const marcado = new Date(lead.agendamento).getTime();
    const falta = marcado - agora;
    const feitos = lead.lembretes?.para === lead.agendamento ? lead.lembretes : {};
    // Acabou de marcar: não manda lembrete em cima.
    if (falta <= 0 || agora - (lead.agendadoEm || 0) < 3600e3) return null;
    if (falta <= 3 * 3600e3 && !feitos.dia) return { tipo: 'lembrete', qual: 'dia', textos: modelo('dia', lead, cfg, { hora: hora(lead.agendamento), dia: 'hoje' }) };
    if (falta > 3 * 3600e3 && falta <= 24 * 3600e3 && !feitos.vespera) {
      const dia = new Date(marcado).toDateString() === new Date(agora).toDateString() ? 'hoje' : 'amanhã';
      return { tipo: 'lembrete', qual: 'vespera', textos: modelo('vespera', lead, cfg, { hora: hora(lead.agendamento), dia }) };
    }
    return null;
  }

  // Retorno de quem já é cliente. Se ele falou com a oficina há pouco, não gasta disparo.
  const item = lead.historico?.at(-1);
  if (descansou && item && !item.reativado && !['agendado', 'oficina', 'perdido'].includes(lead.etapa) && !lead.precisaHumano && agora >= quandoReativar(item, cfg)) {
    const falou = lead.mensagens.filter((m) => m.de === 'cliente' && m.em > item.data + 86400e3).at(-1);
    if (!falou || agora - falou.em >= 30 * 86400e3) {
      const meses = Math.max(1, Math.round((agora - item.data) / (30.4 * 86400e3)));
      return { tipo: 'reativacao', textos: modelo('reativacao', lead, cfg, { meses, servico: item.servico.toLowerCase() }) };
    }
  }

  if (['chegou', 'atendimento'].includes(lead.etapa) && !lead.precisaHumano) {
    const ultima = lead.mensagens.at(-1);
    const espera = cfg.followups[lead.tentativas];
    if (ultima?.de === 'oficina' && espera && agora - ultima.em >= espera * 60e3) return { tipo: 'followup', numero: lead.tentativas + 1 };
    return null;
  }

  return null;
}

// O que já está marcado para sair sozinho, com a data: alimenta a lista "Próximas mensagens".
export function agendadas(lead, agora, cfg) {
  if (lead.pausado || lead.naoContatar) return [];
  const l = [], por = (tipo, em) => { if (em > agora) l.push({ tipo, em }); }, h = lead.historico?.at(-1), venda = !lead.bloqueio;
  const livre = !['agendado', 'oficina'].includes(lead.etapa);
  if (lead.etapa === 'agendado' && lead.agendamento) {
    const q = new Date(lead.agendamento).getTime(), feitos = lead.lembretes?.para === lead.agendamento ? lead.lembretes : {};
    if (!feitos.vespera) por('vespera', q - 24 * 3600e3);
    if (!feitos.dia) por('dia', q - 3 * 3600e3);
  }
  if (!venda) return l;
  if (lead.etapa === 'fechado' && h?.os && !h.pesquisa && lead.fechadoEm) por('pesquisa', lead.fechadoEm + 24 * 3600e3);
  if (lead.aniversario) {
    const [d, m] = lead.aniversario.split('/').map(Number), q = new Date(agora);
    q.setMonth(m - 1, d); q.setHours(9, 0, 0, 0);
    if (q.getTime() <= agora) q.setFullYear(q.getFullYear() + 1);
    por('aniversario', q.getTime());
  }
  if (livre) for (const x of lead.adiados || []) if (!x.avisado) por('adiado', x.em + cfg.adiado * 86400e3);
  if (livre && h && !h.reativado && lead.etapa !== 'perdido') por('reativacao', quandoReativar(h, cfg));
  return l;
}
