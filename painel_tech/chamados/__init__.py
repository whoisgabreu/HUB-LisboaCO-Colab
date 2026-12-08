from flask import Blueprint

bp = Blueprint("chamados", __name__, template_folder="templates")


@bp.context_processor
def _contexto():
    from .auth import pode_gerir, usuario_logado

    return {
        "pode_editar": True,
        "pode_gerir": pode_gerir(),
        "usuario_chamados": usuario_logado(),
    }


from . import routes  # noqa: E402,F401
