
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

function decodificarBase64Url(valor) {
    const base64 = valor
        .replace(/-/g, "+")
        .replace(/_/g, "/");

    return Uint8Array.from(
        atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")),
        caractere => caractere.charCodeAt(0)
    );
}

function decodificarJSON(valor) {
    return JSON.parse(
        new TextDecoder().decode(
            decodificarBase64Url(valor)
        )
    );
}

async function validarToken(token, env) {
    if (!token || !env.CF_ACCESS_AUD ||
        !env.CF_ACCESS_TEAM_DOMAIN) {
        throw new Error("Autenticacao indisponivel");
    }

    const dominio = env.CF_ACCESS_TEAM_DOMAIN.trim();

    if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/i.test(dominio)) {
        throw new Error("Dominio invalido");
    }

    const emissor = `https://${dominio}`;
    const partes = token.split(".");

    if (partes.length !== 3) {
        throw new Error("Token invalido");
    }

    const [cabecalho, conteudo, assinatura] = partes;

    const header = decodificarJSON(cabecalho);
    const payload = decodificarJSON(conteudo);

    if (header.alg !== "RS256" || !header.kid) {
        throw new Error("Algoritmo invalido");
    }

    const retorno = await fetch(
        `${emissor}/cdn-cgi/access/certs`
    );

    if (!retorno.ok) {
        throw new Error("Certificados indisponiveis");
    }

    const certificados = await retorno.json();

    const chave = certificados.keys.find(
        item => item.kid === header.kid &&
                item.kty === "RSA"
    );

    if (!chave) {
        throw new Error("Chave nao encontrada");
    }

    const chavePublica = await crypto.subtle.importKey(
        "jwk",
        chave,
        {
            name: "RSASSA-PKCS1-v1_5",
            hash: "SHA-256"
        },
        false,
        ["verify"]
    );

    const assinaturaValida = await crypto.subtle.verify(
        "RSASSA-PKCS1-v1_5",
        chavePublica,
        decodificarBase64Url(assinatura),
        new TextEncoder().encode(
            `${cabecalho}.${conteudo}`
        )
    );

    if (!assinaturaValida) {
        throw new Error("Assinatura invalida");
    }

    const agora = Math.floor(Date.now() / 1000);

    const audiencias = Array.isArray(payload.aud)
        ? payload.aud
        : [payload.aud];

    if (
        payload.iss !== emissor ||
        !audiencias.includes(env.CF_ACCESS_AUD) ||
        !Number.isFinite(payload.exp) ||
        payload.exp <= agora ||
        (payload.nbf !== undefined &&
            (!Number.isFinite(payload.nbf) ||
             payload.nbf > agora)) ||
        typeof payload.email !== "string" ||
        !payload.email.trim()
    ) {
        throw new Error("Token nao autorizado");
    }

    return payload.email.trim().toLowerCase();
}

export async function onRequest(context) {
    const { request, env } = context;

    if (request.method !== "GET") {
        return resposta({
            erro: "Metodo nao permitido"
        }, 405);
    }

    let email;

    try {
        const token = request.headers.get(
            "Cf-Access-Jwt-Assertion"
        );

        email = await validarToken(token, env);

    } catch {
        return resposta({
            erro: "Autenticacao invalida ou indisponivel"
        }, 401);
    }

    try {
        const usuario = await env.DB.prepare(`
            SELECT id, nome, email, perfil, status
            FROM usuarios
            WHERE email = ?
        `).bind(email).first();

        if (!usuario || usuario.status !== "ativo") {
            return resposta({
                erro: "Usuario nao autorizado"
            }, 403);
        }

        return resposta({
            autenticado: true,
            banco_de_dados: "conectado",
            usuario: {
                id: usuario.id,
                nome: usuario.nome,
                email: usuario.email,
                perfil: usuario.perfil,
                status: usuario.status
            }
        });

    } catch {
        return resposta({
            erro: "Servico temporariamente indisponivel"
        }, 503);
    }
}
