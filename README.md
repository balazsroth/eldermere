# Eldermere

![Eldermere kastélya a tó felett](docs/images/castle.webp)

Harmadik személyű fantasy akció-RPG, amely a böngészőben fut, telepítés nélkül.

**Játék: https://balazsroth.github.io/eldermere/**

Negyven éve egy király vízbe fojtotta a saját városát, hogy elhallgattasson valamit, ami alóla szólt. Ma éjjel a tó
fenekén megkondult a harang.

## Mit tud

- Egy összefüggő régió: tó és elsüllyedt város, falu, kastély, erdő, romok, kripta, aréna
- 5 faj (ember, elf, törpe, félszerzet, ork) és 6 kaszt (varázsló, zsivány, harcos, íjász, pap, boszorkánymester)
- Fő küldetés két befejezéssel, mellékküldetések, tárgyak, képességfa, mentés a böngészőben
- Közös játék 2-4 fővel szobakóddal, és PvP aréna
- Magyar és angol nyelv, Low és Ultra közötti grafika

## Mire van szükség

Friss Chrome vagy Edge, billentyűzet és egér. Firefoxban és Safariban még nincs kipróbálva. Videókártya ajánlott.
Ha akadozik, a Beállítások, Grafika menüben vedd lejjebb a minőséget. Az első betöltés körülbelül 80 MB.

## Közös játék

Az egyik játékos szobát nyit, a többiek beírják a kódot. A kapcsolódáshoz kell internet, utána a játék adatai
közvetlenül a gépek között mennek. Gondok esetén: [docs/NET.md](docs/NET.md).

## Fejlesztőknek

Node 22 kell hozzá. Windowson elég a `start.cmd`, máshol:

```bash
npm ci
npm run dev
```

A helyi cím: http://127.0.0.1:4870. Felépítés: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md),
[docs/SIM.md](docs/SIM.md), [docs/DESIGN.md](docs/DESIGN.md).

## Licenc

Minden jog fenntartva, lásd [LICENSE](LICENSE). A forrás megnézhető, de nem nyílt forráskódú. A külső modellek, textúrák,
hangok és zenék a saját licencük szerint használhatók, listájuk a [docs/credits](docs/credits) mappában és a játék
Készítők képernyőjén van.

---

*Eldermere is a third-person fantasy action RPG that runs in the browser, playable in Hungarian and English.
All rights reserved; third-party assets keep their own licences.*
