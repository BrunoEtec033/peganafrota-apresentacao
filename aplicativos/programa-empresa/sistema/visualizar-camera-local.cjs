'use strict';
const arquivos = require('node:fs');
const caminho = require('node:path');

const PADRAO_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function validarIpCamera(ip) {
  if (typeof ip !== 'string' || !/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return false;
  const partes = ip.split('.').map(Number);
  if (partes.some((parte, indice) => parte > 255 || String(parte) !== ip.split('.')[indice])) return false;
  return partes[3] > 0 && partes[3] < 255 && (partes[0] === 10 ||
    (partes[0] === 172 && partes[1] >= 16 && partes[1] <= 31) || (partes[0] === 192 && partes[1] === 168));
}
async function lerCorpoLimitado(resposta, limite) {
  if (!resposta.body) throw new Error('Resposta vazia.');
  const leitor = resposta.body.getReader(); const partes = []; let total = 0;
  try {
    while (true) {
      const { done, value: parte } = await leitor.read(); if (done) break;
      total += parte.length;
      if (total > limite) { await leitor.cancel(); throw new Error('Imagem ou resposta acima do limite.'); }
      partes.push(Buffer.from(parte));
    }
  } finally { leitor.releaseLock(); }
  return Buffer.concat(partes, total);
}
function validarJpeg(dados) {
  if (dados.length < 17 || dados[0] !== 255 || dados[1] !== 216 || dados.at(-2) !== 255 || dados.at(-1) !== 217) throw new Error('Imagem JPEG inválida.');
  let posicao = 2;
  while (posicao + 3 < dados.length) {
    if (dados[posicao++] !== 255) break;
    while (dados[posicao] === 255) posicao++;
    const marcador = dados[posicao++];
    if (marcador === 218 || marcador === 217) break;
    const tamanho = dados.readUInt16BE(posicao);
    if (tamanho < 2 || posicao + tamanho > dados.length) break;
    if ([192,193,194].includes(marcador) && tamanho >= 8) {
      const altura = dados.readUInt16BE(posicao + 3), largura = dados.readUInt16BE(posicao + 5);
      if (largura < 32 || altura < 32 || largura > 640 || altura > 480) break;
      return { largura, altura };
    }
    posicao += tamanho;
  }
  throw new Error('Dimensões da imagem inválidas.');
}

function criarVisualizadorCamera({ configuracao, pastaDados, armazenamentoSeguro, requisitar = fetch, agora = Date.now }) {
  const arquivo = caminho.join(pastaDados, 'cameras-locais.enc');
  const ajustes = new Map(), autorizacoes = new Map();
  let carregado = false, geracao = 0, emAndamento = null, ultimoPedido = -Infinity;
  function carregar() {
    if (carregado) return;
    carregado = true;
    try {
      if (!armazenamentoSeguro.isEncryptionAvailable() || arquivos.statSync(arquivo).size > 262144) return;
      const dados = JSON.parse(armazenamentoSeguro.decryptString(arquivos.readFileSync(arquivo)));
      if (!Array.isArray(dados) || dados.length > 200) return;
      for (const [escopo, ajuste] of dados) if (typeof escopo === 'string' && /^([a-f0-9-]{36}:){2}[a-f0-9-]{36}$/i.test(escopo) &&
        /^[a-f0-9]{64}$/.test(ajuste?.chave) && (!ajuste.ip || validarIpCamera(ajuste.ip))) ajustes.set(escopo, ajuste);
    } catch { /* Sem arquivo ou arquivo inválido: pedir o pareamento novamente. */ }
  }
  function persistir() {
    try {
      if (!armazenamentoSeguro.isEncryptionAvailable()) return false;
      arquivos.writeFileSync(arquivo, armazenamentoSeguro.encryptString(JSON.stringify([...ajustes])), { mode: 0o600 });
      return true;
    } catch { return false; }
  }
  async function autorizar(dados) {
    if (!PADRAO_ID.test(dados?.cameraId || '') || typeof dados.accessToken !== 'string' || !dados.accessToken || dados.accessToken.length > 16384) throw new Error('Entre novamente e selecione uma câmera.');
    const chaveCache = dados.accessToken + ':' + dados.cameraId;
    const anterior = autorizacoes.get(chaveCache);
    if (anterior?.ate > agora()) return anterior.escopo;
    const inicio = geracao;
    const origem = new URL(configuracao.supabaseUrl);
    if (origem.protocol !== 'https:' && !(origem.protocol === 'http:' && ['127.0.0.1','localhost'].includes(origem.hostname))) throw new Error('Servidor de autenticação inválido.');
    const cabecalhos = { apikey: configuracao.anonKey, Authorization: `Bearer ${dados.accessToken}`, 'Content-Type': 'application/json' };
    const resposta = await requisitar(origem.origin + '/rest/v1/rpc/my_context', { method: 'POST', headers: cabecalhos, body: '{}', redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!resposta.ok) throw new Error('Sessão indisponível. Entre novamente para visualizar.');
    const contexto = JSON.parse((await lerCorpoLimitado(resposta,65536)).toString());
    if (!contexto.authenticated || contexto.sessionState !== 'ACTIVE' || !PADRAO_ID.test(contexto.userId || '') || !PADRAO_ID.test(contexto.companyId || '') || !contexto.permissions?.includes('cameras.read')) throw new Error('Sem permissão para visualizar câmeras.');
    const consulta = await requisitar(origem.origin + `/rest/v1/cameras?id=eq.${dados.cameraId}&select=id,company_id,active,device_status&limit=1`, { headers: cabecalhos, redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!consulta.ok) throw new Error('Câmera indisponível nesta empresa.');
    const cameras = JSON.parse((await lerCorpoLimitado(consulta,4096)).toString());
    if (cameras?.length !== 1 || cameras[0].id !== dados.cameraId || cameras[0].company_id !== contexto.companyId || !cameras[0].active || cameras[0].device_status === 'revoked') throw new Error('Câmera desativada, revogada ou sem acesso.');
    if (inicio !== geracao) throw new Error('Visualização encerrada.');
    const escopo = `${contexto.userId}:${contexto.companyId}:${dados.cameraId}`;
    if (autorizacoes.size >= 32) autorizacoes.clear();
    autorizacoes.set(chaveCache, { escopo, ate: agora() + 30000 });
    return escopo;
  }
  async function consultar(dados) {
    const escopo = await autorizar(dados); carregar(); const ajuste = ajustes.get(escopo);
    return { ip: ajuste?.ip || '', hasKey: Boolean(ajuste?.chave) };
  }
  async function configurar(dados) {
    const escopo = await autorizar(dados); carregar();
    const anterior = ajustes.get(escopo) || {};
    const ip = dados.ip === undefined ? anterior.ip || '' : dados.ip;
    const chave = dados.localKey || anterior.chave;
    if ((ip && !validarIpCamera(ip)) || !/^[a-f0-9]{64}$/.test(chave || '')) throw new Error('Informe um IP privado válido e a chave local do pareamento.');
    if (!ajustes.has(escopo) && ajustes.size >= 200) throw new Error('Limite de câmeras salvas neste computador atingido.');
    ajustes.set(escopo, { ip, chave });
    return { saved: persistir(), ip, hasKey: true };
  }
  function parar(limparAutorizacoes = false) {
    geracao++; emAndamento?.abort();
    if (limparAutorizacoes) autorizacoes.clear();
    return { stopped: true };
  }
  async function quadro(dados) {
    if (emAndamento) throw new Error('Aguarde o quadro anterior.');
    const inicio = geracao;
    const escopo = await autorizar(dados); carregar(); const ajuste = ajustes.get(escopo);
    if (!ajuste || !validarIpCamera(ajuste.ip)) throw new Error('Configure o IP da câmera e o pareamento local.');
    if (inicio !== geracao) throw new Error('Visualização encerrada.');
    if (emAndamento || agora()-ultimoPedido < 350) throw new Error('Aguarde o próximo quadro.');
    ultimoPedido = agora(); const controle = new AbortController(); emAndamento = controle;
    const prazo = setTimeout(() => controle.abort(),2500);
    try {
      const resposta = await requisitar(`http://${ajuste.ip}/pnf/preview`, { method: 'GET', headers: { Authorization: `Bearer ${ajuste.chave}` }, redirect: 'error', signal: controle.signal, cache: 'no-store' });
      if (resposta.status === 401) throw new Error('Chave local recusada. Refaça o pareamento ou informe a chave local correta.');
      if (!resposta.ok || resposta.headers.get('content-type')?.split(';')[0] !== 'image/jpeg') throw new Error('Câmera ainda sem imagem. Confira a conexão e o firmware.');
      const imagem = await lerCorpoLimitado(resposta,307200); const tamanho = validarJpeg(imagem);
      if (inicio !== geracao || controle.signal.aborted) throw new Error('Visualização encerrada.');
      return { image: 'data:image/jpeg;base64,' + imagem.toString('base64'), ...tamanho, revision: Number(resposta.headers.get('x-pnf-line-revision') || 0), receivedAt: agora() };
    } catch (erro) {
      if (erro.name === 'AbortError' || erro.name === 'TypeError') throw new Error('Sem resposta da câmera. Confira o IP e se os dois estão no mesmo Wi-Fi.');
      throw erro;
    } finally { clearTimeout(prazo); if (emAndamento === controle) emAndamento = null; }
  }
  return { consultar, configurar, quadro, parar };
}
module.exports = { criarVisualizadorCamera, validarIpCamera, validarJpeg };
