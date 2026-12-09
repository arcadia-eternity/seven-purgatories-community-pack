import {
  conditions,
  effect,
  EffectTrigger as T,
  on,
  ops,
  targets,
  values,
  type baseMarkId,
  type EffectModuleContext,
  type NativeEffectContext as Frame,
  type Pet,
} from '@arcadia-eternity/content-sdk'

const stats = ['atk', 'def', 'spa', 'spd', 'spe'] as const

function weakeningStages(pet: Pet | undefined) {
  let total = 0
  for (const mark of pet?.marks ?? []) {
    if (
      mark.isActive && !mark.isSuppressed &&
      mark.baseId.startsWith('stat_stage_') && mark.baseId.endsWith('_down')
    ) total += mark.stack
  }
  return total
}

function markById(content: EffectModuleContext, id: string) {
  const mark = content.marks.get(id as baseMarkId)
  if (!mark) throw new Error('Missing mark: ' + id)
  return mark
}

@effect({ id: 'add-40-power-against-weakened-target', sourceKind: 'skill' })
export class PowerAgainstWeakening {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>) {
    if (conditions.selfUsesSkill(ctx) && weakeningStages(ctx.parent.actualTarget) > 0)
      ops.addPower(40)(ctx, [ctx.parent])
  }
}

@effect({ id: 'add-30-direct-damage-against-weakened-target', sourceKind: 'skill' })
export class DamageAgainstWeakening {
  @on(T.OnBeforeCalculateDamage)
  static apply(ctx: Frame<T.OnBeforeCalculateDamage>) {
    if (conditions.selfUsesSkill(ctx) && ctx.parent.origin.trigger !== 'effect' && weakeningStages(ctx.parent.target) > 0)
      ops.modifyDamage({ percent: 0, delta: 30 })(ctx, [ctx.parent])
  }
}

@effect({ id: 'raise-attack-if-opponent-weakened', sourceKind: 'skill' })
export class RaiseAttackIfOpponentWeakened {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>) {
    if (conditions.selfUsesSkill(ctx) && weakeningStages(ctx.read(targets.opponentActive.first())) > 0)
      ops.changeStatStage('atk', 1)(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'lower-two-distinct-target-stats', sourceKind: 'skill' })
export class LowerTwoStats {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>) {
    const target = ctx.parent.actualTarget
    if (!conditions.selfUsesSkill(ctx) || !target) return
    const pool = [...stats]
    for (let draw = 0; draw < 2; draw++) {
      const index = ctx.read(values.randomInt(0, pool.length - 1))
      const [stat] = pool.splice(index, 1)
      ops.changeStatStage(stat, -1)(ctx, [target])
    }
  }
}

@effect({ id: 'inflict-strong-bleeding-except-on-normal', sourceKind: 'skill' })
export class InflictStrongBleedingExceptOnNormal {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    const target = ctx.parent.actualTarget
    if (conditions.selfUsesSkill(ctx) && target && target.element !== 'Normal')
      ops.addMark(markById(content, 'mark_qiangliliuxie'))(ctx, [target])
  }
}

@effect({ id: 'grant-quarter-recovery-next-round', sourceKind: 'skill' })
export class GrantQuarterRecovery {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx))
      ops.addMark(markById(content, content.id('mark_huifu_1_4')))(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'heal-quarter-max-hp-on-expiry', sourceKind: 'petMark' })
export class HealQuarterOnExpiry {
  @on(T.OnMarkDurationEnd)
  static apply(ctx: Frame<T.OnMarkDurationEnd>) {
    const pet = ctx.read(targets.ownerPet.first())
    if (pet) ops.heal(Math.floor(pet.stat.maxHp / 4))(ctx, [pet])
  }
}

@effect({ id: 'inflict-fear-prelude', sourceKind: 'skill' })
export class InflictFearPrelude {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    const target = ctx.parent.actualTarget
    if (conditions.selfUsesSkill(ctx) && target)
      ops.addMark(markById(content, content.id('mark_kongjuqianzou')))(ctx, [target])
  }
}

@effect({ id: 'inflict-fear-on-expiry', sourceKind: 'petMark' })
export class InflictFearOnExpiry {
  @on(T.OnMarkDurationEnd)
  static apply(ctx: Frame<T.OnMarkDurationEnd>, content: EffectModuleContext) {
    const pet = ctx.read(targets.ownerPet.first())
    if (pet) ops.addMark(markById(content, 'mark_kongju'))(ctx, [pet])
  }
}

@effect({ id: 'double-power-at-five-target-weakening-stages', sourceKind: 'skill' })
export class DoublePowerAtFiveWeakeningStages {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>) {
    if (conditions.selfUsesSkill(ctx) && weakeningStages(ctx.parent.actualTarget) > 4)
      ops.amplifyPower(2)(ctx, [ctx.parent])
  }
}

@effect({ id: 'heal-30-on-attack-against-weakened-target', sourceKind: 'petMark' })
export class HealOnAttackAgainstWeakenedTarget {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>) {
    const hit = ctx.parent
    if (conditions.ownerUsesSkill(ctx) && hit.category !== 'Status' && hit.currentHitCount === 1 && weakeningStages(hit.actualTarget) > 0)
      ops.heal(30)(ctx, [hit.pet])
  }
}

@effect({ id: 'lower-random-opposing-stat-on-defeat', sourceKind: 'petMark' })
export class LowerRandomOpposingStatOnDefeat {
  @on(T.OnDefeat)
  static apply(ctx: Frame<T.OnDefeat>) {
    if (ctx.read(targets.ownerPet.first()) !== ctx.parent.target) return
    const opponent = ctx.read(targets.opponentActive.first())
    if (opponent) ops.changeStatStage(stats[ctx.read(values.randomInt(0, stats.length - 1))], -1)(ctx, [opponent])
  }
}
