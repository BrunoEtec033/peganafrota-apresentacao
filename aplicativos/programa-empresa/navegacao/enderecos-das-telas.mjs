import { redirecionar } from './trocar-tela.mjs';
import { rota } from '../componentes/componentes-do-programa.mjs';

import { tema } from '../acesso/sessao-e-permissoes.mjs';

import {
  screenDashboard as telaInicial,
  telaPatio,
  telaVeiculos,
  telaDetalheVeiculo,
  telaMotoristas,
  telaDetalheMotorista,
  telaViagens,
  telaAbastecimentos,
  telaManutencao,
  telaLocais,
  telaMovimentacoes,
  screenReports as telaListaRelatorios,
  telaUsuarios,
  telaPerfil,
} from '../telas/exportar-telas.mjs';

import { telaCameras } from '../telas/tela-cameras.mjs';
import { telaImportacao } from '../telas/tela-importar-planilha.mjs';

export function registrarRotas() {
  rota('/', telaInicial);
  rota('/patio', telaPatio);
  rota('/cameras', telaCameras);
  rota('/movimentacoes', telaMovimentacoes);
  rota('/veiculos', telaVeiculos);
  rota('/veiculos/:id', telaDetalheVeiculo);
  rota('/motoristas', telaMotoristas);
  rota('/motoristas/:id', telaDetalheMotorista);
  rota('/viagens', telaViagens);
  rota('/abastecimentos', telaAbastecimentos);
  rota('/manutencoes', telaManutencao);
  rota('/odometro', () => redirecionar('/veiculos'));
  rota('/odometro/:id', ({ params }) => redirecionar('/veiculos/' + params.id));
  rota('/locais', telaLocais);
  rota('/relatorios', telaListaRelatorios);
  rota('/importar', telaImportacao);
  rota('/empresa', () => redirecionar('/'));
  rota('/usuarios', telaUsuarios);
  rota('/perfil', (contextoLocal) => telaPerfil({ ...contextoLocal, theme: tema }));
}
