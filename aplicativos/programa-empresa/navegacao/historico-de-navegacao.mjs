function semAberturaAutomatica(caminho) {
  const [rota, busca = ''] = caminho.split('?');
  const parametros = new URLSearchParams(busca);
  parametros.delete('novo');
  return rota + (parametros.size ? '?' + parametros : '');
}

export function criarHistoricoNavegacao() {
  const anteriores = [];
  let atual = null;
  let retornando = false;
  return {
    registrar(caminho) {
      const destino = semAberturaAutomatica(caminho);
      if (atual && atual !== destino && !retornando) {
        anteriores.push(atual);
        if (anteriores.length > 50) anteriores.shift();
      }
      atual = destino;
      retornando = false;
    },
    voltar(alternativa = '/') {
      retornando = true;
      return anteriores.pop() || alternativa;
    },
    substituir() { retornando = true; },
    limpar() { anteriores.length = 0; atual = null; retornando = false; },
  };
}
