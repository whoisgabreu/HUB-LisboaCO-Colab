(function () {
  "use strict";

  function esc(valor) {
    return String(valor)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function hora(iso) {
    var match = String(iso || "").match(/T(\d{2}:\d{2})/);
    return match ? match[1] : "";
  }

  async function carregarChamados() {
    var body = document.getElementById("feedWidgetChamados");
    if (!body) return;
    try {
      var resposta = await fetch("/tech/chamados/meus/resumo.json", {
        credentials: "same-origin",
        headers: { "X-Requested-With": "XMLHttpRequest" },
      });
      if (!resposta.ok) throw new Error("Falha ao carregar chamados.");
      var dados = await resposta.json();
      var proximo = dados.proximo;
      var html =
        '<div class="feed-widget-stats">' +
        '<div><span>Abertos</span><strong>' +
        (dados.abertos || 0) +
        "</strong></div>" +
        '<div><span>Em atendimento</span><strong>' +
        (dados.em_atendimento || 0) +
        "</strong></div>" +
        "</div>";
      if (proximo) {
        html +=
          '<div class="feed-widget-next">' +
          '<span class="feed-widget-rank">#' +
          (proximo.posicao || "—") +
          "</span>" +
          '<div><strong>' +
          esc(proximo.titulo || "") +
          "</strong><small>Próximo da sua fila</small></div>" +
          "</div>";
      } else {
        html += '<div class="feed-widget-empty">Nenhum chamado aberto.</div>';
      }
      html +=
        '<div class="feed-widget-actions">' +
        '<a class="feed-widget-btn primary" href="' +
        (dados.url_novo || "/tech/chamados/novo?layout=hub") +
        '">Abrir chamado</a>' +
        '<a class="feed-widget-btn" href="' +
        (dados.url_meus || "/perfil?aba=chamados") +
        '">Meus chamados</a>' +
        "</div>";
      body.innerHTML = html;
    } catch (erro) {
      body.innerHTML =
        '<div class="feed-widget-empty">Não foi possível carregar seus chamados.</div>';
    }
  }

  async function carregarAgenda() {
    var body = document.getElementById("feedWidgetAgenda");
    if (!body) return;
    body.innerHTML =
      '<div class="feed-widget-empty"><i class="fa-solid fa-spinner fa-spin"></i> Carregando agenda...</div>';
    try {
      var resposta = await fetch("/api/agenda/resumo", {
        credentials: "same-origin",
      });
      var dados = await resposta.json();
      if (dados.erro) throw new Error(dados.erro);
      if (!dados.google_conectado) {
        body.innerHTML =
          '<div class="agenda-proxima vazio">Google Agenda não conectado.</div>' +
          '<div class="feed-widget-actions">' +
          '<a class="feed-widget-btn" href="/minha-agenda">Conectar agenda</a>' +
          "</div>";
        return;
      }
      var agenda = Number(dados.agenda_hoje) || 0;
      var extra = '<div class="agenda-proxima vazio">Sem reuniões hoje.</div>';
      if (dados.proxima_reuniao) {
        extra =
          '<div class="agenda-proxima"><i class="fa-regular fa-clock"></i> Próxima: <b>' +
          esc(hora(dados.proxima_reuniao.inicio)) +
          "</b> " +
          esc(dados.proxima_reuniao.titulo || "") +
          "</div>";
      }
      body.innerHTML =
        '<div class="agenda-resumo">' +
        '<div class="agenda-resumo-item"><i class="fa-regular fa-calendar"></i><span>Eventos hoje</span><b>' +
        agenda +
        "</b></div>" +
        extra +
        "</div>";
    } catch (erro) {
      body.innerHTML =
        '<div class="feed-widget-empty">Não foi possível carregar a agenda.</div>';
    }
  }

  async function carregarProjetos() {
    var body = document.getElementById("feedWidgetProjetos");
    if (!body) return;
    try {
      var resposta = await fetch("/api/perfil/projetos", {
        credentials: "same-origin",
      });
      var dados = await resposta.json();
      var projetos = dados.projetos || [];
      if (!projetos.length) {
        body.innerHTML = '<div class="feed-widget-empty">Nenhum projeto ativo.</div>';
        return;
      }
      body.innerHTML =
        '<div class="perfil-projetos">' +
        projetos
          .slice(0, 4)
          .map(function (projeto) {
            var meta = [projeto.status, projeto.fase].filter(Boolean).join(" · ");
            return (
              '<a class="perfil-projeto" href="/hub-projetos" title="Abrir no Hub de Projetos">' +
              '<div class="perfil-projeto-nome">' +
              esc(projeto.nome || "Projeto") +
              "</div>" +
              (meta
                ? '<div class="perfil-projeto-meta">' + esc(meta) + "</div>"
                : "") +
              "</a>"
            );
          })
          .join("") +
        "</div>";
    } catch (erro) {
      body.innerHTML =
        '<div class="feed-widget-empty">Não foi possível carregar seus projetos.</div>';
    }
  }

  function iniciar() {
    carregarChamados();
    carregarAgenda();
    carregarProjetos();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciar);
  } else {
    iniciar();
  }
})();
