import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AttackTargetOpinion } from '@arcadia-eternity/content-sdk/testing'
import { createSuite } from './scenario.mjs'

const { scenario } = createSuite()
const ns = 'seven-purgatories-community:'
const move = name => ns + 'skill_' + name
const mark = name => ns + 'mark_' + name
const has = (pet, id) => pet.marks.some(m => m.baseId === id && m.isActive)
const stages = (pet, suffix) => pet.marks.filter(m => m.isActive && m.baseId.startsWith('stat_stage_')
  && m.baseId.endsWith(suffix)).reduce((total, m) => total + m.stack, 0)

async function duel(t, left, right, options = {}) {
  const game = await scenario(t, {
    left: 'pet_yilidan', right: 'pet_yilidan', leftMoves: left.map(move), rightMoves: right.map(move), ...options,
  })
  game.battle.random = () => 0.4
  return game
}

test('猎魔血印按强化级数扣血，吸取灵魂仅回复命中当回合的实际损失', async t => {
  const { a, b, round } = await duel(t, ['liemoxueyin', 'xiqulinghun'], ['guilian', 'yingyi'])
  const caster = a.activePet
  const victim = b.activePet
  caster.currentHp = 100
  await round(move('liemoxueyin'), move('guilian'))
  assert.ok(has(victim, mark('liemoxueyin')))
  const initial = victim.currentHp
  await round(undefined, move('yingyi'))
  assert.equal(initial - victim.currentHp, 60)
  assert.equal(caster.currentHp, 100)
  await round(move('xiqulinghun'))
  assert.equal(caster.currentHp, 160)
  await round()
  assert.equal(caster.currentHp, 160)
})

test('暗影寄生阻止吸取灵魂回复，魔祭在主动换场时削弱新精灵', async t => {
  const { a, b, round } = await duel(t, ['anyingjisheng', 'moji'], ['liemoxueyin', 'xiqulinghun'], {
    rightReserve: 'pet_yilidan',
  })
  await round(move('anyingjisheng'), move('liemoxueyin'))
  assert.ok(has(b.activePet, mark('anyingjisheng')))
  const before = b.activePet.currentHp
  await round(move('moji'), move('xiqulinghun'))
  assert.equal(b.activePet.currentHp, before)
  assert.ok(has(b.activePet, mark('moji')))
  const original = b.activePet
  await round(undefined, 'switch')
  assert.notEqual(b.activePet, original)
  assert.equal(stages(b.activePet, '_down'), 1)
  assert.equal(has(original, mark('moji')), false)
  assert.equal(stages(a.activePet, '_down'), 0)
})

test('剪切有印时直接伤害增加50%，猎魔煞影对带印目标必中', async t => {
  const { a, b, battle, round } = await duel(t, ['jianqie', 'liemoxueyin', 'liemoshaying'], ['yingyi'])
  const target = b.activePet
  const full = target.currentHp
  await round(move('jianqie'))
  const plain = full - target.currentHp
  await round(move('liemoxueyin'))
  target.currentHp = full
  await round(move('jianqie'))
  assert.ok(Math.abs((full - target.currentHp - 20) - plain * 1.5) <= 1)
  battle.random = () => 0.9999
  const before = target.currentHp
  await round(move('liemoshaying'))
  assert.ok(before - target.currentHp > 20)
  assert.equal(a.activePet.skills.find(s => s.baseId === move('liemoshaying')).base.priority, 1)
})

test('必杀将环境变为夜幕，恐怖纹章使15%这一掷命中恐惧', async t => {
  const { a, b, battle, round } = await duel(t, ['emoshenpanri'], ['yingyi'])
  battle.random = () => 0.15
  a.currentRage = 100
  await round(move('emoshenpanri'))
  assert.ok(has(b.activePet, 'mark_kongju'))
  assert.ok(has(battle, 'mark_global_yemu'))
})

test('暗影牢笼在命中时削弱速度，食魔直接击倒后随机强化一次', async t => {
  const { a, b, battle, round } = await duel(t, ['anyinglaolong', 'shimo'], ['yingyi'], {rightReserve: 'pet_yilidan'})
  battle.random = () => 0.29
  await round(move('anyinglaolong'))
  assert.ok(has(b.activePet, 'stat_stage_spe_down'))
  b.activePet.currentHp = 1
  // The KO enters the replacement input window before a new turn can start.
  const ended = new Promise(resolve => {
    battle.registerListener(event => {
      if (event.type === 'TURN_END') resolve()
    })
  })
  const cast = a.activePet.skills.find(s => s.baseId === move('shimo'))
  assert.ok(battle.setSelection({ type: 'use-skill', player: a.id, skill: cast.id, target: cast.base.target ?? AttackTargetOpinion.opponent }))
  b.setDisabledSelections(b.getAvailableSkills())
  assert.ok(battle.setSelection({ type: 'do-nothing', player: b.id }))
  b.setDisabledSelections([])
  await ended
  assert.equal(stages(a.activePet, '_up'), 1)
})

test('傲气按总强化级数减伤，恐怖光环在对手强化领先时提高威力', async t => {
  const { a, b, round } = await duel(t, ['kongbuguanghuan', 'yingyi'], ['yingyi'])
  const victim = b.activePet
  const max = victim.currentHp
  await round(move('kongbuguanghuan'))
  const plain = max - victim.currentHp
  await round(undefined, move('yingyi'))
  victim.currentHp = max
  await round(move('kongbuguanghuan'))
  const boostedAgainstPride = max - victim.currentHp
  // Raising speed cannot itself alter special damage. A 120-power attack meets the 5% reduction.
  assert.ok(boostedAgainstPride > plain * 1.20 && boostedAgainstPride < plain * 1.30)
  await round(move('yingyi'))
  victim.currentHp = max
  await round(move('kongbuguanghuan'))
  assert.equal(max - victim.currentHp, plain)
  assert.equal(stages(a.activePet, '_up'), stages(victim, '_up'))
})
