// ─── Script Template registry (issue #149) ─────────────────────────────────────
// Mirrors the CONDITION_REGISTRY/ACTION_REGISTRY convention: a flat lookup by
// id, plus a list for rendering. Each template's real logic lives in its own
// file under src/lib/script-templates/ (unlike conditions/actions, a
// template carries actual code — loops, node resolution — not just metadata).

import type { ScriptTemplateDef } from '@/types/script-template'
import { hutOfTheMagiTemplate } from '@/lib/script-templates/hut-of-the-magi'
import { seersHutTemplate } from '@/lib/script-templates/seers-hut'
import { keyLockTemplate } from '@/lib/script-templates/key-lock'
import { sphinxTemplate } from '@/lib/script-templates/sphinx'
import { questGiverTemplate } from '@/lib/script-templates/quest-giver'
import { WIN_TEMPLATES } from '@/lib/script-templates/win-conditions'

export const SCRIPT_TEMPLATE_REGISTRY: Record<string, ScriptTemplateDef> = {
  // Listed first: the picker shows the win conditions as their own section at the top.
  ...Object.fromEntries(WIN_TEMPLATES.map((tpl) => [tpl.id, tpl])),
  [hutOfTheMagiTemplate.id]: hutOfTheMagiTemplate,
  [seersHutTemplate.id]: seersHutTemplate,
  [keyLockTemplate.id]: keyLockTemplate,
  [sphinxTemplate.id]: sphinxTemplate,
  [questGiverTemplate.id]: questGiverTemplate,
}

export const SCRIPT_TEMPLATE_LIST: ScriptTemplateDef[] = Object.values(SCRIPT_TEMPLATE_REGISTRY)
