import {
  conditions, defineEffectState, effect, on, ops, targets, UseSkillContext,
  EffectTrigger as T,
  type BaseMark, type baseMarkId, type EffectModuleContext, type NativeEffectContext as Frame, type Pet,
} from '@arcadia-eternity/content-sdk'

function mark(content: EffectModuleContext, name: string, base = false): BaseMark {
  const prototype = content.marks.get((base ? name : content.id(name)) as baseMarkId)
  if (!prototype) throw new Error('Missing mark: ' + name)
  return prototype
}

const grudgeActive = defineEffectState({ id: 'seven-purgatories-community:grudge-active', type: 'boolean', default: false })
const grudgeRound = defineEffectState({ id: 'seven-purgatories-community:grudge-critical-round', type: 'number', default: -1 })

@effect({ id: 'crit-after-taking-more-damage', sourceKind: 'skill' })
export class GrudgeCritical {
  @on(T.OnHit)
  static activate(ctx: Frame<T.OnHit>) {
    if (conditions.selfUsesSkill(ctx)) ctx.ops.setEffectState(grudgeActive, true)
  }

  @on(T.TurnEnd)
  static compare(ctx: Frame<T.TurnEnd>) {
    if (!conditions.ownerIsActive(ctx) || !ctx.getEffectState(grudgeActive)) return
    const owner = ctx.read(targets.ownerPet.first())
    const rival = ctx.read(targets.opponentActive.first())
    let ownDamage = 0
    let opposingDamage = 0
    for (const action of ctx.parent.contexts) {
      if (!(action instanceof UseSkillContext)) continue
      for (const hit of action.damageSummary?.hits ?? []) {
        if (action.pet === owner && hit.targetId === rival?.id) ownDamage += hit.hpLoss
        if (action.pet === rival && hit.targetId === owner?.id) opposingDamage += hit.hpLoss
      }
    }
    if (opposingDamage > ownDamage) ctx.ops.setEffectState(grudgeRound, ctx.parent.battle.currentTurn + 1)
  }

  @on(T.AfterUseSkillCheck)
  static raiseCritical(ctx: Frame<T.AfterUseSkillCheck>) {
    if (conditions.ownerUsesSkill(ctx) && ctx.parent.battle.currentTurn === ctx.getEffectState(grudgeRound))
      ops.addCritRate(35)(ctx, [ctx.parent])
  }

  @on(T.OnSwitchOut)
  static reset(ctx: Frame<T.OnSwitchOut>) {
    if (ctx.parent.switchOutPet !== ctx.read(targets.ownerPet.first())) return
    ctx.ops.setEffectState(grudgeActive, false)
    ctx.ops.setEffectState(grudgeRound, grudgeRound.default)
  }
}

@effect({ id: 'add-45-power-unless-critical', sourceKind: 'skill' })
export class NoncriticalPower {
  @on(T.BeforeMultiHit)
  static apply(ctx: Frame<T.BeforeMultiHit>) {
    if (conditions.selfUsesSkill(ctx) && !ctx.parent.crit) ops.addPower(45)(ctx, [ctx.parent])
  }
}

@effect({ id: 'heal-half-hp-loss-unless-critical', sourceKind: 'skill' })
export class NoncriticalDrain {
  @on(T.OnDamage)
  static apply(ctx: Frame<T.OnDamage>) {
    const result = ctx.parent.result
    if (conditions.selfUsesSkill(ctx) && result && result.origin.trigger !== 'effect' && !ctx.parent.crit)
      targets.ownerPet.apply(ops.heal(Math.floor(result.hpLoss / 2)))(ctx)
  }
}

@effect({ id: 'inflict-slander-on-hit', sourceKind: 'skill' })
export class InflictSlander {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && ctx.parent.actualTarget)
      ops.addMark(mark(content, 'mark_dihui'))(ctx, [ctx.parent.actualTarget])
  }
}

@effect({ id: 'damage-incoming-ally-on-voluntary-switch', sourceKind: 'petMark' })
export class Slander {
  @on(T.OnOwnerSwitchIn)
  static enter(ctx: Frame<T.OnOwnerSwitchIn>) {
    // A selected switch belongs to its turn. Forced entries belong to the battle.
    if (ctx.parent.parent.type === 'turn' && ctx.parent.switchOutPet?.isAlive)
      ops.dealDamage(90)(ctx, [ctx.parent.switchInPet])
    targets.sourceMark.apply(ops.removeMark())(ctx)
  }
}

@effect({ id: 'clear-target-positive-defense-stage', sourceKind: 'skill' })
export class ClearDefense {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>) {
    if (conditions.selfUsesSkill(ctx) && ctx.parent.actualTarget)
      ops.clearStatStages({ stats: ['def'], strategy: 'positive' })(ctx, [ctx.parent.actualTarget])
  }
}

@effect({ id: 'inflict-30-bleeding-unless-critical', sourceKind: 'skill' })
export class NoncriticalBleeding {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && !ctx.parent.crit && ctx.parent.actualTarget)
      ops.addMark(mark(content, 'mark_liuxie', true), { stack: 30 })(ctx, [ctx.parent.actualTarget])
  }
}

@effect({ id: 'heal-defeated-target-pre-hit-hp', sourceKind: 'skill' })
export class DefeatDrain {
  @on(T.OnDefeat)
  static apply(ctx: Frame<T.OnDefeat>) {
    const { target, killer, parent } = ctx.parent
    if (conditions.selfUsesSkill(ctx) && killer && target !== killer && parent.type === 'damage'
        && parent.result?.origin.trigger !== 'effect' && parent.result?.hpBefore)
      ops.heal(parent.result.hpBefore)(ctx, [killer])
  }
}

@effect({ id: 'hit-once-per-living-opponent', sourceKind: 'skill' })
export class CountLivingOpponents {
  @on(T.BeforeMultiHit)
  static apply(ctx: Frame<T.BeforeMultiHit>) {
    if (!conditions.selfUsesSkill(ctx)) return
    const opposing = ctx.read(targets.opponentPlayer.first())
    if (!opposing) return
    for (const pet of opposing.team)
      if (pet.isAlive && pet !== opposing.activePet) ops.addMultihitResult(1)(ctx, [ctx.parent])
  }
}

function stage(pet: Pet, stat: string) {
  return pet.marks.reduce((level, m) => {
    if (!m.isActive || m.isSuppressed) return level
    if (m.baseId === 'stat_stage_' + stat + '_up') return level + m.stack
    if (m.baseId === 'stat_stage_' + stat + '_down') return level - m.stack
    return level
  }, 0)
}

@effect({ id: 'reduce-damage-when-all-stages-trail', sourceKind: 'petMark' })
export class EnvyReduction {
  @on(T.OnBeforeCalculateDamage)
  static apply(ctx: Frame<T.OnBeforeCalculateDamage>) {
    if (!conditions.selfBeDamaged(ctx) || ctx.parent.origin.trigger === 'effect') return
    const owner = ctx.parent.target
    const rival = ctx.read(targets.opponentActive.first())
    if (!rival) return
    const differences = ['atk', 'def', 'spa', 'spd', 'spe'].map(s => stage(rival, s) - stage(owner, s))
    if (differences.every(d => d >= 0) && differences.some(d => d > 0))
      ops.modifyDamage({ percent: -10, delta: 0 })(ctx, [ctx.parent])
  }
}

const missedRound = defineEffectState({ id: 'seven-purgatories-community:missed-round', type: 'number', default: -1 })
const protectedRound = defineEffectState({ id: 'seven-purgatories-community:miss-protection-round', type: 'number', default: -1 })

@effect({ id: 'reduce-next-round-damage-after-miss', sourceKind: 'petMark' })
export class MissProtection {
  @on(T.OnMiss)
  static record(ctx: Frame<T.OnMiss>) {
    if (conditions.ownerUsesSkill(ctx)) ctx.ops.setEffectState(missedRound, ctx.parent.battle.currentTurn)
  }

  @on(T.TurnEnd)
  static advance(ctx: Frame<T.TurnEnd>) {
    if (ctx.getEffectState(missedRound) === ctx.parent.battle.currentTurn)
      ctx.ops.setEffectState(protectedRound, ctx.parent.battle.currentTurn + 1)
  }

  @on(T.OnBeforeCalculateDamage)
  static reduce(ctx: Frame<T.OnBeforeCalculateDamage>) {
    if (conditions.selfBeDamaged(ctx) && ctx.parent.origin.trigger !== 'effect'
        && ctx.getEffectState(protectedRound) === ctx.parent.battle.currentTurn)
      ops.modifyDamage({ percent: -75, delta: 0 })(ctx, [ctx.parent])
  }
}
