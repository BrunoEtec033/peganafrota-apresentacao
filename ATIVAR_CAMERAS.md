# Câmeras com linha virtual — versão 1.3.1

O firmware suporta ESP32-CAM AI Thinker com base USB MB e os perfis S3-EYE/XIAO S3 Sense. A base MB sozinha não identifica todos os possíveis módulos: o código enviado anteriormente usava os pinos AI Thinker. Confirme a identificação no módulo do seu amigo antes de gravar.

## Quadro ao vivo no mesmo Wi-Fi (novo na 1.3.1)

1. Atualize o aplicativo Windows e grave o firmware 1.3.1 na câmera. Pareie novamente para incluir `previewKey` no comando CONFIG.
2. Ao gerar o pareamento no aplicativo, uma chave própria de visualização é criada e guardada neste computador. Ela é diferente da chave da câmera no Supabase e da chave CircuitDigest. Havendo criptografia disponível, o Windows a protege no arquivo `cameras-locais.enc` do usuário do aplicativo; caso contrário, fica apenas na memória até fechar.
3. No Monitor Serial da placa, envie `STATUS`: a câmera mostra o IP local. Depois de obtido o IP, o USB não é necessário para assistir, mas a câmera precisa continuar alimentada.
4. Em Câmeras → **Câmera ao vivo**, selecione a câmera, informe o IP (por exemplo `192.168.1.50`) e clique **Ver ao vivo**.
5. O quadro mostra imagens JPEG em sequência, com alvo de aproximadamente 1 a 2 imagens por segundo; a taxa real depende da placa e do Wi-Fi. A linha amarela e a área tracejada aparecem quando a revisão aplicada pela câmera corresponde à configuração do aplicativo. Durante alteração, a linha fica oculta até a sincronização.
6. Ao perder comunicação, a imagem fica atenuada e marcada como parada; o aplicativo tenta reconectar. **Parar imagem**, mudar de aba, sair da conta ou ocultar a janela interrompe a visualização. Não há gravação de vídeo nesta versão.
7. Em outro computador, abra **Conectar outro computador / informar chave local**, informe o IP e somente o valor `previewKey` do pareamento. Não coloque a chave CircuitDigest nesse campo.

A imagem trafega diretamente no Wi-Fi e não consome chamadas CircuitDigest nem armazenamento de imagens do Supabase. O acesso do usuário à empresa/câmera ainda é confirmado no Supabase, inclusive periodicamente durante a visualização. É necessário internet para essa autenticação; a câmera também precisa de internet para reconhecer placas.

O endereço aceito é um IPv4 privado literal das faixas 10.*, 172.16–31.* ou 192.168.*, sem porta, domínio ou caminho adicional. A porta da câmera é 80 e o único recurso de visualização é `/pnf/preview`, protegido por chave local. O vídeo local usa HTTP autenticado na rede confiável; não é uma transmissão criptografada de ponta a ponta. Não encaminhe essa porta para a internet. A interface não recebe acesso a USB, câmera do computador, comandos ou navegação de rede livre.

Estar no mesmo SSID não basta se o roteador isolar dispositivos: redes de convidados e isolamento de clientes podem impedir comunicação. Confira a rede e reserve o IP da câmera no roteador para evitar alterações de endereço. Se o firmware antigo estiver gravado, esse quadro ainda não funcionará. Não é um serviço para assistir de outra casa/rede.

## O que acontece

1. A ESP32 acompanha uma região da imagem, com uma linha vertical configurável.
2. Um objeto precisa aparecer de um lado, atravessar a faixa da linha e se estabilizar do outro lado. Oscilar sobre a linha não basta. Iluminação global, objetos simultâneos e saltos grandes reiniciam o acompanhamento.
3. A placa guarda duas imagens diferentes próximas da linha, quando disponíveis. O envio por HTTPS só ocorre ao confirmar o cruzamento completo e seu sentido; se houver apenas uma imagem na faixa, usa a imagem de confirmação como segunda foto.
4. `camera-intake` identifica a câmera pela chave própria, guarda as imagens em área privada e chama o CircuitDigest no servidor.
5. Duas leituras concordantes, com placa brasileira válida, veículo cadastrado, confiança suficiente, sentido definido e configuração atual registram uma passagem. Casos incertos aparecem para revisão.
6. Na aba Pátio, a última passagem observada aparece separada da situação da viagem. A câmera não identifica motorista, destino nem quilometragem: não inicia nem encerra viagens sozinha.

O aplicativo pode estar fechado durante o reconhecimento. A ESP32 e o Supabase precisam de internet. Sem câmera, todas as funções de frota/viagens continuam disponíveis; não é necessário Python ou leitor local no Windows.

## Primeiro: preparar o Supabase

Atualize o código para 1.3.1. Na raiz do projeto, depois de entrar na sua conta Supabase:

```powershell
npx.cmd --yes supabase@2.113.0 login
npx.cmd --yes supabase@2.113.0 link --project-ref jnznizrtbivrvqkskcep
npx.cmd --yes supabase@2.113.0 db push --dry-run --linked
npx.cmd --yes supabase@2.113.0 db push --linked
npx.cmd --yes supabase@2.113.0 functions deploy camera-intake --project-ref jnznizrtbivrvqkskcep --use-api --no-verify-jwt
npx.cmd --yes supabase@2.113.0 functions deploy camera-maintenance --project-ref jnznizrtbivrvqkskcep --use-api
```

A nova migration é `supabase/migrations/20261126000100_cameras_linha_virtual_e_nuvem.sql`. Não reaplique migrations antigas pelo SQL Editor e não use `db reset` na produção. O dry-run mostra também atualizações anteriores que ainda estiverem pendentes.

Depois configure a chave privada do CircuitDigest. Rode:

```powershell
& .\ferramentas\administracao\configurar-circuitdigest.ps1
```

Cole a chave apenas na pergunta protegida do script. Ele cria um arquivo temporário com acesso restrito ao seu usuário, envia o segredo para o projeto e remove o arquivo ao terminar. Não coloque a chave no `.env` do aplicativo, no firmware, no GitHub, na Vercel ou no JSON de pareamento.

Alternativa pelo site: Supabase → projeto → Edge Functions → Secrets. Cadastre `CIRCUITDIGEST_API_KEY` com sua chave e `CIRCUITDIGEST_MONTHLY_LIMIT` com `80`. Nunca use a chave anon como chave do CircuitDigest.

O segredo do CircuitDigest pertence à sua conta do provedor; a chave `pnfc_...` gerada pelo aplicativo pertence a uma única câmera. São credenciais diferentes.

## Depois: atualizar o aplicativo Windows

Para o teste na sala, não é necessário gerar instalador. Na raiz do projeto atualizado, rode `npm.cmd ci` e depois `npm.cmd run desktop`, com o aplicativo antigo fechado. Isso abre a versão atual pelo código. Siga TESTE_NA_SALA_ESP32.md para os comandos completos. O atalho de uma versão antiga instalada não é atualizado por esses comandos.

Entre no programa com administrador da empresa ou gerente com acesso às câmeras. A aba **Câmeras** volta ao menu. Cadastre os veículos com placas corretas e um local de instalação em **Locais e pátios**.

## Firmware já compilado para AI Thinker/MB

O pacote `Firmware_PegaNaFrota_ESP32_CAM_MB_1.3.1.zip` contém a imagem completa para ESP32 clássico com flash de 4 MB, compilada e conferida nesta máquina. Use `firmware-completo.bin` no endereço **0x0**. A gravação completa apaga configurações e capturas locais; será necessário parear novamente. A compilação para S3 não foi confirmada nesta rodada.

Siga [GRAVAR_ESP32_CAM_MB.md](GRAVAR_ESP32_CAM_MB.md) para a gravação pelo navegador e o teste físico. Esta aprovação é de compilação e integridade dos binários, não de homologação da placa.

## Gravar na placa do seu amigo — uma vez

Não é suficiente ligar a placa com o código antigo: ele envia fotos ao CircuitDigest, mas não informa passagens ao PegaNaFrota.

Pelo GitHub Actions, use **Verificar e gerar firmware das câmeras**. Para a placa clássica com base MB, escolha o artefato **Firmware-ESP32-CAM-AI-Thinker-MB-1.3.1**. O artefato S3 é para outro processador. Só use binários de uma execução concluída com sucesso.

Também é possível compilar e gravar com Arduino IDE:

1. Adicione ao Gerenciador de Placas a URL oficial `https://espressif.github.io/arduino-esp32/package_esp32_index.json`.
2. Instale **esp32 by Espressif Systems 3.3.4** e a biblioteca **ArduinoJson 7.4.2**.
3. Abra `dispositivos/esp32-s3/peganafrota-camera/peganafrota-camera.ino`. O nome da pasta é histórico; o mesmo código agora suporta o ESP32 clássico. Mantenha `perfis_camera.h`, `linha_virtual.h` e `visualizacao_local.h` junto do `.ino`.
4. Para AI Thinker/MB, selecione **AI Thinker ESP32-CAM**, partição **Huge APP (3 MB, sem OTA)** e a porta USB correta. Esse perfil usa a PSRAM da placa; não selecione ESP32-S3 para a placa clássica.
5. Grave. Algumas bases MB exigem usar os botões de boot/reset durante a gravação: siga a identificação e orientação da sua base. Depois reinicie em modo normal e abra o Monitor Serial a **115200**, terminador **Nova linha**.

A gravação depende da placa/driver/cabo corretos. Não existe confirmação de hardware nesta entrega: a placa está com seu amigo e precisa passar pelo teste físico abaixo.

## Parear pelo aplicativo

1. Em Câmeras → **Cadastrar câmera**, escolha nome/local, linha inicialmente em `0,50` e se **esquerda → direita** significa entrada ou saída. O outro sentido é automaticamente o oposto. Salve com registro automático desmarcado.
2. Clique **Parear câmera**. Escolha **ESP32-CAM AI Thinker com base MB**, rede Wi-Fi de **2,4 GHz** do seu amigo e a senha dessa rede.
3. Gere a configuração e envie a linha `CONFIG {...}` ao seu amigo em canal privado. Ela contém senha do Wi-Fi e chave da câmera; não publique nem envie para o repositório.
4. Ele cola a linha inteira no Monitor Serial e envia. A placa guarda a configuração e reinicia. Não se deve alterar o código para colocar a chave do CircuitDigest.
5. Aguarde aparecer **Online** no aplicativo. **Configure a chave CircuitDigest no servidor** significa que o dispositivo conectou, mas o segredo do provedor ainda não foi configurado.
6. Clique **Pedir foto de teste**. Aguarde até 30 segundos e abra **Ver imagem** na captura de teste. Ela não chama o CircuitDigest.
7. Ajuste a linha e a área observada, se necessário. A linha precisa ficar dentro da área com espaço dos dois lados. Salvar alterações na linha, no lado de entrada, no local ou na área desliga o registro automático e exige nova foto de teste.
8. Com a foto atual conferida, abra **Editar** e marque o registro automático. Essa ativação exige foto da revisão atual recebida nos últimos 15 minutos.

A foto de teste continua sendo uma imagem parada enviada ao servidor. O quadro Câmera ao vivo é separado e funciona somente na mesma rede local. Mesmo usando o quadro ao vivo, solicite uma foto de teste atual antes de ativar o registro automático. `CAPTURAR` no Monitor Serial também pede somente uma foto de teste. `STATUS` informa os estados sem imprimir credenciais. `FORMATAR_FILA` apaga capturas locais pendentes e só deve ser usado conscientemente.

## Teste físico obrigatório antes de confiar na automação

- Fixe a câmera: veículo deve se deslocar visivelmente na horizontal, cruzar a linha e manter a placa legível durante a passagem. Uma câmera que só vê a lateral do carro não consegue ler a placa. Veículos vindo diretamente em direção à lente podem não cruzar a linha horizontalmente.
- Comece com pista vazia por cerca de 10 a 15 segundos para formar a referência da imagem. Use um veículo por vez, em baixa velocidade, com iluminação estável. Câmera não deve se mover. Sem flash automático, gravação de vídeo ou sensor de passagem neste firmware.
- Faça três entradas e três saídas de um veículo cadastrado. Confira cada horário, placa e sentido no aplicativo. Se inverter a imagem ou trocar de posição, refaça a calibração.
- Pare antes da linha e recue: não deve produzir passagem completa. Pare sobre a linha e oscile: não deve alternar entradas e saídas.
- Experimente duas pessoas/objetos na área, faróis, sombra e interrupção do Wi-Fi. Confira eventuais falhas/revisões e duplicidades antes de usar em operação.
- Compare a presença observada com a viagem registrada: uma passagem não deve preencher dados faltantes nem mudar a quilometragem.

É uma estimativa por movimento em uma ESP32, não um rastreador visual capaz de reconhecer e seguir vários carros. Sombras, pedestres, oclusão e enquadramento ruim ainda podem causar falhas. O sistema exige confirmação por placa; não trate movimento como certeza de veículo. Ajuste a área para excluir calçada, vegetação e fluxo de pessoas. Para tráfego intenso ou controle de cancela, é necessária outra solução/sensores e homologação adequada.

## Cota, retenção e falhas

A página oficial do CircuitDigest anuncia **100 scans/mês**: https://www.circuitdigest.cloud/anpr/. Esta versão reserva um teto de **80 tentativas/mês** no servidor, compartilhado por todas as empresas/câmeras deste projeto. São até 40 passagens completas sem novas tentativas; chamadas feitas no site ou firmware antigo também consomem a cota da conta e não são contadas pelo nosso teto. Confira o plano real na sua conta antes de dimensionar o uso.

Cada imagem da passagem usa uma chamada. Tentativas HTTP também contam no teto preventivo. A câmera não fotografa periodicamente uma pista vazia. O limite padrão de recebimento é 20 fotos/câmera em 24 horas, incluindo testes. Ao esgotar a cota, a captura fica para revisão; o restante do aplicativo continua funcionando.

Se o provedor não informar confiança, a placa continua visível, mas precisa de revisão: o sistema não transforma confiança ausente em 100%. Placas inválidas, não cadastradas, leituras conflitantes, sentido desconhecido, configuração antiga e capturas atrasadas também exigem conferência.

A fila local guarda até seis fotos e expira capturas após 15 minutos; reenvio usa os mesmos identificadores. Se lotar ou faltar energia antes da gravação, a passagem pode não ser registrada. Mais de dois minutos de atraso impede registro automático. Não é uma solução offline garantida.

Imagens são privadas e duram até 24 horas com manutenção ativa; metadados de captura têm retenção de 30 dias. A passagem confirmada permanece no histórico. Ative o agendamento em `ferramentas/administracao/agendar-limpeza-cameras.sql`: o arquivo explica os dois segredos do Vault e a chamada autenticada de manutenção. Ele também retoma a fila de OCR. Sem agendamento, a câmera online ainda retoma o OCR nos sinais periódicos, mas a limpeza não fica garantida. Não coloque a chave do CircuitDigest nesse SQL.

## Onde está cada parte

| Responsabilidade | Arquivo |
|---|---|
| Visão de câmeras e capturas | `aplicativos/programa-empresa/telas/tela-cameras.mjs` |
| Linha, sentido, limite e ativação | `aplicativos/programa-empresa/formularios/formulario-camera.mjs` |
| Configuração Wi-Fi/pareamento | `aplicativos/programa-empresa/formularios/formulario-parear-camera.mjs` |
| Conferência da leitura | `aplicativos/programa-empresa/formularios/formulario-revisar-leitura.mjs` |
| Recepção autenticada e OCR | `supabase/functions/camera-intake/` |
| Regras, consenso, cota, histórico e isolamento | `supabase/migrations/20261126000100_cameras_linha_virtual_e_nuvem.sql` |
| Visualização local autenticada | `componentes/visualizar-camera.mjs`, `sistema/visualizar-camera-local.cjs` e `dispositivos/esp32-s3/peganafrota-camera/visualizacao_local.h` |
| Movimento/linha no dispositivo | `dispositivos/esp32-s3/peganafrota-camera/linha_virtual.h` |
| Câmera, Wi-Fi, fila e TLS | `dispositivos/esp32-s3/peganafrota-camera/peganafrota-camera.ino` |
| Testes no PostgreSQL e C++ | `ferramentas/testes/cameras/` |
| Compilação dos dois processadores | `.github/workflows/verificar-camera.yml` |

O leitor Python/Windows anterior permanece apenas como referência de compatibilidade e não integra o instalador nem este fluxo.
