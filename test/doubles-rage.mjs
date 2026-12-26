import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// The pinned singles SDK cannot run doubles. Set ARCADIA_WORKSPACE to a built Arcadia checkout.
const root = process.env.ARCADIA_WORKSPACE
const load = (pkg, entry, specifier) =>
  import(root ? pathToFileURL(resolve(root, 'packages', pkg, 'dist', entry + '.js')) : '@arcadia-eternity/' + specifier)
const { prepareContentPack, setGlobalLogger } = await load('content-dev', 'testing', 'content-sdk/testing')
const { prepareSandboxContent } = await load('battle', 'sandbox-effects', 'battle/sandbox/effects')
const { BattleStartPhase, TurnContext, UseSkillContext, SkillPhase } = await load('battle', 'engine', 'battle/engine')
const ns = 'seven-purgatories-community:'
let project, sandbox
before(async () => {
  setGlobalLogger({ debug() {}, info() {}, warn() {}, error: console.error })
  project = await prepareContentPack(process.cwd(), { environmentId: 'baseline' })
  sandbox = await prepareSandboxContent(project.environment.sandbox, {
    skillParameters: project.effectiveRules.skillParameters,
  })
})
after(async () => {
  sandbox?.dispose()
  await project?.dispose()
})

// Identical stats and unrelated abilities isolate the effect under test.
function setup(t, { move, mark, holder = 'rear' } = {}) {
  sandbox.beginSession()
  const stats = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
  const id = name => name.padEnd(21, '_')
  const member = (name, skill = 'skill_qili') => ({
    id: id(name),
    name,
    species: 'pet_dilan',
    skills: [skill],
    level: 100,
    nature: 'Hardy',
    ivs: stats,
    evs: stats,
  })
  const [a, b] = sandbox.content.parsePlayers([
    { name: 'A', team: [member('front'), member('rear', move ? ns + 'skill_' + move : undefined)] },
    { name: 'B', team: [member('target'), member('partner')] },
  ])
  const battle = sandbox.content.createBattle(a, b, {
    format: 'doubles',
    rngSeed: 201,
    timerConfig: { enabled: false },
    opening: mark ? { pets: { [id(holder)]: { marks: [{ baseId: ns + 'mark_' + mark }] } } } : undefined,
  })
  const failures = []
  battle.registerListener(event => {
    if (['EFFECT_APPLY_FAIL', 'ERROR'].includes(event.type)) failures.push(event)
  })
  t.after(async () => {
    await battle.cleanup()
    sandbox.endSession()
    assert.deepEqual(failures, [])
  })
  assert.equal(battle.format, 'doubles', 'Use a doubles-capable engine via ARCADIA_WORKSPACE')
  const [front, rear] = a.team
  const [target, partner] = b.team
  const turn = new TurnContext(battle)
  const run = phase => assert.equal(battle.phaseManager.run(phase).success, true)
  run(new BattleStartPhase(battle))
  function cast(pet = rear, recipient) {
    const skill = pet.skills[0]
    const use = new UseSkillContext(turn, pet.owner, pet, skill.target, skill)
    if (recipient) use.setActualTarget(recipient)
    use.hitOverrides.push({ willHit: true, priority: 1000 })
    run(new SkillPhase(use))
    assert.ok(use.landedHitCount > 0)
    return use
  }
  return { front, rear, target, partner, battle, turn, run, cast }
}

test('怒视只响应敌方属性技能，不响应搭档和自己', t => {
  const { front, rear, target, partner, cast } = setup(t, { mark: 'ability_nushi' })
  rear.currentRage = 50
  cast(front)
  assert.equal(rear.currentRage, 50)
  cast(target)
  cast(partner)
  assert.equal(rear.currentRage, 70)
  cast(rear)
  assert.equal(rear.currentRage, 60)
})

test('意志夺取击倒原目标时吸取实际余额，不能抽取升位搭档的怒气', t => {
  const { front, rear, target, partner, cast } = setup(t, { move: 'yizhiduoqu', mark: 'moguiqiyue' })
  rear.currentRage = 80
  target.currentHp = 1
  target.currentRage = 60
  partner.currentRage = 80
  cast()
  assert.equal(target.isAlive, false)
  assert.equal(partner.owner.activePet, partner)
  assert.deepEqual([front.currentRage, rear.currentRage, target.currentRage, partner.currentRage], [20, 85, 50, 80])
})

for (const move of ['chaoyue', 'mangshi', 'shimo']) {
  test(move + ' 击倒搭档不会获得击败对手的奖励', t => {
    const { front, rear, cast } = setup(t, { move })
    rear.currentHp = 100
    rear.currentRage = 100
    front.currentHp = 1
    cast(rear, front)
    assert.equal(front.isAlive, false)
    assert.equal(rear.currentHp, 100)
    assert.equal(rear.marks.some(mark => mark.baseId.startsWith('stat_stage_') && mark.baseId.endsWith('_up')), false)
  })
}
