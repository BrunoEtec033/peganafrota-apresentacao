import teste from 'node:test';
import verificar from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import modulo from '../sistema/visualizar-camera-local.cjs';
const { criarVisualizadorCamera, validarIpCamera, validarJpeg } = modulo;
const id = '11111111-1111-4111-8111-111111111111', outra = '22222222-2222-4222-8222-222222222222';
const chave = 'a'.repeat(64);
const jpeg = Buffer.from([255,216,255,192,0,11,8,1,224,2,128,1,1,17,0,255,217]);
const json = (dados,status=200) => new Response(JSON.stringify(dados),{status});
const contexto = { authenticated:true,sessionState:'ACTIVE',userId:id,companyId:id,permissions:['cameras.read'] };
function preparar(opcoes={}) {
  const pasta=mkdtempSync(join(tmpdir(),'pnf-camera-teste-')); const chamadas=[]; let tempo=10000;
  const memoria={isEncryptionAvailable:()=>!opcoes.semCriptografia,encryptString:valor=>Buffer.from(Buffer.from(valor).toString('base64')),decryptString:valor=>Buffer.from(valor.toString(),'base64').toString()};
  const criar = () => criarVisualizadorCamera({ configuracao:{supabaseUrl:'https://projeto.supabase.co',anonKey:'publica-ficticia'},pastaDados:pasta,armazenamentoSeguro:memoria,agora:()=>tempo,
    requisitar:async(url,argumentos)=>{
      chamadas.push([url,argumentos]);
      if(url.endsWith('/my_context')) return json(opcoes.contexto || contexto);
      if(url.includes('/rest/v1/cameras?')) return json([{id,company_id:opcoes.outraEmpresa?outra:id,active:!opcoes.desativada,device_status:opcoes.revogada?'revoked':'ready'}]);
      if(opcoes.imagem) return opcoes.imagem(url,argumentos);
      return new Response(opcoes.jpeg || jpeg,{headers:{'content-type':opcoes.tipo || 'image/jpeg','x-pnf-line-revision':'3'}});
    }});
  return { servico:criar(),criar,chamadas,avancar:()=>{tempo+=31000;},limpar:()=>{for(const arquivo of readdirSync(pasta))unlinkSync(join(pasta,arquivo));rmdirSync(pasta);},pasta };
}
const dados = {cameraId:id,accessToken:'sessao-ficticia'};
for(const ip of ['192.168.1.50','10.0.0.8','172.16.1.8','172.31.255.254']) teste('Preview permite IP privado literal '+ip,()=>verificar.equal(validarIpCamera(ip),true));
for(const ip of ['127.0.0.1','169.254.169.254','8.8.8.8','172.15.1.2','172.32.1.2','localhost','192.168.1.8:8080','http://192.168.1.8','192.168.01.8','192.168.1.256','192.168.1.0','192.168.1.255','192.168.1.8/abc','192.168.1.8@host','::1'])
 teste('Preview rejeita destino não permitido '+ip,()=>verificar.equal(validarIpCamera(ip),false));
teste('Preview guarda chave cifrada por usuário e empresa; nunca devolve chave',async()=>{
 const ambiente=preparar();try{
  await ambiente.servico.configurar({...dados,ip:'192.168.1.50',localKey:chave});
  verificar.deepEqual(await ambiente.servico.consultar(dados),{ip:'192.168.1.50',hasKey:true});
  verificar.ok(!readFileSync(join(ambiente.pasta,'cameras-locais.enc'),'utf8').includes(chave));
  verificar.deepEqual(await ambiente.criar().consultar(dados),{ip:'192.168.1.50',hasKey:true});
 }finally{ambiente.limpar();}
});
teste('Preview envia somente chave local para rota fixa; sessão fica no Supabase',async()=>{
 const ambiente=preparar();try{
  await ambiente.servico.configurar({...dados,ip:'192.168.1.50',localKey:chave});
  const quadro=await ambiente.servico.quadro(dados);verificar.match(quadro.image,/^data:image\/jpeg;base64,/);verificar.equal(quadro.revision,3);
  const [url,opcoes]=ambiente.chamadas.at(-1);verificar.equal(url,'http://192.168.1.50/pnf/preview');
  verificar.equal(opcoes.headers.Authorization,'Bearer '+chave);verificar.equal(opcoes.redirect,'error');
  verificar.ok(!JSON.stringify(opcoes).includes(dados.accessToken));
  await verificar.rejects(()=>ambiente.servico.quadro(dados),/próximo quadro/);
 }finally{ambiente.limpar();}
});
for(const opcoes of [{outraEmpresa:true},{desativada:true},{revogada:true},{contexto:{...contexto,permissions:[]}},{contexto:{...contexto,sessionState:'SUSPENDED'}}])
 teste('Preview verifica permissão, empresa e câmera no servidor '+JSON.stringify(opcoes),async()=>{
  const ambiente=preparar(opcoes);try{await verificar.rejects(()=>ambiente.servico.configurar({...dados,localKey:chave,ip:'192.168.1.50'}));verificar.equal(ambiente.chamadas.some(([url])=>url.startsWith('http://')),false);}finally{ambiente.limpar();}
 });
teste('Preview só mantém credenciais em memória quando não há criptografia',async()=>{
 const ambiente=preparar({semCriptografia:true});try{
  verificar.equal((await ambiente.servico.configurar({...dados,ip:'192.168.1.50',localKey:chave})).saved,false);
  verificar.equal(readdirSync(ambiente.pasta).length,0);verificar.equal((await ambiente.servico.consultar(dados)).hasKey,true);
 }finally{ambiente.limpar();}
});
for(const opcoes of [{tipo:'image/svg+xml'},{jpeg:Buffer.alloc(307201)},{jpeg:Buffer.from('arquivo inválido')}])
 teste('Preview rejeita tipo, tamanho ou imagem inválida '+JSON.stringify({...opcoes,jpeg:opcoes.jpeg?.length}),async()=>{
  const ambiente=preparar(opcoes);try{await ambiente.servico.configurar({...dados,ip:'192.168.1.50',localKey:chave});await verificar.rejects(()=>ambiente.servico.quadro(dados));}finally{ambiente.limpar();}
 });
teste('Preview rejeita dimensões abusivas antes de devolver imagem ao renderer',()=>{
 const grande=Buffer.from(jpeg);grande[9]=255;grande[10]=255;verificar.throws(()=>validarJpeg(grande),/Dimensões/);
});
teste('Encerrar visualização invalida imagem ainda em trânsito',async()=>{
 let liberar,iniciou;const chegada=new Promise(r=>iniciou=r);
 const ambiente=preparar({imagem:async()=>{iniciou();return new Promise(r=>{liberar=()=>r(new Response(jpeg,{headers:{'content-type':'image/jpeg'}}));});}});
 try{
  await ambiente.servico.configurar({...dados,ip:'192.168.1.50',localKey:chave});const pendente=ambiente.servico.quadro(dados);
  await chegada;ambiente.servico.parar(true);liberar();await verificar.rejects(()=>pendente,/encerrada/);
 }finally{ambiente.limpar();}
});
teste('Permissão expira: revogação não fica oculta por cache permanente',async()=>{
 const opcoes={contexto:{...contexto}};const ambiente=preparar(opcoes);
 try{await ambiente.servico.configurar({...dados,ip:'192.168.1.50',localKey:chave});opcoes.contexto={...contexto,permissions:[]};ambiente.avancar();await verificar.rejects(()=>ambiente.servico.quadro(dados),/permissão/);}finally{ambiente.limpar();}
});


teste('Chave local guardada para um usuário não aparece para outro usuário',async()=>{
 const opcoes={contexto:{...contexto}};const ambiente=preparar(opcoes);
 try{
  await ambiente.servico.configurar({...dados,ip:'192.168.1.50',localKey:chave});
  opcoes.contexto={...contexto,userId:outra};
  verificar.deepEqual(await ambiente.servico.consultar({...dados,accessToken:'outra-sessao'}),{ip:'',hasKey:false});
 }finally{ambiente.limpar();}
});
