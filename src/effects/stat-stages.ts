export const combatStats = ['atk', 'def', 'spa', 'spd', 'spe'] as const
export const boosts = combatStats.map(stat => 'stat_stage_' + stat + '_up')
export const drops = combatStats.map(stat => 'stat_stage_' + stat + '_down')
