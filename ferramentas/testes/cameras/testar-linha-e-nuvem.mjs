import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import verificar from 'node:assert/strict';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const banco = new PGlite({ extensions: { pgcrypto } });
let verificacoes = 0;
const empresa = '10000000-0000-4000-8000-000000000001';
const outraEmpresa = '10000000-0000-4000-8000-000000000002';
const usuario = '20000000-0000-4000-8000-000000000001';
const outroUsuario = '20000000-0000-4000-8000-000000000002';
const leitor = '20000000-0000-4000-8000-000000000003';
const local = '30000000-0000-4000-8000-000000000001';
const veiculo = '40000000-0000-4000-8000-000000000001';
const veiculoManual = '40000000-0000-4000-8000-000000000002';

async function como(identificador, consulta, valores = [], papel = 'authenticated') {
  return banco.transaction(async (transacao) => {
    await transacao.exec(`set local role ${papel}`);
    await transacao.query("select set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ sub: identificador, role: papel }),
    ]);
    return transacao.query(consulta, valores);
  });
}
async function rpc(nome, valores = [], identificador = usuario, papel = 'authenticated') {
  const resultado = await como(
    identificador,
    `select public.${nome}(${valores.map((_, indice) => '$' + (indice + 1)).join(',')}) as resposta`,
    valores,
    papel,
  );
  return resultado.rows[0].resposta;
}
async function deveFalhar(funcao, descricao) {
  await verificar.rejects(funcao, descricao);
  verificacoes++;
}
async function reservar(chave, passagem = randomUUID(), evento = randomUUID()) {
  // Avançar só o limitador na base isolada; não aguardar relógio nos testes.
  await banco.exec(
    "update private.camera_credentials set last_request_at=now()-interval '2 seconds'",
  );
  const reserva = await rpc(
    'camera_reserve',
    [chave, evento, passagem, new Date().toISOString(), false, 'teste', 'ready'],
    null,
    'service_role',
  );
  return { ...reserva, passagem, evento };
}
async function concluir(reserva, placa = 'ABC1D23', confianca = 0.99, ambiguo = false) {
  await rpc('camera_commit_upload', [reserva.id], null, 'service_role');
  const capturada = await rpc('camera_claim');
  verificar.equal(capturada.id, reserva.id);
  return {
    claim: capturada,
    resultado: await rpc('camera_finish', [
      reserva.id,
      capturada.claimId,
      placa,
      confianca,
      ambiguo,
    ]),
  };
}
try {
  await banco.exec(
    readFileSync(join(raiz, 'ferramentas/testes/cameras/ambiente-descartavel.sql'), 'utf8'),
  );
  for (const nome of readdirSync(join(raiz, 'supabase/migrations'))
    .filter((nome) => nome.endsWith('.sql'))
    .sort()) {
    await banco.exec(readFileSync(join(raiz, 'supabase/migrations', nome), 'utf8'));
  }
  await banco.exec(`
    insert into public.companies(id,cnpj,legal_name,trade_name) values
      ('${empresa}','19131243000197','Empresa Camera','Empresa Camera'),
      ('${outraEmpresa}','11444777000161','Outra Empresa','Outra Empresa');
    insert into auth.users(id,email,raw_user_meta_data) values
      ('${usuario}','operador@example.test','{"full_name":"Operador Teste"}'),
      ('${outroUsuario}','outro@example.test','{"full_name":"Outro Teste"}'),
      ('${leitor}','leitor@example.test','{"full_name":"Leitor Teste"}');
    insert into public.profiles(id,full_name) values ('${usuario}','Operador Teste'),('${outroUsuario}','Outro Teste'),('${leitor}','Leitor Teste');
    insert into public.company_memberships(company_id,user_id,role) values
      ('${empresa}','${usuario}','company_admin'),('${outraEmpresa}','${outroUsuario}','company_admin'),('${empresa}','${leitor}','viewer');
    insert into public.locations(id,company_id,name) values('${local}','${empresa}','Portaria Teste');
    insert into public.vehicles(id,company_id,plate,brand,model,fuel_type,current_odometer_km)
      values('${veiculo}','${empresa}','ABC1D23','Marca','Modelo','diesel_s10',0),
            ('${veiculoManual}','${empresa}','DEF2G34','Marca','Modelo','diesel_s10',0);
  `);

  const conferir = (valor, esperado, descricao) => { verificar.deepEqual(valor, esperado, descricao); verificacoes++; };
  const salvar = (id = null, auto = false, posicao = .5, lado = 'left') => rpc('camera_line_save', [id,'Portaria com linha',local,true,auto,.9,[0,0,1,1],100,posicao,lado]);
  const camera = await salvar();
  const segredo = await rpc('camera_rotate_key',[camera,false]);
  const reserva = async (tipo='crossing',sentido='left_to_right',revisao=1,grupo=randomUUID(),tempo=new Date().toISOString(),evento=randomUUID()) => {
    await banco.exec("update private.camera_credentials set last_request_at=now()-interval '2 seconds'");
    return rpc('camera_reserve_line',[segredo.deviceKey,evento,grupo,tempo,false,'pnf-camera-1.3.0','ready',tipo,sentido,revisao],null,'service_role');
  };
  const terminar = async (captura,placa='ABC1D23',conhecida=true,ambiguo=false,limite=80) => {
    await rpc('camera_commit_upload',[captura.id],null,'service_role');
    const trabalho = await rpc('camera_cloud_claim',[captura.id,limite],null,'service_role');
    if(!trabalho) return null;
    return rpc('camera_cloud_finish',[captura.id,trabalho.claimId,placa,.99,conhecida,ambiguo,null],null,'service_role');
  };
  conferir((await rpc('camera_yard_snapshot')).hasCameras,true,'Câmera aparece sem mudar viagens');
  conferir((await banco.query('select automatic_enabled from public.cameras where id=$1',[camera])).rows[0].automatic_enabled,false,'Nova câmera começa em revisão');
  await deveFalhar(()=>salvar(camera,true),'Exige foto de calibração');
  await deveFalhar(()=>salvar(camera,false,.99),'Linha inválida');
  await deveFalhar(()=>rpc('camera_line_save',[camera,'Intrusa',local,true,false,.9,[0,0,1,1],100,.5,'left'],outroUsuario),'Isolamento da edição');
  await deveFalhar(()=>rpc('camera_request_preview',[camera],leitor),'Leitor não calibra');
  const pedido=await rpc('camera_request_preview',[camera]); verificar.ok(pedido.requestId); verificacoes++;
  const previa=await reserva('preview','unknown');
  await rpc('camera_commit_upload',[previa.id],null,'service_role');
  conferir((await banco.query('select status from public.camera_captures where id=$1',[previa.id])).rows[0].status,'done','Prévia não espera OCR');
  conferir(await rpc('camera_cloud_claim',[previa.id,80],null,'service_role'),null,'Prévia não consome provedor');
  conferir((await banco.query('select count(*)::int as n from private.camera_cloud_budget')).rows[0].n,0,'Zero custo de OCR da prévia');
  await salvar(camera,true);
  conferir((await banco.query('select automatic_enabled from public.cameras where id=$1',[camera])).rows[0].automatic_enabled,true,'Ativação após prévia');
  const grupo=randomUUID(); const momento=new Date().toISOString(); const evento=randomUUID();
  const primeira=await reserva('crossing','left_to_right',1,grupo,momento,evento);
  conferir((await terminar(primeira)).status,'waiting_consensus','Uma imagem não registra sozinha');
  conferir(await rpc('camera_claim'),null,'Leitor local não toma captura da nuvem');
  await deveFalhar(()=>rpc('camera_cloud_claim',[primeira.id,80]),'Cliente não executa worker');
  const segunda=await reserva('crossing','left_to_right',1,grupo);
  conferir((await terminar(segunda)).status,'confirmed','Duas placas concordantes registram');
  conferir((await banco.query('select direction from public.camera_vehicle_passages')).rows.map(x=>x.direction),['entry'],'Esquerda para direita é entrada');
  await reserva('crossing','left_to_right',1,grupo,momento,evento);
  conferir((await banco.query('select count(*)::int as n from public.camera_vehicle_passages')).rows[0].n,1,'Reenvio não duplica passagem');
  await deveFalhar(()=>reserva('crossing','right_to_left',1,grupo,momento,evento),'Reenvio não pode trocar sentido');
  const patio=await rpc('camera_yard_snapshot'); const observado=patio.vehicles.find(x=>x.id===veiculo);
  conferir(patio.cameraMovements[0].direction,'entry','Histórico de passagens físicas aparece no pátio');
  conferir(observado.presence,'unknown','Sem inventar viagem'); conferir(observado.cameraPresence,'inside','Presença física separada');
  conferir((await banco.query('select count(*)::int as n from public.vehicle_movements')).rows[0].n,0,'Sem inventar odômetro/movimento manual');
  const grupoSaida=randomUUID(); await terminar(await reserva('crossing','right_to_left',1,grupoSaida));
  conferir((await terminar(await reserva('crossing','right_to_left',1,grupoSaida))).direction,'exit','Sentido inverso é saída');
  conferir((await rpc('camera_yard_snapshot')).vehicles.find(x=>x.id===veiculo).cameraPresence,'outside','Última passagem ordenada pelo horário');
  const semConfianca=await reserva(); conferir((await terminar(semConfianca,'ABC1D23',false)).status,'review','Confiança ausente não vira 100%');
  const desconhecida=await reserva(); conferir((await terminar(desconhecida,'ZZZ9Z99')).status,'review','Placa não cadastrada');
  const ambigua=await reserva(); conferir((await terminar(ambigua,'ABC1D23',true,true)).status,'review','Mais de uma placa exige revisão');
  const sentidoDesconhecido=await reserva('crossing','unknown'); conferir((await terminar(sentidoDesconhecido)).status,'review','Sentido desconhecido não alterna estado');
  const antiga=await reserva('crossing','left_to_right',1,randomUUID(),new Date(Date.now()-180000).toISOString());
  conferir((await terminar(antiga)).status,'review','Captura atrasada exige conferência');
  conferir((await banco.query('select reviewed from public.camera_vehicle_passages where capture_id=$1',[semConfianca.id])).rows[0]?.reviewed ?? false,false,'Antes da revisão não existe indicação manual');
  await deveFalhar(()=>rpc('camera_line_review',[semConfianca.id,veiculo,'entry','Conferido na imagem'],outroUsuario),'Outra empresa não revisa');
  await deveFalhar(()=>rpc('camera_line_review',[semConfianca.id,veiculo,'entry','curto']),'Motivo obrigatório');
  conferir((await rpc('camera_line_review',[semConfianca.id,veiculo,'entry','Conferido na imagem e no local'])).status,'confirmed','Revisão explícita registra');
  conferir((await banco.query('select reviewed from public.camera_vehicle_passages where capture_id=$1',[semConfianca.id])).rows[0].reviewed,true,'Conferência manual fica gravada de forma permanente');
  await deveFalhar(()=>rpc('camera_line_review',[semConfianca.id,veiculo,'exit','Tentando alterar registro concluído']),'Revisão não altera confirmação anterior');
  const conflito=randomUUID(); await terminar(await reserva('crossing','left_to_right',1,conflito),'ABC1D23');
  conferir((await terminar(await reserva('crossing','left_to_right',1,conflito),'DEF2G34')).status,'review','Placas conflitantes não geram consenso');
  conferir((await como(outroUsuario,'select * from public.camera_vehicle_passages')).rows.length,0,'RLS de passagens');
  await deveFalhar(()=>como(usuario,'delete from public.camera_vehicle_passages'),'Histórico não é apagável pelo app');
  await salvar(camera,true,.6,'right');
  conferir((await banco.query('select automatic_enabled from public.cameras where id=$1',[camera])).rows[0].automatic_enabled,false,'Alterar linha desativa automático');
  const velha=await reserva('crossing','left_to_right',1); conferir((await terminar(velha)).status,'review','Configuração antiga não automatiza');
  await deveFalhar(()=>salvar(camera,true,.6,'right'),'Prévia antiga não homologa nova geometria');
  await rpc('camera_commit_upload',[(await reserva('preview','unknown',2)).id],null,'service_role'); await salvar(camera,true,.6,'right');
  const invertido=randomUUID(); await terminar(await reserva('crossing','left_to_right',2,invertido));
  conferir((await terminar(await reserva('crossing','left_to_right',2,invertido))).direction,'exit','Lado configurável inverte direção corretamente');
  const limite=await reserva('crossing','right_to_left',2); await rpc('camera_commit_upload',[limite.id],null,'service_role');
  conferir(await rpc('camera_cloud_claim',[limite.id,1],null,'service_role'),null,'Cota global bloqueia chamadas');
  conferir((await banco.query('select status from public.camera_captures where id=$1',[limite.id])).rows[0].status,'review','Sem cota continua disponível para revisão');
  const futuro=await reserva('crossing','right_to_left',2,randomUUID(),new Date(Date.now()+60000).toISOString());
  conferir((await terminar(futuro,'ABC1D23',true,false,1000)).status,'review','Relógio adiantado não inventa passagem futura');
  const descartar=await reserva('crossing','unknown',2); await terminar(descartar,'ABC1D23',true,false,1000);
  await deveFalhar(()=>rpc('camera_line_ignore',[descartar.id],outroUsuario),'Outra empresa não descarta');
  await rpc('camera_line_ignore',[descartar.id]);
  conferir((await banco.query('select status from public.camera_captures where id=$1',[descartar.id])).rows[0].status,'ignored','Descarte mantém a captura auditável');
  await deveFalhar(()=>rpc('camera_line_ignore',[segunda.id]),'Passagem confirmada não pode ser descartada');
  await deveFalhar(()=>rpc('camera_line_save',[camera,'Linha fora',local,true,false,.9,[.1,0,.4,1],100,.6,'right']),'Linha precisa ficar dentro da área');
  await banco.exec("update public.camera_captures set received_at=now()-interval '16 minutes' where capture_kind='preview'");
  verificar.ok((await rpc('camera_request_preview',[camera])).requestId); verificacoes++;
  await banco.exec('update public.cameras set automatic_enabled=false');
  await deveFalhar(()=>rpc('camera_save',[camera,'Tentando contornar',local,'both',true,true,.9,[0,0,1,1],100]),'RPC antiga também exige calibração');
  await rpc('camera_commit_upload',[(await reserva('preview','unknown',2)).id],null,'service_role');
  await salvar(camera,true,.6,'right');
  const temporaria=await reserva('crossing','right_to_left',2); await rpc('camera_commit_upload',[temporaria.id],null,'service_role');
  const trabalho=await rpc('camera_cloud_claim',[temporaria.id,1000],null,'service_role');
  await deveFalhar(()=>rpc('camera_cloud_finish',[temporaria.id,randomUUID(),'ABC1D23',.99,true,false,null],null,'service_role'),'Lease não pode ser trocada');
  await rpc('camera_cloud_finish',[temporaria.id,trabalho.claimId,'',0,false,false,'OCR_TEMPORARY'],null,'service_role');
  conferir((await banco.query('select status from public.camera_captures where id=$1',[temporaria.id])).rows[0].status,'queued','Falha temporária permanece retomável');
  await deveFalhar(()=>rpc('camera_cloud_pending',[4]),'Fila privada não é listável por cliente');
  await rpc('camera_rotate_key',[camera,true]);
  await deveFalhar(()=>reserva('preview','unknown',2),'Chave revogada não envia mais fotos');
  console.log(`Linha e nuvem: ${verificacoes} verificações aprovadas em PostgreSQL isolado.`);
} catch(erro) { console.error(erro.message,erro.where || ''); process.exitCode=1; } finally { await banco.close(); }
