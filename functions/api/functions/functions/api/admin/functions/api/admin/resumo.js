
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
        const resultados = await env.DB.batch([
            env.DB.prepare(`
                SELECT
                    COUNT(*) AS total,
                    COUNT(CASE WHEN status = 'ativo'
                        THEN 1 END) AS ativos,
                    COUNT(CASE WHEN status = 'suspenso'
                        THEN 1 END) AS suspensos,
                    COUNT(CASE WHEN status = 'revogado'
                        THEN 1 END) AS revogados
                FROM usuarios
            `),

            env.DB.prepare(`
                SELECT COUNT(*) AS total
                FROM solicitacoes_acesso
                WHERE status = 'pendente'
            `),

            env.DB.prepare(`
                SELECT valor
                FROM configuracoes
                WHERE chave = 'limite_usuarios'
            `)
        ]);

        const usuarios = resultados[0].results[0];
        const solicitacoes = resultados[1].results[0];
        const limite = Number(
            resultados[2].results[0]?.valor
        );

        if (!Number.isSafeInteger(limite) || limite < 1) {
            throw new Error("Configuracao invalida");
        }

        const vagasOcupadas =
            usuarios.ativos + usuarios.suspensos;

        return resposta({
            sucesso: true,

            administrador: {
                id: data.usuario.id,
                nome: data.usuario.nome
            },

            usuarios: {
                total: usuarios.total,
                ativos: usuarios.ativos,
                suspensos: usuarios.suspensos,
                revogados: usuarios.revogados
            },

            vagas: {
                limite: limite,
                ocupadas: vagasOcupadas,
                disponiveis: Math.max(
                    0, limite - vagasOcupadas
                )
            },

            solicitacoes: {
                pendentes: solicitacoes.total
            },

            atualizado_em: new Date().toISOString()
        });

    } catch {
        return resposta({
            erro: "Nao foi possivel consultar os indicadores"
        }, 503);
    }
}
