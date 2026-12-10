import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSuite } from './scenario.mjs'

const { scenario } = createSuite()
const ns = 'seven-purgatories-community:'
const move = id => ns + 'skill_' + id
const contract = ns + 'mark_moguiqiyue'
const active = (pet, id) => pet.marks.find(mark => mark.isActive && mark.baseId === id)

async function duel(t, left, right = ['moguang']) {
  const result = await scenario(t, {
    left: 'pet_yilita', right: 'pet_yilita', leftMoves: left.map(move), rightMoves: right.map(move),
  })
  result.a.activePet.currentHp = 5000000
  result.b.activePet.currentHp = 5000000
  result.battle.random = () => 0.5
  const events = []
  result.battle.registerListener(event => events.push(event))
  async function cast(id, rival) {
    events.length = 0
    result.b.activePet.currentHp = 5000000
    await result.round(id && move(id), rival && move(rival))
  }
  return { ...result, cast, events }
}

test('魔鬼契约和纹章分别提高75特攻与50特防 噬魔盛宴只在命中时消费契约', async t => {
  const { a, b, battle, cast, events } = await duel(t, ['moguiqiyue', 'shimoshengyan'])
  const pet = a.activePet
  const { spa, spd } = pet.stat
  await cast('moguiqiyue')
  assert.ok(active(pet, contract))
  assert.equal(pet.stat.spa, spa + 75)
  assert.equal(pet.stat.spd, spd + 50)
  await cast('moguiqiyue')
  assert.equal(pet.stat.spa, spa + 75)
  a.currentRage = 100
  battle.random = () => 0.99999
  await cast('shimoshengyan')
  assert.ok(active(pet, contract))
  assert.ok(events.some(m => m.type === 'SKILL_MISS'))
  battle.random = () => 0.5
  a.currentRage = 100
  await cast('shimoshengyan')
  assert.equal(events.find(m => m.type === 'DAMAGE' && m.data.target === b.activePet.id).data.isCrit, true)
  assert.equal(active(pet, contract), undefined)
  assert.equal(pet.stat.spa, spa)
  assert.equal(pet.stat.spd, spd)
  a.currentRage = 100
  await cast('shimoshengyan')
  assert.equal(events.find(m => m.type === 'DAMAGE').data.isCrit, false)
})

test('生命分流在技能费用支付后消耗剩余怒气 有契约则按2.5倍回复', async t => {
  const { a, cast, events } = await duel(t, ['shengmingfenliu', 'moguiqiyue'])
  for (const [withContract, healed] of [[false, 54], [true, 67]]) {
    if (withContract) {
      a.currentRage = 40
      await cast('moguiqiyue')
    }
    a.currentRage = 37
    a.activePet.currentHp = 1
    await cast('shengmingfenliu')
    assert.equal(a.activePet.currentHp, 1 + healed)
    const charges = events.filter(m => m.type === 'RAGE_CHANGE' && m.data.reason === 'effect' && m.data.player === a.id)
    assert.deepEqual(charges.map(m => [m.data.before, m.data.after]), [[27, 0]])
  }
})

test('恶魔之爪和暗影苦痛随契约施加强力流血与额外特攻弱化', async t => {
  const { a, b, cast } = await duel(t, ['moguiqiyue', 'emozhizhao', 'anyingkutong'])
  await cast('emozhizhao')
  assert.equal(active(b.activePet, 'mark_qiangliliuxie'), undefined)
  a.currentRage = 100
  await cast('anyingkutong')
  assert.equal(active(b.activePet, 'stat_stage_def_down')?.stack, 1)
  assert.equal(active(b.activePet, 'stat_stage_spa_down'), undefined)
  await cast('moguiqiyue')
  await cast('emozhizhao')
  assert.equal(active(b.activePet, 'mark_qiangliliuxie')?.stack, 50)
  a.currentRage = 100
  await cast('anyingkutong')
  assert.equal(active(b.activePet, 'stat_stage_def_down')?.stack, 2)
  assert.equal(active(b.activePet, 'stat_stage_spa_down')?.stack, 1)
})

test('契约下意志夺取转移10怒 黑暗光环额外回复20怒', async t => {
  const { a, b, cast, events } = await duel(t, ['moguiqiyue', 'yizhiduoqu', 'heianguanghuan'])
  await cast('moguiqiyue')
  a.currentRage = b.currentRage = 60
  await cast('yizhiduoqu')
  const changes = () => events.filter(m => m.type === 'RAGE_CHANGE' && m.data.reason === 'effect')
    .map(m => [m.data.player, m.data.after - m.data.before])
  assert.deepEqual(changes(), [[b.id, -10], [a.id, 10]])
  a.currentRage = 60
  await cast('heianguanghuan')
  assert.deepEqual(changes(), [[a.id, 20]])
  assert.equal(active(a.activePet, 'stat_stage_spe_up')?.stack, 1)
})

test('魔影仅在契约下优先于提速对手 虚无只降低对方普通招式命中', async t => {
  const { a, b, battle, cast, events } = await duel(t, ['moguiqiyue', 'moying'], ['heianguanghuan', 'moguang'])
  await cast(undefined, 'heianguanghuan')
  assert.ok(b.activePet.stat.spe > a.activePet.stat.spe)
  const turns = () => events.filter(m => m.type === 'SKILL_USE').map(m => m.data.user)
  await cast('moying', 'moguang')
  assert.deepEqual(turns(), [b.activePet.id, a.activePet.id])
  await cast('moguiqiyue')
  a.currentRage = b.currentRage = 100
  battle.random = () => 0.8
  await cast('moying', 'moguang')
  assert.deepEqual(turns(), [a.activePet.id, b.activePet.id])
  assert.deepEqual(events.filter(m => m.type === 'SKILL_MISS').map(m => m.data.user), [b.activePet.id])
})

test('契约中牺牲之力支付50体力 暗影冲击提升本击威力', async t => {
  const { a, b, cast, events } = await duel(t, ['moguiqiyue', 'xishengzhili', 'anyingchongji', 'heianlongzhao'])
  const foeDamage = () => events.find(m => m.type === 'DAMAGE' && m.data.target === b.activePet.id).data.damage
  const hp = a.activePet.currentHp
  a.currentRage = 100
  await cast('xishengzhili')
  assert.equal(a.activePet.currentHp, hp)
  await cast('anyingchongji')
  const first = foeDamage()
  await cast('heianlongzhao')
  assert.ok(first < foeDamage())
  await cast('moguiqiyue')
  a.currentRage = 100
  await cast('xishengzhili')
  assert.equal(a.activePet.currentHp, hp - 50)
  const sacrifice = foeDamage()
  await cast('anyingchongji')
  const shadow = foeDamage()
  await cast('heianlongzhao')
  assert.ok(sacrifice > shadow && shadow > foeDamage())
})
