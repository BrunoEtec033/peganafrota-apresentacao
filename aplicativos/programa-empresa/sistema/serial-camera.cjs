'use strict';

let porta, abertura, fechamento, texto = '', erro = '';

async function abrir() {
  if (porta || abertura || fechamento)
    throw new Error('Porta ocupada ou em transição.');

  const { SerialPort } = require('serialport');
  texto = '';
  erro = '';

  abertura = (async () => {
    const dispositivos = await SerialPort.list();

    const cameras = dispositivos.filter(d =>
      String(d.vendorId || '').toUpperCase() === '1A86' &&
      String(d.productId || '').toUpperCase() === '7523'
    );

    if (!cameras.length)
      throw new Error('Nenhum adaptador USB CH340 encontrado.');

    if (cameras.length > 1)
      throw new Error('Mais de um adaptador CH340 encontrado.');

    const p = new SerialPort({
      path: cameras[0].path,
      baudRate: 115200,
      autoOpen: false
    });

    porta = p;

    p.on('data', d => {
      if (porta !== p) return;
      texto += d.toString('utf8');

      if (texto.length > 262144) {
        erro = 'Buffer serial excedido.';
        texto = '';
      }
    });

    p.on('error', e => {
      if (porta === p) erro = e.message;
    });

    p.on('close', () => {
      if (porta === p && !fechamento)
        erro ||= 'Porta serial desconectada.';
    });

    try {
      await new Promise((ok, fail) =>
        p.open(e => e ? fail(e) : ok())
      );

      await new Promise((ok, fail) =>
        p.set({ dtr: false, rts: false },
          e => e ? fail(e) : ok())
      );

      return p.path;
    } catch (e) {
      if (p.isOpen)
        await new Promise(ok => p.close(ok));

      if (porta === p) porta = null;
      throw e;
    }
  })();

  try {
    return await abertura;
  } finally {
    abertura = null;
  }
}

function ler() {
  const resultado = {
    texto,
    aberta: Boolean(porta?.isOpen),
    erro
  };

  texto = '';
  return resultado;
}

async function fechar() {
  if (fechamento) return fechamento;

  fechamento = (async () => {
    try { await abertura; } catch {}

    const p = porta;
    if (!p) return;

    try {
      if (p.isOpen)
        await new Promise((ok, fail) =>
          p.close(e => e ? fail(e) : ok())
        );
    } finally {
      if (porta === p && !p.isOpen) {
        porta = null;
        texto = '';
        erro = '';
      }
    }
  })();

  try {
    await fechamento;
  } finally {
    fechamento = null;
  }
}

module.exports = { abrir, ler, fechar };