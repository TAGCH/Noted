import { useEffect, useState, type MouseEvent } from "react";
import type { Components } from "react-markdown";
import { openUrl } from "@tauri-apps/plugin-opener";
import { api } from "./api";
import { translate } from "./i18n";

export function markdownImage(notePath: string | null | undefined): Components["img"] {
  return function MarkdownImg({ src, alt }) {
    return <VaultImg notePath={notePath} src={src} alt={alt} />;
  };
}

export function markdownLink(): Components["a"] {
  return function MarkdownA({ href, children }) {
    return (
      <a
        href={href}
        onClick={(e: MouseEvent<HTMLAnchorElement>) => {
          const url = href?.trim();
          if (!url) return;
          if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("mailto:")) {
            e.preventDefault();
            e.stopPropagation();
            void openUrl(url);
          }
        }}
      >
        {children}
      </a>
    );
  };
}

export function markdownComponents(notePath: string | null | undefined): Components {
  return {
    img: markdownImage(notePath),
    a: markdownLink(),
  };
}

function VaultImg({
  notePath,
  src,
  alt,
}: {
  notePath?: string | null;
  src?: string;
  alt?: string;
}) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!src) {
      setUrl(null);
      return;
    }
    if (src.startsWith("http://") || src.startsWith("https://") || src.startsWith("data:")) {
      setUrl(src);
      return;
    }
    if (!notePath) {
      setUrl(null);
      return;
    }
    api
      .readNoteImage(notePath, src)
      .then((data) => {
        if (!cancelled) setUrl(data);
      })
      .catch(() => {
        if (!cancelled) setUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [notePath, src]);

  if (!url) {
    return <span className="meta">[{alt || translate("imageMissing")}]</span>;
  }
  return <img src={url} alt={alt ?? ""} />;
}
