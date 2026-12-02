import { el as criarElemento, botao, campo } from './componentes-do-programa.mjs';
import { sessao } from '../acesso/sessao-do-usuario.mjs';

export function criarVisualizacaoCamera() {
  const ponte = window.pnf?.cameraLocal;
  let cameras = [], ativa = false, conectando = false, encerrada = false, versao = 0, temporizador, assinatura = '';
  const selecao = criarElemento('select', { class: 'select' });
  const ip = criarElemento('input', { class: 'input', placeholder: '192.168.1.50', inputmode: 'decimal', autocomplete: 'off' });
  const chave = criarElemento('input', { class: 'input', type: 'password', maxlength: 64, autocomplete: 'off', placeholder: 'Já guardada após o pareamento neste computador' });
  const mensagem = criarElemento('p', { class: 'muted', role: 'status', 'aria-live': 'polite', text: 'Selecione a câmera e informe o IP mostrado no comando STATUS da placa.' });
  const imagem = criarElemento('img', { alt: 'Imagem atual da câmera na rede local', hidden: true });
  const linha = criarElemento('div', { class: 'camera-linha', hidden: true });
  const area = criarElemento('div', { class: 'camera-area', hidden: true });
  const legenda = criarElemento('p', { class: 'muted', text: 'A linha aparecerá quando a câmera aplicar a mesma configuração do aplicativo.' });
  const horario = criarElemento('span', { class: 'muted' });
  const estado = criarElemento('span', { class: 'camera-estado', text: 'Visualização parada' });
  const quadro = criarElemento('div', { class: 'camera-quadro' }, [
    criarElemento('p', { class: 'camera-espera', text: 'A imagem ao vivo aparecerá aqui.' }), imagem, area, linha,
  ]);
  const selecionarCamera = () => cameras.find((camera) => camera.id === selecao.value);
  const dados = () => ({ cameraId: selecao.value, accessToken: sessao.accessToken });
  function parar(texto = 'Visualização parada') {
    ativa = false; conectando = false; versao++; clearTimeout(temporizador);
    estado.textContent = texto; imagem.hidden = true; linha.hidden = true; area.hidden = true;
    imagem.removeAttribute('src'); horario.textContent = ''; quadro.classList.remove('camera-recebendo');
    if (ponte) ponte.parar().catch(() => {});
  }
  async function carregarAjustes() {
    parar(); chave.value = ''; ip.value = '';
    const atual = versao;
    if (!ponte || !selecao.value) return;
    try {
      const ajuste = await ponte.consultar(dados());
      if (encerrada || atual !== versao) return;
      ip.value = ajuste.ip;
      mensagem.textContent = ajuste.hasKey ? 'Chave local guardada neste computador. Confira o IP e clique em Ver ao vivo.' : 'Pareie a câmera neste computador ou informe a chave previewKey do pareamento. Não use a chave CircuitDigest.';
    } catch (erro) { if (!encerrada && atual === versao) mensagem.textContent = String(erro.message).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, ''); }
  }
  function desenharLinha(revisao) {
    const camera = selecionarCamera(), ajuste = camera?.settings?.line;
    if (!ajuste?.enabled || revisao !== ajuste.revision) {
      linha.hidden = area.hidden = true;
      legenda.textContent = 'Aguardando a câmera aplicar a configuração da linha. A imagem continua disponível.';
      return;
    }
    linha.style.left = Number(ajuste.position)*100 + '%'; linha.hidden = false;
    const regiao = camera.settings.roi || [0,0,1,1];
    area.style.left = regiao[0]*100 + '%'; area.style.top = regiao[1]*100 + '%';
    area.style.width = (regiao[2]-regiao[0])*100 + '%'; area.style.height = (regiao[3]-regiao[1])*100 + '%'; area.hidden = false;
    legenda.textContent = `${ajuste.entryFrom === 'left' ? 'Esquerda → direita' : 'Direita → esquerda'}: ENTRADA. O sentido inverso é SAÍDA. Linha amarela; área observada tracejada.`;
  }
  async function atualizarImagem(atual) {
    if (encerrada || !ativa || atual !== versao) return;
    let espera = 500;
    const alertaAtraso = setTimeout(() => {
      if (!encerrada && ativa && atual === versao) { estado.textContent = 'Conferindo conexão · imagem parada'; imagem.style.opacity = '.35'; }
    }, 3000);
    try {
      const resposta = await ponte.quadro(dados());
      if (encerrada || !ativa || atual !== versao) return;
      if (typeof resposta.image !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(resposta.image) || resposta.image.length > 409640) throw new Error('Imagem recebida inválida.');
      const teste = new Image(); teste.src = resposta.image; await teste.decode();
      if (encerrada || !ativa || atual !== versao) return;
      imagem.src = resposta.image; imagem.hidden = false; imagem.style.opacity = '1';
      quadro.classList.add('camera-recebendo'); estado.textContent = 'Ao vivo · rede local';
      horario.textContent = 'Recebida às ' + new Date(resposta.receivedAt).toLocaleTimeString('pt-BR');
      mensagem.textContent = 'Visualização leve, cerca de 1 a 2 imagens por segundo. Não consome reconhecimento de placas.';
      desenharLinha(resposta.revision);
    } catch (erro) {
      if (encerrada || !ativa || atual !== versao) return;
      espera = 2000; estado.textContent = 'Sem comunicação · imagem parada';
      imagem.style.opacity = '.35'; mensagem.textContent = String(erro.message).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
    } finally { clearTimeout(alertaAtraso); }
    if (!encerrada && ativa && atual === versao) temporizador = setTimeout(() => atualizarImagem(atual), espera);
  }
  const iniciar = botao({ label: 'Ver ao vivo', variant: 'primary', onClick: async () => {
    if (encerrada || ativa || conectando || !ponte) return;
    conectando = true;
    mensagem.textContent = 'Conectando à câmera…';
    const atual = ++versao;
    try {
      const ajuste = await ponte.configurar({ ...dados(), ip: ip.value.trim(), ...(chave.value ? { localKey: chave.value.trim() } : {}) });
      if (encerrada || atual !== versao) return;
      chave.value = ''; ativa = true; mensagem.textContent = ajuste.saved ? 'Conectando à câmera…' : 'Conectando. A chave ficará somente na memória até fechar o aplicativo.';
      await atualizarImagem(atual);
    } catch (erro) { if (!encerrada && atual === versao) mensagem.textContent = String(erro.message).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, ''); }
    finally { if (atual === versao) conectando = false; }
  } });
  const controles = criarElemento('div', { class: 'camera-controles' }, [
    campo({ id: 'camera-ao-vivo', label: 'Câmera', control: selecao }),
    campo({ id: 'camera-ip-local', label: 'IP da câmera no Wi-Fi', control: ip }),
    criarElemento('details', {}, [criarElemento('summary', { text: 'Conectar outro computador / informar chave local' }),
      campo({ id: 'camera-chave-local', label: 'Chave local previewKey (64 caracteres)', control: chave })]),
    criarElemento('div', { class: 'form-row' }, [iniciar, botao({ label: 'Parar imagem', onClick: () => parar() })]),
    mensagem,
  ]);
  const elemento = criarElemento('section', { class: 'card camera-visualizacao' }, [
    criarElemento('h2', { text: 'Câmera ao vivo' }),
    criarElemento('p', { class: 'muted', text: 'Computador e câmera precisam estar na mesma rede local do roteador, com comunicação entre dispositivos. A imagem não é transmitida pela internet.' }),
    criarElemento('div', { class: 'camera-disposicao' }, [criarElemento('div', {}, [quadro,
      criarElemento('div', { class: 'camera-informacoes' }, [estado, horario]), legenda]), controles]),
  ]);
  if (!ponte) { iniciar.disabled = true; mensagem.textContent = 'A visualização local exige o aplicativo Windows atualizado para 1.3.1. No navegador, use as fotos de teste.'; }
  selecao.addEventListener('change', carregarAjustes);
  ip.addEventListener('input', () => { if (ativa || conectando) parar(); });
  const aoOcultar = () => { if (document.hidden && ativa) parar('Visualização pausada'); };
  document.addEventListener('visibilitychange', aoOcultar);
  return {
    elemento,
    atualizar(novas) {
      cameras = novas.filter((camera) => camera.active && camera.device_status !== 'revoked');
      iniciar.disabled = !ponte || !cameras.length;
      const novaAssinatura = cameras.map((camera) => `${camera.id}:${camera.name}`).join('|');
      if (novaAssinatura === assinatura) return;
      assinatura = novaAssinatura;
      const anterior = selecao.value;
      selecao.replaceChildren(...cameras.map((camera) => criarElemento('option', { value: camera.id, text: camera.name })));
      if (cameras.some((camera) => camera.id === anterior)) selecao.value = anterior;
      if (!anterior || anterior !== selecao.value) carregarAjustes();
      iniciar.disabled = !ponte || !cameras.length;
    },
    encerrar() { encerrada = true; parar(); document.removeEventListener('visibilitychange', aoOcultar); },
  };
}
