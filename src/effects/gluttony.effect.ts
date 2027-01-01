import { combatStats, boosts } from './stat-stages'
import {
  defineCodeEffect,
  numberParam,
  conditions,
  defineEffectState,
  effect,
  EffectTrigger as T,
  ops,
  targets,
  values,
  type baseMarkId,
  type EffectModuleContext,
  type NativeEffectContext as Frame,
  contexts,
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
    const bonus = Math.min(115, Math.floor((actor.stat.maxHp * percent) / 100))
    ops.modifyDamage({ percent: 0, delta: bonus })(ctx, [ctx.parent])
  }
}

@effect({ id: 'add-thirteen-percent-max-hp-damage-capped-at-115', sourceKind: 'skill' })
export class AddThirteenPercentHpDamage {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('add-thirteen-percent-max-hp-damage-capped-at-115'),
      sourceKind: 'skill',
      triggers: [T.OnBeforeCalculateDamage],
      operations: ['modifyDamage'],
      apply(ctx) {
        addHealthBonus(ctx, 13)
      },
    })
  }
}

@effect({ id: 'add-nine-percent-max-hp-damage-capped-at-115', sourceKind: 'skill' })
export class AddNinePercentHpDamage {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('add-nine-percent-max-hp-damage-capped-at-115'),
      sourceKind: 'skill',
      triggers: [T.OnBeforeCalculateDamage],
      operations: ['modifyDamage'],
      apply(ctx) {
        addHealthBonus(ctx, 9)
      },
    })
  }
}

const consecutiveAttempts = defineEffectState({
  id: 'seven-purgatories-community:hook-consecutive-attempts',
  type: 'number',
  default: 0,
})

@effect({ id: 'fear-after-three-consecutive-attempts', sourceKind: 'skill' })
export class FearAfterThreeAttempts {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('fear-after-three-consecutive-attempts'),
      sourceKind: 'skill',
      triggers: [T.OnSkillAttempt, T.OnSwitchOut, T.OnHit],
      operations: [{ operation: 'addMark', target: 'skillTarget' }],
      markRelations: [{ operation: 'add', target: 'skillTarget', markId: 'mark_haipa' }],
      apply(ctx) {
        if (ctx.trigger === T.OnSkillAttempt) return FearAfterThreeAttempts.count(ctx)
        if (ctx.trigger === T.OnSwitchOut) return FearAfterThreeAttempts.reset(ctx)
        if (ctx.trigger === T.OnHit) return FearAfterThreeAttempts.apply(ctx, content)
      },
    })
  }

  static count(ctx: Frame<T.OnSkillAttempt>) {
    if (!conditions.ownerUsesSkill(ctx)) return
    const count = conditions.selfUsesSkill(ctx) ? ctx.getEffectState(consecutiveAttempts) + 1 : 0
    ctx.ops.setEffectState(consecutiveAttempts, count)
  }

  static reset(ctx: Frame<T.OnSwitchOut>) {
    if (ctx.parent.switchOutPet === ctx.read(targets.ownerPet.first())) ctx.ops.setEffectState(consecutiveAttempts, 0)
  }

  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    const target = ctx.parent.actualTarget
    if (target && conditions.selfUsesSkill(ctx) && ctx.getEffectState(consecutiveAttempts) >= 3)
      ops.addMark(getMark(content, 'mark_haipa'))(ctx, [target])
  }
}

@effect({ id: 'pay-50-hp-for-100-damage', sourceKind: 'skill' })
export class PayHpForDamage {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('pay-50-hp-for-100-damage'),
      sourceKind: 'skill',
      triggers: [T.AfterUseSkillCheck, T.OnBeforeCalculateDamage],
      operations: [{ operation: 'dealDamage', target: 'self' }, 'modifyDamage'],
      apply(ctx) {
        if (ctx.trigger === T.AfterUseSkillCheck) return PayHpForDamage.pay(ctx)
        if (ctx.trigger === T.OnBeforeCalculateDamage) return PayHpForDamage.apply(ctx)
      },
    })
  }

  static pay(ctx: Frame<T.AfterUseSkillCheck>) {
    if (conditions.selfUsesSkill(ctx))
      targets.ownerPet.apply(ops.dealDamage(50, { policy: { skillModifiers: true } }))(ctx)
  }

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
  static create(content: EffectModuleContext) {
    const healMaxHpPercent = numberParam({ default: 25, role: 'healMaxHpPercent' })
    return defineCodeEffect({
      parameters: { healMaxHpPercent },
      id: content.id('heal-quarter-max-hp-on-knockout'),
      sourceKind: 'skill',
      triggers: [T.OnDefeat],
      operations: [{ operation: 'healByMaxHp', target: 'self', parameters: { healMaxHpPercent } }],
      apply(ctx) {
        const pet = ctx.parent.killer
        if (pet && ctx.parent.target.owner !== pet.owner && conditions.selfUsesSkill(ctx))
          ops.healByMaxHp(healMaxHpPercent)(ctx, [pet])
      },
    })
  }
}

function smallStrike(ctx: Frame<T.OnDamage>) {
  const damage = ctx.parent.result?.dealtDamage
  return (
    damage !== undefined &&
    damage > 0 &&
    damage < 100 &&
    ctx.parent.origin.trigger !== 'effect' &&
    conditions.selfUsesSkill(ctx) &&
    conditions.damageTargetBelongsToOtherPlayer(ctx)
  )
}

@effect({ id: 'heal-nine-percent-current-hp-on-hit-below-100', sourceKind: 'petMark' })
export class HealOnSmallStrike {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('heal-nine-percent-current-hp-on-hit-below-100'),
      sourceKind: 'petMark',
      triggers: [T.OnDamage],
      operations: [{ operation: 'heal', target: 'self' }],
      apply(ctx) {
        const pet = ctx.read(targets.ownerPet.first())
        if (pet && smallStrike(ctx)) ops.heal(Math.floor((pet.currentHp * 9) / 100))(ctx, [pet])
      },
    })
  }
}

@effect({ id: 'apply-vulnerability-on-hit-below-100', sourceKind: 'skill' })
export class VulnerabilityOnSmallStrike {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('apply-vulnerability-on-hit-below-100'),
      sourceKind: 'skill',
      triggers: [T.OnDamage],
      operations: [{ operation: 'addMark', target: 'skillTarget' }],
      markRelations: [{ operation: 'add', target: 'skillTarget', markId: content.id('mark_yishang_sanhuihe') }],
      apply(ctx) {
        if (smallStrike(ctx))
          ops.addMark(getMark(content, content.id('mark_yishang_sanhuihe')))(ctx, [ctx.parent.target])
      },
    })
  }
}

@effect({ id: 'increase-damage-half-on-counting-rounds', sourceKind: 'petMark' })
export class IncreaseDamageHalf {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('increase-damage-half-on-counting-rounds'),
      sourceKind: 'petMark',
      triggers: [T.OnBeforeCalculateDamage],
      when: ctx => Boolean(conditions.selfBeDamaged(ctx) && conditions.markInCountingRound(ctx)),
      apply: contexts.damage.apply(ops.modifyDamage({ percent: 50, delta: 0 })),
    })
  }
}

@effect({ id: 'fear-at-35-percent-or-lower-defense', sourceKind: 'skill' })
export class FearOrLowerDefense {
  static create(content: EffectModuleContext) {
    const chance = numberParam({ default: 35, role: 'triggerChance', tags: ['skill_effect_probability'] })
    return defineCodeEffect({
      id: content.id('fear-at-35-percent-or-lower-defense'),
      sourceKind: 'skill',
      parameters: { chance },
      triggers: [T.BeforeHit],
      operations: [
        { operation: 'addMark', target: 'skillTarget' },
        { operation: 'changeStatStage', target: 'skillTarget', stat: 'def', direction: 'down' },
      ],
      markRelations: [
        { operation: 'check', target: 'skillTarget', markId: 'mark_kongju' },
        { operation: 'add', target: 'skillTarget', markId: 'mark_kongju', parameters: { probability: chance } },
      ],
      apply(ctx) {
        const target = ctx.parent.actualTarget
        if (!target || !conditions.selfUsesSkill(ctx)) return
        if (conditions.chance(chance)(ctx)) ops.addMark(getMark(content, 'mark_kongju'))(ctx, [target])
        if (!target.marks.some(m => m.baseId === 'mark_kongju' && m.isActive && !m.isSuppressed))
          ops.changeStatStage('def', -1)(ctx, [target])
      },
    })
  }
}

@effect({ id: 'add-50-power-after-opponent-acts', sourceKind: 'skill' })
export class PowerAfterOpponentActs {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('add-50-power-after-opponent-acts'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      when: ctx =>
        Boolean(
          conditions.selfUsesSkill(ctx) && conditions.lastSkillThisTurn(ctx) && !conditions.firstSkillThisTurn(ctx),
        ),
      apply: contexts.skillUse.apply(ops.addPower(50)),
    })
  }
}

@effect({ id: 'grant-rage-on-cast-mark', sourceKind: 'skill' })
export class GrantRageOnCast {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('grant-rage-on-cast-mark'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: conditions.selfUsesSkill,
      apply: targets.ownerPet.apply(ops.addMark(getMark(content, content.id('mark_shixiongzhen')))),
    })
  }
}

@effect({ id: 'gain-15-rage-when-using-a-skill', sourceKind: 'petMark' })
export class RestoreRageOnCast {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('gain-15-rage-when-using-a-skill'),
      sourceKind: 'petMark',
      triggers: [T.AfterUseSkillCheck],
      when: ctx => Boolean(conditions.ownerUsesSkill(ctx) && conditions.markInCountingRound(ctx)),
      apply: targets.ownerPet.apply(ops.addRage(15)),
    })
  }
}

@effect({ id: 'raise-defense-at-50-percent', sourceKind: 'skill' })
export class RaiseDefenseAtHalfChance {
  static create(content: EffectModuleContext) {
    const chance = numberParam({ default: 50, role: 'triggerChance', tags: ['skill_effect_probability'] })
    return defineCodeEffect({
      id: content.id('raise-defense-at-50-percent'),
      sourceKind: 'skill',
      parameters: { chance },
      triggers: [T.BeforeHit],
      operations: [
        {
          operation: 'changeStatStage',
          target: 'self',
          stat: 'def',
          direction: 'up',
          parameters: { triggerChance: chance },
        },
      ],
      apply(ctx) {
        if (conditions.selfUsesSkill(ctx) && conditions.chance(chance)(ctx))
          ops.changeStatStage('def', 1)(ctx, [ctx.parent.pet])
      },
    })
  }
}

@effect({ id: 'clear-one-boost-and-gain-one-stage-at-50-percent', sourceKind: 'skill' })
export class ConsumeOneBoost {
  static create(content: EffectModuleContext) {
    const chance = numberParam({ default: 50, role: 'triggerChance', tags: ['skill_effect_probability'] })
    return defineCodeEffect({
      id: content.id('clear-one-boost-and-gain-one-stage-at-50-percent'),
      sourceKind: 'skill',
      parameters: { chance },
      triggers: [T.BeforeHit],
      markRelations: [{ operation: 'check', target: 'skillTarget', markId: boosts }],
      operations: [
        { operation: 'clearStatStages', target: 'skillTarget' },
        ...combatStats.map(
          stat =>
            ({
              operation: 'changeStatStage',
              target: 'self',
              stat,
              direction: 'up',
              parameters: { triggerChance: chance },
            }) as const,
        ),
      ],
      apply(ctx) {
        const target = ctx.parent.actualTarget
        if (!target || !conditions.selfUsesSkill(ctx)) return
        const stats = combatStats.filter(stat =>
          target.marks.some(m => m.isActive && !m.isSuppressed && m.baseId === 'stat_stage_' + stat + '_up'),
        )
        if (!stats.length || !conditions.chance(chance)(ctx)) return
        const stat = stats[ctx.read(values.randomInt(0, stats.length - 1))]!
        ops.clearStatStages({ stats: [stat], strategy: 'positive' })(ctx, [target])
        ops.changeStatStage(stat, 1)(ctx, [ctx.parent.pet])
      },
    })
  }
}

@effect({ id: 'clear-status-on-food-skill', sourceKind: 'petMark' })
export class CleanseStatusOnFoodSkill {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('clear-status-on-food-skill'),
      sourceKind: 'petMark',
      triggers: [T.OnHit],
      operations: [{ operation: 'removeMark', target: 'self' }],
      markRelations: [{ operation: 'remove', target: 'self', mark: { tag: 'status' } }],
      apply(ctx) {
        if (conditions.ownerUsesSkill(ctx) && ctx.parent.skill.tags.includes('food'))
          targets.ownerMarks.where(m => m.tags.includes('status')).apply(ops.removeMark())(ctx)
      },
    })
  }
}
