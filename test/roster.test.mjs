import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSuite } from './scenario.mjs'

const suite = createSuite()
const ns = 'seven-purgatories-community:'

test('七条普通进化链逐阶学习并继承招式，最终形态各有四个隐藏技能', () => {
  const { species } = suite.project.environment.data
  const roster = species.filter(row => row.id.startsWith(ns)).sort((a, b) => a.num - b.num)
  assert.deepEqual(roster.map(row => row.num), Array.from({ length: 21 }, (_, i) => 320 + i))
  for (let i = 0; i < roster.length; i += 3) {
    const [young, middle, final] = roster.slice(i, i + 3)
    for (const [pet, levels] of [
      [young, [1, 5, 10, 16, 21]],
      [middle, [1, 5, 10, 16, 21, 26, 31, 36, 41]],
      [final, [1, 5, 10, 16, 21, 26, 31, 36, 41, 46, 51, 56, 60]],
    ]) {
      assert.deepEqual(pet.learnable_skills.filter(s => !s.hidden).map(s => s.level), levels, pet.id)
      assert.deepEqual(pet.learnable_skills.filter(s => s.hidden).map(s => s.level), pet === final ? [60, 60, 60, 60] : [], pet.id)
      assert.equal(new Set(pet.learnable_skills.map(s => s.skill_id)).size, pet.learnable_skills.length)
    }
    assert.deepEqual(middle.learnable_skills.slice(0, young.learnable_skills.length), young.learnable_skills)
    assert.deepEqual(final.learnable_skills.slice(0, middle.learnable_skills.length), middle.learnable_skills)
    assert.deepEqual(final.ability, young.ability)
    assert.deepEqual(final.emblem, young.emblem)
  }
})

test('推荐配置装备所属精灵的纹章', () => {
  const { presets, species } = suite.project.environment.data
  const builds = presets.filter(row => row.id.startsWith(ns))
  assert.ok(builds.length)
  for (const preset of builds) {
    const pet = species.find(row => row.id === preset.species)
    assert.ok(pet.emblem.includes(preset.fields.emblem), preset.id)
  }
})

test('各进化阶段使用所属进化链的专属特性和纹章图标', () => {
  const { data, presentation } = suite.project.environment
  const { manifest } = presentation.find(item => item.namespace === 'seven-purgatories-community')
  for (const pet of data.species.filter(row => row.id.startsWith(ns))) {
    const family = Math.floor((pet.num - 320) / 3)
    for (const [slot, folder, number] of [
      ['ability', 'feature', 1166 + family],
      ['emblem', 'emblem', 300166 + family],
    ]) {
      assert.ok(pet[slot].length, pet.id)
      for (const mark of pet[slot]) {
        const binding = manifest.bindings.find(row => row.target.kind === 'marks' && ns + row.target.id === mark)
        assert.equal(binding?.icon, `${folder}-icon-${number}`, `${pet.id} ${mark}`)
        const icon = manifest.resources.find(row => row.id === binding.icon)
        assert.equal(icon?.source, `https://seer2-resource.yuuinih.com/png/${folder}/${number}.png`, mark)
        assert.match(icon.sha256, /^[a-f0-9]{64}$/, mark)
      }
    }
  }
})

test('发行归档包含原生效果和外部表现索引', () => {
  const { files, environment } = suite.project
  assert.ok(files.includes('dist/arcadia-effects.json'))
  assert.ok(files.includes('dist/presentation.json'))
  const covers = new Set(['workshop-cover.png', 'workshop-cover-thumb.png'])
  for (const file of files) {
    if (!covers.has(file)) assert.doesNotMatch(file, /\.(png|webp|jpe?g|gif|swf|mp3|ogg|wav)$/i)
  }
  const view = environment.presentation.find(item => item.namespace === 'seven-purgatories-community')
  assert.ok(view.manifest.resources.length)
  for (const resource of view.manifest.resources) {
    assert.match(resource.source, /^https:\/\//, resource.id)
  }
})
