// Ajustes da Bia dentro de Configurações.
import React, { useCallback, useEffect, useState } from 'react';
import { Agenda, MinhaOficina, Reativacao, api, quando, type Acao, type Estado } from './Oficina';
import './ajustes.css';

export function AjustesBia() {
  const [e, setE] = useState<Estado | null>(null);
  const [erro, setErro] = useState('');
  const carregar = useCallback(() => api('/api/sdr/estado').then(setE).catch((x) => setErro(x.message)), []);
  useEffect(() => {
    void carregar();
    const t = setInterval(() => void carregar(), 5000);
    return () => clearInterval(t);
  }, [carregar]);
  const fazer: Acao = async (url, corpo = {}) => {
    try {
      setErro('');
      await api(url, corpo);
      return true;
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Não deu certo.');
      return false;
    } finally {
      await carregar();
    }
  };
  if (!e) return <p>{erro || 'Carregando…'}</p>;
  const ligada = e.config.whatsapp;
  const nada = () => {};

  return (
    <div className="of-bia">
      {(erro || e.ultimoErro) && <p role="alert" className="of-erro">{erro || e.ultimoErro}</p>}
      {!e.temChave && <p className="of-erro">Falta a chave do Gemini no arquivo .env do sistema.</p>}
      <div className="of-caixa">
        <h2>Atendimento automático no WhatsApp</h2>
        <p>{ligada ? 'Ligado: a atendente responde toda mensagem nova do número conectado.' : 'Desligado: nada é enviado a clientes. Conecte o número na aba Conexões e use um chip só da oficina.'}</p>
        <button className="forte" onClick={() => (ligada || window.confirm('A atendente vai responder toda mensagem nova neste número. Ligar?')) && void fazer('/api/sdr/config', { whatsapp: !ligada })}>{ligada ? 'Desligar' : 'Ligar'}</button>
      </div>
      <MinhaOficina e={e} fazer={fazer} />
      <Agenda e={e} abrir={nada} fazer={fazer} />
      <Reativacao e={e} abrir={nada} fazer={fazer} />
      {!ligada && (
        <div className="of-caixa">
          <h2>Relógio de teste</h2>
          <p>{quando(e.agora)}</p>
          {[[30, '+30 min'], [180, '+3 h'], [1440, '+1 dia'], [10080, '+7 dias'], [262800, '+6 meses'], [0, 'Hora real']].map(([m, n]) => <button key={n} onClick={() => void fazer('/api/sdr/relogio', { minutos: m })}>{n}</button>)}
        </div>
      )}
    </div>
  );
}
