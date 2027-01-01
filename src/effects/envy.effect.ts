import { combatStats, boosts, drops } from './stat-stages'
import {
  conditions,
  defineEffectState,
  effect,
  ops,
  targets,
  UseSkillContext,
  EffectTrigger as T,
  type BaseMark,
  type baseMarkId,
  type EffectModuleContext,
  type NativeEffectContext as Frame,
  type Pet,
  defineCodeEffect,
  contexts,
  numberParam,
} from '@arcadia-eternity/content-sdk'

function mark(content: EffectModuleContext, name: string, base = false): BaseMark {
  const prototype = content.marks.get((base ? name : content.id(name)) as baseMarkId)
  if (!prototype) throw new Error('Missing mark: ' + name)
  return prototype
}

const grudgeActive = defineEffectState({
  id: 'seven-purgatories-community:grudge-active',
  type: 'boolean',
  default: false,
})
const grudgeRound = defineEffectState({
  id: 'seven-purgatories-community:grudge-critical-round',
  type: 'number',
  default: -1,
})

@effect({ id: 'crit-after-taking-more-damage', sourceKind: 'skill' })
export class GrudgeCritical {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('crit-after-taking-more-damage'),
      sourceKind: 'skill',
      triggers: [T.OnHit, T.TurnEnd, T.AfterUseSkillCheck, T.OnSwitchOut],
      operations: ['addCritRate'],
      apply(ctx) {
        if (ctx.trigger === T.OnHit) return GrudgeCritical.activate(ctx)
        if (ctx.trigger === T.TurnEnd) return GrudgeCritical.compare(ctx)
        if (ctx.trigger === T.AfterUseSkillCheck) return GrudgeCritical.raiseCritical(ctx)
        if (ctx.trigger === T.OnSwitchOut) return GrudgeCritical.reset(ctx)
      },
    })
  }

  static activate(ctx: Frame<T.OnHit>) {
    if (conditions.selfUsesSkill(ctx)) ctx.ops.setEffectState(grudgeActive, true)
  }

  static compare(ctx: Frame<T.TurnEnd>) {
    if (!conditions.ownerIsActive(ctx) || !ctx.getEffectState(grudgeActive)) return
    const owner = ctx.read(targets.ownerPet.first())
    const rival = ctx.read(targets.opponentActive.first())
    let ownDamage = 0
    let opposingDamage = 0
    for (const action of ctx.parent.contexts) {
      if (!(action instanceof UseSkillContext)) continue
      for (const hit of action.damageSummary?.hits ?? []) {
        if (action.pet === owner && hit.targetId === rival?.id) ownDamage += hit.dealtDamage
        if (action.pet === rival && hit.targetId === owner?.id) opposingDamage += hit.dealtDamage
      }
    }
    if (opposingDamage > ownDamage) ctx.ops.setEffectState(grudgeRound, ctx.parent.battle.currentTurn + 1)
  }

  static raiseCritical(ctx: Frame<T.AfterUseSkillCheck>) {
    if (conditions.ownerUsesSkill(ctx) && ctx.parent.battle.currentTurn === ctx.getEffectState(grudgeRound))
      ops.addCritRate(35)(ctx, [ctx.parent])
  }

  static reset(ctx: Frame<T.OnSwitchOut>) {
    if (ctx.parent.switchOutPet !== ctx.read(targets.ownerPet.first())) return
    ctx.ops.setEffectState(grudgeActive, false)
    ctx.ops.setEffectState(grudgeRound, grudgeRound.default)
  }
}

@effect({ id: 'add-45-power-unless-critical', sourceKind: 'skill' })
export class NoncriticalPower {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('add-45-power-unless-critical'),
      sourceKind: 'skill',
      triggers: [T.BeforeMultiHit],
      when: ctx => conditions.selfUsesSkill(ctx) && !ctx.parent.crit,
      apply: contexts.skillUse.apply(ops.addPower(45)),
    })
  }
}

@effect({ id: 'heal-half-hp-loss-unless-critical', sourceKind: 'skill' })
export class NoncriticalDrain {
  static create(content: EffectModuleContext) {
    const lifestealPercent = numberParam({ default: 50, role: 'lifestealPercent' })
    return defineCodeEffect({
      parameters: { lifestealPercent },
      id: content.id('heal-half-hp-loss-unless-critical'),
      sourceKind: 'skill',
      triggers: [T.OnDamage],
      operations: [{ operation: 'lifesteal', target: 'self', parameters: { lifestealPercent } }],
      apply(ctx) {
        const result = ctx.parent.result
        if (conditions.selfUsesSkill(ctx) && result && result.origin.trigger !== 'effect' && !ctx.parent.crit)
          targets.ownerPet.apply(ops.lifesteal(lifestealPercent))(ctx)
      },
    })
  }
}

@effect({ id: 'inflict-slander-on-hit', sourceKind: 'skill' })
export class InflictSlander {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('inflict-slander-on-hit'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: conditions.selfUsesSkill,
      apply: targets.skillTarget.apply(ops.addMark(mark(content, 'mark_dihui'))),
    })
  }
}

@effect({ id: 'damage-incoming-ally-on-voluntary-switch', sourceKind: 'petMark' })
export class Slander {
  static create(content: EffectModuleContext) {
    const damage = numberParam({ default: 90, role: 'damage' })
    return defineCodeEffect({
      id: content.id('damage-incoming-ally-on-voluntary-switch'),
      sourceKind: 'petMark',
      triggers: [T.OnOwnerSwitchIn],
      parameters: { damage },
      operations: [
        { operation: 'dealDamage', target: 'self', parameters: { damage } },
        { operation: 'removeMark', target: 'self' },
      ],
      apply(ctx) {
        // A selected switch belongs to its turn. Forced entries belong to the battle.
        if (ctx.parent.parent.type === 'turn' && ctx.parent.switchOutPet?.isAlive) {
          ops.dealDamage(damage)(ctx, [ctx.parent.switchInPet])
        }
        targets.sourceMark.apply(ops.removeMark())(ctx)
      },
    })
  }
}

@effect({ id: 'clear-target-positive-defense-stage', sourceKind: 'skill' })
export class ClearDefense {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('clear-target-positive-defense-stage'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      when: conditions.selfUsesSkill,
      apply: targets.skillTarget.apply(ops.clearStatStages({ stats: ['def'], strategy: 'positive' })),
    })
  }
}

@effect({ id: 'inflict-30-bleeding-unless-critical', sourceKind: 'skill' })
export class NoncriticalBleeding {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('inflict-30-bleeding-unless-critical'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: ctx => conditions.selfUsesSkill(ctx) && !ctx.parent.crit,
      apply: targets.skillTarget.apply(ops.addMark(mark(content, 'mark_liuxie', true), { stack: 30 })),
    })
  }
}

@effect({ id: 'heal-defeated-target-pre-hit-hp', sourceKind: 'skill' })
export class DefeatDrain {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('heal-defeated-target-pre-hit-hp'),
      sourceKind: 'skill',
      triggers: [T.OnDefeat],
      operations: [{ operation: 'heal', target: 'self' }],
      apply(ctx) {
        const { target, killer, parent } = ctx.parent
        if (
          conditions.selfUsesSkill(ctx) &&
          killer &&
          target.owner !== killer.owner &&
          parent.type === 'damage' &&
          parent.result?.origin.trigger !== 'effect' &&
          parent.result?.hpBefore
        )
          ops.heal(parent.result.hpBefore)(ctx, [killer])
      },
    })
  }
}

@effect({ id: 'hit-once-per-living-opponent', sourceKind: 'skill' })
export class CountLivingOpponents {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('hit-once-per-living-opponent'),
      sourceKind: 'skill',
      triggers: [T.BeforeMultiHit],
      operations: ['addMultihitResult'],
      apply(ctx) {
        if (!conditions.selfUsesSkill(ctx)) return
        const opposing = ctx.read(targets.opponentPlayer.first())
        if (!opposing) return
        for (const pet of opposing.team)
          if (pet.isAlive && pet !== opposing.activePet) ops.addMultihitResult(1)(ctx, [ctx.parent])
      },
    })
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
  static create(content: EffectModuleContext) {
    const damagePercent = numberParam({ default: -10, role: 'damagePercent' })
    return defineCodeEffect({
      id: content.id('reduce-damage-when-all-stages-trail'),
      sourceKind: 'petMark',
      triggers: [T.OnBeforeCalculateDamage],
      markRelations: [
        { operation: 'check', target: 'self', markId: [...boosts, ...drops] },
        { operation: 'check', target: 'opponent', markId: [...boosts, ...drops] },
      ],
      parameters: { damagePercent },
      operations: [{ operation: 'modifyDamage', parameters: { damagePercent } }],
      apply(ctx) {
        if (!conditions.selfBeDamaged(ctx) || ctx.parent.origin.trigger === 'effect') return
        const owner = ctx.parent.target
        const rival = ctx.read(targets.opponentActive.first())
        if (!rival) return
        const differences = combatStats.map(s => stage(rival, s) - stage(owner, s))
        if (differences.every(d => d >= 0) && differences.some(d => d > 0))
          ops.modifyDamage({ percent: damagePercent, delta: 0 })(ctx, [ctx.parent])
      },
    })
  }
}

const missedRound = defineEffectState({ id: 'seven-purgatories-community:missed-round', type: 'number', default: -1 })
const protectedRound = defineEffectState({
  id: 'seven-purgatories-community:miss-protection-round',
  type: 'number',
  default: -1,
})

@effect({ id: 'reduce-next-round-damage-after-miss', sourceKind: 'petMark' })
export class MissProtection {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('reduce-next-round-damage-after-miss'),
      sourceKind: 'petMark',
      triggers: [T.OnMiss, T.TurnEnd, T.OnBeforeCalculateDamage],
      operations: ['modifyDamage'],
      apply(ctx) {
        if (ctx.trigger === T.OnMiss) return MissProtection.record(ctx)
        if (ctx.trigger === T.TurnEnd) return MissProtection.advance(ctx)
        if (ctx.trigger === T.OnBeforeCalculateDamage) return MissProtection.reduce(ctx)
      },
    })
  }

  static record(ctx: Frame<T.OnMiss>) {
    if (conditions.ownerUsesSkill(ctx)) ctx.ops.setEffectState(missedRound, ctx.parent.battle.currentTurn)
  }

  static advance(ctx: Frame<T.TurnEnd>) {
    if (ctx.getEffectState(missedRound) === ctx.parent.battle.currentTurn)
      ctx.ops.setEffectState(protectedRound, ctx.parent.battle.currentTurn + 1)
  }

  static reduce(ctx: Frame<T.OnBeforeCalculateDamage>) {
    if (
      conditions.selfBeDamaged(ctx) &&
      ctx.parent.origin.trigger !== 'effect' &&
      ctx.getEffectState(protectedRound) === ctx.parent.battle.currentTurn
    )
      ops.modifyDamage({ percent: -75, delta: 0 })(ctx, [ctx.parent])
  }
}
