import {
  el as criarElemento,
  botao,
  campo,
  modal,
  notificacao,
} from '../componentes/componentes-do-programa.mjs';
import { dadosCameras } from '../dados/dados-cameras.mjs';
import { dadosVeiculos } from '../dados/dados-veiculos.mjs';

export async function abrirFormularioRevisao(captura, { executar, mostrarImagem }) {
  try {
    const veiculos = await dadosVeiculos.list({ filters: { archived_at: 'is.null' } });
    const selecao = criarElemento(
      'select',
      { class: 'select' },
      veiculos.map((v) =>
        criarElemento('option', {
          value: v.id,
          text: `${v.plate} · ${v.brand || ''} ${v.model || ''}`,
        }),
      ),
    );
    const sentido = criarElemento('select', { class: 'select' }, [criarElemento('option', { value: '', text: 'Confira o sentido da passagem' }), criarElemento('option', { value: 'entry', text: 'Entrada' }), criarElemento('option', { value: 'exit', text: 'Saída' })]);
    sentido.value = captura.detected_direction || '';
    selecao.value = veiculos.find((veiculo) => veiculo.plate === captura.suggested_plate)?.id || '';
    const conferida = criarElemento('input', { type: 'checkbox' });
    const motivo = criarElemento('textarea', { class: 'textarea', rows: 3 });
    let janela;
    janela = modal({
      title: 'Revisar leitura de placa',
      body: criarElemento('div', {}, [
        criarElemento('p', {
          text: `Sugestão: ${captura.suggested_plate || 'sem placa'}. Confira a imagem, o veículo e o sentido antes de registrar. A passagem não inicia nem encerra uma viagem.`,
        }),
        botao({ label: 'Conferir imagem', onClick: () => mostrarImagem(captura) }),
        criarElemento('label', {}, [conferida, ' Conferi a imagem, o veículo e o sentido.']),
        campo({ id: 'rev-sentido', label: 'Sentido confirmado', control: sentido }),
        campo({ id: 'rev-veiculo', label: 'Veículo confirmado', control: selecao }),
        campo({
          id: 'rev-motivo',
          label: 'Motivo e conferência (mínimo 10 caracteres)',
          control: motivo,
        }),
      ]),
      footer: botao({
        label: 'Confirmar e registrar movimentação',
        variant: 'primary',
        onClick: () =>
          executar(async () => {
            if (!conferida.checked || !selecao.value || !sentido.value) throw new Error('Confira a imagem e selecione o veículo e o sentido.');
            await dadosCameras.revisar(captura.id, selecao.value, motivo.value, sentido.value || null);
            window.dispatchEvent(new CustomEvent('pnf:captura-processada'));
            janela.close();
          }),
      }),
    });
  } catch (erro) {
    notificacao(erro.message, { tone: 'danger' });
  }
}
