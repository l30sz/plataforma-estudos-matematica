export async function onRequest({request,env,data}){
 const json=(obj,status=200)=>Response.json(obj,{status,headers:{'Cache-Control':'no-store'}});
 if(request.method!=='GET')return json({erro:'Método não permitido'},405);
 if(data.usuario?.perfil!=='administrador'||data.usuario.status!=='ativo')return json({erro:'Acesso negado'},403);
 const {results:usuarios}=await env.DB.prepare(`SELECT u.id,u.nome,u.perfil,u.status,u.ultimo_acesso,
 coalesce(m.sessoes,0) total_sessoes,(SELECT count(*) FROM registros_acesso r WHERE r.usuario_id=u.id) total_acessos,
 coalesce(m.permanencia,0) tempo_permanencia,coalesce(m.ativo,0) tempo_ativo,
 coalesce(m.video,0) tempo_videoaulas,coalesce(m.documento,0) tempo_documentos,
 datetime(m.interacao,'unixepoch') ultima_atividade,c.pendente,c.detalhe,
 (unixepoch()-max(c.desde,coalesce(c.atividade,0)))/86400 dias_inativos
 FROM usuarios u LEFT JOIN mat_uso m ON m.uid=u.id LEFT JOIN mat_controle c ON c.uid=u.id ORDER BY u.id`).all();
 return json({sucesso:true,unidade_tempo:'segundos',total_usuarios:usuarios.length,usuarios,atualizado_em:new Date().toISOString()});
}
