import {
  el as criarElemento,
  fmt as formatar,
  campo,
  botao,
  modal,
  notificacao,
} from '../componentes/componentes-do-programa.mjs';
import { dados } from '../dados/dados-do-programa.mjs';
import {
  dataHoraEmpresa,
  instanteEmpresa,
  numeroInformado,
} from './apoio-operacoes.mjs';

export function abrirOperacaoViagem({
  trip: viagem,
  vehicle: veiculo,
  action: acao,
  onSubmit: enviarOperacao = (formulario) => dados.trips.operate(formulario),
  onCancel: aoCancelar,
  onDone: aoConcluir,
}) {
  const inicio = acao === 'start',
    interromper = acao === 'interrupt';
  const titulo = inicio
    ? 'Iniciar viagem'
    : interromper
      ? 'Encerrar viagem interrompida'
      : 'Concluir viagem';
  const formulario = {
    tripId: viagem.id,
    action: acao,
    odometerKm: '',
    occurredAt: '',
    locationId: '',
    reason: '',
  };
  let janela;
  let ocupado = false;
  const km = criarElemento('input', {
    class: 'input',
    type: 'number',
    min: '0',
    step: '.1',
    placeholder: inicio ? String(veiculo?.current_odometer_km ?? '') : '',
    onInput: (evento) => (formulario.odometerKm = evento.target.value),
  });
  const data = criarElemento('input', {
    class: 'input',
    type: 'datetime-local',
    value: dataHoraEmpresa(),
  });
  const corpo = criarElemento('div', {}, [
    criarElemento('p', {
      class: 'muted',
      text: [veiculo?.plate, `${viagem.origin_label} → ${viagem.destination_label}`].filter(Boolean).join(' · '),
    }),
    criarElemento('p', {
      class: 'field-hint',
      text: `Última leitura do veículo: ${formatar.km(veiculo?.current_odometer_km)}${!inicio ? `. Saída desta viagem: ${formatar.km(viagem.start_odometer_km)}` : ''}. Informe a leitura real.`,
    }),
    campo({
      id: 'odo-action',
      label: inicio ? 'Quilometragem na saída' : 'Quilometragem ao encerrar',
      required: true,
      control: km,
    }),
    inicio && Number.isFinite(Number(veiculo?.current_odometer_km))
      ? botao({ label: 'Usar última quilometragem', size: 'sm', onClick: () => {
          km.value = String(veiculo.current_odometer_km);
          formulario.odometerKm = km.value;
          km.focus();
        } })
      : null,
    campo({
      id: 'tv-op-data',
      label: inicio ? 'Data e hora da saída' : 'Data e hora do encerramento',
      required: true,
      control: data,
    }),
    interromper
      ? campo({
          id: 'tv-op-motivo',
          label: 'Motivo da interrupção',
          required: true,
          hint: 'A saída, o percurso e o motivo permanecerão no histórico.',
          control: criarElemento('textarea', {
            class: 'textarea',
            rows: '2',
            onInput: (evento) => (formulario.reason = evento.target.value),
          }),
        })
      : null,
  ]);
  const salvar = botao({
    label: inicio ? 'Confirmar saída' : 'Confirmar encerramento',
    variant: 'primary',
    onClick: async () => {
      if (ocupado) return;
      try {
        numeroInformado(formulario.odometerKm, 'um número de quilômetros');
        formulario.occurredAt = instanteEmpresa(data.value);
        if (interromper && formulario.reason.trim().length < 10)
          throw new Error('Informe um motivo com pelo menos 10 caracteres.');
        if (
          Number(formulario.odometerKm) <
          Number(inicio ? veiculo?.current_odometer_km : viagem.start_odometer_km)
        )
          throw new Error('A leitura é menor que a referência da operação. Confira o valor.');
        ocupado = true;
        atualizarConfirmacao();
        const resultado = await enviarOperacao(formulario);
        janela.close(true);
        notificacao(`${titulo}: operação registrada.`, { tone: 'success' });
        aoConcluir?.(resultado);
      } catch (erro) {
        notificacao(erro.message, { tone: 'danger' });
      } finally {
        ocupado = false;
        atualizarConfirmacao();
      }
    },
  });
  function atualizarConfirmacao() {
    salvar.disabled = ocupado;
    corpo.inert = ocupado;
  }
  function montarJanela() {
    janela = modal({
      title: titulo,
      body: corpo,
      dismissible: () => !ocupado,
      onClose: (concluida) => {
        if (!concluida) aoCancelar?.();
      },
      footer: criarElemento('div', { class: 'modal-actions' }, [
        botao({ label: 'Voltar', onClick: () => { if (!ocupado) janela.close(); } }),
        salvar,
      ]),
    });
  }
  montarJanela();
}
