# Eldermere: a felület nyelve

Ez a leírás a játék teljes felületére vonatkozik: menük, HUD, ablakok, térkép, ikonok, szövegek. A kód a `src/ui` mappában van, a képek a `public/assets/ui` mappában, a képeket előállító szkriptek a `tools/ui` mappában. Ha a leírás és a kód eltér, a kód a mérvadó, a leírást pedig igazítsd hozzá.

## 1. Az alapgondolat

Egy elsüllyedt főváros, egy harang a tó alatt, és egy falu, amely negyven éve nem beszél róla. A felület ebből a négy dologból épül:

| Forrás | Mi lesz belőle a felületen |
|---|---|
| Mély, sötét víz | Az alapszínek, a fátylak, a töltődés (a képesség helyét elönti a víz, majd leapad) |
| Megfeketedett ezüst és patina | Keretek, gombok, vonalak, a kiválasztott elem zöldje |
| Rézmetszet | Minden rajz vonalakból áll: a harang, a tó, a vándor, az ikonok sraffozása |
| Gyertyafény | Egyetlen meleg szín, csak ott, ahol cselekedni kell |

**Két anyag van.** Ami a világban is létezik (napló, térkép), az papír és tinta. Ami csak a játékosnak szól (menü, HUD, felszerelés, bolt), az palakő, víz és ezüst. A kettőt nem keverjük egy felületen.

## 2. Elvek

1. **Először a világ.** A HUD a képernyő szélén él, a közepe üres. Ami nem kell, eltűnik: a célpont, az interakció, a társak kerete csak akkor látszik, ha van mit mutatnia.
2. **Egy képernyőn egy főgomb.** A világos, tömör gomb jelenti a következő lépést. Minden más gomb visszafogott.
3. **A szín sosem az egyetlen jel.** Ritkaság: szín és rombuszok száma. Javulás: szín, nyíl és szám. Káros állapot: szín és rombusz alak. Csapat: szín és név. Kiválasztás: szín, keret vagy pipa.
4. **Minden kézzel, billentyűvel és kontrollerrel is megy.** Nincs olyan funkció, amely csak egérrel érhető el.
5. **A díszítés dolgozik.** A harang a töltés állása, a víz a képesség ideje, a hullámvonal a kiválasztott fül. Üres dísz csak elválasztónak kerül a képre.

## 3. Színek

A változók a `src/ui/styles/base.css` elején vannak. A kontraszt a WCAG szerinti arány: szöveghez legalább 4,5, nagy szöveghez és jelekhez legalább 3 kell.

### Víz (alapok)

| Változó | Érték | Szerep |
|---|---|---|
| `--abyss` | `#060d0f` | A legmélyebb alap, töltőképernyő |
| `--deep` | `#0b1719` | Panelek, cellák |
| `--mere` | `#12262a` | Emelt felület |
| `--silt` | `#1d383c` | Elem az egér alatt |
| `--shallow` | `#2f5357` | Halvány rajz, kikapcsolt rész |

### Fém és jelzőszínek

| Változó | Érték | `--deep` alapon | `--silt` alapon | Szerep |
|---|---|---|---|---|
| `--bone` | `#efebdc` | 15,3 | 10,4 | Címek, fontos értékek |
| `--silver` | `#c6cfc6` | 11,4 | 7,8 | Folyó szöveg |
| `--pewter` | `#9aaba3` | 7,6 | 5,2 | Másodlagos szöveg |
| `--tarnish` | `#6f827b` | 4,5 | 3,1 | Letiltott elem, keret. Olvasandó szöveghez csak `--abyss` vagy `--deep` alapon |
| `--verdigris` | `#7cc0aa` | 8,7 | 5,9 | „A tiéd, ezt választottad" |
| `--verdigris-deep` | `#2f6a5d` | | | Kiválasztott elem kitöltése |
| `--candle` | `#f0c36a` | 11,1 | 7,6 | „Itt tegyél valamit": fókusz, küldetés, szobakód, elkölthető pont |
| `--garnet` | `#d6584b` | 4,7 | 3,2 | Élet, veszély. Csíkhoz és jelhez |
| romlás, hiba | `#f0a496` | 9,1 | 6,2 | Piros szöveg helyett ezt használd |

A kiválasztott sor kitöltésén (`#24544b`) a `--bone` 7,2, a `--silver` 5,4. A `--pewter` itt csak 3,6, ezért **kiválasztott sorban a másodlagos szöveg `--silver`**.

A világos főgomb felirata `#0b1719`, a gomb sötétebb szélén is 10,1.

### Ritkaság (`--deep` alapon)

| Fokozat | Érték | Kontraszt | Jel |
|---|---|---|---|
| Közönséges | `#b4beb6` | 9,5 | 1 rombusz |
| Finom | `#84c9a2` | 9,4 | 2 |
| Ritka | `#86b8e6` | 8,7 | 3 |
| Mesteri | `#d29add` | 8,2 | 4 |
| Legendás | `#f0bd5c` | 10,5 | 5 |

### Erőforrások

Mana `#6aa3e0`, energia `#d9d26a`, düh `#e2834a`, összpontosítás `#86c37c`, hit `#efd58c`, lelkek `#ac93d6`. A csík mellett mindig ott a neve és a száma.

### Papír

| Változó | Érték | Papíron (`#d6cbb0`) | Szerep |
|---|---|---|---|
| `--ink` | `#1f2320` | 9,9 | Szöveg |
| `--ink-soft` | `#423f31` | legalább 5,5 | Másodlagos szöveg |
| `--ink-red` | `#83281d` | 5,7 | Pipa, pecsét, követett küldetés |

## 4. Betűk

| Család | Mire | Vastagság |
|---|---|---|
| **Texturina** | Címek, nevek, menüpontok, párbeszéd, történet (dőlten) | 400 és 500 |
| **Ysabeau Office** | Minden más: leírás, gomb, szám, felirat | 500, kiemelve 600 és 700 |

Mindkettő OFL licencű, saját tárhelyről töltődik (`public/assets/ui/fonts`, woff2, magyar, angol és közép-európai jelekkel). Más betűt ne hozz be.

| Osztály | Méret | Mire |
|---|---|---|
| `.t-title` | 2,75 rem | Képernyő címe |
| `.t-head` | 1,625 rem | Tárgy, küldetés, személy neve |
| `.t-sub` | 1,1875 rem | Szakasz címe |
| `.t-lore` | 1,125 rem dőlt | Történet, leírás hangulattal |
| `.t-text` | 1,0625 rem | Folyó szöveg |
| `.t-label` | 0,9375 rem | Felirat egy érték mellett |

- Címben mondatkezdő nagybetű van. Csupa nagybetű és ritkított sor nincs. Az egyetlen kivétel a logó.
- Változó szám mellé `.num` jár: egyforma széles számjegyek, nem ugrál a sor.
- 100 százalékos felületmérettel, 1366x768-as ablakban sem lehet 11 képpontnál kisebb szöveg. Ezt a `tools/ui/shoot.cjs` jelzi.

## 5. Méretezés és térköz

- Minden méret `rem`. A gyökér mérete az ablakból és a **Felület mérete** beállításból jön: 1920x1080-on 17,5 képpont, 1366x768-on 14,5, és legalább 12. A felület így az egész képernyővel együtt nő, a kis ablak szövege mégis olvasható marad.
- Szűk helyen (kis ablak vagy nagy felületméret) az elrendezés vált, nem a betű lesz apró. Ezt `@container ui (max-width: 84rem)` és `(max-height: 50rem)` szabályok végzik, mert ezek a megnövelt rem-mel számolnak. A `@media` erre nem jó.
- Térközök: 0,35, 0,7, 1,1, 1,75, 2,5 és 4 rem. A képernyő bal széle 7vw, az ablakoké 5vw.
- Szélesvásznú kijelzőn a tartalom balra, a jelenet jobbra kerül. A HUD ablakai ott 12vw margót kapnak, hogy ne kelljen a fejet forgatni.
- Kattintható elem legalább 2,375 rem magas, a fontosabbak 2,75 vagy 3 rem.

## 6. Díszítés

- **Homorú sarok.** A ház formája: a sarkok befelé íveltek, mint a régi névtáblákon. Gomb, HUD-hely és keretezett panel is ilyen. Lekerekített téglalap és kapszula alakú gomb nincs.
- **Hullámvonal** (`WaveRule`): több, egymásba fonódó szál. Cím alatt áll, vagy két rész között. Képernyőnként legfeljebb egyszer, felfedezéskor nagyban.
- **Harang** (`Bell`): a küldetés jele. Az iránytűn, a térképen, a naplóban és a párbeszédben is ugyanaz a rajz.
- **Metszetek** (`public/assets/ui/art`): `bell`, `mere`, `doll`, `paper`, `slate`, `map`. A `tools/ui/engrave.py` és a `build-map.py` rajzolja őket számításból. Új kép is így készüljön, ne fotóból és ne kész díszcsomagból.
- **Ikonok** (`<Icon id="item/staff" />`): egyszínű rajz sraffozással. Az azonosítók listája: `src/ui/icons/README.md`. Ismeretlen azonosító sem hibázik: a legközelebbi rokon rajz jelenik meg.

## 7. Komponensek

A közös elemek a `src/ui/components` mappában vannak. Böngészőben beépített `select`, `range` vagy jelölőnégyzet nincs, és ne is legyen.

| Elem | Alap | Egér alatt | Fókusz | Kiválasztva, bekapcsolva | Letiltva |
|---|---|---|---|---|---|
| Gomb, `primary` | Világos fém | Gyertyaszín | Gyertyaszín keret | | Halvány keret, `--tarnish` felirat |
| Gomb, `plain` | Áttetsző palakő | `--silt`, gyertyaszín él | ugyanaz | `aria-pressed`: patinazöld | ugyanaz |
| Gomb, `danger` | Mint a `plain`, rózsás felirat | Sötétvörös | ugyanaz | | ugyanaz |
| Gomb, `quiet` | Csak szöveg | Aláhúzás | ugyanaz | | ugyanaz |
| Csúszka | Skála, ékalakú fogantyú, szám | Világosabb fogantyú | Keret a fogantyún | | |
| Kapcsoló | Szögletes sín, „Be" vagy „Ki" felirat | Világosabb él | Keret | Zöld sín és pipa | |
| Legördülő | Keretes sor nyíllal | Világosabb él | Keret | Pipa a sorban | |
| Léptető | Bal és jobb nyíl, „3 / 6" | Gyertyaszín nyíl | Keret | | |
| Színminta | Kerek minta | Nagyobb | Keret | Gyűrű és pipa | |
| Fülek | Szöveg egy vonalon | Világosabb | Keret | Gyertyaszín hullám | |
| Tárgycella | Ritkaság szerinti derengés és rombuszok | Gyertyaszín él | Keret | Csontszín kettős keret | Halvány rajz |
| Tehetség | Kör | Kissé nagyobb | Keret | Zöld kitöltés, pontok alul | Alig látszó gyűrű |

- **Fókusz:** 2 képpontos gyertyaszín keret, 3 képpont távolsággal. Csak akkor látszik, ha billentyűvel vagy kontrollerrel lépkedsz.
- **Megerősítés** (`Confirm`) csak visszavonhatatlan lépésnél van: törlés, eldobás, kilépés egy szobából. A biztonságos válasz kapja a fókuszt.
- **Üres állapot:** egy mondat arról, mi lesz itt, és ha van értelme, egy gomb a következő lépéshez.
- **Hiba:** mi történt, és mit tehet a játékos. Bocsánatkérés és hibakód a fő szövegben nincs.

### Irányítás a menükben

| Művelet | Billentyű | Kontroller |
|---|---|---|
| Mozgás | nyilak, Tab | iránygombok, bal kar |
| Kiválasztás | Enter, Szóköz | A |
| Vissza | Escape | B |
| Előző, következő fül | Q és E, Page Up és Page Down | LB és RB |
| Válasz a párbeszédben | 1 és 9 között | A |

A Tab a legfelső rétegben marad. Escape mindig egy szintet lép vissza.

## 8. HUD

- **Lent középen:** a harang pereme. Balra az élet, jobbra az erőforrás, alatta vékonyan az állóképesség, a közepén a szint és körülötte a tapasztalat. Az elvesztett élet helye egy pillanatig világos marad.
- **Képességek:** a perem ívét követik. Töltődéskor víz borítja a helyet, és a szint leapad. Ha kevés az erőforrás, a rajz elhalványul, és egy csepp jelenik meg.
- **Fent középen:** iránytű, a hely neve, az óra, alatta a célpont vagy a főellenség.
- **Bal fent:** a társak. **Jobb fent:** a követett küldetés. **Bal lent:** kis térkép és csevegés. **Jobb lent:** talált tárgyak.
- A szöveg mögött lágy, sötét átmenet van, mert a világ lehet hófehér köd is. Elmosás (`backdrop-filter`) és keverési mód a HUD-ban nincs, mert minden képkockában fizetni kellene érte.
- Alacsony életnél a perem lüktet, a képernyő széle vörös lesz, és a szám színe is változik.

## 9. Mozgás

| Mi | Idő | Görbe |
|---|---|---|
| Gomb, él, szín | 0,16 és 0,2 s között | `--ease` |
| Képernyő megjelenése | 0,32 s | `--ease` |
| Kiválasztott fül hulláma | 0,32 s | `--ease` |
| Felfedezés felirata | 5,2 s, ebből 0,5 s a megjelenés | |
| Elmerülés (halál) | 2,6 s víz, 4 s harang | `--ease` |

- `--ease`: `cubic-bezier(.22, .8, .24, 1)`. Gyorsan indul, vízként lassul. Rugózó, visszapattanó mozgás nincs.
- Csak `transform`, `opacity` és `clip-path` mozog folyamatosan.
- A **Kevesebb mozgás** beállítás (kezdőértéke a rendszerből jön) leállítja a hullámzást, a sodródást és a nagy átmeneteket. Az információ ilyenkor is megmarad.

## 10. Hang

A felület csak jelez, a hangot a hangmodul adja (`UiActions.sound`).

| Jel | Mikor |
|---|---|
| `hover` | Kattintható elem fölé érsz. Halk, sorozatban ritkítva |
| `click` | Bármely gomb |
| `open`, `close` | Ablak nyílik, zárul |
| `equip` | Tárgyat veszel fel |
| `confirm` | Főgomb: indulás, vásárlás, tanulás, utazás |
| `error` | A művelet nem lehetséges. Mindig szöveg is jár mellé |

Hangzás: víz, ezüst, papír, távoli harang. Elektronikus csipogás nincs.

## 11. Szövegek

- Magyarul **tegezünk**, röviden, egyenes szórenddel. A gomb azt mondja, amit a játékos tesz: „Felveszem", „Indulás Merefordba".
- Gondolatjelet nem használunk, helyette vessző, kettőspont vagy új mondat áll. Tartományt szóval írunk: „2 és 20 karakter között".
- Emoji nincs. Ha jel kell, ikon legyen.
- A humor halk és tárgyilagos: „Kettő, mert egyet mindig ott felejt az ember valakiben."
- Minden szöveg magyarul és angolul is megvan: `L('magyar', 'angol')` a `src/core/i18n.ts` fájlból. A fix feliratok helye a `src/ui/strings.ts`.
- A magyar szó hosszabb. Sort `text-overflow` csak névnél vághat, funkció feliratát soha.

## 12. Így igen, így nem

| Igen | Nem |
|---|---|
| Vonalakból épített, saját rajz | Kész „fantasy" keret, pergamentekercs, Cinzel betű |
| Egy gyertyaszínű pont a képen | Arany minden keretre |
| Sötét víz, egyszínű felület | Lila átmenet, üveghatású kártya, neonfény |
| Sorok vékony vonallal elválasztva | Kártya a kártyában |
| Homorú sarok | Kapszula alakú gomb |
| Szám és szó együtt | Csak szín vagy csak ikon |

## 13. Ellenőrzés

```
npx vite --config tools/ui/vite.config.ts                 # http://127.0.0.1:4876/tools/ui/gallery.html
node tools/ui/shoot.cjs ki.jpg 1366x768 3 600 title hud inventory:lang=en
node tools/ui/check.cjs                                    # billentyű, egér, kontroller
node tools/ui/check-icons.mjs                              # minden használt ikon létezik
```

A galéria minden képernyőt megnyit kitalált adatokkal: `?view=hud-boss&lang=en&scale=1.4&reduced`. A `shoot.cjs` összesített képet ment, és kiírja, ha szöveg lóg ki, nem fér el vagy túl kicsi. Új képernyőt mindkét nyelven, 1920x1080, 1366x768 és 2560x1080 méretben, valamint 1,4-es felületmérettel is nézz meg.
