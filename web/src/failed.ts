// The page shown when the app cannot start (D95). `web/build.ts` writes both parts into index.html,
// so it works when app.js itself does not load; it can use nothing but its arguments.
import type { Lang } from "./types.ts";

export const FAILED: Record<Lang, { title: string; body: string; reload: string }> = {
  "zh-Hant": { title: "wenmarks 無法啟動", body: "書籤都還在 Raindrop。可能是網路斷了，或瀏覽器不讓網頁存資料；請重新載入。", reload: "重新載入" },
  "zh-Hans": { title: "wenmarks 无法启动", body: "书签都还在 Raindrop。可能是网络断了，或浏览器不让网页存数据；请重新加载。", reload: "重新加载" },
  en: { title: "wenmarks could not start", body: "Your bookmarks are still in Raindrop. The network may be down, or the browser does not let pages store data. Try reloading.", reload: "Reload" },
  ja: { title: "wenmarks を起動できません", body: "ブックマークは Raindrop に残っています。ネットワークが切れているか、ブラウザーがデータの保存を許可していない可能性があります。再読み込みしてください。", reload: "再読み込み" },
};

declare global {
  interface Window {
    startFailed(why: string): void;
  }
}

/// Replaces the page with the message, the reason and a reload button.
export function showFailed(texts: typeof FAILED, lang: Lang, why: string): void {
  const text = texts[lang];
  const add = (tag: string, words: string, look: string) => {
    const el = document.createElement(tag);
    el.textContent = words;
    el.className = look;
    box.append(el);
    return el;
  };
  const box = document.createElement("main");
  box.className = "mx-auto flex max-w-96 flex-col items-start gap-3 p-6 font-sans text-body text-text";
  box.setAttribute("role", "alert");
  add("h1", text.title, "text-title font-semibold");
  add("p", text.body, "");
  add("p", why, "break-all text-caption text-muted");
  add("button", text.reload, "rounded-control bg-accent-fill px-3 py-2 text-accent-ink").onclick = () => location.reload();
  document.body.replaceChildren(box);
}
