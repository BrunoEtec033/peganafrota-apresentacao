# Teste do PegaNaFrota na sala — versão 1.3.1

O firmware AI Thinker ESP32-CAM foi compilado e os binários foram conferidos. O teste na placa, a imagem real e o reconhecimento físico ainda precisam ser feitos na sala. Não é necessário gerar instalador: é possível abrir a versão nova pelo código.

## Antes da aula — no seu computador

### 1. Abrir a pasta correta

No PowerShell normal:

```powershell
Set-Location -LiteralPath 'C:\Users\Lopes\Documents\Codex\2026-11-07\x20-an-x20\work\publicar-1.2.0-git'
```

Os comandos seguintes partem dessa pasta. Não copie os sinais `PS`, `>` ou `>>` que aparecem no terminal.

### 2. Subir o código atualizado no GitHub

As alterações desta entrega já estão commitadas na branch local `cameras-1.3.1`:

```powershell
git push origin cameras-1.3.1:main
```

Esse comando envia todas as atualizações desta branch à main. Se houver recusa por alterações novas no GitHub, não acrescente `--force`; essas alterações precisam ser conferidas antes.

### 3. Atualizar banco e funções do Supabase

A conferência desta rodada encontrou o serviço de câmeras ausente no projeto publicado. A migration de câmeras é `20261126000100_cameras_linha_virtual_e_nuvem.sql`; a 1.3.1 não acrescenta outra migration. O comando de prévia informa exatamente o que falta no seu projeto.

Você já concluiu o login no PowerShell. Na mesma janela, rode:

```powershell
npx.cmd --yes supabase@2.113.0 link --project-ref jnznizrtbivrvqkskcep
npx.cmd --yes supabase@2.113.0 db push --dry-run --linked
```

Confira a lista. Para aplicar as migrations pendentes, rode:

```powershell
npx.cmd --yes supabase@2.113.0 db push --linked
```

Se disser que o banco está atualizado, não há migration nova a aplicar. Não use `db reset` na produção.

Publique as duas funções da câmera, sem precisar do Docker:

```powershell
npx.cmd --yes supabase@2.113.0 functions deploy camera-intake --project-ref jnznizrtbivrvqkskcep --use-api --no-verify-jwt
npx.cmd --yes supabase@2.113.0 functions deploy camera-maintenance --project-ref jnznizrtbivrvqkskcep --use-api
```

A recepção usa chave própria de dispositivo, por isso camera-intake tem autenticação diferente. Não retire a verificação da função de manutenção.

### 4. Configurar a chave CircuitDigest no servidor

No Supabase, abra seu projeto → Edge Functions → Secrets. Crie/salve:

| Nome | Valor |
|---|---|
| CIRCUITDIGEST_API_KEY | Sua chave CircuitDigest já fornecida; não use a chave anon do Supabase. |
| CIRCUITDIGEST_MONTHLY_LIMIT | 80 |

Alternativa por PowerShell, com pergunta protegida para a chave:

```powershell
& .\ferramentas\administracao\configurar-circuitdigest.ps1
```

Use apenas uma dessas formas. Se a política do PowerShell impedir o script, use a tela de Secrets; não precisa alterar as proteções do Windows. Não coloque essa chave no Git ou no código da câmera.

Referência oficial: https://supabase.com/docs/guides/functions/secrets . Para operação contínua, configure também a limpeza privada descrita em ATIVAR_CAMERAS.md e no SQL de agendamento; a publicação da função sozinha não cria o agendamento.

### 5. Rodar a versão nova sem instalador

Com o aplicativo antigo fechado:

```powershell
npm.cmd ci
npm.cmd run desktop
```

O comando desktop compila e abre os arquivos atuais da pasta. O atalho de um aplicativo antigo instalado não é atualizado por esse comando. Se o Electron não tiver sido baixado, rode `npm.cmd rebuild electron` e repita desktop.

Entre com um administrador/gerente da empresa autorizado a configurar câmeras. O administrador da plataforma web é um acesso separado; ele precisa ter acesso à empresa para operar o desktop. Confirme que a aba Câmeras e o quadro Câmera ao vivo aparecem.

## Preparar o cadastro para o teste

1. Cadastre um veículo de teste com placa brasileira válida, por exemplo **ABC1D23**. A placa mostrada à câmera deve ser exatamente a cadastrada.
2. Cadastre um local, por exemplo **Portaria de teste**, em Locais e pátios.
3. Em Câmeras, cadastre **Câmera da sala**, escolha esse local, linha em **0,50**, área inicial **0,0,1,1** e qual direção significa entrada.
4. Mantenha o registro automático desmarcado até conferir a imagem. A criação/alteração da linha deixa a câmera em revisão por segurança.

Para testar somente passagens, não é necessário iniciar viagem nem cadastrar motorista. As viagens continuam sendo registradas na aba Viagens, com seus próprios dados.

## Preparar a Arduino IDE do seu amigo

Extraia o pacote da câmera e abra **peganafrota-camera/peganafrota-camera.ino**. Mantenha estes quatro arquivos na mesma pasta:

- peganafrota-camera.ino
- perfis_camera.h
- linha_virtual.h
- visualizacao_local.h

Não cole apenas o conteúdo do .ino no programa antigo, porque os três cabeçalhos também fazem parte do firmware.

Na Arduino IDE:

1. Configure a URL oficial de placas `https://espressif.github.io/arduino-esp32/package_esp32_index.json`.
2. Instale **esp32 by Espressif Systems 3.3.4** pelo Gerenciador de Placas.
3. Instale **ArduinoJson 7.4.2** pelo Gerenciador de Bibliotecas.
4. Escolha **AI Thinker ESP32-CAM** e partição **Huge APP (3 MB, sem OTA)**. Esse binário/perfil é para ESP32 clássico com base MB, não ESP32-S3.
5. Conecte a placa por USB, selecione a porta e clique em Verificar/Gravar. Algumas bases exigem boot/reset para entrar em gravação; sigam a orientação da base usada.
6. Após gravar, reinicie em modo normal e abra o Monitor Serial a **115200**, com terminador **Nova linha**.

Se preferirem usar o binário já compilado, o pacote inclui a imagem unificada. GRAVAR_ESP32_CAM_MB.md explica a gravação no endereço 0x0 e a perda das configurações anteriores na gravação completa.

## Na sala — conectar ao aplicativo

1. Providenciem uma rede **2,4 GHz com internet**, sem tela de login de escola/hotel. Um ponto de acesso de celular pode facilitar. Conectem o computador e a ESP32 à mesma rede local e confirmem que a rede permite comunicação entre aparelhos.
2. No aplicativo, em Câmeras → **Parear câmera**, escolham **AI Thinker ESP32-CAM com base MB** e informem o Wi-Fi e a senha da rede da sala.
3. Cliquem em **Gerar nova chave e configuração**. Copiem a linha inteira **CONFIG {...}** gerada pelo aplicativo.
4. Colem essa linha no Monitor Serial e enviem. A placa salva e reinicia. Não precisam editar o C++ para colocar Wi-Fi, chave da empresa ou CircuitDigest.
5. Enviem **STATUS** pelo Monitor Serial. Confiram o Wi-Fi e anotem o IP mostrado.
6. No quadro **Câmera ao vivo**, selecionem a câmera, informem esse IP e cliquem em **Ver ao vivo**. A visualização é leve, alvo de 1–2 imagens por segundo, sem gastar a cota CircuitDigest. Se o pareamento foi gerado em outro computador, usem somente o valor **previewKey** no campo de chave local.
7. Fixem a câmera, confiram texto legível, linha e sentidos. A passagem precisa ser horizontal na imagem, de um lado da linha ao outro. Não movimentem a câmera para simular a passagem.
8. Cliquem em **Pedir foto de teste**, aguardem e abram a imagem. Ajustem linha/área se necessário. Alterações exigem nova foto da configuração atual.
9. Depois de conferir a foto, abram **Editar câmera** e ativem o registro automático. A foto de teste precisa ter sido recebida nos últimos 15 minutos.

Não dá para eliminar essa configuração inicial: a câmera precisa conhecer o Wi-Fi e ficar vinculada à empresa correta. Depois de salva, ela reconecta sozinha ao ligar nessa rede.

## Fazer a demonstração

1. Deixem a câmera fixa e a área vazia por cerca de **10–15 segundos**, após ficar online, antes da primeira passagem.
2. Mostrem a placa de teste legível de um lado por 1–2 segundos e atravessem a linha em cerca de 3 segundos, da esquerda para a direita. Comecem de um lado, atravessem a linha e cheguem ao outro lado; não iniciem já sobre a linha.
3. Aguardem a área ficar vazia e repitam no sentido contrário. Um veículo/placa de cada vez, sem sombras/pessoas cruzando junto.
4. Confiram em Câmeras a placa sugerida, o sentido e o resultado. Em Pátio, vejam **Última passagem na câmera** e **Passagens recentes nas câmeras**.
5. A situação da viagem pode continuar Sem histórico de viagem, mesmo com passagem confirmada. A câmera observa a passagem física; ela não inventa quilometragem, motorista ou encerramento.
6. Se aparecer **Revisão necessária**, abram Revisar, confiram a imagem, escolham veículo e sentido, marquem a conferência e preencham o motivo. Confiança ausente, placa inválida/desconhecida, leitura conflitante ou atraso podem exigir esse passo.

Pode ser usada uma placa impressa ABC1D23 para demonstração do fluxo, sem considerá-la homologação em veículos reais. Mantenham a placa inteira legível e não preencham quase toda a imagem; a câmera precisa enxergar o deslocamento na área. Uma leitura em papel comprova o fluxo didático, não desempenho em portaria real.

Se a câmera for movimentada ou iniciar com a placa parada ocupando a cena, reiniciem com a área vazia e refaçam a referência. Ligar só com o firmware antigo não integra o PegaNaFrota.

## Se algo não aparecer

- Sem Wi-Fi: rede deve ser 2,4 GHz, senha correta e sem portal de login.
- Online, mas pede chave CircuitDigest: confira o segredo no Supabase.
- Quadro sem resposta: confira IP, mesma rede, isolamento de convidados/clientes, firmware 1.3.1 e chave local. Não encaminhe a porta da câmera para a internet.
- Linha não aparece: aguarde a placa receber a mesma revisão da configuração do aplicativo.
- Cadastro de câmera/RPC não encontrado: publique as migrations no projeto correto.
- camera-intake não encontrado: publique a função antes do teste.
- Reconhecimento em revisão: confira placa cadastrada, legibilidade e confiança; não trate a revisão como registro automático confirmado.
- App antigo sem a aba: feche o programa instalado e abra pelo comando desktop desta pasta.

O CircuitDigest tem cota limitada. O projeto usa até 80 tentativas mensais no servidor e, normalmente, duas imagens por passagem; chamadas feitas fora do PegaNaFrota também gastam a cota da conta. Não gastem consultas com repetição desnecessária de passagem.
