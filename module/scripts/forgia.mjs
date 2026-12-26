/**
 * Forgia oggetti: il conto, senza Foundry.
 * Un oggetto homebrew è una lista di proprietà; qui si traducono in modifiche al PG del motore di calcolo-incontri
 * e si misurano (incontro bilanciato, livello equivalente, confronto con gli oggetti della Guida).
 */
import * as C from "./calcolo.mjs";
import { RIFERIMENTI } from "./riferimenti.mjs";

/* ---------------- Proprietà ---------------- */

/** Le proprietà che la Forgia conosce. simulata = il motore la misura; le altre vanno in «Non simulato». */
export const PROPRIETA = {
  bonusArma: { etichetta: "Bonus all'attacco e ai danni", simulata: true },
  danniExtra: { etichetta: "Danni extra", simulata: true },
  bonusCa: { etichetta: "Bonus alla CA", simulata: true },
  pfMax: { etichetta: "PF massimi", simulata: true },
  resistenza: { etichetta: "Resistenza", simulata: true },
  caricheCura: { etichetta: "Cariche di cura", simulata: true },
  incantesimo: { etichetta: "Incantesimo a cariche", simulata: true },
  bonusTs: { etichetta: "Bonus ai tiri salvezza", simulata: false },
  vantaggio: { etichetta: "Vantaggio", simulata: false },
  immunitaCondizione: { etichetta: "Immunità a una condizione", simulata: false },
  velocita: { etichetta: "Velocità", simulata: false },
  volo: { etichetta: "Volo", simulata: false }
};

/* Quota dei danni subiti che una resistenza copre: i tre fisici insieme 50% (quindi 1/6 l'uno), elementi 20%, altri 10%. */
const QUOTA_COMUNI = ["bludgeoning", "piercing", "slashing"];
const QUOTA_ELEMENTI = ["fire", "cold", "lightning", "acid", "poison", "thunder"];
export const quotaTipo = tipo => QUOTA_COMUNI.includes(tipo) ? 0.5 / 3 : QUOTA_ELEMENTI.includes(tipo) ? 0.2 : 0.1;

/** Media di una formula semplice: «2d6+1», «1d8», «3». */
export function mediaDadi(formula) {
  let tot = 0;
  for (const t of String(formula ?? "").replace(/\s/g, "").match(/[+-]?[^+-]+/g) ?? []) {
    const segno = t.startsWith("-") ? -1 : 1;
    const c = t.replace(/^[+-]/, "");
    const m = c.match(/^(\d*)d(\d+)$/i);
    tot += segno * (m ? (Number(m[1] || 1) * (Number(m[2]) + 1) / 2) : Number(c) || 0);
  }
  return tot;
}

const MARZIALI_2 = ["barbarian", "paladin", "ranger", "monk"];

/** Attacchi per round con un'arma: per la classe con più livelli. */
export function colpiPerRound({ livello, classi = {} }) {
  const [id, liv] = Object.entries(classi).sort((a, b) => b[1] - a[1])[0] ?? [null, livello];
  if (id === "fighter") return liv >= 20 ? 4 : liv >= 11 ? 3 : liv >= 5 ? 2 : 1;
  if (MARZIALI_2.includes(id)) return liv >= 5 ? 2 : 1;
  return 1;
}

/**
 * Il PG con l'oggetto addosso.
 * @returns {{pg, nonSimulate: string[], cariche: number, danniCarica: number}}
 */
export function applicaOggetto(pg, proprieta = [], { colpi = 1 } = {}) {
  const out = { ...pg };
  const nonSimulate = [];
  let quota = 0, cariche = 0, danniCarica = 0;
  for (const p of proprieta) {
    const n = Number(p.n) || 0;
    switch (p.tipo) {
      case "bonusArma": out.attacco += n; out.danni += n * colpi; break;
      case "danniExtra": out.danni += mediaDadi(p.dadi) * colpi; break;
      case "bonusCa": out.ca += n; break;
      case "pfMax": out.pfMax += n; out.pf += n; break;
      case "resistenza": quota += quotaTipo(p.tipoDanno); break;
      case "caricheCura": out.cure = (out.cure ?? 0) + (Number(p.cariche) || 0) * mediaDadi(p.formula); break;
      case "incantesimo":
        cariche += Number(p.cariche) || 0;
        danniCarica = Math.max(danniCarica, Number(p.incantesimo?.danniMedi) || 0);
        break;
      default: nonSimulate.push(PROPRIETA[p.tipo]?.etichetta ?? p.tipo);
    }
  }
  if (quota > 0) {
    const extra = Math.round(out.pfMax * (1 + Math.min(1, quota) / 2)) - out.pfMax;
    out.pfMax += extra; out.pf += extra;
  }
  return { pg: out, nonSimulate, cariche, danniCarica };
}

/* ---------------- Incontro bilanciato e misure del gruppo ---------------- */

/** GS dei mostri per un livello medio: metà del livello, con le frazioni sotto l'1. */
export function gsPerLivello(media) {
  const g = media / 2;
  if (g >= 1) return Math.round(g);
  return g < 0.1875 ? 0.125 : g < 0.375 ? 0.25 : 0.5;
}

/** Mostri generici che riempiono il budget Moderato 2024 del gruppo. */
export function incontroBilanciato(livelli) {
  const liv = livelli.map(l => Math.min(20, Math.max(1, Number(l) || 1)));
  const media = liv.reduce((a, b) => a + b, 0) / Math.max(1, liv.length);
  const gs = gsPerLivello(media);
  const budget = liv.reduce((s, l) => s + C.BUDGET_2024[l][1], 0);
  const n = Math.max(1, Math.floor(budget / C.xpPerGs(gs)));
  const st = C.statMostroPerGs(gs);
  return Array.from({ length: n }, () => ({ nome: `Mostro GS ${C.gsTesto(gs)}`, pf: st.pf, ca: st.ca, danni: st.danni, attacco: st.attacco }));
}

const MAX_RETTI = 15;

/** Incontri Moderati in una giornata: XP della giornata d'avventura (DMG 2014) ÷ budget Moderato, per il livello medio. */
export function incontriGiornata(livelli) {
  const liv = Math.min(20, Math.max(1, Math.round(livelli.reduce((a, b) => a + (Number(b) || 1), 0) / Math.max(1, livelli.length))));
  return Math.max(2, Math.round(C.GIORNATA_2014[liv] / C.BUDGET_2024[liv][1]));
}

/** Un gruppo contro l'incontro bilanciato: incontri retti di fila, giornata con riposi brevi a 1/3 e 2/3, danni del primo scontro. */
function misura(gruppo, mostri, cariche, idPg, danniCarica, opz) {
  const extra = Array.from({ length: MAX_RETTI }, (_, i) => (i < cariche && danniCarica ? { [idPg]: danniCarica } : undefined));
  const retti = C.quantiNeReggono(gruppo, mostri, { ...opz, riposoBreve: false, primoRound: extra }, MAX_RETTI).n;
  const n = incontriGiornata(gruppo.map(p => p.livello));
  const riposi = [Math.round(n / 3) - 1, Math.round(2 * n / 3) - 1];
  const incontri = Array.from({ length: n }, (_, i) => ({ nome: `#${i + 1}`, mostri, riposoBreve: riposi.includes(i), primoRound: extra[i] }));
  const g = C.giornata(gruppo, incontri, opz);
  const fatti = g.esiti.filter(e => !e.vuoto);
  const pfMaxTot = Math.max(1, g.pfMaxTot);
  return {
    retti,
    incontriGiornata: n,
    caduti: g.caduti,
    pfFineGiornata: g.pfFinali / pfMaxTot,
    danniPrimo: (fatti[0]?.danniEsatti ?? 0) / pfMaxTot,
    roundMedi: fatti.reduce((s, e) => s + e.round, 0) / Math.max(1, fatti.length)
  };
}

/** Il gruppo senza e con l'oggetto addosso al PG idPg.
 * slittamento = di quanto si possono gonfiare i PF dei mostri perché il «con» torni al «senza» (stessi incontri retti e
 * almeno gli stessi danni nel primo scontro). 0,28 = con l'oggetto l'incontro Moderato pesa il 28% in meno. */
export function misuraGruppo(gruppo, idPg, proprieta, { colpi = 1, opz = {} } = {}) {
  const mostri = incontroBilanciato(gruppo.map(p => p.livello));
  const app = applicaOggetto(gruppo.find(p => p.id === idPg) ?? gruppo[0], proprieta, { colpi });
  const con = gruppo.map(p => (p.id === idPg ? app.pg : p));
  const senza = misura(gruppo, mostri, 0, idPg, 0, opz);
  const conK = k => misura(con, mostri.map(m => ({ ...m, pf: m.pf * k })), app.cariche, idPg, app.danniCarica, opz);
  let slittamento = 2, oltre = true;
  for (let i = 0; i <= 200; i++) {
    const k = 1 + i * 0.01;
    const r = conK(k);
    if (r.retti < senza.retti || (r.retti === senza.retti && r.danniPrimo >= senza.danniPrimo - 1e-9)) {
      slittamento = Math.round((k - 1) * 100) / 100; oltre = false; break;
    }
  }
  return { senza, con: conK(1), slittamento, oltre, mostri };
}

/* ---------------- Livello equivalente ---------------- */

const livelloDi = pg => Math.min(20, Math.max(1, Number(pg.livello) || 1));

/** Lo stesso PG ai livelli 1–20 (indice = livello; [0] vuoto), partendo dai suoi valori veri e scalandoli con le stime. */
export function curvaPg(pg) {
  const L0 = livelloDi(pg);
  const tot = Object.values(pg.classi ?? {}).reduce((a, b) => a + b, 0);
  const classiA = L => tot ? Object.fromEntries(Object.entries(pg.classi).map(([k, v]) => [k, v * L / tot])) : {};
  const s0 = C.stimaPg({ livello: L0, classi: classiA(L0) });
  const out = [null];
  for (let L = 1; L <= 20; L++) {
    const s = C.stimaPg({ livello: L, classi: classiA(L) });
    const pfMax = Math.max(1, pg.pfMax + (L - L0) * (pg.dadiVita?.media ?? 5));
    out.push({
      ...pg, livello: L, pfMax, pf: pfMax,
      danni: pg.danni * (s.danni / Math.max(0.1, s0.danni)),
      attacco: pg.attacco + C.bonusAttaccoPg(L) - C.bonusAttaccoPg(L0),
      cure: s0.cure ? (pg.cure ?? 0) * s.cure / s0.cure : pg.cure ?? 0
    });
  }
  return out;
}

/**
 * Indice di potenza del solo PG contro i mostri tipici di un livello (il metro resta fisso: il livello vero del PG).
 * = danni per round attesi × round che regge. Le cariche d'incantesimo valgono una per incontro su 6, in scontri da 3 round;
 * le cure della giornata contano come PF in più, divise su 6 incontri.
 */
export function potenza(pg, livelloMetro, { cariche = 0, danniCarica = 0 } = {}) {
  const m = C.statMostroPerGs(gsPerLivello(Math.min(20, Math.max(1, livelloMetro))));
  const danni = pg.danni + danniCarica * Math.min(cariche, 6) / 6 / 3;
  const offesa = danni * C.probColpire(pg.attacco, m.ca);
  const regge = (pg.pfMax + (pg.cure ?? 0) / 6) / Math.max(0.1, m.danni * C.probColpire(m.attacco, pg.ca));
  return offesa * regge;
}

/** A che livello «sale» il PG con l'oggetto: interpolato sulla curva dello stesso PG senza oggetto. */
export function livelloEquivalente(pg, proprieta, { colpi = 1 } = {}) {
  const reale = livelloDi(pg);
  const base = { ...pg, livello: reale };
  const app = applicaOggetto(base, proprieta, { colpi });
  const pCon = potenza(app.pg, reale, app);
  const curva = curvaPg(base).map(p => (p ? potenza(p, reale) : null));
  if (!(curva[20] - curva[1] > 1e-9)) return { reale, equivalente: reale, guadagnati: 0, oltre: false, piatta: true };
  let equivalente = 1, oltre = false;
  if (pCon >= curva[20]) { equivalente = 20; oltre = pCon > curva[20] + 1e-9; }
  else if (pCon > curva[1]) {
    for (let L = 1; L < 20; L++) {
      if (pCon >= curva[L] && pCon < curva[L + 1]) {
        equivalente = L + (pCon - curva[L]) / Math.max(1e-9, curva[L + 1] - curva[L]);
        break;
      }
    }
  }
  equivalente = Math.round(equivalente * 10) / 10;
  return { reale, equivalente, guadagnati: Math.round((equivalente - reale) * 10) / 10, oltre, piatta: false };
}

/* ---------------- Fuori livello ---------------- */

/** Da che livello una cosa è «normale» (Guida 2024 per le rarità; volo e immunità a occhio, ritoccabili qui). */
export const SOGLIE = {
  rarita: { common: 1, uncommon: 1, rare: 5, veryRare: 11, legendary: 17, artifact: 17 },
  volo: 5,
  immunitaCondizione: 11
};
const NOMI_RARITA = { common: "comune", uncommon: "non comune", rare: "rara", veryRare: "molto rara", legendary: "leggendaria", artifact: "artefatto" };

/** Cosa dà l'oggetto sopra il livello del PG: [{cosa, daLivello}]. */
export function fuoriLivello(pg, { rarita, proprieta = [] }) {
  const L = livelloDi(pg);
  const out = [];
  const r = SOGLIE.rarita[rarita];
  if (r && r > L) out.push({ cosa: `Rarità ${NOMI_RARITA[rarita]}`, daLivello: r });
  for (const p of proprieta) {
    if (p.tipo === "incantesimo" && p.incantesimo) {
      const liv = Number(p.incantesimo.livello) || 0;
      if (liv > Math.min(9, Math.ceil(L / 2))) out.push({ cosa: `Incantesimo «${p.incantesimo.nome}» (${liv}° livello)`, daLivello: 2 * liv - 1 });
    }
    if (p.tipo === "volo" && SOGLIE.volo > L) out.push({ cosa: "Volo", daLivello: SOGLIE.volo });
    if (p.tipo === "immunitaCondizione" && SOGLIE.immunitaCondizione > L) out.push({ cosa: "Immunità a una condizione", daLivello: SOGLIE.immunitaCondizione });
  }
  return out;
}

/* ---------------- Confronto con la Guida ---------------- */

export const RARITA = ["common", "uncommon", "rare", "veryRare", "legendary", "artifact"];

/** La fascia (in livelli guadagnati) degli oggetti ufficiali di una rarità, misurati sullo stesso PG. */
export function fascia(pg, rarita, { colpi = 1 } = {}) {
  const misurati = [], nonMisurabili = [];
  for (const r of RIFERIMENTI.filter(r => r.rarita === rarita)) {
    if (!r.proprieta) { nonMisurabili.push(r.nome); continue; }
    misurati.push({ nome: r.nome, guadagnati: livelloEquivalente(pg, r.proprieta, { colpi }).guadagnati });
  }
  if (!misurati.length) return { rarita, vuota: true, misurati, nonMisurabili };
  const g = misurati.map(m => m.guadagnati);
  return { rarita, min: Math.min(...g), max: Math.max(...g), misurati, nonMisurabili };
}

/** Dove cade un oggetto rispetto alla fascia della sua rarità (e alla successiva). */
export function posizione(guadagnati, f, succ) {
  if (!f || f.vuota) return "nessun riferimento misurabile";
  if (guadagnati < f.min) return "sotto";
  if (guadagnati <= f.max) return "nella";
  if (succ && !succ.vuota && guadagnati > succ.max) return "oltre la rarità successiva";
  return "sopra";
}

/** Tutto il confronto per la finestra: livello equivalente, fascia della rarità, fascia successiva, posizione. */
export function confronto(pg, rarita, proprieta, { colpi = 1 } = {}) {
  const livello = livelloEquivalente(pg, proprieta, { colpi });
  const f = fascia(pg, rarita, { colpi });
  const i = RARITA.indexOf(rarita);
  let succ = null;
  for (let j = i + 1; j > 0 && j < RARITA.length; j++) { const x = fascia(pg, RARITA[j], { colpi }); if (!x.vuota) { succ = x; break; } }
  return { livello, fascia: f, successiva: succ, posizione: posizione(livello.guadagnati, f, succ) };
}

/* ---------------- Verdetto per la finestra ---------------- */

const UN_OGGETTO = { common: "un oggetto comune", uncommon: "un oggetto non comune", rare: "un oggetto raro", veryRare: "un oggetto molto raro", legendary: "un oggetto leggendario", artifact: "un artefatto" };
const OGGETTI = { common: "oggetti comuni", uncommon: "oggetti non comuni", rare: "oggetti rari", veryRare: "oggetti molto rari", legendary: "oggetti leggendari", artifact: "artefatti" };

/** La risposta in una riga, con colore e avvisi. Dice dove sta l'oggetto, non come correggerlo.
 * tono: verde (in fascia) · blu (sotto) · giallo (sopra) · rosso (oltre la successiva) · grigio (niente da dire).
 * Il fuori livello è un giudizio a parte: sta negli avvisi e la finestra lo mostra in un riquadro suo. */
export function verdetto(c, { rarita, nomePg, livelloPg, fuori = [], nonSimulate = [], nProprieta = 0 }) {
  const un = UN_OGGETTO[rarita] ?? rarita, gli = OGGETTI[rarita] ?? rarita;
  const avvisi = [];
  if (fuori.length) avvisi.push({ tipo: "fuori", titolo: `Troppo presto per ${nomePg} (${livelloPg}°)`, righe: fuori.map(x => `${x.cosa}: da livello ${x.daLivello}`), testo: fuori.map(x => `${x.cosa} da livello ${x.daLivello}`).join(" · ") });
  if (nonSimulate.length) avvisi.push({ tipo: "ns", testo: `Non entrano nei numeri: ${nonSimulate.join(", ")}` });
  if (!nProprieta) return { tono: "grigio", titolo: "Aggiungi una proprietà", spiega: "La prova parte appena l'oggetto fa qualcosa.", avvisi };
  const L = c.livello ?? {};
  const sale = L.piatta ? "" : `Porta ${nomePg} da ${L.reale}° a ${String(L.equivalente).replace(".", ",")}°${L.oltre ? "+" : ""} livello. `;
  const succ = OGGETTI[c.successiva?.rarita] ?? "della rarità successiva";
  let r;
  switch (c.posizione) {
    case "nella": r = { tono: "verde", titolo: `Giusto per ${un}`, spiega: `${sale}Come gli ${gli} della Guida.` }; break;
    case "sotto": r = { tono: "blu", titolo: `Debole per ${un}`, spiega: `${sale}Meno degli ${gli} della Guida.` }; break;
    case "sopra": r = { tono: "giallo", titolo: `Forte per ${un}`, spiega: `${sale}Più degli ${gli} della Guida.` }; break;
    case "oltre la rarità successiva": r = { tono: "rosso", titolo: `Troppo forte per ${un}`, spiega: `${sale}Più anche degli ${succ} della Guida.` }; break;
    default: r = { tono: "grigio", titolo: "Nessun confronto", spiega: `${sale}La Guida non ha ${gli} misurabili con cui confrontarlo.` };
  }
  return { ...r, avvisi };
}

/* ---------------- Oggetto dnd5e ---------------- */

const TIPI_DANNO = { acid: "acido", bludgeoning: "contundenti", cold: "freddo", fire: "fuoco", force: "forza", lightning: "fulmine",
  necrotic: "necrotici", piercing: "perforanti", poison: "veleno", psychic: "psichici", radiant: "radiosi", slashing: "taglienti", thunder: "tuono" };
const CONDIZIONI = { blinded: "accecato", charmed: "affascinato", deafened: "assordato", exhaustion: "indebolimento", frightened: "spaventato",
  grappled: "afferrato", incapacitated: "incapacitato", invisible: "invisibile", paralyzed: "paralizzato", petrified: "pietrificato",
  poisoned: "avvelenato", prone: "prono", restrained: "trattenuto", stunned: "stordito", unconscious: "privo di sensi" };
export const NOMI_DANNO = TIPI_DANNO, NOMI_CONDIZIONE = CONDIZIONI;

const ridDefault = () => Array.from({ length: 16 }, () => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"[Math.floor(Math.random() * 62)]).join("");
const segno = n => (n >= 0 ? `+${n}` : `${n}`);
const dadiSemplici = f => String(f ?? "").replace(/\s/g, "").match(/^(\d*)d(\d+)(?:([+-]\d+))?$/i);

/** Una riga leggibile per la descrizione. */
export function testoProprieta(p) {
  const d = TIPI_DANNO[p.tipoDanno] ?? p.tipoDanno;
  switch (p.tipo) {
    case "bonusArma": return `${segno(p.n)} ai tiri per colpire e ai danni.`;
    case "danniExtra": return `Infligge ${p.dadi} danni ${d} extra a ogni colpo.`;
    case "bonusCa": return `${segno(p.n)} alla Classe Armatura.`;
    case "pfMax": return `${segno(p.n)} ai punti ferita massimi.`;
    case "resistenza": return `Resistenza ai danni ${d}.`;
    case "caricheCura": return `${p.cariche} cariche: con un'azione di Magia spendi 1 carica e una creatura che tocchi recupera ${p.formula} punti ferita. Recupera tutte le cariche all'alba.`;
    case "incantesimo": return `${p.cariche} cariche: con un'azione di Magia spendi 1 carica per lanciare <em>${p.incantesimo?.nome ?? "?"}</em> (${p.incantesimo?.livello ?? "?"}° livello). Recupera tutte le cariche all'alba.`;
    case "bonusTs": return `${segno(p.n)} ai tiri salvezza.`;
    case "vantaggio": return `Vantaggio ${p.testo ?? ""}.`.replace(/ \.$/, ".");
    case "immunitaCondizione": return `Immunità alla condizione ${CONDIZIONI[p.condizione] ?? p.condizione}.`;
    case "velocita": return `${segno(p.n)} m alla velocità.`;
    case "volo": return `Velocità di volo ${p.n ?? "pari alla velocità"} m.`;
    default: return "";
  }
}

const cambio = (key, value, type = "add") => ({ key, value: String(value), type, phase: "initial", priority: null });

/**
 * I dati per Item.create: clona l'oggetto base (armi, armature) o fa un ninnolo, e ci mette sopra le proprietà.
 * oggetto = {nome, rarita, sintonia, img, descrizione, proprieta[]}; base = toObject() dell'oggetto base o null.
 */
export function datiItem(oggetto, base = null, { rid = ridDefault } = {}) {
  const d = base ? structuredClone(base) : { type: "equipment", system: { type: { value: "trinket", baseItem: "" }, properties: [], activities: {} } };
  delete d._id; delete d._stats; delete d.folder; delete d.ownership; delete d.sort;
  d.name = oggetto.nome || "Oggetto senza nome";
  if (oggetto.img) d.img = oggetto.img;
  const s = d.system;
  s.activities ??= {}; s.properties = [...(s.properties ?? [])];
  s.rarity = oggetto.rarita ?? "";
  s.attunement = oggetto.sintonia ? "required" : "";
  s.identified = true;
  d.flags = { ...(d.flags ?? {}), "calcolo-incontri": { forgia: structuredClone(oggetto) } };
  const effetti = [];
  const effetto = (p, changes) => effetti.push({ _id: rid(), name: `${d.name}: ${PROPRIETA[p.tipo]?.etichetta ?? p.tipo}`, img: d.img ?? "icons/svg/aura.svg",
    type: "base", transfer: true, disabled: false, statuses: [], description: "", system: { changes } });
  const isArma = d.type === "weapon", isArmatura = d.type === "equipment" && s.armor && s.type?.value !== "trinket";
  const attacchi = Object.values(s.activities).filter(a => a.type === "attack");
  let cariche = 0;
  for (const p of oggetto.proprieta ?? []) {
    const n = Number(p.n) || 0;
    switch (p.tipo) {
      case "bonusArma":
        if (isArma) s.magicalBonus = (s.magicalBonus ?? 0) + n;
        else effetto(p, ["mwak", "rwak"].flatMap(k => [cambio(`system.bonuses.${k}.attack`, segno(n)), cambio(`system.bonuses.${k}.damage`, segno(n))]));
        break;
      case "danniExtra": {
        const m = dadiSemplici(p.dadi);
        if (isArma && attacchi.length && m) {
          for (const a of attacchi) {
            a.damage ??= { includeBase: true, parts: [] };
            a.damage.parts = [...(a.damage.parts ?? []), { number: Number(m[1] || 1), denomination: Number(m[2]), bonus: m[3] ? m[3].replace(/^\+/, "") : "", types: [p.tipoDanno], custom: { enabled: false }, scaling: { number: 1 } }];
          }
        } else effetto(p, ["mwak", "rwak"].map(k => cambio(`system.bonuses.${k}.damage`, `+${p.dadi}[${p.tipoDanno}]`)));
        break;
      }
      case "bonusCa":
        if (isArmatura) s.armor.magicalBonus = (s.armor.magicalBonus ?? 0) + n;
        else effetto(p, [cambio("system.attributes.ac.bonus", segno(n))]);
        break;
      case "pfMax": effetto(p, [cambio("system.attributes.hp.bonuses.overall", segno(n))]); break;
      case "resistenza": effetto(p, [cambio("system.traits.dr.value", p.tipoDanno)]); break;
      case "bonusTs": effetto(p, [cambio("system.bonuses.abilities.save", segno(n))]); break;
      case "immunitaCondizione": effetto(p, [cambio("system.traits.ci.value", p.condizione)]); break;
      case "velocita": effetto(p, [cambio("system.attributes.movement.walk", n)]); break;
      case "volo": effetto(p, [cambio("system.attributes.movement.fly", n || 9, "upgrade")]); break;
      case "caricheCura": {
        cariche += Number(p.cariche) || 0;
        const m = dadiSemplici(p.formula), id = rid();
        s.activities[id] = { _id: id, type: "heal", name: "Cura", sort: 0,
          activation: { type: "action", value: null, override: false, condition: "" },
          consumption: { scaling: { allowed: false }, spellSlot: true, targets: [{ type: "itemUses", value: "1", target: "" }] },
          healing: m ? { number: Number(m[1] || 1), denomination: Number(m[2]), bonus: m[3] ? m[3].replace(/^\+/, "") : "", types: ["healing"], custom: { enabled: false, formula: "" }, scaling: { number: 1 } }
            : { number: null, denomination: null, bonus: "", types: ["healing"], custom: { enabled: true, formula: String(p.formula) }, scaling: { number: 1 } },
          range: { override: true, units: "touch", special: "" },
          target: { affects: { choice: false, count: "1", type: "creature", special: "" }, override: true, prompt: true } };
        break;
      }
      case "incantesimo": {
        cariche += Number(p.cariche) || 0;
        const id = rid();
        s.activities[id] = { _id: id, type: "cast", name: p.incantesimo?.nome ?? "Incantesimo", sort: 0,
          activation: { type: "action", value: null, override: false },
          consumption: { scaling: { allowed: false }, spellSlot: true, targets: [{ type: "itemUses", value: "1", target: "" }] },
          spell: { uuid: p.incantesimo?.uuid ?? "", level: String(p.incantesimo?.livello ?? ""), spellbook: true, properties: ["vocal", "somatic", "material"], challenge: { attack: null, save: null, override: false }, ability: "" } };
        break;
      }
    }
  }
  if ((isArma && s.magicalBonus) || (isArmatura && s.armor.magicalBonus)) if (!s.properties.includes("mgc")) s.properties.push("mgc");
  if (cariche) s.uses = { max: String(cariche), spent: 0, recovery: [{ period: "dawn", type: "recoverAll" }] };
  const righe = (oggetto.proprieta ?? []).map(testoProprieta).filter(Boolean).map(t => `<li>${t}</li>`).join("");
  s.description = { ...(s.description ?? {}), value: `${oggetto.descrizione ?? ""}${righe ? `<ul>${righe}</ul>` : ""}` };
  d.effects = [...(base?.effects ?? []).map(e => ({ ...e })), ...effetti];
  return d;
}
