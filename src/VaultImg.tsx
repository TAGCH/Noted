import { useEffect, useState } from "react";
import type { Components } from "react-markdown";
import { api } from "./api";

export function markdownImage(notePath: string | null | undefined): Components["img"] {
  return function MarkdownImg({ src, alt }) {
    return <VaultImg notePath={notePath} src={src} alt={alt} />;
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
    return <span className="meta">[{alt || "รูป"}]</span>;
  }
  return <img src={url} alt={alt ?? ""} />;
}
