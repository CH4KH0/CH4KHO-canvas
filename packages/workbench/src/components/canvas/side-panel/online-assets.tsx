import { useEffect, useMemo, useState, type ComponentProps } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Eye, ImageIcon, LoaderCircle, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { workbenchMessageOptions } from "@workbench/components/ui/sonner";
import { ListEmpty } from "@workbench/components/ui/list-empty";
import type { PluginCanvasSideTab } from "@infinite-canvas/plugin-sdk";
import { canvasInsertAsset } from "@infinite-canvas/plugin-sdk/builtin";
import { getPluginErrorMessage } from "@infinite-canvas/shared/plugins";
import { Button } from "@infinite-canvas/plugin-sdk/ui/button";
import { cn } from "@infinite-canvas/plugin-sdk/ui/utils";
import { PromptDetailDialog } from "@workbench/components/prompts/prompt-detail-dialog";
import { SidePanelSearch } from "./search";
import { canvasThemes } from "@workbench/lib/canvas-theme";
import { runPluginCallback } from "@workbench/lib/plugins/runtime";
import { saveMediaAsset } from "@workbench/services/asset-upload";
import { flushAssetWrites } from "@workbench/stores/use-asset-store";
import { useThemeStore } from "@workbench/stores/use-theme-store";
import {
    fetchOnlineAssets,
    onlineAssetGroups,
    refreshOnlineAssets,
    resolveAssetPrompt,
    type OnlineAsset,
} from "@workbench/services/api/online-assets";

const CACHE_TTL = 1000 * 60 * 60;

export function CanvasOnlineAssetsTab({ ctx, view }: ComponentProps<PluginCanvasSideTab["Content"]>) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    const queryClient = useQueryClient();
    const [keyword, setKeyword] = useState("");
    const [expanded, setExpanded] = useState<Record<string, boolean>>({});
    const [detail, setDetail] = useState<OnlineAsset | null>(null);
    const [replicating, setReplicating] = useState<string | null>(null);

    const query = useQuery({
        queryKey: ["online-assets", "civitai"],
        queryFn: fetchOnlineAssets,
        staleTime: CACHE_TTL,
        refetchInterval: CACHE_TTL,
        refetchIntervalInBackground: true,
    });

    const groups = useMemo(() => onlineAssetGroups(query.data ?? []), [query.data]);

    const copy = async (prompt: string) => {
        if (ctx.signal.aborted) return;
        try {
            await runPluginCallback(ctx, "builtin:online-assets", "copy", () => navigator.clipboard.writeText(prompt));
            if (!ctx.signal.aborted) toast.success("已复制提示词", workbenchMessageOptions.success);
        } catch {
            if (!ctx.signal.aborted) toast.error("复制失败", workbenchMessageOptions.error);
        }
    };

    const replicate = async (item: OnlineAsset) => {
        if (ctx.signal.aborted || replicating) return;
        setReplicating(item.id);
        try {
            const prompt = await runPluginCallback(ctx, "builtin:online-assets", "resolve", () => resolveAssetPrompt(item, ctx.signal));
            if (ctx.signal.aborted) return;
            await runPluginCallback(ctx, "builtin:online-assets", "replicate", async () => {
                await ctx.commands.execute(
                    canvasInsertAsset,
                    { asset: { kind: "text", content: prompt, title: `复刻：${item.title}` }, position: view.getCenter() },
                    { scope: ctx.scope },
                );
                if (item.coverUrl) {
                    await saveMediaAsset(item.coverUrl, "image", {
                        title: item.title,
                        source: "Civitai",
                        metadata: { source: "online-asset", sourceId: item.sourceId, assetId: item.id, sourceUrl: item.sourceUrl },
                    }, ctx.signal);
                    await flushAssetWrites();
                }
            });
            if (!ctx.signal.aborted) toast.success("已复刻到画布，图片保存在本地资产目录", workbenchMessageOptions.success);
        } catch (error) {
            if (!ctx.signal.aborted) toast.error(getPluginErrorMessage(error), workbenchMessageOptions.error);
        } finally {
            setReplicating(null);
        }
    };

    const refresh = async () => {
        if (ctx.signal.aborted) return;
        try {
            const result = await runPluginCallback(ctx, "builtin:online-assets", "refresh", () => refreshOnlineAssets());
            await queryClient.invalidateQueries({ queryKey: ["online-assets", "civitai"] });
            if (!ctx.signal.aborted) toast.success(`已更新 ${result.count} 个在线素材`, workbenchMessageOptions.success);
        } catch (error) {
            if (!ctx.signal.aborted) toast.error(getPluginErrorMessage(error), workbenchMessageOptions.error);
        }
    };

    useEffect(() => {
        if (ctx.signal.aborted) return;
    }, [ctx.signal.aborted]);

    return <div className="flex h-full flex-col">
        <div className="flex items-center gap-2 px-3 pb-2.5 pt-1">
            <SidePanelSearch placeholder="搜索在线素材" value={keyword} onChange={setKeyword} />
            <button type="button" onClick={() => void refresh()} className="grid size-7 shrink-0 place-items-center rounded-md transition hover:bg-black/5 dark:hover:bg-white/10" style={{ color: theme.node.text }} aria-label="更新在线素材" title="更新在线素材"><RefreshCw className="size-3.5" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
            {query.isLoading ? <div className="flex justify-center py-12"><LoaderCircle role="status" aria-label="正在加载在线素材" className="size-4 animate-spin" /></div>
                : query.isError ? <button type="button" onClick={() => void query.refetch()} className="block w-full py-10 text-center text-xs text-red-500 opacity-80 transition hover:opacity-100">加载失败，点击重试</button>
                : groups.length ? <div className="space-y-1">
                    {groups.map((group) => {
                        const items = keyword.trim()
                            ? group.assets.filter((item) => [item.title, item.description, item.prompt, ...item.tags].join(" ").toLowerCase().includes(keyword.trim().toLowerCase()))
                            : group.assets;
                        if (!items.length) return null;
                        const open = expanded[group.name] || !!keyword.trim();
                        return <div key={group.name}>
                            <button type="button" onClick={() => setExpanded((previous) => ({ ...previous, [group.name]: !previous[group.name] }))} className="flex w-full items-center gap-1.5 rounded-md px-1.5 py-1.5 text-left text-xs font-semibold opacity-75 transition hover:opacity-100">
                                <ChevronRight className={cn("size-3.5 transition-transform", open && "rotate-90")} />
                                <ImageIcon className="size-3.5" />
                                <span className="min-w-0 flex-1 truncate">{group.name}</span>
                                <span className="opacity-50">{items.length}</span>
                            </button>
                            {open ? <div className="space-y-1.5 px-1 pb-2 pt-1">
                                {items.map((item) => <AssetRow key={item.id} item={item} replicating={replicating === item.id} onView={() => { if (!ctx.signal.aborted) setDetail(item); }} onReplicate={() => void replicate(item)} />)}
                            </div> : null}
                        </div>;
                    })}
                </div> : <ListEmpty text="暂无在线素材" className="pt-12" />}
        </div>
        <PromptDetailDialog
            prompt={detail}
            onClose={() => setDetail(null)}
            onCopy={(prompt) => void copy(prompt)}
            onSaveAsset={(item) => void replicate(item as OnlineAsset)}
            saveLabel="复刻到画布"
            sourceUrl={detail?.sourceUrl}
        />
    </div>;
}

function AssetRow({ item, replicating, onView, onReplicate }: { item: OnlineAsset; replicating: boolean; onView: () => void; onReplicate: () => void }) {
    const theme = canvasThemes[useThemeStore((state) => state.theme)];
    return <div className="group relative flex items-center gap-2.5 rounded-lg px-2 py-2 transition hover:bg-black/5 dark:hover:bg-white/5">
        {item.coverUrl ? <img src={item.coverUrl} alt="" className="size-10 shrink-0 rounded-md object-cover" loading="lazy" /> : <span className="grid size-10 shrink-0 place-items-center rounded-md" style={{ background: theme.node.panel }}><ImageIcon className="size-4 opacity-50" /></span>}
        <button type="button" onClick={onView} className="min-w-0 flex-1 text-left">
            <div className="truncate text-sm font-medium leading-snug">{item.title}</div>
            <div className="mt-0.5 truncate text-xs leading-snug opacity-50">{item.author} · {item.imageSize} · ♥ {item.likes}</div>
        </button>
        <div className="flex shrink-0 flex-col items-center gap-0.5">
            <button type="button" onClick={onView} className="grid size-6 place-items-center rounded-md opacity-60 transition hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10" aria-label="查看提示词" title="查看提示词"><Eye className="size-3.5" /></button>
            <button type="button" onClick={onReplicate} disabled={replicating} className="grid size-6 place-items-center rounded-md opacity-60 transition hover:bg-black/10 hover:opacity-100 disabled:cursor-not-allowed disabled:opacity-30 dark:hover:bg-white/10" style={{ color: theme.toolbar.activeText }} aria-label="复刻到画布" title="复刻到画布"><Plus className="size-3.5" /></button>
        </div>
    </div>;
}
