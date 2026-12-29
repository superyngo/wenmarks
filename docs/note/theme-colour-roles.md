# Colour roles across themes

What adding a dark theme to a web client showed about colour tokens, gathered to feed back into the
`ui-design` skill (BACKLOG D33, 2026-12-19).

## Lessons

### 1. A colour used as text and as a fill needs two roles

One accent token was both the accent text on the canvas and the fill under white text. In the dark theme one
value did not serve both at 4.5:1, so a fill role was added: in dark, `accentFill` `#2f6bd8` keeps white text at
4.98 while accent text stays 4.79 on the canvas (`68cb0ca`). The danger colour then needed the same split
(`dangerFill`, white text 4.82 in dark and 5.31 in light, `17418c7`). Name text and fill roles when the tokens
are first set up, and check the contrast of both in every theme. Other contrast levels were not considered.

- Absorbed (2026-12-25): ui-design 1.2.0 `tokens-and-css.md` §Tokens

## Cases

- [BACKLOG](../plan/BACKLOG.md) D33
