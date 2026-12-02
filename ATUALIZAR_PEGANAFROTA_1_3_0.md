# Atualizar PegaNaFrota para 1.3.0

Esta versão inclui os ajustes anteriores e volta com câmeras opcionais, linha virtual no dispositivo e reconhecimento CircuitDigest no servidor. O funcionamento por viagens e o painel web continuam disponíveis sem câmera.

## Código e GitHub

Na pasta de trabalho desta entrega, a branch é `cameras-1.3.0`. Para enviar a branch de teste e permitir a compilação do firmware pelo Actions:

```powershell
git -C 'C:\Users\Lopes\Documents\Codex\2026-11-07\x20-an-x20\work\publicar-1.2.0-git' push -u origin cameras-1.3.0
```

Esse envio publica somente a branch de teste. O push desta sessão não concluiu porque o gerenciador de credenciais do Git não estava disponível; execute no seu PowerShell normal, autenticado no GitHub. Não é preciso publicar uma versão intermediária: 1.3.0 inclui as anteriores deste trabalho.

Ao extrair o ZIP em outra pasta, ele contém o código completo e não contém a pasta `.git`. Use sua cópia Git existente ou clone o repositório; não copie uma `.git` de outro projeto.

## Supabase primeiro

Dentro da raiz que contém `package.json` e `supabase/`:

```powershell
npm.cmd ci
npx.cmd --yes supabase@2.113.0 login
npx.cmd --yes supabase@2.113.0 link --project-ref jnznizrtbivrvqkskcep
npx.cmd --yes supabase@2.113.0 db push --dry-run --linked
npx.cmd --yes supabase@2.113.0 db push --linked
npm.cmd run deploy:cameras
```

O `--dry-run` só mostra o que falta; o segundo `db push` aplica. Confira a lista antes de confirmar. A migration desta entrega é `20261126000100_cameras_linha_virtual_e_nuvem.sql`; as anteriores são preservadas. Não use `db reset` na produção.

Configure `CIRCUITDIGEST_API_KEY` e `CIRCUITDIGEST_MONTHLY_LIMIT=80` nos Secrets das Edge Functions. O script `ferramentas/administracao/configurar-circuitdigest.ps1` pergunta a chave de modo oculto e configura os dois segredos. A chave não vai para o frontend nem para a ESP32.

Se você ainda não publicou as versões anteriores das funções administrativas, execute também `npm.cmd run deploy:functions`. Esta entrega só modifica `camera-intake` e `camera-maintenance`.

Confira o agendamento de limpeza privada em `ferramentas/administracao/agendar-limpeza-cameras.sql`, conforme o guia de câmeras. O agendamento também retoma processamentos pendentes. Evite criar cron duplicado.

## Publicar a versão conferida na main

Depois de atualizar o Supabase e conferir a compilação/testes do firmware:

```powershell
git -C 'C:\Users\Lopes\Documents\Codex\2026-11-07\x20-an-x20\work\publicar-1.2.0-git' push origin cameras-1.3.0:main
```

Esse comando não força alterações. Se a main tiver mudanças mais novas, não acrescente `--force`; traga e confira essas mudanças primeiro.

## Aplicativo Windows e painel

No GitHub → Actions → **Gerar instalador Windows** → **Run workflow** na branch atualizada. Aguarde Success, baixe o artefato **PegaNaFrota-Instalador-Windows**, extraia e execute **PegaNaFrota-1.3.0-Instalador.exe**. O ZIP do artefato é só o transporte; o aplicativo instalado abre pelo atalho. Instale por cima da versão anterior, com o aplicativo fechado.

A Vercel pode recompilar pela integração da `main`; confira o deployment. A chave CircuitDigest não é variável de ambiente da Vercel. O painel da administração não precisa receber a aba Câmeras: ela pertence à operação da empresa no desktop.

## Câmera do seu amigo

Siga [ATIVAR_CAMERAS.md](ATIVAR_CAMERAS.md). É preciso gravar o firmware novo uma vez, parear com Wi-Fi/chave própria, pedir uma foto de teste e calibrar a linha. Não basta conectar a placa com o código antigo. Não existe homologação física sem a placa.

Para compilar pelo GitHub, use **Verificar e gerar firmware das câmeras**. Use o artefato **AI-Thinker-MB** para ESP32 clássico; S3 exige o artefato S3.
