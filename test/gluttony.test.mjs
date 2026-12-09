import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSuite } from './scenario.mjs'

const suite = createSuite()
const ns = 'seven-purgatories-community:'
const skill = name => name?.startsWith('base:') ? 'skill_' + name.slice(5) : name && ns + 'skill_' + name
const has = (pet, id) => pet.marks.some(m => m.baseId === id && m.isActive)

async function scenario(t, left, right = ['eshi'], { fireOpponent = false, level = 100 } = {}) {
  const game = await suite.scenario(t, {
    left: 'pet_bulimiya', right: fireOpponent ? 'pet_chiyanshou' : 'pet_bulimiya',
    leftMoves: left.map(skill), rightMoves: right.map(skill), leftLevel: level, seed: 'bulimiya',
  })
  game.battle.random = () => 0.4
  return { ...game, round: (left, right) => game.round(skill(left), skill(right)) }
}

test('撞击命中低于100时按当前体力回复9% 属性技能不触发', async t => {
  const { a, b, round } = await scenario(t, ['zhuangji', 'eshi'])
  a.activePet.currentHp = 200
  const initial = b.activePet.currentHp
  await round('zhuangji')
  const dealt = initial - b.activePet.currentHp
  assert.ok(dealt > 0 && dealt < 100, 'damage ' + dealt)
  assert.equal(a.activePet.currentHp, 218)
  await round('eshi')
  assert.equal(a.activePet.currentHp, 218)
  assert.ok(has(a.activePet, 'stat_stage_atk_up'))
})

test('食凶阵仅在使用技能的后续五回合返还怒气', async t => {
  const { a, b, round } = await scenario(t, ['shixiongzhen', 'eshi'])
  const icon = ns + 'mark_shixiongzhen'
  await round('shixiongzhen')
  assert.ok(has(a.activePet, icon))
  for (let turn = 1; turn <= 6; turn++) {
    a.currentRage = b.currentRage = 40
    await round('eshi', 'eshi')
    assert.equal(a.currentRage - b.currentRage, turn <= 5 ? 15 : 0, 'round ' + turn)
    assert.equal(has(a.activePet, icon), turn < 5)
  }
})

test('腐烂支付50体力 噬魂附加最大体力13%的伤害', async t => {
  const { a, b, round } = await scenario(t, ['fulan', 'shihun'])
  const before = a.activePet.currentHp
  a.currentRage = 100
  const targetHp = b.activePet.currentHp
  await round('fulan')
  assert.equal(before - a.activePet.currentHp, 50)
  assert.ok(targetHp - b.activePet.currentHp >= 100)
  const nextHp = b.activePet.currentHp
  await round('shihun')
  assert.ok(nextHp - b.activePet.currentHp >= Math.min(115, Math.floor(before * 0.13)))
})

test('虚食移除20点对手怒气 大食宴仅吸收一项强化的一级', async t => {
  const { a, b, battle, round } = await scenario(t, ['xushi', 'dashiyan'], ['eshi'])
  await round(undefined, 'eshi')
  await round(undefined, 'eshi')
  const boost = p => p.marks.find(m => m.baseId === 'stat_stage_atk_up' && m.isActive)?.stack ?? 0
  assert.equal(boost(b.activePet), 2)
  a.currentRage = 100
  battle.random = () => 0.3
  await round('dashiyan')
  assert.equal(boost(a.activePet), 1)
  assert.equal(boost(b.activePet), 0)
  b.currentRage = 55
  const debits = []
  battle.registerListener(msg => {
    if (msg.type === 'RAGE_CHANGE' && msg.data.player === b.id && msg.data.before > msg.data.after)
      debits.push(msg.data.before - msg.data.after)
  })
  await round('xushi')
  assert.deepEqual(debits, [20])
})

test('贪食纹章可通过恶食解除自身不良状态', async t => {
  const { a, battle, round } = await scenario(t, ['eshi', 'zhuangji'], ['base:zouhuo'], { fireOpponent: true })
  battle.random = () => 0.2
  await round(undefined, 'base:zouhuo')
  assert.ok(has(a.activePet, 'mark_shaoshang'))
  await round('zhuangji', 'base:zouhuo')
  assert.ok(has(a.activePet, 'mark_shaoshang'))
  await round('eshi')
  assert.equal(has(a.activePet, 'mark_shaoshang'), false)
})


test('肉钩被其他技能打断后需要重新连续命中三次', async t => {
  const { a, b, battle, round } = await scenario(t, ['rougou', 'eshi'], ['eshi'], { level: 60 })
  battle.random = () => 0.4
  for (const [move, expected] of [['rougou', false], ['rougou', false], ['eshi', false], ['rougou', false], ['rougou', false], ['rougou', true]]) {
    a.currentRage = 100
    await round(move)
    assert.equal(has(b.activePet, 'mark_haipa'), expected)
  }
})

test('暴食小伤害在接下来三回合提高对手受到的伤害', async t => {
  const { a, b, battle, round } = await scenario(t, ['zhuangji', 'baoshi'], ['eshi'], { level: 60 })
  battle.random = () => 0.4
  const target = b.activePet
  async function damage(move) {
    const before = target.currentHp
    a.currentRage = 100
    await round(move)
    return before - target.currentHp
  }
  const initial = await damage('zhuangji')
  const trigger = await damage('baoshi')
  const vulnerable = ns + 'mark_yishang_sanhuihe'
  assert.ok(trigger > 0 && trigger < 100)
  assert.ok(has(target, vulnerable))
  for (let i = 0; i < 3; i++) {
    assert.ok((await damage('zhuangji')) > initial)
    assert.equal(has(target, vulnerable), i < 2)
  }
  assert.equal(await damage('zhuangji'), initial)
})
