import { useEffect } from "react";
import { CanvasNodeType, isCanvasTaskBinding } from "@infinite-canvas/shared/canvas/schema/canvas";
import { hasNodeMedia } from "@workbench/lib/media-source";
import type { CanvasSession } from "@workbench/lib/canvas/canvas-session";

/**
 * [CH4KHO] 生图结果实时收敛补丁。
 *
 * 官方流程在模型结果写回后，外层节点状态偶发停留在 loading（并发写回 / 快照覆盖时），
 * 画布持续显示“生成中”，必须重进画布由 resetInterruptedGeneration 纠正才显示图片。
 * 本补丁在文档提交后实时把“已取得媒体结果、且状态仍为 loading”的节点收敛为 success。
 *
 * 约束：
 * - 只处理有实际媒体结果的节点，不碰无结果的节点，避免误伤正在生成的任务。
 * - 跳过仍有未完成媒体槽位的节点，避免批量生成中途误判。
 * - 幂等：收敛后条件不再满足，不会重复写入；不修改历史、不触碰存储。
 */
export function useCh4khoGenerationRefresh(session: CanvasSession) {
    useEffect(() => {
        const reconcile = () => {
            if (session.signal.aborted) return;
            const doc = session.getSnapshot();
            const nodes = doc.nodes;
            if (!nodes.some((node) => node.metadata?.status === "loading")) return;

            // 仍有活动任务绑定的节点交给原生任务流程处理，不在此收敛。
            const active = new Set<string>();
            for (const node of nodes) {
                const bindings = node.metadata?.tasks?.filter((binding) => isCanvasTaskBinding(session.projectId, node, binding));
                for (const binding of bindings ?? []) {
                    active.add(node.id);
                    active.add(binding.sourceId);
                }
            }

            const changed = nodes.map((node) => {
                if (active.has(node.id) || node.metadata?.status !== "loading") return node;
                if (node.type !== CanvasNodeType.Image && node.type !== CanvasNodeType.Video && node.type !== CanvasNodeType.Audio) return node;
                if (!hasNodeMedia(node)) return node;
                const pendingSlot = node.metadata?.images?.some((image) => image.status === "loading") || node.metadata?.texts?.some((text) => text.status === "loading");
                if (pendingSlot) return node;
                const images = node.metadata?.images?.map((image) => image.status === "loading" ? { ...image, status: "error" as const } : image);
                const texts = node.metadata?.texts?.map((text) => text.status === "loading" ? { ...text, status: "error" as const } : text);
                return { ...node, metadata: { ...node.metadata, status: "success" as const, errorDetails: undefined, images, texts } };
            });

            if (changed.some((node, index) => node !== nodes[index])) {
                session.updateDocument((current) => ({ ...current, nodes: changed }), { source: { kind: "system", id: "ch4kho-refresh" }, history: false });
            }
        };

        const unsubscribe = session.on("document.committed", reconcile);
        reconcile();
        return unsubscribe;
    }, [session]);
}
