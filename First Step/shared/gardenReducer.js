import { VESSEL } from './gardenRules.js';

// Only game state belongs here. Canvas particle positions never determine rewards.
export function gardenReducer(state, action) {
  switch (action.type) {
    case 'completeMission': {
      const { kind, missionId } = action;
      if (state.doneMissions[kind].includes(missionId)) return state;
      const ids = [...state.doneMissions[kind], missionId];
      const size = VESSEL[state.stage] ?? 1;
      return { ...state, doneMissions: { ...state.doneMissions, [kind]: ids },
        resources: { ...state.resources, [kind]: ids.length >= size ? 100 : Math.min(100, state.resources[kind] + 100 / size) } };
    }
    default: return state;
  }
}

export function drainResource(amount, elapsedMs, ratePerSecond = 16.8) {
  // Do not consume time spent suspended in the background.
  return Math.max(0, amount - ratePerSecond * Math.min(100, Math.max(0, elapsedMs)) / 1000);
}
