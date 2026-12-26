# Calcolo incontri (Foundry VTT, dnd5e 2024)

Finestra per il GM: difficoltà degli incontri senza mettere token in scena, e simulazione della giornata d'avventura.

- **Gruppo**: preso dal party principale di dnd5e, altrimenti dal primo attore Gruppo, altrimenti dai PG dei giocatori. Si può escludere un PG e ritoccare danni/round, bonus d'attacco e cure (i valori ritoccati hanno il bordo oro; svuotare il campo = torna alla stima).
- **Mostri**: cerca per nome/GS nel compendio scelto in «Compendio dei mostri» (impostazioni del modulo) e negli attori del mondo, oppure trascina un attore nella scheda dell'incontro.
- **Difficoltà**: soglie XP 2024 (Bassa/Moderata/Alta) sommate sui PG inclusi.
- **Giornata**: incontri in fila, riposo breve facoltativo dopo ognuno (dadi vita), cure magiche fra gli scontri. Dice a quale incontro il gruppo cade, e per ogni incontro quante volte di fila lo reggono.

## Dal calcolo al tavolo
Su ogni incontro: **Crea incontro** crea (o aggiorna) un attore *Incontro* di dnd5e nella cartella «Incontri», con i mostri del
compendio e le quantità. **In scena** lo crea/aggiorna e piazza i mostri nella scena aperta con il piazzamento di dnd5e: gli attori
vengono importati dal compendio nella cartella «Incontri» (riusati se già importati) e i token entrano nel combat tracker secondo
l'impostazione di dnd5e «Comportamento piazzamento incontri».

**Ritratti e token prima di piazzare:** i membri dell'Incontro sono copie nel mondo (cartella «Incontri › Mostri», una sola copia
per mostro, condivisa fra gli incontri: si sistema una volta e vale ovunque). La matita accanto a ogni mostro apre la sua copia.

## Come stima
Valori attesi, niente dadi. Mostri: danni per round e bonus d'attacco dalla tabella DMG per GS; PF e CA veri dalla scheda.
PG: danni per round da una tabella per livello pesata per classe, bonus d'attacco = competenza + 3/4/5.
Il gruppo concentra i colpi sul mostro più pericoloso per PF; i danni dei mostri si spalmano sui PG in proporzione ai PF massimi
(per questo «rischio morti» scatta già sotto il 25% dei PF del gruppo). Due cursori: efficacia del gruppo e letalità dei mostri.

## Forgia oggetti
Barra Attori o Oggetti → «Forgia oggetti», oppure `game.modules.get("calcolo-incontri").api.forgia()`.

Compone un oggetto magico homebrew (nome, tipo, rarità, sintonia, icona, proprietà da un elenco fisso) e lo misura su un PG
del gruppo di Calcolo incontri, così com'è oggi, con l'oggetto in più:
- **Incontro bilanciato** generato dal livello del gruppo (budget Moderato 2024, mostri generici con PF e CA mediani dei Mostri
  2024 e danni DMG): incontri retti di fila, danni nel primo scontro, giornata, round; **slittamento** = di quanto vanno gonfiati
  i PF dei mostri perché il gruppo con l'oggetto torni ai numeri di quello senza.
- **Livello equivalente**: danni attesi × round che regge, confrontato con lo stesso PG ai livelli 1–20.
- **Fascia della Guida**: oggetti ufficiali della stessa rarità misurati sullo stesso PG (`scripts/riferimenti.mjs`); l'oggetto
  cade sotto, nella, sopra o oltre la rarità successiva.
- **Fuori livello**: rarità, incantesimi oltre lo slot massimo, volo e immunità sotto le soglie di `SOGLIE` in `forgia.mjs`.
- **Non simulato**: tiri salvezza, vantaggi, condizioni, velocità e volo non entrano nei numeri.

Non propone correzioni. **Crea oggetto** fa un Item dnd5e nella cartella «Forgia»: armi e armature clonano l'oggetto base da
`faglia-it.equipment24`, gli incantesimi vengono da `faglia-it.spells`, le icone si cercano per parola fra gli oggetti dei compendi.

## Uso
Barra Attori → «Calcolo incontri», oppure `game.modules.get("calcolo-incontri").api.apri()`.
Prova senza riavvio (console del GM): `await import("/modules/calcolo-incontri/scripts/calcolo-incontri.mjs"); calcoloIncontri.apri()`.

Test del calcolo: `npm test`.

## Installazione e aggiornamenti
In Foundry: Moduli → Installa modulo → URL del manifest:

`https://github.com/vietts/foundry-calcolo-incontri/releases/latest/download/module.json`

Funziona solo se il repository è pubblico: da un repository privato Foundry non può scaricare né il manifest né lo zip, e i file di `module/` vanno copiati a mano in `Data/modules/calcolo-incontri/`.

## Release
Creare su GitHub una release con tag `vX.Y.Z`: il workflow fa girare i test, scrive versione e indirizzo dello zip in `module.json` e allega `module.json` e `module.zip` alla release.

## Con il Phone Companion
La scheda **Incontri** del [Phone Companion](https://github.com/vietts/foundry-companion-local-phone) legge e scrive lo stesso piano di questa finestra (l'impostazione del mondo `calcolo-incontri.piano`) e usa `api.calcolo` per i conti. La finestra segue il piano salvato: una modifica fatta dal telefono compare senza ricaricare la pagina.
