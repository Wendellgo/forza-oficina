// Na Vercel não existe conexão de WhatsApp: o envio entra numa fila que o PC da oficina despacha.
import crypto from 'node:crypto';
import { getSetting } from './db.mjs';
import { gravarLinhas } from './nuvem/sync.mjs';

export const getWhatsAppStatus = () => getSetting('sdr_wa_status') || { status: 'disconnected', qrDataUrl: null, connectedUser: null, lastError: null };
export async function sendWhatsAppText(telefone, texto) {
  await gravarLinhas([{ tabela: 'envio', chave: crypto.randomUUID(), dados: { telefone, texto }, apagado: false }]);
  return { sentViaWhatsApp: true, waId: null, numeroId: null };
}
const noPc = async () => { throw new Error('Conecte o WhatsApp no computador da oficina.'); };
export const connectWhatsApp = noPc, disconnectWhatsApp = noPc, codigoWhatsApp = noPc, sendWhatsAppAudio = noPc;
export const fotoDoWhatsApp = async () => null;
export const hasSavedSession = () => false;
export const resumeSavedSession = async () => getWhatsAppStatus();
