// Controlli di base sul motore e sulla Forgia: girano con `npm test` (node --test), senza Foundry.
// I test originali del modulo non erano sul server da cui è stato recuperato il codice: questi tengono fermi
// i comportamenti di fondo, perché la release non parta con un motore rotto.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as C from "../module/scripts/calcolo.mjs";
import * as F from "../module/scripts/forgia.mjs";

const pg = (nome, livello, classi, pfMax, ca, dado, cos) => {
  const s = C.stimaPg({ livello, classi });
  return { id: nome, nome, pfMax, pf: pfMax, ca, ...s, dadiVita: { n: livello, media: dado / 2 + 0.5 + cos } };
};
const gruppo = [
  pg("Guerriero", 5, { fighter: 5 }, 47, 18, 10, 3), pg("Paladino", 5, { paladin: 5 }, 44, 18, 10, 2),
  pg("Ladro", 5, { rogue: 5 }, 33, 15, 8, 1), pg("Mago", 5, { wizard: 5 }, 27, 12, 6, 1)
];
const mostri = (gs, pf, ca, n) => Array.from({ length: n }, (_, i) => ({ nome: `m${i}`, pf, ca, danni: C.statMostroPerGs(gs).danni, attacco: C.statMostroPerGs(gs).attacco }));

test("GS, XP e difficoltà 2024", () => {
  assert.equal(C.gsNumero("1/4"), 0.25);
  assert.equal(C.gsTesto(0.5), "1/2");
  assert.equal(C.xpPerGs("1/2"), 100);
  assert.equal(C.xpPerGs(0), 10);
  const livelli = gruppo.map(() => 5);
  assert.deepEqual(C.difficolta(0, livelli).chiave, "nessuna");
  const { soglie } = C.difficolta(1, livelli);
  assert.deepEqual(soglie, [2000, 3000, 4400]);
  assert.equal(C.difficolta(2000, livelli).chiave, "bassa");
  assert.equal(C.difficolta(2001, livelli).chiave, "moderata");
  assert.equal(C.difficolta(4401, livelli).chiave, "oltre");
});

test("un incontro facile si vince, uno impossibile no, e la giornata si ferma lì", () => {
  const g = C.giornata(gruppo, [
    { nome: "goblin", mostri: mostri(0.25, 10, 15, 4), riposoBreve: true },
    { nome: "vuoto", mostri: [], riposoBreve: false },
    { nome: "drago", mostri: mostri(24, 507, 22, 1), riposoBreve: false },
    { nome: "mai", mostri: mostri(0.25, 10, 15, 1), riposoBreve: false }
  ]);
  assert.equal(g.esiti[0].vinto, true);
  assert.equal(g.esiti[0].rischio, "verde");
  assert.deepEqual(g.esiti[1], { vuoto: true });
  assert.equal(g.esiti[2].vinto, false);
  assert.equal(g.esiti[2].rischio, "morte");
  assert.equal(g.caduti, 2);
  assert.equal(g.esiti.length, 3, "dopo la caduta non si combatte più");
});

test("più mostri fanno più male; il risultato cambia con continuità al crescere dei danni del gruppo", () => {
  const danni = n => C.combatti(gruppo, mostri(2, 60, 13, n)).danniSubitiEsatti;
  assert.ok(danni(1) < danni(2) && danni(2) < danni(3));
  const con = extra => C.combatti(gruppo.map(p => ({ ...p, danni: p.danni + extra })), mostri(2, 60, 13, 3)).danniSubitiEsatti;
  let prima = con(0);
  for (let e = 0.5; e <= 6; e += 0.5) { const ora = con(e); assert.ok(ora <= prima + 1e-9, `con +${e} danni il gruppo non subisce di più`); prima = ora; }
});

test("quante volte di fila: il riposo breve non peggiora, e i danni extra al primo round aiutano", () => {
  const m = mostri(1, 30, 13, 4);
  const senza = C.quantiNeReggono(gruppo, m, { riposoBreve: false });
  const conRiposo = C.quantiNeReggono(gruppo, m, { riposoBreve: true });
  assert.ok(conRiposo.n >= senza.n);
  const spinta = C.quantiNeReggono(gruppo, m, { riposoBreve: false, primoRound: Array.from({ length: 15 }, () => ({ Mago: 30 })) });
  assert.ok(spinta.n >= senza.n);
});

test("la Forgia si carica senza Foundry e ha i suoi riferimenti", () => {
  assert.equal(typeof F, "object");
  assert.ok(Object.keys(F).length > 0);
});
