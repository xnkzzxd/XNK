# Figure credits

`figure.min.json` (muscle map, male and female, front and back) is built by
`apps-script/pt-scheduler/tools/build-figure.js` from the muscle shapes in the npm
package **react-muscle-highlighter** 1.2.0 (https://github.com/soroojshehryar/react-muscle-highlighter),
licensed MIT:

> MIT License — Copyright (c) 2024 My Muscle Contributors
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
> associated documentation files (the "Software"), to deal in the Software without restriction, including
> without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the
> following conditions: The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT
> LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO
> EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
> IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE
> USE OR OTHER DEALINGS IN THE SOFTWARE.

Changes: the package's muscle regions are regrouped onto the exercise library's 16 target muscles
(`upper-back` → lats + upper back, `gluteal` → glutes + abductors, `obliques` → abs, …); head, hands,
knees and feet become the plain body. No images from other sources (Gym visual GIFs, stock photos) are used.


## rig.min.json

Our own work (no third-party shapes): simple capsule segments and neutral equipment drawn in `apps-script/pt-scheduler/tools/build-rig.js`. Joint angles and their sources: `docs/program/Gerak.md`.

## Fonts

`anton.woff2` (Anton) and `inter.woff2` (Inter), SIL Open Font License 1.1, see `OFL-fonts.txt`. Used by the pictures in client notifications (`docs/kabar`).
