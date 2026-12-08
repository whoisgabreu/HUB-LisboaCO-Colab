"""Integração do módulo de Chamados FIFO no HUB.

Registra o blueprint em ``/tech/chamados`` com acesso de leitura para qualquer
usuário logado e gestão restrita à capacidade TECH (ou Admin/gestão).
"""

from flask import abort, redirect, render_template, request, url_for

from .. import security
from .auth import esta_logado, pode_gerir

ESCRITA = ("POST", "PUT", "PATCH", "DELETE")


def register(app):
    if "chamados" in app.blueprints:
        return app.blueprints["chamados"]

    from . import bp

    @bp.before_request
    def _guard():
        if not esta_logado():
            destino = url_for("login") if "login" in app.view_functions else "/"
            return redirect(destino)
        if request.method in ESCRITA:
            if (
                request.endpoint
                not in ("chamados.novo", "chamados.cancelar", "chamados.comentar")
                and not pode_gerir()
            ):
                abort(403)
            token = request.headers.get("X-CSRF-Token") or request.form.get(
                "csrf_token"
            )
            if not security.validar(token, app):
                abort(400)

    @bp.errorhandler(400)
    def _erro_400(_erro):
        return (
            render_template(
                "painel_tech/erro.html", codigo=400, mensagem="Requisição inválida"
            ),
            400,
        )

    @bp.errorhandler(403)
    def _erro_403(_erro):
        return (
            render_template(
                "painel_tech/erro.html",
                codigo=403,
                mensagem="Apenas a equipe TECH pode gerenciar chamados.",
            ),
            403,
        )

    app.register_blueprint(bp, url_prefix="/tech/chamados")
    return bp
