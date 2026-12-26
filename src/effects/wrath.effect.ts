import {
  defineCodeEffect,
  numberParam,
  conditions,
  contexts,
  effect,
  ops,
  targets,
  EffectTrigger as T,
  type EffectModuleContext,
  type Pet,
  type baseMarkId,
} from '@arcadia-eternity/content-sdk'

function hasMark(pet: Pet, id: string) {
  return pet.marks.some(mark => mark.baseId === id && mark.isActive && !mark.isSuppressed)
}

@effect({ id: 'grant-wrathful-gaze', sourceKind: 'skill' })
export class GrantWrathfulGaze {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('grant-wrathful-gaze'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      operations: [{ operation: 'addMark', target: 'self' }],
      markRelations: [{ operation: 'add', target: 'self', markId: content.id('mark_nutong') }],
      apply(ctx) {
        if (!conditions.selfUsesSkill(ctx)) return
        const mark = content.marks.get(content.id('mark_nutong') as baseMarkId)
        if (!mark) throw new Error('Missing 怒瞳 mark')
        ops.addMark(mark)(ctx, [ctx.parent.pet])
      },
    })
  }
}

@effect({ id: 'gain-tenth-damage-taken-as-rage', sourceKind: 'petMark' })
export class GainRageFromDamageTaken {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('gain-tenth-damage-taken-as-rage'),
      sourceKind: 'petMark',
      triggers: [T.OnDamage],
      operations: [{ operation: 'addRage', target: 'self' }],
      apply(ctx) {
        if (conditions.selfBeDamaged(ctx))
          ops.addRage(Math.floor((ctx.parent.result?.hpLoss ?? 0) / 10))(ctx, [ctx.parent.target])
      },
    })
  }
}

@effect({ id: 'gain-10-rage-on-opposing-status-skill', sourceKind: 'petMark' })
export class GainRageOnOpposingStatus {
  static create(content: EffectModuleContext) {
    const rageGain = numberParam({ default: 10, role: 'rageGain' })
    return defineCodeEffect({
      id: content.id('gain-10-rage-on-opposing-status-skill'),
      sourceKind: 'petMark',
      triggers: [T.AfterUseSkillCheck],
      parameters: { rageGain },
      operations: [{ operation: 'addRage', target: 'self', parameters: { rageGain } }],
      apply(ctx) {
        if (!conditions.ownerIsActive(ctx) || ctx.parent.category !== 'Status') return
        if (ctx.parent.origin !== ctx.read(targets.opponentPlayer.first())) return
        targets.ownerPet.apply(ops.addRage(rageGain))(ctx)
      },
    })
  }
}

@effect({ id: 'add-half-current-rage-as-power', sourceKind: 'skill' })
export class HalfRagePower {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('add-half-current-rage-as-power'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      operations: ['addPower'],
      apply(ctx) {
        if (conditions.selfUsesSkill(ctx))
          ops.addPower(Math.floor(ctx.parent.pet.currentRage / 2))(ctx, [ctx.parent])
      },
    })
  }
}

@effect({ id: 'add-current-rage-as-power', sourceKind: 'skill' })
export class RagePower {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('add-current-rage-as-power'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      operations: ['addPower'],
      apply(ctx) {
        if (conditions.selfUsesSkill(ctx)) ops.addPower(ctx.parent.pet.currentRage)(ctx, [ctx.parent])
      },
    })
  }
}

@effect({ id: 'add-current-rage-as-fixed-damage', sourceKind: 'skill' })
export class RageBonusDamage {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('add-current-rage-as-fixed-damage'),
      sourceKind: 'skill',
      triggers: [T.OnBeforeCalculateDamage],
      operations: ['modifyDamage'],
      apply(ctx) {
        if (!conditions.selfUsesSkill(ctx) || ctx.parent.origin.trigger === 'effect') return
        const cast = contexts.nearestSkillUse(ctx)
        if (cast) ops.modifyDamage({ percent: 0, delta: cast.pet.currentRage })(ctx, [ctx.parent])
      },
    })
  }
}

@effect({ id: 'gain-quarter-damage-as-rage-with-wrathful-gaze', sourceKind: 'skill' })
export class GainRageFromDamageDealt {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('gain-quarter-damage-as-rage-with-wrathful-gaze'),
      sourceKind: 'skill',
      triggers: [T.OnDamage],
      operations: [{ operation: 'addRage', target: 'self' }],
      markRelations: [{ operation: 'check', target: 'self', markId: content.id('mark_nutong') }],
      apply(ctx) {
        if (!conditions.selfUsesSkill(ctx) || ctx.parent.origin.trigger === 'effect') return
        const cast = contexts.nearestSkillUse(ctx)
        if (cast && hasMark(cast.pet, content.id('mark_nutong')))
          ops.addRage(Math.floor((ctx.parent.result?.hpLoss ?? 0) / 4))(ctx, [cast.pet])
      },
    })
  }
}

@effect({ id: 'drain-20-rage-and-heal-quarter-if-target-has-40', sourceKind: 'skill' })
export class DrainRageAndHeal {
  static create(content: EffectModuleContext) {
    const rageLoss = numberParam({ default: 20, role: 'rageLoss' })
    const healMaxHpPercent = numberParam({ default: 25, role: 'healMaxHpPercent' })
    return defineCodeEffect({
      id: content.id('drain-20-rage-and-heal-quarter-if-target-has-40'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      parameters: { healMaxHpPercent, rageLoss },
      operations: [
        { operation: 'reduceRage', target: 'skillTarget', parameters: { rageLoss } },
        { operation: 'addRage', target: 'self' },
        { operation: 'healByMaxHp', target: 'self', parameters: { healMaxHpPercent } },
      ],
      apply(ctx) {
        const target = ctx.parent.actualTarget
        if (!conditions.selfUsesSkill(ctx) || !target || target.currentRage < 40) return
        const before = target.currentRage
        ops.reduceRage(rageLoss)(ctx, [target])
        ops.addRage(Math.max(0, before - target.currentRage))(ctx, [ctx.parent.pet])
        ops.healByMaxHp(healMaxHpPercent)(ctx, [ctx.parent.pet])
      },
    })
  }
}

@effect({ id: 'raise-special-defense-with-wrathful-gaze', sourceKind: 'skill' })
export class RaiseSpecialDefenseWithGaze {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('raise-special-defense-with-wrathful-gaze'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      markRelations: [{ operation: 'check', target: 'self', markId: content.id('mark_nutong') }],
      when: ctx => Boolean(conditions.selfUsesSkill(ctx) && hasMark(ctx.parent.pet, content.id('mark_nutong'))),
      apply: targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
    })
  }
}

@effect({ id: 'gain-35-rage-half-chance', sourceKind: 'skill' })
export class GainRageHalfChance {
  static create(content: EffectModuleContext) {
    const chance = numberParam({ default: 50, role: 'triggerChance', tags: ['skill_effect_probability'] })
    return defineCodeEffect({
      id: content.id('gain-35-rage-half-chance'),
      sourceKind: 'skill',
      parameters: { chance },
      triggers: [T.OnHit],
      operations: [{ operation: 'addRage', target: 'self', parameters: { triggerChance: chance } }],
      apply(ctx) {
        if (conditions.selfUsesSkill(ctx) && conditions.chance(chance)(ctx)) ops.addRage(35)(ctx, [ctx.parent.pet])
      },
    })
  }
}

@effect({ id: 'gain-half-current-rage-crit-with-wrathful-gaze', sourceKind: 'skill' })
export class GazeRageCrit {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('gain-half-current-rage-crit-with-wrathful-gaze'),
      sourceKind: 'skill',
      triggers: [T.AfterUseSkillCheck],
      operations: ['addCritRate'],
      markRelations: [{ operation: 'check', target: 'self', markId: content.id('mark_nutong') }],
      apply(ctx) {
        if (conditions.selfUsesSkill(ctx) && hasMark(ctx.parent.pet, content.id('mark_nutong')))
          ops.addCritRate(ctx.parent.pet.currentRage / 2)(ctx, [ctx.parent])
      },
    })
  }
}

@effect({ id: 'extra-strike-at-rage-chance-with-wrathful-gaze', sourceKind: 'skill' })
export class GazeRageExtraHit {
  static create(content: EffectModuleContext) {
    const bonus = numberParam({ default: 0, tags: ['skill_effect_probability'] })
    return defineCodeEffect({
      id: content.id('extra-strike-at-rage-chance-with-wrathful-gaze'),
      sourceKind: 'skill',
      parameters: { bonus },
      triggers: [T.BeforeMultiHit],
      operations: ['addMultihitResult'],
      markRelations: [{ operation: 'check', target: 'self', markId: content.id('mark_nutong') }],
      apply(ctx) {
        if (
          conditions.selfUsesSkill(ctx) &&
          hasMark(ctx.parent.pet, content.id('mark_nutong')) &&
          conditions.chance(ctx.parent.pet.currentRage + ctx.read(bonus))(ctx)
        )
          ops.addMultihitResult(1)(ctx, [ctx.parent])
      },
    })
  }
}

@effect({ id: 'spend-defensive-boosts-to-fill-rage', sourceKind: 'skill' })
export class SpendDefensiveBoosts {
  static create(content: EffectModuleContext) {
    const preserveBoostChance = numberParam({ default: 50, role: 'triggerChance', tags: ['skill_effect_probability'] })
    return defineCodeEffect({
      id: content.id('spend-defensive-boosts-to-fill-rage'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      parameters: { preserveBoostChance },
      operations: [
        { operation: 'changeStatStage', target: 'self', stat: 'def', direction: 'down' },
        { operation: 'changeStatStage', target: 'self', stat: 'spd', direction: 'down' },
        { operation: 'addRage', target: 'self' },
      ],
      markRelations: [
        { operation: 'check', target: 'self', markId: ['stat_stage_def_up', 'stat_stage_spd_up'] },
        { operation: 'check', target: 'self', markId: content.id('mark_emblem_lizhi') },
      ],
      apply(ctx) {
        if (!conditions.selfUsesSkill(ctx)) return
        const pet = ctx.parent.pet
        const boosted = (['def', 'spd'] as const).filter(stat => hasMark(pet, 'stat_stage_' + stat + '_up'))
        if (!boosted.length) return
        if (!(hasMark(pet, content.id('mark_emblem_lizhi')) && conditions.chance(preserveBoostChance)(ctx)))
          for (const stat of boosted) ops.changeStatStage(stat, -1)(ctx, [pet])
        const limit = (pet as Pet & { maxRage?: number }).maxRage ?? ctx.parent.origin.maxRage
        ops.addRage(limit - pet.currentRage)(ctx, [pet])
      },
    })
  }
}
