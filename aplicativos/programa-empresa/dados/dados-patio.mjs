import { comCache } from '../comunicacao/consultar-e-guardar-dados.mjs';
import { rpc as executarFuncaoBanco } from '../acesso/sessao-e-permissoes.mjs';
export const dadosPatio = (veiculoId = null) => comCache(
  veiculoId ? `yard:${veiculoId}` : 'yard',
  () => executarFuncaoBanco('camera_yard_snapshot', { p_vehicle_id: veiculoId }),
  5000,
);
