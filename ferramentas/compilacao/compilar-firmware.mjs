import { spawnSync as executar } from 'node:child_process';
import { existsSync as existe, mkdirSync as criarPasta, writeFileSync as escrever } from 'node:fs';
import { dirname as pastaPai, join as juntar, resolve as resolver } from 'node:path';
import { fileURLToPath as arquivoDoEndereco } from 'node:url';

const raiz = resolver(pastaPai(arquivoDoEndereco(import.meta.url)), '../..');
const versaoS3 = process.argv.includes('--s3');
const local = juntar(raiz, '..', 'arduino');
const cli = process.env.PNF_ARDUINO_CLI || (existe(juntar(local, 'arduino-cli.exe')) ? juntar(local, 'arduino-cli.exe') : 'arduino-cli');
const configuracaoLocal = juntar(local, 'config.yaml');
const destino = juntar(raiz, 'artifacts', 'firmware-1.3.1-' + (versaoS3 ? 's3' : 'esp32cam'));
criarPasta(destino, { recursive: true });
const placa = versaoS3 ? 'esp32:esp32:esp32s3:PSRAM=opi,FlashSize=8M,PartitionScheme=huge_app,USBMode=hwcdc,CDCOnBoot=cdc' : 'esp32:esp32:esp32cam:PartitionScheme=huge_app';
const argumentos = ['compile', ...(existe(configuracaoLocal) ? ['--config-file', configuracaoLocal] : []), '--fqbn', placa,
  '--build-path', juntar(destino, 'construcao'), '--output-dir', juntar(destino, 'binarios'), juntar(raiz, 'dispositivos/esp32-s3/peganafrota-camera')];
console.log('Verificando firmware ' + (versaoS3 ? 'ESP32-S3' : 'AI Thinker ESP32-CAM com base MB') + '. Nenhuma gravação será feita na placa.');
const resultado = executar(cli, argumentos, { encoding: 'utf8', maxBuffer: 8*1024*1024, windowsHide: true, shell: false });
const registro = (resultado.stdout || '') + (resultado.stderr || '') + (resultado.error?.message || '');
escrever(juntar(destino, 'compilacao.txt'), registro, 'utf8');
if (resultado.status === 0) console.log('Compilação aprovada. Binários em ' + juntar(destino, 'binarios'));
else {
  console.error(registro.slice(-5000));
  console.error('Não foi confirmada a compilação. Registro em ' + juntar(destino, 'compilacao.txt'));
  if (resultado.error?.code === 'ENOENT') console.error('Instale Arduino CLI com ESP32 3.3.4 e ArduinoJson 7.4.2 ou use o workflow no GitHub.');
  process.exitCode = 1;
}
