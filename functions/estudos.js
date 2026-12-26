import { onRequest as identificar } from "./api/usuario.js";

export async function onRequest({ request, env }) {
    const url = new URL(request.url);

    const headers = {
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff"
    };

    const erro = (mensagem, status) =>
        new Response(mensagem, { status, headers });

    if (
        url.hostname !==
        "plataforma-estudos-matematica.pages.dev"
    ) {
        return erro("Endereço indisponível", 404);
    }

    if (request.method !== "GET") {
        return erro("Método não permitido", 405);
    }

    const aud = env.CF_ACCESS_AUD_ESTUDOS?.trim();

    if (!aud || aud === env.CF_ACCESS_AUD?.trim()) {
        return erro("Confira o AUD de estudos", 503);
    }

    const sessao = await identificar({
        request,
        env: {
            DB: env.DB,
            CF_ACCESS_TEAM_DOMAIN:
                env.CF_ACCESS_TEAM_DOMAIN,
            CF_ACCESS_AUD: aud
        }
    });

    if (!sessao.ok) {
        return sessao;
    }

    const { usuario } = await sessao.json();

    if (
        usuario?.status !== "ativo" ||
        !["administrador", "estudante"].includes(
            usuario.perfil
        )
    ) {
        return erro("Acesso negado", 403);
    }

    const recurso = url.searchParams.get("recurso");

    if (recurso === "usuario") {
        return Response.json({
            ambiente: "estudos",
            perfil: usuario.perfil,
            status: usuario.status
        }, { headers });
    }

    if (recurso === "imagem") {
        const img = await env.ASSETS.fetch(
            new URL("/Imagem%201.png", url)
        );

        if (
            !img.ok ||
            !img.headers.get("Content-Type")
                ?.startsWith("image/png")
        ) {
            return erro("Imagem indisponível", 404);
        }

        return new Response(img.body, {
            headers: {
                ...headers,
                "Content-Type": "image/png"
            }
        });
    }

    if (recurso !== null) {
        return erro("Recurso indisponível", 404);
    }

    const pagina = await env.ASSETS.fetch(
        new URL("/", url)
    );

    if (
        !pagina.ok ||
        !pagina.headers.get("Content-Type")
            ?.includes("text/html")
    ) {
        return erro("Página indisponível", 503);
    }

    const html = (await pagina.text()).replaceAll(
        'url("Imagem 1.png")',
        'url("/estudos?recurso=imagem")'
    );

    return new Response(html, {
        headers: {
            ...headers,
            "Content-Type": "text/html; charset=utf-8"
        }
    });
}
