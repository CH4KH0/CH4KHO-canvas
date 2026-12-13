import { canvasImportMedia, canvasInsertAsset, nodeOpenPanel } from "@infinite-canvas/plugin-sdk/builtin";
import type { Position } from "@infinite-canvas/plugin-sdk";
import type { ScopeBinding } from "@infinite-canvas/plugin-sdk/runtime";
import { PluginError } from "@infinite-canvas/shared/plugins";
import type { CanvasSession } from "@workbench/lib/canvas/canvas-session";
import { executeCommand } from "@workbench/lib/plugins/commands";
import { registerChangedCanvasAssets } from "@workbench/lib/canvas/register-canvas-asset";

/** 粘贴事件自带的内容；没有时再退回读取系统剪切板。 */
export type ClipboardPayload = { files?: readonly File[]; text?: string };

export async function pasteSystemClipboard(session: CanvasSession, scope: ScopeBinding, position: Position, payload?: ClipboardPayload): Promise<"image" | "text" | null> {
    const signal = AbortSignal.any([session.signal, scope.signal]);
    signal.throwIfAborted();
    if (scope.projectId !== session.projectId) throw new PluginError("PLUGIN_PROJECT_CHANGED");
    const targetPosition = { ...position };
    const options = { session, scope, signal, source: { kind: "ui" as const } };
    const importImages = async (files: readonly File[]) => {
        const before = session.getSnapshot().nodes;
        const snapshot = await executeCommand(canvasImportMedia, { files: [...files], position: targetPosition }, options);
        signal.throwIfAborted();
        await session.flush();
        signal.throwIfAborted();
        registerChangedCanvasAssets(before, snapshot.nodes);
        signal.throwIfAborted();
        return "image" as const;
    };
    const insertText = async (text: string) => {
        const result = await executeCommand(canvasInsertAsset, { asset: { kind: "text", title: text.slice(0, 32), content: text }, position: targetPosition }, options);
        signal.throwIfAborted();
        await session.flush();
        signal.throwIfAborted();
        await executeCommand(nodeOpenPanel, { nodeId: result.selection.nodeIds[0] }, options);
        signal.throwIfAborted();
        return "text" as const;
    };
    // 原生 paste 事件已带数据时直接使用，避免 navigator.clipboard.read() 的权限与焦点限制。
    if (payload) {
        const files = (payload.files ?? []).filter((file) => file.type.startsWith("image/"));
        if (files.length) return importImages(files);
        return payload.text ? insertText(payload.text) : null;
    }
    if (!navigator.clipboard) return null;
    const items = await navigator.clipboard.read();
    signal.throwIfAborted();
    const imageItem = items.find((item) => item.types.some((type) => type.startsWith("image/")));
    if (imageItem) {
        const type = imageItem.types.find((type) => type.startsWith("image/"))!;
        return importImages([new File([await imageItem.getType(type)], "clipboard-image.png", { type })]);
    }
    const textItem = items.find((item) => item.types.includes("text/plain"));
    if (!textItem) return null;
    return insertText(await (await textItem.getType("text/plain")).text());
}
