/* JD Advocacia · Painel privado
 * Página estática: todo dado vem do Supabase, depois do login com 2FA.
 * Nenhum dado de cliente fica neste repositório.
 * Regra de segurança da página: texto do banco entra sempre por textContent.
 */
(function () {
  "use strict";

  const CFG = window.PAINEL_CONFIG || {};
  const $ = (s, el) => (el || document).querySelector(s);
  const TELAS = ["tela-login", "tela-senha", "tela-2fa", "tela-config", "app"];
  const INATIVIDADE_MIN = 30;

  function mostrar(id) { TELAS.forEach(t => { $("#" + t).hidden = t !== id; }); }

  if (!CFG.supabaseUrl || !CFG.supabaseKey || !window.supabase) { mostrar("tela-config"); return; }

  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
    auth: { storage: window.sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  // ---------- utilidades ----------
  function el(tag, attrs, ...filhos) {
    const n = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const f of filhos.flat()) if (f != null) n.append(f instanceof Node ? f : document.createTextNode(String(f)));
    return n;
  }
  function avisar(txt, erro) {
    const a = $("#aviso"); a.textContent = txt; a.className = "aviso" + (erro ? " erro" : ""); a.hidden = false;
    clearTimeout(avisar.t); avisar.t = setTimeout(() => { a.hidden = true; }, erro ? 7000 : 3000);
  }
  function hojeISO() { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); }
  function diasAte(iso) {
    if (!iso) return null;
    const [a, m, d] = iso.split("-").map(Number);
    const alvo = new Date(a, m - 1, d), h = new Date(); h.setHours(0, 0, 0, 0);
    return Math.round((alvo - h) / 86400000);
  }
  function fData(iso) { if (!iso) return ""; const [a, m, d] = iso.slice(0, 10).split("-"); return `${d}/${m}/${a}`; }
  function fDataHora(iso) {
    if (!iso) return ""; const d = new Date(iso);
    return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  }
  function fMoeda(v) { return v == null || v === "" ? "" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); }
  function paraLocal(iso) { if (!iso) return ""; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); }
  function semAcento(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
  function soDigitos(s) { return String(s || "").replace(/\D/g, ""); }
  function linkSeguro(url) { try { const u = new URL(url); return u.protocol === "https:" ? u.href : null; } catch { return null; } }

  // ---------- modelo ----------
  const ST_PRAZO = ["Pendente", "Em andamento", "Cumprido", "Cancelado"];
  const AREAS = ["Família", "Cível", "Consumidor", "Previdenciário", "Trabalhista", "Fazenda Pública", "Criminal", "Outra"];
  const SISTEMAS = ["Projudi TJGO", "PJe TJGO", "Projudi PR", "SEEU PR", "PJe TRT18", "eproc TRF4", "PJe TRF1", "Outro"];

  const T = {
    prazos: {
      titulo: "Prazos", um: "prazo", novo: "Novo prazo", ordem: ["prazo_final", true],
      campos: [
        { k: "processo_id", l: "Processo", t: "ref", ref: "processos" },
        { k: "cliente_id", l: "Cliente", t: "ref", ref: "clientes" },
        { k: "providencia", l: "Providência", t: "text", req: 1, largo: 1 },
        { k: "data_intimacao", l: "Data da intimação", t: "date" },
        { k: "prazo_final", l: "Prazo final", t: "date", req: 1 },
        { k: "status", l: "Status", t: "select", op: ST_PRAZO, pad: "Pendente" },
        { k: "responsavel", l: "Responsável", t: "text", pad: "Jade" },
        { k: "origem", l: "Origem", t: "select", op: ["Manual", "DJEN", "Projudi", "Outro"], pad: "Manual" },
        { k: "observacoes", l: "Observações", t: "textarea", largo: 1 }
      ],
      colunas: ["prazo_final", "_situacao", "providencia", "processo_id", "cliente_id", "status"]
    },
    processos: {
      titulo: "Processos", um: "processo", novo: "Novo processo", ordem: ["numero", true],
      campos: [
        { k: "numero", l: "Nº do processo", t: "text", req: 1 },
        { k: "cliente_id", l: "Cliente", t: "ref", ref: "clientes" },
        { k: "parte_contraria", l: "Parte contrária", t: "text" },
        { k: "polo", l: "Polo do cliente", t: "select", op: ["Ativo", "Passivo", "Terceiro"] },
        { k: "area", l: "Área", t: "select", op: AREAS },
        { k: "classe", l: "Classe / assunto", t: "text" },
        { k: "vara", l: "Vara / órgão", t: "text" },
        { k: "tribunal", l: "Tribunal", t: "text" },
        { k: "sistema", l: "Sistema", t: "select", op: SISTEMAS },
        { k: "status", l: "Status", t: "select", op: ["Em andamento", "Suspenso", "Arquivado", "Encerrado"], pad: "Em andamento" },
        { k: "link", l: "Link do processo", t: "url", largo: 1 },
        { k: "observacoes", l: "Observações", t: "textarea", largo: 1 }
      ],
      colunas: ["numero", "cliente_id", "parte_contraria", "area", "vara", "sistema", "status"]
    },
    clientes: {
      titulo: "Clientes", um: "cliente", novo: "Novo cliente", ordem: ["nome", true],
      campos: [
        { k: "nome", l: "Nome completo", t: "text", req: 1, largo: 1 },
        { k: "cpf_cnpj", l: "CPF/CNPJ", t: "text" },
        { k: "rg", l: "RG", t: "text" },
        { k: "nacionalidade", l: "Nacionalidade", t: "text" },
        { k: "estado_civil", l: "Estado civil", t: "text" },
        { k: "profissao", l: "Profissão", t: "text" },
        { k: "telefone", l: "Telefone", t: "text" },
        { k: "email", l: "E-mail", t: "email" },
        { k: "endereco", l: "Endereço completo (com CEP)", t: "text", largo: 1 },
        { k: "area", l: "Área", t: "select", op: AREAS },
        { k: "origem", l: "Como chegou", t: "text" },
        { k: "primeiro_contato", l: "Data do 1º contato", t: "date" },
        { k: "status", l: "Status", t: "select", op: ["Ativo", "Em negociação", "Encerrado"], pad: "Ativo" },
        { k: "pasta_drive", l: "Pasta no Drive", t: "url", largo: 1 },
        { k: "observacoes", l: "Observações", t: "textarea", largo: 1 }
      ],
      colunas: ["nome", "telefone", "area", "status", "primeiro_contato"]
    },
    agenda: {
      titulo: "Agenda", um: "compromisso", novo: "Novo compromisso", ordem: ["inicio", true],
      campos: [
        { k: "tipo", l: "Tipo", t: "select", op: ["Audiência", "Atendimento", "Compromisso", "Perícia", "Reunião"], pad: "Compromisso", req: 1 },
        { k: "titulo", l: "Título", t: "text", req: 1 },
        { k: "inicio", l: "Início", t: "datetime", req: 1 },
        { k: "fim", l: "Fim", t: "datetime" },
        { k: "local_link", l: "Local ou link", t: "text", largo: 1 },
        { k: "cliente_id", l: "Cliente", t: "ref", ref: "clientes" },
        { k: "processo_id", l: "Processo", t: "ref", ref: "processos" },
        { k: "status", l: "Status", t: "select", op: ["Agendado", "Realizado", "Remarcado", "Cancelado"], pad: "Agendado" },
        { k: "anotacoes", l: "Anotações (o que foi tratado)", t: "textarea", largo: 1 }
      ],
      colunas: ["inicio", "tipo", "titulo", "cliente_id", "processo_id", "status"]
    },
    protocolos: {
      titulo: "Protocolos", um: "protocolo", novo: "Novo protocolo", ordem: ["data_protocolo", false],
      campos: [
        { k: "data_protocolo", l: "Data do protocolo", t: "date", req: 1, pad: () => hojeISO() },
        { k: "processo_id", l: "Processo", t: "ref", ref: "processos" },
        { k: "peca", l: "Peça protocolada", t: "text", req: 1 },
        { k: "sistema", l: "Sistema", t: "select", op: SISTEMAS },
        { k: "recibo", l: "Nº do protocolo / recibo", t: "text" },
        { k: "prazo_id", l: "Prazo que cumpre", t: "ref", ref: "prazos" },
        { k: "link_comprovante", l: "Link do comprovante", t: "url", largo: 1 },
        { k: "observacoes", l: "Observações", t: "textarea", largo: 1 }
      ],
      colunas: ["data_protocolo", "peca", "processo_id", "sistema", "recibo"]
    },
    honorarios: {
      titulo: "Honorários", um: "lançamento", novo: "Novo lançamento", ordem: ["vencimento", true],
      campos: [
        { k: "cliente_id", l: "Cliente", t: "ref", ref: "clientes" },
        { k: "processo_id", l: "Processo", t: "ref", ref: "processos" },
        { k: "descricao", l: "Descrição", t: "text", req: 1, largo: 1 },
        { k: "parcela", l: "Parcela", t: "text" },
        { k: "valor", l: "Valor (R$)", t: "number" },
        { k: "vencimento", l: "Vencimento", t: "date" },
        { k: "pago_em", l: "Pago em", t: "date" },
        { k: "observacoes", l: "Observações", t: "textarea", largo: 1 }
      ],
      colunas: ["vencimento", "_situacao", "cliente_id", "descricao", "parcela", "valor", "pago_em"]
    },
    intimacoes: {
      titulo: "Intimações", um: "intimação", ordem: ["data_disponibilizacao", false],
      campos: [
        { k: "data_disponibilizacao", l: "Disponibilizada em", t: "date" },
        { k: "oab", l: "OAB", t: "text" },
        { k: "tribunal", l: "Tribunal", t: "text" },
        { k: "numero_processo", l: "Nº do processo", t: "text" },
        { k: "orgao", l: "Órgão", t: "text", largo: 1 },
        { k: "tipo", l: "Tipo", t: "text" },
        { k: "situacao", l: "Situação", t: "select", op: ["Nova", "Lida", "Prazo lançado", "Não é minha"], pad: "Nova" },
        { k: "link", l: "Link", t: "url", largo: 1 },
        { k: "texto", l: "Texto", t: "textarea", largo: 1, so_leitura: 1 },
        { k: "observacoes", l: "Observações", t: "textarea", largo: 1 }
      ],
      colunas: ["data_disponibilizacao", "situacao", "tribunal", "numero_processo", "tipo", "texto"]
    }
  };
  const ROTULO = {};
  for (const [nome, cfg] of Object.entries(T)) for (const c of cfg.campos) ROTULO[nome + "." + c.k] = c.l;
  const ROT_EXTRA = { _situacao: "Situação" };

  const MENU = [
    ["inicio", "Início"], ["prazos", "Prazos"], ["agenda", "Agenda"], ["processos", "Processos"],
    ["clientes", "Clientes"], ["intimacoes", "Intimações"], ["protocolos", "Protocolos"], ["honorarios", "Honorários"]
  ];

  // ---------- dados em memória ----------
  const D = {}; Object.keys(T).forEach(k => { D[k] = []; });
  const porId = {};
  const filtros = { busca: {}, prazosTodos: false, agendaPassados: false, intimTodas: false };

  async function carregarTudo() {
    const res = await Promise.all(Object.keys(T).map(t => sb.from(t).select("*").limit(5000)));
    res.forEach((r, i) => {
      const t = Object.keys(T)[i];
      if (r.error) throw r.error;
      D[t] = r.data || [];
      porId[t] = new Map(D[t].map(x => [x.id, x]));
    });
  }
  function rotuloRef(tabela, id) {
    if (!id) return "";
    const x = porId[tabela] && porId[tabela].get(id);
    if (!x) return "(removido)";
    if (tabela === "clientes") return x.nome;
    if (tabela === "processos") { const c = rotuloRef("clientes", x.cliente_id); return x.numero + (c ? " · " + c : ""); }
    if (tabela === "prazos") return fData(x.prazo_final) + " · " + x.providencia;
    return x.titulo || x.id;
  }

  // situação calculada
  function situacaoPrazo(p) {
    if (p.status === "Cumprido") return ["Cumprido", "ok"];
    if (p.status === "Cancelado") return ["Cancelado", "neutro"];
    const d = diasAte(p.prazo_final);
    if (d == null) return ["Sem data", "neutro"];
    if (d < 0) return [`Vencido há ${-d} dia${d === -1 ? "" : "s"}`, "bad"];
    if (d === 0) return ["Vence hoje", "bad"];
    if (d <= 2) return [`Urgente · ${d} dia${d === 1 ? "" : "s"}`, "bad"];
    if (d <= 5) return [`Atenção · ${d} dias`, "warn"];
    return [`${d} dias`, "ok"];
  }
  function situacaoHon(h) {
    if (h.pago_em) return ["Pago", "ok"];
    const d = diasAte(h.vencimento);
    if (d == null) return ["Sem vencimento", "neutro"];
    if (d < 0) return [`Atrasado ${-d} dia${d === -1 ? "" : "s"}`, "bad"];
    if (d <= 5) return [`Vence em ${d} dia${d === 1 ? "" : "s"}`, "warn"];
    return ["A vencer", "neutro"];
  }
  const selo = ([txt, cls]) => el("span", { class: "selo " + cls, text: txt });

  function celula(tabela, linha, k) {
    if (k === "_situacao") return selo(tabela === "prazos" ? situacaoPrazo(linha) : situacaoHon(linha));
    const c = T[tabela].campos.find(x => x.k === k) || {};
    const v = linha[k];
    if (c.t === "ref") return rotuloRef(c.ref, v);
    if (c.t === "date") return fData(v);
    if (c.t === "datetime") return fDataHora(v);
    if (k === "valor") return fMoeda(v);
    if (k === "situacao" && tabela === "intimacoes") return selo([v, v === "Nova" ? "warn" : "neutro"]);
    if (k === "texto") return el("span", { class: "corte", text: v || "" });
    return v == null ? "" : String(v);
  }

  // ---------- telas de lista ----------
  function tabelaHtml(tabela, linhas, colunas, aoClicar) {
    if (!linhas.length) return el("div", { class: "tabela-wrap" }, el("div", { class: "vazio", text: "Nada por aqui." }));
    const cab = el("tr", null, colunas.map((k, i) => el("th", { class: i > 3 ? "opc" : null, text: ROT_EXTRA[k] || ROTULO[tabela + "." + k] || k })));
    const corpo = linhas.map(l => el("tr", { tabindex: "0", onclick: () => aoClicar(l), onkeydown: e => { if (e.key === "Enter") aoClicar(l); } },
      colunas.map((k, i) => el("td", { class: (i > 3 ? "opc " : "") + (/data|prazo_final|inicio|vencimento|_situacao|valor/.test(k) ? "curto" : "") }, celula(tabela, l, k)))));
    return el("div", { class: "tabela-wrap" }, el("table", null, el("thead", null, cab), el("tbody", null, corpo)));
  }

  function filtrarBusca(tabela, linhas) {
    const q = semAcento(filtros.busca[tabela]);
    if (!q) return linhas;
    return linhas.filter(l => semAcento(T[tabela].campos.map(c => c.t === "ref" ? rotuloRef(c.ref, l[c.k]) : l[c.k]).join(" ")).includes(q));
  }

  function ordenar(tabela, linhas) {
    const [k, asc] = T[tabela].ordem;
    return [...linhas].sort((a, b) => {
      const x = a[k] ?? "", y = b[k] ?? "";
      const r = typeof x === "string" ? x.localeCompare(y, "pt-BR") : x - y;
      return asc ? r : -r;
    });
  }

  function baseFiltrada(tabela) {
    let ls = D[tabela];
    if (tabela === "prazos" && !filtros.prazosTodos) ls = ls.filter(p => p.status !== "Cumprido" && p.status !== "Cancelado");
    if (tabela === "agenda" && !filtros.agendaPassados) { const h = new Date(); h.setHours(0, 0, 0, 0); ls = ls.filter(a => new Date(a.inicio) >= h); }
    if (tabela === "intimacoes" && !filtros.intimTodas) ls = ls.filter(i => i.situacao === "Nova" || i.situacao === "Lida");
    return ls;
  }

  function telaLista(tabela) {
    const cfg = T[tabela];
    const extras = {
      prazos: checkbox("Mostrar cumpridos e cancelados", "prazosTodos"),
      agenda: checkbox("Mostrar passados", "agendaPassados"),
      intimacoes: checkbox("Mostrar todas", "intimTodas")
    }[tabela] || null;
    const lista = () => {
      const n = tabelaHtml(tabela, ordenar(tabela, filtrarBusca(tabela, baseFiltrada(tabela))), cfg.colunas, l => abrirForm(tabela, l));
      n.id = "lista"; return n;
    };
    const busca = el("input", { type: "search", placeholder: "Buscar…", value: filtros.busca[tabela] || "", "aria-label": "Buscar" });
    busca.addEventListener("input", () => { filtros.busca[tabela] = busca.value; $("#lista").replaceWith(lista()); });
    const barra = el("div", { class: "barra" }, el("h1", { text: cfg.titulo }), busca, extras,
      cfg.novo ? el("button", { class: "btn primario", type: "button", text: cfg.novo, onclick: () => abrirForm(tabela, null) }) : null);
    return [barra, lista()];
  }
  function checkbox(txt, chave) {
    const i = el("input", { type: "checkbox" }); i.checked = !!filtros[chave];
    i.addEventListener("change", () => { filtros[chave] = i.checked; render(); });
    return el("label", { class: "check" }, i, txt);
  }

  // ---------- início ----------
  function telaInicio() {
    const abertos = D.prazos.filter(p => p.status !== "Cumprido" && p.status !== "Cancelado");
    const vencidos = abertos.filter(p => diasAte(p.prazo_final) < 0);
    const prox = ordenar("prazos", abertos.filter(p => diasAte(p.prazo_final) <= 7));
    const agora = new Date(), em7 = new Date(); em7.setDate(em7.getDate() + 7); const h0 = new Date(); h0.setHours(0, 0, 0, 0);
    const agenda = ordenar("agenda", D.agenda.filter(a => a.status !== "Cancelado" && new Date(a.inicio) >= h0 && new Date(a.inicio) <= em7));
    const novas = D.intimacoes.filter(i => i.situacao === "Nova");
    const atrasados = D.honorarios.filter(h => !h.pago_em && diasAte(h.vencimento) < 0);

    const numero = (n, txt, rota) => el("a", { class: "cartao", href: "#" + rota, style: "text-decoration:none;color:inherit" }, el("b", { text: n }), txt);
    const item = (tabela, l, linha1, linha2, sel) => el("li", { tabindex: "0", onclick: () => abrirForm(tabela, l) },
      el("div", null, sel || null, sel ? " " : null, el("strong", { text: linha1 })), el("div", { class: "suave pequeno", text: linha2 }));

    return [
      el("div", { class: "barra" }, el("h1", { text: "Início" }), el("span", { class: "suave", text: new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }) })),
      el("div", { class: "numeros" },
        numero(vencidos.length, "prazos vencidos", "prazos"),
        numero(abertos.filter(p => { const d = diasAte(p.prazo_final); return d >= 0 && d <= 5; }).length, "prazos em até 5 dias", "prazos"),
        numero(agenda.length, "compromissos em 7 dias", "agenda"),
        numero(novas.length, "intimações novas", "intimacoes"),
        numero(atrasados.length, "honorários atrasados", "honorarios")),
      el("div", { class: "painel-grade" },
        el("section", { class: "cartao" }, el("h2", null, "Prazos até 7 dias", el("a", { href: "#prazos", class: "pequeno suave", text: "ver todos" })),
          prox.length ? el("ul", null, prox.map(p => item("prazos", p, p.providencia, [fData(p.prazo_final), rotuloRef("processos", p.processo_id) || rotuloRef("clientes", p.cliente_id)].filter(Boolean).join(" · "), selo(situacaoPrazo(p))))) : el("p", { class: "suave", text: "Nenhum prazo nos próximos 7 dias." })),
        el("section", { class: "cartao" }, el("h2", null, "Agenda dos próximos 7 dias", el("a", { href: "#agenda", class: "pequeno suave", text: "ver agenda" })),
          agenda.length ? el("ul", null, agenda.map(a => item("agenda", a, a.tipo + " · " + a.titulo, [fDataHora(a.inicio), rotuloRef("clientes", a.cliente_id), a.local_link].filter(Boolean).join(" · ")))) : el("p", { class: "suave", text: "Nada marcado." })),
        el("section", { class: "cartao" }, el("h2", null, "Intimações novas", el("a", { href: "#intimacoes", class: "pequeno suave", text: "ver todas" })),
          novas.length ? el("ul", null, ordenar("intimacoes", novas).slice(0, 10).map(i => item("intimacoes", i, (i.tribunal || "") + " · " + (i.numero_processo || ""), fData(i.data_disponibilizacao) + " · " + (i.tipo || "")))) : el("p", { class: "suave", text: "Nenhuma intimação nova." }))
      )
    ];
  }

  // ---------- formulário ----------
  let atual = null, intimacaoDoPrazo = null;
  function campoInput(tabela, c, valor) {
    let inp;
    const comum = { name: c.k, id: "f-" + c.k, required: c.req ? true : null, readonly: c.so_leitura ? true : null };
    if (c.t === "textarea") { inp = el("textarea", comum); inp.value = valor ?? ""; if (c.so_leitura) inp.rows = 10; }
    else if (c.t === "select") {
      inp = el("select", comum, el("option", { value: "", text: "—" }), c.op.map(o => el("option", { value: o, text: o })));
      if (valor && !c.op.includes(valor)) inp.append(el("option", { value: valor, text: valor }));
      inp.value = valor ?? "";
    } else if (c.t === "ref") {
      const ops = ordenar(c.ref, D[c.ref]).filter(x => c.ref !== "prazos" || x.status !== "Cancelado");
      inp = el("select", comum, el("option", { value: "", text: "—" }), ops.map(x => el("option", { value: x.id, text: rotuloRef(c.ref, x.id) })));
      inp.value = valor ?? "";
    } else {
      const tipo = { date: "date", datetime: "datetime-local", number: "number", email: "email", url: "url" }[c.t] || "text";
      inp = el("input", Object.assign(comum, { type: tipo, step: c.t === "number" ? "0.01" : null }));
      inp.value = c.t === "datetime" ? paraLocal(valor) : (valor ?? "");
    }
    const lab = el("label", { for: "f-" + c.k, class: c.largo ? "largo" : null }, c.l + (c.req ? " *" : ""), inp);
    if (c.t === "url" && valor && linkSeguro(valor)) lab.append(el("a", { href: linkSeguro(valor), target: "_blank", rel: "noopener noreferrer", class: "pequeno", text: "abrir link" }));
    return lab;
  }

  function abrirForm(tabela, linha, preenchido) {
    const cfg = T[tabela];
    atual = { tabela, id: linha ? linha.id : null };
    intimacaoDoPrazo = !linha && preenchido && preenchido._intimacao ? preenchido._intimacao : null;
    if ($("#dlg").open) $("#dlg").close();
    $("#dlg-titulo").textContent = linha ? "Editar " + cfg.um : (cfg.novo || "Novo");
    const box = $("#dlg-campos"); box.replaceChildren();
    for (const c of cfg.campos) {
      let v = linha ? linha[c.k] : (preenchido && c.k in preenchido ? preenchido[c.k] : (typeof c.pad === "function" ? c.pad() : c.pad));
      box.append(campoInput(tabela, c, v));
    }
    $("#dlg-msg").textContent = "";
    $("#dlg-apagar").hidden = !linha;
    $("#dlg-apagar").textContent = "Apagar";
    $("#dlg-extra").replaceChildren(...extrasDoForm(tabela, linha));
    $("#dlg").showModal();
    if (tabela === "intimacoes" && linha && linha.situacao === "Nova") {
      sb.from("intimacoes").update({ situacao: "Lida" }).eq("id", linha.id).then(r => { if (!r.error) linha.situacao = "Lida"; });
    }
  }

  function extrasDoForm(tabela, linha) {
    if (!linha) return [];
    const out = [];
    const sub = (titulo, t, ls, cols) => { if (ls.length) out.push(el("h3", { text: titulo }), tabelaHtml(t, ordenar(t, ls), cols, l => abrirForm(t, l))); };
    if (tabela === "processos") {
      sub("Prazos", "prazos", D.prazos.filter(x => x.processo_id === linha.id), ["prazo_final", "_situacao", "providencia", "status"]);
      sub("Agenda", "agenda", D.agenda.filter(x => x.processo_id === linha.id), ["inicio", "tipo", "titulo", "status"]);
      sub("Protocolos", "protocolos", D.protocolos.filter(x => x.processo_id === linha.id), ["data_protocolo", "peca", "recibo"]);
      const num = soDigitos(linha.numero);
      sub("Intimações", "intimacoes", D.intimacoes.filter(x => num && soDigitos(x.numero_processo) === num), ["data_disponibilizacao", "situacao", "tipo"]);
      out.push(el("div", { class: "barra", style: "margin-top:12px" },
        el("button", { class: "btn mini", type: "button", text: "+ Prazo neste processo", onclick: () => abrirForm("prazos", null, { processo_id: linha.id, cliente_id: linha.cliente_id }) }),
        el("button", { class: "btn mini", type: "button", text: "+ Audiência", onclick: () => abrirForm("agenda", null, { tipo: "Audiência", processo_id: linha.id, cliente_id: linha.cliente_id }) }),
        el("button", { class: "btn mini", type: "button", text: "+ Protocolo", onclick: () => abrirForm("protocolos", null, { processo_id: linha.id, sistema: linha.sistema }) })));
    }
    if (tabela === "clientes") {
      sub("Processos", "processos", D.processos.filter(x => x.cliente_id === linha.id), ["numero", "area", "status"]);
      sub("Agenda e atendimentos", "agenda", D.agenda.filter(x => x.cliente_id === linha.id), ["inicio", "tipo", "titulo", "status"]);
      sub("Honorários", "honorarios", D.honorarios.filter(x => x.cliente_id === linha.id), ["vencimento", "_situacao", "descricao", "valor"]);
      out.push(el("div", { class: "barra", style: "margin-top:12px" },
        el("button", { class: "btn mini", type: "button", text: "+ Atendimento", onclick: () => abrirForm("agenda", null, { tipo: "Atendimento", cliente_id: linha.id, titulo: "Atendimento · " + linha.nome }) }),
        el("button", { class: "btn mini", type: "button", text: "+ Processo", onclick: () => abrirForm("processos", null, { cliente_id: linha.id, area: linha.area }) })));
    }
    if (tabela === "intimacoes") {
      const num = soDigitos(linha.numero_processo);
      const proc = D.processos.find(p => num && soDigitos(p.numero) === num);
      out.push(el("div", { class: "barra", style: "margin-top:12px" },
        proc ? el("span", { class: "suave pequeno", text: "Processo cadastrado: " + rotuloRef("processos", proc.id) }) : el("span", { class: "suave pequeno", text: "Processo ainda não cadastrado." }),
        el("button", { class: "btn mini", type: "button", text: "Criar prazo a partir desta intimação", onclick: () => abrirForm("prazos", null, { processo_id: proc ? proc.id : null, cliente_id: proc ? proc.cliente_id : null, data_intimacao: linha.data_disponibilizacao, origem: "DJEN", _intimacao: linha.id }) }),
        !proc ? el("button", { class: "btn mini", type: "button", text: "Cadastrar processo", onclick: () => abrirForm("processos", null, { numero: linha.numero_processo, vara: linha.orgao, tribunal: linha.tribunal }) }) : null));
    }
    return out;
  }

  function lerForm(tabela) {
    const obj = {};
    for (const c of T[tabela].campos) {
      if (c.so_leitura) continue;
      const v = $("#f-" + c.k).value.trim();
      if (c.t === "datetime") obj[c.k] = v ? new Date(v).toISOString() : null;
      else if (c.t === "number") obj[c.k] = v === "" ? null : Number(v);
      else obj[c.k] = v === "" ? null : v;
      if (c.t === "url" && obj[c.k] && !linkSeguro(obj[c.k])) throw new Error(`"${c.l}" precisa começar com https://`);
    }
    return obj;
  }

  $("#dlg-form").addEventListener("submit", async e => {
    e.preventDefault();
    if (!$("#dlg-form").reportValidity()) return;
    const { tabela, id } = atual;
    let dados;
    try { dados = lerForm(tabela); } catch (err) { $("#dlg-msg").textContent = err.message; return; }
    if (tabela === "prazos" && !id && intimacaoDoPrazo) dados.intimacao_id = intimacaoDoPrazo;
    $("#dlg-salvar").disabled = true;
    const r = id ? await sb.from(tabela).update(dados).eq("id", id).select().single()
                 : await sb.from(tabela).insert(dados).select().single();
    $("#dlg-salvar").disabled = false;
    if (r.error) { $("#dlg-msg").textContent = "Não salvou: " + traduzErro(r.error); return; }
    if (tabela === "prazos" && !id && intimacaoDoPrazo) {
      await sb.from("intimacoes").update({ situacao: "Prazo lançado" }).eq("id", intimacaoDoPrazo);
    }
    intimacaoDoPrazo = null;
    $("#dlg").close();
    avisar("Salvo.");
    await recarregar();
  });

  $("#dlg-cancelar").addEventListener("click", () => { intimacaoDoPrazo = null; $("#dlg").close(); });
  $("#dlg-apagar").addEventListener("click", async () => {
    const b = $("#dlg-apagar");
    if (b.textContent === "Apagar") { b.textContent = "Clique de novo para apagar de vez"; return; }
    const r = await sb.from(atual.tabela).delete().eq("id", atual.id);
    if (r.error) { $("#dlg-msg").textContent = "Não apagou: " + traduzErro(r.error); return; }
    $("#dlg").close(); avisar("Apagado."); await recarregar();
  });

  function traduzErro(e) {
    const m = (e && e.message) || String(e);
    if (/row-level security|permission denied|JWT/i.test(m)) return "sem permissão (faça login de novo).";
    if (/Failed to fetch|NetworkError/i.test(m)) return "sem conexão com o servidor.";
    return m;
  }

  // ---------- rotas ----------
  function rotaAtual() { const r = location.hash.replace("#", ""); return MENU.some(m => m[0] === r) ? r : "inicio"; }
  function render() {
    const r = rotaAtual();
    const novas = D.intimacoes.filter(i => i.situacao === "Nova").length;
    const vencidos = D.prazos.filter(p => p.status !== "Cumprido" && p.status !== "Cancelado" && diasAte(p.prazo_final) <= 2).length;
    $("#menu").replaceChildren(...MENU.map(([k, txt]) => {
      const n = k === "intimacoes" ? novas : k === "prazos" ? vencidos : 0;
      return el("a", { href: "#" + k, "aria-current": k === r ? "page" : null }, txt, n ? el("span", { class: "num", text: n }) : null);
    }));
    const c = $("#conteudo");
    c.replaceChildren(...(r === "inicio" ? telaInicio() : telaLista(r)));
  }
  window.addEventListener("hashchange", () => { render(); $("#conteudo").focus(); });

  async function recarregar() {
    try { await carregarTudo(); render(); }
    catch (e) { avisar("Erro ao carregar: " + traduzErro(e), true); }
  }

  // ---------- cópia de segurança ----------
  function baixarCopia() {
    const copia = { gerado_em: new Date().toISOString(), tabelas: D };
    const blob = new Blob([JSON.stringify(copia, null, 2)], { type: "application/json" });
    const a = el("a", { href: URL.createObjectURL(blob), download: `painel-jd-advocacia-${hojeISO()}.json` });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ---------- login e 2FA ----------
  let fatorCadastro = null;
  async function seguirAposLogin() {
    const { data: aal, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error) { mostrar("tela-login"); return; }
    if (aal.currentLevel === "aal2") { await entrarNoApp(); return; }
    $("#form-2fa").reset(); $("#msg-2fa").textContent = "";
    const { data: f } = await sb.auth.mfa.listFactors();
    const verificado = (f && f.totp || []).find(x => x.status === "verified");
    if (verificado) {
      fatorCadastro = null;
      $("#cadastro-2fa").hidden = true; $("#texto-2fa").hidden = false;
      $("#form-2fa").dataset.fator = verificado.id;
    } else {
      for (const x of (f && f.all || [])) if (x.status !== "verified") await sb.auth.mfa.unenroll({ factorId: x.id });
      const { data: novo, error: e2 } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "JD Advocacia " + Date.now() });
      if (e2) { $("#msg-2fa").textContent = traduzErro(e2); mostrar("tela-2fa"); return; }
      fatorCadastro = novo.id;
      $("#qr-2fa").src = novo.totp.qr_code; $("#chave-2fa").textContent = novo.totp.secret;
      $("#cadastro-2fa").hidden = false; $("#texto-2fa").hidden = true;
      $("#form-2fa").dataset.fator = novo.id;
    }
    mostrar("tela-2fa");
    $("#form-2fa input").focus();
  }

  let querNovaSenha = false;
  async function entrarNoApp() {
    if (querNovaSenha) { mostrar("tela-senha"); return; }
    mostrar("app");
    $("#conteudo").replaceChildren(el("p", { class: "suave", text: "Carregando…" }));
    await recarregar();
  }

  $("#form-login").addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target; $("#msg-login").textContent = "";
    const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.senha.value });
    f.senha.value = "";
    if (error) { $("#msg-login").textContent = /invalid/i.test(error.message) ? "E-mail ou senha incorretos." : traduzErro(error); return; }
    await seguirAposLogin();
  });

  $("#btn-esqueci").addEventListener("click", async () => {
    const email = $("#form-login").email.value.trim();
    if (!email) { $("#msg-login").textContent = "Digite seu e-mail acima e clique de novo."; return; }
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    $("#msg-login").textContent = error ? traduzErro(error) : "Se o e-mail estiver cadastrado, chega um link para criar nova senha.";
  });

  $("#form-2fa").addEventListener("submit", async e => {
    e.preventDefault();
    const codigo = e.target.codigo.value.trim();
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: e.target.dataset.fator, code: codigo });
    if (error) { $("#msg-2fa").textContent = "Código inválido ou expirado. Tente o próximo."; e.target.codigo.value = ""; return; }
    await entrarNoApp();
  });

  $("#form-senha").addEventListener("submit", async e => {
    e.preventDefault();
    const { error } = await sb.auth.updateUser({ password: e.target.senha.value });
    if (error) { $("#msg-senha").textContent = traduzErro(error); return; }
    querNovaSenha = false; e.target.reset();
    avisar("Senha alterada."); await entrarNoApp();
  });

  async function sair() {
    await sb.auth.signOut();
    Object.keys(D).forEach(k => { D[k] = []; });
    $("#conteudo").replaceChildren();
    history.replaceState(null, "", location.pathname);
    mostrar("tela-login");
  }
  document.addEventListener("click", e => {
    const a = e.target.closest("[data-acao]"); if (!a) return;
    if (a.dataset.acao === "sair") sair();
    if (a.dataset.acao === "backup") baixarCopia();
  });

  // sai sozinho depois de 30 min parado
  let ultimo = Date.now();
  ["click", "keydown", "pointermove", "scroll"].forEach(ev => document.addEventListener(ev, () => { ultimo = Date.now(); }, { passive: true }));
  setInterval(() => { if (!$("#app").hidden && Date.now() - ultimo > INATIVIDADE_MIN * 60000) { sair(); avisar("Sessão encerrada por inatividade."); } }, 30000);

  sb.auth.onAuthStateChange(ev => {
    if (ev === "PASSWORD_RECOVERY") { querNovaSenha = true; history.replaceState(null, "", location.pathname); seguirAposLogin(); }
  });

  (async () => {
    const { data } = await sb.auth.getSession();
    if (location.hash.includes("type=recovery")) return; // o evento acima cuida
    if (data.session) await seguirAposLogin(); else mostrar("tela-login");
  })();
})();
