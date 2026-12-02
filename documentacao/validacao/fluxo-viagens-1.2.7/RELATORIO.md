# Revisão da versão 1.2.7

Data da revisão: 25 de novembro de 2026. Base local: versão 1.2.6.

## Alterações solicitadas

- Empresa e Quilometragem foram retiradas do menu e das rotas operacionais do desktop. Endereços antigos redirecionam para Visão geral, Veículos ou detalhes do veículo. Empresas, leituras, permissões e históricos do banco não foram apagados.
- O Pátio passou a consultar as viagens, sem formulário de passagem, presença inicial ou seleção de garagem. Os mesmos controles também foram retirados da confirmação da viagem e dos atalhos. A consulta é atualizada ao abrir, ao voltar à janela e a cada 30 segundos enquanto visível.
- A situação atual prioriza a viagem em andamento. Sem viagem ativa, usa a última viagem realmente iniciada. Planejamentos, cancelamentos anteriores à saída e passagens manuais antigas não inventam uma situação atual.
- Os estados são Em viagem, Sem viagem em andamento e Sem histórico de viagem. Os registros recentes correspondem à saída e ao encerramento da viagem. Não se afirma uma localização física que o sistema não mediu.
- O campo Posto e a explicação longa sobre tanque cheio foram retirados do formulário de abastecimento. A opção Completou o tanque? e o cálculo correto de consumo permanecem. Substituições de lançamentos antigos preservam o posto já registrado, sem preencher um posto oculto em novos lançamentos.
- Foi retirada a explicação indicada no agendamento de manutenção. Data, quilometragem, recorrência e validações foram preservadas.
- A Visão geral mantém o visual e os gráficos, com período fixo dos últimos 30 dias, sem botões de filtro de período. O pátio e os indicadores usam a mesma consulta das viagens. Relatórios mantém a escolha de períodos.
- As telas internas receberam Voltar. Nos detalhes de veículo e motorista, o botão retorna à lista anterior. A busca passou a ser preservada, inclusive quando se abre o detalhe logo após digitar. O armazenamento de busca e filtros é separado por empresa e usuário durante a sessão.
- O Pátio usa cinco colunas para acomodar os dados e permite abrir o veículo pela placa. Os números dos quatro indicadores foram alinhados, mesmo com rótulos de duas linhas.
- A câmera continua oculta. Modelos, instruções de importação e demais funções existentes foram preservados.

## Evidências

| Verificação | Resultado |
|---|---|
| Aplicativos e pacotes | 302 testes aprovados, nenhuma falha ou teste ignorado |
| Regras do banco | 31 cenários operacionais aprovados com 66 migrations em PostgreSQL descartável via PGlite |
| Regras novas do Pátio | Sem histórico, planejamento, cancelamento antes da saída, início, encerramento, interrupção, reenvio, falha de validação e isolamento entre empresas aprovados |
| Banco administrativo | Auditoria, cadastro com rollback/repetição e exclusões com autoria e históricos preservados aprovados com a migration nova |
| Jornada no navegador | Sete jornadas aprovadas: menu/Visão geral, saída e encerramento refletidos no Pátio, abastecimento, manutenção, Voltar e endereços antigos |
| Solicitações do cliente | Jornadas sem chamadas de lançamento manual de pátio, presença inicial, configuração de garagem ou câmera |
| Revisão visual geral | 154 combinações de tela, tema e largura aprovadas; modelos de importação e diálogos conferidos |
| Acabamento final do Pátio | Conferido em claro/escuro a 1440/1024 px, com os quatro números alinhados e a tabela em cinco colunas |
| Gestão de equipe | 55 verificações do serviço aprovadas com dependências simuladas |
| Contratos e segurança | Contratos cliente/banco, configuração, recursos locais, segredos, fronteiras e 38 invariantes Electron aprovados |
| Compilação e organização | Desktop com 132 arquivos e painel com 82 arquivos; sintaxe/imports e organização aprovados; 49 migrations originais preservadas |

As jornadas de interface foram executadas no Chrome com API e ponte Electron simuladas. As regras e transações do banco foram executadas pelas migrations reais em banco descartável, incluindo repetição segura de comandos e autorização. Os testes de navegação incluem retorno com consulta, ausência de ciclo entre telas, retirada de abertura automática de formulário e redirecionamento seguro.

Após as alterações, as jornadas foram repetidas. Um teste revelou que a busca era zerada ao abrir novamente a lista; essa causa foi corrigida antes do resultado aprovado.

## Aplicação e limites

Há uma migration nova: `20261125000100_patio_calculado_pelas_viagens.sql`. Aplique-a antes de distribuir o aplicativo atualizado. Ela cria a consulta por empresa e um índice, sem transformar viagens em lançamentos manuais nem alterar passagens antigas. Os contratos legados permanecem disponíveis para preservar dados e compatibilidade de versões anteriores.

Não houve publicação no GitHub/Vercel, aplicação de migration no Supabase remoto, geração de instalador NSIS ou validação da janela nativa Windows nesta rodada. Os testes locais não equivalem a homologação de autenticação/e-mails/rede do ambiente publicado.

O guia de atualização está em `ATUALIZAR_PEGANAFROTA_1_2_7.md`, e a rotina atual está em `FLUXO_DE_USO.md`. As evidências textuais e capturas selecionadas acompanham este relatório.
