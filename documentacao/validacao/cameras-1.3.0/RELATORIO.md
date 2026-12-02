# Câmeras — validação da versão 1.3.0

Data desta rodada: 25/11/2026. Base: versão 1.2.7, mantendo o visual e as alterações do fluxo de viagens/pátio anteriores.

## Entrega

- Aba Câmeras reativada somente no programa da empresa, sem restaurar Empresa/Quilometragem ou lançamentos manuais do pátio.
- Configuração de linha vertical e lado de entrada, foto de teste sem OCR, pareamento AI Thinker/MB e S3, revisão com veículo/sentido/conferência/motivo e descarte auditável.
- OCR CircuitDigest no servidor. Nenhuma chave do provedor no frontend, firmware ou fonte. Credenciais próprias de dispositivo permanecem privadas, revogáveis e limitadas por empresa.
- Duas fotos concordantes, configuração atual e confiança conhecida para confirmar uma passagem. Ausência de confiança, cota, veículo, direção ou consenso exige revisão.
- Pátio mantém a consulta por viagens e acrescenta última observação física, sem inventar motorista, destino, odômetro ou encerramento.
- Firmware estima cruzamento por movimento, mantém fila local e transmite em tarefa separada. Workflow compila ESP32 clássico e S3 separadamente e executa testes C++ do rastreador.
- Corrigida a política de imagens do build: a foto privada baixada como Blob agora pode ser exibida, com verificação de decodificação e liberação da URL ao fechar.

## Executado localmente

- 302 testes dos aplicativos e pacotes, contratos do cliente/banco e configuração: aprovados.
- 55 verificações de administração de usuários na Edge Function: aprovadas.
- 44 verificações do caminho legado de câmeras no PostgreSQL: aprovadas.
- 55 verificações do novo caminho linha/nuvem no PostgreSQL: aprovadas, incluindo sentidos, inversão, calibração, replay, revisão/descarte, cota, lease, relógio, isolamento e acesso privado.
- 7 testes HTTP de recepção de câmera e 18 do OCR/novo protocolo: aprovados. O serviço externo foi simulado; a chave real não foi consumida nesses testes.
- 31 cenários de operação da frota, além das suítes de auditoria, cadastro de empresas e exclusões administrativas: aprovados com as 67 migrations em PostgreSQL descartável.
- 5 testes Python do leitor legado: aprovados. Ele não é necessário no novo fluxo.
- 6 jornadas de câmeras no Chrome: cadastro, linha/sentidos, pareamento sem chave do provedor, imagem decodificada com sobreposição, revisão/descarte e pátio separado da viagem.
- 7 jornadas sem câmera no Chrome: dashboard/menu, saída/retorno por viagens, reenvio, abastecimento, manutenção, Voltar e redirecionamento das abas antigas.
- 158 combinações de telas/temas/larguras da empresa e da administração: aprovadas, com testes funcionais dos logins/diálogos e sete modelos de importação preservados.
- Compilação dos dois aplicativos, lint, segredos, recursos locais, fronteiras, Electron e organização: aprovados. Migrations originais preservadas.

Os testes de navegador usaram dados fictícios e respostas Supabase/ponte Electron simuladas, sem alterar usuários ou registros de produção. A imagem na captura de calibração é um ícone fictício para verificar a decodificação e o desenho da linha; não é evidência de reconhecimento de placa real. A data registrada nos cenários fictícios não representa uma operação real.

## Limites e pendências externas

A compilação local do firmware foi tentada: o Windows recusou executar `xtensa-esp32-elf-g++` com `Illegal System DLL Relocation`. Isso não é aprovação nem reprovação do código C++: sua compilação e execução de testes devem ser confirmadas pelo workflow do GitHub.

Não houve homologação física, teste de câmera/USB/driver, medição de velocidade/iluminação, reconhecimento pela API real ou teste do novo instalador em um Windows limpo. A placa está com o amigo do proprietário. O guia `ATIVAR_CAMERAS.md` descreve os testes de entrada, saída, recuo, sombras, oclusão e perda de Wi-Fi necessários antes de confiar na automação.

A chave CircuitDigest fornecida no chat não foi inserida em arquivos ou enviada para o provedor nesta rodada. O segredo no Supabase, as migrations/funções em produção, o agendamento de retenção, a publicação da main/Vercel e a instalação do aplicativo precisam de configuração/publicação separadas. Preparar o código não atualiza a produção.

O reconhecimento gratuito anunciado pelo provedor é limitado; duas fotos por passagem reduzem a capacidade mensal. Consulte a cota real da conta e o guia antes de dimensionar o uso. O rastreador leve de movimento não identifica vários veículos, não controla cancela e não garante captura de todas as passagens.

O commit de implementação foi criado localmente. O envio da branch de teste foi tentado, mas falhou na autenticação: o Git tentou iniciar o gerenciador de credenciais via `sh`, bloqueado pelo Windows, e a chamada direta ao gerenciador também não disponibilizou credenciais. Nenhum workflow remoto foi executado nesta sessão. Portanto os testes C++ e os binários de firmware permanecem pendentes de execução no GitHub. O guia de atualização fornece o push da branch de teste antes da publicação da main.
