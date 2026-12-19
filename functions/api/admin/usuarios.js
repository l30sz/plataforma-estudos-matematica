
function resposta(dados, status = 200) {
    return new Response(JSON.stringify(dados), {
        status,
        headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff"
        }
    });
}

export async function onRequest(context) {
    const { request, env, data } = context;

    if (request.method !== "GET") {
        return resposta({
            erro: "Metodo nao permitido"
        }, 405);
    }

    if (
        !data.usuario ||
        data.usuario.perfil !== "administrador" ||
        data.usuario.status !== "ativo"
    ) {
        return resposta({
            erro: "Acesso administrativo negado"
        }, 403);
    }

    try {
        const resultado = await env.DB.prepare(`
            SELECT
                id,
                nome,
                email,
                perfil,
                status,
                maioridade_confirmada,
                data_cadastro,
                ultimo_acesso
            FROM usuarios
            ORDER BY
                CASE
                    WHEN perfil = 'administrador' THEN 0
                    ELSE 1
                END,
                nome COLLATE NOCASE
        `).all();

        return resposta({
            sucesso: true,
            total: resultado.results.length,
            usuarios: resultado.results,
            atualizado_em: new Date().toISOString()
        });

    } catch {
        return resposta({
            erro: "Nao foi possivel consultar os usuarios"
        }, 503);
    }
}
