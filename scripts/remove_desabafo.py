"""Remove definitivamente a funcionalidade Desabafo.

Ações:
1. Remove a tela 'desabafo' do catálogo de acessos (v2_telas).
   As tabelas v2_cargo_telas, v2_posicao_telas e v2_usuario_telas
   removem os acessos relacionados via ON DELETE CASCADE.
2. Apaga as tabelas de conteúdo desabafo_audit e desabafo_posts.

Uso:
    python scripts/remove_desabafo.py --yes
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import text
from database import engine

SCHEMA = "plataforma_geral"


def remove():
    with engine.begin() as conn:
        removidos = conn.execute(
            text(f'DELETE FROM "{SCHEMA}".v2_telas WHERE codigo = :codigo'),
            {"codigo": "desabafo"},
        ).rowcount
        conn.execute(text(f'DROP TABLE IF EXISTS "{SCHEMA}".desabafo_audit CASCADE'))
        conn.execute(text(f'DROP TABLE IF EXISTS "{SCHEMA}".desabafo_posts CASCADE'))
    return removidos


def main():
    parser = argparse.ArgumentParser(description="Remove a funcionalidade Desabafo.")
    parser.add_argument(
        "--yes",
        action="store_true",
        help="Confirma a remoção definitiva dos dados.",
    )
    args = parser.parse_args()
    if not args.yes:
        resposta = input(
            "Isso apagará as tabelas desabafo_posts e desabafo_audit. "
            "Digite 'remover' para continuar: "
        )
        if resposta.strip().lower() != "remover":
            print("Cancelado.")
            return
    removidos = remove()
    print(f"Telas removidas do catálogo: {removidos}")
    print("Tabelas desabafo_audit e desabafo_posts removidas.")
    print("Remoção do Desabafo concluída.")


if __name__ == "__main__":
    main()
