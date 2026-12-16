"""Migra o HUB para a Mega Squad "Geral" e renomeia gestao_squad -> gestao_equipe.

Uso:
    python scripts/migrate_mega_squad.py --yes

Idempotente e transacional. Não remove tabelas/colunas: apenas atualiza dados.
"""
import json
import sys

from sqlalchemy import text

from database import engine

SCHEMA = "plataforma_geral"

# Campo legado de "Squad" que saiu da config do kanban mas ainda tem valores em kanban_dados.
CAMPOS_SQUAD_LEGADOS = {"f_1788897958871"}


def _garantir_geral(conn):
    conn.execute(text(f"""
        INSERT INTO {SCHEMA}.v2_squads (nome, ativo, ordem)
        VALUES ('Geral', TRUE, 0)
        ON CONFLICT (nome) DO UPDATE SET ativo = TRUE, ordem = 0
    """))
    conn.execute(text(f"UPDATE {SCHEMA}.v2_squads SET ativo = FALSE WHERE nome <> 'Geral'"))
    return conn.execute(text(
        f"SELECT id FROM {SCHEMA}.v2_squads WHERE nome = 'Geral'"
    )).scalar()


def _vincular_todos(conn, geral_id):
    conn.execute(text(f"DELETE FROM {SCHEMA}.v2_investidor_squads"))
    conn.execute(text(f"""
        INSERT INTO {SCHEMA}.v2_investidor_squads (investidor_id, squad_id)
        SELECT id, :gid FROM {SCHEMA}.investidores
    """), {"gid": geral_id})

    conn.execute(text(f"DELETE FROM {SCHEMA}.v2_projeto_squads"))
    conn.execute(text(f"""
        INSERT INTO {SCHEMA}.v2_projeto_squads (pipefy_id, squad_id)
        SELECT pipefy_id, :gid FROM {SCHEMA}.projetos
    """), {"gid": geral_id})


def _colunas_legadas(conn):
    r1 = conn.execute(text(f"""
        UPDATE {SCHEMA}.projetos SET squad_atribuida = 'Geral'
        WHERE squad_atribuida IS DISTINCT FROM 'Geral'
    """)).rowcount
    r2 = conn.execute(text(f"""
        UPDATE {SCHEMA}.investidores SET squad = 'Geral'
        WHERE squad IS DISTINCT FROM 'Geral'
    """)).rowcount
    return r1, r2


def _legacy_squads_geral(conn):
    """Garante 'Geral' na tabela legada `squads` com id único e sequence em dia."""
    row = conn.execute(text(
        f"SELECT id FROM {SCHEMA}.squads WHERE nome = 'Geral'"
    )).first()
    if row is None:
        next_id = conn.execute(text(
            f"SELECT COALESCE(MAX(id), -1) + 1 FROM {SCHEMA}.squads"
        )).scalar()
        conn.execute(text(
            f"INSERT INTO {SCHEMA}.squads (id, nome) VALUES (:id, 'Geral')"
        ), {"id": next_id})
    else:
        gid = row[0]
        dup = conn.execute(text(f"""
            SELECT 1 FROM {SCHEMA}.squads
            WHERE id = :id AND nome <> 'Geral' LIMIT 1
        """), {"id": gid}).first()
        if dup:
            next_id = conn.execute(text(
                f"SELECT COALESCE(MAX(id), -1) + 1 FROM {SCHEMA}.squads"
            )).scalar()
            conn.execute(text(
                f"UPDATE {SCHEMA}.squads SET id = :new WHERE nome = 'Geral'"
            ), {"new": next_id})
    conn.execute(text(f"""
        SELECT setval(
            pg_get_serial_sequence('{SCHEMA}.squads', 'id'),
            COALESCE((SELECT MAX(id) FROM {SCHEMA}.squads), 0) + 1,
            false
        )
    """))


def _atualizar_kanban(conn):
    ids_campos = set(CAMPOS_SQUAD_LEGADOS)
    configs = conn.execute(text(
        f"SELECT id, configuracao FROM {SCHEMA}.kanban_config"
    )).mappings().all()

    for cfg in configs:
        obj = cfg["configuracao"]
        if isinstance(obj, str):
            try:
                obj = json.loads(obj)
            except Exception:
                continue
        if not isinstance(obj, (dict, list)):
            continue
        mudou = [False]

        def walk(node):
            if isinstance(node, dict):
                if node.get("mapeamento_coluna") == "squad_atribuida":
                    if node.get("opcoes") != ["Geral"]:
                        node["opcoes"] = ["Geral"]
                        mudou[0] = True
                    fid = node.get("id")
                    if fid:
                        ids_campos.add(fid)
                for v in node.values():
                    walk(v)
            elif isinstance(node, list):
                for v in node:
                    walk(v)

        walk(obj)
        if mudou[0]:
            conn.execute(text(f"""
                UPDATE {SCHEMA}.kanban_config
                SET configuracao = CAST(:cfg AS jsonb)
                WHERE id = :id
            """), {"cfg": json.dumps(obj, ensure_ascii=False), "id": cfg["id"]})

    atualizados = 0
    if ids_campos:
        rows = conn.execute(text(f"""
            SELECT pipefy_id, kanban_dados FROM {SCHEMA}.projetos
            WHERE kanban_dados IS NOT NULL
        """)).mappings().all()
        for row in rows:
            dados = row["kanban_dados"]
            if isinstance(dados, str):
                try:
                    dados = json.loads(dados)
                except Exception:
                    continue
            if not isinstance(dados, dict):
                continue
            mudou = False
            for fid in ids_campos:
                if fid in dados and dados[fid] != "Geral":
                    dados[fid] = "Geral"
                    mudou = True
            if mudou:
                conn.execute(text(f"""
                    UPDATE {SCHEMA}.projetos
                    SET kanban_dados = CAST(:jd AS jsonb)
                    WHERE pipefy_id = :pid
                """), {"jd": json.dumps(dados, ensure_ascii=False), "pid": row["pipefy_id"]})
                atualizados += 1

    return len(ids_campos), atualizados


def _renomear_capability(conn):
    conn.execute(text(f"""
        INSERT INTO {SCHEMA}.v2_capacidades (codigo, descricao, ordem)
        VALUES ('gestao_equipe', 'Gestão de equipe', 2)
        ON CONFLICT (codigo) DO UPDATE
            SET descricao = EXCLUDED.descricao, ordem = EXCLUDED.ordem
    """))

    migrados = 0
    for tabela, coluna in (
        ("v2_posicao_capacidades", "posicao"),
        ("v2_cargo_capacidades", "cargo"),
    ):
        n = conn.execute(text(f"""
            INSERT INTO {SCHEMA}.{tabela} ({coluna}, capacidade)
            SELECT src.{coluna}, 'gestao_equipe'
            FROM {SCHEMA}.{tabela} src
            WHERE src.capacidade = 'gestao_squad'
              AND NOT EXISTS (
                  SELECT 1 FROM {SCHEMA}.{tabela} x
                  WHERE x.{coluna} = src.{coluna} AND x.capacidade = 'gestao_equipe'
              )
        """)).rowcount
        conn.execute(text(f"""
            DELETE FROM {SCHEMA}.{tabela} WHERE capacidade = 'gestao_squad'
        """))
        migrados += n

    conn.execute(text(f"""
        DELETE FROM {SCHEMA}.v2_capacidades WHERE codigo = 'gestao_squad'
    """))
    return migrados


def migrate():
    if "--yes" not in sys.argv:
        print("Alvo:", engine.url.render_as_string(hide_password=True))
        print("Nada foi executado. Rode novamente com --yes para aplicar.")
        return

    print("Alvo:", engine.url.render_as_string(hide_password=True))
    with engine.begin() as conn:
        geral_id = _garantir_geral(conn)
        print("Squad Geral id:", geral_id)

        _vincular_todos(conn, geral_id)
        print("Vínculos v2 substituídos por Geral (investidores e projetos).")

        r1, r2 = _colunas_legadas(conn)
        _legacy_squads_geral(conn)
        print(f"Legado: projetos={r1}, investidores={r2}, squads(Geral) garantida")

        n_campos, n_proj = _atualizar_kanban(conn)
        print(f"Kanban: campos squad ajustados={n_campos}, projetos atualizados={n_proj}")

        n_cap = _renomear_capability(conn)
        print(f"Capability: vínculos gestao_squad->gestao_equipe={n_cap}")

        ativos = [r[0] for r in conn.execute(text(
            f"SELECT nome FROM {SCHEMA}.v2_squads WHERE ativo = TRUE ORDER BY ordem, nome"
        ))]
        print("Squads ativas:", ativos)
        print("v2_investidor_squads:", conn.execute(text(
            f"SELECT count(*) FROM {SCHEMA}.v2_investidor_squads"
        )).scalar())
        print("v2_projeto_squads:", conn.execute(text(
            f"SELECT count(*) FROM {SCHEMA}.v2_projeto_squads"
        )).scalar())
        print("v2_capacidades gestao:", [r[0] for r in conn.execute(text(
            f"SELECT codigo FROM {SCHEMA}.v2_capacidades WHERE codigo LIKE 'gestao%' ORDER BY codigo"
        ))])

    print("Migração concluída.")


if __name__ == "__main__":
    migrate()
