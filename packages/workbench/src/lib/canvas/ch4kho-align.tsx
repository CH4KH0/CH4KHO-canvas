// [CH4KHO] 右键对齐 / 分布 / 统一尺寸：独立补丁文件，官方源码只需在 project.tsx 注册一次。
import { AlignEndHorizontal, AlignEndVertical, AlignHorizontalDistributeCenter, AlignStartHorizontal, AlignStartVertical, AlignVerticalDistributeCenter, Maximize2, type LucideIcon } from "lucide-react";
import type { PluginCanvas, PluginMenuItem } from "@infinite-canvas/plugin-sdk";
import { canvasApply, menus } from "@infinite-canvas/plugin-sdk/builtin";
import type { CanvasDocumentOp } from "@infinite-canvas/shared/canvas/ops/apply";
import { PluginError } from "@infinite-canvas/shared/plugins";
import { builtinPlugin } from "@workbench/lib/plugins/registry";
import type { CanvasSession } from "./canvas-session";

type UpdateOp = Extract<CanvasDocumentOp, { type: "update_node" }>;
type Node = { id: string; position: { x: number; y: number }; width: number; height: number };
type BuildOps = (selected: Node[], base: Node) => UpdateOp[];

function captureOps(canvas: PluginCanvas, nodeIds: string[], build: BuildOps): UpdateOp[] {
    const byId = new Map(canvas.getSnapshot().nodes.map((node) => [node.id, node]));
    const selected = nodeIds.map((id) => byId.get(id)).filter((node): node is Node => Boolean(node));
    const base = nodeIds.length ? byId.get(nodeIds[nodeIds.length - 1]) : undefined;
    if (selected.length < 2 || !base) throw new PluginError("PLUGIN_INACTIVE");
    return build(selected, base);
}

function positionOps(selected: Node[], base: Node, axis: "x" | "y", value: (node: Node) => number): UpdateOp[] {
    return selected.filter((node) => node.id !== base.id).map((node) => ({
        type: "update_node",
        id: node.id,
        patch: { position: { ...node.position, [axis]: value(node) } },
    }));
}

function distributeOps(selected: Node[], base: Node, axis: "x" | "y", size: "width" | "height"): UpdateOp[] {
    const sorted = [...selected].sort((a, b) => a.position[axis] - b.position[axis]);
    const baseIndex = sorted.findIndex((node) => node.id === base.id);
    if (baseIndex < 0 || sorted.length < 3) return [];
    const gaps = sorted.slice(0, -1).map((node, index) => sorted[index + 1].position[axis] - (node.position[axis] + node[size]));
    const gap = gaps.reduce((sum, value) => sum + value, 0) / gaps.length;
    const positions = new Map<string, number>([[base.id, base.position[axis]]]);
    for (let index = baseIndex + 1; index < sorted.length; index += 1) {
        positions.set(sorted[index].id, positions.get(sorted[index - 1].id)! + sorted[index - 1][size] + gap);
    }
    for (let index = baseIndex - 1; index >= 0; index -= 1) {
        positions.set(sorted[index].id, positions.get(sorted[index + 1].id)! - gap - sorted[index][size]);
    }
    return sorted.filter((node) => node.id !== base.id).map((node) => ({
        type: "update_node",
        id: node.id,
        patch: { position: { ...node.position, [axis]: positions.get(node.id)! } },
    }));
}

export function registerCh4khoAlignMenus(session: CanvasSession) {
    return builtinPlugin.extensions.contribute(menus, {
        id: "builtin:ch4kho-canvas-align-menus",
        value: {
            id: "builtin:ch4kho-canvas-align-menus",
            locations: ["canvas.nodeContext"],
            transform: ({ ctx, canvas, target, items }) => {
                if (session.signal.aborted || canvas.projectId !== session.projectId || target.location !== "canvas.nodeContext") return items;
                const nodeIds = [...canvas.getSelectedIds()];
                if (nodeIds.length < 2) return items;
                const options = { scope: canvas.scope };
                const action = (id: string, title: string, Icon: LucideIcon, build: BuildOps): PluginMenuItem => ({
                    id: `ch4kho:${id}`,
                    type: "action",
                    title,
                    icon: <Icon className="size-4" />,
                    tooltip: "以最后选中的对象为基准",
                    run: () => ctx.commands.execute(canvasApply, { ops: captureOps(canvas, nodeIds, build) }, options),
                });
                const alignItems: PluginMenuItem[] = [
                    { id: "ch4kho:align-separator", type: "separator" },
                    action("align-left", "左对齐", AlignStartHorizontal, (selected, base) => positionOps(selected, base, "x", () => base.position.x)),
                    action("align-right", "右对齐", AlignEndHorizontal, (selected, base) => positionOps(selected, base, "x", (node) => base.position.x + base.width - node.width)),
                    action("align-top", "顶对齐", AlignStartVertical, (selected, base) => positionOps(selected, base, "y", () => base.position.y)),
                    action("align-bottom", "底对齐", AlignEndVertical, (selected, base) => positionOps(selected, base, "y", (node) => base.position.y + base.height - node.height)),
                    action("distribute-x", "横向分布", AlignHorizontalDistributeCenter, (selected, base) => distributeOps(selected, base, "x", "width")),
                    action("distribute-y", "纵向分布", AlignVerticalDistributeCenter, (selected, base) => distributeOps(selected, base, "y", "height")),
                    action("size", "统一尺寸", Maximize2, (selected, base) => selected.filter((node) => node.id !== base.id).map((node) => ({ type: "update_node", id: node.id, patch: { width: base.width, height: base.height } }))),
                ];
                return [...items, ...alignItems];
            },
        },
    });
}
