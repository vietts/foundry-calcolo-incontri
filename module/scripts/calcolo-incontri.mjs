/**
 * Calcolo incontri — finestra per il GM: party preso dal mondo, mostri dal compendio, difficoltà 2024
 * e simulazione della giornata (quanti incontri reggono prima di cadere). Niente token in scena.
 */
import * as C from "./calcolo.mjs";
import { membriParty, schedaPg, num } from "./pg.mjs";
import { apriForgia, registraForgia } from "./forgia-app.mjs";

const ID = "calcolo-incontri";
const PIANO_VUOTO = () => ({
  incontri: [{ id: foundry.utils.randomID(), nome: "Incontro 1", mostri: [], riposoBreve: false }],
  esclusi: [], ritocchi: {}, opz: { efficacia: 1, letalita: 1, pfPieni: true }, attivo: null
});

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ICONA = "icons/svg/mystery-man.svg";
/** Prima immagine usabile in un <img>: niente vuoti, niente token «a caso» con l'asterisco. */
const immagine = (...src) => src.find(x => typeof x === "string" && x && !x.includes("*")) ?? ICONA;
const fmt = n => Math.round(n).toLocaleString("it-IT");

/* ---------------- Mostri ---------------- */

let INDICE = null;
const fontePack = () => game.packs.get(game.settings.get(ID, "fonte"));

/** Una sola fonte: il compendio scelto (di default i Mostri di faglia-it) + i PNG del mondo che non ne sono copie. */
async function indiceMostri() {
  if (INDICE) return INDICE;
  const voci = [];
  const pack = fontePack();
  if (pack) {
    const idx = await pack.getIndex({ fields: ["type", "system.details.cr", "flags.faglia-it.name_en"] });
    for (const e of idx) if (e.type === "npc") voci.push({ uuid: e.uuid, nome: e.name, gs: C.gsNumero(foundry.utils.getProperty(e, "system.details.cr")), fonte: pack.title, img: immagine(e.img) });
  } else ui.notifications.warn(`Calcolo incontri: compendio «${game.settings.get(ID, "fonte")}» non trovato.`);
  const daFonte = a => pack && (a._stats?.compendiumSource ?? "").startsWith(`Compendium.${pack.collection}.`);
  for (const a of game.actors.filter(a => a.type === "npc" && !daFonte(a)))
    voci.push({ uuid: a.uuid, nome: a.name, gs: C.gsNumero(a.system.details?.cr), fonte: "Mondo", img: immagine(a.img, a.prototypeToken?.texture?.src) });
  voci.sort((a, b) => (a.fonte === "Mondo") - (b.fonte === "Mondo") || a.nome.localeCompare(b.nome, "it"));
  return (INDICE = voci);
}

/** Un mostro trascinato da un altro compendio viene ricondotto alla fonte unica (stesso id, nome inglese o nome). */
async function riconduci(uuid) {
  const pack = fontePack();
  if (!pack || !uuid.startsWith("Compendium.") || uuid.startsWith(`Compendium.${pack.collection}.`)) return uuid;
  const id = uuid.split(".").pop();
  const idx = await pack.getIndex({ fields: ["flags.faglia-it.name_en"] });
  if (idx.get(id)) return `Compendium.${pack.collection}.Actor.${id}`;
  const d = await fromUuid(uuid);
  const nome = d?.name?.toLowerCase();
  const chiave = "mm" + (d?.name ?? "").replace(/[^A-Za-z]/g, "");
  const trovato = idx.find(e => e.name.toLowerCase() === nome
    || foundry.utils.getProperty(e, "flags.faglia-it.name_en")?.toLowerCase() === nome
    || e._id === chiave.padEnd(16, "0").slice(0, 16));
  if (trovato) { ui.notifications.info(`«${d.name}» → «${trovato.name}» dal compendio ${pack.title}.`); return trovato.uuid; }
  ui.notifications.warn(`«${d?.name}» non è nel compendio ${pack.title}: lo uso da ${uuid.split(".").slice(1, 3).join(".")}.`);
  return uuid;
}

async function datiMostro(uuid) {
  const d = await fromUuid(uuid);
  if (!d || d.documentName !== "Actor") return null;
  const s = d.system;
  return {
    uuid, nome: d.name, img: immagine(d.prototypeToken?.texture?.src, d.img),
    gs: C.gsNumero(s.details?.cr) ?? 0,
    pf: Math.max(1, num(s.attributes?.hp?.max, 1)),
    ca: num(s.attributes?.ac?.value ?? s.attributes?.ac?.flat, 12),
    n: 1
  };
}

const espandi = mostri => mostri.flatMap(m => {
  const base = C.statMostroPerGs(m.gs);
  return Array.from({ length: Math.max(0, m.n) }, () => ({ nome: m.nome, pf: m.pf, ca: m.ca, danni: m.danni ?? base.danni, attacco: m.attacco ?? base.attacco }));
});

/* ---------------- Finestra ---------------- */

const { ApplicationV2 } = foundry.applications.api;

/** Il piano com'è salvato nel mondo, completo. Una copia: modificarla non cambia niente finché non si salva. */
const pianoSalvato = () => foundry.utils.mergeObject(PIANO_VUOTO(), foundry.utils.deepClone(game.settings.get(ID, "piano") ?? {}), { inplace: false });

class CalcoloIncontri extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: ID,
    classes: [ID],
    window: { title: "Calcolo incontri", icon: "fa-solid fa-scale-balanced", resizable: true },
    position: { width: 1120, height: 780 }
  };

  piano = pianoSalvato();
  cerca = "";
  filtroGs = "";
  ripetizioni = {};

  imgMostro(m) {
    const a = m.mondo ? fromUuidSync(m.mondo) : null;
    return a ? immagine(a.prototypeToken?.texture?.src, a.img) : immagine(m.img);
  }

  get attivo() {
    return this.piano.incontri.find(i => i.id === this.piano.attivo) ?? this.piano.incontri.at(-1);
  }

  salva() {
    clearTimeout(this._t);
    this._t = setTimeout(() => { this._t = null; game.settings.set(ID, "piano", this.piano); }, 400);
  }

  /**
   * Il piano salvato è cambiato: la finestra lo prende, a meno che sia il suo stesso salvataggio che torna indietro.
   * Il piano si modifica anche da fuori (un altro GM, il companion sul telefono): una finestra con una copia vecchia
   * ci salverebbe sopra. Una modifica fatta qui e non ancora salvata (i 400 ms sopra) vince: sta per essere scritta.
   */
  allinea() {
    if (this._t) return;
    const salvato = pianoSalvato();
    if (JSON.stringify(salvato) === JSON.stringify(this.piano)) return;
    this.piano = salvato;
    this.ripetizioni = {};
    if (this.rendered) this.render();
  }

  gruppo() {
    const { party, attori } = membriParty();
    const tutti = attori.map(a => schedaPg(a, this.piano.ritocchi[a.id], this.piano.opz.pfPieni));
    return { party, tutti, inGioco: tutti.filter(p => !this.piano.esclusi.includes(p.id)) };
  }

  async _renderHTML() {
    const { party, tutti, inGioco } = this.gruppo();
    const livelli = inGioco.map(p => p.livello);
    const opz = this.piano.opz;
    const sim = C.giornata(inGioco, this.piano.incontri.map(i => ({ ...i, mostri: espandi(i.mostri) })), opz);
    const xpGiornata = this.piano.incontri.reduce((s, i) => s + i.mostri.reduce((t, m) => t + C.xpPerGs(m.gs) * m.n, 0), 0);
    const budget2014 = livelli.reduce((s, l) => s + (C.GIORNATA_2014[l] ?? 0), 0);
    const sogliePg = [0, 1, 2].map(k => livelli.reduce((s, l) => s + C.BUDGET_2024[l][k], 0));

    const righePg = tutti.map(p => {
      const fuori = this.piano.esclusi.includes(p.id);
      const rit = this.piano.ritocchi[p.id] ?? {};
      const campo = (k, v, stima, passo = 0.5) => `<input type="number" step="${passo}" data-ritocco="${k}" data-pg="${p.id}" value="${v}" class="${rit[k] != null ? "ritoccato" : ""}" title="Stima: ${stima}. Svuota per tornare alla stima.">`;
      return `<tr class="${fuori ? "fuori" : ""}">
        <td><input type="checkbox" data-includi="${p.id}" ${fuori ? "" : "checked"}></td>
        <td class="nome"><img src="${esc(immagine(p.img))}"> ${esc(p.nome)}</td>
        <td>${p.livello}</td><td>${p.pfMax}</td><td>${p.ca}</td>
        <td>${campo("danni", p.danni, p.stima.danni)}</td><td>${campo("attacco", p.attacco, p.stima.attacco, 1)}</td>
        <td>${campo("cure", p.cure, p.stima.cure, 1)}</td><td>${p.dadiVita.n}×${p.dadiVita.media.toFixed(1)}</td></tr>`;
    }).join("");

    const schede = this.piano.incontri.map((inc, i) => {
      const xp = inc.mostri.reduce((s, m) => s + C.xpPerGs(m.gs) * m.n, 0);
      const diff = C.difficolta(xp, livelli);
      const e = sim.esiti[i];
      const rip = this.ripetizioni[inc.id];
      let esito = `<span class="esito grigio">non arrivano fin qui</span>`;
      if (e?.vuoto) esito = `<span class="esito grigio">nessun mostro</span>`;
      else if (e) {
        const etichetta = { verde: "tranquillo", giallo: "costoso", rosso: "rischio morti", morte: e.stallo ? "stallo" : "cadono qui" }[e.rischio];
        esito = `<span class="esito ${e.rischio}">${etichetta}</span>
          <span class="dett">${e.round} round · −${fmt(e.danni)} PF · a fine scontro ${fmt(e.pfFine)}/${fmt(sim.pfMaxTot)}${e.dvUsati ? ` · ${e.dvUsati} dadi vita` : ""}${e.cureUsate ? ` · cure ${fmt(e.cureUsate)}` : ""}</span>`;
      }
      const righe = inc.mostri.map((m, j) => `<li>
          <img src="${esc(this.imgMostro(m))}"><span class="nome" title="${esc(m.uuid)}">${esc(m.nome)}</span>
          <span class="gs">GS ${C.gsTesto(m.gs)}</span><span>PF ${m.pf}</span><span>CA ${m.ca}</span>
          <span class="qta"><button data-azione="meno" data-i="${i}" data-j="${j}">−</button><b>${m.n}</b><button data-azione="piu" data-i="${i}" data-j="${j}">+</button></span>
          <button class="via" data-azione="modifica" data-i="${i}" data-j="${j}" title="Ritratto e token: apre la copia nel mondo (Incontri › Mostri)"><i class="fa-solid fa-pen"></i></button>
          <button class="via" data-azione="toglimostro" data-i="${i}" data-j="${j}" title="Togli">✕</button></li>`).join("");
      return `<section class="incontro ${inc.id === this.attivo?.id ? "attivo" : ""}" data-incontro="${inc.id}">
        <header>
          <input class="nome-inc" data-nome="${i}" value="${esc(inc.nome)}">
          <span class="diff ${diff.chiave}">${diff.nome}</span><span class="xp">${fmt(xp)} XP</span>
          <span class="spazio"></span>
          <button data-azione="su" data-i="${i}" title="Su">▲</button><button data-azione="giu" data-i="${i}" title="Giù">▼</button>
          <button data-azione="duplica" data-i="${i}" title="Duplica">⧉</button><button data-azione="togliinc" data-i="${i}" title="Elimina">✕</button>
        </header>
        <div class="esito-riga">${esito}</div>
        <ul class="mostri">${righe || `<li class="vuoto">Trascina qui un mostro (dal compendio o dalla barra Attori) o cercalo a destra.</li>`}</ul>
        <footer>
          <label><input type="checkbox" data-riposo="${i}" ${inc.riposoBreve ? "checked" : ""}> riposo breve dopo</label>
          <span class="spazio"></span>
          <button data-azione="ripeti" data-i="${i}" ${inc.mostri.length ? "" : "disabled"}>Quante volte di fila lo reggono?</button>
          <button data-azione="crea" data-i="${i}" ${inc.mostri.length ? "" : "disabled"} title="Crea (o aggiorna) l'attore Incontro di dnd5e nella cartella «Incontri»"><i class="fa-solid fa-dragon"></i> ${game.actors.get(inc.attore) ? "Aggiorna incontro" : "Crea incontro"}</button>
          ${game.actors.get(inc.attore) ? `<button data-azione="apri" data-i="${i}" title="Apri la scheda dell'incontro"><i class="fa-solid fa-up-right-from-square"></i></button>` : ""}
          <button data-azione="scena" data-i="${i}" ${inc.mostri.length && canvas?.scene ? "" : "disabled"} title="Metti i mostri nella scena aperta (e nel combat tracker, come da impostazioni di dnd5e)"><i class="fa-solid fa-chess-knight"></i> In scena</button>
          ${rip ? `<span class="rip">${rip}</span>` : ""}
        </footer></section>`;
    }).join("");

    // Barra della giornata
    const segmenti = this.piano.incontri.map((inc, i) => {
      const e = sim.esiti[i];
      const q = e && !e.vuoto ? Math.max(0, e.pfFine / sim.pfMaxTot) : null;
      return `<div class="seg ${e?.rischio ?? "grigio"}" title="${esc(inc.nome)}"><div class="pieno" style="height:${q == null ? 0 : Math.round(q * 100)}%"></div><span>${i + 1}</span></div>`;
    }).join("");
    const caduto = sim.caduti != null ? this.piano.incontri[sim.caduti] : null;
    const verdetto = !inGioco.length ? "Nessun personaggio nel gruppo."
      : caduto ? `💀 Il gruppo cade all'incontro ${sim.caduti + 1} — <b>${esc(caduto.nome)}</b>.`
      : `Arrivano in fondo con <b>${fmt(sim.pfFinali)}/${fmt(sim.pfMaxTot)} PF</b> (${Math.round(sim.pfFinali / Math.max(1, sim.pfMaxTot) * 100)}%), cure rimaste ${fmt(sim.cureRimaste)} PF, dadi vita rimasti ${sim.dvRimasti}.`;

    return `
      <div class="ci-alto">
        <details class="gruppo" ${this._gruppoAperto === false ? "" : "open"}>
          <summary>Gruppo: ${esc(party?.name ?? "personaggi dei giocatori")} — ${inGioco.length} PG, livelli ${livelli.join(", ") || "—"} ·
            soglie 2024 <span class="diff bassa">Bassa ${fmt(sogliePg[0])}</span> <span class="diff moderata">Moderata ${fmt(sogliePg[1])}</span> <span class="diff alta">Alta ${fmt(sogliePg[2])}</span></summary>
          <table><thead><tr><th></th><th>PG</th><th>Liv</th><th>PF</th><th>CA</th><th title="Danni medi per round se tutto va a segno">Danni/round</th><th>Attacco</th><th title="PF di cure magiche nella giornata (Imposizione delle mani, incantesimi)">Cure</th><th>Dadi vita</th></tr></thead>
          <tbody>${righePg}</tbody></table>
          <div class="opz">
            <label>Efficacia del gruppo <input type="range" min="0.5" max="1.5" step="0.05" data-opz="efficacia" value="${opz.efficacia}"> <b>${Math.round(opz.efficacia * 100)}%</b></label>
            <label>Letalità dei mostri <input type="range" min="0.5" max="1.5" step="0.05" data-opz="letalita" value="${opz.letalita}"> <b>${Math.round(opz.letalita * 100)}%</b></label>
            <label><input type="checkbox" data-opz="pfPieni" ${opz.pfPieni ? "checked" : ""}> parti a PF pieni (inizio giornata), altrimenti PF attuali</label>
          </div>
        </details>
      </div>
      <div class="ci-corpo">
        <div class="colonna-incontri">
          <div class="giornata">
            <div class="barra">${segmenti}</div>
            <div class="verdetto">${verdetto}<br><small>XP della giornata ${fmt(xpGiornata)} · riferimento DMG 2014 per una giornata intera: ${fmt(budget2014)} XP</small></div>
          </div>
          ${schede}
          <div class="azioni"><button data-azione="nuovo"><i class="fa-solid fa-plus"></i> Nuovo incontro</button>
          <button data-azione="svuota"><i class="fa-solid fa-broom"></i> Ricomincia la giornata</button></div>
        </div>
        <aside class="cerca">
          <div class="filtri"><input type="search" placeholder="Cerca un mostro…" value="${esc(this.cerca)}" data-cerca>
            <select data-filtrogs title="GS"><option value="">GS</option>${["0", "1/8", "1/4", "1/2", ...Array.from({ length: 30 }, (_, k) => String(k + 1))].map(g => `<option ${this.filtroGs === g ? "selected" : ""}>${g}</option>`).join("")}</select></div>
          <div class="aggiungi-a">Si aggiunge a: <b>${esc(this.attivo?.nome ?? "—")}</b> (clic su un incontro per sceglierlo)</div>
          <ul class="risultati"></ul>
        </aside>
      </div>`;
  }

  _replaceHTML(result, content) {
    content.innerHTML = result;
    this.aggiornaRisultati();
  }

  async aggiornaRisultati() {
    const ul = this.element?.querySelector(".risultati");
    if (!ul) return;
    const voci = await indiceMostri();
    const q = this.cerca.trim().toLowerCase();
    const gs = this.filtroGs ? C.gsNumero(this.filtroGs) : null;
    const trovati = voci.filter(v => (!q || v.nome.toLowerCase().includes(q)) && (gs == null || v.gs === gs)).slice(0, 60);
    ul.innerHTML = trovati.map(v => `<li data-aggiungi="${esc(v.uuid)}" draggable="true" title="${esc(v.fonte)}">
      <img src="${esc(v.img)}"><span class="nome">${esc(v.nome)}</span><span class="gs">GS ${C.gsTesto(v.gs)}</span><span class="fonte">${esc(v.fonte)}</span></li>`).join("")
      || `<li class="vuoto">${q || gs != null ? "Nessun mostro trovato." : "Scrivi un nome o scegli un GS."}</li>`;
  }

  async aggiungi(uuid, incontroId) {
    uuid = await riconduci(uuid);
    const inc = this.piano.incontri.find(i => i.id === incontroId) ?? this.attivo;
    if (!inc) return;
    const gia = inc.mostri.find(m => m.uuid === uuid);
    if (gia) gia.n++;
    else {
      const m = await datiMostro(uuid);
      if (!m) return ui.notifications.warn("Calcolo incontri: si possono aggiungere solo attori.");
      inc.mostri.push(m);
    }
    this.piano.attivo = inc.id;
    delete this.ripetizioni[inc.id];
    this.salva(); this.render();
  }

  /** Crea o aggiorna l'attore «encounter» di dnd5e (membri = UUID del compendio, li importa lui quando si piazzano). */
  /** Cartelle «Incontri» e «Incontri/Mostri» (le copie dei mostri, una per mostro, condivise fra gli incontri). */
  async cartelle() {
    let inc = game.folders.find(f => f.type === "Actor" && f.name === "Incontri" && !f.folder);
    inc ??= await Folder.create({ name: "Incontri", type: "Actor", color: "#8b1e1e", sorting: "m" });
    let mostri = game.folders.find(f => f.type === "Actor" && f.name === "Mostri" && f.folder?.id === inc.id);
    mostri ??= await Folder.create({ name: "Mostri", type: "Actor", folder: inc.id, sorting: "a" });
    return { inc, mostri };
  }

  /** La copia nel mondo di un mostro (la importa dal compendio la prima volta, poi riusa sempre quella). */
  async copiaNelMondo(m) {
    const { mostri } = await this.cartelle();
    const a = await dnd5e.documents.Actor5e.fetchExisting(m.uuid, { folderId: mostri.id });
    if (a.pack == null && !a.getFlag("dnd5e", "isAutoImported") && (a._stats?.compendiumSource === m.uuid)) await a.setFlag("dnd5e", "isAutoImported", true);
    m.mondo = a.uuid;
    return a;
  }

  /** Crea o aggiorna l'attore «encounter» di dnd5e. I membri sono le copie nel mondo: ritratti e token si cambiano prima di piazzarli. */
  async creaIncontro(inc, { inScena = false } = {}) {
    if (!inc?.mostri.length) return;
    const { inc: cartella } = await this.cartelle();
    const members = [];
    for (const m of inc.mostri.filter(m => m.n > 0)) {
      const a = await this.copiaNelMondo(m);
      members.push({ uuid: a.uuid, quantity: { value: m.n } });
    }
    const dati = { name: inc.nome, "system.members": members };
    let attore = game.actors.get(inc.attore);
    if (attore) await attore.update(dati);
    else {
      attore = await Actor.create({ name: inc.nome, type: "encounter", folder: cartella.id, img: immagine(inc.mostri[0]?.img), system: { members } });
      inc.attore = attore.id;
    }
    this.salva();
    if (inScena) {
      if (!canvas?.scene) return ui.notifications.warn("Apri prima una scena.");
      this.minimize?.();
      try { await attore.system.placeMembers(); } finally { this.maximize?.(); }
    } else ui.notifications.info(`Incontro «${attore.name}» pronto: i mostri sono in Incontri › Mostri, puoi cambiarne ritratto e token.`);
    this.render();
  }

  /** Apre la scheda della copia nel mondo (la crea se serve) per cambiare ritratto e token. */
  async modificaMostro(m) {
    const a = await this.copiaNelMondo(m);
    this.salva();
    a.sheet.render(true);
    this.render();
  }

  _onRender(context, options) {
    if (this._legato === this.element) return;   // una volta per elemento (si ricrea a ogni riapertura)
    this._legato = this.element;
    const el = this.element;
    el.addEventListener("click", ev => this.#clic(ev));
    el.addEventListener("change", ev => this.#cambio(ev));
    el.addEventListener("input", ev => {
      if (ev.target.matches("[data-cerca]")) { this.cerca = ev.target.value; this.aggiornaRisultati(); }
    });
    el.addEventListener("toggle", ev => { if (ev.target.matches("details.gruppo")) this._gruppoAperto = ev.target.open; }, true);
    el.addEventListener("dragstart", ev => {
      const li = ev.target.closest?.("[data-aggiungi]");
      if (li) ev.dataTransfer.setData("text/plain", JSON.stringify({ type: "Actor", uuid: li.dataset.aggiungi }));
    });
    el.addEventListener("dragover", ev => ev.preventDefault());
    el.addEventListener("drop", ev => {
      ev.preventDefault();
      let data; try { data = JSON.parse(ev.dataTransfer.getData("text/plain")); } catch { return; }
      if (data?.type !== "Actor" || !data.uuid) return;
      const sez = ev.target.closest("[data-incontro]");
      this.aggiungi(data.uuid, sez?.dataset.incontro);
    });
  }

  #clic(ev) {
    const t = ev.target;
    const li = t.closest("[data-aggiungi]");
    if (li) return this.aggiungi(li.dataset.aggiungi);
    const b = t.closest("button[data-azione]");
    const sez = t.closest("[data-incontro]");
    if (!b) {
      if (sez && sez.dataset.incontro !== this.piano.attivo && !t.closest("input,label,select,button,summary")) { this.piano.attivo = sez.dataset.incontro; this.salva(); this.render(); }
      return;
    }
    const i = num(b.dataset.i), j = num(b.dataset.j);
    const L = this.piano.incontri, inc = L[i];
    switch (b.dataset.azione) {
      case "piu": inc.mostri[j].n++; break;
      case "meno": inc.mostri[j].n = Math.max(0, inc.mostri[j].n - 1); if (!inc.mostri[j].n) inc.mostri.splice(j, 1); break;
      case "toglimostro": inc.mostri.splice(j, 1); break;
      case "su": if (i > 0) [L[i - 1], L[i]] = [L[i], L[i - 1]]; break;
      case "giu": if (i < L.length - 1) [L[i + 1], L[i]] = [L[i], L[i + 1]]; break;
      case "duplica": { const c = foundry.utils.deepClone(inc); c.id = foundry.utils.randomID(); c.nome += " (copia)"; delete c.attore; L.splice(i + 1, 0, c); this.piano.attivo = c.id; break; }
      case "togliinc": L.splice(i, 1); if (!L.length) L.push(PIANO_VUOTO().incontri[0]); break;
      case "nuovo": { const n = { id: foundry.utils.randomID(), nome: `Incontro ${L.length + 1}`, mostri: [], riposoBreve: false }; L.push(n); this.piano.attivo = n.id; break; }
      case "svuota": this.piano.incontri = PIANO_VUOTO().incontri; this.piano.attivo = null; this.ripetizioni = {}; break;
      case "crea": return this.creaIncontro(inc);
      case "modifica": return this.modificaMostro(inc.mostri[j]);
      case "apri": return game.actors.get(inc.attore)?.sheet.render(true);
      case "scena": return this.creaIncontro(inc, { inScena: true });
      case "ripeti": {
        const { inGioco } = this.gruppo();
        const mostri = espandi(inc.mostri);
        const a = C.quantiNeReggono(inGioco, mostri, { ...this.piano.opz, riposoBreve: false });
        const r = C.quantiNeReggono(inGioco, mostri, { ...this.piano.opz, riposoBreve: true });
        const dici = q => (q.n >= q.max ? `${q.max}+` : `${q.n}`);
        this.ripetizioni[inc.id] = `senza riposi: <b>${dici(a)}</b> · con riposo breve dopo ognuno: <b>${dici(r)}</b>`;
        return this.render();
      }
      default: return;
    }
    if (b.dataset.azione !== "ripeti" && inc) delete this.ripetizioni[inc.id];
    this.salva(); this.render();
  }

  #cambio(ev) {
    const t = ev.target, d = t.dataset;
    if (d.includi) {
      const s = new Set(this.piano.esclusi);
      t.checked ? s.delete(d.includi) : s.add(d.includi);
      this.piano.esclusi = [...s];
    } else if (d.ritocco) {
      const r = (this.piano.ritocchi[d.pg] ??= {});
      if (t.value === "") delete r[d.ritocco]; else r[d.ritocco] = num(t.value);
    } else if (d.opz) {
      this.piano.opz[d.opz] = t.type === "checkbox" ? t.checked : num(t.value, 1);
    } else if (d.riposo != null) {
      this.piano.incontri[num(d.riposo)].riposoBreve = t.checked;
    } else if (d.nome != null) {
      this.piano.incontri[num(d.nome)].nome = t.value;
    } else if (t.matches("[data-filtrogs]")) {
      this.filtroGs = t.value; return this.aggiornaRisultati();
    } else return;
    this.ripetizioni = {};
    this.salva(); this.render();
  }
}

/* ---------------- Avvio ---------------- */

let finestra = null;
function apri() {
  if (!game.user.isGM) return ui.notifications.warn("Calcolo incontri è solo per il GM.");
  finestra ??= new CalcoloIncontri();
  finestra.render({ force: true });
  return finestra;
}

function registra() {
  registraForgia();
  if (game.settings.settings.has(`${ID}.fonte`)) return;
  game.settings.register(ID, "piano", { scope: "world", config: false, type: Object, default: PIANO_VUOTO(), onChange: () => finestra?.allinea() });
  game.settings.register(ID, "fonte", {
    name: "Compendio dei mostri", hint: "L'unica fonte dei mostri per la ricerca e per gli incontri (id del compendio). Quelli trascinati da altri compendi vengono ricondotti a questo per nome.",
    scope: "world", config: true, type: String, default: "faglia-it.mostri", onChange: () => { INDICE = null; }
  });
}

function bottone(app, html, { classe = "calcolo-incontri-apri", icona = "fa-scale-balanced", testo = "Calcolo incontri", azione = apri } = {}) {
  if (!game.user.isGM) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root || root.querySelector(`.${classe}`)) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = classe;
  b.innerHTML = `<i class="fa-solid ${icona}"></i> ${testo}`;
  b.addEventListener("click", azione);
  const dove = root.querySelector(".header-actions") ?? root.querySelector(".directory-header") ?? root;
  dove.append(b);
}
const bottoneForgia = (app, html) => bottone(app, html, { classe: "forgia-oggetti-apri", icona: "fa-hammer", testo: "Forgia oggetti", azione: apriForgia });

Hooks.once("init", registra);
Hooks.on("renderActorDirectory", (app, html) => { bottone(app, html); bottoneForgia(app, html); });
Hooks.on("renderItemDirectory", bottoneForgia);
Hooks.on("createActor", () => { INDICE = null; });
// ritratto o token cambiati su una copia: la finestra si aggiorna
Hooks.on("updateActor", a => {
  if (finestra?.rendered && finestra.piano.incontri.some(i => i.mostri.some(m => m.mondo === a.uuid))) finestra.render();
});
Hooks.once("ready", () => { game.modules.get(ID).api = { apri, forgia: apriForgia, calcolo: C }; });

// Caricato a mano dalla console a partita avviata (prova senza riavvio)
if (globalThis.game?.ready) {
  registra();
  const mod = game.modules.get(ID);
  if (mod) mod.api = { apri, forgia: apriForgia, calcolo: C };
  globalThis.calcoloIncontri = { apri, forgia: apriForgia, calcolo: C };
  if (!document.querySelector(`link[href*="${ID}.css"]`)) document.head.insertAdjacentHTML("beforeend", `<link rel="stylesheet" href="modules/${ID}/styles/${ID}.css">`);
  ui.actors?.render(); ui.items?.render();
}
