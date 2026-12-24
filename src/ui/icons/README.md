# Icon ids

Every `icon: string` in the UI contract takes one of these ids. Usage in the UI: `<Icon id="item/staff" />`.
Unknown ids never break: the lookup tries the exact id, then a keyword match on the last part (`item/iron_sword` finds
`item/sword`), then the category mark, then `ui/unknown`.

To add one: put a line in `tools/ui/icon-map.mjs`, then `node tools/ui/build-icons.mjs <clone of game-icons/icons>`.
Drawings are from game-icons.net (CC BY 3.0), redrawn with the engraved hatching of the game. Credits: `docs/credits/ui.json`.

**`ability/wizard/`** `basic`, `fireball`, `frostLance`, `frostNova`, `chainLightning`, `meteor`, `arcaneShield`, `blink`, `focus`

**`ability/rogue/`** `basic`, `backstab`, `smokeBomb`, `poison`, `shadowStep`, `daggerDance`, `throwingKnives`, `stealth`, `evade`

**`ability/warrior/`** `basic`, `shieldBash`, `shieldWave`, `groundSlam`, `warCry`, `whirlwind`, `charge`, `lastStand`, `heavyStrike`

**`ability/ranger/`** `basic`, `aimedShot`, `fireArrow`, `arrowRain`, `rootTrap`, `multiShot`, `frostArrow`, `wolfCall`, `roll`

**`ability/cleric/`** `basic`, `holyLight`, `heal`, `sanctuary`, `smite`, `blessing`, `ward`, `turnUndead`, `wrath`

**`ability/warlock/`** `basic`, `shadowBolt`, `soulDrain`, `curse`, `voidRift`, `summon`, `darkPact`, `fear`, `shroud`

**`ability/shared/`** `dodge`, `potion`, `sprint`, `block`, `jump`

**`talent/`** `vitality`, `power`, `mind`, `haste`, `critical`, `armor`, `endurance`, `lifesteal`, `fire`, `frost`, `storm`, `holy`, `shadow`, `poison`, `nature`, `precision`, `mastery`, `cooldown`, `resource`, `bell`

**`status/`** `burning`, `frozen`, `slowed`, `poisoned`, `bleeding`, `stunned`, `rooted`, `cursed`, `weakened`, `feared`, `shocked`, `shielded`, `regeneration`, `strengthened`, `haste`, `blessed`, `stealth`, `wet`, `drowning`, `rested`, `wellFed`, `bellCall`, `marked`

**`item/`** `staff`, `wand`, `grimoire`, `warlockStaff`, `daggers`, `dagger`, `sword`, `greatsword`, `mace`, `axe`, `bow`, `elvenBow`, `club`, `shield`, `shieldRound`, `quiver`, `orb`, `holySymbol`, `helmet`, `hood`, `hat`, `circlet`, `chest`, `robe`, `leather`, `mail`, `gloves`, `gloves_cloth`, `boots`, `boots_plate`, `ring`, `amulet`, `potion_health`, `potion_resource`, `potion_strength`, `elixir`, `food`, `bread`, `fish`, `bandage`, `herb`, `pelt`, `fang`, `silk`, `ore`, `gem`, `bone`, `essence`, `cloth`, `coin`, `letter`, `scroll`, `book`, `key`, `seal_forest`, `seal_ruins`, `seal_camp`, `seal`, `bellClapper`, `lantern`, `crown`, `bag`

**`class/`** `wizard`, `rogue`, `warrior`, `ranger`, `cleric`, `warlock`

**`race/`** `human`, `elf`, `dwarf`, `halfling`, `orc`

**`place/`** `mereford`, `castle`, `whisperwood`, `caerVael`, `banditCamp`, `crypt`, `arena`, `lake`

**`monster/`** `wolf`, `direwolf`, `bandit`, `banditArcher`, `drowned`, `drownedKnight`, `golem`, `wraith`, `spider`, `drownedKing`

**`portrait/`** `elder`, `smith`, `innkeeper`, `merchant`, `fisher`, `guard`, `priest`, `scholar`, `ghost`, `child`, `king`, `captain`, `bandit`, `elf`, `dwarf`, `bellringer`

**`ui/`** `anchor`, `banner`, `inventory`, `talents`, `journal`, `map`, `gold`, `quest`, `coop`, `arena`, `death`, `lock`, `unknown`, `sound`, `time_day`, `time_night`, `shop`, `skull`, `chest`, `bell`, `laurel`, `compass`

Ability ids follow `ability/<classId>/<abilityId>`, places `place/<PlaceId>`, monsters `monster/<MonsterId>`, classes `class/<ClassId>`,
races `race/<RaceId>`. `UiDialogue.portrait` takes a `portrait/<id>` or `monster/<id>` mark (or an image URL).

## Other conventions the game side needs

- `UiSettings.keys` maps an action to a `KeyboardEvent.code` or `Mouse0..4`. Action ids (defaults in `defaultUiState()`):
  `forward back left right jump sprint dodge crouch attack aim ability1 ability2 ability3 ability4 ability5 potion interact lock inventory skills journal map chat`.
- `UiAbility.key` and `hud.interact.key` may be a code (`KeyE`, `Mouse0`) or a plain label (`E`); both are shown correctly.
- `hud.buffs[].icon` uses `status/*`; `hud.resource` is one of `mana energy rage focus faith souls`.
- While `wantsCursor()` is true the UI captures the keyboard (capture phase, `stopPropagation`), including Escape and the
  panel keys that close the open panel. The game only has to open panels when none is open.
