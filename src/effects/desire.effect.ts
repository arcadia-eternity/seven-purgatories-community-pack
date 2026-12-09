import {
  conditions,
  effect,
  on,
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
  @on(T.OnAnyMarkAdded)
  static onFirst(ctx: Frame<T.OnAnyMarkAdded>, content: EffectModuleContext) {
    const pet = ctx.read(targets.ownerPet.first())
    if (pet && ctx.parent.target === pet && ctx.parent.baseMark.id === content.id('mark_yingzi')) {
      const gained = Math.min(ctx.parent.stack, ctx.parent.baseMark.config.maxStacks)
      if (gained > 0) ops.heal(20 * gained)(ctx, [pet])
    }
  }

  @on(T.OnStack)
  static onGain(ctx: Frame<T.OnStack>, content: EffectModuleContext) {
    const pet = ctx.read(targets.ownerPet.first())
    const event = ctx.parent
    if (pet && event.existingMark.owner === pet && event.existingMark.baseId === content.id('mark_yingzi') && event.stackChange > 0)
      ops.heal(20 * event.stackChange)(ctx, [pet])
  }
}

@effect({ id: 'gain-one-shadow-on-battle-start', sourceKind: 'petMark' })
export class StartingShadow {
  @on(T.OnBattleStart)
  static apply(ctx: Frame<T.OnBattleStart>, content: EffectModuleContext) {
    const pet = ctx.read(targets.ownerPet.first())
    if (pet) gainShadows(ctx, content, pet, 1)
  }
}

@effect({ id: 'gain-shadow-and-inflict-shadowless-if-absent', sourceKind: 'skill' })
export class StealShadow {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    const target = ctx.parent.actualTarget
    const shadowless = content.id('mark_wuying')
    if (!conditions.selfUsesSkill(ctx) || !target || markOn(target, shadowless)) return
    grant(ctx, content, target, shadowless)
    gainShadows(ctx, content, ctx.parent.pet, 1)
  }
}

@effect({ id: 'reduce-owner-speed-by-20', sourceKind: 'petMark' })
export class ReduceSpeed {
  @on(T.OnMarkCreated)
  static apply(ctx: Frame<T.OnMarkCreated>) {
    targets.ownerPet.apply(ops.addAttributeModifier('spe', 'delta', -20))(ctx)
  }
}

@effect({ id: 'spend-shadow-to-boost-damage-half', sourceKind: 'skill' })
export class BoostDamage {
  @on(T.OnBeforeCalculateDamage)
  static apply(ctx: Frame<T.OnBeforeCalculateDamage>, content: EffectModuleContext) {
    if (!conditions.selfUsesSkill(ctx) || ctx.parent.origin.trigger === 'effect') return
    const pet = ctx.read(targets.damageOriginPet.first())
    const reserve = pet && markOn(pet, content.id('mark_yingzi'))
    if (reserve) ops.payDamageStacks(1, undefined, { percent: 50, delta: 0 })(ctx, [reserve])
  }
}

@effect({ id: 'gain-one-shadow-20-percent', sourceKind: 'skill' })
export class ChanceOfShadow {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && conditions.chance(20)(ctx)) gainShadows(ctx, content, ctx.parent.pet, 1)
  }
}

@effect({ id: 'spend-two-shadows-to-confine', sourceKind: 'skill' })
export class Confine {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    const target = ctx.parent.actualTarget
    if (conditions.selfUsesSkill(ctx) && target && spend(ctx, content, ctx.parent.pet, 2))
      grant(ctx, content, target, 'mark_jingu')
  }
}

@effect({ id: 'spend-shadow-to-grant-substitute', sourceKind: 'skill' })
export class GrantSubstitute {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    const pet = ctx.parent.pet
    if (conditions.selfUsesSkill(ctx) && spend(ctx, content, pet, 1))
      grant(ctx, content, pet, content.id('mark_yingzitishen'))
  }
}

@effect({ id: 'halve-next-incoming-damage', sourceKind: 'petMark' })
export class HalveIncomingDamage {
  @on(T.OnDamageReplacement)
  static apply(ctx: Frame<T.OnDamageReplacement>) {
    if (conditions.selfBeDamaged(ctx)) ops.preventDamageFraction(0.5, 1)(ctx, [ctx.parent])
  }
}

@effect({ id: 'spend-shadow-to-copy-boost-from-shadowless', sourceKind: 'skill' })
export class CopyBoost {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>, content: EffectModuleContext) {
    const target = ctx.parent.actualTarget
    if (!conditions.selfUsesSkill(ctx) || !target || !markOn(target, content.id('mark_wuying'))) return
    const stats = ['atk', 'def', 'spa', 'spd', 'spe'] as const
    const candidates = stats.flatMap(stat => {
      const boost = markOn(target, 'stat_stage_' + stat + '_up')
      return boost ? [{ stat, levels: boost.stack }] : []
    })
    if (!candidates.length || !spend(ctx, content, ctx.parent.pet, 1)) return
    const chosen = candidates[ctx.read(values.randomInt(0, candidates.length - 1))]
    ops.changeStatStage(chosen.stat, stageDelta(chosen.levels))(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'spend-shadow-for-50-power', sourceKind: 'skill' })
export class AddPower {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && spend(ctx, content, ctx.parent.pet, 1))
      ops.addPower(50)(ctx, [ctx.parent])
  }
}

@effect({ id: 'gain-one-shadow-on-two-strikes', sourceKind: 'skill' })
export class GainShadowOnTwoStrikes {
  @on(T.BeforeMultiHit)
  static apply(ctx: Frame<T.BeforeMultiHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && ctx.parent.multihitResult === 2)
      gainShadows(ctx, content, ctx.parent.pet, 1)
  }
}

@effect({ id: 'gain-one-to-three-shadows', sourceKind: 'skill' })
export class GatherShadows {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx)) gainShadows(ctx, content, ctx.parent.pet, ctx.read(values.randomInt(1, 3)))
  }
}

@effect({ id: 'spend-two-shadows-for-critical', sourceKind: 'skill' })
export class BuyCritical {
  @on(T.AfterUseSkillCheck)
  static apply(ctx: Frame<T.AfterUseSkillCheck>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && spend(ctx, content, ctx.parent.pet, 2))
      ops.setSureCrit(1)(ctx, [ctx.parent])
  }
}

@effect({ id: 'spend-six-shadows-for-quadruple-power-and-sure-hit', sourceKind: 'skill' })
export class BuySureHitAndQuadruplePower {
  @on(T.AfterUseSkillCheck)
  static apply(ctx: Frame<T.AfterUseSkillCheck>, content: EffectModuleContext) {
    if (!conditions.selfUsesSkill(ctx) || !spend(ctx, content, ctx.parent.pet, 6)) return
    ops.setSureHit(1)(ctx, [ctx.parent])
    ops.amplifyPower(4)(ctx, [ctx.parent])
  }
}
