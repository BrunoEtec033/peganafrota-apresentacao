# Atualização 1.2.7

Esta versão retira as abas Empresa e Quilometragem do desktop, os controles manuais de passagem pelo pátio, o filtro de período da Visão geral, o campo Posto e os textos indicados nos formulários. Acrescenta Voltar nas telas internas e mantém a busca ao retornar às listas.

## Atualizar o Supabase antes de distribuir o aplicativo

Há uma migration nova: `supabase/migrations/20261125000100_patio_calculado_pelas_viagens.sql`. Ela cria uma consulta do pátio baseada nas viagens e um índice para o histórico. Não apaga veículos, empresas, leituras ou passagens anteriores.

No PowerShell, dentro da pasta que contém `package.json` e `supabase/`, execute:

```powershell
npx.cmd --yes supabase@2.113.0 link --project-ref jnznizrtbivrvqkskcep
npx.cmd --yes supabase@2.113.0 db push --dry-run --linked
npx.cmd --yes supabase@2.113.0 db push --linked
```

Se for solicitada autenticação, execute `npx.cmd --yes supabase@2.113.0 login` e repita a etapa. O comando com `--dry-run` somente mostra as migrations pendentes; o seguinte as aplica. Se aparecer erro, resolva essa etapa antes de prosseguir. Versões anteriores pendentes também serão aplicadas em ordem.

As funções administrativas não foram alteradas nesta revisão. O verificador `npm run backend:verify` passa a exigir a migration e a assinatura `public.trip_yard_snapshot(uuid)`.

## Publicar o código e gerar o aplicativo

Na cópia preparada nesta conversa, a versão está na branch `interface-1.2.7`. Depois de atualizar o banco, o envio à main pode ser feito com:

```powershell
git push origin interface-1.2.7:main
```

Se o Git rejeitar o envio por divergência de histórico, não force a atualização: confira a diferença entre as branches antes de continuar.

Na integração existente da Vercel, confira o resultado da publicação. Em GitHub Actions, execute **Gerar instalador Windows** na branch **main**. Baixe o artefato e execute `PegaNaFrota-1.2.7-Instalador.exe`, com o aplicativo fechado. O código-fonte ou o ZIP não atualizam uma instalação já existente automaticamente.

Esta entrega não publicou o código, não aplicou a migration no Supabase remoto e não gerou ou instalou um novo executável.

## Conferir após atualizar

1. Abra o desktop e confira que Empresa e Quilometragem não aparecem no menu.
2. Inicie uma viagem. No Pátio, o veículo deve aparecer como Em viagem, com a saída registrada.
3. Encerre a viagem. O Pátio deve mostrar Sem viagem em andamento e o horário do encerramento.
4. Planejar ou cancelar antes de iniciar não deve gerar saída nem encerramento.
5. Abra os detalhes de um veículo por uma busca e use Voltar para retornar à lista.

O pátio acompanha o estado registrado nas viagens. Não representa uma medição independente da localização física do veículo. Registros manuais anteriores continuam preservados no histórico, e a quilometragem necessária para viagens, combustível e manutenção permanece funcionando.
