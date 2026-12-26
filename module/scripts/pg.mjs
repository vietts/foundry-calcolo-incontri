/**
 * Il gruppo del mondo e la scheda di un PG come la vede il motore (condiviso da Calcolo incontri e Forgia oggetti).
 */
import * as C from "./calcolo.mjs";

export const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

/* ---------------- Party ---------------- */

export function membriParty() {
  const party = game.actors.party
    ?? game.actors.find(a => a.type === "group" && a.system.type?.value !== "encounter" && (a.system.members?.length ?? a.system.members?.size));
  let attori = [];
  if (party) attori = [...party.system.members].map(m => m.actor ?? m).filter(a => a?.type === "character");
  if (!attori.length) attori = game.actors.filter(a => a.type === "character" && a.hasPlayerOwner);
  return { party, attori };
}

export function schedaPg(a, ritocco = {}, pfPieni = true) {
  const sys = a.system;
  const livello = num(sys.details?.level, 1) || 1;
  const classi = {};
  let dvN = 0, dvSomma = 0;
  for (const c of Object.values(a.classes ?? {})) {
    const liv = num(c.system.levels, 0);
    classi[c.system.identifier ?? c.identifier ?? c.name] = liv;
    const dado = num(String(c.system.hd?.denomination ?? c.system.hitDice ?? "d8").replace("d", ""), 8);
    dvN += liv; dvSomma += (dado / 2 + 0.5) * liv;
  }
  const con = num(sys.abilities?.con?.mod, 0);
  const stima = C.stimaPg({ livello, classi });
  const pfMax = Math.max(1, num(sys.attributes?.hp?.max, 1));
  return {
    id: a.id, nome: a.name, img: a.img, livello, classi,
    pfMax, pf: pfPieni ? pfMax : Math.max(0, num(sys.attributes?.hp?.value, pfMax)),
    ca: num(sys.attributes?.ac?.value, 12),
    danni: ritocco.danni ?? stima.danni, attacco: ritocco.attacco ?? stima.attacco, cure: ritocco.cure ?? stima.cure,
    stima,
    dadiVita: { n: dvN, media: Math.max(1, (dvN ? dvSomma / dvN : 4.5) + con) }
  };
}

