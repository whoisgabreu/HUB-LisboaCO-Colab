from flask import (
    abort,
    flash,
    jsonify,
    make_response,
    redirect,
    render_template,
    request,
    session,
    url_for,
)

from .. import db as tech_db
from . import bp, db
from .auth import pode_gerir, usuario_logado
from .context import projetos_vinculaveis


@bp.route("/")
def lista():
    return redirect(url_for("painel_tech.projetos_listar", aba="chamados"))


def _aba_chamados():
    return redirect(url_for("painel_tech.projetos_listar", aba="chamados"))


def _apos_criar():
    if pode_gerir():
        return _aba_chamados()
    return redirect(url_for("perfil", aba="chamados"))


def _voltar_acao():
    if pode_gerir():
        return _aba_chamados()
    return redirect(url_for("perfil", aba="chamados"))


def _eh_dono(chamado, usuario):
    if chamado.get("solicitante_hub_user_id"):
        return str(chamado["solicitante_hub_user_id"]) == str(usuario.get("id"))
    email_chamado = (chamado.get("solicitante_email") or "").strip().lower()
    email_usuario = (usuario.get("email") or "").strip().lower()
    return bool(email_chamado) and email_chamado == email_usuario


def _destino_acao(chamado_id):
    if (request.form.get("origem") or "").strip() == "detalhe":
        return redirect(url_for("chamados.detalhe", chamado_id=chamado_id))
    return _voltar_acao()


def _chamado_para_usuario(chamado_id):
    chamado = db.obter(chamado_id)
    if not chamado:
        abort(404)
    usuario = usuario_logado()
    gerir = pode_gerir()
    if not gerir and not _eh_dono(chamado, usuario):
        abort(403)
    return chamado, usuario, gerir


@bp.route("/fila/posicoes")
def posicoes_fila():
    usuario = usuario_logado()
    linhas = db.posicoes_fila(
        todos=pode_gerir(),
        usuario_id=usuario.get("id"),
        usuario_email=usuario.get("email"),
    )
    return jsonify(
        {"posicoes": {str(linha["id"]): linha["posicao"] for linha in linhas}}
    )


@bp.route("/meus/resumo.json")
def resumo_meus():
    from .context import contexto_meus

    dados = contexto_meus(limite_concluidos=5)
    abertos = dados["grupos"].get(db.STATUS_ABERTO, [])

    def serializar(chamado):
        return {
            "id": chamado["id"],
            "titulo": chamado.get("titulo"),
            "status": chamado.get("status"),
            "posicao": chamado.get("posicao_fila"),
            "aberto_em_br": chamado.get("aberto_em_br"),
            "responsavel_nome": chamado.get("responsavel_nome"),
        }

    return jsonify(
        {
            "abertos": dados["abertos"],
            "em_atendimento": dados["em_atendimento"],
            "concluidos": dados["concluidos"],
            "fechados": dados["fechados"],
            "cancelados": dados["cancelados"],
            "proximo": serializar(abertos[0]) if abertos else None,
            "abertos_recentes": [serializar(item) for item in abertos[:2]],
            "url_meus": url_for("perfil", aba="chamados"),
            "url_novo": url_for("chamados.novo", layout="hub"),
        }
    )


@bp.route("/<int:chamado_id>")
def detalhe(chamado_id):
    chamado, usuario, gerir = _chamado_para_usuario(chamado_id)
    comentarios = db.listar_comentarios(chamado_id)
    proximo = db.proximo_da_fila()
    membros = []
    projetos = []
    if gerir:
        membros = [
            membro for membro in tech_db.listar_membros() if membro.get("ativo")
        ]
        projetos = projetos_vinculaveis()
    ativo = chamado["status"] in (db.STATUS_ABERTO, db.STATUS_EM_ATENDIMENTO)
    template = "chamados/detalhe.html" if gerir else "chamados/detalhe_hub.html"
    return render_template(
        template,
        chamado=chamado,
        comentarios=comentarios,
        pode_gerir=gerir,
        usuario=usuario,
        membros=membros,
        projetos=projetos,
        proximo=proximo,
        ativo=ativo,
        layout_detalhe="tech" if gerir else "hub",
        ultimo_comentario=comentarios[-1]["id"] if comentarios else 0,
    )


@bp.route("/<int:chamado_id>/comentarios", methods=["GET", "POST"])
def comentar(chamado_id):
    chamado, usuario, gerir = _chamado_para_usuario(chamado_id)
    ativo = chamado["status"] in (db.STATUS_ABERTO, db.STATUS_EM_ATENDIMENTO)

    if request.method == "POST":
        if not ativo:
            return jsonify({"erro": "Chamados encerrados são somente leitura."}), 400
        texto = (request.form.get("texto") or "").strip()
        if not texto:
            return jsonify({"erro": "Escreva um comentário."}), 400
        if len(texto) > 2000:
            return jsonify({"erro": "O comentário pode ter no máximo 2000 caracteres."}), 400
        perfil = "tech" if gerir else "solicitante"
        comentario = db.criar_comentario(chamado_id, usuario, perfil, texto)
        if request.headers.get("X-Requested-With") != "XMLHttpRequest":
            flash("Comentário enviado.", "ok")
            return redirect(url_for("chamados.detalhe", chamado_id=chamado_id))
        resposta = make_response(
            render_template(
                "chamados/_comentarios.html", comentarios=[comentario]
            )
        )
        resposta.headers["X-Ultimo-Comentario"] = str(comentario["id"])
        return resposta

    desde = request.args.get("desde", type=int)
    comentarios = db.listar_comentarios(chamado_id, desde_id=desde)
    ultimo = comentarios[-1]["id"] if comentarios else (desde or 0)
    resposta = make_response(
        render_template("chamados/_comentarios.html", comentarios=comentarios)
    )
    resposta.headers["X-Ultimo-Comentario"] = str(ultimo)
    return resposta


@bp.route("/<int:chamado_id>/transferir", methods=["POST"])
def transferir(chamado_id):
    if not pode_gerir():
        abort(403)
    bruto = (request.form.get("responsavel_id") or "").strip()
    if not bruto.isdigit():
        flash("Selecione o atendente de destino.", "erro")
        return redirect(url_for("chamados.detalhe", chamado_id=chamado_id))
    resultado = db.transferir(chamado_id, int(bruto), usuario_logado())
    flash(
        "Chamado transferido." if resultado["ok"] else resultado["erro"],
        "ok" if resultado["ok"] else "erro",
    )
    return redirect(url_for("chamados.detalhe", chamado_id=chamado_id))


@bp.route("/novo", methods=["GET", "POST"])
def novo():
    clientes = db.listar_clientes_hub()
    layout = (
        request.form.get("layout") or request.args.get("layout") or "tech"
    ).strip()
    if layout not in ("tech", "hub"):
        layout = "tech"
    template = "chamados/form_hub.html" if layout == "hub" else "chamados/form.html"

    if request.method == "POST":
        dados = {
            "titulo": (request.form.get("titulo") or "").strip(),
            "descricao": (request.form.get("descricao") or "").strip(),
            "vinculo": (request.form.get("vinculo") or "interno").strip()
            or "interno",
        }
        if not dados["titulo"]:
            flash("Informe o título do chamado.", "erro")
            return render_template(
                template, dados=dados, clientes=clientes, layout=layout
            )
        if not dados["descricao"]:
            flash("Descreva detalhadamente o que precisa ser feito.", "erro")
            return render_template(
                template, dados=dados, clientes=clientes, layout=layout
            )

        tipo = "interno"
        cliente = None
        if dados["vinculo"].startswith("cliente:"):
            bruto = dados["vinculo"].split(":", 1)[1]
            cliente = next(
                (c for c in clientes if str(c["pipefy_id"]) == bruto), None
            )
            if cliente is None:
                flash("Selecione um cliente válido.", "erro")
                return render_template(
                    template, dados=dados, clientes=clientes, layout=layout
                )
            tipo = "cliente"

        chamado = db.criar(
            dados["titulo"],
            dados["descricao"],
            tipo=tipo,
            cliente=cliente,
            solicitante=usuario_logado(),
        )
        atualizado = db.obter(chamado["id"])
        posicao = atualizado.get("posicao_fila") if atualizado else None
        if posicao:
            flash(
                f"Chamado registrado na fila. Posição atual: #{posicao}.",
                "ok",
            )
        else:
            flash("Chamado registrado na fila.", "ok")
        return _apos_criar()
    return render_template(
        template, dados={}, clientes=clientes, layout=layout
    )


@bp.route("/<int:chamado_id>/iniciar", methods=["POST"])
def iniciar(chamado_id):
    if not pode_gerir():
        abort(403)
    try:
        membro_id = tech_db.membro_id_por_hub_user(session.get("investidor_id"))
    except Exception:  # noqa: BLE001
        membro_id = None
    resultado = db.iniciar(
        chamado_id, membro_id, autor=usuario_logado()
    )
    flash(
        "Atendimento iniciado." if resultado["ok"] else resultado["erro"],
        "ok" if resultado["ok"] else "erro",
    )
    return _destino_acao(chamado_id)


@bp.route("/<int:chamado_id>/concluir", methods=["POST"])
def concluir(chamado_id):
    if not pode_gerir():
        abort(403)
    observacao = (request.form.get("observacao") or "").strip() or None
    resultado = db.concluir(
        chamado_id, observacao, autor=usuario_logado()
    )
    flash(
        "Chamado finalizado." if resultado["ok"] else resultado["erro"],
        "ok" if resultado["ok"] else "erro",
    )
    return _destino_acao(chamado_id)


@bp.route("/<int:chamado_id>/fechar", methods=["POST"])
def fechar(chamado_id):
    if not pode_gerir():
        abort(403)
    motivo = (request.form.get("motivo") or "").strip() or None
    resultado = db.fechar(
        chamado_id, motivo, usuario_logado().get("nome")
    )
    flash(
        "Chamado fechado." if resultado["ok"] else resultado["erro"],
        "ok" if resultado["ok"] else "erro",
    )
    return _destino_acao(chamado_id)


@bp.route("/<int:chamado_id>/cancelar", methods=["POST"])
def cancelar(chamado_id):
    chamado = db.obter(chamado_id)
    if not chamado:
        abort(404)
    usuario = usuario_logado()
    gerir = pode_gerir()
    motivo = (request.form.get("motivo") or "").strip()
    if not motivo:
        flash("Informe o motivo do cancelamento.", "erro")
        return _destino_acao(chamado_id)
    if not gerir:
        if (
            chamado.get("status") != db.STATUS_ABERTO
            or not _eh_dono(chamado, usuario)
        ):
            abort(403)
    resultado = db.cancelar(chamado_id, motivo, usuario.get("nome"))
    flash(
        "Chamado cancelado." if resultado["ok"] else resultado["erro"],
        "ok" if resultado["ok"] else "erro",
    )
    return _destino_acao(chamado_id)


@bp.route("/<int:chamado_id>/projeto", methods=["POST"])
def vincular_projeto(chamado_id):
    if not pode_gerir():
        abort(403)
    chamado = db.obter(chamado_id)
    if not chamado:
        abort(404)
    bruto = (request.form.get("projeto_id") or "").strip()
    projeto_id = None
    if bruto:
        if not bruto.isdigit():
            flash("Projeto inválido.", "erro")
            return _destino_acao(chamado_id)
        projeto = tech_db.obter_projeto(int(bruto))
        if not projeto:
            flash("Projeto inválido.", "erro")
            return _destino_acao(chamado_id)
        projeto_id = int(bruto)
        if (
            projeto.get("status") not in ("ativo", "fila")
            and projeto_id != chamado.get("projeto_id")
        ):
            flash("Selecione um projeto ativo ou na fila.", "erro")
            return _destino_acao(chamado_id)
    resultado = db.vincular_projeto(chamado_id, projeto_id)
    flash(
        "Vínculo atualizado." if resultado["ok"] else resultado["erro"],
        "ok" if resultado["ok"] else "erro",
    )
    return _destino_acao(chamado_id)
