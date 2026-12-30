# @wherefromtech/react

Shows where every sentence of an AI answer comes from. Each sentence is marked **sourced**,
**interpreted** or **AI reasoning**; hover, tap or press Enter to see the quote and its source.

```sh
npm install @wherefromtech/core @wherefromtech/react
```

```tsx
import { labelAnswer, openaiCompatible } from "@wherefromtech/core";
import { ProvenanceText } from "@wherefromtech/react";
import "@wherefromtech/react/styles.css";

const result = await labelAnswer({ answer, sources, model }); // on your server
<ProvenanceText result={result} sources={sources} locale="en" />;

// Let experts confirm, reject or correct labels; save the updated result.
<ProvenanceText
  result={result}
  reviewer={{ id: user.id, name: user.name }}
  onReview={(review, updated) => save(updated)}
/>;
```

- Shows Markdown answers formatted: headings, lists, tables, code and links. HTML is never interpreted.
- Works with streaming: pass `answer` while it arrives, `checking` while it's being checked, then `result`.
- Works with saved results: `result` is plain JSON, so label once and render forever.
- Labels never rely on colour alone: each has its own mark and underline style.
- Keyboard and screen-reader friendly; English and German built in, every string overridable.
- Two layouts: the card opens under the sentence (`cardMode="popover"`, default) or beside the answer (`cardMode="panel"`).
- Light and dark built in; follows a `data-theme` attribute or the system, or force it with `theme`.
- Theme it with CSS variables (`--wf-sourced`, `--wf-interpreted`, `--wf-reasoning`, …).
- Building your own UI? `useProvenance(result)` gives you runs, groups and shares.

Docs: [wherefrom.tech](https://wherefrom.tech) · Code: [github.com/wherefromtech/wherefrom](https://github.com/wherefromtech/wherefrom) · MIT
