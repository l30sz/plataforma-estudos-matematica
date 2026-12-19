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

    if (request.method !== "POST") {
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

    const origemPermitida =
        "https://plataforma-estudos-matematica.pages.dev";

    if (request.headers.get("Origin") !== origemPermitida) {
        return resposta({
            erro: "Origem nao autorizada"
        }, 403);
    }

    const tipo = request.headers.get("Content-Type") || "";

    if (
        tipo.split(";")[0].trim().toLowerCase()
        !== "application/json"
    ) {
        return resposta({
            erro: "Formato de dados invalido"
        }, 415);
    }

    let dados;

    try {
        dados = await request.json();
    } catch {
        return resposta({
            erro: "Dados invalidos"
        }, 400);
    }

    if (
        !dados ||
        !Number.isSafeInteger(dados.id) ||
        dados.id < 1
    ) {
        return resposta({
            erro: "Identificador invalido"
        }, 400);
    }

    const { acao, id } = dados;

    try {
        let resultado;

        if (acao === "aprovar_solicitacao") {

            resultado = await env.DB.prepare(`
                UPDATE solicitacoes_acesso
                SET
                    status = 'aprovada',
                    data_decisao = CURRENT_TIMESTAMP,
                    decidido_por = ?
                WHERE id = ?
                    AND status = 'pendente'
                RETURNING id
            `).bind(data.usuario.id, id).first();

        } else if (acao === "recusar_solicitacao") {

            resultado = await env.DB.prepare(`
                UPDATE solicitacoes_acesso
                SET
                    status = 'recusada',
                    data_decisao = CURRENT_TIMESTAMP,
                    decidido_por = ?
                WHERE id = ?
                    AND status = 'pendente'
                RETURNING id
            `).bind(data.usuario.id, id).first();

        } else if (
            acao === "suspender_usuario" ||
            acao === "revogar_usuario"
        ) {

            if (id === data.usuario.id) {
                return resposta({
                    erro: "Operacao administrativa protegida"
                }, 403);
            }

            const novoStatus =
                acao === "suspender_usuario"
                    ? "suspenso"
                    : "revogado";

            resultado = await env.DB.prepare(`
                UPDATE usuarios
                SET status = ?
                WHERE id = ?
                    AND perfil = 'estudante'
                    AND status IN ('ativo', 'suspenso')
                    AND status <> ?
                RETURNING id
            `).bind(
                novoStatus,
                id,
                novoStatus
            ).first();

        } else {
            return resposta({
                erro: "Operacao nao reconhecida"
            }, 400);
        }

        if (!resultado) {
            return resposta({
                erro: "Registro inexistente ou operacao indisponivel"
            }, 409);
        }

        return resposta({
            sucesso: true,
            acao,
            id,
            atualizado_em: new Date().toISOString()
        });

    } catch (erro) {

        const mensagem = String(erro.message || "");

        const errosConhecidos = [
            "Solicitacao nao pendente",
            "Email nao verificado",
            "Maioridade nao confirmada",
            "Administrador nao autorizado",
            "Email ja cadastrado",
            "Limite de usuarios invalido",
            "Limite de vagas atingido"
        ];

        const erroConhecido = errosConhecidos.find(
            item => mensagem.includes(item)
        );

        if (erroConhecido) {
            return resposta({
                erro: erroConhecido
            }, 409);
        }

        return resposta({
            erro: "Nao foi possivel executar a operacao"
        }, 503);
    }
}
