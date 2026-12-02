# Atualizar e testar a versão 1.3.1

Esta entrega contém a versão 1.3.0 e acrescenta o quadro ao vivo no mesmo Wi-Fi, com autenticação local própria, linha sincronizada e retenção das fotos próximas da linha. Não exige migration nova além das migrations já incluídas na 1.3.0.

## Testar o compilador fora da sessão do Codex

O erro observado foi `Illegal System DLL Relocation` ao iniciar `xtensa-esp32-elf-g++`. Também houve falha ao iniciar o gerenciador de credenciais do Git. Não foi identificada uma detecção do Defender que explique esses erros; não desative antivírus, firewall ou proteções do Windows para tentar corrigir sem diagnóstico.

Atualize e reinicie o Codex. Para comparar com uma execução normal do Windows, abra o PowerShell pelo menu Iniciar e rode:

```powershell
Set-Location -LiteralPath 'C:\Users\Lopes\Documents\Codex\2026-11-07\x20-an-x20\work\publicar-1.2.0-git'
npm.cmd run verificar:firmware
```

Esse comando compila para **AI Thinker ESP32-CAM com base MB** e não grava a placa. Usa o Arduino CLI/core/biblioteca já instalados neste computador. Em outra máquina, instale Arduino CLI, Arduino ESP32 3.3.4 e ArduinoJson 7.4.2. O registro fica em `artifacts/firmware-1.3.1-esp32cam/compilacao.txt`. Se aprovar, os binários ficam na subpasta `binarios/`.

No primeiro teste do usuário, o compilador iniciou no PowerShell normal e apontou uma constante HTTP incorreta; essa constante já foi corrigida nesta pasta e nos ZIPs. A execução seguinte foi aprovada para AI Thinker ESP32-CAM. O pacote de binário e as instruções estão em GRAVAR_ESP32_CAM_MB.md. O comando continua disponível para reproduzir a compilação.

Se funcionar no PowerShell e falhar apenas na sessão do agente, isso aponta para compatibilidade/permissões do ambiente de execução do Codex; não é motivo para excluir pastas inteiras do antivírus. Se falhar também no PowerShell, precisamos analisar o erro do compilador, reparar a instalação das ferramentas ou usar a compilação Linux no GitHub. O usuário pode fornecer esse resultado para a análise continuar.

Referência oficial sobre o ambiente Windows do Codex: https://learn.chatgpt.com/docs/windows/windows-sandbox. Se necessário, envie diagnósticos pelo suporte do aplicativo. A autorização de arquivos/rede do projeto não garante corrigir problemas de carregamento de DLLs.

## Enviar a branch de teste ao GitHub

Na mesma pasta, em seu PowerShell normal e com sua conta GitHub autenticada:

```powershell
git push -u origin cameras-1.3.1
```

Se pedir autenticação, conclua o login da sua conta pelo navegador. O login do site GitHub e a autenticação usada pelo Git são etapas distintas. O envio publica a branch de teste; não altera a main. Nesta sessão, o Git não conseguiu obter as credenciais e nenhum novo workflow remoto foi executado.

Em GitHub → Actions → **Verificar e gerar firmware das câmeras**, confira a execução da branch. Ela testa o rastreador em C++ e compila separadamente o ESP32 clássico e o ESP32-S3. Só use os artefatos de uma execução concluída com sucesso. Para sua placa, escolha **Firmware-ESP32-CAM-AI-Thinker-MB-1.3.1**.

## Supabase e publicação

Se já aplicou a versão 1.3.0, esta atualização não acrescenta tabelas nem altera funções do Supabase. Se ainda não aplicou, execute os passos de `ATIVAR_CAMERAS.md`: migrations, camera-intake, camera-maintenance, chave CircuitDigest e manutenção privada. O segredo CircuitDigest continua somente no servidor.

Após conferir o firmware e atualizar o Supabase quando necessário, publique:

```powershell
git push origin cameras-1.3.1:main
```

Não use `--force` se houver alterações novas na main: elas precisam ser trazidas e conferidas. Depois gere o instalador em **Gerar instalador Windows**, selecionando a branch atualizada. Baixe e execute `PegaNaFrota-1.3.1-Instalador.exe`, com o programa anterior fechado. O ZIP-fonte não atualiza sozinho o programa instalado. A Vercel pode recompilar pela integração da main; não recebe a chave do CircuitDigest.

## Ativar a imagem ao vivo

1. Seu amigo grava o firmware 1.3.1 na placa e recebe o novo comando CONFIG gerado no aplicativo. A configuração inclui `previewKey`, uma chave exclusiva para a imagem na rede local.
2. No Monitor Serial, ele envia STATUS e informa o IP mostrado pela câmera.
3. No computador da mesma rede, em Câmeras → Câmera ao vivo, informe o IP e clique Ver ao vivo. Se o pareamento foi gerado nesse computador, a chave já fica guardada. Em outro computador, informe o valor previewKey no campo de chave local.
4. Confira o enquadramento, a linha e o sentido. Mesmo com o quadro ao vivo, peça uma foto de teste atual para o servidor antes de ativar o registro automático.

A meta é uma visualização leve de cerca de 1–2 imagens por segundo, sem gravação e sem consumir reconhecimento CircuitDigest. A taxa real e a captura física dependem da placa, Wi-Fi, posição e iluminação. O disparo das fotos acompanha o movimento na própria ESP32 e não depende de manter o quadro aberto.

O [guia de câmeras](ATIVAR_CAMERAS.md) explica a configuração, limitações da rede, fila, quota e os testes obrigatórios com a placa. O vídeo usa HTTP autenticado na rede local confiável; não encaminhe a porta da câmera para a internet. Usuário/empresa/permissão ainda são confirmados no Supabase.
