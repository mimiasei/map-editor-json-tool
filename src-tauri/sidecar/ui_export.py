"""Export the game's UI sprites for the optional Game skin (see src/lib/ui-skin.ts).

Writes <out>/<key>.png for every entry of SPRITES plus <out>/manifest.json:
    {"version": 4, "build": "<size>-<mtime>", "sprites": {key: {"w", "h", "border": [top, right, bottom, left]}}}
The border is in the exported image's pixels, in CSS `border-image-slice` order. Unity's `Sprite.m_Border`
is left/bottom/right/top, so it is reordered here and the frontend never has to know about Unity.

Several sprites share a name (`Background`, `Frame_Backdrop_Strip` x4, ...), so every entry also pins the sprite's
size in the game. Sizes are the drawn image sizes of the shipped sprites (v1.0 data, Nov 2026).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Callable

# key -> (Unity sprite name, width, height, scale[, border]). `scale` shrinks sprites authored far larger than they are shown.
# `border` (top, right, bottom, left, in the exported image's pixels) replaces the sprite's own when it has none (Dropdown_back)
# or when the authored one is the wrong size for how the sprite is used (Window_ModalWindow).
SPRITES: dict[str, tuple] = {
    "modal_frame": ("Window_ModalWindow_Frame_NoHighlight", 394, 394, 1.0),
    # The game's pill buttons (Cancel / Continue): one 3-slice sprite each. The bronze ones carry a border of 133, which is wider
    # than their rounded ends (45 of 79 px, like the green ones), so it is overridden.
    "button": ("buttom", 457, 79, 1.0, (0, 45, 0, 45)),
    "button_hover": ("buttom_MouseOver", 457, 79, 1.0, (0, 45, 0, 45)),
    "button_green": ("buttom_green", 460, 79, 1.0),
    "button_green_hover": ("buttom_green_MouseOver", 460, 79, 1.0),
    "field": ("KeyField", 316, 76, 1.0),
    "field_hover": ("KeyField_MouseOver", 316, 76, 1.0),
    "card_hover": ("Card_Tultips_MouseOver_0", 440, 60, 1.0),
    "card_pressed": ("Card_Tultips_Pressed", 440, 60, 1.0),
    "tooltip": ("littlr_tooltip", 1024, 109, 0.5),
    # Added after comparing with the game's own settings, new-game and random-map screens (Nov 2026).
    "toggle_off": ("Checkbox_Off", 81, 64, 1.0),
    "toggle_on": ("Checkbox_On", 81, 68, 1.0),
    "dropdown_pill": ("Dropdown_Top", 256, 49, 1.0),
    "dropdown_list": ("Dropdown_back", 256, 216, 1.0, (20, 20, 20, 20)),
    "dropdown_chevron": ("Dropdown_arrow", 34, 21, 1.0),
    "tab_glow": ("Glow_Tab_Company_Selected", 440, 64, 1.0),
    "tab_marker": ("Tab_Underline_2", 57, 30, 1.0),
    "window": ("Window_ModalWindow", 1720, 816, 0.25, (26, 26, 26, 26)),
    "arrow_divider": ("Separators_Decor", 367, 17, 1.0),
    "map_slider_track": ("TemplateSetUp_MapSize_Progressbar_Back", 24, 24, 1.0),
    "map_slider_thumb": ("TemplateSetUp_MapSize_Progressbar_Holder_Hover", 30, 58, 1.0),
    "background": ("background_menu", 3840, 2160, 0.5),
    # The metallic frame with corner ornaments of the random-map screen (the 546x491 variant); the start-screen buttons use it.
    "frame": ("Frame_MapParameters", 546, 491, 0.5),
}


# The game's hero window (Custom hero editor "Game view", src/components/tree/HeroWindow.tsx). The names and sizes are the
# sprites the game's own HERO WINDOW prefab uses (read from level11, Nov 2026). Everything keeps its authored size, so the
# frontend can place them with the prefab's own coordinates. Keys start with `hero_`: they are not Game skin CSS variables
# (see skinCssVars) but are read through `heroSprites()` in src/lib/ui-skin.ts.
HERO_WINDOW_SPRITES: dict[str, tuple] = {
    "hero_equipment_herodoll": ("HeroWin_Equipment_HeroDoll", 346, 724, 1.0),
    "hero_inventory_icon_filtersundries_default": ("HeroWin_Inventory_Icon_FilterSundries_Default", 40, 40, 1.0),
    "hero_inventory_icon_filterboots_hover": ("HeroWin_Inventory_Icon_FilterBoots_Hover", 40, 40, 1.0),
    "hero_backcolored_4": ("HeroWin_BackColored_4", 80, 80, 1.0),
    "hero_inventory_icon_massediting_default": ("HeroWin_Inventory_Icon_MassEditing_Default", 40, 40, 1.0),
    "hero_inventory_icon_filterhelmet_hover": ("HeroWin_Inventory_Icon_FilterHelmet_Hover", 40, 40, 1.0),
    "hero_equipment_icon_armor": ("HeroWin_Equipment_Icon_Armor", 132, 132, 1.0),
    "hero_frame_unit_empty_default": ("HeroWin_Frame_Unit_Empty_Default", 172, 200, 1.0),
    "hero_inventory_icon_filterhelmet_default": ("HeroWin_Inventory_Icon_FilterHelmet_Default", 40, 40, 1.0),
    "hero_inventory_icon_filterall_hover": ("HeroWin_Inventory_Icon_FilterAll_Hover", 40, 40, 1.0),
    "hero_inventory_icon_filterrighthand_default": ("HeroWin_Inventory_Icon_FilterRightHand_Default", 40, 45, 1.0),
    "hero_portrait_back": ("HeroWin_Portrait_Back", 332, 332, 1.0),
    "hero_inventory_icon_rankingbylevel_lowtohigh_default": ("HeroWin_Inventory_Icon_RankingByLevel_LowToHigh_Default", 40, 40, 1.0),
    "hero_inventory_icon_massediting_hover": ("HeroWin_Inventory_Icon_MassEditing_Hover", 40, 40, 1.0),
    "hero_icon_book_hover": ("HeroWin_Icon_Book_Hover", 92, 92, 1.0),
    "hero_header_1": ("HeroWin_Header_1", 1200, 80, 1.0),
    "hero_frame_unit_empty_hover": ("HeroWin_Frame_Unit_Empty_Hover", 172, 200, 1.0),
    "hero_inventory_icon_filterrighthand_hover": ("HeroWin_Inventory_Icon_FilterRightHand_Hover", 40, 45, 1.0),
    "hero_inventory_icon_filterbelt_hover": ("HeroWin_Inventory_Icon_FilterBelt_Hover", 40, 40, 1.0),
    "hero_equipment_icon_banner": ("HeroWin_Equipment_Icon_Banner", 132, 132, 1.0),
    "hero_equipment_slot_top_hover": ("HeroWin_Equipment_Slot_Top_hover", 132, 132, 1.0),
    "hero_artifact_back": ("Frame_Artifact_Back", 219, 219, 1.0),
    "hero_equipment_icon_rings": ("HeroWin_Equipment_Icon_Rings", 132, 132, 1.0),
    "hero_equipment_slot_back": ("HeroWin_Equipment_Slot_Back", 132, 132, 1.0),
    "hero_equipment_icon_boots": ("HeroWin_Equipment_Icon_Boots", 132, 132, 1.0),
    "hero_inventory_icon_filterbanner_hover": ("HeroWin_Inventory_Icon_FilterBanner_Hover", 40, 40, 1.0),
    "hero_skills_slot": ("HeroWin_Skills_Slot", 112, 164, 1.0),
    "hero_inventory_icon_rankingbylevel_hightolow_hover": ("HeroWin_Inventory_Icon_RankingByLevel_HighToLow_Hover", 40, 40, 1.0),
    "hero_backcolored_0": ("HeroWin_BackColored_0", 80, 80, 1.0),
    "hero_inventory_back": ("HeroWin_Inventory_Back", 654, 900, 1.0),
    "hero_inventory_icon_filterlefthand_hover": ("HeroWin_Inventory_Icon_FilterLeftHand_Hover", 40, 40, 1.0),
    "hero_inventory": ("Frame_Inventory", 132, 132, 1.0),
    "hero_icon_book_default": ("HeroWin_Icon_Book_Default", 92, 92, 1.0),
    "hero_equipment_icon_helmet": ("HeroWin_Equipment_Icon_Helmet", 132, 132, 1.0),
    "hero_equipment_icon_lefthand": ("HeroWin_Equipment_Icon_LeftHand", 132, 132, 1.0),
    "hero_inventory_icon_filterrings_hover": ("HeroWin_Inventory_Icon_FilterRings_Hover", 40, 40, 1.0),
    "hero_header_decor": ("HeroWin_Header_Decor", 568, 42, 1.0),
    "hero_inventory_icon_filterbelt_default": ("HeroWin_Inventory_Icon_FilterBelt_Default", 40, 40, 1.0),
    "hero_equipment_icon_sundries": ("HeroWin_Equipment_Icon_Sundries", 132, 132, 1.0),
    "hero_equipment_slot_back_hover": ("HeroWin_Equipment_Slot_Back_Hover", 132, 132, 1.0),
    "hero_hud_downbar_unitslot": ("HUD_DownBar_UnitSlot", 154, 180, 1.0),
    "hero_top": ("HeroWin_Top", 1472, 1716, 1.0),
    "hero_inventory_icon_filtercloak_default": ("HeroWin_Inventory_Icon_FilterCloak_Default", 40, 40, 1.0),
    "hero_inventory_icon_filterarmor_hover": ("HeroWin_Inventory_Icon_FilterArmor_Hover", 40, 40, 1.0),
    "hero_header_6": ("HeroWin_Header_6", 1200, 80, 1.0),
    "hero_portrait_progressbar_unfrozen": ("HeroWin_Portrait_ProgressBar_Unfrozen", 84, 246, 1.0),
    "hero_stats_ornament_1": ("HeroWin_Stats_Ornament_1", 410, 58, 1.0),
    "hero_stats_back_1": ("HeroWin_Stats_Back-1", 64, 64, 1.0),
    "hero_herodoll_top_set": ("Frame_HeroDoll_Top set", 128, 128, 1.0),
    "hero_header_8": ("HeroWin_Header_8", 1200, 80, 1.0),
    "hero_inventory_icon_filterboots_default": ("HeroWin_Inventory_Icon_FilterBoots_Default", 40, 40, 1.0),
    "hero_inventory_icon_filtercloak_hover": ("HeroWin_Inventory_Icon_FilterCloak_Hover", 40, 40, 1.0),
    "hero_header_4": ("HeroWin_Header_4", 1200, 80, 1.0),
    "hero_equipment_icon_cloak": ("HeroWin_Equipment_Icon_Cloak", 132, 132, 1.0),
    "hero_header_5": ("HeroWin_Header_5", 1200, 80, 1.0),
    "hero_backcolored_7": ("HeroWin_BackColored_7", 80, 80, 1.0),
    "hero_biographyicon": ("HeroWin_BiographyIcon", 80, 80, 1.0),
    "hero_equipment_icon_righthand": ("HeroWin_Equipment_Icon_RightHand", 132, 132, 1.0),
    "hero_inventory_icon_filterlefthand_default": ("HeroWin_Inventory_Icon_FilterLeftHand_Default", 40, 40, 1.0),
    "hero_specialization_slot": ("HeroWin_Specialization_Slot", 98, 98, 1.0),
    "hero_backcolored_6": ("HeroWin_BackColored_6", 80, 80, 1.0),
    "hero_backcolored_2": ("HeroWin_BackColored_2", 80, 80, 1.0),
    "hero_header_0": ("HeroWin_Header_0", 1200, 80, 1.0),
    "hero_header_2": ("HeroWin_Header_2", 1200, 80, 1.0),
    "hero_inventory_icon_sorting_byname_hover": ("HeroWin_Inventory_Icon_Sorting_ByName_Hover", 40, 40, 1.0),
    "hero_inventory_icon_filtersundries_hover": ("HeroWin_Inventory_Icon_FilterSundries_Hover", 40, 40, 1.0),
    "hero_inventory_icon_filterrings_default": ("HeroWin_Inventory_Icon_FilterRings_Default", 40, 40, 1.0),
    "hero_stats_ornament_2": ("HeroWin_Stats_Ornament_2", 410, 58, 1.0),
    "hero_inventory_icon_rankingbylevel_hightolow_default": ("HeroWin_Inventory_Icon_RankingByLevel_HighToLow_Default", 40, 40, 1.0),
    "hero_inventory_icon_filterbanner_default": ("HeroWin_Inventory_Icon_FilterBanner_Default", 40, 40, 1.0),
    "hero_backcolored_8": ("HeroWin_BackColored_8", 80, 80, 1.0),
    "hero_backcolored_5": ("HeroWin_BackColored_5", 80, 80, 1.0),
    "hero_subheader_back": ("HeroWin_SubHeader_Back", 764, 60, 1.0),
    "hero_equipment_darkback": ("HeroWin_Equipment_DarkBack", 384, 384, 1.0),
    "hero_portrait_progressbar_necro": ("HeroWin_Portrait_ProgressBar_Necro", 84, 246, 1.0),
    "hero_backcolored_3": ("HeroWin_BackColored_3", 80, 80, 1.0),
    "hero_subheader": ("HeroWin_SubHeader", 764, 60, 1.0),
    "hero_inventory_icon_rankingbylevel_lowtohigh_hover": ("HeroWin_Inventory_Icon_RankingByLevel_LowToHigh_Hover", 40, 40, 1.0),
    "hero_equipment_icon_belt": ("HeroWin_Equipment_Icon_Belt", 132, 132, 1.0),
    "hero_backcolored_1": ("HeroWin_BackColored_1", 80, 80, 1.0),
    "hero_equipmentinventory_panel_frame": ("HeroWin_EquipmentInventory_Panel_Frame", 631, 794, 1.0),
    "hero_equipment_back": ("HeroWin_Equipment_Back", 654, 900, 1.0),
    "hero_inventory_icon_filterarmor_default": ("HeroWin_Inventory_Icon_FilterArmor_Default", 40, 40, 1.0),
    "hero_portrait_specialization_back": ("HeroWin_Portrait_Specialization_Back", 102, 102, 1.0),
    "hero_inventory_icon_sorting_byname_default": ("HeroWin_Inventory_Icon_Sorting_ByName_Default", 40, 40, 1.0),
    "hero_portrait_round_back": ("HeroWin_Portrait_Round_Back", 72, 72, 1.0),
    "hero_header_7": ("HeroWin_Header_7", 1200, 80, 1.0),
    "hero_stats_back": ("HeroWin_Stats_Back", 1312, 368, 1.0),
    "hero_equipment_slot_ornament": ("HeroWin_Equipment_Slot_Ornament", 132, 132, 1.0),
    "hero_header_buttonback": ("HeroWin_Header_ButtonBack", 68, 60, 1.0),
    "hero_equipment_slot_top": ("HeroWin_Equipment_Slot_Top", 132, 132, 1.0),
    "hero_inventory_icon_filterall_default": ("HeroWin_Inventory_Icon_FilterAll_Default", 40, 40, 1.0),
    "hero_inventory_icon_sorting_off_hover": ("HeroWin_Inventory_Icon_Sorting_Off_Hover", 40, 40, 1.0),
    "hero_header_3": ("HeroWin_Header_3", 1200, 80, 1.0),
    "hero_portrait_progressbar_beck": ("HeroWin_Portrait_ProgressBar_Beck", 84, 246, 1.0),
    "hero_back": ("HeroWin_Back", 1472, 1716, 1.0),
    "hero_inventory_icon_sorting_off_default": ("HeroWin_Inventory_Icon_Sorting_Off_Default", 40, 40, 1.0),
    "hero_equipment_slot_ornament_hover": ("HeroWin_Equipment_Slot_Ornament_hover", 132, 132, 1.0),
    "hero_inventory_slot": ("HeroWin_Inventory_Slot", 132, 132, 1.0),
    "hero_portrait_progressbar_exp": ("HeroWin_Portrait_Progressbar_EXP", 84, 246, 1.0),
    "hero_inventory_rarity_1": ("Frame_Inventory_Rarity-1", 128, 128, 1.0),
    "hero_inventoryslot_base": ("InventorySlot_Base", 128, 128, 1.0),
    "hero_window_modalwindow_darkgrey_back": ("Window_ModalWindow_DarkGrey_Back", 200, 200, 1.0),
    "hero_icon_class_warrior": ("Icon_Class_Warrior", 120, 120, 1.0),
    "hero_icon_stats_attack": ("Icon_Stats_Attack", 34, 34, 1.0),
    "hero_icon_stats_defence": ("Icon_Stats_Defence", 34, 40, 1.0),
    "hero_icon_stats_spellpower": ("Icon_Stats_Spellpower", 34, 35, 1.0),
    "hero_levelframe_back_herowindow": ("Levelframe_Back_Herowindow", 93, 93, 1.0),
    "hero_icon_stats_luck": ("Property 1=Icon_Stats_Luck", 36, 39, 1.0),
    "hero_icon_stats_morale": ("Property 1=Icon_Stats_Morale", 40, 34, 1.0),
    "hero_icon_stats_intelligence": ("Property 1=Icon_Stats_Imtelegence", 30, 36, 1.0),
}
# The inline icons of the game's texts ("+4 [icon:SP]"): sprites named exactly like the tag's code, drawn sizes measured
# Dec 2026. The description editor's icon menu and the rich-text preview read them as `hero_texticon_<code>`.
for _code, _w, _h in [
    ("ADMG", 32, 32), ("ATK", 32, 32), ("DEF", 28, 32), ("DMG", 26, 32), ("HP", 32, 32), ("INIT", 22, 32), ("KNW", 28, 32),
    ("LUCK", 30, 32), ("MDMG", 31, 32), ("MOR", 32, 30), ("PDMG", 32, 32), ("SP", 32, 32), ("SPD", 28, 32),
]:
    HERO_WINDOW_SPRITES[f"hero_texticon_{_code.lower()}"] = (_code, _w, _h, 1.0)
# Mana drop and movement boot beside the spell-book tabs (names found by scanning the game's sprites, Dec 2026).
HERO_WINDOW_SPRITES["hero_mana"] = ("Icon_Stats_Mana", 40, 40, 1.0)
HERO_WINDOW_SPRITES["hero_movement"] = ("BOOTS", 40, 40, 1.0)
SPRITES.update(HERO_WINDOW_SPRITES)

# Every hero's round specialization art (`<hero id>_specialization_icon`, 256x256), exported at half size under
# `hero_specicon_<specialization id>` (the sprite name without `_icon`), plus the generic fallback.
SPEC_ICON_SUFFIX = "_specialization_icon"


def export_ui(game_dir: Path, out_dir: Path, emit: Callable[[dict], None]) -> None:
    import UnityPy

    data_dir = game_dir / "HeroesOldenEra_Data"
    if not data_dir.is_dir():
        raise FileNotFoundError(f"HeroesOldenEra_Data not found at: {data_dir}")
    out_dir.mkdir(parents=True, exist_ok=True)

    wanted = {name for name, *_ in SPRITES.values()}
    sprites: dict[tuple[str, int, int], tuple[object, object]] = {}
    env = UnityPy.load(str(data_dir))
    for obj in env.objects:
        if obj.type.name != "Sprite":
            continue
        s = obj.read()
        if s.m_Name not in wanted and not s.m_Name.endswith(SPEC_ICON_SUFFIX):
            continue
        # The rendered size, not m_Rect: m_Rect includes transparent padding (buttom is 460x79 as a rect, 457x79 drawn),
        # and two Frame_MapParameters variants share one rect but draw at 546x491 and 546x515.
        img = s.image
        sprites.setdefault((s.m_Name, img.width, img.height), (s, img))

    # The spec icons are all 256x256 on the game's side, so they join SPRITES by their drawn size.
    all_sprites = dict(SPRITES)
    for (name, w, h) in list(sprites):
        if name.endswith(SPEC_ICON_SUFFIX):
            all_sprites["hero_specicon_" + name[: -len("_icon")]] = (name, w, h, 0.5)

    manifest: dict[str, dict] = {}
    missing: list[str] = []
    total = len(all_sprites)
    for i, (key, (name, w, h, scale, *override)) in enumerate(all_sprites.items()):
        found = sprites.get((name, w, h))
        if found is None:
            missing.append(key)
            emit({"type": "progress", "done": i + 1, "total": total, "current": key})
            continue
        s, img = found
        b = s.m_Border
        # Unity: x=left, y=bottom, z=right, w=top  ->  CSS slice: top, right, bottom, left
        border = [b.w, b.z, b.y, b.x]
        if scale != 1.0:
            img = img.resize((max(1, round(img.width * scale)), max(1, round(img.height * scale))))
            border = [v * scale for v in border]
        if override:
            border = list(override[0])
        img.save(out_dir / f"{key}.png")
        manifest[key] = {"w": img.width, "h": img.height, "border": [round(v, 2) for v in border]}
        emit({"type": "progress", "done": i + 1, "total": total, "current": key})

    # Re-extract when the game changes. There is no version file in the install, so use the main data file.
    ref = data_dir / "resources.assets"
    st = ref.stat() if ref.exists() else None
    build = f"{st.st_size}-{int(st.st_mtime)}" if st else "unknown"
    (out_dir / "manifest.json").write_text(
        json.dumps({"version": 4, "build": build, "sprites": manifest}, separators=(",", ":")), encoding="utf-8"
    )
    emit({"type": "done", "saved": len(manifest), "missing": missing})
