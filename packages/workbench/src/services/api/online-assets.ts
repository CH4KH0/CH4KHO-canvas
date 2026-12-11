import localforage from "localforage";
import { appDatabase } from "@workbench/utils/indexed-db";
import { network } from "@workbench/services/network/runtime";
import type { Prompt } from "./prompts";

export const CIVITAI_SOURCE_ID = "civitai";
export const CIVITAI_API = "https://civitai.com/api/v1";
export const CIVITAI_SITE = "https://civitai.com";

export type OnlineAsset = Prompt & {
    modelVersionIds: number[];
    imageHash: string;
    likes: number;
};

type Cache = {
    items: OnlineAsset[];
    fetchedAt: number;
    lastSuccessAt: string;
    lastError: string;
};

const cacheStore = localforage.createInstance({ name: appDatabase, storeName: "online_asset_cache" });
const CACHE_KEY = "civitai:images";
const CACHE_TTL = 1000 * 60 * 60 * 6;
const PAGE_LIMIT = 40;

async function request(url: string, signal?: AbortSignal) {
    const response = await fetch(network.url(url), { cache: "no-store", signal });
    if (!response.ok) throw new Error(`Civitai 请求失败（${response.status}）`);
    return response.json();
}

function text(value: unknown) {
    return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

function paramsText(meta: Record<string, unknown>) {
    const lines: string[] = [];
    const push = (label: string, value: unknown) => { if (value !== undefined && value !== null && value !== "") lines.push(`${label}：${String(value)}`); };
    push("模型", meta.Model);
    push("采样步数", meta.steps);
    push("随机种子", meta.seed);
    push("尺寸", meta.width && meta.height ? `${meta.width}×${meta.height}` : undefined);
    push("引导系数", meta.cfgScale);
    push("采样器", meta.sampler);
    if (meta.hashes && typeof meta.hashes === "object") {
        for (const [key, value] of Object.entries(meta.hashes as Record<string, unknown>)) push(key, value);
    }
    return lines.join("\n");
}

function normalizeImage(image: Record<string, unknown>): OnlineAsset | null {
    const id = text(image.id);
    const url = text(image.url);
    if (!id || !url) return null;
    const meta = image.meta && typeof image.meta === "object" ? (image.meta as Record<string, unknown>) : null;
    const baseModel = text(image.baseModel) || "未分类";
    const username = text(image.username) || "未知作者";
    const prompt = meta && text(meta.prompt).trim()
        ? text(meta.prompt).trim()
        : "该作品未公开生成提示词。点击“查看来源”打开 Civitai 原页，或用下方参数在画布中复刻。";
    const params = meta ? paramsText(meta) : "";
    const tags = [baseModel, `浏览级 ${text(image.browsingLevel) || "1"}`].filter(Boolean);
    const modelVersionIds = Array.isArray(image.modelVersionIds) ? image.modelVersionIds.map(Number).filter(Number.isFinite) : [];
    const width = Number(image.width) || 0;
    const height = Number(image.height) || 0;
    const stats = image.stats && typeof image.stats === "object" ? (image.stats as Record<string, unknown>) : {};
    return {
        id: `civitai-${id}`,
        title: `${baseModel} ${username} #${id}`,
        prompt,
        description: `作者 ${username}${width && height ? ` · ${width}×${height}` : ""}`,
        coverUrl: url,
        referenceImageUrls: [],
        tags,
        preview: params,
        createdAt: text(image.createdAt),
        updatedAt: text(image.createdAt),
        author: username,
        sourceUrl: `${CIVITAI_SITE}/images/${id}`,
        imageModel: baseModel,
        imageSize: width && height ? `${width}×${height}` : undefined,
        imageCount: 1,
        sourceId: CIVITAI_SOURCE_ID,
        category: baseModel,
        githubUrl: `${CIVITAI_SITE}/images/${id}`,
        modelVersionIds,
        imageHash: text(image.hash),
        likes: Number(stats.likeCount) || 0,
    };
}

async function readCache() {
    const cache = await cacheStore.getItem<Cache>(CACHE_KEY);
    return cache && Array.isArray(cache.items) ? cache : null;
}

async function fetchRemote(signal?: AbortSignal): Promise<Cache> {
    const data = await request(`${CIVITAI_API}/images?limit=${PAGE_LIMIT}&sort=Most%20Reactions&period=Week&nsfw=false`, signal);
    const items = Array.isArray(data?.items) ? data.items : [];
    const assets = items
        .map((item: unknown) => normalizeImage(item && typeof item === "object" ? (item as Record<string, unknown>) : {}))
        .filter((item: OnlineAsset | null): item is OnlineAsset => Boolean(item));
    if (!assets.length) throw new Error("Civitai 未返回可用作品");
    const fetchedAt = Date.now();
    return { items: assets, fetchedAt, lastSuccessAt: new Date(fetchedAt).toISOString(), lastError: "" };
}

export async function fetchOnlineAssets(): Promise<OnlineAsset[]> {
    const cached = await readCache();
    if (cached && Date.now() - cached.fetchedAt < CACHE_TTL) return cached.items;
    try {
        const fresh = await fetchRemote();
        await cacheStore.setItem(CACHE_KEY, fresh);
        return fresh.items;
    } catch (error) {
        console.error("[online-assets] refresh", error);
        return cached?.items ?? [];
    }
}

export async function refreshOnlineAssets(): Promise<{ count: number; lastSuccessAt: string; lastError: string }> {
    try {
        const fresh = await fetchRemote();
        await cacheStore.setItem(CACHE_KEY, fresh);
        return { count: fresh.items.length, lastSuccessAt: fresh.lastSuccessAt, lastError: "" };
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const cached = await readCache();
        await cacheStore.setItem(CACHE_KEY, { ...(cached ?? { items: [], fetchedAt: 0, lastSuccessAt: "" }), lastError: message });
        throw new Error(message);
    }
}

function metaOf(image: Record<string, unknown>): Record<string, unknown> | null {
    return image.meta && typeof image.meta === "object" ? (image.meta as Record<string, unknown>) : null;
}

export async function resolveAssetPrompt(item: OnlineAsset, signal?: AbortSignal): Promise<string> {
    if (!item.prompt.startsWith("该作品未公开")) return item.prompt;
    for (const versionId of item.modelVersionIds.slice(0, 3)) {
        try {
            const version = await request(`${CIVITAI_API}/model-versions/${versionId}`, signal);
            const images = Array.isArray(version?.images) ? version.images : [];
            const match = images.find((image: Record<string, unknown>) => text(image.hash) === item.imageHash && text(metaOf(image)?.prompt))
                ?? images.find((image: Record<string, unknown>) => text(metaOf(image)?.prompt));
            const meta = match ? metaOf(match) : null;
            if (meta && text(meta.prompt).trim()) {
                const negative = text(meta.negativePrompt).trim();
                const extra = paramsText(meta);
                return [text(meta.prompt).trim(), negative ? `负面提示词：${negative}` : "", extra ? `参数：\n${extra}` : ""].filter(Boolean).join("\n\n");
            }
        } catch {
            // 继续尝试下一个版本
        }
    }
    return item.prompt;
}

export function onlineAssetGroups(items: OnlineAsset[]) {
    const groups = new Map<string, OnlineAsset[]>();
    for (const item of items) {
        const group = groups.get(item.category) ?? [];
        group.push(item);
        groups.set(item.category, group);
    }
    return Array.from(groups.entries())
        .map(([name, assets]) => ({ name, assets: assets.sort((a, b) => b.likes - a.likes) }))
        .sort((a, b) => b.assets.length - a.assets.length);
}
