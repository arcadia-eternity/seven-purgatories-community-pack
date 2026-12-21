import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cancelled, nextTurn } from '@arcadia-eternity/content-sdk/testing'
import { createSuite } from './scenario.mjs'

const ns = 'seven-purgatories-community:'
const skill = suffix => ns + 'skill_' + suffix
const mark = suffix => ns + 'mark_' + suffix
const activeMark = (pet, id) => pet.marks.find(m => m.isActive && m.baseId === id)
const decreases = pet => pet.marks.filter(m => m.isActive && m.baseId.startsWith('stat_stage_') && m.level < 0)
const suite = createSuite()

async function battleFor(t, moves, normal = false) {
  const { project } = suite
  const players = project.defaultPlayers()
  for (const player of players) {
    player.team = [{
      ...player.team[0],
      species: ns + 'pet_tairuinasi',
      name: '泰瑞纳斯', level: 100, nature: 'Hardy',
      skills: moves.map(skill), ability: mark('ability_duoluo'), emblem: mark('emblem_kesi'),
    }]
  }
  if (normal) Object.assign(players[1].team[0], {
    species: 'pet_fala', name: '法拉', skills: ['skill_zhuangji'], ability: 'mark_ability_rumeng', emblem: 'mark_emblem_meihuo',
  })
  const battle = await project.createBattle('weakness-rounds', {
    players, runtimeIds: true,
    battleOptions: { rng: { next: () => 0.5, nextInt: (min, max) => Math.floor((min + max) / 2) } },
  })
  const events = []
  battle.registerListener(event => events.push(event))
  const running = battle.startBattle().catch(cancelled)
  await battle.waitForInputReady()
  t.after(async () => {
    await battle.cleanup()
    await running
    assert.deepEqual(events.filter(e => ['EFFECT_APPLY_FAIL', 'ERROR'].includes(e.type)), [])
  })
  const a = battle.playerA, b = battle.playerB
  function select(player, id) {
    if (id) {
      const move = player.activePet.skills.find(s => s.baseId === id)
      assert.ok(move, id)
      assert.ok(battle.setSelection({ type: 'use-skill', player: player.id, skill: move.id, target: move.base.target ?? 'opponent' }))
      return false
    } else {
      player.setDisabledSelections(player.getAvailableSkills())
      assert.ok(battle.setSelection({ type: 'do-nothing', player: player.id }))
      return true
    }
  }
  async function round(left, right, end = false) {
    const from = events.length
    a.currentRage = b.currentRage = 100
    const finished = end ? running : nextTurn(battle)
    const idlePlayers = []
    if (select(a, left && skill(left))) idlePlayers.push(a)
    if (select(b, right && (normal ? right : skill(right)))) idlePlayers.push(b)
    await finished
    for (const player of idlePlayers) player.setDisabledSelections([])
    return events.slice(from)
  }
  return { a: a.activePet, b: b.activePet, battle, round }
}

test('堕落只在攻击弱化目标时回复一次，魔化死光在同一次伤害附加30点', async t => {
  const { a, b, round } = await battleFor(t, ['wulitunshi', 'mohuasiguang', 'anzhijuexing'])
  a.currentHp = 100
  await round('anzhijuexing')
  assert.ok(activeMark(a, 'stat_stage_spa_up'))
  assert.equal(activeMark(a, 'stat_stage_atk_up'), undefined)
  const direct = events => events.filter(e => e.type === 'DAMAGE' && e.data.target === b.id)
  const baseline = direct(await round('mohuasiguang'))
  assert.equal(baseline.length, 1)
  assert.equal(a.currentHp, 100)
  await round('wulitunshi')
  assert.deepEqual(decreases(b).map(m => m.statType).sort(), ['atk', 'spa'])
  assert.equal(a.currentHp, 100)
  b.currentHp = b.stat.maxHp
  const events = await round('mohuasiguang')
  assert.equal(direct(events).length, 1)
  assert.equal(direct(events)[0].data.damage, baseline[0].data.damage + 30)
  assert.deepEqual(events.filter(e => e.type === 'HEAL' && e.data.target === a.id).map(e => e.data.amount), [30])
  await round('anzhijuexing')
  assert.equal(activeMark(a, 'stat_stage_atk_up')?.level, 1)
  assert.equal(activeMark(a, 'stat_stage_spa_up')?.level, 2)
})

test('虚弱斩杀在第五级弱化开始翻倍，绝情打击从第一级开始提升威力', async t => {
  const { b, round } = await battleFor(t, ['wulitunshi', 'chihuan', 'xuruozhansha', 'jueqingdaji'])
  async function damage(move) {
    b.currentHp = b.stat.maxHp
    const hit = (await round(move)).find(e => e.type === 'DAMAGE' && e.data.target === b.id)
    return hit.data.damage
  }
  const base = await damage('jueqingdaji')
  await round('wulitunshi')
  assert.ok((await damage('jueqingdaji')) > base)
  await round('wulitunshi')
  assert.equal(decreases(b).reduce((n, m) => n - m.level, 0), 4)
  const atFour = await damage('xuruozhansha')
  await round('chihuan')
  assert.equal(decreases(b).reduce((n, m) => n - m.level, 0), 5)
  const atFive = await damage('xuruozhansha')
  assert.ok(Math.abs(atFive - 2 * atFour) <= 3, JSON.stringify({ atFour, atFive }))
})

test('迷之风暴抽取两种不同能力，恐惧前奏在本回合结束时转为恐惧', async t => {
  const { b, round } = await battleFor(t, ['mizhifengbao', 'kongjumihuo'])
  await round('mizhifengbao')
  assert.equal(new Set(decreases(b).map(m => m.statType)).size, 2)
  const events = await round('kongjumihuo')
  const applied = events.filter(e => e.type === 'MARK_APPLY').map(e => e.data.baseMarkId)
  assert.ok(applied.includes(mark('kongjuqianzou')))
  assert.ok(applied.indexOf('mark_kongju') > applied.indexOf(mark('kongjuqianzou')))
  assert.ok(activeMark(b, 'mark_kongju'))
  assert.equal(activeMark(b, mark('kongjuqianzou')), undefined)
})

test('诅咒风暴的恢复只在下回合结算，柔化和强力流血使用对应基础印记', async t => {
  const { a, b, round } = await battleFor(t, ['zuzhoufengbao', 'anyingsilie', 'anyingdoupeng'])
  a.currentHp = 1
  await round('zuzhoufengbao')
  assert.equal(a.currentHp, 1)
  assert.ok(activeMark(a, mark('huifu_1_4')))
  const events = await round('anyingdoupeng')
  assert.equal(activeMark(a, 'mark_rouhua')?.stack, 50)
  assert.deepEqual(events.filter(e => e.type === 'HEAL' && e.data.target === a.id).map(e => e.data.amount), [Math.floor(a.stat.maxHp / 4)])
  assert.equal(activeMark(a, mark('huifu_1_4')), undefined)
  b.currentHp = b.stat.maxHp
  await round('anyingsilie')
  assert.equal(activeMark(b, 'mark_qiangliliuxie')?.stack, 50)
})

test('暗影撕裂对普通系不加流血，刻死在持有者实际战败时随机弱化对手一项能力', async t => {
  const { a, b, round } = await battleFor(t, ['anyingsilie'], true)
  await round('anyingsilie')
  assert.equal(activeMark(b, 'mark_qiangliliuxie'), undefined)
  a.currentHp = 1
  await round(undefined, 'skill_zhuangji', true)
  assert.equal(a.isAlive, false)
  assert.deepEqual(decreases(b).map(m => m.level), [-1])
})

test('堕落在首段落空后按首次命中回复一次', async t => {
  const { a, b, battle, round } = await battleFor(t, ['wulitunshi', 'mohuasiguang'])
  await round('wulitunshi')
  assert.ok(decreases(b).length > 0)
  a.currentHp = 100
  // Simulate a combo modifier on a skill 泰瑞纳斯 can learn.
  a.skills.find(move => move.baseId === skill('mohuasiguang')).multihit = 3
  a.attributeSystem.updateBaseValue('spa', 1)
  battle.random = () => 0.99
  battle.registerListener(event => {
    if (event.type === 'SKILL_MISS') battle.random = () => 0.5
  })
  const events = await round('mohuasiguang')
  assert.equal(events.filter(e => e.type === 'SKILL_MISS').length, 1)
  assert.deepEqual(events.filter(e => e.type === 'HEAL' && e.data.target === a.id).map(e => e.data.amount), [30])
})
