# Pandoc GLS for Obsidian

Shows acronyms written as `(+KEY)` the way they appear in the PDF that pandoc
builds: the first use is spelled out, later uses are short.

```markdown
---
acronyms:
  - "CA: Conversational Agent"
---
A (+CA) answers. The (+CA) is a program.
```

> A Conversational Agent (CA) answers. The CA is a program.

It works in reading view and in Live Preview, where a code shows up again as soon
as the cursor touches it. Notes are never changed. pandoc is not needed, so the
plugin also runs on mobile.

## Syntax

Definitions and codes are those of the pandoc filter
[pandoc-gls-yaml](https://github.com/nicolindemann/pandoc-gls-yaml), which has the
full description:

| Code     | First use                     | Later |
|----------|-------------------------------|-------|
| `(+CA)`  | Conversational Agent (CA)     | CA    |
| `(++CA)` | same, first letter upper case | CA    |
| `(+^CA)` | Conversational Agents (CAs)   | CAs   |
| `(-CA)`  | CA                            | CA    |

- The LaTeX commands `\gls`, `\Gls`, `\glspl`, `\Glspl` and `\glsdisp` are resolved
  as well.
- The long form is shown as a tooltip.
- Undefined keys are underlined. Notes without `acronyms` are left alone.

## What counts as the first use

The order in which pandoc prints the text: footnotes count where they are
referenced, a caption below a table counts before the table. Code, math and HTML
comments do not count. In raw LaTeX, `\gls{CA}` counts, while `(+CA)` is left as it
is, because the filter does not see it there either.

## Limitations

- The first use is spelled out as “long (short)”, the usual style. Other values of
  `acronyms-style` are not taken into account.
- LaTeX may typeset captions and running heads more than once, which can move the
  first use in the PDF.
- Where Obsidian does not tell which part of the note it renders (embeds, tables in
  Live Preview, PDF export), the first use is recognised by the surrounding text.

## Installation

Copy `main.js`, `manifest.json` and `styles.css` to
`<vault>/.obsidian/plugins/pandoc-gls/` and enable “Pandoc GLS” in the settings
under Community plugins.

## Development

```sh
npm install
npm run build
npm test        # needs pandoc, compares with the output of the filter
```

`test/cases` and `test/pandoc-gls-yaml.lua` are copies from pandoc-gls-yaml.

## Credits

The `(+KEY)` syntax comes from
[tomncooper/pandoc-gls](https://github.com/tomncooper/pandoc-gls). This plugin is an
independent project.

## License

[MIT](LICENSE)
