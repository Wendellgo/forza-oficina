// Mensagens modelo: as automáticas saem sozinhas na hora certa; as manuais o atendente escolhe na conversa.
// Cada modelo sai como UMA mensagem só (disparo não se quebra em balões). Variáveis: {nome} {carro} {carro_de} {hora} {dia} {servico} {meses} {link} {oficina} {endereco} {horario}
export const MODELOS = [
  { id: 'vespera', cat: 'utilidade', auto: true, titulo: 'Lembrete na véspera', quando: 'Sozinha, cerca de 1 dia antes do horário marcado',
    texto: 'Oi {nome}! Tudo certo pra {dia} às {hora} com {carro}?\nMe confirma por aqui, por favor?' },
  { id: 'dia', cat: 'utilidade', auto: true, titulo: 'Lembrete no dia', quando: 'Sozinha, cerca de 3 horas antes do horário',
    texto: 'Oi {nome}! Passando pra lembrar do nosso horário hoje às {hora}\nTá confirmado? Qualquer imprevisto me avisa que eu remarco' },
  { id: 'adiado', cat: 'marketing', auto: true, titulo: 'Serviço que ficou para depois', quando: 'Sozinha, depois de alguns dias (definido em Metas e pós-venda)',
    texto: 'Oi {nome}! No orçamento {carro_de} ficou {servico} para depois. Quer que eu veja um horário para resolver?' },
  { id: 'avaliacao', cat: 'utilidade', auto: true, titulo: 'Pedido de avaliação', quando: 'Sozinha, depois da venda. O link abre a pergunta se o cliente gostou',
    texto: 'Oi {nome}! Obrigado por escolher a {oficina}. Consegue avaliar o serviço {carro_de}?\n{link}' },
  { id: 'reativacao', cat: 'marketing', auto: true, titulo: 'Hora de voltar à oficina', quando: 'Sozinha, quando passa o prazo da revisão do serviço',
    texto: 'Oi {nome}! Faz {meses} meses que você fez {servico} {carro_de} com a gente e já está na hora de revisar. Quer que eu veja um horário?' },
  { id: 'pesquisa', cat: 'utilidade', auto: true, titulo: 'Como ficou o serviço', quando: 'Sozinha, 1 dia depois de entregar o carro. Quem der nota 9 ou 10 recebe o link do Google',
    texto: 'Oi {nome}! Você fez {servico} {carro_de} com a gente. Consegue avaliar o serviço?\n{link}' },
  { id: 'aniversario', cat: 'marketing', auto: true, titulo: 'Parabéns de aniversário', quando: 'Sozinha, no dia do aniversário do cliente',
    texto: 'Feliz aniversário, {nome}! 🎉\n\nHoje o dia é seu. Que venha um ano com muita saúde, alegria e boas estradas.\n\nÉ muito bom ter você com a gente.\n\nAh, e deixamos um presente: um alinhamento por nossa conta, até {validade}. 🎁\n\nUm abraço,\nequipe {oficina}' },
  { id: 'confirmacao', cat: 'utilidade', auto: false, titulo: 'Confirmação de agendamento', quando: 'Você escolhe na conversa',
    texto: 'Oi {nome}! Seu horário tá confirmado pra {dia} às {hora}\nA gente fica em {endereco}\nQualquer imprevisto é só me avisar por aqui' },
  { id: 'orcamento', cat: 'utilidade', auto: false, titulo: 'Orçamento enviado', quando: 'Você escolhe na conversa',
    texto: 'Oi {nome}! Já montei o orçamento {carro_de}\nÉ só tocar no link e marcar o que você aprova: {link}\nOs valores são uma média, o final a gente confirma na oficina com você' },
  { id: 'cobranca', cat: 'utilidade', auto: false, titulo: 'Orçamento parado', quando: 'Você escolhe na conversa',
    texto: 'Oi {nome}, tudo bem?\nPassando pra ver se você conseguiu olhar o orçamento {carro_de}\nFicou alguma dúvida que eu possa tirar?' },
  { id: 'peca', cat: 'utilidade', auto: false, titulo: 'Aguardando peça', quando: 'Você escolhe na conversa',
    texto: 'Oi {nome}! Passando pra avisar que estamos aguardando uma peça {carro_de}\nAssim que chegar eu te aviso por aqui, tá?' },
  { id: 'pronto', cat: 'utilidade', auto: false, titulo: 'Carro pronto', quando: 'Você escolhe na conversa',
    texto: 'Oi {nome}! {carro} já está pronto pra retirar\nA gente atende {horario}\nQualquer coisa é só chamar' },
  { id: 'posvenda', cat: 'servico', auto: false, titulo: 'Pós-serviço', quando: 'Você escolhe na conversa',
    texto: 'Oi {nome}! Tudo bem com {carro} depois do serviço?\nSe notar qualquer coisa diferente, me avisa que a gente dá uma olhada' },
];
export const MODELO_PADRAO = Object.fromEntries(MODELOS.map((m) => [m.id, m.texto]));

export function preencher(texto, v) {
  return String(texto || '').replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? '')).replace(/[ \t]+([,!?.:;])/g, '$1').replace(/[ \t]{2,}/g, ' ').trim();
}
// Uma mensagem só; a linha em branco separa os parágrafos.
export const linhas = (texto, v) => { const t = preencher(texto, v).split('\n').map((x) => x.trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim(); return t ? [t] : []; };
