"""Regras de acesso do módulo de chamados."""


def usuario_logado():
    from flask import session

    return {
        "id": session.get("investidor_id"),
        "nome": session.get("nome"),
        "email": session.get("email"),
    }


def esta_logado():
    from flask import session

    return bool(session.get("nome"))


def pode_gerir():
    import permissions

    try:
        return (
            permissions.tem(permissions.CAP_TECH)
            or permissions.is_admin()
            or permissions.is_gestao_ampla()
            or permissions.pode_editar_tela("tech")
        )
    except Exception:  # noqa: BLE001
        return False


def pode_ver_painel_tech():
    import permissions

    try:
        return pode_gerir() or permissions.pode_tela("tech", "ver")
    except Exception:  # noqa: BLE001
        return False
