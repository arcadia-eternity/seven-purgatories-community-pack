import {
  conditions, defineEffectState, effect, on, ops, targets, values, EffectTrigger as T,
  type EffectModuleContext, type NativeEffectContext as Frame, type Pet, type baseMarkId,
} from '@arcadia-eternity/content-sdk'

const combatStats = ['atk', 'def', 'spa', 'spd', 'spe'] as const
const randomCombatStat = values.randomInt(0, combatStats.length - 1)

function positiveStages(pet: Pet) {
  return pet.marks.reduce((total, mark) =>
    mark.isActive && !mark.isSuppressed && mark.baseId.startsWith('stat_stage_') && mark.baseId.endsWith('_up')
      ? total + mark.stack : total, 0)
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

@effect({ id: 'inflict-demon-hunting-seal', sourceKind: 'skill' })
export class InflictDemonHuntingSeal {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    addToTarget(ctx, content, content.id('mark_liemoxueyin'))
  }
}

@effect({ id: 'boost-damage-half-against-sealed-target', sourceKind: 'skill' })
export class BoostDamageAgainstSealedTarget {
  @on(T.OnBeforeCalculateDamage)
  static apply(ctx: Frame<T.OnBeforeCalculateDamage>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && ctx.parent.origin.trigger !== 'effect'
      && holds(ctx.parent.target, content.id('mark_liemoxueyin')))
      ops.modifyDamage({ percent: 50, delta: 0 })(ctx, [ctx.parent])
  }
}

@effect({ id: 'sure-hit-against-sealed-target', sourceKind: 'skill' })
export class SureHitAgainstSealedTarget {
  @on(T.AfterUseSkillCheck)
  static apply(ctx: Frame<T.AfterUseSkillCheck>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && holds(ctx.parent.actualTarget, content.id('mark_liemoxueyin')))
      ops.setSureHit(1)(ctx, [ctx.parent])
  }
}

@effect({ id: 'inflict-shadow-parasite', sourceKind: 'skill' })
export class InflictShadowParasite {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    addToTarget(ctx, content, content.id('mark_anyingjisheng'))
  }
}

@effect({ id: 'prevent-owner-healing', sourceKind: 'petMark' })
export class PreventOwnerHealing {
  @on(T.OnBeforeHeal)
  static apply(ctx: Frame<T.OnBeforeHeal>) {
    if (conditions.selfBeHealed(ctx)) ops.disableContext()(ctx, [ctx.parent])
  }
}

@effect({ id: 'fear-ten-percent-plus-emblem', sourceKind: 'skill' })
export class FearWithEmblemBonus {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (!conditions.selfUsesSkill(ctx)) return
    const chance = holds(ctx.parent.pet, content.id('mark_emblem_kongbu')) ? 20 : 10
    if (conditions.chance(chance)(ctx)) addToTarget(ctx, content, 'mark_kongju')
  }
}

@effect({ id: 'gain-thirty-power-with-fewer-boosts', sourceKind: 'skill' })
export class GainPowerWithFewerBoosts {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>) {
    const target = ctx.parent.actualTarget
    if (conditions.selfUsesSkill(ctx) && target && positiveStages(target) > positiveStages(ctx.parent.pet))
      ops.addPower(30)(ctx, [ctx.parent])
  }
}

@effect({ id: 'lower-target-speed-thirty-percent', sourceKind: 'skill' })
export class ChanceToLowerTargetSpeed {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>) {
    const target = ctx.parent.actualTarget
    if (conditions.selfUsesSkill(ctx) && target && conditions.chance(30)(ctx))
      ops.changeStatStage('spe', -1)(ctx, [target])
  }
}

@effect({ id: 'inflict-demonic-sacrifice', sourceKind: 'skill' })
export class InflictDemonicSacrifice {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    addToTarget(ctx, content, content.id('mark_moji'))
  }
}

@effect({ id: 'lower-incoming-random-stat-on-voluntary-switch', sourceKind: 'petMark' })
export class LowerIncomingRandomStat {
  @on(T.OnOwnerSwitchOut)
  static apply(ctx: Frame<T.OnOwnerSwitchOut>) {
    // Voluntary switches are turn actions. Faint replacements have the battle as their parent.
    if (ctx.parent.parent.type !== 'turn') return
    const stat = combatStats[ctx.read(randomCombatStat)]
    if (stat) ops.changeStatStage(stat, -1)(ctx, [ctx.parent.switchInPet])
  }
}

@effect({ id: 'boost-random-stat-on-direct-defeat', sourceKind: 'skill' })
export class BoostRandomStatOnDirectDefeat {
  @on(T.OnDefeat)
  static apply(ctx: Frame<T.OnDefeat>) {
    const skill = ctx.read(targets.sourceSkill.first())
    if (!skill || ctx.parent.skill !== skill || !ctx.parent.killer || ctx.parent.killer === ctx.parent.target) return
    const stat = combatStats[ctx.read(randomCombatStat)]
    if (stat) ops.changeStatStage(stat, 1)(ctx, [ctx.parent.killer])
  }
}

@effect({ id: 'reduce-incoming-damage-with-more-boosts', sourceKind: 'petMark' })
export class ReduceDamageWithMoreBoosts {
  @on(T.OnBeforeCalculateDamage)
  static apply(ctx: Frame<T.OnBeforeCalculateDamage>) {
    if (!conditions.selfBeDamaged(ctx)) return
    const opponent = ctx.read(targets.opponentActive.first())
    if (opponent && positiveStages(ctx.parent.target) > positiveStages(opponent))
      ops.modifyDamage({ percent: -5, delta: 0 })(ctx, [ctx.parent])
  }
}

const drainTurn = defineEffectState({
  id: 'seven-purgatories-community:demon-seal-drain-turn', type: 'number', default: -1,
})
const drainPet = defineEffectState({
  id: 'seven-purgatories-community:demon-seal-drain-pet', type: 'string', default: '',
})

@effect({ id: 'lose-hp-per-boost-and-drain-on-soul-absorption', sourceKind: 'petMark' })
export class LoseHpPerBoostAndDrain {
  @on(T.OnHit)
  static rememberAbsorber(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (!conditions.ownerIsSkillTarget(ctx) || ctx.parent.skill.baseId !== content.id('skill_xiqulinghun')) return
    ctx.ops.setEffectState(drainTurn, ctx.parent.battle.currentTurn)
    ctx.ops.setEffectState(drainPet, ctx.parent.pet.id)
  }

  @on(T.TurnEnd)
  static settle(ctx: Frame<T.TurnEnd>) {
    const target = ctx.read(targets.ownerPet.first())
    if (!target || !conditions.ownerIsActive(ctx) || !target.isAlive) return
    const receiver = ctx.getEffectState(drainTurn) === ctx.parent.battle.currentTurn ? ctx.getEffectState(drainPet) : undefined
    const before = target.currentHp
    ops.dealDamage(20 * (1 + positiveStages(target)))(ctx, [target])
    const hpLost = before - target.currentHp
    if (hpLost <= 0 || !receiver) return
    const opponent = ctx.read(targets.opponentActive.first())
    if (opponent?.isAlive && opponent.id === receiver) ops.heal(hpLost)(ctx, [opponent])
  }
}
