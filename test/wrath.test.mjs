import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AttackTargetOpinion, cancelled, nextTurn } from '@arcadia-eternity/content-sdk/testing'
import { createSuite } from './scenario.mjs'

const ns = 'seven-purgatories-community:'
const skill = name => ns + 'skill_' + name
const mark = name => ns + 'mark_' + name
const suite = createSuite()

async function encounter(t, moves, { bench = false } = {}) {
  const { project } = suite
  const players = project.defaultPlayers()
  players.forEach(player => { player.team = player.team.slice(0, 1) })
  const wrath = players[0].team[0]
  Object.assign(wrath, {
    species: project.environment.data.species.find(species => species.num === 334 && species.id.startsWith(ns)).id,
    ability: mark('ability_nushi'), emblem: mark('emblem_lizhi'), skills: moves.map(skill), level: 100,
  })
  const other = players[1].team[0]
  Object.assign(other, {
    species: 'pet_xiuxiu', ability: 'mark_ability_yanhuo', emblem: 'mark_emblem_nuhuo',
    skills: ['skill_qili', 'skill_lizhua'], level: 100,
  })
  if (bench) players[0].team.push({ ...other })
  let roll = 0.35
  const battle = await project.createBattle('wrath', {
    players, runtimeIds: true,
    battleOptions: { rng: { next: () => roll, nextInt: min => min } },
  })
  battle.playerA.activePet.currentHp = 5000000
  battle.playerB.activePet.currentHp = 5000000
  const events = []
  const errors = []
  battle.registerListener(event => {
    events.push(event)
    if (['ERROR', 'EFFECT_APPLY_FAIL'].includes(event.type)) errors.push(event)
  })
  const running = battle.startBattle().catch(cancelled)
  await battle.waitForInputReady()
  t.after(async () => {
    await battle.cleanup()
    await running
    assert.deepEqual(errors, [])
  })
  const [a, b] = [battle.playerA, battle.playerB]
  function select(p, name) {
    if (name === 'switch') return { type: 'switch-pet', player: p.id, pet: p.team[1].id }
    if (!name) {
      p.setDisabledSelections(p.getAvailableSkills())
      return { type: 'do-nothing', player: p.id }
    }
    const move = p.activePet.skills.find(move => move.baseId === name)
    assert.ok(move, name)
    return { type: 'use-skill', player: p.id, skill: move.id, target: move.base.target ?? AttackTargetOpinion.opponent }
  }
  async function round(left, right) {
    events.length = 0
    const done = nextTurn(battle)
    const idlePlayers = []
    for (const [p, name] of [[a, left === 'switch' ? left : left && skill(left)], [b, right]]) {
      assert.equal(battle.setSelection(select(p, name)), true)
      if (!name) idlePlayers.push(p)
    }
    await done
    for (const player of idlePlayers) player.setDisabledSelections([])
    return events.slice()
  }
  return { a, b, round, sample(value) { roll = value } }
}

const stage = (pet, id) => pet.marks.find(m => m.baseId === id && m.isActive && !m.isSuppressed)?.stack ?? 0
const rage = (events, player) => events
  .filter(e => e.type === 'RAGE_CHANGE' && e.data.player === player.id && e.data.reason === 'effect')
  .map(e => e.data.after - e.data.before)
const hits = (events, pet) => events.filter(e => e.type === 'DAMAGE' && e.data.target === pet.id).map(e => e.data.result)

test('怒视只在持有者出战且对手使用属性招式时回怒', async t => {
  const { a, round } = await encounter(t, ['fenkai'], { bench: true })
  a.currentRage = 20
  assert.deepEqual(rage(await round('fenkai', 'skill_qili'), a), [10])
  assert.equal(stage(a.activePet, 'stat_stage_spa_up'), 1)
  assert.deepEqual(rage(await round(undefined, 'skill_lizhua'), a), [])
  assert.deepEqual(rage(await round('switch', 'skill_qili'), a), [])
})

test('愤怒磁石区分39与40怒气 同一次吸取回复四分之一最大体力', async t => {
  const { a, b, round } = await encounter(t, ['fennucishi'])
  a.activePet.currentHp = 100
  for (const value of [39, 40]) {
    a.currentRage = 30
    b.currentRage = value
    const events = await round('fennucishi')
    assert.deepEqual(rage(events, b), value === 39 ? [] : [-20])
    assert.deepEqual(rage(events, a), value === 39 ? [] : [20])
    assert.equal(a.activePet.currentHp, value === 39 ? 100 : 100 + Math.floor(a.activePet.stat.maxHp / 4))
  }
})

test('怒瞳持续五回合 所受与造成的实际伤害分别返还十分之一与四分之一怒气', async t => {
  const { a, b, round } = await encounter(t, ['nutong', 'nuqimingyan', 'quansuo'])
  a.currentRage = 30
  let events = await round('nuqimingyan')
  assert.deepEqual(rage(events, a), [])
  b.activePet.currentHp = 5000000
  await round('nutong')
  assert.equal(a.activePet.marks.find(m => m.baseId === mark('nutong')).duration, 4)
  a.currentRage = 30
  events = await round('nuqimingyan', 'skill_lizhua')
  const expected = [Math.floor(hits(events, a.activePet)[0].hpLoss / 10), Math.floor(hits(events, b.activePet)[0].hpLoss / 4)]
  assert.deepEqual(rage(events, a).sort((a, b) => a - b), expected.sort((a, b) => a - b))
  await round('quansuo')
  assert.equal(stage(a.activePet, 'stat_stage_def_up'), 1)
  assert.equal(stage(a.activePet, 'stat_stage_spd_up'), 1)
  await round()
  await round()
  assert.equal(stage(a.activePet, mark('nutong')), 0)
  await round('quansuo')
  assert.equal(stage(a.activePet, 'stat_stage_def_up'), 2)
  assert.equal(stage(a.activePet, 'stat_stage_spd_up'), 1)
})

test('失去理智须持有防御强化 理智以同一次判定保留或削减两项强化', async t => {
  const { a, round, sample } = await encounter(t, ['nutong', 'quansuo', 'shiqulizhi'])
  a.currentRage = 30
  assert.deepEqual(rage(await round('shiqulizhi'), a), [])
  await round('nutong')
  await round('quansuo')
  for (const [roll, remaining] of [[0.25, 1], [0.75, 0]]) {
    a.currentRage = 30
    sample(roll)
    assert.deepEqual(rage(await round('shiqulizhi'), a), [80])
    for (const stat of ['def', 'spd']) assert.equal(stage(a.activePet, 'stat_stage_' + stat + '_up'), remaining)
  }
})

test('暴怒玄铁及旋转连锤用支付怒气后的数值判定暴击与连击', async t => {
  const { a, b, round } = await encounter(t, ['nutong', 'baonuxuantie', 'xuanzhuanlianchui'])
  async function attack(name, start) {
    b.activePet.currentHp = 5000000
    a.currentRage = start
    return hits(await round(name), b.activePet)
  }
  assert.equal((await attack('baonuxuantie', 95))[0].intent.crit, false)
  await attack('nutong', 50)
  assert.equal((await attack('baonuxuantie', 40))[0].intent.crit, false)
  assert.equal((await attack('baonuxuantie', 95))[0].intent.crit, true)
  assert.equal((await attack('xuanzhuanlianchui', 40))[0].origin.hitCount, 1)
  assert.equal((await attack('xuanzhuanlianchui', 95))[0].origin.hitCount, 2)
})

test('玄铁和星锤按当次余怒加威力与固伤 怒不可遏的回复只判定一次', async t => {
  const { a, b, round, sample } = await encounter(t, ['fennuxuantie', 'baonuxingchui', 'fennuxingchui', 'nubukee'])
  async function attack(name, balance) {
    a.currentRage = balance
    b.activePet.currentHp = 5000000
    return round(name)
  }
  const getDamage = async (name, balance) => hits(await attack(name, balance), b.activePet)[0]
  for (const name of ['fennuxuantie', 'baonuxingchui']) {
    const low = await getDamage(name, 30)
    const high = await getDamage(name, 90)
    assert.ok(high.dealtDamage > low.dealtDamage)
  }
  const bonus = await getDamage('fennuxingchui', 83)
  assert.equal(bonus.modifiedDamage - bonus.originalDamage, 68)
  assert.deepEqual(rage(await attack('nubukee', 100), a), [35])
  sample(0.75)
  assert.deepEqual(rage(await attack('nubukee', 100), a), [])
})

test('怒气修复服的特防弱化只在命中且触发5%概率时发生', async t => {
  const { a, b, round, sample } = await encounter(t, ['nuqi'])
  for (const [roll, expected] of [[0.35, 0], [0.02, 1]]) {
    sample(roll)
    a.currentRage = 20
    b.activePet.currentHp = 5000000
    await round('nuqi')
    assert.equal(stage(b.activePet, 'stat_stage_spd_down'), expected)
  }
})
