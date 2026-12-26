import { onRequest as identificar } from "./api/usuario.js";

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff"
  };
  const erro = (mensagem, status) =>
    new Response(mensagem, { status, headers });

  if (url.hostname !== "plataforma-estudos-matematica.pages.dev")
    return erro("Endereço indisponível", 404);
  const presenca = url.searchParams.get("recurso") === "presenca";
  if (request.method !== (presenca ? "POST" : "GET"))
    return erro("Método não permitido", 405);

  const aud = env.CF_ACCESS_AUD_ESTUDOS?.trim();
  if (!aud || aud === env.CF_ACCESS_AUD?.trim())
    return erro("Confira o AUD de estudos", 503);

  const sessao = await identificar({
    request: presenca ? new Request(url, {headers: request.headers}) : request,
    env: {
      DB: env.DB,
      CF_ACCESS_TEAM_DOMAIN: env.CF_ACCESS_TEAM_DOMAIN,
      CF_ACCESS_AUD: aud
    }
  });
  if (!sessao.ok) return sessao;
  const { usuario } = await sessao.json();
  if (usuario?.status !== "ativo" ||
      !["administrador", "estudante"].includes(usuario.perfil))
    return erro("Acesso negado", 403);

  if (presenca) return registrar(request, env.DB, usuario.id);
  const recurso = url.searchParams.get("recurso");
  if (recurso === "usuario")
    return Response.json({
      ambiente: "estudos",
      perfil: usuario.perfil,
      status: usuario.status
    }, { headers });

  if (recurso === "imagem") {
    const img = await env.ASSETS.fetch(new URL("/Imagem%201.png", url));
    if (!img.ok || !img.headers.get("Content-Type")?.startsWith("image/png"))
      return erro("Imagem indisponível", 404);
    return new Response(img.body, {
      headers: { ...headers, "Content-Type": "image/png" }
    });
  }

  if (recurso !== null) return erro("Recurso indisponível", 404);
  const pagina = await env.ASSETS.fetch(new URL("/", url));
  if (!pagina.ok || !pagina.headers.get("Content-Type")?.includes("text/html"))
    return erro("Página indisponível", 503);

  const html = (await pagina.text()).replaceAll(
    'url("Imagem 1.png")',
    'url("/estudos?recurso=imagem")'
  );
  const final = html.replace(/<\/body>/i, () =>
    '<script>(' + observarEstudos.toString() + ')();</script></body>');
  return new Response(final, {
    headers: { ...headers, "Content-Type": "text/html; charset=utf-8" }
  });
}

// Executado no navegador. Só transmite a categoria de atividade.
function observarEstudos() {
  let ultima = -Infinity, ocupado = false, parado = false;
  for (const nome of ['pointerdown','keydown','wheel','touchmove']) {
    window.addEventListener(nome, evento => {
      if (evento.isTrusted && !document.hidden) ultima = performance.now();
    }, {passive:true});
  }
  async function sinal() {
    if (ocupado || parado || document.hidden) return;
    ocupado = true;
    const ativo = performance.now() - ultima < 90000;
    const video = Array.from(document.querySelectorAll('video')).some(
      v => !v.paused && !v.ended && v.readyState >= 3 && v.getClientRects().length
    );
    const modo = video ? 'video' : !ativo ? 'ocioso' :
      document.querySelector('[data-documento-aberto="sim"]') ? 'documento' : 'leitura';
    try {
      const r = await fetch('/estudos?recurso=presenca', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({modo}), redirect:'manual',
        cache:'no-store', signal:AbortSignal.timeout(15000)
      });
      if (r.type === 'opaqueredirect' || [401,403].includes(r.status)) {
        parado = true;
        clearInterval(timer);
        document.body.replaceChildren('Sessão encerrada. Reabra a plataforma para entrar novamente.');
      } else if (!r.ok) console.warn('Falha ao registrar presença', r.status);
    } catch { console.warn('Presença indisponível nesta tentativa.'); }
    finally { ocupado = false; }
  }
  const timer = setInterval(sinal,30000);
  document.addEventListener('visibilitychange', () => { ultima = -Infinity; sinal(); });
  sinal();
}

async function registrar(request, db, id) {
  const resposta = status => new Response(null,{status,headers:{'Cache-Control':'no-store'}});
  if (request.headers.get('Origin') !== 'https://plataforma-estudos-matematica.pages.dev')
    return resposta(403);
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json')
    return resposta(415);
  const modo = (await request.json().catch(()=>null))?.modo;
  if (!['ocioso','leitura','documento','video'].includes(modo)) return resposta(400);
  const agora = Math.floor(Date.now()/1000);
  const delta = 'CASE WHEN excluded.ultimo-ultimo BETWEEN 10 AND 50 THEN min(30,excluded.ultimo-ultimo) ELSE 0 END';
  const ligado = "EXISTS(SELECT 1 FROM configuracoes WHERE chave='monitoramento_sessoes' AND valor='1')";
  await db.batch([
    db.prepare(`INSERT INTO registros_acesso(usuario_id)
      SELECT id FROM usuarios WHERE id=? AND status='ativo' AND ${ligado}
      AND NOT EXISTS(SELECT 1 FROM mat_uso WHERE uid=? AND ultimo>=?-900)`).bind(id,id,agora),
    db.prepare(`INSERT INTO mat_uso(uid,ultimo,inicio,sessoes)
      SELECT id,?,?,1 FROM usuarios WHERE id=? AND status='ativo' AND ${ligado}
      ON CONFLICT(uid) DO UPDATE SET
      interacao=CASE WHEN ?<>'ocioso' AND excluded.ultimo-inicio>=30
        AND excluded.ultimo-ultimo BETWEEN 10 AND 50 THEN excluded.ultimo ELSE interacao END,
      inicio=CASE WHEN excluded.ultimo-ultimo>900 THEN excluded.ultimo ELSE inicio END,
      sessoes=sessoes+(excluded.ultimo-ultimo>900),
      permanencia=permanencia+(${delta}),
      ativo=ativo+(?<>'ocioso')*(${delta}),
      video=video+(?='video')*(${delta}),
      documento=documento+(?='documento')*(${delta}),
      ultimo=excluded.ultimo WHERE excluded.ultimo-ultimo>=10`)
      .bind(agora,agora,id,modo,modo,modo,modo),
    db.prepare(`UPDATE usuarios SET ultimo_acesso=CURRENT_TIMESTAMP
      WHERE id=? AND status='ativo' AND ${ligado}
      AND EXISTS(SELECT 1 FROM mat_uso WHERE uid=? AND ultimo=?)`).bind(id,id,agora),
    db.prepare(`UPDATE mat_controle SET atividade=? WHERE uid=? AND estado='ativo'
      AND ${ligado} AND EXISTS(SELECT 1 FROM mat_uso WHERE uid=? AND interacao=? AND ultimo=?)`)
      .bind(agora,id,id,agora,agora)
  ]);
  return resposta(204);
}
