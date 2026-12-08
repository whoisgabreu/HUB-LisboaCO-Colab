"""Contexto compartilhado entre a aba de Projetos e a rota antiga de chamados."""

from flask import url_for

from .. import db as tech_db
from ..ui import data_br
from . import db
from .auth import pode_gerir, usuario_logado

STATUS_PROJETOS_VINCULAVEIS = ("ativo", "fila")
STATUS_LABELS = {
    "aberto": "Aberto",
    "em_atendimento": "Em atendimento",
    "concluido": "Finalizado",
    "fechado": "Fechado",
    "cancelado": "Cancelado",
}


def projetos_vinculaveis():
    return [
        projeto
        for projeto in tech_db.listar_projetos()
        if projeto.get("status") in STATUS_PROJETOS_VINCULAVEIS
    ]


def _chips_filtros(args, membros):
    parametros = args.to_dict()
    nomes = {str(membro["id"]): membro["nome"] for membro in membros}
    chips = []

    def adicionar(chave, rotulo):
        if parametros.get(chave):
            resto = {
                nome: valor
                for nome, valor in parametros.items()
                if nome != chave
            }
            chips.append(
                {
                    "rotulo": rotulo,
                    "url": url_for("painel_tech.projetos_listar", **resto),
                }
            )

    adicionar("q", f'Busca: "{parametros.get("q")}"')
    adicionar(
        "responsavel",
        "Responsável: "
        + nomes.get(
            str(parametros.get("responsavel")),
            parametros.get("responsavel") or "",
        ),
    )
    if parametros.get("status"):
        adicionar(
            "status",
            "Status: "
            + STATUS_LABELS.get(
                parametros["status"], parametros["status"]
            ),
        )
    if parametros.get("tipo"):
        adicionar(
            "tipo",
            "Tipo: Cliente"
            if parametros["tipo"] == "cliente"
            else "Tipo: Tarefa interna",
        )
    if parametros.get("de"):
        adicionar("de", f'De: {data_br(parametros.get("de"))}')
    if parametros.get("ate"):
        adicionar("ate", f'Até: {data_br(parametros.get("ate"))}')
    return chips


def contexto_lista(args):
    usuario = usuario_logado()
    gerir = pode_gerir()
    de = args.get("de")
    ate = args.get("ate")
    status = args.get("status") or None
    tipo = args.get("tipo") or None
    responsavel = args.get("responsavel") or None
    q = (args.get("q") or "").strip() or None
    grupos = db.listar(
        todos=gerir,
        usuario_id=usuario.get("id"),
        usuario_email=usuario.get("email"),
        de=de,
        ate=ate,
        status=status,
        tipo=tipo,
        responsavel_id=responsavel,
        q=q,
    )
    resumo = db.resumo(
        todos=gerir,
        usuario_id=usuario.get("id"),
        usuario_email=usuario.get("email"),
        de=de,
        ate=ate,
        status=status,
        tipo=tipo,
        responsavel_id=responsavel,
        q=q,
    )
    membros = tech_db.listar_membros()
    return {
        "grupos": grupos,
        "resumo": resumo,
        "proximo": db.proximo_da_fila() if gerir else None,
        "pode_gerir": gerir,
        "projetos": projetos_vinculaveis() if gerir else [],
        "membros": membros,
        "args": args,
        "chips": _chips_filtros(args, membros),
        "url_limpar": url_for(
            "painel_tech.projetos_listar", aba="chamados"
        ),
    }


def contexto_meus(limite_concluidos=20):
    usuario = usuario_logado()
    grupos = db.listar(
        todos=False,
        usuario_id=usuario.get("id"),
        usuario_email=usuario.get("email"),
        limite_concluidos=limite_concluidos,
    )
    return {
        "grupos": grupos,
        "total": sum(len(lista) for lista in grupos.values()),
        "abertos": len(grupos[db.STATUS_ABERTO]),
        "em_atendimento": len(grupos[db.STATUS_EM_ATENDIMENTO]),
        "concluidos": len(grupos[db.STATUS_CONCLUIDO]),
        "fechados": len(grupos[db.STATUS_FECHADO]),
        "cancelados": len(grupos[db.STATUS_CANCELADO]),
    }
