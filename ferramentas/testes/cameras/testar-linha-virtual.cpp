#include <assert.h>
#include <stdio.h>
#include <initializer_list>
#include "../../../dispositivos/esp32-s3/peganafrota-camera/linha_virtual.h"
int main() {
  int verificacoes=0;
  auto conferir=[&](bool resultado){ assert(resultado); verificacoes++; };
  float ida[]={.15,.16,.17,.22,.30,.40,.48,.52,.60,.65,.75};
  for(int sentido: {1,-1}) {
    LinhaVirtual linha; int total=0; uint32_t tempo=100;
    for(float x:ida) { total+=linha.atualizar(sentido==1?x:1-x,true,false,tempo,.5); tempo+=200; }
    conferir(total==sentido);
    for(int i=0;i<20;i++) conferir(linha.atualizar(i%2?.8:.75,true,false,tempo+=200,.5)==0);
    for(int i=0;i<8;i++) linha.atualizar(0,false,false,tempo+=200,.5);
    total=0; for(float x:ida) total+=linha.atualizar(sentido==1?x:1-x,true,false,tempo+=200,.5);
    conferir(total==sentido);
  }
  {
    LinhaVirtual linha; uint32_t tempo=100;
    for(float x:{.49,.51,.48,.52,.5,.53,.48,.51}) conferir(linha.atualizar(x,true,false,tempo+=200,.5)==0);
  }
  {
    LinhaVirtual linha; uint32_t tempo=100;
    for(float x:{.2,.2,.2,.3,.4,.5,.49,.4,.3,.2}) conferir(linha.atualizar(x,true,false,tempo+=200,.5)==0);
  }
  {
    LinhaVirtual linha; uint32_t tempo=100;
    for(float x:{.2,.2,.2,.48,.6,.7,.8}) conferir(linha.atualizar(x,true,false,tempo+=200,.5)==0);
  }
  {
    LinhaVirtual linha; uint32_t tempo=100;
    for(float x:ida) conferir(linha.atualizar(x,true,true,tempo+=200,.5)==0);
  }
  {
    LinhaVirtual linha; uint32_t tempo=100;
    for(float x:{.2,.2,.2,.3,.4,.5}) conferir(linha.atualizar(x,true,false,tempo+=200,.5)==0);
    conferir(linha.atualizar(.6,true,false,tempo+=1000,.5)==0);
    conferir(linha.atualizar(.7,true,false,tempo+=200,.5)==0);
  }
  {
    FundoMovimento fundo; uint8_t imagem[768]={};float centro=0;bool ambiguo=false;
    for(int i=0;i<25;i++) conferir(!fundo.localizar(imagem,centro,ambiguo));
    for(int y=8;y<16;y++) for(int x=4;x<9;x++) imagem[y*32+x]=180;
    conferir(fundo.localizar(imagem,centro,ambiguo)); conferir(!ambiguo); conferir(centro>.19 && centro<.22);
    for(int y=8;y<16;y++) for(int x=22;x<27;x++) imagem[y*32+x]=180;
    conferir(!fundo.localizar(imagem,centro,ambiguo)); conferir(ambiguo);
    for(int i=0;i<768;i++) imagem[i]=255;
    conferir(!fundo.localizar(imagem,centro,ambiguo)); conferir(ambiguo);
  }
  printf("Linha virtual: %d verificacoes C++ aprovadas.\n",verificacoes);
}
