# Como usar o PegaNaFrota — versão 1.2.7

## Preparar os cadastros

Cadastre veículo e motorista. Para iniciar uma viagem, o veículo precisa estar disponível, e o motorista precisa estar ativo e sem outra viagem em andamento. A validade de CNH informada é conferida na saída. Origem e destino podem ser escritos diretamente na viagem; não é necessário cadastrar uma garagem.

## Sair agora ou planejar

1. Abra Nova viagem, escolha veículo e motorista e informe origem e destino.
2. Para sair agora, use Continuar para saída, confira horário e quilometragem e clique em Confirmar saída.
3. Para organizar um serviço futuro, use Salvar planejamento. O veículo e o motorista só ficam ocupados quando a viagem realmente começa.
4. Os cadastros rápidos continuam disponíveis conforme as permissões. Voltar da confirmação preserva os campos da viagem.

Datas previstas, motivo e observações ficam em Datas previstas e observações e são opcionais. A última quilometragem é uma referência; o botão Usar última quilometragem permite copiá-la após conferência.

## Encerrar

Em Viagens, clique em Concluir, informe quilometragem final e confira o horário. A leitura deve respeitar o histórico. O encerramento libera os recursos conforme as regras operacionais existentes. Use Interromper quando o serviço começou e terminou antes do previsto, registrando o motivo. Cancelar é usado para um planejamento que não chegou a iniciar.

## Consultar o pátio

O Pátio mostra os registros das viagens automaticamente, sem outro cadastro de entrada ou saída:

- Em viagem: há uma viagem iniciada e ainda não encerrada.
- Sem viagem em andamento: a última viagem real foi encerrada ou interrompida.
- Sem histórico de viagem: ainda não existe viagem iniciada para o veículo.

Planejar ou cancelar antes da saída não gera movimentação. A tabela mostra saída, encerramento e trajeto. Os registros recentes vêm das mesmas viagens e a consulta é atualizada ao abrir, ao voltar à janela e periodicamente enquanto estiver visível. Clique na placa para abrir o veículo.

A situação é baseada nos registros operacionais, não em uma medição física da localização. Encerrar uma viagem não confirma por si só que o veículo está em uma garagem específica. Passagens manuais anteriores permanecem em Entradas e saídas como histórico.

## Abastecimento e manutenção

No abastecimento, informe produto, quilometragem, quantidade e preço ou total. O sistema calcula o valor correspondente. A opção Completou o tanque? permanece para medir corretamente o consumo. O campo Posto e a explicação longa abaixo do tanque cheio foram retirados do formulário. Dados anteriores continuam preservados, inclusive ao substituir um lançamento antigo.

Na manutenção, continuam disponíveis data, quilometragem prevista e recorrência. Foi removida apenas a explicação indicada. O serviço é considerado devido quando o primeiro limite configurado é atingido.

## Navegar e consultar

As telas internas têm Voltar. Ao abrir um veículo ou motorista pela lista, o botão retorna ao caminho anterior. A busca e os filtros ficam guardados por empresa e usuário durante a sessão. Endereços antigos das abas Empresa e Quilometragem redirecionam para telas válidas.

A Visão geral mantém os gráficos e indicadores, com período fixo dos últimos 30 dias. Relatórios continua permitindo escolher períodos para análises específicas. As leituras de quilometragem necessárias para viagens, abastecimentos e manutenção continuam presentes, assim como o histórico recente nos detalhes do veículo.

Importação mantém modelos Excel/CSV, instruções, prévia, validação e retomada. Equipe, relatórios, cadastros e o painel administrativo foram preservados. A câmera continua oculta.


## Câmera opcional na versão 1.3.0

A aba Câmeras permite parear a ESP32, pedir uma foto de teste, ajustar a linha e escolher qual direção representa entrada. Duas leituras concordantes podem registrar uma passagem física. No Pátio, essa observação fica separada da situação da viagem: não altera motorista, destino, quilometragem ou encerramento. A operação sem câmera continua a mesma. Siga `ATIVAR_CAMERAS.md` antes de ativar a automação; a placa precisa de novo firmware e calibração física.
