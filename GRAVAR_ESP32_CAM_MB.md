# Gravar PegaNaFrota 1.3.1 na ESP32-CAM com base MB

Este pacote contém firmware já compilado para ESP32 clássico AI Thinker ESP32-CAM, com PSRAM e flash de 4 MB. A base MB é o adaptador USB; confirme que o módulo da câmera é AI Thinker/compatível com os pinos usados no projeto. Este arquivo não é para ESP32-S3.

A compilação foi aprovada no PowerShell normal do proprietário. O programa ocupa 1.304.079 bytes de 3.145.728 disponíveis (41%). Isso confirma compilação; câmera, Wi-Fi, reconhecimento e desempenho ainda precisam do teste físico.

## Arquivo para gravar

Use `firmware-completo.bin`, com exatamente 4.194.304 bytes, no endereço **0x0**. É uma imagem unificada, já contendo bootloader, tabela de partições e programa. Não grave este arquivo completo em 0x1000 nem em 0x10000.

A gravação completa substitui o programa e apaga configurações/capturas locais anteriores. Guarde o que precisar antes e esteja preparado para parear novamente. Nenhuma chave CircuitDigest, senha de Wi-Fi ou credencial de empresa está embutida neste binário.

## Gravação pelo navegador

1. Extraia o ZIP. Conecte a ESP32-CAM com base MB por um cabo USB de dados. Feche o Monitor Serial da Arduino IDE ou qualquer programa usando a mesma porta.
2. Abra Chrome ou Edge e acesse a ferramenta oficial: https://espressif.github.io/esptool-js/ . Use a conexão serial padrão; no Windows não é necessário ativar a opção WebUSB (CH340).
3. Conecte e selecione a porta da placa na janela do navegador. Se não houver conexão, confira cabo/driver/porta e o modo de gravação indicado para a sua base MB; algumas exigem boot/reset. Confira que o chip detectado é ESP32 clássico antes de continuar.
4. Na área Program, escolha **somente** `firmware-completo.bin`, com Flash Address **0x0**. Quando houver opção Keep, preserve os parâmetros do arquivo. Não adicione os arquivos separados do programa.
5. Inicie a gravação e aguarde a conclusão/verificação. Não desconecte durante a escrita. Depois, desconecte a ferramenta serial e reinicie a placa em modo normal, sem manter o modo de gravação ativo.

Não use opções de força para ignorar incompatibilidade de chip ou proteção de flash. Se a ferramenta recusar a imagem, confira o modelo com o responsável pelo projeto.

Referência oficial de endereços e gravação: https://docs.espressif.com/projects/esptool/en/latest/esp32/esptool/basic-commands.html . O endereço 0x0 acima foi conferido para este arquivo unificado específico.

## Parear depois de gravar

1. No aplicativo Windows atualizado para 1.3.1, cadastre uma câmera com local e linha/sentido, ainda com registro automático desmarcado.
2. Em Parear câmera, escolha AI Thinker ESP32-CAM com base MB, informe a rede Wi-Fi de 2,4 GHz e gere a configuração. O responsável precisa ter atualizado o Supabase e configurado a chave CircuitDigest no servidor.
3. Abra o Monitor Serial a **115200**, com terminador **Nova linha**, e envie a linha inteira `CONFIG {...}` gerada pelo aplicativo. Ela contém credenciais privadas: não publique em Git nem em grupos abertos. A placa salva e reinicia.
4. Envie `STATUS` pelo Monitor Serial e veja o IP local. No aplicativo, com computador e câmera na mesma rede, informe o IP no quadro Câmera ao vivo e clique Ver ao vivo. Se o pareamento foi criado em outro computador, informe somente o valor previewKey no campo de chave local.
5. Peça uma foto de teste no aplicativo, confira linha/área/sentidos e então ative o registro automático. A imagem ao vivo não substitui a foto de teste exigida para ativação.
6. Faça entradas, saídas, parada/recuo antes da linha e teste de perda do Wi-Fi. Confira placa, horário, sentido e possíveis revisões. Não considere o sistema homologado só porque compilou ou ligou.

Depois de configurar, o USB não precisa ficar conectado ao computador, mas a placa precisa continuar alimentada. O quadro ao vivo fica na rede local; o reconhecimento das placas depende da internet e da cota CircuitDigest. A câmera registra passagens; não inventa motorista/quilometragem nem encerra viagens sem seus dados.

O guia completo ATIVAR_CAMERAS.md está no pacote-fonte do PegaNaFrota.
