// Code colours drawn from the Triad: keywords in the sourced blue, strings in the interpreted
// ochre, numbers in the reasoning red. Each pair clears 4.5:1 on its code background.
type Theme = {
  name: string;
  type: "light" | "dark";
  colors: Record<string, string>;
  tokenColors: { scope: string[]; settings: { foreground?: string; fontStyle?: string } }[];
};

function theme(
  name: string,
  type: "light" | "dark",
  c: {
    fg: string;
    bg: string;
    keyword: string;
    string: string;
    number: string;
    comment: string;
    muted: string;
  },
): Theme {
  return {
    name,
    type,
    colors: { "editor.foreground": c.fg, "editor.background": c.bg },
    tokenColors: [
      {
        scope: ["comment", "punctuation.definition.comment"],
        settings: { foreground: c.comment, fontStyle: "italic" },
      },
      {
        scope: [
          "keyword",
          "storage",
          "storage.type",
          "storage.modifier",
          "keyword.operator.new",
          "keyword.control",
        ],
        settings: { foreground: c.keyword },
      },
      {
        scope: ["string", "string.quoted", "string.template", "punctuation.definition.string"],
        settings: { foreground: c.string },
      },
      {
        scope: ["constant.numeric", "constant.language", "support.constant"],
        settings: { foreground: c.number },
      },
      {
        scope: ["entity.name.tag", "support.class.component", "entity.name.type", "support.type"],
        settings: { foreground: c.keyword },
      },
      {
        scope: ["punctuation", "meta.brace", "keyword.operator"],
        settings: { foreground: c.muted },
      },
      {
        scope: [
          "variable.parameter.function.language.special",
          "variable.other.property",
          "support.type.property-name",
          "meta.object-literal.key",
        ],
        settings: { foreground: c.fg },
      },
      {
        scope: ["entity.name.function", "support.function"],
        settings: { foreground: c.fg, fontStyle: "bold" },
      },
    ],
  };
}

export const triadLight = theme("triad-light", "light", {
  fg: "#1c1f26",
  bg: "#f3f4f7",
  keyword: "#2a3ec4",
  string: "#855700",
  number: "#b8321c",
  comment: "#5b616d",
  muted: "#5b616d",
});

export const triadDark = theme("triad-dark", "dark", {
  fg: "#d9dce2",
  bg: "#181b21",
  keyword: "#8e9bff",
  string: "#f2b630",
  number: "#ff9c88",
  comment: "#959bab",
  muted: "#9aa0ab",
});
