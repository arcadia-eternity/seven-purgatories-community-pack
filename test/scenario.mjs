import assert from 'node:assert/strict'
import { after, before } from 'node:test'
import {
  AttackTargetOpinion, cancelled, nextTurn, prepareContentPack, setGlobalLogger,
} from '@arcadia-eternity/content-sdk/testing'

const prefix = 'seven-purgatories-community:'
setGlobalLogger({ debug() {}, info() {}, warn() {}, error(...args) { console.error(...args) } })

let project
before(async () => {
  project = await prepareContentPack(process.cwd(), { environmentId: 'baseline' })
}, { timeout: 180000 })
after(async () => { await project?.dispose() })

export function createSuite() {
  async function scenario(t, { left, right, leftMoves, rightMoves, leftReserve, rightReserve, leftLevel, rightLevel, seed = 'purgatory' }) {
    const players = project.defaultPlayers()
    function member(template, id, moves, level = template.level) {
      const species = project.environment.data.species.find(s => s.id === prefix + id || s.id === id)
      assert.ok(species, id)
      return {
        ...template, id: undefined, species: species.id, name: id, level,
        skills: moves ?? [species.learnable_skills[0].skill_id],
        ability: species.ability?.[0], emblem: species.emblem?.[0],
      }
    }
    for (const [player, id, moves, reserve, level] of [
      [players[0], left, leftMoves, leftReserve, leftLevel], [players[1], right, rightMoves, rightReserve, rightLevel],
    ]) {
      const template = player.team[0]
      player.team = [member(template, id, moves, level)]
      if (reserve) player.team.push(member(template, reserve))
    }
    const battle = await project.createBattle(seed, { players, runtimeIds: true })
    const failures = []
    battle.registerListener(event => {
      if (['EFFECT_APPLY_FAIL', 'ERROR'].includes(event.type)) failures.push(event)
      if (event.type === 'FORCED_SWITCH') {
        for (const playerId of event.data.player) {
          const player = playerId === battle.playerA.id ? battle.playerA : battle.playerB
          const replacement = player.team.find(pet => pet !== player.activePet && pet.isAlive)
          if (replacement) battle.setSelection({ type: 'switch-pet', player: player.id, pet: replacement.id })
        }
      }
      if (event.type === 'FAINT_SWITCH') {
        battle.setSelection({ type: 'do-nothing', player: event.data.player })
      }
    })
    const running = battle.startBattle().catch(cancelled)
    await battle.waitForInputReady()
    t.after(async () => {
      await battle.cleanup()
      project.untrack(battle)
      await running
      assert.deepEqual(failures, [])
    })
    const { playerA: a, playerB: b } = battle
    function choose(player, moveId) {
      if (moveId === undefined) {
        player.setDisabledSelections(player.getAvailableSkills())
        assert.equal(battle.setSelection({ type: 'do-nothing', player: player.id }), true)
        player.setDisabledSelections([])
        return
      } else if (moveId === 'switch') {
        const replacement = player.team.find(pet => pet !== player.activePet && pet.isAlive)
        assert.ok(replacement)
        assert.equal(battle.setSelection({ type: 'switch-pet', player: player.id, pet: replacement.id }), true)
      } else {
        const move = player.activePet.skills.find(s => s.baseId === moveId)
        assert.ok(move, moveId)
        assert.equal(battle.setSelection({
          type: 'use-skill', player: player.id, skill: move.id, target: move.base.target ?? AttackTargetOpinion.opponent,
        }), true, moveId)
      }
    }
    async function round(leftMove, rightMove) {
      const done = nextTurn(battle)
      choose(a, leftMove)
      choose(b, rightMove)
      await done
    }
    return { battle, a, b, round }
  }
  return { scenario, get project() { return project } }
}
