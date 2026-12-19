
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
                u.id,
                u.nome,
                u.perfil,
                u.status,
                u.ultimo_acesso,

                (
                    SELECT COUNT(*)
                    FROM registros_acesso r
                    WHERE r.usuario_id = u.id
                ) AS total_acessos,

                COUNT(s.id) AS total_sessoes,

                COALESCE(
                    SUM(s.tempo_permanencia), 0
                ) AS tempo_permanencia,

                COALESCE(
                    SUM(s.tempo_ativo), 0
                ) AS tempo_ativo,

                COALESCE(
                    SUM(s.tempo_videoaulas), 0
                ) AS tempo_videoaulas,

                COALESCE(
                    SUM(s.tempo_documentos), 0
                ) AS tempo_documentos,

                MAX(s.ultima_atividade)
                    AS ultima_atividade

            FROM usuarios u

            LEFT JOIN sessoes_utilizacao s
                ON s.usuario_id = u.id

            GROUP BY
                u.id,
                u.nome,
                u.perfil,
                u.status,
                u.ultimo_acesso

            ORDER BY
                CASE
                    WHEN u.perfil = 'administrador'
                    THEN 0
                    ELSE 1
                END,
                u.nome COLLATE NOCASE
        `).all();

        return resposta({
            sucesso: true,
            unidade_tempo: "segundos",
            total_usuarios: resultado.results.length,
            usuarios: resultado.results,
            atualizado_em: new Date().toISOString()
        });

    } catch {
        return resposta({
            erro: "Nao foi possivel consultar a atividade"
        }, 503);
    }
}
