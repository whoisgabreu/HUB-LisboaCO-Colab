(function () {
  "use strict";

  function iniciar() {
    document.querySelectorAll("[data-chamado-descricao]").forEach(function (descricao) {
      var corpo = descricao.parentElement;
      var toggle = corpo
        ? corpo.querySelector("[data-chamado-descricao-toggle]")
        : null;
      var texto = descricao.querySelector("p");
      if (!toggle || !texto) return;

      function excedeResumo() {
        return texto.scrollHeight > texto.clientHeight + 1;
      }

      function atualizar() {
        if (descricao.classList.contains("expandida")) {
          toggle.hidden = false;
          toggle.textContent = "Ver menos";
          return;
        }
        toggle.hidden = !excedeResumo();
        toggle.textContent = "Ver mais";
      }

      toggle.addEventListener("click", function () {
        var expandido = descricao.classList.toggle("expandida");
        toggle.textContent = expandido ? "Ver menos" : "Ver mais";
        if (!expandido) atualizar();
      });

      window.addEventListener("resize", atualizar);
      window.requestAnimationFrame(atualizar);
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(atualizar);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciar);
  } else {
    iniciar();
  }
})();
