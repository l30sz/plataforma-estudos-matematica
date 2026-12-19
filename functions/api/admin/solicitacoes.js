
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
                email_verificado,
                maioridade_confirmada,
                status,
                data_solicitacao,
                data_decisao,
                decidido_por
            FROM solicitacoes_acesso
            ORDER BY
                CASE
                    WHEN status = 'pendente' THEN 0
                    ELSE 1
                END,
                data_solicitacao ASC,
                id ASC
        `).all();

        const solicitacoes = resultado.results;

        return resposta({
            sucesso: true,
            total: solicitacoes.length,
            pendentes: solicitacoes.filter(
                s => s.status === "pendente"
            ).length,
            aprovadas: solicitacoes.filter(
                s => s.status === "aprovada"
            ).length,
            recusadas: solicitacoes.filter(
                s => s.status === "recusada"
            ).length,
            solicitacoes,
            atualizado_em: new Date().toISOString()
        });

    } catch {
        return resposta({
            erro: "Nao foi possivel consultar as solicitacoes"
        }, 503);
    }
}
