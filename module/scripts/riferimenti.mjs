/**
 * Oggetti ufficiali della Guida del DM 2024 usati come metro, descritti con le proprietà della Forgia.
 * proprieta: null = la Forgia non sa misurarlo (resta fuori dalla fascia, elencato come «non misurabile»).
 * Solo quello che il motore vede: gli effetti situazionali (es. 3d6 solo contro i draghi) non ci sono.
 */
const arma = n => [{ tipo: "bonusArma", n }];
const ca = n => [{ tipo: "bonusCa", n }];
const bacchetta = (livello, danniMedi) => [{ tipo: "incantesimo", cariche: 7, incantesimo: { livello, danniMedi } }];

export const RIFERIMENTI = [
  { nome: "Arma +1", rarita: "uncommon", proprieta: arma(1) },
  { nome: "Scudo +1", rarita: "uncommon", proprieta: ca(1) },
  { nome: "Mantello di protezione", rarita: "uncommon", proprieta: [...ca(1), { tipo: "bonusTs", n: 1 }] },
  { nome: "Bacchetta dei dardi incantati", rarita: "uncommon", proprieta: bacchetta(1, 10.5) },
  { nome: "Guanti della forza dell'ogre", rarita: "uncommon", proprieta: null },

  { nome: "Arma +2", rarita: "rare", proprieta: arma(2) },
  { nome: "Armatura +1", rarita: "rare", proprieta: ca(1) },
  { nome: "Scudo +2", rarita: "rare", proprieta: ca(2) },
  { nome: "Anello di protezione", rarita: "rare", proprieta: [...ca(1), { tipo: "bonusTs", n: 1 }] },
  { nome: "Lingua di fuoco", rarita: "rare", proprieta: [{ tipo: "danniExtra", dadi: "2d6", tipoDanno: "fire" }] },
  { nome: "Bastone della guarigione", rarita: "rare", proprieta: [{ tipo: "caricheCura", cariche: 10, formula: "2d8+4" }] },
  { nome: "Anello di resistenza (fuoco)", rarita: "rare", proprieta: [{ tipo: "resistenza", tipoDanno: "fire" }] },
  { nome: "Bacchetta delle palle di fuoco", rarita: "rare", proprieta: bacchetta(3, 28) },
  { nome: "Ammazzadraghi", rarita: "rare", proprieta: arma(1) },
  { nome: "Cintura della forza dei giganti delle colline", rarita: "rare", proprieta: null },

  { nome: "Arma +3", rarita: "veryRare", proprieta: arma(3) },
  { nome: "Armatura +2", rarita: "veryRare", proprieta: ca(2) },
  { nome: "Scudo +3", rarita: "veryRare", proprieta: ca(3) },
  { nome: "Spada dell'affilatura", rarita: "veryRare", proprieta: null },

  { nome: "Armatura +3", rarita: "legendary", proprieta: ca(3) },
  { nome: "Armatura dell'invulnerabilità", rarita: "legendary", proprieta: ["bludgeoning", "piercing", "slashing"].map(t => ({ tipo: "resistenza", tipoDanno: t })) },
  { nome: "Sacro vendicatore", rarita: "legendary", proprieta: [...arma(3), { tipo: "danniExtra", dadi: "2d10", tipoDanno: "radiant" }] }
];
