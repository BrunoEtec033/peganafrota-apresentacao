# Validação — câmera local 1.3.1

Data desta rodada: 25/11/2026. Base 1.3.0 preservada, sem alteração nas migrations.

## Mudanças

- Quadro JPEG ao vivo no mesmo Wi-Fi/rede local, com IP configurável, chave local independente e linha/área sobrepostas somente quando a revisão coincide com a aplicada no dispositivo.
- Perda de comunicação, quadro atrasado e troca de configuração são sinalizados. Parar, trocar de câmera, sair da tela, ocultar janela ou sair da conta interrompe as requisições da visualização.
- A interface recebe apenas JPEG validado pela ponte Electron, com tamanho/dimensões limitados. Não recebe acesso livre à rede, USB, serial ou webcam.
- Processo principal confirma usuário, empresa, câmera ativa e permissão no Supabase. Revalida em até 30 segundos. Somente endereços IPv4 privados literais, porta/rota fixas, sem redirecionamento, com uma requisição por vez e prazo máximo de leitura.
- Credencial local protegida por safeStorage e separada por usuário/empresa/câmera. Se não houver criptografia, fica só na memória. Não usa a chave CircuitDigest nem envia a sessão Supabase à rede local.
- Firmware oferece somente o JPEG recente autenticado; sem controles de GPIO ou rede. A captura/observação continua independente da visualização. As duas imagens são preferencialmente retidas próximas da linha e enviadas após confirmar o cruzamento.
- Comando `npm.cmd run verificar:firmware` permite comparar a compilação em um PowerShell normal, sem gravar hardware.

## Resultados

- 336 testes dos aplicativos/pacotes, incluindo 34 testes novos do visualizador local: aprovados. Os testes novos verificam destinos recusados, limites de imagem, isolamento, credenciais, permissão, revogação, expiração e cancelamento de quadro em trânsito.
- 44 verificações do caminho legado e 55 de linha/nuvem no PostgreSQL: aprovadas. Sem alteração no banco desta versão.
- 7 testes de recepção, 18 de OCR e 55 verificações de administração de usuários: aprovados.
- 31 cenários operacionais e suítes de auditoria, cadastro e exclusões administrativas: aprovados com as 67 migrations em PostgreSQL descartável.
- 8 jornadas de câmeras no Chrome: aprovadas. O teste usa o visualizador nativo com respostas HTTP simuladas e JPEG fictício; verifica decodificação, sobreposição, sincronização, queda/reconexão, Parar e saída da aba. Não é evidência de imagem recebida de uma ESP32 real.
- 7 jornadas sem câmera: aprovadas, mantendo viagens, abastecimentos, manutenção, Voltar e redirecionamentos antigos.
- 158 combinações de tela/tema/largura nos dois aplicativos: aprovadas, incluindo logins, diálogos e sete modelos de importação.
- Verificações de compilação dos dois aplicativos, sintaxe/imports, contratos, configuração, recursos locais, segredos, fronteiras, Electron e organização: aprovadas.

A inspeção visual trata imagens ocultas sem src como espaços vazios intencionais, e exige carregamento das imagens visíveis. O ícone fictício da captura serve apenas para testar o quadro e a linha. Não representa reconhecimento ou tráfego real.

## Limites

A execução do compilador dentro da sessão do agente falhou com Illegal System DLL Relocation. A execução pelo usuário no PowerShell normal foi aprovada para AI Thinker ESP32-CAM após a correção da constante HTTP. Não foi confirmado bloqueio do Defender. A compilação para S3, a execução dos testes C++ do rastreador e a homologação física permanecem pendentes.

Não houve teste do novo instalador em Windows limpo, leitura pela API real, alteração do Supabase de produção, atualização da main/Vercel ou execução remota de Actions nesta sessão. A chave real do CircuitDigest não foi usada nem inserida em arquivos.

O hardware está com o amigo do proprietário. Enquadramento, iluminação, taxa de quadros, latência, movimento, placa legível e estabilidade física precisam ser conferidos por ele. O gatilho é movimento de um objeto pela linha; não é detecção de placa dentro da ESP32. O CircuitDigest faz a leitura posteriormente e os critérios do servidor impedem confirmação automática em casos incertos. Pedestres/sombras ainda podem gerar tentativas e o sistema não garante registrar todas as passagens sem sensores/homologação.


## Retorno do teste no PowerShell normal

O usuário executou `npm.cmd run verificar:firmware` fora da sessão do agente. O compilador iniciou e identificou o uso incorreto de `HTTPD_RESP_USE_STR` em `visualizacao_local.h`. A constante correta, confirmada no cabeçalho do ESP-IDF instalado, é `HTTPD_RESP_USE_STRLEN`; a chamada foi corrigida. A execução seguinte foi aprovada. O registro confirmou 1.304.079 bytes de programa (41%) e 66.496 bytes de variáveis globais estáticas (20%). Foram conferidos o alvo ESP32 clássico, a versão 1.3.1 no programa, os cabeçalhos compilados e as posições do bootloader/partições/programa na imagem completa de 4 MB. O SHA-256 e os dados de conferência estão em firmware-compilado.json; o registro está em compilacao-firmware.txt. Foi empacotado firmware-completo.bin para gravação no endereço 0x0. Esse resultado mostra que o compilador conseguiu iniciar fora da sessão, sem desativar proteções do Windows. Não equivale a homologação física.

A verificação de segredos passou a tratar `.bin` e `.elf` como binários. O SDK TLS contém três delimitadores PEM terminados em NUL dentro do executável; foram conferidos e não continham corpos de chaves privadas. Foi repetida a verificação com fixture: marcador no binário é ignorado e chave em arquivo de texto continua bloqueada. A chave CircuitDigest fornecida no chat não está nos binários.


## Preparação para a sala

Foram conferidos os serviços públicos do projeto: autenticação respondeu 200, consulta nova do pátio/câmera respondeu PGRST202/404 e camera-intake respondeu NOT_FOUND/404. A parte nova da câmera ainda precisa de publicação no Supabase. O usuário concluiu login no PowerShell normal; a sessão do agente continua sem acesso ao token dessa autenticação e não publicou alterações no servidor.

A geração local do instalador chegou ao empacotamento do programa, mas o Windows desta sessão recusou iniciar makensis.exe. O cache de download foi ajustado para artifacts/cache-instalador, dentro do projeto. O usuário dispensou gerar instalador; o roteiro usa npm ci e npm run desktop para abrir a versão atual, sem produzir instalador. A imagem pronta da câmera e o código para Arduino IDE foram reunidos em pacote separado, com a configuração USB e o teste físico descritos em TESTE_NA_SALA_ESP32.md.
