import type { CallScript } from "@infinite-canvas/shared/models";
import { createCallScriptSource } from "./template.js";
import { createVideoProtocolScript } from "./video-template.js";

// xAI 图片编辑使用 JSON；不能复用 Images 脚本的 multipart/form-data。
const imageScript: CallScript = {
    id: "grok-image",
    name: "Grok 协议生图",
    description: "生图：POST /v1/images/generations\n编辑：POST /v1/images/edits\n支持单图、多图参考；质量选自动、低或中。",
    logo: "/icons/grok.svg",
    invertInDark: true,
    capability: "image",
    source: createCallScriptSource("image", String.raw`const { model, prompt, images, options, utils } = params;
const data = {
    model,
    prompt,
    n: options.count,
    // [CH4KHO] imgen.x.ai 的图片直链在国内网络下超时；让网关直接回 base64，避免服务端二次下载。
    response_format: "b64_json",
};
if (options.ratio) {
    data.aspect_ratio = options.ratio;
}
if (options.resolution) {
    data.resolution = options.resolution.toLowerCase();
}
const quality = ["low", "medium", "high"].includes(options.quality) ? options.quality : undefined;
if (quality) {
    data.quality = quality;
}
if (images.length) {
    const references = [];
    for (const source of images) {
        references.push({
            type: "image_url",
            // [CH4KHO] 本地模式参考图是 asset:// 协议，网关不认；统一转成 data URL 再发。
            url: /^https?:\/\//.test(source) ? source : await utils.toDataUrl(source),
        });
    }
    if (references.length === 1) {
        data.image = references[0];
    } else {
        data.images = references;
    }
}
const result = await utils.http.post(
    images.length ? "/images/edits" : "/images/generations",
    data,
);
if (result.error) {
    throw new Error("image request failed");
}
// [CH4KHO] 兼容中转网关忽略 response_format、只回 b64_json 的情况：grok-imagine 默认格式与 gpt-image 相反。
return result.data.map((item) => {
    if (typeof item === "string") return item;
    const url = item?.url ?? item?.dataUrl ?? item?.image_url ?? item?.image?.url;
    if (typeof url === "string") return { url };
    const b64 = item?.b64_json ?? item?.data ?? item?.base64;
    if (typeof b64 === "string") {
        const mime = b64.startsWith("iVBOR") ? "image/png" : "image/jpeg";
        return "data:" + mime + ";base64," + b64;
    }
    return {};
});`),
};

export const xaiScripts: CallScript[] = [imageScript, createVideoProtocolScript(
    "grok-video-generations",
    "Grok 协议视频",
    "/v1/videos",
    "POST {root}/generations\n支持文生、图生与多图参考；首尾帧需 1.5 模型，音频文件参考需额外权限。",
    { logo: "/icons/grok.svg", invertInDark: true },
    {
        query: String.raw`if (taskId) {
    const state = await utils.request({
        method: "get",
        url: root + "/" + encodeURIComponent(taskId),
        headers,
    });
    if (state.status === "done" && state.video?.url && state.video.respect_moderation === true) {
        return {
            status: "completed",
            result: { url: state.video.url },
        };
    }
    if (state.status === "pending") {
        return { status: "pending" };
    }
    return { status: "failed" };
}`,
        create: String.raw`const data = {
    model,
    prompt,
};
if (videos.length) {
    throw new Error("SCRIPT_VIDEO_REFERENCES_UNSUPPORTED");
}
data.duration = Number(options.seconds);
data.aspect_ratio = options.ratio;
data.resolution = options.resolution;
data.generate_audio = options.generateAudio;
const references = [];
for (const source of images) {
    references.push({
        url: source.startsWith("blob:") ? await utils.toDataUrl(source) : source,
    });
}
if (options.mode === "reference") {
    if (references.length) {
        data.reference_images = references;
    }
} else {
    if (images.length > 2) {
        throw new Error("SCRIPT_VIDEO_REFERENCES_UNSUPPORTED");
    }
    if (references[0]) {
        data.image = references[0];
    }
    if (references[1]) {
        data.last_frame = references[1];
    }
}
if (audios.length) {
    data.reference_audios = [];
    // 自有音频参考需服务单独开通权限；不改变首尾帧的用途。
    for (const source of audios) {
        data.reference_audios.push({
            url: source.startsWith("blob:") ? await utils.toDataUrl(source) : source,
        });
    }
}
const created = await utils.request({
    method: "post",
    url: root + "/generations",
    headers,
    data,
});
if (created.error || !created.request_id) {
    throw new Error("video request failed");
}
return { id: created.request_id };`,
    },
)];
