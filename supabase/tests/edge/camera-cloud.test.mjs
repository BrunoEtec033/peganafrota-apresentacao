import teste from 'node:test';
import verificar from 'node:assert/strict';
import { interpretarReconhecimento, reconhecerImagem, processarCaptura } from '../../functions/camera-intake/reconhecer-na-nuvem.ts';
import { criarRecepcaoCamera } from '../../functions/camera-intake/receber-captura.ts';
const resposta = (dados,status=200) => new Response(JSON.stringify(dados),{status});
const imagem = new Blob([new Uint8Array([255,216,255,217])],{type:'image/jpeg'});
for(const [rotulo,dados,esperado] of [
 ['resposta simples',{number_plate:'abc-1d23',confidence:99},{plate:'ABC1D23',confidence:.99,known:true,ambiguous:false}],
 ['porcentagem',{data:{plate:'ABC1234',confidence:'97.5%'}},{plate:'ABC1234',confidence:.975,known:true,ambiguous:false}],
 ['confiança ausente',{number_plate:'ABC1D23'},{plate:'ABC1D23',confidence:0,known:false,ambiguous:false}],
 ['confiança inválida',{number_plate:'ABC1D23',confidence:1000},{plate:'ABC1D23',confidence:0,known:false,ambiguous:false}],
 ['placa curta da foto do usuário',{number_plate:'BRA2E1',confidence:100},{plate:'',confidence:0,known:false,ambiguous:false}],
 ['nenhuma placa',{results:[]},{plate:'',confidence:0,known:false,ambiguous:false}],
 ['duas placas',{results:[{plate:'ABC1D23',confidence:.98},{plate:'DEF2G34',confidence:.95}]},{plate:'ABC1D23',confidence:.98,known:true,ambiguous:true}],
 ['mesma placa repetida',{results:[{plate:'ABC1D23',confidence:.95},{plate:'ABC1D23',confidence:.98}]},{plate:'ABC1D23',confidence:.98,known:true,ambiguous:false}],
]) teste('Resposta CircuitDigest: '+rotulo,()=>verificar.deepEqual(interpretarReconhecimento(dados),esperado));
teste('Provedor só recebe JPEG e chave pelo cabeçalho do servidor',async()=>{
 const resultado=await reconhecerImagem(imagem,'chave-ficticia',async(url,opcoes)=>{
  verificar.equal(url,'https://www.circuitdigest.cloud/api/v1/readnumberplate');
  verificar.equal(opcoes.headers.Authorization,'chave-ficticia'); verificar.equal(opcoes.redirect,'error');
  verificar.equal(opcoes.body.get('imageFile').name,'camera.jpg');
  verificar.equal(await opcoes.body.get('imageFile').arrayBuffer().then(b=>b.byteLength),4);
  return resposta({number_plate:'ABC1D23',confidence:100});
 }); verificar.equal(resultado.confidence,1);
});
for(const [status,codigo] of [[401,'OCR_AUTH'],[403,'OCR_AUTH'],[429,'OCR_QUOTA'],[500,'OCR_TEMPORARY'],[400,'OCR_RESPONSE']])
 teste('Falha HTTP '+status+' não revela resposta privada',async()=>verificar.rejects(()=>reconhecerImagem(imagem,'ficticia',async()=>resposta({secret:'nao-expor'},status)),new RegExp(codigo)));
teste('JSON inválido e resposta excessiva são limitados',async()=>{
 for(const corpo of ['<html>erro</html>','x'.repeat(65537)]) await verificar.rejects(()=>reconhecerImagem(imagem,'ficticia',async()=>new Response(corpo)),/OCR_RESPONSE/);
 verificar.throws(()=>interpretarReconhecimento({success:false,number_plate:'ABC1D23',confidence:100}),/OCR_RESPONSE/);
});
teste('Sem chave não reivindica trabalho nem consome quota',async()=>{
 verificar.deepEqual(await processarCaptura({rpc(){throw Error('não deve chamar');}},'id',''),{configured:false});
});
teste('Worker encerra lease com erro sanitizado e nunca repassa corpo do provedor',async()=>{
 const chamadas=[];
 const servidor={rpc:async(nome,argumentos)=>{chamadas.push([nome,argumentos]);return {data:nome==='camera_cloud_claim'?{id:'captura',claimId:'lease',path:'privado'}:{status:'review'}};},storage:{from:()=>({download:async()=>({data:imagem})})}};
 await processarCaptura(servidor,'captura','ficticia',80,async()=>resposta({secret:'segredo'},401));
 verificar.equal(chamadas[1][1].p_error,'OCR_AUTH'); verificar.ok(!JSON.stringify(chamadas).includes('segredo'));
});
teste('Upload com linha agenda OCR só após concluir imagem; prévia não agenda OCR',async()=>{
 const id='11111111-1111-4111-8111-111111111111'; const jpeg=new Uint8Array([255,216,255,192,0,11,8,1,224,2,128,1,1,17,0,255,217]);
 for(const tipo of ['crossing','preview']) {
  const chamadas=[];const atender=criarRecepcaoCamera({reservar:async()=>{throw Error('fluxo incorreto');},reservarLinha:async(dados)=>{verificar.equal(dados.p_revision,2); chamadas.push('reservar');return {id,path:`${id}/${id}/${id}.jpg`};},salvar:async()=>{chamadas.push('salvar');},concluir:async()=>{chamadas.push('concluir');},agendar:()=>{chamadas.push('agendar');}});
  const recebido=await atender(new Request('https://test.invalid',{method:'POST',headers:{'x-camera-key':'pnfc_'+'a'.repeat(64),'x-camera-event':id,'x-camera-passage':id,'x-camera-captured-at':new Date().toISOString(),'content-type':'image/jpeg','content-length':String(jpeg.length),'x-camera-kind':tipo,'x-camera-crossing':'left_to_right','x-camera-line-revision':'2'},body:jpeg}));
  verificar.equal(recebido.status,202); verificar.deepEqual(chamadas,tipo==='crossing'?['reservar','salvar','concluir','agendar']:['reservar','salvar','concluir']);
 }
});
