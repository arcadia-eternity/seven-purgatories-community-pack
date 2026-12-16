import {
  conditions,
  contexts,
  effect,
  ops,
  targets,
  EffectTrigger as T,
  type baseMarkId,
  type EffectModuleContext,
  type NativeEffectContext as Frame,
  type Pet,
  defineCodeEffect,
  numberParam,
} from '@arcadia-eternity/content-sdk'

const CONTRACT = 'seven-purgatories-community:mark_moguiqiyue'
const EMBLEM = 'seven-purgatories-community:mark_emblem_qiyue'

function activeMark(pet: Pet, id: string) {
  return pet.marks.find(mark => mark.baseId === id && mark.isActive && !mark.isSuppressed)
}

function requiredMark(content: EffectModuleContext, id: string) {
  const mark = content.marks.get(id as baseMarkId)
  if (!mark) throw new Error('Missing mark: ' + id)
  return mark
}

@effect({ id: 'reduce-incoming-normal-accuracy-by-35', sourceKind: 'petMark' })
export class ReduceIncomingNormalAccuracy {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('reduce-incoming-normal-accuracy-by-35'),
      sourceKind: 'petMark',
      triggers: [T.AfterUseSkillCheck],
      when: ctx =>
        Boolean(
          ctx.parent.element === 'Normal' && conditions.ownerIsSkillTarget(ctx) && !conditions.ownerUsesSkill(ctx),
        ),
      apply: contexts.skillUse.apply(ops.addAccuracy(-35)),
    })
  }
}

@effect({ id: 'gain-devil-contract', sourceKind: 'skill' })
export class GainDevilContract {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('gain-devil-contract'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      when: conditions.selfUsesSkill,
      apply: targets.ownerPet.apply(ops.addMark(requiredMark(content, CONTRACT))),
    })
  }
}

@effect({ id: 'grant-contract-stat-bonuses', sourceKind: 'petMark' })
export class GrantContractStatBonuses {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('grant-contract-stat-bonuses'),
      sourceKind: 'petMark',
      triggers: [T.OnMarkCreated],
      operations: [{ operation: 'addAttributeModifier', target: 'self' }],
      markRelations: [{ operation: 'check', target: 'self', markId: content.id('mark_emblem_qiyue') }],
      apply(ctx) {
        const pet = ctx.read(targets.ownerPet.first())
        if (!pet) return
        ops.addAttributeModifier('spa', 'delta', 75)(ctx, [pet])
        if (activeMark(pet, EMBLEM)) ops.addAttributeModifier('spd', 'delta', 50)(ctx, [pet])
      },
    })
  }
}

@effect({ id: 'inflict-strong-bleeding-with-contract', sourceKind: 'skill' })
export class InflictStrongBleedWithContract {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('inflict-strong-bleeding-with-contract'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      markRelations: [{ operation: 'check', target: 'self', markId: content.id('mark_moguiqiyue') }],
      when: ctx => Boolean(conditions.selfUsesSkill(ctx) && activeMark(ctx.parent.pet, CONTRACT)),
      apply: targets.skillTarget.apply(ops.addMark(requiredMark(content, 'mark_qiangliliuxie'))),
    })
  }
}

@effect({ id: 'add-40-power-with-contract', sourceKind: 'skill' })
export class AddPowerWithContract {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('add-40-power-with-contract'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      markRelations: [{ operation: 'check', target: 'self', markId: content.id('mark_moguiqiyue') }],
      when: ctx => Boolean(conditions.selfUsesSkill(ctx) && activeMark(ctx.parent.pet, CONTRACT)),
      apply: contexts.skillUse.apply(ops.addPower(40)),
    })
  }
}

@effect({ id: 'drain-10-rage-with-contract', sourceKind: 'skill' })
export class DrainRageWithContract {
  static create(content: EffectModuleContext) {
    const rageLoss = numberParam({ default: 10, role: 'rageLoss' })
    return defineCodeEffect({
      id: content.id('drain-10-rage-with-contract'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      parameters: { rageLoss },
      operations: [
        { operation: 'reduceRage', target: 'opponentPlayer', parameters: { rageLoss } },
        { operation: 'addRage', target: 'selfPlayer' },
      ],
      markRelations: [{ operation: 'check', target: 'self', markId: content.id('mark_moguiqiyue') }],
      apply(ctx) {
        const opponent = ctx.read(targets.opponentPlayer.first())
        if (!opponent || !conditions.selfUsesSkill(ctx) || !activeMark(ctx.parent.pet, CONTRACT)) return
        const before = opponent.currentRage
        ops.reduceRage(rageLoss)(ctx, [opponent])
        const drained = before - opponent.currentRage
        if (drained > 0) ops.addRage(drained)(ctx, [ctx.parent.origin])
      },
    })
  }
}

@effect({ id: 'recover-20-rage-with-contract', sourceKind: 'skill' })
export class RecoverRageWithContract {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('recover-20-rage-with-contract'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      markRelations: [{ operation: 'check', target: 'self', markId: content.id('mark_moguiqiyue') }],
      when: ctx => Boolean(conditions.selfUsesSkill(ctx) && activeMark(ctx.parent.pet, CONTRACT)),
      apply: targets.selfPlayer.apply(ops.addRage(20)),
    })
  }
}

@effect({ id: 'gain-priority-with-contract', sourceKind: 'skill' })
export class GainPriorityWithContract {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('gain-priority-with-contract'),
      sourceKind: 'skill',
      triggers: [T.BeforeSort],
      markRelations: [{ operation: 'check', target: 'self', markId: content.id('mark_moguiqiyue') }],
      when: ctx => Boolean(conditions.selfUsesSkill(ctx) && activeMark(ctx.parent.pet, CONTRACT)),
      apply: contexts.skillUse.property('priority').apply(ops.add(1)),
    })
  }
}

@effect({ id: 'lower-special-attack-with-contract', sourceKind: 'skill' })
export class LowerSpecialAttackWithContract {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('lower-special-attack-with-contract'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      markRelations: [{ operation: 'check', target: 'self', markId: content.id('mark_moguiqiyue') }],
      when: ctx => Boolean(conditions.selfUsesSkill(ctx) && activeMark(ctx.parent.pet, CONTRACT)),
      apply: targets.skillTarget.apply(ops.changeStatStage('spa', -1)),
    })
  }
}

@effect({ id: 'convert-remaining-rage-to-hp', sourceKind: 'skill' })
export class ConvertRemainingRageToHp {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('convert-remaining-rage-to-hp'),
      sourceKind: 'skill',
      triggers: [T.OnHit],
      operations: [
        { operation: 'reduceRage', target: 'selfPlayer' },
        { operation: 'heal', target: 'self' },
      ],
      markRelations: [{ operation: 'check', target: 'self', markId: content.id('mark_moguiqiyue') }],
      apply(ctx) {
        if (!conditions.selfUsesSkill(ctx)) return
        const { origin, pet } = ctx.parent
        const before = origin.currentRage
        ops.reduceRage(before)(ctx, [origin])
        const spent = before - origin.currentRage
        if (spent > 0) ops.heal(Math.floor(spent * (activeMark(pet, CONTRACT) ? 2.5 : 2)))(ctx, [pet])
      },
    })
  }
}

@effect({ id: 'pay-50-hp-for-50-power-with-contract', sourceKind: 'skill' })
export class PayHpForPowerWithContract {
  static create(content: EffectModuleContext) {
    const damage = numberParam({ default: 50, role: 'damage' })
    const powerDelta = numberParam({ default: 50, role: 'powerDelta' })
    return defineCodeEffect({
      id: content.id('pay-50-hp-for-50-power-with-contract'),
      sourceKind: 'skill',
      triggers: [T.BeforeHit],
      parameters: { damage, powerDelta },
      operations: [
        { operation: 'dealDamage', target: 'self', parameters: { damage } },
        { operation: 'addPower', parameters: { powerDelta } },
      ],
      markRelations: [{ operation: 'check', target: 'self', markId: content.id('mark_moguiqiyue') }],
      apply(ctx) {
        const { pet } = ctx.parent
        if (conditions.selfUsesSkill(ctx) && activeMark(pet, CONTRACT)) {
          ops.dealDamage(damage)(ctx, [pet])
          ops.addPower(powerDelta)(ctx, [ctx.parent])
        }
      },
    })
  }
}

@effect({ id: 'consume-contract-for-critical', sourceKind: 'skill' })
export class ConsumeContractForCritical {
  static create(content: EffectModuleContext) {
    return defineCodeEffect({
      id: content.id('consume-contract-for-critical'),
      sourceKind: 'skill',
      triggers: [T.AfterUseSkillCheck, T.OnHit],
      operations: ['setSureCrit', { operation: 'removeMark', target: 'self' }],
      markRelations: [
        { operation: 'check', target: 'self', markId: content.id('mark_moguiqiyue') },
        { operation: 'remove', target: 'self', markId: content.id('mark_moguiqiyue') },
      ],
      apply(ctx) {
        if (ctx.trigger === T.AfterUseSkillCheck) return ConsumeContractForCritical.setCritical(ctx)
        if (ctx.trigger === T.OnHit) return ConsumeContractForCritical.pay(ctx)
      },
    })
  }

  static setCritical(ctx: Frame<T.AfterUseSkillCheck>) {
    if (conditions.selfUsesSkill(ctx) && activeMark(ctx.parent.pet, CONTRACT)) ops.setSureCrit(1)(ctx, [ctx.parent])
  }

  static pay(ctx: Frame<T.OnHit>) {
    const contract = activeMark(ctx.parent.pet, CONTRACT)
    if (conditions.selfUsesSkill(ctx) && contract) ops.removeMark()(ctx, [contract])
  }
}
