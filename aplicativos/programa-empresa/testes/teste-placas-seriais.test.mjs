import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarLeitorPlacas, criarControlePassagens } from '../comunicacao/ler-placas-seriais.mjs';
test('interpreta marcador e placa mesmo com pacotes fragmentados', () => {
  const ler = criarLeitorPlacas();
  assert.deepEqual(ler('HTTP Status: 200\r\nPLACA IDENTI'), []);
  assert.deepEqual(ler('FICADA:\r\nABC1'), []);
  assert.deepEqual(ler('D23\r\n'), [{ tipo: 'placa', placa: 'ABC1D23' }]);
});
test('ignora JSON e mensagens de erro; rejeita placa inválida', () => {
  const ler = criarLeitorPlacas();
  assert.deepEqual(ler('{"number_plate":"ABC1D23"}\nERRO: Falha na captura\n'), [{tipo:'tecnico', detalhe:'ERRO: Falha na captura'}]);
  assert.deepEqual(ler('PLACA IDENTIFICADA:\nBRA2E119\n'), [{ tipo: 'invalida', placa: 'BRA2E119' }]);
  assert.deepEqual(ler('Nenhuma placa identificada.\n'), [{ tipo: 'tecnico', detalhe: 'Resposta sem placa explícita' }]);
  assert.deepEqual(ler('Limite de testes desta versao atingido.\n'), [{ tipo: 'limite' }]);
});
test('bloqueia repetição até ausência, inclusive placas intercaladas', () => {
  const c = criarControlePassagens();
  assert.equal(c.aceitar('ABC1D23'), true);
  assert.equal(c.aceitar('ABC1234'), true);
  assert.equal(c.aceitar('ABC1D23'), false);
  assert.equal(c.liberar(), false);
  assert.equal(c.liberar(), true); assert.equal(c.aceitar('ABC1D23'), true);
});

test('NULL explícito, contador e formato estrito', () => {
  const ler = criarLeitorPlacas();
  assert.deepEqual(ler('Captura 3 de 30\nPLACA IDENTIFICADA:\nNULL\nPLACA IDENTIFICADA:\nABC-1D23\n'), [{tipo:'captura',atual:3,total:30},{tipo:'ausencia'},{tipo:'invalida',placa:'ABC-1D23'}]);
});
test('leitura intermediária interrompe a sequência NULL', () => {
  const c = criarControlePassagens(); c.aceitar('ABC1D23'); c.liberar(); c.interromper();
  assert.equal(c.liberar(), false); assert.equal(c.aceitar('ABC1D23'), false);
});

import { resolverPlaca } from '../comunicacao/ler-placas-seriais.mjs';
test('corrige exemplos reais e confusões visuais', () => {
 const v = [{plate:'ABC1D28'}];
 for (const leitura of ['ASABC1D28','ASABC1ID28','ABC1D28R','ABC1028','ABC1D2B','ABC1D28']) assert.equal(resolverPlaca(leitura,v)?.placa,'ABC1D28',leitura);
 for (const leitura of ['NULL','1DCBA','XYZ9876','LIMIT EXCEEDED']) assert.equal(resolverPlaca(leitura,v),null);
});
test('prioriza exata, rejeita ambiguidade e inativos', () => {
 const v = [{plate:'ABC1D28'},{plate:'ABC1O28'}];
 assert.equal(resolverPlaca('ABC1028',v),null);
 assert.equal(resolverPlaca('ABC1D28',v)?.placa,'ABC1D28');
 assert.equal(resolverPlaca('ABC1028',[{plate:'ABC1D28',status:'inactive'}]),null);
});
test('variantes corrigidas compartilham bloqueio', () => {
 const c=criarControlePassagens(), v=[{plate:'ABC1D28'}];
 assert.equal(c.aceitar(resolverPlaca('ABC1028',v).placa),true);
 assert.equal(c.aceitar(resolverPlaca('ABC1D28R',v).placa),false);
 c.liberar(); c.liberar(); assert.equal(c.aceitar(resolverPlaca('ABC1D28',v).placa),true);
});

test('separa erros técnicos de ausência de placa', () => {
 const ler = criarLeitorPlacas();
 assert.deepEqual(ler('HTTP Status: HTTP/1.1 429 Too Many Requests\nPLACA IDENTIFICADA:\nLIMIT EXCEEDED\n'), [{tipo:'tecnico',detalhe:'HTTP Status: HTTP/1.1 429 Too Many Requests'},{tipo:'tecnico',detalhe:'LIMIT EXCEEDED'}]);
});

test('corrige leituras invertidas sem inventar caracteres ausentes', () => {
 const v = [{plate:'ABC1D28'}];
 for (const leitura of ['82D1CBA','82D1CBABR']) assert.equal(resolverPlaca(leitura,v)?.placa,'ABC1D28');
 assert.equal(resolverPlaca('82D1BC',v),null);
 assert.equal(resolverPlaca('23B5THG',[{plate:'GHT5B32'}])?.placa,'GHT5B32');
 assert.equal(resolverPlaca('82D1CBA',[{plate:'ABC1D28',status:'inactive'}]),null);
});
test('rejeita ambiguidade entre direções e preserva bloqueio', () => {
 const v = [{plate:'ABC1D28'},{plate:'A8C1D28'}];
 assert.equal(resolverPlaca('82D1CBA',v)?.placa,'ABC1D28');
 const ambos = [{plate:'ABC1D28'},{plate:'ABC1D29'}];
 assert.equal(resolverPlaca('82D1CBA',ambos)?.placa,'ABC1D28');
 const c=criarControlePassagens();
 assert.equal(c.aceitar(resolverPlaca('82D1CBA',v).placa),true);
 assert.equal(c.aceitar(resolverPlaca('ABC1D28',v).placa),false);
 assert.equal(resolverPlaca('8201CBA',[{plate:'ABC1D28'},{plate:'ABC1O28'}]),null);
});
