import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { C, T } from "./ui";

/** The little Markdown the scriptures and chapters use: paragraphs, headings, rules, quotes, *italic* and **bold**. */
export function Markdown({ text }: { text: string }) {
  return (
    <>
      {text.split(/\n{2,}/).map((raw, i) => {
        const block = raw.trim();
        if (/^(-{3,}|\*{3,}|(\* ){2,}\*)$/.test(block)) return <View key={i} style={{ height: 1, backgroundColor: C.border, marginVertical: 8 }} />;
        const heading = /^#{1,6} +(.*)$/.exec(block);
        if (heading) return <T key={i} style={{ color: C.gold, fontSize: 18, lineHeight: 26, fontWeight: "700" }}>{inline(heading[1]!)}</T>;
        const quote = block.startsWith(">");
        // A single line break joins, except after a backslash or two spaces (verse).
        const body = block.replace(/^> ?/gm, "").replace(/(?: {2,}|\\)\n/g, "\u2028").replace(/\n/g, " ").replace(/\u2028/g, "\n");
        return <T key={i} style={{ fontSize: 17, lineHeight: 27, ...(quote ? { paddingLeft: 16, color: C.muted } : {}) }}>{inline(body)}</T>;
      })}
    </>
  );
}

function inline(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).map((p, i) =>
    p.startsWith("**") && p.length > 4 ? (
      <Text key={i} style={{ fontWeight: "800" }}>{p.slice(2, -2)}</Text>
    ) : p.startsWith("*") && p.length > 2 ? (
      <Text key={i} style={{ fontStyle: "italic" }}>{p.slice(1, -1)}</Text>
    ) : (
      p
    ),
  );
}
