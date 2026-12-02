#pragma once
#include <Arduino.h>
#include "esp_http_server.h"
#include "esp_camera.h"
#include "freertos/semphr.h"

// Somente JPEG atual, sem controles de GPIO, Wi-Fi, arquivos ou chave da nuvem.
namespace VisualizacaoLocal {
  static SemaphoreHandle_t trava=nullptr;
  static String chave;
  static uint8_t *jpeg=nullptr;
  static size_t capacidade=0,tamanho=0;
  static uint32_t recebido=0;
  static int revisao=0;
  inline esp_err_t indisponivel(httpd_req_t *pedido,const char *mensagem) {
    httpd_resp_set_status(pedido,"503 Service Unavailable");
    httpd_resp_set_hdr(pedido,"Cache-Control","no-store");
    return httpd_resp_send(pedido,mensagem,HTTPD_RESP_USE_STRLEN);
  }
  inline esp_err_t atender(httpd_req_t *pedido) {
    if(httpd_req_get_hdr_value_len(pedido,"Origin")) return httpd_resp_send_err(pedido,HTTPD_403_FORBIDDEN,"Native client required");
    if(httpd_req_get_hdr_value_len(pedido,"Authorization")!=71) return httpd_resp_send_err(pedido,HTTPD_401_UNAUTHORIZED,"Unauthorized");
    char autorizacao[80];
    if(httpd_req_get_hdr_value_str(pedido,"Authorization",autorizacao,sizeof(autorizacao))!=ESP_OK || strncmp(autorizacao,"Bearer ",7)) return httpd_resp_send_err(pedido,HTTPD_401_UNAUTHORIZED,"Unauthorized");
    uint8_t diferenca=0; for(size_t i=0;i<64;i++) diferenca|=autorizacao[i+7]^chave[i];
    if(diferenca) return httpd_resp_send_err(pedido,HTTPD_401_UNAUTHORIZED,"Unauthorized");
    if(xSemaphoreTake(trava,pdMS_TO_TICKS(20))!=pdTRUE) return indisponivel(pedido,"Busy");
    if(!jpeg || !tamanho || millis()-recebido>2000) { xSemaphoreGive(trava); return indisponivel(pedido,"No current frame"); }
    size_t quantidade=tamanho; int versao=revisao;
    uint8_t *copia=static_cast<uint8_t*>(ps_malloc(quantidade));
    if(copia) memcpy(copia,jpeg,quantidade);
    xSemaphoreGive(trava);
    if(!copia) return indisponivel(pedido,"Memory unavailable");
    char textoRevisao[16]; snprintf(textoRevisao,sizeof(textoRevisao),"%d",versao);
    httpd_resp_set_type(pedido,"image/jpeg");
    httpd_resp_set_hdr(pedido,"Cache-Control","no-store");
    httpd_resp_set_hdr(pedido,"X-Content-Type-Options","nosniff");
    httpd_resp_set_hdr(pedido,"X-PNF-Line-Revision",textoRevisao);
    esp_err_t resultado=httpd_resp_send(pedido,reinterpret_cast<const char*>(copia),quantidade);
    free(copia); return resultado;
  }
  inline bool iniciar(const String &token) {
    if(token.length()!=64) return false;
    chave=token; trava=xSemaphoreCreateMutex(); if(!trava) return false;
    httpd_config_t configuracao=HTTPD_DEFAULT_CONFIG();
    configuracao.server_port=80; configuracao.stack_size=5120;
    configuracao.max_open_sockets=3; configuracao.recv_wait_timeout=2;
    configuracao.send_wait_timeout=2; configuracao.lru_purge_enable=true;
    httpd_handle_t servidor=nullptr;
    if(httpd_start(&servidor,&configuracao)!=ESP_OK) { vSemaphoreDelete(trava); trava=nullptr; return false; }
    httpd_uri_t rota={}; rota.uri="/pnf/preview"; rota.method=HTTP_GET; rota.handler=atender;
    if(httpd_register_uri_handler(servidor,&rota)!=ESP_OK) { httpd_stop(servidor); vSemaphoreDelete(trava); trava=nullptr; return false; }
    return true;
  }
  inline void atualizar(camera_fb_t *foto,int versao) {
    if(!trava || foto->len>307200 || xSemaphoreTake(trava,pdMS_TO_TICKS(3))!=pdTRUE) return;
    if(capacidade<foto->len) {
      uint8_t *novo=static_cast<uint8_t*>(ps_malloc(foto->len));
      if(!novo) { xSemaphoreGive(trava); return; }
      if(jpeg) free(jpeg); jpeg=novo; capacidade=foto->len;
    }
    memcpy(jpeg,foto->buf,foto->len); tamanho=foto->len; recebido=millis(); revisao=versao;
    xSemaphoreGive(trava);
  }
}
