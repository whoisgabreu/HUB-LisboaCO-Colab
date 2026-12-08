/* Widget compacto de Minha Agenda (rail do Perfil). */
(function () {
  "use strict";

  function esc(valor) {
    return String(valor)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function horaHM(iso) {
    var match = String(iso || "").match(/T(\d{2}:\d{2})/);
    return match ? match[1] : "";
  }

  async function carregarWidget() {
    var body = document.getElementById("agendaWidgetBody");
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
          '<a class="feed-widget-btn" href="/minha-agenda">Conectar agenda</a>';
        return;
      }
      var eventosHoje = Number(dados.agenda_hoje) || 0;
      var extra =
        '<div class="agenda-proxima vazio">Sem reuniões hoje.</div>';
      if (dados.proxima_reuniao) {
        extra =
          '<div class="agenda-proxima"><i class="fa-regular fa-clock"></i> Próxima: <b>' +
          esc(horaHM(dados.proxima_reuniao.inicio)) +
          "</b> " +
          esc(dados.proxima_reuniao.titulo || "") +
          "</div>";
      }
      body.innerHTML =
        '<div class="agenda-resumo">' +
        '<div class="agenda-resumo-item"><i class="fa-regular fa-calendar"></i><span>Eventos hoje</span><b>' +
        eventosHoje +
        "</b></div>" +
        extra +
        "</div>";
    } catch (erro) {
      body.innerHTML =
        '<div class="feed-widget-empty">Erro ao buscar a agenda.</div>';
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (document.getElementById("agendaWidgetBody")) carregarWidget();
  });
})();
