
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
                chave,
                valor,
                descricao,
                ultima_atualizacao
            FROM configuracoes
            WHERE chave IN (
                'limite_usuarios',
                'idade_minima',
                'aprovacao_obrigatoria',
                'verificacao_email',
                'alerta_baixa_atividade_dias',
                'inatividade_dias',
                'revogacao_automatica',
                'monitoramento_sessoes'
            )
            ORDER BY chave
        `).all();

        return resposta({
            sucesso: true,
            total: resultado.results.length,
            configuracoes: resultado.results,
            atualizado_em: new Date().toISOString()
        });

    } catch {
        return resposta({
            erro: "Nao foi possivel consultar as configuracoes"
        }, 503);
    }
}
