// ESP32-CAM AI Thinker (base MB) e perfis S3, Arduino-ESP32 3.3.4, ArduinoJson 7.4.2.
// Pareamento USB, TLS para Supabase e JPEG autenticado somente na rede local. Sem OTA aberto.
#include <Arduino.h>
#include <atomic>
#include <WiFi.h>
#include <Preferences.h>
#include <LittleFS.h>
#include <ArduinoJson.h>
#include <time.h>
#include <limits.h>
#include "esp_camera.h"
#include "img_converters.h"
#include "esp_http_client.h"
#include "esp_crt_bundle.h"
#include "esp_random.h"
#include "perfis_camera.h"
#include "linha_virtual.h"
#include "visualizacao_local.h"
#include "freertos/semphr.h"
#if !CONFIG_IDF_TARGET_ESP32S3 && !CONFIG_IDF_TARGET_ESP32
#error "Selecione ESP32-CAM AI Thinker ou ESP32-S3."
#endif

const char *VERSAO = "pnf-camera-1.3.1";
const size_t LIMITE_JPEG = 307200;
Preferences preferencias;
String ssid, senha, endpoint, chave, perfil, entradaSerial;
bool espelhar=false, inverter=false, configurada=false;
std::atomic<bool> cameraPronta{false}, discoPronto{false}, bloqueada{false};
uint32_t proximaFoto=0, proximoEnvio=0, proximoSinal=0, proximaConexao=0;
uint32_t esperaEnvio=1000;
SemaphoreHandle_t travaDisco, travaAjustes;
LinhaVirtual rastreador;
FundoMovimento fundo;
std::atomic<bool> filaComProblema{false}, reconhecimentoPronto{false};
float areaMovimento[4]={0,0,1,1}, posicaoLinha=.5;
int revisaoLinha=0, revisaoAplicada=-1;
String pedidoFoto, ultimoPedido;
uint8_t *fotoDaLinha=nullptr, *fotoSeguinteLinha=nullptr;
size_t tamanhoFotoSeguinte=0; time_t horarioFotoSeguinte=0; uint32_t instantePrimeiraFoto=0;
size_t tamanhoFotoLinha=0;
time_t horarioFotoLinha=0;
float areaAplicada[4]={0,0,1,1};
float linhaAplicada=.5;
int falhasCaptura=0;
uint32_t proximaInicializacao=0;

esp_err_t receberResposta(esp_http_client_event_t *evento) {
  if(evento->event_id==HTTP_EVENT_ON_DATA && evento->user_data) {
    String *resposta=static_cast<String*>(evento->user_data);
    if(resposta->length()+evento->data_len<=2048) resposta->concat(static_cast<const char*>(evento->data),evento->data_len);
  }
  return ESP_OK;
}

String uuidNovo() {
  uint8_t bytes[16]; esp_fill_random(bytes,sizeof(bytes));
  bytes[6]=(bytes[6]&0x0f)|0x40; bytes[8]=(bytes[8]&0x3f)|0x80;
  char valor[37];
  snprintf(valor,sizeof(valor),"%02x%02x%02x%02x-%02x%02x-%02x%02x-%02x%02x-%02x%02x%02x%02x%02x%02x",
    bytes[0],bytes[1],bytes[2],bytes[3],bytes[4],bytes[5],bytes[6],bytes[7],bytes[8],bytes[9],bytes[10],bytes[11],bytes[12],bytes[13],bytes[14],bytes[15]);
  return String(valor);
}
bool chegou(uint32_t momento) { return static_cast<int32_t>(millis()-momento)>=0; }
bool relogioPronto() { return time(nullptr)>1700000000; }

bool endpointValido(const String &valor) {
  if (!valor.startsWith("https://") || valor.indexOf('@')>=0 || valor.indexOf('?')>=0 || valor.indexOf('#')>=0) return false;
  int fim=valor.indexOf('/',8);
  if(fim<0) return false;
  String host=valor.substring(8,fim);
  if(!host.endsWith(".supabase.co")) return false;
  for(size_t i=0;i<host.length();i++) if(!isAlphaNumeric(host[i]) && host[i]!='.' && host[i]!='-') return false;
  return valor.substring(fim)=="/functions/v1/camera-intake";
}

void configurarDisco() {
  discoPronto=LittleFS.begin(false);
  // Formatar automaticamente somente no primeiro pareamento de um dispositivo novo.
  if(!discoPronto && !configurada) { LittleFS.format(); discoPronto=LittleFS.begin(false); }
  if(discoPronto && !LittleFS.exists("/fila")) LittleFS.mkdir("/fila");
  if(discoPronto) {
    File diretorio=LittleFS.open("/fila"); File item=diretorio.openNextFile();
    while(item) {
      String nome=item.path(); item.close();
      if(nome.endsWith(".jpg") && !LittleFS.exists(nome.substring(0,nome.length()-4)+".json")) LittleFS.remove(nome);
      item=diretorio.openNextFile();
    }
    diretorio.close();
  }
}

bool iniciarCamera() {
  if(!psramFound()) { Serial.println("ERRO: PSRAM ausente ou desabilitada. Confira as opções da placa."); return false; }
  camera_config_t config={};
  if(!aplicarPerfil(perfil,config)) { Serial.println("ERRO: identifique o modelo da placa antes de configurar os pinos."); return false; }
  config.ledc_channel=LEDC_CHANNEL_0; config.ledc_timer=LEDC_TIMER_0;
  config.xclk_freq_hz=20000000; config.pixel_format=PIXFORMAT_JPEG;
  config.frame_size=FRAMESIZE_VGA; config.jpeg_quality=12; config.fb_count=2;
  config.fb_location=CAMERA_FB_IN_PSRAM; config.grab_mode=CAMERA_GRAB_LATEST;
  if(esp_camera_init(&config)!=ESP_OK) { Serial.println("ERRO: inicializacao da camera. Confira modelo, cabo e PSRAM."); return false; }
  sensor_t *sensor=esp_camera_sensor_get();
  sensor->set_vflip(sensor,inverter?1:0); sensor->set_hmirror(sensor,espelhar?1:0);
  return true;
}

void aplicarPareamento(const String &texto) {
  JsonDocument dados;
  if(deserializeJson(dados,texto)) { Serial.println("ERRO: JSON de pareamento invalido."); return; }
  String novoEndpoint=dados["endpoint"]|"";
  String novaChave=dados["deviceKey"]|"";
  String novoSsid=dados["wifiSsid"]|"";
  String novaSenha=dados["wifiPassword"]|"";
  String novoPerfil=dados["boardProfile"]|"";
  String novaChaveLocal=dados["previewKey"]|"";
  if(novaChaveLocal.length() && novaChaveLocal.length()!=64) { Serial.println("ERRO: chave local deve ter 64 caracteres hexadecimais."); return; }
  for(size_t i=0;i<novaChaveLocal.length();i++) if(!isHexadecimalDigit(novaChaveLocal[i])) { Serial.println("ERRO: chave local invalida."); return; }
  camera_config_t teste={};
  if(!endpointValido(novoEndpoint) || novaChave.length()!=69 || !novaChave.startsWith("pnfc_") || novoSsid.length()<1 || novoSsid.length()>32 || novaSenha.length()>63 || !aplicarPerfil(novoPerfil,teste)) {
    Serial.println("ERRO: confira endpoint, chave, Wi-Fi e modelo exato da placa. Perfis: ai-thinker-esp32-cam, esp32s3-eye ou xiao-esp32s3-sense."); return;
  }
  for(size_t i=5;i<novaChave.length();i++) if(!isHexadecimalDigit(novaChave[i])) { Serial.println("ERRO: chave invalida."); return; }
  // Reparear nunca transmite fotos antigas para outra credencial/câmera/empresa.
  if(discoPronto && preferencias.getString("chave","")!=novaChave) {
    xSemaphoreTake(travaDisco,portMAX_DELAY);
    File diretorio=LittleFS.open("/fila"); File item=diretorio.openNextFile();
    while(item) { String nome=item.path(); item.close(); LittleFS.remove(nome); item=diretorio.openNextFile(); }
    diretorio.close();
    xSemaphoreGive(travaDisco);
  }
  preferencias.putString("ssid",novoSsid); preferencias.putString("senha",novaSenha);
  preferencias.putString("endpoint",novoEndpoint); preferencias.putString("chave",novaChave);
  preferencias.putString("perfil",novoPerfil);
  preferencias.putString("localKey",novaChaveLocal);
  preferencias.putBool("espelhar",dados["horizontalMirror"]|false);
  preferencias.putBool("inverter",dados["verticalFlip"]|false);
  preferencias.putBool("configurada",true);
  Serial.println("Pareamento salvo. Reiniciando, sem exibir credenciais.");
  delay(300); ESP.restart();
}

void comandosUsb() {
  while(Serial.available()) {
    char letra=Serial.read();
    if(letra=='\r') continue;
    if(letra=='\n') {
      if(entradaSerial.startsWith("CONFIG ")) aplicarPareamento(entradaSerial.substring(7));
      else if(entradaSerial=="CAPTURAR" && cameraPronta) { xSemaphoreTake(travaAjustes,portMAX_DELAY); pedidoFoto=uuidNovo(); xSemaphoreGive(travaAjustes); Serial.println("Foto de teste solicitada; nao registra passagem."); }
      else if(entradaSerial=="STATUS") { Serial.printf("WiFi=%s camera=%s fila=%s bloqueada=%s\n",WiFi.status()==WL_CONNECTED?"conectada":"offline",cameraPronta?"pronta":"erro",discoPronto?"disponivel":"erro",bloqueada?"sim":"nao"); Serial.print("IP para imagem ao vivo: "); Serial.println(WiFi.localIP()); }
      else if(entradaSerial=="FORMATAR_FILA") { xSemaphoreTake(travaDisco,portMAX_DELAY); LittleFS.end(); LittleFS.format(); discoPronto=LittleFS.begin(false); if(discoPronto) LittleFS.mkdir("/fila"); xSemaphoreGive(travaDisco); Serial.println("Fila local apagada por comando explicito."); }
      else Serial.println("Comandos: CONFIG {json}, STATUS, CAPTURAR, FORMATAR_FILA (apaga capturas pendentes).");
      entradaSerial="";
    } else if(entradaSerial.length()<2048) entradaSerial+=letra;
    else { entradaSerial=""; Serial.println("ERRO: comando excede o limite."); }
  }
}

void limparFotoLinha() {
  if(fotoDaLinha) free(fotoDaLinha);
  if(fotoSeguinteLinha) free(fotoSeguinteLinha); fotoSeguinteLinha=nullptr; tamanhoFotoSeguinte=0;
  fotoDaLinha=nullptr; tamanhoFotoLinha=0;
}

int detectarCruzamento(camera_fb_t *foto) {
  size_t tamanho=static_cast<size_t>(foto->width)*foto->height*3;
  uint8_t *rgb=static_cast<uint8_t*>(ps_malloc(tamanho));
  if(!rgb) { rastreador.reiniciar(); limparFotoLinha(); return 0; }
  if(!fmt2rgb888(foto->buf,foto->len,PIXFORMAT_JPEG,rgb)) { free(rgb); rastreador.reiniciar(); limparFotoLinha(); return 0; }
  uint8_t cinza[768];
  for(int y=0;y<24;y++) for(int x=0;x<32;x++) {
    size_t px=(areaAplicada[0]+(x+.5f)*(areaAplicada[2]-areaAplicada[0])/32)*foto->width;
    size_t py=(areaAplicada[1]+(y+.5f)*(areaAplicada[3]-areaAplicada[1])/24)*foto->height;
    size_t indice=(py*foto->width+px)*3;
    cinza[y*32+x]=(rgb[indice]*77+rgb[indice+1]*150+rgb[indice+2]*29)/256;
  }
  free(rgb);
  float centro=0; bool ambiguo=false;
  bool valido=fundo.localizar(cinza,centro,ambiguo);
  float linhaLocal=(linhaAplicada-areaAplicada[0])/(areaAplicada[2]-areaAplicada[0]);
  int resultado=rastreador.atualizar(centro,valido,ambiguo,millis(),linhaLocal);
  if(rastreador.fotografar && !fotoDaLinha && foto->len<=LIMITE_JPEG) {
    fotoDaLinha=static_cast<uint8_t*>(ps_malloc(foto->len));
    if(fotoDaLinha) { memcpy(fotoDaLinha,foto->buf,foto->len); tamanhoFotoLinha=foto->len; horarioFotoLinha=time(nullptr); instantePrimeiraFoto=millis(); }
  }
  if(rastreador.fotografar && fotoDaLinha && millis()-instantePrimeiraFoto>120 && foto->len<=LIMITE_JPEG) {
    uint8_t *nova=static_cast<uint8_t*>(ps_malloc(foto->len));
    if(nova) { memcpy(nova,foto->buf,foto->len); if(fotoSeguinteLinha) free(fotoSeguinteLinha); fotoSeguinteLinha=nova; tamanhoFotoSeguinte=foto->len; horarioFotoSeguinte=time(nullptr); }
  }
  if(fotoDaLinha && (ambiguo || time(nullptr)-horarioFotoLinha>5)) limparFotoLinha();
  return resultado;
}

// Chamador mantém travaDisco. Salva sem nunca reutilizar o framebuffer após devolvê-lo.
bool salvarCaptura(const uint8_t *dados,size_t tamanho,time_t horario,const String &grupo,const String &tipo,const String &sentido,int revisao) {
  if(!discoPronto || !relogioPronto() || tamanho>LIMITE_JPEG || LittleFS.totalBytes()-LittleFS.usedBytes()<tamanho+4096) return false;
  File diretorio=LittleFS.open("/fila"); int quantidade=0;
  File item=diretorio.openNextFile();
  while(item) { if(String(item.name()).endsWith(".json")) quantidade++; item.close(); item=diretorio.openNextFile(); }
  diretorio.close();
  if(quantidade>=6) return false;
  String evento=uuidNovo(), base="/fila/"+evento;
  File jpeg=LittleFS.open(base+".jpg","w");
  if(!jpeg || jpeg.write(dados,tamanho)!=tamanho) { jpeg.close(); LittleFS.remove(base+".jpg"); return false; }
  jpeg.close();
  JsonDocument metadados;
  metadados["event"]=evento; metadados["passage"]=grupo; metadados["epoch"]=static_cast<long>(horario);
  metadados["kind"]=tipo; metadados["crossing"]=sentido; metadados["revision"]=revisao;
  File registro=LittleFS.open(base+".json","w");
  size_t escritos=registro?serializeJson(metadados,registro):0; registro.close();
  if(!escritos) { LittleFS.remove(base+".json"); LittleFS.remove(base+".jpg"); return false; }
  return true;
}

int postar(const uint8_t *dados,size_t tamanho,const String &evento="",const String &grupo="",time_t horario=0,const String &tipo="crossing",const String &sentido="unknown",int revisao=0) {
  esp_http_client_config_t config={};
  String resposta;
  config.url=endpoint.c_str(); config.crt_bundle_attach=esp_crt_bundle_attach;
  config.timeout_ms=15000; config.disable_auto_redirect=true;
  config.event_handler=receberResposta; config.user_data=&resposta;
  esp_http_client_handle_t cliente=esp_http_client_init(&config);
  if(!cliente) return -1;
  esp_http_client_set_method(cliente,HTTP_METHOD_POST);
  esp_http_client_set_header(cliente,"x-camera-key",chave.c_str());
  esp_http_client_set_header(cliente,"x-camera-version",VERSAO);
  esp_http_client_set_header(cliente,"x-camera-kind",tipo.c_str());
  esp_http_client_set_header(cliente,"x-camera-crossing",sentido.c_str());
  String textoRevisao=String(revisao);
  esp_http_client_set_header(cliente,"x-camera-line-revision",textoRevisao.c_str());
  const char *estado=!discoPronto?"storage_error":!cameraPronta?"camera_error":bloqueada?"unauthorized":filaComProblema?"queue_full":!reconhecimentoPronto?"processor_not_configured":"ready";
  esp_http_client_set_header(cliente,"x-camera-status",estado);
  if(!dados) esp_http_client_set_header(cliente,"x-camera-heartbeat","1");
  else {
    char data[30]; struct tm utc; gmtime_r(&horario,&utc); strftime(data,sizeof(data),"%Y-%m-%dT%H:%M:%SZ",&utc);
    esp_http_client_set_header(cliente,"content-type","image/jpeg");
    esp_http_client_set_header(cliente,"x-camera-event",evento.c_str());
    esp_http_client_set_header(cliente,"x-camera-passage",grupo.c_str());
    esp_http_client_set_header(cliente,"x-camera-captured-at",data);
    esp_http_client_set_post_field(cliente,reinterpret_cast<const char*>(dados),tamanho);
  }
  esp_err_t resultado=esp_http_client_perform(cliente);
  int status=resultado==ESP_OK?esp_http_client_get_status_code(cliente):-1;
  esp_http_client_cleanup(cliente);
  if(!dados && status==200) {
    JsonDocument ajustes;
    if(!deserializeJson(ajustes,resposta)) {
      xSemaphoreTake(travaAjustes,portMAX_DELAY);
      reconhecimentoPronto=ajustes["processorReady"]|false;
      if(ajustes["roi"].is<JsonArray>() && ajustes["roi"].size()==4) {
        float nova[4]; bool valida=true;
        for(int i=0;i<4;i++) { nova[i]=ajustes["roi"][i].as<float>(); if(!isfinite(nova[i])||nova[i]<0||nova[i]>1) valida=false; }
        if(nova[2]-nova[0]<.1 || nova[3]-nova[1]<.1) valida=false;
        float linha=ajustes["line"]["position"]|.5f;
        if(valida && linha>nova[0]+.02 && linha<nova[2]-.02) {
          for(int i=0;i<4;i++) areaMovimento[i]=nova[i];
          posicaoLinha=linha; revisaoLinha=ajustes["line"]["revision"]|0;
        }
      }
      String pedido=ajustes["preview"]["id"]|"";
      if(pedido.length() && pedido!=ultimoPedido) pedidoFoto=pedido;
      xSemaphoreGive(travaAjustes);
    }
  }
  return status;
}

void enviarFila() {
  if(!discoPronto || bloqueada) return;
  xSemaphoreTake(travaDisco,portMAX_DELAY);
  File diretorio=LittleFS.open("/fila"); File item=diretorio.openNextFile();
  String escolhido=""; long maisAntigo=LONG_MAX;
  while(item) {
    String nome=item.name();
    if(nome.endsWith(".json")) {
      JsonDocument meta;
      if(!deserializeJson(meta,item)) { long epoca=meta["epoch"]|0L; if(epoca<maisAntigo) { maisAntigo=epoca; escolhido=nome; } }
    }
    item.close(); item=diretorio.openNextFile();
  }
  diretorio.close();
  if(!escolhido.length()) { xSemaphoreGive(travaDisco); return; }
  if(!escolhido.startsWith("/")) escolhido="/fila/"+escolhido;
  File registro=LittleFS.open(escolhido,"r"); JsonDocument meta;
  if(deserializeJson(meta,registro)) { registro.close(); LittleFS.remove(escolhido.substring(0,escolhido.length()-5)+".jpg"); LittleFS.remove(escolhido); xSemaphoreGive(travaDisco); return; } registro.close();
  String base=escolhido.substring(0,escolhido.length()-5);
  if(time(nullptr)-maisAntigo>900) { LittleFS.remove(base+".jpg"); LittleFS.remove(escolhido); Serial.println("Captura pendente expirada: conferir historico."); xSemaphoreGive(travaDisco); return; }
  File foto=LittleFS.open(base+".jpg","r");
  if(!foto || foto.size()>LIMITE_JPEG || foto.size()<4) { foto.close(); LittleFS.remove(base+".jpg"); LittleFS.remove(escolhido); xSemaphoreGive(travaDisco); return; }
  size_t tamanho=foto.size(); uint8_t *dados=static_cast<uint8_t*>(ps_malloc(tamanho));
  if(!dados) { foto.close(); xSemaphoreGive(travaDisco); return; }
  if(foto.read(dados,tamanho)!=tamanho) { free(dados); foto.close(); xSemaphoreGive(travaDisco); return; } foto.close();
  xSemaphoreGive(travaDisco);
  int status=postar(dados,tamanho,meta["event"].as<String>(),meta["passage"].as<String>(),maisAntigo,meta["kind"]|"preview",meta["crossing"]|"unknown",meta["revision"]|0);
  free(dados);
  if(status==200 || status==202 || status==400 || status==409 || status==413 || status==415) {
    xSemaphoreTake(travaDisco,portMAX_DELAY);
    LittleFS.remove(base+".jpg"); LittleFS.remove(escolhido); esperaEnvio=1000;
    xSemaphoreGive(travaDisco);
    filaComProblema=false;
    Serial.printf("Captura: HTTP %d\n",status);
  } else {
    esperaEnvio=min(static_cast<uint32_t>(60000),esperaEnvio*2);
    if(status==401 || status==403) { bloqueada=true; Serial.println("Chave revogada/invalida: refaca o pareamento USB."); }
    else Serial.printf("Envio pendente: HTTP %d. Reenvio com o mesmo identificador.\n",status);
  }
}

void tarefaRede(void *) {
  while(true) {
    if(WiFi.status()!=WL_CONNECTED && chegou(proximaConexao)) { WiFi.reconnect(); proximaConexao=millis()+15000; }
    if(WiFi.status()==WL_CONNECTED && relogioPronto()) {
      if(chegou(proximoSinal)) {
        int estado=postar(nullptr,0);
        if(estado==200) bloqueada=false; else if(estado==401 || estado==403) bloqueada=true;
        proximoSinal=millis()+15000; proximoEnvio=millis()+1000;
      }
      if(chegou(proximoEnvio)) { enviarFila(); proximoEnvio=millis()+esperaEnvio; }
    }
    vTaskDelay(pdMS_TO_TICKS(30));
  }
}

void setup() {
  Serial.begin(115200); preferencias.begin("peganafrota",false);
  travaDisco=xSemaphoreCreateMutex(); travaAjustes=xSemaphoreCreateMutex();
  if(!travaDisco || !travaAjustes) { Serial.println("ERRO: memoria insuficiente."); while(true) delay(1000); }
  configurada=preferencias.getBool("configurada",false);
  configurarDisco();
  ssid=preferencias.getString("ssid",""); senha=preferencias.getString("senha","");
  endpoint=preferencias.getString("endpoint",""); chave=preferencias.getString("chave",""); perfil=preferencias.getString("perfil","");
  espelhar=preferencias.getBool("espelhar",false); inverter=preferencias.getBool("inverter",false);
  if(!configurada) { Serial.println("PegaNaFrota: envie CONFIG {json} por USB. Nenhuma captura sem pareamento."); return; }
  cameraPronta=iniciarCamera(); WiFi.mode(WIFI_STA); WiFi.setAutoReconnect(true); WiFi.begin(ssid.c_str(),senha.c_str());
  configTime(0,0,"pool.ntp.org","time.google.com");
  bool imagemLocal=VisualizacaoLocal::iniciar(preferencias.getString("localKey",""));
  Serial.println(imagemLocal?"Imagem local pronta. Use STATUS para consultar o IP.":"Sem imagem local. Pareie pelo aplicativo 1.3.1 para configurar previewKey.");
  if(xTaskCreatePinnedToCore(tarefaRede,"pnf-rede",12288,nullptr,1,nullptr,0)!=pdPASS) { bloqueada=true; Serial.println("ERRO: memoria insuficiente para envio Wi-Fi. Reinicie a placa."); }
}

void loop() {
  comandosUsb();
  if(!configurada) { delay(10); return; }
  if(!cameraPronta && chegou(proximaInicializacao)) { cameraPronta=iniciarCamera(); falhasCaptura=0; proximaInicializacao=millis()+30000; }
  xSemaphoreTake(travaAjustes,portMAX_DELAY);
  String pedido=pedidoFoto;
  bool novaPrevia=pedido.length() && pedido!=ultimoPedido;
  if(revisaoAplicada!=revisaoLinha) {
    revisaoAplicada=revisaoLinha; linhaAplicada=posicaoLinha;
    for(int i=0;i<4;i++) areaAplicada[i]=areaMovimento[i];
    fundo.reiniciar(); rastreador.reiniciar(); limparFotoLinha();
  }
  xSemaphoreGive(travaAjustes);
  if(cameraPronta && chegou(proximaFoto)) {
    camera_fb_t *foto=esp_camera_fb_get();
    if(foto) {
      falhasCaptura=0;
      if(novaPrevia) {
        xSemaphoreTake(travaDisco,portMAX_DELAY);
        bool salva=salvarCaptura(foto->buf,foto->len,time(nullptr),pedido,"preview","unknown",revisaoAplicada);
        xSemaphoreGive(travaDisco);
        if(salva) { xSemaphoreTake(travaAjustes,portMAX_DELAY); ultimoPedido=pedido; xSemaphoreGive(travaAjustes); }
        filaComProblema=!salva;
      }
      VisualizacaoLocal::atualizar(foto,revisaoAplicada);
      bool podeRastrear=revisaoAplicada>0 && relogioPronto() && !bloqueada && reconhecimentoPronto;
      int sentido=podeRastrear?detectarCruzamento(foto):0;
      if(!podeRastrear) { fundo.reiniciar(); rastreador.reiniciar(); limparFotoLinha(); }
      if(sentido && fotoDaLinha && reconhecimentoPronto) {
        String grupo=uuidNovo(), sentidoTexto=sentido==1?"left_to_right":"right_to_left";
        xSemaphoreTake(travaDisco,portMAX_DELAY);
        bool primeira=salvarCaptura(fotoDaLinha,tamanhoFotoLinha,horarioFotoLinha,grupo,"crossing",sentidoTexto,revisaoAplicada);
        bool segunda=primeira && salvarCaptura(fotoSeguinteLinha?fotoSeguinteLinha:foto->buf,fotoSeguinteLinha?tamanhoFotoSeguinte:foto->len,fotoSeguinteLinha?horarioFotoSeguinte:time(nullptr),grupo,"crossing",sentidoTexto,revisaoAplicada);
        xSemaphoreGive(travaDisco);
        filaComProblema=!segunda;
        Serial.println(segunda?"Cruzamento observado: duas fotos na fila.":"Fila cheia: passagem requer conferencia.");
        limparFotoLinha();
      }
      if(sentido) limparFotoLinha();
      esp_camera_fb_return(foto);
    } else if(++falhasCaptura>=3) { esp_camera_deinit(); cameraPronta=false; proximaInicializacao=millis()+30000; }
    proximaFoto=millis()+180;
  }
  delay(5);
}
