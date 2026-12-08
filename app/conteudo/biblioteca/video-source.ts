export type ExternalVideo =
  | { kind: "file"; src: string }
  | { kind: "embed"; src: string };

export function externalVideo(value: string): ExternalVideo | undefined {
  if (!URL.canParse(value)) return;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password) return;
  const host = url.hostname.replace(/^www\./, "");
  if (
    [
      "youtube.com",
      "m.youtube.com",
      "youtu.be",
      "youtube-nocookie.com",
    ].includes(host)
  ) {
    const id =
      host === "youtu.be"
        ? url.pathname.split("/")[1]
        : url.searchParams.get("v") ||
          /^\/(?:shorts|embed|live)\/([^/]+)/.exec(url.pathname)?.[1] ||
          "";
    if (/^[\w-]{11}$/.test(id))
      return {
        kind: "embed",
        src: "https://www.youtube-nocookie.com/embed/" + id,
      };
  }
  if (["vimeo.com", "player.vimeo.com"].includes(host)) {
    const match = /^\/(?:video\/)?(\d+)(?:\/([a-z0-9]+))?\/?$/i.exec(
      url.pathname,
    );
    if (match) {
      const src = new URL("https://player.vimeo.com/video/" + match[1]);
      const key = url.searchParams.get("h") || match[2];
      if (key && /^[a-z0-9]+$/i.test(key)) src.searchParams.set("h", key);
      return { kind: "embed", src: src.href };
    }
  }
  if (host === "instagram.com") {
    const match = /^\/(reel|tv)\/([\w-]+)\/?$/.exec(url.pathname);
    if (match)
      return {
        kind: "embed",
        src:
          "https://www.instagram.com/" + match[1] + "/" + match[2] + "/embed/",
      };
  }
  if (/\.(mp4|m4v|webm|mov|ogv)$/i.test(url.pathname))
    return { kind: "file", src: url.href };
}

export type RelatedVideo = {
  id: string;
  version: number;
  title: string;
} & ({ kind: "stored"; cover: boolean } | { kind: "external"; url: string });
