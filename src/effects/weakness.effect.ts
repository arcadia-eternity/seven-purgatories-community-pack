import { combatStats, drops } from './stat-stages'
import {
  conditions,
  effect,
  EffectTrigger as T,
  ops,
  targets,
  values,
  type baseMarkId,
  type EffectModuleContext,
  type Pet,
  defineCodeEffect,
  contexts,
  numberParam,
} from '@arcadia-eternity/content-sdk'

function weakeningStages(pet: Pet | undefined) {
  let total = 0
  for (const mark of pet?.marks ?? []) {
    if (mark.isActive && !mark.isSuppressed && mark.baseId.startsWith('stat_stage_') && mark.baseId.endsWith('_down'))
      total += mark.stack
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
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('add-40-power-against-weakened-target'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      markRelations: [{ operation: 'check', target: 'skillTarget', markId: drops }],
      when: ctx => Boolean(conditions.selfUsesSkill(ctx) && weakeningStages(ctx.parent.actualTarget) > 0),
      apply: contexts.skillUse.apply(ops.addPower(40)),
    })
  }
}

@effect({ id: 'add-30-direct-damage-against-weakened-target', sourceKind: 'skill' })
export class DamageAgainstWeakening {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('add-30-direct-damage-against-weakened-target'),
      sourceKind: 'skill',
      triggers: [T.OnBeforeCalculateDamage],
      markRelations: [{ operation: 'check', target: 'skillTarget', markId: drops }],
      when: ctx =>
        Boolean(
          conditions.selfUsesSkill(ctx) &&
          ctx.parent.origin.trigger !== 'effect' &&
          weakeningStages(ctx.parent.target) > 0,
        ),
      apply: contexts.damage.apply(ops.modifyDamage({ percent: 0, delta: 30 })),
    })
  }
}

@effect({ id: 'raise-attack-if-opponent-weakened', sourceKind: 'skill' })
export class RaiseAttackIfOpponentWeakened {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('raise-attack-if-opponent-weakened'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      markRelations: [{ operation: 'check', target: 'opponent', markId: drops }],
      when: ctx =>
        Boolean(conditions.selfUsesSkill(ctx) && weakeningStages(ctx.read(targets.opponentActive.first())) > 0),
      apply: targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
    })
  }
}

@effect({ id: 'lower-two-distinct-target-stats', sourceKind: 'skill' })
export class LowerTwoStats {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('lower-two-distinct-target-stats'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      operations: combatStats.map(
        stat => ({ operation: 'changeStatStage', target: 'skillTarget', stat, direction: 'down' }) as const,
      ),
      apply(ctx) {
        const target = ctx.parent.actualTarget
        if (!conditions.selfUsesSkill(ctx) || !target) return
        const pool = [...combatStats]
        for (let draw = 0; draw < 2; draw++) {
          const index = ctx.read(values.randomInt(0, pool.length - 1))
          const [stat] = pool.splice(index, 1)
          ops.changeStatStage(stat, -1)(ctx, [target])
        }
      },
    })
  }
}

@effect({ id: 'inflict-strong-bleeding-except-on-normal', sourceKind: 'skill' })
export class InflictStrongBleedingExceptOnNormal {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('inflict-strong-bleeding-except-on-normal'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: ctx =>
        conditions.selfUsesSkill(ctx) &&
        ctx.parent.actualTarget !== undefined &&
        ctx.parent.actualTarget.element !== 'Normal',
      apply: targets.skillTarget.apply(ops.addMark(markById(content, 'mark_qiangliliuxie'))),
    })
  }
}

@effect({ id: 'grant-quarter-recovery-next-round', sourceKind: 'skill' })
export class GrantQuarterRecovery {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('grant-quarter-recovery-next-round'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: conditions.selfUsesSkill,
      apply: targets.ownerPet.apply(ops.addMark(markById(content, content.id('mark_huifu_1_4')))),
    })
  }
}

@effect({ id: 'heal-quarter-max-hp-on-expiry', sourceKind: 'petMark' })
export class HealQuarterOnExpiry {
  static create(content: EffectModuleContext) {
    const healMaxHpPercent = numberParam({ default: 25, role: 'healMaxHpPercent' })
    return defineCodeEffect({
      parameters: { healMaxHpPercent },
      id: content.id('heal-quarter-max-hp-on-expiry'),
      sourceKind: 'petMark',
      triggers: [T.OnMarkDurationEnd],
      operations: [{ operation: 'healByMaxHp', target: 'self', parameters: { healMaxHpPercent } }],
      apply(ctx) {
        const pet = ctx.read(targets.ownerPet.first())
        if (pet) ops.healByMaxHp(healMaxHpPercent)(ctx, [pet])
      },
    })
  }
}

@effect({ id: 'inflict-fear-prelude', sourceKind: 'skill' })
export class InflictFearPrelude {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('inflict-fear-prelude'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: conditions.selfUsesSkill,
      apply: targets.skillTarget.apply(ops.addMark(markById(content, content.id('mark_kongjuqianzou')))),
    })
  }
}

@effect({ id: 'inflict-fear-on-expiry', sourceKind: 'petMark' })
export class InflictFearOnExpiry {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('inflict-fear-on-expiry'),
      sourceKind: 'petMark',
      triggers: [T.OnMarkDurationEnd],
      operations: [{ operation: 'addMark', target: 'self' }],
      markRelations: [{ operation: 'add', target: 'self', markId: 'mark_kongju' }],
      apply(ctx) {
        const pet = ctx.read(targets.ownerPet.first())
        if (pet) ops.addMark(markById(content, 'mark_kongju'))(ctx, [pet])
      },
    })
  }
}

@effect({ id: 'double-power-at-five-target-weakening-stages', sourceKind: 'skill' })
export class DoublePowerAtFiveWeakeningStages {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('double-power-at-five-target-weakening-stages'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      markRelations: [{ operation: 'check', target: 'skillTarget', markId: drops }],
      when: ctx => Boolean(conditions.selfUsesSkill(ctx) && weakeningStages(ctx.parent.actualTarget) > 4),
      apply: contexts.skillUse.apply(ops.amplifyPower(2)),
    })
  }
}

@effect({ id: 'heal-30-on-attack-against-weakened-target', sourceKind: 'petMark' })
export class HealOnAttackAgainstWeakenedTarget {
  static create(content: EffectModuleContext) {
    const healAmount = numberParam({ default: 30, role: 'heal' })
    return defineCodeEffect({
      id: content.id('heal-30-on-attack-against-weakened-target'),
      sourceKind: 'petMark',
      triggers: [T.OnHit],
      markRelations: [{ operation: 'check', target: 'skillTarget', markId: drops }],
      parameters: { healAmount },
      operations: [{ operation: 'heal', target: 'self', parameters: { heal: healAmount } }],
      apply(ctx) {
        const hit = ctx.parent
        if (
          conditions.ownerUsesSkill(ctx) &&
          hit.category !== 'Status' &&
          hit.landedHitCount === 1 &&
          weakeningStages(hit.actualTarget) > 0
        )
          ops.heal(healAmount)(ctx, [hit.pet])
      },
    })
  }
}

@effect({ id: 'lower-random-opposing-stat-on-defeat', sourceKind: 'petMark' })
export class LowerRandomOpposingStatOnDefeat {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('lower-random-opposing-stat-on-defeat'),
      sourceKind: 'petMark',
      triggers: [T.OnDefeat],
      operations: combatStats.map(
        stat => ({ operation: 'changeStatStage', target: 'opponent', stat, direction: 'down' }) as const,
      ),
      apply(ctx) {
        if (ctx.read(targets.ownerPet.first()) !== ctx.parent.target) return
        const opponent = ctx.read(targets.opponentActive.first())
        if (opponent)
          ops.changeStatStage(combatStats[ctx.read(values.randomInt(0, combatStats.length - 1))], -1)(ctx, [opponent])
      },
    })
  }
}
