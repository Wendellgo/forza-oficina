import crypto from 'node:crypto';
// Ordem de serviço: um registro por carro, do check-in à entrega.
// check-in → fila → inspeção → aprovação → serviço → pronto → entregue
import fs from 'node:fs';
import path from 'node:path';
import { mesesPara, quandoReativar } from './rotinas.mjs';

export const ANGULOS = ['frente', 'frente-motorista', 'lado-motorista', 'traseira-motorista', 'traseira', 'lado-passageiro', 'painel', 'interior'];
const DINHEIRO = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function registrarOS(x) {
  const { app, rota, local, getSetting, setSetting, uid, texto, existe, ler, gravar, todos, criarContato, falar, agora, oficina, config, estoque, patio, carroPatio, pasta, base } = x;
  const ordens = () => getSetting('sdr_os') || [];
  const salvar = (l) => setSetting('sdr_os', l);
  const num = (v) => Math.max(0, Math.round((Number(String(v ?? '').replace(',', '.')) || 0) * 100) / 100);
  const total = (i) => i.pecaValor * i.qtd + i.maoObra;

  // Reflete a etapa da ordem no Pátio.
  const noPatio = (os) => {
    const p = patio();
    let elevador = p.elevadores.findIndex((c) => c?.id === os.id);
    const noAlinhamento = p.alinhamento?.id === os.id;
    const antes = elevador >= 0 ? p.elevadores[elevador] : noAlinhamento ? p.alinhamento : p.patio.find((c) => c.id === os.id);
    p.patio = p.patio.filter((c) => c.id !== os.id);
    if (elevador >= 0) p.elevadores[elevador] = null;
    if (noAlinhamento) p.alinhamento = null;
    if (!['checkin', 'entregue'].includes(os.status)) {
      const situacao = os.status === 'aprovacao' ? 'aprovacao' : antes?.situacao === 'peca' ? 'peca' : 'servico';
      const carro = { ...carroPatio(os.id, `${os.carro} ${os.placa}`.trim(), os.pedido || 'A avaliar', os.mecanico, 0, situacao), ...(antes?.entrada ? { entrada: antes.entrada } : {}) };
      const sobe = ['diagnostico', 'aprovacao', 'servico'].includes(os.status);
      if (noAlinhamento) p.alinhamento = carro;
      else {
        if (sobe && elevador < 0) elevador = p.elevadores.findIndex((c) => !c);
        if (sobe && elevador >= 0) p.elevadores[elevador] = carro; else p.patio.push(carro);
      }
    }
    setSetting('sdr_patio', p);
    // A Bia usa isto para responder "já ficou pronto?".
    const lead = ler(os.leadId);
    if (lead) gravar({ ...lead, andamento: os.status === 'entregue' ? null : { carro: os.carro, etapa: os.status } });
  };

  // O cliente respondeu o link: atualiza a ordem.
  const sincronizar = () => {
    const l = ordens();
    let mudou = false;
    for (const os of l) {
      if (os.status !== 'aprovacao') continue;
      const orc = ler(os.leadId)?.orcamento;
      if (orc?.os !== os.id || orc.status === 'pendente') continue;
      os.itens.forEach((i, k) => { i.aprovado = Boolean(orc.itens[k]?.aprovado); });
      os.status = orc.status === 'aprovado' ? 'servico' : 'recusado';
      os.respondidoEm = agora();
      os.aprovacao = orc.aprovacao;
      mudou = true;
      noPatio(os);
    }
    if (mudou) salvar(l);
  };

  const tudo = () => {
    sincronizar();
    const lista = ordens();
    const abertos = new Set(lista.filter((o) => o.status !== 'entregue').map((o) => o.leadId));
    return {
      ordens: lista.map((o) => ({ ...o, recusados: (ler(o.leadId)?.adiados || []).map((a) => a.nome) })),
      agendados: todos().filter((l) => l.agendamento && !abertos.has(l.id) && !['fechado', 'perdido'].includes(l.etapa))
        .map((l) => ({ id: l.id, nome: l.nome, carro: [l.ficha.carro, l.ficha.ano].filter(Boolean).join(' '), pedido: l.ficha.servico || l.ficha.problema, quando: l.agendamento, recusados: (l.adiados || []).map((a) => a.nome) })),
      estoque: estoque().flatMap((p) => p.variacoes.map((v) => ({ ref: `${p.id}|${v.id}`, nome: `${p.nome} (${v.nome})`, preco: v.promo || v.preco, qtd: v.qtd }))),
    };
  };

  rota('get', '/api/sdr/os', tudo);
  rota('post', '/api/sdr/os', async (b) => {
    sincronizar();
    const lista = ordens();
    if (b.acao === 'abrir') {
      const placa = texto(b.placa, 10).toUpperCase().replace(/[^A-Z0-9]/g, '');
      const antiga = placa ? lista.find((o) => o.placa.replace(/[^A-Z0-9]/g, '') === placa) : null;
      if (placa && lista.some((o) => o.status !== 'entregue' && o.placa.replace(/[^A-Z0-9]/g, '') === placa)) throw new Error('Já existe uma ordem aberta para essa placa.');
      let lead = b.leadId ? existe(b.leadId) : antiga && !texto(b.nome, 60) ? existe(antiga.leadId) : null;
      if (!lead) {
        const nome = texto(b.nome, 60);
        if (!nome) throw new Error('Informe o nome do cliente.');
        const id = criarContato(nome, texto(b.telefone, 20));
        lead = ler(id);
        if (!lead) {
          gravar({ id, nome, telefone: texto(b.telefone, 20), origem: 'Não identificada', anuncio: '', etapa: 'atendimento', ficha: { carro: '', ano: '', problema: '', servico: '', urgencia: '' }, agendamento: null, motivo: '', precisaHumano: false, tentativas: 0, pendente: false });
          lead = ler(id);
        }
      }
      if (lista.some((o) => o.leadId === lead.id && o.status !== 'entregue')) throw new Error('Este cliente já tem uma ordem aberta.');
      const id = uid('os');
      lista.unshift({ id, numero: lista.length + 1, leadId: lead.id, cliente: lead.nome, carro: texto(b.carro, 40) || antiga?.carro || [lead.ficha.carro, lead.ficha.ano].filter(Boolean).join(' '), placa, km: '', combustivel: '', pedido: texto(b.pedido, 200) || lead.ficha.servico || lead.ficha.problema || '', obs: '', mecanico: '', status: 'checkin', fotos: {}, inspecao: {}, itens: [], criadoEm: agora() });
      salvar(lista);
      const niver = /^(\d{1,2})\/(\d{1,2})$/.exec(texto(b.aniversario, 5));
      if (niver) gravar({ ...ler(lead.id), aniversario: `${niver[1].padStart(2, '0')}/${niver[2].padStart(2, '0')}` });
      return { ...tudo(), aberta: id };
    }

    const os = lista.find((o) => o.id === b.id);
    if (!os) throw new Error('Ordem não encontrada.');
    const exige = (...s) => { if (!s.includes(os.status)) throw new Error('Essa ação não vale para a etapa atual.'); };

    if (b.acao === 'foto') {
      exige('checkin');
      if (!ANGULOS.includes(b.angulo) && !/^avaria-\d{1,2}$/.test(b.angulo || '')) throw new Error('Foto inválida.');
      const m = /^data:image\/jpeg;base64,(.+)$/.exec(String(b.foto || ''));
      if (!m) throw new Error('Envie uma foto.');
      const dir = path.join(pasta, os.id);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${b.angulo}.jpg`), Buffer.from(m[1], 'base64'));
      os.fotos[b.angulo] = agora();
    } else if (b.acao === 'fotoItem') {
      exige('diagnostico');
      const it = os.itens.find((i) => i.id === b.item);
      const m = /^data:image\/jpeg;base64,(.+)$/.exec(String(b.foto || ''));
      if (!it || !m) throw new Error('Envie uma foto do item.');
      const dir = path.join(pasta, os.id);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `item-${it.id}.jpg`), Buffer.from(m[1], 'base64'));
      it.foto = true;
    } else if (b.acao === 'dados') {
      exige('checkin', 'fila', 'diagnostico');
      const outra = texto(b.placa, 10).toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (outra && lista.some((x) => x.id !== os.id && x.status !== 'entregue' && x.placa.replace(/[^A-Z0-9]/g, '') === outra)) throw new Error('Já existe uma ordem aberta para essa placa.');
      for (const k of ['carro', 'placa', 'km', 'combustivel', 'pedido', 'obs', 'mecanico']) if (b[k] !== undefined) os[k] = texto(b[k], k === 'obs' || k === 'pedido' ? 300 : 40);
      os.placa = os.placa.toUpperCase();
    } else if (b.acao === 'concluirCheckin') {
      exige('checkin');
      const faltam = ANGULOS.filter((a) => !os.fotos[a]).length;
      if (faltam) throw new Error(`Faltam ${faltam} foto(s) do check-in.`);
      if (!os.carro || !os.placa || !os.km) throw new Error('Preencha carro, placa e quilometragem.');
      os.status = 'fila';
      os.checkinEm = agora();
      const lead = existe(os.leadId);
      lead.etapa = 'oficina';
      lead.ficha.carro ||= os.carro;
      gravar(lead);
      await falar(lead, [`${lead.nome.split(' ')[0]}, seu ${os.carro} deu entrada na oficina. Vamos fazer a inspeção e te mando o orçamento por aqui.`], { auto: 'entrada' });
    } else if (b.acao === 'iniciarInspecao') {
      exige('fila');
      os.status = 'diagnostico';
    } else if (b.acao === 'inspecao') {
      exige('diagnostico');
      os.inspecao[texto(b.ponto, 40)] = b.valor === 'ok' ? 'ok' : 'trocar';
    } else if (b.acao === 'item') {
      exige('diagnostico');
      const nome = texto(b.nome, 60);
      if (!nome) throw new Error('Informe o serviço ou peça.');
      if (os.itens.length >= 20) throw new Error('Limite de 20 itens por orçamento.');
      os.itens.push({ id: uid('it'), nome, marca: texto(b.marca, 30), qtd: Math.max(1, Math.round(num(b.qtd))), pecaValor: num(b.pecaValor), maoObra: num(b.maoObra), ref: texto(b.ref, 80), pedido: Boolean(b.pedido) });
    } else if (b.acao === 'editarItem') {
      exige('diagnostico', 'aprovacao', 'servico', 'recusado', 'pronto');
      const k = os.itens.findIndex((i) => i.id === b.item);
      if (k < 0) throw new Error('Item não encontrado.');
      const it = os.itens[k], novo = { ...it, pecaValor: num(b.pecaValor), maoObra: num(b.maoObra) };
      if (!total(novo)) throw new Error('O item precisa ter um valor.');
      Object.assign(it, novo);
      // Orçamento já enviado: o link do cliente mostra o valor novo.
      const lead = existe(os.leadId), linha = lead.orcamento?.os === os.id && os.status !== 'diagnostico' ? lead.orcamento.itens[k] : null;
      if (linha) {
        linha.valor = total(it);
        linha.det = [it.pedido ? 'Você pediu' : 'Indicado na inspeção', it.pecaValor ? `Peça ${it.qtd > 1 ? `${it.qtd} x ` : ''}${DINHEIRO(it.pecaValor)}` : '', it.maoObra ? `Mão de obra ${DINHEIRO(it.maoObra)}` : ''].filter(Boolean).join(' · ');
        lead.orcamento.atualizadoEm = agora();
        gravar(lead);
      }
    } else if (b.acao === 'feito') {
      exige('servico');
      const it = os.itens.find((i) => i.id === b.item && i.aprovado);
      if (!it) throw new Error('Item não encontrado.');
      it.feito = !it.feito;
    } else if (b.acao === 'tirarItem') {
      exige('diagnostico');
      os.itens = os.itens.filter((i) => i.id !== b.item);
    } else if (b.acao === 'enviarOrcamento') {
      exige('diagnostico', 'aprovacao');
      if (!os.itens.length) throw new Error('Adicione pelo menos um item.');
      if (os.itens.some((i) => !total(i))) throw new Error('Há item sem valor.');
      const lead = existe(os.leadId);
      const token = 'o' + crypto.randomBytes(16).toString('hex');
      lead.orcamento = {
        os: os.id, token, url: `${base}/o/${token}`, status: 'pendente', enviadoEm: agora(), atualizadoEm: agora(),
        itens: os.itens.map((i) => ({
          foto: Boolean(i.foto),
          nome: (i.marca ? `${i.nome} · ${i.marca}` : i.nome).slice(0, 80), valor: total(i),
          det: [i.pedido ? 'Você pediu' : 'Indicado na inspeção', i.pecaValor ? `Peça ${i.qtd > 1 ? `${i.qtd} x ` : ''}${DINHEIRO(i.pecaValor)}` : '', i.maoObra ? `Mão de obra ${DINHEIRO(i.maoObra)}` : ''].filter(Boolean).join(' · '),
        })),
      };
      os.status = 'aprovacao';
      os.link = `/o/${token}`;
      os.enviadoEm = agora();
      gravar(lead);
      await falar(lead, [`${lead.nome.split(' ')[0]}, o orçamento do seu ${os.carro} está pronto. Veja cada item e aprove o que quiser fazer: ${base}${os.link}`], { auto: 'orcamento' });
    } else if (b.acao === 'pronto') {
      exige('servico', 'recusado');
      // Baixa no estoque só do que foi aprovado.
      const est = estoque();
      for (const i of os.itens.filter((i) => i.aprovado && i.ref)) {
        const [p, v] = i.ref.split('|');
        const alvo = est.find((y) => y.id === p)?.variacoes.find((y) => y.id === v);
        if (alvo) alvo.qtd = Math.max(0, alvo.qtd - i.qtd);
      }
      if (est.length) setSetting('sdr_estoque', est);
      os.status = 'pronto';
      os.prontoEm = agora();
      const lead = existe(os.leadId);
      await falar(lead, [`${lead.nome.split(' ')[0]}, seu ${os.carro} está pronto para retirada. ${oficina().horario ? `Atendemos ${oficina().horario}.` : ''}`.trim()], { auto: 'pronto' });
    } else if (b.acao === 'entregue') {
      exige('pronto');
      const lead = existe(os.leadId), cfg = config();
      const feitos = os.itens.filter((i) => i.aprovado);
      const nomes = feitos.map((i) => i.nome);
      // Retorno = o menor prazo entre o que foi feito.
      const meses = Math.min(...(nomes.length ? nomes : [os.pedido]).map((n) => mesesPara(n, cfg)), ...(/revis/i.test(os.pedido) ? [mesesPara('revisão', cfg)] : []));
      const quando = new Date(agora());
      quando.setMonth(quando.getMonth() + meses);
      const servico = /revis/i.test(os.pedido) ? 'Revisão' : nomes[0] || os.pedido || 'Serviço';
      os.status = 'entregue';
      os.entregueEm = agora();
      os.valor = feitos.reduce((s, i) => s + total(i), 0);
      if (feitos.length) {
        os.retornoEm = quando.getTime();
        (lead.historico ||= []).push({ servico, data: agora(), valor: os.valor, retornoEm: os.retornoEm, os: os.id });
        Object.assign(lead, { etapa: 'fechado', fechadoEm: agora(), agendamento: null });
      } else {
        // Saiu sem fazer nada: não é venda nem gera retorno. Os itens recusados ainda serão lembrados.
        Object.assign(lead, { etapa: 'perdido', motivo: 'Não aprovou o orçamento', agendamento: null });
      }
      lead.andamento = null;
      gravar(lead);
    } else throw new Error('Ação inválida.');

    noPatio(os);
    salvar(lista);
    return tudo();
  });

  app.get('/api/sdr/os/:id/foto/:angulo', (req, res) => {
    if (!local(req)) return res.status(403).end();
    const arq = path.join(pasta, String(req.params.id).replace(/[^\w-]/g, ''), `${String(req.params.angulo).replace(/[^\w-]/g, '')}.jpg`);
    if (!fs.existsSync(arq)) return res.status(404).end();
    res.set('Cache-Control', 'no-store').type('jpeg').send(fs.readFileSync(arq));
  });

  // Foto do problema no link do cliente: só com o código do próprio orçamento.
  app.get('/api/o/:token/foto/:n', (req, res) => {
    const os = ordens().find((o) => o.link === `/o/${req.params.token}`);
    const it = os?.itens[Number(req.params.n)];
    const arq = it?.foto && path.join(pasta, os.id, `item-${it.id}.jpg`);
    if (!arq || !fs.existsSync(arq)) return res.status(404).end();
    res.set('Cache-Control', 'no-store').type('jpeg').send(fs.readFileSync(arq));
  });

  const DIA = 86400e3;
  const GRUPOS = {
    todos: ['Todos os clientes', (l) => l.historico?.length],
    sumidos: ['Sem voltar há 6 meses ou mais', (l) => l.historico?.length && agora() - l.historico.at(-1).data >= 182 * DIA],
    vencidos: ['Retorno vencido', (l) => l.historico?.length && quandoReativar(l.historico.at(-1), config()) <= agora()],
    recusados: ['Deixaram serviço para depois', (l) => l.adiados?.length],
    // quem já ganhou o parabéns este ano não recebe de novo
    aniversario: ['Aniversariantes do mês', (l) => l.aniversario?.slice(3) === String(new Date(agora()).getMonth() + 1).padStart(2, '0') && l.niverAno !== new Date(agora()).getFullYear()],
  };
  // Fica de fora quem pediu para parar, já está marcado ou na oficina, ou recebeu campanha há menos de 7 dias.
  const elegivel = (l) => !l.bloqueio && !l.naoContatar && !l.precisaHumano && !['agendado', 'oficina'].includes(l.etapa) && !(l.campanha && (!l.campanha.enviada || agora() - l.campanha.enviada < 7 * DIA));
  const grupos = () => { const c = todos().filter(elegivel); return Object.entries(GRUPOS).map(([id, [nome, f]]) => ({ id, nome, qtd: c.filter(f).length })); };

  const painel = () => {
    const tipos = { reativacao: 'Retorno', adiado: 'Serviço recusado', cobranca: 'Orçamento parado', campanha: 'Campanha', pesquisa: 'Pesquisa' };
    const enviadas = {}, notas = [];
    let clientes = 0, responderam = 0, voltaram = 0, receita = 0;
    for (const l of todos()) {
      for (const h of l.historico || []) if (h.nota !== undefined) notas.push(h.nota);
      // Um envio pode ter vários balões: conta uma vez.
      const autos = l.mensagens.filter((m, i, t) => tipos[m.auto] && !(t[i - 1]?.auto === m.auto && m.em - t[i - 1].em < 60e3));
      for (const m of autos) enviadas[tipos[m.auto]] = (enviadas[tipos[m.auto]] || 0) + 1;
      const chamadas = autos.filter((m) => m.auto !== 'pesquisa');
      if (!chamadas.length) continue;
      clientes++;
      const desde = chamadas[0].em;
      if (l.mensagens.some((m) => m.de === 'cliente' && m.em > desde)) responderam++;
      const servicos = (l.historico || []).filter((h) => h.data > desde);
      if (servicos.length) voltaram++;
      receita += servicos.reduce((s, h) => s + (h.valor || 0), 0);
    }
    return { enviadas, clientes, responderam, voltaram, receita, nota: notas.length ? notas.reduce((a, b) => a + b, 0) / notas.length : null, avaliacoes: notas.length };
  };

  rota('get', '/api/sdr/retorno', () => ({ painel: painel(), grupos: grupos() }));
  // Campanha nasce como rascunho e só sai depois de aprovada.
  const DEMO = () => [
    { id: 'ex1', exemplo: true, nome: 'Revisão de fim de ano', grupo: 'sumidos', texto: 'Oi, {nome}! Antes de pegar a estrada no fim de ano, que tal revisar o {carro}? Posso ver um horário para você?', status: 'enviada', criada: agora() - 12 * DIA, qtd: 38, entregues: 37, respostas: 14, voltaram: 6, receita: 5480 },
    { id: 'ex2', exemplo: true, nome: 'Arrefecimento no calor', grupo: 'todos', texto: 'Oi, {nome}! Com esse calor o arrefecimento do {carro} trabalha dobrado. Quer que eu reserve uma checagem rápida?', status: 'aprovada', criada: agora() - 2 * DIA, qtd: 64 },
    { id: 'ex3', exemplo: true, nome: 'Serviço que ficou para depois', grupo: 'recusados', texto: 'Oi, {nome}! Ficou pendente um item no {carro}. Consigo encaixar você nesta semana, quer ver os horários?', status: 'aguardando', criada: agora() - DIA, qtd: 11 },
    { id: 'ex4', exemplo: true, nome: 'Aniversariantes do mês', grupo: 'aniversario', texto: 'Parabéns, {nome}! 🎉 A FORZA deseja um ótimo ano para você e para o {carro}.', status: 'rascunho', criada: agora(), qtd: 7 },
  ];
  const campanhas = () => getSetting('sdr_disparos') || DEMO();
  // Links prontos para o botão (o que ainda não foi cadastrado fica vazio).
  const links = () => { const site = process.env.LINK_BASE || 'https://forza-oficina.vercel.app', n = String(config().numero || ''); return { google: config().avaliacao?.link || '', whatsapp: n ? `https://wa.me/${n}` : '', formulario: `${site}/f/site` }; };
  const resposta = () => ({ campanhas: campanhas(), painel: painel(), grupos: grupos(), links: links() });
  const alvos = (grupo) => todos().filter((l) => elegivel(l) && GRUPOS[grupo][1](l)).slice(0, 100);
  rota('get', '/api/sdr/disparos', () => resposta());
  rota('post', '/api/sdr/disparos', (b) => {
    const lista = campanhas(), atual = lista.find((c) => c.id === b.id);
    if (b.acao === 'salvar') {
      const nome = texto(b.nome, 60), msg = texto(b.texto, 500);
      if (!nome || !msg || !GRUPOS[b.grupo]) throw new Error('Dê um nome, escolha o público e escreva a mensagem.');
      if (atual?.status === 'enviada') throw new Error('Campanha já enviada não pode ser editada.');
      const categoria = ['marketing', 'utilidade', 'servico'].includes(b.categoria) ? b.categoria : 'marketing';
      const botaoTexto = texto(b.botao?.texto, 25), botaoLink = texto(b.botao?.link, 300);
      if (botaoTexto && !/^https:\/\/[^\s]+$/.test(botaoLink)) throw new Error('Para usar botão, informe o link completo (começando com https://).');
      const extras = { categoria, botao: botaoTexto ? { texto: botaoTexto, link: botaoLink } : null };
      // Qualquer edição volta a exigir aprovação.
      const nova = { ...extras, id: atual?.id || `cp_${Date.now().toString(36)}`, exemplo: atual?.exemplo, nome, grupo: b.grupo, texto: msg, status: b.pedir ? 'aguardando' : 'rascunho', criada: atual?.criada || agora(), qtd: alvos(b.grupo).length };
      setSetting('sdr_disparos', atual ? lista.map((c) => (c === atual ? nova : c)) : [nova, ...lista]);
      return resposta();
    }
    if (!atual) throw new Error('Campanha não encontrada.');
    if (b.acao === 'apagar') { setSetting('sdr_disparos', lista.filter((c) => c !== atual)); return resposta(); }
    if (b.acao === 'aprovar') {
      if (atual.status !== 'aguardando') throw new Error('Essa campanha não está aguardando aprovação.');
      atual.status = 'aprovada';
    } else if (b.acao === 'enviar') {
      if (atual.status !== 'aprovada') throw new Error('Aprove a campanha antes de enviar.');
      // Campanha de exemplo não coloca mensagem na fila de ninguém.
      if (!atual.exemplo) {
        const alvo = alvos(atual.grupo);
        for (const l of alvo) {
          const nome = l.nome === 'Cliente' ? '' : l.nome.split(' ')[0];
          gravar({ ...l, ...(atual.grupo === 'aniversario' ? { niverAno: new Date(agora()).getFullYear() } : {}), campanha: { grupo: atual.grupo, botao: atual.botao?.texto || '', texto: atual.texto.replaceAll('{nome}', nome).replaceAll('{carro}', l.ficha.carro || 'seu carro') + (atual.botao ? `\n${atual.botao.link}` : '') } });
        }
        atual.qtd = alvo.length;
      }
      atual.status = 'enviada';
    } else throw new Error('Ação inválida.');
    setSetting('sdr_disparos', lista);
    return resposta();
  });

  return { sincronizar };
}
