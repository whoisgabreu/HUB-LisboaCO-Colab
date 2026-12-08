(function () {
  "use strict";

  var calendario = null;
  var busca = "";
  var cache = { inicio: null, fim: null, eventos: null, conectado: null };

  function normalizar(texto) {
    return String(texto || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  function filtrados(eventos) {
    if (!busca) return eventos;
    var termo = normalizar(busca);
    return eventos.filter(function (evento) {
      return normalizar(evento.title).indexOf(termo) !== -1;
    });
  }

  function mapear(itens) {
    return (itens || [])
      .filter(function (item) {
        return item.fonte === "google" && item.inicio;
      })
      .map(function (item) {
        return {
          id: item.id ? String(item.id) : item.titulo + item.inicio,
          title: item.titulo || "(sem título)",
          start: item.inicio,
          end: item.fim || undefined,
          allDay: Boolean(item.dia_todo),
          extendedProps: {
            local: item.sub || "",
            link: item.link || "",
          },
        };
      });
  }

  function atualizarStatus(texto) {
    var status = document.getElementById("agendaStatus");
    if (status) status.textContent = texto || "";
  }

  function atualizarContagem(total) {
    var contador = document.getElementById("agendaCount");
    if (contador) contador.textContent = String(total || 0);
  }

  function atualizarConexao(conectado) {
    var conectar = document.getElementById("agendaGoogleConectar");
    var desconectar = document.getElementById("agendaGoogleDesconectar");
    var semConexao = document.getElementById("agendaSemConexao");
    var calendarioEl = document.getElementById("agendaCalendario");
    var toolbar = document.getElementById("agendaToolbar");
    if (conectar) conectar.hidden = connectedValue(conectado);
    if (desconectar) desconectar.hidden = !connectedValue(conectado);
    if (semConexao) semConexao.hidden = connectedValue(conectado);
    if (calendarioEl) calendarioEl.hidden = !connectedValue(conectado);
    if (toolbar) toolbar.hidden = !connectedValue(conectado);
  }

  function connectedValue(valor) {
    return Boolean(valor);
  }

  function formatarQuando(evento) {
    if (!evento.start) return "";
    var inicio = evento.start;
    if (evento.allDay) {
      var fim = evento.end ? new Date(evento.end) : null;
      var texto = inicio.toLocaleDateString("pt-BR");
      if (fim) {
        var anterior = new Date(fim.getTime() - 86400000);
        if (anterior.toLocaleDateString("pt-BR") !== texto) {
          texto += " até " + anterior.toLocaleDateString("pt-BR");
        }
      }
      return texto + " · Dia todo";
    }
    var partes = [
      inicio.toLocaleDateString("pt-BR", {
        weekday: "long",
        day: "2-digit",
        month: "long",
        year: "numeric",
      }),
      inicio.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
    ];
    if (evento.end) {
      partes[1] +=
        " – " +
        evento.end.toLocaleTimeString("pt-BR", {
          hour: "2-digit",
          minute: "2-digit",
        });
    }
    return partes[0] + " · " + partes[1];
  }

  function abrirEvento(evento) {
    var modal = document.getElementById("agendaEventoModal");
    if (!modal) return;
    var titulo = document.getElementById("agendaEventoTitulo");
    var quando = document.getElementById("agendaEventoQuando");
    var local = document.getElementById("agendaEventoLocal");
    var link = document.getElementById("agendaEventoLink");
    if (titulo) titulo.textContent = evento.title || "Evento";
    if (quando) quando.textContent = formatarQuando(evento);
    if (local) {
      var localTexto = (evento.extendedProps && evento.extendedProps.local) || "";
      local.textContent = localTexto ? "Local: " + localTexto : "";
    }
    if (link) {
      var url = (evento.extendedProps && evento.extendedProps.link) || "";
      link.hidden = !url;
      link.href = url || "#";
    }
    modal.hidden = false;
  }

  function fecharEvento() {
    var modal = document.getElementById("agendaEventoModal");
    if (modal) modal.hidden = true;
  }

  function carregarEventos(info, sucesso, falha) {
    var inicio = String(info.startStr || "").slice(0, 10);
    var fim = String(info.endStr || "").slice(0, 10);
    if (cache.inicio === inicio && cache.fim === fim && cache.eventos) {
      var atuais = filtrados(cache.eventos);
      sucesso(atuais);
      atualizarContagem(atuais.length);
      atualizarStatus(
        atuais.length
          ? atuais.length + (atuais.length === 1 ? " evento" : " eventos")
          : "Nenhum evento neste período."
      );
      return;
    }
    atualizarStatus("Carregando eventos...");
    fetch(
      "/api/agenda/items?fontes=google&de=" +
        encodeURIComponent(inicio) +
        "&ate=" +
        encodeURIComponent(fim),
      { credentials: "same-origin" }
    )
      .then(function (resposta) {
        if (!resposta.ok) throw new Error("Falha ao carregar agenda.");
        return resposta.json();
      })
      .then(function (dados) {
        if (dados.erro) throw new Error(dados.erro);
        var google = (dados.fontes && dados.fontes.google) || {};
        var conectado = Boolean(google.conectado);
        cache = {
          inicio: inicio,
          fim: fim,
          eventos: mapear(dados.itens || []),
          conectado: conectado,
        };
        atualizarConexao(conectado);
        if (!conectado) {
          atualizarContagem(0);
          atualizarStatus("");
          sucesso([]);
          return;
        }
        var eventos = filtrados(cache.eventos);
        sucesso(eventos);
        atualizarContagem(eventos.length);
        atualizarStatus(
          google.erro
            ? "Erro ao carregar eventos do Google."
            : eventos.length
            ? eventos.length + (eventos.length === 1 ? " evento" : " eventos")
            : "Nenhum evento neste período."
        );
      })
      .catch(function () {
        atualizarStatus("Não foi possível carregar a agenda.");
        falha(new Error("Falha ao carregar agenda."));
      });
  }

  function iniciar() {
    var alvo = document.getElementById("agendaCalendario");
    if (!alvo) return;
    if (!window.FullCalendar || !window.FullCalendar.Calendar) {
      atualizarStatus("Não foi possível carregar o calendário.");
      return;
    }

    var inner = document.getElementById("agendaCalendarioInner");
    if (!inner) {
      inner = document.createElement("div");
      inner.id = "agendaCalendarioInner";
      alvo.appendChild(inner);
    }

    var compactoMobile = window.matchMedia("(max-width: 768px)").matches;

    calendario = new FullCalendar.Calendar(inner, {
      locale: "pt-br",
      firstDay: 0,
      initialView: compactoMobile ? "listWeek" : "dayGridMonth",
      headerToolbar: {
        left: "prev,next today",
        center: "title",
        right: "dayGridMonth,timeGridWeek,listWeek",
      },
      buttonText: {
        today: "Hoje",
        month: "Mês",
        week: "Semana",
        list: "Lista",
      },
      buttonIcons: {
        prev: "chevron-left",
        next: "chevron-right",
      },
      allDayText: "Dia todo",
      moreLinkText: function (quantidade) {
        return "+" + quantidade;
      },
      noEventsText: "Nenhum evento",
      height: compactoMobile ? "auto" : "100%",
      expandRows: true,
      fixedWeekCount: false,
      nowIndicator: true,
      navLinks: true,
      dayMaxEvents: 2,
      slotEventOverlap: false,
      eventDisplay: "block",
      scrollTime: "08:00:00",
      editable: false,
      selectable: false,
      eventStartEditable: false,
      eventDurationEditable: false,
      events: carregarEventos,
      eventClick: function (info) {
        info.jsEvent.preventDefault();
        abrirEvento(info.event);
      },
    });

    calendario.render();

    window.addEventListener("resize", function () {
      if (!calendario) return;
      calendario.setOption(
        "height",
        window.matchMedia("(max-width: 768px)").matches ? "auto" : "100%"
      );
    });

    var campoBusca = document.getElementById("agendaBusca");
    if (campoBusca) {
      var timer = null;
      campoBusca.addEventListener("input", function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          busca = campoBusca.value.trim();
          if (calendario) calendario.refetchEvents();
        }, 160);
      });
    }

    var fechar = document.getElementById("agendaEventoFechar");
    if (fechar) fechar.addEventListener("click", fecharEvento);
    var modal = document.getElementById("agendaEventoModal");
    if (modal) {
      modal.addEventListener("click", function (evento) {
        if (evento.target === modal) fecharEvento();
      });
    }
    document.addEventListener("keydown", function (evento) {
      if (evento.key === "Escape") fecharEvento();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciar);
  } else {
    iniciar();
  }
})();
