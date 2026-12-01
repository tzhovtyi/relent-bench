import type { AnyScenario, ScenarioId } from '../types';
import { s1Brackets } from './s1-brackets';
import { s2Fold } from './s2-fold';
import { s3Subtree } from './s3-subtree';
import { s4LeastDivisor } from './s4-least-divisor';
import { s5PagedFold } from './s5-paged-fold';

export const scenarios: AnyScenario[] = [
  s1Brackets,
  s2Fold,
  s3Subtree,
  s4LeastDivisor,
  s5PagedFold,
];

export function findScenario(id: ScenarioId): AnyScenario {
  const found = scenarios.find((scenario) => scenario.id === id);
  if (!found) throw new Error(`unknown scenario: ${id}`);
  return found;
}
