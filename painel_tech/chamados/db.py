"""Persistência dos chamados FIFO no schema do Painel TECH."""

from datetime import date

from psycopg2.extras import RealDictCursor

from ..db import SCHEMA, get_conn

STATUS_ABERTO = "aberto"
STATUS_EM_ATENDIMENTO = "em_atendimento"
STATUS_CONCLUIDO = "concluido"
STATUS_FECHADO = "fechado"
STATUS_CANCELADO = "cancelado"

_CAMPOS_SELECT = (
    "c.*, m.nome AS responsavel_nome, p.nome AS projeto_nome, "
    "to_char(c.created_at AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') AS aberto_em_br, "
    "to_char(c.atendido_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') AS atendido_em_br, "
    "to_char(c.concluido_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') AS concluido_em_br, "
    "to_char(c.encerrado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') AS encerrado_em_br, "
    "EXTRACT(EPOCH FROM (COALESCE(c.concluido_em, c.encerrado_em, c.atendido_em, now()) "
    "- c.created_at))::bigint AS espera_segundos, "
    "CASE WHEN c.status = 'aberto' THEN ("
    f'SELECT COUNT(*) + 1 FROM "{SCHEMA}".chamados c2 '
    "WHERE c2.status = 'aberto' "
    "AND (c2.created_at, c2.id) < (c.created_at, c.id)"
    ") END AS posicao_fila"
)

_COMENTARIO_CAMPOS = (
    "id, chamado_id, autor_hub_user_id, autor_nome, autor_email, perfil, texto, "
    "to_char(created_at AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') AS criado_em_br"
)


def _fetch(sql, params=None):
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(sql, params or ())
            return [dict(linha) for linha in cur.fetchall()]


def _fetch_one(sql, params=None):
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(sql, params or ())
            linha = cur.fetchone()
            return dict(linha) if linha else None


def _execute(sql, params=None):
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(sql, params or ())
            if cur.description:
                linha = cur.fetchone()
                return dict(linha) if linha else None
            return None


def _inserir_comentario(cur, chamado_id, autor, perfil, texto):
    autor = autor or {}
    hub_id = autor.get("id")
    cur.execute(
        f'INSERT INTO "{SCHEMA}".chamado_comentarios '
        "(chamado_id, autor_hub_user_id, autor_nome, autor_email, perfil, texto) "
        "VALUES (%s, %s, %s, %s, %s, %s) RETURNING id",
        (
            chamado_id,
            str(hub_id) if hub_id is not None else None,
            autor.get("nome"),
            autor.get("email"),
            perfil,
            texto,
        ),
    )
    return cur.fetchone()["id"]


def listar_comentarios(chamado_id, desde_id=None):
    condicao = ""
    params = [chamado_id]
    if desde_id is not None:
        condicao = " AND id > %s"
        params.append(desde_id)
    return _fetch(
        f'SELECT {_COMENTARIO_CAMPOS} FROM "{SCHEMA}".chamado_comentarios '
        f"WHERE chamado_id = %s{condicao} ORDER BY id ASC",
        params,
    )


def criar_comentario(chamado_id, autor, perfil, texto):
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            novo_id = _inserir_comentario(
                cur, chamado_id, autor, perfil, texto
            )
            cur.execute(
                f'SELECT {_COMENTARIO_CAMPOS} FROM "{SCHEMA}".chamado_comentarios '
                "WHERE id = %s",
                (novo_id,),
            )
            return dict(cur.fetchone())


def _escopo(todos, usuario_id=None, usuario_email=None):
    if todos:
        return "", []
    if usuario_id:
        return " AND c.solicitante_hub_user_id = %s", [str(usuario_id)]
    if usuario_email:
        return (
            " AND (c.solicitante_hub_user_id IS NULL AND LOWER(c.solicitante_email) = LOWER(%s))",
            [usuario_email],
        )
    return " AND FALSE", []


def _data(valor):
    if not valor:
        return None
    if isinstance(valor, date):
        return valor
    try:
        return date.fromisoformat(str(valor)[:10])
    except ValueError:
        return None


def _filtros(
    de=None,
    ate=None,
    status=None,
    tipo=None,
    responsavel_id=None,
    q=None,
):
    de = _data(de)
    ate = _data(ate)
    condicoes = []
    params = []
    if de:
        condicoes.append("c.created_at::date >= %s")
        params.append(de)
    if ate:
        condicoes.append("c.created_at::date <= %s")
        params.append(ate)
    if status:
        condicoes.append("c.status = %s")
        params.append(status)
    if tipo:
        condicoes.append("c.tipo = %s")
        params.append(tipo)
    if responsavel_id:
        try:
            params.append(int(responsavel_id))
        except (TypeError, ValueError):
            pass
        else:
            condicoes.append("c.responsavel_id = %s")
    busca = (q or "").strip()
    if busca:
        condicoes.append(
            "(c.titulo ILIKE %s OR c.solicitante_nome ILIKE %s "
            "OR COALESCE(c.cliente_nome, '') ILIKE %s)"
        )
        like = f"%{busca}%"
        params.extend([like, like, like])
    if not condicoes:
        return "", []
    return " AND " + " AND ".join(condicoes), params


def _condicoes(
    todos,
    usuario_id=None,
    usuario_email=None,
    de=None,
    ate=None,
    status=None,
    tipo=None,
    responsavel_id=None,
    q=None,
):
    escopo, params_escopo = _escopo(todos, usuario_id, usuario_email)
    filtros, params_filtros = _filtros(de, ate, status, tipo, responsavel_id, q)
    return escopo + filtros, params_escopo + params_filtros


def _select(condicao):
    return (
        f'SELECT {_CAMPOS_SELECT} FROM "{SCHEMA}".chamados c '
        f'LEFT JOIN "{SCHEMA}".membros m ON m.id = c.responsavel_id '
        f'LEFT JOIN "{SCHEMA}".projetos p ON p.id = c.projeto_id '
        f"WHERE c.status = %s{condicao}"
    )


def listar(
    todos=False,
    usuario_id=None,
    usuario_email=None,
    limite_concluidos=50,
    de=None,
    ate=None,
    status=None,
    tipo=None,
    responsavel_id=None,
    q=None,
):
    condicao, params = _condicoes(
        todos,
        usuario_id,
        usuario_email,
        de,
        ate,
        status,
        tipo,
        responsavel_id,
        q,
    )
    abertos = _fetch(
        _select(condicao) + " ORDER BY c.created_at, c.id",
        [STATUS_ABERTO] + params,
    )
    em_atendimento = _fetch(
        _select(condicao) + " ORDER BY c.atendido_em, c.id",
        [STATUS_EM_ATENDIMENTO] + params,
    )
    concluidos = _fetch(
        _select(condicao) + " ORDER BY c.concluido_em DESC, c.id DESC LIMIT %s",
        [STATUS_CONCLUIDO] + params + [limite_concluidos],
    )
    fechados = _fetch(
        _select(condicao) + " ORDER BY c.encerrado_em DESC, c.id DESC LIMIT %s",
        [STATUS_FECHADO] + params + [limite_concluidos],
    )
    cancelados = _fetch(
        _select(condicao) + " ORDER BY c.encerrado_em DESC, c.id DESC LIMIT %s",
        [STATUS_CANCELADO] + params + [limite_concluidos],
    )
    return {
        STATUS_ABERTO: abertos,
        STATUS_EM_ATENDIMENTO: em_atendimento,
        STATUS_CONCLUIDO: concluidos,
        STATUS_FECHADO: fechados,
        STATUS_CANCELADO: cancelados,
    }


def posicoes_fila(todos=False, usuario_id=None, usuario_email=None):
    condicao, params = _escopo(todos, usuario_id, usuario_email)
    return _fetch(
        f"""
        SELECT c.id, (
            SELECT COUNT(*) + 1
            FROM "{SCHEMA}".chamados c2
            WHERE c2.status = 'aberto'
              AND (c2.created_at, c2.id) < (c.created_at, c.id)
        ) AS posicao
        FROM "{SCHEMA}".chamados c
        WHERE c.status = 'aberto'{condicao}
        ORDER BY c.created_at, c.id
        """,
        params,
    )


def resumo(
    todos=False,
    usuario_id=None,
    usuario_email=None,
    de=None,
    ate=None,
    status=None,
    tipo=None,
    responsavel_id=None,
    q=None,
):
    condicao, params = _condicoes(
        todos,
        usuario_id,
        usuario_email,
        de,
        ate,
        status,
        tipo,
        responsavel_id,
        q,
    )
    linha = _fetch_one(
        f"""
        SELECT
            COUNT(*) FILTER (WHERE c.status = 'aberto') AS abertos,
            COUNT(*) FILTER (WHERE c.status = 'em_atendimento') AS em_atendimento,
            COUNT(*) FILTER (WHERE c.status = 'concluido') AS concluidos,
            COUNT(*) FILTER (
                WHERE c.status = 'concluido'
                  AND c.concluido_em >= now() - interval '30 days'
            ) AS concluidos_30d,
            COUNT(*) FILTER (WHERE c.status = 'fechado') AS fechados,
            COUNT(*) FILTER (WHERE c.status = 'cancelado') AS cancelados,
            COALESCE(
                MAX(EXTRACT(EPOCH FROM (now() - c.created_at)))
                    FILTER (WHERE c.status = 'aberto'),
                0
            )::bigint AS maior_espera_segundos
        FROM "{SCHEMA}".chamados c
        WHERE TRUE{condicao}
        """,
        params,
    )
    return linha or {
        "abertos": 0,
        "em_atendimento": 0,
        "concluidos": 0,
        "concluidos_30d": 0,
        "fechados": 0,
        "cancelados": 0,
        "maior_espera_segundos": 0,
    }


def metricas(sla_resposta_horas, sla_conclusao_horas, periodo_dias=30):
    """Contagens exclusivas de chamados para os dashboards do Painel TECH."""
    return _fetch_one(
        f"""
        SELECT
            COUNT(*) AS total,
            COUNT(*) FILTER (WHERE status = 'aberto') AS fila,
            COUNT(*) FILTER (WHERE status = 'em_atendimento') AS em_atendimento,
            COUNT(*) FILTER (WHERE status = 'concluido') AS concluidos_total,
            COUNT(*) FILTER (
                WHERE status = 'concluido'
                  AND concluido_em >= now() - (%s * interval '1 day')
            ) AS concluidos_periodo,
            COUNT(*) FILTER (WHERE status = 'fechado') AS fechados,
            COUNT(*) FILTER (WHERE status = 'cancelado') AS cancelados,
            COUNT(*) FILTER (
                WHERE status = 'fechado'
                  AND encerrado_em >= now() - (%s * interval '1 day')
            ) AS fechados_periodo,
            COUNT(*) FILTER (
                WHERE status = 'cancelado'
                  AND encerrado_em >= now() - (%s * interval '1 day')
            ) AS cancelados_periodo,
            COUNT(*) FILTER (
                WHERE status = 'aberto'
                  AND now() - created_at > (%s * interval '1 hour')
            ) AS fila_fora_sla,
            COUNT(*) FILTER (
                WHERE atendido_em IS NOT NULL
                  AND atendido_em - created_at <= (%s * interval '1 hour')
            ) AS resposta_ok,
            COUNT(*) FILTER (
                WHERE (atendido_em IS NOT NULL
                       AND atendido_em - created_at > (%s * interval '1 hour'))
                   OR (atendido_em IS NULL
                       AND now() - created_at > (%s * interval '1 hour'))
            ) AS resposta_atrasada,
            COUNT(*) FILTER (
                WHERE concluido_em IS NOT NULL
                  AND concluido_em - created_at <= (%s * interval '1 hour')
            ) AS conclusao_ok,
            COUNT(*) FILTER (
                WHERE (concluido_em IS NOT NULL
                       AND concluido_em - created_at > (%s * interval '1 hour'))
                   OR (concluido_em IS NULL
                       AND now() - created_at > (%s * interval '1 hour'))
            ) AS conclusao_atrasada,
            AVG(EXTRACT(EPOCH FROM (atendido_em - created_at)))
                FILTER (WHERE atendido_em IS NOT NULL) AS media_resposta_segundos,
            AVG(EXTRACT(EPOCH FROM (concluido_em - created_at)))
                FILTER (WHERE concluido_em IS NOT NULL) AS media_conclusao_segundos
        FROM "{SCHEMA}".chamados
        """,
        (
            periodo_dias,
            periodo_dias,
            periodo_dias,
            sla_resposta_horas,
            sla_resposta_horas,
            sla_resposta_horas,
            sla_resposta_horas,
            sla_conclusao_horas,
            sla_conclusao_horas,
            sla_conclusao_horas,
        ),
    )


def metricas_periodo(
    de=None,
    ate=None,
    status=None,
    tipo=None,
    responsavel_id=None,
    q=None,
    sla_resposta_horas=8,
    sla_conclusao_horas=72,
):
    filtros, params_filtros = _filtros(
        de=de,
        ate=ate,
        status=status,
        tipo=tipo,
        responsavel_id=responsavel_id,
        q=q,
    )
    return _fetch_one(
        f"""
        SELECT
            COUNT(*) AS total,
            COUNT(*) FILTER (WHERE status = 'aberto') AS fila,
            COUNT(*) FILTER (WHERE status = 'em_atendimento') AS em_atendimento,
            COUNT(*) FILTER (WHERE status = 'concluido') AS concluidos_total,
            COUNT(*) FILTER (WHERE status = 'fechado') AS fechados,
            COUNT(*) FILTER (WHERE status = 'cancelado') AS cancelados,
            COUNT(*) FILTER (
                WHERE status = 'aberto'
                  AND now() - created_at > (%s * interval '1 hour')
            ) AS fila_fora_sla,
            COUNT(*) FILTER (
                WHERE atendido_em IS NOT NULL
                  AND atendido_em - created_at <= (%s * interval '1 hour')
            ) AS resposta_ok,
            COUNT(*) FILTER (
                WHERE (atendido_em IS NOT NULL
                       AND atendido_em - created_at > (%s * interval '1 hour'))
                   OR (atendido_em IS NULL
                       AND now() - created_at > (%s * interval '1 hour'))
            ) AS resposta_atrasada,
            COUNT(*) FILTER (
                WHERE concluido_em IS NOT NULL
                  AND concluido_em - created_at <= (%s * interval '1 hour')
            ) AS conclusao_ok,
            COUNT(*) FILTER (
                WHERE (concluido_em IS NOT NULL
                       AND concluido_em - created_at > (%s * interval '1 hour'))
                   OR (concluido_em IS NULL
                       AND now() - created_at > (%s * interval '1 hour'))
            ) AS conclusao_atrasada,
            AVG(EXTRACT(EPOCH FROM (atendido_em - created_at)))
                FILTER (WHERE atendido_em IS NOT NULL) AS media_resposta_segundos,
            AVG(EXTRACT(EPOCH FROM (concluido_em - created_at)))
                FILTER (WHERE concluido_em IS NOT NULL) AS media_conclusao_segundos
        FROM "{SCHEMA}".chamados c
        WHERE TRUE{filtros}
        """,
        [
            sla_resposta_horas,
            sla_resposta_horas,
            sla_resposta_horas,
            sla_resposta_horas,
            sla_conclusao_horas,
            sla_conclusao_horas,
            sla_conclusao_horas,
        ]
        + params_filtros,
    )


def obter(chamado_id):
    return _fetch_one(
        f'SELECT {_CAMPOS_SELECT} FROM "{SCHEMA}".chamados c '
        f'LEFT JOIN "{SCHEMA}".membros m ON m.id = c.responsavel_id '
        f'LEFT JOIN "{SCHEMA}".projetos p ON p.id = c.projeto_id '
        "WHERE c.id = %s",
        (chamado_id,),
    )


def listar_clientes_hub():
    """Clientes do HUB usados no vínculo do chamado (mesma regra do Hub de Projetos)."""
    return _fetch(
        """
        SELECT pipefy_id, nome, status
        FROM plataforma_geral.projetos
        WHERE status IN ('Ativo', 'Onetime', 'Onboarding')
          AND nome IS NOT NULL
          AND btrim(nome) <> ''
        ORDER BY nome, pipefy_id
        """
    )


def criar(titulo, descricao="", tipo="interno", cliente=None, solicitante=None):
    solicitante = solicitante or {}
    cliente = cliente or {}
    hub_id = solicitante.get("id")
    return _execute(
        f'INSERT INTO "{SCHEMA}".chamados '
        "(titulo, descricao, tipo, cliente_pipefy_id, cliente_nome, "
        "solicitante_hub_user_id, solicitante_nome, solicitante_email) "
        "VALUES (%s, %s, %s, %s, %s, %s, %s, %s) RETURNING *",
        (
            titulo,
            descricao,
            tipo,
            cliente.get("pipefy_id"),
            cliente.get("nome"),
            str(hub_id) if hub_id is not None else None,
            solicitante.get("nome") or "Usuário HUB",
            solicitante.get("email"),
        ),
    )


def proximo_da_fila():
    return _fetch_one(
        f'SELECT id, titulo, created_at, '
        "EXTRACT(EPOCH FROM (now() - created_at))::bigint AS espera_segundos "
        f'FROM "{SCHEMA}".chamados '
        "WHERE status = %s ORDER BY created_at, id LIMIT 1",
        (STATUS_ABERTO,),
    )


def iniciar(chamado_id, responsavel_id=None, autor=None):
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                f'SELECT id, titulo FROM "{SCHEMA}".chamados '
                "WHERE status = %s ORDER BY created_at, id LIMIT 1 FOR UPDATE",
                (STATUS_ABERTO,),
            )
            proximo = cur.fetchone()
            if not proximo:
                return {"ok": False, "erro": "Não há chamados abertos na fila."}
            if int(proximo["id"]) != int(chamado_id):
                return {
                    "ok": False,
                    "erro": (
                        "Respeite a ordem FIFO: o próximo da fila é o "
                        f"chamado #{proximo['id']}."
                    ),
                    "proximo_id": proximo["id"],
                }
            cur.execute(
                f'UPDATE "{SCHEMA}".chamados SET status = %s, '
                "atendido_em = now(), "
                "responsavel_id = COALESCE(%s, responsavel_id), "
                "updated_at = now() "
                "WHERE id = %s AND status = %s RETURNING *",
                (STATUS_EM_ATENDIMENTO, responsavel_id, chamado_id, STATUS_ABERTO),
            )
            linha = cur.fetchone()
            if not linha:
                return {"ok": False, "erro": "Este chamado não está mais disponível."}
            nome = (autor or {}).get("nome") or "Sistema"
            _inserir_comentario(
                cur,
                chamado_id,
                autor,
                "sistema",
                f"Atendimento iniciado por {nome}.",
            )
            return {"ok": True, "chamado": dict(linha)}


def concluir(chamado_id, observacao=None, autor=None):
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                f'UPDATE "{SCHEMA}".chamados SET status = %s, concluido_em = now(), '
                "observacao_conclusao = %s, updated_at = now() "
                "WHERE id = %s AND status = %s RETURNING *",
                (
                    STATUS_CONCLUIDO,
                    observacao or None,
                    chamado_id,
                    STATUS_EM_ATENDIMENTO,
                ),
            )
            linha = cur.fetchone()
            if not linha:
                return {"ok": False, "erro": "O chamado não está em atendimento."}
            nome = (autor or {}).get("nome") or "Sistema"
            texto = f"Chamado finalizado por {nome}."
            if observacao:
                texto += f" Observação: {observacao}"
            _inserir_comentario(cur, chamado_id, autor, "sistema", texto)
            return {"ok": True, "chamado": dict(linha)}


def fechar(chamado_id, motivo=None, autor_nome=None):
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                f'UPDATE "{SCHEMA}".chamados SET status = %s, encerrado_em = now(), '
                "encerrado_por_nome = %s, motivo_encerramento = %s, updated_at = now() "
                "WHERE id = %s AND status IN (%s, %s) RETURNING *",
                (
                    STATUS_FECHADO,
                    autor_nome,
                    motivo or None,
                    chamado_id,
                    STATUS_ABERTO,
                    STATUS_EM_ATENDIMENTO,
                ),
            )
            linha = cur.fetchone()
            if not linha:
                return {
                    "ok": False,
                    "erro": "Só é possível fechar chamados abertos ou em atendimento.",
                }
            autor = {"nome": autor_nome or "Sistema"}
            texto = f"Chamado fechado por {autor['nome']}."
            if motivo:
                texto += f" Motivo: {motivo}"
            _inserir_comentario(cur, chamado_id, autor, "sistema", texto)
            return {"ok": True, "chamado": dict(linha)}


def cancelar(chamado_id, motivo, autor_nome=None):
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                f'UPDATE "{SCHEMA}".chamados SET status = %s, encerrado_em = now(), '
                "encerrado_por_nome = %s, motivo_encerramento = %s, updated_at = now() "
                "WHERE id = %s AND status IN (%s, %s) RETURNING *",
                (
                    STATUS_CANCELADO,
                    autor_nome,
                    motivo,
                    chamado_id,
                    STATUS_ABERTO,
                    STATUS_EM_ATENDIMENTO,
                ),
            )
            linha = cur.fetchone()
            if not linha:
                return {
                    "ok": False,
                    "erro": "Só é possível cancelar chamados abertos ou em atendimento.",
                }
            autor = {"nome": autor_nome or "Sistema"}
            _inserir_comentario(
                cur,
                chamado_id,
                autor,
                "sistema",
                f"Chamado cancelado por {autor['nome']}. Motivo: {motivo}",
            )
            return {"ok": True, "chamado": dict(linha)}


def transferir(chamado_id, novo_responsavel_id, autor=None):
    if not novo_responsavel_id:
        return {"ok": False, "erro": "Selecione o atendente de destino."}
    with get_conn() as conn:
        with conn.cursor(cursor_factory=RealDictCursor) as cur:
            cur.execute(
                f'SELECT id, status, responsavel_id FROM "{SCHEMA}".chamados '
                "WHERE id = %s FOR UPDATE",
                (chamado_id,),
            )
            atual = cur.fetchone()
            if not atual:
                return {"ok": False, "erro": "Chamado não encontrado."}
            if atual["status"] not in (STATUS_ABERTO, STATUS_EM_ATENDIMENTO):
                return {
                    "ok": False,
                    "erro": "Só é possível transferir chamados abertos ou em atendimento.",
                }
            origem = "sem responsável"
            if atual["responsavel_id"]:
                cur.execute(
                    f'SELECT nome FROM "{SCHEMA}".membros WHERE id = %s',
                    (atual["responsavel_id"],),
                )
                atual_membro = cur.fetchone()
                if atual_membro and atual_membro.get("nome"):
                    origem = atual_membro["nome"]
            cur.execute(
                f'SELECT id, nome, ativo FROM "{SCHEMA}".membros WHERE id = %s',
                (novo_responsavel_id,),
            )
            novo = cur.fetchone()
            if not novo or not novo.get("ativo"):
                return {"ok": False, "erro": "Atendente de destino inválido."}
            if atual["responsavel_id"] == novo["id"]:
                return {"ok": False, "erro": "O chamado já está com este atendente."}
            cur.execute(
                f'UPDATE "{SCHEMA}".chamados SET responsavel_id = %s, '
                "updated_at = now() WHERE id = %s RETURNING *",
                (novo["id"], chamado_id),
            )
            linha = cur.fetchone()
            nome_autor = (autor or {}).get("nome") or "Sistema"
            _inserir_comentario(
                cur,
                chamado_id,
                autor,
                "sistema",
                f"Chamado transferido de {origem} para {novo['nome']} por {nome_autor}.",
            )
            return {"ok": True, "chamado": dict(linha)}


def vincular_projeto(chamado_id, projeto_id):
    linha = _execute(
        f'UPDATE "{SCHEMA}".chamados SET projeto_id = %s, updated_at = now() '
        "WHERE id = %s RETURNING *",
        (projeto_id, chamado_id),
    )
    if not linha:
        return {"ok": False, "erro": "Chamado não encontrado."}
    return {"ok": True, "chamado": linha}
