//! "Describe your map": the player's sentence goes in, a zone plan comes out (issue #332). The plan is parsed into fixed
//! types and checked, so only picks from closed lists and sanitized names can pass. It mirrors `ZonePlan` in
//! src/lib/rmg/zone-plan.ts, which validates again before building a template. Not played in the game.

use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};

use super::error::WriterError;
use super::import::{clean_outline, StoryDraft};
use super::prompt::sanitize;

/** Only a guard against pasting a book (about 5000 tokens); a description can be as detailed as it needs. */
pub const MAX_PROMPT_CHARS: usize = 20_000;
const MAX_ZONES: usize = 14;
const MAX_PLAYERS: usize = 8;
pub const BIOMES: &[&str] = &["Grass", "Sand", "Deathland", "Snow", "Autumn", "Lava", "Dirt"];
const MAP_SIZES: &[&str] = &["S", "M", "L", "XL"];
const ROLES: &[&str] = &["start", "neutral", "treasure", "goal"];
/// The game's names for the six factions; the app maps them to its ids.
const FACTIONS: &[&str] = &["Temple", "Necropolis", "Dungeon", "Grove", "Hive", "Schism"];
const SIZES: &[&str] = &["small", "medium", "large"];
const LINKS: &[&str] = &["road", "guarded", "portal"];
const GOALS: &[&str] = &["capture", "defeat", "hero", "enemies"];
const ITEM_KINDS: &[&str] = &["weapon", "offhand", "helmet", "armor", "cloak", "boots", "ring", "belt"];
const ITEM_RARITIES: &[&str] = &["common", "rare", "epic", "legendary"];
const LEVELS: &[&str] = &["none", "few", "normal", "many"];
// The ids of the app's richness and difficulty choices (classic-presets.ts).
const RICHNESS: &[&str] = &["poor", "modest", "medium", "rich", "very_rich"];
const DIFFICULTIES: &[&str] = &["easy", "normal", "hard", "impossible", "deadly", "hell"];
const EXCLUDABLE: &[&str] = &[
    "creatureBanks", "heroBoosts", "dwellings", "portals", "resourceStorage", "altarsOfMagic", "magicAmplifiers", "shrines", "unitTrade", "adventureSites",
    "treasureAwards", "marketsTrade",
];

/** The character the story is won by defeating, and the zone it is found in. With a city of its own the validator turns the zone into a start zone with that hero and a "hero" goal.
 *  A `lone` boss has no city (it stands in the wild): the zone stays a goal zone, every link into it becomes a portal, and the boss is passed on. */
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct PlanBoss {
    pub name: String,
    pub zone: String,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub lone: bool,
    /** Where the boss stands on the picture (0 to 1000), only for a plan made from a picture. */
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub at: Option<PlanPoint>,
    /** A lone boss's faction (the game's name for it): its hero comes from that faction. */
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub faction: Option<String>,
}

/** Monsters that appear on the map at the start of every week: how strong (tiers 1 weakest to 7 strongest), how many a week, and optionally one faction's. The app turns it into a hidden quest. */
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PlanWeeklyMonsters {
    pub tier_min: u8,
    pub tier_max: u8,
    pub count: u8,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub faction: Option<String>,
}

/** An extra named hero that stands beside a player's city (a lackey, a lieutenant); it belongs to the player of that start zone. */
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct PlanHero {
    pub name: String,
    pub zone: String,
}

/** A custom item a named hero carries from the start: a copy of a real item of that kind under a new name and text. */
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct PlanItem {
    pub hero: String,
    pub name: String,
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rarity: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ZonePlanDraft {
    pub title: String,
    pub map_size: String,
    pub zones: Vec<PlanZone>,
    pub links: Vec<PlanLink>,
    pub goal: PlanGoal,
    /** What the description asks of the generator; only what it mentions. */
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub settings: Option<PlanSettings>,
    /** Wishes about the map the fields above could not express (shown to the player, not applied). */
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub ignored: Vec<String>,
    /** A boss with a city is read once by the validator and not passed on (it becomes a start zone, its hero and the goal); a lone boss is passed on. */
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub boss: Option<PlanBoss>,
    /** A weekly arrival of monsters (an event of its own, neither a quest nor a story beat). A malformed one is left out, not the plan. */
    #[serde(default, deserialize_with = "lenient_weekly", skip_serializing_if = "Option::is_none")]
    pub weekly_monsters: Option<PlanWeeklyMonsters>,
    /** Extra heroes beside a start zone's city; only start zones can hold one (each has an owning player). */
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub heroes: Vec<PlanHero>,
    /** Custom items named heroes carry from the start. */
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub items: Vec<PlanItem>,
    /** The quests the description asks for (acts, steps), as a Story Builder outline whose slots name their zone. A broken outline is dropped, not the plan. */
    #[serde(default, deserialize_with = "lenient_story", skip_serializing_if = "Option::is_none")]
    pub story: Option<StoryDraft>,
}

fn lenient_weekly<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<PlanWeeklyMonsters>, D::Error> {
    let value = Option::<serde_json::Value>::deserialize(d)?;
    Ok(value.and_then(|v| serde_json::from_value(v).ok()))
}

/// An outline the Story Builder's types cannot read (an unknown beat, a wrong field) is left out; it must not sink the whole plan.
fn lenient_story<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<StoryDraft>, D::Error> {
    let value = Option::<serde_json::Value>::deserialize(d)?;
    Ok(value.and_then(|v| serde_json::from_value(v).ok()))
}

/// Unknown keys are ignored and an unknown level is dropped: a stray key costs one wish, not the whole plan.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct PlanSettings {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub trees: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mountains: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rocks: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub obstacles: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub treasure: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub interactables: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub guards: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub water: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hills: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rivers: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub roads: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mines: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub richness: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub difficulty: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub exclude: Vec<String>,
}

fn clean_settings(s: &mut PlanSettings) -> bool {
    for level in [&mut s.trees, &mut s.mountains, &mut s.rocks, &mut s.obstacles, &mut s.treasure, &mut s.interactables, &mut s.guards, &mut s.water, &mut s.hills, &mut s.rivers, &mut s.roads, &mut s.mines] {
        if !level.as_deref().is_some_and(|l| LEVELS.contains(&l)) {
            *level = None;
        }
    }
    if !s.richness.as_deref().is_some_and(|l| RICHNESS.contains(&l)) {
        s.richness = None;
    }
    if !s.difficulty.as_deref().is_some_and(|l| DIFFICULTIES.contains(&l)) {
        s.difficulty = None;
    }
    let mut seen = HashSet::new();
    s.exclude.retain(|c| EXCLUDABLE.contains(&c.as_str()) && seen.insert(c.clone()));
    s != &PlanSettings::default()
}

/** Where a zone's centre is on the picture the plan was made from: 0 to 1000 from the left and from the top, whatever the picture's size. */
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct PlanPoint {
    pub x: i32,
    pub y: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PlanZone {
    pub id: String,
    pub name: String,
    pub role: String,
    pub biomes: Vec<String>,
    pub size: String,
    pub danger: u8,
    /** Start zones only: the player's hero. */
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hero: Option<String>,
    /** Only for a plan made from a picture. */
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub at: Option<PlanPoint>,
    /** Start zones only: the faction of the player's city and hero (the game's name for it). */
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub faction: Option<String>,
    /** Not for start zones: "few" or "many" guarded loot and sites compared with the role's usual. */
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub richness: Option<String>,
    /** Not for start zones: "few" or "many" free resource piles, chests and campfires. */
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resources: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PlanLink {
    pub a: String,
    pub b: String,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PlanGoal {
    pub zone: String,
    /** "capture" (default), "defeat", "hero" or "enemies" (defeat every other player). */
    #[serde(default = "default_goal_kind")]
    pub kind: String,
}

fn default_goal_kind() -> String {
    "capture".into()
}

/// Cleans the player's sentence and enforces the size limit.
pub fn prepare_prompt(text: &str) -> Result<String, WriterError> {
    let cleaned = sanitize(text, MAX_PROMPT_CHARS + 1);
    if cleaned.chars().count() > MAX_PROMPT_CHARS {
        return Err(WriterError::invalid(format!("The description is too long (at most {MAX_PROMPT_CHARS} characters).")));
    }
    if cleaned.chars().count() < 10 {
        return Err(WriterError::invalid("Write a little more about the map.".into()));
    }
    Ok(cleaned)
}

const MAX_PLAN_JSON_CHARS: usize = 40_000;
const MAX_CHANGE_CHARS: usize = 2_000;

/// The plan as the app holds it (it may carry the player's edits), as one line of sanitized text for the prompt.
pub fn prepare_plan_json(json: &str) -> Result<String, WriterError> {
    let cleaned = sanitize(json, MAX_PLAN_JSON_CHARS + 1);
    if cleaned.chars().count() > MAX_PLAN_JSON_CHARS || !cleaned.starts_with('{') {
        return Err(WriterError::invalid("The plan could not be sent.".into()));
    }
    Ok(cleaned)
}

/// What the player wants changed in the plan.
pub fn prepare_change(text: &str) -> Result<String, WriterError> {
    let cleaned = sanitize(text, MAX_CHANGE_CHARS + 1);
    if cleaned.chars().count() > MAX_CHANGE_CHARS {
        return Err(WriterError::invalid(format!("The change is too long (at most {MAX_CHANGE_CHARS} characters).")));
    }
    if cleaned.chars().count() < 3 {
        return Err(WriterError::invalid("Say what to change in the plan.".into()));
    }
    Ok(cleaned)
}

/// The id is only a label the links and the goal point at (a model writes "nord_øy" for a Norwegian name), so any short text will do.
fn id_ok(k: &str) -> bool {
    !k.trim().is_empty() && k.chars().count() <= 40 && !k.chars().any(|c| c.is_control())
}

/// Letters, digits, spaces and a few marks; the rest is dropped.
fn clean_name(s: &str, max: usize) -> String {
    let kept: String = s.chars().filter(|c| c.is_alphanumeric() || matches!(c, ' ' | '\'' | '’' | '-' | '.' | ',')).collect();
    kept.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(max).collect()
}

pub fn parse_and_validate(raw: &str) -> Result<ZonePlanDraft, String> {
    // A model sometimes wraps the object in a code fence.
    let text = raw.trim().trim_start_matches("```json").trim_start_matches("```").trim_end_matches("```").trim();
    let mut plan: ZonePlanDraft =
        serde_json::from_str(text).map_err(|e| format!("the plan did not match the required shape ({e})"))?;
    validate(&mut plan)?;
    Ok(plan)
}

fn validate(p: &mut ZonePlanDraft) -> Result<(), String> {
    if !MAP_SIZES.contains(&p.map_size.as_str()) {
        return Err(format!("mapSize must be one of {}", MAP_SIZES.join(", ")));
    }
    if p.zones.len() < 2 || p.zones.len() > MAX_ZONES {
        return Err(format!("zones must hold 2 to {MAX_ZONES} entries"));
    }
    // A named boss to defeat holds a city of its own: that zone is its start zone, the boss its hero, and the goal is to defeat it.
    // A boss with no city (`lone`) stands in a zone that stays a goal zone; it is kept, cleaned, for the app to place.
    if let Some(boss) = p.boss.take() {
        match p.zones.iter_mut().find(|z| z.id == boss.zone) {
            Some(z) if boss.lone && z.role != "start" => {
                z.role = "goal".into();
                z.danger = z.danger.max(4);
                p.goal = PlanGoal { zone: z.id.clone(), kind: "hero".into() };
                let name = clean_name(&boss.name, 30);
                if !name.is_empty() {
                    p.boss = Some(PlanBoss {
                        name,
                        zone: z.id.clone(),
                        lone: true,
                        at: boss.at.map(|a| PlanPoint { x: a.x.clamp(0, 1000), y: a.y.clamp(0, 1000) }),
                        faction: boss.faction.filter(|f| FACTIONS.contains(&f.as_str())),
                    });
                }
            }
            Some(z) => {
                z.role = "start".into();
                z.hero = Some(boss.name);
                z.danger = z.danger.max(4);
                p.goal = PlanGoal { zone: z.id.clone(), kind: "hero".into() };
            }
            None => {}
        }
    }
    let mut ids = HashSet::new();
    for z in &mut p.zones {
        if !id_ok(&z.id) {
            return Err(format!("zone id \"{}\" must be 1 to 40 characters", sanitize(&z.id, 30)));
        }
        if !ids.insert(z.id.clone()) {
            return Err(format!("zone id \"{}\" is used twice", z.id));
        }
        if !ROLES.contains(&z.role.as_str()) {
            return Err(format!("zone \"{}\": role must be one of {}", z.id, ROLES.join(", ")));
        }
        if !SIZES.contains(&z.size.as_str()) {
            return Err(format!("zone \"{}\": size must be one of {}", z.id, SIZES.join(", ")));
        }
        if !(1..=5).contains(&z.danger) {
            return Err(format!("zone \"{}\": danger must be a whole number from 1 to 5", z.id));
        }
        if z.biomes.is_empty() || z.biomes.len() > 3 || !z.biomes.iter().all(|b| BIOMES.contains(&b.as_str())) {
            return Err(format!("zone \"{}\": biomes must hold 1 to 3 of {}", z.id, BIOMES.join(", ")));
        }
        let mut seen = HashSet::new();
        z.biomes.retain(|b| seen.insert(b.clone()));
        let name = clean_name(&z.name, 30);
        z.name = if name.is_empty() { z.id.clone() } else { name };
        z.faction = z.faction.take().filter(|f| z.role == "start" && FACTIONS.contains(&f.as_str()));
        z.richness = z.richness.take().filter(|r| z.role != "start" && (r == "few" || r == "many"));
        z.resources = z.resources.take().filter(|r| z.role != "start" && (r == "few" || r == "many"));
        z.at = z.at.map(|a| PlanPoint { x: a.x.clamp(0, 1000), y: a.y.clamp(0, 1000) });
        z.hero = if z.role == "start" { z.hero.as_deref().map(|h| clean_name(h, 30)).filter(|h| !h.is_empty()) } else { None };
    }
    let players = p.zones.iter().filter(|z| z.role == "start").count();
    if players < 1 || players > MAX_PLAYERS {
        return Err(format!("the plan needs 1 to {MAX_PLAYERS} zones with role start, one per player"));
    }
    if p.links.is_empty() || p.links.len() > 40 {
        return Err("links must hold 1 to 40 entries".into());
    }
    let mut pairs = HashSet::new();
    let mut adj: HashMap<&str, Vec<&str>> = p.zones.iter().map(|z| (z.id.as_str(), Vec::new())).collect();
    for l in &p.links {
        if !ids.contains(&l.a) || !ids.contains(&l.b) || l.a == l.b {
            return Err(format!("a link joins \"{}\" and \"{}\": both must be different declared zones", sanitize(&l.a, 30), sanitize(&l.b, 30)));
        }
        if !LINKS.contains(&l.kind.as_str()) {
            return Err(format!("link {}-{}: kind must be one of {}", l.a, l.b, LINKS.join(", ")));
        }
        let mut key = [l.a.as_str(), l.b.as_str()];
        key.sort();
        if !pairs.insert((key[0], key[1])) {
            return Err(format!("zones {} and {} are linked twice", l.a, l.b));
        }
        adj.get_mut(l.a.as_str()).unwrap().push(l.b.as_str());
        adj.get_mut(l.b.as_str()).unwrap().push(l.a.as_str());
    }
    let first = p.zones[0].id.as_str();
    let mut reached: HashSet<&str> = HashSet::from([first]);
    let mut stack = vec![first];
    while let Some(n) = stack.pop() {
        for &m in &adj[n] {
            if reached.insert(m) {
                stack.push(m);
            }
        }
    }
    if let Some(z) = p.zones.iter().find(|z| !reached.contains(z.id.as_str())) {
        return Err(format!("zone \"{}\" is not connected to the rest", z.id));
    }
    if !GOALS.contains(&p.goal.kind.as_str()) {
        return Err(format!("goal.kind must be one of {}", GOALS.join(", ")));
    }
    match p.zones.iter().find(|z| z.id == p.goal.zone) {
        None => return Err(format!("goal.zone \"{}\" is not a declared zone", sanitize(&p.goal.zone, 30))),
        Some(z) if p.goal.kind == "hero" && p.boss.as_ref().is_some_and(|b| b.zone == z.id) => {}
        Some(z) if p.goal.kind == "hero" && (z.role != "start" || players < 2) => {
            return Err("a goal of kind hero needs two start zones and the goal zone must be the enemy start zone".into())
        }
        Some(z) if p.goal.kind != "hero" && z.role == "start" => return Err("the goal cannot be a start zone".into()),
        _ => {}
    }
    // From here on the ids are ours: ASCII, in order, so the template builder never sees model text as an identifier.
    let rename: HashMap<String, String> = p.zones.iter().enumerate().map(|(i, z)| (z.id.clone(), format!("zone_{}", i + 1))).collect();
    for z in &mut p.zones {
        z.id = rename[&z.id].clone();
    }
    for l in &mut p.links {
        l.a = rename[&l.a].clone();
        l.b = rename[&l.b].clone();
    }
    p.goal.zone = rename[&p.goal.zone].clone();
    // A lone boss is walled in: the only way into its zone is a portal, which the app makes one-way (the boss's end is switched off).
    if let Some(boss) = p.boss.as_mut() {
        boss.zone = rename[&boss.zone].clone();
        for l in &mut p.links {
            if l.a == boss.zone || l.b == boss.zone {
                l.kind = "portal".into();
            }
        }
    }
    if let Some(story) = p.story.as_mut() {
        for slot in &mut story.slots {
            slot.zone = slot.zone.as_ref().and_then(|z| rename.get(z).cloned());
        }
    }
    if let Some(settings) = p.settings.as_mut() {
        if !clean_settings(settings) {
            p.settings = None;
        }
    }
    if let Some(story) = p.story.as_mut() {
        if clean_outline(story).is_err() {
            p.story = None;
        }
    }
    if let Some(w) = p.weekly_monsters.as_mut() {
        w.tier_min = w.tier_min.clamp(1, 7);
        w.tier_max = w.tier_max.clamp(w.tier_min, 7);
        w.count = w.count.clamp(1, 40);
        w.faction = w.faction.take().filter(|f| FACTIONS.contains(&f.as_str()));
    }
    let starts: std::collections::HashSet<String> = p.zones.iter().filter(|z| z.role == "start").map(|z| z.id.clone()).collect();
    let mut kept = Vec::new();
    for h in std::mem::take(&mut p.heroes) {
        let name = clean_name(&h.name, 30);
        if name.is_empty() {
            continue;
        }
        match rename.get(&h.zone) {
            Some(zone) if starts.contains(zone) && kept.len() < 6 => kept.push(PlanHero { name, zone: zone.clone() }),
            _ => p.ignored.push(format!("{name}: only a start zone can hold an extra hero")),
        }
    }
    p.heroes = kept;
    // An item goes to a hero the plan names (a start zone's or an extra one); anything else is reported, not guessed.
    let known: Vec<String> = p.zones.iter().filter_map(|z| z.hero.clone()).chain(p.heroes.iter().map(|h| h.name.clone())).chain(p.boss.iter().map(|b| b.name.clone())).collect();
    let mut items = Vec::new();
    for mut i in std::mem::take(&mut p.items) {
        i.name = clean_name(&i.name, 40);
        i.hero = clean_name(&i.hero, 30);
        i.rarity = i.rarity.filter(|r| ITEM_RARITIES.contains(&r.as_str()));
        i.description = i.description.map(|d| sanitize(&d, 160)).filter(|d| !d.is_empty());
        if i.name.is_empty() {
            continue;
        }
        let owner = known.iter().find(|k| k.eq_ignore_ascii_case(&i.hero)).cloned();
        match owner {
            Some(o) if ITEM_KINDS.contains(&i.kind.as_str()) && items.len() < 6 => {
                i.hero = o;
                items.push(i)
            }
            _ => p.ignored.push(format!("{}: no hero of that name or no such kind of item", i.name)),
        }
    }
    p.items = items;
    p.ignored = p.ignored.iter().map(|i| sanitize(i, 120)).filter(|i| !i.is_empty()).take(8).collect();
    let title = clean_name(&p.title, 40);
    p.title = if title.is_empty() { "Generated map".into() } else { title };
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const GOOD: &str = r#"{"title":"Duel","mapSize":"S","zones":[
        {"id":"left","name":"West Keep","role":"start","biomes":["Grass"],"size":"medium","danger":1},
        {"id":"right","name":"East Keep","role":"start","biomes":["Grass"],"size":"medium","danger":1},
        {"id":"mid","name":"The Pass","role":"goal","biomes":["Dirt"],"size":"medium","danger":3}],
        "links":[{"a":"left","b":"mid","kind":"guarded"},{"a":"right","b":"mid","kind":"guarded"}],"goal":{"zone":"mid"}}"#;

    #[test]
    fn accepts_a_good_plan_even_in_a_code_fence() {
        assert!(parse_and_validate(GOOD).is_ok());
        assert!(parse_and_validate(&format!("```json\n{GOOD}\n```")).is_ok());
    }

    #[test]
    fn refuses_what_the_generator_cannot_use() {
        let bad = |from: &str, to: &str| parse_and_validate(&GOOD.replace(from, to));
        assert!(bad("\"Grass\"],\"size\":\"medium\",\"danger\":1},\n        {\"id\":\"right\"", "\"Marble\"],\"size\":\"medium\",\"danger\":1},\n        {\"id\":\"right\"").is_err());
        assert!(bad("\"role\":\"goal\"", "\"role\":\"boss\"").is_err());
        assert!(bad("\"danger\":3", "\"danger\":9").is_err());
        assert!(bad("{\"a\":\"right\",\"b\":\"mid\",\"kind\":\"guarded\"}", "{\"a\":\"right\",\"b\":\"nowhere\",\"kind\":\"guarded\"}").is_err());
        assert!(bad(",{\"a\":\"right\",\"b\":\"mid\",\"kind\":\"guarded\"}", "").is_err()); // right is cut off
        assert!(bad("\"goal\":{\"zone\":\"mid\"}", "\"goal\":{\"zone\":\"left\"}").is_err());
        assert!(bad("\"mapSize\":\"S\"", "\"mapSize\":\"HUGE\"").is_err());
        assert!(bad("\"title\":\"Duel\"", "\"title\":\"Duel\",\"extra\":1").is_err());
    }

    #[test]
    fn ids_are_labels_and_get_renamed() {
        let p = parse_and_validate(&GOOD.replace("\"left\"", "\"vest_øy\"").replace("\"mid\"", "\"Midt Øya\"")).unwrap();
        assert_eq!(p.zones[0].id, "zone_1");
        assert_eq!(p.zones[2].id, "zone_3");
        assert_eq!(p.links[0].a, "zone_1");
        assert_eq!(p.links[0].b, "zone_3");
        assert_eq!(p.goal.zone, "zone_3");
        assert!(parse_and_validate(&GOOD.replace("\"id\":\"right\"", "\"id\":\"left\"")).is_err()); // two zones with one id
    }

    #[test]
    fn settings_keep_what_is_valid() {
        let with = |extra: &str| GOOD.replace("\"goal\":", &format!("{extra},\"goal\":"));
        let p = parse_and_validate(&with("\"settings\":{\"trees\":\"few\",\"mountains\":\"lots\",\"colour\":\"red\",\"exclude\":[\"creatureBanks\",\"mines\",\"creatureBanks\"]},\"ignored\":[\"a river through the middle\"]")).unwrap();
        let s = p.settings.unwrap();
        assert_eq!(s.trees.as_deref(), Some("few"));
        assert_eq!(s.mountains, None); // "lots" is not a level
        assert_eq!(s.exclude, vec!["creatureBanks"]); // mines is not offered, the duplicate goes
        assert_eq!(p.ignored, vec!["a river through the middle"]);
        assert!(parse_and_validate(&with("\"settings\":{\"trees\":\"lots\"}")).unwrap().settings.is_none());
        let s = parse_and_validate(&with("\"settings\":{\"water\":\"many\",\"rivers\":\"none\",\"richness\":\"very_rich\",\"difficulty\":\"extreme\",\"hills\":\"steep\"}")).unwrap().settings.unwrap();
        assert_eq!(s.water.as_deref(), Some("many"));
        assert_eq!(s.rivers.as_deref(), Some("none"));
        assert_eq!(s.richness.as_deref(), Some("very_rich"));
        assert_eq!(s.difficulty, None); // not one of the six levels
        assert_eq!(s.hills, None);
    }

    #[test]
    fn story_outline_rides_along_and_zones_follow_the_renaming() {
        let story = r#","story":{"title":"Acts","tone":"heroic","slots":[{"id":"keep","label":"The keep","cardinality":"one","min":1,"entityKind":"town","zone":"mid"},{"id":"sites","label":"Sites","cardinality":"many","min":2,"entityKind":"object","zone":"nowhere"}],"variables":[{"key":"found","label":"Found","kind":"progress","min":0}],"beats":[{"kind":"intro","note":"Act 1: the road"},{"kind":"visit","slot":"sites","variable":"found"},{"kind":"capture","slot":"keep","note":"Act 2: the keep"},{"kind":"finale","victory":true,"endings":[{}]}]}"#;
        let p = parse_and_validate(&GOOD.replace(",\"goal\"", &format!("{story},\"goal\""))).unwrap();
        let s = p.story.unwrap();
        assert_eq!(s.slots[0].zone.as_deref(), Some("zone_3")); // "mid" is the third zone
        assert_eq!(s.slots[1].zone, None); // an unknown zone only loses the zone
        // an outline the types cannot read is dropped and the plan stays
        let bad = story.replace("\"kind\":\"intro\"", "\"kind\":\"dance\"");
        let p = parse_and_validate(&GOOD.replace(",\"goal\"", &format!("{bad},\"goal\""))).unwrap();
        assert!(p.story.is_none());
    }

    #[test]
    fn goal_kinds() {
        assert_eq!(parse_and_validate(GOOD).unwrap().goal.kind, "capture"); // the default
        assert!(parse_and_validate(&GOOD.replace("\"goal\":{\"zone\":\"mid\"}", "\"goal\":{\"zone\":\"mid\",\"kind\":\"defeat\"}")).is_ok());
        assert!(parse_and_validate(&GOOD.replace("\"goal\":{\"zone\":\"mid\"}", "\"goal\":{\"zone\":\"mid\",\"kind\":\"hero\"}")).is_err()); // not a start zone
        assert!(parse_and_validate(&GOOD.replace("\"goal\":{\"zone\":\"mid\"}", "\"goal\":{\"zone\":\"right\",\"kind\":\"hero\"}")).is_ok());
        assert!(parse_and_validate(&GOOD.replace("\"goal\":{\"zone\":\"mid\"}", "\"goal\":{\"zone\":\"mid\",\"kind\":\"win\"}")).is_err());
    }

    #[test]
    fn a_change_and_a_plan_are_checked_before_they_are_sent() {
        assert!(prepare_change("hi").is_err());
        assert!(prepare_change("make Mordor harder").is_ok());
        assert!(prepare_change(&"x".repeat(2001)).is_err());
        assert!(prepare_plan_json("not a plan").is_err());
        let ok = prepare_plan_json("{\"title\": \"A </plan> B\"}").unwrap();
        assert!(!ok.contains('<') && !ok.contains('>'));
    }

    #[test]
    fn extra_heroes_stay_in_start_zones_and_the_rest_is_reported() {
        let heroes = r#","heroes":[{"name":"Vader","zone":"left"},{"name":"Ghost","zone":"mid"},{"name":"Nowhere","zone":"zzz"}]"#;
        let p = parse_and_validate(&GOOD.replace(",\"goal\"", &format!("{heroes},\"goal\""))).unwrap();
        assert_eq!(p.heroes, vec![PlanHero { name: "Vader".into(), zone: "zone_1".into() }]);
        assert_eq!(p.ignored.len(), 2);
    }

    #[test]
    fn items_go_to_named_heroes_only() {
        let extra = r#","heroes":[{"name":"Vader","zone":"left"}],"items":[{"hero":"vader","name":"Light Saber","kind":"weapon","rarity":"epic","description":"A blade of red light."},{"hero":"Nobody","name":"Hat","kind":"helmet"},{"hero":"Vader","name":"Odd","kind":"sword"}]"#;
        let p = parse_and_validate(&GOOD.replace(",\"goal\"", &format!("{extra},\"goal\""))).unwrap();
        assert_eq!(p.items.len(), 1);
        assert_eq!(p.items[0].hero, "Vader");
        assert_eq!(p.items[0].rarity.as_deref(), Some("epic"));
        assert_eq!(p.ignored.len(), 2);
    }

    #[test]
    fn a_zone_position_is_clamped_to_the_picture() {
        let at = GOOD.replacen("\"role\":\"start\"", "\"role\":\"start\",\"at\":{\"x\":-5,\"y\":1200}", 1);
        let p = parse_and_validate(&at).unwrap();
        assert_eq!(p.zones[0].at, Some(PlanPoint { x: 0, y: 1000 }));
        assert_eq!(p.zones[1].at, None);
    }

    #[test]
    fn a_faction_is_kept_for_start_zones_with_a_known_name() {
        let f = GOOD.replace("\"name\":\"West Keep\"", "\"name\":\"West Keep\",\"faction\":\"Hive\"").replace("\"name\":\"East Keep\"", "\"name\":\"East Keep\",\"faction\":\"Elves\"");
        let p = parse_and_validate(&f).unwrap();
        assert_eq!(p.zones[0].faction.as_deref(), Some("Hive"));
        assert_eq!(p.zones[1].faction, None);
    }

    #[test]
    fn a_boss_becomes_a_start_zone_with_a_hero_goal() {
        let boss = r#","boss":{"name":"Vespira","zone":"mid"}"#;
        let p = parse_and_validate(&GOOD.replace(",\"goal\"", &format!("{boss},\"goal\""))).unwrap();
        let mid = p.zones.iter().find(|z| z.name == "Mid" || z.id == "zone_3").unwrap();
        assert_eq!(mid.role, "start");
        assert_eq!(mid.hero.as_deref(), Some("Vespira"));
        assert!(mid.danger >= 4);
        assert_eq!(p.goal.kind, "hero");
        assert_eq!(p.goal.zone, mid.id);
    }

    #[test]
    fn a_lone_boss_keeps_its_zone_and_walls_it_in_with_portals() {
        let boss = r#","boss":{"name":"Vespira","zone":"mid","lone":true,"at":{"x":1200,"y":-5},"faction":"Hive"}"#;
        let p = parse_and_validate(&GOOD.replace(",\"goal\"", &format!("{boss},\"goal\""))).unwrap();
        let mid = p.zones.iter().find(|z| z.id == "zone_3").unwrap();
        assert_eq!(mid.role, "goal");
        assert!(mid.danger >= 4);
        assert_eq!(p.goal.kind, "hero");
        assert_eq!(p.goal.zone, "zone_3");
        let b = p.boss.as_ref().unwrap();
        assert_eq!((b.zone.as_str(), b.faction.as_deref(), b.at), ("zone_3", Some("Hive"), Some(PlanPoint { x: 1000, y: 0 })));
        assert!(p.links.iter().all(|l| l.kind == "portal"));
    }

    #[test]
    fn weekly_monsters_are_kept_and_clamped_and_a_bad_one_is_dropped() {
        let w = r#","weeklyMonsters":{"tierMin":0,"tierMax":9,"count":99,"faction":"Hive"}"#;
        let p = parse_and_validate(&GOOD.replace(",\"goal\"", &format!("{w},\"goal\""))).unwrap();
        let m = p.weekly_monsters.unwrap();
        assert_eq!((m.tier_min, m.tier_max, m.count, m.faction.as_deref()), (1, 7, 40, Some("Hive")));
        let bad = r#","weeklyMonsters":{"tierMin":"weak"}"#;
        assert!(parse_and_validate(&GOOD.replace(",\"goal\"", &format!("{bad},\"goal\""))).unwrap().weekly_monsters.is_none());
    }

    #[test]
    fn hero_names_only_on_start_zones() {
        let p = parse_and_validate(&GOOD.replace("\"id\":\"left\",", "\"id\":\"left\",\"hero\":\"Sir <b>Aldric</b>\",").replace("\"id\":\"mid\",", "\"id\":\"mid\",\"hero\":\"Nobody\",")).unwrap();
        assert_eq!(p.zones[0].hero.as_deref(), Some("Sir bAldricb"));
        assert_eq!(p.zones[2].hero, None);
    }

    #[test]
    fn names_lose_markup() {
        let p = parse_and_validate(&GOOD.replace("West Keep", "<b>West</b> `Keep`\\n")).unwrap();
        assert_eq!(p.zones[0].name, "bWestb Keep");
    }

    #[test]
    fn prompt_limits() {
        assert!(prepare_prompt("short").is_err());
        assert!(prepare_prompt(&"x".repeat(500)).is_ok()); // no 400-character limit any more
        assert!(prepare_prompt(&"x".repeat(25_000)).is_err());
        assert!(prepare_prompt("A map of Middle-Earth, start in the Shire").is_ok());
    }
}
