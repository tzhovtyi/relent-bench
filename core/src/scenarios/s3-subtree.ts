import { Form, ScenarioId } from '../types';
import type { ExternalWait, Scenario } from '../types';
import { mulberry32 } from '../determinism/random';
import { hexWord } from '../determinism/digest';

export interface TreeNode {
  value: number;
  children: TreeNode[];
  parent: TreeNode | null;
}

const WORD = 2 ** 32;
const BRANCHING_FACTOR = 4;
const DEPTH = 10;
const VOLUME = (BRANCHING_FACTOR ** (DEPTH + 1) - 1) / (BRANCHING_FACTOR - 1);

function depthForNodeCount(nodeCount: number): number {
  let depth = 0;
  let levelSize = 1;
  let total = 1;
  while (total < nodeCount) {
    levelSize *= BRANCHING_FACTOR;
    total += levelSize;
    depth += 1;
  }
  if (total !== nodeCount) {
    throw new Error(
      `volume ${nodeCount} is not the node count of a complete tree of branching factor ${BRANCHING_FACTOR}`,
    );
  }
  return depth;
}

function makeSubtree(
  parent: TreeNode | null,
  remainingDepth: number,
  random: () => number,
): TreeNode {
  const node: TreeNode = {
    value: (random() * WORD) >>> 0,
    children: [],
    parent,
  };
  const childCount = remainingDepth === 0 ? 0 : BRANCHING_FACTOR;
  for (let index = 0; index < childCount; index += 1) {
    node.children.push(makeSubtree(node, remainingDepth - 1, random));
  }
  return node;
}

function makeInput(seed: number, volume: number): TreeNode {
  return makeSubtree(null, depthForNodeCount(volume), mulberry32(seed));
}

function plain(root: TreeNode): number {
  let written = 0;
  const visit = (node: TreeNode): number => {
    let subtotal = node.value;
    for (const child of node.children) subtotal = (subtotal + visit(child)) >>> 0;
    node.value = subtotal;
    written = (written + subtotal) >>> 0;
    return subtotal;
  };
  visit(root);
  return written;
}

function* generator(root: TreeNode): Generator<ExternalWait, number, void> {
  let written = 0;
  const visit = function* (node: TreeNode): Generator<ExternalWait, number, void> {
    let subtotal = node.value;
    for (const child of node.children) {
      subtotal = (subtotal + (yield* visit(child))) >>> 0;
    }
    node.value = subtotal;
    written = (written + subtotal) >>> 0;
    yield;
    return subtotal;
  };
  yield* visit(root);
  return written;
}

export const s3Subtree: Scenario<TreeNode, number> = {
  id: ScenarioId.S3,
  volume: VOLUME,
  parameters: { branchingFactor: BRANCHING_FACTOR, depth: DEPTH },
  makeInput,
  hash: hexWord,
  forms: {
    [Form.Plain]: plain,
    [Form.Generator]: generator,
  },
};
