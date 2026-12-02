import testar from 'node:test';
import verificar from 'node:assert/strict';
import { spawnSync as executar } from 'node:child_process';

const enderecoFormatador = new URL('../formatar-data-calendario.mjs', import.meta.url).href;
const programa = `
  import { formatarDataCalendario } from ${JSON.stringify(enderecoFormatador)};
  console.log(JSON.stringify([
    formatarDataCalendario('2028-12-31'),
    formatarDataCalendario('2028-12-31T01:00:00Z'),
    formatarDataCalendario('data invalida'),
    formatarDataCalendario(null),
  ]));
`;

for (const [fuso, diaDoInstante] of [
  ['America/Sao_Paulo', '30/12/2028'],
  ['UTC', '31/12/2028'],
  ['Asia/Tokyo', '31/12/2028'],
]) {
  testar(`data cadastral preservada e instante no fuso ${fuso}`, () => {
    // Intl guarda o fuso ao ser criado; cada processo deve iniciá-lo antes do import.
    const resultado = executar(process.execPath, ['--input-type=module', '--eval', programa], {
      env: { ...process.env, TZ: fuso },
      encoding: 'utf8',
      timeout: 10000,
    });
    verificar.ifError(resultado.error);
    verificar.equal(resultado.status, 0, resultado.stderr);
    verificar.deepEqual(JSON.parse(resultado.stdout), ['31/12/2028', diaDoInstante, '—', '—']);
  });
}
