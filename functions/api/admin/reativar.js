export async function onRequest({env,data,request}){
 if(data.usuario?.perfil!=='administrador'||data.usuario.status!=='ativo'||request.method!=='POST'||request.headers.get('Origin')!=='https://plataforma-estudos-matematica.pages.dev'||request.headers.get('Content-Type')!=='application/json')return new Response(null,{status:403});
 const id=(await request.json().catch(()=>null))?.id;
 if(!Number.isSafeInteger(id)||id<1)return new Response(null,{status:400});
 const r=await env.DB.prepare(`UPDATE usuarios SET status='ativo' WHERE id=? AND perfil='estudante' AND status='suspenso'
 AND EXISTS(SELECT 1 FROM mat_controle WHERE uid=? AND pendente=0)`).bind(id,id).run();
 return Response.json({sucesso:r.meta.changes===1},{status:r.meta.changes===1?200:409});
}
