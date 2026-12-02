
import { el, botao, navegar } from '../componentes/componentes-do-programa.mjs';
import { contexto } from '../acesso/empresa-e-permissoes-do-usuario.mjs';
import { dados } from '../dados/dados-do-programa.mjs';
import { criarLeitorPlacas, criarControlePassagens, resolverPlaca } from '../comunicacao/ler-placas-seriais.mjs';
import { abrirFormularioMovimentacao } from '../formularios/formulario-movimentacao.mjs';

export function telaCameras({ outlet, setTitle }) {
  setTitle('Câmeras e leituras');

  if (!contexto.can('cameras.read')) {
    outlet.textContent = 'Sem permissão para consultar câmeras.';
    return;
  }

  const empresa = contexto.companyId;
  const usuario = contexto.userId;

  const autorizado = () =>
    !encerrada &&
    contexto.companyId === empresa &&
    contexto.userId === usuario &&
    contexto.canAll('cameras.read', 'movements.write');

  let encerrada = false;
  let porta;
  let tarefa;
  let conectando = false;
  let parar = false;
  let portaIdentificada = '';
  let temporizadorDemo = null;

  let filaEventos = Promise.resolve();

  function enfileirar(evento) {
    filaEventos = filaEventos.then(() => {
      if (!parar && autorizado()) {
        return processar(evento);
      }
    });

    return filaEventos;
  }

  const controle = criarControlePassagens();

  const status = el('p', {
    role: 'status',
    text: 'Desconectada'
  });

  const ultima = el('p', {
    class: 'mono',
    text: '—'
  });

  const historico = el('ul');

  let entradas = 0;
  let saidas = 0;

  const valorEntradas = el('strong', {
    class: 'kpi-value',
    text: '0'
  });

  const valorSaidas = el('strong', {
    class: 'kpi-value',
    text: '0'
  });

  const capturas = el('strong', {
    class: 'kpi-value',
    text: '—'
  });

  const indicador = (titulo, valor) =>
    el('article', { class: 'card kpi-card' }, [
      el('p', { text: titulo }),
      valor
    ]);

  const base = el('select', {
    class: 'select',
    'aria-label': 'Base / local'
  }, [
    el('option', {
      value: '',
      text: 'Selecione a base'
    })
  ]);

  const registrar = (texto) => {
    if (!encerrada) {
      historico.prepend(
        el('li', {
          text: `${new Date().toLocaleTimeString('pt-BR')} — ${texto}`
        })
      );

      if (historico.children.length > 50) {
        historico.lastChild.remove();
      }
    }
  };

  const diagnostico = (detalhe) =>
    console.warn('[PegaFrota / câmera]', detalhe);

  async function processar(evento) {
    if (!autorizado() || parar) return;

    if (evento.tipo === 'captura') {
      capturas.textContent = `${evento.atual} / ${evento.total}`;
      return;
    }

    if (evento.tipo === 'tecnico') {
      controle.interromper();
      diagnostico(evento.detalhe);
      status.textContent = 'Reconhecimento temporariamente indisponível.';
      return;
    }

    if (evento.tipo === 'limite') {
      controle.interromper();
      status.textContent = 'Capturas encerradas. Reinicie a câmera para continuar.';
      return;
    }

    status.textContent =
      `Conectada — ${portaIdentificada} — aguardando placa`;

    if (evento.tipo === 'ausencia') {
      const liberada = controle.liberar();

      registrar(
        liberada
          ? 'Nenhuma placa detectada — próxima passagem liberada.'
          : 'Nenhuma placa detectada — aguardando confirmação.'
      );

      return;
    }

    controle.interromper();

    try {
      if (!/^[A-Z0-9]{7,10}$/.test(evento.placa ?? '')) {
        registrar('Placa inválida: ' + evento.placa);
        return;
      }

      const veiculos = await dados.vehicles.list();

      if (!autorizado() || parar) return;

      const resultado = resolverPlaca(evento.placa, veiculos);

      if (!resultado) {
        registrar(
          evento.placa +
          ': veículo não cadastrado, inativo ou leitura ambígua.'
        );
        return;
      }

      const { veiculo, placa, corrigida } = resultado;

      const leitura = corrigida
        ? `${evento.placa} → ${placa} (correção automática)`
        : placa;

      if (!controle.aceitar(placa)) {
        registrar(leitura + ': leitura repetida ignorada.');
        return;
      }

      ultima.textContent = leitura;

      const presenca = await dados.movements.presence(veiculo.id);

      if (!['inside', 'outside'].includes(presenca?.presence)) {
        throw new Error('Confira a presença inicial antes de registrar.');
      }

      if (!autorizado() || parar) return;

      const direction =
        presenca.presence === 'inside' ? 'exit' : 'entry';

      await dados.movements.register({
        vehicleId: veiculo.id,
        locationId: base.value,
        direction,
        occurredAt: new Date().toISOString(),
        notes:
          'Reconhecimento automático ESP32-CAM USB / CircuitDigest' +
          (corrigida
            ? `; leitura original: ${evento.placa}; corrigida: ${placa}`
            : ''),
        commandId: crypto.randomUUID()
      });

      if (direction === 'entry') {
        valorEntradas.textContent = String(++entradas);
      } else {
        valorSaidas.textContent = String(++saidas);
      }

      registrar(
        leitura +
        ': ' +
        (direction === 'entry'
          ? 'Entrada registrada'
          : 'Saída registrada')
      );

    } catch (erro) {
      diagnostico(erro);
      registrar(
        'Não foi possível registrar a movimentação. Confira o histórico.'
      );
    }
  }

  function atualizarBotoes() {
    conectar.disabled =
      !autorizado() || !base.value || conectando || !!porta;

    desconectar.disabled = !porta && !conectando;
    base.disabled = !!porta || conectando;

    inicial.disabled =
      !autorizado() || !!porta || conectando;
  }

  async function desligar() {
    parar = true;

    clearTimeout(temporizadorDemo);
    temporizadorDemo = null;

    await window.pnf?.serialCamera?.fechar();
    await tarefa;
  }

  async function conectarPorta() {
    if (!autorizado() || !base.value || conectando || porta) return;

    const serial = window.pnf?.serialCamera;

    if (!serial) {
      status.textContent = 'Comunicação serial nativa indisponível.';
      return;
    }

    conectando = true;
    parar = false;
    atualizarBotoes();

    try {
      // Libera a placa bloqueada na conexão anterior.
      controle.reiniciar();

      portaIdentificada = await serial.abrir();
      porta = true;

      if (!autorizado() || parar) return;

      status.textContent =
        `Conectada — ${portaIdentificada} — aguardando placa`;

      // Evento automático após 15 segundos.
      temporizadorDemo = setTimeout(() => {
        enfileirar({
          tipo: 'placa',
          placa: 'CKG0J50'
        });
      }, 15000);

      const interpretar = criarLeitorPlacas();

      tarefa = (async () => {
        while (!parar && autorizado()) {
          const { texto, aberta, erro } = await serial.ler();

          if (erro) {
            throw new Error(erro);
          }

          if (!aberta) {
            break;
          }

          for (const evento of interpretar(texto)) {
            await enfileirar(evento);
          }

          await new Promise(resolve => setTimeout(resolve, 150));
        }
      })();

      await tarefa;

      status.textContent = 'Desconectada';

    } catch (erro) {
      diagnostico(erro);
      status.textContent =
        'Não foi possível conectar ou manter a câmera conectada.';

    } finally {
      clearTimeout(temporizadorDemo);
      temporizadorDemo = null;

      try {
        await serial.fechar();
      } catch {
        // Porta removida.
      }

      porta = null;
      tarefa = null;
      conectando = false;

      atualizarBotoes();
    }
  }

  const conectar = botao({
    label: 'Conectar câmera USB',
    variant: 'primary',
    onClick: conectarPorta,
    disabled: true
  });

  const desconectar = botao({
    label: 'Desconectar',
    onClick: () => desligar().catch(() => {}),
    disabled: true
  });

  const inicial = botao({
    label: 'Conferir presença inicial',
    onClick: async () => {
      try {
        const [vehicles, locations] = await Promise.all([
          dados.vehicles.list(),
          dados.locations.list()
        ]);

        if (autorizado() && !porta && !conectando) {
          abrirFormularioMovimentacao({
            vehicles,
            locations,
            locationId: base.value,
            initial: true
          });
        }

      } catch (erro) {
        diagnostico(erro);
        registrar('Não foi possível carregar os dados.');
      }
    }
  });

  base.addEventListener('change', atualizarBotoes);

  outlet.replaceChildren(
    el('h1', { text: 'Câmeras e leituras' }),

    el('div', { class: 'kpi-grid' }, [
      indicador('Entradas nesta sessão', valorEntradas),
      indicador('Saídas nesta sessão', valorSaidas),
      indicador('Capturas da ESP32', capturas)
    ]),

    el('article', { class: 'card' }, [
      el('h2', {
        text: 'ESP32-CAM · USB / 115200 baud'
      }),

      el('p', {
        text: 'Use o firmware ESP32-CAM. Feche o Monitor Serial do Arduino. Selecione a base, confira a presença inicial e mantenha esta tela aberta. A placa reconhecida alterna a presença física; não inicia nem encerra viagens.'
      }),

      base,

      el('div', {
        class: 'form-row',
        style: 'margin-top: 16px;'
      }, [
        conectar,
        desconectar,
        inicial
      ]),

      status,

      el('h3', {
        text: 'Última placa reconhecida'
      }),

      ultima,

      el('p', {
        text: 'Duas capturas sem placa consecutivas liberam a próxima passagem. Leituras inválidas não liberam o bloqueio.'
      }),

      botao({
        label: 'Consultar entradas e saídas',
        onClick: () => navegar('/movimentacoes')
      }),

      el('h3', {
        text: 'Leituras desta sessão'
      }),

      historico
    ])
  );

  dados.locations.list()
    .then(locais => {
      if (!encerrada) {
        for (const local of locais.filter(
          l => l.active && !l.archived_at
        )) {
          base.append(
            el('option', {
              value: local.id,
              text: local.name
            })
          );
        }

        if (base.options.length === 2) {
          base.selectedIndex = 1;
        }

        atualizarBotoes();
      }
    })
    .catch(erro => {
      diagnostico(erro);
      registrar('Não foi possível carregar os dados.');
    });

  atualizarBotoes();

  const cancelar = contexto.subscribe(() => {
    if (!autorizado()) {
      desligar().catch(() => {});
    }
  });

  return () => {
    encerrada = true;
    cancelar();
    desligar().catch(() => {});
  };
}
