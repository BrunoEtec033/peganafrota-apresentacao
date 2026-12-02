import {
  el as criarElemento,
  botao,
  campo,
  modal,
  notificacao,
} from '../componentes/componentes-do-programa.mjs';
import { sessao } from '../acesso/sessao-do-usuario.mjs';
import { dadosCameras } from '../dados/dados-cameras.mjs';
import { carregarConfiguracao } from '../sistema/carregar-configuracao-da-interface.mjs';

export async function abrirFormularioPareamento(camera, { executar }) {
  const aviso = criarElemento('p', {
    text: 'Gerar uma nova chave desconecta a configuração anterior desta câmera. Guarde a chave fora de repositórios públicos e não compartilhe o arquivo de pareamento.',
  });
  const resultado = criarElemento('div');
  const rede = criarElemento('input', { class: 'input', maxlength: 32, autocomplete: 'off' });
  const senha = criarElemento('input', {
    class: 'input',
    type: 'password',
    maxlength: 63,
    autocomplete: 'off',
  });
  const perfil = criarElemento('select', { class: 'select' }, [
    criarElemento('option', { value: '', text: 'Identifique o modelo exato antes de parear' }),
    criarElemento('option', { value: 'ai-thinker-esp32-cam', text: 'ESP32-CAM AI Thinker com base MB (ESP32 clássico)' }),
    criarElemento('option', { value: 'esp32s3-eye', text: 'Espressif ESP32-S3-EYE' }),
    criarElemento('option', { value: 'xiao-esp32s3-sense', text: 'Seeed XIAO ESP32S3 Sense' }),
  ]);
  let segredo = null;
  modal({
    title: 'Parear câmera ESP32',
    body: criarElemento('div', {}, [
      aviso,
      campo({ id: 'par-modelo', label: 'Modelo da placa', control: perfil }),
      campo({ id: 'par-rede', label: 'Rede Wi-Fi de 2,4 GHz', control: rede }),
      campo({ id: 'par-senha', label: 'Senha da rede Wi-Fi', control: senha }),
      resultado,
    ]),
    footer: botao({
      label: 'Gerar nova chave e configuração',
      onClick: () =>
        executar(async () => {
          if (!perfil.value || !rede.value.trim())
            throw new Error(
              'Informe o modelo exato e a rede Wi-Fi. Não selecione um modelo por suposição.',
            );
          const retorno = await dadosCameras.chave(camera.id);
          const configuracao = await carregarConfiguracao();
          const bytes = crypto.getRandomValues(new Uint8Array(32));
          const chaveLocal = [...bytes].map((valor) => valor.toString(16).padStart(2, '0')).join('');
          segredo = {
            schemaVersion: 2,
            previewKey: chaveLocal,
            endpoint: `${configuracao.supabaseUrl}/functions/v1/camera-intake`,
            deviceKey: retorno.deviceKey,
            boardProfile: perfil.value,
            wifiSsid: rede.value,
            wifiPassword: senha.value,
          };
          resultado.replaceChildren(
            criarElemento('p', {
              text: 'Chave exibida somente nesta operação. Envie a linha CONFIG por USB ao firmware 1.3.1. previewKey protege somente a imagem no Wi-Fi e é diferente da chave CircuitDigest.',
            }),
            criarElemento('textarea', { class: 'textarea', readonly: true, rows: 7, value: '' }),
          );
          resultado.querySelector('textarea').value = 'CONFIG ' + JSON.stringify(segredo);
          if (window.pnf.cameraLocal?.configurar) {
            try { await window.pnf.cameraLocal.configurar({ cameraId: camera.id, accessToken: sessao.accessToken, localKey: chaveLocal }); }
            catch { notificacao('Pareamento gerado. Se a chave local não ficar guardada, copie previewKey para o quadro ao vivo.'); }
          }
          resultado.append(
            botao({
              label: 'Salvar configuração de pareamento',
              onClick: () =>
                executar(() =>
                  window.pnf.exportFile({
                    suggestedName: 'pareamento-camera',
                    format: 'json',
                    content: JSON.stringify(segredo, null, 2),
                  }),
                ),
            }),
          );
        }),
    }),
  });
}
