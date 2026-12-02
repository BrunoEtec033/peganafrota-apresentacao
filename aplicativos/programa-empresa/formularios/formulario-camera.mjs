import {
  el as criarElemento,
  botao,
  campo,
  modal,
  notificacao,
} from '../componentes/componentes-do-programa.mjs';
import { dadosCameras } from '../dados/dados-cameras.mjs';
import { dadosLocais } from '../dados/dados-locais.mjs';

export async function abrirFormularioCamera(camera = null, { executar } = {}) {
  try {
    const locais = await dadosLocais.eligible();
    const campos = {};
    function entrada(nome, rotulo, valor, tipo = 'text') {
      const controle = criarElemento('input', { class: 'input', type: tipo, value: valor ?? '' });
      campos[nome] = controle;
      return campo({ id: `cam-${nome}`, label: rotulo, control: controle });
    }
    const local = criarElemento(
      'select',
      { class: 'select' },
      locais
        .filter((l) => l.active && !l.archived_at)
        .map((l) => criarElemento('option', { value: l.id, text: l.name })),
    );
    local.value = camera?.location_id || locais[0]?.id || '';
    const direcao = criarElemento('select', { class: 'select' }, [
      criarElemento('option', { value: 'left', text: 'Esquerda → direita é ENTRADA' }),
      criarElemento('option', { value: 'right', text: 'Direita → esquerda é ENTRADA' }),
    ]);
    direcao.value = camera?.settings?.line?.entryFrom || 'left';
    const ativa = criarElemento('input', { type: 'checkbox' });
    ativa.checked = camera?.active ?? true;
    const automatica = criarElemento('input', { type: 'checkbox' });
    automatica.checked = camera?.automatic_enabled ?? false;
    const corpo = criarElemento('div', {}, [
      entrada('nome', 'Nome da câmera', camera?.name || ''),
      campo({ id: 'cam-local', label: 'Local', control: local }),
      campo({ id: 'cam-direcao', label: 'Sentido na imagem (a outra direção será saída)', control: direcao }),
      entrada('linha', 'Posição da linha na imagem (0,10 a 0,90)', camera?.settings?.line?.position ?? 0.5, 'number'),
      entrada('confianca', 'Confiança mínima (0,80 a 1)', camera?.min_confidence ?? 0.9, 'number'),
      entrada('limite', 'Limite de fotos por 24 horas (1 a 10000)', camera?.settings?.dailyCaptureLimit ?? 20, 'number'),
      criarElemento('p', { class: 'muted', text: 'Cada passagem usa duas fotos. Fotos de teste não usam reconhecimento. A cota do provedor é compartilhada entre suas câmeras.' }),
      entrada(
        'roi',
        'Área de passagem: esquerda, topo, direita, base (0 a 1)',
        (camera?.settings?.roi || [0, 0, 1, 1]).join(','),
      ),
      criarElemento('label', {}, [ativa, ' Câmera ativa']),
      criarElemento('br'),
      criarElemento('label', {}, [
        automatica,
        ' Registrar passagens automaticamente após conferir a foto de teste',
      ]),
      criarElemento('p', {
        text: 'Salve, pareie a câmera e peça uma foto de teste. Confira a linha e os sentidos antes de ativar. Alterar a linha ou a área desativa a automação até nova conferência. Viagens continuam sendo controladas na aba Viagens.',
      }),
    ]);
    for (const nome of ['linha', 'confianca']) { campos[nome].step = '0.01'; campos[nome].min = nome === 'linha' ? '0.1' : '0.8'; campos[nome].max = nome === 'linha' ? '0.9' : '1'; }
    if (!locais.length) corpo.prepend(criarElemento('a', { href: '#/locais', text: 'Cadastre primeiro um local de instalação em Locais e pátios.' }));
    let janela;
    janela = modal({
      title: camera ? 'Editar câmera' : 'Cadastrar câmera',
      body: corpo,
      footer: botao({
        label: 'Salvar câmera',
        variant: 'primary',
        onClick: () =>
          executar(async () => {
            await dadosCameras.salvar({
              p_camera_id: camera?.id || null,
              p_name: campos.nome.value,
              p_location_id: local.value,
              p_line_position: Number(campos.linha.value),
              p_entry_from: direcao.value,
              p_active: ativa.checked,
              p_automatic: automatica.checked,
              p_min_confidence: Number(campos.confianca.value),
              p_roi: campos.roi.value.split(',').map(Number),
              p_daily_limit: Number(campos.limite.value),
            });
            janela.close();
          }),
      }),
    });
  } catch (erro) {
    notificacao(erro.message, { tone: 'danger' });
  }
}
