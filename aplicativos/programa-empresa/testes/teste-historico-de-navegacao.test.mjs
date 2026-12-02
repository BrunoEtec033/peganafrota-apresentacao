import testar from 'node:test';
import verificar from 'node:assert/strict';
import { criarHistoricoNavegacao } from '../navegacao/historico-de-navegacao.mjs';

testar('voltar dos detalhes mantém a consulta e não cria um ciclo entre duas telas', () => {
  const historico = criarHistoricoNavegacao();
  historico.registrar('/');
  historico.registrar('/veiculos?busca=ABC&pagina=2');
  historico.registrar('/veiculos/123');
  verificar.equal(historico.voltar('/veiculos'), '/veiculos?busca=ABC&pagina=2');
  historico.registrar('/veiculos?busca=ABC&pagina=2');
  verificar.equal(historico.voltar(), '/');
});
testar('atalhos voltam para a tela sem reabrir o cadastro automaticamente', () => {
  const historico = criarHistoricoNavegacao();
  historico.registrar('/abastecimentos?novo=1&veiculo=123');
  historico.registrar('/veiculos/123');
  verificar.equal(historico.voltar(), '/abastecimentos?veiculo=123');
});
testar('acesso direto tem destino seguro e limpar remove a navegação da sessão anterior', () => {
  const historico = criarHistoricoNavegacao();
  historico.registrar('/veiculos/123');
  verificar.equal(historico.voltar('/veiculos'), '/veiculos');
  historico.registrar('/veiculos');
  historico.registrar('/motoristas');
  historico.limpar();
  verificar.equal(historico.voltar(), '/');
});
testar('redirecionamento de endereço antigo não deixa a tela removida no caminho de volta', () => {
  const historico = criarHistoricoNavegacao();
  historico.registrar('/viagens');
  historico.registrar('/empresa');
  historico.substituir();
  historico.registrar('/');
  verificar.equal(historico.voltar(), '/viagens');
});
