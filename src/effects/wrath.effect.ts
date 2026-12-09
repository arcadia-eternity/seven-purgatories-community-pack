import {
  conditions,
  contexts,
  effect,
  on,
  ops,
  targets,
  EffectTrigger as T,
  type EffectModuleContext,
  type NativeEffectContext as Frame,
  type Pet,
  type baseMarkId,
} from '@arcadia-eternity/content-sdk'

function hasMark(pet: Pet, id: string) {
  return pet.marks.some(mark => mark.baseId === id && mark.isActive && !mark.isSuppressed)
}

@effect({ id: 'grant-wrathful-gaze', sourceKind: 'skill' })
export class GrantWrathfulGaze {
  @on(T.OnHit)
  static grant(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (!conditions.selfUsesSkill(ctx)) return
    const mark = content.marks.get(content.id('mark_nutong') as baseMarkId)
    if (!mark) throw new Error('Missing 怒瞳 mark')
    ops.addMark(mark)(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'gain-tenth-damage-taken-as-rage', sourceKind: 'petMark' })
export class GainRageFromDamageTaken {
  @on(T.OnDamage)
  static gain(ctx: Frame<T.OnDamage>) {
    if (conditions.selfBeDamaged(ctx))
      ops.addRage(Math.floor((ctx.parent.result?.hpLoss ?? 0) / 10))(ctx, [ctx.parent.target])
  }
}

@effect({ id: 'gain-10-rage-on-opposing-status-skill', sourceKind: 'petMark' })
export class GainRageOnOpposingStatus {
  @on(T.AfterUseSkillCheck)
  static gain(ctx: Frame<T.AfterUseSkillCheck>) {
    if (!conditions.ownerIsActive(ctx) || ctx.parent.category !== 'Status') return
    if (ctx.parent.origin === ctx.read(targets.opponentPlayer.first()))
      targets.ownerPet.apply(ops.addRage(10))(ctx)
  }
}

@effect({ id: 'add-half-current-rage-as-power', sourceKind: 'skill' })
export class HalfRagePower {
  @on(T.BeforeHit)
  static boost(ctx: Frame<T.BeforeHit>) {
    if (conditions.selfUsesSkill(ctx)) ops.addPower(Math.floor(ctx.parent.origin.currentRage / 2))(ctx, [ctx.parent])
  }
}

@effect({ id: 'add-current-rage-as-power', sourceKind: 'skill' })
export class RagePower {
  @on(T.BeforeHit)
  static boost(ctx: Frame<T.BeforeHit>) {
    if (conditions.selfUsesSkill(ctx)) ops.addPower(ctx.parent.origin.currentRage)(ctx, [ctx.parent])
  }
}

@effect({ id: 'add-current-rage-as-fixed-damage', sourceKind: 'skill' })
export class RageBonusDamage {
  @on(T.OnBeforeCalculateDamage)
  static boost(ctx: Frame<T.OnBeforeCalculateDamage>) {
    if (!conditions.selfUsesSkill(ctx) || ctx.parent.origin.trigger === 'effect') return
    const cast = contexts.nearestSkillUse(ctx)
    if (cast) ops.modifyDamage({ percent: 0, delta: cast.origin.currentRage })(ctx, [ctx.parent])
  }
}

@effect({ id: 'gain-quarter-damage-as-rage-with-wrathful-gaze', sourceKind: 'skill' })
export class GainRageFromDamageDealt {
  @on(T.OnDamage)
  static gain(ctx: Frame<T.OnDamage>, content: EffectModuleContext) {
    if (!conditions.selfUsesSkill(ctx) || ctx.parent.origin.trigger === 'effect') return
    const cast = contexts.nearestSkillUse(ctx)
    if (cast && hasMark(cast.pet, content.id('mark_nutong')))
      ops.addRage(Math.floor((ctx.parent.result?.hpLoss ?? 0) / 4))(ctx, [cast.origin])
  }
}

@effect({ id: 'drain-20-rage-and-heal-quarter-if-target-has-40', sourceKind: 'skill' })
export class DrainRageAndHeal {
  @on(T.OnHit)
  static drain(ctx: Frame<T.OnHit>) {
    const target = ctx.parent.actualTarget?.owner
    if (!conditions.selfUsesSkill(ctx) || !target || target.currentRage < 40) return
    const before = target.currentRage
    ops.reduceRage(20)(ctx, [target])
    ops.addRage(Math.max(0, before - target.currentRage))(ctx, [ctx.parent.origin])
    ops.heal(Math.floor(ctx.parent.pet.stat.maxHp / 4))(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'raise-special-defense-with-wrathful-gaze', sourceKind: 'skill' })
export class RaiseSpecialDefenseWithGaze {
  @on(T.BeforeHit)
  static boost(ctx: Frame<T.BeforeHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && hasMark(ctx.parent.pet, content.id('mark_nutong')))
      ops.changeStatStage('spd', 1)(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'gain-35-rage-half-chance', sourceKind: 'skill' })
export class GainRageHalfChance {
  @on(T.OnHit)
  static gain(ctx: Frame<T.OnHit>) {
    if (conditions.selfUsesSkill(ctx) && conditions.chance(50)(ctx)) ops.addRage(35)(ctx, [ctx.parent.origin])
  }
}

@effect({ id: 'gain-half-current-rage-crit-with-wrathful-gaze', sourceKind: 'skill' })
export class GazeRageCrit {
  @on(T.AfterUseSkillCheck)
  static boost(ctx: Frame<T.AfterUseSkillCheck>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && hasMark(ctx.parent.pet, content.id('mark_nutong')))
      ops.addCritRate(ctx.parent.origin.currentRage / 2)(ctx, [ctx.parent])
  }
}

@effect({ id: 'extra-strike-at-rage-chance-with-wrathful-gaze', sourceKind: 'skill' })
export class GazeRageExtraHit {
  @on(T.BeforeMultiHit)
  static boost(ctx: Frame<T.BeforeMultiHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && hasMark(ctx.parent.pet, content.id('mark_nutong')) &&
      conditions.chance(ctx.parent.origin.currentRage)(ctx))
      ops.addMultihitResult(1)(ctx, [ctx.parent])
  }
}

@effect({ id: 'spend-defensive-boosts-to-fill-rage', sourceKind: 'skill' })
export class SpendDefensiveBoosts {
  @on(T.BeforeHit)
  static spend(ctx: Frame<T.BeforeHit>, content: EffectModuleContext) {
    if (!conditions.selfUsesSkill(ctx)) return
    const pet = ctx.parent.pet
    const boosted = (['def', 'spd'] as const).filter(stat => hasMark(pet, 'stat_stage_' + stat + '_up'))
    if (!boosted.length) return
    if (!(hasMark(pet, content.id('mark_emblem_lizhi')) && conditions.chance(50)(ctx)))
      for (const stat of boosted) ops.changeStatStage(stat, -1)(ctx, [pet])
    ops.addRage(ctx.parent.origin.maxRage - ctx.parent.origin.currentRage)(ctx, [ctx.parent.origin])
  }
}
