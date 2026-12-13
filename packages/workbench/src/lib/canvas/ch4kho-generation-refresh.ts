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

            // 本地模式任务完成后 binding 可能残留在节点上，不能仅凭 binding 判定任务仍在运行。
            // 收敛判据：无未完成槽位，且有成功槽位（或天生无槽位但已有媒体结果）。
            const changed = nodes.map((node) => {
                if (node.metadata?.status !== "loading") return node;
                if (node.type !== CanvasNodeType.Image && node.type !== CanvasNodeType.Video && node.type !== CanvasNodeType.Audio) return node;
                const hasSlots = Boolean(node.metadata?.images || node.metadata?.texts);
                // 无槽位且还没有媒体结果：可能真的还在跑（视频等），跳过。
                if (!hasSlots && !hasNodeMedia(node)) return node;
                const pendingSlot = node.metadata?.images?.some((image) => image.status === "loading") || node.metadata?.texts?.some((text) => text.status === "loading");
                if (pendingSlot) return node;
                // 全部槽位已终结：有成功槽位（或天生无槽位）收敛为 success，否则收敛为 error，避免永远卡在 loading。
                const hasSuccessSlot = node.metadata?.images?.some((image) => image.status === "success") || node.metadata?.texts?.some((text) => text.status === "success");
                const status = !hasSlots || hasSuccessSlot ? "success" as const : "error" as const;
                const errorDetails = status === "success" ? undefined : node.metadata?.images?.find((image) => image.status === "error")?.errorDetails ?? node.metadata?.texts?.find((text) => text.status === "error")?.errorDetails ?? "生成失败";
                const images = node.metadata?.images?.map((image) => image.status === "loading" ? { ...image, status: "error" as const } : image);
                const texts = node.metadata?.texts?.map((text) => text.status === "loading" ? { ...text, status: "error" as const } : text);
                // 清理本节点残留的任务绑定，避免下次挂载重复 restore 又把状态拉回 loading。
                const tasks = node.metadata?.tasks?.filter((binding) => !isCanvasTaskBinding(session.projectId, node, binding));
                return { ...node, metadata: { ...node.metadata, status, errorDetails, tasks, images, texts } };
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
