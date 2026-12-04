import { z } from "zod";
import type { TreeNode } from "./decision-tree-model";

// Props schema for <DecisionTree>. Server only (decision-tree.tsx validates MDX props when the article renders);
// the island imports decision-tree-model.ts, which has no zod.

const leafSchema = z.object({ answer: z.string().min(1), href: z.string().min(1).optional() }).strict();

const treeNodeSchema: z.ZodType<TreeNode> = z.lazy(() =>
  z.union([
    z.string().min(1),
    leafSchema,
    z.object({ q: z.string().min(1), yes: treeNodeSchema, no: treeNodeSchema }).strict(),
  ])
);

export const decisionTreeSchema = z.object({ tree: treeNodeSchema, title: z.string().min(1).optional() }).strict();
