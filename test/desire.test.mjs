import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSuite } from './scenario.mjs'

const { scenario } = createSuite()
const ns = 'seven-purgatories-community:'
const skill = name => ns + 'skill_' + name
const mark = name => ns + 'mark_' + name
const stacks = (pet, id) => pet.marks.find(m => m.baseId === id && m.isActive)?.stack ?? 0
const shadows = pet => stacks(pet, mark('yingzi'))

async function mirror(t, moves, rival = ['skill_zhuangji']) {
  const s = await scenario(t, {
    left: 'pet_moliya', right: 'pet_moliya',
    leftMoves: moves.map(skill), rightMoves: rival,
    seed: 'purgatory-shadow',
  })
  s.battle.random = () => 0.5
  const round = async (left, right) => {
    s.a.currentRage = s.b.currentRage = 100
    await s.round(left && skill(left), right)
  }
  return { ...s, round }
}

test('影子纹章开场给双方各一层，聚影仅按实际增加层数治疗，满六层的逆袭耗尽影子', async t => {
  const { a, b, round } = await mirror(t, ['juying', 'yingmodenixi'])
  const pet = a.activePet
  assert.equal(shadows(pet), 1)
  assert.equal(shadows(b.activePet), 1)
  pet.currentHp = 50
  let gained = 0
  while (gained < 5) {
    const before = shadows(pet)
    await round('juying')
    const delta = shadows(pet) - before
    assert.ok(delta >= 1 && delta <= 3)
    gained += delta
    assert.equal(pet.currentHp, 50 + 20 * gained)
  }
  await round('juying')
  assert.equal(shadows(pet), 6)
  assert.equal(pet.currentHp, 150)
  await round('yingmodenixi')
  assert.equal(shadows(pet), 0)
  assert.equal(shadows(b.activePet), 1)
})

test('无影影响下回合速度，影子模仿复制强化且仅消耗自己的影子', async t => {
  const { a, b, round } = await mirror(t, ['yingziboduo', 'yingzimofang'], [skill('yinghua')])
  const speed = b.activePet.stat.spe
  await round('yingziboduo')
  assert.equal(shadows(a.activePet), 2)
  assert.equal(b.activePet.stat.spe, speed - 20)
  await round('yingziboduo')
  assert.equal(shadows(a.activePet), 2)
  assert.equal(b.activePet.stat.spe, speed)
  await round('yingziboduo', skill('yinghua'))
  await round('yingzimofang')
  assert.equal(stacks(a.activePet, 'stat_stage_spe_up'), 1)
  assert.equal(stacks(b.activePet, 'stat_stage_spe_up'), 1)
  assert.equal(shadows(a.activePet), 2)
})

test('影子替身仅抵消一次伤害的一半，影子不足时无法再次生成', async t => {
  const { a, round } = await mirror(t, ['yingzitishen'])
  const pet = a.activePet
  await round('yingzitishen')
  assert.equal(shadows(pet), 0)
  assert.equal(stacks(pet, mark('yingzitishen')), 1)
  const start = pet.currentHp
  await round(undefined, 'skill_zhuangji')
  const reduced = start - pet.currentHp
  assert.equal(stacks(pet, mark('yingzitishen')), 0)
  await round('yingzitishen')
  assert.equal(stacks(pet, mark('yingzitishen')), 0)
  const before = pet.currentHp
  await round(undefined, 'skill_zhuangji')
  const normal = before - pet.currentHp
  assert.ok(reduced > 0 && Math.abs(normal - reduced * 2) <= 1, JSON.stringify({ normal, reduced }))
})

test('飞散蝙蝠两段即使落空也加影子，三段落空没有影子', async t => {
  const { a, b, battle, round } = await mirror(t, ['feisanbianfu'])
  battle.random = () => 0.99999
  const originalInt = battle.randomInt.bind(battle)
  let hitCount = 2
  battle.randomInt = (min, max) => min === 2 && max === 3 ? hitCount : originalInt(min, max)
  const before = b.activePet.currentHp
  await round('feisanbianfu')
  assert.equal(b.activePet.currentHp, before)
  assert.equal(shadows(a.activePet), 2)
  hitCount = 3
  await round('feisanbianfu')
  assert.equal(b.activePet.currentHp, before)
  assert.equal(shadows(a.activePet), 2)
})

test('影之黑枪在有两层时暴击，黑刃耗一层提高本击威力', async t => {
  const { a, b, battle, round } = await mirror(t, ['yingzhiheiqiang', 'juying', 'heiren'])
  const hits = []
  battle.registerListener(m => { if (m.type === 'DAMAGE') hits.push(m.data) })
  await round('yingzhiheiqiang')
  assert.equal(hits.at(-1).isCrit, false)
  assert.equal(shadows(a.activePet), 1)
  await round('heiren')
  const boosted = hits.at(-1).damage
  assert.equal(shadows(a.activePet), 0)
  await round('heiren')
  assert.ok(boosted > hits.at(-1).damage)
  b.activePet.currentHp = b.activePet.stat.maxHp
  while (shadows(a.activePet) < 2) await round('juying')
  const before = shadows(a.activePet)
  await round('yingzhiheiqiang')
  assert.equal(hits.at(-1).isCrit, true)
  assert.equal(shadows(a.activePet), before - 2)
})

test('影之触对同一目标增加50%伤害，吸血蝙蝠按实际造成的伤害恢复', async t => {
  const { a, b, round } = await mirror(t, ['yingzhichu', 'xixuebianfu'])
  const target = b.activePet
  const maximum = target.stat.maxHp
  await round('yingzhichu')
  const boosted = maximum - target.currentHp
  assert.equal(shadows(a.activePet), 0)
  target.currentHp = maximum
  await round('yingzhichu')
  const normal = maximum - target.currentHp
  assert.ok(normal > 0 && Math.abs(boosted - normal * 1.5) <= 1)
  target.currentHp = maximum
  a.activePet.currentHp = 50
  await round('xixuebianfu')
  assert.equal(a.activePet.currentHp, 50 + Math.floor((maximum - target.currentHp) / 2))
})

test('影之禁锢在不足两层时保留影子，付足两层时阻止对手使用物攻技', async t => {
  const { a, b, round } = await mirror(t, ['yingzhijingu', 'juying'])
  await round('yingzhijingu')
  assert.equal(shadows(a.activePet), 1)
  assert.equal(stacks(b.activePet, 'mark_jingu'), 0)
  await round('juying')
  const before = shadows(a.activePet)
  await round('yingzhijingu')
  assert.equal(shadows(a.activePet), before - 2)
  assert.equal(stacks(b.activePet, 'mark_jingu'), 1)
  const hp = a.activePet.currentHp
  await round(undefined, 'skill_zhuangji')
  assert.equal(a.activePet.currentHp, hp)
})

test('影子在换场后保留原有层数', async t => {
  const { a, battle, round } = await scenario(t, {
    left: 'pet_moliya', leftMoves: [skill('juying')], leftReserve: 'pet_yilidan',
    right: 'pet_moliya', rightMoves: ['skill_zhuangji'],
  })
  battle.random = () => 0.5
  const pet = a.activePet
  a.currentRage = 100
  await round(skill('juying'))
  const saved = shadows(pet)
  assert.ok(saved > 1)
  await round('switch')
  assert.equal(shadows(pet), saved)
  await round('switch')
  assert.equal(a.activePet, pet)
  assert.equal(shadows(pet), saved)
})
