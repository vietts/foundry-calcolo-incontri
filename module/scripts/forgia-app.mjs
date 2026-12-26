/**
 * Forgia oggetti — finestra per il GM: compone un oggetto magico homebrew, lo misura su un PG del gruppo
 * (incontro bilanciato, livello equivalente, fascia della Guida, fuori livello) e lo crea come Item dnd5e.
 * I conti stanno in forgia.mjs; qui solo interfaccia, compendi e creazione.
 */
import * as F from "./forgia.mjs";
import { membriParty, schedaPg, num } from "./pg.mjs";

const ID = "calcolo-incontri";
const PACK_BASE = "faglia-it.equipment24";
const PACK_INCANTESIMI = "faglia-it.spells";
const ICONA = "icons/svg/item-bag.svg";
const ARMATURE = ["light", "medium", "heavy", "shield"];

const BOZZA_VUOTA = () => ({
  oggetto: { nome: "", tipo: "altro", baseUuid: "", baseNome: "", rarita: "uncommon", sintonia: false, img: "", descrizione: "", proprieta: [] },
  pg: null, colpi: null
});
const NOMI_RARITA = { common: "Comune", uncommon: "Non comune", rare: "Rara", veryRare: "Molto rara", legendary: "Leggendaria", artifact: "Artefatto" };
const PROPRIETA_NUOVE = {
  bonusArma: { n: 1 }, danniExtra: { dadi: "1d6", tipoDanno: "fire" }, bonusCa: { n: 1 }, pfMax: { n: 5 },
  resistenza: { tipoDanno: "fire" }, caricheCura: { cariche: 3, formula: "2d4+2" },
  incantesimo: { cariche: 3, incantesimo: { uuid: "", nome: "", livello: 1, danniMedi: 0 } },
  bonusTs: { n: 1 }, vantaggio: { testo: "" }, immunitaCondizione: { condizione: "frightened" }, velocita: { n: 3 }, volo: { n: 9 }
};

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dec = (n, d = 1) => Number(n).toLocaleString("it-IT", { maximumFractionDigits: d });
const perc = q => `${Math.round(q * 100)}%`;
const opzioni = (mappa, scelto) => Object.entries(mappa).map(([k, v]) => `<option value="${k}" ${k === scelto ? "selected" : ""}>${esc(v)}</option>`).join("");

/* ---------------- Indici dai compendi (una volta per sessione) ---------------- */

let INDICE_ICONE = null, INDICE_BASI = null, INDICE_INCANTESIMI = null;

async function indiceIcone() {
  if (INDICE_ICONE) return INDICE_ICONE;
  const visti = new Set(), out = [];
  for (const pack of game.packs.filter(p => p.documentName === "Item")) {
    let idx; try { idx = await pack.getIndex({ fields: ["img"] }); } catch { continue; }
    for (const e of idx) {
      if (!e.img || e.img === ICONA || e.img.includes("*") || visti.has(e.img)) continue;
      visti.add(e.img); out.push({ nome: e.name.toLowerCase(), img: e.img, titolo: e.name });
    }
  }
  return (INDICE_ICONE = out);
}

async function indiceBasi() {
  if (INDICE_BASI) return INDICE_BASI;
  const pack = game.packs.get(PACK_BASE);
  if (!pack) return (INDICE_BASI = []);
  const idx = await pack.getIndex({ fields: ["type", "system.type.value", "system.type.baseItem", "system.rarity", "system.properties", "img"] });
  const visti = new Set();
  // Solo oggetti comuni veri: niente modelli magici («Arma +1, +2 o +3»), armi naturali, colpo senza armi, doppioni.
  INDICE_BASI = [...idx].filter(e => {
    const sys = e.system ?? {};
    if (sys.rarity || [...(sys.properties ?? [])].includes("mgc")) return false;
    if (e.type === "weapon") { if (sys.type?.value === "natural" || /senz[ae] armi/i.test(e.name) || sys.type?.baseItem === "unarmed") return false; }
    else if (!(e.type === "equipment" && ARMATURE.includes(sys.type?.value))) return false;
    const k = e.name.toLowerCase();
    if (visti.has(k)) return false;
    visti.add(k); return true;
  }).map(e => ({ uuid: e.uuid, nome: e.name, tipo: e.type === "weapon" ? "arma" : "armatura", img: e.img }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "it"));
  return INDICE_BASI;
}

async function indiceIncantesimi() {
  if (INDICE_INCANTESIMI) return INDICE_INCANTESIMI;
  const pack = game.packs.get(PACK_INCANTESIMI);
  if (!pack) return (INDICE_INCANTESIMI = []);
  const idx = await pack.getIndex({ fields: ["system.level"] });
  INDICE_INCANTESIMI = [...idx].map(e => ({ uuid: e.uuid, nome: e.name, livello: num(e.system?.level, 0) })).sort((a, b) => a.nome.localeCompare(b.nome, "it"));
  return INDICE_INCANTESIMI;
}

/** Danni medi di un incantesimo al suo livello base: la prima attività con danni. */
async function danniIncantesimo(uuid) {
  const sp = await fromUuid(uuid);
  for (const a of sp?.system?.activities ?? []) {
    const parti = a.damage?.parts ?? [];
    if (!parti.length) continue;
    return parti.reduce((s, p) => s + (p.custom?.enabled ? F.mediaDadi(p.custom.formula) : F.mediaDadi(`${p.number ?? 0}d${p.denomination ?? 0}${p.bonus ? `+${p.bonus}` : ""}`)), 0);
  }
  return 0;
}

/* ---------------- Finestra ---------------- */

const { ApplicationV2 } = foundry.applications.api;

class ForgiaOggetti extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "forgia-oggetti",
    classes: [ID, "forgia-oggetti"],
    window: { title: "Forgia oggetti", icon: "fa-solid fa-hammer", resizable: true },
    position: { width: 980, height: 760 }
  };

  bozza = foundry.utils.mergeObject(BOZZA_VUOTA(), game.settings.get(ID, "forgia") ?? {}, { inplace: false });
  cercaIcona = "";
  iconeAperte = false;
  dettagliAperti = false;

  salva() {
    clearTimeout(this._t);
    this._t = setTimeout(() => game.settings.set(ID, "forgia", this.bozza), 400);
  }

  /** Tutti i PG del party (si può provare l'oggetto su chiunque) e il gruppo della simulazione: quello di Calcolo incontri
   * (esclusi e ritocchi compresi), a PF pieni, più il PG scelto se lì è escluso. */
  gruppo() {
    const piano = game.settings.get(ID, "piano") ?? {};
    const { attori } = membriParty();
    const tutti = attori.map(a => schedaPg(a, piano.ritocchi?.[a.id] ?? {}, true));
    const pg = tutti.find(p => p.id === this.bozza.pg) ?? tutti[0];
    const sim = tutti.filter(p => p === pg || !(piano.esclusi ?? []).includes(p.id));
    return { tutti, pg, sim };
  }

  rigaProprieta(p, i) {
    const n = (k, v, passo = 1, titolo = "") => `<input type="number" step="${passo}" data-p="${i}" data-k="${k}" value="${esc(v)}" title="${esc(titolo)}">`;
    const t = (k, v, segnaposto = "") => `<input type="text" data-p="${i}" data-k="${k}" value="${esc(v)}" placeholder="${esc(segnaposto)}">`;
    const danno = `<select data-p="${i}" data-k="tipoDanno">${opzioni(F.NOMI_DANNO, p.tipoDanno)}</select>`;
    let campi = "";
    switch (p.tipo) {
      case "bonusArma": case "bonusCa": case "bonusTs": campi = `+${n("n", p.n)}`; break;
      case "pfMax": campi = `+${n("n", p.n)} PF`; break;
      case "velocita": case "volo": campi = `${n("n", p.n, 1.5)} m`; break;
      case "danniExtra": campi = `${t("dadi", p.dadi, "1d6")} ${danno}`; break;
      case "resistenza": campi = danno; break;
      case "caricheCura": campi = `${n("cariche", p.cariche)} cariche, ${t("formula", p.formula, "2d4+2")} PF`; break;
      case "incantesimo": campi = `${n("cariche", p.cariche)} cariche, <input type="text" list="forgia-incantesimi" data-p="${i}" data-k="incantesimo" value="${esc(p.incantesimo?.nome)}" placeholder="Nome dell'incantesimo">
        <small>${p.incantesimo?.uuid ? `${p.incantesimo.livello}° livello · ${p.incantesimo.danniMedi ? `${dec(p.incantesimo.danniMedi)} danni medi` : "nessun danno"}` : "scegli dall'elenco del compendio"}</small>`; break;
      case "immunitaCondizione": campi = `<select data-p="${i}" data-k="condizione">${opzioni(F.NOMI_CONDIZIONE, p.condizione)}</select>`; break;
      case "vantaggio": campi = t("testo", p.testo, "alle prove di Furtività"); break;
    }
    const simulata = F.PROPRIETA[p.tipo]?.simulata;
    return `<li><b>${esc(F.PROPRIETA[p.tipo]?.etichetta ?? p.tipo)}</b> ${campi}${simulata ? "" : ` <small class="ns" title="Va sulla scheda ma non entra nei numeri della prova">solo scheda</small>`}
      <button type="button" class="via" data-azione="togli" data-i="${i}" title="Togli"><i class="fa-solid fa-xmark"></i></button></li>`;
  }

  risultati(gruppo, pg) {
    const o = this.bozza.oggetto;
    if (!pg) return `<p class="vuoto">Nessun PG nel gruppo: serve un party o dei personaggi dei giocatori.</p>`;
    const colpi = this.bozza.colpi ?? F.colpiPerRound(pg);
    const m = F.misuraGruppo(gruppo, pg.id, o.proprieta, { colpi });
    const c = F.confronto(pg, o.rarita, o.proprieta, { colpi });
    const fuori = F.fuoriLivello(pg, o);
    const ns = F.applicaOggetto(pg, o.proprieta, { colpi }).nonSimulate;
    const v = F.verdetto(c, { rarita: o.rarita, nomePg: pg.nome, livelloPg: pg.livello, fuori, nonSimulate: ns, nProprieta: o.proprieta.length });
    const f = c.fascia, L = c.livello;
    const segno = n => `${n >= 0 ? "+" : "−"}${dec(Math.abs(n))}`;

    // Barra: fascia della rarità, fascia successiva, l'oggetto.
    const tetto = Math.max(1, f.max ?? 0, c.successiva?.max ?? 0, L.guadagnati) * 1.1;
    const x = n => `${Math.max(0, Math.min(100, (n / tetto) * 100))}%`;
    const banda = (g, cls) => `<span class="banda ${cls}" style="left:${x(g.min)};width:calc(${x(g.max)} - ${x(g.min)})"></span>`;
    const barra = f.vuota ? "" : `<div class="fascia">${c.successiva ? banda(c.successiva, "succ") : ""}${banda(f, "")}<span class="punto" style="left:${x(L.guadagnati)}"></span></div>
      <div class="legenda"><span><i class="q"></i>${esc(NOMI_RARITA[o.rarita])} della Guida ${segno(f.min)}…${segno(f.max)}</span>
        ${c.successiva ? `<span><i class="q succ"></i>${esc(NOMI_RARITA[c.successiva.rarita])} ${segno(c.successiva.min)}…${segno(c.successiva.max)}</span>` : ""}
        <span><i class="q punto"></i>quest'oggetto ${segno(L.guadagnati)}</span></div>`;

    const pct = Math.round(m.slittamento * 100);
    const slitta = m.oltre ? "più del doppio dei PF" : pct === 0 ? "gli stessi PF (non cambia nulla)" : `il ${pct}% di PF in più`;
    const reggono = r => (r >= 15 ? "15+" : String(r));
    const cade = x => (x.caduti == null ? `arrivano in fondo (${perc(x.pfFineGiornata)} PF)` : `cadono al ${x.caduti + 1}° incontro`);
    const riga = (nome, s, c2, aiuto) => `<tr title="${esc(aiuto)}"><td>${nome}</td><td>${s}</td><td class="${s === c2 ? "" : "cambia"}">${c2}</td></tr>`;
    const riferimenti = f.misurati.map(r => `${esc(r.nome)} ${segno(r.guadagnati)}`).join(" · ");

    return `
      <div class="verdetto ${v.tono}">
        <div class="titolo">${esc(v.titolo)}</div>
        <div>${esc(v.spiega)}</div>
        ${v.avvisi.filter(a => a.tipo === "ns").map(a => `<div class="avviso ns"><i class="fa-solid fa-circle-info"></i> ${esc(a.testo)}</div>`).join("")}
      </div>
      ${v.avvisi.filter(a => a.tipo === "fuori").map(a => `<div class="verdetto rosso fuori">
        <div class="titolo"><i class="fa-solid fa-triangle-exclamation"></i> ${esc(a.titolo)}</div>
        <ul>${a.righe.map(r => `<li>${esc(r)}</li>`).join("")}</ul></div>`).join("")}
      ${o.proprieta.length ? `
      <div class="scheda">
        <h4>Quanto cresce ${esc(pg.nome)}</h4>
        <p class="grande">${L.reale}° → ${dec(L.equivalente)}°${L.oltre ? "+" : ""} <small>(${segno(L.guadagnati)} livelli)</small></p>
        ${barra}
      </div>
      <div class="scheda">
        <h4>Nell'incontro bilanciato</h4>
        <p>Per pareggiare l'oggetto, i mostri dovrebbero avere <b>${slitta}</b>.</p>
        <small>Incontro Moderato: ${m.mostri.length} × ${esc(m.mostri[0]?.nome)} (PF ${m.mostri[0]?.pf}, CA ${m.mostri[0]?.ca}) contro ${gruppo.length} PG.</small>
      </div>
      <details class="dettagli" data-dettagli ${this.dettagliAperti ? "open" : ""}>
        <summary>I numeri della prova</summary>
        <table class="misure">
          <tr><th></th><th>senza</th><th>con</th></tr>
          ${riga("Incontri vinti di fila", reggono(m.senza.retti), reggono(m.con.retti), "Quante volte di fila il gruppo vince l'incontro bilanciato senza nessuno a terra, senza riposi (max 15).")}
          ${riga("Danni nel primo scontro", perc(m.senza.danniPrimo), perc(m.con.danniPrimo), "Danni subiti dal gruppo nel primo scontro, in proporzione ai PF massimi.")}
          ${riga(`Giornata da ${m.senza.incontriGiornata} incontri`, cade(m.senza), cade(m.con), "XP della giornata (DMG 2014) ÷ budget Moderato; riposi brevi a un terzo e a due terzi.")}
          ${riga("Round per scontro", dec(m.senza.roundMedi), dec(m.con.roundMedi), "Round medi per scontro nella giornata.")}
        </table>
        <small>Gruppo: ${gruppo.map(p => esc(p.nome)).join(", ")} a PF pieni, come in Calcolo incontri (esclusi e ritocchi compresi; ${esc(pg.nome)} c'è sempre). Solo ${esc(pg.nome)} porta l'oggetto.</small>
        ${riferimenti ? `<small>Oggetti ${esc(NOMI_RARITA[o.rarita]?.toLowerCase())} della Guida su ${esc(pg.nome)}: ${riferimenti}${f.nonMisurabili.length ? ` · non misurabili: ${f.nonMisurabili.map(esc).join(", ")}` : ""}</small>` : ""}
        <small>Livelli: danni per round × round che ${esc(pg.nome)} regge contro i mostri del suo livello, confrontati con lo stesso PG dal 1° al 20°.</small>
      </details>` : ""}`;
  }

  async _renderHTML() {
    const b = this.bozza, o = b.oggetto;
    const { tutti, pg, sim } = this.gruppo();
    if (pg && b.pg !== pg.id) b.pg = pg.id;
    const incantesimi = await indiceIncantesimi();
    const basi = (await indiceBasi()).filter(x => o.tipo !== "altro" && x.tipo === o.tipo);
    const risultati = this.risultatiSicuri(sim, pg);
    const simulate = Object.entries(F.PROPRIETA).filter(([, v]) => v.simulata), altre = Object.entries(F.PROPRIETA).filter(([, v]) => !v.simulata);
    const opt = l => l.map(([k, v]) => `<option value="${k}">${esc(v.etichetta)}</option>`).join("");
    return `
      <datalist id="forgia-incantesimi">${incantesimi.map(s => `<option value="${esc(s.nome)}">${s.livello}°</option>`).join("")}</datalist>
      <div class="fo-corpo">
        <section class="fo-oggetto">
          <div class="testa">
            <img class="fo-icona" src="${esc(o.img || ICONA)}" data-azione="icone" title="Cambia icona">
            <div class="campi">
              <input type="text" class="nome" data-o="nome" value="${esc(o.nome)}" placeholder="Nome dell'oggetto">
              <div class="riga-campi">
                <select data-o="tipo" title="Tipo">${opzioni({ arma: "Arma", armatura: "Armatura o scudo", altro: "Altro oggetto" }, o.tipo)}</select>
                ${o.tipo === "altro" ? "" : `<select data-o="baseUuid" title="Oggetto base: dado, proprietà e CA vengono da qui"><option value="">— ${o.tipo === "arma" ? "quale arma?" : "quale armatura?"} —</option>${basi.map(x => `<option value="${x.uuid}" ${x.uuid === o.baseUuid ? "selected" : ""}>${esc(x.nome)}</option>`).join("")}</select>`}
              </div>
              <div class="riga-campi">
                <select data-o="rarita" title="Rarità">${opzioni(NOMI_RARITA, o.rarita)}</select>
                <label><input type="checkbox" data-o="sintonia" ${o.sintonia ? "checked" : ""}> Richiede sintonia</label>
              </div>
              ${o.tipo !== "altro" && !basi.length ? `<small class="ns">Compendio ${PACK_BASE} non trovato.</small>` : ""}
            </div>
          </div>
          <div class="icone" ${this.iconeAperte ? "" : "hidden"}>
            <div class="riga-campi">
              <input type="search" data-cercaicona placeholder="Cerca fra le icone dei compendi: spada, anello…" value="${esc(this.cercaIcona)}">
              <button type="button" data-azione="filepicker" title="Scegli un file"><i class="fa-solid fa-folder-open"></i></button>
            </div>
            <div class="griglia-icone"></div>
          </div>

          <h3>Cosa fa</h3>
          <ul class="proprieta">${o.proprieta.map((p, i) => this.rigaProprieta(p, i)).join("") || `<li class="vuoto">Ancora niente: aggiungi una proprietà qui sotto.</li>`}</ul>
          <select data-aggiungi-prop class="aggiungi"><option value="">+ Aggiungi una proprietà</option>
            <optgroup label="Entrano nella prova">${opt(simulate)}</optgroup>
            <optgroup label="Solo sulla scheda (non misurate)">${opt(altre)}</optgroup></select>

          <h3>Descrizione <small>facoltativa</small></h3>
          <textarea data-o="descrizione" rows="3" placeholder="Il testo che leggono i giocatori. Le proprietà vengono aggiunte da sole in fondo.">${esc(o.descrizione)}</textarea>
          <div class="spazio"></div>
          <div class="azioni">
            <button type="button" class="principale" data-azione="crea"><i class="fa-solid fa-hammer"></i> Crea l'oggetto</button>
            <button type="button" data-azione="nuovo" title="Svuota il modulo"><i class="fa-solid fa-rotate-left"></i> Ricomincia</button>
          </div>
        </section>
        <section class="fo-prova">
          <div class="riga-campi">
            <label>Provalo su <select data-b="pg">${tutti.map(p => `<option value="${p.id}" ${p.id === pg?.id ? "selected" : ""}>${esc(p.nome)} (${p.livello}°)</option>`).join("")}</select></label>
            <label title="Attacchi per round con l'arma: stimati da classe e livello. Cambiali se serve; svuota il campo per tornare alla stima.">attacchi/round
              <input type="number" min="1" max="8" data-b="colpi" value="${b.colpi ?? (pg ? F.colpiPerRound(pg) : 1)}" class="${b.colpi != null ? "ritoccato" : ""}"></label>
          </div>
          <div class="fo-risultati">${risultati}</div>
        </section>
      </div>`;
  }

  risultatiSicuri(gruppo, pg) {
    try { return this.risultati(gruppo, pg); }
    catch (err) { console.error("Forgia oggetti", err); return `<p class="vuoto">Errore nel calcolo: ${esc(err.message)}</p>`; }
  }

  /** Solo i numeri, senza ridisegnare il modulo: il campo che si sta compilando e il bottone sotto il mouse restano al loro posto. */
  aggiornaRisultati() {
    const box = this.element?.querySelector(".fo-risultati");
    if (!box) return this.render();
    const { pg, sim } = this.gruppo();
    box.innerHTML = this.risultatiSicuri(sim, pg);
  }

  _replaceHTML(result, content) {
    content.innerHTML = result;
    this.aggiornaIcone();
  }

  async aggiornaIcone() {
    const box = this.element?.querySelector(".griglia-icone");
    if (!box) return;
    const q = this.cercaIcona.trim().toLowerCase();
    if (q.length < 2) { box.innerHTML = ""; return; }
    const trovate = (await indiceIcone()).filter(x => x.nome.includes(q)).slice(0, 40);
    if (q !== this.cercaIcona.trim().toLowerCase()) return;
    box.innerHTML = trovate.map(x => `<img src="${esc(x.img)}" title="${esc(x.titolo)}" data-icona="${esc(x.img)}">`).join("") || `<small>Nessuna icona per «${esc(q)}».</small>`;
  }

  _onRender() {
    if (this._legato === this.element) return;
    this._legato = this.element;
    const el = this.element;
    el.addEventListener("click", ev => this.#clic(ev));
    el.addEventListener("change", ev => this.#cambio(ev));
    el.addEventListener("toggle", ev => { if (ev.target.matches?.("[data-dettagli]")) this.dettagliAperti = ev.target.open; }, true);
    el.addEventListener("input", ev => {
      if (ev.target.matches("[data-cercaicona]")) { this.cercaIcona = ev.target.value; this.aggiornaIcone(); }
    });
  }

  #clic(ev) {
    const icona = ev.target.closest("[data-icona]");
    if (icona) { this.bozza.oggetto.img = icona.dataset.icona; this.iconeAperte = false; this.salva(); return this.render(); }
    const b = ev.target.closest("[data-azione]");
    if (!b) return;
    const o = this.bozza.oggetto;
    switch (b.dataset.azione) {
      case "togli": o.proprieta.splice(num(b.dataset.i), 1); break;
      case "nuovo": this.bozza = BOZZA_VUOTA(); break;
      case "icone": {
        this.iconeAperte = !this.iconeAperte;
        const box = this.element.querySelector(".icone");
        box.hidden = !this.iconeAperte;
        if (this.iconeAperte) box.querySelector("input")?.focus();
        return;
      }
      case "crea": return this.crea();
      case "filepicker": {
        const FP = foundry.applications.apps.FilePicker.implementation;
        return new FP({ type: "image", current: o.img || "", callback: path => { this.bozza.oggetto.img = path; this.iconeAperte = false; this.salva(); this.render(); } }).render(true);
      }
      default: return;
    }
    this.salva(); this.render();
  }

  async #cambio(ev) {
    const t = ev.target, d = t.dataset, b = this.bozza, o = b.oggetto;
    if (t.matches("[data-cercaicona]")) return;
    if (d.o) {
      o[d.o] = t.type === "checkbox" ? t.checked : t.value;
      if (d.o === "nome" || d.o === "descrizione") return this.salva();   // non cambiano i numeri: niente ridisegno
      if (d.o === "tipo") { o.baseUuid = ""; o.baseNome = ""; }
      if (d.o === "baseUuid") {
        const x = (await indiceBasi()).find(x => x.uuid === t.value);
        o.baseNome = x?.nome ?? "";
        if (x && !o.img) o.img = x.img;
      }
    } else if (d.b === "pg") { b.pg = t.value; b.colpi = null; }
    else if (d.b === "colpi") { b.colpi = t.value === "" ? null : Math.max(1, num(t.value, 1)); t.classList.toggle("ritoccato", b.colpi != null); this.salva(); return this.aggiornaRisultati(); }
    else if (t.matches("[data-aggiungi-prop]")) {
      if (!t.value) return;
      o.proprieta.push({ tipo: t.value, ...foundry.utils.deepClone(PROPRIETA_NUOVE[t.value] ?? {}) });
    } else if (d.p != null) {
      const p = o.proprieta[num(d.p)];
      if (!p) return;
      if (d.k === "incantesimo") {
        const s = (await indiceIncantesimi()).find(s => s.nome.toLowerCase() === t.value.trim().toLowerCase());
        p.incantesimo = s ? { uuid: s.uuid, nome: s.nome, livello: s.livello, danniMedi: await danniIncantesimo(s.uuid) } : { uuid: "", nome: t.value, livello: 0, danniMedi: 0 };
      } else { p[d.k] = t.type === "number" ? num(t.value, 0) : t.value; if (t.tagName !== "SELECT") { this.salva(); return this.aggiornaRisultati(); } }
    } else return;
    this.salva(); this.render();
  }

  async crea() {
    const o = this.bozza.oggetto;
    if (!o.nome.trim()) return ui.notifications.warn("Dai un nome all'oggetto.");
    if (o.tipo !== "altro" && !o.baseUuid) return ui.notifications.warn("Scegli l'oggetto base (arma o armatura).");
    if (o.proprieta.some(p => p.tipo === "incantesimo" && !p.incantesimo?.uuid)) return ui.notifications.warn("Un incantesimo non è nel compendio: sceglilo dall'elenco.");
    const base = o.baseUuid ? (await fromUuid(o.baseUuid))?.toObject() : null;
    if (o.baseUuid && !base) return ui.notifications.error("Oggetto base non trovato nel compendio.");
    let cartella = game.folders.find(f => f.type === "Item" && f.name === "Forgia" && !f.folder);
    cartella ??= await Folder.create({ name: "Forgia", type: "Item", color: "#8a5a1e", sorting: "a" });
    const dati = F.datiItem(o, base, { rid: () => foundry.utils.randomID(16) });
    dati.folder = cartella.id;
    const item = await Item.create(dati);
    if (!item) return;
    ui.notifications.info(`Creato «${item.name}» in Forgia.`);
    item.sheet.render(true);
  }
}

/* ---------------- Avvio ---------------- */

let finestra = null;
export function apriForgia() {
  if (!game.user.isGM) return ui.notifications.warn("Forgia oggetti è solo per il GM.");
  finestra ??= new ForgiaOggetti();
  finestra.render({ force: true });
  return finestra;
}

export function registraForgia() {
  if (game.settings.settings.has(`${ID}.forgia`)) return;
  game.settings.register(ID, "forgia", { scope: "world", config: false, type: Object, default: BOZZA_VUOTA() });
}
