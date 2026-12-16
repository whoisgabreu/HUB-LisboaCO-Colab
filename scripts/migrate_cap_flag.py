"""Adiciona a flag CAP em v2_investidor_flags e ajusta acessos do Desenvolvedor.

Uso:
    python scripts/migrate_cap_flag.py --yes

Sem --yes apenas imprime o alvo e não altera nada.
"""

import sys

from sqlalchemy import text

from database import engine

SCHEMA = "plataforma_geral"


def _alvo():
    return engine.url.render_as_string(hide_password=True)


def main():
    if "--yes" not in sys.argv:
        print("Alvo:", _alvo())
        print("Nada foi executado. Rode novamente com --yes para aplicar.")
        return

    print("Alvo:", _alvo())
    with engine.begin() as conn:
        conn.execute(
            text(
                f"ALTER TABLE {SCHEMA}.v2_investidor_flags "
                "ADD COLUMN IF NOT EXISTS is_cap BOOLEAN NOT NULL DEFAULT FALSE"
            )
        )
        removidos = conn.execute(
            text(
                f"DELETE FROM {SCHEMA}.v2_cargo_telas "
                "WHERE cargo = 'Desenvolvedor' AND tela = 'usuarios'"
            )
        ).rowcount

        colunas = [
            row[0]
            for row in conn.execute(
                text(
                    "SELECT column_name FROM information_schema.columns "
                    "WHERE table_schema = :s AND table_name = 'v2_investidor_flags' "
                    "ORDER BY ordinal_position"
                ),
                {"s": SCHEMA},
            ).all()
        ]
        usuarios_por_cargo = [
            (row[0], row[1])
            for row in conn.execute(
                text(
                    f"SELECT cargo, nivel FROM {SCHEMA}.v2_cargo_telas "
                    "WHERE tela = 'usuarios' ORDER BY cargo"
                )
            ).all()
        ]
        usuarios_por_posicao = [
            (row[0], row[1])
            for row in conn.execute(
                text(
                    f"SELECT posicao, nivel FROM {SCHEMA}.v2_posicao_telas "
                    "WHERE tela = 'usuarios' ORDER BY posicao"
                )
            ).all()
        ]

    print("Colunas de v2_investidor_flags:", colunas)
    print("Removidos acessos 'usuarios' do cargo Desenvolvedor:", removidos)
    print("Cargos com tela usuarios:", usuarios_por_cargo)
    print("Posições com tela usuarios:", usuarios_por_posicao)
    print("Migração concluída.")


if __name__ == "__main__":
    main()
