
export function criarLeitorPlacas() {
  let resto = '';
  let aguardando = false;

  return (trecho) => {
    const eventos = [];
    const linhas = (resto + trecho).split(/\r?\n/);

    resto = linhas.pop();

    if (resto.length > 65536) {
      resto = '';
      aguardando = false;
    }

    for (const bruto of linhas) {
      const linha = bruto.trim();

      if (linha === 'PLACA IDENTIFICADA:') {
        aguardando = true;
        continue;
      }

      if (aguardando && linha) {
        aguardando = false;
        const placa = linha.toUpperCase();

        if (/^(LIMIT EXCEEDED|RATE LIMIT EXCEEDED|ERROR|ERRO)(?:\b|$)/i.test(placa)) {
          eventos.push({ tipo: 'tecnico', detalhe: linha });
        } else if (placa === 'NULL') {
          eventos.push({ tipo: 'ausencia' });
        } else if (/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(placa)) {
          eventos.push({ tipo: 'placa', placa });
        } else {
          eventos.push({ tipo: 'invalida', placa });
        }

      } else if (/^HTTP Status: HTTP\/\S+ (?!200\b)\d{3}|^ERRO(?: API)?:|^LIMIT EXCEEDED|^RATE LIMIT EXCEEDED/i.test(linha)) {
        eventos.push({ tipo: 'tecnico', detalhe: linha });

      } else if (linha === 'Nenhuma placa identificada.') {
        eventos.push({
          tipo: 'tecnico',
          detalhe: 'Resposta sem placa explícita'
        });

      } else if (/^Captura \d+ de \d+$/.test(linha)) {
        eventos.push({
          tipo: 'captura',
          atual: Number(linha.split(' ')[1]),
          total: Number(linha.split(' ')[3])
        });

      } else if (linha === 'Limite de testes desta versao atingido.') {
        eventos.push({ tipo: 'limite' });
      }
    }

    return eventos;
  };
}

export function criarControlePassagens() {
  let ausencias = 0;
  const bloqueadas = new Set();

  return {
    aceitar(placa) {
      ausencias = 0;

      if (bloqueadas.has(placa)) {
        return false;
      }

      bloqueadas.add(placa);
      return true;
    },

    interromper() {
      ausencias = 0;
    },

    reiniciar() {
      bloqueadas.clear();
      ausencias = 0;
    },

    liberar() {
      ausencias++;

      if (ausencias < 2) {
        return false;
      }

      bloqueadas.clear();
      ausencias = 0;

      return true;
    }
  };
}

// Somente confusões visuais conhecidas e caracteres extras;
// nunca inventa caracteres ausentes.
export function resolverPlaca(leitura, veiculos) {
  const original = String(leitura).toUpperCase();
  const formato = /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/;

  if (!/^[A-Z0-9]{7,10}$/.test(original) || /^(NULL|ERROR|LIMIT)/.test(original)) {
    return null;
  }

  const cadastrados = veiculos
    .map(v => ({
      veiculo: v,
      placa: String(v.plate ?? '').toUpperCase().replace(/[- ]/g, '')
    }))
    .filter(v => formato.test(v.placa));

  const exatos = cadastrados.filter(v => v.placa === original);

  const grupos = ['0ODQ', '1IL', '2Z', '5S', '6G', '8B', '4A', '7T'];

  function compativel(placa, texto = original) {
    function buscar(i, j, trocas) {
      if (j === 7) return true;
      if (texto.length - i < 7 - j) return false;

      const a = texto[i];
      const b = placa[j];

      return (
        (
          a === b ||
          (trocas === 0 && grupos.some(g => g.includes(a) && g.includes(b)))
        ) &&
        buscar(i + 1, j + 1, trocas + (a !== b))
      ) || buscar(i + 1, j, trocas);
    }

    return buscar(0, 0, 0);
  }

  const invertida = [...original].reverse().join('');

  const candidatos = exatos.length
    ? exatos
    : cadastrados.filter(v =>
        compativel(v.placa) || compativel(v.placa, invertida)
      );

  if (candidatos.length !== 1) {
    return null;
  }

  const { veiculo, placa } = candidatos[0];

  if (veiculo.archived_at || ['inactive', 'archived'].includes(veiculo.status)) {
    return null;
  }

  return {
    veiculo,
    placa,
    corrigida: placa !== original
  };
}
