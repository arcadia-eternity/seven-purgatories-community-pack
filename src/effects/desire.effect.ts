import { combatStats, boosts } from './stat-stages'
import {
  defineCodeEffect,
  numberParam,
  conditions,
  effect,
  ops,
  stageDelta,
  targets,
  values,
  EffectTrigger as T,
  type EffectModuleContext,
  type NativeEffectContext as Frame,
  type Pet,
  type baseMarkId,
} from '@arcadia-eternity/content-sdk'

function markOn(pet: Pet, id: string) {
  return pet.marks.find(mark => mark.baseId === id && mark.isActive && !mark.isSuppressed)
}

function grant(ctx: Frame, content: EffectModuleContext, pet: Pet, id: string, stack = 1) {
  const prototype = content.marks.get(id as baseMarkId)
  if (!prototype) throw new Error('Missing mark: ' + id)
  ops.addMark(prototype, { stack })(ctx, [pet])
}

function gainShadows(ctx: Frame, content: EffectModuleContext, pet: Pet, count: number) {
  grant(ctx, content, pet, content.id('mark_yingzi'), count)
}

function spend(ctx: Frame, content: EffectModuleContext, pet: Pet, count: number) {
  const reserve = markOn(pet, content.id('mark_yingzi'))
  if (!reserve || reserve.stack < count) return false
  const before = reserve.stack
  ops.consumeStacks(count)(ctx, [reserve])
  return !reserve.isActive || reserve.stack <= before - count
}

@effect({ id: 'heal-20-per-shadow-gained', sourceKind: 'petMark' })
export class HealPerShadow {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('heal-20-per-shadow-gained'),
      sourceKind: 'petMark',
      triggers: [T.OnAnyMarkAdded, T.OnStack],
      markRelations: [{ operation: 'check', target: 'self', markId: content.id('mark_yingzi') }],
      operations: [{ operation: 'heal', target: 'self' }],
      apply(ctx) {
        if (ctx.trigger === T.OnAnyMarkAdded) return HealPerShadow.onFirst(ctx, content)
        if (ctx.trigger === T.OnStack) return HealPerShadow.onGain(ctx, content)
      },
    })
  }

  static onFirst(ctx: Frame<T.OnAnyMarkAdded>, content: EffectModuleContext) {
    const pet = ctx.read(targets.ownerPet.first())
    if (pet && ctx.parent.target === pet && ctx.parent.baseMark.id === content.id('mark_yingzi')) {
      const gained = Math.min(ctx.parent.stack, ctx.parent.baseMark.config.maxStacks)
      if (gained > 0) ops.heal(20 * gained)(ctx, [pet])
    }
  }

  static onGain(ctx: Frame<T.OnStack>, content: EffectModuleContext) {
    const pet = ctx.read(targets.ownerPet.first())
    const event = ctx.parent
    if (
      pet &&
      event.existingMark.owner === pet &&
      event.existingMark.baseId === content.id('mark_yingzi') &&
      event.stackChange > 0
    )
      ops.heal(20 * event.stackChange)(ctx, [pet])
  }
}

@effect({ id: 'gain-one-shadow-on-battle-start', sourceKind: 'petMark' })
export class StartingShadow {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('gain-one-shadow-on-battle-start'),
      sourceKind: 'petMark',
      triggers: [T.OnBattleStart],
      operations: [{ operation: 'addMark', target: 'self' }],
      markRelations: [{ operation: 'add', target: 'self', markId: content.id('mark_yingzi') }],
      apply(ctx) {
        const pet = ctx.read(targets.ownerPet.first())
        if (pet) gainShadows(ctx, content, pet, 1)
      },
    })
  }
}

@effect({ id: 'gain-shadow-and-inflict-shadowless-if-absent', sourceKind: 'skill' })
export class StealShadow {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('gain-shadow-and-inflict-shadowless-if-absent'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      operations: [
        { operation: 'addMark', target: 'self' },
        { operation: 'addMark', target: 'skillTarget' },
      ],
      markRelations: [
        { operation: 'add', target: 'self', markId: content.id('mark_yingzi') },
        { operation: 'check', target: 'skillTarget', markId: content.id('mark_wuying') },
        { operation: 'add', target: 'skillTarget', markId: content.id('mark_wuying') },
      ],
      apply(ctx) {
        const target = ctx.parent.actualTarget
        const shadowless = content.id('mark_wuying')
        if (!conditions.selfUsesSkill(ctx) || !target || markOn(target, shadowless)) return
        grant(ctx, content, target, shadowless)
        gainShadows(ctx, content, ctx.parent.pet, 1)
      },
    })
  }
}

@effect({ id: 'reduce-owner-speed-by-20', sourceKind: 'petMark' })
export class ReduceSpeed {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('reduce-owner-speed-by-20'),
      sourceKind: 'petMark',
      triggers: [T.OnMarkCreated],
      apply: targets.ownerPet.apply(ops.addAttributeModifier('spe', 'delta', -20)),
    })
  }
}

@effect({ id: 'spend-shadow-to-boost-damage-half', sourceKind: 'skill' })
export class BoostDamage {
  static create(content: EffectModuleContext) {
    const cost = numberParam({ default: 1, tags: ['skill_effect_consume_stack'], markId: content.id('mark_yingzi') })
    return defineCodeEffect({
      parameters: { cost },
      id: content.id('spend-shadow-to-boost-damage-half'),
      sourceKind: 'skill',
      triggers: [T.OnBeforeCalculateDamage],
      operations: [{ operation: 'payDamageStacks', target: 'self', parameters: { cost } }],
      markRelations: [
        { operation: 'consume', target: 'self', markId: content.id('mark_yingzi'), parameters: { cost } },
      ],
      apply(ctx) {
        if (!conditions.selfUsesSkill(ctx) || ctx.parent.origin.trigger === 'effect') return
        const pet = ctx.read(targets.damageOriginPet.first())
        const reserve = pet && markOn(pet, content.id('mark_yingzi'))
        if (reserve) ops.payDamageStacks(cost, undefined, { percent: 50, delta: 0 })(ctx, [reserve])
      },
    })
  }
}

@effect({ id: 'gain-one-shadow-20-percent', sourceKind: 'skill' })
export class ChanceOfShadow {
  static create(content: EffectModuleContext) {
    const chance = numberParam({ default: 20, role: 'triggerChance', tags: ['skill_effect_probability'] })
    return defineCodeEffect({
      id: content.id('gain-one-shadow-20-percent'),
      sourceKind: 'skill',
      parameters: { chance },
      triggers: [T.OnHit],
      operations: [{ operation: 'addMark', target: 'self', parameters: { triggerChance: chance } }],
      markRelations: [
        { operation: 'add', target: 'self', markId: content.id('mark_yingzi'), parameters: { probability: chance } },
      ],
      apply(ctx) {
        if (conditions.selfUsesSkill(ctx) && conditions.chance(chance)(ctx))
          gainShadows(ctx, content, ctx.parent.pet, 1)
      },
    })
  }
}

@effect({ id: 'spend-two-shadows-to-confine', sourceKind: 'skill' })
export class Confine {
  static create(content: EffectModuleContext) {
    const cost = numberParam({ default: 2, tags: ['skill_effect_consume_stack'], markId: content.id('mark_yingzi') })
    return defineCodeEffect({
      parameters: { cost },
      id: content.id('spend-two-shadows-to-confine'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      operations: [
        { operation: 'consumeStacks', target: 'self', parameters: { cost } },
        { operation: 'addMark', target: 'skillTarget' },
      ],
      markRelations: [
        { operation: 'consume', target: 'self', markId: content.id('mark_yingzi'), parameters: { cost } },
        { operation: 'add', target: 'skillTarget', markId: 'mark_jingu' },
      ],
      apply(ctx) {
        const target = ctx.parent.actualTarget
        if (conditions.selfUsesSkill(ctx) && target && spend(ctx, content, ctx.parent.pet, ctx.read(cost)))
          grant(ctx, content, target, 'mark_jingu')
      },
    })
  }
}

@effect({ id: 'spend-shadow-to-grant-substitute', sourceKind: 'skill' })
export class GrantSubstitute {
  static create(content: EffectModuleContext) {
    const cost = numberParam({ default: 1, tags: ['skill_effect_consume_stack'], markId: content.id('mark_yingzi') })
    return defineCodeEffect({
      parameters: { cost },
      id: content.id('spend-shadow-to-grant-substitute'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      operations: [
        { operation: 'consumeStacks', target: 'self', parameters: { cost } },
        { operation: 'addMark', target: 'self' },
      ],
      markRelations: [
        { operation: 'consume', target: 'self', markId: content.id('mark_yingzi'), parameters: { cost } },
        { operation: 'add', target: 'self', markId: content.id('mark_yingzitishen') },
      ],
      apply(ctx) {
        const pet = ctx.parent.pet
        if (conditions.selfUsesSkill(ctx) && spend(ctx, content, pet, ctx.read(cost)))
          grant(ctx, content, pet, content.id('mark_yingzitishen'))
      },
    })
  }
}

@effect({ id: 'halve-next-incoming-damage', sourceKind: 'petMark' })
export class HalveIncomingDamage {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('halve-next-incoming-damage'),
      sourceKind: 'petMark',
      triggers: [T.OnDamageReplacement],
      operations: ['preventDamageFraction'],
      apply(ctx) {
        if (conditions.selfBeDamaged(ctx)) ops.preventDamageFraction(0.5, 1)(ctx, [ctx.parent])
      },
    })
  }
}

@effect({ id: 'spend-shadow-to-copy-boost-from-shadowless', sourceKind: 'skill' })
export class CopyBoost {
  static create(content: EffectModuleContext) {
    const cost = numberParam({ default: 1, tags: ['skill_effect_consume_stack'], markId: content.id('mark_yingzi') })
    return defineCodeEffect({
      parameters: { cost },
      id: content.id('spend-shadow-to-copy-boost-from-shadowless'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      operations: [
        ...combatStats.map(stat => ({ operation: 'changeStatStage', target: 'self', stat, direction: 'up' }) as const),
        { operation: 'consumeStacks', target: 'self', parameters: { cost } },
      ],
      markRelations: [
        { operation: 'check', target: 'skillTarget', markId: boosts },
        { operation: 'consume', target: 'self', markId: content.id('mark_yingzi'), parameters: { cost } },
        { operation: 'check', target: 'skillTarget', markId: content.id('mark_wuying') },
      ],
      apply(ctx) {
        const target = ctx.parent.actualTarget
        if (!conditions.selfUsesSkill(ctx) || !target || !markOn(target, content.id('mark_wuying'))) return
        const candidates = combatStats.flatMap(stat => {
          const boost = markOn(target, 'stat_stage_' + stat + '_up')
          return boost ? [{ stat, levels: boost.stack }] : []
        })
        if (!candidates.length || !spend(ctx, content, ctx.parent.pet, ctx.read(cost))) return
        const chosen = candidates[ctx.read(values.randomInt(0, candidates.length - 1))]
        ops.changeStatStage(chosen.stat, stageDelta(chosen.levels))(ctx, [ctx.parent.pet])
      },
    })
  }
}

@effect({ id: 'spend-shadow-for-50-power', sourceKind: 'skill' })
export class AddPower {
  static create(content: EffectModuleContext) {
    const powerDelta = numberParam({ default: 50, role: 'powerDelta' })
    const cost = numberParam({ default: 1, tags: ['skill_effect_consume_stack'], markId: content.id('mark_yingzi') })
    return defineCodeEffect({
      id: content.id('spend-shadow-for-50-power'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      parameters: { cost, powerDelta },
      operations: [
        { operation: 'addPower', parameters: { powerDelta } },
        { operation: 'consumeStacks', target: 'self', parameters: { cost } },
      ],
      markRelations: [
        { operation: 'consume', target: 'self', markId: content.id('mark_yingzi'), parameters: { cost } },
      ],
      apply(ctx) {
        if (conditions.selfUsesSkill(ctx) && spend(ctx, content, ctx.parent.pet, ctx.read(cost)))
          ops.addPower(powerDelta)(ctx, [ctx.parent])
      },
    })
  }
}

@effect({ id: 'gain-one-shadow-on-two-strikes', sourceKind: 'skill' })
export class GainShadowOnTwoStrikes {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('gain-one-shadow-on-two-strikes'),
      sourceKind: 'skill',
      triggers: [T.BeforeMultiHit],
      operations: [{ operation: 'addMark', target: 'self' }],
      markRelations: [{ operation: 'add', target: 'self', markId: content.id('mark_yingzi') }],
      apply(ctx) {
        if (conditions.selfUsesSkill(ctx) && ctx.parent.multihitResult === 2)
          gainShadows(ctx, content, ctx.parent.pet, 1)
      },
    })
  }
}

@effect({ id: 'gain-one-to-three-shadows', sourceKind: 'skill' })
export class GatherShadows {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('gain-one-to-three-shadows'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      operations: [{ operation: 'addMark', target: 'self' }],
      markRelations: [{ operation: 'add', target: 'self', markId: content.id('mark_yingzi') }],
      apply(ctx) {
        if (conditions.selfUsesSkill(ctx)) gainShadows(ctx, content, ctx.parent.pet, ctx.read(values.randomInt(1, 3)))
      },
    })
  }
}

@effect({ id: 'spend-two-shadows-for-critical', sourceKind: 'skill' })
export class BuyCritical {
  static create(content: EffectModuleContext) {
    const cost = numberParam({ default: 2, tags: ['skill_effect_consume_stack'], markId: content.id('mark_yingzi') })
    return defineCodeEffect({
      parameters: { cost },
      id: content.id('spend-two-shadows-for-critical'),
      sourceKind: 'skill',
      triggers: [T.AfterUseSkillCheck],
      operations: ['setSureCrit', { operation: 'consumeStacks', target: 'self', parameters: { cost } }],
      markRelations: [
        { operation: 'consume', target: 'self', markId: content.id('mark_yingzi'), parameters: { cost } },
      ],
      apply(ctx) {
        if (conditions.selfUsesSkill(ctx) && spend(ctx, content, ctx.parent.pet, ctx.read(cost)))
          ops.setSureCrit(1)(ctx, [ctx.parent])
      },
    })
  }
}

@effect({ id: 'spend-six-shadows-for-quadruple-power-and-sure-hit', sourceKind: 'skill' })
export class BuySureHitAndQuadruplePower {
  static create(content: EffectModuleContext) {
    const powerMultiplier = numberParam({ default: 4, role: 'powerMultiplier' })
    const cost = numberParam({ default: 6, tags: ['skill_effect_consume_stack'], markId: content.id('mark_yingzi') })
    return defineCodeEffect({
      id: content.id('spend-six-shadows-for-quadruple-power-and-sure-hit'),
      sourceKind: 'skill',
      triggers: [T.AfterUseSkillCheck],
      parameters: { cost, powerMultiplier },
      operations: [
        'setSureHit',
        { operation: 'amplifyPower', parameters: { powerMultiplier } },
        { operation: 'consumeStacks', target: 'self', parameters: { cost } },
      ],
      markRelations: [
        { operation: 'consume', target: 'self', markId: content.id('mark_yingzi'), parameters: { cost } },
      ],
      apply(ctx) {
        if (!conditions.selfUsesSkill(ctx) || !spend(ctx, content, ctx.parent.pet, ctx.read(cost))) return
        ops.setSureHit(1)(ctx, [ctx.parent])
        ops.amplifyPower(powerMultiplier)(ctx, [ctx.parent])
      },
    })
  }
}
