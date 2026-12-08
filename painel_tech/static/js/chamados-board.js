(function () {
  "use strict";

  function iniciarDetalhesChamados() {
    document.querySelectorAll("[data-chamado-toggle]").forEach(function (botao) {
      botao.addEventListener("click", function () {
        var alvoId = botao.getAttribute("data-chamado-toggle");
        var linha = alvoId ? document.getElementById(alvoId) : null;
        if (!linha) return;
        var oculto = linha.classList.toggle("chamado-detalhe-hidden");
        var expandido = !oculto;
        botao.setAttribute("aria-expanded", expandido ? "true" : "false");
        var icone = botao.querySelector("i");
        if (icone) {
          icone.classList.toggle("fa-chevron-down", !expandido);
          icone.classList.toggle("fa-chevron-up", expandido);
        }
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciarDetalhesChamados);
  } else {
    iniciarDetalhesChamados();
  }
})();
