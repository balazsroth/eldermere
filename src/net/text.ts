/** Everything the network says to a player. */
import type { LText } from '../core/contracts';

const L = (hu: string, en: string): LText => ({ hu, en });
export const TEXT = {
  noCharacter: L('Előbb hozz létre egy karaktert.', 'Create a character first.'),
  noRoom: L('Ezzel a kóddal nincs nyitott szoba. Nézd meg újra a kódot, vagy kérj egy frisset.', 'There is no open room with this code. Check it again, or ask for a new one.'),
  offline: L('Nincs internetkapcsolatod. A bemutatkozáshoz akkor is kell, ha egy hálózaton vagytok.', 'You are offline. The introduction needs the internet even when you share a network.'),
  broker: L('Nem érem el a kapcsolatközvetítőt. Nézd meg az internetet, aztán próbáld újra. Iskolai vagy céges hálózat le is tilthatja.', 'The matchmaking server cannot be reached. Check your internet and try again. A school or office network may block it.'),
  direct: L('A szoba megvan, de a két gép nem éri el egymást közvetlenül. Legyetek ugyanazon a wifin, és ne a vendéghálózaton.', 'The room exists, but the two machines cannot reach each other directly. Join the same Wi-Fi, and not its guest network.'),
  browser: L('Ez a böngésző nem tud közvetlenül kapcsolódni más gépekhez. Próbáld Chrome, Edge, Firefox vagy Safari friss változatával.', 'This browser cannot connect to other machines directly. Try a current Chrome, Edge, Firefox or Safari.'),
  full: L('Ez a szoba megtelt. Négyen fértek el benne.', 'This room is full. It holds four players.'),
  version: L('Nem ugyanaz a játékváltozat fut nálatok. Frissítsétek mindketten az oldalt (Ctrl+F5), aztán próbáljátok újra.', 'You are not running the same version of the game. Both of you should reload the page (Ctrl+F5) and try again.'),
  closed: L('A házigazda bezárta a szobát. Amit szereztél, a tiéd marad.', 'The host has closed the room. Whatever you earned stays yours.'),
  hostGone: L('Elveszett a kapcsolat a házigazdával. Amit szereztél, a tiéd marad.', 'The connection to the host is lost. Whatever you earned stays yours.'),
  kicked: L('A szoba megszakította a kapcsolatot, mert hibás adatok érkeztek tőled. Frissítsd az oldalt, és lépj be újra.', 'The room cut the connection because it received broken data from you. Reload the page and join again.'),
  slow: L('Túl lassú volt a kapcsolatod, ezért kiestél a szobából. A kóddal visszajöhetsz.', 'Your connection was too slow, so you dropped out of the room. You can come back with the code.'),
  lost: L('Megszakadt a kapcsolat. Próbálok visszajutni.', 'The connection broke. Trying to get back.'),
  back: L('Újra itt vagy.', 'You are back.'),
  loadFailed: L('Nem sikerült belépni a világba. Próbáld újra.', 'Entering the world failed. Please try again.'),
  waitArena: L('Megvárjuk, míg mindenki a Gyűrűbe ér.', 'Waiting for everyone to reach the Ring.'),
  running: L('Épp folyik egy mérkőzés. A következőben már te is benne leszel.', 'A match is being fought. You will be in the next one.'),
  matchOff: L('A mérkőzés félbeszakadt, mert elfogytak az ellenfelek.', 'The match was cut short because no opponents were left.'),
  notReady: L('Még nem mindenki áll készen.', 'Not everyone is ready yet.'),
  needTwo: L('A Gyűrűhöz legalább ketten kelletek.', 'The Ring needs at least two of you.'),
  needBoth: L('Mindkét csapatba kell legalább egy játékos.', 'Each team needs at least one player.'),
  brokerLost: L('Új társ most nem tud belépni, mert elveszett a kapcsolatközvetítő. Aki bent van, játszhat tovább.', 'Nobody new can join right now, because the matchmaking server is out of reach. Everyone inside can play on.'),
  brokerBack: L('A szobába megint be lehet lépni.', 'The room can be joined again.'),
  chatFast: L('Lassabban, így senki sem tudja elolvasni.', 'Slower, nobody can read this fast.'),
} satisfies Record<string, LText>;
export const away = (n: string): LText => L(`${n} kapcsolata megszakadt. Fél percig várunk rá.`, `${n} lost the connection. We will wait half a minute.`);
export const returned = (n: string): LText => L(`${n} visszatért.`, `${n} is back.`);
export const joined = (n: string): LText => L(`${n} belépett a szobába.`, `${n} entered the room.`);
export const left = (n: string): LText => L(`${n} kilépett a szobából.`, `${n} left the room.`);
export const rejoin = (code: string): LText => L(`A szobád még nyitva lehet: ${code}`, `Your room may still be open: ${code}`);
/** Reasons that travel as a word, so that everybody reads them in their own language. */
export type Why = 'full' | 'version' | 'closed' | 'kicked' | 'slow' | 'noRoom';
export const WHY: Record<Why, LText> = { full: TEXT.full, version: TEXT.version, closed: TEXT.closed, kicked: TEXT.kicked, slow: TEXT.slow, noRoom: TEXT.noRoom };
export const whyText = (w: unknown): LText => (typeof w === 'string' && Object.hasOwn(WHY, w) ? WHY[w as Why] : TEXT.closed);
