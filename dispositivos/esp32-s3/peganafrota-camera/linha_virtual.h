#pragma once
#include <stdint.h>
#include <math.h>
#include <stdlib.h>

// Estado pequeno e independente do Arduino, também executado nos testes do projeto.
class LinhaVirtual {
  int ladoInicial=0, estaveis=0, opostos=0, vazios=0;
  float anterior=0, inicio=0;
  uint32_t iniciado=0, ultimo=0;
  bool faixa=false, bloqueada=false;
public:
  bool fotografar=false;
  void reiniciar() { ladoInicial=estaveis=opostos=vazios=0; faixa=bloqueada=fotografar=false; ultimo=0; }
  int atualizar(float centro, bool valido, bool ambiguo, uint32_t agora, float linha) {
    fotografar=false;
    if (ambiguo) { reiniciar(); bloqueada=true; return 0; }
    if (!valido) {
      if (++vazios >= 8) reiniciar();
      return 0;
    }
    vazios=0;
    if (bloqueada) return 0;
    if (ultimo && (agora-ultimo > 900 || fabsf(centro-anterior) > .22f)) {
      reiniciar(); bloqueada=true; return 0;
    }
    ultimo=agora; anterior=centro;
    int lado=centro < linha-.06f ? -1 : centro > linha+.06f ? 1 : 0;
    if (!ladoInicial) {
      if (!lado) { estaveis=0; return 0; }
      if (estaveis && (inicio < linha ? -1 : 1) != lado) estaveis=0;
      inicio=centro;
      if (++estaveis >= 3) { ladoInicial=lado; iniciado=agora; }
      return 0;
    }
    if (agora-iniciado > 6500) { reiniciar(); bloqueada=true; return 0; }
    if (!lado) { faixa=true; fotografar=true; }
    if (lado == -ladoInicial && faixa && fabsf(centro-inicio) >= .18f) {
      if (++opostos >= 2) { int sentido=ladoInicial == -1 ? 1 : -1; reiniciar(); bloqueada=true; return sentido; }
    } else opostos=0;
    return 0;
  }
};

class FundoMovimento {
  uint16_t fundo[32*24]={};
  uint8_t mascara[32*24]={};
  uint16_t fila[32*24];
  int aquecimento=0;
public:
  void reiniciar() { aquecimento=0; }
  // Uma única região predominante. Sombras, reflexos e dois veículos exigem revisão/calibração.
  bool localizar(const uint8_t *cinza,float &centro,bool &ambiguo) {
    ambiguo=false;
    if (!aquecimento) for(int i=0;i<768;i++) fundo[i]=cinza[i]*16;
    int alterados=0;
    for(int i=0;i<768;i++) { mascara[i]=abs((int)cinza[i]-(int)(fundo[i]/16))>25; alterados+=mascara[i]; }
    if (aquecimento < 20 || alterados > 500) {
      for(int i=0;i<768;i++) fundo[i]=(fundo[i]*3+cinza[i]*16)/4;
      if(alterados>500) { aquecimento=0; ambiguo=true; } else aquecimento++;
      return false;
    }
    int maior=0,segundo=0,somaMaior=0;
    for(int origem=0;origem<768;origem++) if(mascara[origem]) {
      int fim=1,total=0,soma=0; fila[0]=origem; mascara[origem]=0;
      for(int atual=0;atual<fim;atual++) {
        int pos=fila[atual],x=pos%32,y=pos/32; total++; soma+=x;
        int vizinhos[4]={x>0?pos-1:-1,x<31?pos+1:-1,y>0?pos-32:-1,y<23?pos+32:-1};
        for(int vizinho:vizinhos) if(vizinho>=0 && mascara[vizinho]) { mascara[vizinho]=0; fila[fim++]=vizinho; }
      }
      if(total>maior) { segundo=maior; maior=total; somaMaior=soma; } else if(total>segundo) segundo=total;
    }
    ambiguo=maior>380 || (segundo>=12 && segundo>maior/3);
    if(maior<12) { for(int i=0;i<768;i++) fundo[i]=(fundo[i]*31+cinza[i]*16)/32; return false; }
    centro=((float)somaMaior/maior+.5f)/32;
    return !ambiguo;
  }
};
