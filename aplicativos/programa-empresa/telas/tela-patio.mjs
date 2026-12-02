import { el as criarElemento, fmt as formatar, estadoVazio, cabecalhoPagina, cartao, navegar, botao } from '../componentes/componentes-do-programa.mjs';
import { dados } from '../dados/dados-do-programa.mjs';
import { PERMISSAO } from '@peganafrota/contracts';
import { tela, indicadorSimples, exploradorColecao, tabela } from '../componentes/listas-resumos-e-detalhes.mjs';

const rotulosPresenca = { inside: 'Sem viagem em andamento', outside: 'Em viagem', unknown: 'Sem histórico de viagem' };

export function telaPatio({ outlet: conteudoTela, setTitle: definirTitulo }) {
  definirTitulo('Pátio');
  let encerrada = false;
  const recarregar = () => {
    if (encerrada) return;
    return tela(conteudoTela, PERMISSAO.MOVEMENTS_READ, async () => { const [captura, movimentos] = await Promise.all([dados.yard(), dados.movements.recent(60)]); return { ...captura, movimentosFisicos: movimentos }; }, (captura) => {
      const veiculos = captura?.vehicles || [];
      const placas = new Map(veiculos.map((veiculo) => [veiculo.id, veiculo.plate]));
      const recentes = captura?.movements || [];
      const passagens = captura?.cameraMovements || [];
      const presenca = exploradorColecao(veiculos, {
        key: 'yard',
        placeholder: 'Buscar placa, modelo ou trajeto',
        getText: (veiculo) => `${veiculo.plate} ${veiculo.brand || ''} ${veiculo.model || ''} ${veiculo.originLabel || ''} ${veiculo.destinationLabel || ''}`,
        filters: [{
          key: 'presence', label: 'Situação', options: [['', 'Todos'], ...Object.entries(rotulosPresenca)],
          get: (veiculo) => veiculo.presence || 'unknown',
        }],
        render: (itens) => tabela(['Veículo', 'Situação da viagem', 'Última saída', 'Encerramento', 'Trajeto', ...(captura.hasCameras ? ['Última passagem na câmera'] : [])], itens.map((veiculo) =>
          criarElemento('tr', {}, [
            criarElemento('td', {}, [
              criarElemento('button', { class: 'row-link mono', text: formatar.plate(veiculo.plate), onClick: () => navegar('/veiculos/' + veiculo.id) }),
              criarElemento('p', { class: 'muted', text: `${veiculo.brand || ''} ${veiculo.model || ''}` }),
            ]),
            criarElemento('td', {}, [criarElemento('status-pill', {
              status: veiculo.presence === 'outside' ? 'in_progress' : veiculo.presence === 'inside' ? 'completed' : 'neutral',
              label: rotulosPresenca[veiculo.presence] || rotulosPresenca.unknown,
            })]),
            criarElemento('td', { text: formatar.dateTime(veiculo.departureAt) }),
            criarElemento('td', { text: formatar.dateTime(veiculo.returnAt) }),
            criarElemento('td', { text: veiculo.tripId ? `${veiculo.originLabel} → ${veiculo.destinationLabel}` : '—' }),
            ...(captura.hasCameras ? [criarElemento('td', { text: veiculo.cameraOccurredAt ? `${veiculo.cameraPresence === 'inside' ? 'Entrada' : 'Saída'} · ${formatar.dateTime(veiculo.cameraOccurredAt)} · ${veiculo.cameraName || ''}` : 'Sem passagem observada' })] : []),
          ]))),
        pageSize: 50,
      });
      return criarElemento('div', {}, [
        cabecalhoPagina({ title: 'Pátio', subtitle: 'Consulta atualizada automaticamente pelas saídas e encerramentos das viagens.' }),
        criarElemento('div', { class: 'kpi-grid patio-indicadores' }, [
          indicadorSimples('Sem viagem em andamento', captura?.inside ?? 0),
          indicadorSimples('Em viagem', captura?.outside ?? 0),
          indicadorSimples('Encerramentos hoje', captura?.entriesToday ?? 0),
          indicadorSimples('Saídas hoje', captura?.exitsToday ?? 0),
        ]),
        cartao({ title: 'Situação dos veículos', children: [criarElemento('div', { class: 'patio-consulta' }, [presenca])] }),
        cartao({ title: 'Entradas e saídas físicas', children: [
          criarElemento('p', { text: 'Registros de passagem física, independentes da situação das viagens.' }),
          botao({ label: 'Consultar entradas e saídas', onClick: () => navegar('/movimentacoes') }),
          tabela(['Quando', 'Veículo', 'Movimento', 'Observação'], (captura.movimentosFisicos || []).slice(0, 10).map(m => criarElemento('tr', {}, [
            criarElemento('td', { text: formatar.dateTime(m.occurred_at) }),
            criarElemento('td', { text: formatar.plate(placas.get(m.vehicle_id)) }),
            criarElemento('td', { text: m.movement_type === 'entry' ? 'Entrada' : 'Saída' }),
            criarElemento('td', { text: m.notes || '—' }),
          ]))),
        ] }),
        ...(captura.hasCameras ? [criarElemento('details', { class: 'collapsible-section' }, [
          criarElemento('summary', { text: `Passagens recentes nas câmeras · ${passagens.length}` }),
          passagens.length ? tabela(['Quando', 'Veículo', 'Sentido', 'Câmera / local', 'Conferência'], passagens.map((passagem) => criarElemento('tr', {}, [
            criarElemento('td', { text: formatar.dateTime(passagem.occurred_at) }),
            criarElemento('td', { class: 'mono', text: formatar.plate(passagem.plate) }),
            criarElemento('td', { text: passagem.direction === 'entry' ? 'Entrada' : 'Saída' }),
            criarElemento('td', { text: `${passagem.camera_name} · ${passagem.location_name || ''}` }),
            criarElemento('td', { text: passagem.reviewed ? 'Revisada pelo operador' : 'Duas leituras concordantes' }),
          ]))) : criarElemento('p', { class: 'muted', text: 'As passagens confirmadas aparecerão aqui. Esta observação não inicia nem encerra viagens.' }),
        ])] : []),
        criarElemento('details', { class: 'collapsible-section' }, [
          criarElemento('summary', { text: `Saídas e encerramentos recentes · ${recentes.length}` }),
          recentes.length ? tabela(['Quando', 'Veículo', 'Registro', 'Trajeto'], recentes.map((registro) => criarElemento('tr', {}, [
            criarElemento('td', { text: formatar.dateTime(registro.occurred_at) }),
            criarElemento('td', { class: 'mono', text: formatar.plate(registro.plate || placas.get(registro.vehicle_id)) }),
            criarElemento('td', { text: registro.movement_type === 'exit' ? 'Saída da viagem' : registro.trip_status === 'cancelled' ? 'Viagem interrompida' : 'Viagem encerrada' }),
            criarElemento('td', { text: `${registro.origin_label} → ${registro.destination_label}` }),
          ]))) : estadoVazio({ title: 'Sem viagens iniciadas', description: 'Os registros aparecerão quando uma viagem for iniciada ou encerrada.' }),
        ]),
      ]);
    });
  };
  const aoFocar = () => { if (document.visibilityState !== 'hidden') recarregar(); };
  const temporizador = setInterval(aoFocar, 30000);
  addEventListener('focus', aoFocar);
  recarregar();
  return () => {
    encerrada = true;
    clearInterval(temporizador);
    removeEventListener('focus', aoFocar);
    conteudoTela.__pnfLoadToken = Symbol('patio-encerrado');
  };
}
