import { combatStats, boosts } from './stat-stages'
import {
  defineCodeEffect,
  numberParam,
  conditions,
  defineEffectState,
  effect,
  ops,
  targets,
  values,
  EffectTrigger as T,
  type EffectModuleContext,
  type NativeEffectContext as Frame,
  type Pet,
  type baseMarkId,
  contexts,
} from '@arcadia-eternity/content-sdk'

const randomCombatStat = values.randomInt(0, combatStats.length - 1)

function positiveStages(pet: Pet) {
  return pet.marks.reduce(
    (total, mark) =>
      mark.isActive && !mark.isSuppressed && mark.baseId.startsWith('stat_stage_') && mark.baseId.endsWith('_up')
        ? total + mark.stack
        : total,
    0,
  )
}

function holds(pet: Pet | undefined, id: string) {
  return pet?.marks.some(mark => mark.isActive && !mark.isSuppressed && mark.baseId === id) ?? false
}

function addToTarget(ctx: Frame<T.OnHit>, content: EffectModuleContext, id: string) {
  if (!conditions.selfUsesSkill(ctx) || !ctx.parent.actualTarget) return
  const mark = content.marks.get(id as baseMarkId)
  if (!mark) throw new Error('Unknown mark ' + id)
  ops.addMark(mark)(ctx, [ctx.parent.actualTarget])
}

function requireMark(content: EffectModuleContext, id: string) {
  const mark = content.marks.get(id as baseMarkId)
  if (!mark) throw new Error('Missing mark ' + id)
  return mark
}

@effect({ id: 'inflict-demon-hunting-seal', sourceKind: 'skill' })
export class InflictDemonHuntingSeal {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('inflict-demon-hunting-seal'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: conditions.selfUsesSkill,
      apply: targets.skillTarget.apply(ops.addMark(requireMark(content, content.id('mark_liemoxueyin')))),
    })
  }
}

@effect({ id: 'boost-damage-half-against-sealed-target', sourceKind: 'skill' })
export class BoostDamageAgainstSealedTarget {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('boost-damage-half-against-sealed-target'),
      sourceKind: 'skill',
      triggers: [T.OnBeforeCalculateDamage],
      markRelations: [{ operation: 'check', target: 'skillTarget', markId: content.id('mark_liemoxueyin') }],
      when: ctx =>
        Boolean(
          conditions.selfUsesSkill(ctx) &&
          ctx.parent.origin.trigger !== 'effect' &&
          holds(ctx.parent.target, content.id('mark_liemoxueyin')),
        ),
      apply: contexts.damage.apply(ops.modifyDamage({ percent: 50, delta: 0 })),
    })
  }
}

@effect({ id: 'sure-hit-against-sealed-target', sourceKind: 'skill' })
export class SureHitAgainstSealedTarget {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('sure-hit-against-sealed-target'),
      sourceKind: 'skill',
      triggers: [T.AfterUseSkillCheck],
      markRelations: [{ operation: 'check', target: 'skillTarget', markId: content.id('mark_liemoxueyin') }],
      when: ctx =>
        Boolean(conditions.selfUsesSkill(ctx) && holds(ctx.parent.actualTarget, content.id('mark_liemoxueyin'))),
      apply: contexts.skillUse.apply(ops.setSureHit(1)),
    })
  }
}

@effect({ id: 'inflict-shadow-parasite', sourceKind: 'skill' })
export class InflictShadowParasite {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('inflict-shadow-parasite'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: conditions.selfUsesSkill,
      apply: targets.skillTarget.apply(ops.addMark(requireMark(content, content.id('mark_anyingjisheng')))),
    })
  }
}

@effect({ id: 'prevent-owner-healing', sourceKind: 'petMark' })
export class PreventOwnerHealing {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('prevent-owner-healing'),
      sourceKind: 'petMark',
      triggers: [T.OnBeforeHeal],
      operations: ['disableContext'],
      apply(ctx) {
        if (conditions.selfBeHealed(ctx)) ops.disableContext()(ctx, [ctx.parent])
      },
    })
  }
}

@effect({ id: 'fear-ten-percent-plus-emblem', sourceKind: 'skill' })
export class FearWithEmblemBonus {
  static create(content: EffectModuleContext) {
    const base = numberParam({ default: 10, markId: 'mark_kongju', tags: ['skill_effect_probability'] })
    const boosted = numberParam({ default: 20, markId: 'mark_kongju', tags: ['skill_effect_probability'] })
    return defineCodeEffect({
      id: content.id('fear-ten-percent-plus-emblem'),
      sourceKind: 'skill',
      parameters: { base, boosted },
      triggers: [T.OnHit],
      operations: [
        { operation: 'addMark', target: 'skillTarget', parameters: { triggerChance: base } },
        { operation: 'addMark', target: 'skillTarget', parameters: { triggerChance: boosted } },
      ],
      markRelations: [
        { operation: 'check', target: 'self', markId: content.id('mark_emblem_kongbu') },
        { operation: 'add', target: 'skillTarget', markId: 'mark_kongju' },
      ],
      apply(ctx) {
        if (!conditions.selfUsesSkill(ctx)) return
        const chance = holds(ctx.parent.pet, content.id('mark_emblem_kongbu')) ? boosted : base
        if (conditions.chance(chance)(ctx)) addToTarget(ctx, content, 'mark_kongju')
      },
    })
  }
}

@effect({ id: 'gain-thirty-power-with-fewer-boosts', sourceKind: 'skill' })
export class GainPowerWithFewerBoosts {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('gain-thirty-power-with-fewer-boosts'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      markRelations: [
        { operation: 'check', target: 'self', markId: boosts },
        { operation: 'check', target: 'skillTarget', markId: boosts },
      ],
      when: ctx =>
        Boolean(
          conditions.selfUsesSkill(ctx) &&
          ctx.parent.actualTarget &&
          positiveStages(ctx.parent.actualTarget) > positiveStages(ctx.parent.pet),
        ),
      apply: contexts.skillUse.apply(ops.addPower(30)),
    })
  }
}

@effect({ id: 'lower-target-speed-thirty-percent', sourceKind: 'skill' })
export class ChanceToLowerTargetSpeed {
  static create(content: EffectModuleContext) {
    const chance = numberParam({ default: 30, role: 'triggerChance', tags: ['skill_effect_probability'] })
    return defineCodeEffect({
      id: content.id('lower-target-speed-thirty-percent'),
      sourceKind: 'skill',
      parameters: { chance },
      triggers: [T.BeforeHit],
      operations: [
        {
          operation: 'changeStatStage',
          target: 'skillTarget',
          stat: 'spe',
          direction: 'down',
          parameters: { triggerChance: chance },
        },
      ],
      apply(ctx) {
        const target = ctx.parent.actualTarget
        if (conditions.selfUsesSkill(ctx) && target && conditions.chance(chance)(ctx))
          ops.changeStatStage('spe', -1)(ctx, [target])
      },
    })
  }
}

@effect({ id: 'inflict-demonic-sacrifice', sourceKind: 'skill' })
export class InflictDemonicSacrifice {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('inflict-demonic-sacrifice'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: conditions.selfUsesSkill,
      apply: targets.skillTarget.apply(ops.addMark(requireMark(content, content.id('mark_moji')))),
    })
  }
}

@effect({ id: 'lower-incoming-random-stat-on-voluntary-switch', sourceKind: 'petMark' })
export class LowerIncomingRandomStat {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('lower-incoming-random-stat-on-voluntary-switch'),
      sourceKind: 'petMark',
      triggers: [T.OnOwnerSwitchOut],
      operations: combatStats.map(
        stat => ({ operation: 'changeStatStage', target: 'ally', stat, direction: 'down' }) as const,
      ),
      apply(ctx) {
        // Voluntary switches are turn actions. Faint replacements have the battle as their parent.
        if (ctx.parent.parent.type !== 'turn') return
        const stat = combatStats[ctx.read(randomCombatStat)]
        if (stat) ops.changeStatStage(stat, -1)(ctx, [ctx.parent.switchInPet])
      },
    })
  }
}

@effect({ id: 'boost-random-stat-on-direct-defeat', sourceKind: 'skill' })
export class BoostRandomStatOnDirectDefeat {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('boost-random-stat-on-direct-defeat'),
      sourceKind: 'skill',
      triggers: [T.OnDefeat],
      operations: combatStats.map(
        stat => ({ operation: 'changeStatStage', target: 'self', stat, direction: 'up' }) as const,
      ),
      apply(ctx) {
        const skill = ctx.read(targets.sourceSkill.first())
        if (!skill || ctx.parent.skill !== skill || !ctx.parent.killer || ctx.parent.killer.owner === ctx.parent.target.owner)
          return
        const stat = combatStats[ctx.read(randomCombatStat)]
        if (stat) ops.changeStatStage(stat, 1)(ctx, [ctx.parent.killer])
      },
    })
  }
}

@effect({ id: 'reduce-incoming-damage-with-more-boosts', sourceKind: 'petMark' })
export class ReduceDamageWithMoreBoosts {
  static create(content: EffectModuleContext) {
    const damagePercent = numberParam({ default: -5, role: 'damagePercent' })
    return defineCodeEffect({
      id: content.id('reduce-incoming-damage-with-more-boosts'),
      sourceKind: 'petMark',
      triggers: [T.OnBeforeCalculateDamage],
      markRelations: [
        { operation: 'check', target: 'self', markId: boosts },
        { operation: 'check', target: 'opponent', markId: boosts },
      ],
      parameters: { damagePercent },
      operations: [{ operation: 'modifyDamage', parameters: { damagePercent } }],
      apply(ctx) {
        if (!conditions.selfBeDamaged(ctx)) return
        const opponent = ctx.read(targets.opponentActive.first())
        if (opponent && positiveStages(ctx.parent.target) > positiveStages(opponent))
          ops.modifyDamage({ percent: damagePercent, delta: 0 })(ctx, [ctx.parent])
      },
    })
  }
}

const drainTurn = defineEffectState({
  id: 'seven-purgatories-community:demon-seal-drain-turn',
  type: 'number',
  default: -1,
})
const drainPet = defineEffectState({
  id: 'seven-purgatories-community:demon-seal-drain-pet',
  type: 'string',
  default: '',
})

@effect({ id: 'lose-hp-per-boost-and-drain-on-soul-absorption', sourceKind: 'petMark' })
export class LoseHpPerBoostAndDrain {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('lose-hp-per-boost-and-drain-on-soul-absorption'),
      sourceKind: 'petMark',
      triggers: [T.OnHit, T.TurnEnd],
      markRelations: [{ operation: 'check', target: 'self', markId: boosts }],
      operations: [
        { operation: 'dealDamage', target: 'self' },
        { operation: 'heal', target: 'opponent' },
      ],
      apply(ctx) {
        if (ctx.trigger === T.OnHit) return LoseHpPerBoostAndDrain.rememberAbsorber(ctx, content)
        if (ctx.trigger === T.TurnEnd) return LoseHpPerBoostAndDrain.settle(ctx)
      },
    })
  }

  static rememberAbsorber(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (!conditions.ownerIsSkillTarget(ctx) || ctx.parent.skill.baseId !== content.id('skill_xiqulinghun')) return
    ctx.ops.setEffectState(drainTurn, ctx.parent.battle.currentTurn)
    ctx.ops.setEffectState(drainPet, ctx.parent.pet.id)
  }

  static settle(ctx: Frame<T.TurnEnd>) {
    const target = ctx.read(targets.ownerPet.first())
    if (!target || !conditions.ownerIsActive(ctx) || !target.isAlive) return
    const receiver =
      ctx.getEffectState(drainTurn) === ctx.parent.battle.currentTurn ? ctx.getEffectState(drainPet) : undefined
    const before = target.currentHp
    ops.dealDamage(20 * (1 + positiveStages(target)))(ctx, [target])
    const hpLost = before - target.currentHp
    if (hpLost <= 0 || !receiver) return
    const opponent = ctx.read(targets.opponentActive.first())
    if (opponent?.isAlive && opponent.id === receiver) ops.heal(hpLost)(ctx, [opponent])
  }
}
