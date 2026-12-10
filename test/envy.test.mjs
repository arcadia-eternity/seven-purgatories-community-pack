import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSuite } from './scenario.mjs'

const { scenario } = createSuite()
const ns = 'seven-purgatories-community:'
const skill = name => ns + 'skill_' + name
const mark = name => ns + 'mark_' + name
const has = (pet, id) => pet.marks.some(m => m.isActive && m.baseId === id)

async function mirror(t, leftMoves, rightMoves, rightReserve, leftReserve) {
  const s = await scenario(t, {
    left: 'pet_hanniba', right: 'pet_hanniba',
    leftMoves: leftMoves.map(skill), rightMoves: rightMoves.map(skill),
    leftReserve, rightReserve, seed: 'hannibal',
  })
  const events = []
  s.a.activePet.currentHp = s.b.activePet.currentHp = 5000000
  s.b.team[1] && (s.b.team[1].currentHp = 5000000)
  s.battle.random = () => 0.25
  s.battle.registerListener(e => { if (e.type === 'DAMAGE') events.push(e.data) })
  async function round(left, right) {
    events.length = 0
    for (const player of [s.a, s.b]) player.currentRage = 100
    await s.round(left === 'switch' ? left : left && skill(left), right === 'switch' ? right : right && skill(right))
    return [...events]
  }
  return { ...s, round }
}

test('记恨在回合末比较双方伤害 只为满足条件的下一回合增加暴击率', async t => {
  const { a, b, round } = await mirror(t, ['jihen', 'ansha'], ['ansha'])
  const opening = await round('jihen', 'ansha')
  assert.equal(has(a.activePet, mark('jihen')), false)
  const sent = opening.find(e => e.target === b.activePet.id)
  const received = opening.find(e => e.target === a.activePet.id)
  assert.ok(sent && received && received.damage > sent.damage)
  b.activePet.currentHp = 5000000
  assert.equal((await round('ansha'))[0].isCrit, true)
  b.activePet.currentHp = 5000000
  assert.equal((await round('ansha'))[0].isCrit, false)
})

test('记恨命中后只激活使用者的技能实例 换下后重置', async t => {
  const { a, b, round } = await mirror(t, ['jihen', 'ansha'], ['jihen', 'ansha'], undefined, 'pet_hanni')
  const owner = a.activePet
  const rival = b.activePet
  const hitOn = (events, pet) => events.find(event => event.target === pet.id)

  owner.skills[0].accuracy = 0
  await round('jihen', 'ansha')
  assert.equal(hitOn(await round('ansha'), rival)?.isCrit, false)

  owner.skills[0].accuracy = 100
  await round('jihen', 'ansha')
  assert.equal(hitOn(await round(undefined, 'ansha'), owner)?.isCrit, false)
  assert.equal(hitOn(await round('ansha'), rival)?.isCrit, true)

  await round('switch')
  await round('switch')
  assert.equal(a.activePet, owner)
  await round(undefined, 'ansha')
  assert.equal(hitOn(await round('ansha'), rival)?.isCrit, false)
})

test('嫉妒逐项比较五种能力 有高有低时不减伤 技能只清除物防强化', async t => {
  const { a, b, round } = await mirror(t, ['jinzhang', 'jidu'], ['guili', 'ansha'])
  const full = (await round(undefined, 'ansha'))[0].damage
  await round(undefined, 'guili')
  a.activePet.currentHp = 5000000
  assert.ok(Math.abs((await round(undefined, 'ansha'))[0].damage - full * 0.9) <= 1)
  await round('jinzhang')
  a.activePet.currentHp = 5000000
  assert.equal((await round(undefined, 'ansha'))[0].damage, full)
  await round('jidu')
  assert.equal(has(b.activePet, 'stat_stage_def_up'), false)
  assert.equal(has(b.activePet, 'stat_stage_spd_up'), true)
})

test('阴暗只在技能未命中的下一回合减少四分之三的伤害', async t => {
  const { a, round } = await mirror(t, ['heixi'], ['ansha'])
  a.activePet.skills[0].accuracy = 0
  const normal = (await round('heixi', 'ansha'))[0].damage
  a.activePet.currentHp = 5000000
  const defended = (await round(undefined, 'ansha'))[0].damage
  a.activePet.currentHp = 5000000
  assert.ok(Math.abs(normal / 4 - defended) <= 1)
  assert.equal((await round(undefined, 'ansha'))[0].damage, normal)
})

test('黑袭未暴击时增加45威力 吮袭按实际失去的体力治疗 恨之入骨附加30层流血', async t => {
  const { a, b, battle, round } = await mirror(t, ['heixi', 'ansha', 'shunxi', 'henzhirugu'], ['ansha'])
  const resetTarget = () => { b.activePet.currentHp = 5000000 }
  const strike = async move => { resetTarget(); return (await round(move))[0] }
  assert.ok((await strike('heixi')).damage > (await strike('ansha')).damage)
  a.activePet.currentHp = 50
  const drained = await strike('shunxi')
  assert.equal(a.activePet.currentHp, 50 + Math.floor(drained.result.hpLoss / 2))
  battle.random = () => 0.01
  assert.ok((await strike('heixi')).damage < (await strike('ansha')).damage)
  a.activePet.currentHp = 50
  assert.equal((await strike('shunxi')).isCrit, true)
  assert.equal(a.activePet.currentHp, 50)
  await strike('henzhirugu')
  assert.equal(has(b.activePet, 'mark_liuxie'), false)
  battle.random = () => 0.25
  await strike('henzhirugu')
  assert.equal(b.activePet.marks.find(m => m.baseId === 'mark_liuxie')?.stack, 30)
})

test('诋毁仅扣换入者90体力 压抑根据对方当前存活数结算连击', async t => {
  const { b, round } = await mirror(t, ['dihui', 'yayi'], ['ansha'], 'pet_hanni')
  const first = b.activePet
  const reserve = b.team[1]
  const hp = reserve.currentHp
  const attack = await round('yayi')
  assert.equal(attack[0].result.origin.hitCount, 2)
  first.currentHp = first.stat.maxHp
  await round('dihui')
  assert.ok(has(first, mark('dihui')))
  await round(undefined, 'switch')
  assert.equal(reserve.currentHp, hp - 90)
  assert.equal(has(first, mark('dihui')), false)
  assert.equal(has(reserve, mark('dihui')), false)
  first.currentHp = 0
  first.isAlive = false
  const second = await round('yayi')
  assert.equal(second[0].result.origin.hitCount, 1)
})

test('超越击败对手时按命中前的剩余体力回复 非致死攻击没有治疗', async t => {
  const { a, b, round } = await mirror(t, ['chaoyue'], ['ansha'], 'pet_hanni')
  a.activePet.currentHp = 50
  await round('chaoyue')
  assert.equal(a.activePet.currentHp, 50)
  b.activePet.currentHp = 17
  await round('chaoyue')
  assert.equal(a.activePet.currentHp, 67)
})
