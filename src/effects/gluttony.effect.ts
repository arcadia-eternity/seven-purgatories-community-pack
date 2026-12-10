import {
  conditions,
  defineEffectState,
  effect,
  EffectTrigger as T,
  on,
  ops,
  targets,
  values,
  type baseMarkId,
  type EffectModuleContext,
  type NativeEffectContext as Frame,
} from '@arcadia-eternity/content-sdk'

function getMark(content: EffectModuleContext, id: string) {
  const mark = content.marks.get(id as baseMarkId)
  if (!mark) throw new Error('Missing mark ' + id)
  return mark
}

function addHealthBonus(ctx: Frame<T.OnBeforeCalculateDamage>, percent: number) {
  if (!conditions.selfUsesSkill(ctx) || ctx.parent.origin.trigger === 'effect') return
  const actor = ctx.read(targets.damageOriginPet.first())
  if (actor) {
    const bonus = Math.min(115, Math.floor(actor.stat.maxHp * percent / 100))
    ops.modifyDamage({ percent: 0, delta: bonus })(ctx, [ctx.parent])
  }
}

@effect({ id: 'add-thirteen-percent-max-hp-damage-capped-at-115', sourceKind: 'skill' })
export class AddThirteenPercentHpDamage {
  @on(T.OnBeforeCalculateDamage)
  static apply(ctx: Frame<T.OnBeforeCalculateDamage>) {
    addHealthBonus(ctx, 13)
  }
}

@effect({ id: 'add-nine-percent-max-hp-damage-capped-at-115', sourceKind: 'skill' })
export class AddNinePercentHpDamage {
  @on(T.OnBeforeCalculateDamage)
  static apply(ctx: Frame<T.OnBeforeCalculateDamage>) {
    addHealthBonus(ctx, 9)
  }
}

const consecutiveAttempts = defineEffectState({
  id: 'seven-purgatories-community:hook-consecutive-attempts',
  type: 'number',
  default: 0,
})

@effect({ id: 'fear-after-three-consecutive-attempts', sourceKind: 'skill' })
export class FearAfterThreeAttempts {
  @on(T.OnSkillAttempt)
  static count(ctx: Frame<T.OnSkillAttempt>) {
    if (!conditions.ownerUsesSkill(ctx)) return
    const count = conditions.selfUsesSkill(ctx) ? ctx.getEffectState(consecutiveAttempts) + 1 : 0
    ctx.ops.setEffectState(consecutiveAttempts, count)
  }

  @on(T.OnSwitchOut)
  static reset(ctx: Frame<T.OnSwitchOut>) {
    if (ctx.parent.switchOutPet === ctx.read(targets.ownerPet.first())) ctx.ops.setEffectState(consecutiveAttempts, 0)
  }

  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    const target = ctx.parent.actualTarget
    if (target && conditions.selfUsesSkill(ctx) && ctx.getEffectState(consecutiveAttempts) >= 3)
      ops.addMark(getMark(content, 'mark_haipa'))(ctx, [target])
  }
}

@effect({ id: 'pay-50-hp-for-100-damage', sourceKind: 'skill' })
export class PayHpForDamage {
  @on(T.AfterUseSkillCheck)
  static pay(ctx: Frame<T.AfterUseSkillCheck>) {
    if (conditions.selfUsesSkill(ctx))
      targets.ownerPet.apply(ops.dealDamage(50, { policy: { skillModifiers: true } }))(ctx)
  }

  @on(T.OnBeforeCalculateDamage)
  static apply(ctx: Frame<T.OnBeforeCalculateDamage>) {
    if (!conditions.selfUsesSkill(ctx) || ctx.parent.origin.trigger === 'effect') return
    const pet = ctx.read(targets.damageOriginPet.first())
    if (pet) {
      ops.modifyDamage({ percent: 0, delta: 100 })(ctx, [ctx.parent])
    }
  }
}

@effect({ id: 'heal-quarter-max-hp-on-knockout', sourceKind: 'skill' })
export class HealQuarterOnKnockout {
  @on(T.OnDefeat)
  static apply(ctx: Frame<T.OnDefeat>) {
    const pet = ctx.parent.killer
    if (pet && ctx.parent.target !== pet && conditions.selfUsesSkill(ctx))
      ops.heal(Math.floor(pet.stat.maxHp / 4))(ctx, [pet])
  }
}

function smallStrike(ctx: Frame<T.OnDamage>) {
  const loss = ctx.parent.result?.hpLoss
  return loss !== undefined && loss > 0 && loss < 100 && ctx.parent.origin.trigger !== 'effect' &&
    conditions.selfUsesSkill(ctx) && conditions.damageTargetBelongsToOtherPlayer(ctx)
}

@effect({ id: 'heal-nine-percent-current-hp-on-hit-below-100', sourceKind: 'petMark' })
export class HealOnSmallStrike {
  @on(T.OnDamage)
  static apply(ctx: Frame<T.OnDamage>) {
    const pet = ctx.read(targets.ownerPet.first())
    if (pet && smallStrike(ctx)) ops.heal(Math.floor(pet.currentHp * 9 / 100))(ctx, [pet])
  }
}

@effect({ id: 'apply-vulnerability-on-hit-below-100', sourceKind: 'skill' })
export class VulnerabilityOnSmallStrike {
  @on(T.OnDamage)
  static apply(ctx: Frame<T.OnDamage>, content: EffectModuleContext) {
    if (smallStrike(ctx))
      ops.addMark(getMark(content, content.id('mark_yishang_sanhuihe')))(ctx, [ctx.parent.target])
  }
}

@effect({ id: 'increase-damage-half-on-counting-rounds', sourceKind: 'petMark' })
export class IncreaseDamageHalf {
  @on(T.OnBeforeCalculateDamage)
  static apply(ctx: Frame<T.OnBeforeCalculateDamage>) {
    if (conditions.selfBeDamaged(ctx) && conditions.markInCountingRound(ctx))
      ops.modifyDamage({ percent: 50, delta: 0 })(ctx, [ctx.parent])
  }
}

@effect({ id: 'fear-at-35-percent-or-lower-defense', sourceKind: 'skill' })
export class FearOrLowerDefense {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>, content: EffectModuleContext) {
    const target = ctx.parent.actualTarget
    if (!target || !conditions.selfUsesSkill(ctx)) return
    if (conditions.chance(35)(ctx))
      ops.addMark(getMark(content, 'mark_kongju'))(ctx, [target])
    if (!target.marks.some(m => m.baseId === 'mark_kongju' && m.isActive && !m.isSuppressed))
      ops.changeStatStage('def', -1)(ctx, [target])
  }
}

@effect({ id: 'add-50-power-after-opponent-acts', sourceKind: 'skill' })
export class PowerAfterOpponentActs {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>) {
    if (conditions.selfUsesSkill(ctx) && conditions.lastSkillThisTurn(ctx) && !conditions.firstSkillThisTurn(ctx))
      ops.addPower(50)(ctx, [ctx.parent])
  }
}

@effect({ id: 'grant-rage-on-cast-mark', sourceKind: 'skill' })
export class GrantRageOnCast {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx)) ops.addMark(getMark(content, content.id('mark_shixiongzhen')))(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'gain-15-rage-when-using-a-skill', sourceKind: 'petMark' })
export class RestoreRageOnCast {
  @on(T.AfterUseSkillCheck)
  static apply(ctx: Frame<T.AfterUseSkillCheck>) {
    if (conditions.ownerUsesSkill(ctx) && conditions.markInCountingRound(ctx)) ops.addRage(15)(ctx, [ctx.parent.origin])
  }
}

@effect({ id: 'raise-defense-at-50-percent', sourceKind: 'skill' })
export class RaiseDefenseAtHalfChance {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>) {
    if (conditions.selfUsesSkill(ctx) && conditions.chance(50)(ctx)) ops.changeStatStage('def', 1)(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'clear-one-boost-and-gain-one-stage-at-50-percent', sourceKind: 'skill' })
export class ConsumeOneBoost {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>) {
    const target = ctx.parent.actualTarget
    if (!target || !conditions.selfUsesSkill(ctx)) return
    const stats = (['atk', 'def', 'spa', 'spd', 'spe'] as const).filter(stat =>
      target.marks.some(m => m.isActive && !m.isSuppressed && m.baseId === 'stat_stage_' + stat + '_up'))
    if (!stats.length || !conditions.chance(50)(ctx)) return
    const stat = stats[ctx.read(values.randomInt(0, stats.length - 1))]!
    ops.clearStatStages({ stats: [stat], strategy: 'positive' })(ctx, [target])
    ops.changeStatStage(stat, 1)(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'clear-status-on-food-skill', sourceKind: 'petMark' })
export class CleanseStatusOnFoodSkill {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>) {
    if (conditions.ownerUsesSkill(ctx) && ctx.parent.skill.tags.includes('food'))
      targets.ownerMarks.where(m => m.tags.includes('status')).apply(ops.removeMark())(ctx)
  }
}
