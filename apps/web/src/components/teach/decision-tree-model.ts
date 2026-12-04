// Data and pure helpers for <DecisionTree>: a yes/no tree whose leaves are answers.
//
// Loaded in the browser by decision-tree.client.tsx, so it imports nothing at runtime: zod must stay out of the
// browser (tests/unit/client-no-zod.test.ts). The props schema is in decision-tree-schema.ts (server only).

interface TreeLeaf {
  answer: string;
  href?: string;
}

interface TreeQuestion {
  q: string;
  yes: TreeNode;
  no: TreeNode;
}

export type TreeNode = string | TreeLeaf | TreeQuestion;

export function isQuestion(node: TreeNode): node is TreeQuestion {
  return typeof node === "object" && "q" in node;
}

/** A leaf in object form, whatever shape the author wrote. */
export function leafOf(node: string | TreeLeaf): TreeLeaf {
  return typeof node === "string" ? { answer: node } : node;
}

/** Follows the answers from the root. Stops at a leaf even if more answers are given. */
export function nodeAt(tree: TreeNode, answers: readonly boolean[]): TreeNode {
  let node = tree;
  for (const yes of answers) {
    if (!isQuestion(node)) break;
    node = yes ? node.yes : node.no;
  }
  return node;
}

/** The questions answered so far, each with the answer given, for the path display. */
export function pathTaken(tree: TreeNode, answers: readonly boolean[]): { q: string; yes: boolean }[] {
  const out: { q: string; yes: boolean }[] = [];
  let node = tree;
  for (const yes of answers) {
    if (!isQuestion(node)) break;
    out.push({ q: node.q, yes });
    node = yes ? node.yes : node.no;
  }
  return out;
}
