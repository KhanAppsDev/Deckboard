/**
 * Invented classes, MMO style. Each has a fantasy, a mechanical angle (a real Magic mechanic that makes the deck
 * play differently from every other class), creature types that fit, and art tags so the pictures match.
 *
 * - types: creature types that belong (any of them)
 * - mech: Scryfall terms for the mechanic (the angle)
 * - re: the same mechanic as a test on rules text, to count members among creatures
 * - art: Scryfall art tags that fit the look
 */
export interface ClassIdea {
  name: string;
  from: string;
  fantasy: string;
  angle: string;
  types: string[];
  mech: string;
  re: RegExp;
  art: string[];
}

export const INVENTED: ClassIdea[] = [
  // ---- Path of Exile 1 ----
  { name: 'Totem Warden', from: 'Path of Exile: totems', fantasy: 'plants spirit totems that shield the party', angle: 'Totem armor (umbra) auras that save teammates’ creatures', types: ['Spirit', 'Totem'], mech: 'keyword:"totem armor" or keyword:umbra or o:"umbra armor"', re: /totem armor|umbra armor/, art: ['totem', 'totem-pole'] },
  { name: 'Occultist', from: 'Path of Exile: Witch', fantasy: 'hexes the horde with curses', angle: 'Curse auras on the enemy, and payoffs for enchanted opponents', types: ['Warlock', 'Horror'], mech: 't:curse or o:"enchanted player" or o:"enchant player"', re: /enchanted player|curse/, art: ['curse', 'ritual'] },
  { name: 'Chieftain', from: 'Path of Exile: Marauder', fantasy: 'leads the war band from the front', angle: 'Anthems: everything you control gets bigger', types: ['Warrior', 'Barbarian'], mech: 'o:"creatures you control get +"', re: /creatures you control get \+|other .* you control get \+/, art: ['war-chief', 'warband'] },
  { name: 'Gladiator', from: 'Path of Exile: Duelist', fantasy: 'wins the arena one duel at a time', angle: 'Fight spells and fighting creatures', types: ['Warrior', 'Soldier'], mech: 'o:"fights"', re: /\bfights?\b/, art: ['arena', 'gladiator'] },
  { name: 'Slayer', from: 'Path of Exile: Duelist', fantasy: 'executes anything that gets close', angle: 'Deathtouch on everything, and first strike to go with it', types: ['Assassin', 'Warrior'], mech: 'keyword:deathtouch', re: /deathtouch/, art: ['execution', 'axe'] },
  { name: 'Champion', from: 'Path of Exile: Duelist', fantasy: 'taunts the horde into hitting the strongest target', angle: 'Goad and lure: the horde must attack or block where you say', types: ['Knight', 'Soldier'], mech: 'keyword:goad or o:"must be blocked" or o:"attacks each combat if able"', re: /goad|must be blocked|blocks? each combat if able|attacks each combat if able/, art: ['banner', 'champion'] },
  { name: 'Raider', from: 'Path of Exile: Ranger', fantasy: 'strikes and steals before the horde reacts', angle: 'Raid: bonuses when you attacked this turn', types: ['Pirate', 'Warrior'], mech: 'o:raid', re: /\braid\b|if you attacked this turn/, art: ['raid', 'pillage'] },
  { name: 'Saboteur', from: 'Path of Exile: Shadow', fantasy: 'lays traps and mines in the horde’s path', angle: 'Trap spells and punishing anything that attacks', types: ['Rogue', 'Artificer'], mech: 't:trap or o:"attacks you"', re: /attacks you|trap/, art: ['trap', 'bomb'] },
  { name: 'Hierophant', from: 'Path of Exile: Templar', fantasy: 'builds shrines that grow stronger together', angle: 'Shrine enchantments that count each other', types: ['Cleric', 'Monk'], mech: 't:shrine', re: /shrine/, art: ['shrine', 'temple'] },
  { name: 'Inquisitor', from: 'Path of Exile: Templar', fantasy: 'purges the dead and the profane', angle: 'Graveyard hate and punishing spells the horde casts', types: ['Cleric', 'Soldier'], mech: 'o:"from a graveyard" or o:"exile target card"', re: /exile (target card|all cards|each) .*graveyard|from a graveyard/, art: ['inquisition', 'purge'] },
  { name: 'Pathfinder', from: 'Path of Exile: Ranger', fantasy: 'scouts ahead and maps the wilds', angle: 'Explore, scry and Map tokens', types: ['Scout', 'Ranger'], mech: 'keyword:explore or o:"Map token"', re: /explores?\b|map token/, art: ['map', 'jungle'] },
  // ---- Path of Exile 2 ----
  { name: 'Infernalist', from: 'Path of Exile 2: Witch', fantasy: 'burns with hellfire and commands demons', angle: 'Devils and demons that burn when they die', types: ['Demon', 'Devil', 'Imp'], mech: 't:devil or t:demon', re: /devil|demon/, art: ['hellfire', 'demon'] },
  { name: 'Blood Mage', from: 'Path of Exile 2: Witch', fantasy: 'spends life as a resource', angle: 'Pay life for power, Blood tokens, lifelink to refill', types: ['Vampire', 'Warlock'], mech: 'o:"pay" o:"life" or o:"Blood token"', re: /pay \d+ life|pay life|blood token/, art: ['blood', 'blood-magic'] },
  { name: 'Chronomancer', from: 'Path of Exile 2: Sorceress', fantasy: 'bends time: stalls the horde, steals turns', angle: 'Suspend, time counters, phasing and extra turns', types: ['Wizard'], mech: 'keyword:suspend or o:"time counter" or keyword:phasing or o:"extra turn"', re: /suspend|time counter|phases? out|extra turn/, art: ['clock', 'hourglass'] },
  { name: 'Tactician', from: 'Path of Exile 2: Mercenary', fantasy: 'drills formations and plants banners', angle: 'Battalion and attacking in formation', types: ['Soldier', 'Knight'], mech: 'o:battalion or o:"attacks with three or more"', re: /battalion|three or more (other )?creatures attack/, art: ['formation', 'banner'] },
  { name: 'Voidwalker', from: 'Path of Exile 2: Acolyte of Chayula', fantasy: 'steps through the void and erases things', angle: 'Devoid and exile: what’s gone stays gone', types: ['Eldrazi', 'Horror'], mech: 'keyword:devoid or (o:exile o:"until")', re: /devoid|processor|exile target .* until/, art: ['void', 'darkness'] },
  { name: 'Invoker', from: 'Path of Exile 2: Monk', fantasy: 'channels elements through every strike', angle: 'Prowess and magecraft: every spell powers up a fist', types: ['Monk'], mech: 'keyword:prowess or o:magecraft', re: /prowess|magecraft|whenever you cast an instant or sorcery/, art: ['martial-arts', 'lightning'] },
  { name: 'Lich', from: 'Path of Exile 2: Witch', fantasy: 'grows stronger with every corpse', angle: 'Power from the graveyard: counts dead creatures', types: ['Zombie', 'Skeleton', 'Wizard'], mech: 'o:"creature card in your graveyard" or o:"creature cards in your graveyard"', re: /creature cards? in your graveyard/, art: ['lich', 'skull'] },
  { name: 'Amazon', from: 'Path of Exile 2: Huntress', fantasy: 'hurls spears from the treeline', angle: 'Equipment that hits from range: reach and first strike', types: ['Warrior', 'Ranger', 'Archer'], mech: 't:equipment (o:reach or o:"first strike")', re: /equipped creature (has|gets).*(reach|first strike)/, art: ['spear', 'javelin'] },
  // ---- World of Warcraft ----
  { name: 'Paladin', from: 'World of Warcraft', fantasy: 'holy knight wrapped in protective auras', angle: 'Auras on your team, lifelink, protection', types: ['Knight', 'Cleric'], mech: 't:aura (o:lifelink or o:protection or o:indestructible)', re: /enchanted creature (gets|has).*(lifelink|protection|indestructible|vigilance)/, art: ['holy-light', 'paladin'] },
  { name: 'Death Knight', from: 'World of Warcraft', fantasy: 'raises runes and the dead it killed', angle: 'Rune auras and Zombie Knights that come back', types: ['Knight', 'Zombie'], mech: 't:rune or (t:knight t:zombie)', re: /rune/, art: ['runes', 'death-knight'] },
  { name: 'Evoker', from: 'World of Warcraft', fantasy: 'draconic magic and dragon allies', angle: 'Dragons and spells that care about Dragons', types: ['Dragon', 'Drake'], mech: 'o:"Dragon"', re: /dragon/, art: ['dragon', 'dragon-breath'] },
  { name: 'Witch Doctor', from: 'Diablo', fantasy: 'feeds fetishes to the spirits for power', angle: 'Sacrifice outlets: turn your own creatures into value', types: ['Shaman', 'Spirit'], mech: 'o:"Sacrifice a creature:"', re: /sacrifice (a|another) creature:/, art: ['voodoo', 'mask'] },
  { name: 'Reaper', from: 'Lost Ark', fantasy: 'harvests souls whenever anything dies', angle: 'Death triggers: whenever a creature dies, you profit', types: ['Spirit', 'Zombie', 'Assassin'], mech: 'o:"whenever another creature dies" or o:"whenever a creature dies"', re: /whenever (another|a) (nontoken )?creature dies|whenever a creature an opponent controls dies/, art: ['scythe', 'reaper'] },
  { name: 'Gunslinger', from: 'Lost Ark', fantasy: 'quick-draw shooter that never misses', angle: 'Pingers: tap to deal 1 damage, again and again', types: ['Rogue', 'Pirate', 'Mercenary'], mech: 'o:"{T}:" o:"deals 1 damage"', re: /\{t\}: [^.]*deals 1 damage/, art: ['gun', 'pistol'] },
  { name: 'Artillerist', from: 'Lost Ark', fantasy: 'shells the horde from behind the lines', angle: 'Damage split among many targets and siege artifacts', types: ['Artificer', 'Soldier'], mech: 'o:"divided as you choose" or o:"damage to each creature"', re: /divided as you choose|damage to each creature/, art: ['cannon', 'catapult'] },
  { name: 'Summoner', from: 'Final Fantasy', fantasy: 'calls down great Summons, one chapter at a time', angle: 'Saga creatures and Summons', types: ['Saga'], mech: '(t:saga t:creature) or o:"Summon"', re: /summon|chapter/, art: ['summoning', 'summon'] },
  { name: 'Red Mage', from: 'Final Fantasy', fantasy: 'half sword, half spell', angle: 'Two-color spells and equipped spellcasters', types: ['Wizard', 'Warrior'], mech: '((t:instant or t:sorcery) c:m) or o:"equipped creature"', re: /equipped creature|whenever you cast a multicolored/, art: ['rapier', 'red-mage'] },
  { name: 'Blue Mage', from: 'Final Fantasy', fantasy: 'learns the enemy’s own tricks', angle: 'Copying and stealing what the horde casts', types: ['Wizard', 'Shapeshifter'], mech: 'o:"copy target" or o:"you may cast" o:"opponent"', re: /copy target|copy that spell|cast .* an opponent owns|from among cards exiled/, art: ['mimic', 'copy'] },
  { name: 'Dragoon', from: 'Final Fantasy', fantasy: 'leaps into the sky and crashes down', angle: 'Gains flying on attack, and damage when it lands', types: ['Knight', 'Soldier', 'Drake'], mech: 'o:"gains flying until end of turn"', re: /gains? flying until end of turn/, art: ['lance', 'jump'] },
  { name: 'Dancer', from: 'Final Fantasy', fantasy: 'keeps the party moving with rhythm', angle: 'Untap effects and extra attacks for teammates', types: ['Performer', 'Bard'], mech: 'o:"untap target creature" or o:"untap all creatures"', re: /untap (target|another target|all|each) creatures?/, art: ['dancing', 'dance'] },
  // ---- Elder Scrolls / Guild Wars ----
  { name: 'Templar', from: 'Elder Scrolls Online', fantasy: 'sun-blessed healer and spear', angle: 'Lifegain that turns into power', types: ['Cleric', 'Knight'], mech: 'o:"whenever you gain life"', re: /whenever you gain life/, art: ['sun', 'sunlight'] },
  { name: 'Nightblade', from: 'Elder Scrolls Online', fantasy: 'strikes from the shadows and vanishes', angle: 'Shadow, ninjutsu, and unblockable strikes', types: ['Ninja', 'Rogue', 'Assassin'], mech: 'keyword:shadow or keyword:ninjutsu', re: /\bshadow\b|ninjutsu/, art: ['shadows', 'stealth'] },
  { name: 'Arcanist', from: 'Elder Scrolls Online', fantasy: 'reads forbidden tomes and draws power from them', angle: 'Card draw that turns into damage or bodies', types: ['Horror', 'Wizard'], mech: 'o:"whenever you draw"', re: /whenever you draw/, art: ['book', 'tentacle'] },
  { name: 'Cryomancer', from: 'Elder Scrolls / Diablo', fantasy: 'freezes the horde in place', angle: 'Snow permanents and stun counters', types: ['Elemental', 'Wizard'], mech: 't:snow or o:"stun counter"', re: /stun counter|\bsnow\b/, art: ['ice', 'frost'] },
  { name: 'Mesmer', from: 'Guild Wars 2', fantasy: 'confuses the horde with illusions and clones', angle: 'Illusions and copies of creatures', types: ['Illusion', 'Shapeshifter'], mech: 't:illusion or o:"copy of target creature"', re: /illusion|copy of (target|another) creature|token that's a copy/, art: ['illusion', 'mirror'] },
  { name: 'Medium', from: 'Guild Wars / D&D', fantasy: 'speaks with the dead and sends them back out', angle: 'Disturb and flashback: cards that come back as spirits', types: ['Spirit'], mech: 'keyword:disturb or keyword:flashback', re: /disturb|flashback/, art: ['ghost', 'spirit'] },
  { name: 'Skinwalker', from: 'Diablo: Druid', fantasy: 'shifts between human and beast', angle: 'Daybound / nightbound werewolves and transforming cards', types: ['Werewolf', 'Wolf', 'Shapeshifter'], mech: 'keyword:daybound or keyword:transform', re: /daybound|nightbound|transform/, art: ['werewolf', 'transformation'] },
  { name: 'Battlemage', from: 'Elder Scrolls', fantasy: 'arms itself with living weapons', angle: 'Equipment that brings its own body (living weapon, For Mirrodin!)', types: ['Germ', 'Rebel', 'Warrior'], mech: 'keyword:"living weapon" or o:"For Mirrodin"', re: /living weapon|for mirrodin/, art: ['sword', 'armor'] },
  // ---- the four elements ----
  { name: 'Aeromancer', from: 'elemental mages', fantasy: 'rides the wind; everything flies', angle: 'Flying-matters: payoffs for fliers', types: ['Bird', 'Elemental', 'Djinn'], mech: 'o:"creatures you control with flying" or o:"creature with flying"', re: /with flying you control|creatures you control with flying|flying creatures you control/, art: ['wind', 'clouds'] },
  { name: 'Geomancer', from: 'elemental mages', fantasy: 'moves the earth itself', angle: 'Landfall: every land drop does something', types: ['Elemental'], mech: 'o:landfall', re: /landfall|whenever a land enters/, art: ['earth', 'rocks'] },
  { name: 'Tidecaller', from: 'elemental mages', fantasy: 'washes the horde back out to sea', angle: 'Bounce: return creatures to hand, again and again', types: ['Merfolk', 'Elemental'], mech: 'o:"return target creature to its owner\'s hand"', re: /return [^.]*to its owner's hand/, art: ['wave', 'ocean'] },
  { name: 'Pyromancer', from: 'elemental mages', fantasy: 'every spell ends in fire', angle: 'Noncombat damage: burn the horde every time you cast', types: ['Shaman', 'Wizard', 'Elemental'], mech: 'o:"deals 1 damage to each opponent" or o:"whenever you cast" o:"damage"', re: /whenever you cast [^.]*damage|deals \d damage to each opponent/, art: ['fire', 'fireball'] },
  // ---- everyday professions ----
  { name: 'Blacksmith', from: 'everyday trades', fantasy: 'forges gear and arms the whole party', angle: 'Equipment, cheap equips and attaching to teammates’ creatures', types: ['Dwarf', 'Artificer'], mech: 't:equipment', re: /equipped creature|\bequip\b/, art: ['forge', 'anvil', 'blacksmith'] },
  { name: 'Miner', from: 'everyday trades', fantasy: 'digs deep for treasure and ore', angle: 'Caves, Treasure and descending into the depths', types: ['Dwarf'], mech: 't:cave or o:descend or o:"Treasure"', re: /cave|descend|treasure/, art: ['mine', 'cave', 'pickaxe'] },
  { name: 'Fisher', from: 'everyday trades', fantasy: 'reels in whatever the sea offers', angle: 'Fish and Otter tokens, and creatures that come from the water', types: ['Fish', 'Otter', 'Merfolk'], mech: 'o:"Fish" or o:"Otter"', re: /\bfish\b|otter/, art: ['fishing', 'fish'] },
  { name: 'Farmer', from: 'everyday trades', fantasy: 'plants fields so everyone eats', angle: 'Land ramp: fetch basics, extra land drops', types: ['Peasant', 'Human'], mech: 'o:"search your library for a basic land"', re: /search your library for [^.]*land|play an additional land/, art: ['farm', 'wheat', 'harvest'] },
  { name: 'Merchant', from: 'everyday trades', fantasy: 'trades favors and makes deals', angle: 'Gift: give a teammate something to unlock a bonus', types: ['Citizen', 'Advisor'], mech: 'keyword:gift', re: /\bgift\b|promised gift/, art: ['market', 'coins'] },
  { name: 'Innkeeper', from: 'everyday trades', fantasy: 'keeps the whole table fed and rested', angle: 'Effects that hit each player: everyone draws, everyone gains life', types: ['Citizen', 'Peasant'], mech: 'o:"each player gains" or o:"each player draws"', re: /each player (gains|draws|may draw|creates)/, art: ['tavern', 'inn'] },
  { name: 'Alchemist', from: 'everyday trades', fantasy: 'brews potions from whatever is lying around', angle: 'Clues and Blood tokens: crack them for value', types: ['Human', 'Wizard', 'Artificer'], mech: 'o:"Clue" or o:"Blood token"', re: /clue|blood token|investigate/, art: ['potion', 'alchemy'] },
  { name: 'Mason', from: 'everyday trades', fantasy: 'raises walls the horde can’t climb', angle: 'Defenders, and turning defense into damage', types: ['Wall', 'Dwarf'], mech: 'keyword:defender', re: /\bdefender\b/, art: ['construction', 'masonry'] },
  { name: 'Librarian', from: 'everyday trades', fantasy: 'always has the right book', angle: 'Learn and Lessons: fetch the answer from your sideboard', types: ['Advisor', 'Wizard'], mech: 'keyword:learn or t:lesson', re: /\blearn\b|lesson/, art: ['library', 'books'] },
  { name: 'Weaver', from: 'everyday trades', fantasy: 'spins webs and nets that hold the horde', angle: 'Spiders and reach: catch fliers in the web', types: ['Spider'], mech: 'o:"Spider"', re: /spider/, art: ['web', 'spider'] },
  { name: 'Courier', from: 'everyday trades', fantasy: 'runs cards and supplies between allies', angle: 'Target player draws: card advantage aimed at teammates', types: ['Bird', 'Scout'], mech: 'o:"target player draws"', re: /target player draws/, art: ['letter', 'messenger'] },
  { name: 'Jeweler', from: 'everyday trades', fantasy: 'cuts gems that store power', angle: 'Powerstones and mana rocks', types: ['Artificer', 'Dwarf'], mech: 'o:"Powerstone" or (t:artifact o:"{T}: Add")', re: /powerstone|\{t\}: add/, art: ['gem', 'crystal'] },
  { name: 'Medic', from: 'everyday trades', fantasy: 'patches up whoever is hurt', angle: 'Damage prevention and removing counters', types: ['Cleric', 'Doctor'], mech: 'o:"prevent" o:"damage"', re: /prevent [^.]*damage|remove (a|all) [^.]*counters/, art: ['medicine', 'healing'] },
  { name: 'Mentor', from: 'everyday trades', fantasy: 'trains rookies into veterans', angle: 'Mentor and training: big ones teach the small ones', types: ['Soldier', 'Advisor'], mech: 'keyword:mentor or keyword:training', re: /mentor|training/, art: ['training', 'teacher'] },
  { name: 'Diplomat', from: 'everyday trades', fantasy: 'wins by votes, deals and the crown', angle: 'The monarch and voting', types: ['Noble', 'Advisor'], mech: 'o:monarch or o:vote', re: /monarch|\bvote/, art: ['throne', 'crown'] },
  { name: 'Gambler', from: 'everyday trades', fantasy: 'bets everything on a roll', angle: 'Coin flips and dice rolls', types: ['Rogue'], mech: 'o:"flip a coin" or o:"roll a"', re: /flip a coin|roll a d|roll a/, art: ['dice', 'gambling'] },
  { name: 'Gravedigger', from: 'everyday trades', fantasy: 'brings the fallen back to hand', angle: 'Return creature cards from the graveyard to hand', types: ['Zombie', 'Peasant'], mech: 'o:"from your graveyard to your hand"', re: /from your graveyard to your hand/, art: ['grave', 'shovel'] },
  { name: 'Cavalier', from: 'everyday trades', fantasy: 'rides into battle on a trusted mount', angle: 'Mounts and saddling', types: ['Knight', 'Horse', 'Mount'], mech: 'keyword:saddle or t:mount', re: /saddle|mount/, art: ['horse', 'cavalry'] },
  { name: 'Archaeologist', from: 'everyday trades', fantasy: 'digs up lost relics', angle: 'Discover and craft: dig artifacts out of the past', types: ['Scout', 'Artificer'], mech: 'keyword:discover or keyword:craft', re: /discover|craft with/, art: ['ruins', 'relic'] },
  { name: 'Bounty Hunter', from: 'everyday trades', fantasy: 'tracks the biggest target and collects', angle: 'Bounty counters and outlaws', types: ['Mercenary', 'Rogue'], mech: 'o:"bounty" or o:"outlaw"', re: /bounty|outlaw/, art: ['wanted', 'bounty'] },
  // ---- more ascendancies and jobs ----
  { name: 'Juggernaut', from: 'Path of Exile: Marauder', fantasy: 'simply cannot be stopped', angle: 'Indestructible bodies that keep coming', types: ['Warrior', 'Golem', 'Juggernaut'], mech: 't:creature o:indestructible', re: /indestructible/, art: ['juggernaut', 'armor'] },
  { name: 'Titan', from: 'Path of Exile 2: Warrior', fantasy: 'a giant among the party', angle: 'Huge creatures: power 6 or more', types: ['Giant', 'Titan'], mech: 't:creature pow>=6', re: /giant|titan/, art: ['giant', 'colossus'] },
  { name: 'Witchhunter', from: 'Path of Exile 2: Mercenary', fantasy: 'punishes every spell the horde casts', angle: 'Triggers when opponents cast spells', types: ['Soldier', 'Human'], mech: 'o:"whenever an opponent casts"', re: /whenever an opponent casts/, art: ['witch-hunter', 'crossbow'] },
  { name: 'Trickster', from: 'Path of Exile: Shadow', fantasy: 'is never where you expect', angle: 'Flash creatures: ambush the horde at instant speed', types: ['Faerie', 'Rogue'], mech: 't:creature keyword:flash', re: /\bflash\b/, art: ['trickster', 'mask'] },
  { name: 'Elementalist', from: 'Path of Exile / Guild Wars 2', fantasy: 'summons fire, water, earth and air', angle: 'Evoke and Elemental tokens', types: ['Elemental'], mech: 'keyword:evoke or o:"Elemental creature token"', re: /evoke|elemental creature token/, art: ['elemental'] },
  { name: 'Guardian', from: 'Path of Exile / Guild Wars 2', fantasy: 'shields every ally at once', angle: 'Team-wide protection: other creatures you control have hexproof or indestructible', types: ['Knight', 'Cleric', 'Soldier'], mech: 'o:"other creatures you control have"', re: /other creatures you control (have|gain)/, art: ['shield', 'guardian'] },
  { name: 'Demon Hunter', from: 'World of Warcraft / Diablo', fantasy: 'glass cannon that strikes twice', angle: 'Double strike and haste', types: ['Elf', 'Warrior'], mech: 'keyword:"double strike"', re: /double strike/, art: ['demon-hunter', 'glaive'] },
  { name: 'Revenant', from: 'Guild Wars 2', fantasy: 'channels the power of legends', angle: 'Legends matter: payoffs for legendary permanents', types: ['Spirit', 'Avatar'], mech: 'o:"legendary creature" or o:"legendary spell"', re: /legendary (creature|spell|permanent)s? you control|historic/, art: ['legend', 'avatar'] },
  { name: 'Gunlancer', from: 'Lost Ark', fantasy: 'a walking shield wall', angle: 'Toughness boosts: the whole team gets +0/+N', types: ['Soldier', 'Knight'], mech: 'o:"get +0/+" or o:"gets +0/+"', re: /\+0\/\+\d/, art: ['shield', 'lance'] },
  { name: 'Scholar', from: 'Final Fantasy', fantasy: 'heals through a fairy familiar', angle: 'Faeries and flash fliers', types: ['Faerie'], mech: 't:faerie or o:"Faerie"', re: /faerie/, art: ['fairy', 'faerie'] },
  { name: 'Djinn Binder', from: 'Path of Exile 2: Disciple of Varashta', fantasy: 'binds djinn and efreet to serve', angle: 'Djinn and Efreet: big fliers with a price', types: ['Djinn', 'Efreet'], mech: 't:djinn or t:efreet', re: /djinn|efreet/, art: ['djinn', 'genie'] },
  { name: 'Spiritborn', from: 'Diablo IV', fantasy: 'fights alongside animal spirits', angle: 'Spirit and Cat creatures that protect each other', types: ['Spirit', 'Cat'], mech: '(t:spirit or t:cat) o:"other"', re: /spirit|cat/, art: ['spirit-animal', 'jaguar'] },
  { name: 'Crusader', from: 'Diablo III', fantasy: 'holy warrior with a shield and a flail', angle: 'Knights with lifelink and first strike', types: ['Knight'], mech: 't:knight (o:lifelink or o:"first strike")', re: /lifelink|first strike/, art: ['crusade', 'flail'] },
  { name: 'Shadowhunter', from: 'Lost Ark', fantasy: 'turns into a demon when it matters', angle: 'Becomes bigger: creatures that transform or become something', types: ['Warlock', 'Demon'], mech: 'o:"becomes a" o:"creature"', re: /becomes? an? [^.]*creature/, art: ['demon-form', 'shadow'] },
  { name: 'Wardancer', from: 'Lost Ark', fantasy: 'flows between strikes like a dance', angle: 'Untap and attack again: vigilance and untap tricks', types: ['Monk'], mech: 'o:"untap" t:creature', re: /\buntap\b/, art: ['martial-arts', 'dance'] },
  { name: 'Herald', from: 'Path of Exile: heralds', fantasy: 'announces the team’s arrival with banners', angle: 'Enters-the-battlefield triggers for every creature you play', types: ['Soldier', 'Angel'], mech: 'o:"whenever another creature you control enters"', re: /whenever another creature (you control )?enters/, art: ['trumpet', 'herald'] },
  // ---- the earlier set ----
  { name: 'Gardener', from: 'your own Gardener', fantasy: 'grows a garden of Plants, Saprolings and Fungi', angle: 'Token sprouts and growth', types: ['Plant', 'Saproling', 'Fungus', 'Dryad', 'Treefolk'], mech: 'o:"Plant" or o:"Saproling"', re: /plant|saproling/, art: ['flower', 'garden'] },
  { name: 'Beekeeper', from: 'cozy games', fantasy: 'tends a hive of Insects', angle: 'Insect swarms', types: ['Insect'], mech: 'o:"Insect"', re: /insect/, art: ['bee'] },
  { name: 'Shepherd', from: 'cozy games', fantasy: 'herds grazing beasts', angle: 'Herds of grazing creatures', types: ['Sheep', 'Goat', 'Ox', 'Elk', 'Unicorn'], mech: 'o:"Goat" or o:"Sheep"', re: /goat|sheep|\box\b/, art: ['sheep', 'goat'] },
  { name: 'Falconer', from: 'Ranger fantasies', fantasy: 'sends birds after the horde', angle: 'Bird tokens and fliers', types: ['Bird'], mech: 'o:"Bird"', re: /\bbird/, art: ['falcon', 'hawk', 'owl'] },
  { name: 'Stormcaller', from: 'Path of Exile 2: Stormweaver', fantasy: 'calls down lightning and storms', angle: 'Spells chaining into more spells', types: ['Elemental', 'Weird'], mech: 'o:lightning or o:storm', re: /lightning|storm/, art: ['lightning', 'storm'] },
  { name: 'Puppeteer', from: 'Guild Wars / Dark Souls', fantasy: 'pulls the strings of constructs', angle: 'Artifact creatures and animating artifacts', types: ['Construct', 'Golem', 'Scarecrow', 'Thopter'], mech: 'o:"artifact creature"', re: /artifact creature/, art: ['puppet', 'marionette'] },
  { name: 'Necromancer', from: 'Path of Exile / Diablo', fantasy: 'raises the dead to fight', angle: 'Reanimation: return creatures from the graveyard to the battlefield', types: ['Zombie', 'Skeleton', 'Spirit'], mech: 'o:"from your graveyard to the battlefield"', re: /from (your|a) graveyard to the battlefield/, art: ['necromancy', 'undead'] },
  { name: 'Chef', from: 'cozy games', fantasy: 'feeds the table with Food', angle: 'Food tokens', types: [], mech: 'o:"Food"', re: /\bfood\b/, art: ['food', 'cooking'] },
  { name: 'Smuggler', from: 'Lost Ark / pirates', fantasy: 'stashes and hands out Treasure', angle: 'Treasure tokens', types: [], mech: 'o:"Treasure"', re: /treasure/, art: ['treasure'] },
  { name: 'Astronomer', from: 'Final Fantasy: Astrologian', fantasy: 'reads the stars and the moon', angle: 'Scry and top-of-library tricks', types: [], mech: 'keyword:scry or o:"look at the top"', re: /\bscry\b|look at the top/, art: ['moon', 'stars', 'constellation'] },
  { name: 'Beastmaster', from: 'World of Warcraft: Hunter', fantasy: 'leads a pack of beasts', angle: 'Beasts and creatures that fight for you', types: ['Beast', 'Wolf', 'Bear', 'Cat', 'Dog', 'Boar'], mech: 'o:"Beast"', re: /beast/, art: ['beast'] },
  { name: 'Shipwright', from: 'Sea of Thieves', fantasy: 'builds and crews vehicles', angle: 'Vehicles and crew', types: ['Vehicle', 'Pilot'], mech: 'o:crew', re: /\bcrew\b/, art: ['ship'] },
];

/**
 * Which roles each invented class suits (it only comes up for those), and an out-of-the-box mechanic of its own:
 * a new keyword with reminder text you could print on your custom cards.
 */
type R = 'atk' | 'sup' | 'ctl' | 'def';
export const CLASS_EXTRA: Record<string, { roles: R[]; twist: string }> = {
  'Totem Warden': { roles: ['def', 'sup'], twist: 'Raise Totem {2} — Create a 0/3 Totem artifact creature with defender and “Other creatures your team controls get +0/+1.” Sorcery speed.' },
  Occultist: { roles: ['ctl'], twist: 'Hex N — When this enters, put N hex counters on target creature. It gets -1/-1 for each hex counter. Remove one at the beginning of your upkeep.' },
  Chieftain: { roles: ['atk'], twist: 'Warcry — When this enters, creatures your team controls get +1/+0 and gain haste until end of turn.' },
  Gladiator: { roles: ['atk', 'def'], twist: 'Duel — When this enters, it fights the creature with the greatest power the horde controls. If it survives, put a +1/+1 counter on it.' },
  Slayer: { roles: ['ctl', 'atk'], twist: 'Executioner — Whenever this deals combat damage to a creature with greater power than its own, destroy that creature.' },
  Champion: { roles: ['def'], twist: 'Taunt — Creatures the horde controls attack you if able, and must block this creature if able.' },
  Raider: { roles: ['atk'], twist: 'Plunder — Whenever this attacks, if you also attacked last turn, create a Treasure and give it to a teammate.' },
  Saboteur: { roles: ['ctl', 'def'], twist: 'Set Trap {1} — Exile this from your hand face down. When a creature the horde controls attacks, you may cast it for free.' },
  Hierophant: { roles: ['sup'], twist: 'Consecrate — Shrines you control also count enchantments your teammates control.' },
  Inquisitor: { roles: ['ctl'], twist: 'Purge — Whenever the horde casts a spell, exile the top card of its graveyard. If it was a creature card, deal 1 damage to any target.' },
  Pathfinder: { roles: ['sup'], twist: 'Scout Ahead — At the beginning of combat, look at the top card of the horde’s library. You may put it on the bottom.' },
  Infernalist: { roles: ['atk'], twist: 'Hellfire — When a creature you control dies, it deals damage equal to its power divided as you choose among creatures the horde controls.' },
  'Blood Mage': { roles: ['atk', 'sup'], twist: 'Bloodprice — Once each turn, you may pay life equal to a spell’s mana value instead of its mana cost.' },
  Chronomancer: { roles: ['ctl'], twist: 'Rewind — {T}: The next creature the horde casts this turn phases out with a time counter. It phases in when the last counter is removed.' },
  Tactician: { roles: ['atk', 'def'], twist: 'Formation — While three or more creatures your team controls are attacking or blocking, they get +1/+1 and first strike.' },
  Voidwalker: { roles: ['ctl'], twist: 'Unmake — Whenever a card the horde owns is exiled, scry 1. Cards your spells exile can’t return.' },
  Invoker: { roles: ['atk'], twist: 'Combo — This gets +1/+0 for each spell you’ve cast this turn. With three or more, it has double strike.' },
  Lich: { roles: ['atk', 'ctl'], twist: 'Phylactery — If this would die, exile a creature card from your graveyard instead.' },
  Amazon: { roles: ['atk'], twist: 'Javelin — Unattach this Equipment: it deals damage equal to the equipped creature’s power to target attacking creature.' },
  Paladin: { roles: ['sup', 'def'], twist: 'Blessing — Your Auras may enchant teammates’ creatures. Whenever an enchanted creature deals damage, you gain 1 life.' },
  'Death Knight': { roles: ['atk', 'def'], twist: 'Rune of Undeath — When enchanted creature dies, return it as a 2/2 black Zombie Knight with this Rune attached.' },
  Evoker: { roles: ['atk'], twist: 'Empower {R} — You may pay {R} up to three times as you cast this. It deals 1 more damage to each creature the horde controls for each.' },
  'Witch Doctor': { roles: ['sup', 'atk'], twist: 'Fetish — Sacrifice a token: target teammate draws a card. Once each turn per teammate.' },
  Reaper: { roles: ['ctl'], twist: 'Harvest — Whenever a creature the horde controls dies, put a soul counter on this. Remove three: destroy target creature.' },
  Gunslinger: { roles: ['ctl', 'atk'], twist: 'Reload — {T}: Deal 1 damage to target attacking creature. Whenever you cast an instant, untap this.' },
  Artillerist: { roles: ['ctl'], twist: 'Barrage — This spell costs {1} less for each tapped creature the horde controls.' },
  Summoner: { roles: ['atk', 'sup'], twist: 'Grand Summon — When the final chapter resolves, instead of sacrificing this, a teammate gains control of it.' },
  'Red Mage': { roles: ['atk', 'ctl'], twist: 'Dualcast — Whenever you cast your second spell each turn, copy it.' },
  'Blue Mage': { roles: ['ctl'], twist: 'Learn Skill — Whenever the horde casts a noncreature spell, you may exile it as it resolves. You may cast it later.' },
  Dragoon: { roles: ['atk'], twist: 'Jump {1} — Remove this from combat. At end of combat, it deals damage equal to its power to target creature.' },
  Dancer: { roles: ['sup'], twist: 'Partner Dance — {T}: Untap target creature a teammate controls. It gets +1/+1 until end of turn.' },
  Templar: { roles: ['sup'], twist: 'Radiance — Whenever you gain life, each teammate gains 1 life.' },
  Nightblade: { roles: ['atk'], twist: 'Vanish — After this deals combat damage, return it to your hand. It costs {1} less to cast this turn.' },
  Arcanist: { roles: ['sup', 'ctl'], twist: 'Crux — Whenever you draw your third card each turn, put a crux counter here. Remove three: draw two and deal 2 damage to each attacking creature.' },
  Cryomancer: { roles: ['ctl'], twist: 'Chill — Whenever your spells tap a creature, put a stun counter on it.' },
  Mesmer: { roles: ['ctl', 'def'], twist: 'Phantasm — Whenever a creature the horde controls attacks, create a 1/1 Illusion that blocks it if able and dies when targeted.' },
  Medium: { roles: ['sup'], twist: 'Séance — Once each turn, cast a creature card from a teammate’s graveyard. It enters as a 1/1 Spirit with flying.' },
  Skinwalker: { roles: ['atk', 'def'], twist: 'Shift — At the beginning of combat, choose: this is a 4/2 with trample, or a 2/5 with reach.' },
  Battlemage: { roles: ['atk'], twist: 'Spellblade — Whenever you cast an instant or sorcery, attach target Equipment you control to target creature you control.' },
  Aeromancer: { roles: ['atk'], twist: 'Tailwind — Fliers your team controls get +1/+0. At end of turn, untap them.' },
  Geomancer: { roles: ['sup'], twist: 'Terraform — Whenever a land enters under your control, each teammate may put a land card from their hand onto the battlefield tapped.' },
  Tidecaller: { roles: ['ctl'], twist: 'Riptide — If a creature the horde controls would return to its hand, put it on the bottom of its library instead.' },
  Pyromancer: { roles: ['atk'], twist: 'Ember — Whenever you cast an instant or sorcery, deal 1 damage to each attacking creature.' },
  Gardener: { roles: ['def', 'sup'], twist: 'Sprout — When a token you control dies, create a 0/1 Plant token for each teammate.' },
  Beekeeper: { roles: ['atk'], twist: 'Swarm — Insects you control get +1/+0 for each other Insect you control, up to +3.' },
  Shepherd: { roles: ['def', 'sup'], twist: 'Flock — Whenever a creature you control blocks, each other creature you control gets +0/+1 until end of turn.' },
  Falconer: { roles: ['atk', 'ctl'], twist: 'Hunt — {T}: Target Bird you control deals 1 damage to target creature. If that creature dies, draw a card.' },
  Stormcaller: { roles: ['atk'], twist: 'Overcharge — The third instant or sorcery you cast each turn has storm.' },
  Puppeteer: { roles: ['ctl'], twist: 'Strings {2},{T} — Gain control of target creature with power 2 or less the horde controls until end of turn. It attacks the horde if able.' },
  Necromancer: { roles: ['atk', 'def'], twist: 'Raise — Whenever a creature the horde controls dies, you may pay {1}. If you do, create a 2/2 black Zombie.' },
  Chef: { roles: ['sup'], twist: 'Feast — Whenever you sacrifice a Food, each player on your team gains 1 life and puts a +1/+1 counter on a creature.' },
  Smuggler: { roles: ['sup'], twist: 'Contraband — Treasure you create may enter under a teammate’s control. Whenever a teammate sacrifices one, you draw.' },
  Astronomer: { roles: ['sup'], twist: 'Starchart — At the beginning of your upkeep, look at the top card of each teammate’s library. You may put any on the bottom.' },
  Beastmaster: { roles: ['atk'], twist: 'Pack Leader — Beasts you control get +1/+1 for each other creature type among creatures you control.' },
  Shipwright: { roles: ['atk', 'def'], twist: 'Boarding — Teammates’ creatures can crew your Vehicles.' },
  Blacksmith: { roles: ['sup', 'atk'], twist: 'Temper {1},{T} — Put a +1/+1 counter on target Equipment. Equipped creature gets +1/+1 for each.' },
  Miner: { roles: ['sup'], twist: 'Strike Gold — Whenever a land enters under your control, create a tapped Treasure. A teammate may take it.' },
  Fisher: { roles: ['sup'], twist: 'Cast a Line {T} — Reveal the top card of your library. If it’s a creature card, put it into your hand. Otherwise, put it on the bottom.' },
  Farmer: { roles: ['sup'], twist: 'Harvest — Whenever you play a land, each teammate creates a Food token. Once each turn.' },
  Merchant: { roles: ['sup'], twist: 'Barter — You may give gifts to teammates. Whenever a teammate receives a gift, you draw a card.' },
  Innkeeper: { roles: ['sup'], twist: 'Last Call — At the beginning of your end step, each player on your team untaps a land.' },
  Alchemist: { roles: ['sup', 'atk'], twist: 'Brew — Sacrifice two Clues: draw a card and create a Potion token with “Sacrifice: target creature gets +2/+2 until end of turn.”' },
  Mason: { roles: ['def'], twist: 'Rampart — Each Wall you control can block an additional creature for each other Wall you control.' },
  Librarian: { roles: ['sup'], twist: 'Lend — Once each turn, when you would learn, a teammate learns instead.' },
  Weaver: { roles: ['def', 'ctl'], twist: 'Ensnare — Whenever a creature with reach you control blocks, tap the attacker. It doesn’t untap during its controller’s next untap step.' },
  Courier: { roles: ['sup'], twist: 'Delivery {T} — Target teammate draws a card, then you discard a card.' },
  Jeweler: { roles: ['sup'], twist: 'Facet — Mana from your Powerstones can be spent on teammates’ activated abilities.' },
  Medic: { roles: ['sup', 'def'], twist: 'Triage — Whenever a creature your team controls would die, you may pay {1}. If you do, remove all damage from it and tap it instead.' },
  Mentor: { roles: ['sup', 'atk'], twist: 'Graduate — Creatures that got a counter from mentor have mentor too.' },
  Diplomat: { roles: ['sup', 'ctl'], twist: 'Treaty — While you’re the monarch, the horde can’t attack you; it attacks a teammate instead.' },
  Gambler: { roles: ['atk'], twist: 'Double or Nothing — Whenever you flip a coin or roll a die, you may lose 1 life to do it again and keep either result.' },
  Gravedigger: { roles: ['sup'], twist: 'Exhume — Once each turn, return a creature card from a teammate’s graveyard to their hand.' },
  Cavalier: { roles: ['atk'], twist: 'Charge — Saddled creatures get +2/+0 and trample until end of turn.' },
  Archaeologist: { roles: ['sup'], twist: 'Excavate — Whenever you discover, a teammate also discovers, with a value 2 lower.' },
  'Bounty Hunter': { roles: ['atk', 'ctl'], twist: 'Mark — At the beginning of combat, put a bounty counter on the horde’s biggest creature. When it dies, every player on your team draws.' },
  Juggernaut: { roles: ['def'], twist: 'Unyielding — This can’t be dealt more than 2 damage each turn.' },
  Titan: { roles: ['atk', 'def'], twist: 'Stomp — When this enters, it deals damage equal to its power divided among creatures the horde controls with power 2 or less.' },
  Witchhunter: { roles: ['ctl'], twist: 'Sentence — Whenever the horde casts a noncreature spell, tap target creature it controls and put a stun counter on it.' },
  Trickster: { roles: ['ctl', 'atk'], twist: 'Ambush — When this enters during combat, it deals damage equal to its power to target attacking creature.' },
  Elementalist: { roles: ['atk', 'ctl'], twist: 'Attune — As this enters, choose fire, frost or storm. Elementals you control gain burn 1, tap-on-hit, or haste.' },
  Guardian: { roles: ['def', 'sup'], twist: 'Bulwark — Other creatures your team controls have ward {1} and get +0/+1.' },
  'Demon Hunter': { roles: ['atk'], twist: 'Fel Rush — Creatures you control with double strike can’t be blocked by creatures with power 2 or less.' },
  Revenant: { roles: ['sup'], twist: 'Channel Legend {2} — Until end of turn, this gains the activated abilities of a legendary creature a teammate controls.' },
  Gunlancer: { roles: ['def'], twist: 'Shield Wall — While you control an untapped creature with defender, creatures your team controls get +0/+2.' },
  Scholar: { roles: ['sup'], twist: 'Faerie Bond — Whenever a Faerie enters under your control, a teammate gains 2 life and scries 1.' },
  'Djinn Binder': { roles: ['atk'], twist: 'Bound Wish — While you control two or more Djinn, ignore their drawbacks.' },
  Spiritborn: { roles: ['def', 'atk'], twist: 'Spirit Link — Once each turn, damage dealt to a Spirit you control is dealt to a Cat you control instead, or vice versa.' },
  Crusader: { roles: ['def', 'atk'], twist: 'Holy Charge — Whenever a Knight you control attacks, you gain 1 life and it gains first strike until end of turn.' },
  Shadowhunter: { roles: ['atk'], twist: 'Demonic Form {3} — This becomes a 6/6 Demon with flying until end of turn. At end of turn, sacrifice another creature.' },
  Wardancer: { roles: ['atk'], twist: 'Flurry — The first time this becomes untapped during combat each turn, it may attack again.' },
  Herald: { roles: ['sup', 'atk'], twist: 'Proclaim — Whenever a creature enters under your team’s control, it gets +1/+1 and haste until end of turn.' },
};

/* ---------------- more: other card games, D&D, more MMOs, and lots of everyday professions ---------------- */

function k(name: string, from: string, fantasy: string, angle: string, types: string[], mech: string, re: RegExp, art: string[], roles: R[], twist: string) {
  INVENTED.push({ name, from, fantasy, angle, types, mech, re, art });
  CLASS_EXTRA[name] = { roles, twist };
}

// Yu-Gi-Oh!
k('Ritual Summoner', 'Yu-Gi-Oh!: Ritual monsters', 'offers tributes to call down something huge', 'Sacrifice as a cost: casualty, offerings, bargains', [], `keyword:casualty or keyword:offering or keyword:bargain`, /casualty|offering|bargain|as an additional cost to cast this spell, sacrifice/, ['ritual', 'altar'], ['atk'], 'Ritual — You may cast this by sacrificing creatures with total mana value 5 or more instead of paying its mana cost.');
k('Synchro Tuner', 'Yu-Gi-Oh!: Synchro', 'tunes small monsters into one big one', 'Emerge and exploit: trade small creatures for big ones', [], `keyword:emerge or keyword:exploit`, /emerge|exploit/, ['harmony', 'light'], ['atk'], 'Tune — Sacrifice two creatures with total power N: put a creature card with mana value N from your library onto the battlefield.');
k('Xyz Overlayer', 'Yu-Gi-Oh!: Xyz', 'stacks materials under one monster and spends them', 'Cards exiled under a permanent and spent later', [], `o:"exiled with" or keyword:hideaway`, /exiled with|hideaway/, ['galaxy', 'stars'], ['atk', 'ctl'], 'Overlay — Exile two creature cards from your graveyard under this. Detach one: copy an activated ability of one of them.');
k('Link Weaver', 'Yu-Gi-Oh!: Link', 'links monsters so they share strength', 'Soulbond: paired creatures share bonuses', [], `keyword:soulbond`, /soulbond|paired/, ['circuit', 'network'], ['sup', 'atk'], 'Link — This and up to two other creatures you control are linked. Linked creatures share their keywords.');
k('Fusionist', 'Yu-Gi-Oh!: Fusion', 'fuses two monsters into one', 'Mutate and meld', [], `keyword:mutate or o:meld`, /mutate|meld/, ['fusion', 'chimera'], ['atk'], 'Fuse — Exile two creatures you control: create a token copy of one with the other’s abilities, and their power and toughness added together.');
k('Pendulum Mage', 'Yu-Gi-Oh!: Pendulum', 'swings between creature and spell', 'Bestow: creatures that can be Auras', [], `keyword:bestow`, /bestow/, ['pendulum', 'clock'], ['sup', 'atk'], 'Pendulum Scale — While this is an enchantment, creature spells you cast with mana value between its scales cost {2} less.');
k('Seal Keeper', 'Yu-Gi-Oh!: Counter Traps', 'shuts down whatever the horde tries', 'Counterspells', ['Wizard'], `o:"counter target spell"`, /counter target/, ['seal', 'barrier'], ['ctl'], 'Seal — Counter target spell the horde casts unless it sacrifices a creature.');
k('Flip Mage', 'Yu-Gi-Oh!: Flip monsters', 'hides face down until it springs', 'Morph, disguise and manifest: face-down surprises', [], `keyword:morph or keyword:disguise or keyword:manifest`, /morph|disguise|manifest/, ['mask', 'hidden'], ['ctl'], 'Flip — When this is turned face up, destroy target creature with power 3 or less.');
k('Toon Maker', 'Yu-Gi-Oh!: Toons', 'cartoon monsters that walk right past defenses', 'Creatures that can’t be blocked', [], `o:"can't be blocked"`, /can't be blocked|can’t be blocked/, ['cartoon', 'whimsical'], ['atk'], 'Toon — Can’t be blocked while you control a Toon World enchantment. Sacrifice it if that leaves.');
k('Field Master', 'Yu-Gi-Oh!: Field Spells', 'rewrites the battlefield itself', 'Global effects: all creatures get or have', [], `o:"all creatures get" or o:"all creatures have"`, /all creatures (get|have|gain)/, ['landscape', 'field'], ['sup', 'ctl'], 'Field — Only one Field can be in play. While yours is, creatures your team controls get +1/+1.');
k('Union Pilot', 'Yu-Gi-Oh!: Union monsters', 'docks onto an ally as armor', 'Reconfigure: creatures that become Equipment', [], `keyword:reconfigure`, /reconfigure/, ['mech', 'armor'], ['atk', 'def'], 'Union — Attach this to a creature a teammate controls. That creature gets this creature’s keywords.');
// Hearthstone
k('Deathrattler', 'Hearthstone: Deathrattle', 'keeps giving after it dies', 'When-this-dies triggers', [], `o:"when this creature dies"`, /when [^.]* dies, /, ['skeleton', 'ghost'], ['def', 'sup'], 'Last Words — Your “when this dies” abilities trigger twice.');
k('Battlecrier', 'Hearthstone: Battlecry', 'every arrival comes with a bang', 'Enters triggers on every creature', [], `o:"when this creature enters"`, /when [^.]*enters/, ['shout', 'warhorn'], ['atk'], 'Echoing Cry — The first creature you cast each turn has its enters abilities trigger an additional time.');
k('Overloader', 'Hearthstone: Shaman Overload', 'spends tomorrow’s power today', 'Echo and other pay-later costs', [], `keyword:echo or keyword:"cumulative upkeep"`, /\becho\b|cumulative upkeep/, ['lightning', 'surge'], ['atk'], 'Overload N — This costs {N} less. Next turn, you have N less mana.');
k('Cutthroat', 'Hearthstone: Rogue Combo', 'gets nastier the more you do in one turn', 'Second-spell-each-turn payoffs', [], `o:"second spell"`, /second spell/, ['dagger', 'alley'], ['atk', 'ctl'], 'Combo — If you’ve cast another spell this turn, this gets its bonus.');
k('Secret Keeper', 'Hearthstone: Secrets', 'sets hidden answers before the horde moves', 'Plot: prepare spells now, cast them free later', [], `keyword:plot`, /\bplot\b/, ['secret', 'scroll'], ['ctl', 'def'], 'Secret — Plot this. When the horde attacks and its condition is met, cast it free.');
k('Quest Taker', 'Hearthstone: Quests', 'works toward one big reward', 'Quest counters and goal-based rewards', [], `o:"quest counter"`, /quest counter/, ['quest', 'map'], ['sup'], 'Quest — When this has the listed number of quest counters, sacrifice it: get the reward.');
k('Corruptor', 'Hearthstone: Corrupt', 'cards that upgrade when you go bigger', 'Kicker and multikicker', [], `keyword:kicker or keyword:multikicker`, /kicker/, ['corruption', 'shadow'], ['atk'], 'Corrupt — After you cast a spell with greater mana value, cards with corrupt in your hand upgrade.');
k('Leech', 'Hearthstone: Lifesteal', 'drinks from every hit', 'Lifelink everywhere', [], `keyword:lifelink`, /lifelink/, ['leech', 'drain'], ['sup', 'atk'], 'Lifesteal Share — Lifelink damage you deal also heals a teammate for half, rounded down.');
// Flesh and Blood, Legends of Runeterra, Pokémon, The Witcher
k('Brute', 'Flesh and Blood: Brute', 'smashes harder the more it throws away', 'Discarding at random for power', [], `o:"at random"`, /at random/, ['brute', 'club'], ['atk'], 'Intimidate — When this attacks, the horde exiles a random card from its hand until end of turn.');
k('Runeblade', 'Flesh and Blood: Runeblade', 'every spell leaves a rune that strikes later', 'Tokens made by casting noncreature spells', [], `o:"whenever you cast a noncreature spell"`, /whenever you cast a noncreature spell/, ['rune', 'glowing-sword'], ['atk'], 'Runechant — When you cast a noncreature spell, create a Runechant. When a creature you control attacks, each Runechant deals 1 damage and is sacrificed.');
k('Mechanologist', 'Flesh and Blood: Mechanologist', 'boosts gadgets by burning through parts', 'Improvise: artifacts pay for spells', [], `keyword:improvise`, /improvise/, ['gears', 'steampunk'], ['atk'], 'Boost — As this attacks, you may exile the top card of your library. If it’s an artifact, this gets +1/+0 and haste.');
k('Leveler', 'Legends of Runeterra: Champions', 'starts small and levels up mid-fight', 'Level up and class cards that grow', [], `keyword:"level up" or t:class`, /level up|\blevel \d/, ['champion', 'ascension'], ['atk'], 'Level Up — When this has attacked three times, transform it into its upgraded side.');
k('Abyssal Diver', 'Legends of Runeterra: Deep', 'sinks into the depths until the sea answers', 'Milling yourself to wake sea monsters', [], `o:mill`, /\bmills?\b/, ['abyss', 'deep-sea'], ['atk', 'ctl'], 'Deep — While your graveyard has 15 or more cards, sea creatures you control get +3/+3.');
k('Gym Leader', 'Pokémon', 'masters a single type', 'Devotion: going deep on one color', [], `o:devotion`, /devotion/, ['badge', 'arena'], ['atk', 'def'], 'Badge — If every creature you control shares a color, they get +1/+1.');
k('Breeder', 'Pokémon', 'raises the next generation', 'Offspring and Eggs', ['Egg'], `keyword:offspring or t:egg`, /offspring|\begg\b/, ['egg', 'nest'], ['sup'], 'Hatch — Egg tokens you control become 3/3 copies of the creature that made them after two of your turns.');
k('Evolution Trainer', 'Pokémon', 'evolves its partners one stage at a time', 'Evolve: grow when bigger creatures arrive', [], `keyword:evolve`, /evolve/, ['evolution', 'transformation'], ['atk'], 'Evolve Line — When this gets its third +1/+1 counter, put a creature card that shares a type with it from your library onto the battlefield.');
k('Witcher', 'The Witcher', 'takes contracts on monsters, sword in one hand, sign in the other', 'Adventures: a spell first, then the creature', [], `is:adventure`, /adventure/, ['witcher', 'monster-hunt'], ['atk', 'ctl'], 'Contract — Name a creature type. Whenever you destroy a creature of that type, draw two cards.');
// Final Fantasy, D&D
k('Pictomancer', 'Final Fantasy XIV', 'paints creatures into being', 'Animating things into creatures', [], `o:"becomes a" o:"creature"`, /becomes an? [^.]*creature/, ['painting', 'canvas'], ['atk', 'sup'], 'Paint — Exile a card from your graveyard: create a token copy of it that’s also an enchantment.');
k('Onion Knight', 'Final Fantasy III', 'starts as nothing and ends as everything', 'Grows for each thing in play', [], `o:"gets +1/+1 for each"`, /gets \+1\/\+1 for each/, ['knight', 'young-hero'], ['atk'], 'Level 99 — This gets +1/+1 for each card type among cards in all graveyards.');
k('Arithmetician', 'Final Fantasy Tactics', 'casts by math: hits everything with the right number', 'Odd and even mana values', [], `o:"even" or o:"odd"`, /\b(odd|even)\b/, ['numbers', 'calculation'], ['ctl'], 'Math — Destroy each creature the horde controls whose mana value equals the number of cards in your hand.');
k('Mime', 'Final Fantasy', 'repeats whatever the party just did', 'Copying spells', [], `o:"copy target instant" or o:"copy target sorcery"`, /copy target (instant|sorcery)|copy that spell/, ['mime', 'mirror'], ['sup'], 'Mimic — Whenever a teammate casts an instant or sorcery, you may pay {2} to copy it.');
k('Mystic Knight', 'Final Fantasy V', 'enchants blades with spells', 'Auras that pump attackers', [], `t:aura o:"enchanted creature gets +"`, /enchanted creature gets \+/, ['enchanted-sword', 'spellblade'], ['atk'], 'Spellblade — You may cast Auras at instant speed during combat.');
k('Swashbuckler', 'Dungeons & Dragons', 'fights best alone with flair', 'Exalted: one attacker gets everything', [], `keyword:exalted or o:"attacks alone"`, /exalted|attacks alone/, ['swashbuckler', 'rapier'], ['atk'], 'Panache — Whenever a creature you control attacks alone, it gets +X/+0, where X is the number of creatures the horde controls.');
k('Battle Master', 'Dungeons & Dragons', 'picks the right maneuver every time', 'Spree and escalate: choose your modes', [], `keyword:spree or keyword:escalate or o:"choose one or more"`, /spree|escalate|choose one or more/, ['tactics', 'maneuver'], ['atk', 'ctl'], 'Maneuver — Once each combat, pay {1}: trip (tap target creature), riposte (1 damage to target attacker), or rally (+0/+2).');
k('Wild Mage', 'Dungeons & Dragons', 'magic that surges out of control', 'Cascade: free random spells', [], `keyword:cascade`, /cascade/, ['chaos', 'wild-magic'], ['atk'], 'Surge — When you cast a spell, roll a d20. On 1, cast a random instant from your library free. On 20, copy the spell.');
k('Echo Knight', 'Dungeons & Dragons', 'fights beside echoes of itself', 'Temporary token copies that attack', [], `o:"token that's a copy" o:"end of turn"`, /copy of[^.]*(sacrifice|exile) (it|them) at/, ['echo', 'afterimage'], ['atk'], 'Echo Strike {1} — Create a tapped and attacking token copy of this. Exile it at end of combat.');
// RuneScape, Guild Wars, WoW, Diablo, Lost Ark, MapleStory, Ragnarok, Elder Scrolls
k('Fletcher', 'RuneScape: Fletching', 'makes arrows for the whole party', 'Sacrificing artifacts for damage', [], `o:"sacrifice an artifact" o:damage`, /sacrifice an artifact[^.]*damage/, ['arrows', 'workshop'], ['atk', 'ctl'], 'Quiver — Create Arrow tokens: artifacts with “{T}, Sacrifice this: it deals 1 damage to target attacking creature.”');
k('Pickpocket', 'RuneScape: Thieving', 'lifts what it needs from the horde’s pockets', 'Casting cards from the horde’s library', [], `o:"exile the top card of target opponent's library"`, /top card of (target|each) opponent's library|cast [^.]* you don't own/, ['thief', 'pickpocket'], ['ctl', 'sup'], 'Lift — Whenever this deals combat damage, exile the top card of the horde’s library. A teammate may cast it this turn.');
k('Woodcutter', 'RuneScape: Woodcutting', 'fells trees and builds barricades', 'Sacrificing Forests and lands for value', ['Treefolk'], `o:"sacrifice a forest" or o:"sacrifice a land"`, /sacrifice a (forest|land)/, ['axe', 'lumber'], ['def'], 'Timber — Sacrifice a Forest: create a 0/4 Wall token for a teammate.');
k('Spellbreaker', 'Guild Wars 2', 'strips away the horde’s magic', 'Enchantment and artifact removal', [], `o:"destroy target enchantment" or o:"destroy all enchantments"`, /destroy (target|all) (artifact or )?enchantments?/, ['shatter', 'dispel'], ['ctl'], 'Full Counter — The first time the horde casts a spell each turn, you may pay {1}. If you do, counter it and draw a card.');
k('Warden', 'Elder Scrolls Online', 'a druid of ice who fights beside a bear', 'Ward and Bears', ['Bear'], `keyword:ward or t:bear`, /\bward\b|bear/, ['bear', 'frost'], ['def'], 'Frost Cloak — While you control a Bear, creatures your team controls have ward {1}.');
k('Shadow Priest', 'World of Warcraft', 'drains the horde’s mind and life', 'Each opponent loses life', [], `o:"each opponent loses"`, /each opponent loses/, ['shadow', 'void-priest'], ['atk', 'ctl'], 'Mind Flay — Whenever the horde loses life, tap target creature it controls.');
k('Augmenter', 'World of Warcraft: Augmentation Evoker', 'makes every ally hit harder', 'Pumping other players’ creatures', [], `o:"target creature gets +"`, /target creature gets \+/, ['empower', 'aura-glow'], ['sup'], 'Ebon Might {T} — Target creature a teammate controls gets +2/+0 and gains your creature types until end of turn.');
k('Archon', 'Diablo III: Wizard', 'becomes pure magic for a few glorious turns', 'Avatars and temporary transformations', ['Avatar'], `t:avatar`, /avatar/, ['archon', 'arcane'], ['atk'], 'Archon {5} — This becomes an 8/8 Avatar with flying for three of your turns, then is exiled.');
k('Destroyer', 'Lost Ark', 'smashes gravity and gear alike', 'Artifact destruction', [], `o:"destroy target artifact"`, /destroy target artifact/, ['hammer', 'gravity'], ['ctl'], 'Gravity — While this is untapped, creatures the horde controls lose flying and can’t gain it.');
k('Soulfist', 'Lost Ark', 'channels chakra into each strike', 'Energy counters', [], `o:"{E}"`, /\{e\}|energy counter/, ['chakra', 'energy'], ['atk'], 'Chakra — Whenever you get {E}, a teammate gets {E} too.');
k('Kitsune Priest', 'MapleStory: Kanna', 'binds fox spirits to guard the party', 'Foxes and Spirits', ['Fox', 'Spirit'], `t:fox`, /\bfox/, ['fox', 'kitsune'], ['sup', 'def'], 'Kitsune Pact — Spirits you control can block an additional creature.');
k('Novice', 'Ragnarok Online: Super Novice', 'a little of every class at once', 'Changelings: every creature type', [], `keyword:changeling`, /changeling/, ['apprentice', 'adventurer'], ['sup'], 'Apprentice — This has every creature type, and copies the first activated ability a teammate uses each turn.');
k('Dervish', 'Guild Wars: Nightfall', 'spins through its own enchantments for bursts of power', 'Auras that pay off when they leave', [], `o:"aura you control" o:graveyard`, /aura you control (is put into|dies)|sacrifice an aura/, ['whirlwind', 'scythe'], ['atk'], 'Whirl — Whenever an Aura you control leaves the battlefield, deal 1 damage to each attacking creature.');
// more gaming archetypes
k('Warcaller', 'fantasy war bands', 'blows the horn and the line surges forward', 'Battle cry', [], `keyword:"battle cry"`, /battle cry/, ['horn', 'charge'], ['atk'], 'Rally Horn — Battle cry also pumps teammates’ attacking creatures.');
k('Vanguard', 'fantasy armies', 'always the first to strike', 'First strike everywhere', [], `t:creature keyword:"first strike"`, /first strike/, ['spear-wall', 'vanguard'], ['atk', 'def'], 'Spearhead — The first creature to attack each combat gains first strike and can’t be blocked by more than one creature.');
k('Cultist', 'cosmic horror', 'feeds small things to something vast', 'Eldrazi Spawn and annihilator', ['Eldrazi'], `keyword:annihilator or o:"Eldrazi Spawn" or o:"Eldrazi Scion"`, /annihilator|eldrazi (spawn|scion)/, ['cult', 'eldritch'], ['atk'], 'Summon the Old One — Sacrifice ten Spawn: create a 10/10 colorless Eldrazi with annihilator 2.');
k('Martyr', 'holy orders', 'gives itself so others live', 'Sacrifice-this abilities that protect', [], `o:"Sacrifice this creature:"`, /sacrifice this creature:/, ['sacrifice', 'halo'], ['sup', 'def'], 'Martyrdom — Sacrifice this: prevent all damage that would be dealt to a teammate this turn.');
k('Warlord', 'strategy games', 'sends reinforcements wherever they’re needed', 'Backup: put counters on others as you arrive', [], `keyword:backup`, /backup/, ['war-room', 'reinforcements'], ['atk', 'sup'], 'Command — Backup counters can go on teammates’ creatures.');
k('Squire', 'knightly orders', 'brings a whole squad with it', 'Squad: token copies when cast', [], `keyword:squad`, /\bsquad\b/, ['squire', 'formation'], ['def', 'atk'], 'Oath — When a squad token dies, put a +1/+1 counter on the original.');
k('Recruiter', 'strategy games', 'drafts whoever is standing nearby', 'Enlist: tap a creature to add its power', [], `keyword:enlist`, /enlist/, ['recruit', 'banner'], ['atk'], 'Draft — Enlist can tap an untapped creature a teammate controls.');
k('Infiltrator', 'stealth games', 'slips in after a teammate opens the door', 'Prowl: cheaper after combat damage', [], `keyword:prowl`, /prowl/, ['infiltration', 'rooftop'], ['atk'], 'Inside Job — Prowl costs {1} less for each teammate who dealt combat damage this turn.');
k('Harbinger', 'horror games', 'a doom counting down toward the horde', 'Impending: big creatures that arrive later', [], `keyword:impending`, /impending/, ['omen', 'doom'], ['atk'], 'Omen — While this is impending, creatures your team controls get +1/+0.');
k('Survivalist', 'horror games', 'gets tougher when things look worst', 'Survival and eerie', [], `o:survival or o:eerie`, /survival|eerie/, ['survivor', 'flashlight'], ['def', 'sup'], 'Last Stand — While you have 10 or less life, creatures your team controls get +0/+2.');
k('Forager', 'survival games', 'finds what the party needs in the wild', 'Forage: graveyard or Food for bonuses', [], `keyword:forage`, /forage/, ['foraging', 'mushroom'], ['sup'], 'Gather — When you forage, a teammate may exile two cards from their graveyard to also get the reward.');
k('Bandit', 'westerns', 'every crime pays the whole gang', 'Committing crimes: targeting the horde', [], `o:"commit a crime" or o:"committed a crime"`, /crime/, ['bandit', 'western'], ['atk', 'ctl'], 'Heist — Whenever you commit a crime, a teammate draws a card.');
// everyday professions
k('Baker', 'everyday trades', 'bakes bread that rises overnight', 'Counters that grow every upkeep', [], `o:"at the beginning of your upkeep, put a +1/+1 counter"`, /at the beginning of (your|each) upkeep, put a \+1\/\+1 counter/, ['bread', 'bakery'], ['sup', 'atk'], 'Proof — At the beginning of your upkeep, put a +1/+1 counter on each Food you control. Sacrifice a Food: gain 3 life plus its counters.');
k('Brewer', 'everyday trades', 'rounds for the table, then everyone charges', 'Riot: haste or a counter', [], `keyword:riot`, /riot/, ['tavern', 'ale'], ['atk'], 'Round on Me {T} — Each player on your team untaps a creature. Those creatures get +1/+0 and must attack this turn.');
k('Butcher', 'everyday trades', 'turns the fallen into supplies', 'Sacrifice for Food', [], `o:sacrifice o:Food`, /sacrifice[^.]*food|food[^.]*sacrifice/, ['butcher', 'cleaver'], ['sup', 'atk'], 'Cleaver — Sacrifice a creature: create two Food tokens, and a teammate creates one.');
k('Locksmith', 'everyday trades', 'opens every door in the house', 'Rooms: unlocking doors', ['Room'], `t:room`, /unlock|door/, ['keys', 'door'], ['sup', 'ctl'], 'Master Key — You may unlock doors of Rooms your teammates control by paying their unlock costs.');
k('Lamplighter', 'everyday trades', 'brings light that reveals what hides', 'Face-down cards and revealing them', [], `o:"face-down"`, /face[- ]down/, ['lantern', 'lamplight'], ['ctl', 'sup'], 'Lantern — Face-down creatures the horde controls are revealed and can’t be turned face up.');
k('Firefighter', 'everyday trades', 'puts out whatever the horde sets alight', 'Damage prevention', [], `o:"prevent all" o:damage`, /prevent all (combat )?damage|protection from red/, ['firefighter', 'water'], ['def', 'sup'], 'Douse — If a creature your team controls would be dealt noncombat damage, prevent 1 of it.');
k('Lifeguard', 'everyday trades', 'pulls allies out of danger', 'Saving your own creatures by bouncing them', [], `o:"return target creature you control"`, /return (target|another target) creature you control to its owner's hand/, ['lifeguard', 'rescue'], ['sup', 'def'], 'Rescue {1} — Return target creature a teammate controls to its owner’s hand. Activate only during combat.');
k('Banker', 'everyday trades', 'money makes money', 'Gold tokens', [], `o:"Gold token"`, /gold token/, ['bank', 'vault'], ['sup'], 'Interest — At the beginning of your upkeep, for every three Treasures and Golds you control, create another and give it to a teammate.');
k('Judge', 'everyday trades', 'lays down the rules for everyone', 'Rule-setting: limits on casting', [], `o:"can't cast more than"`, /can't cast more than|can’t cast more than/, ['courtroom', 'gavel'], ['ctl'], 'Ruling — The horde can’t cast more than one spell each turn.');
k('Arborist', 'everyday trades', 'tends the ancient trees', 'Treefolk', ['Treefolk'], `t:treefolk`, /treefolk/, ['ancient-tree', 'forest'], ['def'], 'Graft Branch — Treefolk you control share their keywords with each other.');
k('Astronaut', 'everyday trades', 'launches into the stars', 'Spacecraft and station', ['Spacecraft'], `t:spacecraft or keyword:station`, /station|spacecraft/, ['spaceship', 'stars'], ['atk', 'sup'], 'Launch — Teammates’ creatures can station your Spacecraft.');
k('Architect', 'everyday trades', 'builds a city around the party', 'Ascend: the city’s blessing', [], `keyword:ascend`, /ascend|city's blessing/, ['city', 'blueprint'], ['sup'], 'Blueprint — Your teammates’ permanents count toward your city’s blessing.');
k('Zookeeper', 'everyday trades', 'keeps one of everything', 'Variety: rewards for many creature types', [], `o:"creature types among"`, /creature types? among/, ['zoo', 'menagerie'], ['sup', 'atk'], 'Exhibit — Each creature you control with a creature type no other creature you control has gets +1/+1.');
k('Veterinarian', 'everyday trades', 'keeps every creature healthy', 'Regeneration and healing creatures', [], `o:regenerate`, /regenerate/, ['veterinary', 'animal-care'], ['sup', 'def'], 'Checkup — At your end step, remove a -1/-1 counter or a stun counter from each creature your team controls.');
k('Bodyguard', 'everyday trades', 'steps in front of every hit', 'Redirecting damage onto itself', [], `o:"is dealt to" o:"instead"`, /would be dealt to [^.]* is dealt to|redirect/, ['bodyguard', 'shield'], ['def'], 'Take the Hit — Damage that would be dealt to a teammate is dealt to this creature instead.');
k('Hermit', 'everyday trades', 'strongest when alone', 'Rewards for controlling no other creatures', [], `o:"control no other creatures"`, /no other creatures/, ['hermit', 'cave'], ['atk', 'def'], 'Solitude — While you control no other creatures, this gets +3/+3 and hexproof.');
k('Spy', 'everyday trades', 'gathers intel and acts on it', 'Connive: draw, discard, grow', [], `keyword:connive`, /connive/, ['spy', 'eavesdrop'], ['ctl', 'sup'], 'Intel — Whenever this connives, a teammate looks at the top card of the horde’s library.');
k('Scavenger', 'everyday trades', 'gets broken things working again', 'Scavenge and returning artifacts', [], `keyword:scavenge or o:"return target artifact card"`, /scavenge|return target artifact card/, ['junkyard', 'scrap'], ['sup'], 'Salvage — Whenever an artifact a teammate controls is put into a graveyard, you may pay {1} to return it to their hand.');
k('Exorcist', 'everyday trades', 'sends the risen dead back', 'Exiling creatures for good', [], `o:"exile target creature"`, /exile target creature/, ['exorcism', 'holy-water'], ['ctl'], 'Banish — Exile target creature that came back from a graveyard this turn.');
k('Plague Doctor', 'everyday trades', 'spreads a slow, certain sickness', 'Toxic, infect and poison', [], `keyword:toxic or keyword:infect or keyword:poisonous`, /toxic|infect|poison/, ['plague', 'beaked-mask'], ['ctl', 'atk'], 'Miasma — At your end step, each creature the horde controls with a -1/-1 counter gets another.');
k('Jailer', 'everyday trades', 'locks the worst of the horde away', 'Detain', [], `o:detain`, /detain/, ['prison', 'cell'], ['ctl'], 'Lockdown — Your detain effects last until this leaves the battlefield.');
k('Prophet', 'everyday trades', 'knows what’s coming and when', 'Miracles: cheap when drawn at the right time', [], `keyword:miracle`, /miracle/, ['prophecy', 'vision'], ['ctl', 'sup'], 'Prophecy — You may look at the top card of your library any time. If it’s an instant, you may cast it for its miracle cost.');
k('Collector', 'everyday trades', 'needs one of every kind', 'Domain and card-type variety', [], `o:domain or o:"basic land types among"`, /domain|basic land types among/, ['collection', 'curio'], ['sup', 'atk'], 'Complete Set — If you control permanents of five different card types, each teammate draws a card at your upkeep.');

/* ---------------- elements (Pokémon types) ---------------- */

/** Pokémon-style elements, read from a deck’s card names, types and rules text. */
export const ELEMENTS: { name: string; color: string; re: RegExp; query: string }[] = [
  { name: 'Fire', color: '#EE8130', re: /\bfire|flame|burn|blaze|ember|inferno|magma|lava|pyro|scorch/, query: 'o:fire or o:flame or o:burn or art:fire or art:flames' },
  { name: 'Water', color: '#6390F0', re: /\bwater|\bsea\b|tide|wave|ocean|flood|drown|kraken|merfolk|island/, query: 'o:sea or o:tide or o:wave or art:ocean or art:water' },
  { name: 'Grass', color: '#7AC74C', re: /\bplant|seed|bloom|vine|leaf|sprout|flower|saproling|treefolk|forest/, query: 'o:plant or o:saproling or art:flower or art:vines' },
  { name: 'Electric', color: '#F7D02C', re: /lightning|thunder|storm|shock|spark|electric|volt|static|jolt/, query: 'o:lightning or o:thunder or o:storm or o:shock or art:lightning' },
  { name: 'Ice', color: '#96D9D6', re: /\bice\b|\bicy|frost|freez|\bsnow|cold|glacial|hail|blizzard|stun counter/, query: 'o:ice or o:frost or o:freeze or t:snow or art:ice' },
  { name: 'Fighting', color: '#C22E28', re: /\bfights?\b|brawl|punch|duel|martial|monk/, query: 'o:fights or t:monk or art:martial-arts' },
  { name: 'Poison', color: '#A33EA1', re: /poison|toxic|infect|venom|-1\/-1|plague|blight|wither/, query: 'keyword:toxic or keyword:infect or o:poison or o:"-1/-1 counter" or art:poison' },
  { name: 'Ground', color: '#E2BF65', re: /landfall|\bearth|quake|\bsand|desert|\bmud\b|land enters/, query: 'o:landfall or o:earth or art:earthquake or art:desert' },
  { name: 'Flying', color: '#A98FF3', re: /\bwind\b|\bsky|feather|gust|soar|\bbird|tailwind/, query: 'keyword:flying or art:sky or art:wind' },
  { name: 'Psychic', color: '#F95587', re: /\bmind|dream|psychic|telepath|illusion|\bmills?\b|look at [^.]*hand|clairvoy/, query: 'o:mill or o:mind or o:dream or art:psychic or art:illusion' },
  { name: 'Bug', color: '#A6B91A', re: /insect|spider|swarm|\bbug|hive/, query: 't:insect or t:spider or art:insect' },
  { name: 'Rock', color: '#B6A136', re: /\brock\b|boulder|crystal|\bwall\b|defender|golem|stone/, query: 'keyword:defender or t:golem or art:boulder or art:crystal' },
  { name: 'Ghost', color: '#735797', re: /\bspirit|ghost|phas(e|ing)|haunt|disturb|specter|shade|wraith/, query: 't:spirit or keyword:disturb or keyword:phasing or art:ghost' },
  { name: 'Dragon', color: '#6F35FC', re: /dragon|drake|wyrm|wyvern/, query: 't:dragon or t:drake or o:dragon' },
  { name: 'Dark', color: '#705746', re: /\bshadow|darkness|\bnight\b|deathtouch|\bnightmare|\bdusk/, query: 'o:discard or keyword:deathtouch or art:darkness or art:shadows' },
  { name: 'Steel', color: '#B7B7CE', re: /\bsteel|\biron\b|\bmetal|equipment|indestructible|\bgolem|\bmyr\b/, query: 't:artifact or t:equipment or art:metal or art:armor' },
  { name: 'Fairy', color: '#D685AD', re: /faerie|\bfae\b|fairy|\bpixie|\bsprite\b|lifelink/, query: 't:faerie or keyword:lifelink or art:fairy' },
];

/** The elements a set of cards leans into (up to three, each on at least 15% of them). */
export function elementsOf(cards: { name: string; typeLine: string; oracle: string }[]): { name: string; color: string; share: number }[] {
  if (!cards.length) return [];
  return ELEMENTS.map((e) => ({ name: e.name, color: e.color, share: cards.filter((c) => e.re.test(`${c.name} ${c.typeLine} ${c.oracle}`.toLowerCase())).length / cards.length }))
    .filter((e) => e.share >= 0.2 && e.share * cards.length >= 3)
    .sort((a, b) => b.share - a.share)
    .slice(0, 3);
}

/* ---------------- the design lab: mechanics real designers cut ---------------- */

/**
 * Mechanics Magic’s designers tried and cut. Several were cut for reasons that don’t apply to a co-op horde game
 * (hidden information, deck logistics, competitive balance), which makes them great homebrew for these classes.
 */
export const DESIGN_LAB: Record<string, { twist: string; note: string }> = {
  Saboteur: { twist: 'Gunk — When this enters, shuffle two Junk cards into the horde’s library. When the horde reveals a Junk, it does nothing and you scry 1.', note: 'Gavin Verhey’s unprintable “Gunk”: shuffling useless cards into an opponent’s deck. Logistically impossible in normal Magic, natural against an autopilot horde deck.' },
  Mason: { twist: 'Structure — Barricade artifacts with toughness and no power. The horde must attack your Structures before it can attack players.', note: 'Mark Rosewater’s cut Structures from the first Ravnica: buildings that could be attacked. They later became planeswalkers.' },
  Chronomancer: { twist: 'Layaway — Exile this from your hand with three time counters. It costs {1} less for each counter removed; remove one each upkeep.', note: 'Rosewater’s cut Layaway: cards exiled from hand that got cheaper each turn. Foretell is its descendant.' },
  Prophet: { twist: 'When Drawn — When you draw this, reveal it: a teammate scries 2.', note: 'Rosewater’s cut Tempest mechanic “When Drawn”, dropped because draws are hidden. In co-op you can just show the table.' },
  Tactician: { twist: 'Opening Gambit — You may start the game with this card in your opening hand.', note: 'Rosewater’s cut start-in-hand cards from Tempest, dropped because games played out too similarly. Against a horde, a reliable opener is a feature.' },
  'Quest Taker': { twist: 'Skirmish — When this enters, start a tug-of-war counter at 0. Each teammate’s attack pushes it up, each horde attack down. At +5, every teammate draws two.', note: 'Rosewater’s cut Skirmish from War of the Spark: a side subgame. It later became Dungeons.' },
  Diplomat: { twist: 'Allegiance — At the start of the game, pledge to a teammate. Your Allegiance cards gain a bonus in that teammate’s colors.', note: 'Rosewater’s cut Allegiance from the Ravnica sets: choosing a side changed your cards.' },
  Librarian: { twist: 'Forbidden — Three powerful cards start outside your library. Each time you learn, you may shuffle one in instead.', note: 'Rosewater’s cut Forbidden cards for Avacyn Restored, which evolved into Learn.' },
  Brute: { twist: 'Discard to Repeat — As you cast this, discard any number of cards. Repeat its effect that many more times.', note: 'Rosewater’s cut Tempest mechanic, broken in competitive play. Against a horde, a big haymaker is the fun.' },
  Collector: { twist: 'Side Deck — Bring a 10-card side deck. Whenever you control permanents of five card types, draw from it.', note: 'Gavin Verhey’s idea for competitive side decks, like Attractions but for real games.' },
  Gambler: { twist: 'Booster Tutor — Keep a sealed 15-card “pack” of proxies. Once per game, open it and put one card into your hand.', note: 'Verhey’s “Booster Tutor”: opening a pack mid-game, too costly for real play. With home-printed proxies, it’s cheap.' },
};
for (const [name, lab] of Object.entries(DESIGN_LAB)) if (CLASS_EXTRA[name]) CLASS_EXTRA[name].twist = lab.twist;
