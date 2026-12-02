const PADRAO_PLACA = /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/;
export function interpretarReconhecimento(dados: any) {
  if (!dados || typeof dados !== 'object' || dados.error || dados.success === false ||
    ['error','failed','failure','denied'].includes(String(dados.status).toLowerCase())) throw new Error('OCR_RESPONSE');
  const leituras: Array<{ plate: string; confidence: number; known: boolean }> = [];
  let visitados = 0;
  function percorrer(item: any, profundidade = 0, confiancaAnterior: any = undefined) {
    if (!item || typeof item !== 'object' || profundidade > 5 || ++visitados > 64) return;
    const valor = item.confidence ?? item.confidence_score ?? item.score ?? confiancaAnterior;
    const texto = typeof valor === 'number' ? String(valor) : typeof valor === 'string' ? valor.trim() : '';
    const conhecido = /^\d+(?:\.\d+)?%?$/.test(texto);
    const numero = conhecido ? Number(texto.replace('%','')) : 0;
    const confianca = texto.endsWith('%') || numero > 1 ? numero / 100 : numero;
    for (const chave of ['number_plate','plate_number','plate']) {
      if (typeof item[chave] !== 'string') continue;
      const placa = item[chave].toUpperCase().replace(/[ -]/g,'');
      if (PADRAO_PLACA.test(placa)) leituras.push({ plate: placa,confidence: confianca,known: conhecido && confianca >= 0 && confianca <= 1 });
    }
    for (const chave of ['data','result','results','detections','plates']) {
      const filho = item[chave];
      if (Array.isArray(filho)) filho.slice(0,8).forEach((registro) => percorrer(registro,profundidade+1,valor));
      else if (filho && typeof filho === 'object') percorrer(filho,profundidade+1,valor);
    }
  }
  percorrer(dados);
  const placas = new Set(leituras.map((leitura) => leitura.plate));
  const melhor = leituras.filter((leitura) => leitura.known).sort((a,b) => b.confidence-a.confidence)[0] || leituras[0];
  return { plate: melhor?.plate || '', confidence: melhor?.known ? melhor.confidence : 0,
    known: Boolean(melhor?.known),ambiguous: placas.size > 1 };
}

async function lerResposta(resposta: Response) {
  if (!resposta.body) throw new Error('OCR_RESPONSE');
  const leitor = resposta.body.getReader(); const partes: Uint8Array[] = []; let tamanho = 0;
  try {
    while (true) {
      const {done,value} = await leitor.read(); if (done) break;
      tamanho += value.length;
      if (tamanho > 65536) { await leitor.cancel(); throw new Error('OCR_RESPONSE'); }
      partes.push(value);
    }
  } finally { leitor.releaseLock(); }
  const conteudo = new Uint8Array(tamanho); let posicao = 0;
  for (const parte of partes) { conteudo.set(parte,posicao); posicao += parte.length; }
  try { return JSON.parse(new TextDecoder().decode(conteudo)); } catch { throw new Error('OCR_RESPONSE'); }
}

export async function reconhecerImagem(imagem: Blob,chave: string,requisitar: typeof fetch = fetch) {
  if (!chave) throw new Error('OCR_NOT_CONFIGURED');
  if (imagem.size < 4 || imagem.size > 307200) throw new Error('OCR_IMAGE');
  const formulario = new FormData(); formulario.append('imageFile',imagem,'camera.jpg');
  let resposta: Response;
  try {
    resposta = await requisitar('https://www.circuitdigest.cloud/api/v1/readnumberplate',{
      method:'POST',headers:{Authorization:chave},body:formulario,redirect:'error',signal:AbortSignal.timeout(25000),
    });
  } catch { throw new Error('OCR_TEMPORARY'); }
  if (resposta.status === 429) throw new Error('OCR_QUOTA');
  if (resposta.status === 401 || resposta.status === 403) throw new Error('OCR_AUTH');
  if (!resposta.ok) throw new Error(resposta.status >= 500 ? 'OCR_TEMPORARY' : 'OCR_RESPONSE');
  return interpretarReconhecimento(await lerResposta(resposta));
}

export async function processarCaptura(servidor: any,identificador: string,chave: string,limite = 80,requisitar: typeof fetch = fetch) {
  // Sem configuração, a imagem permanece na fila; não reservar cota nem consumir tentativas.
  if (!chave) return { configured:false };
  const { data: trabalho,error } = await servidor.rpc('camera_cloud_claim',{p_capture_id:identificador,p_monthly_limit:limite});
  if (error) throw new Error('CLAIM_FAILED');
  if (!trabalho) return null;
  let leitura = {plate:'',confidence:0,known:false,ambiguous:false}; let codigo: string | null = null;
  try {
    const {data:imagem,error:falhaImagem} = await servidor.storage.from('camera-captures').download(trabalho.path);
    if (falhaImagem || !imagem) throw new Error('OCR_IMAGE');
    leitura = await reconhecerImagem(imagem,chave,requisitar);
  } catch (erro) {
    const nome = String((erro as Error).message);
    codigo = ['OCR_QUOTA','OCR_AUTH','OCR_RESPONSE','OCR_IMAGE','OCR_TEMPORARY'].includes(nome) ? nome : 'OCR_RESPONSE';
  }
  const {data:resultado,error:falha} = await servidor.rpc('camera_cloud_finish',{
    p_capture_id:trabalho.id,p_claim_id:trabalho.claimId,p_plate:leitura.plate,p_confidence:leitura.confidence,
    p_known:leitura.known,p_ambiguous:leitura.ambiguous,p_error:codigo,
  });
  if (falha) throw new Error('FINISH_FAILED');
  return resultado;
}

export async function processarPendentes(servidor: any,chave: string,limite = 80) {
  if (!chave) return;
  const {data,error} = await servidor.rpc('camera_cloud_pending',{p_limit:4});
  if (error) throw new Error('QUEUE_FAILED');
  for (const identificador of data || []) await processarCaptura(servidor,identificador,chave,limite);
}
