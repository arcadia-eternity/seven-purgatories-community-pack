import {
  conditions, contexts, effect, on, ops, targets, EffectTrigger as T,
  type baseMarkId, type EffectModuleContext, type NativeEffectContext as Frame, type Pet,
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
  @on(T.AfterUseSkillCheck)
  static apply(ctx: Frame<T.AfterUseSkillCheck>) {
    if (ctx.parent.element === 'Normal' && conditions.ownerIsSkillTarget(ctx) && !conditions.ownerUsesSkill(ctx))
      ops.addAccuracy(-35)(ctx, [ctx.parent])
  }
}

@effect({ id: 'gain-devil-contract', sourceKind: 'skill' })
export class GainDevilContract {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx)) ops.addMark(requiredMark(content, CONTRACT))(ctx, [ctx.parent.pet])
  }
}

@effect({ id: 'grant-contract-stat-bonuses', sourceKind: 'petMark' })
export class GrantContractStatBonuses {
  @on(T.OnMarkCreated)
  static apply(ctx: Frame<T.OnMarkCreated>) {
    const pet = ctx.read(targets.ownerPet.first())
    if (!pet) return
    ops.addAttributeModifier('spa', 'delta', 75)(ctx, [pet])
    if (activeMark(pet, EMBLEM)) ops.addAttributeModifier('spd', 'delta', 50)(ctx, [pet])
  }
}

@effect({ id: 'inflict-strong-bleeding-with-contract', sourceKind: 'skill' })
export class InflictStrongBleedWithContract {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>, content: EffectModuleContext) {
    if (conditions.selfUsesSkill(ctx) && activeMark(ctx.parent.pet, CONTRACT) && ctx.parent.actualTarget)
      ops.addMark(requiredMark(content, 'mark_qiangliliuxie'))(ctx, [ctx.parent.actualTarget])
  }
}

@effect({ id: 'add-40-power-with-contract', sourceKind: 'skill' })
export class AddPowerWithContract {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>) {
    if (conditions.selfUsesSkill(ctx) && activeMark(ctx.parent.pet, CONTRACT)) ops.addPower(40)(ctx, [ctx.parent])
  }
}

@effect({ id: 'drain-10-rage-with-contract', sourceKind: 'skill' })
export class DrainRageWithContract {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>) {
    const opponent = ctx.read(targets.opponentPlayer.first())
    if (!opponent || !conditions.selfUsesSkill(ctx) || !activeMark(ctx.parent.pet, CONTRACT)) return
    const before = opponent.currentRage
    ops.reduceRage(10)(ctx, [opponent])
    const drained = before - opponent.currentRage
    if (drained > 0) ops.addRage(drained)(ctx, [ctx.parent.origin])
  }
}

@effect({ id: 'recover-20-rage-with-contract', sourceKind: 'skill' })
export class RecoverRageWithContract {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>) {
    if (conditions.selfUsesSkill(ctx) && activeMark(ctx.parent.pet, CONTRACT)) ops.addRage(20)(ctx, [ctx.parent.origin])
  }
}

@effect({ id: 'gain-priority-with-contract', sourceKind: 'skill' })
export class GainPriorityWithContract {
  @on(T.BeforeSort)
  static apply(ctx: Frame<T.BeforeSort>) {
    if (conditions.selfUsesSkill(ctx) && activeMark(ctx.parent.pet, CONTRACT))
      contexts.skillUse.property('priority').apply(ops.add(1))(ctx)
  }
}

@effect({ id: 'lower-special-attack-with-contract', sourceKind: 'skill' })
export class LowerSpecialAttackWithContract {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>) {
    if (conditions.selfUsesSkill(ctx) && activeMark(ctx.parent.pet, CONTRACT) && ctx.parent.actualTarget)
      ops.changeStatStage('spa', -1)(ctx, [ctx.parent.actualTarget])
  }
}

@effect({ id: 'convert-remaining-rage-to-hp', sourceKind: 'skill' })
export class ConvertRemainingRageToHp {
  @on(T.OnHit)
  static apply(ctx: Frame<T.OnHit>) {
    if (!conditions.selfUsesSkill(ctx)) return
    const { origin, pet } = ctx.parent
    const before = origin.currentRage
    ops.reduceRage(before)(ctx, [origin])
    const spent = before - origin.currentRage
    if (spent > 0) ops.heal(Math.floor(spent * (activeMark(pet, CONTRACT) ? 2.5 : 2)))(ctx, [pet])
  }
}

@effect({ id: 'pay-50-hp-for-50-power-with-contract', sourceKind: 'skill' })
export class PayHpForPowerWithContract {
  @on(T.BeforeHit)
  static apply(ctx: Frame<T.BeforeHit>) {
    const { pet } = ctx.parent
    if (conditions.selfUsesSkill(ctx) && activeMark(pet, CONTRACT)) {
      ops.dealDamage(50)(ctx, [pet])
      ops.addPower(50)(ctx, [ctx.parent])
    }
  }
}

@effect({ id: 'consume-contract-for-critical', sourceKind: 'skill' })
export class ConsumeContractForCritical {
  @on(T.AfterUseSkillCheck)
  static setCritical(ctx: Frame<T.AfterUseSkillCheck>) {
    if (conditions.selfUsesSkill(ctx) && activeMark(ctx.parent.pet, CONTRACT))
      ops.setSureCrit(1)(ctx, [ctx.parent])
  }

  @on(T.OnHit)
  static pay(ctx: Frame<T.OnHit>) {
    const contract = activeMark(ctx.parent.pet, CONTRACT)
    if (conditions.selfUsesSkill(ctx) && contract) ops.removeMark()(ctx, [contract])
  }
}
